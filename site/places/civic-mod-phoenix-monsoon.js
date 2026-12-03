// Open Places: Arizona's own weather patterns. The Weather Patterns page gets a Monsoon card (listed in
// civic-mod-hazards.js REGION_CARDS; its hide() drops the Pacific-only atmospheric-river and bomb-cyclone cards for
// Arizona), and Unusual Weather gets Arizona rows (extreme heat, dust storms, flash floods, smoke, freezes) with the
// Valley's rivers and washes from USGS gauges, in place of the NE Pacific sea-temperature and king-tide rows.
//
// Sources (public domain, keyless, CORS-open, called from the browser):
//   NOAA RCC ACIS StnData: daily rain and its 1991–2020 normal at Sky Harbor (PHXthr) for the monsoon season
//     (June 15 to September 30, the NWS definition)
//   NWS point alerts (civic-data nwsPoint): dust, flash-flood, heat, smoke and freeze products in effect here
//   NWS HeatRisk (civic-mod-phoenix-heat.js)
//   USGS Water Services IV: discharge (ft³/s) at the active gauges in the Phoenix area
//   Flood Control District of Maricopa County ALERT gauges (gis.maricopa.gov/flood ArcGIS, keyless, CORS-open): rain at
//     ~378 gauges (10 minutes to 7 days, and the year to date) and stage and flow at ~140 stream gauges, the washes and
//     the Agua Fria among them. Provisional data; the District states a disclaimer but no licence ("no licence stated ·
//     non-commercial use"; Open Places is non-commercial). Fetched on demand, at most once per 10 minutes.

import { get as cached, nwsPoint, provinceOf, km } from "./civic-data.js";
import { heatRisk, HR_NAMES } from "./civic-mod-phoenix-heat.js";

export const covers = (ctx) => provinceOf(ctx.place)?.id === "az";
const json = (u, init) => fetch(u, init).then((r) => { if (!r.ok) throw new Error(`${u.split("?")[0]}: ${r.status}`); return r.json(); });
const inch = (v) => (v === "T" ? 0 : Number.isFinite(+v) ? +v : null);
const mm = (i) => Math.round(i * 25.4);

// ------------------------------------------------------------------ monsoon rain at Sky Harbor
/** this season (or the last one, outside June 15–Sep 30): { year, inSeason, total, normal, full, series: [{ t, v, n }] } */
export function monsoon(ctx) {
  const now = new Date(), y = now.getFullYear(), start = new Date(`${y}-06-15T00:00:00`);
  const year = now >= start ? y : y - 1, end = `${year}-09-30`, today = now.toISOString().slice(0, 10), edate = today < end ? today : end;
  return cached(`acis:monsoon:${year}:${edate}`, () => json("https://data.rcc-acis.org/StnData", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sid: "PHXthr", sdate: `${year}-06-15`, edate, elems: [{ name: "pcpn" }, { name: "pcpn", normal: "1" }] }) }).then((j) => {
      let s = 0, n = 0; const series = [];
      for (const [t, v, nv] of j.data || []) { s += inch(v) ?? 0; n += inch(nv) ?? 0; series.push({ t, v: s, n }); }
      return { year, inSeason: edate === today && today >= `${year}-06-15`, total: s, normal: n, series, wet: (j.data || []).filter(([, v]) => inch(v) >= 0.01).length };
    }), ctx);
}
const STORM_RE = /dust|flash flood|severe thunderstorm|flood (warning|advisory)/i;

/** the Monsoon card for Weather Patterns (civic-mod-hazards.js REGION_CARDS), or null outside Arizona */
export function monsoonCard(ctx) {
  if (!covers(ctx)) return null;
  const m = monsoon(ctx), d = m.data, alert = (nwsPoint(ctx.place.ll, ctx).data || []).map((f) => f.properties.event).find((e) => STORM_RE.test(e));
  const s = alert ? "active" : !d ? (m.err ? "na" : "loading") : d.inSeason ? "watch" : "quiet";
  const vs = d && d.normal ? ` (${Math.round((d.total / d.normal) * 100)}% of normal ${d.normal.toFixed(2)} in)` : "";
  return { id: "monsoon", name: "Monsoon", s, href: "#weather/unusual", key: d ? `${d.total.toFixed(2)} in` : "…",
    sub: alert ? `${alert} in effect (NWS).${d?.inSeason ? ` Season rain at Sky Harbor so far ${d.total.toFixed(2)} in${vs}.` : ""}`
      : d ? (d.inSeason ? `In season (June 15 to September 30). Rain at Sky Harbor so far ${d.total.toFixed(2)} in, ${mm(d.total)} mm${vs}, on ${d.wet} days.`
        : `Out of season (June 15 to September 30). The ${d.year} monsoon brought ${d.total.toFixed(2)} in (${mm(d.total)} mm) to Sky Harbor${vs}, on ${d.wet} days.`)
      : m.err ? "NOAA ACIS isn't answering." : "Loading the season's rain…",
    src: "NOAA ACIS, Sky Harbor (public domain) · NWS alerts (dust, flash flood, severe storms)",
    spark: d?.series.length ? { v: d.series.map((x) => x.v), thr: [d.normal], tip: `season rain at Sky Harbor, ${d.year} (in), against the season's normal` } : null };
}
monsoonCard.v = (ctx) => { if (!covers(ctx)) return ""; const m = monsoon(ctx), a = nwsPoint(ctx.place.ll, ctx); return `${m.data ? 1 : m.err ? 2 : 0}.${a.data ? a.data.length : 0}`; };
monsoonCard.hide = (ctx) => (covers(ctx) ? ["ar", "bomb"] : []);   // Pacific storms: the Atmospheric River card stays for the Pacific Northwest

// ------------------------------------------------------------------ rivers and washes (USGS)
const DRY = new Set(["09512165", "09513860", "09489000"]);   // Salt River at Priest Dr, Skunk Creek, Santa Cruz near Laveen: dry most days
export function flows(ctx) {
  return cached("usgs:phx:flow", () => json(`https://waterservices.usgs.gov/nwis/iv/?${new URLSearchParams({ format: "json", bBox: "-112.60,33.20,-111.50,33.90", parameterCd: "00060", siteStatus: "active" })}`)
    .then((j) => j.value.timeSeries.map((t) => { const s = t.sourceInfo, v = t.values[0]?.value.at(-1), g = s.geoLocation.geogLocation;
      const q = v && +v.value >= 0 ? +v.value : null;
      return { id: s.siteCode[0].value, name: s.siteName.replace(/,? AZ\.?$/i, "").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bBlw\b/g, "below").replace(/\bNr\b/g, "near"),
        ll: [g.longitude, g.latitude], q, t: v?.dateTime || null, dry: DRY.has(s.siteCode[0].value) };
    }).filter((x) => x.q != null).sort((a, b) => b.q - a.q)), ctx);
}

// ------------------------------------------------------------------ Maricopa County's ALERT rain and stream gauges (FCDMC)
const FCD = "https://gis.maricopa.gov/flood/rest/services/ALERT";
export const FCD_CREDIT = "Flood Control District of Maricopa County ALERT gauges (provisional; no licence stated · non-commercial use)";
const inValley = (ctx) => covers(ctx) && km(ctx.place.ll, [-112.07, 33.45]) < 120;   // the District's network: Maricopa County and its edges
const tenMin = () => Math.floor(Date.now() / 6e5);
const fcd = (svc, layer, fields) => json(`${FCD}/${svc}/MapServer/${layer}/query?${new URLSearchParams({ where: "1=1", outFields: fields, outSR: "4326", returnGeometry: "true", f: "json" })}`)
  .then((j) => { if (j.error) throw new Error(j.error.message || "FCDMC error"); return (j.features || []).filter((f) => f.geometry && Number.isFinite(f.geometry.x)); });
const nice = (s) => String(s || "").replace(/\s+/g, " ").trim().replace(/\bR\.\s/g, "River ").replace(/\s@\s/g, " at ").replace(/\bRADAR$/i, "").trim();
/** rain gauges: [{ id, name, ll, h1, d1, d3, d7, ytd, t }] */
export function rainGauges(ctx) {
  return cached(`fcd:rain:${tenMin()}`, () => fcd("RainGaugeMeasurement", 7, "GaugeID,GaugeName,Hour1_Inch,Day1_Inch,Day3_Inch,Day7_Inch,CummulativeYearToDate_Inch,RecordDate")
    .then((fs) => fs.map(({ attributes: a, geometry: g }) => ({ id: a.GaugeID, name: nice(a.GaugeName), ll: [g.x, g.y], h1: a.Hour1_Inch ?? 0, d1: a.Day1_Inch ?? 0, d3: a.Day3_Inch ?? 0, d7: a.Day7_Inch ?? 0, ytd: a.CummulativeYearToDate_Inch, t: a.RecordDate }))), ctx);
}
/** stream gauges: [{ id, name, ll, stage (ft), q (ft³/s), t }] */
export function streamGauges(ctx) {
  return cached(`fcd:stream:${tenMin()}`, () => fcd("StreamGaugeMeasurement", 0, "GaugeID,GaugeName,Stage_Feet,Discharge_CFS,RecordDate")
    .then((fs) => fs.map(({ attributes: a, geometry: g }) => ({ id: a.GaugeID, name: nice(a.GaugeName), ll: [g.x, g.y], stage: a.Stage_Feet, q: a.Discharge_CFS ?? 0, t: a.RecordDate }))), ctx);
}
/** a summary for a place: { rain, wet24, wet7, top, near (nearest rain gauge), flowing, nearStream } or null */
export function countyGauges(ctx) {
  if (!inValley(ctx)) return null;
  const r = rainGauges(ctx), s = streamGauges(ctx);
  if (!r.data && !r.err) return null;
  const rain = r.data || [], st = s.data || [];
  const byKm = (xs) => xs.map((x) => ({ ...x, km: km(x.ll, ctx.place.ll) })).sort((a, b) => a.km - b.km);
  const wet24 = rain.filter((x) => x.d1 > 0), wet7 = rain.filter((x) => x.d7 > 0);
  return { err: r.err && !r.data ? r.err : null, n: rain.length, wet24, wet7, top: [...wet24].sort((a, b) => b.d1 - a.d1)[0] || null, near: byKm(rain)[0] || null,
    streams: st.length, flowing: st.filter((x) => x.q > 0).sort((a, b) => b.q - a.q), nearStream: byKm(st)[0] || null };
}
const fIn = (v) => (v == null ? "—" : `${v.toFixed(2)} in`);

// ------------------------------------------------------------------ Unusual Weather rows for Arizona
const ROWS = [
  { id: "heat", name: "Extreme heat", re: /heat/i },
  { id: "dust", name: "Dust storms", re: /dust/i },
  { id: "flood", name: "Flash floods", re: /flood/i },
  { id: "smoke", name: "Wildfire smoke", re: /smoke|air quality alert/i },
  { id: "freeze", name: "Freeze", re: /freeze|frost/i },
];
function need(ctx) {
  const c = nwsPoint(ctx.place.ll, ctx); if (!c.data && !c.err) return null;
  const al = (c.data || []).map((f) => ({ name: f.properties.event, src: "NWS" })), hr = heatRisk(ctx).data, fl = flows(ctx), wet = fl.data?.filter((x) => x.dry && x.q > 0) || [];
  const m = new Date().getMonth();
  const rows = ROWS.map((r) => {
    const hit = al.find((a) => r.re.test(a.name));
    if (hit) return { ...r, live: true, on: true, text: `${hit.name} (NWS)` };
    if (r.id === "heat") { const top = hr?.slice(0, 3).reduce((a, b) => (b.v > a.v ? b : a), hr[0]); return top && top.v >= 3 ? { ...r, on: true, text: `HeatRisk ${HR_NAMES[top.v].toLowerCase()} within 3 days (NWS)` } : { ...r, on: false, text: hr ? `HeatRisk ${HR_NAMES[top?.v ?? 0].toLowerCase()} for the next 3 days` : "no heat product in effect" }; }
    if (r.id === "flood" && wet.length) return { ...r, on: true, data: true, text: `Water in ${wet.map((x) => x.name).join(", ")} (USGS)` };
    if (r.id === "dust") return { ...r, on: false, text: m >= 5 && m <= 8 ? "none in effect (monsoon season: haboobs most likely)" : "none in effect" };
    if (r.id === "freeze") return { ...r, on: false, text: m >= 10 || m <= 1 ? "none in effect (freeze season: November to February)" : "out of season" };
    return { ...r, on: false, text: "none in effect" };
  });
  const big = fl.data?.filter((x) => !x.dry) || [];
  rows.push({ id: "washes", name: "Rivers and washes", on: wet.length > 0, data: true, text: fl.data ? `${wet.length ? `${wet.length} dry wash${wet.length === 1 ? "" : "es"} running` : "washes dry"}${big[0] ? ` · ${big[0].name.replace(/ (near|below|at) .*/i, "")} ${Math.round(big[0].q)} ft³/s` : ""}` : fl.err ? "USGS isn't answering" : "loading USGS gauges" });
  const cg = countyGauges(ctx);
  if (cg && !cg.err) {
    rows.push({ id: "rain", name: "County rain", on: cg.wet24.length > 0, live: false, data: true,
      text: cg.wet24.length ? `${cg.wet24.length} of ${cg.n} gauges wet in 24 h, most ${fIn(cg.top.d1)}` : cg.wet7.length ? `none in 24 h · ${cg.wet7.length} of ${cg.n} gauges in 7 days` : `none at ${cg.n} gauges in 7 days` });
    if (cg.near) rows.push({ id: "rain-ytd", name: "Rain this year", on: false, data: true, text: `${fIn(cg.near.ytd)} at ${cg.near.name}` });
    rows.push({ id: "streams", name: "County washes", on: cg.flowing.length > 0, data: true,
      text: cg.flowing.length ? `${cg.flowing.length} of ${cg.streams} flowing, top ${Math.round(cg.flowing[0].q)} ft³/s` : `all ${cg.streams} gauges dry` });
  }
  return { az: true, al, rows, flows: fl.data, flowErr: fl.err, prov: provinceOf(ctx.place) };
}
const PARTS = {
  status: () => ({ kind: "live", text: "Live", long: `Live NWS alerts for dust, flash floods, heat, smoke and freezes; NWS HeatRisk; USGS river and wash gauges (all public domain); ${FCD_CREDIT}, every 10 minutes while open.` }),
  source: () => "NWS alerts · HeatRisk · USGS gauges",
  main: (d, ctx, h) => ({ title: "Unusual Weather", sub: "The desert's own extremes: heat, dust storms (haboobs), flash floods, wildfire smoke and freezes, from live NWS alerts and HeatRisk, with water in the normally dry washes from USGS gauges.",
    draw: (host) => h.rowsList(host, d.rows.map((r) => [r.name, r.text, 0, { sev: r.live ? 2 : r.on ? 1 : 0, tag: r.live ? "live" : r.data ? "data" : null }])),
    listTitle: "Rivers and Washes", list: (host) => h.rowsList(host, d.flows ? d.flows.slice(0, 10).map((x) => [x.name, `${x.q >= 100 ? Math.round(x.q).toLocaleString() : x.q} ft³/s${x.dry && x.q > 0 ? " · flowing" : ""}`, 0, { title: `USGS ${x.id}, ${x.t ? new Date(x.t).toLocaleString() : ""}` }]) : [[d.flowErr ? "USGS isn't answering" : "Loading USGS gauges…", ""]]) }),
  extra: () => [],
  detect: (d) => d.rows.filter((r) => r.live && r.id !== "heat").map((r) => ({ id: `az-unusual:${r.id}`, state: true, level: r.id === "flood" || r.id === "dust" ? "warn" : "notice", href: "#weather/unusual", title: r.text.replace(" (NWS)", ""), body: `${r.text} in ${d.prov?.short || "Arizona"}.` })),
};
/** wrap the shared Unusual Weather module: Arizona gets its own rows; elsewhere unchanged */
export function withArizona(def, h) {
  const out = { ...def, at: [...(def.at || []), "az"] };
  out.need = (ctx, ...a) => (covers(ctx) ? need(ctx) : def.need(ctx, ...a));
  out.urgent = (ctx) => (covers(ctx) ? !!need(ctx)?.rows.some((r) => r.live) : def.urgent?.(ctx));
  for (const k of ["status", "source"]) { const orig = def[k]; out[k] = (ctx, ...a) => (covers(ctx) ? PARTS[k](ctx) : orig?.(ctx, ...a)); }
  for (const k of ["main", "extra", "detect"]) { const orig = def[k]; out[k] = (d, ctx, ...a) => (d?.az ? PARTS[k](d, ctx, h) : orig?.(d, ctx, ...a)); }
  return out;
}

// ------------------------------------------------------------------ the Unusual Weather map for Arizona
const fc = (features) => ({ type: "FeatureCollection", features });
export const FLOW_PTS = { id: "az-flow", title: "River and wash gauges", icon: "waves", color: "var(--m-water, var(--s1))", kind: "circle",
  data: (ctx) => { if (!covers(ctx)) return null; const f = flows(ctx).data; if (!f) return null;
    return fc(f.map((x) => ({ type: "Feature", geometry: { type: "Point", coordinates: x.ll }, properties: { id: x.id, title: `${x.name}: ${x.q} ft³/s`, r: 4 + Math.min(10, Math.sqrt(x.q) / 3),
      color: x.dry && x.q > 0 ? "var(--warn)" : "var(--s1)", body: x.dry ? (x.q > 0 ? "Normally dry: flowing now" : "Normally dry") : "River below the dams", meta: `USGS ${x.id} · live` } }))); } };
export const unusualView = (ctx) => (covers(ctx) ? { center: [-112.0, 33.5], zoom: 8.6 } : null);
export const unusualLede = "Live NWS alerts and HeatRisk for the desert's extremes; dots are USGS river and wash gauges (amber: a normally dry wash running) and the County's rain gauges (blue: rain in 7 days) and stream gauges.";
/** FCDMC rain gauges: rain in the past 7 days sizes the dot; dry gauges are small and faint */
export const RAIN_PTS = { id: "az-fcd-rain", title: "County rain gauges", icon: "droplet", color: "var(--s1, #1d8fb3)", kind: "circle", optional: true,
  data: (ctx) => { if (!inValley(ctx)) return null; const r = rainGauges(ctx).data; if (!r) return null;
    return fc(r.map((x) => ({ type: "Feature", geometry: { type: "Point", coordinates: x.ll }, properties: { id: `r${x.id}`, title: `${x.name}: ${fIn(x.d7)} in 7 days`, r: x.d7 > 0 ? 3.5 + Math.min(8, x.d7 * 6) : 2.5,
      color: x.d1 > 0 ? "var(--s1, #1d8fb3)" : x.d7 > 0 ? "color-mix(in srgb, var(--s1, #1d8fb3) 60%, var(--muted))" : "var(--muted)",
      body: `1 h ${fIn(x.h1)} · 24 h ${fIn(x.d1)} · 7 days ${fIn(x.d7)} · this year ${fIn(x.ytd)}`, meta: `FCDMC gauge ${x.id} · ${x.t ? new Date(x.t).toLocaleString([], { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""} · provisional, no licence stated` } }))); } };
/** FCDMC stream gauges: flowing ones amber and sized by flow */
export const STREAM_PTS = { id: "az-fcd-stream", title: "County stream gauges", icon: "waves", color: "var(--warn)", kind: "circle", optional: true,
  data: (ctx) => { if (!inValley(ctx)) return null; const s = streamGauges(ctx).data; if (!s) return null;
    return fc(s.map((x) => ({ type: "Feature", geometry: { type: "Point", coordinates: x.ll }, properties: { id: `s${x.id}`, title: `${x.name}: ${x.q > 0 ? `${x.q} ft³/s` : "dry"}`, r: x.q > 0 ? 4 + Math.min(9, Math.sqrt(x.q) / 3) : 3,
      color: x.q > 0 ? "var(--warn)" : "color-mix(in srgb, var(--warn) 35%, var(--muted))", body: `stage ${x.stage ?? "—"} ft · flow ${x.q} ft³/s`, meta: `FCDMC stream gauge ${x.id} · provisional, no licence stated` } }))); } };
