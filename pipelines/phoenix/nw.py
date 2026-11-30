"""Maricopa County's municipalities (the northwest Valley around Sun City West first, then every other city, town and
main census-designated place), for Open Places' generic town pages (civic-mod-scw-nw.js).

  python -m pipelines.phoenix.nw [census|safety|osm|all]

Writes site/public/data/phoenix/munis.json:
  census  ACS 2024 5-year facts for every municipality in MUNIS (the same fields as scw.json: population, median age,
          shares 65+ / 85+ / under 18, households, homes, owner-occupied, empty homes, income, home value, veterans),
          Maricopa County and Arizona, and each place's census counts 2000, 2010 and 2020 (TIGERweb).
  safety  each police agency's monthly violent and property offences reported to the FBI (Crime Data Explorer), with
          Arizona's rates. Cities with their own police department get its figures; unincorporated places and towns
          that contract with the Sheriff (Sun City, Youngtown) get the Maricopa County Sheriff's Office's agency-wide
          figures, labelled as such. A town whose own department doesn't report to the FBI (Gila Bend) gets none.
          Counts only: no names, no addresses.
  osm     hospitals, urgent care, police and sheriff, fire stations and libraries across Maricopa County
          (OpenStreetMap, ODbL).

Sources and licences: U.S. Census Bureau (ACS via Census Reporter's keyless API; TIGERweb), public domain; FBI UCR
Crime Data Explorer, public domain; OpenStreetMap contributors, ODbL 1.0. Polite: one request at a time,
User-Agent "openplaces". Run by hand every few months (the FBI adds months with a lag).
"""
from __future__ import annotations

import json
import re
import sys

from pipelines.common.http import get_json
from pipelines.common.osm import overpass
from pipelines.phoenix.scw import CR, TABLES, TW, OUT, now, centre, safety

NW = OUT / "munis.json"
MCSO = ("AZ0070000", "Maricopa County Sheriff's Office")
# id → Census place GEOID, and the police agency that reports for it (FBI ORI, agency name as the CDE spells it)
MUNIS = {
    "sun-city": ("0470320", MCSO),
    "surprise": ("0471510", ("AZ0072700", "Surprise Police Department")),
    "el-mirage": ("0422220", ("AZ0070700", "El Mirage Police Department")),
    "youngtown": ("0485400", MCSO),   # no Youngtown agency reports to the FBI: the town contracts with the Sheriff
    "peoria": ("0454050", ("AZ0072100", "Peoria Police Department")),
    "glendale": ("0427820", ("AZ0071300", "Glendale Police Department")),
    "buckeye": ("0407940", ("AZ0070300", "Buckeye Police Department")),
    "goodyear": ("0428380", ("AZ0071500", "Goodyear Police Department")),
    "sun-city-west": ("0470355", MCSO),   # for comparisons only (its own pages read scw.json)
    # the rest of the county
    "phoenix-city": ("0455000", ("AZ0072300", "Phoenix Police Department")),
    "mesa": ("0446000", ("AZ0071700", "Mesa Police Department")),
    "chandler": ("0412000", ("AZ0070500", "Chandler Police Department")),
    "gilbert": ("0427400", ("AZ0071100", "Gilbert Police Department")),
    "scottsdale": ("0465000", ("AZ0072500", "Scottsdale Police Department")),
    "tempe": ("0473000", ("AZ0072900", "Tempe Police Department")),
    "avondale": ("0404720", ("AZ0070100", "Avondale Police Department")),
    "queen-creek": ("0458150", ("AZ0071F00", "Queen Creek Police Department")),   # its own department since 2022
    "fountain-hills": ("0425300", MCSO),   # contracts with the Sheriff
    "paradise-valley": ("0452930", ("AZ0071900", "Paradise Valley Police Department")),
    "wickenburg": ("0482740", ("AZ0073300", "Wickenburg Police Department")),
    "tolleson": ("0474190", ("AZ0073100", "Tolleson Police Department")),
    "litchfield-park": ("0441330", ("AZ007990X", "Litchfield Park Police Department")),
    "guadalupe": ("0430270", MCSO),   # contracts with the Sheriff
    "cave-creek": ("0411300", MCSO),   # contracts with the Sheriff
    "carefree": ("0410180", MCSO),   # contracts with the Sheriff
    "gila-bend": ("0427050", None),   # its police department isn't in the FBI's Crime Data Explorer
    "anthem": ("0402430", MCSO),
    "new-river": ("0449360", MCSO),
    "sun-lakes": ("0470530", MCSO),
    "citrus-park": ("0413820", MCSO),
    "rio-verde": ("0460250", MCSO),
}
EXTRA = {"maricopa": "05000US04013", "az": "04000US04"}
# Maricopa County with a margin (south, west, north, east)
AROUND = (32.50, -113.40, 34.10, -111.40)


def load() -> dict:
    return json.loads(NW.read_text(encoding="utf-8")) if NW.exists() else {}


def save(d: dict) -> None:
    d["generated"] = now()
    NW.write_text(json.dumps(d, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"wrote {NW} · {NW.stat().st_size // 1024} KB")


def census() -> dict:
    geos = {k: f"16000US{g}" for k, (g, _) in MUNIS.items()} | EXTRA
    j = {"data": {}, "geography": {}}
    items = list(geos.values())
    for i in range(0, len(items), 10):   # Census Reporter: a few places per request
        r = get_json(CR, {"table_ids": ",".join(TABLES), "geo_ids": ",".join(items[i:i + 10])}, min_interval=1.0)
        j["release"] = r["release"]
        j["data"].update(r["data"])
        j["geography"].update(r["geography"])
    rel = j["release"]
    out = {}
    for key, gid in geos.items():
        t = j["data"][gid]
        e = lambda tab, col: t[tab]["estimate"].get(f"{tab}{col:03d}")
        m = lambda tab, col: t[tab]["error"].get(f"{tab}{col:03d}")
        pop = e("B01003", 1)
        o65 = sum(e("B01001", c) or 0 for c in [*range(20, 26), *range(44, 50)])
        u18 = sum(e("B01001", c) or 0 for c in [*range(3, 7), *range(27, 31)])
        o85 = (e("B01001", 25) or 0) + (e("B01001", 49) or 0)
        hu = e("B25001", 1)
        occ = e("B25003", 1) or 0
        out[key] = {
            "name": j["geography"][gid]["name"], "geo": gid,
            "pop": pop, "pop_moe": m("B01003", 1), "median_age": e("B01002", 1), "median_age_moe": m("B01002", 1),
            "pct65": round(100 * o65 / pop, 1) if pop else None, "pct85": round(100 * o85 / pop, 1) if pop else None,
            "pct_u18": round(100 * u18 / pop, 1) if pop else None,
            "households": e("B11001", 1), "housing_units": hu,
            "owner_pct": round(100 * (e("B25003", 2) or 0) / occ, 1) if occ else None,
            "vacant_pct": round(100 * (hu - occ) / hu, 1) if hu else None,
            "income": e("B19013", 1), "income_moe": m("B19013", 1),
            "home_value": e("B25077", 1),
            "veterans_pct": round(100 * (e("B21001", 2) or 0) / (e("B21001", 1) or 1), 1),
        }
        print(f"  {out[key]['name']}: {pop:,.0f} people, median age {out[key]['median_age']}".encode("ascii", "replace").decode())
    # census counts 2000 / 2010 / 2020 for every place, one query per census (TIGERweb Census2020 service: 2000 layers 17–18, 2010 layers 11–12, 2020 layers 4–5)
    ids = ",".join(f"'{g}'" for g, _ in MUNIS.values())
    hist = {k: [] for k in MUNIS}
    by_geoid = {g: k for k, (g, _) in MUNIS.items()}
    for year, layers in ((2000, (17, 18)), (2010, (11, 12)), (2020, (4, 5))):
        for layer in layers:   # incorporated places and CDPs sit in separate layers
            r = get_json(f"{TW}/{layer}/query", {"where": f"GEOID IN ({ids})", "outFields": "GEOID,POP100,HU100", "returnGeometry": "false", "f": "json"}, min_interval=1.0)
            for f in r.get("features", []):
                a = f["attributes"]
                k = by_geoid.get(a["GEOID"])
                if k and not any(h["year"] == year for h in hist[k]):
                    hist[k].append({"year": year, "pop": int(a["POP100"]), "hu": int(a["HU100"]) if a.get("HU100") else None})
    for k, h in hist.items():
        h.sort(key=lambda x: x["year"])
        print(f"  {k} counts:", ", ".join(f"{x['year']} {x['pop']:,}" for x in h))
    return {"release": rel["name"], "years": rel["years"], "places": out, "decennial": hist,
            "credit": f"U.S. Census Bureau, {rel['name']} (via Census Reporter) and the 2000–2020 censuses (TIGERweb)",
            "licence": "Public domain (U.S. federal government work)"}


def safety_all() -> dict:
    agencies, seen = {}, {}
    for k, (_, ag) in MUNIS.items():
        if not ag:
            continue
        ori, name = ag
        if ori not in seen:
            try:
                seen[ori] = safety(ori, name)
            except Exception as e:   # an agency the CDE has no summary for: no figures, not invented ones
                print(f"  {name}: no CDE figures ({e})")
                seen[ori] = None
        if seen[ori] and seen[ori].get("violent", {}).get("months"):
            agencies[ori] = seen[ori]
    return {"agencies": agencies, "by_place": {k: (ag[0] if ag and ag[0] in agencies else None) for k, (_, ag) in MUNIS.items()}}


def osm() -> dict:
    s, w, n, e = AROUND
    bb = f"({s},{w},{n},{e})"
    q = f"""[out:json][timeout:180];
(
  nwr["amenity"~"^(hospital|clinic|police|fire_station|library)$"]{bb};
);
out center tags;"""
    data = overpass(q, timeout=180)
    kinds = {"hospital": [], "clinic": [], "police": [], "fire": [], "library": []}
    for el in data["elements"]:
        t = el.get("tags", {})
        ll = centre(el)
        if not ll:
            continue
        a = t.get("amenity")
        k = "fire" if a == "fire_station" else a
        if k not in kinds:
            continue
        if k == "clinic" and not re.search(r"urgent|same day|emergency", t.get("name") or "", re.I):
            continue   # urgent care only (the pages show nothing else)
        kinds[k].append({"id": f"{el['type'][0]}{el['id']}", "ll": ll, "name": t.get("name") or ""})
    print("  OSM:", ", ".join(f"{k} {len(v)}" for k, v in kinds.items()))
    return {"bbox": [w, s, e, n], "places": kinds, "credit": "© OpenStreetMap contributors", "licence": "ODbL 1.0", "fetched": now()}


def main(what: str = "all") -> None:
    d = load()
    if what in ("census", "all"):
        d["census"] = census()
    if what in ("safety", "all"):
        d["safety"] = safety_all()
    if what in ("osm", "all"):
        d["osm"] = osm()
    save(d)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "all")
