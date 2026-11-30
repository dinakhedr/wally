"use client";

import { useFormStatus } from "react-dom";
import { Check } from "lucide-react";

/** The green Pay button; disabled while its form is submitting so it can't be sent twice. */
export function PayButton({ label = "Pay", ariaLabel }: { label?: string; ariaLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      aria-label={ariaLabel}
      className="flex items-center gap-1 rounded-full bg-mint px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
    >
      <Check size={14} strokeWidth={3} /> {pending ? "Paying…" : label}
    </button>
  );
}
