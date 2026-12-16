"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/staff/auth";
import { parseUkLocal } from "@/lib/staff/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGhlConfig } from "@/lib/ghl";
import { bookCallback, getSetterConfig, moveWhatsAppLead, runSetterSync, type WaStage } from "@/lib/setterSync";
import { CALLBACK_BY, OBJECTIONS, OFFERS, OUTCOMES, RESERVE_AMOUNT, TRADES, type SetterCall } from "@/lib/staff/setterCalls";

const back = (kind: "ok" | "error", message: string): never => redirect(`/my-calls?${kind}=${encodeURIComponent(message)}`);
const oneOf = <T extends readonly { key: string }[]>(list: T, v: string) => (list.some((x) => x.key === v) ? v : null);

/** Wisdom logs what happened on a call. Dropdowns and tick boxes only, apart from the notes. */
export async function logSetterCall(formData: FormData) {
  const { me } = await requireRole("setter", "manager", "admin");
  const db = createAdminClient();
  const str = (k: string) => String(formData.get(k) ?? "").trim();

  const { data } = await db.from("setter_calls").select("*").eq("id", str("id")).maybeSingle();
  const row = data as (SetterCall & { close_id: string | null }) | null;
  if (!row) back("error", "Couldn't find that call.");
  const c = row!;
  if (me.role === "setter" && c.staff_id !== me.id) back("error", "That isn't your call.");

  // Messaged first, no reply yet: not a no-show. Saved with showed left empty, so the show rate ignores it.
  if (str("showed") === "dm") {
    const { error: dmError } = await db
      .from("setter_calls")
      .update({ dm_sent_at: c.dm_sent_at ?? new Date().toISOString(), notes: str("notes").slice(0, 600) || c.notes, updated_at: new Date().toISOString() })
      .eq("id", c.id);
    if (dmError) back("error", dmError.message);
    revalidatePath("/my-calls");
    back("ok", `${c.lead_name}: saved as messaged, waiting for a reply. Not counted as a no-show.`);
  }
  const showed = str("showed") === "yes" ? true : str("showed") === "no" ? false : null;
  if (showed === null) back("error", "Tick whether they showed.");
  const outcome = showed ? oneOf(OUTCOMES, str("outcome")) : null;
  if (showed && !outcome) back("error", "Pick the outcome.");
  const offer = showed ? oneOf(OFFERS, str("offer")) : null;
  const callbackBy = outcome === "callback" ? ((oneOf(CALLBACK_BY, str("callback_by")) ?? "us") as "us" | "them") : null;
  const callbackAt = outcome === "callback" && str("callback_at") ? parseUkLocal(str("callback_at")) : null;
  if (callbackBy === "us" && !callbackAt) back("error", "Add the date and time you'll ring them back.");
  if (callbackAt && callbackAt.getTime() < Date.now() - 5 * 60000) back("error", "The callback time is in the past.");

  const patch = {
    showed,
    outcome,
    offer,
    offer_other: offer === "other" ? str("offer_other").slice(0, 80) || null : null,
    reserve_paid: outcome === "reserve" ? str("reserve_paid") === "yes" : null,
    callback_at: callbackAt?.toISOString() ?? null,
    callback_by: callbackBy,
    objection: showed ? oneOf(OBJECTIONS, str("objection")) : null,
    trade: oneOf(TRADES, str("trade")),
    notes: str("notes").slice(0, 600) || null,
    logged_at: new Date().toISOString(),
    logged_by: me.id,
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("setter_calls").update(patch).eq("id", c.id);
  if (error) back("error", error.message);

  const notes: string[] = [];

  // Callback: block the slot in his GoHighLevel calendar and put it on the follow-ups list.
  const movedCallback = c.callback_at !== patch.callback_at || c.callback_by !== callbackBy || c.outcome !== outcome;
  if (outcome === "callback" && movedCallback) {
    const { data: existing } = await db.from("setter_calls").select("id").eq("parent_id", c.id).is("showed", null).maybeSingle();
    if (existing) await db.from("setter_calls").update({ cancelled: true }).eq("id", existing.id);
    // "They ring us" with no time given: chase on day 3 if they have not rung by then.
    const when = callbackAt ?? new Date(Date.now() + 3 * 86400000);
    const followUp = { staff_id: c.staff_id, ghl_contact_id: c.ghl_contact_id, lead_name: c.lead_name, lead_phone: c.lead_phone, call_at: when.toISOString(), is_callback: true, callback_by: callbackBy, parent_id: c.id, booked_by: "portal_callback", trade: patch.trade };
    let eventId: string | null = null;
    // Only "we ring them" blocks a slot in the calendar; "they ring us" just sits on the Callbacks list.
    if (callbackBy === "them") notes.push(callbackAt ? "On your Callbacks list under They ring us." : "On your Callbacks list under They ring us. If they haven't rung in 3 days it moves to your follow-ups.");
    else try {
      const [config, setter, { data: owner }] = await Promise.all([getGhlConfig(db), getSetterConfig(db), db.from("staff").select("ghl_user_id").eq("id", c.staff_id).maybeSingle()]);
      if (!config) throw new Error("GoHighLevel is not connected");
      if (!c.ghl_contact_id) throw new Error("this call has no GoHighLevel contact");
      eventId = await bookCallback(config, setter, { ghl_contact_id: c.ghl_contact_id, lead_name: c.lead_name }, when, owner?.ghl_user_id ?? null);
      notes.push("Callback booked in your calendar.");
    } catch (e) {
      notes.push(`The callback is on your follow-ups list, but it did NOT book into GoHighLevel (${e instanceof Error ? e.message : "failed"}). Block the slot by hand.`);
    }
    await db.from("setter_calls").insert({ ...followUp, ghl_event_id: eventId });
  }

  // Closed or Reserve: a deal on Deals & cash (once per call), with the £100 reserve recorded when paid.
  if ((outcome === "closed" || outcome === "reserve") && !c.close_id) {
    const typed = Number((patch.offer_other ?? "").replace(/[^\d.]/g, ""));
    const value = offer === "497" ? 497 : offer === "1000" ? 1000 : typed > 0 ? typed : outcome === "reserve" ? RESERVE_AMOUNT : 0;
    if (value > 0) {
      const { data: call } = await db
        .from("calls")
        .insert({ lead_name: c.lead_name, lead_phone: c.lead_phone, source: "Wisdom 20-minute call", setter_id: c.staff_id, closer_id: c.staff_id, call_at: c.call_at, outcome: "closed", outcome_logged_at: new Date().toISOString(), notes: patch.notes, recording_waived: true })
        .select("id")
        .single();
      const { data: close, error: closeError } = call
        ? await db
            .from("closes")
            .insert({ call_id: call.id, closer_id: c.staff_id, setter_id: c.staff_id, deal_value: value, payment_type: outcome === "reserve" ? "deposit" : "payment_plan", notes: outcome === "reserve" ? `Reserve (£${RESERVE_AMOUNT}) taken on Wisdom's 20-minute call.` : "Closed on Wisdom's 20-minute call." })
            .select("id")
            .single()
        : { data: null, error: { message: "the call record did not save" } };
      if (close) {
        if (outcome === "reserve" && patch.reserve_paid) await db.from("payments").insert({ close_id: close.id, amount: Math.min(RESERVE_AMOUNT, value), note: "Reserve" });
        await db.from("setter_calls").update({ close_id: close.id }).eq("id", c.id);
        notes.push("Added to Deals & cash.");
      } else notes.push(`Not added to Deals & cash (${closeError?.message ?? "failed"}).`);
    } else notes.push("Not added to Deals & cash: no price given for the Other offer.");
  }

  // Move their card in the WhatsApp Pipeline.
  const stage: [WaStage, ("won" | "lost")?] | null = !showed
    ? ["No reply"]
    : outcome === "closed"
      ? ["Closed", "won"]
      : outcome === "reserve"
        ? [patch.reserve_paid ? "Reserve paid" : "Showed"]
        : outcome === "callback"
          ? ["Callback"]
          : outcome === "not_interested"
            ? ["Lost", "lost"]
            : null;
  if (stage) await moveWhatsAppLead(db, c.ghl_contact_id, c.lead_name, stage[0], stage[1]);

  revalidatePath("/my-calls");
  back("ok", [`${c.lead_name} logged.`, ...notes].join(" "));
}

/** Pull the calendar now instead of waiting for the next 5-minute run. */
export async function refreshSetterCalls() {
  await requireRole("setter", "manager", "admin");
  const result = await runSetterSync(createAdminClient());
  revalidatePath("/my-calls");
  if ("error" in result || "errors" in result) back("error", `Sync problem: ${"error" in result ? result.error : (result.errors as string[]).join("; ")}`);
  back("ok", "Calendar refreshed.");
}
