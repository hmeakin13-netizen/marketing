import { distanceKm } from "./geo";

export const MIN_POPULATION = 250_000;

export const TRADES = [
  { key: "tree_surgery", label: "Tree surgery" },
  { key: "roofing", label: "Roofing" },
  { key: "landscaping", label: "Landscaping" },
  { key: "other", label: "Other" },
] as const;
export type TradeKey = (typeof TRADES)[number]["key"];
export const tradeLabel = (k: string) => TRADES.find((t) => t.key === k)?.label ?? k;

/** Client profiles hold the trade as free text ("Landscaper (driveways, patios)"); the map needs one of four. */
export function normaliseTrade(text: string | null | undefined): TradeKey {
  const t = (text ?? "").toLowerCase();
  if (/roof/.test(t)) return "roofing";
  if (/tree|arbor|arb\b|hedge|stump/.test(t)) return "tree_surgery";
  if (/landscap|garden|drive|patio|paving|groundwork|fenc|turf/.test(t)) return "landscaping";
  return "other";
}

export const STATUSES = [
  { key: "active", label: "Taken" },
  { key: "reserved", label: "Reserved" },
  { key: "proposed", label: "Proposed" },
] as const;
export type AreaStatus = (typeof STATUSES)[number]["key"];

/** Taken = grey, reserved = amber, proposed = orange. */
export const STATUS_COLOUR: Record<AreaStatus, string> = { active: "#6b7280", reserved: "#f59e0b", proposed: "#ea580c" };

export interface Circle {
  label: string;
  lat: number;
  lng: number;
  radius_km: number;
  population?: number | null;
}

export interface TerritoryArea {
  id: string;
  client_name: string;
  profile_client: string | null;
  trade: TradeKey;
  status: AreaStatus;
  reserved_until: string | null;
  legacy: boolean;
  circles: Circle[];
  population: number | null;
  notes: string | null;
  /** True for a circle carried over from the old postcode map that nobody has confirmed yet. */
  unconfirmed?: boolean;
}

/** A reservation with a date in the past no longer holds the area. */
export const isLapsed = (a: Pick<TerritoryArea, "status" | "reserved_until">, today: string) =>
  a.status === "reserved" && !!a.reserved_until && a.reserved_until < today;

export const circlesOverlap = (a: Circle, b: Circle) => distanceKm(a.lat, a.lng, b.lat, b.lng) < Number(a.radius_km) + Number(b.radius_km);

export interface Clash {
  area: TerritoryArea;
  /** How far the two closest circles cut into each other, in km. */
  overlapKm: number;
}

/**
 * Every saved area these circles cut into. One firm per trade per area: only the same trade
 * clashes (pass trade null to check against every trade). Lapsed reservations do not count.
 */
export function findClashes(circles: Circle[], trade: TradeKey | null, areas: TerritoryArea[], today: string, ignoreId?: string | null): Clash[] {
  const out: Clash[] = [];
  for (const area of areas) {
    if (area.id === ignoreId || isLapsed(area, today)) continue;
    if (trade && area.trade !== trade) continue;
    let worst = 0;
    for (const a of circles)
      for (const b of area.circles) {
        const cut = Number(a.radius_km) + Number(b.radius_km) - distanceKm(a.lat, a.lng, b.lat, b.lng);
        if (cut > worst) worst = cut;
      }
    if (worst > 0) out.push({ area, overlapKm: worst });
  }
  const rank: Record<AreaStatus, number> = { active: 0, reserved: 1, proposed: 2 };
  return out.sort((x, y) => rank[x.area.status] - rank[y.area.status] || y.overlapKm - x.overlapKm);
}

/** A circle of `km` radius as a polygon ring (lng, lat pairs). */
export function circleRing(lat: number, lng: number, km: number, steps = 96): [number, number][] {
  const pts: [number, number][] = [];
  const d = km / 6371;
  const la = (lat * Math.PI) / 180;
  const lo = (lng * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const b = (i / steps) * 2 * Math.PI;
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    pts.push([(lo2 * 180) / Math.PI, (la2 * 180) / Math.PI]);
  }
  return pts;
}

/** The point on a circle's edge due east of its centre: where the drag handle sits. */
export function edgePoint(c: Circle): [number, number] {
  return circleRing(c.lat, c.lng, Number(c.radius_km), 4)[1];
}

// ---------------------------------------------------------------- population

/**
 * Census small areas as points: each is the population-weighted centre of a neighbourhood of roughly
 * 1,500 people, with its resident count. People inside a circle = the sum of the points inside it.
 */
export interface PopulationIndex {
  meta: { built: string; sources: { nation: string; dataset: string; areas: number; population: number }[] };
  n: number;
  lat: Float64Array; // sorted ascending
  lng: Float64Array;
  pop: Int32Array;
}

export interface PopulationFile {
  meta: PopulationIndex["meta"];
  scale: number;
  lat: number[]; // delta-encoded, sorted
  lng: number[];
  pop: number[];
}

export function decodePopulation(file: PopulationFile): PopulationIndex {
  const n = file.pop.length;
  const lat = new Float64Array(n);
  const lng = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += file.lat[i];
    lat[i] = acc / file.scale;
    lng[i] = file.lng[i] / file.scale;
  }
  return { meta: file.meta, n, lat, lng, pop: Int32Array.from(file.pop) };
}

function lowerBound(a: Float64Array, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** People inside each circle, and inside the whole set with nobody counted twice where circles overlap. */
export function populationOf(index: PopulationIndex, circles: Circle[]): { each: number[]; total: number } {
  const each = circles.map(() => 0);
  const seen = new Set<number>();
  let total = 0;
  circles.forEach((c, k) => {
    const r = Number(c.radius_km);
    const dLat = (r / 6371) * (180 / Math.PI);
    const from = lowerBound(index.lat, c.lat - dLat);
    const to = lowerBound(index.lat, c.lat + dLat);
    const dLng = dLat / Math.max(0.05, Math.cos((c.lat * Math.PI) / 180));
    for (let i = from; i < to; i++) {
      if (Math.abs(index.lng[i] - c.lng) > dLng) continue;
      if (distanceKm(c.lat, c.lng, index.lat[i], index.lng[i]) > r) continue;
      each[k] += index.pop[i];
      if (!seen.has(i)) {
        seen.add(i);
        total += index.pop[i];
      }
    }
  });
  return { each, total };
}

export const people = (n: number | null | undefined) => (n == null ? "…" : Math.round(n).toLocaleString("en-GB"));
