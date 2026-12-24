import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getGhlConfig, type GhlConfig, type GhlEvent } from "./ghl";
import { trackerTrade, type SetterCall } from "./staff/setterCalls";

/**
 * Everything that links Wisdom's call tracker to GoHighLevel:
 *  - pulls his 20-minute calendar into public.setter_calls
 *  - books a callback into that calendar, so the slot is blocked
 *  - raises a "callback missed" task 15 minutes after an unlogged callback
 *  - keeps the WhatsApp Pipeline fed: an opportunity for every WhatsApp lead, moved as calls are logged
 */

const API = "https://services.leadconnectorhq.com";
/** "20-minute call with Wisdom (Apex Leads)". Overridden by setter_calendar_id in the saved settings. */
const SETTER_CALENDAR_ID = "CjNH5vIZze9LIP19vTmi";
const SLOT_MINUTES = 20;
/** "FL Trade": what the lead picked on the website form or told the WhatsApp AI. */
const TRADE_FIELD_ID = "CCJdPFeeDyUkzgUkOsK9";
/** Tags that mark a lead from the 10-free-leads WhatsApp funnel. */
const WHATSAPP_TAGS = ["funnel-free-leads", "wa-inbound"];

export const WA_STAGES = ["New Leads", "Messaged", "Replied", "Call booked", "Showed", "Callback", "Reserve paid", "Closed", "Lost", "No reply"] as const;
export type WaStage = (typeof WA_STAGES)[number];

/** Saved under integrations.provider = 'ghl_setter' so it never collides with the main calendar sync's settings. */
export interface SetterConfig {
  last_sync_at?: string;
  last_error?: string | null;
  setter_calendar_id?: string;
  pipeline_id?: string;
  stages?: Partial<Record<WaStage, string>>;
}

export async function getSetterConfig(admin: SupabaseClient): Promise<SetterConfig> {
  const { data } = await admin.from("integrations").select("config").eq("provider", "ghl_setter").maybeSingle();
  return (data?.config ?? {}) as SetterConfig;
}
async function saveSetterConfig(admin: SupabaseClient, patch: Partial<SetterConfig>) {
  const current = await getSetterConfig(admin);
  await admin.from("integrations").upsert({ provider: "ghl_setter", config: { ...current, ...patch }, updated_at: new Date().toISOString() }, { onConflict: "provider" });
}

async function call<T>(token: string, path: string, method: "GET" | "POST" | "PUT" = "GET", body?: unknown, version = "2021-07-28"): Promise<T> {
  const res = await fetch(API + path, {
    method,
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, Version: version, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GoHighLevel ${res.status}: ${(await res.text()).slice(0, 240)}`);
  return (await res.json()) as T;
}

interface Contact {
  id?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  contactName?: string;
  phone?: string | null;
  tags?: string[];
  customFields?: { id: string; value?: unknown }[];
}
const contactTrade = (c: Contact | null) => {
  const v = c?.customFields?.find((f) => f.id === TRADE_FIELD_ID)?.value;
  return trackerTrade(Array.isArray(v) ? v.join(" ") : typeof v === "string" ? v : null);
};
const contactName = (c: Contact | null | undefined) => c?.name || c?.contactName || [c?.firstName, c?.lastName].filter(Boolean).join(" ") || "";

/** The AI handles confirming and leaves a tag; GoHighLevel's own "confirmed" status is set on every booking, so it tells us nothing. */
function confirmedFrom(tags: string[] | undefined): "confirmed" | "unconfirmed" | null {
  const t = new Set((tags ?? []).map((x) => x.toLowerCase()));
  if (t.has("call-confirmed") || t.has("call-confirm-replied")) return "confirmed";
  if (t.has("call-unconfirmed")) return "unconfirmed";
  return null;
}

// ---------------------------------------------------------------- calendar -> tracker

export async function syncSetterCalls(admin: SupabaseClient, config: GhlConfig, setter: SetterConfig) {
  const calendarId = setter.setter_calendar_id ?? SETTER_CALENDAR_ID;
  const q = new URLSearchParams({
    locationId: config.location_id,
    calendarId,
    startTime: String(Date.now() - 14 * 86400000),
    endTime: String(Date.now() + 45 * 86400000),
  });
  const { events = [] } = await call<{ events?: GhlEvent[] }>(config.token, `/calendars/events?${q}`, "GET", undefined, "2021-04-15");
  const [{ data: staff }, { data: rows }] = await Promise.all([
    admin.from("staff").select("id, ghl_user_id, role, active"),
    admin.from("setter_calls").select("id, ghl_event_id, lead_name, lead_phone, logged_at, trade").in("ghl_event_id", events.map((e) => e.id).concat("-")),
  ]);
  const byUser = new Map((staff ?? []).filter((s) => s.ghl_user_id).map((s) => [s.ghl_user_id as string, s.id as string]));
  const fallback = (staff ?? []).find((s) => s.role === "setter" && s.active)?.id as string | undefined;
  const have = new Map((rows ?? []).map((r) => [r.ghl_event_id as string, r]));
  const contacts = new Map<string, Contact | null>();
  const contact = async (id: string | undefined) => {
    if (!id) return null;
    if (!contacts.has(id)) {
      contacts.set(id, await call<{ contact?: Contact }>(config.token, `/contacts/${encodeURIComponent(id)}`).then((r) => r.contact ?? null, () => null));
    }
    return contacts.get(id) ?? null;
  };

  let count = 0;
  for (const ev of events) {
    const staffId = (ev.assignedUserId && byUser.get(ev.assignedUserId)) || fallback;
    if (!staffId) continue;
    const existing = have.get(ev.id);
    const cancelled = !!ev.deleted || ev.appointmentStatus === "cancelled" || ev.appointmentStatus === "invalid";
    const upcoming = new Date(ev.startTime).getTime() > Date.now() - 3600000;
    // Look the person up when the call is new, or still to come (so the confirmed tag stays fresh).
    const c = !existing || (upcoming && !cancelled) ? await contact(ev.contactId) : null;
    // Fill the trade in for him, but never over one that is already picked.
    const trade = existing?.trade ? null : contactTrade(c);
    const row = {
      ghl_event_id: ev.id,
      ghl_contact_id: ev.contactId ?? null,
      staff_id: staffId,
      call_at: new Date(ev.startTime).toISOString(),
      cancelled,
      updated_at: new Date().toISOString(),
      ...(c
        ? { lead_name: contactName(c) || existing?.lead_name || "Unknown", lead_phone: c.phone ?? existing?.lead_phone ?? null, confirmed: confirmedFrom(c.tags) }
        : {}),
      ...(trade ? { trade } : {}),
    };
    if (existing) {
      await admin.from("setter_calls").update(row).eq("id", existing.id);
    } else {
      const title = (ev.title ?? "").replace(/^20-min call with Wisdom\s*-\s*/i, "").replace(/^Callback:\s*/i, "");
      await admin.from("setter_calls").insert({ ...row, lead_name: contactName(c) || title || "Unknown", booked_by: ev.createdBy?.source ?? null });
    }
    count++;
  }
  return count;
}

// ---------------------------------------------------------------- callback booking + missed task

/** Books the callback into Wisdom's calendar so nobody else can take the slot. Returns the new appointment id. */
export async function bookCallback(config: GhlConfig, setter: SetterConfig, c: { ghl_contact_id: string; lead_name: string }, at: Date, ghlUserId: string | null) {
  const r = await call<{ id?: string; appointment?: { id?: string } }>(
    config.token,
    "/calendars/events/appointments",
    "POST",
    {
      calendarId: setter.setter_calendar_id ?? SETTER_CALENDAR_ID,
      locationId: config.location_id,
      contactId: c.ghl_contact_id,
      startTime: at.toISOString(),
      endTime: new Date(at.getTime() + SLOT_MINUTES * 60000).toISOString(),
      title: `Callback: ${c.lead_name}`,
      appointmentStatus: "confirmed",
      ...(ghlUserId ? { assignedUserId: ghlUserId } : {}),
      // A callback can be outside his normal booking hours, and Harry wants the usual confirm messages to go out.
      ignoreFreeSlotValidation: true,
      ignoreDateRange: true,
      toNotify: true,
    },
    "2021-04-15"
  );
  const id = r.id ?? r.appointment?.id;
  if (!id) throw new Error("GoHighLevel booked nothing");
  return id;
}

/** 15 minutes after a callback slot with nothing logged: a task for Wisdom in GoHighLevel. */
export async function raiseMissedCallbacks(admin: SupabaseClient, config: GhlConfig) {
  const cutoff = new Date(Date.now() - 15 * 60000).toISOString();
  const floor = new Date(Date.now() - 3 * 86400000).toISOString(); // never dig up old ones after an outage
  const { data } = await admin
    .from("setter_calls")
    .select("id, ghl_contact_id, lead_name, staff_id, callback_by")
    .eq("is_callback", true)
    .eq("cancelled", false)
    .is("showed", null)
    .is("outcome", null)
    .is("missed_task_at", null)
    .lt("call_at", cutoff)
    .gt("call_at", floor);
  if (!data?.length) return 0;
  const { data: staff } = await admin.from("staff").select("id, ghl_user_id");
  const ghlUser = new Map((staff ?? []).map((s) => [s.id as string, s.ghl_user_id as string | null]));
  let made = 0;
  for (const c of data) {
    if (!c.ghl_contact_id) continue;
    await call(config.token, `/contacts/${encodeURIComponent(c.ghl_contact_id)}/tasks`, "POST", {
      title: `Ring ${c.lead_name}, callback missed`,
      body: c.callback_by === "them" ? "They said they would ring us and have not. Logged from the portal call tracker." : "The callback time has passed and nothing is logged. Logged from the portal call tracker.",
      dueDate: new Date().toISOString(),
      completed: false,
      ...(ghlUser.get(c.staff_id) ? { assignedTo: ghlUser.get(c.staff_id) } : {}),
    });
    await admin.from("setter_calls").update({ missed_task_at: new Date().toISOString() }).eq("id", c.id);
    made++;
  }
  return made;
}

// ---------------------------------------------------------------- WhatsApp Pipeline

interface Opp {
  id: string;
  pipelineStageId?: string;
}
async function findOpp(config: GhlConfig, pipelineId: string, contactId: string): Promise<Opp | null> {
  const q = new URLSearchParams({ location_id: config.location_id, contact_id: contactId, pipeline_id: pipelineId });
  const r = await call<{ opportunities?: Opp[] }>(config.token, `/opportunities/search?${q}`);
  return r.opportunities?.[0] ?? null;
}

/** Move a lead's WhatsApp Pipeline card (creating it if it is missing). Never throws: the tracker has already saved. */
export async function moveWhatsAppLead(admin: SupabaseClient, contactId: string | null, name: string, stage: WaStage, status?: "won" | "lost"): Promise<string> {
  try {
    const [config, setter] = await Promise.all([getGhlConfig(admin), getSetterConfig(admin)]);
    const stageId = setter.stages?.[stage];
    if (!config || !setter.pipeline_id || !stageId || !contactId) return "pipeline not set up";
    const opp = await findOpp(config, setter.pipeline_id, contactId);
    if (opp) {
      await call(config.token, `/opportunities/${encodeURIComponent(opp.id)}`, "PUT", { pipelineId: setter.pipeline_id, pipelineStageId: stageId, ...(status ? { status } : {}) });
    } else {
      await call(config.token, "/opportunities/", "POST", { pipelineId: setter.pipeline_id, locationId: config.location_id, name, pipelineStageId: stageId, status: status ?? "open", contactId });
    }
    return `moved to ${stage}`;
  } catch (e) {
    return `not moved: ${e instanceof Error ? e.message : "unknown error"}`;
  }
}

/**
 * An opportunity for every WhatsApp lead. New ones land in "New Leads" (Wisdom's morning DM list);
 * a lead who has already replied or booked starts further along. A card that already exists is only
 * ever moved forward to "Call booked" here, so stages Wisdom sets by hand are left alone.
 */
export async function feedWhatsAppPipeline(admin: SupabaseClient, config: GhlConfig, setter: SetterConfig) {
  if (!setter.pipeline_id || !setter.stages) return 0;
  const stages = setter.stages;
  const leads = new Map<string, Contact>();
  for (const tag of WHATSAPP_TAGS) {
    const r = await call<{ contacts?: Contact[] }>(config.token, "/contacts/search", "POST", {
      locationId: config.location_id,
      pageLimit: 100,
      filters: [{ field: "tags", operator: "contains", value: tag }],
      sort: [{ field: "dateAdded", direction: "desc" }],
    });
    for (const c of r.contacts ?? []) if (c.id) leads.set(c.id, c);
  }
  const { data: booked } = await admin.from("setter_calls").select("ghl_contact_id").eq("cancelled", false).gt("call_at", new Date().toISOString());
  const hasCall = new Set((booked ?? []).map((b) => b.ghl_contact_id as string));
  const early = new Set([stages["New Leads"], stages.Messaged, stages.Replied]);

  let made = 0;
  for (const [id, c] of Array.from(leads)) {
    const tags = new Set((c.tags ?? []).map((t) => t.toLowerCase()));
    const want: WaStage = hasCall.has(id) || tags.has("free-booked") ? "Call booked" : tags.has("call-replied") ? "Replied" : "New Leads";
    const opp = await findOpp(config, setter.pipeline_id, id);
    if (!opp) {
      await call(config.token, "/opportunities/", "POST", {
        pipelineId: setter.pipeline_id,
        locationId: config.location_id,
        name: contactName(c) || "WhatsApp lead",
        pipelineStageId: stages[want],
        status: "open",
        contactId: id,
      });
      made++;
    } else if (want === "Call booked" && early.has(opp.pipelineStageId)) {
      await call(config.token, `/opportunities/${encodeURIComponent(opp.id)}`, "PUT", { pipelineId: setter.pipeline_id, pipelineStageId: stages["Call booked"] });
    }
  }
  return made;
}

// ---------------------------------------------------------------- one run of everything

export async function runSetterSync(admin: SupabaseClient) {
  const config = await getGhlConfig(admin);
  if (!config) return { error: "GoHighLevel is not connected" };
  const setter = await getSetterConfig(admin);
  const out: Record<string, number | string> = {};
  const errors: string[] = [];
  const step = async (name: string, fn: () => Promise<number>) => {
    try {
      out[name] = await fn();
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : "failed"}`);
    }
  };
  await step("calls", () => syncSetterCalls(admin, config, setter));
  await step("missed_callbacks", () => raiseMissedCallbacks(admin, config));
  await step("new_pipeline_leads", () => feedWhatsAppPipeline(admin, config, setter));
  await saveSetterConfig(admin, { last_sync_at: new Date().toISOString(), last_error: errors.length ? errors.join(" | ") : null });
  return errors.length ? { ...out, errors } : out;
}

/** Page loads top it up if the 5-minute job has not run for a while. Never throws. */
export async function runSetterSyncIfStale(admin: SupabaseClient) {
  try {
    const setter = await getSetterConfig(admin);
    if (setter.last_sync_at && Date.now() - new Date(setter.last_sync_at).getTime() < 4 * 60 * 1000) return;
    await runSetterSync(admin);
  } catch {
    /* the error is kept in the saved settings */
  }
}

export type { SetterCall };
