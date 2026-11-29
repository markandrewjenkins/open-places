// Open Places · Lake Ontario & Flooding (leaf `torlake`, Hazards; place `toronto`).
//   Lake Ontario at Toronto: the Canadian Hydrographic Service's Toronto gauge (IWLS station 13320), a reading every
//     3 minutes, plus its water-level forecast, straight from the browser (keyless, CORS-open). Shown in metres above
//     sea level (IGLD 1985: chart datum 74.20 m + the reading) against the 2017 and 2019 flood peaks (lake-wide
//     published peaks: 75.88 m in May 2017, 75.92 m in June 2019), when the Toronto Islands flooded.
//   Rivers: ECCC real-time hydrometric gauges on the Don, Humber, Highland Creek and Etobicoke Creek (5-minute water
//     level and flow, api.weather.gc.ca, CORS-open), each against its own typical yearly peak (the median of the
//     station's annual maximum water levels, hydrometric-annual-peaks; kept in this browser for 30 days).
// Open Government Licence – Canada. A level near a yearly peak is not a flood warning: TRCA issues those (flood
// messages are not an open feed), so the page says what the gauge shows and links nothing it can't stand behind.
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { isTor, ttlGet, getJSON, torRelay, relayHasToronto, fc, pt, tClock, ago, foot, addTorAlerts } from "./civic-mod-toronto.js";

const OGL_CA = "Open Government Licence – Canada";
const IWLS = "https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/5cebf1e43d0f4a073c4bc3e5/data";
const LAKE_LL = [-79.380286, 43.639771];
const DATUM = 74.2;                      // Lake Ontario chart datum, m IGLD 1985
const PEAKS = [[2019, 75.92, "June 2019"], [2017, 75.88, "May 2017"]];
const HIGH = 75.5, VERY_HIGH = 75.75;    // this page's marks: within about 0.4 m and 0.15 m of the 2017 peak
const GAUGES = [["02HC024", "Don River", "at Todmorden"], ["02HC003", "Humber River", "at Weston"], ["02HC013", "Highland Creek", "near West Hill"], ["02HC030", "Etobicoke Creek", "below the QEW"]];
const HYDRO = "https://api.weather.gc.ca/collections";
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");

// ------------------------------------------------------------------ data
let iwlsDirect = true;   // false once IWLS has turned this browser away (then the relay copy for the session)
function lake(ctx) {
  return ttlGet("tor:lake", 6 * 6e4, async () => {
    const now = Date.now();
    let obs, fc2, via = "direct";
    try {
      if (!iwlsDirect) throw new Error("IWLS turned this browser away earlier");
      [obs, fc2] = await Promise.all([
        getJSON(`${IWLS}?time-series-code=wlo&from=${iso(now - 3 * 864e5)}&to=${iso(now)}`),
        getJSON(`${IWLS}?time-series-code=wlf&from=${iso(now - 36e5)}&to=${iso(now + 2 * 864e5)}`).catch(() => []),
      ]);
    } catch (e) {
      iwlsDirect = false;
      // IWLS answers some browsers with a 500 (no CORS header): ask the relay's copy (/toronto/lake.json) instead
      if (!relayHasToronto()) throw e;
      const r = await torRelay("/toronto/lake.json");
      const rows = (xs) => xs.map(([eventDate, value]) => ({ eventDate, value }));
      obs = rows(r.obs); fc2 = rows(r.fc); via = "relay";
    }
    const s = (xs) => xs.filter((x) => x.value != null).map((x) => ({ t: Date.parse(x.eventDate), v: DATUM + x.value })).sort((a, b) => a.t - b.t);
    const o = s(obs), f = s(fc2).filter((x) => x.t > (o.at(-1)?.t || 0));
    if (!o.length) throw new Error("no lake readings");
    const last = o.at(-1), day = o.filter((x) => x.t >= last.t - 864e5);
    const mean = (xs) => d3.mean(xs, (x) => x.v);
    return { via, obs: o, fc: f, last, avg24: mean(day), change: mean(o.filter((x) => x.t >= last.t - 6 * 36e5)) - mean(o.filter((x) => x.t < o[0].t + 6 * 36e5)), fmax: d3.max(f, (x) => x.v) ?? null };
  }, ctx);
}
// a station's typical yearly peak (median annual maximum level) and record, cached in this browser for 30 days
async function peaksOf(id) {
  const k = `op:tor:peaks:${id}`;
  try { const c = JSON.parse(localStorage.getItem(k) || "null"); if (c && Date.now() - c.at < 30 * 864e5) return c; } catch { /* storage blocked */ }
  const j = await getJSON(`${HYDRO}/hydrometric-annual-peaks/items?f=json&STATION_NUMBER=${id}&DATA_TYPE_EN=Water%20Level&PEAK_CODE_EN=Maximum&limit=200&properties=DATE,PEAK`);
  const xs = j.features.map((f) => f.properties).filter((p) => p.PEAK != null).map((p) => ({ y: +String(p.DATE).slice(0, 4), v: p.PEAK }));
  const r = { at: Date.now(), n: xs.length, median: d3.median(xs, (x) => x.v) ?? null, p90: d3.quantile(xs.map((x) => x.v).sort(d3.ascending), 0.9) ?? null, rec: d3.greatest(xs, (x) => x.v) || null };
  try { localStorage.setItem(k, JSON.stringify(r)); } catch { /* fine */ }
  return r;
}
function rivers(ctx) {
  return ttlGet("tor:rivers", 5 * 6e4, () => Promise.all(GAUGES.map(async ([id, name, where]) => {
    const [rt, pk] = await Promise.all([
      getJSON(`${HYDRO}/hydrometric-realtime/items?f=json&STATION_NUMBER=${id}&limit=300&sortby=-DATETIME&properties=DATETIME,LEVEL,DISCHARGE`),
      peaksOf(id).catch(() => null),
    ]);
    const xs = rt.features.map((f) => ({ t: Date.parse(f.properties.DATETIME), v: f.properties.LEVEL, q: f.properties.DISCHARGE })).filter((x) => x.v != null).sort((a, b) => a.t - b.t);
    const ll = rt.features[0]?.geometry?.coordinates || null, last = xs.at(-1) || null;
    const ago3 = last ? xs.find((x) => x.t >= last.t - 3 * 36e5) : null;
    const state = !last || !pk?.median ? 0 : pk.p90 && last.v >= pk.p90 ? 3 : last.v >= pk.median ? 2 : last.v >= pk.median - 0.3 ? 1 : 0;
    return { id, name, where, ll, xs, last, rise3: last && ago3 ? last.v - ago3.v : null, pk, state };
  })), ctx);
}
/** the page's data: { lake, rivers, err } | null while loading */
export function lakeNow(ctx) {
  const L = lake(ctx), R = rivers(ctx);
  if (!L.data && !R.data) return L.err && R.err ? { err: L.err } : null;
  return { lake: L.data, rivers: R.data, lakeErr: L.err, riverErr: R.err };
}
const lakeState = (v) => (v >= VERY_HIGH ? 3 : v >= HIGH ? 2 : 0);
const RSTATE = ["Normal", "Near a yearly high", "Above a typical yearly peak", "Very high for this gauge"];
const SEVC = ["var(--sev-ok, var(--good, #2e9d5b))", "var(--sev-minor)", "var(--sev-moderate)", "var(--sev-major)"];
const m2 = (v) => `${v.toFixed(2)} m`;
const sgn = (v, d = 2) => { const t = Math.abs(v).toFixed(d); return +t === 0 ? `±${t}` : `${v > 0 ? "+" : "−"}${t}`; };

// ------------------------------------------------------------------ map
const GAUGE_L = { id: "tor-gauges", title: "Water gauges", icon: "droplet", color: "var(--m-torlake, var(--accent))", kind: "circle",
  data: (ctx) => { const d = lakeNow(ctx); if (!d) return null;
    const out = [];
    if (d.lake) { const v = d.lake.last.v; out.push(pt(LAKE_LL, { id: "lake", title: "Lake Ontario at Toronto", r: 10, color: SEVC[lakeState(v)], sev: lakeState(v),
      body: `${m2(v)} above sea level · ${m2(PEAKS[0][1] - v)} below the 2019 flood peak`, meta: `Canadian Hydrographic Service, reading ${tClock(d.lake.last.t)} · ${OGL_CA}` })); }
    for (const g of d.rivers || []) if (g.ll && g.last) out.push(pt(g.ll, { id: g.id, title: `${g.name} ${g.where}`, r: 7.5, color: SEVC[g.state], sev: g.state,
      body: `${m2(g.last.v)}${g.last.q != null ? ` · ${g.last.q} m³/s` : ""} · ${RSTATE[g.state].toLowerCase()}${g.pk?.median ? ` (typical yearly peak ${m2(g.pk.median)})` : ""}`, meta: `ECCC hydrometric ${g.id}, ${tClock(g.last.t)} · ${OGL_CA}` }));
    return fc(out); } };

// ------------------------------------------------------------------ panels
function lakeChart(host, L) {
  const W = host.clientWidth || 360, H = host.clientHeight || 150, m = { l: 44, r: 8, t: 8, b: 24 };
  const all = [...L.obs, ...L.fc], x = d3.scaleTime(d3.extent(all, (p) => p.t), [m.l, W - m.r]);
  const lo = d3.min(all, (p) => p.v), hi = d3.max(all, (p) => p.v), pad = Math.max(0.03, (hi - lo) * 0.25);
  const y = d3.scaleLinear([lo - pad, hi + pad], [H - m.b, m.t]).nice();
  const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`);
  svg.append("g").attr("class", "ax").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickFormat((v) => `${v.toFixed(2)}`).tickSize(-(W - m.l - m.r))).call((g) => g.select(".domain").remove()).call((g) => g.selectAll(".tick line").attr("stroke-opacity", 0.35));
  svg.append("g").attr("class", "ax").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(d3.timeDay.every(1)).tickFormat(d3.timeFormat("%a")).tickSize(0).tickPadding(8)).call((g) => g.select(".domain").remove());
  const line = d3.line().x((p) => x(p.t)).y((p) => y(p.v));
  svg.append("path").attr("d", line(L.obs)).attr("fill", "none").attr("stroke", "var(--accent-2)").attr("stroke-width", 1.4);
  if (L.fc.length) svg.append("path").attr("d", line([L.obs.at(-1), ...L.fc])).attr("fill", "none").attr("stroke", "var(--muted)").attr("stroke-width", 1.4).attr("stroke-dasharray", "4 3");
  host.replaceChildren(svg.node());
}
function lakePanel(ctx) {
  const d = lakeNow(ctx), body = el("div", { class: "civ-fp-body" });
  if (!d?.lake) { body.append(el("p", { class: "note civ-empty" }, d?.lakeErr ? "The lake gauge isn't answering." : "Loading the lake gauge…")); return { id: "torlake", title: "Lake Ontario", place: "left", el: body }; }
  const L = d.lake, v = L.last.v, st = lakeState(v), chart = el("div", { class: "tor-chart" });
  body.append(
    el("div", { class: "tor-big" }, el("b", {}, m2(v)), el("span", {}, `above sea level · ${st ? (st === 3 ? "very high" : "high") : "below flood levels"}`)),
    el("div", { class: "tor-rows" },
      ...PEAKS.map(([yr, pv, when]) => el("div", { class: "tor-row" }, el("i", { style: `--kc:${SEVC[3]}` }), el("span", {}, el("b", {}, `${yr} flood peak`), el("small", {}, `${m2(pv)} in ${when}; the Islands flooded`)), el("em", { "data-sev": st >= 2 ? "2" : null }, `${m2(pv - v)} below`))),
      el("div", { class: "tor-row" }, el("i", { style: "--kc:var(--muted)" }), el("span", {}, el("b", {}, "Last three days"), el("small", {}, `from 6-hour means; 24-hour mean ${m2(L.avg24)}`)), el("em", {}, `${sgn(L.change * 100, 0)} cm`)),
      L.fmax != null ? el("div", { class: "tor-row" }, el("i", { style: "--kc:var(--muted)" }), el("span", {}, el("b", {}, "Forecast high"), el("small", {}, "next 2 days, CHS water-level forecast")), el("em", {}, m2(L.fmax))) : null),
    chart,
    el("p", { class: "tor-note" }, `Reading at ${tClock(L.last.t)} (every 3 minutes${L.via === "relay" ? "; 15-minute points through the relay" : ""}; the dashed line is the forecast). Short swings are wind and seiche; the lake's seasonal level moves a few centimetres a week.`),
    foot(`Fisheries and Oceans Canada, Canadian Hydrographic Service, Toronto gauge 13320 · ${OGL_CA}`));
  requestAnimationFrame(() => lakeChart(chart, L));
  return { id: "torlake", title: "Lake Ontario", place: "left", el: body };
}
function spark(xs) {
  const W = 70, H = 18, x = d3.scaleLinear(d3.extent(xs, (p) => p.t), [1, W - 1]), y = d3.scaleLinear(d3.extent(xs, (p) => p.v), [H - 2, 2]);
  const s = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
  s.append("path").attr("d", d3.line().x((p) => x(p.t)).y((p) => y(p.v))(xs)).attr("fill", "none").attr("stroke", "currentColor").attr("stroke-width", 1.3);
  return s.node();
}
function riverPanel(ctx) {
  const d = lakeNow(ctx), body = el("div", { class: "civ-fp-body" });
  if (!d?.rivers) { body.append(el("p", { class: "note civ-empty" }, d?.riverErr ? "The river gauges aren't answering." : "Loading the river gauges…")); return { id: "torriv", title: "Rivers", place: "right", el: body }; }
  const hi = d.rivers.filter((g) => g.state >= 2).length;
  body.append(
    el("div", { class: "tor-big" }, el("b", {}, hi ? `${hi}` : "All"), el("span", {}, hi ? `gauge${hi === 1 ? "" : "s"} above a typical yearly peak` : `${d.rivers.length} rivers below their typical yearly peaks`)),
    el("div", { class: "tor-rows" }, ...d.rivers.map((g) => el("div", { class: "tor-row", title: g.pk?.median ? `Typical yearly peak ${m2(g.pk.median)} (median of ${g.pk.n} annual maxima); highest ${g.pk.rec ? `${m2(g.pk.rec.v)} in ${g.pk.rec.y}` : "unknown"}` : "No peak history" },
      el("i", { style: `--kc:${SEVC[g.state]}` }),
      el("span", {}, el("b", {}, `${g.name} ${g.where}`), el("small", {}, g.last ? `${m2(g.last.v)}${g.last.q != null ? ` · ${g.last.q} m³/s` : ""}${g.rise3 != null ? ` · ${sgn(g.rise3 * 100, 0)} cm in 3 h` : ""}${g.pk?.median ? ` · yearly peak ${m2(g.pk.median)}` : ""}` : "no recent reading")),
      g.xs.length > 2 ? el("span", { style: `color:${SEVC[g.state]}` }, spark(g.xs)) : el("em", {}, "—")))),
    el("p", { class: "tor-note" }, `Each gauge against its own typical yearly peak (the median of its annual maximum levels). Readings every 5 minutes, the last 24 hours drawn; latest ${d.rivers[0]?.last ? ago(d.rivers[0].last.t) : "—"}. Flood messages come from the Toronto and Region Conservation Authority, which publishes no open feed.`),
    foot(`Environment and Climate Change Canada, real-time hydrometric data · ${OGL_CA}`));
  return { id: "torriv", title: "Rivers", place: "right", el: body };
}
const stage = {
  layout: "map", pane: "none",
  view: () => ({ center: [-79.38, 43.69], zoom: 10.6, bounds: [[-79.6, 43.58], [-79.15, 43.8]] }),
  layers: [GAUGE_L],
  panels: (ctx) => [lakePanel(ctx), riverPanel(ctx)],
};

// Right Now: the lake at this page's high marks; a river above its typical yearly peak
addTorAlerts("Lake Ontario and river gauges", (ctx) => {
  const d = lakeNow(ctx); if (!d) return null;
  const items = [];
  if (d.lake) { const v = d.lake.last.v, st = lakeState(v);
    if (st) items.push({ sev: st, title: `Lake Ontario ${st === 3 ? "very high" : "high"}: ${m2(v)}`, where: "Toronto waterfront and the Islands", text: `${m2(PEAKS[1][1] - v)} below the 2017 flood peak (CHS Toronto gauge, ${tClock(d.lake.last.t)}).`,
      src: "CHS", kind: "live", level: "region", here: true, scaleName: "Lake Ontario", href: "#hazard/torlake", id: "torlake:lake", geo: { type: "Point", coordinates: LAKE_LL }, zoom: 13 }); }
  for (const g of d.rivers || []) if (g.state >= 2 && g.last) items.push({ sev: 2, title: `${g.name} high: ${m2(g.last.v)}`, where: `${g.name} ${g.where}`, text: `Above its typical yearly peak of ${m2(g.pk.median)}${g.rise3 != null ? `, ${sgn(g.rise3 * 100, 0)} cm in 3 hours` : ""}. Check TRCA flood messages.`,
    src: "ECCC hydrometric", kind: "live", level: "region", here: true, scaleName: "Rivers", href: "#hazard/torlake", id: `torlake:${g.id}`, geo: g.ll ? { type: "Point", coordinates: g.ll } : null, zoom: 13 });
  return { items, kind: d.lake || d.rivers ? "live" : "error" };
});

/** the leaf (wrapped by mod() in civic-modules.js); h: { LIVE, DATA, PLANNED, rowsList } */
export function lakeDef(h) {
  return {
    id: "torlake", title: "Lake & Rivers", tileTitle: "Lake & Rivers", scale: "region", at: ["toronto"], reach: 3, eyebrow: "Region", heading: "Lake Ontario & Rivers",
    stage,
    need: (ctx) => lakeNow(ctx),
    season: (m) => 0.5 + 0.3 * Math.exp(-0.5 * ((m - 5.5) / 1.5) ** 2), seasonal: false,
    urgent: (d) => !!(d?.lake && lakeState(d.lake.last.v) >= 2) || !!d?.rivers?.some((g) => g.state >= 2),
    status: () => ({ kind: h.LIVE, text: "Live", long: `Lake Ontario at Toronto from the Canadian Hydrographic Service (every 3 minutes, with its forecast) and the Don, Humber, Highland Creek and Etobicoke Creek gauges from ECCC (every 5 minutes), straight from the browser. ${OGL_CA}.` }),
    source: () => "CHS + ECCC gauges · live",
    badge: (d) => (d.lake ? m2(d.lake.last.v) : "…"),
    tileKpis: (d) => [[d.lake ? m2(d.lake.last.v) : "…", d.lake ? `Lake Ontario · ${m2(PEAKS[0][1] - d.lake.last.v)} below the 2019 peak` : "Lake Ontario"],
      [d.rivers ? `${d.rivers.filter((g) => g.state >= 2).length}` : "…", "rivers above a yearly peak"]],
    kpis: (d) => [["Lake Ontario", d.lake ? m2(d.lake.last.v) : "—", "above sea level, live"], ["To 2019 peak", d.lake ? m2(PEAKS[0][1] - d.lake.last.v) : "—", "75.92 m, Islands flooded"],
      ["3-day change", d.lake ? `${sgn(d.lake.change * 100, 0)} cm` : "—"], ["Rivers high", d.rivers ? `${d.rivers.filter((g) => g.state >= 2).length} of ${d.rivers.length}` : "—", "above a typical yearly peak"]],
    mini: (host, d) => h.rowsList(host, [["Lake Ontario", d.lake ? m2(d.lake.last.v) : "…"], ...(d.rivers || []).map((g) => [g.name, g.last ? `${m2(g.last.v)} · ${RSTATE[g.state].toLowerCase()}` : "—"])], { fit: true }),
  };
}
