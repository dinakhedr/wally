import Link from "next/link";
import { PendingLabel } from "./LinkPending";

/**
 * A row of tabs that switch via the URL, so they work without JavaScript.
 * A tapped tab lights up with a spinner straight away while its screen loads.
 * (No full prefetch: it left saves that redirect to these screens stuck on "Saving…".)
 */
export function Segmented({ tabs, active }: { tabs: { href: string; label: string; key: string }[]; active: string }) {
  return (
    <nav className="flex rounded-full bg-card-2 p-1 text-sm font-bold" aria-label="Sections">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.key === active ? "page" : undefined} className="flex-1 rounded-full text-center">
          <PendingLabel
            className={`block rounded-full py-2 transition ${t.key === active ? "bg-card text-ink shadow-sm" : "text-muted"}`}
            pendingClassName="bg-card text-ink shadow-sm"
          >
            {t.label}
          </PendingLabel>
        </Link>
      ))}
    </nav>
  );
}
