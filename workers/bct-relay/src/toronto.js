// City of Toronto live feeds for Open Places (place `toronto`). None of these upstreams send CORS headers, so the relay
// reads them, trims them to what the page draws, and caches each answer per Cloudflare location.
//
// Routes (each answer { generated, source, licence, credit, … }):
//   /toronto/roads.json   City road restrictions in effect or starting within 36 h: closures and lane works, with each
//                         one's impact now (the City's currImpact, which follows the daily work window), simplified line
//   /toronto/ferry.json   Toronto Island ferry tickets, the last 2 days in 15-minute buckets (sales and redemptions)
//   /toronto/rinks.json   live status notices for the City's skating rinks (closed for the season, maintenance, …)
//   /toronto/lake.json    Lake Ontario at Toronto (CHS IWLS gauge 13320): 3 days of readings thinned to 15 minutes, and
//                         the 2-day forecast. A fallback only: the page reads IWLS directly (CORS-open) and asks here
//                         when that fails (IWLS answers 500 to some browsers). Open Government Licence – Canada.
//
// Upstream calls: at most one per ttl per location while anyone watches (roads 5 min, ferry 5 min, rinks 10 min).
// Licence: Open Government Licence – Toronto (https://open.toronto.ca/open-data-licence/), credited, no City marks.
// The road restrictions host (Akamai) answers 403 to a bare "openplaces" User-Agent, so this one sends a browser-shaped UA
// that still names the project.

const LICENCE = "Open Government Licence – Toronto";
const CREDIT = "Contains information licensed under the Open Government Licence – Toronto.";
const ROADS = "https://secure.toronto.ca/opendata/cart/road_restrictions/v3?format=json";
const FERRY = "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/datastore_search?resource_id=0da005de-270d-49d1-b45b-32e2e777a381&limit=192&sort=Timestamp%20desc";
const RINKS = "https://www.toronto.ca/data/parks/live/skate_allupdates.json";
const UA = { "User-Agent": "openplaces toronto-relay" };
const UA_ROADS = { "User-Agent": "Mozilla/5.0 (compatible; openplaces toronto-relay)", Accept: "application/json" };
const TTL = { "roads.json": 300, "ferry.json": 300, "rinks.json": 600, "lake.json": 360 };
const IWLS = "https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/5cebf1e43d0f4a073c4bc3e5/data";

async function getJSON(url, headers) {
  const r = await fetch(url, { headers, redirect: "follow" });
  if (!r.ok) { const e = new Error(`upstream ${new URL(url).host} returned ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}

// ------------------------------------------------------------------ road restrictions
const r5 = (v) => Math.round(v * 1e5) / 1e5;
/** "[-79.39,43.65],[-79.38,43.66]" → [[lon, lat], …], thinned to at most n points (first and last kept) */
function line(s, n = 20) {
  if (!s) return null;
  const pts = [...String(s).matchAll(/\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]/g)].map((m) => [r5(+m[1]), r5(+m[2])]);
  if (pts.length < 2) return null;
  if (pts.length <= n) return pts;
  const step = (pts.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => pts[Math.round(i * step)]);
}
/** "Toronto Water" out of the City's {"tabledata":[{"Option":"Toronto Water"…}]} cell, else the plain text */
const option = (s) => { if (!s) return null; const m = /"Option"\s*:\s*"([^"]+)"/.exec(s); return m ? m[1] : String(s).slice(0, 60); };
const DAYS = [["scheduleMonday", "Mon"], ["scheduleTuesday", "Tue"], ["scheduleWednesday", "Wed"], ["scheduleThursday", "Thu"], ["scheduleFriday", "Fri"], ["scheduleSaturday", "Sat"], ["scheduleSunday", "Sun"]];
function hours(e) {
  if (e.scheduleEveryday) return `${e.workPeriod || "Daily"} ${e.scheduleEveryday}`;
  const d = DAYS.filter(([k]) => e[k]).map(([k, n]) => `${n} ${e[k]}`);
  return d.length ? d.join(", ") : e.workPeriod || null;
}
export function trimRoads(j, now = Date.now()) {
  const list = Array.isArray(j?.Closure) ? j.Closure : [];
  const until = now + 36 * 3600e3;
  const out = [];
  for (const e of list) {
    const start = +e.startTime || null, end = +e.endTime || null;
    if (e.expired === 1 || (end && end < now) || (start && start > until)) continue;
    // what the page uses: in effect now, any full closure, any high-impact work, anything on an expressway (the rest,
    // mostly low-impact work on local roads outside its daily window, would only weigh the answer down)
    const imp = e.currImpact || "None";
    if (imp === "None" && e.type !== "ROAD_CLOSED" && e.maxImpact !== "High" && !/Expressway/.test(e.roadClass || "")) continue;
    const lat = +e.latitude, lon = +e.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({
      id: e.id, road: e.road || null, name: e.name || null, closed: e.type === "ROAD_CLOSED", both: e.directionsAffected === "BOTH_DIRECTIONS",
      cls: e.roadClass || null, now: e.currImpact || "None", max: e.maxImpact || null, start, end, hours: hours(e),
      desc: String(e.description || "").replace(/^Toronto-TMC:\s*/, "").replace(/\s+/g, " ").trim().slice(0, 180) || null,
      by: option(e.workEventType) || option(e.permitType), event: e.specialEvent === "Yes", ll: [r5(lon), r5(lat)], line: line(e.geoPolyline),
      updated: +e.lastUpdated || null,
    });
  }
  return out;
}

// ------------------------------------------------------------------ ferry tickets
export function trimFerry(j) {
  const rows = j?.result?.records || [];
  return rows.map((r) => [r.Timestamp, +r["Sales Count"] || 0, +r["Redemption Count"] || 0]).filter((r) => r[0]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// ------------------------------------------------------------------ rinks
export function trimRinks(j) {
  const out = [];
  for (const [k, v] of Object.entries(j?.locations || {})) {
    const id = +String(k).replace(/^id_/, "");
    for (const x of Array.isArray(v) ? v : []) out.push({ id: x.LocationID ?? id, asset: x.AssetID ?? null, name: x.AssetName || null, type: x.Type || null, status: x.Status ?? null,
      reason: x.Reason || null, note: String(x.Comments || "").replace(/\s+/g, " ").trim().slice(0, 240) || null, posted: x.PostedDate || null, from: x.SeasonStart || null, to: x.SeasonEnd || null });
  }
  return { locations: Object.keys(j?.locations || {}).length, notices: out };
}

/** the route: file name → { body, ttl } | null (not found). Answers are kept in Cloudflare's cache for their ttl, so
 *  every viewer at a location shares one upstream call. */
export async function torontoRoute(file, ctx) {
  const ttl = TTL[file]; if (!ttl) return null;
  const cache = globalThis.caches?.default, key = new Request(`https://toronto-relay.cache/${file}`);
  const hit = cache && (await cache.match(key));
  if (hit) return { ttl, body: await hit.json() };
  const r = await build(file, ttl);
  if (cache) ctx?.waitUntil?.(cache.put(key, new Response(JSON.stringify(r.body), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}` } })));
  return r;
}
async function build(file, ttl) {
  const base = { generated: new Date().toISOString(), licence: LICENCE, credit: CREDIT };
  if (file === "roads.json") {
    const items = trimRoads(await getJSON(ROADS, UA_ROADS));
    return { ttl, body: { ...base, source: "City of Toronto road restrictions (v3)", count: items.length, items } };
  }
  if (file === "ferry.json") {
    const rows = trimFerry(await getJSON(FERRY, UA));
    return { ttl, body: { ...base, source: "City of Toronto, Toronto Island Ferry Ticket Counts", fields: ["time", "sales", "redemptions"], rows } };
  }
  if (file === "lake.json") {
    const now = Date.now(), iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
    const [o, f] = await Promise.all([getJSON(`${IWLS}?time-series-code=wlo&from=${iso(now - 3 * 864e5)}&to=${iso(now)}`, UA),
      getJSON(`${IWLS}?time-series-code=wlf&from=${iso(now - 36e5)}&to=${iso(now + 2 * 864e5)}`, UA).catch(() => [])]);
    const rows = (xs) => (Array.isArray(xs) ? xs : []).filter((x) => x.value != null).map((x) => [x.eventDate, x.value]);
    const obs = rows(o), last = obs[obs.length - 1];
    return { ttl, body: { ...base, licence: "Open Government Licence – Canada", credit: "Fisheries and Oceans Canada, Canadian Hydrographic Service.", source: "CHS IWLS, Toronto gauge 13320 (water level above chart datum 74.20 m IGLD85)",
      fields: ["time", "metres above chart datum"], obs: [...obs.filter((_, i) => i % 5 === 0 && i !== obs.length - 1), ...(last ? [last] : [])], fc: rows(f) } };
  }
  const r = trimRinks(await getJSON(RINKS, UA));
  return { ttl, body: { ...base, source: "City of Toronto live rink statuses", ...r } };
}
