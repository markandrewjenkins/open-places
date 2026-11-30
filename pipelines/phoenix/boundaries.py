"""Outlines for the Phoenix region and its municipalities in Open Places (place ids `phoenix`, `sun-city-west`, …).

  python -m pipelines.phoenix.boundaries

Writes site/public/data/phoenix/:
  places.json  the municipalities under `phoenix` in site/places/civic-data.js (Sun City West and Sun City are census-
               designated places; Surprise, El Mirage, Youngtown, Peoria, Glendale, Buckeye, Goodyear and the rest of Maricopa County's
               cities and towns incorporated; Anthem, New River, Sun Lakes, Citrus Park, Rio Verde CDPs), simplified to ~40 m, with their 2020 Census counts
               (POP100 people, HU100 housing units) and land area. properties.name is the Open Places place name, so
               boundaryOf() matches it the same way as the CRD's StatCan file.
  region.json  the Phoenix region's outline: the union of the two 2020 Census urban areas that make up the metro
               ("Phoenix--Mesa--Scottsdale" and "Phoenix West--Goodyear--Avondale"), simplified to ~300 m.

Source: U.S. Census Bureau TIGERweb, Census 2020 vintage (tigerweb.geo.census.gov), public domain (a U.S. federal work).
Boundaries change rarely: run by hand after a census or a CDP redefinition, not daily.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from pipelines.common.http import get_json

TW = "https://tigerweb.geo.census.gov/arcgis/rest/services/Census2020"
OUT = Path(__file__).resolve().parents[2] / "site" / "public" / "data" / "phoenix"
# Open Places place id → (TIGERweb layer, GEOID, the name civic-data.js gives it). Layer 4 incorporated places, 5 CDPs.
PLACES = {
    "sun-city-west": (5, "0470355", "Sun City West"),
    "sun-city": (5, "0470320", "Sun City"),
    "surprise": (4, "0471510", "Surprise"),
    # the northwest Valley around them (basics + outline for now)
    "el-mirage": (4, "0422220", "El Mirage"),
    "youngtown": (4, "0485400", "Youngtown"),
    "peoria": (4, "0454050", "Peoria"),
    "glendale": (4, "0427820", "Glendale"),
    "buckeye": (4, "0407940", "Buckeye"),
    "goodyear": (4, "0428380", "Goodyear"),
    # the rest of Maricopa County: every incorporated city and town, and the main census-designated places
    "phoenix-city": (4, "0455000", "City of Phoenix"),   # "City of": the region is already "Phoenix"
    "mesa": (4, "0446000", "Mesa"),
    "chandler": (4, "0412000", "Chandler"),
    "gilbert": (4, "0427400", "Gilbert"),
    "scottsdale": (4, "0465000", "Scottsdale"),
    "tempe": (4, "0473000", "Tempe"),
    "avondale": (4, "0404720", "Avondale"),
    "queen-creek": (4, "0458150", "Queen Creek"),
    "fountain-hills": (4, "0425300", "Fountain Hills"),
    "paradise-valley": (4, "0452930", "Paradise Valley"),
    "wickenburg": (4, "0482740", "Wickenburg"),
    "tolleson": (4, "0474190", "Tolleson"),
    "litchfield-park": (4, "0441330", "Litchfield Park"),
    "guadalupe": (4, "0430270", "Guadalupe"),
    "cave-creek": (4, "0411300", "Cave Creek"),
    "carefree": (4, "0410180", "Carefree"),
    "gila-bend": (4, "0427050", "Gila Bend"),
    "anthem": (5, "0402430", "Anthem"),
    "new-river": (5, "0449360", "New River"),
    "sun-lakes": (5, "0470530", "Sun Lakes"),
    "citrus-park": (5, "0413820", "Citrus Park"),
    "rio-verde": (5, "0460250", "Rio Verde"),
}
URBAN = ["69184", "69192"]   # Phoenix--Mesa--Scottsdale, Phoenix West--Goodyear--Avondale (2020 urban areas)
CREDIT = "U.S. Census Bureau, TIGERweb (Census 2020)"
LICENCE = "Public domain (U.S. federal government work)"


def query(layer_path: str, where: str, fields: str, offset: float) -> dict:
    return get_json(f"{TW}/{layer_path}/query", {"where": where, "outFields": fields, "outSR": 4326, "maxAllowableOffset": offset,
                                                "geometryPrecision": 5, "f": "geojson"}, min_interval=1.0)


def as_multi(g: dict) -> list:
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    feats = []
    for pid, (layer, geoid, name) in PLACES.items():
        fc = query(f"Places_CouSub_ConCity_SubMCD/MapServer/{layer}", f"GEOID='{geoid}'", "GEOID,NAME,LSADC,POP100,HU100,AREALAND,INTPTLAT,INTPTLON", 0.0004)
        f = fc["features"][0]
        p = f["properties"]
        feats.append({"type": "Feature", "geometry": f["geometry"],
                      "properties": {"id": pid, "geoid": geoid, "name": name, "census_name": p["NAME"], "kind": "CDP" if layer == 5 else "city",
                                     "pop2020": int(p["POP100"]), "hu2020": int(p["HU100"]), "land_km2": round(p["AREALAND"] / 1e6, 2),
                                     "ll": [round(float(p["INTPTLON"]), 4), round(float(p["INTPTLAT"]), 4)]}})
        print(f"  {name}: {p['NAME']} · {int(p['POP100']):,} people (2020)")
    (OUT / "places.json").write_text(json.dumps({"type": "FeatureCollection", "generated": now, "source": CREDIT, "licence": LICENCE,
                                                 "features": feats}, separators=(",", ":")), encoding="utf-8")
    ua = query("Urban/MapServer/0", "GEOID IN (" + ",".join(f"'{g}'" for g in URBAN) + ")", "GEOID,NAME,POP100", 0.003)
    polys = [p for f in ua["features"] for p in as_multi(f["geometry"])]
    names = [f["properties"]["NAME"] for f in ua["features"]]
    pop = sum(int(f["properties"]["POP100"]) for f in ua["features"])
    region = {"type": "FeatureCollection", "generated": now, "source": CREDIT, "licence": LICENCE,
              "features": [{"type": "Feature", "id": "phoenix", "geometry": {"type": "MultiPolygon", "coordinates": polys},
                            "properties": {"id": "phoenix", "name": "Phoenix", "urban_areas": names, "pop2020": pop}}]}
    (OUT / "region.json").write_text(json.dumps(region, separators=(",", ":")), encoding="utf-8")
    for f in ("places.json", "region.json"):
        print(f"wrote {OUT / f} · {(OUT / f).stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
