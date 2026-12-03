// Open Places · Police Calls (leaf `torcalls`, Civic; place `toronto`).
//   Toronto Police Service calls for service still open right now: the TPS "C4S_Public_NoGO" layer (Public Safety Data
//   Portal), a live snapshot of calls in progress (call type, time, cross streets, division), not a history. Its ArcGIS
//   item carries the TPS's Open Government Licence – Ontario (the layer's own copyrightText is empty); verified 2026-11-29.
//   The licence forbids linking it with other data to identify anyone and using TPS marks: neither is done here.
//
// Privacy: no names (the layer has no name or occurrence-number field). Places are the TPS's own cross streets; map
// points are rounded to ~100 m (3 decimals). Calls are what people reported or officers saw, not crimes found.
//
// Polite: keyless and CORS-open, fetched in the browser on demand, at most once per 5 minutes while the page is open
// (about 25 kB, the fields shown only).
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { LEAF_ICON } from "./civic-icons.js";
import { ttlGet, getJSON, fc, pt, foot, tClock, tDay, ago } from "./civic-mod-toronto.js";

Object.assign(LEAF_ICON, { torcalls: "siren" });

const OGL_ON = "Open Government Licence – Ontario";
const CREDIT = "Toronto Police Service, Calls for Service (Public Safety Data Portal)";
const Q = "https://services.arcgis.com/S9th0jAJ7bqgIRjw/arcgis/rest/services/C4S_Public_NoGO/FeatureServer/0/query";
const r3 = (v) => Math.round(v * 1000) / 1000;
const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const title = (s) => clean(s).toLowerCase().replace(/(^|[\s/(&-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/ (Of|And|To|In|On|At|With|For|The|A)(?= )/g, (m) => m.toLowerCase());
/** "FINCH AVE W - BETTERIDGE LANE" → "Finch Ave W / Betteridge Lane" (a street listed twice is shown once) */
const streets = (s) => [...new Set(title(s).split(/ - /).map((x) => x.trim()).filter(Boolean))].join(" / ");
const division = (d) => { const m = /^D(\d+)$/.exec(d || ""); return m ? `${m[1]} Division` : clean(d) || "no division"; };
const f0 = d3.format(",");

// call types → four groups, for the map colours and the legend (a reading of the type's name, not a classification)
const GROUPS = [
  ["violence", /shoot|gun|knife|weapon|assault|fight|robbery|stab|threat|domestic|abduct|sexual|hold ?up/i, "var(--bad)", "violence or weapons"],
  ["traffic", /collision|impaired|traffic|driver|vehicle|hazard|road/i, "var(--warn)", "traffic"],
  ["property", /break|theft|damage|fraud|shoplift|stolen|trespass|mischief|burglar/i, "var(--m-torsafety, var(--m-crime, var(--accent)))", "property"],
  ["other", /./, "var(--muted)", "other calls"],
];
const groupOf = (type) => GROUPS.find(([, re]) => re.test(type || "")) || GROUPS[GROUPS.length - 1];

function load() {
  const q = new URLSearchParams({ where: "1=1", outFields: "OCCURRENCE_TIME,DIVISION,LATITUDE,LONGITUDE,CALL_TYPE,CROSS_STREETS",
    orderByFields: "OCCURRENCE_TIME DESC", resultRecordCount: "2000", returnGeometry: "false", f: "json" });
  return getJSON(`${Q}?${q}`).then((j) => {
    if (j.error) throw new Error(j.error.message || "ArcGIS error");
    const rows = (j.features || []).map(({ attributes: a }) => ({ t: a.OCCURRENCE_TIME, type: title(a.CALL_TYPE) || "Unspecified call", div: clean(a.DIVISION),
      where: streets(a.CROSS_STREETS), ll: a.LONGITUDE && a.LATITUDE ? [r3(a.LONGITUDE), r3(a.LATITUDE)] : null })).filter((r) => Number.isFinite(r.t));
    return { rows, at: Date.now() };
  });
}
/** { rows, newest, oldest, types, groups, divs, at } | { err } | null while loading */
export function callsNow(ctx) {
  const c = ttlGet("tor:calls", 5 * 6e4, load, ctx);
  if (!c.data) return c.err ? { err: c.err } : null;
  const rows = c.data.rows;
  return { rows, at: c.data.at, newest: d3.max(rows, (r) => r.t) || null, oldest: d3.min(rows, (r) => r.t) || null,
    types: d3.rollups(rows, (v) => v.length, (r) => r.type).sort((a, b) => b[1] - a[1]),
    groups: GROUPS.map(([id, , color, label]) => ({ id, color, label, n: rows.filter((r) => groupOf(r.type)[0] === id).length })),
    divs: d3.rollups(rows, (v) => v.length, (r) => r.div).sort((a, b) => b[1] - a[1]) };
}
const wait = (d, id, ttl) => ({ id, title: ttl, place: "left", el: el("div", { class: "civ-fp-body" }, el("p", { class: "note civ-empty" }, d?.err ? "The TPS calls layer isn't answering." : "Loading the TPS calls in progress…")) });

// ------------------------------------------------------------------ map
const CALLS = { id: "tor-calls", title: "Police calls in progress", icon: "siren", color: "var(--m-torsafety, var(--accent))", kind: "circle",
  data: (ctx) => { const d = callsNow(ctx); if (!d?.rows) return null;
    return fc(d.rows.filter((r) => r.ll).map((r, i) => pt(r.ll, { id: `tc${i}`, title: r.type, body: `${r.where || "cross streets withheld"} · ${tClock(r.t)} · ${division(r.div)}`,
      color: groupOf(r.type)[2], r: groupOf(r.type)[0] === "other" ? 3.5 : 5, hollow: groupOf(r.type)[0] === "traffic" ? 1 : undefined, meta: `${CREDIT} · ${OGL_ON} · point rounded to ~100 m` }))); } };

// ------------------------------------------------------------------ panels
function callsPanel(ctx) {
  const d = callsNow(ctx); if (!d?.rows) return wait(d, "torc-now", "Calls in Progress");
  const max = d.types[0]?.[1] || 1;
  return { id: "torc-now", title: "Calls in Progress", place: "left", el: el("div", { class: "civ-fp-body" },
    el("div", { class: "tor-big" }, el("b", {}, f0(d.rows.length)), el("span", {}, `calls open now${d.newest ? ` · newest ${tClock(d.newest)}` : ""}${d.oldest ? `, oldest ${tClock(d.oldest)}${tDay(d.oldest) !== tDay(Date.now()) ? ` ${tDay(d.oldest)}` : ""}` : ""}`)),
    el("div", { class: "tor-rows" }, ...d.groups.map((g) => el("div", { class: "tor-row" }, el("i", { "data-g": g.id, style: `--kc:${g.color}` }),
      el("span", {}, el("b", {}, g.label[0].toUpperCase() + g.label.slice(1)), el("small", {}, g.id === "other" ? "ambulance and fire assists, disorderlies, unknown trouble…" : "by the call type's name")), el("em", {}, f0(g.n))))),
    el("h4", { class: "nt-h" }, "Commonest Call Types"),
    el("div", { class: "tor-rows" }, ...d.types.slice(0, 6).map(([t, v]) => el("div", { class: "tor-row", title: `${t}: ${v}` },
      el("i", { class: "bar", style: `--kc:${groupOf(t)[2]};height:${Math.max(4, Math.round((v / max) * 22))}px` }), el("span", {}, el("b", {}, t)), el("em", {}, f0(v))))),
    el("p", { class: "tor-note" }, `The TPS lists the calls officers are attending now, not a history: a call drops off once it is cleared. What people reported or officers saw, not crimes found. Busiest: ${d.divs.slice(0, 3).map(([k, v]) => `${division(k)} (${v})`).join(", ")}. Fetched ${ago(d.at)}, again every 5 minutes while open.`),
    foot(`${CREDIT} · Contains information licensed under the ${OGL_ON} · no names`)) };
}
function latestPanel(ctx) {
  const d = callsNow(ctx); if (!d?.rows) return null;
  return { id: "torc-latest", title: "Latest Calls", place: "right", el: el("div", { class: "civ-fp-body" },
    el("div", { class: "tor-rows" }, ...d.rows.slice(0, 10).map((r) => el("div", { class: "tor-row" }, el("i", { "data-g": groupOf(r.type)[0], style: `--kc:${groupOf(r.type)[2]}` }),
      el("span", {}, el("b", {}, r.type), el("small", {}, `${r.where || "cross streets withheld"} · ${division(r.div)}`)), el("em", {}, tClock(r.t))))),
    el("p", { class: "tor-note" }, "Cross streets as the TPS publishes them; map points rounded to about 100 m. No names: the layer has none."),
    foot(`${OGL_ON} · TPS Public Safety Data Portal`)) };
}
const stage = {
  layout: "map", pane: "none",
  view: () => ({ center: [-79.39, 43.71], zoom: 10.6, bounds: [[-79.64, 43.58], [-79.12, 43.86]] }),
  layers: [CALLS],
  panels: (ctx) => [callsPanel(ctx), latestPanel(ctx)].filter(Boolean),
};

/** the leaf (wrapped by mod() in civic-modules.js); h: { LIVE, DATA, PLANNED, rowsList } */
export function callsDef(h) {
  return {
    id: "torcalls", title: "Police Calls", tileTitle: "Police Calls", scale: "region", at: ["toronto"], reach: 3, eyebrow: "Region", heading: "Police Calls",
    stage,
    need: (ctx) => callsNow(ctx),
    season: () => 0.5, seasonal: false,
    status: () => ({ kind: h.LIVE, text: "Live", long: `${CREDIT}: the calls in progress, fetched in the browser every 5 minutes while the page is open. ${OGL_ON}. Call type, time, cross streets and division only; points rounded to ~100 m; no names.` }),
    source: () => "Toronto Police Service · OGL-Ontario · live",
    badge: (d) => f0(d.rows.length),
    tileKpis: (d) => [[f0(d.rows.length), "police calls in progress"], [d.types[0]?.[0] || "—", "commonest call type"]],
    kpis: (d) => [["Calls now", f0(d.rows.length), d.newest ? `newest ${tClock(d.newest)}` : ""], ["Violence or weapons", f0(d.groups[0].n), "by the call type's name"],
      ["Traffic", f0(d.groups[1].n), "collisions, impaired drivers, hazards"], ["Commonest", d.types[0]?.[0] || "—", d.types[0] ? `${d.types[0][1]} calls` : ""]],
    mini: (host, d) => h.rowsList(host, d.types.slice(0, 4).map(([t, v]) => [t, f0(v), v / (d.types[0]?.[1] || 1)]), { fit: true, bars: true }),
  };
}
