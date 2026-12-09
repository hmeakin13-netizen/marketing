import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { normaliseTrade, type TerritoryArea, type TradeKey } from "./territories";

/**
 * Every territory on the map: the saved ones, plus circles from the old postcode map marked
 * "not confirmed" until that client has a proper territory. Nobody's area is guessed: the old
 * circles are exactly what was typed in before.
 */
export async function loadTerritories(supabase: SupabaseClient): Promise<{ areas: TerritoryArea[]; clients: { name: string; trade: TradeKey }[] }> {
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
    polygons: a.polygons ?? [],
  }));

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
        polygons: [],
        population: null,
        notes: null,
        unconfirmed: true,
      };
    });

  const clients = (profiles ?? [])
    .filter((p) => p.status !== "left" && normaliseTrade(p.trade) !== "other")
    .map((p) => ({ name: p.client_name as string, trade: normaliseTrade(p.trade) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { areas: [...areas, ...old], clients };
}
