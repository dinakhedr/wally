"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { formatMoney, parseISODate } from "@/lib/format";
import type { CategoryItem } from "@/lib/insights";

export type CategoryRow = { key: string; name: string; emoji: string; amount: number; diffText: string };

const shortDate = (iso: string) => parseISODate(iso).toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });

/** Categories for a month; tap one to see everything spent in it. */
export function CategoryList({
  rows,
  items,
  currency,
  monthText,
}: {
  rows: CategoryRow[];
  items: Record<string, CategoryItem[]>;
  currency: string;
  monthText: string;
}) {
  const [open, setOpen] = useState<CategoryRow | null>(null);

  return (
    <>
      <ul className="divide-y divide-line text-sm">
        {rows.map((c) => {
          const count = items[c.name]?.length ?? 0;
          return (
            <li key={c.key}>
              <button
                type="button"
                onClick={() => count && setOpen(c)}
                disabled={!count}
                className="flex w-full items-center gap-3 py-2.5 text-left"
              >
                <span aria-hidden>{c.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted tabular-nums">{c.diffText}</span>
                </span>
                <span className="shrink-0 font-bold tabular-nums">{formatMoney(Math.round(c.amount), currency)}</span>
                {count > 0 && <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
      {open && (
        <CategorySheet row={open} list={items[open.name] ?? []} currency={currency} monthText={monthText} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

function CategorySheet({
  row,
  list,
  currency,
  monthText,
  onClose,
}: {
  row: CategoryRow;
  list: CategoryItem[];
  currency: string;
  monthText: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`${row.name} in ${monthText}`}
        onClick={(e) => e.stopPropagation()}
        className="pb-safe flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-[28px] bg-card px-5 pt-3"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" aria-hidden />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-extrabold">
              {row.emoji} {row.name}
            </h2>
            <p className="text-sm text-muted">
              {monthText} · {list.length} item{list.length === 1 ? "" : "s"} ·{" "}
              <b className="text-ink">{formatMoney(Math.round(row.amount), currency)}</b>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full bg-card-2 p-2 text-muted">
            <X size={18} />
          </button>
        </div>
        <ul className="mt-3 mb-6 divide-y divide-line overflow-y-auto">
          {list.map((it) => {
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{it.title}</span>
                  <span className="block text-xs text-muted">
                    {shortDate(it.date)}
                    {it.detail ? ` · ${it.detail}` : ""}
                  </span>
                </span>
                <span className="shrink-0 font-bold tabular-nums">{formatMoney(it.amount, currency)}</span>
              </>
            );
            return (
              <li key={it.key}>
                {it.href ? (
                  <Link href={it.href} className="flex items-center gap-3 py-3">
                    {body}
                    <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
