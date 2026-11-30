"""Community event calendars for the Open Places Events page (Greater Victoria): titles, dates and links only.

  python -m pipelines.events.calendars          (also run by `python -m pipelines.events.build`)

Writes site/public/data/events/calendar_crd.json for the next 30 days:
  {generated, region, days, sources: [{id, name, url, terms, ok, n, error?}], events: [{title, start, end, all_day, venue, url, source}]}

What is kept: the event's title as published, its start and end (local time, ISO without offset), whether it runs all day,
a venue *name* (anything that starts with a house number is dropped, so no private addresses), the link to the
organiser's own page and the source id. No descriptions, images, organisers' or staff names, categories or marks.

Sources (each read once a day, a few requests, User-Agent "openplaces"):
  * District of Oak Bay, The Events Calendar REST API (www.oakbay.ca/wp-json/tribe/events/v1/events).
    Terms: oakbay.ca/disclaimer is a disclaimer only (no licence, no restriction on reuse): no licence stated,
    non-commercial use; headlines, dates and links only.
  * City of Langford, Modern Events Calendar RSS (langford.ca/calendar/feed/, mec:startDate / startHour / endDate /
    endHour / location). Terms: langford.ca/disclaimer lets you "display, print and copy … in unaltered form only" and
    forbids redistribution without permission, so, as with Langford's news, titles (unaltered), dates and links only.
Checked and not used (2026-11-29): Greater Victoria Public Library (BiblioCommons gateway answers 410 "Site disabled"),
Art Gallery of Greater Victoria (its WordPress API answers "Not Allowed"), Royal BC Museum (its event posts carry no
dates in the API; the dates are only in the page HTML), City of Victoria, Saanich, Esquimalt, Colwood (no feed found),
Tourism Victoria (no public feed).
"""
from __future__ import annotations

import html
import json
import re
import sys
import time
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "site" / "public" / "data" / "events"
UA = {"User-Agent": "openplaces"}
DAYS = 30
PAUSE = 1.0                                   # seconds between requests to the same host

SOURCES = {
    "oakbay": {"name": "District of Oak Bay", "url": "https://www.oakbay.ca/events/",
               "terms": "No licence stated (oakbay.ca/disclaimer) · non-commercial use · headlines, dates and links only"},
    "langford": {"name": "City of Langford", "url": "https://langford.ca/calendar/",
                 "terms": "© City of Langford: unaltered display only, no redistribution (langford.ca/disclaimer) · headlines, dates and links only"},
}


def clean(s: str | None) -> str:
    s = html.unescape(re.sub(r"<[^>]+>", "", s or ""))
    return re.sub(r"\s+", " ", s).strip()


def venue_name(v: str | None) -> str | None:
    """a venue's name only: drop anything that reads as a street address (a house number first)"""
    v = clean(v)
    if not v or re.match(r"^\d", v):
        return None
    return v.split(",")[0].strip() or None


def get(url: str, params: dict | None = None) -> requests.Response:
    r = requests.get(url, params=params, headers=UA, timeout=45)
    r.raise_for_status()
    return r


def oakbay(d0: date, d1: date) -> list[dict]:
    out, url = [], "https://www.oakbay.ca/wp-json/tribe/events/v1/events"
    params = {"per_page": 50, "start_date": f"{d0} 00:00:00", "end_date": f"{d1} 23:59:59", "status": "publish"}
    for page in range(1, 5):
        j = get(url, {**params, "page": page}).json()
        for e in j.get("events", []):
            v = e.get("venue")
            out.append({"title": clean(e.get("title")), "start": e["start_date"].replace(" ", "T")[:16],
                        "end": (e.get("end_date") or "").replace(" ", "T")[:16] or None, "all_day": bool(e.get("all_day")),
                        "venue": venue_name(v.get("venue") if isinstance(v, dict) else None), "url": e.get("url"), "source": "oakbay"})
        if page >= int(j.get("total_pages") or 1):
            break
        time.sleep(PAUSE)
    return out


def _hm(day: str, hour: str | None) -> tuple[str, bool]:
    """'2026-12-05' + '1:00 pm' → ('2026-12-05T13:00', False); 'All Day' or empty → ('2026-12-05T00:00', True)"""
    m = re.match(r"^\s*(\d{1,2}):(\d{2})\s*([ap])\.?m\.?", (hour or "").lower())
    if not m:
        return f"{day}T00:00", True
    h = int(m.group(1)) % 12 + (12 if m.group(3) == "p" else 0)
    return f"{day}T{h:02d}:{m.group(2)}", False


def langford(d0: date, d1: date) -> list[dict]:
    ns = {"mec": "http://webnus.net/rss/mec/"}
    out, seen = [], set()
    for page in range(1, 6):
        r = requests.get("https://langford.ca/calendar/feed/", params={"paged": page} if page > 1 else None, headers=UA, timeout=45)
        if r.status_code == 404 and page > 1:
            break
        r.raise_for_status()
        items = ET.fromstring(r.content).findall("./channel/item")
        if not items:
            break
        last, before = None, len(out)
        for it in items:
            sd = (it.findtext("mec:startDate", namespaces=ns) or "").strip()
            if not sd:
                continue
            ed = (it.findtext("mec:endDate", namespaces=ns) or sd).strip()
            start, allday = _hm(sd, it.findtext("mec:startHour", namespaces=ns))
            end, _ = _hm(ed, it.findtext("mec:endHour", namespaces=ns))
            link = (it.findtext("link") or "").strip()
            key = (clean(it.findtext("title")), start)
            last = sd
            if key in seen:
                continue
            seen.add(key)
            out.append({"title": key[0], "start": start, "end": None if allday and ed == sd else (f"{ed}T23:59" if allday else end),
                        "all_day": allday, "venue": venue_name(it.findtext("mec:location", namespaces=ns)), "url": link, "source": "langford"})
        if len(out) == before or (last and last > str(d1)):       # the feed repeats its items on later pages
            break
        time.sleep(PAUSE)
    return out


FETCH = {"oakbay": oakbay, "langford": langford}


def build(region: str = "crd") -> dict:
    today = datetime.now().date()
    d0, d1 = today, today + timedelta(days=DAYS)
    events, sources = [], []
    for sid, meta in SOURCES.items():
        try:
            got = FETCH[sid](d0, d1)
            # keep what is on now or starts within the window (multi-day events that began earlier stay while running)
            got = [e for e in got if e["title"] and e["start"][:10] <= str(d1) and (e["end"] or e["start"])[:10] >= str(d0)]
            events += got
            sources.append({"id": sid, **meta, "ok": True, "n": len(got)})
            print(f"  {sid}: {len(got)} events", flush=True)
        except Exception as exc:                        # one calendar down must not sink the other
            sources.append({"id": sid, **meta, "ok": False, "n": 0, "error": f"{type(exc).__name__}: {exc}"[:200]})
            print(f"  {sid}: failed ({exc})", flush=True)
    events.sort(key=lambda e: (e["start"], e["title"]))
    d = {"generated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "region": region, "days": DAYS,
         "note": "Titles, dates and links only, as each organiser publishes them; open the link for details.",
         "sources": sources, "events": events}
    f = OUT / f"calendar_{region}.json"
    if not events and f.exists() and not any(s["ok"] for s in sources):
        print("  every calendar failed: the last snapshot is kept", flush=True)
        return d
    OUT.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(d, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"  {region}: {len(events)} events → {f.relative_to(ROOT)}", flush=True)
    return d


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    build()
