"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadTrackerClients } from "@/lib/staff/adTracker";

export interface DoItInput {
  client: string;
  action: "pause" | "resume" | "swap" | "budget";
  adId?: string | null;
  adName?: string | null;
  /** For a swap: the paused ad that comes back on. */
  swapInId?: string | null;
  swapInName?: string | null;
  /** For a budget change: daily spend before and after, in pounds. */
  oldDaily?: number | null;
  newDaily?: number | null;
  summary: string;
  evidence: string;
  undoOf?: number | null;
}

type Result = { ok: true; message: string } | { ok: false; message: string };

/**
 * Harry has confirmed a recommendation. It goes to the AI ad team as an order (the route a Yes/No
 * answer takes), and is logged here with who clicked and when. Nothing is changed in Meta by the portal itself.
 */
export async function queueDoIt(input: DoItInput): Promise<Result> {
  const { supabase, me } = await requireRole("admin");
  const db = createAdminClient();
  const client = (await loadTrackerClients(supabase)).find((c) => c.name === input.client);
  if (!client) return { ok: false, message: "That client is not on the ad tracker." };
  if (!["pause", "resume", "swap", "budget"].includes(input.action)) return { ok: false, message: "Unknown action." };

  // Ads whose consent was pulled can never be switched back on, whatever the screen offered.
  const isBlocked = (id?: string | null, name?: string | null) => client.blocked.some((b) => id === b || (name ?? "").toLowerCase().includes(b));
  if (input.action === "resume" && isBlocked(input.adId, input.adName)) return { ok: false, message: "That ad can't be restored: consent was pulled." };
  if (input.action === "swap" && isBlocked(input.swapInId, input.swapInName)) return { ok: false, message: "The ad to swap in can't be restored: consent was pulled." };

  let budgetLine = "";
  if (input.action === "budget") {
    const oldDaily = Number(input.oldDaily);
    const newDaily = Number(input.newDaily);
    if (!(newDaily > 0) || !(oldDaily >= 0)) return { ok: false, message: "The budget change has no amounts." };
    if (client.dailyCap == null) return { ok: false, message: `${client.name} has no daily cap set, so budgets can't be changed from here.` };
    // Never past the client's cap from this button. Going over needs a separate, explicit approval.
    if (newDaily > client.dailyCap + 0.001) return { ok: false, message: `That would take ${client.name} to £${newDaily} a day, over the £${client.dailyCap} cap.` };
    budgetLine = ` Total daily spend goes from £${oldDaily} to £${newDaily} (cap £${client.dailyCap}). Never exceed the cap.`;
  }

  const who = `${me.full_name}, ${new Date().toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
  const target =
    input.action === "swap"
      ? `pause "${input.adName}" (ad ${input.adId}) and switch on "${input.swapInName}" (ad ${input.swapInId}) in its place`
      : input.action === "budget"
        ? "change the daily budget"
        : `${input.action} "${input.adName}" (ad ${input.adId})`;
  const said =
    `DO IT (Harry confirmed on the portal Ad tracker, ${who}). For the Ad Operator. Client: ${client.name}. Action: ${target}.${budgetLine} ` +
    `What Harry saw: ${input.summary} Evidence: ${input.evidence} ` +
    (input.action === "pause" || input.action === "swap"
      ? "Before pausing, check GoHighLevel: if that ad has brought real leads or booked calls that Meta has not counted, do NOT pause it; mark this order done with the reason instead. "
      : "") +
    `Never switch on an ad whose consent was pulled (${client.blocked.join(", ") || "none listed"}). ` +
    'When done, mark this order done with result starting "DONE:" and what changed, or "FAILED:" and why, and log it to ad_activity for this client.';

  const { data: order, error } = await db.from("harry_orders").insert({ said, source: "portal", status: "open" }).select("id").single();
  if (error || !order) return { ok: false, message: error?.message ?? "The order did not save." };
  const { error: logError } = await db.from("ad_do_its").insert({
    client_name: client.name,
    ad_id: input.adId ?? null,
    ad_name: input.adName ?? null,
    action: input.action,
    summary: input.summary.slice(0, 400),
    detail: { evidence: input.evidence, oldDaily: input.oldDaily ?? null, newDaily: input.newDaily ?? null, swapInId: input.swapInId ?? null, swapInName: input.swapInName ?? null },
    order_id: order.id,
    undo_of: input.undoOf ?? null,
    requested_by: me.id,
  });
  if (logError) return { ok: false, message: logError.message };
  await db.from("ad_activity").insert({ client_name: client.name, kind: "do_it", summary: `Queued by ${me.full_name}: ${input.summary}`, reason: input.evidence.slice(0, 300) });
  revalidatePath("/ads/tracker");
  return { ok: true, message: "Sent to the ad team." };
}
