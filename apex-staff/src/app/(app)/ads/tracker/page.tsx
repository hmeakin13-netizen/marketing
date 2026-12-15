import { requireRole } from "@/lib/staff/auth";
import { TRACKER_DAYS, loadTrackerChanges, loadTrackerClients, loadTrackerRows } from "@/lib/staff/adTracker";
import { AdTracker } from "@/components/staff/AdTracker";

export const metadata = { title: "Ad tracker | Apex Team" };

export default async function AdTrackerPage({ searchParams }: { searchParams: { client?: string; days?: string } }) {
  const { supabase } = await requireRole("admin", "manager");
  const clients = await loadTrackerClients(supabase);
  const client = clients.includes(searchParams.client ?? "") ? (searchParams.client as string) : clients[0] ?? "";
  const asked = Number(searchParams.days);
  const days = (TRACKER_DAYS as readonly number[]).includes(asked) ? asked : 7;

  if (!client) {
    return <div className="rounded-2xl bg-white p-8 text-zinc-700">No ad data yet. The Meta monitor fills this in every hour.</div>;
  }

  const [rows, changes] = await Promise.all([
    loadTrackerRows(supabase, client, days),
    loadTrackerChanges(supabase, client, days),
  ]);

  return <AdTracker key={`${client}-${days}`} clients={clients} client={client} days={days} rows={rows} changes={changes} />;
}
