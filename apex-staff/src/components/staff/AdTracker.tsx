"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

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

type Flag = "win" | "starved" | "poor" | "testing" | "off";
type Metric = "leads" | "spend" | "clicks" | "ctr" | "cumLeads" | "cpl";

const COLOURS = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#db2777", "#65a30d", "#ca8a04", "#475569"];
const FLAG_INFO: Record<Flag, { label: string; cls: string; help: string }> = {
  win: { label: "Winning", cls: "bg-emerald-100 text-emerald-800 border-emerald-300", help: "Getting leads at or below the account's normal cost" },
  starved: { label: "Good but starved", cls: "bg-amber-100 text-amber-800 border-amber-300", help: "Strong click rate but Meta has hardly spent on it. Give it its own test, don't turn it off" },
  poor: { label: "Poor", cls: "bg-rose-100 text-rose-800 border-rose-300", help: "Spent about 2x the normal cost per lead with no leads, or a weak click rate on plenty of views" },
  testing: { label: "Testing", cls: "bg-zinc-100 text-zinc-700 border-zinc-300", help: "Not enough data yet to call it" },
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
}: {
  clients: string[];
  client: string;
  days: number;
  rows: TrackerRow[];
  changes: TrackerChange[];
}) {
  const router = useRouter();
  const go = (c: string, d: number) => router.push(`/ads/tracker?client=${encodeURIComponent(c)}&days=${d}`);
  const dates = useMemo(() => dayList(days), [days]);
  const start = dates[0];

  const { ads, totals, prev, refCpl } = useMemo(() => {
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
    const list = Array.from(map.values()).filter((a) => a.spend > 0 || a.on);
    for (const a of list) {
      a.ctr = a.impressions > 0 ? (a.clicks / a.impressions) * 100 : null;
      a.cpl = a.leads > 0 ? a.spend / a.leads : null;
      a.share = totals.spend > 0 ? (a.spend / totals.spend) * 100 : 0;
      if (!a.on && a.spend === 0) a.flag = "off";
      else if (a.leads === 0 && refCpl != null && a.spend >= 2 * refCpl) a.flag = "poor";
      else if (a.leads === 0 && a.impressions >= 800 && (a.ctr ?? 0) < 0.8) a.flag = "poor";
      else if (a.leads > 0 && (refCpl == null || (a.cpl ?? Infinity) <= refCpl * 1.25 || a.leads >= 3)) a.flag = "win";
      else if (a.share < 10 && a.clicks >= 2 && (a.ctr ?? 0) >= Math.max(1.5, accCtr)) a.flag = "starved";
      else if (!a.on) a.flag = "off";
      else a.flag = "testing";
    }
    list.sort((x, y) => Number(y.on) - Number(x.on) || y.spend - x.spend);
    return { ads: list, totals, prev, refCpl };
  }, [rows, start]);

  const defaultPick = useMemo(() => {
    const pick = ads.filter((a) => a.on).slice(0, 5).map((a) => a.id);
    for (const a of ads) if (a.flag === "starved" && !pick.includes(a.id)) pick.push(a.id);
    return pick.slice(0, 8);
  }, [ads]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const shown = picked ?? defaultPick;
  const [metric, setMetric] = useState<Metric>("cumLeads");
  const [showOff, setShowOff] = useState(false);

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

  const tCpl = totals.leads > 0 ? totals.spend / totals.leads : null;
  const pCpl = prev.leads > 0 ? prev.spend / prev.leads : null;
  const tCtr = totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : null;
  const pCtr = prev.impressions > 0 ? (prev.clicks / prev.impressions) * 100 : null;
  const visibleAds = ads.filter((a) => showOff || a.on || a.spend > 0);
  const offCount = ads.filter((a) => !a.on).length;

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

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Tile label="Spend" value={gbp(totals.spend)} prev={prev.spend} cur={totals.spend} fmt={(n) => gbp(n)} goodUp={null} />
          <Tile label="Leads" value={String(totals.leads)} prev={prev.leads} cur={totals.leads} fmt={(n) => String(n)} goodUp />
          <Tile label="Cost per lead" value={gbp(tCpl)} prev={pCpl} cur={tCpl} fmt={(n) => gbp(n)} goodUp={false} />
          <Tile label="Clicks" value={String(totals.clicks)} prev={prev.clicks} cur={totals.clicks} fmt={(n) => String(n)} goodUp />
          <Tile label="Click rate" value={pct(tCtr)} prev={pCtr} cur={tCtr} fmt={(n) => pct(n)} goodUp />
        </div>

        <Analysis
          ads={ads}
          dates={dates}
          days={days}
          totals={totals}
          prev={prev}
          refCpl={refCpl}
          compare={shown.map((id) => ads.find((a) => a.id === id)).filter((a): a is AdStat => !!a)}
          comparing={picked != null}
        />

        <section className="rounded-2xl border border-zinc-200 p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Compare ads</h2>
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
            <p className="py-12 text-center text-sm text-zinc-500">Tick ads in the table below to draw them here.</p>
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
        </section>

        <section className="rounded-2xl border border-zinc-200 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3">
            <h2 className="font-semibold">All ads ({visibleAds.length})</h2>
            <div className="flex items-center gap-3 text-xs text-zinc-500">
              {offCount > 0 ? (
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> Show paused ads with no spend
                </label>
              ) : null}
              <span>Account cost per lead (both periods): <b className="text-zinc-800">{gbp(refCpl)}</b></span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-3 py-2">Graph</th>
                  <th className="px-3 py-2">Flag</th>
                  <th className="px-3 py-2">Ad</th>
                  <th className="px-3 py-2 text-right">Spend</th>
                  <th className="px-3 py-2 text-right">Share</th>
                  <th className="px-3 py-2 text-right">Views</th>
                  <th className="px-3 py-2 text-right">Clicks</th>
                  <th className="px-3 py-2 text-right">Click rate</th>
                  <th className="px-3 py-2 text-right">Leads</th>
                  <th className="px-3 py-2 text-right">Cost/lead</th>
                  <th className="px-3 py-2">Daily spend</th>
                </tr>
              </thead>
              <tbody>
                {visibleAds.map((a) => {
                  const on = shown.includes(a.id);
                  const f = FLAG_INFO[a.flag];
                  return (
                    <tr key={a.id} className="border-t border-zinc-100 hover:bg-zinc-50">
                      <td className="px-3 py-2">
                        <button onClick={() => toggle(a.id)} title={on ? "Remove from graph" : "Add to graph"}>
                          <span
                            className="inline-block h-4 w-4 rounded border-2"
                            style={{ borderColor: colourOf(a.id), background: on ? colourOf(a.id) : "white" }}
                          />
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <span title={f.help} className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${f.cls}`}>{f.label}</span>
                      </td>
                      <td className="max-w-xs px-3 py-2">
                        <div className="truncate font-medium" title={a.name}>{a.name}</div>
                        <div className="text-xs text-zinc-400">
                          {a.on ? "On" : "Paused"} · {a.id}
                          {a.prevSpend > 0 ? ` · before: ${gbp(a.prevSpend, 0)}, ${a.prevLeads} leads` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{gbp(a.spend)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-zinc-500">{a.share.toFixed(0)}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{a.impressions.toLocaleString("en-GB")}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{a.clicks}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{pct(a.ctr)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{a.leads}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{gbp(a.cpl)}</td>
                      <td className="px-3 py-2">
                        <Spark values={dates.map((d) => a.byDay.get(d)?.spend ?? 0)} leads={dates.map((d) => a.byDay.get(d)?.leads ?? 0)} colour={colourOf(a.id)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-3 border-t border-zinc-200 px-4 py-3 text-xs text-zinc-500">
            {(Object.keys(FLAG_INFO) as Flag[]).filter((k) => k !== "off").map((k: Flag) => (
              <span key={k}>
                <span className={`mr-1 rounded-full border px-2 py-0.5 font-medium ${FLAG_INFO[k].cls}`}>{FLAG_INFO[k].label}</span>
                {FLAG_INFO[k].help}
              </span>
            ))}
            <span>Dots on the spend line = days with a lead.</span>
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-200 p-4 shadow-sm">
          <h2 className="mb-3 font-semibold">What we changed</h2>
          {changes.length === 0 ? (
            <p className="text-sm text-zinc-500">No changes logged in this period.</p>
          ) : (
            <ul className="space-y-2">
              {changes.map((c, i) => (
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
}: {
  ads: AdStat[];
  dates: string[];
  days: number;
  totals: { spend: number; impressions: number; clicks: number; leads: number };
  prev: { spend: number; leads: number; clicks: number; impressions: number };
  refCpl: number | null;
  compare: AdStat[];
  comparing: boolean;
}) {
  const good: string[] = [];
  const bad: string[] = [];
  const todo: string[] = [];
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

  const winners = live.filter((a) => a.flag === "win").sort((x, y) => (x.cpl ?? 1e9) - (y.cpl ?? 1e9));
  for (const a of winners.slice(0, 3))
    good.push(`"${a.name}": ${a.leads} lead${a.leads === 1 ? "" : "s"} at ${gbp(a.cpl)} each, using ${a.share.toFixed(0)}% of the money.`);
  for (const a of winners.filter((w) => w.on && w.share < 15))
    todo.push(`"${a.name}" is getting leads cheaply on only ${a.share.toFixed(0)}% of the money. Give it its own ad set or more budget so Meta can't starve it.`);
  const starved = live.filter((a) => a.flag === "starved");
  for (const a of starved)
    todo.push(`"${a.name}" has a ${pct(a.ctr)} click rate but only got ${gbp(a.spend)}. Give it its own small ad set (£5 a day) for 3 to 4 days so it gets a fair test. Don't turn it off.`);
  const poor = live.filter((a) => a.flag === "poor");
  for (const a of poor)
    bad.push(
      a.leads === 0 && refCpl != null && a.spend >= 2 * refCpl
        ? `"${a.name}" spent ${gbp(a.spend)} (over twice the normal ${gbp(refCpl)} a lead) with no leads.${a.on ? " Pause it." : " Already paused."}`
        : `"${a.name}" has a weak ${pct(a.ctr)} click rate on ${a.impressions.toLocaleString("en-GB")} views. People scroll past it.${a.on ? " Pause or replace it." : ""}`,
    );
  for (const a of live.filter((x) => x.on && x.flag !== "poor")) {
    const first = ctrIn(a, dates.slice(0, half));
    const second = ctrIn(a, dates.slice(half));
    if (first && second && second.ctr < first.ctr * 0.6)
      bad.push(`"${a.name}" is tiring: click rate fell from ${pct(first.ctr)} to ${pct(second.ctr)} across the period. Line up a fresh version.`);
  }
  const top = live.slice().sort((x, y) => y.spend - x.spend)[0];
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

function List({ title, tone, items }: { title: string; tone: string; items: string[] }) {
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

function Tile({ label, value, prev, cur, fmt, goodUp }: { label: string; value: string; prev: number | null; cur: number | null; fmt: (n: number) => string; goodUp: boolean | null }) {
  let arrow: JSX.Element | null = null;
  if (prev != null && cur != null && prev !== cur && isFinite(prev) && isFinite(cur)) {
    const up = cur > prev;
    const good = goodUp == null ? null : up === goodUp;
    const cls = good == null ? "text-zinc-500" : good ? "text-emerald-600" : "text-rose-600";
    arrow = <span className={`text-xs ${cls}`}>{up ? "▲" : "▼"} was {fmt(prev)}</span>;
  }
  return (
    <div className="rounded-2xl border border-zinc-200 p-4 shadow-sm">
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {arrow ?? <span className="text-xs text-zinc-400">vs period before</span>}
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

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * p;
}
