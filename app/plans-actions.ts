"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { addMonths, nextOccurrence, type Frequency } from "@/lib/plans";
import { getToday } from "@/lib/today";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const FREQUENCIES: Frequency[] = ["weekly", "monthly", "quarterly", "yearly"];

export type FormState = { error?: string } | null;

const amountOf = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

function done(path: string): never {
  revalidatePath("/", "layout");
  redirect(path);
}

/**
 * For Pay and Undo: refresh every screen's figures but stay on the current
 * screen. A redirect here would make the phone load a whole new screen (the
 * pause, then the jump back to the top of Plans).
 */
function refresh() {
  revalidatePath("/", "layout");
}

// ─── Bills ───────────────────────────────────────────────────────────────────

export async function saveBill(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const amount = amountOf(form.get("amount"));
  const frequency = String(form.get("frequency")) as Frequency;
  const nextDue = String(form.get("next_due") ?? "");
  const categoryId = String(form.get("category_id") ?? "") || null;

  if (!name) return { error: "Give the bill a name." };
  if (!(amount > 0)) return { error: "Enter an amount above zero." };
  if (!FREQUENCIES.includes(frequency)) return { error: "Pick how often it repeats." };
  if (!ISO_DATE.test(nextDue)) return { error: "Pick the next due date." };

  const row = { name, amount, frequency, next_due: nextDue, category_id: categoryId };
  const { error } = id
    ? await supabase.from("recurring").update(row).eq("id", id)
    : await supabase.from("recurring").insert(row);
  if (error) return { error: "Couldn’t save. Please try again." };
  done("/plans");
}

export async function deleteBill(form: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("recurring").delete().eq("id", String(form.get("id") ?? ""));
  done("/plans");
}

export async function setBillActive(form: FormData) {
  const { supabase } = await requireUser();
  await supabase
    .from("recurring")
    .update({ active: form.get("active") === "true" })
    .eq("id", String(form.get("id") ?? ""));
  done("/plans");
}

/**
 * Records one occurrence of a bill as paid (or skipped) and moves it on.
 * The form names the occurrence (`due_on`); it is only recorded if it is still
 * the bill's next one and its date has come, so a repeated or double-tapped
 * request can never pay a later month.
 */
export async function settleBill(form: FormData) {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const dueOn = String(form.get("due_on") ?? "");
  const status = form.get("status") === "skipped" ? "skipped" : "paid";
  const [{ data: bill }, today] = await Promise.all([
    supabase.from("recurring").select("amount, frequency, next_due").eq("id", id).single(),
    getToday(),
  ]);
  if (!bill || !ISO_DATE.test(dueOn) || bill.next_due !== dueOn || dueOn > today) return refresh();

  // Both writes depend only on the bill read above, so they go together.
  await Promise.all([
    supabase
      .from("recurring_payments")
      .upsert(
        { recurring_id: id, due_on: bill.next_due, amount: status === "paid" ? bill.amount : 0, status },
        { onConflict: "recurring_id,due_on", ignoreDuplicates: true },
      ),
    supabase
      .from("recurring")
      .update({ next_due: nextOccurrence(bill.next_due, bill.frequency as Frequency) })
      .eq("id", id)
      .eq("next_due", dueOn), // only if nothing else moved it meanwhile
  ]);
  refresh();
}

/** Undo the most recent payment of a bill: deletes it and moves next_due back. */
export async function undoBillPayment(form: FormData) {
  const { supabase } = await requireUser();
  const paymentId = String(form.get("payment_id") ?? "");
  const { data: payment } = await supabase.from("recurring_payments").select("recurring_id, due_on").eq("id", paymentId).single();
  if (payment) {
    await Promise.all([
      supabase.from("recurring_payments").delete().eq("id", paymentId),
      supabase.from("recurring").update({ next_due: payment.due_on }).eq("id", payment.recurring_id),
    ]);
  }
  refresh();
}

// ─── Installments ────────────────────────────────────────────────────────────

export async function saveInstallment(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const note = String(form.get("note") ?? "").trim().slice(0, 200) || null;
  const total = amountOf(form.get("total_amount"));
  const months = Math.round(Number(form.get("months_total")));
  const monthlyRaw = String(form.get("monthly_amount") ?? "").trim();
  const monthly = monthlyRaw ? amountOf(monthlyRaw) : Math.round((total / months) * 100) / 100;
  const firstDue = String(form.get("first_due") ?? "");
  const alreadyPaid = Math.max(0, Math.round(Number(form.get("already_paid") ?? 0)) || 0);

  if (!name) return { error: "Give the installment a name." };
  if (!(total > 0)) return { error: "Enter the total amount." };
  if (!(months >= 1 && months <= 600)) return { error: "Enter how many months (1–600)." };
  if (!(monthly > 0)) return { error: "Enter the monthly amount." };
  if (!ISO_DATE.test(firstDue)) return { error: "Pick the first payment date." };

  const row = { name, note, total_amount: total, monthly_amount: monthly, months_total: months, first_due: firstDue };

  if (id) {
    const { error } = await supabase.from("installments").update(row).eq("id", id);
    if (error) return { error: "Couldn’t save. Please try again." };
    // Paid months follow the (possibly new) first payment date: month N is due
    // first_due + N−1 months.
    const { data: payments } = await supabase.from("installment_payments").select("id, seq, due_on").eq("installment_id", id);
    await Promise.all(
      (payments ?? [])
        .filter((p) => p.due_on !== addMonths(firstDue, p.seq - 1))
        .map((p) => supabase.from("installment_payments").update({ due_on: addMonths(firstDue, p.seq - 1) }).eq("id", p.id)),
    );
    done("/plans?tab=installments");
  }

  const { data: created, error } = await supabase.from("installments").insert(row).select("id").single();
  if (error || !created) return { error: "Couldn’t save. Please try again." };

  // Months already paid before adding it to Wally.
  const paid = Math.min(alreadyPaid, months);
  if (paid > 0) {
    await supabase.from("installment_payments").insert(
      Array.from({ length: paid }, (_, i) => ({
        installment_id: created.id,
        seq: i + 1,
        due_on: addMonths(firstDue, i),
        amount: monthly,
      })),
    );
  }
  done("/plans?tab=installments");
}

export async function deleteInstallment(form: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("installments").delete().eq("id", String(form.get("id") ?? ""));
  done("/plans?tab=installments");
}

/**
 * Marks one month of an installment as paid. The form names the month
 * (`seq`); it is only paid if it is unpaid and its date has come, so a
 * repeated or double-tapped request can never pay a later month.
 */
export async function payInstallment(form: FormData) {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const seq = Math.round(Number(form.get("seq")));
  const { data: plan } = await supabase
    .from("installments")
    .select("monthly_amount, months_total, first_due, payments:installment_payments(seq)")
    .eq("id", id)
    .single();
  if (plan && seq >= 1 && seq <= plan.months_total) {
    const paid = new Set((plan.payments ?? []).map((p: { seq: number }) => p.seq));
    const due = addMonths(plan.first_due, seq - 1);
    // Only the earliest unpaid month can be paid (early is fine), so a
    // repeated or double-tapped request can never pay a later month.
    let next = 1;
    while (paid.has(next)) next++;
    if (seq === next) {
      // (installment_id, seq) is unique, so a duplicate request inserts nothing.
      await supabase.from("installment_payments").insert({ installment_id: id, seq, due_on: due, amount: plan.monthly_amount });
    }
  }
  refresh();
}

/** Removes the latest paid month of an installment. */
export async function undoInstallmentPayment(form: FormData) {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const { data: last } = await supabase
    .from("installment_payments")
    .select("id")
    .eq("installment_id", id)
    .order("seq", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last) await supabase.from("installment_payments").delete().eq("id", last.id);
  refresh();
}
