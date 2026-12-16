import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadArmy, type ArmyCard, type Standing } from "@/lib/staff/army";
import { Badge, Card, Notice, PageHeader } from "@/components/staff/ui";
import { approveCard, askWhy, rejectCard } from "./actions";

export const metadata = { title: "AI Ad Team | Apex Team" };
export const dynamic = "force-dynamic";

const money = (n: number) => `£${Math.round(Number(n) || 0).toLocaleString("en-GB")}`;
const pts = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" }) : "";

const STATUS: Record<ArmyCard["status"], { label: string; tone: "default" | "good" | "warn" | "bad" | "info" }> = {
  proposed: { label: "Waiting for you", tone: "info" },
  asked: { label: "Asked why", tone: "warn" },
  approved: { label: "Approved, with the ad team", tone: "info" },
  rejected: { label: "Rejected", tone: "default" },
  done: { label: "Done, waiting to be judged", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  hit: { label: "Hit target", tone: "good" },
  miss: { label: "Missed target", tone: "bad" },
  withdrawn: { label: "Withdrawn", tone: "default" },
};

function AgentTile({ s, leader, last }: { s: Standing; leader: boolean; last: boolean }) {
  const ring = leader ? "border-emerald-400 ring-2 ring-emerald-100" : last && s.week < 0 ? "border-rose-300" : "border-zinc-200";
  return (
    <div className={`rounded-2xl border bg-white p-4 shadow-sm ${ring}`}>
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        <span>Agent {String(s.agent.num).padStart(2, "0")}</span>
        <span className={leader ? "text-emerald-700" : "text-zinc-600"}>#{s.rank}</span>
      </div>
      <div className="mt-3 flex justify-center text-4xl" aria-hidden>
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-900">{s.agent.icon}</span>
      </div>
      <p className="mt-3 text-center text-base font-bold uppercase tracking-wide text-zinc-900">{s.agent.name}</p>
      <p className="text-center text-xs text-zinc-600">{s.agent.question}</p>
      <div className="mt-3 flex items-end justify-between border-t border-zinc-100 pt-2">
        <span className="text-xs text-zinc-500">All-time {s.total}</span>
        <span className={`text-2xl font-bold tabular-nums ${s.week < 0 ? "text-rose-600" : "text-zinc-900"}`}>
          {s.week} <span className="text-xs font-semibold text-zinc-500">pts</span>
        </span>
      </div>
    </div>
  );
}

function DecisionCard({ c, agentName, icon }: { c: ArmyCard; agentName: string; icon: string }) {
  const row = (label: string, value: string | null, tone = "text-zinc-900") =>
    value ? (
      <div className="grid grid-cols-[110px_1fr] gap-3 py-1 text-sm">
        <dt className="text-zinc-500">{label}</dt>
        <dd className={tone}>{value}</dd>
      </div>
    ) : null;
  return (
    <div className="rounded-2xl border-2 border-zinc-900 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          {icon} Agent · {agentName} · {c.client_name}
        </span>
        <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
          {c.stake > 0 ? `+${c.stake} pts if it works` : "Watch"} · {c.confidence}
        </span>
      </div>
      <h3 className="mt-2 text-lg font-bold leading-snug text-zinc-900">{c.title}</h3>
      <dl className="mt-2">
        {row("£ at risk", c.at_risk > 0 ? `${money(c.at_risk)} over the next 7 days` : null, "font-semibold text-rose-600")}
        {row("Rule broken", [c.rule_id, c.rule_quote].filter(Boolean).join(" · ") || null)}
        {row("Fix", c.fix)}
        {row("Judged by", [c.judged_by, c.judge_after ? `after ${day(c.judge_after)}` : null].filter(Boolean).join(", ") || null)}
        {row("Ad", c.ad_ref, "text-zinc-600")}
      </dl>
      {c.evidence ? (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-zinc-500">Evidence</summary>
          <p className="mt-1 whitespace-pre-line text-zinc-700">{c.evidence}</p>
        </details>
      ) : null}
      {c.status === "asked" ? (
        <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Why?</p>
          <p className="mt-1 whitespace-pre-line">{c.why_answer ?? "Asked. The agent is checking the numbers and will answer here."}</p>
        </div>
      ) : null}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <form action={approveCard}>
          <input type="hidden" name="id" value={c.id} />
          <button type="submit" className="w-full rounded-xl bg-zinc-900 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">Approve</button>
        </form>
        <form action={rejectCard}>
          <input type="hidden" name="id" value={c.id} />
          <button type="submit" className="w-full rounded-xl border-2 border-zinc-900 bg-white py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50">Reject</button>
        </form>
        <form action={askWhy}>
          <input type="hidden" name="id" value={c.id} />
          <button
            type="submit"
            disabled={c.status === "asked"}
            className="w-full rounded-xl bg-emerald-100 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Ask why
          </button>
        </form>
      </div>
    </div>
  );
}

export default async function AdTeamPage({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  await requireRole("admin", "manager");
  const army = await loadArmy(createAdminClient());
  const names = Object.fromEntries(army.agents.map((a) => [a.key, a.name]));
  const icons = Object.fromEntries(army.agents.map((a) => [a.key, a.icon]));
  const atRisk = army.queue.reduce((n, c) => n + Number(c.at_risk || 0), 0);
  const leader = army.standings[0];
  const bottom = army.standings[army.standings.length - 1];
  const tracking = Object.entries(army.lastRun?.tracking ?? {});

  return (
    <>
      <PageHeader
        title="AI Ad Team"
        subtitle="5 agents audit every ad account each weekday at 7:31am and compete for points. Nothing changes in Meta until you approve."
      />
      <Notice ok={searchParams.ok} error={searchParams.error ?? army.error ?? undefined} />

      {/* Big numbers */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Waiting for you</p>
          <p className={`mt-1 text-3xl font-bold tabular-nums ${army.queue.length ? "text-sky-700" : "text-zinc-900"}`}>{army.queue.length}</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">£ at risk (7 days)</p>
          <p className={`mt-1 text-3xl font-bold tabular-nums ${atRisk > 0 ? "text-rose-600" : "text-emerald-600"}`}>{money(atRisk)}</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Leader</p>
          <p className="mt-1 truncate text-2xl font-bold text-emerald-700">{leader && leader.week !== 0 ? `${leader.agent.icon} ${leader.agent.name}` : "No points yet"}</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Last run</p>
          <p className="mt-1 text-2xl font-bold text-zinc-900">{army.lastRun ? day(army.lastRun.run_at) : "First run Thu 7:31am"}</p>
        </div>
      </div>

      {/* The agent army */}
      <h2 className="mb-3 text-center text-xl font-black uppercase tracking-wide text-zinc-900">The agent army</h2>
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {army.agents
          .map((a) => army.standings.find((s) => s.agent.key === a.key)!)
          .map((s) => (
            <AgentTile key={s.agent.key} s={s} leader={s.rank === 1 && s.week > 0} last={s.agent.key === bottom?.agent.key} />
          ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        {/* Decision queue */}
        <div>
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-600">Decision queue</h2>
            <Badge tone="info">{army.queue.length} waiting</Badge>
          </div>
          {tracking.length ? (
            <div className="mb-3 flex flex-wrap gap-2">
              {tracking.map(([client, status]) => (
                <Badge key={client} tone={status === "RED" ? "bad" : status === "AMBER" ? "warn" : "good"}>
                  {status === "RED" ? "🔴" : status === "AMBER" ? "🟡" : "🟢"} {client} tracking
                </Badge>
              ))}
            </div>
          ) : null}
          {army.queue.length ? (
            <div className="space-y-4">
              {army.queue.map((c) => (
                <DecisionCard key={c.id} c={c} agentName={names[c.agent_key] ?? c.agent_key} icon={icons[c.agent_key] ?? "🤖"} />
              ))}
            </div>
          ) : (
            <Card>
              <p className="text-sm text-zinc-700">
                <span className="font-semibold">Nothing waiting.</span>{" "}
                {army.lastRun ? "The last run found nothing that clears a rule." : "The first run is Thursday at 7:31am. Cards land here."}
              </p>
            </Card>
          )}

          {army.watch.length ? (
            <details className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold text-zinc-700">🟡 Watch list ({army.watch.length}): close, but no rule broken yet</summary>
              <ul className="mt-2 space-y-1 text-sm text-zinc-700">
                {army.watch.map((c) => (
                  <li key={c.id}>
                    {icons[c.agent_key]} <span className="font-medium">{c.client_name}:</span> {c.title}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {army.decided.length ? (
            <details className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold text-zinc-700">Decided cards ({army.decided.length})</summary>
              <ul className="mt-2 divide-y divide-zinc-100 text-sm">
                {army.decided.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-zinc-800">
                      {icons[c.agent_key]} {c.client_name}: {c.title}
                    </span>
                    <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>

        {/* Leaderboard + results */}
        <div className="space-y-4">
          <Card>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-600">Leaderboard</h2>
            <p className="mb-3 text-xs text-zinc-500">This week&apos;s points. Resets every Friday at 4pm after scoring.</p>
            <ol className="space-y-2">
              {army.standings.map((s, i) => {
                const lowest = i === army.standings.length - 1 && army.standings.some((x) => x.week !== 0);
                return (
                  <li
                    key={s.agent.key}
                    className={`flex items-center gap-3 rounded-xl border p-2.5 ${lowest ? "border-dashed border-rose-300 bg-rose-50" : i === 0 && s.week > 0 ? "border-emerald-200 bg-emerald-50" : "border-zinc-200"}`}
                  >
                    <span className="w-5 text-center font-bold text-zinc-900">{s.rank}</span>
                    <span className="text-xl">{s.agent.icon}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-zinc-900">{s.agent.name}</p>
                      {lowest ? <p className="text-[11px] font-medium text-rose-600">Lowest score: retraining next</p> : null}
                    </div>
                    <div className="text-right">
                      <p className={`font-bold tabular-nums ${s.week < 0 ? "text-rose-600" : "text-zinc-900"}`}>{s.week}</p>
                      <p className="text-[11px] tabular-nums text-zinc-500">{s.total} all-time</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
          <Card>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-600">Latest results</h2>
            {army.results.length ? (
              <ul className="space-y-2 text-sm">
                {army.results.map((p) => (
                  <li key={p.id} className="flex items-start gap-2">
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ${p.points >= 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>
                      {pts(p.points)}
                    </span>
                    <span className="min-w-0 flex-1 text-zinc-800">
                      <span className="font-medium">{names[p.agent_key]}:</span> {p.reason}
                    </span>
                    <span className="shrink-0 text-xs text-zinc-500">{day(p.created_at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-zinc-600">No points yet. Approvals score straight away; results score on Fridays.</p>
            )}
          </Card>
        </div>
      </div>

      {/* What keeps it fresh */}
      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {[
          { label: "Rulebook", value: army.settings.rulebook_version ?? "v1" },
          { label: "Your next feedback review", value: army.settings.next_review ?? "Friday 4pm" },
          { label: "Next deep research pass", value: bottom && army.standings.some((x) => x.week !== 0) ? `${bottom.agent.name}, the lowest scorer` : (army.settings.next_retrain ?? "Picked by Friday's scores") },
        ].map((x) => (
          <div key={x.label} className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-900" />
            <div>
              <p className="text-sm font-semibold text-zinc-900">{x.label}</p>
              <p className="text-xs text-zinc-600">{x.value}</p>
            </div>
          </div>
        ))}
      </div>

      <details className="mt-6 rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-700">
        <summary className="cursor-pointer font-semibold text-zinc-900">How points work</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Every card is a bet: HIGH +50/−50, MEDIUM +30/−30, LOW +10/−10 when it hits or misses its target.</li>
          <li>+10 when you approve, −10 when you reject (−15 if you asked why and it didn&apos;t hold up).</li>
          <li>+25 bonus for beating the target by 25%. +30 for spotting a problem first. +5 for an honest &ldquo;no action&rdquo; day.</li>
          <li>−40 for a missed problem in its own lane (whoever spots it steals +30), −5 a day late, −50 wrong numbers or a broken rule, −20 soft targets, −10 padding.</li>
          <li>Covered for you: if another agent has to do a job in your lane, you lose 20 and it gains 20.</li>
          <li>Friday: the top agent becomes Captain for a week. It wins ties, goes first in the queue, can double down (+75/−75) once, picks its own research, and its winning move becomes a rule.</li>
          <li>The bottom agent gets a deep research retrain on Saturday morning and LOW stakes only for a week. Bottom two weeks running: rewritten from scratch.</li>
        </ul>
      </details>
    </>
  );
}
