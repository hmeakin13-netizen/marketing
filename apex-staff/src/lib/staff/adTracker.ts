import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** One row per ad per day, written hourly by meta-ads-monitor (publish_ad_daily). Days end yesterday. */
export interface AdDay {
  ad_id: string;
  day: string;
  ad_name: string;
  status: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  leads: number;
}

export interface AdChange {
  created_at: string;
  kind: string;
  summary: string;
  reason: string | null;
}

export const TRACKER_DAYS = [3, 7, 14, 30] as const;

function isoDaysAgo(n: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Ads whose consent was pulled (the Patrick testimonials): never suggested, never switched back on. */
const ALWAYS_BLOCKED = ["patrick"];

export interface TrackerClient {
  name: string;
  targetCpl: number | null;
  maxCpl: number | null;
  dailyCap: number | null;
  blocked: string[];
}

/**
 * Current clients with an ad account, busiest first. Clients who have left are not listed; a client
 * with no spend yet (a new one) still is.
 */
export async function loadTrackerClients(supabase: SupabaseClient): Promise<TrackerClient[]> {
  const [{ data }, { data: profiles }] = await Promise.all([
    supabase.from("ad_daily").select("client_name, spend").gte("day", isoDaysAgo(60)).gt("spend", 0).limit(5000),
    supabase.from("ad_client_profiles").select("client_name, status, meta_ad_account_id, monitor"),
  ]);
  const totals = new Map<string, number>();
  for (const r of data ?? []) totals.set(r.client_name, (totals.get(r.client_name) ?? 0) + Number(r.spend));
  const num = (v: unknown) => (v == null || v === "" || !isFinite(Number(v)) ? null : Number(v));
  return (profiles ?? [])
    .filter((p) => p.status !== "left" && p.meta_ad_account_id)
    .map((p) => {
      const m = (p.monitor ?? {}) as Record<string, unknown>;
      const extra = Array.isArray(m.blocked_ads) ? (m.blocked_ads as unknown[]).map((x) => String(x).toLowerCase()) : [];
      return { name: p.client_name as string, targetCpl: num(m.target_cpl), maxCpl: num(m.max_cpl), dailyCap: num(m.daily_budget), blocked: [...ALWAYS_BLOCKED, ...extra] };
    })
    .sort((a, b) => (totals.get(b.name) ?? 0) - (totals.get(a.name) ?? 0) || a.name.localeCompare(b.name));
}

/** The chosen range plus the same-length period before it (for "up or down" arrows). */
export async function loadTrackerRows(supabase: SupabaseClient, client: string, days: number) {
  const { data } = await supabase
    .from("ad_daily")
    .select("ad_id, day, ad_name, status, spend, impressions, link_clicks, leads")
    .eq("client_name", client)
    .gte("day", isoDaysAgo(days * 2))
    .order("day", { ascending: true })
    .limit(5000);
  return (data ?? []).map((r) => ({
    ...r,
    spend: Number(r.spend) || 0,
    impressions: Number(r.impressions) || 0,
    link_clicks: Number(r.link_clicks) || 0,
    leads: Number(r.leads) || 0,
  })) as AdDay[];
}

/** What we changed on this client's ads recently (ad_activity), newest first. */
export async function loadTrackerChanges(supabase: SupabaseClient, client: string, days: number) {
  const word = client.split(/[\s(]/)[0]; // "JRP Landscape & Gardening (Jamie...)" -> "JRP"
  const { data } = await supabase
    .from("ad_activity")
    .select("created_at, kind, summary, reason")
    .ilike("client_name", `%${word}%`)
    .gte("created_at", isoDaysAgo(Math.max(days, 14)))
    .order("created_at", { ascending: false })
    .limit(60);
  return (data ?? []) as AdChange[];
}

export interface DoItRow {
  id: number;
  ad_id: string | null;
  action: "pause" | "resume" | "swap" | "budget";
  summary: string;
  created_at: string;
  undo_of: number | null;
  /** queued until the Ad Operator marks the order done; then done or failed, with what it reported. */
  state: "queued" | "done" | "failed";
  result: string | null;
}

/** Recommendations Harry has confirmed for this client in the last 14 days, with what the ad team did about each. */
export async function loadDoIts(supabase: SupabaseClient, client: string): Promise<DoItRow[]> {
  const { data } = await supabase
    .from("ad_do_its")
    .select("id, ad_id, action, summary, created_at, undo_of, order:harry_orders(status, result)")
    .eq("client_name", client)
    .gte("created_at", isoDaysAgo(14))
    .order("created_at", { ascending: false })
    .limit(60);
  return (data ?? []).map((r) => {
    const order = (Array.isArray(r.order) ? r.order[0] : r.order) as { status?: string; result?: string | null } | null;
    const result = order?.result ?? null;
    const state = order?.status === "done" ? (/^\s*FAILED/i.test(result ?? "") ? "failed" : "done") : "queued";
    return { id: r.id, ad_id: r.ad_id, action: r.action, summary: r.summary, created_at: r.created_at, undo_of: r.undo_of, state, result } as DoItRow;
  });
}

/** Paused ads Harry has said stay off for now (15 Dec: Retarget p58). Shown, never suggested. */
export const KEEP_OFF = ["retarget p58"];
