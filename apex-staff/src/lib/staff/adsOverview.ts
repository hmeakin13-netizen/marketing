import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdsClient } from "./ads";
import type { AppointmentProgress } from "./appointments";
import { trialDone, type TrialProgress } from "./trials";

/** Per-client numbers from ad_daily (ads_overview() in the database): one definition for every page. */
export interface OverviewRow {
  client_name: string;
  leads_7d: number;
  spend_7d: number;
  last_lead: string | null;
  first_spend: string | null;
  leads_all: number;
  spend_all: number;
}

export async function loadOverview(supabase: SupabaseClient): Promise<Map<string, OverviewRow>> {
  const { data } = await supabase.rpc("ads_overview");
  const rows = ((data ?? []) as OverviewRow[]).map((r) => ({ ...r, leads_7d: Number(r.leads_7d), spend_7d: Number(r.spend_7d), leads_all: Number(r.leads_all), spend_all: Number(r.spend_all) }));
  return new Map(rows.map((r) => [r.client_name, r]));
}

export type Light = "red" | "amber" | "green" | "grey";
export interface Tile {
  label: string;
  value: string;
  tone?: "bad" | "warn" | "good";
}
export interface ClientCard {
  name: string;
  kind: "leads" | "appointments" | "trial" | "own" | "not_live" | "error";
  light: Light;
  /** Plain, sentence case: Behind, On track, Ahead, Winning jobs ... */
  chip: string;
  behind: boolean;
  tiles: Tile[];
  /** One line on what to do, for a client who is behind. */
  advice: string | null;
  /** Smaller things the monitor spotted. Shown folded away so they never contradict the chip. */
  checks: string[];
  leads7d: number;
  costPerLead: number | null;
  lastLeadDays: number | null;
}

export const pounds = (n: number | null | undefined) => (n == null || !isFinite(n) ? "–" : `£${Math.round(n).toLocaleString("en-GB")}`);
const daysBetween = (fromIso: string, toIso: string) => Math.round((Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) / 86400000);
const agoText = (d: number | null) => (d == null ? "None yet" : d <= 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`);

/** Every client as the same shape of card: a light, a chip and four numbers. Behind clients first. */
export function buildClientCards(input: { snapshot: AdsClient[]; overview: Map<string, OverviewRow>; trials: TrialProgress[]; appointments: AppointmentProgress[]; today: string }): ClientCard[] {
  const { snapshot, overview, trials, appointments, today } = input;
  const trialOf = new Map(trials.map((t) => [t.client_name, t]));
  const apptOf = new Map(appointments.map((a) => [a.client_name, a]));
  const names = Array.from(new Set([...snapshot.map((c) => c.name), ...trials.map((t) => t.client_name), ...appointments.map((a) => a.client_name)]));
  const snapOf = new Map(snapshot.map((c) => [c.name, c]));

  const cards = names.map((name): ClientCard => {
    const c = snapOf.get(name);
    const o = overview.get(name);
    const lastLeadDays = o?.last_lead ? daysBetween(o.last_lead, today) : null;
    const cpl7 = o && o.leads_7d > 0 ? o.spend_7d / o.leads_7d : null;
    const checks = (c?.flags ?? []).map((f) => f.text);
    const lastLead: Tile = { label: "Last lead", value: agoText(lastLeadDays), tone: lastLeadDays != null && lastLeadDays >= 4 ? "bad" : lastLeadDays != null && lastLeadDays >= 2 ? "warn" : undefined };
    const cplTile: Tile = { label: "Cost per lead, 7 days", value: pounds(cpl7), tone: c?.cpl?.sev === 2 ? "bad" : c?.cpl?.sev === 1 ? "warn" : undefined };
    const base = { name, checks, leads7d: o?.leads_7d ?? 0, costPerLead: cpl7, lastLeadDays, advice: null as string | null, behind: false };

    const trial = trialOf.get(name);
    if (trial) {
      const done = trialDone(trial);
      return {
        ...base,
        kind: "trial",
        light: done ? "amber" : "green",
        chip: done ? "Trial complete" : "Free trial",
        tiles: [
          { label: `Real leads (of ${trial.target})`, value: `${trial.qualified} of ${trial.target}`, tone: done ? "good" : undefined },
          { label: "Days live", value: o?.first_spend ? String(Math.max(1, daysBetween(o.first_spend, today))) : "Not live" },
          lastLead,
          { label: "Spent", value: pounds(trial.spend) },
        ],
        advice: done ? "Trial complete: offer £497 Growth or £1,000 Pro." : null,
      };
    }

    const appt = apptOf.get(name);
    if (appt) {
      return {
        ...base,
        kind: "appointments",
        light: appt.awaiting_outcome ? "amber" : "green",
        chip: appt.won > 0 ? "Winning jobs" : "On track",
        tiles: [
          { label: "Appointments", value: String(appt.booked) },
          { label: "Jobs won", value: String(appt.won), tone: appt.won > 0 ? "good" : undefined },
          { label: "Job value", value: pounds(appt.won_value) },
          { label: "Cost per appointment", value: appt.booked ? pounds(appt.spend / appt.booked) : "–" },
        ],
        advice: appt.awaiting_outcome ? `Ask them how ${appt.awaiting_outcome} visit${appt.awaiting_outcome === 1 ? "" : "s"} went: won or not?` : null,
      };
    }

    if (!c || c.state === "NOT_LIVE") {
      return { ...base, kind: "not_live", light: "grey", chip: "Not live yet", tiles: [{ label: "Leads, 7 days", value: "0" }, { label: "Spend, 7 days", value: pounds(0) }, lastLead, cplTile] };
    }
    if (c.state === "ERROR") {
      return { ...base, kind: "error", light: "amber", chip: "Can't read Meta", tiles: [{ label: "Leads, 7 days", value: String(base.leads7d) }, { label: "Spend, 7 days", value: pounds(o?.spend_7d) }, lastLead, cplTile], checks: [c.error ?? "Meta did not answer", ...checks] };
    }

    const g = c.guarantee;
    if (g && c.state === "ACTIVE" && g.required) {
      const behind = !g.too_early && (g.status === "WILL MISS" || g.status === "AT RISK");
      const projected = g.projected != null ? Math.round(g.projected) : null;
      return {
        ...base,
        kind: "leads",
        behind,
        light: behind ? (g.status === "WILL MISS" ? "red" : "amber") : g.too_early ? "grey" : "green",
        chip: behind ? "Behind" : g.too_early ? "Too early to say" : g.status === "AHEAD" ? "Ahead" : "On track",
        tiles: [
          { label: "Leads so far", value: `${g.counted} of ${g.required}`, tone: behind ? "bad" : undefined },
          { label: "Should have by now", value: g.pace != null ? String(Math.round(g.pace)) : "–" },
          behind && projected != null ? { label: "Heading for", value: `${projected} of ${g.required}`, tone: "bad" } : lastLead,
          cplTile,
        ],
        advice: !behind
          ? null
          : lastLeadDays != null && lastLeadDays >= 3
            ? `No lead for ${lastLeadDays} days. Swap in a fresh ad.`
            : `Day ${g.day} of ${g.window}: needs ${Math.max(0, g.required - g.counted)} more leads. Move money to the best ad or swap the weakest.`,
      };
    }
    if (g && c.state === "HIT") {
      return { ...base, kind: "leads", light: "green", chip: "Guarantee met", tiles: [{ label: "Leads so far", value: `${g.counted} of ${g.required}`, tone: "good" }, { label: "Leads, 7 days", value: String(base.leads7d) }, lastLead, cplTile] };
    }
    if (g && c.state === "FREE_TRIAL") {
      const owed = g.owed_remaining ?? 0;
      return {
        ...base,
        kind: "leads",
        behind: owed > 0,
        light: owed > 0 ? "red" : "green",
        chip: owed > 0 ? "Behind" : "Guarantee met",
        tiles: [{ label: "Leads still owed", value: String(owed), tone: owed > 0 ? "bad" : "good" }, { label: "Leads, 7 days", value: String(base.leads7d) }, lastLead, cplTile],
        advice: owed > 0 ? `Working free until ${owed} more lead${owed === 1 ? "" : "s"} are delivered. Swap in a fresh ad if the last lead is more than 3 days old.` : null,
      };
    }
    // No guarantee to chase (Growth clients and Apex's own ads): judged on cost per lead alone.
    const costly = c.cpl?.sev === 2;
    return {
      ...base,
      kind: c.own ? "own" : "leads",
      behind: costly,
      light: costly ? "red" : c.cpl?.sev === 1 ? "amber" : "green",
      chip: costly ? "Costly leads" : "On track",
      tiles: [{ label: "Leads, 7 days", value: String(base.leads7d) }, { label: "Spend, 7 days", value: pounds(o?.spend_7d) }, lastLead, cplTile],
      advice: costly ? `Leads are costing ${pounds(cpl7)} against a ${pounds(c.cpl?.max)} limit. Pause the dearest ad.` : null,
    };
  });

  const rank: Record<Light, number> = { red: 0, amber: 1, green: 2, grey: 3 };
  return cards.sort((a, b) => Number(b.behind) - Number(a.behind) || rank[a.light] - rank[b.light] || a.name.localeCompare(b.name));
}
