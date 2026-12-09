"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATUSES, TRADES, type Circle } from "@/lib/staff/territories";

export interface SaveTerritoryInput {
  id?: string | null;
  client_name: string;
  profile_client?: string | null;
  trade: string;
  status: string;
  reserved_until?: string | null;
  legacy?: boolean;
  notes?: string | null;
  circles: Circle[];
  population?: number | null;
}

type Result = { ok: true; message: string } | { ok: false; message: string };

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Save a territory: Harry can save anything; closers and managers can only add a new "proposed"
 * area (so a call's area can be pencilled in), never change or take one.
 */
export async function saveTerritory(input: SaveTerritoryInput): Promise<Result> {
  const { me } = await requireRole("admin", "closer", "manager");
  const admin = me.role === "admin";

  const name = String(input.client_name ?? "").trim();
  if (!name) return { ok: false, message: "Add the firm's name." };
  if (!TRADES.some((t) => t.key === input.trade)) return { ok: false, message: "Pick a trade." };
  if (!STATUSES.some((s) => s.key === input.status)) return { ok: false, message: "Pick a status." };
  if (!admin && (input.id || input.status !== "proposed")) return { ok: false, message: "Only Harry can take, reserve or change an area. You can save it as proposed." };

  const circles: Circle[] = [];
  for (const c of Array.isArray(input.circles) ? input.circles : []) {
    const lat = Number(c.lat);
    const lng = Number(c.lng);
    const radius = Math.round(Number(c.radius_km) * 10) / 10;
    if (!(lat > 49 && lat < 61.5 && lng > -9 && lng < 2.5)) return { ok: false, message: "A circle is outside the UK." };
    if (!(radius >= 0.5 && radius <= 100)) return { ok: false, message: "A radius has to be between 0.5 and 100 km." };
    const pop = Number(c.population);
    circles.push({
      label: String(c.label ?? "").trim().slice(0, 80) || "Circle",
      lat: Math.round(lat * 1e5) / 1e5,
      lng: Math.round(lng * 1e5) / 1e5,
      radius_km: radius,
      population: Number.isFinite(pop) && pop >= 0 ? Math.round(pop) : null,
    });
  }
  if (circles.length === 0) return { ok: false, message: "Drop at least one circle first." };
  if (circles.length > 12) return { ok: false, message: "Twelve circles is the most one territory can have." };

  const reservedUntil = input.status === "reserved" && isDate(input.reserved_until) ? input.reserved_until : null;
  if (input.status === "reserved" && !reservedUntil) return { ok: false, message: "Add the date the reservation runs until." };
  const total = Number(input.population);

  const row = {
    client_name: name.slice(0, 120),
    profile_client: admin ? String(input.profile_client ?? "").trim() || null : null,
    trade: input.trade,
    status: input.status,
    reserved_until: reservedUntil,
    legacy: admin ? !!input.legacy : false,
    notes: String(input.notes ?? "").trim().slice(0, 500) || null,
    circles,
    population: Number.isFinite(total) && total >= 0 ? Math.round(total) : null,
    updated_at: new Date().toISOString(),
  };

  const db = createAdminClient();
  const { error } = input.id
    ? await db.from("territory_areas").update(row).eq("id", input.id)
    : await db.from("territory_areas").insert({ ...row, created_by: me.id });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/territories");
  return { ok: true, message: `${name} saved.` };
}

export async function deleteTerritory(id: string): Promise<Result> {
  await requireRole("admin");
  const { error } = await createAdminClient().from("territory_areas").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/territories");
  return { ok: true, message: "Territory removed." };
}
