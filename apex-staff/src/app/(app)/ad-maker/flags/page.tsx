import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadOpenAiFlags, type AiFlag } from "@/lib/staff/flags-ai";
import { Card, Notice, PageHeader, Stat, btnGhost, btnPrimary, inputCls } from "@/components/staff/ui";
import { markFlagHandled, markReasonHandled } from "./actions";

export const metadata = { title: "Flags | Apex Team" };

function when(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function FlagsPage({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  await requireRole("admin", "manager");
  const flags = await loadOpenAiFlags(createAdminClient());

  // Group by reason so one desk saying the same thing about three clients reads as one block.
  const groups = new Map<string, AiFlag[]>();
  for (const f of flags) {
    const key = f.reason ?? "Other";
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const old = flags.filter((f) => Date.now() - new Date(f.created_at).getTime() > 48 * 36e5).length;

  return (
    <>
      <PageHeader
        title="Flags"
        subtitle="Problems the AI desks have raised. Tick each one off once it is dealt with. Repeats close themselves, and anything untouched for 7 days closes as stale."
      />
      <Notice ok={searchParams.ok} error={searchParams.error} />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Open flags" value={String(flags.length)} tone={flags.length === 0 ? "good" : "default"} />
        <Stat label="Older than 48 hours" value={String(old)} tone={old > 0 ? "warn" : "good"} />
        <Stat label="Groups" value={String(groups.size)} />
      </div>

      {flags.length === 0 ? (
        <Card className="text-center">
          <p className="mt-2 font-semibold text-white">No open flags.</p>
          <p className="mt-1 text-sm text-zinc-400">When a desk spots a problem it lands here.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {Array.from(groups.entries()).map(([reason, items]) => (
            <Card key={reason}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-white">
                  {reason} <span className="font-normal text-zinc-500">({items.length})</span>
                </p>
                {items.length > 1 && reason !== "Other" ? (
                  <form action={markReasonHandled}>
                    <input type="hidden" name="reason" value={reason} />
                    <button className={btnGhost}>Tick off all {items.length}</button>
                  </form>
                ) : null}
              </div>
              <ul className="divide-y divide-white/5">
                {items.map((f) => (
                  <li key={f.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      {f.client_name ? <span className="font-medium text-zinc-300">{f.client_name}</span> : null}
                      <span>{when(f.created_at)}</span>
                    </div>
                    <p className="mt-1 text-sm text-zinc-200">{f.summary}</p>
                    <form action={markFlagHandled} className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input type="hidden" name="id" value={f.id} />
                      <input name="note" placeholder="Optional note for the desks" className={`${inputCls} sm:flex-1`} />
                      <button className={btnPrimary}>✓ Handled</button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
