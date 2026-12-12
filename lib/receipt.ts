/**
 * Receipt Split: the pure maths, shared by the Receipt screen (live totals)
 * and the server (which recomputes everything before saving).
 *
 * How a receipt is split:
 * - An item is split equally between the people ticked on it, or by units
 *   when you say how many each person had (6 juices: you 4, Rana 2).
 * - Service, tax and discounts follow what each ticked person ordered
 *   (12% service on EGP 200 of food is EGP 24 for that person).
 * - Delivery, tips and other fees are split equally between the people ticked.
 * - Charges tick everyone on the receipt by default.
 * All sums are done in piastres/cents so shares always add up to the total.
 */

export type LineKind = "item" | "delivery" | "service" | "tax" | "tip" | "fee" | "discount";

export const CHARGE_KINDS: LineKind[] = ["delivery", "service", "tax", "tip", "fee", "discount"];

export const LINE_LABEL: Record<LineKind, string> = {
  item: "Item",
  delivery: "Delivery",
  service: "Service",
  tax: "Tax",
  tip: "Tip",
  fee: "Fee",
  discount: "Discount",
};

export const DEFAULT_SERVICE_PCT = 12;
export const DEFAULT_TAX_PCT = 14;

/** Charges split by what each person ordered; the rest are split equally. */
const PROPORTIONAL: LineKind[] = ["service", "tax", "discount"];

export type Line = {
  kind: LineKind;
  name: string;
  amount: number; // discounts are negative; for items, the line total (quantity × unit price)
  personIds: string[];
  /** How many units the line covers (items only). Missing means 1. */
  quantity?: number | null;
  /** Units each ticked person had, in the same order as personIds. Missing means split equally. */
  units?: number[] | null;
};

export type Person = { id: string; name: string; is_me: boolean };

export type Share = { person_id: string; name: string; amount: number };

const cents = (n: number) => Math.round(n * 100);

/** Splits `total` cents across weights, largest remainders first, so it adds up exactly. */
function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length) return [];
  const w = sum > 0 ? weights : weights.map(() => 1);
  const wSum = sum > 0 ? sum : w.length;
  const raw = w.map((x) => (total * x) / wSum);
  const out = raw.map((x) => Math.trunc(x));
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw
    .map((x, i) => ({ i, frac: Math.abs(x - Math.trunc(x)) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  const step = left > 0 ? 1 : -1;
  for (let k = 0; left !== 0; k = (k + 1) % order.length) {
    out[order[k].i] += step;
    left -= step;
  }
  return out;
}

/** True when `units` can be used to split a line between `personIds`. */
export function hasUnits(personIds: string[], units?: number[] | null): units is number[] {
  return (
    Array.isArray(units) &&
    units.length === personIds.length &&
    units.every((u) => Number.isFinite(u) && u >= 0) &&
    units.some((u) => u > 0)
  );
}

/**
 * How an item is shared between the people ticked on it who are on the receipt:
 * by units when given, otherwise equally. Returns the people and their weights.
 */
export function itemWeights(personIds: string[], units: number[] | null | undefined, keep: (id: string) => boolean) {
  const byUnits = hasUnits(personIds, units);
  const ids: string[] = [];
  const weights: number[] = [];
  personIds.forEach((id, i) => {
    if (!keep(id)) return;
    ids.push(id);
    weights.push(byUnits ? units[i] : 1);
  });
  return { ids, weights, byUnits };
}

/** Units given that don't add up to the item's quantity, e.g. 5 of 6. Null when fine. */
export function unitsMismatch(line: Pick<Line, "personIds" | "quantity" | "units">): { given: number; quantity: number } | null {
  if (!line.units) return null;
  const quantity = line.quantity ?? 1;
  const given = line.units.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  return Math.abs(given - quantity) < 0.001 && hasUnits(line.personIds, line.units) ? null : { given, quantity };
}

/** "6" or "1.5", for showing a quantity. */
export const formatQty = (n: number) => String(Math.round(n * 1000) / 1000);

export function splitReceipt(lines: Line[], people: Person[]): { shares: Share[]; total: number; unassigned: number } {
  const ids = people.map((p) => p.id);
  const byId = new Map<string, number>(ids.map((id) => [id, 0]));
  const itemsOf = new Map<string, number>(ids.map((id) => [id, 0]));
  let unassigned = 0;
  let total = 0;

  const valid = (l: Line) => l.personIds.filter((id) => byId.has(id));

  // 1. Items.
  for (const l of lines) {
    if (l.kind !== "item") continue;
    const amount = cents(l.amount);
    total += amount;
    const { ids: who, weights } = itemWeights(l.personIds, l.units, (id) => byId.has(id));
    if (!who.length) {
      unassigned += 1;
      continue;
    }
    apportion(amount, weights).forEach((c, i) => {
      byId.set(who[i], byId.get(who[i])! + c);
      itemsOf.set(who[i], itemsOf.get(who[i])! + c);
    });
  }

  // 2. Charges.
  for (const l of lines) {
    if (l.kind === "item") continue;
    const amount = cents(l.amount);
    total += amount;
    const who = valid(l);
    if (!who.length) {
      if (amount !== 0) unassigned += 1;
      continue;
    }
    const weights = PROPORTIONAL.includes(l.kind) ? who.map((id) => Math.max(0, itemsOf.get(id)!)) : who.map(() => 1);
    apportion(amount, weights).forEach((c, i) => byId.set(who[i], byId.get(who[i])! + c));
  }

  const shares = people.map((p) => ({ person_id: p.id, name: p.name, amount: byId.get(p.id)! / 100 }));
  return { shares, total: total / 100, unassigned };
}

/** Sum of the item lines, in money (not cents). */
export function itemsSubtotal(lines: Line[]) {
  return lines.filter((l) => l.kind === "item").reduce((n, l) => n + cents(l.amount), 0) / 100;
}

/** Service as a % of the items, and tax (VAT) on items + service, as Egyptian receipts do. */
export function chargeFromPct(kind: "service" | "tax", pct: number, lines: Line[]) {
  const items = itemsSubtotal(lines);
  const service = lines.filter((l) => l.kind === "service").reduce((n, l) => n + l.amount, 0);
  const base = kind === "service" ? items : items + service;
  return Math.round(base * pct) / 100;
}

/** Plain-text summary, for sending to the people you split with. */
/**
 * The text "Share the split" sends: each person's total, then the items they
 * had (a shared item shows their part of it), then their part of service,
 * tax and the other charges, so each person's lines add up to their total.
 */
export function summaryText(opts: {
  vendor: string | null;
  date: string;
  currency: string;
  shares: Share[];
  total: number;
  items?: { kind: LineKind; name: string; amount: number; person_ids: string[]; quantity?: number | null; person_units?: number[] | null }[];
}) {
  const money = (n: number) => `${opts.currency} ${n.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const plain = (n: number) => n.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lines = (opts.items ?? []).filter((l) => l.kind === "item");
  const people = opts.shares.filter((s) => s.amount !== 0);
  const blocks = people.map((s) => {
    const head = `${s.name}: ${money(s.amount)}`;
    if (!lines.length) return head;
    const rows: string[] = [];
    let itemsCents = 0;
    for (const l of lines) {
      const { ids, weights, byUnits } = itemWeights(l.person_ids, l.person_units, (id) => opts.shares.some((x) => x.person_id === id));
      const at = ids.indexOf(s.person_id);
      if (at < 0) continue;
      const part = apportion(cents(l.amount), weights)[at];
      if (part === 0 && byUnits) continue;
      itemsCents += part;
      const qty = Number(l.quantity ?? 1);
      const label =
        byUnits && ids.length > 1
          ? ` (${formatQty(weights[at])} of ${formatQty(qty)})`
          : `${qty > 1 ? ` ×${formatQty(qty)}` : ""}${ids.length > 1 ? ` (shared by ${ids.length})` : ""}`;
      rows.push(`• ${l.name}${label}: ${plain(part / 100)}`);
    }
    const rest = cents(s.amount) - itemsCents;
    if (rest !== 0) rows.push(`• Service, tax and other charges: ${plain(rest / 100)}`);
    return [head, ...rows].join("\n");
  });
  return [`${opts.vendor || "Receipt"} · ${opts.date}`, ...blocks, `Total: ${money(opts.total)}`].join(lines.length ? "\n\n" : "\n");
}

/**
 * Each person gets their own colour, by their place in your people list
 * (you first), so the same person keeps the same colour everywhere.
 * Class names are written out in full so Tailwind keeps them.
 */
// Literal class names so Tailwind picks them up. The first five are the automatic cycle.
export const PERSON_COLORS = {
  sky: { label: "Blue", solid: "bg-sky text-white", dot: "bg-sky", text: "text-sky" },
  coral: { label: "Coral", solid: "bg-coral text-white", dot: "bg-coral", text: "text-coral" },
  mint: { label: "Green", solid: "bg-mint text-white", dot: "bg-mint", text: "text-mint-ink" },
  violet: { label: "Purple", solid: "bg-violet text-white", dot: "bg-violet", text: "text-violet" },
  sun: { label: "Yellow", solid: "bg-sun text-ink", dot: "bg-sun", text: "text-sun" },
  pink: { label: "Pink", solid: "bg-pink-500 text-white", dot: "bg-pink-500", text: "text-pink-500" },
  orange: { label: "Orange", solid: "bg-orange-500 text-white", dot: "bg-orange-500", text: "text-orange-500" },
  teal: { label: "Teal", solid: "bg-teal-500 text-white", dot: "bg-teal-500", text: "text-teal-600" },
  indigo: { label: "Indigo", solid: "bg-indigo-500 text-white", dot: "bg-indigo-500", text: "text-indigo-500" },
  slate: { label: "Grey", solid: "bg-slate-500 text-white", dot: "bg-slate-500", text: "text-slate-500" },
} as const;

export type PersonColorKey = keyof typeof PERSON_COLORS;
export type PersonColor = (typeof PERSON_COLORS)[PersonColorKey];
export const PERSON_COLOR_KEYS = Object.keys(PERSON_COLORS) as PersonColorKey[];
const CYCLE: PersonColorKey[] = ["sky", "coral", "mint", "violet", "sun"];

export const isPersonColor = (v: unknown): v is PersonColorKey => typeof v === "string" && v in PERSON_COLORS;

/**
 * Colour lookup for people, given them in list order. A colour the person picked in
 * Settings wins; otherwise they get the next one in the cycle. Unknown ids continue the cycle.
 */
export function personColors(people: { id: string; color?: string | null }[]): (id: string) => PersonColor {
  const picked = new Map(people.filter((p) => isPersonColor(p.color)).map((p) => [p.id, p.color as PersonColorKey]));
  const index = new Map(people.map((p, i) => [p.id, i]));
  return (id: string) => {
    const own = picked.get(id);
    if (own) return PERSON_COLORS[own];
    if (!index.has(id)) index.set(id, index.size);
    return PERSON_COLORS[CYCLE[index.get(id)! % CYCLE.length]];
  };
}

// ─── Receipt dates ───────────────────────────────────────────────────────────

const pad2 = (n: number) => String(n).padStart(2, "0");
const isoOf = (y: number, m: number, d: number) => {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? `${y}-${pad2(m)}-${pad2(d)}` : null;
};

/**
 * Picks the purchase date from the date as printed on a receipt.
 * Receipts print dates like 12/11/2026, which can mean 12 November or
 * 11 December. Every reading that is a real date not after today is a
 * candidate, and the most recent one wins (people add receipts soon after
 * buying). Falls back to the model's own YYYY-MM-DD reading.
 */
export function pickReceiptDate(printed: string | null | undefined, modelDate: string | null | undefined, today: string): string | null {
  const ok = (iso: string | null) => (iso && iso <= today ? iso : null);
  const candidates: string[] = [];
  const text = String(printed ?? "");
  const thisYear = Number(today.slice(0, 4));
  const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

  // 2026-12-11 or 2026/12/11 (year first is never ambiguous).
  for (const m of text.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    const iso = ok(isoOf(Number(m[1]), Number(m[2]), Number(m[3])));
    if (iso) candidates.push(iso);
  }
  // 11/12/2026, 12-11-26, or 11/12 with no year: try day-month and month-day.
  if (!candidates.length) {
    for (const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?\b/g)) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const years = m[3] ? [fullYear(Number(m[3]))] : [thisYear, thisYear - 1];
      for (const y of years)
        for (const [d, mo] of [
          [a, b],
          [b, a],
        ]) {
          const iso = ok(isoOf(y, mo, d));
          if (iso) candidates.push(iso);
        }
      if (candidates.length) break;
    }
  }
  if (candidates.length) return candidates.sort().at(-1)!;
  return /^\d{4}-\d{2}-\d{2}$/.test(modelDate ?? "") ? ok(modelDate!) : null;
}
