"""Sun City West's own files for Open Places (place `sun-city-west`, pages in site/places/civic-mod-scw.js).

  python -m pipelines.phoenix.scw [census|safety|osm|transit|golf|all]

Writes site/public/data/phoenix/:
  scw.json          census  ACS 2024 5-year facts for Sun City West, its neighbours Sun City and Surprise, Maricopa County
                            and Arizona (population, median age, share 65 and over, households, housing, income, veterans),
                            and the Sun City West CDP's census counts 2000, 2010, 2020 (TIGERweb).
                    safety  Maricopa County Sheriff's Office (ORI AZ0070000) violent and property offences reported to the
                            FBI, monthly counts and rates per 100,000 with Arizona and the United States, from the FBI Crime
                            Data Explorer. Agency-wide: MCSO patrols all of unincorporated Maricopa County and its contract
                            towns, so these are not Sun City West's own numbers (no open source has those). No names: the
                            source is counts only.
                    osm     around Sun City West: pickleball courts, recreation and community centres (the Recreation Centers are
                            mapped as landuse=recreation_ground), libraries,
                            hospitals and clinics, sheriff and fire stations, Surprise Stadium (OpenStreetMap, ODbL).
                    transit the Valley Metro stops within 12 km and their weekday departures, from the published GTFS
                            digest in site/public/data/blink/agencies/valleymetro (Valley Metro GTFS, ODC-BY; no network).
  golf_courses.json, golf_geo.json   golf     every golf course in the Phoenix metro (OpenStreetMap, ODbL) in the shape of
                            site/public/data/golf/courses.json and geo_<region>.json, so the Golfing page reads them for
                            the `phoenix` region (civic-mod-golf.js). Course quality is never scored: only where they are.

Sources and licences:
  * U.S. Census Bureau, American Community Survey 2024 5-year estimates: public domain (U.S. federal work). The Census
    API now needs a key (none is used here), so the tables come keyless through Census Reporter's API
    (api.censusreporter.org), which serves the Bureau's published estimates unchanged.
  * U.S. Census Bureau TIGERweb (2000, 2010, 2020 census populations): public domain.
  * FBI Uniform Crime Reporting Program, Crime Data Explorer (cde.ucr.cjis.gov, the site's own keyless JSON; the
    documented api.usa.gov endpoint needs a key): a U.S. federal work, public domain.
  * OpenStreetMap contributors, ODbL 1.0.
Everything is fetched politely (one request at a time, User-Agent "openplaces"). Census and the FBI counts change
yearly / monthly with a lag: run by hand every few months; OSM when the page looks stale.
"""
from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

from pipelines.common.http import get_json
from pipelines.common.osm import overpass

OUT = Path(__file__).resolve().parents[2] / "site" / "public" / "data" / "phoenix"
SCW = OUT / "scw.json"
CR = "https://api.censusreporter.org/1.0/data/show/latest"
GEOS = {"sun-city-west": "16000US0470355", "sun-city": "16000US0470320", "surprise": "16000US0471510",
        "maricopa": "05000US04013", "az": "04000US04"}
TABLES = ["B01003", "B01002", "B01001", "B11001", "B25001", "B25003", "B19013", "B21001", "B25077"]
TW = "https://tigerweb.geo.census.gov/arcgis/rest/services/Census2020/Places_CouSub_ConCity_SubMCD/MapServer"
CDE = "https://cde.ucr.cjis.gov/LATEST/summarized/agency/AZ0070000/{kind}"
# around Sun City West (south, west, north, east): Sun City West, Sun City and the Surprise side of Grand Avenue
AROUND = (33.58, -112.47, 33.74, -112.24)
METRO = (32.85, -113.0, 34.1, -111.5)   # golf: all of Maricopa County, Gila Bend to Wickenburg, Buckeye to Queen Creek


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load() -> dict:
    return json.loads(SCW.read_text(encoding="utf-8")) if SCW.exists() else {}


def save(d: dict) -> None:
    d["generated"] = now()
    SCW.write_text(json.dumps(d, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"wrote {SCW} · {SCW.stat().st_size // 1024} KB")


# ------------------------------------------------------------------ census
def census() -> dict:
    j = get_json(CR, {"table_ids": ",".join(TABLES), "geo_ids": ",".join(GEOS.values())}, min_interval=1.0)
    rel = j["release"]
    out = {}
    for key, gid in GEOS.items():
        t = j["data"][gid]
        e = lambda tab, col: t[tab]["estimate"].get(f"{tab}{col:03d}")
        m = lambda tab, col: t[tab]["error"].get(f"{tab}{col:03d}")
        pop = e("B01003", 1)
        # B01001: sex by age; 65+ = male cols 20–25, female cols 44–49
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
            "vacant_pct": round(100 * (hu - occ) / hu, 1) if hu else None,   # includes seasonal homes (winter residents)
            "income": e("B19013", 1), "income_moe": m("B19013", 1),
            "home_value": e("B25077", 1),
            "veterans_pct": round(100 * (e("B21001", 2) or 0) / (e("B21001", 1) or 1), 1),
        }
        print(f"  {out[key]['name']}: {pop:,.0f} people, median age {out[key]['median_age']}, {out[key]['pct65']}% 65+")
    # the CDP's census counts, 2000 / 2010 / 2020 (TIGERweb Census 2000 layer 18, Census 2010 layer 12, Census 2020 layer 5)
    hist = []
    for year, layer in ((2000, 18), (2010, 12), (2020, 5)):
        r = get_json(f"{TW}/{layer}/query", {"where": "GEOID='0470355'", "outFields": "POP100,HU100", "returnGeometry": "false", "f": "json"}, min_interval=1.0)
        a = r["features"][0]["attributes"]
        hist.append({"year": year, "pop": int(a["POP100"]), "hu": int(a["HU100"]) if a.get("HU100") else None})
    print("  census counts:", ", ".join(f"{h['year']} {h['pop']:,}" for h in hist))
    return {"release": rel["name"], "years": rel["years"], "places": out, "decennial": hist,
            "credit": f"U.S. Census Bureau, {rel['name']} (via Census Reporter) and the 2000–2020 censuses (TIGERweb)",
            "licence": "Public domain (U.S. federal government work)"}


# ------------------------------------------------------------------ safety
def safety(ori: str = "AZ0070000", agency: str = "Maricopa County Sheriff's Office") -> dict:
    """one agency's monthly violent and property offences (FBI CDE), with Arizona's and the United States' rates.

    A month counts as reported when either series has offences in it (an unreported month comes back as 0 with a 0
    rate in both), so a small town's real zero-violence months stay in. The current month is left out: it is partial."""
    out = {"agency": agency, "ori": ori}
    to = datetime.now(timezone.utc)
    key = lambda s: (int(s[3:]), int(s[:2]))
    got = {}
    for kind, label in (("V", "violent"), ("P", "property")):
        j = get_json(CDE.replace("AZ0070000", ori).format(kind=kind), {"from": "01-2015", "to": f"12-{to.year}", "type": "counts"}, min_interval=2.0)
        got[label] = j
    seen = set()
    for j in got.values():
        o = j["offenses"]
        act, mrate = o["actuals"].get(f"{agency} Offenses", {}), o["rates"].get(f"{agency} Offenses", {})
        seen |= {m for m, v in act.items() if v or mrate.get(m)}
    months = sorted((m for m in seen if key(m) < (to.year, to.month)), key=key)
    for label, j in got.items():
        o = j["offenses"]
        act, clr, rates = o["actuals"].get(f"{agency} Offenses", {}), o["actuals"].get(f"{agency} Clearances", {}), o["rates"]
        mrate = rates.get(f"{agency} Offenses", {})
        out[label] = {
            "months": [f"{key(m)[0]}-{key(m)[1]:02d}" for m in months],
            "count": [act.get(m) or 0 for m in months], "cleared": [clr.get(m) for m in months],
            "rate": [mrate.get(m) or 0 for m in months],
            "rate_az": [rates.get("Arizona Offenses", {}).get(m) for m in months],
            "rate_us": [rates.get("United States Offenses", {}).get(m) for m in months],
        }
        pops = j.get("populations", {}).get("population", {})   # the population the agency covers, by month ("MM-YYYY")
        if pops and months:
            by = pops.get(agency) or next(iter(pops.values()), {})
            out["population"] = by.get(months[-1]) if isinstance(by, dict) else by
        out["max_data_date"] = j.get("cde_properties", {}).get("max_data_date")
    print(f"  {agency}: {len(months)} months to {out['violent']['months'][-1] if months else None}")
    out["credit"] = "FBI Uniform Crime Reporting Program, Crime Data Explorer"
    out["licence"] = "Public domain (U.S. federal government work)"
    return out


# ------------------------------------------------------------------ OSM around Sun City West
def centre(el: dict):
    if "lat" in el:
        return [round(el["lon"], 5), round(el["lat"], 5)]
    c = el.get("center")
    return [round(c["lon"], 5), round(c["lat"], 5)] if c else None


def osm() -> dict:
    s, w, n, e = AROUND
    bb = f"({s},{w},{n},{e})"
    q = f"""[out:json][timeout:120];
(
  nwr["leisure"="pitch"]["sport"~"pickleball"]{bb};
  nwr["amenity"~"^(hospital|clinic|police|fire_station|library|community_centre)$"]{bb};
  nwr["leisure"~"^(sports_centre|stadium|recreation_ground)$"]{bb};
  nwr["landuse"="recreation_ground"]["name"]{bb};
);
out center tags;"""
    data = overpass(q)
    kinds = {"pickleball": [], "hospital": [], "clinic": [], "police": [], "fire": [], "library": [], "centre": [], "stadium": []}
    for el in data["elements"]:
        t = el.get("tags", {})
        ll = centre(el)
        if not ll:
            continue
        rec = {"id": f"{el['type'][0]}{el['id']}", "ll": ll, "name": t.get("name") or ""}
        if t.get("leisure") == "pitch":
            rec["courts"] = 1
            kinds["pickleball"].append(rec)
        elif t.get("amenity") == "hospital":
            kinds["hospital"].append(rec)
        elif t.get("amenity") == "clinic":
            kinds["clinic"].append(rec)
        elif t.get("amenity") == "police":
            kinds["police"].append(rec)
        elif t.get("amenity") == "fire_station":
            kinds["fire"].append(rec)
        elif t.get("amenity") == "library":
            kinds["library"].append(rec)
        elif t.get("leisure") == "stadium":
            kinds["stadium"].append(rec)
        else:
            if rec["name"]:
                kinds["centre"].append(rec)
    print("  OSM:", ", ".join(f"{k} {len(v)}" for k, v in kinds.items()))
    return {"bbox": [w, s, e, n], "places": kinds, "credit": "© OpenStreetMap contributors", "licence": "ODbL 1.0", "fetched": now()}


# ------------------------------------------------------------------ golf courses for the Phoenix region
def ring_area(r) -> float:
    a = 0.0
    for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


def stitch(parts: list) -> list:
    """multipolygon member ways → closed rings (ways that share end points are joined, reversed where needed)"""
    parts = [p[:] for p in parts if len(p) >= 2]
    rings = []
    while parts:
        cur = parts.pop(0)
        grew = True
        while cur[0] != cur[-1] and grew:
            grew = False
            for i, p in enumerate(parts):
                if p[0] == cur[-1]:
                    cur += p[1:]
                elif p[-1] == cur[-1]:
                    cur += p[-2::-1]
                elif p[-1] == cur[0]:
                    cur = p[:-1] + cur
                elif p[0] == cur[0]:
                    cur = p[:0:-1] + cur
                else:
                    continue
                parts.pop(i)
                grew = True
                break
        if cur[0] != cur[-1]:
            cur.append(cur[0])
        rings.append(cur)
    return rings


def golf() -> None:
    s, w, n, e = METRO
    q = f"""[out:json][timeout:180];
(way["leisure"="golf_course"]({s},{w},{n},{e}); relation["leisure"="golf_course"]({s},{w},{n},{e}););
out geom;"""
    data = overpass(q, timeout=180)
    courses, geo = [], []
    kx = math.cos(math.radians(33.5)) * 111.32
    for el in data["elements"]:
        t = el.get("tags", {})
        name = t.get("name")
        if not name or "disc" in name.lower() or t.get("golf") == "disc":
            continue
        rings = []
        if el["type"] == "way" and el.get("geometry"):
            rings = [[[round(p["lon"], 5), round(p["lat"], 5)] for p in el["geometry"]]]
        elif el["type"] == "relation":
            rings = stitch([[[round(p["lon"], 5), round(p["lat"], 5)] for p in m["geometry"]] for m in el.get("members", []) if m.get("role") in ("outer", "") and m.get("geometry")])
        rings = [r for r in rings if len(r) >= 4]
        if not rings:
            continue
        area_km2 = sum(ring_area([[x * kx, y * 111.32] for x, y in r]) for r in rings)
        if area_km2 < 0.02:   # a putting green or a range tagged as a course
            continue
        holes = int(t["holes"]) if str(t.get("holes", "")).isdigit() else None
        par_s = str(t.get("par") or t.get("golf:par") or "")
        par = int(par_s) if par_s.isdigit() else None
        if not holes and str(t.get("golf:course", "")).startswith("9"):
            holes = 9
        low = name.lower()
        kind = "executive" if ("executive" in low or (par and par < 66 and (holes or 18) >= 18)) else "short" if ("par 3" in low or "pitch" in low or (par and par <= 30)) else "full"
        if kind == "full" and area_km2 < 0.25 and not holes:
            kind = "executive"
        big = max(rings, key=lambda r: ring_area(r))
        cx = sum(p[0] for p in big) / len(big)
        cy = sum(p[1] for p in big) / len(big)
        cid = f"phoenix-{el['type'][0]}{el['id']}"
        courses.append({"id": cid, "osm": [el["type"], el["id"]], "region": "phoenix", "name": name, "kind": kind,
                        "holes_expected": holes or (9 if kind == "short" else 18), "lat": round(cy, 5), "lon": round(cx, 5),
                        "area_ha": round(area_km2 * 100, 1)})
        # outline simplified for the map (every 4th vertex on long rings, ~10 m precision)
        simp = [[[round(x, 4), round(y, 4)] for x, y in (r if len(r) < 40 else r[::4] + [r[0]])] for r in rings]
        geo.append({"id": cid, "outline": [[r] for r in simp] if len(simp) > 1 else [simp[0]]})
    # one course mapped as several areas (front and back nines): keep the largest per name
    best = {}
    for c in courses:
        k = c["name"].lower()
        if k not in best or c["area_ha"] > best[k]["area_ha"]:
            best[k] = c
    keep = {c["id"] for c in best.values()}
    courses = sorted((c for c in courses if c["id"] in keep), key=lambda c: c["name"])
    geo = [g for g in geo if g["id"] in keep]
    meta = {"generated": now(), "source": "© OpenStreetMap contributors (leisure=golf_course)", "licence": "ODbL 1.0"}
    (OUT / "golf_courses.json").write_text(json.dumps({**meta, "courses": courses}, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (OUT / "golf_geo.json").write_text(json.dumps({**meta, "courses": geo}, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"  golf: {len(courses)} courses ({sum(c['kind'] == 'full' for c in courses)} full) · golf_geo.json {(OUT / 'golf_geo.json').stat().st_size // 1024} KB")


# ------------------------------------------------------------------ transit near Sun City West (no network: the published GTFS files)
VM = OUT.parent / "blink" / "agencies" / "valleymetro"
HOME = (-112.357, 33.671)


def transit() -> dict:
    """the Valley Metro stops nearest Sun City West (within 12 km) with each route's weekday departures, from the
    published GTFS digest (pipelines/blink/agencies.py; Valley Metro GTFS via the City of Phoenix Open Data portal, ODC-BY)"""
    st = json.loads((VM / "stops.json").read_text(encoding="utf-8"))
    net = json.loads((VM / "network.json").read_text(encoding="utf-8"))
    kx = math.cos(math.radians(HOME[1])) * 111.32
    near = []
    for sid, name, lat, lon, code, routes in st["stops"]:
        d = math.hypot((lon - HOME[0]) * kx, (lat - HOME[1]) * 111.32)
        if d > 12:
            continue
        rs = {}
        for ri, _dir, wd, sa, su in routes:
            r = net["routes"][ri]
            x = rs.setdefault(r["s"], {"route": r["s"], "name": r["l"], "weekday": 0, "sat": 0, "sun": 0})
            x["weekday"] += wd[0] if wd else 0
            x["sat"] += sa[0] if sa else 0
            x["sun"] += su[0] if su else 0
        near.append({"id": sid, "name": name, "ll": [lon, lat], "km": round(d, 2), "routes": list(rs.values())})
    near.sort(key=lambda x: x["km"])
    # one row per stop name (both directions of a street share a name)
    seen, rows = set(), []
    for x in near:
        if x["name"] in seen:
            continue
        seen.add(x["name"])
        rows.append(x)
    print(f"  transit: {len(rows)} stop names within 12 km; nearest {rows[0]['name']} {rows[0]['km']} km" if rows else "  transit: none")
    return {"stops": rows[:40], "within_km": 12, "generated_from": st.get("generated"), "credit": st.get("credit")}


def main(what: str = "all") -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    d = load()
    if what in ("census", "all"):
        d["census"] = census()
    if what in ("safety", "all"):
        d["safety"] = safety()
    if what in ("osm", "all"):
        d["osm"] = osm()
    if what in ("transit", "all"):
        d["transit"] = transit()
    if what in ("census", "safety", "osm", "transit", "all"):
        save(d)
    if what in ("golf", "all"):
        golf()


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "all")
