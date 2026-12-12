import Link from "next/link";
import { ChevronRight, Plus, Undo2 } from "lucide-react";
import { payInstallment, undoInstallmentPayment } from "@/app/plans-actions";
import { Card } from "@/components/Card";
import { MonthList } from "@/components/plans/MonthList";
import { PayButton } from "@/components/plans/PayButton";
import { formatMoney, monthName, parseISODate } from "@/lib/format";
import { installmentStatus, monthLabel, monthOf, type InstallmentRow, type InstallmentStatus } from "@/lib/plans";
import { installmentSchedule } from "@/lib/schedule";
import { PendingButton } from "@/components/PendingButton";

const monthYear = (iso: string) => parseISODate(iso).toLocaleDateString("en", { month: "short", year: "numeric" });
const shortDate = (iso: string) => parseISODate(iso).toLocaleDateString("en", { day: "numeric", month: "short" });

export function InstallmentsView({ rows, today, currency }: { rows: InstallmentRow[]; today: string; currency: string }) {
  const thisMonth = monthOf(today);
  const all = rows.map(installmentStatus);
  const active = all.filter((i) => !i.done).sort((a, b) => a.lastDue.localeCompare(b.lastDue));
  const finished = all.filter((i) => i.done);

  const remaining = active.reduce((n, i) => n + i.remainingAmount, 0);

  // Months: what's due (or was paid) each month, and which plans end then.
  const { byMonth, past, future } = installmentSchedule(rows, today);
  const year = (m: string) => m.slice(0, 4) !== thisMonth.slice(0, 4);
  const monthRows = [...past, ...future]
    .filter((m) => byMonth.get(m)?.length)
    .map((m) => {
      const lines = byMonth.get(m)!;
      const ending = all.filter((i) => monthOf(i.lastDue) === m);
      return {
        month: m,
        label: monthLabel(m, { year: year(m) }),
        total: formatMoney(lines.reduce((n, l) => n + l.amount, 0), currency),
        count: `${lines.length} payment${lines.length === 1 ? "" : "s"}`,
        href: `/plans/month/${m}?type=installments`,
        past: m < thisMonth,
        note: ending.length ? (
          <span className="mt-0.5 block text-xs font-semibold text-ink">
            🎉 {ending.map((e) => e.name).join(", ")} {ending.length === 1 ? "ends" : "end"}
          </span>
        ) : undefined,
      };
    });

  return (
    <div className="space-y-4">
      {active.length > 0 && (
        <section className="flex items-baseline justify-between gap-3 rounded-3xl bg-card p-4 ring-1 ring-line">
          <span>
            <span className="block text-xs font-bold uppercase tracking-wide text-muted">Left to pay</span>
            <span className="text-xs text-muted">
              across {active.length} active plan{active.length === 1 ? "" : "s"}
            </span>
          </span>
          <span className="text-xl font-extrabold tabular-nums">{formatMoney(Math.round(remaining), currency)}</span>
        </section>
      )}

      <Link
        href="/plans/installments/new"
        className="flex items-center justify-center gap-2 rounded-2xl bg-card py-3.5 font-bold text-violet ring-1 ring-line"
      >
        <Plus size={18} /> Add an installment
      </Link>

      {!all.length && <p className="py-8 text-center text-muted">No installments yet. Add a phone, car or loan you pay monthly.</p>}

      {active.map((i) => (
        <PlanCard key={i.id} plan={i} currency={currency} payable={!!i.nextDue && i.nextDue <= today} today={today} />
      ))}

      {monthRows.length > 0 && <MonthList title="Months" rows={monthRows} />}

      {finished.length > 0 && (
        <details className="rounded-3xl bg-card p-4 ring-1 ring-line">
          <summary className="cursor-pointer px-1 font-bold text-muted">Finished ({finished.length})</summary>
          <ul className="mt-2 divide-y divide-line">
            {finished.map((i) => (
              <li key={i.id}>
                <Link href={`/plans/installments/${i.id}`} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{i.name}</span>
                    <span className="block text-xs text-muted">
                      Paid off {monthYear(i.lastDue)}
                      {i.note ? ` · ${i.note}` : ""}
                    </span>
                  </span>
                  <span className="font-bold tabular-nums text-muted">{formatMoney(i.total_amount, currency)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function PlanCard({ plan, currency, payable, today }: { plan: InstallmentStatus; currency: string; payable: boolean; today: string }) {
  const pct = (plan.paidCount / plan.months_total) * 100;
  const overdue = !!plan.nextDue && plan.nextDue < today;
  return (
    <Card className="!px-3.5 !py-3">
      <Link href={`/plans/installments/${plan.id}`} className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate font-bold">{plan.name}</span>
          <span className="block truncate text-xs text-muted">
            {formatMoney(plan.monthly_amount, currency)}/month{plan.note ? ` · ${plan.note}` : ""}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <span className="whitespace-nowrap text-[13px] tabular-nums text-coral">
            Left <span className="font-bold">{formatMoney(plan.remainingAmount, currency)}</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-muted" />
        </span>
      </Link>

      <div className="mt-2 flex items-center gap-2">
        <div
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-2"
          role="progressbar"
          aria-valuenow={plan.paidCount}
          aria-valuemax={plan.months_total}
          aria-label={`${plan.name} paid months`}
        >
          <div className="h-full rounded-full bg-mint" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-xs font-bold tabular-nums">
          {plan.paidCount}/{plan.months_total}
        </span>
      </div>

      <div className="mt-1.5 flex min-h-7 items-center justify-between gap-2 text-xs text-muted">
        <span className="truncate">
          Ends {monthYear(plan.lastDue)}
          {plan.nextDue && !payable ? ` · Next ${shortDate(plan.nextDue)}` : ""}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {plan.paidCount > 0 && (
            <form action={undoInstallmentPayment}>
              <input type="hidden" name="id" value={plan.id} />
              <PendingButton iconOnly aria-label={`Undo last ${plan.name} payment`} className="rounded-full p-1.5 text-muted">
                <Undo2 size={14} />
              </PendingButton>
            </form>
          )}
          {payable && (
            <form action={payInstallment}>
              <input type="hidden" name="id" value={plan.id} />
              <input type="hidden" name="seq" value={plan.nextSeq ?? ""} />
              <PayButton label={`Pay ${monthName(plan.nextDue!)}`} />
            </form>
          )}
        </div>
      </div>
      {overdue && (
        <p className="mt-1 text-xs font-semibold text-coral">
          {monthName(plan.nextDue!)} payment was due {shortDate(plan.nextDue!)}
        </p>
      )}
    </Card>
  );
}
