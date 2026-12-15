import { requireRole } from "@/lib/staff/auth";
import { TRACKER_DAYS, loadTrackerChanges, loadTrackerClients, loadTrackerRows } from "@/lib/staff/adTracker";
import { AdTracker } from "@/components/staff/AdTracker";

export const metadata = { title: "Ad tracker | Apex Team" };

export default async function AdTrackerPage({ searchParams }: { searchParams: { client?: string; days?: string } }) {
  const { supabase } = await requireRole("admin", "manager");
  const clients = await loadTrackerClients(supabase);
  const chosen = clients.find((c) => c.name === searchParams.client) ?? clients[0];
  const client = chosen?.name ?? "";
  const asked = Number(searchParams.days);
  const days = (TRACKER_DAYS as readonly number[]).includes(asked) ? asked : 7;

  if (!client) {
    return <div className="rounded-2xl bg-white p-8 text-zinc-700">No ad data yet. The Meta monitor fills this in every hour.</div>;
  }

  const [rows, changes] = await Promise.all([
    loadTrackerRows(supabase, client, days),
    loadTrackerChanges(supabase, client, days),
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
    />
  );
}
