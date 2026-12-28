"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/staff/auth";

function back(kind: "error" | "ok", message: string): never {
  redirect(`/money?${kind}=${encodeURIComponent(message)}`);
}

export async function tickMoneyMove(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const done = formData.get("done") === "yes";
  const { data, error } = await supabase
    .from("money_moves")
    .update({ done_at: done ? new Date().toISOString() : null })
    .eq("id", String(formData.get("id") ?? ""))
    .select("id");
  if (error) back("error", error.message);
  if (!data?.length) back("error", "That step was not found, so nothing was saved.");
  revalidatePath("/money");
  back("ok", done ? "Ticked off." : "Put back on the list.");
}

export async function editMoneyMove(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const raw = String(formData.get("amount") ?? "").replace(/[£,\s]/g, "");
  const amount = raw === "" ? null : Number(raw);
  const due = String(formData.get("due_on") ?? "");
  if (amount !== null && (!Number.isFinite(amount) || amount < 0)) back("error", "Type the amount as a number, like 978.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) back("error", "Pick a date.");
  const { data, error } = await supabase
    .from("money_moves")
    .update({ amount, due_on: due })
    .eq("id", String(formData.get("id") ?? ""))
    .select("id");
  if (error) back("error", error.message);
  if (!data?.length) back("error", "That step was not found, so nothing was saved.");
  revalidatePath("/money");
  back("ok", "Saved. Check the later amounts still add up.");
}
