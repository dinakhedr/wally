"use client";

import { useActionState, useState } from "react";
import { saveReceiptType, type FormState } from "@/app/receipt-actions";
import { Field, inputClass } from "@/components/forms/Field";
import type { Category } from "@/lib/types";

const ICONS = ["🧾", "🛒", "☕", "🍽️", "🛵", "🛍️", "💊", "⛽", "🍔", "🍕", "🥐", "🍰", "🎬", "👕", "🏠", "🎁"];

export function TypeForm({
  type,
  categories,
}: {
  type: { id: string; name: string; emoji: string; category_id: string | null } | null;
  categories: Category[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveReceiptType, null);
  const [emoji, setEmoji] = useState(type?.emoji ?? "🧾");

  return (
    <form action={action} className="space-y-4 rounded-3xl bg-card p-5 ring-1 ring-line">
      {type && <input type="hidden" name="id" value={type.id} />}
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <Field label="Emoji">
          <input name="emoji" maxLength={8} value={emoji} onChange={(e) => setEmoji(e.target.value)} className={`${inputClass} text-center text-xl`} />
        </Field>
        <Field label="Name">
          <input name="name" required maxLength={40} defaultValue={type?.name} placeholder="e.g. Bakery" className={inputClass} />
        </Field>
      </div>
      <Field label="Category for my share" hint="Your share of a receipt of this type is saved under this expense category. You can still change it on each receipt.">
        <select name="category_id" defaultValue={type?.category_id ?? ""} className={inputClass}>
          <option value="">Choose on each receipt</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.emoji} {c.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-8 gap-1.5">
        {ICONS.map((icon) => (
          <button
            key={icon}
            type="button"
            aria-label={`Use ${icon}`}
            aria-pressed={emoji === icon}
            onClick={() => setEmoji(icon)}
            className={`flex aspect-square items-center justify-center rounded-xl text-xl transition active:scale-90 ${
              emoji === icon ? "bg-sky-soft ring-2 ring-sky" : "bg-card-2"
            }`}
          >
            {icon}
          </button>
        ))}
      </div>
      {state?.error && <p className="text-sm font-semibold text-coral">{state.error}</p>}
      <button disabled={pending} className="w-full rounded-2xl bg-sky py-4 font-bold text-white disabled:opacity-60">
        {pending ? "Saving…" : type ? "Save changes" : "Add type"}
      </button>
    </form>
  );
}
