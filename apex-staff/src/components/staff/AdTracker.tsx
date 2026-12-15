"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { queueDoIt, type DoItInput } from "@/app/(app)/ads/tracker/actions";

export interface TrackerRow {
  ad_id: string;
  day: string;
  ad_name: string;
  status: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  leads: number;
}
export interface TrackerChange {
  created_at: string;
  kind: string;
  summary: string;
  reason: string | null;
}

type Flag = "win" | "starved" | "poor" | "avg" | "testing" | "paused_win" | "blocked" | "off";

/** What the client pays for a lead at most, and their daily ad spend cap, from their monitor settings. */
export interface TrackerLimits {
  targetCpl: number | null;
  maxCpl: number | null;
  dailyCap: number | null;
}
/** Under this much spend an ad is still being tested: no keep-or-kill call before then. */
const TEST_SPEND = 100;
export interface TrackerDoIt {
  id: number;
  ad_id: string | null;
  action: "pause" | "resume" | "swap" | "budget";
  summary: string;
  created_at: string;
  undo_of: number | null;
  state: "queued" | "done" | "failed";
  result: string | null;
}

/** An ad's whole history (every day it ever ran). */
export interface TrackerLife {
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
export interface TrackerCompare {
  name: string;
  leads: number;
  spend: number;
  clicks: number;
  impressions: number;
  liveAds: number;
}
type SortKey = "name" | "leads" | "cpl" | "spend" | "ctr" | "views";
/** One thing the tracker suggests. "do" has a clear gap in the data behind it; "watch" does not, so it gets no button. */
interface Rec {
  key: string;
  list: "bad" | "todo";
  strength: "do" | "watch";
  text: string;
  input: DoItInput;
}
/** Suggestions need at least this many days on screen. Never act on 1 or 2 days. */
const MIN_DAYS = 7;

type Metric = "leads" | "spend" | "clicks" | "ctr" | "cumLeads" | "cpl";

const COLOURS = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#db2777", "#65a30d", "#ca8a04", "#475569"];
const FLAG_INFO: Record<Flag, { label: string; cls: string; help: string }> = {
  win: { label: "Winning", cls: "bg-emerald-100 text-emerald-800 border-emerald-300", help: "On, and getting leads at or below the account's average cost per lead" },
  starved: { label: "Good but starved", cls: "bg-amber-100 text-amber-800 border-amber-300", help: "Strong click rate but Meta has hardly spent on it. Give it its own test, don't turn it off" },
  poor: { label: "Poor", cls: "bg-rose-100 text-rose-800 border-rose-300", help: "Spent about 2x the normal cost per lead with no leads, or a weak click rate on plenty of views" },
  avg: { label: "Average", cls: "bg-sky-100 text-sky-800 border-sky-300", help: "Getting leads, but dearer than the account average" },
  testing: { label: "Testing", cls: "bg-zinc-100 text-zinc-700 border-zinc-300", help: "Under £100 spent or not enough data yet to call it" },
  paused_win: { label: "Paused winner", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", help: "Paused, but it was getting leads at or below the account average. Worth a look" },
  blocked: { label: "Off, can't restore", cls: "bg-zinc-100 text-zinc-500 border-zinc-300", help: "Consent was pulled. It must never be switched back on" },
  off: { label: "Off", cls: "bg-white text-zinc-400 border-zinc-200", help: "Paused" },
};
const METRICS: { value: Metric; label: string }[] = [
  { value: "cumLeads", label: "Leads (running total)" },
  { value: "leads", label: "Leads per day" },
  { value: "spend", label: "Spend per day (£)" },
  { value: "clicks", label: "Clicks per day" },
  { value: "ctr", label: "Click rate (%)" },
  { value: "cpl", label: "Cost per lead so far (£)" },
];

const gbp = (n: number | null, dp = 2) => (n == null || !isFinite(n) ? "–" : `£${n.toFixed(dp)}`);
const pct = (n: number | null) => (n == null || !isFinite(n) ? "–" : `${n.toFixed(2)}%`);
const shortDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

function dayList(days: number) {
  const out: string[] = [];
  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 1); // data runs to yesterday
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setUTCDate(d.getUTCDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

interface AdStat {
  id: string;
  name: string;
  on: boolean;
  spend: number;
  impressions: number;
  clicks: number;
  leads: number;
  ctr: number | null;
  cpl: number | null;
  share: number;
  prevLeads: number;
  prevSpend: number;
  byDay: Map<string, TrackerRow>;
  flag: Flag;
}

export function AdTracker({
  clients,
  client,
  days,
  rows,
  changes,
  limits,
  blocked,
  keepOff,
  doIts,
  canDoIt,
  lifetime,
  compare,
}: {
  clients: string[];
  client: string;
  days: number;
  rows: TrackerRow[];
  changes: TrackerChange[];
  limits: TrackerLimits;
  /** Ad ids or bits of ad names whose consent was pulled, lower case. */
  blocked: string[];
  /** Paused ads Harry has said stay off for now. */
  keepOff: string[];
  doIts: TrackerDoIt[];
  canDoIt: boolean;
  lifetime: TrackerLife[];
  compare: TrackerCompare[];
}) {
  const router = useRouter();
  const go = (c: string, d: number) => router.push(`/ads/tracker?client=${encodeURIComponent(c)}&days=${d}`);
  const dates = useMemo(() => dayList(days), [days]);
  const start = dates[0];

  const { ads, totals, prev, refCpl, avgCpl, accCtr } = useMemo(() => {
    const map = new Map<string, AdStat>();
    const totals = { spend: 0, impressions: 0, clicks: 0, leads: 0 };
    const prev = { spend: 0, leads: 0, clicks: 0, impressions: 0 };
    for (const r of rows) {
      let a = map.get(r.ad_id);
      if (!a) {
        a = { id: r.ad_id, name: r.ad_name, on: false, spend: 0, impressions: 0, clicks: 0, leads: 0, ctr: null, cpl: null, share: 0, prevLeads: 0, prevSpend: 0, byDay: new Map(), flag: "testing" };
        map.set(r.ad_id, a);
      }
      a.name = r.ad_name || a.name;
      a.on = r.status === "ACTIVE";
      if (r.day >= start) {
        a.spend += r.spend;
        a.impressions += r.impressions;
        a.clicks += r.link_clicks;
        a.leads += r.leads;
        a.byDay.set(r.day, r);
        totals.spend += r.spend;
        totals.impressions += r.impressions;
        totals.clicks += r.link_clicks;
        totals.leads += r.leads;
      } else {
        a.prevSpend += r.spend;
        a.prevLeads += r.leads;
        prev.spend += r.spend;
        prev.leads += r.leads;
        prev.clicks += r.link_clicks;
        prev.impressions += r.impressions;
      }
    }
    const allLeads = totals.leads + prev.leads;
    const refCpl = allLeads > 0 ? (totals.spend + prev.spend) / allLeads : null;
    const accCtr = totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0;
    // The average the flags are measured against: this period's, or both periods' when this one has no leads.
    const avgCpl = totals.leads > 0 ? totals.spend / totals.leads : refCpl;
    const list = Array.from(map.values()).filter((a) => a.spend > 0 || a.on);
    for (const a of list) {
      a.ctr = a.impressions > 0 ? (a.clicks / a.impressions) * 100 : null;
      a.cpl = a.leads > 0 ? a.spend / a.leads : null;
      a.share = totals.spend > 0 ? (a.spend / totals.spend) * 100 : 0;
      // "Winning" means at or below the account's average for this period, to the penny. Nothing more generous.
      const atOrBelowAverage = a.leads > 0 && (avgCpl == null || Math.round((a.cpl ?? Infinity) * 100) <= Math.round(avgCpl * 100));
      const isBlocked = blocked.some((b) => a.id === b || a.name.toLowerCase().includes(b));
      if (isBlocked) a.flag = "blocked";
      else if (!a.on) a.flag = atOrBelowAverage ? "paused_win" : "off"; // a paused ad is never "Winning"
      else if (a.leads === 0 && refCpl != null && a.spend >= 2 * refCpl) a.flag = "poor";
      else if (a.leads === 0 && a.impressions >= 800 && (a.ctr ?? 0) < 0.8) a.flag = "poor";
      else if (atOrBelowAverage) a.flag = "win";
      else if (a.leads > 0 && avgCpl != null && a.spend >= TEST_SPEND && (a.cpl ?? 0) >= 1.5 * avgCpl) a.flag = "poor";
      else if (a.leads > 0) a.flag = a.spend + a.prevSpend >= TEST_SPEND ? "avg" : "testing";
      else if (a.share < 10 && a.clicks >= 2 && (a.ctr ?? 0) >= Math.max(1.5, accCtr)) a.flag = "starved";
      else a.flag = "testing";
    }
    list.sort((x, y) => Number(y.on) - Number(x.on) || y.spend - x.spend);
    return { ads: list, totals, prev, refCpl, avgCpl, accCtr };
  }, [rows, start, blocked]);

  const defaultPick = useMemo(() => {
    const pick = ads.filter((a) => a.on).slice(0, 5).map((a) => a.id);
    for (const a of ads) if (a.flag === "starved" && !pick.includes(a.id)) pick.push(a.id);
    return pick.slice(0, 8);
  }, [ads]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const shown = picked ?? defaultPick;
  const [metric, setMetric] = useState<Metric>("cumLeads");

  const colourOf = (id: string) => COLOURS[ads.findIndex((a) => a.id === id) % COLOURS.length];
  const toggle = (id: string) =>
    setPicked((cur) => {
      const base = cur ?? defaultPick;
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    });

  const series = shown
    .map((id) => ads.find((a) => a.id === id))
    .filter((a): a is AdStat => !!a)
    .map((a) => {
      let cumLeads = 0;
      let cumSpend = 0;
      const values = dates.map((d) => {
        const r = a.byDay.get(d);
        const spend = r?.spend ?? 0;
        const leads = r?.leads ?? 0;
        const clicks = r?.link_clicks ?? 0;
        const imps = r?.impressions ?? 0;
        cumLeads += leads;
        cumSpend += spend;
        switch (metric) {
          case "leads": return leads;
          case "cumLeads": return cumLeads;
          case "spend": return spend;
          case "clicks": return clicks;
          case "ctr": return imps > 0 ? (clicks / imps) * 100 : null;
          case "cpl": return cumLeads > 0 ? cumSpend / cumLeads : null;
        }
      });
      return { id: a.id, name: a.name, colour: colourOf(a.id), values };
    });

  // The whole account, day by day: every ad's leads and spend added together, plus the cost per lead
  // over the 7 days up to that day (uses the earlier period's rows too, so there is no spike at the start).
  const accountDays = useMemo(() => {
    const byDay = new Map<string, { spend: number; leads: number }>();
    for (const r of rows) {
      const t = byDay.get(r.day) ?? { spend: 0, leads: 0 };
      t.spend += r.spend;
      t.leads += r.leads;
      byDay.set(r.day, t);
    }
    return dates.map((d) => {
      const today = byDay.get(d) ?? { spend: 0, leads: 0 };
      let wSpend = 0;
      let wLeads = 0;
      const base = new Date(`${d}T00:00:00Z`);
      for (let k = 0; k < 7; k++) {
        const day = new Date(base);
        day.setUTCDate(day.getUTCDate() - k);
        const t = byDay.get(day.toISOString().slice(0, 10));
        if (t) {
          wSpend += t.spend;
          wLeads += t.leads;
        }
      }
      // No lead in the 7 days but money spent: plot the 7 days' spend (the cost if a lead came now), marked as "no lead yet".
      return { day: d, spend: today.spend, leads: today.leads, cpl: wLeads > 0 ? wSpend / wLeads : wSpend > 0 ? wSpend : null, noLead: wLeads === 0 && wSpend > 0 };
    });
  }, [rows, dates]);

  const tCpl = totals.leads > 0 ? totals.spend / totals.leads : null;
  const pCpl = prev.leads > 0 ? prev.spend / prev.leads : null;
  // Click a column heading to sort by it; click again to flip. Both tables share the choice.
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "spend", dir: -1 });
  const sortBy = (key: SortKey) => setSort((cur) => (cur.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: key === "name" || key === "cpl" ? 1 : -1 }));
  const sorted = <T extends { name: string; leads: number; cpl: number | null; spend: number; ctr: number | null; impressions: number }>(list: T[]) =>
    list.slice().sort((x, y) => {
      if (sort.key === "name") return sort.dir * x.name.localeCompare(y.name);
      const v = (a: T): number | null => (sort.key === "views" ? a.impressions : sort.key === "leads" ? a.leads : sort.key === "spend" ? a.spend : sort.key === "cpl" ? a.cpl : a.ctr);
      const a = v(x), b = v(y);
      // Ads with no figure (no leads, so no cost per lead) always sit at the bottom.
      if (a == null || b == null) return a == null && b == null ? 0 : a == null ? 1 : -1;
      return sort.dir * (Number(a) - Number(b));
    });
  const head = (key: SortKey, label: string, right = true) => (
    <th className={`px-4 py-3 ${right ? "text-right" : ""}`} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      <button onClick={() => sortBy(key)} className={`uppercase tracking-wide hover:text-zinc-900 ${sort.key === key ? "font-bold text-zinc-900" : ""}`} title="Sort by this column">
        {label} {sort.key === key ? (sort.dir === 1 ? "▲" : "▼") : <span className="text-zinc-300">↕</span>}
      </button>
    </th>
  );
  const liveAds = sorted(ads.filter((a) => a.on));
  // Paused ads are judged on their whole history, so one that ran a month ago still shows what it did.
  const lifeTotals = lifetime.reduce((t, a) => ({ spend: t.spend + a.spend, leads: t.leads + a.leads }), { spend: 0, leads: 0 });
  const lifeCpl = lifeTotals.leads > 0 ? lifeTotals.spend / lifeTotals.leads : null;
  const pausedAll = lifetime
    .filter((a) => !a.on)
    .map((a) => {
      const ctr = a.impressions > 0 ? (a.clicks / a.impressions) * 100 : null;
      const cpl = a.leads > 0 ? a.spend / a.leads : null;
      return { ...a, ctr, cpl };
    });
  const pausedAds = sorted(pausedAll);
  const capForPeriod = limits.dailyCap != null ? limits.dailyCap * days : null;
  const cplTone = tCpl == null || limits.targetCpl == null ? "" : tCpl <= limits.targetCpl ? "text-emerald-600" : limits.maxCpl != null && tCpl > limits.maxCpl ? "text-rose-600" : "text-amber-600";
  const spendTone = capForPeriod == null ? "" : totals.spend > capForPeriod * 1.05 ? "text-rose-600" : "text-emerald-600";

  // ---- recommendations: only where the data shows a clear gap
  const dailyNow = Math.round(totals.spend / days);
  const recs = useMemo(() => {
    const out: Rec[] = [];
    const enough = days >= MIN_DAYS;
    const held = (a: AdStat) => keepOff.some((k) => a.name.toLowerCase().includes(k));
    const spare = ads.filter((a) => a.flag === "paused_win" && !held(a)).sort((x, y) => (x.cpl ?? 1e9) - (y.cpl ?? 1e9));
    const numbers = (a: AdStat) =>
      `${gbp(a.spend)} spent in ${days} days, ${a.leads} lead${a.leads === 1 ? "" : "s"}, ${a.leads ? `${gbp(a.cpl)} a lead` : "no leads"} (account average ${gbp(avgCpl)}), click rate ${pct(a.ctr)} (account ${pct(accCtr)}), ${a.impressions.toLocaleString("en-GB")} views.`;
    let swapUsed = false;
    for (const a of ads.filter((x) => x.on)) {
      const tested = a.spend + a.prevSpend >= TEST_SPEND; // keep or kill only after £100
      const dearLeads = a.leads > 0 && avgCpl != null && (a.cpl ?? 0) >= 1.5 * avgCpl;
      const noLeads = a.leads === 0 && avgCpl != null && a.spend >= 2 * avgCpl;
      const weakClicks = a.impressions >= 1000 && accCtr > 0 && (a.ctr ?? 0) < accCtr / 2;
      const gap = dearLeads || noLeads || weakClicks;
      if (!gap) continue;
      const why = dearLeads ? `costs ${gbp(a.cpl)} a lead, at least 1.5 times the account average` : noLeads ? `has spent ${gbp(a.spend)} with no leads` : `has a click rate under half the account's on ${a.impressions.toLocaleString("en-GB")} views`;
      const swapIn = !swapUsed ? spare[0] : undefined;
      const clear = tested && enough;
      if (swapIn && clear) swapUsed = true;
      out.push({
        key: `pause-${a.id}`,
        list: "bad",
        strength: clear ? "do" : "watch",
        text: clear
          ? swapIn
            ? `Swap "${a.name}" for "${swapIn.name}": it ${why}.`
            : `Pause "${a.name}": it ${why}.`
          : `"${a.name}" ${why}, but ${!tested ? "it is still testing (under £100 spent)" : `this is only ${days} days of data`}. Watch it.`,
        input: {
          client,
          action: swapIn && clear ? "swap" : "pause",
          adId: a.id,
          adName: a.name,
          swapInId: swapIn && clear ? swapIn.id : null,
          swapInName: swapIn && clear ? swapIn.name : null,
          summary: swapIn && clear ? `Pause "${a.name}" and switch "${swapIn.name}" back on in its place.` : `Pause "${a.name}".`,
          evidence: numbers(a),
        },
      });
    }
    for (const a of spare.slice(swapUsed ? 1 : 0, 3))
      out.push({
        key: `resume-${a.id}`,
        list: "todo",
        strength: enough ? "do" : "watch",
        text: `"${a.name}" is PAUSED but was getting leads at ${gbp(a.cpl)} each. Switch it back on.`,
        input: { client, action: "resume", adId: a.id, adName: a.name, summary: `Switch "${a.name}" back on.`, evidence: numbers(a) },
      });
    const cap = limits.dailyCap;
    const liveWinner = ads.some((a) => a.flag === "win");
    if (cap != null && totals.spend > 0) {
      if (dailyNow > Math.round(cap * 1.05))
        out.push({
          key: "budget-down",
          list: "bad",
          strength: "do",
          text: `Spend is running at ${gbp(dailyNow, 0)} a day, over the ${gbp(cap, 0)} a day cap. Bring it back to the cap.`,
          input: { client, action: "budget", oldDaily: dailyNow, newDaily: cap, summary: `Lower total daily spend from £${dailyNow} to £${cap}.`, evidence: `${gbp(totals.spend)} spent in ${days} days against a cap of ${gbp(cap * days, 0)}.` },
        });
      else if (liveWinner && dailyNow <= Math.round(cap * 0.8))
        out.push({
          key: "budget-up",
          list: "todo",
          strength: enough ? "do" : "watch",
          text: `There is a winning ad and spend is only ${gbp(dailyNow, 0)} of the ${gbp(cap, 0)} a day cap. Raise it to the cap.`,
          input: { client, action: "budget", oldDaily: dailyNow, newDaily: cap, summary: `Raise total daily spend from £${dailyNow} to £${cap} (the cap).`, evidence: `${totals.leads} leads at ${gbp(avgCpl)} each in ${days} days, spending ${gbp(dailyNow, 0)} a day.` },
        });
    }
    return out;
  }, [ads, days, avgCpl, accCtr, client, keepOff, limits.dailyCap, totals, dailyNow]);

  const [confirming, setConfirming] = useState<DoItInput | null>(null);
  const [sending, setSending] = useState(false);
  const [doItNote, setDoItNote] = useState<string | null>(null);
  const send = async (input: DoItInput) => {
    setSending(true);
    const res = await queueDoIt(input);
    setSending(false);
    setConfirming(null);
    setDoItNote(res.ok ? null : res.message);
    router.refresh();
  };
  /** The latest click for the same action on the same ad, so the button can show where it has got to. */
  const stateOf = (input: DoItInput) => doIts.find((d) => d.action === input.action && (input.action === "budget" || d.ad_id === (input.adId ?? null)));
  const doItButton = (rec: Rec) => {
    if (rec.strength === "watch") return <span className="ml-2 whitespace-nowrap rounded-full border border-zinc-300 px-2 py-0.5 text-xs text-zinc-500">Watch</span>;
    if (!canDoIt) return null;
    const last = stateOf(rec.input);
    const fresh = last && Date.now() - new Date(last.created_at).getTime() < 24 * 3600000;
    if (last?.state === "queued") return <span className="ml-2 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Queued</span>;
    if (last?.state === "done" && fresh) return <span className="ml-2 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">Done ✓</span>;
    return (
      <>
        <button onClick={() => setConfirming(rec.input)} className="ml-2 whitespace-nowrap rounded-full bg-zinc-900 px-3 py-0.5 text-xs font-semibold text-white hover:bg-zinc-700">Do it</button>
        {last?.state === "failed" && fresh ? <span className="ml-2 text-xs text-rose-700">Last try failed: {last.result}</span> : null}
      </>
    );
  };
  const undoable = doIts.filter((d) => (d.action === "pause" || d.action === "resume") && d.state !== "failed" && Date.now() - new Date(d.created_at).getTime() < 24 * 3600000 && !doIts.some((u) => u.undo_of === d.id));

  const adTable = (list: AdStat[]) => (
    <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  {head("name", "Ad", false)}
                  <th className="px-4 py-3">Flag</th>
                  {head("leads", "Leads")}
                  {head("cpl", "Cost per lead")}
                  {head("spend", "Spend")}
                  {head("ctr", "Click rate")}
                  {head("views", "Views")}
                  <th className="px-4 py-3">Daily spend</th>
                </tr>
              </thead>
              <tbody>
                {list.map((a) => {
                  const on = shown.includes(a.id);
                  const f = FLAG_INFO[a.flag];
                  return (
                    <tr key={a.id} className="border-l-4 border-t border-l-emerald-500 border-t-emerald-100 bg-emerald-50/50 align-top hover:bg-emerald-50">
                      <td className="px-4 py-3">
                        <div className="flex items-start gap-3">
                          <button onClick={() => toggle(a.id)} title={on ? "Remove from graph" : "Add to graph"} aria-label={on ? "Remove from graph" : "Add to graph"} className="mt-0.5 shrink-0">
                            <span className="inline-block h-5 w-5 rounded border-2" style={{ borderColor: colourOf(a.id), background: on ? colourOf(a.id) : "white" }} />
                          </button>
                          <div className="min-w-[14rem]">
                            <div className="font-medium leading-snug" title={`${a.name} (ad id ${a.id})`}>{a.name}</div>
                            {a.prevSpend > 0 ? <div className="mt-0.5 text-xs text-zinc-500">Period before: {gbp(a.prevSpend, 0)}, {a.prevLeads} leads</div> : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span title={f.help} className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${f.cls}`}>{f.label}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-base font-semibold tabular-nums">{a.leads}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-base tabular-nums">{gbp(a.cpl)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {gbp(a.spend)}
                        <div className="text-xs text-zinc-500">{a.share.toFixed(0)}% of spend</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {pct(a.ctr)}
                        <div className="text-xs text-zinc-500">{a.clicks} clicks</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{a.impressions.toLocaleString("en-GB")}</td>
                      <td className="px-4 py-3">
                        <Spark values={dates.map((d) => a.byDay.get(d)?.spend ?? 0)} leads={dates.map((d) => a.byDay.get(d)?.leads ?? 0)} colour={colourOf(a.id)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
    </div>
  );

  return (
    <div className="-m-4 min-h-screen bg-white p-4 text-zinc-900 sm:-m-6 sm:p-6 lg:-m-8 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Ad tracker</h1>
            <p className="text-sm text-zinc-500">Every ad, side by side. Numbers from Meta, refreshed hourly, up to yesterday.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={client}
              onChange={(e) => go(e.target.value, days)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium shadow-sm"
            >
              {clients.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="flex overflow-hidden rounded-lg border border-zinc-300 shadow-sm">
              {[3, 7, 14, 30].map((d) => (
                <button
                  key={d}
                  onClick={() => go(client, d)}
                  className={`px-3 py-2 text-sm ${d === days ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 hover:bg-zinc-50"}`}
                >
                  {d} days
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Big label={`Leads, last ${days} days`} value={String(totals.leads)} tone={totals.leads === 0 && totals.spend > 0 ? "text-rose-600" : ""} note={`${prev.leads} in the ${days} days before`} />
          <Big
            label="Cost per lead"
            value={gbp(tCpl)}
            tone={cplTone}
            note={limits.targetCpl != null ? `Target ${gbp(limits.targetCpl, 0)}${limits.maxCpl != null ? `, max ${gbp(limits.maxCpl, 0)}` : ""}` : pCpl != null ? `Was ${gbp(pCpl)} the ${days} days before` : "No target set for this client"}
          />
          <Big
            label={`Spend, last ${days} days`}
            value={gbp(totals.spend, 0)}
            tone={spendTone}
            note={capForPeriod != null ? `${gbp(totals.spend / days, 0)} a day against a ${gbp(limits.dailyCap, 0)} a day cap` : `${gbp(totals.spend / days, 0)} a day. No daily cap set`}
          />
        </div>

        <section className="rounded-2xl border border-zinc-200 p-4 shadow-sm">
          <h2 className="mb-1 font-semibold">Whole account, last {days} days</h2>
          <p className="mb-3 text-xs text-zinc-500">Every ad added together. Bars are leads each day. Orange is cost per lead over the last 7 days: above the dotted target line is bad, below is good. A hollow orange dot means no lead in those 7 days.</p>
          <AccountChart rows={accountDays} target={limits.targetCpl ?? limits.maxCpl} />
        </section>

        <details className="group rounded-2xl border border-zinc-200 shadow-sm">
          <summary className="cursor-pointer list-none px-4 py-3 font-semibold">
            <span className="mr-1 inline-block transition-transform group-open:rotate-90">▸</span>
            Compare ads (drill down)
          </summary>
          <div className="border-t border-zinc-200 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
            <div className="flex flex-wrap gap-1">
              {METRICS.map((m) => (
                <button
                  key={m.value}
                  onClick={() => setMetric(m.value)}
                  className={`rounded-full border px-3 py-1 text-xs ${metric === m.value ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 text-zinc-700 hover:bg-zinc-50"}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          {series.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-500">Tick ads in the lists below to draw them here.</p>
          ) : (
            <LineChart dates={dates} series={series} money={metric === "spend" || metric === "cpl"} percent={metric === "ctr"} />
          )}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
            {series.map((s) => (
              <button key={s.id} onClick={() => toggle(s.id)} className="flex items-center gap-1.5 text-xs text-zinc-700 hover:line-through">
                <span className="h-2.5 w-5 rounded-full" style={{ background: s.colour }} />
                {s.name}
              </button>
            ))}
          </div>
          </div>
        </details>

        <Analysis
          ads={ads}
          dates={dates}
          days={days}
          totals={totals}
          prev={prev}
          refCpl={avgCpl ?? refCpl}
          compare={shown.map((id) => ads.find((a) => a.id === id)).filter((a): a is AdStat => !!a)}
          comparing={picked != null}
          recs={recs}
          button={doItButton}
          keepOff={keepOff}
        />
        {doItNote ? <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{doItNote}</p> : null}
        {days < MIN_DAYS ? <p className="text-xs text-zinc-500">Do it buttons need at least {MIN_DAYS} days of data. Pick 7 days or more.</p> : null}
        {canDoIt && undoable.length ? (
          <section className="rounded-2xl border border-zinc-200 p-4 shadow-sm">
            <h2 className="mb-2 font-semibold">Changed in the last 24 hours</h2>
            <ul className="space-y-2 text-sm">
              {undoable.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {d.summary} <span className="text-xs text-zinc-500">{d.state === "queued" ? "· queued" : "· done"}</span>
                  </span>
                  <button
                    onClick={() => setConfirming({ client, action: d.action === "pause" ? "resume" : "pause", adId: d.ad_id, adName: ads.find((a) => a.id === d.ad_id)?.name ?? d.summary, summary: `Undo: ${d.summary}`, evidence: "Undo of a change made in the last 24 hours.", undoOf: d.id })}
                    className="rounded-full border border-zinc-300 px-3 py-0.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Undo
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {confirming ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
              <h2 className="text-lg font-semibold">Confirm</h2>
              <p className="mt-2 text-base font-medium text-zinc-900">{confirming.summary}</p>
              {confirming.action === "budget" ? (
                <p className="mt-2 text-sm text-zinc-700">
                  Daily spend: <b>£{confirming.oldDaily}</b> now, <b>£{confirming.newDaily}</b> after.{limits.dailyCap != null ? ` The cap is £${limits.dailyCap} a day.` : ""}
                </p>
              ) : null}
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-zinc-500">Why</p>
              <p className="text-sm text-zinc-700">{confirming.evidence}</p>
              {confirming.action === "pause" || confirming.action === "swap" ? (
                <p className="mt-2 text-xs text-zinc-500">The ad team checks GoHighLevel first. If the ad has real leads or booked calls Meta missed, they leave it on and tell you why.</p>
              ) : null}
              <p className="mt-2 text-xs text-zinc-500">This goes to the AI ad team, who make the change in Meta. The result shows under What we changed.</p>
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => setConfirming(null)} disabled={sending} className="rounded-full border border-zinc-300 px-4 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50">Cancel</button>
                <button onClick={() => send(confirming)} disabled={sending} className="rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60">{sending ? "Sending…" : "Confirm"}</button>
              </div>
            </div>
          </div>
        ) : null}

        <section className="overflow-hidden rounded-2xl border-2 border-emerald-300 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-3">
            <h2 className="flex items-center gap-2 font-semibold"><span className="inline-block h-3 w-3 rounded-full bg-emerald-500" aria-hidden />Live now ({liveAds.length})</h2>
            <span className="text-xs text-zinc-500">Account average cost per lead, last {days} days: <b className="text-zinc-800">{gbp(avgCpl)}</b></span>
          </div>
          {liveAds.length === 0 ? <p className="px-4 py-6 text-sm text-zinc-500">No ads are switched on.</p> : adTable(liveAds)}
          <div className="flex flex-wrap gap-3 border-t border-zinc-200 px-4 py-3 text-xs text-zinc-500">
            {(["win", "starved", "avg", "poor", "testing"] as Flag[]).map((k) => (
              <span key={k}>
                <span className={`mr-1 rounded-full border px-2 py-0.5 font-medium ${FLAG_INFO[k].cls}`}>{FLAG_INFO[k].label}</span>
                {FLAG_INFO[k].help}
              </span>
            ))}
            <span>Dots on the spend line = days with a lead.</span>
          </div>
          <p className="border-t border-zinc-200 px-4 py-2 text-xs text-zinc-500">Meta undercounts leads when people refuse cookies, so the true number can be a little higher than shown here.</p>
        </section>

        {pausedAll.length > 0 ? (
          <section className="overflow-hidden rounded-2xl border-2 border-zinc-300 shadow-sm">
            <div className="border-b border-zinc-300 bg-zinc-100 px-4 py-3">
              <h2 className="flex items-center gap-2 font-semibold"><span className="inline-block h-3 w-3 rounded-full bg-zinc-400" aria-hidden />Paused ({pausedAll.length})</h2>
              <p className="mt-1 text-xs text-zinc-600">
                Everything each ad ever did, not just the last {days} days. Account all-time average cost per lead: <b className="text-zinc-900">{gbp(lifeCpl)}</b>
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
                  <tr>
                    {head("name", "Ad", false)}
                    {head("leads", "Leads")}
                    {head("cpl", "Cost per lead")}
                    {head("spend", "Spend")}
                    {head("ctr", "Click rate")}
                    {head("views", "Views")}
                    <th className="px-4 py-3">Ran</th>
                  </tr>
                </thead>
                <tbody>
                  {pausedAds.map((a) => {
                    const inGraph = ads.some((x) => x.id === a.id);
                    const on = shown.includes(a.id);
                    return (
                      <tr key={a.id} className="border-l-4 border-t border-l-zinc-400 border-t-zinc-200 bg-zinc-50 align-top text-zinc-700 hover:bg-zinc-100">
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-3">
                            {inGraph ? (
                              <button onClick={() => toggle(a.id)} title={on ? "Remove from graph" : "Add to graph"} aria-label={on ? "Remove from graph" : "Add to graph"} className="mt-0.5 shrink-0">
                                <span className="inline-block h-5 w-5 rounded border-2" style={{ borderColor: colourOf(a.id), background: on ? colourOf(a.id) : "white" }} />
                              </button>
                            ) : (
                              <span className="mt-0.5 inline-block h-5 w-5 shrink-0" title={`Did not run in the last ${days * 2} days, so it is not on the graph`} />
                            )}
                            <div className="min-w-[14rem] font-medium leading-snug text-zinc-900" title={`${a.name} (ad id ${a.id})`}>{a.name}</div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-base font-semibold tabular-nums">{a.leads}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-base tabular-nums">{gbp(a.cpl)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{gbp(a.spend)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                          {pct(a.ctr)}
                          <div className="text-xs text-zinc-500">{a.clicks} clicks</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{a.impressions.toLocaleString("en-GB")}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs">
                          {a.daysRun} day{a.daysRun === 1 ? "" : "s"}
                          <div className="text-zinc-500">{a.first === a.last ? shortDay(a.first) : `${shortDay(a.first)} to ${shortDay(a.last)}`}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        <details className="overflow-hidden rounded-2xl border border-zinc-200 shadow-sm">
          <summary className="cursor-pointer px-4 py-3 font-semibold">Compare clients, last {days} days</summary>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3 text-right">Leads</th>
                  <th className="px-4 py-3 text-right">Cost per lead</th>
                  <th className="px-4 py-3 text-right">Spend</th>
                  <th className="px-4 py-3 text-right">Click rate</th>
                  <th className="px-4 py-3 text-right">Live ads</th>
                </tr>
              </thead>
              <tbody>
                {compare
                  .map((c) => ({ ...c, cpl: c.leads > 0 ? c.spend / c.leads : null, ctr: c.impressions > 0 ? (c.clicks / c.impressions) * 100 : null }))
                  .sort((x, y) => (x.cpl ?? 1e9) - (y.cpl ?? 1e9) || y.spend - x.spend)
                  .map((c) => (
                    <tr key={c.name} onClick={() => c.name !== client && go(c.name, days)} className={`border-t border-zinc-100 ${c.name === client ? "bg-sky-50 font-semibold" : "cursor-pointer hover:bg-zinc-50"}`}>
                      <td className="px-4 py-3">{c.name}{c.name === client ? <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">On screen</span> : null}</td>
                      <td className={`px-4 py-3 text-right text-base tabular-nums ${c.leads === 0 && c.spend > 0 ? "text-rose-600" : ""}`}>{c.leads}</td>
                      <td className="px-4 py-3 text-right text-base tabular-nums">{gbp(c.cpl)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{gbp(c.spend, 0)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{pct(c.ctr)}</td>
                      <td className={`px-4 py-3 text-right tabular-nums ${c.liveAds === 0 ? "text-rose-600" : ""}`}>{c.liveAds}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>

        <section className="rounded-2xl border border-zinc-200 p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">What we changed</h2>
          {changes.length === 0 ? (
            <p className="text-sm text-zinc-500">No changes logged in this period.</p>
          ) : (
            <ul className="space-y-2">
              {changes.slice(0, 3).map((c, i) => (
                <li key={i} className="border-l-2 border-zinc-200 pl-3 text-sm">
                  <div className="text-xs text-zinc-400">
                    {new Date(c.created_at).toLocaleString("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {c.kind.replace(/_/g, " ")}
                  </div>
                  <div className="text-zinc-800">{c.summary}</div>
                  {c.reason ? <div className="text-xs text-zinc-500">Why: {c.reason}</div> : null}
                </li>
              ))}
            </ul>
          )}
          {changes.length > 3 ? (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium text-zinc-700 hover:text-zinc-900">See full history ({changes.length - 3} more)</summary>
              <ul className="mt-2 space-y-2">
              {changes.slice(3).map((c, i) => (
                <li key={i} className="border-l-2 border-zinc-200 pl-3 text-sm">
                  <div className="text-xs text-zinc-400">
                    {new Date(c.created_at).toLocaleString("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {c.kind.replace(/_/g, " ")}
                  </div>
                  <div className="text-zinc-800">{c.summary}</div>
                  {c.reason ? <div className="text-xs text-zinc-500">Why: {c.reason}</div> : null}
                </li>
              ))}
              </ul>
            </details>
          ) : null}
        </section>
      </div>
    </div>
  );
}

/** Plain-English read of whatever is on screen: the period, the client and the ads picked for the graph. */
function Analysis({
  ads,
  dates,
  days,
  totals,
  prev,
  refCpl,
  compare,
  comparing,
  recs,
  button,
  keepOff,
}: {
  ads: AdStat[];
  dates: string[];
  days: number;
  totals: { spend: number; impressions: number; clicks: number; leads: number };
  prev: { spend: number; leads: number; clicks: number; impressions: number };
  refCpl: number | null;
  compare: AdStat[];
  comparing: boolean;
  recs: Rec[];
  button: (rec: Rec) => JSX.Element | null;
  keepOff: string[];
}) {
  const good: Item[] = [];
  const bad: Item[] = [];
  const todo: Item[] = [];
  // Anything with a recommendation shows once, as the recommendation with its button.
  const covered = new Set(recs.flatMap((r) => [r.input.adId, r.input.swapInId]));
  for (const r of recs) (r.list === "bad" ? bad : todo).push(<>{r.text}{button(r)}</>);
  const live = ads.filter((a) => a.spend > 0);
  const cpl = totals.leads > 0 ? totals.spend / totals.leads : null;
  const pCpl = prev.leads > 0 ? prev.spend / prev.leads : null;

  // Headline
  let headline: string;
  if (totals.spend === 0) headline = `No spend in the last ${days} days.`;
  else if (totals.leads === 0)
    headline = `${gbp(totals.spend)} spent in the last ${days} days with no leads.${prev.leads > 0 ? ` The ${days} days before brought ${prev.leads}.` : ""}`;
  else {
    const change =
      pCpl == null ? "" : cpl! < pCpl * 0.9 ? `, cheaper than the ${days} days before (${gbp(pCpl)})` : cpl! > pCpl * 1.1 ? `, dearer than the ${days} days before (${gbp(pCpl)})` : ", about the same as before";
    headline = `${totals.leads} lead${totals.leads === 1 ? "" : "s"} from ${gbp(totals.spend)}: ${gbp(cpl)} each${change}.`;
  }

  // Half-period trend for click rate (tiring ads)
  const half = Math.floor(dates.length / 2);
  const ctrIn = (a: AdStat, ds: string[]) => {
    let c = 0, i = 0;
    for (const d of ds) {
      const r = a.byDay.get(d);
      c += r?.link_clicks ?? 0;
      i += r?.impressions ?? 0;
    }
    return i >= 150 ? { ctr: (c / i) * 100, imps: i } : null;
  };

  // Winners are live ads only. A paused ad is never recommended for money without saying it is paused.
  const winners = live.filter((a) => a.flag === "win").sort((x, y) => (x.cpl ?? 1e9) - (y.cpl ?? 1e9));
  for (const a of winners.slice(0, 3))
    good.push(`"${a.name}": ${a.leads} lead${a.leads === 1 ? "" : "s"} at ${gbp(a.cpl)} each, using ${a.share.toFixed(0)}% of the money.`);
  const pausedWinners = live.filter((a) => a.flag === "paused_win").sort((x, y) => (x.cpl ?? 1e9) - (y.cpl ?? 1e9));
  for (const a of pausedWinners.filter((w) => !covered.has(w.id)).slice(0, 2))
    todo.push(
      keepOff.some((k) => a.name.toLowerCase().includes(k))
        ? `"${a.name}" is PAUSED and stays off for now (your call). It was getting leads at ${gbp(a.cpl)} each.`
        : `"${a.name}" is PAUSED but was getting leads at ${gbp(a.cpl)} each. Worth a look.`,
    );
  for (const a of winners.filter((w) => w.share < 15))
    todo.push(`"${a.name}" is getting leads cheaply on only ${a.share.toFixed(0)}% of the money. Give it its own ad set or more budget so Meta can't starve it.`);
  const starved = live.filter((a) => a.flag === "starved");
  for (const a of starved)
    todo.push(`"${a.name}" has a ${pct(a.ctr)} click rate but only got ${gbp(a.spend)}. Give it its own small ad set (£5 a day) for 3 to 4 days so it gets a fair test. Don't turn it off.`);
  const poor = live.filter((a) => a.flag === "poor" && !covered.has(a.id));
  for (const a of poor)
    bad.push(
      a.leads === 0 && refCpl != null && a.spend >= 2 * refCpl
        ? `"${a.name}" spent ${gbp(a.spend)} (over twice the normal ${gbp(refCpl)} a lead) with no leads. Pause it.`
        : a.leads > 0
          ? `"${a.name}" is getting leads at ${gbp(a.cpl)} each, at least 1.5 times the account average of ${gbp(refCpl)}.`
          : `"${a.name}" has a weak ${pct(a.ctr)} click rate on ${a.impressions.toLocaleString("en-GB")} views. People scroll past it. Pause or replace it.`,
    );
  for (const a of live.filter((x) => x.on && x.flag !== "poor")) {
    const first = ctrIn(a, dates.slice(0, half));
    const second = ctrIn(a, dates.slice(half));
    if (first && second && second.ctr < first.ctr * 0.6)
      bad.push(`"${a.name}" is tiring: click rate fell from ${pct(first.ctr)} to ${pct(second.ctr)} across the period. Line up a fresh version.`);
  }
  const top = live.filter((a) => a.on).sort((x, y) => y.spend - x.spend)[0];
  if (top && top.share >= 60 && top.flag !== "win" && live.length > 1)
    bad.push(`Meta is putting ${top.share.toFixed(0)}% of the money into "${top.name}", which isn't a winner. The others barely get tested.`);
  if (totals.spend > 0 && totals.leads === 0 && winners.length === 0 && refCpl == null)
    todo.push("No ad has produced a lead yet. Check the form works (send a test lead) before blaming the ads.");
  if (!good.length && totals.leads > 0) good.push("Leads are coming in, but no single ad stands out yet.");
  if (!bad.length) bad.push("Nothing clearly poor in this period.");
  if (!todo.length) todo.push(winners.length ? `Leave it running. Keep money on "${winners[0].name}".` : "Give it a few more days of data before changing anything.");

  // Compare the ads on the graph
  let compareText: string | null = null;
  if (comparing && compare.length >= 2) {
    const ranked = compare.slice().sort((x, y) => (x.leads > 0 ? x.cpl! : 1e9 - (x.ctr ?? 0)) - (y.leads > 0 ? y.cpl! : 1e9 - (y.ctr ?? 0)));
    const best = ranked[0];
    const worst = ranked[ranked.length - 1];
    compareText =
      best.leads > 0
        ? `Of the ${compare.length} on the graph, "${best.name}" is best: ${best.leads} lead${best.leads === 1 ? "" : "s"} at ${gbp(best.cpl)}. "${worst.name}" is weakest${worst.leads ? ` at ${gbp(worst.cpl)} a lead` : `, ${gbp(worst.spend)} and no leads`}.`
        : `None of the ${compare.length} on the graph has a lead yet. By click rate, "${best.name}" (${pct(best.ctr)}) is ahead of "${worst.name}" (${pct(worst.ctr)}).`;
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-xs font-medium text-white">Analysis</span>
        <span className="text-xs text-zinc-500">Updates with the client, days and ads you pick</span>
      </div>
      <p className="text-base font-semibold">{headline}</p>
      {compareText ? <p className="mt-1 text-sm text-zinc-700">{compareText}</p> : null}
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <List title="Working" tone="text-emerald-700" items={good} />
        <List title="Not working" tone="text-rose-700" items={bad} />
        <List title="Do next" tone="text-zinc-900" items={todo} />
      </div>
    </section>
  );
}

type Item = string | JSX.Element;

function List({ title, tone, items }: { title: string; tone: string; items: Item[] }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3">
      <div className={`mb-1 text-sm font-semibold ${tone}`}>{title}</div>
      <ul className="list-disc space-y-1 pl-4 text-sm text-zinc-700">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

function Big({ label, value, note, tone }: { label: string; value: string; note: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 p-5 shadow-sm">
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className={`mt-1 text-4xl font-semibold tabular-nums ${tone}`}>{value}</div>
      <div className="mt-1 text-xs text-zinc-500">{note}</div>
    </div>
  );
}

function Spark({ values, leads, colour }: { values: number[]; leads: number[]; colour: string }) {
  const w = 120;
  const h = 28;
  const max = Math.max(...values, 0.01);
  const x = (i: number) => (values.length <= 1 ? w / 2 : (i / (values.length - 1)) * w);
  const y = (v: number) => h - 2 - (v / max) * (h - 4);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} className="overflow-visible">
      <path d={d} fill="none" stroke={colour} strokeWidth={1.5} />
      {leads.map((l, i) => (l > 0 ? <circle key={i} cx={x(i)} cy={y(values[i])} r={3} fill={colour} stroke="white" strokeWidth={1} /> : null))}
    </svg>
  );
}

function LineChart({
  dates,
  series,
  money,
  percent,
}: {
  dates: string[];
  series: { id: string; name: string; colour: string; values: (number | null)[] }[];
  money: boolean;
  percent: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 900;
  const H = 280;
  const pad = { l: 48, r: 12, t: 12, b: 28 };
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const rawMax = Math.max(...all, percent ? 1 : money ? 1 : 1);
  const max = !money && !percent ? Math.max(4, Math.ceil(rawMax / 4) * 4) : niceMax(rawMax);
  const x = (i: number) => pad.l + (dates.length <= 1 ? 0 : (i / (dates.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const fmt = (v: number) => (money ? `£${v.toFixed(v < 10 ? 2 : 0)}` : percent ? `${v.toFixed(1)}%` : String(Math.round(v * 10) / 10));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelEvery = Math.max(1, Math.ceil(dates.length / 10));

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e4e4e7" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#71717a">{fmt(t)}</text>
          </g>
        ))}
        {dates.map((d, i) =>
          i % labelEvery === 0 || i === dates.length - 1 ? (
            <text key={d} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="#71717a">{shortDay(d)}</text>
          ) : null,
        )}
        {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#a1a1aa" strokeDasharray="3 3" /> : null}
        {series.map((s) => {
          let path = "";
          let pen = false;
          s.values.forEach((v, i) => {
            if (v == null) {
              pen = false;
              return;
            }
            path += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
            pen = true;
          });
          return (
            <g key={s.id}>
              <path d={path} fill="none" stroke={s.colour} strokeWidth={2.5} strokeLinejoin="round" />
              {s.values.map((v, i) => (v != null ? <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 4.5 : 3} fill={s.colour} /> : null))}
            </g>
          );
        })}
        {dates.map((d, i) => (
          <rect
            key={d}
            x={x(i) - (W - pad.l - pad.r) / Math.max(dates.length - 1, 1) / 2}
            y={pad.t}
            width={(W - pad.l - pad.r) / Math.max(dates.length - 1, 1)}
            height={H - pad.t - pad.b}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}
      </svg>
      {hover != null ? (
        <div className="pointer-events-none absolute right-2 top-2 rounded-lg border border-zinc-200 bg-white/95 p-2 text-xs shadow">
          <div className="mb-1 font-semibold">{shortDay(dates[hover])}</div>
          {series.map((s) => (
            <div key={s.id} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: s.colour }} />
              <span className="max-w-[16rem] truncate">{s.name}</span>
              <b className="ml-auto pl-2 tabular-nums">{s.values[hover] == null ? "–" : fmt(s.values[hover] as number)}</b>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Whole-account graph: leads per day as bars (left axis); 7-day cost per lead against the target, and spend per day faintly (right axis, £). */
function AccountChart({ rows, target }: { rows: { day: string; spend: number; leads: number; cpl: number | null; noLead: boolean }[]; target: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 900;
  const H = 280;
  const pad = { l: 40, r: 56, t: 12, b: 28 };
  const LEADS = "#34d399";
  const DOT = "#059669";
  const SPEND = "#a1a1aa";
  const CPL = "#ea580c";
  const TARGET = "#18181b";
  const n = rows.length;
  const leadMax = Math.max(4, Math.ceil(Math.max(0, ...rows.map((r) => r.leads)) / 4) * 4);
  const moneyMax = niceMax(Math.max(1, target ?? 0, ...rows.map((r) => r.spend), ...rows.map((r) => r.cpl ?? 0)));
  const slot = (W - pad.l - pad.r) / Math.max(n, 1);
  const x = (i: number) => pad.l + slot * (i + 0.5);
  const yL = (v: number) => pad.t + (1 - v / leadMax) * (H - pad.t - pad.b);
  const yM = (v: number) => pad.t + (1 - v / moneyMax) * (H - pad.t - pad.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = Math.max(1, Math.ceil(n / 10));
  const money = (v: number) => `£${v.toFixed(v < 10 ? 2 : 0)}`;
  const line = (vals: (number | null)[]) => {
    let p = "";
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      p += `${pen ? "L" : "M"}${x(i).toFixed(1)},${yM(v).toFixed(1)} `;
      pen = true;
    });
    return p;
  };
  const h = hover != null ? rows[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={yL(t * leadMax)} y2={yL(t * leadMax)} stroke="#e4e4e7" />
            <text x={pad.l - 6} y={yL(t * leadMax) + 4} textAnchor="end" fontSize={11} fill="#71717a">{Math.round(t * leadMax)}</text>
            <text x={W - pad.r + 6} y={yM(t * moneyMax) + 4} textAnchor="start" fontSize={11} fill="#71717a">{Number.isInteger(t * moneyMax) ? `£${t * moneyMax}` : `£${(t * moneyMax).toFixed(2)}`}</text>
          </g>
        ))}
        {rows.map((r, i) =>
          i % labelEvery === 0 || i === n - 1 ? (
            <text key={r.day} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="#71717a">{shortDay(r.day)}</text>
          ) : null,
        )}
        {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#a1a1aa" strokeDasharray="3 3" /> : null}
        {rows.map((r, i) =>
          r.leads > 0 ? (
            <rect key={r.day} x={x(i) - slot * 0.3} y={yL(r.leads)} width={slot * 0.6} height={H - pad.b - yL(r.leads)} rx={3} fill={LEADS} opacity={0.85} />
          ) : null,
        )}
        <path d={line(rows.map((r) => r.spend))} fill="none" stroke={SPEND} strokeWidth={1.5} strokeLinejoin="round" opacity={0.8} />
        {target != null ? (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={yM(target)} y2={yM(target)} stroke={TARGET} strokeWidth={1.5} strokeDasharray="2 4" />
            <text x={W - pad.r - 4} y={yM(target) - 5} textAnchor="end" fontSize={11} fill={TARGET}>Target {money(target)}</text>
          </g>
        ) : null}
        <path d={line(rows.map((r) => r.cpl))} fill="none" stroke={CPL} strokeWidth={3} strokeLinejoin="round" />
        {rows.map((r, i) => (r.noLead && r.cpl != null ? <circle key={`n-${r.day}`} cx={x(i)} cy={yM(r.cpl)} r={4} fill="white" stroke={CPL} strokeWidth={2} /> : null))}
        {rows.map((r, i) =>
          r.leads > 0 ? <circle key={r.day} cx={x(i)} cy={yL(r.leads) - 8} r={hover === i ? 5.5 : 4.5} fill={DOT} stroke="white" strokeWidth={1.5} /> : null,
        )}
        {rows.map((r, i) => (
          <rect key={`h-${r.day}`} x={x(i) - slot / 2} y={pad.t} width={slot} height={H - pad.t - pad.b} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-700">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: LEADS }} />Leads per day</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: DOT }} />Day with a lead</span>
        <span className="flex items-center gap-1.5"><span className="h-1 w-5 rounded-full" style={{ background: CPL }} />Cost per lead, last 7 days</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 bg-white" style={{ borderColor: CPL }} />No lead in 7 days (shows what was spent)</span>
        {target != null ? <span className="flex items-center gap-1.5"><span className="w-5 border-t-2 border-dotted" style={{ borderColor: TARGET }} />Target cost per lead</span> : null}
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-5" style={{ background: SPEND }} />Spend per day</span>
      </div>
      {h ? (
        <div className="pointer-events-none absolute right-2 top-2 rounded-lg border border-zinc-200 bg-white/95 p-2 text-xs shadow">
          <div className="mb-1 font-semibold">{shortDay(h.day)}</div>
          <div className="flex justify-between gap-4"><span>Leads</span><b className="tabular-nums">{h.leads}</b></div>
          <div className="flex justify-between gap-4"><span>Spend</span><b className="tabular-nums">{money(h.spend)}</b></div>
          <div className="flex justify-between gap-4"><span>{h.noLead ? "No lead in 7 days, spent" : "Cost per lead, last 7 days"}</span><b className="tabular-nums">{h.cpl == null ? "–" : money(h.cpl)}</b></div>
        </div>
      ) : null}
    </div>
  );
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * p;
}
