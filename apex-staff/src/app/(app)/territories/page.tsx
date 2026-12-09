import { requireStaff } from "@/lib/staff/auth";
import { todayIso } from "@/lib/staff/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { normaliseTrade, type TerritoryArea } from "@/lib/staff/territories";
import { PageHeader } from "@/components/staff/ui";
import { TerritoriesBoard } from "@/components/staff/TerritoriesBoard";

export const metadata = { title: "Territories | Apex Team" };
export const dynamic = "force-dynamic";

export default async function TerritoriesPage() {
  const { supabase, me } = await requireStaff();
  const admin = me.role === "admin";
  const db = createAdminClient();

  const [{ data: areaRows }, { data: oldRows }, { data: retainers }, { data: profiles }] = await Promise.all([
    supabase.from("territory_areas").select("*").order("client_name"),
    supabase.from("territories").select("id, client_id, name, postcode, lat, lng, radius_km").eq("active", true),
    // Only the two columns that tie an old map circle to its client profile: no money leaves the server.
    db.from("retainer_clients").select("id, client_name"),
    db.from("ad_client_profiles").select("client_name, trade, status"),
  ]);

  const areas = ((areaRows ?? []) as TerritoryArea[]).map((a) => ({
    ...a,
    circles: (a.circles ?? []).map((c) => ({ ...c, lat: Number(c.lat), lng: Number(c.lng), radius_km: Number(c.radius_km) })),
  }));

  // Circles from the old postcode map stay on show, marked "not confirmed", until the client has a
  // proper territory here. Nobody's area is guessed: these are exactly what was typed in before.
  const profileOf = new Map((retainers ?? []).map((r) => [r.id as string, r.client_name as string | null]));
  const tradeOf = new Map((profiles ?? []).map((p) => [p.client_name as string, p.trade as string | null]));
  const confirmed = new Set(areas.flatMap((a) => [a.profile_client, a.client_name]).filter(Boolean).map((s) => String(s).toLowerCase()));
  const old: TerritoryArea[] = (oldRows ?? [])
    .filter((t) => {
      const profile = t.client_id ? profileOf.get(t.client_id) : null;
      return !confirmed.has(String(t.name).toLowerCase()) && !(profile && confirmed.has(profile.toLowerCase()));
    })
    .map((t) => {
      const profile = t.client_id ? profileOf.get(t.client_id) ?? null : null;
      return {
        id: `old-${t.id}`,
        client_name: profile ?? t.name,
        profile_client: profile,
        trade: normaliseTrade(profile ? tradeOf.get(profile) : null),
        status: "active" as const,
        reserved_until: null,
        legacy: true,
        circles: [{ label: t.postcode, lat: Number(t.lat), lng: Number(t.lng), radius_km: Number(t.radius_km) }],
        population: null,
        notes: null,
        unconfirmed: true,
      };
    });

  const clients = admin
    ? (profiles ?? [])
        .filter((p) => p.status !== "left" && normaliseTrade(p.trade) !== "other")
        .map((p) => ({ name: p.client_name as string, trade: normaliseTrade(p.trade) }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  return (
    <>
      <PageHeader
        title="Territories"
        subtitle="One firm per trade per area. Check an area on a call, see how many people live in it, and save it."
      />
      <TerritoriesBoard areas={[...areas, ...old]} clients={clients} canSave={admin || me.role === "closer" || me.role === "manager"} isAdmin={admin} today={todayIso()} />
    </>
  );
}
