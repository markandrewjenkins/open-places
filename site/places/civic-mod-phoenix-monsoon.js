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
// Maricopa County's ALERT rain gauges (gis.maricopa.gov, 378 gauges) would show the storms best, but the County publishes
// no licence for them, so they stay planned (docs/metro-phoenix.md).

import { get as cached, nwsPoint, provinceOf } from "./civic-data.js";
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
      : m.err ? "NOAA ACIS didn't answer." : "Loading the season's rain…",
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
  rows.push({ id: "washes", name: "Rivers and washes", on: wet.length > 0, data: true, text: fl.data ? `${wet.length ? `${wet.length} dry wash${wet.length === 1 ? "" : "es"} running` : "washes dry"}${big[0] ? ` · ${big[0].name.replace(/ (near|below|at) .*/i, "")} ${Math.round(big[0].q)} ft³/s` : ""}` : fl.err ? "USGS didn't answer" : "loading USGS gauges" });
  return { az: true, al, rows, flows: fl.data, flowErr: fl.err, prov: provinceOf(ctx.place) };
}
const PARTS = {
  status: () => ({ kind: "live", text: "Live", long: "Live NWS alerts for dust, flash floods, heat, smoke and freezes; NWS HeatRisk; USGS river and wash gauges (all public domain). Maricopa County's rain gauges carry no licence, so they stay planned." }),
  source: () => "NWS alerts · HeatRisk · USGS gauges",
  main: (d, ctx, h) => ({ title: "Unusual Weather", sub: "The desert's own extremes: heat, dust storms (haboobs), flash floods, wildfire smoke and freezes, from live NWS alerts and HeatRisk, with water in the normally dry washes from USGS gauges.",
    draw: (host) => h.rowsList(host, d.rows.map((r) => [r.name, r.text, 0, { sev: r.live ? 2 : r.on ? 1 : 0, tag: r.live ? "live" : r.data ? "data" : null }])),
    listTitle: "Rivers and Washes", list: (host) => h.rowsList(host, d.flows ? d.flows.slice(0, 10).map((x) => [x.name, `${x.q >= 100 ? Math.round(x.q).toLocaleString() : x.q} ft³/s${x.dry && x.q > 0 ? " · flowing" : ""}`, 0, { title: `USGS ${x.id}, ${x.t ? new Date(x.t).toLocaleString() : ""}` }]) : [[d.flowErr ? "USGS didn't answer" : "Loading USGS gauges…", ""]]) }),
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
export const unusualLede = "Live NWS alerts and HeatRisk for the desert's extremes; dots are USGS river and wash gauges (amber: a normally dry wash running).";
