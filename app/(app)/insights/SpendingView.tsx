import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, SectionTitle } from "@/components/Card";
import { Donut } from "@/components/charts/Donut";
import { SpendCalendar } from "@/components/charts/SpendCalendar";
import { EntryRow } from "@/components/EntryRow";
import { formatMoney } from "@/lib/format";
import { categoryItems, categorySpend, dailySpend, incomeByMonth, monthTotals } from "@/lib/insights";
import { addMonths, monthLabel, monthOf } from "@/lib/plans";
import type { Category } from "@/lib/types";
import { type Shared } from "./shared";
import { CategoryList } from "./CategoryList";
import { TotalsCard } from "./TotalsCard";

export function SpendingView({
  entries,
  billPayments,
  installmentPayments,
  currency,
  today,
  month,
  thisMonth,
  categories,
  monthlyBudget,
  weekStartsOn,
}: Shared & {
  month: string;
  thisMonth: string;
  categories: Category[];
  monthlyBudget: number | null;
  weekStartsOn: number;
  daysInMonth: number;
}) {
  const prevMonth = monthOf(addMonths(`${month}-01`, -1));
  const nextMonth = monthOf(addMonths(`${month}-01`, 1));
  const [totals] = monthTotals([month], entries, billPayments, installmentPayments);
  const cats = categorySpend(month, prevMonth, entries, billPayments, installmentPayments);
  const days = Object.fromEntries(dailySpend(month, entries, billPayments, installmentPayments));
  const biggest = entries
    .filter((e) => e.kind === "expense" && monthOf(e.date) === month)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  const budgets = [
    ...(monthlyBudget ? [{ key: "__all", label: "Whole month", emoji: "💰", budget: monthlyBudget, spent: totals.spending }] : []),
    ...categories
      .filter((c) => c.budget)
      .map((c) => ({ key: c.id, label: c.name, emoji: c.emoji, budget: c.budget!, spent: cats.find((x) => x.name === c.name)?.amount ?? 0 }))
      .sort((a, b) => b.spent / b.budget - a.spent / a.budget),
  ];
  const rate = totals.income > 0 ? Math.round((totals.savings / totals.income) * 100) : null;

  return (
    <>
      <div className="flex items-center justify-between rounded-3xl bg-card p-2 ring-1 ring-line">
        <Link href={`/insights?tab=spending&month=${prevMonth}`} aria-label="Previous month" className="rounded-full p-2 text-muted">
          <ChevronLeft size={20} />
        </Link>
        <p className="font-bold">{monthLabel(month, { year: true })}</p>
        <Link href={`/insights?tab=spending&month=${nextMonth}`} aria-label="Next month" className="rounded-full p-2 text-muted">
          <ChevronRight size={20} />
        </Link>
      </div>

      {month > thisMonth && (
        <p className="rounded-2xl bg-card-2 px-4 py-3 text-sm text-muted">
          This month hasn’t started yet — totals fill in as you add income and pay bills.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-mint-soft p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Total income</p>
          <p className="mt-1 truncate text-lg font-extrabold tabular-nums">{formatMoney(Math.round(totals.income), currency)}</p>
        </div>
        <div className="rounded-3xl bg-violet-soft p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">{totals.savings >= 0 ? "Total savings" : "Overspent"}</p>
          <p className="mt-1 truncate text-lg font-extrabold tabular-nums">{formatMoney(Math.round(Math.abs(totals.savings)), currency)}</p>
          {rate != null && totals.savings >= 0 && <p className="text-xs text-muted">{rate}% of income</p>}
        </div>
      </div>

      <TotalsCard
        currency={currency}
        spending={{ total: totals.spending, expenses: totals.expenses, bills: totals.bills, installments: totals.installments }}
        income={incomeByMonth([month], entries)[month] ?? []}
      />

      <Card>
        <SectionTitle>By category</SectionTitle>
        {cats.some((c) => c.amount > 0) ? (
          <Donut
            currency={currency}
            total={totals.spending}
            slices={cats
              .filter((c) => c.amount > 0)
              .map((c) => ({
                key: c.key,
                label: c.name,
                emoji: c.emoji,
                amount: c.amount,
                // Same colours as the spending card: installments green, bills orange.
                color: c.name === "Installments" ? "var(--cat-3)" : c.name === "Bills" ? "var(--cat-2)" : undefined,
              }))}
          />
        ) : (
          <p className="py-4 text-sm text-muted">No spending this month yet.</p>
        )}
      </Card>

      {cats.length > 0 && (
        <Card>
          <SectionTitle>Compared with {monthLabel(prevMonth)}</SectionTitle>
          <CategoryList
            currency={currency}
            monthText={monthLabel(month, { year: true })}
            items={categoryItems(month, entries, billPayments, installmentPayments)}
            rows={cats.map((c) => {
              const diff = c.amount - c.previous;
              return {
                key: c.key,
                name: c.name,
                emoji: c.emoji,
                amount: c.amount,
                diffText:
                  diff === 0
                    ? "Same as last month"
                    : `${diff > 0 ? "▲" : "▼"} ${formatMoney(Math.round(Math.abs(diff)), currency)} vs ${monthLabel(prevMonth).slice(0, 3)}`,
              };
            })}
          />
        </Card>
      )}

      <Card>
        <SectionTitle
          action={
            <Link href="/settings/categories" className="text-sm font-semibold text-violet">
              Edit
            </Link>
          }
        >
          Budgets
        </SectionTitle>
        {budgets.length ? (
          <ul className="space-y-4">
            {budgets.map((b) => {
              const pct = (b.spent / b.budget) * 100;
              const state = pct > 100 ? "over" : pct >= 80 ? "close" : "ok";
              return (
                <li key={b.key}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-semibold">
                      {b.emoji} {b.label}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">
                      <b className="text-ink">{formatMoney(b.spent, currency)}</b> / {formatMoney(b.budget, currency)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-card-2">
                    <div
                      className={`h-full rounded-full ${state === "over" ? "bg-coral" : state === "close" ? "bg-sun" : "bg-mint"}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {state === "over"
                      ? `⚠️ Over by ${formatMoney(b.spent - b.budget, currency)}`
                      : `${formatMoney(b.budget - b.spent, currency)} left${state === "close" ? " · getting close" : ""}`}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            No budgets yet. Set them in{" "}
            <Link href="/settings/categories" className="font-semibold text-violet">
              Settings → Categories
            </Link>
            .
          </p>
        )}
      </Card>

      <Card>
        <SectionTitle>Spending calendar</SectionTitle>
        <SpendCalendar month={month} days={days} currency={currency} weekStartsOn={weekStartsOn} today={today} />
      </Card>

      {biggest.length > 0 && (
        <Card>
          <SectionTitle>Biggest expenses</SectionTitle>
          <ul className="divide-y divide-line">
            {biggest.map((e) => (
              <EntryRow key={e.id} entry={e} currency={currency} editable />
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
