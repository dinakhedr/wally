import Link from "next/link";
import { ChevronRight, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { deleteVendor, savePerson, saveVendor, setPersonArchived } from "@/app/receipt-actions";
import { BackHeader } from "@/components/forms/BackHeader";
import { PendingButton } from "@/components/PendingButton";
import { Segmented } from "@/components/Segmented";
import { getCategories } from "@/lib/data";
import { PERSON_COLORS, PERSON_COLOR_KEYS, personColors } from "@/lib/receipt";
import { getReceiptSetup } from "@/lib/receipts-data";
import { requireUser } from "@/lib/supabase/server";
import { NameForm } from "./NameForm";

export default async function ReceiptSettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: t } = await searchParams;
  const tab = t === "vendors" || t === "shops" ? "vendors" : t === "people" ? "people" : "types";
  const { supabase } = await requireUser();
  const categories = await getCategories(supabase);
  const setup = await getReceiptSetup(supabase, categories);

  const header = (
    <>
      <BackHeader href="/settings" title="Receipts" />
      <Segmented
        active={tab}
        tabs={[
          { key: "types", label: "Types", href: "/settings/receipts" },
          { key: "people", label: "People", href: "/settings/receipts?tab=people" },
          { key: "vendors", label: "Vendors", href: "/settings/receipts?tab=vendors" },
        ]}
      />
    </>
  );

  if (!setup.ready) {
    return (
      <>
        {header}
        <p className="mt-4 rounded-3xl bg-card p-5 text-sm text-muted ring-1 ring-line">
          Receipts need a quick database update: run <code className="font-mono text-xs">supabase/migrations/004_receipts.sql</code> in Supabase → SQL Editor.
        </p>
      </>
    );
  }

  const catName = new Map(categories.map((c) => [c.id, `${c.emoji} ${c.name}`]));
  const typeName = new Map(setup.types.map((ty) => [ty.id, `${ty.emoji} ${ty.name}`]));

  if (tab === "types") {
    const shown = setup.types.filter((ty) => !ty.archived);
    const hidden = setup.types.filter((ty) => ty.archived);
    const row = (ty: (typeof setup.types)[number]) => (
      <li key={ty.id}>
        <Link href={`/settings/receipts/types/${ty.id}`} className={`flex items-center gap-3 py-3 ${ty.archived ? "opacity-60" : ""}`}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-soft text-lg" aria-hidden>
            {ty.emoji}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{ty.name}</span>
            <span className="block truncate text-xs text-muted">My share goes to {ty.category_id ? catName.get(ty.category_id) ?? "a hidden category" : "no category yet"}</span>
          </span>
          <ChevronRight size={18} className="text-muted" />
        </Link>
      </li>
    );
    return (
      <>
        {header}
        <Link href="/settings/receipts/types/new" className="mt-4 flex items-center justify-center gap-2 rounded-2xl bg-card py-3.5 font-bold text-sky ring-1 ring-line">
          <Plus size={18} /> Add a receipt type
        </Link>
        <ul className="mt-3 divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">{shown.map(row)}</ul>
        {hidden.length > 0 && (
          <>
            <h2 className="mt-6 px-1 text-sm font-bold uppercase tracking-wide text-muted">Hidden</h2>
            <ul className="mt-2 divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">{hidden.map(row)}</ul>
          </>
        )}
      </>
    );
  }

  if (tab === "vendors") {
    const types = setup.types.filter((ty) => !ty.archived);
    return (
      <>
        {header}
        <div className="mt-4">
          <NameForm action={saveVendor} placeholder="Vendor name, e.g. Carrefour" addLabel="Add a vendor" types={types} />
        </div>
        {setup.vendors.length === 0 ? (
          <p className="mt-3 px-1 text-sm text-muted">Supermarkets, cafes and shops you add here, or type on a receipt, show up as choices on your next receipt.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">
            {[...setup.vendors]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-1 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{v.name}</span>
                    {v.type_id && <span className="block truncate text-xs text-muted">{typeName.get(v.type_id)}</span>}
                  </span>
                  <NameForm action={saveVendor} id={v.id} name={v.name} placeholder="Vendor name" types={types} typeId={v.type_id} />
                  <form action={deleteVendor}>
                    <input type="hidden" name="id" value={v.id} />
                    <PendingButton aria-label={`Delete ${v.name}`} className="rounded-full p-2 text-muted">
                      <Trash2 size={16} />
                    </PendingButton>
                  </form>
                </li>
              ))}
          </ul>
        )}
      </>
    );
  }

  const shown = setup.people.filter((p) => !p.archived);
  const hidden = setup.people.filter((p) => p.archived);
  const colorOf = personColors(setup.people);
  const autoKey = (id: string) => PERSON_COLOR_KEYS.find((k) => PERSON_COLORS[k] === colorOf(id)) ?? null;
  const row = (p: (typeof setup.people)[number]) => (
    <li key={p.id} className={`flex flex-wrap items-center gap-1 py-2 ${p.archived ? "opacity-60" : ""}`}>
      <span aria-hidden className={`mr-1 h-3 w-3 shrink-0 rounded-full ${colorOf(p.id).dot}`} />
      <span className="min-w-0 flex-1 truncate font-semibold">
        {p.name}
        {p.is_me && <span className="ml-2 rounded-full bg-sky-soft px-2 py-0.5 text-[11px] font-bold text-sky">You</span>}
      </span>
      <NameForm action={savePerson} id={p.id} name={p.name} placeholder="Name" color={setup.people.find((x) => x.id === p.id)?.color ?? null} autoColor={autoKey(p.id)} />
      {!p.is_me && (
        <form action={setPersonArchived}>
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="archived" value={String(!p.archived)} />
          <PendingButton aria-label={p.archived ? `Show ${p.name}` : `Hide ${p.name}`} className="rounded-full p-2 text-muted">
            {p.archived ? <Eye size={16} /> : <EyeOff size={16} />}
          </PendingButton>
        </form>
      )}
    </li>
  );
  return (
    <>
      {header}
      <div className="mt-4">
        <NameForm action={savePerson} placeholder="Name, e.g. Rana" addLabel="Add a person" color={null} autoColor={null} />
      </div>
      <p className="mt-3 px-1 text-xs text-muted">People you split receipts with. “You” can be renamed but always stays.</p>
      <ul className="mt-2 divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">{shown.map(row)}</ul>
      {hidden.length > 0 && (
        <>
          <h2 className="mt-6 px-1 text-sm font-bold uppercase tracking-wide text-muted">Hidden</h2>
          <p className="px-1 text-xs text-muted">Not shown on new receipts, but kept on past ones.</p>
          <ul className="mt-2 divide-y divide-line rounded-3xl bg-card px-4 ring-1 ring-line">{hidden.map(row)}</ul>
        </>
      )}
    </>
  );
}
