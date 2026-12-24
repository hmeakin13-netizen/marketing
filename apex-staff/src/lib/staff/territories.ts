import { distanceKm } from "./geo";

export const MIN_POPULATION = 250_000;

export const TRADES = [
  { key: "tree_surgery", label: "Tree surgery" },
  { key: "roofing", label: "Roofing" },
  { key: "landscaping", label: "Landscaping" },
  { key: "fencing", label: "Fencing" },
  { key: "windows_doors", label: "Windows & doors" },
  { key: "driveways_patios", label: "Driveways & patios" },
  { key: "other", label: "Other" },
] as const;
export type TradeKey = (typeof TRADES)[number]["key"];
export const tradeLabel = (k: string) => TRADES.find((t) => t.key === k)?.label ?? k;

/**
 * Trades that count as the same patch on the map: a driveway firm and a landscaper both sell patios, so one
 * blocks the other both ways (Harry, 17 Dec 2026). Fencing used to be filed under landscaping on this map, so the
 * two still block each other. Every other trade only clashes with itself.
 */
export const CLASH_GROUPS: TradeKey[][] = [["landscaping", "driveways_patios"], ["landscaping", "fencing"]];
export function tradesClash(a: string, b: string): boolean {
  return a === b || CLASH_GROUPS.some((g) => g.includes(a as TradeKey) && g.includes(b as TradeKey));
}

/** Client profiles hold the trade as free text ("Landscaper (driveways, patios)"); the map needs one key. */
export function normaliseTrade(text: string | null | undefined): TradeKey {
  const t = (text ?? "").toLowerCase();
  if (/roof/.test(t)) return "roofing";
  if (/tree|arbor|arb\b|hedge|stump/.test(t)) return "tree_surgery";
  // Whole words only for "door": "outdoor living" and "indoor" are not door firms.
  if (/window|\bdoors?\b|glaz|conservator|bi-?fold/.test(t)) return "windows_doors";
  // A landscaper who also lays patios stays a landscaper; a firm that only does drives and patios is its own trade.
  if (/landscap|garden|groundwork|turf/.test(t)) return "landscaping";
  if (/drive|patio|paving|resin|tarmac|block pav/.test(t)) return "driveways_patios";
  if (/fenc/.test(t)) return "fencing";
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

/** A hand-drawn shape: corner points as [lng, lat], not closed (the last point joins the first). */
export interface Poly {
  label: string;
  points: [number, number][];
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
  polygons: Poly[];
  population: number | null;
  notes: string | null;
  /** True for a circle carried over from the old postcode map that nobody has confirmed yet. */
  unconfirmed?: boolean;
}

/** A reservation with a date in the past no longer holds the area. */
export const isLapsed = (a: Pick<TerritoryArea, "status" | "reserved_until">, today: string) =>
  a.status === "reserved" && !!a.reserved_until && a.reserved_until < today;

type Ring = [number, number][];
export interface Shapes {
  circles: Circle[];
  polygons?: Poly[];
}

function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentsCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const side = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function ringsOverlap(a: Ring, b: Ring): boolean {
  if (a.some(([x, y]) => inRing(x, y, b)) || b.some(([x, y]) => inRing(x, y, a))) return true;
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) if (segmentsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
  return false;
}

/** Do two territories cut into each other? Circles against circles are exact; anything hand-drawn is compared outline to outline. */
export function shapesOverlap(a: Shapes, b: Shapes): boolean {
  for (const x of a.circles) for (const y of b.circles) if (distanceKm(x.lat, x.lng, y.lat, y.lng) < Number(x.radius_km) + Number(y.radius_km)) return true;
  if (!(a.polygons?.length || b.polygons?.length)) return false;
  const rings = (s: Shapes) => [
    ...s.circles.map((c) => ({ round: true, ring: circleRing(c.lat, c.lng, Number(c.radius_km), 64).slice(0, -1) })),
    ...(s.polygons ?? []).filter((p) => p.points.length >= 3).map((p) => ({ round: false, ring: p.points })),
  ];
  const rb = rings(b);
  for (const x of rings(a)) for (const y of rb) if (!(x.round && y.round) && ringsOverlap(x.ring, y.ring)) return true;
  return false;
}

export interface Clash {
  area: TerritoryArea;
}

/**
 * Every saved area these shapes cut into. One firm per trade per area: only the same trade
 * clashes, plus trades in the same clash group (pass trade null to check against every trade). Lapsed reservations
 * do not count.
 */
export function findClashes(shapes: Shapes, trade: TradeKey | null, areas: TerritoryArea[], today: string, ignoreId?: string | null): Clash[] {
  const rank: Record<AreaStatus, number> = { active: 0, reserved: 1, proposed: 2 };
  return areas
    .filter((area) => area.id !== ignoreId && !isLapsed(area, today) && (!trade || tradesClash(area.trade, trade)) && shapesOverlap(shapes, area))
    .map((area) => ({ area }))
    .sort((x, y) => rank[x.area.status] - rank[y.area.status]);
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

/** People inside each circle and each hand-drawn shape, and inside the whole set with nobody counted twice where they overlap. */
export function populationOf(index: PopulationIndex, circles: Circle[], polygons: Poly[] = []): { each: number[]; eachPoly: number[]; total: number } {
  const each = circles.map(() => 0);
  const eachPoly = polygons.map(() => 0);
  const seen = new Set<number>();
  let total = 0;
  const count = (i: number, bump: () => void) => {
    bump();
    if (!seen.has(i)) {
      seen.add(i);
      total += index.pop[i];
    }
  };
  circles.forEach((c, k) => {
    const r = Number(c.radius_km);
    const dLat = (r / 6371) * (180 / Math.PI);
    const from = lowerBound(index.lat, c.lat - dLat);
    const to = lowerBound(index.lat, c.lat + dLat);
    const dLng = dLat / Math.max(0.05, Math.cos((c.lat * Math.PI) / 180));
    for (let i = from; i < to; i++) {
      if (Math.abs(index.lng[i] - c.lng) > dLng) continue;
      if (distanceKm(c.lat, c.lng, index.lat[i], index.lng[i]) > r) continue;
      count(i, () => (each[k] += index.pop[i]));
    }
  });
  polygons.forEach((p, k) => {
    if (p.points.length < 3) return;
    const lats = p.points.map((q) => q[1]);
    const lngs = p.points.map((q) => q[0]);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const to = lowerBound(index.lat, Math.max(...lats));
    for (let i = lowerBound(index.lat, Math.min(...lats)); i < to; i++) {
      if (index.lng[i] < minLng || index.lng[i] > maxLng) continue;
      if (inRing(index.lng[i], index.lat[i], p.points)) count(i, () => (eachPoly[k] += index.pop[i]));
    }
  });
  return { each, eachPoly, total };
}

export const people = (n: number | null | undefined) => (n == null ? "…" : Math.round(n).toLocaleString("en-GB"));
