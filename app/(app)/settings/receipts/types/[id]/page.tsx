import { notFound } from "next/navigation";
import { Eye, EyeOff, Trash2 } from "lucide-react";
import { deleteReceiptType, setReceiptTypeArchived } from "@/app/receipt-actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { BackHeader } from "@/components/forms/BackHeader";
import { PendingButton } from "@/components/PendingButton";
import { getCategories } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";
import { TypeForm } from "./TypeForm";

export default async function ReceiptTypePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const categories = await getCategories(supabase, "expense");

  let type: { id: string; name: string; emoji: string; category_id: string | null; archived: boolean } | null = null;
  let uses = 0;
  if (id !== "new") {
    const { data } = await supabase.from("receipt_types").select("id, name, emoji, category_id, archived").eq("id", id).maybeSingle();
    if (!data) notFound();
    type = data;
    const { count } = await supabase.from("receipts").select("id", { count: "exact", head: true }).eq("type_id", id);
    uses = count ?? 0;
  }

  return (
    <>
      <BackHeader href="/settings/receipts" title={type ? type.name : "New receipt type"} />
      <TypeForm type={type} categories={categories} />
      {type && (
        <div className="mt-4 space-y-3">
          <form action={setReceiptTypeArchived}>
            <input type="hidden" name="id" value={type.id} />
            <input type="hidden" name="archived" value={String(!type.archived)} />
            <PendingButton className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold ring-1 ring-line">
              {type.archived ? <Eye size={18} /> : <EyeOff size={18} />} {type.archived ? "Show again" : "Hide"}
            </PendingButton>
          </form>
          <ConfirmButton
            action={deleteReceiptType}
            id={type.id}
            message={uses ? `${type.name} is on ${uses} receipt${uses === 1 ? "" : "s"}. They’ll be kept without a type. Delete anyway?` : `Delete ${type.name}?`}
          >
            <Trash2 size={18} /> Delete
          </ConfirmButton>
        </div>
      )}
    </>
  );
}
