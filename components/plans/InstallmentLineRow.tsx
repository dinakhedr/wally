import Link from "next/link";
import { payInstallment } from "@/app/plans-actions";
import { dueLabel, formatMoney, monthName, parseISODate } from "@/lib/format";
import { monthOf } from "@/lib/plans";
import type { InstallmentLine } from "@/lib/schedule";
import { PayForm } from "./PayForm";
import { StatusPill } from "./StatusPill";

const shortDate = (iso: string) => parseISODate(iso).toLocaleDateString("en", { day: "numeric", month: "short" });

export function InstallmentLineRow({ line, currency, today }: { line: InstallmentLine; currency: string; today: string }) {
  const { plan } = line;
  const overdue = !line.paid && line.date < today;
  return (
    <li className="flex items-center gap-3 py-3">
      <Link href={`/plans/installments/${plan.id}`} className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{plan.name}</span>
        <span className={`mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs ${overdue ? "font-semibold text-coral" : "text-muted"}`}>
          {line.paid && <StatusPill />}
          {line.paid ? shortDate(line.date) : line.payable ? dueLabel(line.date) : `Due ${shortDate(line.date)}`}
          {plan.note ? ` · ${plan.note}` : ""}
        </span>
      </Link>
      <span className={`shrink-0 font-bold tabular-nums ${line.paid ? "text-muted" : ""}`}>{formatMoney(line.amount, currency)}</span>
      {line.payable && (
        <PayForm action={payInstallment} fields={{ id: plan.id, seq: line.seq }} ariaLabel={`Pay ${plan.name} for ${monthName(line.date)}`} early={monthOf(line.date) > monthOf(today)} />
      )}
    </li>
  );
}
