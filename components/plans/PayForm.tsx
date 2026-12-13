"use client";

import { useOptimistic } from "react";
import { Check } from "lucide-react";

/**
 * The green Pay button. Tapping it shows "Paid" at once and saves in the
 * background; the screen stays where it is and refreshes its figures when the
 * save finishes. If the save does not go through, the button comes back.
 */
export function PayForm({
  action,
  fields,
  label = "Pay",
  ariaLabel,
}: {
  action: (form: FormData) => Promise<void>;
  fields: Record<string, string | number>;
  label?: string;
  ariaLabel?: string;
}) {
  const [paid, markPaid] = useOptimistic(false, () => true);

  if (paid) {
    return (
      <span className="flex items-center gap-1 rounded-full bg-mint-soft px-3 py-1.5 text-xs font-bold text-mint-ink" role="status">
        <Check size={14} strokeWidth={3} /> Paid
      </span>
    );
  }

  return (
    <form
      action={async (form) => {
        markPaid(null);
        await action(form);
      }}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button
        aria-label={ariaLabel}
        className="flex items-center gap-1 rounded-full bg-mint px-3 py-1.5 text-xs font-bold text-white active:scale-95"
      >
        <Check size={14} strokeWidth={3} /> {label}
      </button>
    </form>
  );
}
