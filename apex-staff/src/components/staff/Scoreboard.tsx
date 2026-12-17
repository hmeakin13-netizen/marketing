"use client";

import { Fragment, useState } from "react";
import type { Band, ScoreRow } from "@/lib/staff/scoreboard";

const gbp = (n: number | null, dp = 2) => (n == null || !isFinite(n) ? "–" : `£${n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
const SECTION: Record<Band, { title: string; head: string; row: string; dot: string }> = {
  red: { title: "RED: deal with today", head: "border-rose-300 bg-rose-50 text-rose-800", row: "border-l-rose-500", dot: "bg-rose-500" },
  amber: { title: "AMBER: keep an eye on", head: "border-amber-300 bg-amber-50 text-amber-800", row: "border-l-amber-400", dot: "bg-amber-400" },
  green: { title: "GREEN: on track", head: "border-emerald-300 bg-emerald-50 text-emerald-800", row: "border-l-emerald-500", dot: "bg-emerald-500" },
};

function since(iso: string | null, now: number): string {
  if (!iso) return "–";
  const h = (now - new Date(iso).getTime()) / 3600000;
  if (h < 1) return "just now";
  if (h < 48) return `${Math.round(h)}h ago`;
  return `${Math.round(h / 24)} days ago`;
}
function daysAgo(iso: string | null, now: number): string {
  if (!iso) return "–";
  const d = Math.floor((now - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "1 day" : `${d} days`;
}

function Tile({ label, value, note, tone }: { label: string; value: string; note?: React.ReactNode; tone?: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">{label}</p>
      <p className={`mt-2 text-4xl font-bold tabular-nums ${tone ?? "text-zinc-900"}`}>{value}</p>
      {note ? <div className="mt-1 text-sm text-zinc-600">{note}</div> : null}
    </div>
  );
}

/** 30 days: lead bars (GoHighLevel where counted, else Meta), spend line. Hover a day for all three numbers. */
function Chart({ row }: { row: ScoreRow }) {
  const W = 720, H = 180, P = { l: 30, r: 46, t: 12, b: 24 };
  const n = row.days.length;
  const leadsOf = (d: ScoreRow["days"][number]) => d.ghl ?? d.leads;
  const maxL = Math.max(1, ...row.days.map(leadsOf));
  const maxS = Math.max(1, ...row.days.map((d) => d.spend));
  const x = (i: number) => P.l + ((W - P.l - P.r) / n) * (i + 0.5);
  const bw = Math.max(4, (W - P.l - P.r) / n - 4);
  const yL = (v: number) => H - P.b - (v / maxL) * (H - P.t - P.b);
  const yS = (v: number) => H - P.b - (v / maxS) * (H - P.t - P.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${row.name}: leads and spend, last 30 days`}>
      <line x1={P.l} x2={W - P.r} y1={H - P.b} y2={H - P.b} stroke="#d4d4d8" />
      {row.days.map((d, i) => {
        const l = leadsOf(d);
        const cpl = d.leads > 0 ? d.spend / d.leads : null;
        return (
          <g key={d.day}>
            <title>{`${d.day}: ${l} lead${l === 1 ? "" : "s"}${d.ghl != null && d.ghl !== d.leads ? ` (Meta ${d.leads})` : ""}, ${gbp(d.spend)} spent${cpl != null ? `, ${gbp(cpl)} a lead` : ""}`}</title>
            <rect x={x(i) - bw / 2} y={yL(l)} width={bw} height={H - P.b - yL(l)} rx={2} fill={l > 0 ? "#2563eb" : "transparent"} />
            <rect x={x(i) - bw / 2} y={P.t} width={bw} height={H - P.t - P.b} fill="transparent" />
          </g>
        );
      })}
      <polyline fill="none" stroke="#f97316" strokeWidth={2} points={row.days.map((d, i) => `${x(i)},${yS(d.spend)}`).join(" ")} />
      <text x={P.l - 6} y={P.t + 8} textAnchor="end" fontSize="11" fill="#2563eb">{maxL}</text>
      <text x={W - P.r + 6} y={P.t + 8} fontSize="11" fill="#f97316">{gbp(maxS, 0)}</text>
      {[0, Math.floor(n / 2), n - 1].map((i) => (
        <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#52525b">{row.days[i].day.slice(8, 10)}/{row.days[i].day.slice(5, 7)}</text>
      ))}
    </svg>
  );
}

function Detail({ row, now }: { row: ScoreRow; now: number }) {
  // Four weeks, newest first: the plain numbers behind the chart.
  const weeks = [0, 1, 2, 3].map((k) => {
    const slice = row.days.slice(Math.max(0, row.days.length - 7 * (k + 1)), row.days.length - 7 * k);
    const leads = slice.reduce((t, d) => t + d.leads, 0);
    const ghlKnown = slice.every((d) => d.ghl != null);
    const ghl = ghlKnown ? slice.reduce((t, d) => t + (d.ghl ?? 0), 0) : null;
    const spend = slice.reduce((t, d) => t + d.spend, 0);
    return { label: `${slice[0]?.day.slice(8, 10)}/${slice[0]?.day.slice(5, 7)} to ${slice[slice.length - 1]?.day.slice(8, 10)}/${slice[slice.length - 1]?.day.slice(5, 7)}`, leads, ghl, spend, cpl: leads ? spend / leads : null };
  });
  return (
    <div className="grid gap-5 bg-zinc-50 p-5 lg:grid-cols-[3fr_2fr]">
      <div>
        <p className="mb-1 text-sm font-bold text-zinc-900">
          Last 30 days <span className="font-normal text-zinc-600">· <span className="text-blue-600">bars = leads</span> · <span className="text-orange-500">line = spend</span> · hover a day</span>
        </p>
        <Chart row={row} />
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="py-1">Week</th>
              <th className="py-1 text-right">Leads (Meta)</th>
              <th className="py-1 text-right">Leads (GHL)</th>
              <th className="py-1 text-right">Spend</th>
              <th className="py-1 text-right">Cost per lead</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.label} className="border-t border-zinc-200">
                <td className="py-1.5 text-zinc-700">{w.label}</td>
                <td className="py-1.5 text-right font-semibold tabular-nums">{w.leads}</td>
                <td className="py-1.5 text-right tabular-nums">{w.ghl ?? "–"}</td>
                <td className="py-1.5 text-right tabular-nums">{gbp(w.spend, 0)}</td>
                <td className="py-1.5 text-right tabular-nums">{gbp(w.cpl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <p className="mb-2 text-sm font-bold text-zinc-900">Latest activity</p>
        {row.activity.length === 0 ? <p className="text-sm text-zinc-600">Nothing logged in 30 days.</p> : null}
        <ul className="space-y-2">
          {row.activity.map((a, i) => (
            <li key={i} className="border-l-2 border-zinc-300 pl-3 text-sm">
              <span className="text-xs text-zinc-500">{since(a.at, now)} · {a.kind.replace(/_/g, " ")}</span>
              <p className="text-zinc-800">{a.summary.length > 220 ? `${a.summary.slice(0, 219)}…` : a.summary}</p>
            </li>
          ))}
        </ul>
        {row.health.reason ? (
          <p className="mt-3 text-xs text-zinc-600">
            <b>Health desk:</b> {row.health.reason}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function Scoreboard({ rows, retainerTotal, generatedAt, window }: { rows: ScoreRow[]; retainerTotal: number; generatedAt: string; window: string }) {
  const now = new Date(generatedAt).getTime();
  const [open, setOpen] = useState<string | null>(null);
  const count = (b: Band) => rows.filter((r) => r.band === b).length;
  const leads = rows.reduce((t, r) => t + (r.leads7 ?? r.metaLeads7), 0);
  const spend = rows.reduce((t, r) => t + r.spend7, 0);
  const metaLeads = rows.reduce((t, r) => t + r.metaLeads7, 0);
  const avgCpl = metaLeads ? spend / metaLeads : null;

  return (
    <div className="-m-4 min-h-screen bg-white p-4 text-zinc-900 sm:-m-6 sm:p-6 lg:-m-8 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Client Scoreboard</h1>
          <p className="text-sm text-zinc-600">Every client, worst first. Lead numbers: {window}. Tap a client for 30 days.</p>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            label="Clients"
            value={String(rows.length)}
            note={
              <span className="flex gap-3 font-bold">
                <span className="text-rose-600">{count("red")} red</span>
                <span className="text-amber-600">{count("amber")} amber</span>
                <span className="text-emerald-600">{count("green")} green</span>
              </span>
            }
          />
          <Tile label="Leads, last 7 days" value={String(leads)} note="GoHighLevel where counted, else Meta" tone={leads === 0 ? "text-rose-600" : "text-zinc-900"} />
          <Tile label="Average cost per lead" value={gbp(avgCpl)} note={`${gbp(spend, 0)} spent, 7 days`} tone={avgCpl != null && avgCpl > 60 ? "text-rose-600" : avgCpl != null && avgCpl >= 30 ? "text-amber-600" : "text-emerald-600"} />
          <Tile label="Monthly retainers" value={gbp(retainerTotal, 0)} note="All active clients" />
        </div>

        {(["red", "amber", "green"] as Band[]).map((band) => {
          const list = rows.filter((r) => r.band === band);
          if (!list.length) return null;
          const s = SECTION[band];
          return (
            <section key={band} className="overflow-hidden rounded-2xl border border-zinc-200 shadow-sm">
              <h2 className={`flex items-center gap-2 border-b px-4 py-3 text-base font-bold ${s.head}`}>
                <span className={`inline-block h-3 w-3 rounded-full ${s.dot}`} aria-hidden />
                {s.title} ({list.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] table-fixed text-sm">
                  {/* Same widths in every section, so the columns line up down the page. */}
                  <colgroup>
                    {[17, 7, 8, 6, 8, 7, 7, 8, 8, 7, 17].map((w, i) => (
                      <col key={i} style={{ width: `${w}%` }} />
                    ))}
                  </colgroup>
                  <thead className="bg-zinc-50 text-left text-xs font-bold uppercase tracking-wide text-zinc-500">
                    <tr>
                      <th className="px-4 py-3">Client</th>
                      <th className="px-3 py-3 text-right">Plan</th>
                      <th className="px-3 py-3 text-right">Leads 7d</th>
                      <th className="px-3 py-3 text-right">Prev 7d</th>
                      <th className="px-3 py-3 text-right">Cost/lead</th>
                      <th className="px-3 py-3 text-right">Spend 7d</th>
                      <th className="px-3 py-3 text-right">Jobs won</th>
                      <th className="px-3 py-3">Last lead</th>
                      <th className="px-3 py-3">Last contact</th>
                      <th className="px-3 py-3">Health</th>
                      <th className="px-4 py-3">Why</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => {
                      const isOpen = open === r.name;
                      return (
                        <Fragment key={r.name}>
                          <tr
                            onClick={() => setOpen(isOpen ? null : r.name)}
                            className={`cursor-pointer border-l-4 border-t border-t-zinc-100 align-top hover:bg-zinc-50 ${s.row} ${isOpen ? "bg-zinc-50" : ""}`}
                            aria-expanded={isOpen}
                          >
                            <td className="px-4 py-3 font-bold text-zinc-900">
                              {r.name}
                              {r.status === "onboarding" ? <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">setting up</span> : null}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums font-semibold">{r.fee == null ? "–" : r.fee === 0 ? "Free trial" : gbp(r.fee, 0)}</td>
                            <td className="px-3 py-3 text-right text-base font-bold tabular-nums">
                              {r.leads7 == null && r.metaLeads7 === 0 && r.spend7 === 0 ? "–" : r.leads7 ?? r.metaLeads7}
                              {r.mismatch ? (
                                <div className="text-xs font-semibold text-amber-700">{r.mismatch}</div>
                              ) : r.leads7 == null && r.spend7 > 0 ? (
                                <div className="text-xs font-normal text-zinc-500">Meta only</div>
                              ) : null}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums">{r.leadsPrev7 == null && r.metaLeadsPrev7 === 0 && r.spend7 === 0 ? "–" : r.leadsPrev7 ?? r.metaLeadsPrev7}</td>
                            <td className={`px-3 py-3 text-right text-base font-bold tabular-nums ${r.cpl7 != null && r.cpl7 > 60 ? "text-rose-600" : r.cpl7 != null && r.cpl7 >= 30 ? "text-amber-700" : "text-zinc-900"}`}>{gbp(r.cpl7)}</td>
                            <td className="px-3 py-3 text-right tabular-nums">{gbp(r.spend7, 0)}</td>
                            <td className="px-3 py-3 text-right tabular-nums">
                              {r.jobsWon ? (
                                <>
                                  {r.jobsWon.won ?? "–"}
                                  {r.jobsWon.value ? <span className="text-zinc-600"> · {gbp(r.jobsWon.value, 0)}</span> : null}
                                  <div className="text-xs text-zinc-500">wk {r.jobsWon.week.slice(8, 10)}/{r.jobsWon.week.slice(5, 7)}</div>
                                </>
                              ) : (
                                "–"
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">{since(r.lastLeadAt, now)}</td>
                            <td className="whitespace-nowrap px-3 py-3">{daysAgo(r.lastContactAt, now)}</td>
                            <td className="px-3 py-3">
                              <span className={`inline-block h-3 w-3 rounded-full ${r.health.band ? SECTION[r.health.band].dot : "bg-zinc-300"}`} title={r.health.fresh ? "From the health desk" : "Health desk not run lately: worked out here"} />
                              <span className="ml-1.5 text-xs text-zinc-600">{r.health.fresh ? r.health.band : `${r.health.band}*`}</span>
                            </td>
                            <td className="px-4 py-3 font-semibold text-zinc-900">
                              {r.reasons.length ? r.reasons.join(" · ") : "All good"}
                              {r.ghlNote ? <div className="text-xs font-normal text-zinc-500">{r.ghlNote}</div> : null}
                            </td>
                          </tr>
                          {isOpen ? (
                            <tr>
                              <td colSpan={11} className="p-0">
                                <Detail row={r} now={now} />
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
        <p className="text-xs text-zinc-500">
          Read-only. Leads: GoHighLevel is the source of truth, Meta is the cross-check (both shown when they differ). Cost per lead and spend: Meta. Last contact: the last manual message either way, not automated lead alerts. * = worked out here because the health desk has not run lately.
        </p>
      </div>
    </div>
  );
}
