import "server-only";
import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Sends Apex's own sales outcomes back to Meta (Conversions API, CRM events) so the ads learn
 * who picks up, who turns up and who pays. GoHighLevel already sends "Lead" for every form fill;
 * these four come from the portal's own call logs, which the setters and closers keep up to date:
 *
 *  - Contacted    a lead picked up Wisdom's 20-minute setter call     (setter_calls.showed)
 *  - Booked call  a sales call went in the Apex Sales Call calendar  (calls.booked_at)
 *  - Showed       the sales call happened                            (calls.outcome follow_up / lost / closed)
 *  - Client       they paid                                          (calls.outcome closed)
 *
 * Every event is sent once: public.meta_capi_events holds one row per (event, call), so a bulk
 * tidy-up of stages can never flood Meta the way the old GoHighLevel workflow did on 9 Dec.
 * Meta only accepts events up to 7 days old, so older calls are never queued.
 */

export const META_API_VERSION = "v26.0";
/** Apex Leads pixel / dataset on ad account 27050808927935172. */
export const DEFAULT_DATASET_ID = "882413908252680";
/** Meta refuses anything older than 7 days; keep a margin for the clock and slow runs. */
const MAX_AGE_MS = 6.5 * 86400000;

export type CapiEventName = "Contacted" | "Booked call" | "Showed" | "Client";

export interface MetaCapiConfig {
  token: string;
  dataset_id: string;
  connected_at?: string;
  last_run_at?: string;
  last_sent?: number;
  last_error?: string | null;
}

export interface QueuedEvent {
  event_name: CapiEventName;
  source: "calls" | "setter_calls";
  source_id: string;
  event_time: string;
  email: string | null;
  phone: string | null;
  contact_id: string | null;
}

export async function getMetaCapiConfig(admin: SupabaseClient): Promise<MetaCapiConfig | null> {
  const { data } = await admin.from("integrations").select("config").eq("provider", "meta_capi").maybeSingle();
  const c = data?.config as Partial<MetaCapiConfig> | undefined;
  return c?.token && c.dataset_id ? (c as MetaCapiConfig) : null;
}

export async function saveMetaCapiConfig(admin: SupabaseClient, patch: Partial<MetaCapiConfig>) {
  const { data } = await admin.from("integrations").select("config").eq("provider", "meta_capi").maybeSingle();
  const config = { ...((data?.config ?? {}) as Partial<MetaCapiConfig>), ...patch };
  await admin.from("integrations").upsert({ provider: "meta_capi", config, updated_at: new Date().toISOString() }, { onConflict: "provider" });
}

// ---------------------------------------------------------------- matching keys

const sha = (v: string) => crypto.createHash("sha256").update(v).digest("hex");

/** Meta wants a lower-case, trimmed email. */
export function normEmail(v: string | null | undefined): string | null {
  const e = (v ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/** Meta wants digits only, with the country code: 07700 900123 and +44 7700 900123 both become 447700900123. */
export function normPhone(v: string | null | undefined): string | null {
  let d = (v ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("440") && d.length === 13) d = "44" + d.slice(3); // "+44 (0)7700 …"
  if (d.startsWith("0") && d.length === 11) d = "44" + d.slice(1);
  if (d.length === 10 && d.startsWith("7")) d = "44" + d;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/** The one payload line Meta receives for a queued event. Only hashes leave the portal. */
export function toMetaEvent(e: QueuedEvent) {
  const em = normEmail(e.email);
  const ph = normPhone(e.phone);
  const user_data: Record<string, string[]> = {};
  if (em) user_data.em = [sha(em)];
  if (ph) user_data.ph = [sha(ph)];
  if (e.contact_id) user_data.external_id = [sha(e.contact_id)];
  return {
    event_name: e.event_name,
    event_time: Math.floor(new Date(e.event_time).getTime() / 1000),
    event_id: `${e.event_name}:${e.source}:${e.source_id}`,
    action_source: "system_generated",
    user_data,
    custom_data: { event_source: "crm", lead_event_source: "Apex portal" },
  };
}

// ---------------------------------------------------------------- what to send

interface CallRow {
  id: string;
  lead_email: string | null;
  lead_phone: string | null;
  booked_at: string | null;
  call_at: string;
  outcome: string;
  outcome_logged_at: string | null;
}
interface SetterCallRow {
  id: string;
  ghl_contact_id: string | null;
  lead_phone: string | null;
  call_at: string;
  showed: boolean | null;
  cancelled: boolean | null;
}

/**
 * Builds the events that are due and not yet sent. A call with someone who was already a client
 * (an earlier call of theirs closed) is an account call, not a sale, so it is left out.
 */
export function pickEvents(calls: CallRow[], setterCalls: SetterCallRow[], now = Date.now()): QueuedEvent[] {
  const fresh = (t: string | null | undefined) => !!t && now - new Date(t).getTime() <= MAX_AGE_MS && new Date(t).getTime() <= now;
  const firstClose = new Map<string, number>();
  for (const c of calls) {
    const p = normPhone(c.lead_phone);
    if (!p || c.outcome !== "closed") continue;
    const t = new Date(c.call_at).getTime();
    if (!firstClose.has(p) || t < firstClose.get(p)!) firstClose.set(p, t);
  }
  const alreadyClient = (phone: string | null, at: string) => {
    const p = normPhone(phone);
    const t = p ? firstClose.get(p) : undefined;
    return t !== undefined && t < new Date(at).getTime();
  };

  const out: QueuedEvent[] = [];
  for (const c of calls) {
    if (alreadyClient(c.lead_phone, c.call_at)) continue;
    const who = { email: c.lead_email, phone: c.lead_phone, contact_id: null };
    if (fresh(c.booked_at)) out.push({ event_name: "Booked call", source: "calls", source_id: c.id, event_time: c.booked_at!, ...who });
    if (["follow_up", "lost", "closed"].includes(c.outcome) && fresh(c.call_at)) {
      out.push({ event_name: "Showed", source: "calls", source_id: c.id, event_time: c.call_at, ...who });
    }
    const closedAt = c.outcome_logged_at ?? c.call_at;
    if (c.outcome === "closed" && fresh(closedAt)) {
      out.push({ event_name: "Client", source: "calls", source_id: c.id, event_time: closedAt, ...who });
    }
  }

  // Contacted: the first setter call a lead actually picked up.
  const firstPickup = new Map<string, SetterCallRow>();
  for (const s of setterCalls) {
    if (!s.showed || s.cancelled) continue;
    const key = normPhone(s.lead_phone) ?? s.ghl_contact_id ?? s.id;
    const prev = firstPickup.get(key);
    if (!prev || new Date(s.call_at) < new Date(prev.call_at)) firstPickup.set(key, s);
  }
  for (const s of Array.from(firstPickup.values())) {
    if (!fresh(s.call_at) || alreadyClient(s.lead_phone, s.call_at)) continue;
    out.push({ event_name: "Contacted", source: "setter_calls", source_id: s.id, event_time: s.call_at, email: null, phone: s.lead_phone, contact_id: s.ghl_contact_id });
  }
  return out.filter((e) => normEmail(e.email) || normPhone(e.phone) || e.contact_id);
}

// ---------------------------------------------------------------- sending

export interface CapiRunResult {
  due: number;
  sent: number;
  skipped_already_sent: number;
  test_event_code?: string;
  error?: string;
  events_received?: number;
}

/**
 * One run: work out what is due, drop what was already sent, send the rest in one request and
 * record it. With testEventCode the events go to Events Manager's Test events tab only (they do
 * not count and are not recorded as sent). With dryRun nothing is sent.
 */
export async function runMetaCapi(admin: SupabaseClient, opts: { testEventCode?: string; dryRun?: boolean } = {}): Promise<CapiRunResult & { preview?: unknown[] }> {
  const config = await getMetaCapiConfig(admin);
  const since = new Date(Date.now() - 8 * 86400000).toISOString();
  const [{ data: calls, error: e1 }, { data: setterCalls, error: e2 }] = await Promise.all([
    // Wide enough to see earlier closes for the "already a client" check.
    admin.from("calls").select("id, lead_email, lead_phone, booked_at, call_at, outcome, outcome_logged_at").gte("call_at", new Date(Date.now() - 400 * 86400000).toISOString()),
    admin.from("setter_calls").select("id, ghl_contact_id, lead_phone, call_at, showed, cancelled").gte("call_at", since),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  const due = pickEvents((calls ?? []) as CallRow[], (setterCalls ?? []) as SetterCallRow[]);

  const { data: sentRows } = await admin.from("meta_capi_events").select("event_name, source, source_id").eq("status", "sent").gte("event_time", since);
  const sentKeys = new Set((sentRows ?? []).map((r) => `${r.event_name}|${r.source}|${r.source_id}`));
  const todo = opts.testEventCode ? due : due.filter((e) => !sentKeys.has(`${e.event_name}|${e.source}|${e.source_id}`));
  const result: CapiRunResult & { preview?: unknown[] } = { due: due.length, sent: 0, skipped_already_sent: due.length - todo.length };

  if (opts.dryRun) return { ...result, preview: todo.map(toMetaEvent) };
  if (!config) return { ...result, error: "Meta isn't connected: paste the Conversions API token on the Settings page." };
  if (todo.length === 0) {
    await saveMetaCapiConfig(admin, { last_run_at: new Date().toISOString(), last_sent: 0, last_error: null });
    return result;
  }

  const body: Record<string, unknown> = { data: todo.map(toMetaEvent) };
  if (opts.testEventCode) body.test_event_code = opts.testEventCode;
  const res = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(config.dataset_id)}/events?access_token=${encodeURIComponent(config.token)}`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    const error = `Meta ${res.status}: ${text.slice(0, 300)}`;
    if (!opts.testEventCode) await saveMetaCapiConfig(admin, { last_run_at: new Date().toISOString(), last_error: error });
    return { ...result, error, test_event_code: opts.testEventCode };
  }
  const received = (JSON.parse(text) as { events_received?: number }).events_received ?? 0;
  if (opts.testEventCode) return { ...result, sent: todo.length, events_received: received, test_event_code: opts.testEventCode };

  await admin.from("meta_capi_events").upsert(
    todo.map((e) => ({ event_name: e.event_name, source: e.source, source_id: e.source_id, event_time: e.event_time, status: "sent", sent_at: new Date().toISOString() })),
    { onConflict: "event_name,source,source_id" },
  );
  await saveMetaCapiConfig(admin, { last_run_at: new Date().toISOString(), last_sent: todo.length, last_error: null });
  return { ...result, sent: todo.length, events_received: received };
}
