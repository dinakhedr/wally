"use client";

import { useLinkStatus } from "next/link";
import { LoaderCircle } from "lucide-react";

/**
 * Put inside a <Link>, carrying the link's look. While the link's next screen
 * loads, it switches to `pendingClassName` (the chosen look) and shows a small
 * spinning circle, so a tap shows at once instead of waiting for the server.
 */
export function PendingLabel({
  children,
  className,
  pendingClassName,
}: {
  children: React.ReactNode;
  className: string;
  pendingClassName: string;
}) {
  const { pending } = useLinkStatus();
  return (
    <span className={`${className} ${pending ? pendingClassName : ""}`}>
      <span className="inline-flex items-center justify-center gap-1.5">
        {pending && <LoaderCircle size={14} strokeWidth={2.6} className="animate-spin" aria-hidden />}
        {children}
      </span>
    </span>
  );
}
