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

/** Reads every matching row, 1,000 at a time (the database hands back at most 1,000 per request). */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await page(from, from + 999);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** One ad's whole history, so a paused ad can be judged on everything it ever did, not just the days on screen. */
export interface AdLife {
  id: string;
  name: string;
  on: boolean;
  spend: number;
  impressions: number;
  clicks: number;
  leads: number;
  first: string;
  last: string;
  daysRun: number;
}

export async function loadTrackerLifetime(supabase: SupabaseClient, client: string): Promise<AdLife[]> {
  const rows = await allRows<AdDay>((from, to) =>
    supabase.from("ad_daily").select("ad_id, day, ad_name, status, spend, impressions, link_clicks, leads").eq("client_name", client).order("day", { ascending: true }).order("ad_id").range(from, to)
  );
  const map = new Map<string, AdLife>();
  for (const r of rows) {
    const spend = Number(r.spend) || 0;
    let a = map.get(r.ad_id);
    if (!a) {
      a = { id: r.ad_id, name: r.ad_name, on: false, spend: 0, impressions: 0, clicks: 0, leads: 0, first: "", last: "", daysRun: 0 };
      map.set(r.ad_id, a);
    }
    a.name = r.ad_name || a.name;
    a.on = r.status === "ACTIVE"; // rows come oldest first, so the newest status wins
    a.spend += spend;
    a.impressions += Number(r.impressions) || 0;
    a.clicks += Number(r.link_clicks) || 0;
    a.leads += Number(r.leads) || 0;
    if (spend > 0) {
      a.first ||= r.day;
      a.last = r.day;
      a.daysRun += 1;
    }
  }
  return Array.from(map.values()).filter((a) => a.spend > 0);
}

/** Every client's totals for the same days, side by side. */
export interface ClientCompare {
  name: string;
  leads: number;
  spend: number;
  clicks: number;
  impressions: number;
  liveAds: number;
}

export async function loadClientCompare(supabase: SupabaseClient, names: string[], days: number): Promise<ClientCompare[]> {
  const rows = await allRows<Omit<AdDay, "ad_name"> & { client_name: string }>((from, to) =>
    supabase.from("ad_daily").select("client_name, ad_id, day, status, spend, impressions, link_clicks, leads").in("client_name", names).gte("day", isoDaysAgo(days)).order("day", { ascending: true }).order("ad_id").range(from, to)
  );
  const out = new Map<string, ClientCompare & { status: Map<string, string> }>(names.map((n) => [n, { name: n, leads: 0, spend: 0, clicks: 0, impressions: 0, liveAds: 0, status: new Map() }]));
  for (const r of rows) {
    const c = out.get(r.client_name);
    if (!c) continue;
    c.leads += Number(r.leads) || 0;
    c.spend += Number(r.spend) || 0;
    c.clicks += Number(r.link_clicks) || 0;
    c.impressions += Number(r.impressions) || 0;
    c.status.set(r.ad_id, r.status);
  }
  return Array.from(out.values()).map(({ status, ...c }) => ({ ...c, liveAds: Array.from(status.values()).filter((x) => x === "ACTIVE").length }));
}

/** Paused ads Harry has said stay off for now (15 Dec: Retarget p58). Shown, never suggested. */
export const KEEP_OFF = ["retarget p58"];
