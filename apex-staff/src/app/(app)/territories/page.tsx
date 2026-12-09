import { requireStaff } from "@/lib/staff/auth";
import { todayIso } from "@/lib/staff/dates";
import { loadTerritories } from "@/lib/staff/territoryData";
import { PageHeader } from "@/components/staff/ui";
import { TerritoriesBoard } from "@/components/staff/TerritoriesBoard";

export const metadata = { title: "Territory map | Apex Team" };
export const dynamic = "force-dynamic";

export default async function TerritoriesPage() {
  const { supabase, me } = await requireStaff();
  const { areas, clients } = await loadTerritories(supabase);
  return (
    <>
      <PageHeader title="Territory map" subtitle="One firm per trade per area. Check an area on a call, see how many people live in it, and reserve it." />
      <TerritoriesBoard areas={areas} clients={me.role === "admin" ? clients : []} isAdmin={me.role === "admin"} today={todayIso()} />
    </>
  );
}
