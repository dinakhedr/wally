import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { deleteReceipt } from "@/app/receipt-actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { BackHeader } from "@/components/forms/BackHeader";
import { Toast } from "@/components/Toast";
import { getProfile } from "@/lib/data";
import { formatMoney, parseISODate } from "@/lib/format";
import { LINE_LABEL, formatQty, hasUnits, personColors, splitParts, type LineKind } from "@/lib/receipt";
import { requireUser } from "@/lib/supabase/server";
import { ShareSplit } from "./ShareSplit";

type Item = {
  id: string;
  kind: LineKind;
  name: string;
  amount: number;
  person_ids: string[];
  quantity?: number | null; // from migration 006
  person_units?: number[] | null;
};

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; updated?: string }> }) {
  const [{ id }, { saved, updated }] = await Promise.all([params, searchParams]);
  const { supabase, user } = await requireUser();
  const [profile, { data: receipt }, { data: itemRows }, { data: peopleRows }] = await Promise.all([
    getProfile(supabase, user.id),
    supabase
      .from("receipts")
      .select("id, vendor_name, purchased_on, total, shares, note, expense_id, type:receipt_types(name, emoji)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("receipt_items").select("*").eq("receipt_id", id).order("position"),
    supabase.from("people").select("*").order("is_me", { ascending: false }).order("sort_order").order("name"),
  ]);
  if (!receipt) notFound();

  const currency = profile.currency;
  const total = Number(receipt.total);
  const shares = ((receipt.shares ?? []) as { person_id: string; name: string; amount: number }[]).map((s) => ({ ...s, amount: Number(s.amount) }));
  const colorOf = personColors((peopleRows ?? []) as { id: string; color?: string | null }[]);
  const meId = ((peopleRows ?? []) as { id: string; is_me: boolean }[]).find((p) => p.is_me)?.id ?? null;
  const nameOf = new Map(shares.map((s) => [s.person_id, s.name]));
  const items = ((itemRows ?? []) as Item[]).map((i) => ({
    ...i,
    amount: Number(i.amount),
    quantity: i.quantity == null ? null : Number(i.quantity),
    person_units: Array.isArray(i.person_units) ? i.person_units.map(Number) : null,
  }));
  const lineItems = items.filter((i) => i.kind === "item");
  const itemsTotal = lineItems.reduce((sum, i) => sum + i.amount, 0);
  const CHARGE_ORDER: LineKind[] = ["service", "tax", "delivery", "discount", "tip", "fee"];
  const charges = items.filter((i) => i.kind !== "item").sort((a, b) => CHARGE_ORDER.indexOf(a.kind) - CHARGE_ORDER.indexOf(b.kind));
  const type = (Array.isArray(receipt.type) ? receipt.type[0] : receipt.type) as { name: string; emoji: string } | null;
  const dateText = parseISODate(receipt.purchased_on).toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  /** "Me 4 · Rana 2" for an item split by units. */
  const whoUnits = (i: (typeof items)[number]) =>
    hasUnits(i.person_ids, i.person_units)
      ? i.person_ids
          .map((p, at) => (nameOf.has(p) && i.person_units![at] > 0 ? `${nameOf.get(p)} ${formatQty(i.person_units![at])}` : null))
          .filter(Boolean)
          .join(" · ")
      : null;
  const who = (ids: string[]) => {
    const names = ids.map((p) => nameOf.get(p)).filter(Boolean);
    return names.length === shares.length && shares.length > 1 ? "Everyone" : names.join(", ");
  };

  return (
    <>
      <BackHeader href="/receipts" title={receipt.vendor_name || type?.name || "Receipt"}>
        <Link
          href={`/receipts/${receipt.id}/edit`}
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-full bg-sky-soft px-3 py-1.5 text-sm font-bold text-sky"
        >
          <Pencil size={14} /> Edit
        </Link>
      </BackHeader>
      <p className="-mt-2 mb-4 px-1 text-sm text-muted">
        {type ? `${type.emoji} ${type.name} · ` : ""}
        {dateText}
      </p>

      <section className="rounded-3xl bg-card p-4 ring-1 ring-line">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-bold uppercase tracking-wide text-muted">Split</span>
          <span className="text-lg font-extrabold tabular-nums">{formatMoney(total, currency)}</span>
        </div>
        <ul className="mt-2 space-y-1.5">
          {shares.map((s) => (
            <li key={s.person_id} className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-semibold">
                <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${colorOf(s.person_id).dot}`} />
                {s.name}
              </span>
              <span className="font-bold tabular-nums">{formatMoney(s.amount, currency)}</span>
            </li>
          ))}
        </ul>
        {receipt.expense_id && (
          <p className="mt-3 text-xs text-muted">
            Your share is in{" "}
            <Link href={`/activity?month=${receipt.purchased_on.slice(0, 7)}`} className="font-semibold text-violet">
              Activity for {parseISODate(receipt.purchased_on).toLocaleDateString("en", { month: "long", year: "numeric" })}
            </Link>
            .
          </p>
        )}
      </section>

      <div className="mt-3">
        <ShareSplit
          summary={{ title: receipt.vendor_name || type?.name || "Receipt", date: dateText, currency, total, parts: splitParts(shares, items) }}
          colors={Object.fromEntries(shares.map((s) => [s.person_id, { dot: colorOf(s.person_id).dot, hex: colorOf(s.person_id).hex }]))}
          meId={meId}
        />
      </div>

      <section className="mt-3 rounded-3xl bg-card px-4 pb-2 pt-3 ring-1 ring-line">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Items</h2>
          <span className="text-sm font-bold tabular-nums">{formatMoney(itemsTotal, currency)}</span>
        </div>
        <ul className="divide-y divide-line">
          {lineItems.map((i) => (
            <li key={i.id} className="flex items-baseline gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span dir="auto" className="block truncate text-sm font-semibold">
                  {i.name}
                  {i.quantity && i.quantity !== 1 ? <span className="font-bold text-sky"> ×{formatQty(i.quantity)}</span> : null}
                </span>
                <span className="block truncate text-xs text-muted">{whoUnits(i) ?? who(i.person_ids)}</span>
              </span>
              <span className="text-right">
                <span className="block text-sm font-bold tabular-nums">{formatMoney(i.amount, currency)}</span>
                {i.quantity && i.quantity !== 1 ? (
                  <span className="block text-[11px] text-muted tabular-nums">{formatMoney(i.amount / i.quantity, currency)} each</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {charges.length > 0 && (
        <section className="mt-3 rounded-3xl bg-card px-4 pb-2 pt-3 ring-1 ring-line">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Service, tax and other charges</h2>
          </div>
          <ul className="divide-y divide-line">
            {charges.map((i) => (
              <li key={i.id} className="flex items-baseline gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate text-sm font-semibold">
                    {LINE_LABEL[i.kind]}
                    {i.name && i.name !== LINE_LABEL[i.kind] ? ` · ${i.name}` : ""}
                  </span>
                  <span className="block truncate text-xs text-muted">{who(i.person_ids)}</span>
                </span>
                <span className={`text-sm font-bold tabular-nums ${i.kind === "discount" ? "text-mint-ink" : ""}`}>
                  {i.kind === "discount" ? "−" : ""}
                  {formatMoney(Math.abs(i.amount), currency)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {receipt.note && <p className="mt-3 px-1 text-sm text-muted">{receipt.note}</p>}

      <div className="mt-4">
        <ConfirmButton action={deleteReceipt} id={receipt.id} message="Delete this receipt? Your share will also be removed from your expenses.">
          <Trash2 size={18} /> Delete receipt
        </ConfirmButton>
      </div>

      {saved && <Toast message="Receipt saved" />}
      {updated && <Toast message="Receipt updated" />}
    </>
  );
}
