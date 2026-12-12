import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Segmented } from "@/components/Segmented";
import {
  getBillPayments,
  getCategories,
  getEntries,
  getGoals,
  getInstallmentPayments,
  getInstallments,
  getProfile,
} from "@/lib/data";
import type { Profile } from "@/lib/types";
import { monthBounds } from "@/lib/format";
import { monthTotals } from "@/lib/insights";
import { addMonths, lastDayOfMonth, monthOf, monthsAhead } from "@/lib/plans";
import { requireUser } from "@/lib/supabase/server";
import { timer } from "@/lib/timing";
import { getToday } from "@/lib/today";
import { getReceipts, getSplitPeople } from "@/lib/receipts-data";
import { MonthsTable } from "./MonthsTable";
import { ReceiptsView } from "./ReceiptsView";
import { OverviewView } from "./OverviewView";
import { SpendingView } from "./SpendingView";

type Params = { tab?: string; month?: string; year?: string };

type Tab = "overview" | "spending" | "months" | "receipts";

/**
 * The header and tabs show at once; the chosen tab's figures follow, with a
 * placeholder in between, so a tapped tab never leaves the old screen frozen.
 */
export default async function InsightsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const tab: Tab = params.tab === "spending" || params.tab === "months" || params.tab === "receipts" ? params.tab : "overview";
  const { supabase, user } = await requireUser();
  const profile = getProfile(supabase, user.id);

  return (
    <>
      <Suspense fallback={<HeaderPlaceholder />}>
        <Header profile={profile} />
      </Suspense>
      <Segmented
        active={tab}
        tabs={[
          { key: "overview", label: "Overview", href: "/insights" },
          { key: "spending", label: "Spending", href: "/insights?tab=spending" },
          { key: "months", label: "Months", href: "/insights?tab=months" },
          { key: "receipts", label: "Receipts", href: "/insights?tab=receipts" },
        ]}
      />
      <Suspense key={`${tab}|${params.month ?? ""}|${params.year ?? ""}`} fallback={<BodyPlaceholder />}>
        <InsightsBody tab={tab} params={params} profile={profile} />
      </Suspense>
    </>
  );
}

async function Header({ profile }: { profile: Promise<Profile> }) {
  return <PageHeader title="Insights" profile={await profile} />;
}

function HeaderPlaceholder() {
  return (
    <header className="flex items-center justify-between gap-4 pt-6 pb-4">
      <h1 className="text-2xl font-extrabold tracking-tight">Insights</h1>
      <span className="h-10 w-10 rounded-full bg-card-2" />
    </header>
  );
}

function BodyPlaceholder() {
  return (
    <div className="mt-4 animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-32 rounded-3xl bg-card-2" />
      <div className="h-48 rounded-3xl bg-card-2" />
      <div className="h-24 rounded-3xl bg-card-2" />
    </div>
  );
}

async function InsightsBody({ tab, params, profile: profileP }: { tab: Tab; params: Params; profile: Promise<Profile> }) {
  const time = timer(`/insights?tab=${tab}`);
  const { supabase } = await requireUser();
  const today = await getToday();
  const thisMonth = monthOf(today);
  const thisYear = Number(today.slice(0, 4));

  // ─── Receipts: every scanned receipt, by month ───────────────────────────
  if (tab === "receipts") {
    const [profile, receipts, people] = await Promise.all([
      time.t("profile", profileP),
      time.t("receipts", getReceipts(supabase, { limit: 1000 })),
      getSplitPeople(supabase),
    ]);
    time.done();
    return (
      <>
        <div className="mt-4 space-y-4">
          <ReceiptsView receipts={receipts} people={people} thisMonth={thisMonth} today={today} currency={profile.currency} />
        </div>
      </>
    );
  }

  // ─── Months: one year, Jan–Dec ────────────────────────────────────────────
  if (tab === "months") {
    const year = /^\d{4}$/.test(params.year ?? "") && Number(params.year) <= thisYear ? Number(params.year) : thisYear;
    const months = monthsAhead(`${year}-01-01`, 12);
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const [profile, entries, billPayments, installmentPayments] = await Promise.all([
      time.t("profile", profileP),
      time.t("entries", getEntries(supabase, { from, to, limit: 10000 })),
      getBillPayments(supabase, from, to),
      getInstallmentPayments(supabase, from, to),
    ]);
    time.done();
    const rows = monthTotals(months, entries, billPayments, installmentPayments).map((m) => ({
      month: m.month,
      income: m.income,
      spending: m.spending,
      savings: m.savings,
      upcoming: m.month > thisMonth,
      partial: m.month === thisMonth,
    }));
    return (
      <>
        <div className="mt-4 space-y-4">
          <MonthsTable year={year} rows={rows} currency={profile.currency} canGoForward={year < thisYear} />
        </div>
      </>
    );
  }

  // ─── Overview and Spending ────────────────────────────────────────────────
  // Spending can look at any month, past or future; Overview is about now.
  const focus = tab === "spending" && /^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month! : thisMonth;
  const months = monthsAhead(addMonths(`${focus}-01`, -5), 6); // focus month and the 5 before it
  const yearMonths = monthsAhead(`${thisYear}-01-01`, Number(thisMonth.slice(5, 7))); // January to now
  const from = tab === "overview" && yearMonths[0] < months[0] ? `${yearMonths[0]}-01` : `${months[0]}-01`;
  const to = lastDayOfMonth(focus);

  const [profile, entries, billPayments, installmentPayments, categories, installments, goals] = await Promise.all([
    time.t("profile", profileP),
    time.t("entries", getEntries(supabase, { from, to, limit: 10000 })),
    getBillPayments(supabase, from, to),
    getInstallmentPayments(supabase, from, to),
    getCategories(supabase, "expense"),
    getInstallments(supabase),
    tab === "overview" ? getGoals(supabase) : Promise.resolve([]),
  ]);
  time.done();

  const shared = { months, entries, billPayments, installmentPayments, currency: profile.currency, today };

  return (
    <>
      <div className="mt-4 space-y-4">
        {tab === "overview" && (
          <OverviewView
            {...shared}
            categories={categories}
            installments={installments}
            monthlyBudget={profile.monthly_budget}
            yearMonths={yearMonths}
            goals={goals}
          />
        )}
        {tab === "spending" && (
          <SpendingView
            {...shared}
            month={focus}
            thisMonth={thisMonth}
            categories={categories}
            monthlyBudget={profile.monthly_budget}
            weekStartsOn={profile.week_starts_on}
            daysInMonth={monthBounds(new Date(Number(focus.slice(0, 4)), Number(focus.slice(5, 7)) - 1, 1)).daysInMonth}
          />
        )}
      </div>
    </>
  );
}
