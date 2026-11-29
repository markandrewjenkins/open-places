// Caltrans traveller information for Open Places (Los Angeles: Vehicle Traffic), from the Commercial Wholesale Web Portal
// (CWWP2, https://cwwp2.dot.ca.gov/). Keyless and CORS-open, but the District 7 lane-closure file is ~10.7 MB of JSON
// served uncompressed (3,500 closures, most of them scheduled for later dates), far too much for a browser to poll. The
// relay fetches it at most once per CACHE_S per Cloudflare location and answers with only what a page draws: closures in
// effect now or starting within AHEAD_H hours, a few fields each (~20 kB). Message signs ride along (in service, with a
// message). Camera stills and the camera list are CORS-open and small enough for the page to read from Caltrans itself.
//
//   /caltrans/d7.json     { district, fetched_epoch, closures: [...], signs: [...], credit }
//
// Terms: Caltrans Conditions of Use (https://dot.ca.gov/conditions-of-use): "in general … public domain"; no charge for
// CWWP2 data ("available for integration into your application"). Credited; no Caltrans marks; no endorsement implied.
// Only District 7 (Los Angeles and Ventura counties) is allowed: the relay is not an open proxy.

const DISTRICTS = { d7: "07" };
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

async function getJSON(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw Object.assign(new Error(`Caltrans returned ${r.status}`), { status: r.status });
  return r.json();
}

/** { body, ttl } for /caltrans/<file>, or null (not found) */
export async function caltransRoute(file, ctx) {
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
