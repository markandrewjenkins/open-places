"""Build the City of Vancouver traffic camera list with picture URLs for Open Places (python -m pipelines.roads.vancams).

Writes site/public/data/roads/vancams.json:
    {generated, source, licence, credit, terms_url, note, cams: [{id, name, area, ll: [lon, lat], page, views: [{dir, img}]}]}

Sources:
  * Camera list: City of Vancouver Open Data "web-cam-url-links" (Opendatasoft; Open Government Licence – Vancouver):
    id (mapid), name, local area, location and the URL of each camera's page on trafficcams.vancouver.ca.
  * Picture URLs and direction labels: read from each camera page (one request per page, at most one a second). The
    pictures themselves are © City of Vancouver. vancouver.ca's Terms of Use allow non-commercial reproduction when a
    copyright notice and the Terms of Use URL go with the copy, so the page hot-links them with that credit and link.
    No picture is downloaded or stored here.
The list changes rarely: run it weekly at most. A page that fails keeps its previous entry. Page text is data only.
"""
from __future__ import annotations

import json
import re
import sys
import time
from datetime import datetime, timezone
from html import unescape
from pathlib import Path
from urllib.parse import urljoin

import requests

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "site" / "public" / "data" / "roads" / "vancams.json"
LIST = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/web-cam-url-links/exports/json"
UA = {"User-Agent": "openplaces"}
GAP_S = 1.0
TERMS = "https://vancouver.ca/your-government/terms-of-use.aspx"
CREDIT = "© City of Vancouver · non-commercial use (vancouver.ca terms of use)"

# <div class="camera"> <p><strong>North</strong></p> <img src="cameraimages/X.jpg" alt="Name - North" …>
CAM_RE = re.compile(r'<div class="camera">(.*?)</div>', re.S | re.I)
DIR_RE = re.compile(r"<strong>\s*(.*?)\s*</strong>", re.S | re.I)
IMG_RE = re.compile(r'<img[^>]+src="([^"]*cameraimages/[^"]+\.jpe?g)"[^>]*>', re.I)
ALT_RE = re.compile(r'alt="[^"]*-\s*([^"]+)"', re.I)


def views_of(html: str, page: str) -> list[dict]:
    out, seen = [], set()
    blocks = CAM_RE.findall(html) or [html]
    for b in blocks:
        for m in IMG_RE.finditer(b):
            img = urljoin(page, m.group(1))
            if img in seen:
                continue
            seen.add(img)
            d = DIR_RE.search(b)
            a = ALT_RE.search(m.group(0))
            label = re.sub(r"<[^>]+>", "", unescape((d.group(1) if d else "") or (a.group(1) if a else ""))).strip()
            out.append({"dir": label[:40] or None, "img": img})
    return out


def main() -> int:
    prev = {}
    if OUT.exists():
        try:
            prev = {c["id"]: c for c in json.loads(OUT.read_text(encoding="utf-8")).get("cams", [])}
        except Exception:
            prev = {}
    rows = requests.get(LIST, headers=UA, timeout=90).json()
    print(f"list: {len(rows)} cameras")
    s = requests.Session()
    s.headers.update(UA)
    cams, failed, last = [], 0, 0.0
    for r in rows:
        cid, page = r.get("mapid"), r.get("url")
        g = r.get("geo_point_2d") or {}
        if not cid or not page or g.get("lon") is None:
            continue
        base = {"id": cid, "name": (r.get("name") or "").strip(), "area": r.get("geo_local_area") or None,
                "ll": [round(g["lon"], 6), round(g["lat"], 6)], "page": page}
        wait = GAP_S - (time.monotonic() - last)
        if wait > 0:
            time.sleep(wait)
        last = time.monotonic()
        try:
            resp = s.get(page, timeout=30)
            resp.raise_for_status()
            views = views_of(resp.text, page)
            if not views:
                raise RuntimeError("no camera images on the page")
        except Exception as e:  # one page down must not sink the rest: keep its previous views
            failed += 1
            print(f"  {cid} {page}: {e}")
            views = (prev.get(cid) or {}).get("views", [])
        cams.append({**base, "views": views})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "source": "City of Vancouver traffic cameras (trafficcams.vancouver.ca); locations from City of Vancouver Open Data "
                  "web-cam-url-links (Open Government Licence – Vancouver)",
        "licence": "Pictures © City of Vancouver: vancouver.ca Terms of Use allow non-commercial reproduction with a copyright "
                   "notice and the Terms of Use URL",
        "credit": CREDIT, "terms_url": TERMS,
        "note": "Images updated about every 10–15 min",
        "cams": cams,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    nv = sum(len(c["views"]) for c in cams)
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cams)} cameras, {nv} views, {failed} page(s) failed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
