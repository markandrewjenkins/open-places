// Open Places: EPA AirNow monitoring stations and reporting-area forecasts for every US place (Air Quality page map,
// its panel's lede, and Right Now's air-quality action days such as Arizona's High Pollution Advisories).
//
// Source: AirNow's public file products (files.airnowtech.org; public domain, keyless; AirNow calls the hourly values
// preliminary and unvalidated). The relay's /airnow/near.json (workers/bct-relay/src/airnow.js) trims the two big files
// (the hourly observations, ~1 MB, and the reporting-area forecasts, ~1.4 MB) to what is near the place. Until the
// owner redeploys the relay with that route, the Air Quality page reads the two files itself (CORS-open, ~2.4 MB once a
// session); Right Now only asks the relay, so other pages never pull the big files.

import { get as cached, countryOf, provinceOf, tzOf } from "./civic-data.js";
import { relayURL } from "../src/shared/relay.js";

const FILES = "https://files.airnowtech.org/airnow";
export const AIRNOW_CREDIT = "EPA AirNow and partner agencies (public domain), hourly, preliminary";
const isUS = (ctx) => countryOf(ctx.place)?.id === "us";
const R_KM = 80;

// ------------------------------------------------------------------ parsing (same as the relay's airnow.js)
function csvLine(s) {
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
function parseObs(text, lat, lon, r) {
  const lines = text.split(/\r?\n/), ix = Object.fromEntries(csvLine(lines[0]).map((h, i) => [h, i])), out = [];
  for (let k = 1; k < lines.length; k++) {
    if (!lines[k]) continue;
    const f = csvLine(lines[k]), la = num(f[ix.Latitude]), lo = num(f[ix.Longitude]);
    if (la == null || lo == null || Math.abs(la - lat) > 2 || Math.abs(lo - lon) > 2.5) continue;
    const d = kmBetween(lat, lon, la, lo); if (d > r) continue;
    const by = { o3: num(f[ix.OZONE_AQI]), pm25: num(f[ix.PM25_AQI]), pm10: num(f[ix.PM10_AQI]), no2: num(f[ix.NO2_AQI]) };
    const vals = Object.entries(by).filter(([, v]) => v != null); if (!vals.length) continue;
    const [par, aqi] = vals.sort((a, b) => b[1] - a[1])[0];
    out.push({ id: f[ix.AQSID], name: f[ix.SiteName], lat: la, lon: lo, km: Math.round(d * 10) / 10, aqi, par, by, src: f[ix.DataSource], date: f[ix.ValidDate], time: f[ix.ValidTime], area: f[ix.ReportingArea_PipeDelimited] || null });
  }
  return out.sort((a, b) => a.km - b.km);
}
function parseAreas(text, lat, lon, r) {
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
const fetchText = (u) => fetch(u).then((r) => { if (!r.ok) throw Object.assign(new Error(`AirNow ${r.status}`), { status: r.status }); return r.text(); });
async function direct(lat, lon) {
  let obs = null, hour = null, err = null;
  // the newest complete hour first; an older one when it is missing or (rarely) served without its CORS header
  for (const back of [1, 2, 3, 4]) {
    const d = new Date(Date.now() - back * 3600e3), day = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
    try { obs = await fetchText(`${FILES}/${d.getUTCFullYear()}/${day}/HourlyAQObs_${day}${pad(d.getUTCHours())}.dat`); hour = `${day}${pad(d.getUTCHours())}`; break; }
    catch (e) { err = e; }
  }
  if (!obs) throw err || new Error("no AirNow hourly file");
  const areas = await fetchText(`${FILES}/today/reportingarea.dat`);
  return { fetched_epoch: Math.floor(Date.now() / 1000), hour_utc: hour, r_km: R_KM, stations: parseObs(obs, lat, lon, R_KM), areas: parseAreas(areas, lat, lon, R_KM + 40), credit: AIRNOW_CREDIT, via: "files" };
}
const viaRelay = (lat, lon) => { const base = relayURL(); if (!base) return Promise.reject(new Error("no relay"));
  return fetch(`${base}/airnow/near.json?lat=${lat}&lon=${lon}&r=${R_KM}`).then((r) => { if (!r.ok) throw Object.assign(new Error(`relay ${r.status}`), { status: r.status }); return r.json(); })
    .then((d) => { if (!d?.stations) throw new Error("relay: no stations"); return { ...d, via: "relay" }; }); };

const pt2 = (ctx) => { const [lon, lat] = ctx.place.ll; return [Math.round(lat * 50) / 50, Math.round(lon * 50) / 50]; };
/** the Air Quality page: the relay, else the two files directly → { stations, areas, … } in a civic-data cache cell */
export function airnowNear(ctx) {
  if (!isUS(ctx)) return null;
  const [lat, lon] = pt2(ctx), relay = cached(`an:r:${lat},${lon}`, () => viaRelay(lat, lon), ctx);
  if (!relay.err) return relay;
  const k = `${lat},${lon}`, f = cached(`an:f:${k}`, () => direct(lat, lon), ctx);
  fileCells.set(k, f); return f;
}
const fileCells = new Map();   // the direct-file answers the Air Quality page has asked for (Right Now reuses them)
/** Right Now and the Alert Feed: the relay only (null when it can't answer), or what the Air Quality page already loaded */
function airnowQuiet(ctx) {
  if (!isUS(ctx)) return null;
  const [lat, lon] = pt2(ctx), f = fileCells.get(`${lat},${lon}`);
  return f?.data ? f : cached(`an:r:${lat},${lon}`, () => viaRelay(lat, lon), ctx);
}

// ------------------------------------------------------------------ AQI words and colours (EPA categories)
const PAR = { o3: "ozone", pm25: "PM2.5", pm10: "PM10", no2: "NO₂", OZONE: "ozone", "PM2.5": "PM2.5", PM10: "PM10", NO2: "NO₂", CO: "CO", SO2: "SO₂" };
const CATS = [[50, "Good"], [100, "Moderate"], [150, "Unhealthy for sensitive groups"], [200, "Unhealthy"], [300, "Very unhealthy"], [Infinity, "Hazardous"]];
export const aqiCat = (v) => CATS.find(([m]) => v <= m)[1];
/** the AQI band as a mark as well as a colour (with the number on the map): good filled, moderate a ring, unhealthy ringed dark */
export const aqiMark = (v) => (v <= 50 ? {} : v <= 100 ? { hollow: 1 } : { sc: "var(--ink)", sw: 2.4 });
export const AQI_KEY = [["var(--live, var(--good))", "AQI 0–50 good", ""], ["var(--warn)", "51–100 moderate", "ring"], ["var(--bad)", "101+ unhealthy", "dark"]];
export const aqiColor = (v) => (v <= 50 ? "var(--live, var(--good))" : v <= 100 ? "var(--warn)" : "var(--bad)");
const fc = (features) => ({ type: "FeatureCollection", features });
const pt = (ll, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties });
const stationsOf = (ctx) => airnowNear(ctx)?.data?.stations || null;
/** a station reading's hour at the place: the hourly file's ValidDate (MM/DD/YY or YYYY-MM-DD) and ValidTime are UTC */
export function anLocalTime(x, ctx) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(x.date || ""), q = /^(\d{4})-(\d{2})-(\d{2})/.exec(x.date || ""), [hh, mm] = String(x.time || "").split(":").map(Number);
  const [y, mo, d] = m ? [+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1], +m[2]] : q ? [+q[1], +q[2], +q[3]] : [];
  if (!y || !Number.isFinite(hh)) return x.time ? `${x.time} UTC` : "";
  try { return new Date(Date.UTC(y, mo - 1, d, hh, mm || 0)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: tzOf(ctx.place) || undefined }); }
  catch { return `${x.time} UTC`; }
}
const readings = (s) => Object.entries(s.by).filter(([, v]) => v != null).map(([k, v]) => `${PAR[k]} ${v}`).join(" · ");

export const AN_PTS = { id: "an-st", title: "AirNow stations", icon: "wind", color: "var(--m-air, var(--accent))", kind: "circle",
  data: (ctx) => { const s = stationsOf(ctx); if (!s) return null;
    return fc(s.map((x) => pt([x.lon, x.lat], { id: x.id, title: `${x.name}: AQI ${x.aqi}`, r: 9, color: aqiColor(x.aqi), ...aqiMark(x.aqi),
      body: `${aqiCat(x.aqi)} (${PAR[x.par]}) · ${readings(x)} · ${anLocalTime(x, ctx)}, ${x.src}`, meta: "EPA AirNow · hourly, preliminary" }))); } };
export const AN_LBL = { id: "an-l", title: "AQI values", kind: "label", passive: true, color: "var(--ink)",
  data: (ctx) => { const s = stationsOf(ctx); return s ? fc(s.map((x) => pt([x.lon, x.lat], { title: x.name, label: String(x.aqi) }))) : null; } };

/** the nearest reporting area's forecast rows for today and later, worst pollutant per day */
function forecastDays(a, ctx) {
  if (!a?.fc?.length) return [];
  const tz = tzOf(ctx.place) || undefined;
  let today; try { today = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "2-digit", month: "2-digit", day: "2-digit" }).format(new Date()); } catch { today = null; }
  const key = (s) => { const [m, d, y] = s.split("/"); return `${y.slice(-2)}${m}${d}`; };
  const days = new Map();
  for (const r of a.fc) { if (r.aqi == null && !r.action) continue; if (today && key(r.date) < key(today)) continue;
    const c = days.get(r.date); if (!c || (r.aqi ?? 0) > (c.aqi ?? 0) || r.action) days.set(r.date, { ...r, action: r.action || c?.action }); }
  return [...days.values()].sort((x, y) => key(x.date).localeCompare(key(y.date)));
}
const dayName = (s, ctx) => { const [m, d, y] = s.split("/").map(Number); const t = new Date(Date.UTC(2000 + (y % 100), m - 1, d, 12)); return t.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }); };
const actionName = (ctx) => (provinceOf(ctx.place)?.id === "az" ? "High Pollution Advisory" : "Air quality action day");

/** the Air Quality panel's lede for a US place (stations and forecast, or why there are none) */
export function usAirLede(ctx) {
  const c = airnowNear(ctx), tail = "Chart: PM2.5, ozone and NO₂ from the model (µg/m³); the line is now.";
  if (!c || (!c.data && !c.err)) return `Loading EPA AirNow stations… ${tail}`;
  if (!c.data) return `AirNow's files aren't answering, so the map shows no stations. ${tail}`;
  const s = c.data.stations[0], a = c.data.areas[0], days = forecastDays(a, ctx);
  const st = s ? `Nearest station: ${s.name}, AQI ${s.aqi} (${aqiCat(s.aqi).toLowerCase()}, ${PAR[s.par]}), ${Math.round(s.km)} km; ${c.data.stations.length} within ${R_KM} km. ` : `No AirNow station within ${R_KM} km. `;
  const f = days.length ? `${a.name} forecast (${a.source || "state agency"}): ${days.slice(0, 3).map((r) => `${dayName(r.date, ctx)} AQI ${r.aqi ?? "–"} ${PAR[r.par] || r.par}${r.action ? ` · ${actionName(ctx)}` : ""}`).join("; ")}. ` : "";
  return `${st}${f}${tail}`;
}
export const usAirCredit = (ctx) => `Stations and forecast: ${AIRNOW_CREDIT}${provinceOf(ctx.place)?.id === "az" ? "; Arizona forecasts by ADEQ (azdeq.gov/aqforecast)" : ""} · chart: Open-Meteo air-quality model (CC BY 4.0)`;

// ------------------------------------------------------------------ Right Now: action days, unhealthy air
/** Right Now items for collectAlerts(): { items, checked } for US places, null elsewhere */
export function usAirAlerts(ctx) {
  if (!isUS(ctx)) return null;
  const c = airnowQuiet(ctx);
  if (!c?.data) return { items: [], checked: [["EPA AirNow air quality", c?.err ? (c.err.status === 404 ? "needs relay update" : "error") : "…"]] };
  const p = ctx.place, items = [], a = c.data.areas.find((x) => x.km <= 60 && x.fc.length), lvl = p.level === "muni" ? "muni" : p.level;
  for (const r of forecastDays(a, ctx).slice(0, 2)) {
    if (!r.action && (r.aqi ?? 0) <= 100) continue;
    items.push({ sev: r.action || r.aqi > 150 ? 2 : 1, title: r.action ? actionName(ctx) : `Air quality forecast: ${aqiCat(r.aqi).toLowerCase()}`, where: `${a.name} · ${dayName(r.date, ctx)}`,
      text: `${PAR[r.par] || r.par} forecast AQI ${r.aqi ?? "–"} (${r.cat}), from ${a.source || "the state air agency"} through EPA AirNow.`, src: "AirNow", kind: "live", level: lvl, here: true,
      scaleName: "Air Quality", href: "#air", id: `airnow:${a.name}:${r.date}:${r.action ? "action" : r.cat}` });
  }
  const s = c.data.stations[0];
  if (s && s.km <= 25 && s.aqi > 150) items.push({ sev: 2, title: `Unhealthy air: AQI ${s.aqi}`, where: `${s.name} · ${Math.round(s.km)} km away`, text: `${PAR[s.par]} at the nearest AirNow monitor (hourly, preliminary).`,
    src: "AirNow", kind: "live", level: lvl, here: true, scaleName: "Air Quality", href: "#air", id: `airnow:obs:${s.id}`, geo: { type: "Point", coordinates: [s.lon, s.lat] }, zoom: 11 });
  return { items, checked: [["EPA AirNow air quality", "live"]] };
}
