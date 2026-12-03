// Open Places · Los Angeles: Police Calls (leaf `lacalls`, Civic; place `la`).
//
// Source: "LAPD Calls for Service 2024 to Present" on the City of LA open data portal (data.lacity.org, Socrata dataset
// xjgu-z4ju; CORS `*`, no key). Each row is one dispatched call: LAPD area, reporting district, dispatch date and time, call
// type code and text. No names, no addresses, no points. The city posts it about weekly, so the newest full day is several
// days old: tagged DATA, never LIVE. The page asks only for counts (three small aggregate queries, cached 6 h).
// Map: LAPD's 21 areas, from the City's "LAPD_Divisions" ArcGIS layer (services5.arcgis.com, CORS `*`, ~15 kB simplified).
// Licence: neither states one (empty metadata licence and copyrightText); published under the owner's rule for unlicensed
// sources (2026-11-29), credited "no licence stated · non-commercial use". The older LAPD call sets (2014–2019) are CC0.
// Calls are what people reported or officers started (CODE 6 = an officer stopping to investigate), not crimes found.
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { chainOf } from "./civic-data.js";
import { LEAF_ICON } from "./civic-icons.js";
import { color } from "./civic-stage.js";
import "./civic-mod-la.css";

Object.assign(LEAF_ICON, { lacalls: "siren" });

const SODA = "https://data.lacity.org/resource/xjgu-z4ju.json";
const AREAS = "https://services5.arcgis.com/7nsPwEMP38bSkCjy/arcgis/rest/services/LAPD_Division/FeatureServer/0/query?where=1%3D1&outFields=APREC,PREC&outSR=4326&maxAllowableOffset=0.002&geometryPrecision=4&f=geojson";
export const CALLS_CREDIT = "LAPD Calls for Service 2024 to Present and LAPD Divisions (City of Los Angeles open data) · no licence stated · non-commercial use. No names.";
const TTL = 6 * 3600e3;
const inLA = (ctx) => !!ctx?.place && chainOf(ctx.place).some((n) => n.id === "la");
const f0 = d3.format(",");

// LAPD radio codes → plain words (the commonest; the rest keep LAPD's own text)
const CODES = [[/^CODE 6\b/, "Officer investigates"], [/^902\b/, "Traffic stop"], [/^906\b/, "Burglar alarm"], [/^415\b/, "Disturbance"], [/^921\b/, "Trespass"],
  [/^904\b/, "Ambulance assist"], [/^900\b/, "Unknown trouble"], [/^620\b/, "Family or neighbour dispute"], [/^507\b/, "Loud music or party"], [/^245\b/, "Assault with a weapon"],
  [/^459\b/, "Burglary"], [/^211\b/, "Robbery"], [/^484\b/, "Theft"], [/^503\b/, "Stolen vehicle"], [/^417\b/, "Person with a gun"], [/^242\b/, "Battery"], [/^586\b/, "Parking problem"],
  [/^390\b/, "Drunk person"], [/^918\b/, "Person acting strangely"], [/^594\b/, "Vandalism"], [/^924\b/, "Found property or person"], [/^9[0-9]{2}\s*TRAFFIC|TRAFFIC|^9[01]1\b/i, "Traffic"]];
const plain = (t) => { const s = String(t || "").trim(); const hit = CODES.find(([re]) => re.test(s)); return hit ? hit[1] : s ? s[0] + s.slice(1).toLowerCase() : "Unspecified"; };
// dataset area names → the layer's APREC
const AREA_FIX = { "n hollywood": "north hollywood", "west la": "west los angeles" };
const norm = (s) => { const k = String(s || "").toLowerCase().trim(); return AREA_FIX[k] || k; };

const soda = (q) => fetch(`${SODA}?${new URLSearchParams(q)}`).then((r) => { if (!r.ok) throw new Error(`LA open data: ${r.status}`); return r.json(); });
async function load() {
  const days = (await soda({ $select: "dispatch_date,count(*) AS n", $group: "dispatch_date", $order: "dispatch_date DESC", $limit: "10" })).map((r) => ({ day: r.dispatch_date.slice(0, 10), n: +r.n }));
  const med = d3.median(days, (r) => r.n) || 0;
  const full = days.filter((r) => r.n >= med * 0.6);   // the newest day is often a stub of a few calls
  const day = full[0]?.day; if (!day) throw new Error("no recent day in the LAPD calls");
  const where = `dispatch_date='${day}T00:00:00.000'`;
  const [areas, types, geo] = await Promise.all([
    soda({ $select: "area_occ,count(*) AS n", $where: where, $group: "area_occ", $order: "n DESC", $limit: "40" }),
    soda({ $select: "call_type_text,count(*) AS n", $where: where, $group: "call_type_text", $order: "n DESC", $limit: "60" }),
    fetch(AREAS).then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
  const byType = d3.rollups(types, (v) => d3.sum(v, (r) => +r.n), (r) => plain(r.call_type_text)).sort((a, b) => b[1] - a[1]);
  return { day, total: full[0].n, week: full.slice(0, 7).reverse(), areas: areas.map((r) => ({ name: r.area_occ || "Unknown", n: +r.n })), types: byType, geo, at: Date.now() };
}
const cache = { data: null, err: null, at: 0, busy: false, ctx: null };
function need(ctx) {
  if (!inLA(ctx)) return null;
  if (ctx?.refresh) cache.ctx = ctx;
  if (!cache.busy && Date.now() - cache.at > TTL) {
    cache.busy = true; cache.at = Date.now();
    load().then((d) => { cache.data = d; cache.err = null; }, (e) => { cache.err = e; cache.at = Date.now() - TTL + 10 * 60e3; console.warn("[open-places] LAPD calls:", e?.message || e); })
      .finally(() => { cache.busy = false; cache.ctx?.refresh?.(); });
  }
  if (!cache.data) return cache.err ? { err: cache.err } : null;
  const d = cache.data, inside = d.areas.filter((a) => a.name !== "Outside" && a.name !== "Unknown");
  return { ...d, inside, outside: d.areas.find((a) => a.name === "Outside")?.n || 0, busiest: inside[0] || null };
}

const fDay = (s) => new Date(`${s}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const fc = (features) => ({ type: "FeatureCollection", features });
const titleCase = (s) => String(s || "").toLowerCase().replace(/(^|\s)([a-z0-9])/g, (m, a, b) => a + b.toUpperCase());
const ramp = (t) => d3.interpolateRgb(color("var(--surface-2, var(--grid))"), color("var(--m-crime, var(--bad))"))(0.15 + 0.85 * t);
const AREA_LAYER = { id: "la-calls", title: "LAPD areas", icon: "shield", color: "var(--m-crime, var(--bad))", kind: "fill",
  data: (ctx) => { const d = need(ctx); if (!d?.geo?.features) return null;
    const by = new Map(d.inside.map((a) => [norm(a.name), a.n])), max = d3.max(d.inside, (a) => a.n) || 1;
    return fc(d.geo.features.map((f) => { const name = f.properties.APREC, n = by.get(norm(name)) ?? 0;
      return { type: "Feature", geometry: f.geometry, properties: { id: `lapd:${f.properties.PREC}`, title: `${titleCase(name)} Area`, color: ramp(n / max), fop: 0.75,
        body: `${f0(n)} police calls on ${fDay(d.day)}`, meta: "LAPD Calls for Service (City of LA open data) · no licence stated · non-commercial use" } }; })); } };

const foot = (text) => el("div", { class: "civ-fp-foot" }, el("span", { title: text }, text));
function panel(ctx) {
  const d = need(ctx);
  if (!d?.areas) return { id: "lacalls", title: "Police Calls", place: "left", el: el("div", { class: "civ-fp-body" }, el("p", { class: "note civ-empty" }, d?.err ? "LA's open data portal isn't answering." : "Loading LAPD calls…"), foot(CALLS_CREDIT)) };
  const max = d.types[0]?.[1] || 1;
  return { id: "lacalls", title: "Police Calls", place: "left", el: el("div", { class: "civ-fp-body" },
    el("div", { class: "la-bw-big" }, el("span", {}, el("b", {}, f0(d.total)), ` calls on ${fDay(d.day)}`), d.busiest ? el("span", {}, el("b", {}, f0(d.busiest.n)), ` in ${d.busiest.name}, the busiest area`) : null),
    el("h4", { class: "nt-h" }, "Commonest Call Types"),
    el("div", { class: "la-bw-rows" }, ...d.types.slice(0, 8).map(([t, n]) => el("div", { class: "la-bw-row", title: `${t}: ${f0(n)}` },
      el("i", { style: `background:var(--m-crime, var(--bad));opacity:${0.3 + 0.7 * (n / max)}` }), el("span", {}, t), el("em", {}, f0(n))))),
    el("h4", { class: "nt-h" }, "Last Week"),
    el("div", { class: "la-bw-rows" }, ...d.week.map((w) => el("div", { class: "la-bw-row" }, el("i", { style: "background:var(--muted)" }), el("span", {}, fDay(w.day)), el("em", {}, f0(w.n))))),
    el("p", { class: "note" }, `What people reported or officers started (an officer stopping to investigate is "Code 6"), not crimes found. ${f0(d.outside)} calls were outside an LAPD area. The city posts this set about weekly, so the newest full day is ${Math.round((Date.now() - new Date(`${d.day}T12:00:00`)) / 864e5)} days old.`),
    foot(CALLS_CREDIT)) };
}

/** the module definition (h: { DATA, rowsList } from civic-modules.js) */
export function laCallsDef(h) {
  return {
    id: "lacalls", title: "Police Calls", tileTitle: "Police Calls", scale: "region", at: ["la"], reach: 2, eyebrow: "Region", heading: "Police Calls",
    color: "var(--m-crime, var(--bad))",
    need,
    season: () => 0.5, seasonal: false,
    status: () => ({ kind: h.DATA, text: "Data", long: `LAPD calls for service by day, area and type, from the City of LA open data portal (posted about weekly; the newest full day is shown). ${CALLS_CREDIT}` }),
    source: () => "LAPD via LA open data · no licence stated, non-commercial use",
    badge: (d) => f0(d.total),
    tileKpis: (d) => [[f0(d.total), `police calls on ${fDay(d.day)}`], [d.types[0]?.[0] || "—", "commonest call type"]],
    kpis: (d) => [["Calls", f0(d.total), fDay(d.day)], ["Busiest area", d.busiest?.name || "—", d.busiest ? `${f0(d.busiest.n)} calls` : ""], ["Commonest", d.types[0]?.[0] || "—", d.types[0] ? `${f0(d.types[0][1])} calls` : ""],
      ["Week average", f0(Math.round(d3.mean(d.week, (w) => w.n) || 0)), `${d.week.length} days`]],
    mini: (host, d) => h.rowsList(host, d.types.slice(0, 4).map(([t, v]) => [t, f0(v), v / (d.types[0]?.[1] || 1)]), { fit: true, bars: true }),
    stage: {
      layout: "map", pane: "none", layers: [AREA_LAYER],
      view: () => ({ center: [-118.41, 34.02], zoom: 9.7, bounds: [[-118.67, 33.70], [-118.15, 34.34]] }),
      panels: (ctx) => [panel(ctx)],
    },
  };
}
