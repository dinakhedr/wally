"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * A thin bar across the top of the screen from the moment an in-app link is
 * tapped until the next screen shows, so navigation never looks frozen.
 * (Form buttons show their own spinner via PendingButton.)
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [active, setActive] = useState(false);

  // The new screen arrived.
  useEffect(() => setActive(false), [pathname, search]);

  // While a screen loads, the page behind dims a little (see globals.css), so it is clear the tap worked.
  useEffect(() => {
    const root = document.documentElement;
    if (active) root.dataset.navigating = "";
    else delete root.dataset.navigating;
  }, [active]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same screen or #hash
      setActive(true);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Never leave it stuck if a navigation is abandoned.
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setActive(false), 12000);
    return () => clearTimeout(t);
  }, [active]);

  if (!active) return null;
  return (
    <div
      className="fixed inset-x-0 z-[60] h-1 overflow-hidden bg-violet-soft"
      style={{ top: "env(safe-area-inset-top, 0px)" }}
      role="progressbar"
      aria-label="Loading"
    >
      <div className="nav-progress h-full w-1/3 rounded-full bg-violet" />
    </div>
  );
}
