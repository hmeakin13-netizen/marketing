"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ArmyCard } from "@/lib/staff/army";

const back = (kind: "ok" | "error", message: string): never => redirect(`/ad-team?${kind}=${encodeURIComponent(message)}`);

/** Points from Harry's decision (rulebook section 9). */
const APPROVE_POINTS = 10;
const REJECT_POINTS = -10;
const REJECT_AFTER_WHY_POINTS = -15;

async function loadOpenCard(id: number) {
  const db = createAdminClient();
  const { data } = await db.from("army_cards").select("*").eq("id", id).maybeSingle<ArmyCard>();
  if (!data) back("error", "That card no longer exists.");
  if (!["proposed", "asked"].includes(data!.status)) back("error", "That card has already been decided.");
  return { db, card: data! };
}

const stamp = (name: string) =>
  `${name}, ${new Date().toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;

/**
 * Harry approves a card. It goes to the AI ad team as an order (the same route as Do it on the Ad tracker),
 * and the agent gets its approval points. Nothing is changed in Meta by the portal itself.
 */
export async function approveCard(formData: FormData) {
  const { me } = await requireRole("admin");
  const { db, card } = await loadOpenCard(Number(formData.get("id")));

  const said =
    `AI AD TEAM CARD #${card.id} (Harry approved on the portal AI Ad Team page, ${stamp(me.full_name)}). For the Ad Operator. ` +
    `Client: ${card.client_name}. Agent: ${card.agent_key}. Card: ${card.title}. ` +
    (card.ad_ref ? `Ad / ad set: ${card.ad_ref}. ` : "") +
    `Do exactly this: ${card.fix ?? card.title} ` +
    `Evidence Harry saw: ${card.evidence ?? "none given"}. ` +
    "Follow the meta-ads-rulebook house rules: one ad per ad set, never add ads into an existing or winning ad set, never go over the client's daily cap (Sovereign £20, Efficient £20, Apex £35), check GoHighLevel before pausing anything. " +
    "If the card is not a Meta change (a creative brief, a form change, or a follow-up task for a person), do not change Meta: turn it into the right task or a question for Harry instead. " +
    `When done, mark this order done with result starting "DONE:" and what changed, or "FAILED:" and why, and set army_cards.status to 'done' or 'failed' with the same text in army_cards.result for card ${card.id}.`;

  const { data: order, error } = await db.from("harry_orders").insert({ said, source: "portal", status: "open" }).select("id").single();
  if (error || !order) back("error", error?.message ?? "The order did not save.");

  const { error: upd } = await db
    .from("army_cards")
    .update({ status: "approved", decided_at: new Date().toISOString(), decided_by: me.id, order_id: order!.id })
    .eq("id", card.id);
  if (upd) back("error", upd.message);
  await db.from("army_points").insert({ agent_key: card.agent_key, card_id: card.id, points: APPROVE_POINTS, reason: `Approved: ${card.title}`.slice(0, 300) });

  revalidatePath("/ad-team");
  back("ok", `Approved. Sent to the ad team (+${APPROVE_POINTS} pts).`);
}

/** Harry rejects a card. -10, or -15 if he asked why and the answer didn't hold up. */
export async function rejectCard(formData: FormData) {
  const { me } = await requireRole("admin");
  const { db, card } = await loadOpenCard(Number(formData.get("id")));
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  const pts = card.why_answer ? REJECT_AFTER_WHY_POINTS : REJECT_POINTS;

  const { error } = await db
    .from("army_cards")
    .update({ status: "rejected", decided_at: new Date().toISOString(), decided_by: me.id, result: note ? `Harry: ${note}` : null })
    .eq("id", card.id);
  if (error) back("error", error.message);
  await db.from("army_points").insert({
    agent_key: card.agent_key,
    card_id: card.id,
    points: pts,
    reason: (card.why_answer ? `Rejected after Ask why: ${card.title}` : `Rejected: ${card.title}`).slice(0, 300),
  });
  if (note) await db.from("army_lessons").insert({ agent_key: card.agent_key, card_id: card.id, lesson: `Harry rejected "${card.title}": ${note}`.slice(0, 500) });

  revalidatePath("/ad-team");
  back("ok", `Rejected (${pts} pts).`);
}

/** Harry asks why. The agent answers in 3 bullets; the order route gets it answered before the next morning run. */
export async function askWhy(formData: FormData) {
  const { me } = await requireRole("admin");
  const { db, card } = await loadOpenCard(Number(formData.get("id")));
  if (card.status === "asked") back("error", "Already asked. The answer will show on the card.");

  const said =
    `AI AD TEAM ASK WHY on card #${card.id} (Harry, portal, ${stamp(me.full_name)}). ` +
    `As the ${card.agent_key} agent, using the meta-ads-rulebook, answer why you proposed: "${card.title}" for ${card.client_name}. ` +
    "Check the numbers again in Meta and GoHighLevel first. Answer in at most 3 short bullets with the numbers, and say plainly if the card no longer holds. " +
    `Write the answer to army_cards.why_answer for card ${card.id} (leave its status as 'asked'), then mark this order done.`;
  const { data: order } = await db.from("harry_orders").insert({ said, source: "portal", status: "open" }).select("id").single();

  const { error } = await db.from("army_cards").update({ status: "asked", order_id: order?.id ?? null }).eq("id", card.id);
  if (error) back("error", error.message);

  revalidatePath("/ad-team");
  back("ok", "Asked. The agent's answer will appear on the card.");
}
