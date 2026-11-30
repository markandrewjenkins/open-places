// Caltrans traveller information for Open Places (Los Angeles: Vehicle Traffic), from the Commercial Wholesale Web Portal
// (CWWP2, https://cwwp2.dot.ca.gov/). Keyless and CORS-open, but the District 7 lane-closure file is ~10.7 MB of JSON
// served uncompressed (3,500 closures, most of them scheduled for later dates), far too much for a browser to poll. The
// relay fetches it at most once per CACHE_S per Cloudflare location and answers with only what a page draws: closures in
// effect now or starting within AHEAD_H hours, a few fields each (~20 kB). Message signs ride along (in service, with a
// message). Camera stills and the camera list are CORS-open and small enough for the page to read from Caltrans itself.
//
//   /caltrans/d7.json     { district, fetched_epoch, closures: [...], signs: [...], credit }   (also d3, d4, d11)
//   /caltrans/chp.json    { fetched_epoch, incidents: [{ id, type, where, t, lat, lon, closure }], credit }
//
// Terms: Caltrans Conditions of Use (https://dot.ca.gov/conditions-of-use): "in general … public domain"; no charge for
// CWWP2 data ("available for integration into your application"). Credited; no Caltrans marks; no endorsement implied.
// Only Districts 3 (Sacramento), 4 (SF Bay Area), 7 (Los Angeles and Ventura) and 11 (San Diego) are allowed: the relay
// is not an open proxy.
//
// CHP incidents (2026-11-29): Caltrans QuickMap's statewide CHP layer (quickmap.dot.ca.gov/data/chp-only.kml, ~150 kB KML,
// no CORS, ~100 current incidents). It states no licence or terms ("Information courtesy of CHP"); published under the
// owner's rule for unlicensed sources (non-commercial use, credited). The relay keeps only the incident type, the CHP's
// road / cross-street location, the time and the point: the free-text detail lines (which can hold plates and callers'
// words) are dropped here and never reach a page. One QuickMap fetch per CHP_CACHE_S per Cloudflare location.

const DISTRICTS = { d3: "03", d4: "04", d7: "07", d11: "11" };
const CHP_URL = "https://quickmap.dot.ca.gov/data/chp-only.kml";
const CHP_CACHE_S = 120;
export const CHP_CREDIT = "CHP incidents via Caltrans QuickMap (no licence stated · non-commercial use). Not endorsed by the CHP or Caltrans.";
const CACHE_S = 300;           // CWWP2 rewrites the files every few minutes; pages poll every 5 min
const AHEAD_H = 6;
const UA = { "User-Agent": "openplaces relay (caltrans)", Accept: "application/json" };
export const CALTRANS_CREDIT = "Caltrans CWWP2 lane closures and message signs (public domain under the Caltrans Conditions of Use). Not endorsed by Caltrans.";

const num = (v) => (v == null || v === "" || Number.isNaN(+v) ? null : +v);
const fix = (v) => (v == null ? null : Math.round(v * 1e5) / 1e5);
const clean = (s) => (s == null || s === "Not Reported" || s === "NULL" ? "" : String(s).trim());

/** the trimmed closures of one LCS file (exported for tests) */
export function trimClosures(j, now = Date.now() / 1000) {
  const out = [];
  for (const r of j?.data || []) {
    const l = r.lcs || r, c = l.closure || {}, t = c.closureTimestamp || {}, b = l.location?.begin || {}, e = l.location?.end || {};
    const start = num(t.closureStartEpoch), end = t.isClosureEndIndefinite === "true" ? null : num(t.closureEndEpoch);
    if (start == null || (end != null && end < now) || start > now + AHEAD_H * 3600) continue;
    const lat = num(b.beginLatitude), lon = num(b.beginLongitude); if (lat == null || lon == null || !lat || !lon) continue;
    out.push({ id: `${c.closureID || ""}-${c.logNumber || ""}`, route: clean(b.beginRoute), dir: clean(l.location?.travelFlowDirection), from: clean(b.beginLocationName),
      to: clean(e.endLocationName), place: clean(b.beginNearbyPlace), lat: fix(lat), lon: fix(lon), lat2: fix(num(e.endLatitude)), lon2: fix(num(e.endLongitude)),
      facility: clean(c.facility), type: clean(c.typeOfClosure), work: clean(c.typeOfWork), lanes: num(c.lanesClosed), of: num(c.totalExistingLanes),
      delay: num(c.estimatedDelay), start, end, now: start <= now });
  }
  return out.sort((a, b) => (b.now - a.now) || a.start - b.start);
}
/** the trimmed signs of one CMS file: in service, with a message */
export function trimSigns(j) {
  const out = [];
  for (const r of j?.data || []) {
    const s = r.cms || r, loc = s.location || {}, m = s.message || {};
    if (s.inService !== "true") continue;
    const lines = [m.phase1?.phase1Line1, m.phase1?.phase1Line2, m.phase1?.phase1Line3].map(clean).filter(Boolean);
    const lines2 = [m.phase2?.phase2Line1, m.phase2?.phase2Line2, m.phase2?.phase2Line3].map(clean).filter(Boolean);
    const lat = num(loc.latitude), lon = num(loc.longitude); if (lat == null || lon == null || !lat) continue;
    out.push({ id: String(s.index || `${lat},${lon}`), route: clean(loc.route), dir: clean(loc.direction), name: clean(loc.locationName), place: clean(loc.nearbyPlace),
      lat: fix(lat), lon: fix(lon), lines, lines2 });
  }
  return out;
}

// ------------------------------------------------------------------ CHP incidents (QuickMap KML → small JSON)
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const PT = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
/** "Nov 28 2026  9:47PM" (California time) → epoch seconds, or null */
export function pacificEpoch(s) {
  const m = /([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP])M/.exec(s || ""); if (!m || MON[m[1]] == null) return null;
  const guess = Date.UTC(+m[3], MON[m[1]], +m[2], (+m[4] % 12) + (m[6] === "P" ? 12 : 0), +m[5]);
  const p = Object.fromEntries(PT.formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - guess;   // California minus UTC, ms
  return Math.round((guess - off) / 1000);
}
const r3 = (v) => Math.round(v * 1000) / 1000;
const unent = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
/** the incidents of one QuickMap CHP KML: type, location, time and point only (no free-text details); exported for tests */
export function trimCHP(kml) {
  const out = [];
  for (const pm of String(kml || "").split("<Placemark>").slice(1)) {
    const id = /CHP Incident\s+([0-9A-Z]+)/.exec(pm)?.[1];
    const type = unent(/class="iw-title">([^<]*)</.exec(pm)?.[1]);
    const first = /class="iw-text">([^<]*)<br\s*\/?>([^<]*)<\/p>/.exec(pm);   // "Nov 28 2026  9:47PM <br> Riosa Rd / Daley Rd"
    const ll = /<coordinates>\s*(-?[\d.]+),\s*(-?[\d.]+)/.exec(pm);
    if (!id || !type || !ll) continue;
    // a house number becomes its hundred block ("9681 Harle Ave" → "9600 block Harle Ave"); "Media Log" is a placeholder
    const where = unent(first?.[2]).replace(/^media log$/i, "").replace(/^(\d+)(\d\d)\s+/, (m, a) => `${a}00 block `);
    out.push({ id, center: id.replace(/^\d+/, "").replace(/\d+$/, "").slice(0, 2), type, where, t: pacificEpoch(first?.[1]),
      lat: r3(+ll[2]), lon: r3(+ll[1]), closure: /#full-closure/.test(pm) || /^CLOSURE/i.test(type) });   // points to ~100 m
  }
  return out.sort((a, b) => (b.t || 0) - (a.t || 0));
}
async function chpRoute(ctx) {
  const cache = globalThis.caches?.default, key = new Request("https://caltrans.cache/chp.json");
  const hit = cache && (await cache.match(key));
  if (hit) return { body: await hit.json(), ttl: CHP_CACHE_S };
  const r = await fetch(CHP_URL, { headers: { "User-Agent": "openplaces relay (chp)", Accept: "application/vnd.google-earth.kml+xml, application/xml" } });
  if (!r.ok) throw Object.assign(new Error(`QuickMap returned ${r.status}`), { status: r.status });
  const incidents = trimCHP(await r.text());
  const body = { fetched_epoch: Math.floor(Date.now() / 1000), source_modified: r.headers.get("Last-Modified") || null, count: incidents.length, incidents, credit: CHP_CREDIT };
  if (cache) ctx?.waitUntil?.(cache.put(key, new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${CHP_CACHE_S}` } })));
  return { body, ttl: CHP_CACHE_S };
}

async function getJSON(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw Object.assign(new Error(`Caltrans returned ${r.status}`), { status: r.status });
  return r.json();
}

/** { body, ttl } for /caltrans/<file>, or null (not found) */
export async function caltransRoute(file, ctx) {
  if (file === "chp.json") return chpRoute(ctx);
  const m = /^(d\d+)\.json$/.exec(file || ""); const dd = m && DISTRICTS[m[1]];
  if (!dd) return null;
  const cache = globalThis.caches?.default, key = new Request(`https://caltrans.cache/${m[1]}.json`);
  const hit = cache && (await cache.match(key));
  if (hit) return { body: await hit.json(), ttl: CACHE_S };
  const n = String(+dd);
  const base = `https://cwwp2.dot.ca.gov/data/d${n}`;
  const [lcs, cms] = await Promise.allSettled([getJSON(`${base}/lcs/lcsStatusD${dd}.json`), getJSON(`${base}/cms/cmsStatusD${dd}.json`)]);
  if (lcs.status === "rejected" && cms.status === "rejected") throw lcs.reason;
  const body = { district: +dd, fetched_epoch: Math.floor(Date.now() / 1000), ahead_h: AHEAD_H,
    closures: lcs.status === "fulfilled" ? trimClosures(lcs.value) : null, signs: cms.status === "fulfilled" ? trimSigns(cms.value) : null,
    errors: [lcs, cms].filter((x) => x.status === "rejected").map((x) => String(x.reason?.message || x.reason)), credit: CALTRANS_CREDIT };
  if (cache) ctx?.waitUntil?.(cache.put(key, new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${CACHE_S}` } })));
  return { body, ttl: CACHE_S };
}
