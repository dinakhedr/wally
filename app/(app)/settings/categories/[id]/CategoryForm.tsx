"use client";

import { useActionState, useState } from "react";
import { saveCategory, type CategoryState } from "@/app/category-actions";
import { CategoryBubble } from "@/components/CategoryBubble";
import { Field, inputClass } from "@/components/forms/Field";
import { TINT } from "@/lib/tint";
import type { Category, Kind, Tint } from "@/lib/types";

const COLORS: Tint[] = ["violet", "coral", "mint", "sun", "sky"];

// Icons to pick from; any other emoji can still be typed in the box.
const ICONS = {
  expense: [
    "🛒", "🍽️", "☕", "🍔", "🍕", "🥖", "🍷", "🚬",
    "🚗", "⛽", "🔧", "🚕", "🚌", "✈️", "🅿️", "🧳",
    "🏠", "🔑", "💡", "⚡", "💧", "🔥", "📶", "📱",
    "💻", "📺", "🎬", "🎮", "🎵", "📚", "🎓", "✏️",
    "💊", "🏥", "🏋️", "💅", "💇", "🧴", "👕", "👟",
    "🛍️", "🎁", "🐾", "👶", "🧸", "🛠️", "🧹", "🌿",
    "❤️", "🙏", "🤝", "💸", "💳", "🧾", "🏦", "📦",
  ],
  income: [
    "💼", "💰", "💵", "💶", "🪙", "🏦", "📋", "📈",
    "📊", "⏰", "🎉", "🏆", "🎁", "🔄", "📥", "🤝",
    "🏠", "🔑", "💻", "🎓", "✏️", "🛍️", "🧾", "📦",
  ],
} as const;

export function CategoryForm({ category, kind: initialKind, currency }: { category: Category | null; kind: Kind; currency: string }) {
  const [state, action, pending] = useActionState<CategoryState, FormData>(saveCategory, null);
  // A new category can be either type; an existing one keeps its type (its entries depend on it).
  const [kind, setKind] = useState<Kind>(category?.kind ?? initialKind);
  const [emoji, setEmoji] = useState(category?.emoji ?? (initialKind === "income" ? "💰" : "📦"));
  const [color, setColor] = useState<Tint>(category?.color ?? (initialKind === "income" ? "mint" : "violet"));

  function switchKind(next: Kind) {
    setKind(next);
    // Follow the type's usual look unless the person already changed it.
    if (color === (kind === "income" ? "mint" : "violet")) setColor(next === "income" ? "mint" : "violet");
    if (emoji === (kind === "income" ? "💰" : "📦")) setEmoji(next === "income" ? "💰" : "📦");
  }

  return (
    <form action={action} className="space-y-4 rounded-3xl bg-card p-5 ring-1 ring-line">
      {category && <input type="hidden" name="id" value={category.id} />}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="color" value={color} />
      {!category && (
        <div className="flex rounded-full bg-card-2 p-1 text-sm font-bold" role="radiogroup" aria-label="Type">
          {(["expense", "income"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => switchKind(k)}
              className={`flex-1 rounded-full py-2 transition ${
                kind === k ? (k === "expense" ? "bg-coral text-white" : "bg-mint text-white") : "text-muted"
              }`}
            >
              {k === "expense" ? "Expense" : "Income"}
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-center">
        <CategoryBubble emoji={emoji} color={color} size="lg" />
      </div>
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <Field label="Emoji">
          <input name="emoji" maxLength={8} value={emoji} onChange={(e) => setEmoji(e.target.value)} className={`${inputClass} text-center text-xl`} />
        </Field>
        <Field label="Name">
          <input name="name" required maxLength={40} defaultValue={category?.name} placeholder="e.g. Coffee" className={inputClass} />
        </Field>
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">Icon</legend>
        <div className="mt-2 grid grid-cols-8 gap-1.5">
          {ICONS[kind].map((icon, i) => (
            <button
              key={`${icon}-${i}`}
              type="button"
              aria-label={`Use ${icon}`}
              aria-pressed={emoji === icon}
              onClick={() => setEmoji(icon)}
              className={`flex aspect-square items-center justify-center rounded-xl text-xl transition active:scale-90 ${
                emoji === icon ? "bg-violet-soft ring-2 ring-violet" : "bg-card-2"
              }`}
            >
              {icon}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted">Or type any emoji in the box above.</p>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold">Colour</legend>
        <div className="mt-2 flex gap-3">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={`h-9 w-9 rounded-full ${TINT[c].bg} ${color === c ? "ring-4 ring-offset-2 ring-offset-card ring-line" : ""}`}
            />
          ))}
        </div>
      </fieldset>
      {kind === "expense" && (
        <Field label={`Monthly budget (${currency})`} hint="Optional. Leave empty for no budget.">
          <input name="budget" inputMode="decimal" defaultValue={category?.budget ?? ""} placeholder="e.g. 3000" className={inputClass} />
        </Field>
      )}
      {state?.error && <p className="text-sm font-semibold text-coral">{state.error}</p>}
      <button disabled={pending} className="w-full rounded-2xl bg-violet py-4 font-bold text-white disabled:opacity-60">
        {pending ? "Saving…" : category ? "Save changes" : "Add category"}
      </button>
    </form>
  );
}
