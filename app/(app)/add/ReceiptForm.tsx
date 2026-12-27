"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { CalendarDays, ChevronDown, ImagePlus, List, LoaderCircle, Minus, Plus, ScanText, Trash2, UserPlus, X } from "lucide-react";
import { addPerson, addVendor, saveReceipt, updateReceipt } from "@/app/receipt-actions";
import { AddTabs } from "@/components/AddTabs";
import { formatMoney, parseISODate, toISODate } from "@/lib/format";
import {
  DEFAULT_SERVICE_PCT,
  DEFAULT_TAX_PCT,
  LINE_LABEL,
  chargeFromPct,
  formatQty,
  itemsSubtotal,
  personColors,
  splitReceipt,
  unitsMismatch,
  type Line,
  type LineKind,
} from "@/lib/receipt";
import type { ReceiptSetup, SplitPerson, Vendor } from "@/lib/receipts-data";
import type { Category } from "@/lib/types";

type Item = {
  key: number;
  name: string;
  amount: string; // line total, after the item's own discount
  /** Line total before that discount, when the receipt printed one. Shown only, not saved. */
  before?: number | null;
  qty: number;
  personIds: string[];
  /** Units each ticked person had; null splits the item equally. */
  units: Record<string, number> | null;
};
type Charge = {
  key: number;
  kind: Exclude<LineKind, "item">;
  name: string;
  on: boolean;
  /** Service and tax can follow a % of the items; everything else is an amount. */
  mode: "pct" | "amount";
  pct: string;
  amount: string;
  personIds: string[];
};
type Shot = { key: number; file: File; url: string };

/** Shown inside the new vendor box, next to the type list. */
const NEEDS_TYPE = "Pick a receipt type for this vendor.";

let nextKey = 1;
const key = () => nextKey++;
const num = (s: string) => {
  const n = Number(String(s).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};
const money2 = (n: number) => String(Math.round(n * 100) / 100);

/** A saved receipt, to open the Receipt screen filled in for editing. */
export type ReceiptInitial = {
  id: string;
  typeId: string | null;
  vendorName: string;
  date: string;
  categoryId: string | null;
  note: string;
  peopleIds: string[];
  lines: Line[];
  /** Your share as saved, to show how an edit changes it. */
  myShare: number;
};

/**
 * Service or tax as a %, when the saved amount is exactly a whole or one-decimal %
 * of the items (tax: items + service), so it keeps following the items when edited.
 */
function pctOf(kind: "service" | "tax", amount: number, lines: Line[]): string | null {
  const base = kind === "service" ? itemsSubtotal(lines) : chargeFromPct("tax", 100, lines);
  if (base <= 0) return null;
  const pct = Math.round((amount / base) * 1000) / 10;
  return pct > 0 && pct <= 100 && chargeFromPct(kind, pct, lines) === amount ? String(pct) : null;
}

/** The items and charges of a saved receipt, as the screen holds them. */
function fromSaved(initial: ReceiptInitial): { items: Item[]; charges: Charge[] } {
  const items: Item[] = initial.lines
    .filter((l) => l.kind === "item")
    .map((l) => ({
      key: key(),
      name: l.name,
      amount: money2(l.amount),
      qty: l.quantity && l.quantity > 0 ? l.quantity : 1,
      personIds: l.personIds,
      units: l.units && l.units.length === l.personIds.length ? Object.fromEntries(l.personIds.map((p, at) => [p, l.units![at]])) : null,
    }));
  const itemLines = initial.lines.filter((l) => l.kind === "item");
  const service = initial.lines.find((l) => l.kind === "service");
  const charges: Charge[] = [];
  const blank = (kind: Charge["kind"], name: string, pct = ""): Charge => ({
    key: key(), kind, name, on: false, mode: pct ? "pct" : "amount", pct, amount: "", personIds: initial.peopleIds,
  });
  for (const kind of ["service", "tax", "delivery", "tip"] as const) {
    const saved = initial.lines.filter((l) => l.kind === kind);
    const name = LINE_LABEL[kind];
    if (!saved.length) {
      charges.push(blank(kind, name, kind === "service" ? String(DEFAULT_SERVICE_PCT) : kind === "tax" ? String(DEFAULT_TAX_PCT) : ""));
      continue;
    }
    saved.forEach((l, at) => {
      const pct =
        at === 0 && (kind === "service" || kind === "tax") ? pctOf(kind, l.amount, kind === "tax" && service ? [...itemLines, service] : itemLines) : null;
      charges.push({
        key: key(),
        kind,
        name: at === 0 ? name : l.name,
        on: true,
        mode: pct ? "pct" : "amount",
        pct: pct ?? "",
        amount: money2(Math.abs(l.amount)),
        personIds: l.personIds,
      });
    });
  }
  for (const l of initial.lines.filter((x) => x.kind === "fee" || x.kind === "discount")) {
    charges.push({ key: key(), kind: l.kind as "fee" | "discount", name: l.name, on: true, mode: "amount", pct: "", amount: money2(Math.abs(l.amount)), personIds: l.personIds });
  }
  return { items, charges };
}

/** Shrinks a photo to at most 1600px and JPEG, so several fit in one upload. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Why reading failed when the server didn't send its own explanation. */
function readFailure(res: Response): string {
  if (res.redirected) return "You’ve been signed out. Sign in again, then read the receipt.";
  if (res.status === 413) return "Those photos are too large together. Remove one, then tap Read items again.";
  if (res.status === 504) return "Reading took too long and was stopped. Tap Read items to try again.";
  return `Something went wrong in Wally while reading this receipt (error ${res.status}). Tap Read items to try again.`;
}

export function ReceiptForm({
  setup,
  categories,
  currency,
  today,
  initial,
}: {
  setup: ReceiptSetup;
  categories: Category[]; // expense categories, most recent first
  currency: string;
  today: string;
  /** A saved receipt to edit; without it the screen adds a new one. */
  initial?: ReceiptInitial;
}) {
  if (!setup.ready) {
    return (
      <Shell>
        <div className="mt-6 rounded-3xl bg-card p-5 ring-1 ring-line">
          <p className="font-bold">Receipts need a quick database update</p>
          <p className="mt-1 text-sm text-muted">
            Run <code className="font-mono text-xs">supabase/migrations/004_receipts.sql</code> in Supabase → SQL Editor, then come back here.
          </p>
        </div>
      </Shell>
    );
  }
  return <ReceiptEditor setup={setup} categories={categories} currency={currency} today={today} initial={initial} />;
}

function Shell({ children, editing }: { children: React.ReactNode; editing?: string }) {
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-bg">
      <div className="pb-safe mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-4">
        <div className="flex items-center justify-between">
          <Link href={editing ? `/receipts/${editing}` : "/"} aria-label="Close" className="-ml-2 rounded-full p-2 text-muted">
            <X size={24} />
          </Link>
          {editing ? <h1 className="text-lg font-extrabold tracking-tight">Edit receipt</h1> : <AddTabs active="receipt" />}
          <span className="w-10" />
        </div>
        {children}
      </div>
    </div>
  );
}

function ReceiptEditor({
  setup,
  categories,
  currency,
  today,
  initial,
}: {
  setup: Extract<ReceiptSetup, { ready: true }>;
  categories: Category[];
  currency: string;
  today: string;
  initial?: ReceiptInitial;
}) {
  // When editing, a type or person that has since been hidden still shows, as it's on this receipt.
  const types = setup.types.filter((t) => !t.archived || t.id === initial?.typeId);
  const [people, setPeople] = useState<SplitPerson[]>(setup.people.filter((p) => !p.archived || initial?.peopleIds.includes(p.id)));
  const me = people.find((p) => p.is_me) ?? null;

  const [typeId, setTypeId] = useState<string | null>(initial?.typeId ?? null); // comes from the vendor
  const [vendor, setVendor] = useState(initial?.vendorName ?? "");
  const [date, setDate] = useState(initial?.date ?? today);
  const [categoryId, setCategoryId] = useState<string | null>(initial ? initial.categoryId ?? types.find((t) => t.id === initial.typeId)?.category_id ?? null : null);
  const [categoryTouched, setCategoryTouched] = useState(!!initial);
  const [note, setNote] = useState(initial?.note ?? "");

  // Everyone on your list is on a new receipt to start with; an edited one keeps its people.
  const [onReceipt, setOnReceipt] = useState<string[]>(() =>
    initial ? people.filter((p) => initial.peopleIds.includes(p.id)).map((p) => p.id) : people.map((p) => p.id),
  );
  const everyone = onReceipt;
  const [start] = useState(() => (initial ? fromSaved(initial) : null));

  const [items, setItems] = useState<Item[]>(start?.items ?? []);
  const [charges, setCharges] = useState<Charge[]>(() => start?.charges ?? [
    { key: key(), kind: "service", name: "Service", on: true, mode: "pct", pct: String(DEFAULT_SERVICE_PCT), amount: "", personIds: everyone },
    { key: key(), kind: "tax", name: "Tax", on: true, mode: "pct", pct: String(DEFAULT_TAX_PCT), amount: "", personIds: everyone },
    { key: key(), kind: "delivery", name: "Delivery", on: false, mode: "amount", pct: "", amount: "", personIds: everyone },
    { key: key(), kind: "tip", name: "Tip", on: false, mode: "amount", pct: "", amount: "", personIds: everyone },
  ]);

  const [shots, setShots] = useState<Shot[]>([]);
  const [reading, setReading] = useState(false);
  const [readTotal, setReadTotal] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  const [vendors, setVendors] = useState<Vendor[]>(setup.vendors);
  const [newVendor, setNewVendor] = useState("");
  const [newVendorType, setNewVendorType] = useState("");
  const [addingVendor, setAddingVendor] = useState(false);
  const [vendorBusy, setVendorBusy] = useState(false);
  const [newPerson, setNewPerson] = useState("");
  const [addingPerson, setAddingPerson] = useState(false);
  const [personBusy, setPersonBusy] = useState(false);

  const shown = people.filter((p) => onReceipt.includes(p.id));
  const colorOf = personColors(people);
  const defaultItemPeople = () => (me && onReceipt.includes(me.id) ? [me.id] : onReceipt.slice(0, 1));

  // ── Derived lines and the split ──
  const itemLines: Line[] = items.map((i) => ({
    kind: "item",
    name: i.name,
    amount: num(i.amount),
    personIds: i.personIds,
    quantity: i.qty,
    units: i.units ? i.personIds.map((id) => i.units![id] ?? 0) : null,
  }));
  const unitsOff = items.filter((i) => i.units && unitsMismatch({ personIds: i.personIds, quantity: i.qty, units: i.personIds.map((id) => i.units![id] ?? 0) }));
  const lines: Line[] = useMemo(() => {
    const out: Line[] = [...itemLines];
    for (const c of charges) {
      if (!c.on) continue;
      let amount = c.mode === "pct" && (c.kind === "service" || c.kind === "tax") ? chargeFromPct(c.kind, num(c.pct), out) : num(c.amount);
      if (c.kind === "discount") amount = -Math.abs(amount);
      out.push({ kind: c.kind, name: c.name, amount, personIds: c.personIds });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, charges]);
  const split = useMemo(() => splitReceipt(lines, shown), [lines, shown]);
  const subtotal = itemsSubtotal(lines);
  const chargeAmount = (c: Charge) => lines.find((l) => l.kind === c.kind && l.name === c.name)?.amount ?? 0;

  // ── People ──
  function toggleOnReceipt(id: string) {
    if (onReceipt.includes(id)) {
      if (onReceipt.length === 1) return;
      setOnReceipt(onReceipt.filter((x) => x !== id));
      setItems((list) => list.map((i) => withPeople(i, i.personIds.filter((x) => x !== id))));
      setCharges((list) => list.map((c) => ({ ...c, personIds: c.personIds.filter((x) => x !== id) })));
    } else {
      setOnReceipt([...onReceipt, id]);
      // Charges cover everyone on the receipt.
      setCharges((list) => list.map((c) => ({ ...c, personIds: [...c.personIds, id] })));
    }
  }

  async function submitPerson() {
    const name = newPerson.trim();
    if (!name) return;
    setPersonBusy(true);
    const res = await addPerson(name);
    setPersonBusy(false);
    if (!res.person) return setError(res.error ?? "Couldn’t add them.");
    const p = { ...res.person, sort_order: 100, archived: false };
    setPeople((list) => (list.some((x) => x.id === p.id) ? list : [...list, p]));
    if (!onReceipt.includes(p.id)) {
      setOnReceipt((list) => [...list, p.id]);
      setCharges((list) => list.map((c) => ({ ...c, personIds: [...c.personIds, p.id] })));
    }
    setNewPerson("");
    setAddingPerson(false);
    setError(null);
  }

  // ── Vendor ──
  /** The receipt takes its type from the vendor, and the category that type files your share under. */
  function applyType(id: string | null) {
    const t = setup.types.find((x) => x.id === id) ?? null;
    setTypeId(t?.id ?? null);
    if (t) {
      setCategoryId(categories.some((c) => c.id === t.category_id) ? t.category_id : null);
      setCategoryTouched(false);
    } else if (!categoryTouched) setCategoryId(null);
  }

  function applyVendor(v: Pick<Vendor, "name" | "type_id">) {
    setVendor(v.name);
    applyType(v.type_id);
  }

  function pickVendor(value: string) {
    if (value === "__new") return openNewVendor("");
    setAddingVendor(false);
    applyVendor({ name: value, type_id: vendors.find((v) => v.name === value)?.type_id ?? null });
  }

  /** What the receipt had before the new vendor box opened, for Cancel. */
  const beforeNew = useRef({ typeId, categoryId, categoryTouched });

  function openNewVendor(name: string) {
    beforeNew.current = { typeId, categoryId, categoryTouched };
    applyType(null); // the last vendor's type doesn't carry over to the new one
    setNewVendor(name);
    setNewVendorType("");
    setAddingVendor(true);
  }

  function pickNewVendorType(id: string) {
    setNewVendorType(id);
    setError(null);
    applyType(id || null);
  }

  /** Closes the new vendor box and goes back to the vendor picked before it. */
  function cancelNewVendor() {
    setAddingVendor(false);
    setNewVendor("");
    setError(null);
    setTypeId(beforeNew.current.typeId);
    setCategoryId(beforeNew.current.categoryId);
    setCategoryTouched(beforeNew.current.categoryTouched);
  }

  async function submitVendor() {
    const name = newVendor.trim();
    if (!name || vendorBusy) return;
    if (types.length && !newVendorType) return setError(NEEDS_TYPE);
    setVendorBusy(true);
    const res = await addVendor(name, newVendorType || null);
    setVendorBusy(false);
    if (!res.vendor) return setError(res.error ?? "Couldn’t add the vendor.");
    const v = { ...res.vendor, last_used_at: null };
    setVendors((list) => [...list.filter((x) => x.id !== v.id), v]);
    applyVendor(v);
    setNewVendor("");
    setAddingVendor(false);
    setError(null);
  }

  // ── Items ──
  const updateItem = (k: number, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === k ? { ...i, ...patch } : i)));
  /** Changes who's ticked on an item; in a by-units split, a newly ticked person starts at 0 units. */
  const withPeople = (i: Item, personIds: string[]): Item => {
    if (!i.units) return { ...i, personIds };
    const units = Object.fromEntries(personIds.map((p) => [p, i.units![p] ?? 0]));
    return { ...i, personIds, units: personIds.length > 1 ? units : null };
  };
  const toggleItemPerson = (k: number, id: string) =>
    setItems((list) =>
      list.map((i) => (i.key === k ? withPeople(i, i.personIds.includes(id) ? i.personIds.filter((p) => p !== id) : [...i.personIds, id]) : i)),
    );
  /** Starts a by-units split: units shared out as evenly as they go, you first. */
  function splitByUnits(k: number) {
    setItems((list) =>
      list.map((i) => {
        if (i.key !== k) return i;
        const whole = Math.round(i.qty);
        const n = i.personIds.length;
        const units = Object.fromEntries(i.personIds.map((p, at) => [p, Math.floor(whole / n) + (at < whole % n ? 1 : 0)]));
        return { ...i, units };
      }),
    );
  }
  const stepUnits = (k: number, id: string, by: number) =>
    setItems((list) =>
      list.map((i) => (i.key === k && i.units ? { ...i, units: { ...i.units, [id]: Math.max(0, (i.units[id] ?? 0) + by) } } : i)),
    );
  /** Quantity changes keep the line total; the price per unit follows. */
  const stepQty = (k: number, by: number) =>
    setItems((list) => list.map((i) => (i.key === k ? { ...i, qty: Math.max(1, Math.round((i.qty + by) * 1000) / 1000) } : i)));
  const togglePersonOn = <T extends { key: number; personIds: string[] }>(list: T[], k: number, id: string) =>
    list.map((x) => (x.key === k ? { ...x, personIds: x.personIds.includes(id) ? x.personIds.filter((p) => p !== id) : [...x.personIds, id] } : x));
  function addItem() {
    setItems((list) => [...list, { key: key(), name: "", amount: "", qty: 1, personIds: defaultItemPeople(), units: null }]);
  }
  function assignAll(id: string) {
    setItems((list) => list.map((i) => ({ ...i, personIds: [id], units: null })));
  }

  // ── Charges ──
  const updateCharge = (k: number, patch: Partial<Charge>) => setCharges((list) => list.map((c) => (c.key === k ? { ...c, ...patch } : c)));
  function addCharge(kind: "fee" | "discount") {
    setCharges((list) => [
      ...list,
      { key: key(), kind, name: kind === "fee" ? "Fee" : "Discount", on: true, mode: "amount", pct: "", amount: "", personIds: onReceipt },
    ]);
  }

  // ── Screenshots ──
  function addShots(files: FileList | null) {
    if (!files) return;
    const next = Array.from(files)
      .filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name))
      .map((file) => ({ key: key(), file, url: URL.createObjectURL(file) }));
    setShots((list) => [...list, ...next].slice(0, 6));
    setMessage(null);
    setReadError(null);
  }

  async function readShots() {
    if (!shots.length) return;
    if (items.length && !confirm("Replace the items you’ve added with the ones read from the screenshots?")) return;
    setReading(true);
    setError(null);
    setReadError(null);
    setMessage(null);
    try {
      const body = new FormData();
      for (const s of shots) body.append("images", await shrink(s.file), `receipt-${s.key}.jpg`);
      const res = await fetch("/api/receipts/read", { method: "POST", body }).catch(() => {
        throw new Error("The photo didn’t reach Wally. Check your internet, then tap Read items again.");
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.reading) throw new Error(json.error ?? readFailure(res));
      const r = json.reading as {
        vendor: string | null;
        items: { name: string; quantity: number | null; amount: number; before?: number | null }[];
        itemDiscounts?: { count: number; total: number };
        delivery: number | null;
        service: number | null;
        tax: number | null;
        tip: number | null;
        otherFees: number | null;
        discount: number | null;
        total: number | null;
      };
      if (!r.items?.length) throw new Error("The photo was read, but no items were found in it. Make sure the item names and prices are in the picture and in focus.");

      setItems(
        r.items.map((it) => ({
          key: key(),
          name: it.name,
          amount: money2(it.amount),
          before: it.before ?? null,
          qty: it.quantity && it.quantity > 0 ? Math.round(it.quantity * 1000) / 1000 : 1,
          personIds: defaultItemPeople(),
          units: null,
        })),
      );
      if (r.vendor && !vendor) {
        const name = r.vendor.trim().slice(0, 60);
        const known = vendors.find((v) => v.name.toLowerCase() === name.toLowerCase());
        if (known && !categoryTouched) applyVendor(known);
        else {
          setVendor(known?.name ?? name);
          // A vendor you haven't saved yet: offer to add it with its type.
          if (!known) openNewVendor(name);
        }
      }
      // The date always comes from the date picker, never from the receipt.

      // Charges printed on the receipt are used as printed.
      setCharges((list) => {
        const found: Partial<Record<LineKind, number | null>> = { service: r.service, tax: r.tax, delivery: r.delivery, tip: r.tip };
        const next = list.map((c) =>
          c.kind in found
            ? found[c.kind]
              ? { ...c, on: true, mode: "amount" as const, amount: money2(found[c.kind]!) }
              : { ...c, on: false }
            : c,
        );
        const extra: Charge[] = [];
        if (r.otherFees) extra.push({ key: key(), kind: "fee", name: "Fee", on: true, mode: "amount", pct: "", amount: money2(r.otherFees), personIds: onReceipt });
        if (r.discount)
          extra.push({ key: key(), kind: "discount", name: "Discount", on: true, mode: "amount", pct: "", amount: money2(Math.abs(r.discount)), personIds: onReceipt });
        return [...next.filter((c) => !["fee", "discount"].includes(c.kind)), ...extra];
      });
      setReadTotal(r.total ?? null);
      const off = r.itemDiscounts;
      const offNote = off?.count ? ` ${formatMoney(off.total, currency)} of discounts taken off ${off.count === 1 ? "1 item" : `${off.count} items`}.` : "";
      setMessage(`Found ${r.items.length} item${r.items.length === 1 ? "" : "s"}.${offNote} Check them, then tick who each one is for.`);
    } catch (e) {
      setReadError(e instanceof Error ? e.message : "Couldn’t read that receipt.");
    } finally {
      setReading(false);
    }
  }

  // ── Save ──
  const myShare = me ? split.shares.find((s) => s.person_id === me.id)?.amount ?? 0 : 0;
  function save() {
    setError(null);
    if (!items.length) return setError("Add at least one item.");
    if (split.unassigned) return setError(`${split.unassigned} line${split.unassigned === 1 ? " has" : "s have"} nobody ticked.`);
    if (unitsOff.length) return setError(`Units for ${unitsOff[0].name || "an item"} don’t add up to its quantity.`);
    if (myShare > 0 && !categoryId) return setError("Pick a category for your share.");
    startSaving(async () => {
      // A new vendor still in its box is saved with the receipt.
      const vendorName = (addingVendor && newVendor.trim()) || vendor;
      const payload = { typeId, vendorName, date, categoryId, note, peopleIds: onReceipt, lines };
      const res = initial ? await updateReceipt(initial.id, payload) : await saveReceipt(payload);
      if (res?.error) setError(res.error);
    });
  }

  const yesterday = (() => {
    const d = parseISODate(today);
    d.setDate(d.getDate() - 1);
    return toISODate(d);
  })();
  const dateText =
    date === today ? "Today" : date === yesterday ? "Yesterday" : parseISODate(date).toLocaleDateString("en", { day: "numeric", month: "short" });
  const totalOff = readTotal != null && Math.abs(readTotal - split.total) >= 0.5;

  const chip = (selected: boolean, personId: string) =>
    `flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
      selected ? colorOf(personId).solid : "bg-card-2 text-muted"
    }`;
  const Dot = ({ id, on }: { id: string; on: boolean }) =>
    on ? null : <span aria-hidden className={`h-2 w-2 rounded-full ${colorOf(id).dot}`} />;

  const PeopleChips = ({ ids, onToggle }: { ids: string[]; onToggle: (id: string) => void }) => (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((p) => (
        <button key={p.id} type="button" onClick={() => onToggle(p.id)} aria-pressed={ids.includes(p.id)} className={chip(ids.includes(p.id), p.id)}>
          <Dot id={p.id} on={ids.includes(p.id)} />
          {p.name}
        </button>
      ))}
    </div>
  );

  const UnitsSplit = ({ item: i }: { item: Item }) => {
    const ticked = shown.filter((p) => i.personIds.includes(p.id));
    const given = i.units ? ticked.reduce((n, p) => n + (i.units![p.id] ?? 0), 0) : 0;
    const line = itemLines.find((_, at) => items[at].key === i.key);
    const partOf = (id: string) => {
      if (!line) return 0;
      const s = splitReceipt([{ ...line }], ticked).shares.find((x) => x.person_id === id);
      return s?.amount ?? 0;
    };
    const seg = (on: boolean) => `rounded-full px-2.5 py-1 transition ${on ? "bg-sky text-white" : "text-muted"}`;
    return (
      <div className="mt-2 rounded-xl bg-card p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="px-1 text-xs font-bold text-muted">Split {formatQty(i.qty)}</span>
          <div className="flex rounded-full bg-card-2 p-0.5 text-[11px] font-bold">
            <button type="button" aria-pressed={!i.units} onClick={() => updateItem(i.key, { units: null })} className={seg(!i.units)}>
              Equally
            </button>
            <button type="button" aria-pressed={!!i.units} onClick={() => !i.units && splitByUnits(i.key)} className={seg(!!i.units)}>
              By units
            </button>
          </div>
        </div>
        {i.units && (
          <>
            <ul className="mt-1.5 space-y-1">
              {ticked.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2 font-semibold">
                    <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${colorOf(p.id).dot}`} />
                    <span className="truncate">{p.name}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="flex items-center rounded-full bg-card-2">
                      <button type="button" aria-label={`One less for ${p.name}`} onClick={() => stepUnits(i.key, p.id, -1)} className="px-2 py-1 text-sky">
                        <Minus size={12} />
                      </button>
                      <span className="min-w-5 text-center text-xs font-bold tabular-nums">{i.units![p.id] ?? 0}</span>
                      <button type="button" aria-label={`One more for ${p.name}`} onClick={() => stepUnits(i.key, p.id, 1)} className="px-2 py-1 text-sky">
                        <Plus size={12} />
                      </button>
                    </span>
                    <span className="w-20 text-right text-xs text-muted tabular-nums">{formatMoney(partOf(p.id), currency)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className={`mt-1.5 px-1 text-[11px] font-semibold ${given === i.qty ? "text-mint-ink" : "text-sun"}`}>
              {given === i.qty
                ? `All ${formatQty(i.qty)} units shared out`
                : given < i.qty
                  ? `${formatQty(given)} of ${formatQty(i.qty)} units given, ${formatQty(i.qty - given)} left`
                  : `${formatQty(given)} units given, but the item has ${formatQty(i.qty)}`}
            </p>
          </>
        )}
      </div>
    );
  };

  return (
    <Shell editing={initial?.id}>
      <section className="mt-4 rounded-3xl bg-card p-3 ring-1 ring-line">
        {/* Shop + date */}
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <select
              value={addingVendor ? "__new" : vendor}
              onChange={(e) => pickVendor(e.target.value)}
              aria-label="Shop or vendor"
              className={`w-full appearance-none truncate rounded-2xl bg-card-2 py-2.5 pl-4 pr-9 outline-none focus:ring-2 focus:ring-sky ${vendor || addingVendor ? "" : "text-muted"}`}
            >
              <option value="">Choose a vendor</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.name}>
                  {v.name}
                </option>
              ))}
              {vendor && !vendors.some((v) => v.name === vendor) && <option value={vendor}>{vendor}</option>}
              <option value="__new">+ Add a new vendor</option>
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
          </div>
          <label className="relative flex shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl bg-card-2 px-3 text-xs font-bold">
            <CalendarDays size={14} /> {dateText}
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="absolute inset-0 opacity-0" aria-label="Date" />
          </label>
        </div>
        {addingVendor && (
          <>
            <div className="mt-2 flex gap-2">
              <input
                autoFocus={!newVendor}
                value={newVendor}
                maxLength={60}
                onChange={(e) => setNewVendor(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), submitVendor())}
                placeholder="Vendor name, e.g. Carrefour"
                aria-label="New vendor name"
                className="min-w-0 flex-1 rounded-2xl bg-card-2 px-4 py-2.5 outline-none placeholder:text-muted focus:ring-2 focus:ring-sky"
              />
              <button type="button" onClick={cancelNewVendor} aria-label="Cancel" className="px-1 text-muted">
                <X size={18} />
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              <div className="relative min-w-0 flex-1">
                <select
                  value={newVendorType}
                  onChange={(e) => pickNewVendorType(e.target.value)}
                  aria-label="Receipt type"
                  className={`w-full appearance-none truncate rounded-2xl bg-card-2 py-2.5 pl-4 pr-9 outline-none focus:ring-2 focus:ring-sky ${newVendorType ? "" : "text-muted"}`}
                >
                  <option value="">Receipt type</option>
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.emoji} {t.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
              </div>
              <button type="button" onClick={submitVendor} disabled={vendorBusy} className="rounded-2xl bg-sky px-4 text-sm font-bold text-white disabled:opacity-60">
                {vendorBusy ? "Adding…" : "Add"}
              </button>
            </div>
            {error === NEEDS_TYPE && <p className="mt-2 px-1 text-xs font-semibold text-coral">{error}</p>}
          </>
        )}
      </section>

      {/* Screenshots */}
      <section className="mt-3 rounded-3xl bg-card p-3 ring-1 ring-line">
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => (addShots(e.target.files), (e.target.value = ""))} />
        {shots.length > 0 && (
          <div className="no-scrollbar mb-3 flex gap-2 overflow-x-auto">
            {shots.map((s) => (
              <div key={s.key} className="relative shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.url} alt="Receipt screenshot" className="h-24 w-16 rounded-xl object-cover ring-1 ring-line" />
                <button
                  type="button"
                  aria-label="Remove screenshot"
                  onClick={() => setShots((list) => list.filter((x) => x.key !== s.key))}
                  className="absolute -right-1.5 -top-1.5 rounded-full bg-ink p-0.5 text-bg"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={shots.length >= 6}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-card-2 py-3 text-sm font-bold disabled:opacity-50"
          >
            <ImagePlus size={18} /> {shots.length ? "Add more" : "Upload screenshots"}
          </button>
          {shots.length > 0 && (
            <button
              type="button"
              onClick={readShots}
              disabled={reading}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-sky py-3 text-sm font-bold text-white disabled:opacity-60"
            >
              {reading ? <LoaderCircle size={18} className="animate-spin" /> : <ScanText size={18} />} {reading ? "Reading…" : "Read items"}
            </button>
          )}
        </div>
        {message && <p className="mt-2 px-1 text-xs font-semibold text-sky">{message}</p>}
        {readError && (
          <p role="alert" className="mt-2 px-1 text-sm font-semibold text-coral">
            {readError}
          </p>
        )}
      </section>

      {/* People */}
      <section className="mt-3 rounded-3xl bg-card p-3 ring-1 ring-line">
        <div className="px-1 pb-2 text-xs font-bold uppercase tracking-wide text-muted">Who’s on this receipt</div>
        <div className="flex flex-wrap items-center gap-1.5">
          {people.map((p) => (
            <button key={p.id} type="button" onClick={() => toggleOnReceipt(p.id)} aria-pressed={onReceipt.includes(p.id)} className={chip(onReceipt.includes(p.id), p.id)}>
              <Dot id={p.id} on={onReceipt.includes(p.id)} />
              {p.name}
            </button>
          ))}
          {!addingPerson && (
            <button type="button" onClick={() => setAddingPerson(true)} className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold text-sky ring-1 ring-sky/40">
              <UserPlus size={14} /> Add person
            </button>
          )}
        </div>
        {addingPerson && (
          <div className="mt-2 flex gap-2">
            <input
              autoFocus
              value={newPerson}
              maxLength={40}
              onChange={(e) => setNewPerson(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), submitPerson())}
              placeholder="Name, e.g. Rana"
              className="min-w-0 flex-1 rounded-2xl bg-card-2 px-4 py-2.5 outline-none placeholder:text-muted focus:ring-2 focus:ring-sky"
            />
            <button type="button" onClick={submitPerson} disabled={personBusy} className="rounded-2xl bg-sky px-4 text-sm font-bold text-white disabled:opacity-60">
              {personBusy ? "Adding…" : "Add"}
            </button>
            <button type="button" onClick={() => (setAddingPerson(false), setNewPerson(""))} aria-label="Cancel" className="px-1 text-muted">
              <X size={18} />
            </button>
          </div>
        )}
      </section>

      {/* Items */}
      <section className="mt-3 rounded-3xl bg-card p-3 ring-1 ring-line">
        <div className="flex items-baseline justify-between px-1 pb-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted">Items</span>
          {items.length > 1 && shown.length > 1 && (
            <span className="flex items-center gap-1 text-xs text-muted">
              All to
              {shown.map((p) => (
                <button key={p.id} type="button" onClick={() => assignAll(p.id)} className="font-bold text-sky">
                  {p.name}
                </button>
              ))}
            </span>
          )}
        </div>
        {items.length === 0 && (
          <p className="px-1 pb-2 text-sm text-muted">Upload screenshots above to fill in the items, or add them one by one.</p>
        )}
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.key} className={`rounded-2xl bg-card-2 p-2.5 ${i.personIds.length ? "" : "ring-2 ring-sun"}`}>
              <div className="flex gap-2">
                <input
                  value={i.name}
                  onChange={(e) => updateItem(i.key, { name: e.target.value })}
                  placeholder="Item"
                  aria-label="Item name"
                  dir="auto"
                  className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none placeholder:text-muted"
                />
                <input
                  value={i.amount}
                  onChange={(e) => updateItem(i.key, { amount: e.target.value })}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label="Amount"
                  className="w-24 rounded-xl bg-card px-2 py-1 text-right text-sm font-bold tabular-nums outline-none focus:ring-2 focus:ring-sky"
                />
                <button type="button" aria-label="Remove item" onClick={() => setItems((list) => list.filter((x) => x.key !== i.key))} className="text-muted/70">
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                <span className="flex items-center rounded-full bg-card ring-1 ring-line">
                  <button type="button" aria-label="One less" onClick={() => stepQty(i.key, -1)} disabled={i.qty <= 1} className="px-2 py-1 text-sky disabled:text-muted/50">
                    <Minus size={12} />
                  </button>
                  <span className="min-w-5 text-center font-bold text-ink tabular-nums" aria-label="Quantity">
                    {formatQty(i.qty)}
                  </span>
                  <button type="button" aria-label="One more" onClick={() => stepQty(i.key, 1)} className="px-2 py-1 text-sky">
                    <Plus size={12} />
                  </button>
                </span>
                <span className="tabular-nums">{i.qty !== 1 && num(i.amount) ? `× ${formatMoney(num(i.amount) / i.qty, currency)} each` : "Qty"}</span>
              </div>
              {i.before != null && i.amount.trim() !== "" && i.before - num(i.amount) >= 0.005 && (
                <p className="mt-1.5 text-xs text-muted tabular-nums">
                  Before {formatMoney(i.before, currency)} · Discount {formatMoney(i.before - num(i.amount), currency)}
                </p>
              )}
              <div className="mt-2">
                <PeopleChips ids={i.personIds} onToggle={(id) => toggleItemPerson(i.key, id)} />
              </div>
              {i.personIds.length > 1 && Number.isInteger(i.qty) && i.qty > 1 && (
                <UnitsSplit item={i} />
              )}
            </li>
          ))}
        </ul>
        <button type="button" onClick={addItem} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-sm font-bold text-sky ring-1 ring-line">
          <Plus size={16} /> Add item
        </button>
      </section>

      {/* Charges */}
      <section className="mt-3 rounded-3xl bg-card p-3 ring-1 ring-line">
        <div className="flex items-baseline justify-between px-1 pb-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted">Delivery, service, tax & tips</span>
          <span className="text-xs text-muted tabular-nums">Items {formatMoney(subtotal, currency)}</span>
        </div>
        <ul className="space-y-2">
          {charges.map((c) => (
            <li key={c.key} className="rounded-2xl bg-card-2 p-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={c.on}
                  aria-label={`Include ${c.name}`}
                  onClick={() => updateCharge(c.key, { on: !c.on })}
                  className={`relative h-6 w-10 shrink-0 rounded-full transition ${c.on ? "bg-sky" : "bg-line"}`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${c.on ? "left-[1.125rem]" : "left-0.5"}`} />
                </button>
                <span className="min-w-0 flex-1 text-sm font-semibold">{c.kind === "fee" || c.kind === "discount" ? LINE_LABEL[c.kind] : c.name}</span>
                {(c.kind === "service" || c.kind === "tax") && (
                  <button
                    type="button"
                    onClick={() =>
                      updateCharge(c.key, c.mode === "pct" ? { mode: "amount", amount: money2(chargeAmount(c)), on: true } : { mode: "pct", on: true })
                    }
                    className="rounded-lg px-1.5 py-0.5 text-[11px] font-bold text-sky ring-1 ring-sky/40"
                  >
                    {c.mode === "pct" ? "%" : currency}
                  </button>
                )}
                {c.mode === "pct" ? (
                  <span className="flex items-center gap-1 text-sm">
                    <input
                      value={c.pct}
                      onChange={(e) => updateCharge(c.key, { pct: e.target.value, on: true })}
                      inputMode="decimal"
                      aria-label={`${c.name} percent`}
                      className="w-12 rounded-xl bg-card px-2 py-1 text-right font-bold tabular-nums outline-none focus:ring-2 focus:ring-sky"
                    />
                    %
                  </span>
                ) : (
                  <input
                    value={c.amount}
                    onChange={(e) => updateCharge(c.key, { amount: e.target.value, on: true })}
                    inputMode="decimal"
                    placeholder="0"
                    aria-label={`${c.name} amount`}
                    className="w-24 rounded-xl bg-card px-2 py-1 text-right text-sm font-bold tabular-nums outline-none focus:ring-2 focus:ring-sky"
                  />
                )}
                {(c.kind === "fee" || c.kind === "discount") && (
                  <button type="button" aria-label={`Remove ${c.name}`} onClick={() => setCharges((list) => list.filter((x) => x.key !== c.key))} className="text-muted/70">
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
              {c.on && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <PeopleChips ids={c.personIds} onToggle={(id) => setCharges((list) => togglePersonOn(list, c.key, id))} />
                  {c.mode === "pct" && <span className="shrink-0 text-xs font-semibold text-muted tabular-nums">{formatMoney(chargeAmount(c), currency)}</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={() => addCharge("fee")} className="flex flex-1 items-center justify-center gap-1 rounded-2xl py-2 text-xs font-bold text-sky ring-1 ring-line">
            <Plus size={14} /> Other fee
          </button>
          <button type="button" onClick={() => addCharge("discount")} className="flex flex-1 items-center justify-center gap-1 rounded-2xl py-2 text-xs font-bold text-sky ring-1 ring-line">
            <Plus size={14} /> Discount
          </button>
        </div>
        <p className="mt-2 px-1 text-[11px] leading-snug text-muted">
          Service and tax follow what each person ordered (tax is on items + service). Delivery, tips and fees are split equally.
        </p>
      </section>

      {/* Split */}
      <section className="mt-3 rounded-3xl bg-card p-4 ring-1 ring-line">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-bold uppercase tracking-wide text-muted">Split</span>
          <span className="text-lg font-extrabold tabular-nums">{formatMoney(split.total, currency)}</span>
        </div>
        <ul className="mt-2 space-y-1.5">
          {split.shares.map((s) => (
            <li key={s.person_id} className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-semibold">
                <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${colorOf(s.person_id).dot}`} />
                {s.name}
              </span>
              <span className="font-bold tabular-nums">{formatMoney(s.amount, currency)}</span>
            </li>
          ))}
        </ul>
        {readTotal != null && (
          <p className={`mt-2 text-xs font-semibold ${totalOff ? "text-coral" : "text-mint-ink"}`}>
            {totalOff ? `The receipt says ${formatMoney(readTotal, currency)}. Check the items and charges.` : "Matches the receipt’s total."}
          </p>
        )}
        {unitsOff.length > 0 && (
          <p className="mt-2 text-xs font-semibold text-sun">
            Units for {unitsOff.map((i) => i.name || "an item").join(", ")} don’t add up yet.
          </p>
        )}
        {split.unassigned > 0 && (
          <p className="mt-2 text-xs font-semibold text-sun">
            {split.unassigned} line{split.unassigned === 1 ? " has" : "s have"} nobody ticked.
          </p>
        )}

        {initial && Math.abs(myShare - initial.myShare) >= 0.005 && (
          <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-sky">
            <List size={14} className="mt-px shrink-0" />
            {myShare <= 0
              ? "Your share will be removed from Activity."
              : initial.myShare <= 0
                ? `Your share of ${formatMoney(myShare, currency)} will be added to Activity.`
                : `Your share in Activity will change from ${formatMoney(initial.myShare, currency)} to ${formatMoney(myShare, currency)}.`}
          </p>
        )}

        {me && myShare > 0 && (
          <label className="mt-4 block">
            <span className="text-sm font-semibold">Save my share as</span>
            <select
              value={categoryId ?? ""}
              onChange={(e) => (setCategoryId(e.target.value || null), setCategoryTouched(true))}
              className="mt-1 w-full rounded-2xl bg-card-2 px-4 py-3 outline-none focus:ring-2 focus:ring-sky"
            >
              <option value="">Pick a category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-muted">Only your share ({formatMoney(myShare, currency)}) is added to your expenses.</span>
          </label>
        )}
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          placeholder="Note (optional)"
          className="mt-3 w-full rounded-2xl bg-card-2 px-4 py-2.5 text-sm outline-none placeholder:text-muted focus:ring-2 focus:ring-sky"
        />
      </section>

      {error && error !== NEEDS_TYPE && <p className="mt-3 text-center text-sm font-semibold text-coral">{error}</p>}

      <button
        type="button"
        onClick={save}
        disabled={saving || reading || vendorBusy}
        className="mb-4 mt-3 w-full rounded-2xl bg-sky py-4 text-lg font-bold text-white shadow-lg shadow-sky/30 transition active:scale-[.98] disabled:opacity-60"
      >
        {saving ? "Saving…" : initial ? "Save changes" : "Save receipt"}
      </button>
      {initial && (
        <Link href={`/receipts/${initial.id}`} className="-mt-2 mb-4 block py-3 text-center text-sm font-bold text-muted">
          Cancel
        </Link>
      )}
    </Shell>
  );
}
