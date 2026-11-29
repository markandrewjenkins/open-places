"""Toronto files for Open Places' live pages (place `toronto`).

  python -m pipelines.toronto.live [cams|rinks|roads|all]

Writes site/public/data/toronto/:
  cams.json    the City's traffic cameras (location, roads, picture URL). The pictures themselves load live from
               opendata.toronto.ca in the page (about every 5 minutes); this list changes rarely.
  rinks.json   the City's outdoor artificial ice rinks (location, ward, lit, boards) and, as a fallback snapshot, the
               live status notices (the page reads those live through the relay's /toronto/rinks.json).
  roads.json   a fallback snapshot of the City road restrictions, trimmed like the relay's /toronto/roads.json, for
               when the relay has no /toronto/ routes yet (the page then marks it as published data with its time).
All Open Government Licence – Toronto.
"""
from __future__ import annotations

import json
import re
import sys
import time
from datetime import datetime, timezone

import requests

from .config import CKAN, OUT

UA = "openplaces/0.1 (toronto live files)"
UA_ROADS = "Mozilla/5.0 (compatible; openplaces toronto live files)"   # the road host 403s a bare UA
CREDIT = "Contains information licensed under the Open Government Licence – Toronto."
S = requests.Session()
S.headers["User-Agent"] = UA


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def resource_url(pkg: str, name: str) -> str:
    res = S.get(f"{CKAN}/package_show", params={"id": pkg}, timeout=60).json()["result"]["resources"]
    return next(r["url"] for r in res if r["name"] == name)


def write(name: str, obj: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  wrote {name} ({(OUT / name).stat().st_size / 1024:.0f} kB)", flush=True)


def title(s: str | None) -> str:
    s = (s or "").strip()
    s = s.title() if s.isupper() else s
    return re.sub(r"\b(Ave|St|Rd|Blvd|Dr)\b", lambda m: m.group(1), s)


def cams() -> None:
    g = S.get(resource_url("traffic-cameras", "Traffic Camera List - 4326.geojson"), timeout=120).json()
    out = []
    for f in g["features"]:
        p, geo = f["properties"], f.get("geometry") or {}
        c = geo.get("coordinates")
        if geo.get("type") == "MultiPoint" and c:
            c = c[0]
        if not c or not p.get("IMAGEURL"):
            continue
        out.append([int(p["REC_ID"]), title(p.get("MAINROAD")), title(p.get("CROSSROAD")), round(c[0], 5), round(c[1], 5), p["IMAGEURL"]])
    write("cams.json", {"generated": now_iso(), "source": "City of Toronto traffic cameras", "credit": CREDIT,
                        "fields": ["id", "main", "cross", "lon", "lat", "img"], "cams": out})


def rinks() -> None:
    g = S.get(resource_url("outdoor-artificial-ice-rinks", "Outdoor Artificial Ice Rinks - 4326.geojson"), timeout=120).json()
    sites = []
    for f in g["features"]:
        p, geo = f["properties"], f.get("geometry") or {}
        c = geo.get("coordinates")
        if geo.get("type") == "MultiPoint" and c:
            c = c[0]
        if not c:
            continue
        sites.append({"id": int(p["locationid"]) if p.get("locationid") else None, "name": p.get("Public Name") or p.get("Asset Name"),
                      "park": p.get("Parent Asset Name"), "pad": p.get("Ice Pad Type"), "lit": p.get("Rink is Lit") == "Yes",
                      "boards": p.get("Boards (Ice Rink)") == "Yes", "address": p.get("Address"), "area": p.get("Community Council Area"),
                      "ward": p.get("Ward"), "ll": [round(c[0], 5), round(c[1], 5)]})
    live = S.get("https://www.toronto.ca/data/parks/live/skate_allupdates.json", timeout=60).json()
    notices = []
    for k, v in (live.get("locations") or {}).items():
        for x in v or []:
            notices.append({"id": x.get("LocationID") or int(k[3:]), "asset": x.get("AssetID"), "name": x.get("AssetName"), "type": x.get("Type"),
                            "status": x.get("Status"), "reason": x.get("Reason"), "note": re.sub(r"\s+", " ", x.get("Comments") or "").strip()[:240] or None,
                            "posted": x.get("PostedDate"), "from": x.get("SeasonStart"), "to": x.get("SeasonEnd")})
    write("rinks.json", {"generated": now_iso(), "source": "City of Toronto outdoor artificial ice rinks + live rink statuses", "credit": CREDIT,
                         "sites": sites, "live": {"generated": now_iso(), "locations": len(live.get("locations") or {}), "notices": notices}})


def line(s: str | None, n: int = 20):
    pts = [[round(float(a), 5), round(float(b), 5)] for a, b in re.findall(r"\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]", s or "")]
    if len(pts) < 2:
        return None
    if len(pts) <= n:
        return pts
    step = (len(pts) - 1) / (n - 1)
    return [pts[round(i * step)] for i in range(n)]


def option(s: str | None):
    if not s:
        return None
    m = re.search(r'"Option"\s*:\s*"([^"]+)"', s)
    return m.group(1) if m else s[:60]


def roads() -> None:
    r = requests.get("https://secure.toronto.ca/opendata/cart/road_restrictions/v3?format=json", headers={"User-Agent": UA_ROADS, "Accept": "application/json"}, timeout=120)
    r.raise_for_status()
    now = time.time() * 1000
    items = []
    for e in r.json().get("Closure", []):
        start, end = int(e.get("startTime") or 0) or None, int(e.get("endTime") or 0) or None
        if e.get("expired") == 1 or (end and end < now) or (start and start > now + 36 * 3600e3):
            continue
        imp = e.get("currImpact") or "None"
        if imp == "None" and e.get("type") != "ROAD_CLOSED" and e.get("maxImpact") != "High" and "Expressway" not in (e.get("roadClass") or ""):
            continue
        try:
            lat, lon = float(e["latitude"]), float(e["longitude"])
        except (TypeError, ValueError, KeyError):
            continue
        items.append({"id": e.get("id"), "road": e.get("road"), "name": e.get("name"), "closed": e.get("type") == "ROAD_CLOSED",
                      "both": e.get("directionsAffected") == "BOTH_DIRECTIONS", "cls": e.get("roadClass"), "now": imp, "max": e.get("maxImpact"),
                      "start": start, "end": end, "hours": f"{e.get('workPeriod') or 'Daily'} {e['scheduleEveryday']}" if e.get("scheduleEveryday") else e.get("workPeriod"),
                      "desc": re.sub(r"\s+", " ", re.sub(r"^Toronto-TMC:\s*", "", e.get("description") or "")).strip()[:180] or None,
                      "by": option(e.get("workEventType")) or option(e.get("permitType")), "event": e.get("specialEvent") == "Yes",
                      "ll": [round(lon, 5), round(lat, 5)], "line": line(e.get("geoPolyline")), "updated": int(e.get("lastUpdated") or 0) or None})
    write("roads.json", {"generated": now_iso(), "snapshot": True, "source": "City of Toronto road restrictions (v3)", "licence": "Open Government Licence – Toronto",
                         "credit": CREDIT, "count": len(items), "items": items})


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    for name, fn in (("cams", cams), ("rinks", rinks), ("roads", roads)):
        if what in (name, "all"):
            fn()
