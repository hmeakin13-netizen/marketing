import { requireRole } from "@/lib/staff/auth";
import { rangeBounds, toUkLocalInput, todayIso, ukIso } from "@/lib/staff/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { runSetterSyncIfStale } from "@/lib/setterSync";
import { OBJECTIONS, OFFERS, OUTCOMES, TRADES, callNumbers, followUps, label, openCallbacks, weekStats, type SetterCall } from "@/lib/staff/setterCalls";
import { CallLogForm } from "@/components/staff/CallLogForm";
import { Badge, Card, Notice, PageHeader, SectionTitle, Stat, btnGhost } from "@/components/staff/ui";
import { refreshSetterCalls } from "./actions";

export const metadata = { title: "Call tracker | Apex Team" };
export const dynamic = "force-dynamic";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
const tel = (p: string | null) => (p ? p.replace(/[^\d+]/g, "") : "");

export default async function MyCallsPage({ searchParams }: { searchParams: { ok?: string; error?: string; who?: string } }) {
  const { supabase, me } = await requireRole("setter", "manager", "admin");
  // Tops the list up if the 5-minute job has not run lately. Not awaited, so the page never waits on GoHighLevel.
  void runSetterSyncIfStale(createAdminClient());

  const since = new Date(Date.now() - 21 * 86400000).toISOString();
  let query = supabase.from("setter_calls").select("*").gte("call_at", since).order("call_at", { ascending: true }).limit(500);
  if (me.role === "setter") query = query.eq("staff_id", me.id);
  const { data, error } = await query;
  const calls = (data ?? []) as SetterCall[];

  const now = new Date();
  const today = todayIso();
  const week = rangeBounds("week");
  const stats = weekStats(calls, week.from, week.to);
  const nth = callNumbers(calls);
  const due = followUps(calls, now, today, (iso) => ukIso(new Date(iso)));
  const live = calls.filter((c) => !c.cancelled);
  const dueIds = new Set(due.map((d) => d.call.id));
  // Needs logging: the call's time has passed and nothing is logged. Callbacks already show under follow-ups.
  // Messaged first and waiting for a reply: kept apart so they never count as no-shows.
  const waiting = live.filter((c) => c.showed === null && c.dm_sent_at && c.outcome === null).sort((a, b) => (a.dm_sent_at ?? "").localeCompare(b.dm_sent_at ?? ""));
  const waitingIds = new Set(waiting.map((c) => c.id));
  const toLog = live.filter((c) => new Date(c.call_at) < now && c.showed === null && !dueIds.has(c.id) && !waitingIds.has(c.id)).reverse();
  const callbacks = openCallbacks(live);
  const upcoming = live.filter((c) => new Date(c.call_at) >= now && !dueIds.has(c.id));
  const logged = live.filter((c) => c.showed !== null).reverse();
  const defaultCallback = toUkLocalInput(new Date(now.getTime() + 86400000));

  const head = (c: SetterCall, extra?: React.ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex flex-wrap items-center gap-2 font-semibold text-zinc-900">
        {c.lead_name}
        {(nth.get(c.id) ?? 1) > 1 ? <Badge tone="info">{nth.get(c.id) === 2 ? "2nd call" : `${nth.get(c.id)}th call`}</Badge> : null}
        {c.is_callback ? <Badge>{c.callback_by === "them" ? "They ring us" : "Callback"}</Badge> : null}
        {c.confirmed === "confirmed" ? <Badge tone="good">Confirmed</Badge> : c.confirmed === "unconfirmed" ? <Badge tone="warn">Not confirmed</Badge> : null}
        {extra}
      </p>
      <p className="flex items-center gap-3 text-sm text-zinc-700">
        <span className="tabular-nums">{day(c.call_at)} · {time(c.call_at)}</span>
        {c.lead_phone ? <a href={`tel:${tel(c.lead_phone)}`} className="font-medium text-emerald-700 hover:text-emerald-800">{c.lead_phone}</a> : null}
      </p>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Call tracker"
        subtitle="Your 20-minute calls, straight from your calendar. Log each one when it's done."
        action={
          <form action={refreshSetterCalls}>
            <button className={btnGhost}>Refresh</button>
          </form>
        }
      />
      <Notice ok={searchParams.ok} error={searchParams.error ?? (error ? "The call tracker isn't switched on yet." : undefined)} />

      {/* 1. The one Wisdom asked for: who is due to call back today, and who has gone past their time. */}
      <Card className={`mb-5 ${due.some((d) => d.overdue) ? "border-rose-300" : due.length ? "border-amber-300" : "border-emerald-300"}`}>
        <SectionTitle>Follow-ups due today ({due.length})</SectionTitle>
        {due.length === 0 ? <p className="text-sm text-zinc-600">Nobody is due to call back today.</p> : null}
        <ul className="space-y-3">
          {due.map(({ call: c, overdue }) => (
            <li key={c.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              {head(c, overdue ? <Badge tone="bad">Overdue: ring them</Badge> : <Badge tone="warn">Due {time(c.call_at)}</Badge>)}
              <details className="mt-1">
                <summary className="cursor-pointer text-sm font-medium text-emerald-700 hover:text-emerald-800">Log this callback</summary>
                <CallLogForm call={c} defaultCallback={defaultCallback} />
              </details>
            </li>
          ))}
        </ul>
      </Card>

      {/* 2 and 3. This week's numbers. */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="Show rate, this week" value={stats.showRate == null ? "–" : `${stats.showRate}%`} tone={stats.showRate != null && stats.showRate >= 70 ? "good" : undefined} hint={`${stats.showed} of ${stats.held} logged calls showed`} />
        <Stat label="Close rate, this week" value={stats.closeRate == null ? "–" : `${stats.closeRate}%`} tone={stats.closeRate != null && stats.closeRate > 0 ? "good" : undefined} hint={`${stats.won} closed or reserved, of ${stats.showed} who showed`} />
        <Stat label="Top objection, this week" value={stats.topObjection ? label(OBJECTIONS, stats.topObjection.key) : "–"} hint={stats.objections.length ? stats.objections.map((o) => `${label(OBJECTIONS, o.key)} ${o.count}`).join(" · ") : "None logged yet"} />
      </div>

      {waiting.length ? (
        <>
          <SectionTitle>Messaged, waiting for a reply ({waiting.length})</SectionTitle>
          <p className="-mt-2 mb-3 text-xs text-zinc-600">Not counted as no-shows. Log Yes or No once they reply, or once you&apos;ve rung them.</p>
          <div className="mb-8 space-y-2">
            {waiting.map((c) => (
              <Card key={c.id} className="!py-3">
                {head(c, <Badge tone="info">Messaged {day(c.dm_sent_at!)}</Badge>)}
                {c.notes ? <p className="mt-1 text-xs text-zinc-600">{c.notes}</p> : null}
                <details className="mt-1">
                  <summary className="cursor-pointer text-sm font-medium text-emerald-700 hover:text-emerald-800">Log what happened</summary>
                  <CallLogForm call={c} defaultCallback={defaultCallback} />
                </details>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <details className="mb-8 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wider text-zinc-600">
          Callbacks ({callbacks.us.length + callbacks.them.length}): {callbacks.us.length} you ring · {callbacks.them.length} they ring
        </summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {([
            ["You ring them", callbacks.us, "Nobody waiting on a call from you."],
            ["They said they'd ring you", callbacks.them, "Nobody has said they'll ring you."],
          ] as const).map(([title, list, empty]) => (
            <div key={title}>
              <p className="mb-2 text-sm font-semibold text-zinc-900">{title} ({list.length})</p>
              {list.length === 0 ? <p className="text-sm text-zinc-600">{empty}</p> : null}
              <ul className="space-y-2">
                {list.map((c) => (
                  <li key={c.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                    {head(c)}
                    {c.callback_by === "them" ? <p className="mt-1 text-xs text-zinc-600">If they haven&apos;t rung by {day(c.call_at)}, it moves to your follow-ups.</p> : null}
                    <details className="mt-1">
                      <summary className="cursor-pointer text-sm font-medium text-emerald-700 hover:text-emerald-800">Log this callback</summary>
                      <CallLogForm call={c} defaultCallback={defaultCallback} />
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>

      <SectionTitle>To log ({toLog.length})</SectionTitle>
      <div className="mb-8 space-y-3">
        {toLog.length === 0 ? <p className="text-sm text-zinc-600">All caught up.</p> : null}
        {toLog.map((c) => (
          <Card key={c.id} className="border-amber-300">
            {head(c)}
            <CallLogForm call={c} defaultCallback={defaultCallback} />
          </Card>
        ))}
      </div>

      <SectionTitle>Coming up ({upcoming.length})</SectionTitle>
      <div className="mb-8 space-y-2">
        {upcoming.length === 0 ? <p className="text-sm text-zinc-600">Nothing booked.</p> : null}
        {upcoming.map((c) => (
          <Card key={c.id} className="!py-3">{head(c)}</Card>
        ))}
      </div>

      <details>
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wider text-zinc-600">Logged, last 3 weeks ({logged.length})</summary>
        <div className="mt-3 space-y-2">
          {logged.slice(0, 40).map((c) => (
            <Card key={c.id} className="!py-3">
              {head(c, !c.showed ? <Badge tone="bad">No-show</Badge> : <Badge tone={c.outcome === "closed" || c.outcome === "reserve" ? "good" : "default"}>{label(OUTCOMES, c.outcome)}</Badge>)}
              <p className="mt-1 text-xs text-zinc-600">
                {[
                  c.offer ? `Offer ${c.offer === "other" ? c.offer_other ?? "other" : label(OFFERS, c.offer)}` : null,
                  c.outcome === "reserve" ? `Reserve ${c.reserve_paid ? "paid" : "not paid"}` : null,
                  c.outcome === "callback" ? `${c.callback_by === "them" ? "They ring us" : "We ring them"}${c.callback_at ? ` ${day(c.callback_at)} ${time(c.callback_at)}` : ""}` : null,
                  c.objection ? `Objection: ${label(OBJECTIONS, c.objection)}` : null,
                  c.trade ? label(TRADES, c.trade) : null,
                ].filter(Boolean).join(" · ")}
              </p>
              {c.notes ? <p className="mt-1 text-xs text-zinc-600">{c.notes}</p> : null}
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-zinc-600 hover:text-zinc-900">Change</summary>
                <CallLogForm call={c} defaultCallback={c.callback_at ? toUkLocalInput(new Date(c.callback_at)) : defaultCallback} />
              </details>
            </Card>
          ))}
        </div>
      </details>
    </>
  );
}
