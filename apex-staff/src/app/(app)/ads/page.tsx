import Link from "next/link";
import { requireRole } from "@/lib/staff/auth";
import { loadLatestAds } from "@/lib/staff/ads";
import { buildClientCards, loadOverview, type ClientCard, type Light } from "@/lib/staff/adsOverview";
import { fmtDateTime, todayIso } from "@/lib/staff/dates";
import { APPOINTMENT_STATUS, loadAppointmentClients, type AppointmentProgress, type ClientAppointment } from "@/lib/staff/appointments";
import { loadTrials, type TrialProgress } from "@/lib/staff/trials";
import { SubmitButton } from "@/components/staff/SubmitButton";
import { Badge, Card, Field, Notice, PageHeader, btnPrimary, inputCls } from "@/components/staff/ui";
import { addClientAppointment, setAppointmentStatus, setTrialQualified } from "./actions";

export const metadata = { title: "Ads | Apex Team" };

const gbp = (n: number | null | undefined, dp = 2) =>
  n == null ? "–" : `£${n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;

/** Free trial: Harry sets how many leads were real. Only those count towards the trial. */
function TrialControls({ t, canEdit }: { t: TrialProgress; canEdit: boolean }) {
  const step = (by: number, label: string) => (
    <form action={setTrialQualified}>
      <input type="hidden" name="client_name" value={t.client_name} />
      <input type="hidden" name="step" value={by} />
      <button aria-label={label} disabled={by < 0 && t.qualified === 0} className="h-9 w-9 rounded-full border border-zinc-300 text-lg font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-40">
        {by > 0 ? "+" : "−"}
      </button>
    </form>
  );
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-zinc-700">
      <span>{t.leads} lead{t.leads === 1 ? "" : "s"} from Meta, junk included. Real leads:</span>
      {canEdit ? (
        <>
          {step(-1, "One fewer real lead")}
          <span className="text-lg font-semibold tabular-nums text-zinc-900">{t.qualified}</span>
          {step(1, "One more real lead")}
        </>
      ) : (
        <span className="font-semibold text-zinc-900">{t.qualified} (Harry sets this)</span>
      )}
      {t.qualified > t.leads ? <span className="text-amber-700">More real leads than Meta has recorded: check one of them.</span> : null}
    </div>
  );
}

/** Appointment clients: the list of visits, how each went, and a form to add one. Folded away by default. */
function AppointmentList({ p, rows }: { p: AppointmentProgress; rows: ClientAppointment[] }) {
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-medium text-emerald-700 hover:text-emerald-800">Appointments ({rows.length}): log one or record how it went</summary>
      {rows.length ? (
        <ul className="mt-3 divide-y divide-zinc-200 border-t border-zinc-200">
          {rows.slice(0, 12).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className={r.status === "cancelled" ? "text-zinc-600 line-through" : "text-zinc-800"}>
                <span className="font-medium text-zinc-900">{fmtDateTime(r.visit_at)}</span>
                {r.homeowner ? ` · ${r.homeowner}` : ""}
                {r.job ? ` · ${r.job}` : ""}
                {r.outcome === "won" ? <span className="ml-2 font-medium text-emerald-700">Won{r.job_value ? ` ${gbp(Number(r.job_value), 0)}` : ""}</span> : null}
                {r.outcome === "lost" ? <span className="ml-2 text-zinc-600">Not won</span> : null}
              </span>
              <form action={setAppointmentStatus} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={r.id} />
                <select name="status" defaultValue={r.status} aria-label="How it went" className={`${inputCls} !w-auto !py-1`}>
                  {Object.entries(APPOINTMENT_STATUS).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
                <select name="outcome" defaultValue={r.outcome ?? ""} aria-label="Did they win the job" className={`${inputCls} !w-auto !py-1`}>
                  <option value="">Result not known</option>
                  <option value="won">Won the job</option>
                  <option value="lost">Not won</option>
                </select>
                <input name="job_value" inputMode="decimal" defaultValue={r.job_value ?? ""} placeholder="£ if won" aria-label="Job value" className={`${inputCls} !w-24 !py-1`} />
                <button className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100">Save</button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-zinc-600">No appointments logged yet.</p>
      )}

      <details className="mt-4">
        <summary className="inline-block cursor-pointer rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100">+ Add an appointment</summary>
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
    </details>
  );
}

const LIGHT: Record<Light, string> = { red: "bg-rose-500", amber: "bg-amber-400", green: "bg-emerald-400", grey: "bg-zinc-400" };
const CHIP: Record<Light, "bad" | "warn" | "good" | "default"> = { red: "bad", amber: "warn", green: "good", grey: "default" };
const TONE = { bad: "text-rose-700", warn: "text-amber-700", good: "text-emerald-700" } as const;

/** Every client gets the same card: a light, a plain chip and four numbers. No progress lines, no decimals. */
function OverviewCard({ card, children }: { card: ClientCard; children?: React.ReactNode }) {
  return (
    <Card className={card.light === "red" ? "border-rose-300" : card.light === "amber" ? "border-amber-300" : ""}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-3 w-3 rounded-full ${LIGHT[card.light]}`} />
          <h2 className="text-lg font-semibold text-zinc-900">{card.name}{card.kind === "own" ? " (own ads)" : ""}</h2>
        </div>
        <Badge tone={CHIP[card.light]}>{card.chip}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {card.tiles.map((t) => (
          <div key={t.label}>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">{t.label}</dt>
            <dd className={`mt-1 text-2xl font-semibold tabular-nums ${t.tone ? TONE[t.tone] : "text-zinc-900"}`}>{t.value}</dd>
          </div>
        ))}
      </dl>
      {card.advice ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-zinc-50 px-3 py-2">
          <p className="text-sm text-zinc-900">{card.advice}</p>
          {card.kind === "leads" || card.kind === "own" ? (
            <Link href={`/ads/tracker?client=${encodeURIComponent(card.name)}`} className={`${btnPrimary} whitespace-nowrap`}>See which ad to change</Link>
          ) : null}
        </div>
      ) : null}
      {children}
      {card.checks.length ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-zinc-600 hover:text-zinc-900">{card.checks.length} thing{card.checks.length === 1 ? "" : "s"} to check</summary>
          <ul className="mt-2 space-y-1 text-zinc-700">
            {card.checks.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  );
}

export default async function AdsPage({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  const { supabase, me } = await requireRole("admin", "manager");
  const [latest, trials, appts, overview] = await Promise.all([loadLatestAds(supabase), loadTrials(supabase), loadAppointmentClients(supabase), loadOverview(supabase)]);
  const cards = buildClientCards({ snapshot: latest?.payload.clients ?? [], overview, trials, appointments: appts.progress, today: todayIso() });
  const behind = cards.filter((c) => c.behind).length;
  const notLive = cards.filter((c) => c.kind === "not_live").length;
  const onTrack = cards.length - behind - notLive;
  const ageHours = latest ? (Date.now() - new Date(latest.created_at).getTime()) / 36e5 : null;
  const updated = latest ? new Date(latest.created_at).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" }) : null;
  const trialOf = new Map(trials.map((t) => [t.client_name, t]));
  const apptOf = new Map(appts.progress.map((a) => [a.client_name, a]));

  return (
    <>
      <PageHeader title="Ads" subtitle={updated ? `Updated ${updated}. Behind clients first.` : "Client ad accounts."} />
      <Notice ok={searchParams.ok} error={searchParams.error} />
      {ageHours != null && ageHours > 3 ? (
        <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">These numbers are more than 3 hours old. The hourly job may have stopped.</p>
      ) : null}
      <p className="mb-5 text-lg font-semibold text-zinc-900">
        <span className={behind ? "text-rose-700" : "text-emerald-700"}>{behind} behind</span>
        <span className="text-zinc-600"> · </span>
        <span className="text-emerald-700">{onTrack} on track</span>
        {notLive ? <span className="text-zinc-600"> · {notLive} not live yet</span> : null}
      </p>
      <div className="space-y-4">
        {cards.map((card) => {
          const trial = trialOf.get(card.name);
          const appt = apptOf.get(card.name);
          return (
            <OverviewCard key={card.name} card={card}>
              {trial ? <TrialControls t={trial} canEdit={me.role === "admin"} /> : null}
              {appt ? <AppointmentList p={appt} rows={appts.rows.filter((r) => r.client_name === card.name)} /> : null}
            </OverviewCard>
          );
        })}
      </div>
      {(latest?.payload.warnings ?? []).length > 0 ? (
        <div className="mt-5 space-y-1">
          {latest!.payload.warnings.map((w, i) => (
            <p key={i} className="text-sm text-amber-700">{w}</p>
          ))}
        </div>
      ) : null}
      <p className="mt-6 text-xs text-zinc-600">A lead is a Meta lead form sent in. 7 days means the seven full days ending yesterday, the same on every page.</p>
    </>
  );
}
