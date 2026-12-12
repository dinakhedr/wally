"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

export type Filter = "all" | "expense" | "income" | "receipts";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "expense", label: "Expenses" },
  { value: "income", label: "Income" },
  { value: "receipts", label: "Receipts" },
];

/** The chosen filter's colour: Expenses red, Income green, Receipts blue. */
const FILTER_ON: Record<Filter, string> = {
  all: "bg-violet text-white ring-violet",
  expense: "bg-coral text-white ring-coral",
  income: "bg-mint text-white ring-mint",
  receipts: "bg-sky text-white ring-sky",
};

type Params = { q?: string; month?: string };

function activityHref(params: Params, type: Filter, month = params.month) {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (type !== "all") qs.set("type", type);
  if (month) qs.set("month", month);
  const s = qs.toString();
  return s ? `/activity?${s}` : "/activity";
}

/**
 * Activity's month switcher, search, filters and list. All four lists arrive
 * with the screen, so a filter switches at once, with no trip to the server;
 * the address bar still follows the filter, so a reload keeps it.
 */
export function ActivityView({
  initial,
  params,
  monthLabel,
  prev,
  next,
  totals,
  lists,
}: {
  initial: Filter;
  params: Params;
  monthLabel: string;
  prev: string;
  next: string | null;
  totals: React.ReactNode;
  lists: Record<Filter, React.ReactNode>;
}) {
  const [filter, setFilter] = useState<Filter>(initial);

  const pick = (e: React.MouseEvent<HTMLAnchorElement>, f: Filter) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setFilter(f);
    window.history.replaceState(null, "", activityHref(params, f));
  };

  return (
    <>
      {/* Month switcher + totals */}
      <div className="flex items-center justify-between rounded-3xl bg-card p-2 ring-1 ring-line">
        <Link href={activityHref(params, filter, prev)} aria-label="Previous month" className="rounded-full p-2 text-muted">
          <ChevronLeft size={20} />
        </Link>
        <p className="font-bold">{monthLabel}</p>
        {next ? (
          <Link href={activityHref(params, filter, next)} aria-label="Next month" className="rounded-full p-2 text-muted">
            <ChevronRight size={20} />
          </Link>
        ) : (
          <span className="w-9" />
        )}
      </div>
      {totals}

      {/* Search + filters */}
      <form action="/activity" className="mt-4">
        {params.month && <input type="hidden" name="month" value={params.month} />}
        {filter !== "all" && <input type="hidden" name="type" value={filter} />}
        <label className="flex items-center gap-2 rounded-2xl bg-card px-4 py-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-violet">
          <Search size={18} className="text-muted" />
          <input
            name="q"
            type="search"
            defaultValue={params.q}
            placeholder={filter === "receipts" ? "Search vendors, types, people" : "Search notes, categories, amounts"}
            className="w-full bg-transparent outline-none placeholder:text-muted"
          />
        </label>
      </form>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Show">
        {FILTERS.map((f) => (
          <a
            key={f.value}
            href={activityHref(params, f.value)}
            onClick={(e) => pick(e, f.value)}
            role="tab"
            aria-selected={filter === f.value}
            className={`block rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${filter === f.value ? FILTER_ON[f.value] : "bg-card ring-line"}`}
          >
            {f.label}
          </a>
        ))}
      </div>

      {lists[filter]}
    </>
  );
}
