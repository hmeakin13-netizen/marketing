import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Client Scoreboard: the thresholds that colour each client. Change a number here and the page follows.
 * Harry, 17 Dec 2026. Client cost per lead is judged at 3x the £20 target (standing rules, 16 Dec).
 */
export const SCOREBOARD_RULES = {
  red: {
    noLeadHours: 72, // no new lead for this long
    cplOver: 60, // cost per lead over 7 days above this
    noContactDays: 7, // no two-way contact with the client for this many days
    failedAlerts: 1, // this many lead alerts failed and were not re-sent
  },
  amber: {
    leadsDownPct: 50, // leads down this much or more on the previous 7 days
    cplFrom: 30, // cost per lead from this (up to the red line)
    noContactDays: 4, // no contact for this many days (up to the red line)
    noJobsDays: 14, // no jobs logged (client_outcomes) for this long
  },
  /** client_health counts as fresh for this long; after that the band is worked out from the flags above. */
  healthFreshHours: 30,
} as const;

export type Band = "red" | "amber" | "green";

export interface DayRow {
  day: string;
  leads: number; // Meta
  spend: number;
  ghl: number | null; // GoHighLevel, when the desk has counted that day
}

export interface ScoreRow {
  name: string;
  status: string; // live / onboarding
  fee: number | null;
  leads7: number | null; // GoHighLevel (source of truth); null = not counted
  leadsPrev7: number | null;
  metaLeads7: number;
  metaLeadsPrev7: number;
  spend7: number;
  cpl7: number | null; // spend / Meta leads, same 7 days
  jobsWon: { won: number | null; value: number | null; week: string } | null;
  lastLeadAt: string | null;
  lastContactAt: string | null;
  health: { band: Band | null; fresh: boolean; reason: string | null };
  band: Band;
  reasons: string[]; // every flag that fired, worst first, in plain English
  mismatch: string | null; // GHL vs Meta disagreement
  ghlNote: string | null;
  days: DayRow[]; // last 30 days, oldest first
  activity: { at: string; kind: string; summary: string }[];
}

const DAY = 86400000;
const ukDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const pounds = (n: number) => `£${n.toFixed(2)}`;

/** The 7 full days ending yesterday (UK), and the 7 before: the one window every lead number uses. */
export function windows(now = new Date()) {
  const today = ukDay(now);
  const back = (n: number) => ukDay(new Date(new Date(`${today}T12:00:00Z`).getTime() - n * DAY));
  return { today, from7: back(7), to7: back(1), fromPrev: back(14), toPrev: back(8), from30: back(30) };
}

export function ago(iso: string | null, now = new Date()): string {
  if (!iso) return "–";
  const h = (now.getTime() - new Date(iso).getTime()) / 3600000;
  if (h < 1) return "just now";
  if (h < 48) return `${Math.round(h)}h ago`;
  return `${Math.round(h / 24)} days ago`;
}

type Profile = { client_name: string; status: string; trade: string | null };
type Retainer = { client_name: string | null; monthly_fee: number | null };
type Ghl = { client_name: string; daily_from?: string | null; leads_7d: number | null; leads_prev_7d: number | null; daily: Record<string, number> | null; last_lead_at: string | null; last_contact_at: string | null; alert_failed_unresent: number; note: string | null; checked_at: string };
type Outcome = { client_name: string; week_start: string; won: number | null; won_value: number | null; created_at: string };
type Health = { client_name: string; band: Band | null; reason: string | null; computed_at: string };

/** Everything the page needs, read in one go (seven small queries at once). */
export async function loadScoreboard(supabase: SupabaseClient, now = new Date()): Promise<ScoreRow[]> {
  const w = windows(now);
  const [profiles, retainers, ghl, daily, outcomes, health, activity] = await Promise.all([
    supabase.from("ad_client_profiles").select("client_name, status, trade").neq("status", "left").neq("trade", "agency"),
    supabase.from("retainer_clients").select("client_name, monthly_fee").is("end_date", null),
    supabase.from("client_ghl_stats").select("*"),
    supabase.rpc("scoreboard_daily"),
    supabase.from("client_outcomes").select("client_name, week_start, won, won_value, created_at").gte("week_start", w.from30).order("week_start", { ascending: false }),
    supabase.from("client_health").select("client_name, band, reason, computed_at").gte("day", ukDay(new Date(now.getTime() - 3 * DAY))).order("computed_at", { ascending: false }),
    supabase.from("ad_activity").select("client_name, created_at, kind, summary").gte("created_at", new Date(now.getTime() - 30 * DAY).toISOString()).not("client_name", "is", null).order("created_at", { ascending: false }).limit(400),
  ]);

  // Every live client exactly once: the client list, plus anyone still paying who is not on it.
  const names = new Map<string, string>();
  for (const p of (profiles.data ?? []) as Profile[]) names.set(p.client_name, p.status);
  const fees = new Map<string, number | null>();
  for (const r of (retainers.data ?? []) as Retainer[]) {
    if (!r.client_name) continue;
    fees.set(r.client_name, r.monthly_fee == null ? null : Number(r.monthly_fee));
    if (!names.has(r.client_name)) names.set(r.client_name, "live");
  }
  names.delete("Apex-Leads");

  const ghlOf = new Map(((ghl.data ?? []) as Ghl[]).map((g) => [g.client_name, g]));
  const healthOf = new Map<string, Health>();
  for (const h of (health.data ?? []) as Health[]) if (!healthOf.has(h.client_name)) healthOf.set(h.client_name, h);
  const outcomesOf = new Map<string, Outcome[]>();
  for (const o of (outcomes.data ?? []) as Outcome[]) outcomesOf.set(o.client_name, [...(outcomesOf.get(o.client_name) ?? []), o]);
  const daysOf = new Map<string, Map<string, { leads: number; spend: number }>>();
  for (const d of (daily.data ?? []) as { client_name: string; day: string; leads: number; spend: number }[]) {
    const m = daysOf.get(d.client_name) ?? new Map();
    m.set(d.day, { leads: Number(d.leads), spend: Number(d.spend) });
    daysOf.set(d.client_name, m);
  }
  const actOf = new Map<string, ScoreRow["activity"]>();
  for (const a of (activity.data ?? []) as { client_name: string; created_at: string; kind: string; summary: string }[]) {
    const list = actOf.get(a.client_name) ?? [];
    if (list.length < 6) list.push({ at: a.created_at, kind: a.kind, summary: a.summary });
    actOf.set(a.client_name, list);
  }

  const R = SCOREBOARD_RULES;
  const rows: ScoreRow[] = [];
  names.forEach((status, name) => {
    const g = ghlOf.get(name);
    const meta = daysOf.get(name) ?? new Map();
    const sumMeta = (from: string, to: string, k: "leads" | "spend") => {
      let t = 0;
      meta.forEach((v, day) => {
        if (day >= from && day <= to) t += v[k];
      });
      return t;
    };
    const metaLeads7 = sumMeta(w.from7, w.to7, "leads");
    const metaLeadsPrev7 = sumMeta(w.fromPrev, w.toPrev, "leads");
    const spend7 = sumMeta(w.from7, w.to7, "spend");
    const cpl7 = metaLeads7 > 0 ? spend7 / metaLeads7 : null;
    const leads7 = g?.leads_7d ?? null;
    const leadsPrev7 = g?.leads_prev_7d ?? null;

    // Last lead: GoHighLevel's time if counted, otherwise the last day Meta logged one.
    let metaLast: string | null = null;
    meta.forEach((v, day) => {
      if (v.leads > 0 && (!metaLast || day > metaLast)) metaLast = day;
    });
    const lastLeadAt = g?.last_lead_at ?? (metaLast ? `${metaLast}T18:00:00Z` : null);

    // The desk only lists days that had a lead; days between its first listed day and when it last counted were 0.
    const ghlKeys = Object.keys(g?.daily ?? {}).sort();
    const ghlFrom = g?.daily_from ?? ghlKeys[0] ?? null;
    const ghlTo = g ? ukDay(new Date(g.checked_at)) : null;
    const ghlCounted = (d: string) => !!ghlFrom && !!ghlTo && d >= ghlFrom && d <= ghlTo;
    const days: DayRow[] = [];
    for (let i = 30; i >= 1; i--) {
      const d = ukDay(new Date(new Date(`${w.today}T12:00:00Z`).getTime() - i * DAY));
      const v = meta.get(d);
      days.push({ day: d, leads: v?.leads ?? 0, spend: v?.spend ?? 0, ghl: ghlCounted(d) ? Number(g!.daily![d] ?? 0) : null });
    }

    const out = outcomesOf.get(name) ?? [];
    const latest = out[0] ?? null;
    const h = healthOf.get(name);
    const healthFresh = !!h && now.getTime() - new Date(h.computed_at).getTime() < R.healthFreshHours * 3600000;

    // ---- the flags
    // Setting-up clients count as live once ads spend or a lead has reached them in the last 14 days.
    const recentLead = !!g?.last_lead_at && now.getTime() - new Date(g.last_lead_at).getTime() < 14 * DAY;
    const live = status !== "onboarding" || spend7 > 0 || metaLeads7 > 0 || recentLead;
    const red: string[] = [];
    const amber: string[] = [];
    if (!live) {
      amber.push("Not live yet: no ads running");
    } else {
      const hoursSinceLead = lastLeadAt ? (now.getTime() - new Date(lastLeadAt).getTime()) / 3600000 : Infinity;
      if (hoursSinceLead > R.red.noLeadHours) red.push(lastLeadAt ? `No lead for ${Math.floor(hoursSinceLead / 24)} days` : "No lead yet");
      if (cpl7 != null && cpl7 > R.red.cplOver) red.push(`Cost per lead ${pounds(cpl7)} (over £${R.red.cplOver})`);
      else if (cpl7 == null && spend7 > R.red.cplOver) red.push(`${pounds(spend7)} spent, no lead in 7 days`);
      else if (cpl7 != null && cpl7 >= R.amber.cplFrom) amber.push(`Cost per lead ${pounds(cpl7)}`);
      const now7 = leads7 ?? metaLeads7;
      const prev7 = leadsPrev7 ?? metaLeadsPrev7;
      if (prev7 > 0 && now7 <= prev7 * (1 - R.amber.leadsDownPct / 100)) amber.push(`Leads down ${Math.round((1 - now7 / prev7) * 100)}% (${now7} vs ${prev7})`);
      const lastJob = out.length ? new Date(out[0].created_at).getTime() : 0;
      if (now.getTime() - lastJob > R.amber.noJobsDays * DAY) amber.push(`No jobs logged for ${R.amber.noJobsDays}+ days`);
    }
    if ((g?.alert_failed_unresent ?? 0) >= R.red.failedAlerts) red.push(`${g!.alert_failed_unresent} lead alert${g!.alert_failed_unresent === 1 ? "" : "s"} failed, not re-sent`);
    const contactDays = g?.last_contact_at ? (now.getTime() - new Date(g.last_contact_at).getTime()) / DAY : null;
    if (contactDays != null && contactDays >= R.red.noContactDays) red.push(`No contact for ${Math.floor(contactDays)} days`);
    else if (contactDays != null && contactDays >= R.amber.noContactDays) amber.push(`No contact for ${Math.floor(contactDays)} days`);

    const band: Band = red.length ? "red" : amber.length ? "amber" : "green";
    const mismatch =
      leads7 != null && leads7 !== metaLeads7
        ? `GoHighLevel ${leads7}, Meta ${metaLeads7}`
        : null;
    rows.push({
      name,
      status,
      fee: fees.has(name) ? fees.get(name)! : null,
      leads7,
      leadsPrev7,
      metaLeads7,
      metaLeadsPrev7,
      spend7,
      cpl7,
      jobsWon: latest ? { won: latest.won, value: latest.won_value == null ? null : Number(latest.won_value), week: latest.week_start } : null,
      lastLeadAt,
      lastContactAt: g?.last_contact_at ?? null,
      health: { band: healthFresh ? h!.band : band, fresh: healthFresh, reason: h?.reason ?? null },
      band,
      reasons: [...red, ...amber],
      mismatch,
      ghlNote: g ? g.note : "GoHighLevel not counted yet",
      days,
      activity: actOf.get(name) ?? [],
    });
  });
  const rank: Record<Band, number> = { red: 0, amber: 1, green: 2 };
  return rows.sort((a, b) => rank[a.band] - rank[b.band] || b.reasons.length - a.reasons.length || a.name.localeCompare(b.name));
}
