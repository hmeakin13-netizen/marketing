"""Builds public/data/uk-population.json: one point per census small area (its population-weighted
centre) with its resident count. The Territories page adds up the points inside a circle.

Sources (all free, official, Open Government Licence / Crown copyright):
  England & Wales  ONS Census 2021, table TS001 usual residents by 2021 Output Area (Nomis dataset NM_2021_1)
                   + ONS "Output Areas (2021) population weighted centroids" (Open Geography Portal)
  Scotland         NRS Scotland's Census 2022, usual residents by 2022 Output Area
                   + NRS "2022 Census Output Area population weighted centroids"
  Northern Ireland NISRA Census 2021, table MS-A14 usual residents by Data Zone 2021
                   + NISRA "Census 2021 population weighted centroids for Data Zones"

Usage: python3 scripts/build-population.py <raw_dir> public/data/uk-population.json
  raw_dir holds oa_pwc.json (ArcGIS features: CODE, x, y in WGS84), oa_pop.csv (code,pop, no header),
  scotland.csv and ni.csv (code,lat,lng,pop with a header).
"""
import csv, json, sys, datetime, os

raw, out = sys.argv[1], sys.argv[2]
SCALE = 10000  # 4 decimal places of a degree: about 11 m
pts, sources = [], []

pop = {r[0]: int(r[1]) for r in csv.reader(open(os.path.join(raw, "oa_pop.csv")))}
cent = {r["CODE"]: (r["y"], r["x"]) for r in json.load(open(os.path.join(raw, "oa_pwc.json")))}
missing = set(pop) ^ set(cent)
assert not missing, f"Output area codes without a match: {len(missing)}"
ew = [(cent[c][0], cent[c][1], p) for c, p in pop.items()]
pts += ew
sources.append({"nation": "England and Wales", "dataset": "ONS Census 2021 (TS001), 2021 Output Areas", "areas": len(ew), "population": sum(p for *_, p in ew)})

for name, label, ds in (("scotland.csv", "Scotland", "NRS Scotland's Census 2022, 2022 Output Areas"), ("ni.csv", "Northern Ireland", "NISRA Census 2021, Data Zones 2021")):
    rows = [(float(r["lat"]), float(r["lng"]), int(r["pop"])) for r in csv.DictReader(open(os.path.join(raw, name)))]
    pts += rows
    sources.append({"nation": label, "dataset": ds, "areas": len(rows), "population": sum(p for *_, p in rows)})

pts = sorted((round(la * SCALE), round(lo * SCALE), p) for la, lo, p in pts)
lat, prev = [], 0
for la, _, _ in pts:
    lat.append(la - prev)
    prev = la
doc = {
    "meta": {"built": datetime.date.today().isoformat(), "sources": sources},
    "scale": SCALE,
    "lat": lat,
    "lng": [lo for _, lo, _ in pts],
    "pop": [p for *_, p in pts],
}
json.dump(doc, open(out, "w"), separators=(",", ":"))
print(len(pts), "areas,", sum(doc["pop"]), "people,", os.path.getsize(out), "bytes")
for s in sources:
    print(" ", s)
