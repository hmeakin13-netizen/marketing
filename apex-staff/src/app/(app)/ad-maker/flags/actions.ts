"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (kind: "ok" | "error", message: string): never =>
  redirect(`/ad-maker/flags?${kind}=${encodeURIComponent(message)}`);

/** Tick a flag off: it has been dealt with, or it no longer matters. Desks stop re-raising handled flags. */
export async function markFlagHandled(formData: FormData) {
  const { me } = await requireRole("admin", "manager");
  const db = createAdminClient();
  const id = Number(str(formData, "id"));
  const note = str(formData, "note");
  if (!Number.isFinite(id) || id <= 0) back("error", "Something went wrong with that flag.");
  const reply = `Handled (${me.full_name.split(" ")[0]})${note ? `: ${note}` : ""}`;
  const { error } = await db
    .from("ad_activity")
    .update({ handled_at: new Date().toISOString(), harry_reply: reply })
    .eq("id", id)
    .eq("kind", "flag");
  if (error) back("error", error.message);
  revalidatePath("/", "layout");
  back("ok", "Ticked off.");
}

/** Tick off every open flag with the same reason (one desk raising the same thing for several clients). */
export async function markReasonHandled(formData: FormData) {
  const { me } = await requireRole("admin", "manager");
  const db = createAdminClient();
  const reason = str(formData, "reason");
  if (!reason) back("error", "Something went wrong with that group.");
  const { error } = await db
    .from("ad_activity")
    .update({ handled_at: new Date().toISOString(), harry_reply: `Handled (${me.full_name.split(" ")[0]}, whole group)` })
    .eq("kind", "flag")
    .is("handled_at", null)
    .eq("reason", reason);
  if (error) back("error", error.message);
  revalidatePath("/", "layout");
  back("ok", "Group ticked off.");
}
