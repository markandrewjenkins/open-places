// EPA AirNow file products for Open Places' Air Quality page (every US place): monitoring stations near a point, and
// the nearest reporting areas' observed and forecast AQI with the agencies' action-day flag (Arizona's High Pollution
// Advisories, California's Spare the Air, …).
//
//   /airnow/near.json?lat=33.45&lon=-112.07[&r=80]   stations within r km (≤ 150) and reporting areas within r + 40 km
//
// Upstream (keyless, public domain; AirNow calls the data preliminary and unvalidated):
//   https://files.airnowtech.org/airnow/YYYY/YYYYMMDD/HourlyAQObs_YYYYMMDDHH.dat   ~1 MB, one per UTC hour (the newest
//       complete hour is tried first, then the two before it)
//   https://files.airnowtech.org/airnow/today/reportingarea.dat                    ~1.4 MB, refreshed through the hour
// Each upstream file is fetched at most once per 20 min per Cloudflare location (caches.default); each answer is cached
// per rounded point for 10 min, so the page costs AirNow two downloads an hour at most. The forecast discussion text is
// left out on purpose (it is signed by the forecaster); the page links the agency's own forecast instead.

const BASE = "https://files.airnowtech.org/airnow";
const UA = { "User-Agent": "openplaces relay (airnow)" };
export const AIRNOW_CREDIT = "EPA AirNow and its partner agencies (public domain); preliminary data, not validated";
const FILE_TTL = 1200, ANSWER_TTL = 600;

async function cachedText(url, ttl, ctx) {
  const cache = globalThis.caches?.default, key = new Request(url);
  const hit = cache && (await cache.match(key));
  if (hit) return hit.text();
  const up = await fetch(url, { headers: UA });
  if (!up.ok) throw Object.assign(new Error(`AirNow ${up.status}`), { status: up.status });
  const text = await up.text();
  if (cache) ctx?.waitUntil?.(cache.put(key, new Response(text, { headers: { "Cache-Control": `public, max-age=${ttl}` } })));
  return text;
}

/** one CSV line with quoted fields */
export function csvLine(s) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur); return out;
}
const kmBetween = (la1, lo1, la2, lo2) => { const r = Math.PI / 180, a = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(a)); };
const num = (v) => (v === "" || v == null || Number.isNaN(+v) ? null : +v);

/** HourlyAQObs CSV → stations within r km of lat/lon (AQI per pollutant, the highest one, the reporting agency) */
export function parseObs(text, lat, lon, r) {
  const lines = text.split(/\r?\n/); const head = csvLine(lines[0]); const ix = Object.fromEntries(head.map((h, i) => [h, i]));
  const out = [];
  for (let k = 1; k < lines.length; k++) {
    if (!lines[k]) continue;
    const f = csvLine(lines[k]), la = num(f[ix.Latitude]), lo = num(f[ix.Longitude]);
    if (la == null || lo == null || Math.abs(la - lat) > 2 || Math.abs(lo - lon) > 2.5) continue;
    const d = kmBetween(lat, lon, la, lo); if (d > r) continue;
    const aqi = { o3: num(f[ix.OZONE_AQI]), pm25: num(f[ix.PM25_AQI]), pm10: num(f[ix.PM10_AQI]), no2: num(f[ix.NO2_AQI]) };
    const vals = Object.entries(aqi).filter(([, v]) => v != null);
    if (!vals.length) continue;
    const [par, top] = vals.sort((a, b) => b[1] - a[1])[0];
    out.push({ id: f[ix.AQSID], name: f[ix.SiteName], lat: la, lon: lo, km: Math.round(d * 10) / 10, aqi: top, par, by: aqi, src: f[ix.DataSource], date: f[ix.ValidDate], time: f[ix.ValidTime], area: f[ix.ReportingArea_PipeDelimited] || null });
  }
  return out.sort((a, b) => a.km - b.km);
}

/** reportingarea.dat (pipe-delimited) → reporting areas within r km: today's observed AQI per pollutant and the
 *  forecast days with their category and action-day flag */
export function parseAreas(text, lat, lon, r) {
  const by = new Map();
  for (const line of text.split(/\r?\n/)) {
    const f = line.split("|"); if (f.length < 15) continue;
    const la = num(f[9]), lo = num(f[10]); if (la == null || lo == null || Math.abs(la - lat) > 2.5 || Math.abs(lo - lon) > 3) continue;
    const d = kmBetween(lat, lon, la, lo); if (d > r) continue;
    const key = `${f[7]}|${f[8]}`;
    let a = by.get(key); if (!a) by.set(key, a = { name: f[7], state: f[8], lat: la, lon: lo, km: Math.round(d * 10) / 10, source: f[16] || "", tz: f[3], obs: [], fc: [] });
    const row = { date: f[1], time: f[2] || null, par: f[11], aqi: num(f[12]), cat: f[13], action: /^y/i.test(f[14]), primary: f[6] === "Y" };
    if (f[5] === "O") a.obs.push(row); else if (f[5] === "F") a.fc.push(row);
  }
  return [...by.values()].sort((a, b) => a.km - b.km).slice(0, 6);
}

const pad = (n) => String(n).padStart(2, "0");
const hourName = (t) => { const d = new Date(t); return { y: d.getUTCFullYear(), day: `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`, h: `${pad(d.getUTCHours())}` }; };

/** the newest hourly observation file that exists (this hour − 1, − 2, − 3) */
async function latestObs(ctx) {
  let err = null;
  for (const back of [1, 2, 3]) {
    const n = hourName(Date.now() - back * 3600e3);
    try { return { text: await cachedText(`${BASE}/${n.y}/${n.day}/HourlyAQObs_${n.day}${n.h}.dat`, FILE_TTL, ctx), hour: `${n.day}${n.h}` }; }
    catch (e) { err = e; if (e.status !== 404 && e.status !== 403) break; }
  }
  throw err || new Error("no AirNow hourly file");
}

export async function airnowRoute(file, q, ctx) {
  if (file !== "near.json") return null;
  const lat = +q.get("lat"), lon = +q.get("lon"), r = Math.min(150, Math.max(10, +q.get("r") || 80));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { body: { error: "lat and lon needed" }, ttl: 60 };
  const la = Math.round(lat * 50) / 50, lo = Math.round(lon * 50) / 50;   // ~2 km grid: the cache key, and close enough for distances
  const cache = globalThis.caches?.default, key = new Request(`https://airnow-cache.local/near?${la},${lo},${r}`);
  const hit = cache && (await cache.match(key));
  if (hit) return { body: await hit.json(), ttl: ANSWER_TTL };
  const [obs, areas] = await Promise.all([latestObs(ctx), cachedText(`${BASE}/today/reportingarea.dat`, FILE_TTL, ctx)]);
  const body = { fetched_epoch: Math.floor(Date.now() / 1000), hour_utc: obs.hour, r_km: r, stations: parseObs(obs.text, la, lo, r), areas: parseAreas(areas, la, lo, r + 40), credit: AIRNOW_CREDIT };
  if (cache) ctx?.waitUntil?.(cache.put(key, new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ANSWER_TTL}` } })));
  return { body, ttl: ANSWER_TTL };
}
