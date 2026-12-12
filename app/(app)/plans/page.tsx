import { ClientTabs } from "@/components/ClientTabs";
import { PageHeader } from "@/components/PageHeader";
import { getBills, getInstallments, getProfile } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";
import { timer } from "@/lib/timing";
import { getToday } from "@/lib/today";
import { BillsView } from "./BillsView";
import { InstallmentsView } from "./InstallmentsView";

export default async function PlansPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const time = timer("/plans");
  const { tab } = await searchParams;
  const active = tab === "installments" ? "installments" : "bills";
  const { supabase, user } = await time.t("auth", requireUser());
  // Both tabs load together, so switching between Bills and Installments is instant.
  const [profile, today, bills, installments] = await Promise.all([
    time.t("profile", getProfile(supabase, user.id)),
    getToday(),
    time.t("bills", getBills(supabase)),
    time.t("installments", getInstallments(supabase)),
  ]);
  time.done();

  return (
    <>
      <PageHeader title="Plans" profile={profile} />
      <ClientTabs
        key={active}
        initial={active}
        tabs={[
          { key: "bills", label: "Bills", href: "/plans" },
          { key: "installments", label: "Installments", href: "/plans?tab=installments" },
        ]}
        panels={{
          bills: <BillsView bills={bills} today={today} currency={profile.currency} />,
          installments: <InstallmentsView rows={installments} today={today} currency={profile.currency} />,
        }}
      />
    </>
  );
}
