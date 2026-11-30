"""Chandler Police Department calls for service, for Open Places' Police Calls page (civic-mod-scw-calls.js).

  python -m pipelines.phoenix.calls [path/to/calls_for_service.csv]

Chandler PD publishes its calls only as one CSV of every call since late 2021 (data.chandlerpd.com, about 245 MB,
refreshed daily; its REST API answers no rows). The page can't read that in a browser, so this pipeline streams the file
once, keeps the newest two days, and writes site/public/data/phoenix/calls_chandler.json (a few hundred KB at most):

  { "updated", "source", "credit", "rows": [{ "t": epoch ms, "type", "addr", "ll": [lon, lat] | null, "pri" }] }

Privacy: the place-name column (businesses, apartment complexes) and every timing/officer column are dropped. Addresses
are the department's own block-level generalisation ("1100 N Mission Park Bl", "Dobson Rd & Cubs Wy"); points are
rounded to 3 decimals (~100 m). No names. Calls are what people reported or officers saw, not crimes found.

Licence: the site states none (a footer copyright only); Open Places is non-commercial, so it is credited as
"no licence stated · non-commercial use". Polite: one download per run, User-Agent "openplaces". It is heavy (245 MB),
so run it at most once a day (the owner decides whether the daily refresh job runs it). A local CSV path skips the
download.
"""
from __future__ import annotations

import csv
import io
import json
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone

from pipelines.phoenix.scw import OUT, now

URL = "https://data.chandlerpd.com/catalog/calls-for-service/download/csv/"
DEST = OUT / "calls_chandler.json"
AZ = timezone(timedelta(hours=-7))   # Arizona keeps MST all year
KEEP_H = 48


def _addr(s: str | None) -> str:
    """the block-level address, or "" when the call was logged by raw GPS position ("Lat 33° 26 02.13N Long 111° …"):
    that is an exact point, so it is withheld"""
    a = " ".join((s or "").split())
    return "" if re.search(r"^lat\b|\blong\b\W+\d|\d+\.\d+\s*[NSEW]\b", a, re.I) else a


def _rows(stream):
    best: list[dict] = []
    newest = None
    for r in csv.DictReader(stream):
        s = (r.get("call_received_date_time") or "").strip()
        try:
            t = datetime.strptime(s, "%Y-%m-%d %H:%M:%S").replace(tzinfo=AZ)
        except ValueError:
            continue
        if newest and t < newest - timedelta(hours=KEEP_H):
            continue
        if not newest or t > newest:
            newest = t
        try:
            lat, lon = float(r.get("call_latitude") or "nan"), float(r.get("call_longitude") or "nan")
            ll = [round(lon, 3), round(lat, 3)] if 31 < lat < 37 and -115 < lon < -109 else None
        except ValueError:
            ll = None
        typ = (r.get("call_reported_as") or r.get("call_closed_as") or "").strip() or "Unspecified call"
        pri = (r.get("call_priority") or "").strip()
        best.append({"t": int(t.timestamp() * 1000), "type": typ, "addr": _addr(r.get("call_address")), "ll": ll, "pri": int(pri) if pri.isdigit() else None})
    if not newest:
        return []
    cut = int((newest - timedelta(hours=KEEP_H)).timestamp() * 1000)
    return sorted((x for x in best if x["t"] >= cut), key=lambda x: -x["t"])


def main(argv: list[str]) -> None:
    if argv:
        with open(argv[0], encoding="utf-8", errors="replace", newline="") as f:
            rows = _rows(f)
    else:
        req = urllib.request.Request(URL, headers={"User-Agent": "openplaces"})
        with urllib.request.urlopen(req, timeout=300) as resp:
            rows = _rows(io.TextIOWrapper(resp, encoding="utf-8", errors="replace", newline=""))
    if not rows:
        raise SystemExit("no rows read: keeping the old file")
    out = {"updated": now(), "source": URL, "credit": "Chandler Police Department Open Data, Calls for Service (no licence stated · non-commercial use)", "rows": rows}
    DEST.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{DEST.name}: {len(rows)} calls, newest {datetime.fromtimestamp(rows[0]['t'] / 1000, AZ):%Y-%m-%d %H:%M} (Arizona)")


if __name__ == "__main__":
    main(sys.argv[1:])
