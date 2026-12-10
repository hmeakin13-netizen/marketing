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

/** Log an appointment booked for a client we book appointments for. Harry and managers. */
export async function addClientAppointment(formData: FormData) {
  const { me } = await requireRole("admin", "manager");
  const back = (kind: "ok" | "error", message: string): never => redirect(`/ads?${kind}=${encodeURIComponent(message)}`);
  const name = String(formData.get("client_name") ?? "").trim();
  const date = String(formData.get("visit_date") ?? "");
  const time = String(formData.get("visit_time") ?? "") || "09:00";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) back("error", "Add the date of the visit.");
  // The form is filled in UK time: work out the offset for that day (GMT or BST) so the stored time is right.
  const guess = new Date(`${date}T${time}:00Z`);
  const shown = new Date(guess.toLocaleString("en-US", { timeZone: "Europe/London" }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  const visitAt = new Date(guess.getTime() - (shown.getTime() - utc.getTime()));
  const text = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max) || null;
  const { error } = await createAdminClient().from("client_appointments").insert({
    client_name: name,
    visit_at: visitAt.toISOString(),
    homeowner: text("homeowner", 120),
    job: text("job", 200),
    notes: text("notes", 500),
    created_by: me.id,
  });
  if (error) back("error", error.message);
  revalidatePath("/ads");
  back("ok", `Appointment added for ${name}.`);
}

/** Record how an appointment went, whether the client won the job and what it was worth. Cancelled ones stop counting. */
export async function setAppointmentStatus(formData: FormData) {
  await requireRole("admin", "manager");
  const back = (kind: "ok" | "error", message: string): never => redirect(`/ads?${kind}=${encodeURIComponent(message)}`);
  const status = String(formData.get("status") ?? "");
  if (!["booked", "attended", "no_show", "cancelled"].includes(status)) back("error", "Pick a status.");
  const outcome = String(formData.get("outcome") ?? "");
  if (!["", "won", "lost"].includes(outcome)) back("error", "Pick won or not won.");
  const value = Number(String(formData.get("job_value") ?? "").replace(/[£,\s]/g, ""));
  const { error } = await createAdminClient()
    .from("client_appointments")
    .update({ status, outcome: outcome || null, job_value: outcome === "won" && Number.isFinite(value) && value > 0 ? value : null })
    .eq("id", Number(formData.get("id")));
  if (error) back("error", error.message);
  revalidatePath("/ads");
  back("ok", "Appointment updated.");
}
