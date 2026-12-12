import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatMoney } from "@/lib/format";
import type { SavedReceipt } from "@/lib/receipts-data";

/** One saved receipt in a list: type emoji, vendor, a detail line, the total and your share. */
export function ReceiptRow({ receipt, detail, myShare, currency }: { receipt: SavedReceipt; detail: string; myShare: number; currency: string }) {
  const showShare = myShare > 0 && Math.abs(myShare - receipt.total) >= 0.005;
  return (
    <li>
      <Link href={`/receipts/${receipt.id}`} className="flex items-center gap-3 py-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-soft text-lg" aria-hidden>
          {receipt.type?.emoji ?? "🧾"}
        </span>
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate font-semibold">
            {receipt.vendor_name || receipt.type?.name || "Receipt"}
          </span>
          <span className="block truncate text-xs text-muted">{detail}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm font-bold tabular-nums">{formatMoney(receipt.total, currency)}</span>
          {showShare && <span className="block text-xs tabular-nums text-muted">Me {formatMoney(myShare, currency)}</span>}
        </span>
        <ChevronRight size={18} className="shrink-0 text-muted" />
      </Link>
    </li>
  );
}

/** Names of the people with a share in the receipt, "Me" for you. */
export const receiptPeople = (r: SavedReceipt) =>
  r.shares
    .filter((s) => s.amount !== 0)
    .map((s) => s.name)
    .join(", ");
