"use client";

import { useState } from "react";

/**
 * Tabs whose panels all arrive with the screen, so switching is instant and
 * needs no trip to the server. Looks like <Segmented>; the address bar still
 * follows the tab (so a reload keeps it), and the links work without JavaScript.
 */
export function ClientTabs({
  tabs,
  initial,
  panels,
}: {
  tabs: { href: string; label: string; key: string }[];
  initial: string;
  panels: Record<string, React.ReactNode>;
}) {
  const [active, setActive] = useState(initial);

  const pick = (e: React.MouseEvent<HTMLAnchorElement>, t: { key: string; href: string }) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setActive(t.key);
    window.history.replaceState(null, "", t.href);
  };

  return (
    <>
      <nav className="flex rounded-full bg-card-2 p-1 text-sm font-bold" role="tablist" aria-label="Sections">
        {tabs.map((t) => (
          <a
            key={t.key}
            href={t.href}
            onClick={(e) => pick(e, t)}
            role="tab"
            aria-selected={t.key === active}
            className={`block flex-1 rounded-full py-2 text-center transition ${t.key === active ? "bg-card text-ink shadow-sm" : "text-muted"}`}
          >
            {t.label}
          </a>
        ))}
      </nav>
      <div className="mt-4">{panels[active]}</div>
    </>
  );
}
