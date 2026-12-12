import { DeleteButton } from "@/components/DeleteButton";
import { EntryRow } from "@/components/EntryRow";
import { PageHeader } from "@/components/PageHeader";
import { ReceiptRow, receiptPeople } from "@/components/ReceiptRow";
import { getEntries, getPlanPayments, getProfile, totals } from "@/lib/data";
import { dayLabel, formatMoney, monthBounds } from "@/lib/format";
import { getReceipts, getSplitPeople, myShareOf, receiptMatches, receiptTotals, type SavedReceipt } from "@/lib/receipts-data";
import { requireUser } from "@/lib/supabase/server";
import { timer } from "@/lib/timing";
import { getNow } from "@/lib/today";
import type { Entry } from "@/lib/types";
import { ActivityView, type Filter } from "./ActivityView";

type Params = { q?: string; type?: string; month?: string };

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Same match as the server search in getEntries: note, category or amount. */
function entryMatches(e: Entry, search: string) {
  const s = search.toLowerCase();
  return e.note?.toLowerCase().includes(s) || e.category?.name.toLowerCase().includes(s) || String(e.amount).includes(s);
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Params> }) {
  const time = timer("/activity");
  const params = await searchParams;
  const { supabase, user } = await time.t("auth", requireUser());
  const now = await getNow();

  const [y, m] = (/^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month! : monthKey(now)).split("-").map(Number);
  const monthDate = new Date(y, m - 1, 1);
  const { start, end } = monthBounds(monthDate);
  const prev = monthKey(new Date(y, m - 2, 1));
  const next = monthKey(new Date(y, m, 1));
  const isCurrent = monthKey(monthDate) === monthKey(now);
  const filter: Filter = params.type === "expense" || params.type === "income" || params.type === "receipts" ? params.type : "all";
  const search = params.q?.trim();

  // One set of lookups serves every filter, so switching filters needs no new trip to the server.
  const [profile, monthEntries, paid, monthReceipts, people] = await Promise.all([
    time.t("profile", getProfile(supabase, user.id)),
    time.t("entries", getEntries(supabase, { from: start, to: end })),
    time.t("plans", getPlanPayments(supabase, start, end)),
    time.t("receipts", getReceipts(supabase, { from: start, to: end, limit: 500 })),
    time.t("people", getSplitPeople(supabase)),
  ]);
  time.done();

  const meId = people.find((p) => p.is_me)?.id;
  const { currency } = profile;
  // Month totals ignore the search/filter; spending includes bills and installments paid.
  const { spent: expensesSpent, earned } = totals(monthEntries);
  const spent = expensesSpent + paid.bills + paid.installments;

  // Income by category, largest first; beyond four, the rest are grouped.
  const bySource = new Map<string, number>();
  for (const e of monthEntries)
    if (e.kind === "income") bySource.set(e.category?.name ?? "Other", (bySource.get(e.category?.name ?? "Other") ?? 0) + e.amount);
  const sources = [...bySource].sort((a, b) => b[1] - a[1]);
  const earnedRows: [string, number][] =
    sources.length > 4 ? [...sources.slice(0, 3), ["Other", sources.slice(3).reduce((n, [, v]) => n + v, 0)]] : sources;

  const found = search ? monthEntries.filter((e) => entryMatches(e, search)) : monthEntries;

  const entryList = (list: Entry[]) => {
    if (!list.length)
      return (
        <p className="mt-12 text-center text-muted">
          {params.q ? `Nothing matches “${params.q}” this month.` : "Nothing here yet for this month."}
        </p>
      );
    const days = new Map<string, Entry[]>();
    for (const e of list) days.set(e.date, [...(days.get(e.date) ?? []), e]);
    return [...days].map(([date, dayList]) => {
      const t = totals(dayList);
      return (
        <section key={date} className="mt-6">
          <div className="mb-1 flex justify-between px-1 text-sm font-bold text-muted">
            <h2>{dayLabel(date, now)}</h2>
            {t.spent > 0 && <span className="tabular-nums text-coral">{formatMoney(t.spent, currency)}</span>}
          </div>
          <ul className="divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">
            {dayList.map((e) => (
              <EntryRow
                key={`${e.kind}-${e.id}`}
                entry={e}
                currency={currency}
                editable
                action={<DeleteButton id={e.id} kind={e.kind} />}
              />
            ))}
          </ul>
        </section>
      );
    });
  };

  const receiptList = () => {
    if (monthReceipts === null)
      return (
        <p className="mt-6 rounded-3xl bg-card p-5 text-sm text-muted ring-1 ring-line">
          Receipts need a quick database update: run <code className="font-mono text-xs">supabase/migrations/004_receipts.sql</code> in Supabase → SQL Editor.
        </p>
      );
    const receipts = monthReceipts.filter((r) => !search || receiptMatches(r, search));
    if (!receipts.length)
      return (
        <p className="mt-12 text-center text-muted">
          {params.q ? `No receipt matches “${params.q}” this month.` : "No receipts this month yet."}
        </p>
      );
    const receiptDays = new Map<string, SavedReceipt[]>();
    for (const r of receipts) receiptDays.set(r.purchased_on, [...(receiptDays.get(r.purchased_on) ?? []), r]);
    const rt = receiptTotals(receipts, meId);
    return (
      <>
        <p className="mt-4 px-1 text-xs text-muted">
          {receipts.length} receipt{receipts.length === 1 ? "" : "s"} · Total {formatMoney(rt.total, currency)}
          {meId ? ` · My share ${formatMoney(rt.mine, currency)}` : ""}
        </p>
        {[...receiptDays].map(([date, list]) => (
          <section key={date} className="mt-4">
            <div className="mb-1 flex justify-between px-1 text-sm font-bold text-muted">
              <h2>{dayLabel(date, now)}</h2>
              <span className="tabular-nums">{formatMoney(list.reduce((n, r) => n + r.total, 0), currency)}</span>
            </div>
            <ul className="divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">
              {list.map((r) => (
                <ReceiptRow
                  key={r.id}
                  receipt={r}
                  currency={currency}
                  myShare={myShareOf(r, meId)}
                  detail={[receiptPeople(r), r.type?.name].filter(Boolean).join(" · ")}
                />
              ))}
            </ul>
          </section>
        ))}
      </>
    );
  };

  const totalsCards = (
    <div className="mt-3 grid grid-cols-2 gap-3">
      <div className="rounded-2xl bg-coral-soft p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-coral">Spent</p>
        <p className="mt-1 text-xl font-extrabold tabular-nums">{formatMoney(Math.round(spent), currency)}</p>
        <dl className="mt-2 space-y-0.5 text-xs text-muted">
          {[
            ["Expenses", expensesSpent],
            ["Bills", paid.bills],
            ["Installments", paid.installments],
          ].map(([label, value]) => (
            <div key={label as string} className="flex justify-between gap-2">
              <dt>{label}</dt>
              <dd className="font-semibold tabular-nums text-ink">{formatMoney(Math.round(value as number), currency)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="rounded-2xl bg-mint-soft p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-mint">Earned</p>
        <p className="mt-1 text-xl font-extrabold tabular-nums">{formatMoney(Math.round(earned), currency)}</p>
        <dl className="mt-2 space-y-0.5 text-xs text-muted">
          {earnedRows.length ? (
            earnedRows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-2">
                <dt className="truncate">{label}</dt>
                <dd className="shrink-0 font-semibold tabular-nums text-ink">{formatMoney(Math.round(value), currency)}</dd>
              </div>
            ))
          ) : (
            <div>No income this month</div>
          )}
        </dl>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader title="Activity" profile={profile} />
      <ActivityView
        key={`${params.month ?? ""}|${params.q ?? ""}|${filter}`}
        initial={filter}
        params={{ q: params.q, month: params.month }}
        monthLabel={monthDate.toLocaleDateString("en", { month: "long", year: "numeric" })}
        prev={prev}
        next={isCurrent ? null : next}
        totals={totalsCards}
        lists={{
          all: entryList(found),
          expense: entryList(found.filter((e) => e.kind === "expense")),
          income: entryList(found.filter((e) => e.kind === "income")),
          receipts: receiptList(),
        }}
      />
    </>
  );
}
