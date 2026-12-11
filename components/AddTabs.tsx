import Link from "next/link";

export type AddTab = "expense" | "income" | "receipt";

const TABS: { key: AddTab; label: string; on: string }[] = [
  { key: "expense", label: "Expense", on: "bg-coral text-white" },
  { key: "income", label: "Income", on: "bg-mint text-white" },
  { key: "receipt", label: "Receipt", on: "bg-sky text-white" },
];

/**
 * Expense · Income · Receipt switch at the top of Add. Expense and Income
 * switch in place when `onPick` is given; otherwise every tab is a link.
 */
export function AddTabs({ active, onPick }: { active: AddTab; onPick?: (tab: "expense" | "income") => void }) {
  return (
    <div className="flex rounded-full bg-card-2 p-1 text-sm font-bold">
      {TABS.map((t) => {
        const cls = `rounded-full px-3.5 py-2 transition min-[380px]:px-4 ${active === t.key ? t.on : "text-muted"}`;
        if (onPick && t.key !== "receipt") {
          const k = t.key;
          return (
            <button key={k} type="button" onClick={() => onPick(k)} aria-pressed={active === k} className={cls}>
              {t.label}
            </button>
          );
        }
        return (
          <Link key={t.key} href={`/add?kind=${t.key}`} replace aria-current={active === t.key ? "page" : undefined} className={cls}>
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
