"use client";

import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import { TINT } from "@/lib/tint";
import type { Tint } from "@/lib/types";

export type QuickOption = { id: string; name: string; emoji: string; color?: Tint; /** Makes the tile a link instead of a button. */ href?: string };

// Literal class names so Tailwind picks them up.
const ACCENT = {
  violet: { on: "bg-violet-soft ring-2 ring-violet", link: "text-violet" },
  sky: { on: "bg-sky-soft ring-2 ring-sky", link: "text-sky" },
} as const;

/** Slots in the grid: 5 across, 2 rows. The last slot is the "All" tile when there are more. */
export const QUICK_SLOTS = 10;

const TILE = "flex min-w-0 flex-col items-center gap-1 rounded-2xl px-0.5 pb-1.5 pt-1.5 transition active:scale-95 active:bg-card-2";

/**
 * Compact picker for the Add screens: small round icons in a 5-column grid with a short
 * name under each, in place of the large two-column rows. Used for expense and income
 * categories, and for receipt types.
 */
export function QuickPicker({
  title,
  options,
  selectedId,
  onPick,
  onMore,
  moreHref,
  moreLabel = "All",
  action,
  accent = "violet",
  empty,
}: {
  title: string;
  options: QuickOption[]; // already in the order to show (most recent first)
  selectedId: string | null;
  onPick?: (id: string) => void;
  /** Opens the full list. When set, the last slot becomes an "All" tile. */
  onMore?: () => void;
  /** Same as onMore, as a link (for pages without client state, like Home). */
  moreHref?: string;
  moreLabel?: string;
  /** Optional link on the right of the title, e.g. Edit. */
  action?: { href: string; label: string; icon?: React.ReactNode };
  accent?: keyof typeof ACCENT;
  empty?: string;
}) {
  const a = ACCENT[accent];
  const hasMore = Boolean(onMore || moreHref);
  const room = hasMore ? QUICK_SLOTS - 1 : QUICK_SLOTS;
  const shown = options.slice(0, room);
  // Keep the picked option visible even if it came from the full list.
  const picked = options.find((o) => o.id === selectedId);
  if (picked && !shown.some((o) => o.id === picked.id) && shown.length) shown[shown.length - 1] = picked;

  return (
    <div className="rounded-3xl bg-card px-1.5 pb-1.5 pt-2 ring-1 ring-line">
      <div className="flex items-baseline justify-between px-2 pb-1">
        <span className="text-xs font-bold uppercase tracking-wide text-muted">{title}</span>
        {action && (
          <Link href={action.href} className={`flex items-center gap-1 text-sm font-bold ${a.link}`}>
            {action.icon} {action.label}
          </Link>
        )}
      </div>
      <div className="grid grid-cols-5 gap-0.5">
        {shown.map((o) => {
          const on = o.id === selectedId;
          const body = (
            <>
              <span
                aria-hidden
                className={`flex h-9 w-9 items-center justify-center rounded-full text-lg ${TINT[o.color ?? "violet"]?.soft ?? TINT.violet.soft}`}
              >
                {o.emoji}
              </span>
              <span className="w-full truncate text-center text-[10px] font-semibold leading-tight">{o.name}</span>
            </>
          );
          const cls = `${TILE} ${on ? a.on : ""}`;
          return o.href ? (
            <Link key={o.id} href={o.href} title={o.name} className={cls}>
              {body}
            </Link>
          ) : (
            <button key={o.id} type="button" onClick={() => onPick?.(o.id)} aria-pressed={on} title={o.name} className={cls}>
              {body}
            </button>
          );
        })}
        {hasMore &&
          (() => {
            const body = (
              <>
                <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-card-2">
                  <LayoutGrid size={18} />
                </span>
                <span className="w-full truncate text-center text-[10px] font-semibold leading-tight">{moreLabel}</span>
              </>
            );
            return moreHref ? (
              <Link href={moreHref} className={`${TILE} text-muted`}>
                {body}
              </Link>
            ) : (
              <button type="button" onClick={onMore} className={`${TILE} text-muted`}>
                {body}
              </button>
            );
          })()}
      </div>
      {!options.length && empty && <p className="px-2 py-3 text-sm text-muted">{empty}</p>}
    </div>
  );
}
