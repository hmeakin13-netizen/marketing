"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const QUESTION_REASON = "Free trial complete";

/**
 * Harry sets how many of a trial client's leads were qualified. Only qualified leads count towards
 * the trial. When the count reaches the target, a question for Harry goes on the portal home.
 */
export async function setTrialQualified(formData: FormData) {
  await requireRole("admin");
  const db = createAdminClient();
  const name = String(formData.get("client_name") ?? "").trim();
  const back = (kind: "ok" | "error", message: string): never => redirect(`/ads?${kind}=${encodeURIComponent(message)}`);

  const { data: profile } = await db.from("ad_client_profiles").select("monitor, tier").eq("client_name", name).maybeSingle();
  if (!profile) back("error", `No client called ${name}.`);
  const monitor = (profile!.monitor ?? {}) as Record<string, unknown>;
  const { data: tier } = profile!.tier ? await db.from("offer_tiers").select("trial_leads").eq("key", profile!.tier).maybeSingle() : { data: null };
  const target = Number(monitor.free_trial_leads ?? tier?.trial_leads ?? 0);
  if (!(target > 0)) back("error", `${name} is not on a free trial.`);

  const current = Number(monitor.free_trial_qualified ?? 0) || 0;
  const step = Number(formData.get("step"));
  const typed = String(formData.get("qualified") ?? "").trim();
  const next = Number.isFinite(step) && step !== 0 ? current + step : Number(typed);
  if (!Number.isInteger(next) || next < 0 || next > 999) back("error", "The qualified count has to be a whole number, 0 or more.");

  const { error } = await db
    .from("ad_client_profiles")
    .update({ monitor: { ...monitor, free_trial_qualified: next }, updated_at: new Date().toISOString() })
    .eq("client_name", name);
  if (error) back("error", error.message);

  // The question on the portal home: asked once when the trial completes, withdrawn if the count is corrected back down.
  const { data: open } = await db.from("ad_activity").select("id").eq("client_name", name).eq("reason", QUESTION_REASON).is("handled_at", null).limit(1);
  if (next >= target && !open?.length) {
    await db.from("ad_activity").insert({
      client_name: name,
      kind: "suggestion",
      reason: QUESTION_REASON,
      summary: `Question for Harry: ${name} has finished the free trial with ${next} qualified leads out of ${target}. Offer £497 Growth or £1,000 Pro?`,
    });
  } else if (next < target && open?.length) {
    await db.from("ad_activity").update({ handled_at: new Date().toISOString(), harry_reply: "Withdrawn: the qualified count was corrected to below the target." }).eq("client_name", name).eq("reason", QUESTION_REASON).is("handled_at", null);
  }

  revalidatePath("/", "layout");
  back("ok", `${name}: ${next} qualified lead${next === 1 ? "" : "s"} of ${target}.`);
}
