import Link from "next/link";
import { ChevronRight, Plus, Settings2 } from "lucide-react";
import { BackHeader } from "@/components/forms/BackHeader";
import { getProfile } from "@/lib/data";
import { dayLabel, formatMoney } from "@/lib/format";
import { getReceipts } from "@/lib/receipts-data";
import { requireUser } from "@/lib/supabase/server";

export default async function ReceiptsPage() {
  const { supabase, user } = await requireUser();
  const [profile, receipts] = await Promise.all([getProfile(supabase, user.id), getReceipts(supabase)]);

  return (
    <>
      <BackHeader href="/settings" title="Receipts" />
      <div className="flex gap-2">
        <Link href="/add?kind=receipt" className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-sky py-3.5 font-bold text-white">
          <Plus size={18} /> Split a receipt
        </Link>
        <Link href="/settings/receipts" aria-label="Receipt settings" className="flex items-center rounded-2xl px-4 text-sky ring-1 ring-line">
          <Settings2 size={20} />
        </Link>
      </div>

      {receipts === null ? (
        <p className="mt-6 rounded-3xl bg-card p-5 text-sm text-muted ring-1 ring-line">
          Receipts need a quick database update: run <code className="font-mono text-xs">supabase/migrations/004_receipts.sql</code> in Supabase → SQL Editor.
        </p>
      ) : receipts.length === 0 ? (
        <p className="mt-6 px-1 text-sm text-muted">No receipts yet. Tap “Split a receipt” to add your first one.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">
          {receipts.map((r) => (
            <li key={r.id}>
              <Link href={`/receipts/${r.id}`} className="flex items-center gap-3 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-soft text-lg" aria-hidden>
                  {r.type?.emoji ?? "🧾"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.vendor_name || r.type?.name || "Receipt"}</span>
                  <span className="block truncate text-xs text-muted">
                    {dayLabel(r.purchased_on)} · {r.shares.filter((s) => s.amount !== 0).map((s) => s.name).join(", ")}
                  </span>
                </span>
                <span className="text-sm font-bold tabular-nums">{formatMoney(r.total, profile.currency)}</span>
                <ChevronRight size={18} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
