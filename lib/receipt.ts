/**
 * Receipt Split: the pure maths, shared by the Receipt screen (live totals)
 * and the server (which recomputes everything before saving).
 *
 * How a receipt is split:
 * - An item is split equally between the people ticked on it.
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
  amount: number; // discounts are negative
  personIds: string[];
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
    const who = valid(l);
    if (!who.length) {
      unassigned += 1;
      continue;
    }
    apportion(amount, who.map(() => 1)).forEach((c, i) => {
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
  items?: { kind: LineKind; name: string; amount: number; person_ids: string[] }[];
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
      const ids = l.person_ids.filter((id) => opts.shares.some((x) => x.person_id === id));
      const at = ids.indexOf(s.person_id);
      if (at < 0) continue;
      const part = apportion(cents(l.amount), ids.map(() => 1))[at];
      itemsCents += part;
      rows.push(`• ${l.name}${ids.length > 1 ? ` (shared by ${ids.length})` : ""}: ${plain(part / 100)}`);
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
