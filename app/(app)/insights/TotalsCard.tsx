"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/format";
import type { IncomeSource } from "@/lib/insights";
import { SplitList, SpendSplit } from "./shared";

const SLOTS = ["var(--cat-1)", "var(--cat-2)", "var(--cat-3)", "var(--cat-4)", "var(--cat-5)", "var(--cat-6)"];

/** Total spending (expenses / bills / installments) or total income (by category), switched by tabs. */
export function TotalsCard({
  spending,
  income,
  currency,
}: {
  spending: { total: number; expenses: number; bills: number; installments: number };
  income: IncomeSource[];
  currency: string;
}) {
  const [tab, setTab] = useState<"spending" | "income">("spending");
  const incomeTotal = income.reduce((n, s) => n + s.amount, 0);
  // Six largest sources in fixed colour order; the rest folded into "Other".
  const incomeParts =
    income.length > 6
      ? [
          ...income.slice(0, 5).map((s, i) => ({ label: `${s.emoji} ${s.name}`, value: s.amount, color: SLOTS[i] })),
          { label: `Other (${income.length - 5})`, value: income.slice(5).reduce((n, s) => n + s.amount, 0), color: "var(--cat-other)" },
        ]
      : income.map((s, i) => ({ label: `${s.emoji} ${s.name}`, value: s.amount, color: SLOTS[i] }));

  return (
    <section className="rounded-3xl bg-card p-5 shadow-sm ring-1 ring-line">
      <div className="flex rounded-full bg-card-2 p-1 text-sm font-bold" role="tablist" aria-label="Totals">
        {(
          [
            ["spending", "Spending"],
            ["income", "Income"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex-1 rounded-full py-1.5 transition ${tab === key ? "bg-card text-ink shadow-sm" : "text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "spending" ? (
        <div role="tabpanel">
          <p className="mt-4 text-xs font-bold uppercase tracking-wide text-muted">Total spending</p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums">{formatMoney(Math.round(spending.total), currency)}</p>
          <div className="mt-4">
            <SpendSplit expenses={spending.expenses} bills={spending.bills} installments={spending.installments} currency={currency} />
          </div>
        </div>
      ) : (
        <div role="tabpanel">
          <p className="mt-4 text-xs font-bold uppercase tracking-wide text-muted">Total income</p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums">{formatMoney(Math.round(incomeTotal), currency)}</p>
          <div className="mt-4">
            {incomeParts.length ? (
              <SplitList parts={incomeParts} currency={currency} label="Income by category" />
            ) : (
              <p className="text-sm text-muted">No income this month.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
