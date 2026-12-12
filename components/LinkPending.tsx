"use client";

import { useLinkStatus } from "next/link";

/**
 * Put inside a <Link>, carrying the link's look. While the link's next screen
 * loads, it switches to `pendingClassName` (the chosen look) with a soft pulse,
 * so a tap shows at once instead of waiting for the server.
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
  return <span className={`${className} ${pending ? `${pendingClassName} animate-pulse` : ""}`}>{children}</span>;
}
