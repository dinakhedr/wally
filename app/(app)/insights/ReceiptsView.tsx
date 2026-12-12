import Link from "next/link";
import { Plus } from "lucide-react";
import { ReceiptRow, receiptPeople } from "@/components/ReceiptRow";
import { dayLabel, formatMoney, parseISODate } from "@/lib/format";
import { monthLabel } from "@/lib/plans";
import { personColors } from "@/lib/receipt";
import { myShareOf, receiptTotals, type SavedReceipt, type SplitPerson } from "@/lib/receipts-data";

/** Insights → Receipts: this month's receipt totals, then every scanned receipt grouped by month. */
export function ReceiptsView({
  receipts,
  people,
  thisMonth,
  today,
  currency,
}: {
  receipts: SavedReceipt[] | null;
  people: SplitPerson[];
  thisMonth: string;
  today: string;
  currency: string;
}) {
  if (receipts === null) {
    return (
      <p className="rounded-3xl bg-card p-5 text-sm text-muted ring-1 ring-line">
        Receipts need a quick database update: run <code className="font-mono text-xs">supabase/migrations/004_receipts.sql</code> in Supabase → SQL Editor.
      </p>
    );
  }

  const meId = people.find((p) => p.is_me)?.id;
  const colorOf = personColors(people);
  const current = receipts.filter((r) => r.purchased_on.startsWith(thisMonth));
  const t = receiptTotals(current, meId);
  const now = parseISODate(today);

  const months = new Map<string, SavedReceipt[]>();
  for (const r of receipts) {
    const m = r.purchased_on.slice(0, 7);
    months.set(m, [...(months.get(m) ?? []), r]);
  }

  return (
    <>
      <section className="rounded-3xl bg-card p-4 ring-1 ring-line">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-bold uppercase tracking-wide text-muted">{monthLabel(thisMonth, { year: true })} so far</span>
          <span className="text-xs text-muted">
            {current.length} receipt{current.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3">
          {(
            [
              ["Total", t.total],
              ["My share", t.mine],
              ["Others", t.others],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="min-w-0">
              <span className="block text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
              <span className="block truncate text-[17px] font-extrabold tabular-nums">{formatMoney(Math.round(value), currency)}</span>
            </div>
          ))}
        </div>
        {t.total > 0 && t.byPerson.length > 0 && (
          <>
            <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {t.byPerson.map(([id, p]) => (
                <span key={id} className={colorOf(id).dot} style={{ flex: p.amount }} />
              ))}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted">
              {t.byPerson.map(([id, p]) => (
                <li key={id} className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${colorOf(id).dot}`} aria-hidden />
                  {p.name}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <Link href="/add?kind=receipt" className="flex items-center justify-center gap-2 rounded-2xl bg-sky py-3.5 font-bold text-white">
        <Plus size={18} /> Split a receipt
      </Link>

      {receipts.length === 0 ? (
        <p className="px-1 text-sm text-muted">No receipts yet. Tap “Split a receipt” to scan your first one.</p>
      ) : (
        [...months].map(([m, list]) => (
          <section key={m}>
            <div className="mb-1 flex justify-between px-1 text-sm font-bold text-muted">
              <h2>{monthLabel(m, { year: true })}</h2>
              <span className="tabular-nums">{formatMoney(list.reduce((n, r) => n + r.total, 0), currency)}</span>
            </div>
            <ul className="divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">
              {list.map((r) => (
                <ReceiptRow
                  key={r.id}
                  receipt={r}
                  currency={currency}
                  myShare={myShareOf(r, meId)}
                  detail={[dayLabel(r.purchased_on, now), receiptPeople(r)].filter(Boolean).join(" · ")}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
