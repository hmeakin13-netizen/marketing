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

/** Clients with any ad spend in the last 60 days, busiest first. */
export async function loadTrackerClients(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase
    .from("ad_daily")
    .select("client_name, spend")
    .gte("day", isoDaysAgo(60))
    .gt("spend", 0)
    .limit(5000);
  const totals = new Map<string, number>();
  for (const r of data ?? []) totals.set(r.client_name, (totals.get(r.client_name) ?? 0) + Number(r.spend));
  return Array.from(totals.entries())
    .filter(([name]) => !/bogus/i.test(name))
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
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
