import { notFound } from "next/navigation";
import { ReceiptForm, type ReceiptInitial } from "@/app/(app)/add/ReceiptForm";
import { getCategories, getProfile, sortByRecent } from "@/lib/data";
import type { Line, LineKind } from "@/lib/receipt";
import { getReceiptSetup } from "@/lib/receipts-data";
import { requireUser } from "@/lib/supabase/server";
import { getToday } from "@/lib/today";

type ItemRow = {
  kind: LineKind;
  name: string;
  amount: number | string;
  person_ids: string[] | null;
  quantity?: number | string | null; // from migration 006
  person_units?: (number | string)[] | null;
};

/** The Receipt screen, filled in with a saved receipt so it can be changed. */
export default async function EditReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const [profile, categories, today, { data: receipt }, { data: itemRows }] = await Promise.all([
    getProfile(supabase, user.id),
    getCategories(supabase),
    getToday(),
    supabase.from("receipts").select("id, type_id, vendor_name, purchased_on, shares, note, expense_id").eq("id", id).maybeSingle(),
    supabase.from("receipt_items").select("*").eq("receipt_id", id).order("position"),
  ]);
  if (!receipt) notFound();

  const setup = await getReceiptSetup(supabase, categories);
  const shares = (receipt.shares ?? []) as { person_id: string; amount: number | string }[];
  const meId = setup.ready ? setup.people.find((p) => p.is_me)?.id : undefined;

  // The category your share was saved under, from the expense that holds it.
  let categoryId: string | null = null;
  if (receipt.expense_id) {
    const { data: expense } = await supabase.from("expenses").select("category_id").eq("id", receipt.expense_id).maybeSingle();
    categoryId = expense?.category_id ?? null;
  }

  const lines: Line[] = ((itemRows ?? []) as ItemRow[]).map((i) => ({
    kind: i.kind,
    name: i.name,
    amount: Number(i.amount),
    personIds: i.person_ids ?? [],
    quantity: i.quantity == null ? null : Number(i.quantity),
    units: Array.isArray(i.person_units) ? i.person_units.map(Number) : null,
  }));

  const initial: ReceiptInitial = {
    id: receipt.id,
    typeId: receipt.type_id,
    vendorName: receipt.vendor_name ?? "",
    date: receipt.purchased_on,
    categoryId,
    note: receipt.note ?? "",
    peopleIds: shares.map((s) => s.person_id),
    lines,
    myShare: Number(shares.find((s) => s.person_id === meId)?.amount ?? 0),
  };

  return (
    <ReceiptForm
      setup={setup}
      categories={sortByRecent(categories).filter((c) => c.kind === "expense")}
      currency={profile.currency}
      today={today}
      initial={initial}
    />
  );
}
