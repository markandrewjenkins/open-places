// Open Places · Southern California hazards: the Santa Ana Winds card (Weather Patterns) and the SPC fire weather outlook
// (a map layer on the Wildfires page, any US place). Registered in civic-mod-hazards.js (REGION_CARDS, fireLayers).
//
// Santa Ana winds blow when high pressure over the Great Basin pushes dry air down to the coast. The classic yardstick is the
// sea-level pressure difference between LAX and Daggett (DAG, Mojave Desert): LAX minus DAG of −4 hPa or stronger (offshore)
// is a Santa Ana push, −6 or stronger a strong one. Read here from Open-Meteo's forecast at the two airports (CC BY 4.0; an
// estimate from the model, not an observation), with humidity and gusts at the place, NWS Red Flag / wind alerts at the
// place (public domain) and whether the latest NWS Area Forecast Discussion (Los Angeles or San Diego office) mentions Santa
// Ana winds. SPC's Day 1–2 fire weather outlook (NOAA, public domain) is read from NOAA's map service and shown on the map;
// the card says when the place sits inside an Elevated / Critical area.
// Requests: one Open-Meteo call (3 points) per 60 min, the AFD per 30 min, SPC per 30 min, only while the pages are open.
import * as d3 from "d3";
import { nwsPoint, inGeom, provinceOf, countryOf } from "./civic-data.js";

// ------------------------------------------------------------------ small TTL cache (refetched in the background)
const store = new Map();
function ttl(key, ms, fetcher, ctx) {
  let c = store.get(key);
  if (!c || (Date.now() - c.at > ms && !c.busy)) {
    const old = c;
    c = { data: old?.data ?? null, err: null, at: Date.now(), busy: true, v: (old?.v || 0) };
    store.set(key, c);
    fetcher().then((d) => { c.data = d; c.v++; }, (e) => { c.err = e; c.v++; console.warn(`[la-hazards] ${key}:`, e?.message || e); })
      .finally(() => { c.busy = false; ctx?.refresh?.(); });
  }
  return c;
}
const getJSON = (u, o) => fetch(u, o).then((r) => { if (!r.ok) throw new Error(`${u.split("?")[0]}: ${r.status}`); return r.json(); });
const isUS = (ctx) => countryOf(ctx.place)?.id === "us";

// ------------------------------------------------------------------ SPC fire weather outlook (Day 1 and Day 2)
const SPC = "https://mapservices.weather.noaa.gov/vector/rest/services/fire_weather/SPC_firewx/MapServer";
const SPC_CAT = { 5: ["Elevated", "var(--warn)"], 8: ["Critical", "var(--bad)"], 10: ["Extremely critical", "var(--bad)"] };
const spcDay = (layer) => getJSON(`${SPC}/${layer}/query?${new URLSearchParams({ where: "dn > 0", outFields: "dn,valid,expire", returnGeometry: "true", outSR: "4326", maxAllowableOffset: "0.02", f: "geojson" })}`);
const spcData = (ctx) => ttl("spc", 30 * 60e3, async () => {
  const [d1, d2] = await Promise.all([spcDay(1), spcDay(4)]);
  const tag = (j, day) => (j.features || []).filter((f) => f.geometry && SPC_CAT[f.properties.dn]).map((f) => ({ ...f, properties: { ...f.properties, day } }));
  return [...tag(d1, 1), ...tag(d2, 2)];
}, ctx);
const fSpc = (s) => (s ? d3.utcFormat("%a %-I %p UTC")(d3.utcParse("%Y%m%d%H%M")(s)) : "");
/** the SPC areas covering the place: [{ day, cat }] */
const spcHere = (ctx) => (spcData(ctx).data || []).filter((f) => { try { return inGeom(f.geometry, ctx.place.ll); } catch { return false; } }).map((f) => ({ day: f.properties.day, cat: SPC_CAT[f.properties.dn][0] }));
export const SPC_LAYER = { id: "spc-fire", title: "SPC fire weather outlook", icon: "flame", color: "var(--warn)", kind: "fill", optional: true,
  data: (ctx) => { if (!isUS(ctx)) return null; const fs = spcData(ctx).data; if (!fs?.length) return null;
    return { type: "FeatureCollection", features: fs.map((f, i) => { const [cat, c] = SPC_CAT[f.properties.dn];
      return { type: "Feature", geometry: f.geometry, properties: { id: `spc${i}`, title: `${cat} fire weather · Day ${f.properties.day}`, color: c, fop: f.properties.day === 1 ? 0.22 : 0.12,
        body: `SPC's ${f.properties.day === 1 ? "today" : "tomorrow"} outlook: ${cat.toLowerCase()} fire weather (wind, low humidity and dry fuels), ${fSpc(f.properties.valid)} to ${fSpc(f.properties.expire)}.`,
        meta: "NOAA Storm Prediction Center (public domain)" } }; }) }; } };

// ------------------------------------------------------------------ Santa Ana winds: LAX − DAG pressure, humidity, gusts
const LAX = [-118.41, 33.94], DAG = [-116.79, 34.85];
const SA = -4, SA_STRONG = -6;
/** Southern California (south of about 35.8°N) or the California page itself */
export const socal = (ctx) => !!ctx?.place && provinceOf(ctx.place)?.id === "cal" && (ctx.place.level === "province" || ctx.place.ll[1] < 35.8);
const wxData = (ctx) => { const ll = ctx.place.ll.map((v) => Math.round(v * 100) / 100); return ttl(`sa:wx:${ll}`, 60 * 60e3, async () => {
  const q = new URLSearchParams({ latitude: [LAX[1], DAG[1], ll[1]].join(","), longitude: [LAX[0], DAG[0], ll[0]].join(","), hourly: "pressure_msl,relative_humidity_2m,wind_gusts_10m,wind_direction_10m",
    past_hours: "6", forecast_days: "7", timezone: "UTC", wind_speed_unit: "kmh" });
  const j = await getJSON(`https://api.open-meteo.com/v1/forecast?${q}`);
  const [a, b, p] = j, t = a.hourly.time.map((s) => new Date(`${s}Z`));
  return t.map((x, i) => ({ t: x, g: a.hourly.pressure_msl[i] != null && b.hourly.pressure_msl[i] != null ? a.hourly.pressure_msl[i] - b.hourly.pressure_msl[i] : null,
    rh: p.hourly.relative_humidity_2m[i], gust: p.hourly.wind_gusts_10m[i], dir: p.hourly.wind_direction_10m[i] })).filter((r) => r.g != null);
}, ctx); };
const office = (ctx) => (ctx.place.ll[1] >= 33.7 && ctx.place.ll[0] < -117.6 ? "LOX" : "SGX");
const afdData = (ctx) => { const o = office(ctx); return ttl(`sa:afd:${o}`, 30 * 60e3, async () => {
  const list = await getJSON(`https://api.weather.gov/products/types/AFD/locations/${o}`, { headers: { Accept: "application/ld+json" } });
  const id = list["@graph"]?.[0]?.id; if (!id) return null;
  const p = await getJSON(`https://api.weather.gov/products/${id}`, { headers: { Accept: "application/ld+json" } });
  const txt = String(p.productText || ""), m = /santa\s+ana/i.exec(txt);
  return { o, at: p.issuanceTime ? new Date(p.issuanceTime) : null, santaAna: !!m, n: (txt.match(/santa\s+ana/gi) || []).length };
}, ctx); };

const NE = (d) => d != null && d >= 0 && d <= 110;   // offshore (north-east) wind directions in Southern California
const fT = d3.timeFormat("%a %-I %p"), hpa = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)} hPa`;
const SA_RE = /red flag|fire weather watch|high wind|wind advisory|extreme wind/i;
/** the Santa Ana Winds card for Weather Patterns (civic-mod-hazards.js REGION_CARDS), or null outside Southern California */
export function santaAnaCard(ctx) {
  if (!socal(ctx)) return null;
  const w = wxData(ctx), afd = afdData(ctx), al = nwsPoint(ctx.place.ll, ctx), spc = spcHere(ctx);
  const alerts = (al.data || []).map((f) => f.properties?.event || "").filter((e) => SA_RE.test(e));
  const rows = w.data, now = Date.now();
  if (!rows) return { id: "santaana", name: "Santa Ana Winds", s: w.err ? "na" : "loading", key: "…", sub: w.err ? "Couldn't load the pressure forecast." : "Loading the pressure forecast…", src: SRC };
  const ahead = rows.filter((r) => +r.t >= now - 36e5), cur = ahead[0];
  const low = d3.least(ahead, (r) => r.g), soon = ahead.filter((r) => +r.t <= now + 24 * 36e5);
  const push = ahead.filter((r) => r.g <= SA);
  const rfw = alerts.find((e) => /red flag/i.test(e)), windAl = alerts.find((e) => /wind/i.test(e) && !/red flag|fire weather/i.test(e)), fww = alerts.find((e) => /fire weather watch/i.test(e));
  const s = rfw || (cur && cur.g <= SA) || (windAl && soon.some((r) => r.g <= SA)) ? "active" : push.length || fww || spc.length ? "watch" : "quiet";   // the AFD only informs (it may say "no Santa Ana")
  // the push: its first and strongest hour, the driest and gustiest offshore hour at the place
  const during = push.length ? push : ahead.slice(0, 48), dry = d3.least(during, (r) => r.rh ?? 101), gusty = d3.greatest(during.filter((r) => NE(r.dir)), (r) => r.gust ?? -1);
  const parts = [];
  if (alerts.length) parts.push(`${[...new Set(alerts)].join(", ")} in effect (NWS).`);
  parts.push(push.length ? `${cur && cur.g <= SA ? "Offshore push now" : `Offshore push from ${fT(push[0].t)}`}: LAX−Daggett pressure down to ${hpa(low.g)} ${fT(low.t)} (${low.g <= SA_STRONG ? "a strong Santa Ana" : "Santa Ana range"}: −4 or stronger).`
    : `No Santa Ana push forecast in 7 days: LAX−Daggett pressure lowest ${hpa(low.g)} ${fT(low.t)} (a push: −4 hPa or stronger).`);
  if (dry?.rh != null) parts.push(`Driest ${dry.rh}% humidity ${fT(dry.t)}${gusty?.gust >= 30 ? `; gusts to ${Math.round(gusty.gust)} km/h from the north-east ${fT(gusty.t)}` : ""} here.`);
  if (spc.length) parts.push(`SPC fire weather outlook: ${spc.map((x) => `${x.cat.toLowerCase()} ${x.day === 1 ? "today" : "tomorrow"}`).join(", ")} here.`);
  if (afd.data?.santaAna) parts.push(`NWS ${afd.data.o === "LOX" ? "Los Angeles" : "San Diego"}'s forecast discussion mentions Santa Ana winds.`);
  return { id: "santaana", name: "Santa Ana Winds", s, key: cur ? `LAX−DAG ${hpa(cur.g)}` : "…", sub: parts.join(" "), src: SRC,
    spark: { v: ahead.map((r) => r.g), thr: [SA], zero: true, tip: "LAX minus Daggett sea-level pressure, 7 days (−4 hPa: Santa Ana push)" } };
}
santaAnaCard.v = (ctx) => (socal(ctx) ? [`sa:wx:${ctx.place.ll.map((v) => Math.round(v * 100) / 100)}`, `sa:afd:${office(ctx)}`, "spc"].map((k) => store.get(k)?.v || 0).join(".") : "");
/** a Southern California place below the state: the atmospheric-river card and alert stay for the Pacific Northwest (brief) */
export const socalPlace = (ctx) => socal(ctx) && ctx.place.level !== "province";
santaAnaCard.hide = (ctx) => (socalPlace(ctx) ? ["ar"] : []);
const SRC = "Open-Meteo (CC BY 4.0), estimate · NWS alerts and forecast discussion · SPC outlook (public domain)";
