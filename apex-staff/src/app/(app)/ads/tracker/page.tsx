import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { KEEP_OFF, TRACKER_DAYS, loadClientCompare, loadDoIts, loadTrackerChanges, loadTrackerLifetime, loadTrackerClients, loadTrackerRows } from "@/lib/staff/adTracker";
import { AdTracker } from "@/components/staff/AdTracker";

export const metadata = { title: "Ad tracker | Apex Team" };

export default async function AdTrackerPage({ searchParams }: { searchParams: { client?: string; days?: string } }) {
  const { supabase, me } = await requireRole("admin", "manager");
  const clients = await loadTrackerClients(supabase);
  const chosen = clients.find((c) => c.name === searchParams.client) ?? clients[0];
  const client = chosen?.name ?? "";
  const asked = Number(searchParams.days);
  const days = (TRACKER_DAYS as readonly number[]).includes(asked) ? asked : 7;

  if (!client) {
    return <div className="rounded-2xl bg-white p-8 text-zinc-700">No ad data yet. The Meta monitor fills this in every hour.</div>;
  }

  const [rows, changes, doIts, lifetime, compare] = await Promise.all([
    loadTrackerRows(supabase, client, days),
    loadTrackerChanges(supabase, client, days),
    // Read with the server key: the order rows that carry each result are not readable by every role.
    loadDoIts(createAdminClient(), client),
    loadTrackerLifetime(supabase, client),
    loadClientCompare(supabase, clients.map((c) => c.name), days),
  ]);

  return (
    <AdTracker
      key={`${client}-${days}`}
      clients={clients.map((c) => c.name)}
      client={client}
      days={days}
      rows={rows}
      changes={changes}
      limits={{ targetCpl: chosen.targetCpl, maxCpl: chosen.maxCpl, dailyCap: chosen.dailyCap }}
      blocked={chosen.blocked}
      keepOff={KEEP_OFF}
      doIts={doIts}
      lifetime={lifetime}
      compare={compare}
      canDoIt={me.role === "admin"}
    />
  );
}
