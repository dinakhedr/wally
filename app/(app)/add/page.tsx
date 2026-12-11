import { getCategories, getProfile, sortByRecent } from "@/lib/data";
import { getReceiptSetup } from "@/lib/receipts-data";
import { requireUser } from "@/lib/supabase/server";
import { getToday } from "@/lib/today";
import { AddForm } from "./AddForm";
import { ReceiptForm } from "./ReceiptForm";

export default async function AddPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; kind?: string }>;
}) {
  const params = await searchParams;
  const { supabase, user } = await requireUser();
  const [profile, categories, today] = await Promise.all([
    getProfile(supabase, user.id),
    getCategories(supabase),
    getToday(),
  ]);

  if (params.kind === "receipt") {
    const setup = await getReceiptSetup(supabase, categories);
    return (
      <ReceiptForm
        setup={setup}
        categories={sortByRecent(categories).filter((c) => c.kind === "expense")}
        currency={profile.currency}
        today={today}
      />
    );
  }

  const preset = categories.find((c) => c.id === params.category);
  const kind = preset?.kind ?? (params.kind === "income" ? "income" : "expense");

  return (
    <AddForm
      key={kind}
      categories={sortByRecent(categories)}
      currency={profile.currency}
      today={today}
      initialKind={kind}
      initialCategoryId={preset?.id ?? null}
    />
  );
}
