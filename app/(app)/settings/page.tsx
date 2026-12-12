import { cookies } from "next/headers";
import Link from "next/link";
import { ChevronDown, ChevronRight, FileSpreadsheet, LogOut, ReceiptText, Tags } from "lucide-react";
import { signOut, updateSettings } from "@/app/actions";
import { Card, SectionTitle } from "@/components/Card";
import { DangerZone } from "@/components/DangerZone";
import { ThemePicker } from "@/components/ThemePicker";
import { PageHeader } from "@/components/PageHeader";
import { Toast } from "@/components/Toast";
import { getProfile } from "@/lib/data";
import { CURRENCIES } from "@/lib/format";
import { requireUser } from "@/lib/supabase/server";
import { PendingButton } from "@/components/PendingButton";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const { supabase, user } = await requireUser();
  const [profile, cookieStore] = await Promise.all([getProfile(supabase, user.id), cookies()]);
  const savedTheme = cookieStore.get("theme")?.value;
  const theme = savedTheme === "light" || savedTheme === "dark" ? savedTheme : "system";

  return (
    <>
      <PageHeader title="Settings" subtitle={user.email} profile={profile} />

      <form action={updateSettings}>
        <Card className="!px-4 !py-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Monthly budget</h2>
            <span className="text-xs text-muted">Empty = use income</span>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <label className="relative w-[5.25rem] shrink-0">
              <span className="sr-only">Currency</span>
              <select
                name="currency"
                defaultValue={profile.currency}
                className="w-full appearance-none rounded-2xl bg-card-2 py-2.5 pl-3 pr-7 font-semibold outline-none focus:ring-2 focus:ring-violet"
              >
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            </label>
            <label className="min-w-0 flex-1">
              <span className="sr-only">Monthly budget</span>
              <input
                name="monthly_budget"
                inputMode="decimal"
                defaultValue={profile.monthly_budget ?? ""}
                placeholder="e.g. 20000"
                className="w-full rounded-2xl bg-card-2 px-3 py-2.5 font-bold tabular-nums outline-none focus:ring-2 focus:ring-violet"
              />
            </label>
            <PendingButton pendingLabel="Saving…" className="shrink-0 rounded-2xl bg-violet px-4 py-2.5 font-bold text-white">
              Save
            </PendingButton>
          </div>
          <p className="mt-2 text-xs text-muted">Used for “Left to spend” on Home.</p>
        </Card>
      </form>

      <Card className="mt-4">
        <SectionTitle>Appearance</SectionTitle>
        <ThemePicker initial={theme} />
      </Card>

      <Link href="/settings/categories" className="mt-4 flex items-center gap-4 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-line">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-soft text-violet">
          <Tags size={22} />
        </span>
        <span className="flex-1">
          <span className="block font-bold">Categories & budgets</span>
          <span className="block text-sm text-muted">Add, edit, hide and set budgets</span>
        </span>
        <ChevronRight size={20} className="text-muted" />
      </Link>

      <Link href="/receipts" className="mt-4 flex items-center gap-4 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-line">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-soft text-sky">
          <ReceiptText size={22} />
        </span>
        <span className="flex-1">
          <span className="block font-bold">Receipts</span>
          <span className="block text-sm text-muted">Split receipts, types, shops and people</span>
        </span>
        <ChevronRight size={20} className="text-muted" />
      </Link>

      <Link href="/settings/import" className="mt-4 flex items-center gap-4 rounded-3xl bg-card p-5 shadow-sm ring-1 ring-line">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-mint-soft text-mint">
          <FileSpreadsheet size={22} />
        </span>
        <span className="flex-1">
          <span className="block font-bold">Import from Google Sheet</span>
          <span className="block text-sm text-muted">Bring in your old Expenses Tracker</span>
        </span>
        <ChevronRight size={20} className="text-muted" />
      </Link>

      <form action={signOut} className="mt-4">
        <PendingButton pendingLabel="Signing out…" className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold text-coral ring-1 ring-line">
          <LogOut size={18} /> Sign out
        </PendingButton>
      </form>

      <DangerZone />

      {saved && <Toast message="Saved" />}
    </>
  );
}
