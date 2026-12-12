"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { CHARGE_KINDS, isPersonColor, splitReceipt, unitsMismatch, type Line, type LineKind } from "@/lib/receipt";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS: LineKind[] = ["item", ...CHARGE_KINDS];
const escapeLike = (s: string) => s.replace(/[%_\\]/g, "\\$&");

export type FormState = { error?: string } | null;

// ─── People ──────────────────────────────────────────────────────────────────

export type AddPersonResult = { person?: { id: string; name: string; is_me: boolean }; error?: string };

/** Adds someone to split with, from the Receipt screen. Reuses a hidden person with the same name. */
export async function addPerson(rawName: string): Promise<AddPersonResult> {
  const { supabase } = await requireUser();
  const name = String(rawName ?? "").trim().slice(0, 40);
  if (!name) return { error: "Type a name." };

  const { data: existing } = await supabase.from("people").select("id, name, is_me, archived").ilike("name", escapeLike(name)).maybeSingle();
  if (existing) {
    if (existing.archived) await supabase.from("people").update({ archived: false }).eq("id", existing.id);
    return { person: { id: existing.id, name: existing.name, is_me: existing.is_me } };
  }
  const { data, error } = await supabase.from("people").insert({ name, sort_order: 100 }).select("id, name, is_me").single();
  if (error || !data) return { error: "Couldn’t add them. Please try again." };
  revalidatePath("/settings/receipts");
  return { person: data };
}

export async function savePerson(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 40);
  if (!name) return { error: "Type a name." };
  const { data: clash } = await supabase.from("people").select("id").ilike("name", escapeLike(name));
  if ((clash ?? []).some((p) => p.id !== id)) return { error: `${name} is already on your list.` };
  const { data: saved, error } = id
    ? await supabase.from("people").update({ name }).eq("id", id).select("id").single()
    : await supabase.from("people").insert({ name, sort_order: 100 }).select("id").single();
  if (error || !saved) return { error: "Couldn’t save. Please try again." };
  // Colour is saved on its own, so names still save if the colour script (005) hasn't been run.
  if (form.has("color")) {
    const raw = String(form.get("color") ?? "");
    const color = isPersonColor(raw) ? raw : null;
    const { error: colorError } = await supabase.from("people").update({ color }).eq("id", saved.id);
    if (colorError) return { error: "The name is saved. To save colours, run the 005_person_color script in Supabase." };
  }
  revalidatePath("/", "layout");
  redirect("/settings/receipts?tab=people");
}

export async function setPersonArchived(form: FormData) {
  const { supabase } = await requireUser();
  await supabase
    .from("people")
    .update({ archived: form.get("archived") === "true" })
    .eq("id", String(form.get("id") ?? ""))
    .eq("is_me", false);
  revalidatePath("/", "layout");
  redirect("/settings/receipts?tab=people");
}

// ─── Receipt types ───────────────────────────────────────────────────────────

export async function saveReceiptType(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 40);
  const emoji = String(form.get("emoji") ?? "").trim().slice(0, 8) || "🧾";
  const categoryId = String(form.get("category_id") ?? "") || null;
  if (!name) return { error: "Give the type a name." };

  const { data: clash } = await supabase.from("receipt_types").select("id").ilike("name", escapeLike(name));
  if ((clash ?? []).some((t) => t.id !== id)) return { error: `You already have a type called “${name}”.` };

  const row = { name, emoji, category_id: categoryId };
  const { error } = id
    ? await supabase.from("receipt_types").update(row).eq("id", id)
    : await supabase.from("receipt_types").insert({ ...row, sort_order: 1000 });
  if (error) return { error: "Couldn’t save. Please try again." };
  revalidatePath("/", "layout");
  redirect("/settings/receipts");
}

export async function setReceiptTypeArchived(form: FormData) {
  const { supabase } = await requireUser();
  await supabase
    .from("receipt_types")
    .update({ archived: form.get("archived") === "true" })
    .eq("id", String(form.get("id") ?? ""));
  revalidatePath("/", "layout");
  redirect("/settings/receipts");
}

export async function deleteReceiptType(form: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("receipt_types").delete().eq("id", String(form.get("id") ?? ""));
  revalidatePath("/", "layout");
  redirect("/settings/receipts");
}

// ─── Shops ───────────────────────────────────────────────────────────────────

export type AddVendorResult = { vendor?: { id: string; name: string; type_id: string | null }; error?: string };

/** Adds a vendor from the Receipt screen's vendor dropdown. Reuses one with the same name. */
export async function addVendor(rawName: string, typeId: string | null): Promise<AddVendorResult> {
  const { supabase } = await requireUser();
  const name = String(rawName ?? "").trim().slice(0, 60);
  if (!name) return { error: "Type a vendor name." };

  const { data: existing } = await supabase.from("receipt_vendors").select("id, name, type_id").ilike("name", escapeLike(name)).maybeSingle();
  if (existing) return { vendor: existing };
  const { data, error } = await supabase
    .from("receipt_vendors")
    .insert({ name, type_id: typeId || null })
    .select("id, name, type_id")
    .single();
  if (error || !data) return { error: "Couldn’t add the vendor. Please try again." };
  revalidatePath("/settings/receipts");
  return { vendor: data };
}

export async function saveVendor(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const typeId = String(form.get("type_id") ?? "") || null;
  if (!name) return { error: "Type the shop’s name." };

  const { data: clash } = await supabase.from("receipt_vendors").select("id").ilike("name", escapeLike(name));
  if ((clash ?? []).some((v) => v.id !== id)) return { error: `${name} is already on your list.` };

  const row = { name, type_id: typeId };
  const { error } = id
    ? await supabase.from("receipt_vendors").update(row).eq("id", id)
    : await supabase.from("receipt_vendors").insert(row);
  if (error) return { error: "Couldn’t save. Please try again." };
  revalidatePath("/", "layout");
  redirect("/settings/receipts?tab=vendors");
}

export async function deleteVendor(form: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("receipt_vendors").delete().eq("id", String(form.get("id") ?? ""));
  revalidatePath("/", "layout");
  redirect("/settings/receipts?tab=vendors");
}

// ─── Receipts ────────────────────────────────────────────────────────────────

export type ReceiptPayload = {
  typeId: string | null;
  vendorName: string;
  date: string;
  categoryId: string | null;
  note: string;
  peopleIds: string[];
  lines: Line[];
};

/** Saves a split receipt; your own share becomes one expense. Everything is recomputed here. */
export async function saveReceipt(payload: ReceiptPayload): Promise<FormState> {
  const { supabase } = await requireUser();
  if (!payload || !Array.isArray(payload.lines) || !Array.isArray(payload.peopleIds)) return { error: "Something went wrong. Please try again." };

  const date = String(payload.date ?? "");
  if (!ISO_DATE.test(date)) return { error: "Pick a date." };
  const vendorName = String(payload.vendorName ?? "").trim().slice(0, 60);
  const note = String(payload.note ?? "").trim().slice(0, 200) || null;

  const lines: Line[] = payload.lines
    .slice(0, 300)
    .map((l) => ({
      kind: (KINDS.includes(l.kind) ? l.kind : "item") as LineKind,
      name: String(l.name ?? "").trim().slice(0, 80),
      amount: Math.round(Number(l.amount) * 100) / 100,
      personIds: Array.isArray(l.personIds) ? l.personIds.map(String).slice(0, 50) : [],
      quantity: Number(l.quantity),
      units: Array.isArray(l.units) ? l.units.slice(0, 50).map(Number) : null,
    }))
    .filter((l) => Number.isFinite(l.amount) && l.amount !== 0)
    .map((l) => {
      const isItem = l.kind === "item";
      const quantity = isItem && Number.isFinite(l.quantity) && l.quantity > 0 && l.quantity < 1e5 ? Math.round(l.quantity * 1000) / 1000 : null;
      const units = isItem && l.units && l.units.length === l.personIds.length && l.personIds.length > 1 ? l.units : null;
      return { ...l, quantity, units, name: l.name || (isItem ? "Item" : l.kind[0].toUpperCase() + l.kind.slice(1)) };
    });

  const badUnits = lines.find((l) => l.units && unitsMismatch(l));
  if (badUnits) return { error: `Units for ${badUnits.name} don’t add up to its quantity.` };

  if (!lines.some((l) => l.kind === "item")) return { error: "Add at least one item." };

  // Only the user's own people (RLS) that were picked for this receipt.
  const { data: peopleRows } = await supabase.from("people").select("id, name, is_me").in("id", payload.peopleIds.slice(0, 50));
  const people = (peopleRows ?? []) as { id: string; name: string; is_me: boolean }[];
  if (!people.length) return { error: "Pick who this receipt is for." };

  const { shares, total, unassigned } = splitReceipt(lines, people);
  if (unassigned) return { error: `${unassigned} line${unassigned === 1 ? " has" : "s have"} nobody ticked.` };
  if (total <= 0) return { error: "The receipt total must be above zero." };
  if (total >= 1e10) return { error: "That total is too large." };

  // Type and its category for your share.
  let typeId: string | null = null;
  let categoryId = payload.categoryId ? String(payload.categoryId) : null;
  if (payload.typeId) {
    const { data: type } = await supabase.from("receipt_types").select("id, category_id").eq("id", String(payload.typeId)).maybeSingle();
    if (type) {
      typeId = type.id;
      categoryId ??= type.category_id;
    }
  }

  const me = people.find((p) => p.is_me);
  const myShare = me ? shares.find((s) => s.person_id === me.id)?.amount ?? 0 : 0;
  if (myShare > 0 && !categoryId) return { error: "Pick a category for your share." };

  // Shop: reuse by name, or add it.
  let vendorId: string | null = null;
  if (vendorName) {
    const { data: found } = await supabase.from("receipt_vendors").select("id, type_id").ilike("name", escapeLike(vendorName)).maybeSingle();
    if (found) {
      vendorId = found.id;
      await supabase
        .from("receipt_vendors")
        .update({ last_used_at: new Date().toISOString(), ...(found.type_id ? {} : { type_id: typeId }) })
        .eq("id", found.id);
    } else {
      const { data: added } = await supabase
        .from("receipt_vendors")
        .insert({ name: vendorName, type_id: typeId, last_used_at: new Date().toISOString() })
        .select("id")
        .single();
      vendorId = added?.id ?? null;
    }
  }

  const { data: receipt, error } = await supabase
    .from("receipts")
    .insert({ type_id: typeId, vendor_id: vendorId, vendor_name: vendorName || null, purchased_on: date, total, shares, note })
    .select("id")
    .single();
  if (error || !receipt) return { error: "Couldn’t save. Please try again." };

  const rows = lines.map((l, i) => ({ receipt_id: receipt.id, position: i, kind: l.kind, name: l.name, amount: l.amount, person_ids: l.personIds }));
  let { error: itemsError } = await supabase
    .from("receipt_items")
    .insert(rows.map((r, i) => ({ ...r, quantity: lines[i].quantity ?? null, person_units: lines[i].units ?? null })));
  // Before migration 006 the quantity columns don't exist: save without them (the split itself is already in receipts.shares).
  if (itemsError && /quantity|person_units/.test(itemsError.message ?? "")) {
    ({ error: itemsError } = await supabase.from("receipt_items").insert(rows));
  }
  if (itemsError) {
    await supabase.from("receipts").delete().eq("id", receipt.id);
    return { error: "Couldn’t save. Please try again." };
  }

  if (myShare > 0) {
    const others = shares.filter((s) => s.person_id !== me!.id && s.amount !== 0).map((s) => s.name);
    const label = `${vendorName || "Receipt"} · my share${others.length ? ` (split with ${others.join(", ")})` : ""}`;
    const { data: expense, error: expenseError } = await supabase
      .from("expenses")
      .insert({ amount: myShare, category_id: categoryId, note: label.slice(0, 200), spent_on: date })
      .select("id")
      .single();
    if (expenseError || !expense) {
      await supabase.from("receipts").delete().eq("id", receipt.id);
      return { error: "Couldn’t save your share. Please try again." };
    }
    await supabase.from("receipts").update({ expense_id: expense.id }).eq("id", receipt.id);
  }

  revalidatePath("/", "layout");
  redirect(`/receipts/${receipt.id}?saved=1`);
}

/** Deletes a receipt and the expense that holds your share of it. */
export async function deleteReceipt(form: FormData) {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const { data } = await supabase.from("receipts").select("expense_id").eq("id", id).maybeSingle();
  await supabase.from("receipts").delete().eq("id", id);
  if (data?.expense_id) await supabase.from("expenses").delete().eq("id", data.expense_id);
  revalidatePath("/", "layout");
  redirect("/receipts");
}
