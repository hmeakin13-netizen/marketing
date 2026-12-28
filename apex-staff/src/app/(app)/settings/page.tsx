import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getConfig, getStored } from "@/lib/calendly";
import { getGhlConfig } from "@/lib/ghl";
import { headers } from "next/headers";
import { fmtDateTime } from "@/lib/staff/dates";
import type { ShiftRow, StaffRow } from "@/lib/staff/types";
import { connectCalendly, connectGhl, connectMetaCapi, reapplyShifts, saveShift, sendMetaCapiTest, syncCalendly, syncGhlNow } from "../../actions";
import { DEFAULT_DATASET_ID, getMetaCapiConfig } from "@/lib/metaCapi";
import { SubmitButton } from "@/components/staff/SubmitButton";
import { Badge, Card, Field, Notice, PageHeader, SectionTitle, inputCls } from "@/components/staff/ui";

export const metadata = { title: "Settings | Apex Team" };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function SettingsPage({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  const { supabase } = await requireRole("admin");
  const admin = createAdminClient();
  const config = await getConfig(admin);
  const ghlConfig = await getGhlConfig(admin);
  const metaConfig = await getMetaCapiConfig(admin);
  const h = headers();
  const siteHost = h.get("x-forwarded-host") ?? h.get("host");
  const hasSavedToken = Boolean((await getStored(admin))?.token);
  const [{ data: staffData }, { data: shiftData }] = await Promise.all([
    supabase.from("staff").select("*").eq("active", true).order("full_name"),
    supabase.from("closer_shifts").select("*"),
  ]);
  const closers = ((staffData ?? []) as StaffRow[]).filter((s) => s.role === "closer" || s.role === "manager" || s.role === "admin");
  const shifts = new Map(((shiftData ?? []) as ShiftRow[]).map((s) => [s.staff_id, s]));

  return (
    <>
      <PageHeader title="Settings" subtitle="Connect the booking calendar and set who takes calls when." />
      <Notice ok={searchParams.ok} error={searchParams.error} />

      <SectionTitle>GoHighLevel calendar</SectionTitle>
      <Card className="mb-8">
        {ghlConfig ? (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Badge tone={ghlConfig.last_error ? "bad" : "good"}>{ghlConfig.last_error ? "Error" : "Connected"}</Badge>
            <span className="text-sm text-zinc-600">
              {ghlConfig.last_sync_at ? `last sync ${fmtDateTime(ghlConfig.last_sync_at)} (${ghlConfig.last_sync_count ?? 0} bookings)` : "not synced yet"}
              {ghlConfig.last_error ? ` · ${ghlConfig.last_error}` : ""}
              {ghlConfig.last_push_error ? ` · last pipeline move failed: ${ghlConfig.last_push_error}` : ghlConfig.last_push_at ? ` · last pipeline move ${fmtDateTime(ghlConfig.last_push_at)}` : ""}
            </span>
            <form action={syncGhlNow} className="ml-auto">
              <SubmitButton pendingText="Syncing…">Sync now</SubmitButton>
            </form>
          </div>
        ) : (
          <div className="mb-4"><Badge tone="warn">Not connected</Badge></div>
        )}
        <p className="mb-4 text-sm text-zinc-600">
          Reads every booking on the <b className="text-zinc-800">Apex Sales Call</b> calendar: the lead, the time, who is closing it
          (the closer the round-robin gave it to), who set it, plus cancellations and reschedules. It refreshes itself whenever
          someone opens the portal (at most every 5 minutes), and instantly if you add the webhook below.
        </p>
        <details className="rounded-xl border border-zinc-200 p-3" open={!ghlConfig}>
          <summary className="cursor-pointer text-sm font-medium text-emerald-700">{ghlConfig ? "Change connection" : "Connect GoHighLevel"}</summary>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-zinc-600">
            <li>In GoHighLevel open the <b className="text-zinc-800">Apex leads</b> sub-account, then <b className="text-zinc-800">Settings → Private Integrations → Create new integration</b>.</li>
            <li>Name it &ldquo;Apex portal&rdquo; and tick these scopes: <b className="text-zinc-800">View Calendars, View Calendar Events, View Contacts, View Opportunities, Edit Opportunities</b>. The Opportunities ones let a logged outcome move the lead in the Marketing Pipeline.</li>
            <li>Copy the token and paste it below. It&apos;s stored on the server and never shown again.</li>
          </ol>
          <form action={connectGhl} className="mt-4 grid gap-3 sm:grid-cols-3">
            <Field label="Private integration token">
              <input name="token" type="password" autoComplete="off" className={inputCls} placeholder={ghlConfig ? "(saved — leave blank to keep)" : "pit-…"} />
            </Field>
            <Field label="Location id">
              <input name="location_id" required defaultValue={ghlConfig?.location_id ?? "f9Ds82Vhe1EWVVl65VOk"} className={inputCls} />
            </Field>
            <Field label="Calendar id (Apex Sales Call)">
              <input name="calendar_id" required defaultValue={ghlConfig?.calendar_id ?? "EuipPetkfukHLBILdiDe"} className={inputCls} />
            </Field>
            <div className="sm:col-span-3">
              <SubmitButton pendingText="Connecting…">{ghlConfig ? "Save" : "Connect"}</SubmitButton>
            </div>
          </form>
        </details>
        {ghlConfig ? (
          <details className="mt-3 rounded-xl border border-zinc-200 p-3">
            <summary className="cursor-pointer text-sm font-medium text-zinc-700">Optional: instant updates (webhook)</summary>
            <p className="mt-2 text-sm text-zinc-600">
              In GoHighLevel create a workflow with the <b className="text-zinc-800">Customer Booked Appointment</b> trigger (and a second with
              Appointment Status changed) and add a <b className="text-zinc-800">Webhook</b> action, POST to:
            </p>
            <input readOnly value={`https://${siteHost}/api/ghl/webhook?key=${ghlConfig.webhook_key}`} className={`${inputCls} mt-2 font-mono text-xs`} />
          </details>
        ) : null}
      </Card>

      <SectionTitle>Meta: send call outcomes back to the ads</SectionTitle>
      <Card className="mb-8">
        <p className="text-sm text-zinc-600">
          Every hour the portal tells Meta who <b className="text-zinc-800">picked up</b> Wisdom&apos;s setter call, who{" "}
          <b className="text-zinc-800">booked</b> a sales call, who <b className="text-zinc-800">showed</b> and who became a{" "}
          <b className="text-zinc-800">client</b>, so the ads find more people like them. Each event is sent once. Only scrambled
          (hashed) phone numbers and emails leave the portal.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {metaConfig ? (
            <>
              <Badge tone={metaConfig.last_error ? "bad" : "good"}>{metaConfig.last_error ? "Error" : "Connected"}</Badge>
              <span className="text-sm text-zinc-600">
                {metaConfig.last_run_at ? `last run ${fmtDateTime(metaConfig.last_run_at)} (${metaConfig.last_sent ?? 0} sent)` : "not run yet"}
                {metaConfig.last_error ? ` · ${metaConfig.last_error}` : ""}
              </span>
            </>
          ) : (
            <Badge tone="bad">Not connected</Badge>
          )}
        </div>
        <details className="mt-3 rounded-xl border border-zinc-200 p-3" open={!metaConfig}>
          <summary className="cursor-pointer text-sm font-medium text-emerald-700">{metaConfig ? "Change token" : "Connect Meta"}</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-zinc-600">
            <li>In Meta <b className="text-zinc-800">Events Manager</b> open the dataset <b className="text-zinc-800">Apoex Leads pixel</b> (882413908252680).</li>
            <li>Go to <b className="text-zinc-800">Settings → Conversions API → Generate access token</b> and copy it.</li>
            <li>Paste it below. It is checked with Meta before it is saved, and never shown again.</li>
          </ol>
          <form action={connectMetaCapi} className="mt-4 grid gap-3 sm:grid-cols-3">
            <Field label="Access token">
              <input name="token" type="password" autoComplete="off" className={inputCls} placeholder={metaConfig ? "(saved — leave blank to keep)" : "EAA…"} />
            </Field>
            <Field label="Dataset ID">
              <input name="dataset_id" required defaultValue={metaConfig?.dataset_id ?? DEFAULT_DATASET_ID} className={inputCls} />
            </Field>
            <div className="flex items-end">
              <SubmitButton pendingText="Checking…">{metaConfig ? "Save" : "Connect"}</SubmitButton>
            </div>
          </form>
        </details>
        {metaConfig ? (
          <details className="mt-3 rounded-xl border border-zinc-200 p-3">
            <summary className="cursor-pointer text-sm font-medium text-zinc-700">Send a test</summary>
            <p className="mt-2 text-sm text-zinc-600">
              In Events Manager open the dataset, then <b className="text-zinc-800">Test events</b>, and copy the test code (TEST…). The
              events due now go to that tab only: they don&apos;t count towards the ads and aren&apos;t marked as sent.
            </p>
            <form action={sendMetaCapiTest} className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field label="Test code">
                <input name="test_code" required className={inputCls} placeholder="TEST12345" />
              </Field>
              <SubmitButton pendingText="Sending…">Send test</SubmitButton>
            </form>
          </details>
        ) : null}
      </Card>

      <SectionTitle>Calendly (old — switched off once GoHighLevel is connected)</SectionTitle>
      <Card className="mb-8">
        {config ? (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Badge tone="good">Connected</Badge>
            <span className="text-sm text-zinc-600">
              since {fmtDateTime(config.connected_at)}
              {config.last_sync_at ? ` · last sync ${fmtDateTime(config.last_sync_at)} (${config.last_sync_count ?? 0} bookings)` : ""}
            </span>
            <form action={syncCalendly} className="ml-auto">
              <SubmitButton pendingText="Syncing…">Sync now</SubmitButton>
            </form>
          </div>
        ) : (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Badge tone="warn">Not connected</Badge>
            {hasSavedToken ? (
              <>
                <span className="text-sm text-zinc-600">A Calendly token is saved — one click to finish.</span>
                <form action={connectCalendly} className="ml-auto">
                  <SubmitButton pendingText="Connecting…">Connect Calendly</SubmitButton>
                </form>
              </>
            ) : null}
          </div>
        )}
        <p className="mb-4 text-sm text-zinc-600">
          Once connected, every booking and cancellation on your Calendly arrives here automatically, with the lead,
          the time, the source and the closer filled in. Requires a Calendly Standard plan or above.
        </p>
        <details className="rounded-xl border border-zinc-200 p-3" open={!config}>
          <summary className="cursor-pointer text-sm font-medium text-emerald-700">
            {config ? "Reconnect Calendly" : "Connect Calendly"}
          </summary>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-zinc-600">
            <li>
              In Calendly go to <b className="text-zinc-800">Integrations → API &amp; Webhooks</b> and click{" "}
              <b className="text-zinc-800">Generate new token</b>.
            </li>
            <li>Name it &ldquo;Apex portal&rdquo; and copy the token (it&apos;s only shown once).</li>
            <li>Paste it below. It&apos;s stored securely on the server and never shown again.</li>
          </ol>
          <form action={connectCalendly} className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field label="Calendly personal access token">
              <input name="token" type="password" required autoComplete="off" className={inputCls} placeholder="eyJraWQiOi…" />
            </Field>
            <SubmitButton pendingText="Connecting…">Connect</SubmitButton>
          </form>
        </details>
      </Card>

      <SectionTitle>Who takes calls when</SectionTitle>
      <p className="-mt-1 mb-3 text-sm text-zinc-600">
        If a booking has no closer assigned in GoHighLevel, the closer is picked from the time of the call (UK time). Set each
        closer&apos;s shift here.
      </p>
      <div className="space-y-3">
        {closers.length === 0 ? <p className="text-sm text-zinc-600">Add your closers on the Team page first.</p> : null}
        {closers.map((c) => {
          const s = shifts.get(c.id);
          return (
            <Card key={c.id}>
              <form action={saveShift} className="grid gap-3 sm:grid-cols-[1fr_8rem_8rem_auto] sm:items-end">
                <input type="hidden" name="staff_id" value={c.id} />
                <div>
                  <p className="font-semibold text-zinc-900">{c.full_name}</p>
                  <p className="text-xs capitalize text-zinc-600">{c.role}</p>
                </div>
                <Field label="From">
                  <input name="start_time" type="time" defaultValue={s?.start_time.slice(0, 5) ?? ""} className={inputCls} />
                </Field>
                <Field label="Until">
                  <input name="end_time" type="time" defaultValue={s?.end_time.slice(0, 5) ?? ""} className={inputCls} />
                </Field>
                <SubmitButton>Save</SubmitButton>
                <div className="flex flex-wrap gap-3 sm:col-span-4">
                  {DAYS.map((d, i) => (
                    <label key={d} className="flex items-center gap-1.5 text-sm text-zinc-700">
                      <input
                        type="checkbox"
                        name={`d${i + 1}`}
                        defaultChecked={s ? s.days.includes(i + 1) : i < 5}
                        className="accent-emerald-500"
                      />
                      {d}
                    </label>
                  ))}
                </div>
              </form>
              {s ? (
                <form action={saveShift} className="mt-2">
                  <input type="hidden" name="staff_id" value={c.id} />
                  <input type="hidden" name="clear" value="1" />
                  <button className="text-xs text-zinc-600 hover:text-zinc-900">Clear shift</button>
                </form>
              ) : null}
            </Card>
          );
        })}
      </div>
      {closers.length > 0 ? (
        <form action={reapplyShifts} className="mt-4 flex flex-wrap items-center gap-3">
          <SubmitButton pendingText="Re-applying…">Re-apply shifts to upcoming calls</SubmitButton>
          <span className="text-xs text-zinc-600">Re-picks the closer on every upcoming call that hasn&apos;t been worked yet.</span>
        </form>
      ) : null}
      <p className="mt-6 text-xs text-zinc-500">
        Tip: tag a setter&apos;s booking link with <code>?utm_content=kyle</code> and the booking is credited to them
        automatically. Add <code>utm_campaign</code> to track which ad it came from.
      </p>
    </>
  );
}
