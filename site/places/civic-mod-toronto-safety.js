// Open Places · Public Safety (leaf `torsafety`, Civic; place `toronto`).
//   Toronto Police Service Community Safety Indicators (the Major Crime Indicators open data: assault, break and
//   enter, auto theft, robbery, theft over), reported this year to the latest report date against the same span last
//   year, and by neighbourhood (158), counted by the TPS ArcGIS layer itself (statistics queries, no records pulled).
//   Open Government Licence – Ontario (TPS Public Safety Data Portal). Published data: the TPS refreshes it quarterly,
//   so it is tagged Data with its latest report date, never Live.
//   Live calls for service have their own page, Police Calls (civic-mod-toronto-calls.js); the right panel here
//   points to it with the count of calls in progress.
// No names: these are counts by category and neighbourhood only (the layer carries no personal names).
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { ttlGet, getJSON, fc, pt, foot } from "./civic-mod-toronto.js";
import { callsNow } from "./civic-mod-toronto-calls.js";

const OGL_ON = "Open Government Licence – Ontario";
const Q = "https://services.arcgis.com/S9th0jAJ7bqgIRjw/arcgis/rest/services/Major_Crime_Indicators_Open_Data/FeatureServer/0/query";
const CATS = ["Assault", "Break and Enter", "Auto Theft", "Robbery", "Theft Over"];
const stat = (type, field, name) => ({ statisticType: type, onStatisticField: field, outStatisticFieldName: name });
const query = (params) => getJSON(`${Q}?${new URLSearchParams({ f: "json", ...params, outStatistics: JSON.stringify(params.outStatistics) })}`).then((j) => { if (j.error) throw new Error(j.error.message || "query failed"); return j.features.map((f) => f.attributes); });
const COUNT = [stat("count", "OBJECTID", "n")];
const ymd = (t) => new Date(t).toISOString().slice(0, 10);

function csi(ctx) {
  return ttlGet("tor:csi", 12 * 36e5, async () => {
    const [{ d: latest }] = await query({ where: "1=1", outStatistics: [stat("max", "REPORT_DATE", "d")] });
    const y = new Date(latest).getUTCFullYear(), prevEnd = ymd(Date.UTC(y - 1, new Date(latest).getUTCMonth(), new Date(latest).getUTCDate()));
    const [now, prev, hoods] = await Promise.all([
      query({ where: `REPORT_YEAR=${y}`, groupByFieldsForStatistics: "CSI_CATEGORY", outStatistics: COUNT }),
      query({ where: `REPORT_YEAR=${y - 1} AND REPORT_DATE <= DATE '${prevEnd}'`, groupByFieldsForStatistics: "CSI_CATEGORY", outStatistics: COUNT }),
      query({ where: `REPORT_YEAR=${y} AND LAT_WGS84>40`, groupByFieldsForStatistics: "HOOD_158,NEIGHBOURHOOD_158,CSI_CATEGORY", outStatistics: [...COUNT, stat("avg", "LAT_WGS84", "lat"), stat("avg", "LONG_WGS84", "lon")] }),
    ]);
    const n = (xs, c) => xs.find((x) => x.CSI_CATEGORY === c)?.n || 0;
    const cats = CATS.map((c) => ({ c, now: n(now, c), prev: n(prev, c) }));
    const by = d3.groups(hoods, (x) => x.HOOD_158).map(([id, xs]) => {
      const tot = d3.sum(xs, (x) => x.n);
      return { id, name: String(xs[0].NEIGHBOURHOOD_158 || "").replace(/\s*\(\d+\)$/, ""), n: tot, ll: [d3.sum(xs, (x) => x.lon * x.n) / tot, d3.sum(xs, (x) => x.lat * x.n) / tot],
        by: Object.fromEntries(xs.map((x) => [x.CSI_CATEGORY, x.n])) };
    }).filter((h) => h.id !== "NSA" && Number.isFinite(h.ll[0])).sort((a, b) => b.n - a.n);
    return { latest, year: y, cats, total: d3.sum(cats, (x) => x.now), prevTotal: d3.sum(cats, (x) => x.prev), hoods: by };
  }, ctx);
}
export const safetyNow = (ctx) => { const c = csi(ctx); return c.data ? c.data : c.err ? { err: c.err } : null; };
const fDate = (t) => d3.utcFormat("%b %-d, %Y")(new Date(t));
// a change carries an arrow and a sign, so it never rests on the colour of a rise
const pct = (a, b) => { if (!b) return "—"; const v = Math.round(((a - b) / b) * 100); return `${v > 0 ? "▲ +" : v < 0 ? "▼ −" : "± "}${Math.abs(v)}%`; };
const f0 = d3.format(",");

// ------------------------------------------------------------------ map: neighbourhoods as circles by count
const HOODS = { id: "tor-hoods", title: "Neighbourhoods", icon: "shield", color: "var(--m-torsafety, var(--m-crime, var(--accent)))", kind: "circle",
  data: (ctx) => { const d = safetyNow(ctx); if (!d?.hoods) return null;
    const r = d3.scaleSqrt([0, d3.max(d.hoods, (h) => h.n)], [2, 16]);
    return fc(d.hoods.map((h) => pt(h.ll, { id: `hood-${h.id}`, title: h.name, r: r(h.n), op: 0.75, color: "var(--m-torsafety, var(--m-crime, var(--accent)))",
      body: `${f0(h.n)} community safety indicator reports in ${d.year} to ${fDate(d.latest)}: ${CATS.filter((c) => h.by[c]).map((c) => `${c.toLowerCase()} ${f0(h.by[c])}`).join(", ")}.`,
      meta: `Placed at the reports' average location (offset to the nearest intersection by the TPS) · Toronto Police Service · ${OGL_ON}` }))); } };

// ------------------------------------------------------------------ panels
function csiPanel(ctx) {
  const d = safetyNow(ctx), body = el("div", { class: "civ-fp-body" });
  if (!d?.cats) { body.append(el("p", { class: "note civ-empty" }, d?.err ? "The TPS data isn't answering." : "Counting the TPS reports…")); return { id: "torcsi", title: "Reported This Year", place: "left", el: body }; }
  const max = d3.max(d.cats, (x) => Math.max(x.now, x.prev));
  body.append(
    el("div", { class: "tor-big" }, el("b", {}, f0(d.total)), el("span", {}, `reports in ${d.year} to ${fDate(d.latest)} · ${pct(d.total, d.prevTotal)} on the same span of ${d.year - 1}`)),
    el("div", { class: "tor-rows" }, ...d.cats.map((x) => el("div", { class: "tor-row", title: `${x.c}: ${f0(x.now)} in ${d.year}, ${f0(x.prev)} in ${d.year - 1} to the same date` },
      el("i", { class: "bar", style: `--kc:var(--m-torsafety, var(--m-crime, var(--accent)));height:${Math.max(4, Math.round((x.now / max) * 22))}px` }),
      el("span", {}, el("b", {}, x.c), el("small", {}, `${f0(x.prev)} by this date in ${d.year - 1}`)),
      el("em", { "data-sev": x.now > x.prev * 1.05 ? "2" : null }, `${f0(x.now)} · ${pct(x.now, x.prev)}`)))),
    el("h4", { class: "nt-h" }, "Most Reports"),
    el("div", { class: "tor-rows" }, ...d.hoods.slice(0, 6).map((h) => el("div", { class: "tor-row" }, el("i", { style: "--kc:var(--muted)" }), el("span", {}, el("b", {}, h.name)), el("em", {}, f0(h.n))))),
    el("p", { class: "tor-note" }, "Counts of reported occurrences by reported date, at the offence or victim level (one incident can count more than once), sexual violations excluded. Neighbourhoods with more people, jobs and visitors report more: these are counts, not rates."),
    foot(`Toronto Police Service, Community Safety Indicators (Public Safety Data Portal) · ${OGL_ON}`));
  return { id: "torcsi", title: "Reported This Year", place: "left", el: body };
}
function callsLinkPanel(ctx) {
  const c = callsNow(ctx);
  return { id: "torcalls", title: "Calls for Service", place: "right", el: el("div", { class: "civ-fp-body" },
    el("a", { class: "tor-row", href: "#civic/torcalls" }, el("i", { style: "--kc:var(--live, var(--good))" }),
      el("span", {}, el("b", {}, "Police Calls"), el("small", {}, "calls in progress now: type, time, cross streets, division")),
      el("em", {}, c?.rows ? `${f0(c.rows.length)} now` : c?.err ? "not answering" : "…")),
    el("p", { class: "tor-note" }, "Live from the TPS calls-for-service layer (Open Government Licence – Ontario), no names. Police news headlines are left out: missing-person releases carry names.")) };
}
const stage = {
  layout: "map", pane: "none",
  view: () => ({ center: [-79.39, 43.71], zoom: 10.6, bounds: [[-79.64, 43.58], [-79.12, 43.86]] }),
  layers: [HOODS],
  panels: (ctx) => [csiPanel(ctx), callsLinkPanel(ctx)],
};

/** the leaf (wrapped by mod() in civic-modules.js); h: { LIVE, DATA, PLANNED, rowsList } */
export function safetyDef(h) {
  return {
    id: "torsafety", title: "Public Safety", tileTitle: "Public Safety", scale: "region", at: ["toronto"], reach: 3, eyebrow: "Region", heading: "Public Safety",
    stage,
    need: (ctx) => safetyNow(ctx),
    season: () => 0.5, seasonal: false,
    status: (ctx) => { const d = safetyNow(ctx);
      return { kind: h.DATA, text: d?.latest ? `Data · to ${d3.utcFormat("%b %-d")(new Date(d.latest))}` : "Data", long: `Toronto Police Service Community Safety Indicators, counted live from the TPS open layer but published quarterly${d?.latest ? ` (latest report date ${fDate(d.latest)})` : ""}. ${OGL_ON}. Live calls for service: see Police Calls.` }; },
    source: () => "Toronto Police Service · OGL-Ontario",
    badge: (d) => f0(d.total),
    tileKpis: (d) => [[f0(d.total), `reports in ${d.year} to ${d3.utcFormat("%b %-d")(new Date(d.latest))}`], [pct(d.total, d.prevTotal), `on ${d.year - 1}, same span`]],
    kpis: (d) => [["Reports", f0(d.total), `${d.year} to ${fDate(d.latest)}`], ["On last year", pct(d.total, d.prevTotal), `${f0(d.prevTotal)} by this date in ${d.year - 1}`], ["Assaults", f0(d.cats[0].now), pct(d.cats[0].now, d.cats[0].prev)], ["Auto thefts", f0(d.cats[2].now), pct(d.cats[2].now, d.cats[2].prev)]],
    mini: (host, d) => h.rowsList(host, d.cats.map((x) => [x.c, f0(x.now), x.now / d3.max(d.cats, (y) => y.now)]), { fit: true, bars: true }),
  };
}
