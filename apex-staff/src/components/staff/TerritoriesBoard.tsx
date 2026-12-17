"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Map as MapLibreMap, Marker, GeoJSONSource, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { distanceKm, geocodePostcode } from "@/lib/staff/geo";
import {
  MIN_POPULATION,
  STATUSES,
  STATUS_COLOUR,
  TRADES,
  circleRing,
  decodePopulation,
  edgePoint,
  findClashes,
  tradesClash,
  isLapsed,
  people,
  populationOf,
  tradeLabel,
  type AreaStatus,
  type Circle,
  type Poly,
  type PopulationIndex,
  type TerritoryArea,
  type TradeKey,
} from "@/lib/staff/territories";
import { deleteTerritory, saveTerritory } from "@/app/(app)/territories/actions";
import { Badge, Card, Field, SectionTitle, btnGhost, btnPrimary, inputCls } from "./ui";

interface DraftCircle extends Circle {
  uid: string;
}
interface DraftPoly extends Poly {
  uid: string;
}
interface Place {
  label: string;
  detail: string;
  lat: number;
  lng: number;
}
interface FormState {
  id: string | null;
  client_name: string;
  profile_client: string;
  trade: TradeKey | "";
  status: AreaStatus;
  reserved_until: string;
  legacy: boolean;
  notes: string;
}

const OSM_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "&copy; OpenStreetMap contributors", maxzoom: 18 },
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};
const DRAFT_OK = "#2563eb";
const DRAFT_CLASH = "#dc2626";
const DEFAULT_RADIUS = 10;
const STAFF_RESERVE_DAYS = 14;
const uid = () => Math.random().toString(36).slice(2, 10);
const clampRadius = (km: number) => Math.min(100, Math.max(0.5, Math.round(km * 10) / 10));
const looksLikePostcode = (s: string) => /^[a-z]{1,2}\d[a-z\d]?(\s*\d[a-z]{0,2})?$/i.test(s.trim());
const plusDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** A town, village or postcode, from the free postcodes.io service (Ordnance Survey and ONS open data). */
async function findPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  if (!q) return [];
  if (looksLikePostcode(q)) {
    const g = await geocodePostcode(q);
    if (g) return [{ label: g.postcode, detail: "Postcode", lat: g.lat, lng: g.lng }];
  }
  try {
    const res = await fetch(`https://api.postcodes.io/places?q=${encodeURIComponent(q)}&limit=8`);
    if (res.ok) {
      const rank = (t: string) => ["City", "Town", "Suburban Area", "Village", "Hamlet"].indexOf(t);
      const rows = ((await res.json()).result ?? []) as Record<string, string | number | null>[];
      const places = rows
        .filter((r) => typeof r.latitude === "number" && typeof r.longitude === "number")
        .sort((a, b) => (rank(String(a.local_type)) + 99) % 99 - ((rank(String(b.local_type)) + 99) % 99))
        .map((r) => ({
          label: String(r.name_1),
          detail: [r.local_type, r.county_unitary ?? r.district_borough, r.region ?? r.country].filter(Boolean).join(", "),
          lat: Number(r.latitude),
          lng: Number(r.longitude),
        }));
      if (places.length) return places;
    }
  } catch {
    /* fall through to the postcode lookup */
  }
  const g = await geocodePostcode(q);
  return g ? [{ label: g.postcode, detail: "Postcode", lat: g.lat, lng: g.lng }] : [];
}

export function TerritoriesBoard({
  areas,
  clients,
  isAdmin,
  today,
}: {
  areas: TerritoryArea[];
  clients: { name: string; trade: TradeKey }[];
  isAdmin: boolean;
  today: string;
}) {
  const router = useRouter();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const ml = useRef<typeof import("maplibre-gl") | null>(null);
  const markers = useRef(new Map<string, { centre: Marker; handle: Marker }>());
  const dragging = useRef<string | null>(null);
  const [mapFailed, setMapFailed] = useState("");
  const [ready, setReady] = useState(0); // bumps each time the base map style (re)loads

  const emptyForm = useCallback(
    (trade: TradeKey | ""): FormState => ({
      id: null,
      client_name: "",
      profile_client: "",
      trade,
      // On a call the useful thing is to hold the area for the prospect; Harry mostly records real clients.
      status: isAdmin ? "proposed" : "reserved",
      reserved_until: isAdmin ? "" : plusDays(today, 7),
      legacy: false,
      notes: "",
    }),
    [isAdmin, today]
  );

  const [filter, setFilter] = useState<TradeKey | "all">("roofing");
  const [index, setIndex] = useState<PopulationIndex | null>(null);
  const [indexError, setIndexError] = useState(false);
  const [draft, setDraft] = useState<DraftCircle[]>([]);
  const draftRef = useRef<DraftCircle[]>([]);
  draftRef.current = draft;
  const [polys, setPolys] = useState<DraftPoly[]>([]);
  // The shape being drawn: tap the map to add corners. null = not drawing.
  const [sketch, setSketch] = useState<[number, number][] | null>(null);
  const sketching = useRef(false);
  sketching.current = sketch !== null;
  const [form, setForm] = useState<FormState>(() => emptyForm("roofing"));
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // ---- population data: one file of census points, fetched once and added up in the browser
  useEffect(() => {
    let dead = false;
    fetch("/data/uk-population.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((file) => !dead && setIndex(decodePopulation(file)))
      .catch(() => !dead && setIndexError(true));
    return () => {
      dead = true;
    };
  }, []);

  // A trade's tab also shows the areas of trades it clashes with (landscaping and driveways & patios).
  const shown = useMemo(() => areas.filter((a) => filter === "all" || tradesClash(a.trade, filter)), [areas, filter]);
  const counted = useMemo(() => {
    const m = new Map<string, ReturnType<typeof populationOf>>();
    if (index) for (const a of areas) m.set(a.id, populationOf(index, a.circles, a.polygons));
    return m;
  }, [areas, index]);

  const hasDraft = draft.length + polys.length > 0;
  const draftTrade: TradeKey | null = form.trade || (filter === "all" ? null : filter);
  const draftPop = useMemo(() => (index && hasDraft ? populationOf(index, draft, polys) : null), [index, hasDraft, draft, polys]);
  const clashes = useMemo(() => findClashes({ circles: draft, polygons: polys }, draftTrade, areas, today, form.id), [draft, polys, draftTrade, areas, today, form.id]);
  const taken = clashes.filter((c) => c.area.status === "active");
  const tooSmall = !!draftPop && !form.legacy && draftPop.total < MIN_POPULATION;
  // One firm per trade per area: the team cannot save over a taken area. Harry can overrule.
  const blocked = taken.length > 0 && !isAdmin;

  // ---- the map
  useEffect(() => {
    let dead = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const pins = markers.current;
    (async () => {
      const lib = await import("maplibre-gl");
      if (dead || !el.current || map.current) return;
      ml.current = lib;
      let m: MapLibreMap;
      try {
        m = new lib.Map({
          container: el.current,
          style: "https://tiles.openfreemap.org/styles/positron", // OpenStreetMap data, free, no account or key
          center: [-2.6, 54.3],
          zoom: 4.9,
          // Keeps the drawn map readable so "Save picture" can copy it.
          ...({ preserveDrawingBuffer: true } as object),
        });
      } catch {
        // No WebGL (very old phone, or graphics switched off in the browser): say so instead of a blank box.
        setMapFailed("This browser cannot draw the map. Try Chrome or Safari, or another device.");
        return;
      }
      m.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
      m.addControl(new lib.ScaleControl({ unit: "metric" }), "bottom-left");
      m.dragRotate.disable();
      m.touchZoomRotate.disableRotation();
      const overlay = () => {
        if (m.getSource("areas")) return;
        const empty = { type: "FeatureCollection" as const, features: [] };
        for (const id of ["areas", "draft", "sketch"]) m.addSource(id, { type: "geojson", data: empty });
        m.addLayer({ id: "areas-fill", type: "fill", source: "areas", paint: { "fill-color": ["get", "colour"], "fill-opacity": ["get", "fill"] } });
        m.addLayer({ id: "areas-line", type: "line", source: "areas", filter: ["!", ["get", "dashed"]], paint: { "line-color": ["get", "colour"], "line-width": 2 } });
        m.addLayer({ id: "areas-dash", type: "line", source: "areas", filter: ["get", "dashed"], paint: { "line-color": ["get", "colour"], "line-width": 2, "line-dasharray": [2, 2] } });
        m.addLayer({ id: "draft-fill", type: "fill", source: "draft", paint: { "fill-color": ["get", "colour"], "fill-opacity": 0.18 } });
        m.addLayer({ id: "draft-line", type: "line", source: "draft", paint: { "line-color": ["get", "colour"], "line-width": 3 } });
        m.addLayer({ id: "sketch-line", type: "line", source: "sketch", paint: { "line-color": DRAFT_OK, "line-width": 3, "line-dasharray": [1, 1.5] } });
        m.addLayer({ id: "sketch-dots", type: "circle", source: "sketch", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 6, "circle-color": "#fff", "circle-stroke-color": DRAFT_OK, "circle-stroke-width": 3 } });
        setReady((n) => n + 1);
      };
      // The drawn map comes from OpenFreeMap. If its style, tiles or fonts fail, or nothing has appeared
      // after 8 seconds, switch to plain OpenStreetMap tiles so the map is never a blank box.
      let fellBack = false;
      const fallBack = () => {
        if (fellBack || dead) return;
        fellBack = true;
        m.setStyle(OSM_STYLE, { diff: false });
        timers.push(setTimeout(() => !dead && !m.loaded() && setMapFailed("The map is not loading. Check your connection, then reload the page."), 12000));
      };
      m.on("style.load", overlay);
      m.on("styledata", () => m.isStyleLoaded() && overlay());
      m.on("error", (e) => {
        const err = e as unknown as { error?: { url?: string }; sourceId?: string };
        const url = String(err.error?.url ?? "");
        if (url.includes("openfreemap") || err.sourceId === "openmaptiles" || err.sourceId === "ne2_shaded") fallBack();
      });
      m.on("load", () => setMapFailed(""));
      timers.push(setTimeout(() => !m.loaded() && fallBack(), 8000));
      m.on("click", (e) => {
        if (sketching.current) return setSketch((s) => (s ? [...s, [e.lngLat.lng, e.lngLat.lat]] : s));
        const f = m.getLayer("areas-fill") ? m.queryRenderedFeatures(e.point, { layers: ["areas-fill"] })[0] : null;
        if (f) new lib.Popup().setLngLat(e.lngLat).setText(String(f.properties?.title)).addTo(m);
      });
      map.current = m;
    })();
    return () => {
      dead = true;
      timers.forEach(clearTimeout);
      pins.forEach((p) => {
        p.centre.remove();
        p.handle.remove();
      });
      pins.clear();
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // saved areas → map
  useEffect(() => {
    const src = map.current?.getSource("areas") as GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: shown
        .filter((a) => a.id !== form.id)
        .flatMap((a) => {
          const lapsed = isLapsed(a, today);
          const pop = counted.get(a.id)?.total;
          const state = a.unconfirmed ? "taken (old map, not confirmed)" : lapsed ? "reservation lapsed" : STATUSES.find((s) => s.key === a.status)!.label.toLowerCase();
          const properties = {
            colour: STATUS_COLOUR[a.status],
            fill: lapsed ? 0.08 : a.unconfirmed ? 0.22 : 0.38,
            dashed: !!a.unconfirmed || lapsed,
            title: `${a.client_name} · ${tradeLabel(a.trade)} · ${state}${pop != null ? ` · ${people(pop)} people` : ""}`,
          };
          const rings = [...a.circles.map((c) => circleRing(c.lat, c.lng, Number(c.radius_km))), ...a.polygons.map((p) => [...p.points, p.points[0]])];
          return rings.map((ring) => ({ type: "Feature" as const, properties, geometry: { type: "Polygon" as const, coordinates: [ring] } }));
        }),
    });
  }, [shown, counted, today, form.id, ready]);

  // the area being checked → map, with a drag pin at each circle's centre and a handle on its edge
  useEffect(() => {
    const m = map.current;
    const lib = ml.current;
    const src = m?.getSource("draft") as GeoJSONSource | undefined;
    if (!m || !lib || !src) return;
    const colour = taken.length ? DRAFT_CLASH : DRAFT_OK;
    const rings = [...draft.map((c) => circleRing(c.lat, c.lng, c.radius_km)), ...polys.map((p) => [...p.points, p.points[0]])];
    src.setData({ type: "FeatureCollection", features: rings.map((ring) => ({ type: "Feature" as const, properties: { colour }, geometry: { type: "Polygon" as const, coordinates: [ring] } })) });
    const pins = markers.current;
    pins.forEach((p, id) => {
      if (!draft.some((c) => c.uid === id)) {
        p.centre.remove();
        p.handle.remove();
        pins.delete(id);
      }
    });
    for (const c of draft) {
      let p = pins.get(c.uid);
      if (!p) {
        // Big enough to grab with a thumb.
        const dot = document.createElement("div");
        dot.style.cssText = "width:22px;height:22px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);cursor:move;touch-action:none";
        dot.title = "Drag to move the circle";
        const grip = document.createElement("div");
        grip.style.cssText = "width:22px;height:22px;border-radius:5px;background:#fff;border:3px solid #2563eb;box-shadow:0 1px 4px rgba(0,0,0,.5);cursor:ew-resize;touch-action:none";
        grip.title = "Drag to change the radius";
        const centre = new lib.Marker({ element: dot, draggable: true }).setLngLat([c.lng, c.lat]).addTo(m);
        const handle = new lib.Marker({ element: grip, draggable: true }).setLngLat(edgePoint(c)).addTo(m);
        const id = c.uid;
        const patch = (fn: (c: DraftCircle) => DraftCircle) => setDraft((d) => d.map((x) => (x.uid === id ? fn(x) : x)));
        centre.on("drag", () => {
          const at = centre.getLngLat();
          patch((x) => ({ ...x, lat: at.lat, lng: at.lng }));
        });
        handle.on("dragstart", () => (dragging.current = id));
        handle.on("drag", () => {
          const at = handle.getLngLat();
          patch((x) => ({ ...x, radius_km: clampRadius(distanceKm(x.lat, x.lng, at.lat, at.lng)) }));
        });
        handle.on("dragend", () => {
          dragging.current = null;
          const now = draftRef.current.find((x) => x.uid === id);
          if (now) handle.setLngLat(edgePoint(now));
        });
        p = { centre, handle };
        pins.set(id, p);
      }
      p.centre.setLngLat([c.lng, c.lat]);
      if (dragging.current !== c.uid) p.handle.setLngLat(edgePoint(c));
    }
  }, [draft, polys, taken.length, ready]);

  // the shape being drawn → map
  useEffect(() => {
    const m = map.current;
    const src = m?.getSource("sketch") as GeoJSONSource | undefined;
    if (!m || !src) return;
    m.getCanvas().style.cursor = sketch ? "crosshair" : "";
    const pts = sketch ?? [];
    src.setData({
      type: "FeatureCollection",
      features: [
        ...pts.map((p) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: p } })),
        ...(pts.length > 1 ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: pts.length > 2 ? [...pts, pts[0]] : pts } }] : []),
      ],
    });
  }, [sketch, ready]);

  const flyTo = useCallback((circles: Circle[], polygons: Poly[] = []) => {
    const m = map.current;
    const lib = ml.current;
    if (!m || !lib || circles.length + polygons.length === 0) return;
    const b = new lib.LngLatBounds();
    for (const c of circles) for (const pt of circleRing(c.lat, c.lng, Number(c.radius_km), 8)) b.extend(pt);
    for (const p of polygons) for (const pt of p.points) b.extend(pt);
    m.fitBounds(b, { padding: 50, maxZoom: 11, duration: 600 });
  }, []);

  // ---- actions
  function drop(place: Place) {
    const c: DraftCircle = { uid: uid(), label: place.label, lat: place.lat, lng: place.lng, radius_km: DEFAULT_RADIUS };
    const next = [...draftRef.current, c];
    setDraft(next);
    flyTo(next, polys);
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    const found = await findPlaces(query);
    setBusy(false);
    setPlaces(found);
    if (found.length) drop(found[0]);
  }

  function addAtCentre() {
    const at = map.current?.getCenter();
    if (at) drop({ label: "Circle", detail: "", lat: at.lat, lng: at.lng });
  }

  function finishSketch() {
    if (sketch && sketch.length >= 3) setPolys((p) => [...p, { uid: uid(), label: `Shape ${p.length + 1}`, points: sketch }]);
    setSketch(null);
  }

  function clear() {
    setDraft([]);
    setPolys([]);
    setSketch(null);
    setPlaces(null);
    setForm(emptyForm(filter === "all" ? "" : filter));
    setNote(null);
  }

  function edit(a: TerritoryArea) {
    setDraft(a.circles.map((c) => ({ ...c, radius_km: Number(c.radius_km), uid: uid() })));
    setPolys(a.polygons.map((p) => ({ ...p, uid: uid() })));
    setSketch(null);
    setForm({
      id: a.unconfirmed ? null : a.id,
      client_name: a.client_name,
      profile_client: a.profile_client ?? "",
      trade: a.trade === "other" && a.unconfirmed ? "" : a.trade,
      status: a.status,
      reserved_until: a.reserved_until ?? "",
      legacy: a.legacy,
      notes: a.notes ?? "",
    });
    setPlaces(null);
    setNote(null);
    flyTo(a.circles, a.polygons);
    el.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form.trade) return setNote({ ok: false, text: "Pick a trade." });
    setSaving(true);
    const res = await saveTerritory({
      ...form,
      circles: draft.map((c, i) => ({ label: c.label, lat: c.lat, lng: c.lng, radius_km: c.radius_km, population: draftPop?.each[i] ?? null })),
      polygons: polys.map((p, i) => ({ label: p.label, points: p.points, population: draftPop?.eachPoly[i] ?? null })),
      population: draftPop?.total ?? null,
    });
    setSaving(false);
    setNote({ ok: res.ok, text: res.message });
    if (res.ok) {
      setDraft([]);
      setPolys([]);
      setPlaces(null);
      setForm(emptyForm(filter === "all" ? "" : filter));
      router.refresh();
    }
  }

  async function remove(a: TerritoryArea) {
    if (!window.confirm(`Remove ${a.client_name}'s territory from the map?`)) return;
    const res = await deleteTerritory(a.id);
    setNote({ ok: res.ok, text: res.message });
    if (res.ok) router.refresh();
  }

  const whereLabel = [...draft.map((c) => `${c.label} (${c.radius_km} km)`), ...polys.map((p) => p.label)].join(" + ");

  /** The map as you see it, plus a caption strip, as a PNG: shared straight to WhatsApp on a phone, downloaded on a computer. */
  async function savePicture() {
    const m = map.current;
    if (!m) return;
    // The picture goes to prospects: every other firm's area is a plain grey "taken" patch, so no client can be
    // picked out (no colours by status, no names). Only the area being offered keeps its colour.
    const grey = "#9ca3af";
    const swaps: [string, string, unknown][] = [
      ["areas-fill", "fill-color", grey],
      ["areas-fill", "fill-opacity", 0.35],
      ["areas-line", "line-color", grey],
      ["areas-dash", "line-color", grey],
    ];
    const before = swaps.map(([layer, prop]) => (m.getLayer(layer) ? m.getPaintProperty(layer, prop) : undefined));
    swaps.forEach(([layer, prop, value]) => m.getLayer(layer) && m.setPaintProperty(layer, prop, value));
    m.triggerRepaint();
    await new Promise((r) => m.once("render", r));
    const src = m.getCanvas();
    const restore = () => swaps.forEach(([layer, prop], i) => m.getLayer(layer) && m.setPaintProperty(layer, prop, before[i]));
    const scale = src.width / src.clientWidth;
    const narrow = src.clientWidth < 520;
    const strip = Math.round((narrow ? 150 : 132) * scale);
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height + strip;
    const g = out.getContext("2d");
    if (!g) return restore();
    g.fillStyle = "#fff";
    g.fillRect(0, 0, out.width, out.height);
    g.drawImage(src, 0, 0);
    restore();
    const px = (n: number) => Math.round(n * scale);
    const font = (size: number, bold = false) => `${bold ? "700" : "400"} ${px(size)}px system-ui, -apple-system, "Segoe UI", Arial, sans-serif`;
    const line = (text: string, y: number, size: number, colour: string, bold = false) => {
      g.font = font(size, bold);
      g.fillStyle = colour;
      g.fillText(text, px(16), src.height + px(y), out.width - px(32));
    };
    if (hasDraft) {
      line(whereLabel, 32, 19, "#111827", true);
      line([draftPop ? `About ${people(draftPop.total)} people` : null, draftTrade ? tradeLabel(draftTrade) : null].filter(Boolean).join(" · "), 58, 15, "#374151");
      line(taken.length ? "Overlaps an area that is already taken" : "Available: no other firm in this trade", 82, 15, taken.length ? DRAFT_CLASH : "#047857", true);
    } else {
      line(`Apex-Leads territories${filter === "all" ? "" : `: ${tradeLabel(filter)}`}`, 38, 19, "#111827", true);
      line("One firm per trade per area.", 66, 15, "#374151");
    }
    let x = px(16);
    const y = src.height + px(108);
    g.font = font(12);
    const key: [string, string][] = [[grey, "Already taken"]];
    if (hasDraft) key.push([taken.length ? DRAFT_CLASH : DRAFT_OK, "This area"]);
    for (const [colour, label] of key) {
      g.fillStyle = colour;
      g.fillRect(x, y - px(10), px(12), px(12));
      g.fillStyle = "#374151";
      g.fillText(label, x + px(16), y);
      x += px(16) + g.measureText(label).width + px(14);
    }
    g.fillStyle = "#6b7280";
    const stamp = `Apex-Leads · ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · Census 2021/22 · © OpenStreetMap`;
    if (narrow) g.fillText(stamp, px(16), y + px(24), out.width - px(32));
    else g.fillText(stamp, Math.max(x, out.width - g.measureText(stamp).width - px(16)), y);

    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
    if (!blob) return setNote({ ok: false, text: "Couldn't make the picture. Take a screenshot instead." });
    const name = `apex-territory-${(draft[0]?.label ?? polys[0]?.label ?? "map").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
    const file = new File([blob], name, { type: "image/png" });
    const touch = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;
    if (touch && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch {
        /* share sheet closed: fall back to a download */
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  const setCircle = (id: string, patch: Partial<DraftCircle>) => setDraft((d) => d.map((c) => (c.uid === id ? { ...c, ...patch } : c)));
  const select = inputCls;
  const tone: Record<AreaStatus, "default" | "warn" | "bad"> = { active: "default", reserved: "warn", proposed: "bad" };
  const describe = (c: { area: TerritoryArea }) =>
    c.area.unconfirmed ? "taken, from the old map and not confirmed" : c.area.status === "active" ? "taken" : c.area.status === "reserved" ? `reserved${c.area.reserved_until ? ` until ${c.area.reserved_until}` : ""}` : "proposed";

  return (
    <div className="space-y-5">
      <Card className="!p-3 sm:!p-5">
        {/* One trade at a time, so the map only shows the firms that matter for this call. */}
        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Trade">
          {[...TRADES.filter((t) => t.key !== "other").map((t) => [t.key, t.label] as const), ["all", "All trades"] as const].map(([key, label]) => {
            const n = key === "all" ? areas.length : areas.filter((a) => tradesClash(a.trade, key)).length;
            const on = filter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setFilter(key);
                  if (!form.id) setForm((f) => ({ ...f, trade: key === "all" ? "" : key }));
                }}
                className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${on ? "bg-emerald-500 text-zinc-950" : "border border-zinc-300 text-zinc-800 hover:bg-zinc-100"}`}
              >
                {label} <span className={on ? "text-zinc-800" : "text-zinc-600"}>{n}</span>
              </button>
            );
          })}
        </div>
        <div className="mb-3 grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap sm:gap-3">
          <form onSubmit={search} className="col-span-2 flex items-end gap-2 sm:min-w-[16rem] sm:flex-1">
            <Field label="Town or postcode" className="min-w-0 flex-1">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Leeds, or LS13 4BS" enterKeyHint="search" className={inputCls} />
            </Field>
            <button disabled={busy || !query.trim()} className={`${btnPrimary} whitespace-nowrap`}>{busy ? "Looking…" : hasDraft ? "Add circle" : "Drop circle"}</button>
          </form>
          <button type="button" onClick={() => setSketch(sketch ? null : [])} className={`${btnGhost} whitespace-nowrap`}>{sketch ? "Cancel drawing" : "Draw a shape"}</button>
          <button type="button" onClick={savePicture} className={`${btnGhost} whitespace-nowrap`}>Save picture</button>
        </div>

        {sketch ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm text-zinc-800">
            <span className="mr-auto">Tap the map to mark each corner of the area. {sketch.length} point{sketch.length === 1 ? "" : "s"} so far.</span>
            <button type="button" disabled={sketch.length === 0} onClick={() => setSketch((s) => (s ? s.slice(0, -1) : s))} className={btnGhost}>Undo</button>
            <button type="button" disabled={sketch.length < 3} onClick={finishSketch} className={btnPrimary}>Finish shape</button>
          </div>
        ) : null}

        {places && places.length === 0 ? <p className="mb-3 text-sm text-amber-700">Couldn&apos;t find that place. Check the spelling, or try the postcode.</p> : null}
        {places && places.length > 1 ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-zinc-600">
            Not the right one?
            {places.slice(1, 6).map((p) => (
              <button
                key={`${p.label}${p.lat}`}
                type="button"
                onClick={() => {
                  const last = draftRef.current[draftRef.current.length - 1];
                  if (last) setCircle(last.uid, { label: p.label, lat: p.lat, lng: p.lng });
                  flyTo([{ label: p.label, lat: p.lat, lng: p.lng, radius_km: last?.radius_km ?? DEFAULT_RADIUS }]);
                }}
                className="rounded-full border border-zinc-300 px-3 py-1 text-zinc-800 hover:bg-zinc-100"
              >
                {p.label} <span className="text-zinc-600">{p.detail}</span>
              </button>
            ))}
          </div>
        ) : null}

        {hasDraft ? (
          <div className={`mb-3 rounded-xl border p-3 sm:p-4 ${taken.length ? "border-rose-300 bg-rose-50" : tooSmall ? "border-amber-300 bg-amber-50" : "border-emerald-300 bg-emerald-50"}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className={`text-lg font-semibold ${taken.length ? "text-rose-700" : tooSmall ? "text-amber-700" : "text-emerald-700"}`}>
                {taken.length ? "✕ Taken: this overlaps another firm" : tooSmall ? "Free, but under 250,000 people" : "✓ Free"}
              </p>
              <p className="text-sm text-zinc-800">
                {draftPop ? <><span className="text-2xl font-semibold tabular-nums text-zinc-900">{people(draftPop.total)}</span> people</> : indexError ? "Population data didn't load. Refresh the page." : "Counting people…"}
              </p>
            </div>
            {!draftTrade ? <p className="mt-1 text-xs text-zinc-600">No trade picked, so this is checked against every trade. Pick a trade for a true answer.</p> : null}
            {clashes.map((c) => (
              <p key={c.area.id} className="mt-1 text-sm text-zinc-800">
                Overlaps <strong>{c.area.client_name}</strong> ({tradeLabel(c.area.trade)}, {describe(c)}).
              </p>
            ))}
            {tooSmall ? <p className="mt-1 text-sm text-zinc-800">A territory needs at least {people(MIN_POPULATION)} people. This is {people(MIN_POPULATION - draftPop!.total)} short: widen it or add another circle.</p> : null}

            <ul className="mt-3 space-y-2">
              {draft.map((c, i) => (
                <li key={c.uid} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-zinc-800">
                  <input value={c.label} onChange={(e) => setCircle(c.uid, { label: e.target.value })} aria-label="Circle name" className={`${inputCls} !w-36`} />
                  <input type="range" min={1} max={60} step={0.5} value={Math.min(60, c.radius_km)} onChange={(e) => setCircle(c.uid, { radius_km: clampRadius(Number(e.target.value)) })} aria-label="Radius" className="h-8 min-w-[8rem] flex-1 accent-emerald-500 sm:max-w-[14rem]" />
                  <span className="flex items-center gap-1">
                    <input type="number" inputMode="decimal" min={0.5} max={100} step={0.5} value={c.radius_km} onChange={(e) => setCircle(c.uid, { radius_km: clampRadius(Number(e.target.value) || DEFAULT_RADIUS) })} aria-label="Radius in km" className={`${inputCls} !w-20`} />
                    km
                  </span>
                  <span className="tabular-nums text-zinc-700">{draftPop ? `${people(draftPop.each[i])} people` : ""}</span>
                  <button type="button" onClick={() => setDraft((d) => d.filter((x) => x.uid !== c.uid))} className="text-xs text-zinc-600 underline hover:text-zinc-900">Remove</button>
                </li>
              ))}
              {polys.map((p, i) => (
                <li key={p.uid} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-zinc-800">
                  <input value={p.label} onChange={(e) => setPolys((d) => d.map((x) => (x.uid === p.uid ? { ...x, label: e.target.value } : x)))} aria-label="Shape name" className={`${inputCls} !w-36`} />
                  <span className="text-zinc-600">drawn shape, {p.points.length} corners</span>
                  <span className="tabular-nums text-zinc-700">{draftPop ? `${people(draftPop.eachPoly[i])} people` : ""}</span>
                  <button type="button" onClick={() => setPolys((d) => d.filter((x) => x.uid !== p.uid))} className="text-xs text-zinc-600 underline hover:text-zinc-900">Remove</button>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={addAtCentre} className={btnGhost}>Add a circle mid-map</button>
              <button type="button" onClick={clear} className={btnGhost}>Clear</button>
            </div>
            {draft.length ? <p className="mt-2 text-xs text-zinc-600">Drag the blue dot to move a circle. Drag the white square on its edge to change the radius.</p> : null}
          </div>
        ) : null}

        <div className="relative">
          <div ref={el} className="h-[62vh] min-h-[340px] w-full overflow-hidden rounded-2xl border border-zinc-200 sm:h-[560px]" />
          {mapFailed ? (
            <p className="absolute inset-x-4 top-4 rounded-xl border border-rose-300 bg-white px-4 py-3 text-sm font-medium text-rose-700 shadow">{mapFailed}</p>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600">
          {STATUSES.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: STATUS_COLOUR[s.key] }} />{s.label}</span>
          ))}
          <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border-2 border-dashed" style={{ borderColor: STATUS_COLOUR.active }} />Old map, not confirmed</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: DRAFT_OK }} />Area being checked</span>
          <span>Different trades can overlap.</span>
        </div>
      </Card>

      {hasDraft ? (
        <Card>
          <SectionTitle>{form.id ? "Change this territory" : isAdmin ? "Save this territory" : "Reserve this area"}</SectionTitle>
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-4">
            <Field label={isAdmin ? "Firm *" : "Prospect's firm *"} className="sm:col-span-2">
              <input required value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} className={inputCls} placeholder="Oakwood Tree Care" />
            </Field>
            <Field label="Trade *">
              <select required value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value as TradeKey })} className={select}>
                <option value="">Pick…</option>
                {TRADES.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                value={form.status}
                onChange={(e) => {
                  const status = e.target.value as AreaStatus;
                  setForm({ ...form, status, reserved_until: status === "reserved" ? form.reserved_until || plusDays(today, 7) : form.reserved_until });
                }}
                className={select}
              >
                <option value="reserved">Reserved for a prospect</option>
                <option value="proposed">Proposed (does not hold it)</option>
                {isAdmin ? <option value="active">Taken by a client</option> : null}
              </select>
            </Field>
            {isAdmin ? (
              <Field label="Existing client (optional)" className="sm:col-span-2">
                <select
                  value={form.profile_client}
                  onChange={(e) => {
                    const c = clients.find((x) => x.name === e.target.value);
                    setForm({ ...form, profile_client: e.target.value, ...(c ? { client_name: form.client_name || c.name, trade: form.trade || c.trade, legacy: true, status: "active" as const } : {}) });
                  }}
                  className={select}
                >
                  <option value="">— not a client yet —</option>
                  {clients.map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </Field>
            ) : null}
            {form.status === "reserved" ? (
              <Field label="Reserved until *">
                <input type="date" required min={today} max={isAdmin ? undefined : plusDays(today, STAFF_RESERVE_DAYS)} value={form.reserved_until} onChange={(e) => setForm({ ...form, reserved_until: e.target.value })} className={inputCls} />
              </Field>
            ) : null}
            {isAdmin ? (
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-zinc-800">
                <input type="checkbox" checked={form.legacy} onChange={(e) => setForm({ ...form, legacy: e.target.checked })} className="accent-emerald-500" />
                Legacy (exempt from the 250,000 minimum)
              </label>
            ) : null}
            <Field label="Notes" className="sm:col-span-4">
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} placeholder="Who you spoke to, when they decide" />
            </Field>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
              <button disabled={saving || blocked} className={btnPrimary}>{saving ? "Saving…" : form.id ? "Save changes" : form.status === "reserved" ? "Reserve area" : "Save territory"}</button>
              {blocked ? <span className="text-sm text-rose-700">Blocked: another {draftTrade ? tradeLabel(draftTrade).toLowerCase() : ""} firm has this area. Move or shrink it, or ask Harry.</span> : null}
              {taken.length && isAdmin ? <span className="text-sm text-rose-700">Heads up: this overlaps a taken area in the same trade. You can still save it.</span> : null}
              {tooSmall ? <span className="text-sm text-amber-700">Under 250,000 people.</span> : null}
              {!isAdmin && form.status === "reserved" ? <span className="text-xs text-zinc-600">You can hold an area for up to {STAFF_RESERVE_DAYS} days.</span> : null}
            </div>
          </form>
        </Card>
      ) : null}

      {note ? <p className={`text-sm ${note.ok ? "text-emerald-700" : "text-rose-700"}`}>{note.text}</p> : null}

      <Card>
        <SectionTitle>{filter === "all" ? "All territories" : `${tradeLabel(filter)} territories`} ({shown.length})</SectionTitle>
        {shown.length === 0 ? <p className="text-sm text-zinc-600">None saved yet.</p> : null}
        <ul className="divide-y divide-zinc-200">
          {shown.map((a) => {
            const pop = counted.get(a.id);
            const lapsed = isLapsed(a, today);
            const small = !!pop && !a.legacy && pop.total < MIN_POPULATION;
            const hits = findClashes(a, a.trade, areas, today, a.id).filter((c) => c.area.status === "active" || a.status === "active");
            const parts = [
              ...a.circles.map((c, i) => `${c.label} ${Number(c.radius_km)} km${pop ? ` (${people(pop.each[i])})` : ""}`),
              ...a.polygons.map((p, i) => `${p.label}${pop ? ` (${people(pop.eachPoly[i])})` : ""}`),
            ];
            return (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-900">
                    <button type="button" onClick={() => { flyTo(a.circles, a.polygons); el.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }} className="text-left hover:underline">{a.client_name}</button>
                    <Badge>{tradeLabel(a.trade)}</Badge>
                    {a.unconfirmed ? <Badge tone="info">Old map, not confirmed</Badge> : <Badge tone={tone[a.status]}>{lapsed ? "Reservation lapsed" : STATUSES.find((s) => s.key === a.status)!.label}{a.status === "reserved" && a.reserved_until && !lapsed ? ` until ${a.reserved_until}` : ""}</Badge>}
                    {a.legacy && !a.unconfirmed ? <Badge>Legacy</Badge> : null}
                    {small ? <Badge tone="warn">Under 250,000</Badge> : null}
                    {hits.length ? <Badge tone="bad">Overlaps {hits.map((h) => h.area.client_name).join(", ")}</Badge> : null}
                  </p>
                  <p className="mt-1 text-xs text-zinc-600">
                    {parts.join(" + ")}
                    {pop ? <span className="text-zinc-800"> · {people(pop.total)} people in total</span> : null}
                  </p>
                  {a.notes ? <p className="mt-1 text-xs text-zinc-600">{a.notes}</p> : null}
                </div>
                {isAdmin ? (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => edit(a)} className={btnGhost}>{a.unconfirmed ? "Confirm area" : "Edit"}</button>
                    {!a.unconfirmed ? <button type="button" onClick={() => remove(a)} className={btnGhost}>Remove</button> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-zinc-600">
          Population: Census 2021 (England, Wales, Northern Ireland) and Census 2022 (Scotland), counted by neighbourhood of about 300 people. Census-day figures, so today is a few per cent higher.
        </p>
      </Card>
    </div>
  );
}
