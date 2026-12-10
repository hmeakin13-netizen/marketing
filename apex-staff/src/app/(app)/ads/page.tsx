import { requireRole } from "@/lib/staff/auth";
import { loadLatestAds, type AdsClient } from "@/lib/staff/ads";
import { fmtDate, fmtDateTime, todayIso } from "@/lib/staff/dates";
import { APPOINTMENT_STATUS, loadAppointmentClients, type AppointmentProgress, type ClientAppointment } from "@/lib/staff/appointments";
import { TRIAL_DONE_TEXT, loadTrials, trialDone, type TrialProgress } from "@/lib/staff/trials";
import { SubmitButton } from "@/components/staff/SubmitButton";
import { Badge, Card, Field, Notice, PageHeader, SectionTitle, inputCls } from "@/components/staff/ui";
import { addClientAppointment, setAppointmentStatus, setTrialQualified } from "./actions";

export const metadata = { title: "Ads | Apex Team" };

const gbp = (n: number | null | undefined, dp = 2) =>
  n == null ? "–" : `£${n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;

const SEV_BORDER = ["border-emerald-500/30", "border-amber-500/40", "border-rose-500/50"];
const SEV_DOT = ["bg-emerald-400", "bg-amber-400", "bg-rose-500"];

function statusBadge(c: AdsClient) {
  const g = c.guarantee;
  if (c.state === "ERROR") return <Badge tone="warn">Couldn&apos;t read Meta</Badge>;
  if (c.state === "NOT_LIVE") return <Badge>Not live yet</Badge>;
  if (c.state === "FREE_TRIAL")
    return <Badge tone={g?.owed_remaining === 0 ? "good" : "bad"}>{g?.owed_remaining === 0 ? "Free trial: delivered" : "Free trial"}</Badge>;
  if (c.state === "HIT") return <Badge tone="good">Guarantee hit</Badge>;
  if (g && c.state === "ACTIVE") {
    if (g.too_early) return <Badge tone="info">Too early to call</Badge>;
    const tone = g.status === "WILL MISS" ? "bad" : g.status === "AT RISK" ? "warn" : "good";
    return <Badge tone={tone}>{g.status}</Badge>;
  }
  return null;
}

function Progress({ counted, required, pace }: { counted: number; required: number; pace: number | null }) {
  const pct = Math.min(100, (counted / required) * 100);
  const marker = pace == null ? null : Math.min(100, (pace / required) * 100);
  return (
    <div>
      <div className="relative h-3 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} />
        {marker != null ? <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${marker}%` }} /> : null}
      </div>
      <p className="mt-1 text-xs text-zinc-500">White line = where you should be by today</p>
    </div>
  );
}

function ClientCard({ c }: { c: AdsClient }) {
  const g = c.guarantee;
  const cpl = c.cpl;
  return (
    <Card className={SEV_BORDER[c.severity]}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${c.state === "NOT_LIVE" ? "bg-zinc-600" : SEV_DOT[c.severity]}`} />
          <h2 className="text-lg font-semibold text-white">{c.name}{c.own ? " (own)" : ""}</h2>
        </div>
        {statusBadge(c)}
      </div>

      {c.deadline ? (
        <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-300">⏰ {c.deadline}</p>
      ) : null}

      {c.state === "ERROR" ? <p className="mt-3 text-sm text-amber-300">{c.error}</p> : null}

      {c.state === "NOT_LIVE" ? <p className="mt-3 text-sm text-zinc-400">Starts counting on the first day it spends.</p> : null}

      {c.own ? (
        <p className="mt-3 text-sm text-zinc-300">
          {c.yesterday_leads} lead{c.yesterday_leads === 1 ? "" : "s"} yesterday
          {c.yesterday_leads ? `, CPL ${gbp(c.yesterday_spend && c.yesterday_spend / c.yesterday_leads)}` : ""}
          {cpl?.target != null ? ` (target ${gbp(cpl.target, 0)})` : ""}
        </p>
      ) : null}

      {g && c.state === "ACTIVE" && g.required ? (
        <div className="mt-4 space-y-3">
          <div className="flex items-end justify-between">
            <p className="text-3xl font-semibold tabular-nums text-white">
              {g.counted}
              <span className="text-lg text-zinc-500"> of {g.required}</span>
              {g.today_leads ? <span className="ml-2 text-lg text-emerald-400">+{g.today_leads} today</span> : null}
            </p>
            <p className="text-sm text-zinc-400">
              Day {g.day}/{g.window} · {g.terms}
            </p>
          </div>
          <Progress counted={g.counted} required={g.required} pace={g.pace} />
          <p className="text-sm text-zinc-300">
            Pace line {g.pace?.toFixed(1)}.{" "}
            {g.too_early ? "Too early to call." : `Recent rate ${g.recent_rate?.toFixed(1)}/day, projected ~${g.projected?.toFixed(0)}.`}
            {g.excluded ? ` (${g.total} total, ${g.excluded} excluded)` : ""}
          </p>
        </div>
      ) : null}

      {g && c.state === "HIT" ? (
        <p className="mt-3 text-sm text-emerald-300">
          {g.counted} of {g.required} counted. Guarantee delivered.
        </p>
      ) : null}

      {g && c.state === "FREE_TRIAL" ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-zinc-500">Leads still owed</p>
            <p className="text-3xl font-semibold tabular-nums text-white">{g.owed_remaining ?? "–"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-zinc-500">Spend since window ended</p>
            <p className="text-3xl font-semibold tabular-nums text-white">{g.spend_since == null ? "–" : gbp(g.spend_since, 0)}</p>
          </div>
        </div>
      ) : null}

      {cpl && !c.own && cpl.all != null ? (
        <p className="mt-4 text-sm text-zinc-300">
          <span className="text-zinc-500">CPL, last {cpl.days} day{cpl.days === 1 ? "" : "s"}: </span>
          <span className={cpl.sev === 2 ? "font-semibold text-rose-300" : cpl.sev === 1 ? "font-semibold text-amber-300" : "font-semibold text-emerald-300"}>
            {g?.excluded ? `${gbp(cpl.all)} all, ${gbp(cpl.counted)} counted` : gbp(cpl.all)}
          </span>
          <span className="text-zinc-500">
            {" "}
            (target {gbp(cpl.target, 0)}, max {gbp(cpl.max, 0)})
          </span>
        </p>
      ) : null}

      {c.flags.length > 0 ? (
        <ul className="mt-4 space-y-1.5">
          {c.flags.map((f, i) => (
            <li key={i} className={`text-sm ${f.sev >= 2 ? "text-rose-300" : "text-amber-300"}`}>
              ⚠ {f.text}
            </li>
          ))}
        </ul>
      ) : null}
      {c.testing_ads > 0 ? (
        <p className="mt-2 text-xs text-zinc-500">
          {c.testing_ads} ad{c.testing_ads === 1 ? "" : "s"} still testing (under £100 spend)
        </p>
      ) : null}
    </Card>
  );
}

function Bar({ value, target, tone }: { value: number; target: number; tone: string }) {
  return (
    <div className="h-3 overflow-hidden rounded-full bg-white/10">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
    </div>
  );
}

/** A free trial ends after a set number of qualified leads. Leads come from the ads monitor; Harry sets how many were qualified. */
function TrialCard({ t, canEdit }: { t: TrialProgress; canEdit: boolean }) {
  const done = trialDone(t);
  const step = (by: number, label: string) => (
    <form action={setTrialQualified}>
      <input type="hidden" name="client_name" value={t.client_name} />
      <input type="hidden" name="step" value={by} />
      <button aria-label={label} disabled={by < 0 && t.qualified === 0} className="h-9 w-9 rounded-full border border-white/15 text-lg font-semibold text-zinc-200 hover:bg-white/5 disabled:opacity-40">
        {by > 0 ? "+" : "−"}
      </button>
    </form>
  );
  return (
    <Card className={done ? "border-amber-500/50" : "border-sky-500/30"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">{t.client_name}</h2>
        <Badge tone={done ? "warn" : "info"}>Free trial progress</Badge>
      </div>

      {done ? <p className="mt-3 rounded-lg bg-amber-500/15 px-3 py-2 text-sm font-semibold text-amber-200">{TRIAL_DONE_TEXT}</p> : null}

      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wider text-zinc-500">Leads so far</p>
          <p className="text-3xl font-semibold tabular-nums text-white">
            {t.leads}
            <span className="text-lg text-zinc-500"> of {t.target}</span>
          </p>
          <Bar value={t.leads} target={t.target} tone="bg-sky-400" />
          <p className="text-xs text-zinc-500">Every lead Meta has recorded, junk included.</p>
        </div>
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wider text-zinc-500">Qualified (these count towards the {t.target})</p>
          <div className="flex items-center gap-3">
            <p className="text-3xl font-semibold tabular-nums text-white">
              {t.qualified}
              <span className="text-lg text-zinc-500"> of {t.target}</span>
            </p>
            {canEdit ? (
              <div className="flex items-center gap-2">
                {step(-1, "One fewer qualified lead")}
                {step(1, "One more qualified lead")}
              </div>
            ) : null}
          </div>
          <Bar value={t.qualified} target={t.target} tone={done ? "bg-amber-400" : "bg-emerald-400"} />
          {canEdit ? (
            <details className="text-xs text-zinc-400">
              <summary className="cursor-pointer hover:text-zinc-200">Set the number</summary>
              <form action={setTrialQualified} className="mt-2 flex items-center gap-2">
                <input type="hidden" name="client_name" value={t.client_name} />
                <input name="qualified" type="number" min={0} max={999} defaultValue={t.qualified} aria-label="Qualified leads" className={`${inputCls} !w-24`} />
                <SubmitButton pendingText="Saving…">Save</SubmitButton>
              </form>
            </details>
          ) : (
            <p className="text-xs text-zinc-500">Harry sets this.</p>
          )}
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {(
          [
            ["Spend so far", gbp(t.spend)],
            ["Cost per lead", t.leads ? gbp(t.spend / t.leads) : "–"],
            ["First lead", t.first_lead ? fmtDate(t.first_lead) : "None yet"],
            ["Latest lead", t.last_lead ? fmtDate(t.last_lead) : "None yet"],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs uppercase tracking-wider text-zinc-500">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>
      {t.qualified > t.leads ? <p className="mt-3 text-sm text-amber-300">The qualified count is higher than the leads Meta has recorded. Check one of them.</p> : null}
    </Card>
  );
}

/** A client we book appointments for: the count that matters is appointments, not leads. */
function AppointmentCard({ p, rows, ads }: { p: AppointmentProgress; rows: ClientAppointment[]; ads?: AdsClient }) {
  const stats: [string, string][] = [
    ["Booked this month", String(p.this_month)],
    ["Still to come", String(p.upcoming)],
    ["Went ahead", String(p.attended)],
    ["Jobs won", p.won ? `${p.won} · ${gbp(p.won_value, 0)}` : "0"],
    ["Ad spend", gbp(p.spend)],
    ["Cost per appointment", p.booked ? gbp(p.spend / p.booked) : "–"],
    ["Cost per job won", p.won ? gbp(p.spend / p.won) : "–"],
    ["Leads (for reference)", String(p.leads)],
  ];
  return (
    <Card className="border-emerald-500/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">{p.client_name}</h2>
        <Badge tone="good">Appointments</Badge>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <p className="text-3xl font-semibold tabular-nums text-white">
          {p.booked}
          <span className="text-lg text-zinc-500"> appointment{p.booked === 1 ? "" : "s"} booked</span>
        </p>
        <p className="text-sm text-zinc-400">{p.since ? `Since ${fmtDate(p.since)}` : "All time"}</p>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs uppercase tracking-wider text-zinc-500">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>

      {p.awaiting_outcome ? (
        <p className="mt-4 rounded-lg bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-300">
          Ask {p.client_name}: {p.awaiting_outcome} visit{p.awaiting_outcome === 1 ? " has" : "s have"} happened with no result yet. Did they win the job?
        </p>
      ) : null}

      {rows.length ? (
        <ul className="mt-5 divide-y divide-white/5 border-t border-white/5">
          {rows.slice(0, 12).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className={r.status === "cancelled" ? "text-zinc-500 line-through" : "text-zinc-200"}>
                <span className="font-medium text-white">{fmtDateTime(r.visit_at)}</span>
                {r.homeowner ? ` · ${r.homeowner}` : ""}
                {r.job ? ` · ${r.job}` : ""}
                {r.outcome === "won" ? <span className="ml-2 font-medium text-emerald-300">Won{r.job_value ? ` ${gbp(Number(r.job_value), 0)}` : ""}</span> : null}
                {r.outcome === "lost" ? <span className="ml-2 text-zinc-500">Not won</span> : null}
              </span>
              <form action={setAppointmentStatus} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={r.id} />
                <select name="status" defaultValue={r.status} aria-label="How it went" className={`${inputCls} !w-auto !py-1 [&>option]:bg-zinc-900`}>
                  {Object.entries(APPOINTMENT_STATUS).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
                <select name="outcome" defaultValue={r.outcome ?? ""} aria-label="Did they win the job" className={`${inputCls} !w-auto !py-1 [&>option]:bg-zinc-900`}>
                  <option value="">Result not known</option>
                  <option value="won">Won the job</option>
                  <option value="lost">Not won</option>
                </select>
                <input name="job_value" inputMode="decimal" defaultValue={r.job_value ?? ""} placeholder="£ if won" aria-label="Job value" className={`${inputCls} !w-24 !py-1`} />
                <button className="rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-zinc-200 hover:bg-white/5">Save</button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-sm text-zinc-400">No appointments logged yet.</p>
      )}

      <details className="mt-4">
        <summary className="inline-block cursor-pointer rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-white/5">+ Add an appointment</summary>
        <form action={addClientAppointment} className="mt-3 grid gap-3 sm:grid-cols-4">
          <input type="hidden" name="client_name" value={p.client_name} />
          <Field label="Visit date *">
            <input name="visit_date" type="date" required defaultValue={todayIso()} className={inputCls} />
          </Field>
          <Field label="Time">
            <input name="visit_time" type="time" defaultValue="09:00" className={inputCls} />
          </Field>
          <Field label="Homeowner">
            <input name="homeowner" className={inputCls} />
          </Field>
          <Field label="Job">
            <input name="job" className={inputCls} placeholder="Flat roof leak" />
          </Field>
          <Field label="Notes" className="sm:col-span-3">
            <input name="notes" className={inputCls} />
          </Field>
          <div className="self-end">
            <SubmitButton pendingText="Adding…">Add</SubmitButton>
          </div>
        </form>
      </details>

      {ads?.state === "ERROR" ? <p className="mt-4 text-sm text-amber-300">{ads.error}</p> : null}
      {ads?.flags.length ? (
        <ul className="mt-4 space-y-1.5">
          {ads.flags.map((f, i) => (
            <li key={i} className={`text-sm ${f.sev >= 2 ? "text-rose-300" : "text-amber-300"}`}>⚠ {f.text}</li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

export default async function AdsPage({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  const { supabase, me } = await requireRole("admin", "manager");
  const [latest, trials, appts] = await Promise.all([loadLatestAds(supabase), loadTrials(supabase), loadAppointmentClients(supabase)]);
  const adsOf = new Map((latest?.payload.clients ?? []).map((c) => [c.name, c]));
  // Clients on appointments or a free trial get their own section, away from the lead clients.
  const elsewhere = new Set([...appts.progress.map((p) => p.client_name), ...trials.map((t) => t.client_name)]);
  const notice = <Notice ok={searchParams.ok} error={searchParams.error} />;
  const extraSections = (
    <>
      {appts.progress.length ? (
        <section className="mt-8">
          <SectionTitle>Appointments booked</SectionTitle>
          <div className="space-y-4">
            {appts.progress.map((p) => (
              <AppointmentCard key={p.client_name} p={p} rows={appts.rows.filter((r) => r.client_name === p.client_name)} ads={adsOf.get(p.client_name)} />
            ))}
          </div>
        </section>
      ) : null}
      {trials.length ? (
        <section className="mt-8">
          <SectionTitle>Free trials</SectionTitle>
          <div className="space-y-4">
            {trials.map((t) => (
              <TrialCard key={t.client_name} t={t} canEdit={me.role === "admin"} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );

  if (!latest) {
    return (
      <>
        <PageHeader title="Ads" subtitle="Client ad accounts: lead guarantees, cost per lead, problems." />
        {notice}
        <Card className="text-center">
          <p className="font-semibold text-white">No data yet.</p>
          <p className="mt-1 text-sm text-zinc-400">
            The first run of the daily Meta Ads Monitor job will fill this in. Run it from GitHub &gt; Actions.
          </p>
        </Card>
        {extraSections}
      </>
    );
  }

  const snap = latest.payload;
  const updated = new Date(latest.created_at).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const ageHours = (Date.now() - new Date(latest.created_at).getTime()) / 36e5;

  return (
    <>
      <PageHeader title="Ads" subtitle={`Updated ${updated}. Worst first.`} />
      {notice}
      {ageHours > 3 ? (
        <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          This is more than 3 hours old, and it should refresh every hour. The job may have stopped: check GitHub &gt; Actions.
        </p>
      ) : null}
      <p className="mb-5 rounded-xl border border-white/10 bg-zinc-900/60 px-4 py-3 text-sm font-medium text-white">{snap.look_at_first}</p>
      {elsewhere.size ? <SectionTitle>Leads</SectionTitle> : null}
      <div className="space-y-4">
        {snap.clients.filter((c) => !elsewhere.has(c.name)).map((c) => (
          <ClientCard key={c.name} c={c} />
        ))}
      </div>
      {extraSections}
      {snap.warnings.length > 0 ? (
        <div className="mt-5 space-y-1">
          {snap.warnings.map((w, i) => (
            <p key={i} className="text-sm text-amber-300">
              ⚠ {w}
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}
