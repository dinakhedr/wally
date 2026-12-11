"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import type { FormState } from "@/app/receipt-actions";

/** Add or rename a shop or a person, in place. */
export function NameForm({
  action,
  id,
  name,
  placeholder,
  addLabel,
  types,
  typeId,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  id?: string;
  name?: string;
  placeholder: string;
  addLabel?: string;
  types?: { id: string; name: string; emoji: string }[];
  typeId?: string | null;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, null);
  const [open, setOpen] = useState(false);

  if (!open) {
    return id ? (
      <button type="button" onClick={() => setOpen(true)} aria-label={`Edit ${name}`} className="rounded-full p-2 text-muted">
        <Pencil size={16} />
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-card py-3.5 font-bold text-sky ring-1 ring-line"
      >
        <Plus size={18} /> {addLabel}
      </button>
    );
  }

  return (
    <form action={formAction} className={`space-y-2 ${id ? "w-full py-2" : "rounded-3xl bg-card p-3 ring-1 ring-line"}`}>
      {id && <input type="hidden" name="id" value={id} />}
      <div className="flex gap-2">
        <input
          name="name"
          autoFocus
          required
          maxLength={60}
          defaultValue={name}
          placeholder={placeholder}
          className="min-w-0 flex-1 rounded-2xl bg-card-2 px-4 py-2.5 outline-none placeholder:text-muted focus:ring-2 focus:ring-sky"
        />
        <button disabled={pending} className="rounded-2xl bg-sky px-4 text-sm font-bold text-white disabled:opacity-60">
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
      {types && (
        <select
          name="type_id"
          defaultValue={typeId ?? ""}
          aria-label="Receipt type"
          className="w-full rounded-2xl bg-card-2 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sky"
        >
          <option value="">No type</option>
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.emoji} {t.name}
            </option>
          ))}
        </select>
      )}
      <div className="flex items-center justify-between px-1">
        {state?.error ? <p className="text-sm font-semibold text-coral">{state.error}</p> : <span />}
        <button type="button" onClick={() => setOpen(false)} className="text-sm font-semibold text-muted">
          Cancel
        </button>
      </div>
    </form>
  );
}
