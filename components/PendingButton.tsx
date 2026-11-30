"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";

/**
 * A submit button that disables itself and shows a spinner while its form's
 * action runs, so it can't be pressed twice and you can see it's working.
 */
export function PendingButton({
  children,
  className = "",
  pendingLabel,
  iconOnly = false,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingLabel?: string; iconOnly?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button {...rest} disabled={pending || rest.disabled} aria-busy={pending} className={`${className} disabled:opacity-60`}>
      {pending ? (
        <>
          <LoaderCircle size={iconOnly ? 16 : 18} className="animate-spin" aria-hidden />
          {!iconOnly && (pendingLabel ?? children)}
        </>
      ) : (
        children
      )}
    </button>
  );
}
