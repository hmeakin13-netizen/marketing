"use server";

import { revalidatePath } from "next/cache";
import { requireRole, requireStaff } from "@/lib/staff/auth";
import { todayIso } from "@/lib/staff/dates";
import { loadTerritories } from "@/lib/staff/territoryData";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATUSES, TRADES, findClashes, type Circle, type Poly, type TradeKey } from "@/lib/staff/territories";

/** How long a setter or closer can hold an area for a prospect. Harry can reserve for as long as he likes. */
const STAFF_RESERVE_DAYS = 14;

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
  polygons?: Poly[];
  population?: number | null;
}

type Result = { ok: true; message: string } | { ok: false; message: string };

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Save a territory. Harry can save anything. Setters, closers and managers can add a new area as
 * proposed or reserved (for up to two weeks), and never one that cuts into an area already taken
 * in the same trade.
 */
export async function saveTerritory(input: SaveTerritoryInput): Promise<Result> {
  const { supabase, me } = await requireStaff();
  const admin = me.role === "admin";

  const name = String(input.client_name ?? "").trim();
  if (!name) return { ok: false, message: "Add the firm's name." };
  if (!TRADES.some((t) => t.key === input.trade)) return { ok: false, message: "Pick a trade." };
  if (!STATUSES.some((s) => s.key === input.status)) return { ok: false, message: "Pick a status." };
  if (!admin && (input.id || input.status === "active")) return { ok: false, message: "Only Harry can take or change an area. You can reserve it or save it as proposed." };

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
  const polygons: Poly[] = [];
  for (const p of Array.isArray(input.polygons) ? input.polygons : []) {
    const points = (Array.isArray(p.points) ? p.points : []).map((q) => [Math.round(Number(q[0]) * 1e5) / 1e5, Math.round(Number(q[1]) * 1e5) / 1e5] as [number, number]);
    if (points.length < 3 || points.length > 200) return { ok: false, message: "A drawn shape needs between 3 and 200 points." };
    if (points.some(([lng, lat]) => !(lat > 49 && lat < 61.5 && lng > -9 && lng < 2.5))) return { ok: false, message: "A drawn shape is outside the UK." };
    const pop = Number(p.population);
    polygons.push({ label: String(p.label ?? "").trim().slice(0, 80) || "Shape", points, population: Number.isFinite(pop) && pop >= 0 ? Math.round(pop) : null });
  }
  if (circles.length + polygons.length === 0) return { ok: false, message: "Drop a circle or draw a shape first." };
  if (circles.length > 12 || polygons.length > 6) return { ok: false, message: "That is too many circles or shapes for one territory." };

  const today = todayIso();
  if (!admin) {
    const { areas } = await loadTerritories(supabase);
    const taken = findClashes({ circles, polygons }, input.trade as TradeKey, areas, today).filter((c) => c.area.status === "active");
    if (taken.length) return { ok: false, message: `That overlaps ${taken[0].area.client_name}'s area, which is taken. Only Harry can overrule.` };
  }

  const reservedUntil = input.status === "reserved" && isDate(input.reserved_until) ? input.reserved_until : null;
  if (input.status === "reserved" && !reservedUntil) return { ok: false, message: "Add the date the reservation runs until." };
  if (!admin && reservedUntil) {
    const limit = new Date(`${today}T12:00:00Z`);
    limit.setUTCDate(limit.getUTCDate() + STAFF_RESERVE_DAYS);
    if (reservedUntil > limit.toISOString().slice(0, 10)) return { ok: false, message: `You can reserve an area for up to ${STAFF_RESERVE_DAYS} days. Ask Harry for longer.` };
  }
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
    polygons,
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
