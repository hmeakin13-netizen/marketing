import Link from "next/link";
import { requireStaff, isManager } from "@/lib/staff/auth";
import { loadCore, loadFlags } from "@/lib/staff/data";
import { rangeBounds, todayIso } from "@/lib/staff/dates";
import { computeStats } from "@/lib/staff/metrics";
import { loadClientHealth, type HealthBand } from "@/lib/staff/health";
import { loadLatestAds } from "@/lib/staff/ads";
import { buildClientCards, loadOverview, pounds, type Light } from "@/lib/staff/adsOverview";
import { loadAppointmentClients } from "@/lib/staff/appointments";
import { loadQuestions } from "@/components/staff/HarryQuestions";
import { loadTrials } from "@/lib/staff/trials";
import { KPI_LABEL, STEP_LABEL, TARGETS, loadSetterReports } from "@/lib/staff/setterKpis";
import { DoNow, type DoNowItem } from "@/components/staff/DoNow";
import { Card, Notice, PageHeader, SectionTitle, Stat } from "@/components/staff/ui";

export const metadata = { title: "Dashboard | Apex Team" };

const firstName = (n: string) => n.split(/[\s(]/)[0];
const oneLine = (t: string, max = 110) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/**
 * Today: four big numbers, one merged "Do now" list, and the clients table.
 * Everything else lives on its own page.
 */
export default async function HomePage({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  const { supabase, me } = await requireStaff();
  const manager = isManager(me.role);
  const admin = me.role === "admin";
  const week = rangeBounds("week");
  const today = todayIso();
  const setterView = admin || me.role === "setter";
  const callsFrom = setterView ? new Date(week.from.getTime() - 15 * 86400000) : week.from;

  const count = (table: string, status: string) => supabase.from(table).select("id", { count: "exact", head: true }).eq("status", status);
  // Everything is asked for at once: the page waits for the slowest answer, not the sum of them.
  const [core, flagData, questions, trials, appts, overview, latest, health, care, recovery, proposals, posts, profiles] = await Promise.all([
    loadCore(supabase, callsFrom),
    loadFlags(supabase),
    admin ? loadQuestions(supabase) : Promise.resolve([]),
    manager ? loadTrials(supabase) : Promise.resolve([]),
    manager ? loadAppointmentClients(supabase) : Promise.resolve({ progress: [], rows: [] }),
    manager ? loadOverview(supabase) : Promise.resolve(new Map()),
    manager ? loadLatestAds(supabase) : Promise.resolve(null),
    manager ? loadClientHealth(supabase) : Promise.resolve([]),
    manager ? count("care_drafts", "draft") : Promise.resolve({ count: 0 }),
    manager ? count("sales_drafts", "draft") : Promise.resolve({ count: 0 }),
    manager ? count("ad_proposals", "proposed") : Promise.resolve({ count: 0 }),
    manager ? count("marketing_posts", "drafted") : Promise.resolve({ count: 0 }),
    manager ? supabase.from("ad_client_profiles").select("client_name, status, trade").in("status", ["live", "onboarding"]).neq("trade", "agency") : Promise.resolve({ data: [] }),
  ]);
  const { staff, calls, closes } = core;
  const { flags } = flagData;
  const sales = computeStats(calls, closes, week.from, week.to);
  const cards = buildClientCards({ snapshot: latest?.payload.clients ?? [], overview, trials, appointments: appts.progress, today });
  const clientCards = cards.filter((c) => c.kind !== "own");
  const own = cards.find((c) => c.kind === "own");
  const healthOf = new Map(health.map((h) => [h.client, h.latest]));
  const statusOf = new Map(((profiles.data ?? []) as { client_name: string; status: string }[]).map((p) => [p.client_name, p.status]));

  // A client's light on this page is the worse of their ads and their client-care score.
  const worst = (a: Light, b: HealthBand | null | undefined): Light => (a === "red" || b === "red" ? "red" : a === "amber" || b === "amber" ? "amber" : a === "grey" && !b ? "grey" : "green");
  const rows = clientCards
    .filter((c) => statusOf.get(c.name) !== "onboarding" || c.kind === "trial")
    .map((c) => {
      const h = healthOf.get(c.name);
      const m = /(\d+) days?\b/.exec(h?.components?.responsiveness?.note ?? "");
      return { card: c, light: worst(c.light, h?.band), replyDays: m ? Number(m[1]) : null };
    })
    .sort((a, b) => ({ red: 0, amber: 1, green: 2, grey: 3 })[a.light] - ({ red: 0, amber: 1, green: 2, grey: 3 })[b.light] || a.card.name.localeCompare(b.card.name));
  const settingUp = ((profiles.data ?? []) as { client_name: string; status: string }[]).filter((p) => p.status === "onboarding" && !rows.some((r) => r.card.name === p.client_name)).map((p) => p.client_name);
  const atRisk = rows.filter((r) => r.light === "red").length;

  // ---------------------------------------------------------------- Do now: one line per person or problem
  const items: DoNowItem[] = [];
  for (const c of clientCards.filter((x) => x.kind === "trial" && x.chip === "Trial complete"))
    items.push({ key: `trial-${c.name}`, tag: "Urgent", text: `Offer ${firstName(c.name)} a paid plan`, why: "Free trial complete: £497 Growth or £1,000 Pro.", href: "/clients", button: `Upgrade ${firstName(c.name)}` });
  for (const c of cards.filter((x) => x.behind))
    items.push({ key: `behind-${c.name}`, tag: c.light === "red" ? "Urgent" : "Today", text: `Fix ${firstName(c.name)}'s ads`, why: c.advice ?? "Behind on leads.", href: `/ads/tracker?client=${encodeURIComponent(c.name)}`, button: "Fix ads" });
  for (const a of appts.progress.filter((p) => p.awaiting_outcome > 0))
    items.push({ key: `outcome-${a.client_name}`, tag: "Today", text: `Ask ${firstName(a.client_name)} how ${a.awaiting_outcome} visit${a.awaiting_outcome === 1 ? "" : "s"} went`, why: "Visits have happened with no won or not-won recorded.", href: "/ads", button: "Record results" });
  const approvals: [number, string, string, string][] = [
    [care.count ?? 0, "client message", "/care", "Clients are waiting on these."],
    [recovery.count ?? 0, "sales follow-up", "/sales", "Prospects go cold while these wait."],
    [proposals.count ?? 0, "ad proposal", "/ad-maker", "New ads can't launch until you say yes."],
    [posts.count ?? 0, "marketing post", "/marketing", "Drafted and ready to go out."],
  ];
  for (const [n, label, href, why] of approvals) if (n > 0) items.push({ key: href, tag: "Today", text: `Approve ${n} ${label}${n === 1 ? "" : "s"}`, why, href, button: `Approve ${n}` });

  const now = Date.now();
  const needsOutcome = calls.filter((c) => c.outcome === "scheduled" && new Date(c.call_at).getTime() < now && (manager || c.closer_id === me.id || (!c.closer_id && me.role === "closer")));
  if (needsOutcome.length)
    items.push({ key: "outcomes", tag: "Today", text: `Log ${needsOutcome.length} call outcome${needsOutcome.length === 1 ? "" : "s"}`, why: needsOutcome.slice(0, 3).map((c) => c.lead_name).join(", "), href: "/calls", button: "Log outcomes" });

  // Setters: every alert about one person becomes one task for Harry. A setter sees their own to-fix list.
  if (setterView) {
    const setters = staff.filter((s) => s.active && s.role === "setter" && (admin || s.id === me.id));
    const reports = await loadSetterReports(supabase, setters, calls, today);
    for (const r of reports) {
      const first = firstName(r.setter.full_name);
      if (admin) {
        const reasons = [
          ...(r.replace ? [`${first} ${r.replace}`] : []),
          ...r.streaks.map((st) => `missed ${KPI_LABEL[st.kpi].toLowerCase()} 3 working days running`),
          ...(r.overdueMisses.length ? [`${r.overdueMisses.length} playbook step${r.overdueMisses.length === 1 ? "" : "s"} still not fixed`] : []),
        ];
        if (reasons.length) items.push({ key: `setter-${r.setter.id}`, tag: r.replace ? "Urgent" : "Today", text: `Book a call with ${first}`, why: oneLine(reasons.join("; ")), href: "/setters", button: `See ${first}'s numbers` });
      } else {
        const latestCard = r.cards.find((c) => c.status !== "none");
        if (latestCard && latestCard.status === "miss") {
          const missed = (Object.keys(KPI_LABEL) as (keyof typeof KPI_LABEL)[]).filter((k) => !latestCard.hits![k]);
          items.push({ key: "kpi", tag: "Today", text: "Hit today's numbers", why: oneLine(missed.map((k) => `${KPI_LABEL[k].toLowerCase()} ${latestCard.values![k]} (target ${k === "overdue" ? 0 : TARGETS[k]})`).join(", ")), href: "/setters", button: "See my numbers" });
        }
        if (r.openMisses.length)
          items.push({ key: "misses", tag: r.overdueMisses.length ? "Urgent" : "Today", text: `Fix ${r.openMisses.length} missed step${r.openMisses.length === 1 ? "" : "s"}`, why: oneLine(r.openMisses.slice(0, 3).map((m) => `${m.lead_label}: ${STEP_LABEL[m.step] ?? m.step}`).join(" · ")), href: "/calls", button: "Fix them" });
      }
    }
  }
  if (me.role === "setter") {
    const { data: filed } = await supabase.from("daily_reports").select("staff_id").eq("report_date", today).eq("staff_id", me.id);
    if (!filed?.length) items.push({ key: "report", tag: "Today", text: "File your end of day report", why: "Due by 18:00 every working day.", href: "/report", button: "Write report" });
  }

  // Needs attention: only the top five flags reach this list (everyone's for a manager, your own otherwise).
  const VERB: Record<string, [string, string]> = {
    overdue_payment: ["Chase the payment", "/attention"],
    unchased_balance: ["Chase the balance", "/attention"],
    unconfirmed_call: ["Confirm the call", "/calls"],
    missing_outcome: ["Log the outcome", "/calls"],
    no_show_unchased: ["Chase the no-show", "/attention"],
    follow_up_stale: ["Follow up", "/attention"],
    contract_unsigned: ["Get it signed", "/contracts"],
    missing_report: ["Chase the report", "/attention"],
  };
  const topFlags = flags.filter((f) => f.severity === "high" && (manager || f.ownerId === me.id) && f.kind !== "missing_outcome").slice(0, 5);
  for (const f of topFlags) {
    const [verb, href] = VERB[f.kind] ?? ["Sort it", "/attention"];
    const owner = staff.find((s) => s.id === f.ownerId);
    items.push({ key: `flag-${f.id}`, tag: "Today", text: oneLine(f.title.replace(/\s+—\s+/g, ": "), 80), why: oneLine(owner && manager ? `${firstName(owner.full_name)}: ${f.detail}` : f.detail), href, button: verb });
  }
  for (const q of questions.slice(0, 2)) items.push({ key: `q-${q.kind}-${q.id}`, tag: "This week", text: oneLine(q.text, 90), why: `Asked by ${q.from}.`, href: "/questions", button: "Answer" });
  const order = { Urgent: 0, Today: 1, "This week": 2 } as const;
  items.sort((a, b) => order[a.tag] - order[b.tag]);
  const moreQuestions = Math.max(0, questions.length - 2);
  const otherFlags = flags.filter((f) => manager || f.ownerId === me.id).length - topFlags.length;

  const cell = "px-3 py-3 text-right tabular-nums";
  const dot: Record<Light, string> = { red: "bg-rose-500", amber: "bg-amber-400", green: "bg-emerald-400", grey: "bg-zinc-400" };

  return (
    <>
      <PageHeader title={`Hey ${firstName(me.full_name)} 👋`} subtitle="What needs doing today." />
      <Notice ok={searchParams.ok} error={searchParams.error} />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {manager ? <Stat label="Leads to us, last 7 days" value={String(own?.leads7d ?? 0)} hint={own?.costPerLead != null ? `${pounds(own.costPerLead)} each` : undefined} tone={(own?.leads7d ?? 0) > 0 ? "good" : "bad"} /> : null}
        <Stat label="Calls booked, this week" value={String(sales.booked)} tone={sales.booked > 0 ? "good" : "bad"} />
        <Stat label="Closes, this week" value={String(sales.closed)} tone={sales.closed > 0 ? "good" : "default"} />
        {manager ? <Stat label="Clients at risk" value={String(atRisk)} tone={atRisk > 0 ? "bad" : "good"} hint={`of ${rows.length} live`} /> : null}
      </div>

      <Card className={`mb-6 ${items.some((i) => i.tag === "Urgent") ? "border-rose-300" : items.length ? "border-amber-300" : "border-emerald-300"}`}>
        <DoNow
          items={items}
          day={today}
          footer={
            moreQuestions > 0
              ? { text: `${moreQuestions} more team question${moreQuestions === 1 ? "" : "s"}, not urgent →`, href: "/questions" }
              : otherFlags > 0
                ? { text: `${otherFlags} smaller thing${otherFlags === 1 ? "" : "s"} on Needs attention →`, href: "/attention" }
                : null
          }
        />
      </Card>

      {manager ? (
        <Card className="overflow-x-auto">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <SectionTitle>Clients</SectionTitle>
            <Link href="/ads" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">All client ads →</Link>
          </div>
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-zinc-600">
              <tr>
                <th className="py-2 pr-3 font-medium">Client</th>
                <th className="px-3 py-2 text-right font-medium">Leads, 7 days</th>
                <th className="px-3 py-2 text-right font-medium">Cost per lead</th>
                <th className="px-3 py-2 text-right font-medium">Last reply</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {rows.map(({ card, light, replyDays }) => (
                <tr key={card.name}>
                  <td className="py-3 pr-3">
                    <Link href="/ads" className="flex items-center gap-2 font-medium text-zinc-900 hover:underline">
                      <span className={`inline-block h-3 w-3 shrink-0 rounded-full ${dot[light]}`} aria-hidden />
                      {card.name}
                    </Link>
                  </td>
                  <td className={`${cell} ${card.leads7d === 0 ? "font-semibold text-rose-700" : "text-zinc-900"}`}>{card.leads7d}</td>
                  <td className={`${cell} ${card.tiles.some((t) => t.label.startsWith("Cost per lead") && t.tone === "bad") ? "font-semibold text-rose-700" : "text-zinc-900"}`}>{pounds(card.costPerLead)}</td>
                  <td className={`${cell} ${replyDays != null && replyDays >= 10 ? "font-semibold text-rose-700" : replyDays != null && replyDays >= 5 ? "text-amber-700" : "text-zinc-900"}`}>{replyDays == null ? "–" : `${replyDays} day${replyDays === 1 ? "" : "s"}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {settingUp.length ? <p className="mt-3 border-t border-zinc-200 pt-3 text-xs text-zinc-600">Setting up: {settingUp.join(", ")}</p> : null}
          <p className="mt-2 text-xs text-zinc-600">Leads and cost per lead: the seven full days ending yesterday.</p>
        </Card>
      ) : null}
    </>
  );
}
