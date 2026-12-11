import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category } from "./types";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type ReceiptType = { id: string; name: string; emoji: string; category_id: string | null; sort_order: number; archived: boolean };
export type Vendor = { id: string; name: string; type_id: string | null; last_used_at: string | null };
export type SplitPerson = { id: string; name: string; is_me: boolean; sort_order: number; archived: boolean };

export type ReceiptSetup =
  | { ready: false }
  | { ready: true; types: ReceiptType[]; vendors: Vendor[]; people: SplitPerson[] };

// Starter receipt types and the expense category (by name) each one files your share under.
const STARTER_TYPES: { name: string; emoji: string; category: string }[] = [
  { name: "Grocery", emoji: "🛒", category: "Groceries" },
  { name: "Cafe", emoji: "☕", category: "Cafe & Restaurants" },
  { name: "Restaurant", emoji: "🍽️", category: "Cafe & Restaurants" },
  { name: "Food delivery", emoji: "🛵", category: "Cafe & Restaurants" },
  { name: "Shopping", emoji: "🛍️", category: "Shopping" },
  { name: "Pharmacy", emoji: "💊", category: "Health" },
];

/** True when the error means migration 004 hasn't been run yet. */
export const isMissingTable = (error: { code?: string } | null) => error?.code === "42P01" || error?.code === "PGRST205";

/**
 * Receipt types, shops and people for the signed-in user. The first time, it
 * adds the starter types and a "Me" person so the Receipt screen is ready to use.
 */
export async function getReceiptSetup(supabase: SupabaseClient, categories: Category[]): Promise<ReceiptSetup> {
  const load = () =>
    Promise.all([
      supabase.from("receipt_types").select("id, name, emoji, category_id, sort_order, archived").order("sort_order").order("name"),
      supabase.from("receipt_vendors").select("id, name, type_id, last_used_at").order("last_used_at", { ascending: false, nullsFirst: false }).order("name"),
      supabase.from("people").select("id, name, is_me, sort_order, archived").order("is_me", { ascending: false }).order("sort_order").order("name"),
    ]);

  let [types, vendors, people] = await load();
  if ([types, vendors, people].some((r) => isMissingTable(r.error))) return { ready: false };

  let seeded = false;
  if (!types.error && !types.data?.length) {
    const catId = (name: string) => categories.find((c) => c.kind === "expense" && c.name.toLowerCase() === name.toLowerCase())?.id ?? null;
    await supabase
      .from("receipt_types")
      .insert(STARTER_TYPES.map((t, i) => ({ name: t.name, emoji: t.emoji, category_id: catId(t.category), sort_order: i + 1 })));
    seeded = true;
  }
  if (!people.error && !people.data?.some((p: Row) => p.is_me)) {
    await supabase.from("people").insert({ name: "Me", is_me: true, sort_order: 0 });
    seeded = true;
  }
  if (seeded) [types, vendors, people] = await load();

  return {
    ready: true,
    types: (types.data ?? []) as ReceiptType[],
    vendors: (vendors.data ?? []) as Vendor[],
    people: (people.data ?? []) as SplitPerson[],
  };
}

export type SavedReceipt = {
  id: string;
  vendor_name: string | null;
  purchased_on: string;
  total: number;
  shares: { person_id: string; name: string; amount: number }[];
  note: string | null;
  expense_id: string | null;
  created_at: string;
  type: { name: string; emoji: string } | null;
};

export async function getReceipts(supabase: SupabaseClient, limit = 100): Promise<SavedReceipt[] | null> {
  const { data, error } = await supabase
    .from("receipts")
    .select("id, vendor_name, purchased_on, total, shares, note, expense_id, created_at, type:receipt_types(name, emoji)")
    .order("purchased_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (isMissingTable(error)) return null;
  return (data ?? []).map((r: Row) => ({
    ...r,
    total: Number(r.total),
    shares: (r.shares ?? []).map((s: Row) => ({ ...s, amount: Number(s.amount) })),
  })) as SavedReceipt[];
}
