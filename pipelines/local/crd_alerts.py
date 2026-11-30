"""CRD alerts (Capital Regional District: regional parks and trails, water, landfill) for Open Places.

  python -m pipelines.local.crd_alerts

Reads the CRD's public alerts list (https://www.crd.ca/news/alerts, one HTML page, ~25 items) and writes
site/public/data/local/crd_alerts.json: title, status, published and updated times, the one-line key message the CRD
shows in the list, a link to the alert, and a coarse kind (trail, park, water, other) plus the trails it names.

Terms: crd.ca has a disclaimer only (no licence, no limits on reuse; robots.txt allows /news/). Under the project rule
of 2026-11-29 (no licence stated = usable for this personal, non-commercial project) the list is shown, credited
"Capital Regional District · no licence stated · non-commercial use". One request per run (daily); the alert pages
themselves are not fetched. A failed run keeps the last snapshot.
"""
from __future__ import annotations

import html
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "site" / "public" / "data" / "local" / "crd_alerts.json"
URL = "https://www.crd.ca/news/alerts"
UA = {"User-Agent": "openplaces (personal, non-commercial open-data dashboard)"}
TRAILS = {"galloping goose": "goose", "lochside": "lochside", "e&n": "en", "e & n": "en"}


def text(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def parse(page: str) -> list[dict]:
    rows = page.split('<div class="views-row">')[1:]
    out = []
    for r in rows:
        a = re.search(r'<h3><a href="([^"]+)"[^>]*>(.*?)</a></h3>', r, re.S)
        if not a:
            continue
        status = re.search(r'views-field-field-status.*?<span class="field-content">(.*?)</span>', r, re.S)
        pub = re.search(r'views-field-created.*?<time datetime="([^"]+)"', r, re.S)
        upd = re.search(r'views-field-changed-1.*?<time datetime="([^"]+)"', r, re.S)
        msg = re.search(r'views-field-field-key-message.*?<div class="field-content">(.*?)</div></div>', r, re.S)
        title = text(a.group(2))
        low = title.lower()
        trails = sorted({v for k, v in TRAILS.items() if k in low})
        kind = "trail" if trails or "trail" in low else "park" if "park" in low or "beach" in low or "lake" in low \
            else "water" if any(w in low for w in ("water", "boil", "algae")) else "other"
        out.append({"title": title, "url": "https://www.crd.ca" + a.group(1) if a.group(1).startswith("/") else a.group(1),
                    "status": text(status.group(1)) if status else None, "published": pub.group(1) if pub else None,
                    "updated": upd.group(1) if upd else None, "message": text(msg.group(1))[:280] if msg else None,
                    "kind": kind, "trails": trails})
    return out


def main() -> int:
    try:
        r = requests.get(URL, headers=UA, timeout=60)
        r.raise_for_status()
        items = parse(r.text)
        if not items:
            raise RuntimeError("no alerts parsed (page layout changed?)")
    except Exception as exc:                       # keep yesterday's file
        print(f"crd alerts: {type(exc).__name__}: {exc} (last snapshot kept)")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "source": "Capital Regional District alerts",
        "url": URL, "licence": "no licence stated · non-commercial use",
        "credit": "Capital Regional District (crd.ca alerts) · no licence stated · non-commercial use",
        "items": items}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"crd alerts: {len(items)} items ({sum(i['kind'] == 'trail' for i in items)} trail, "
          f"{sum('goose' in i['trails'] for i in items)} Galloping Goose) -> {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
