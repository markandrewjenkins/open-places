// AZ511 (Arizona DOT) for Open Places' Vehicle Traffic page in Arizona: traffic events (incidents, closures, roadwork)
// and the camera list. AZ511's developer API needs a free key, which is the owner's to request (az511.com/developers);
// it is read only from the Worker secret AZ511_KEY. Without it every route answers 503 { needs_key: true } and the page
// says so instead of drawing nothing silently.
//
//   /az511/events.json    events, trimmed to what the page draws            (cached 2 min)
//   /az511/cameras.json   cameras with their image URLs                     (cached 6 h)
//
// AZ511 allows 10 calls per 60 s per key; with the caches below the relay makes about 30 event calls and 4 camera calls
// an hour per Cloudflare location. Field names follow AZ511's API v2 documentation (the IBI 511 layout: ID, RoadwayName,
// EventType, Latitude, …); they are read tolerantly because they have not been checked against a live answer yet (no key).

const BASE = "https://az511.com/api/v2/get";
const UA = { "User-Agent": "openplaces relay (az511)" };
export const AZ511_CREDIT = "AZ511, Arizona Department of Transportation";
const TTL = { events: 120, cameras: 6 * 3600 };

const pick = (o, ...ks) => { for (const k of ks) if (o?.[k] != null && o[k] !== "") return o[k]; return null; };
const num = (v) => (v == null || v === "" || Number.isNaN(+v) ? null : +v);
const when = (v) => { if (v == null || v === "") return null; const n = +v; if (Number.isFinite(n)) return new Date(n < 1e11 ? n * 1000 : n).toISOString(); const d = new Date(v); return Number.isNaN(+d) ? null : d.toISOString(); };

export function trimEvent(e) {
  const lat = num(pick(e, "Latitude", "latitude")), lon = num(pick(e, "Longitude", "longitude"));
  if (lat == null || lon == null) return null;
  const full = pick(e, "IsFullClosure", "isFullClosure");
  return {
    id: String(pick(e, "ID", "Id", "id") ?? `${lat},${lon}`), type: pick(e, "EventType", "eventType") || "event", sub: pick(e, "EventSubType", "eventSubType"),
    road: pick(e, "RoadwayName", "roadwayName"), dir: pick(e, "DirectionOfTravel", "directionOfTravel"), text: pick(e, "Description", "description"),
    lanes: pick(e, "LanesAffected", "lanesAffected"), severity: pick(e, "Severity", "severity"), closed: full === true || /^true$/i.test(String(full)),
    lat, lon, lat2: num(pick(e, "LatitudeSecondary")), lon2: num(pick(e, "LongitudeSecondary")),
    start: when(pick(e, "StartDate", "Reported")), end: when(pick(e, "PlannedEndDate", "EndDate")), updated: when(pick(e, "LastUpdated", "Reported")),
  };
}

export function trimCamera(c) {
  const lat = num(pick(c, "Latitude", "latitude")), lon = num(pick(c, "Longitude", "longitude"));
  if (lat == null || lon == null) return null;
  const views = (pick(c, "Views", "views") || []).map((v) => ({ url: pick(v, "Url", "url"), up: !/disabled|off/i.test(String(pick(v, "Status", "status") || "")), name: pick(v, "Description", "description") })).filter((v) => v.url);
  const url = views[0]?.url || pick(c, "Url", "ImageUrl");
  if (!url) return null;
  return { id: String(pick(c, "Id", "ID", "id") ?? `${lat},${lon}`), name: pick(c, "Location", "Name", "Description"), road: pick(c, "Roadway", "RoadwayName"), dir: pick(c, "Direction", "DirectionOfTravel"), lat, lon, url, views: views.length > 1 ? views : undefined };
}

export async function az511Route(file, q, ctx, env = {}) {
  const kind = { "events.json": "events", "cameras.json": "cameras" }[file];
  if (!kind) return null;
  const key = env.AZ511_KEY;
  if (!key) return { status: 503, body: { needs_key: true, key: "AZ511_KEY", note: "AZ511's API needs the owner's free developer key on the relay (Worker secret AZ511_KEY)." }, ttl: 0 };
  const cache = globalThis.caches?.default, ck = new Request(`https://az511-cache.local/${kind}`);
  const hit = cache && (await cache.match(ck));
  if (hit) return { body: await hit.json(), ttl: Math.min(TTL[kind], 300) };
  const up = await fetch(`${BASE}/${kind === "events" ? "event" : "cameras"}?key=${encodeURIComponent(key)}&format=json`, { headers: UA });
  if (!up.ok) return { status: up.status === 401 || up.status === 403 ? 503 : 502, body: { error: `AZ511 ${up.status}`, needs_key: up.status === 401 || up.status === 403 }, ttl: 0 };
  const raw = await up.json();
  const list = (Array.isArray(raw) ? raw : raw?.Items || raw?.items || []).map(kind === "events" ? trimEvent : trimCamera).filter(Boolean);
  const body = { fetched_epoch: Math.floor(Date.now() / 1000), count: list.length, [kind]: list, credit: AZ511_CREDIT };
  if (cache) ctx?.waitUntil?.(cache.put(ck, new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${TTL[kind]}` } })));
  return { body, ttl: Math.min(TTL[kind], 300) };
}
