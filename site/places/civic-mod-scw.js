// Open Places: Sun City West, Arizona (place `sun-city-west`, a municipality under `phoenix`). Its own pages, tailored to
// an unincorporated 55+ community of ~27,000 in the northwest Valley, on the map like Langford's:
//   * Community Profile (Civic): who lives here (ACS), how it compares with its neighbours, who serves it (the County,
//     the Sheriff, the fire authority, the Recreation Centers) and which local notice feeds are or aren't shown, and why
//   * Public Safety (Civic): the Sheriff's Office's reported offences (FBI, agency-wide, monthly), and on the map the
//     sheriff, fire and hospital buildings that serve the place
//   * Heat & Health (Hazards): NWS HeatRisk for the week, 100 / 110 °F days at Luke AFB, live AirNow stations, the nearest
//     hospitals and urgent care, and the cooling and hydration sites (MAG Heat Relief Network, civic-mod-az-cooling.js)
//   * Local Recreation (Things to Do): pickleball courts, recreation centres, the Recreation Centers' upcoming events,
//     Surprise Stadium (spring training; MLB's schedules stay link only: its terms allow individual use only)
//     and the playing weather right now; golf has its own page (civic-mod-golf.js, with a Sun City West focus)
// plus, for the Vehicle Traffic page, a starting view over Sun City West's roads and a Transit & Rides panel (the truth:
// no fixed route enters Sun City West).
//
// Sources and licences (every one credited on its panel):
//   data/phoenix/scw.json (pipelines/phoenix/scw.py): U.S. Census Bureau ACS 2024 5-year via Census Reporter and the
//     2000–2020 censuses (public domain); FBI Crime Data Explorer, Maricopa County Sheriff's Office (public domain);
//     OpenStreetMap (ODbL); Valley Metro GTFS digest (ODC-BY).
//   data/phoenix/places.json (pipelines/phoenix/boundaries.py): Census TIGERweb outlines (public domain).
//   Live in the browser (CORS-open, keyless, cached): NWS HeatRisk (public domain, experimental), NOAA RCC ACIS daily
//     highs at Luke AFB (public domain), EPA AirNow files (public domain, preliminary; civic-mod-airnow.js), Open-Meteo
//     forecast (CC BY 4.0).
//   Live, no licence stated or non-commercial terms (Open Places is non-commercial; civic-mod-scw-local.js and
//     civic-mod-az-cooling.js): Recreation Centers news and events, Maricopa County headlines (© all rights reserved:
//     headlines, dates and links only, via the relay), County building permits (counts only), MAG Heat Relief Network.
//   Not shown: MCSO incident maps (a third-party service, not published openly); MLB schedules (individual use only).
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { file, weather, km, inGeom, get as cached, tzOf } from "./civic-data.js";
import { float } from "./civic-float.js";
import { heatRisk, HR_NAMES } from "./civic-mod-phoenix-heat.js";
import { airnowNear, AN_PTS, AN_LBL, aqiCat, aqiColor, AIRNOW_CREDIT, AQI_KEY } from "./civic-mod-airnow.js";
import { LEAF_ICON } from "./civic-icons.js";
import { coolingNear, coolingNote, COOL_PTS, COOL_C, COOL_CREDIT, COOL_LINK } from "./civic-mod-az-cooling.js";
import { localNewsBody, eventsBody, eventsCount, RC_CREDIT } from "./civic-mod-scw-local.js";
import { stateNote } from "./civic-state.js";   // loading / failed notes with Retry
import "./civic-mod-scw.css";

// the pages' rail and tab icons (registered here so the shared icon table needn't change)
Object.assign(LEAF_ICON, { scwprofile: "building", scwsafety: "shield", scwheat: "thermo", scwplay: "sparkles" });

export const SCW = "sun-city-west";
const AT = [SCW];
const LIVE = "live", DATA = "data";
const DATA_FILE = "phoenix/scw.json", PLACES_FILE = "phoenix/places.json";
const isSCW = (ctx) => ctx.place?.id === SCW;
const fc = (features) => ({ type: "FeatureCollection", features });
const pt = (ll, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties });
const f0 = (v) => (v == null ? "—" : d3.format(",")(Math.round(v)));
const pct = (v) => (v == null ? "—" : `${v.toFixed(v < 10 ? 1 : 0)}%`);
const money = (v) => (v == null ? "—" : `$${d3.format(",")(Math.round(v / 100) * 100)}`);
const fMon = d3.timeFormat("%b %Y");
const parseMon = (s) => { const [y, m] = s.split("-").map(Number); return new Date(y, m - 1, 1); };
const link = (href, text) => el("a", { href, target: "_blank", rel: "noopener" }, text);
const foot = (t) => el("div", { class: "civ-fp-foot" }, el("span", { title: t }, t));
const lede = (t) => el("p", { class: "civ-fp-lede" }, t);
const wait = (d, what, ctx) => el("div", { class: "civ-fp-body" }, stateNote(d, { what, ctx, cls: "civ-empty" }));

const scwData = (ctx) => file(DATA_FILE, ctx);
const placesFile = (ctx) => file(PLACES_FILE, ctx);
const shape = (ctx, id = SCW) => placesFile(ctx).data?.features.find((f) => f.properties.id === id) || null;
const both = (ctx) => { const a = scwData(ctx), b = placesFile(ctx); if (a.err || b.err) return { err: a.err || b.err }; return a.data && b.data ? { d: a.data, p: b.data } : null; };
/** a row: label, value, and an optional note under or a link */
const kv = (l, v, o = {}) => el(o.href ? "a" : "div", { class: `scw-kv${o.hl ? " hl" : ""}`, title: o.title || null, href: o.href || null, target: o.href ? "_blank" : null, rel: o.href ? "noopener" : null },
  el("span", {}, l, o.note ? el("small", {}, o.note) : null), el("b", {}, v));
const bboxOf = (g, pad = 0) => { let w = 180, s = 90, e = -180, n = -90; const walk = (c) => { if (typeof c[0] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); }; walk(g.coordinates); return [[w - pad, s - pad * 0.8], [e + pad, n + pad * 0.8]]; };
const viewOf = (b, z = 12.4) => ({ center: [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2], zoom: z, bounds: b });
/** the page's view: Sun City West's outline with a margin (pad in degrees), until the outline loads its centre */
const scwView = (pad, z) => (ctx) => { const f = shape(ctx); return f ? viewOf(bboxOf(f.geometry, pad), z) : { center: ctx.place.ll, zoom: z }; };

// ------------------------------------------------------------------ map layers shared by the pages
const C_SCW = "var(--m-scwprofile, var(--accent))";
const CARE_C = "var(--m-lstops, var(--accent))";   // hospitals and urgent care (distinct from AirNow's green-to-red)
/** a map key: [colour, label, mark?] where mark is "ring" (hollow, as the map draws it) or "small" */
const legend = (...items) => el("div", { class: "scw-legend" }, ...items.map(([c, t, mk]) => el("span", {}, el("i", { "data-mk": mk || null, style: `--kc:${c}` }), t)));
/** Sun City West's own fill (the dashed home outline is the shell's) */
const SCW_FILL = { id: "scw-fill", title: "Sun City West", kind: "fill", passive: true, color: C_SCW,
  data: (ctx) => { const f = shape(ctx); return f ? fc([{ ...f, properties: { title: "Sun City West", fop: 0.07 } }]) : null; } };
/** the neighbours' outlines, faint, with their names (and a fact) as labels */
const NEIGH_FILL = { id: "scw-nb", title: "Neighbours", kind: "fill", passive: true, color: "var(--muted)",
  data: (ctx) => { const p = placesFile(ctx).data; return p ? fc(p.features.filter((f) => f.properties.id !== SCW).map((f) => ({ ...f, properties: { title: f.properties.name, fop: 0.025 } }))) : null; } };
const neighLabels = (fact) => ({ id: "scw-nbl", title: "Place names", kind: "label", passive: true, color: "var(--ink)",
  data: (ctx) => { const p = placesFile(ctx).data, d = scwData(ctx).data; if (!p) return null;
    return fc(p.features.map((f) => pt(f.properties.ll, { title: f.properties.name, label: fact ? fact(f.properties, d) : f.properties.name }))); } });
/** OSM points of one kind near Sun City West → circles; o: { kinds, color, r, filter, label, max } */
const poi = (id, title, o) => ({ id, title, icon: o.icon || "pin", color: o.color, kind: "circle", optional: !!o.optional,
  data: (ctx) => { const d = scwData(ctx).data; if (!d?.osm) return null;
    const xs = o.kinds.flatMap((k) => (d.osm.places[k] || []).map((x) => ({ ...x, k }))).filter((x) => (o.filter ? o.filter(x) : true)).filter((x) => km(x.ll, ctx.place.ll) <= (o.max || 12));
    return fc(xs.map((x) => pt(x.ll, { id: x.id, title: x.name || o.unnamed || title, body: o.body ? o.body(x) : "", r: o.r || 6, meta: `${km(x.ll, ctx.place.ll).toFixed(1)} km · © OpenStreetMap contributors` }))); } });

// ================================================================== COMMUNITY PROFILE
const CENSUS_NOTE = "ACS figures are 5-year estimates (2020–2024) with a margin of error; the census counts are exact.";
const ROW_KEYS = [["sun-city-west", "Sun City West"], ["sun-city", "Sun City"], ["surprise", "Surprise"], ["maricopa", "Maricopa County"], ["az", "Arizona"]];
function profileNeed(ctx) { const b = both(ctx); if (!b || b.err) return b; const c = b.d.census; if (!c) return { err: new Error("no census section") }; return { c, me: c.places[SCW], p: b.p, d: b.d }; }

function factsPanel(d) {
  const m = d.me, hist = [...d.c.decennial.map((h) => ({ x: h.year, y: h.pop, k: "census" })), { x: 2022, y: m.pop, k: "acs" }];
  const chart = el("div", { class: "scw-chart", style: "height:118px" });
  requestAnimationFrame(() => { if (chart.isConnected) popChart(chart, hist); });
  return float(el("div", { class: "civ-fp-body" },
    lede(`Sun City West is an unincorporated census-designated place: no city government, so Maricopa County governs it. Nearly everyone here is retired or near it.`),
    el("div", { class: "scw-kvs" },
      kv("People", f0(m.pop), { note: `± ${f0(m.pop_moe)} · ACS ${d.c.years}`, hl: true }),
      kv("Median age", `${m.median_age}`, { note: `± ${m.median_age_moe} · Maricopa County ${d.c.places.maricopa.median_age}`, hl: true }),
      kv("Aged 65 and over", pct(m.pct65), { note: `85 and over: ${pct(m.pct85)} · under 18: ${pct(m.pct_u18)}` }),
      kv("Households", f0(m.households), { note: `${f0(m.housing_units)} homes · ${pct(m.owner_pct)} owner-occupied` }),
      kv("Homes empty on survey day", pct(m.vacant_pct), { note: "mostly seasonal: winter residents' homes count as vacant in summer" }),
      kv("Median household income", money(m.income), { note: `± ${money(m.income_moe)} · much of it retirement income` }),
      kv("Median home value", money(m.home_value)),
      kv("Veterans", pct(m.veterans_pct), { note: "of adults" })),
    el("p", { class: "scw-sub" }, "People over time: census counts 2000–2020, then the ACS estimate (hollow)"),
    chart,
    foot(`${d.c.credit} · public domain · ${CENSUS_NOTE}`)), "scw:facts");
}
function popChart(host, pts, dom = [20000, 30000]) {
  const W = host.clientWidth || 300, H = host.clientHeight || 118, m = { l: 42, r: 10, t: 10, b: 20 };
  const svg = d3.select(host).append("svg").attr("width", W).attr("height", H).attr("class", "scw-svg");
  const x = d3.scaleLinear([1998, 2024], [m.l, W - m.r]), y = d3.scaleLinear(dom, [H - m.b, m.t]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues([2000, 2010, 2020]).tickFormat(d3.format("d")).tickSize(0).tickPadding(5)).call((g) => g.select(".domain").remove());
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(3).tickFormat(d3.format("~s")).tickSize(0).tickPadding(5)).call((g) => g.select(".domain").remove());
  svg.append("path").datum(pts).attr("d", d3.line().x((p) => x(p.x)).y((p) => y(p.y))).attr("class", "scw-line");
  svg.selectAll("circle").data(pts).join("circle").attr("cx", (p) => x(p.x)).attr("cy", (p) => y(p.y)).attr("r", 4).attr("class", (p) => `scw-pt ${p.k}`)
    .append("title").text((p) => `${p.k === "acs" ? "ACS 2020–2024 estimate" : `${p.x} census`}: ${f0(p.y)}`);
  svg.selectAll("text.lbl").data(pts).join("text").attr("class", "scw-lbl").attr("x", (p) => x(p.x)).attr("y", (p) => y(p.y) - 8).attr("text-anchor", "middle").text((p) => d3.format(".3~s")(p.y));
}
function neighboursPanel(d) {
  const rows = ROW_KEYS.map(([k, n]) => ({ k, n, x: d.c.places[k] })).filter((r) => r.x);
  const bars = (key, fmt, max) => el("div", { class: "scw-bars" }, ...rows.map((r) => el("div", { class: `scw-bar${r.k === SCW ? " me" : ""}`, title: `${r.x.name}: ${fmt(r.x[key])}` },
    el("span", {}, r.n), el("i", {}, el("u", { style: `width:${Math.max(2, (100 * (r.x[key] || 0)) / max)}%` })), el("b", {}, fmt(r.x[key])))));
  return float(el("div", { class: "civ-fp-body" },
    lede("Sun City West next to its neighbours, the county and the state. Both Sun Cities are age-restricted Del Webb communities; Surprise around them is a young, fast-growing city."),
    el("p", { class: "scw-sub" }, "Median age"), bars("median_age", (v) => (v == null ? "—" : v.toFixed(1)), 80),
    el("p", { class: "scw-sub" }, "Aged 65 and over"), bars("pct65", pct, 100),
    el("p", { class: "scw-sub" }, "Median household income"), bars("income", money, 100000),
    foot(`${d.c.credit} · public domain`)), "scw:nb");
}
// who serves an unincorporated place, and which local feeds are shown or not (with why): facts and links only
const SERVES = [
  ["Government", "Maricopa County", "Unincorporated: the Board of Supervisors (District 4) is the local government", "https://www.maricopa.gov/"],
  ["Law enforcement", "Maricopa County Sheriff's Office", "Patrols unincorporated Sun City West", "https://www.mcso.org/"],
  ["Fire and EMS", "Arizona Fire & Medical Authority", "Formed 2017 from the Sun City West fire district; Sun City has its own district", "https://afma.az.gov/"],
  ["Recreation", "Recreation Centers of Sun City West", "A private nonprofit owned by its members: golf, pickleball, clubs, pools", "https://suncitywest.com/"],
  ["Library", "Sun City West Library", "Run with the Recreation Centers (OpenStreetMap)", "https://suncitywest.com/"],
];
function servesPanel() {
  return float(el("div", { class: "civ-fp-body" },
    el("div", { class: "scw-kvs" }, ...SERVES.map(([l, v, note, href]) => kv(l, v, { note, href }))),
    foot("Facts from each body's own site and OpenStreetMap (ODbL); District 4 from the County's supervisor-district layer · no logos, no endorsement")), "scw:serves");
}
const profileStage = {
  layout: "map", pane: "none",
  layers: [NEIGH_FILL, SCW_FILL, neighLabels((p, d) => { const c = d?.census?.places?.[p.id]; return c ? `${p.name}\nmedian age ${c.median_age}` : `${p.name}\n${f0(p.pop2020)} people (2020)`; })],
  view: () => viewOf([[-112.46, 33.585], [-112.23, 33.72]], 11.6),
  panels: (ctx) => { const d = profileNeed(ctx);
    if (!d || d.err) return [{ id: "scw-facts", title: "Census Facts", place: "left", el: wait(d, "the census facts", ctx) }];
    return [{ id: "scw-facts", title: "Census Facts", place: "left", el: factsPanel(d) },
      { id: "scw-news", title: "Local News", place: "left", el: float(localNewsBody(ctx, { foot }), "scw:news") },
      { id: "scw-nb", title: "Neighbours Compared", place: "right", el: neighboursPanel(d) },
      { id: "scw-serves", title: "Who Serves Sun City West", place: "right", el: servesPanel() }]; },
};
export const profileDef = (K) => ({
  id: "scwprofile", title: "Community Profile", tileTitle: "Community Profile", scale: "muni", at: AT, reach: 2, eyebrow: "Sun City West", heading: "Community Profile",
  stage: profileStage, need: profileNeed,
  status: (ctx) => { const d = profileNeed(ctx); return { kind: DATA, text: "Data", long: `${d?.c?.credit || "U.S. Census Bureau, ACS 2024 5-year and the 2000–2020 censuses"} (public domain); outlines: Census TIGERweb (public domain). Local News, live: ${RC_CREDIT}; Maricopa County headlines (© all rights reserved: headlines and links only, via the relay); County building permits (counts only, non-commercial use).` }; },
  source: () => "U.S. Census Bureau",
  badge: (d) => `${d.me.median_age}`,
  tileKpis: (d) => [[`${d.me.median_age}`, "median age"], [pct(d.me.pct65), "aged 65 and over"]],
  kpis: (d) => [["People", f0(d.me.pop), `ACS ${d.c.years}`], ["Median age", `${d.me.median_age}`, "years"], ["Aged 65+", pct(d.me.pct65)], ["Households", f0(d.me.households)]],
  mini: (host, d) => K.rowsList(host, ROW_KEYS.slice(0, 4).map(([k, n]) => [n, `${d.c.places[k]?.median_age ?? "—"}`, (d.c.places[k]?.median_age || 0) / 80, { hl: k === SCW }]), { fit: true, bars: true }),
});

// ================================================================== PUBLIC SAFETY
const PS_C = "var(--m-scwsafety, var(--accent))";
function safetyNeed(ctx) {
  const b = both(ctx); if (!b || b.err) return b; const s = b.d.safety; if (!s?.violent) return { err: new Error("no safety section") };
  const roll = (k) => { const x = s[k], n = x.count.length; const last12 = d3.sum(x.count.slice(-12)), prev12 = d3.sum(x.count.slice(-24, -12)); return { last12, prev12, last: x.months[n - 1], change: prev12 ? (last12 - prev12) / prev12 : null }; };
  return { s, v: roll("violent"), pr: roll("property"), d: b.d };
}
const ago12 = (m) => { const t = parseMon(m); return `${fMon(d3.timeMonth.offset(t, -11))}–${fMon(t)}`; };
const chg = (c) => (c == null ? "" : `${c > 0 ? "+" : ""}${Math.round(c * 100)}% on the year before`);
function rateChart(host, s, who = "MCSO") {
  // 12-month rolling rate per 100,000: MCSO violent and property, against Arizona (dashed)
  const W = host.clientWidth || 320, H = host.clientHeight || 150, m = { l: 36, r: 10, t: 10, b: 20 };
  const svg = d3.select(host).append("svg").attr("width", W).attr("height", H).attr("class", "scw-svg");
  const series = [["violent", "rate", "scw-line v"], ["violent", "rate_az", "scw-line v az"], ["property", "rate", "scw-line p"], ["property", "rate_az", "scw-line p az"]].map(([k, f, cls]) => {
    const x = s[k], vals = x[f].map((v, i) => ({ t: parseMon(x.months[i]), v }));
    const r = vals.map((p, i) => (i < 11 ? null : { t: p.t, v: d3.sum(vals.slice(i - 11, i + 1), (q) => q.v || 0) })).filter(Boolean);
    return { cls, k, f, r };
  });
  const all = series.flatMap((x) => x.r);
  const x = d3.scaleTime(d3.extent(all, (p) => p.t), [m.l, W - m.r]), y = d3.scaleLinear([0, d3.max(all, (p) => p.v) * 1.05], [H - m.b, m.t]).nice(4);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(5).tickSize(0).tickPadding(5)).call((g) => g.select(".domain").remove());
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(5)).call((g) => g.select(".domain").remove());
  for (const sr of series) svg.append("path").datum(sr.r).attr("class", sr.cls).attr("d", d3.line().x((p) => x(p.t)).y((p) => y(p.v)))
    .append("title").text(`${sr.f === "rate_az" ? "Arizona" : who} ${sr.k} offences per 100,000, past 12 months`);
}
function reportsPanel(d) {
  const s = d.s, host = el("div", { class: "scw-chart", style: "height:150px" });
  requestAnimationFrame(() => { if (host.isConnected) try { rateChart(host, s); } catch (e) { console.warn("[scw] rates:", e?.message || e); } });
  return float(el("div", { class: "civ-fp-body" },
    lede(`Offences the Sheriff's Office reported to the FBI. These cover all of MCSO's patrol area (unincorporated Maricopa County and its contract towns, about ${f0(s.population)} people), not Sun City West alone: no open source publishes Sun City West's own numbers.`),
    el("div", { class: "scw-kvs" },
      kv("Violent offences", f0(d.v.last12), { note: `${ago12(d.v.last)} · ${chg(d.v.change)}`, hl: true }),
      kv("Property offences", f0(d.pr.last12), { note: `${ago12(d.pr.last)} · ${chg(d.pr.change)}`, hl: true }),
      kv("Latest month reported", fMon(parseMon(d.v.last)), { note: "the FBI publishes with a lag of months" })),
    el("p", { class: "scw-leg" }, el("i", { class: "scw-key v" }), "violent", el("i", { class: "scw-key p" }), "property · offences per 100,000 people over the past 12 months · dashed: Arizona"),
    host,
    foot(`${s.credit} (cde.ucr.cjis.gov), public domain · counts only, no names`)), "scw:reports");
}
function respondsPanel(ctx, d) {
  const near = (k, f) => (d.d.osm?.places[k] || []).filter((x) => x.name && (!f || f(x))).map((x) => ({ ...x, km: km(x.ll, ctx.place.ll) })).sort((a, b) => a.km - b.km);
  const sheriff = near("police", (x) => /sheriff/i.test(x.name))[0], fire = near("fire", (x) => /arizona fire/i.test(x.name)).slice(0, 3), hosp = near("hospital", (x) => !/behavioral|rehab|destiny/i.test(x.name)).slice(0, 2);
  return float(el("div", { class: "civ-fp-body" },
    el("div", { class: "scw-kvs" },
      kv("Sheriff", "Maricopa County Sheriff's Office", { note: sheriff ? `${sheriff.name}, ${sheriff.km.toFixed(1)} km (OpenStreetMap)` : "patrols unincorporated Sun City West", href: "https://www.mcso.org/" }),
      kv("Fire and EMS", "Arizona Fire & Medical Authority", { note: fire.length ? fire.map((x) => `${x.name.replace(/^Arizona Fire &? ?Medical Authority /, "")} ${x.km.toFixed(1)} km`).join(" · ") : "", href: "https://afma.az.gov/" }),
      ...hosp.map((x) => kv("Hospital", x.name, { note: `${x.km.toFixed(1)} km (OpenStreetMap)` })),
      kv("Emergencies", "911", { note: "non-emergency: MCSO 602-876-1011" })),
    el("p", { class: "scw-sub" }, "Not shown, and why"),
    el("div", { class: "scw-kvs" },
      kv("Calls and incident maps", el("em", { class: "civ-tag", "data-kind": "planned" }, "Planned"), { note: "MCSO publishes no open calls-for-service or incident data; its map is a third-party service with no open licence" }),
      kv("Sheriff's news", el("em", { class: "civ-tag", "data-kind": "planned" }, "Planned"), { note: "no feed with reuse terms found" })),
    legend([PS_C, "sheriff / police"], ["var(--bad)", "fire station"], [CARE_C, "hospital"]),
    foot("Stations and hospitals © OpenStreetMap contributors (ODbL) · no crests or logos")), "scw:responds");
}
const safetyStage = {
  layout: "map", pane: "none",
  layers: [SCW_FILL,
    poi("scw-hosp", "Hospitals", { kinds: ["hospital"], color: CARE_C, r: 7, icon: "plus", body: () => "Hospital" }),
    poi("scw-fire", "Fire stations", { kinds: ["fire"], color: "var(--bad)", r: 6, unnamed: "Fire station", body: () => "Fire station" }),
    poi("scw-police", "Sheriff and police", { kinds: ["police"], color: PS_C, r: 7, unnamed: "Police", body: () => "Sheriff / police station" })],
  view: scwView(0.03, 12.6),
  panels: (ctx) => { const d = safetyNeed(ctx);
    if (!d || d.err) return [{ id: "scw-rep", title: "Sheriff's Office Reports", place: "left", el: wait(d, "the Sheriff's Office figures", ctx) }];
    return [{ id: "scw-rep", title: "Sheriff's Office Reports", place: "left", el: reportsPanel(d) }, { id: "scw-resp", title: "Who Responds", place: "right", el: respondsPanel(ctx, d) }]; },
};
export const safetyDef = (K) => ({
  id: "scwsafety", title: "Public Safety", tileTitle: "Public Safety", scale: "muni", at: AT, reach: 2, eyebrow: "Sun City West", heading: "Public Safety",
  stage: safetyStage, need: safetyNeed,
  status: (ctx) => { const d = safetyNeed(ctx); return { kind: DATA, text: d?.v ? `Data · to ${fMon(parseMon(d.v.last))}` : "Data",
    long: "FBI Uniform Crime Reporting, Crime Data Explorer: the Maricopa County Sheriff's Office's monthly violent and property offences (agency-wide, public domain), from data/phoenix/scw.json. Stations and hospitals: OpenStreetMap (ODbL). No incident data or names." }; },
  source: () => "FBI Crime Data Explorer · OSM",
  badge: (d) => f0(d.v.last12),
  tileKpis: (d) => [[f0(d.v.last12), `violent offences, MCSO, 12 months`], [f0(d.pr.last12), "property offences"]],
  kpis: (d) => [["Violent, 12 months", f0(d.v.last12), `MCSO agency-wide · ${chg(d.v.change)}`], ["Property, 12 months", f0(d.pr.last12), chg(d.pr.change)], ["Latest month", fMon(parseMon(d.v.last)), "FBI, with a lag"]],
  mini: (host, d) => K.rowsList(host, [["Violent (MCSO, 12 mo)", f0(d.v.last12)], ["Property (MCSO, 12 mo)", f0(d.pr.last12)], ["Change, violent", chg(d.v.change).replace(" on the year before", "")], ["Latest month", fMon(parseMon(d.v.last))]], { fit: true }),
});

// ================================================================== HEAT & HEALTH
const HR_COL = ["var(--live, var(--good))", "var(--warn)", "color-mix(in srgb, var(--warn) 45%, var(--bad))", "var(--bad)", "color-mix(in srgb, var(--bad) 70%, #8a2be2)"];
// NOAA RCC ACIS daily highs at Luke AFB (the nearest first-order station, ~12 km south; public domain, CORS-open)
const LUKE = { sid: "LUF", name: "Luke AFB" };
function lukeDays(ctx, stn = LUKE) {
  const y = new Date().getFullYear(), today = new Date().toISOString().slice(0, 10);
  return cached(`acis:${stn.sid.toLowerCase()}:${today}`, () => fetch("https://data.rcc-acis.org/StnData", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sid: stn.sid, sdate: `${y - 1}-01-01`, edate: today, elems: [{ name: "maxt" }] }) }).then((r) => { if (!r.ok) throw new Error(`ACIS ${r.status}`); return r.json(); }).then((j) => {
    const rows = (j.data || []).map(([d, v]) => [d, +v]).filter(([, v]) => Number.isFinite(v));
    const cur = rows.filter(([d]) => d.startsWith(String(y))), prev = rows.filter(([d]) => d.startsWith(String(y - 1)));
    const months = d3.range(12).map((m) => ({ m, n100: cur.filter(([d, v]) => +d.slice(5, 7) === m + 1 && v >= 100).length, n110: cur.filter(([d, v]) => +d.slice(5, 7) === m + 1 && v >= 110).length }));
    return { year: y, n110: cur.filter(([, v]) => v >= 110).length, n100: cur.filter(([, v]) => v >= 100).length, max: cur.length ? d3.max(cur, (r) => r[1]) : null, maxDay: cur.length ? cur[d3.maxIndex(cur, (r) => r[1])][0] : null,
      prev110: prev.filter(([, v]) => v >= 110).length, prev100: prev.filter(([, v]) => v >= 100).length, last: cur.at(-1)?.[0] || null, months };
  }), ctx);
}
const fDay = (t, ctx) => new Date(t).toLocaleDateString([], { weekday: "short", timeZone: tzOf(ctx.place) || undefined });
const fDate = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" });
const fC = (f) => Math.round(((f - 32) * 5) / 9);
const toF = (c) => Math.round((c * 9) / 5 + 32);
function heatNeed(ctx) {
  const hr = heatRisk(ctx), wx = weather(ctx.place.ll, ctx), b = both(ctx);
  if (!hr.data && !hr.err && !wx.data) return null;
  if (!hr.data && !wx.data) return { err: hr.err || wx.err };
  return { hr: hr.data || null, hrErr: hr.err, wx: wx.data || null, luke: lukeDays(ctx), an: airnowNear(ctx), cool: coolingNear(ctx), d: b?.d || null };
}
function heatPanel(ctx, h) {
  const cur = h.wx?.current, daily = h.wx?.daily, days = h.hr || [];
  const cells = el("div", { class: "scw-hr" }, ...days.map((x, i) => el("div", { class: "scw-hr-d", style: `--c:${HR_COL[x.v]}`, title: `${fDay(x.t, ctx)}: HeatRisk ${HR_NAMES[x.v].toLowerCase()} (NWS)` },
    el("b", {}, i ? fDay(x.t, ctx) : "Today"), el("i", {}), el("span", {}, `${x.v}`), daily?.temperature_2m_max?.[i] != null ? el("small", {}, `${toF(daily.temperature_2m_max[i])}°F`) : null)));
  const top = days.length ? days.reduce((a, b) => (b.v > a.v ? b : a)) : null;
  const L = h.luke?.data;
  return float(el("div", { class: "civ-fp-body" },
    lede(`Heat is the main weather risk for an older community: the body cools less well with age and many medicines. NWS HeatRisk rates each day 0 to 4 for Sun City West itself.`),
    cur ? el("div", { class: "scw-kvs" },
      kv("Now", `${toF(cur.temperature_2m)}°F`, { note: `feels like ${toF(cur.apparent_temperature)}°F · ${Math.round(cur.temperature_2m)} °C (Open-Meteo)`, hl: true }),
      top ? kv("This week", HR_NAMES[top.v], { note: top.v > (days[0]?.v ?? 0) ? `highest on ${fDay(top.t, ctx)}` : "highest HeatRisk all week" }) : kv("HeatRisk", h.hrErr ? "not answering" : "loading…")) : null,
    days.length ? cells : el("p", { class: "note civ-empty" }, h.hrErr ? "NWS HeatRisk isn't answering." : "Loading HeatRisk…"),
    el("p", { class: "scw-sub" }, `Hot days at ${LUKE.name}, ${L?.year ?? ""}`),
    L ? el("div", { class: "scw-kvs" },
      kv("110 °F or hotter", `${L.n110} days`, { note: `${L.prev110} in ${L.year - 1}`, hl: true }),
      kv("100 °F or hotter", `${L.n100} days`, { note: `${L.prev100} in ${L.year - 1}` }),
      kv("Hottest", L.max != null ? `${L.max}°F` : "—", { note: L.maxDay ? `${fDate(L.maxDay)} (${fC(L.max)} °C) · data to ${fDate(L.last)}` : "" })) : el("p", { class: "note civ-empty" }, h.luke?.err ? "ACIS isn't answering." : "Loading…"),
    L ? monthStrip(L) : null,
    foot("NWS HeatRisk (experimental, public domain) · NOAA RCC ACIS, Luke AFB daily highs (public domain) · Open-Meteo (CC BY 4.0)")), "scw:heat");
}
const monthStrip = (L) => el("div", { class: "scw-months", title: "Days at or over 100 °F (bar) and 110 °F (dark) each month this year" },
  ...L.months.map((x) => el("div", { class: "scw-mo" }, el("i", { style: `height:${(100 * x.n100) / 31}%` }, el("u", { style: `height:${x.n100 ? (100 * x.n110) / x.n100 : 0}%` })), el("b", {}, "JFMAMJJASOND"[x.m]))));
/** AirNow's ValidDate (MM/DD/YY or YYYY-MM-DD) and ValidTime (HH:MM, UTC) → the local hour at the place */
function anLocal(s, ctx) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s.date || ""), q = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.date || ""), [hh, mm] = String(s.time || "").split(":").map(Number);
  const [y, mo, d] = m ? [+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1], +m[2]] : q ? [+q[1], +q[2], +q[3]] : [];
  if (!y || !Number.isFinite(hh)) return s.time || "";
  return new Date(Date.UTC(y, mo - 1, d, hh, mm || 0)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: tzOf(ctx.place) || undefined });
}
function airPanel(ctx, h) {
  const a = h.an?.data, st = a?.stations?.slice(0, 5) || [];
  return float(el("div", { class: "civ-fp-body" },
    st.length ? el("div", { class: "scw-kvs" }, ...st.map((s, i) => kv(s.name, el("span", { class: "scw-aqi", style: `--c:${aqiColor(s.aqi)}` }, `${s.aqi}`), { note: `${aqiCat(s.aqi)} · ${s.km.toFixed(0)} km · ${anLocal(s, ctx)}`, hl: i === 0 })))
      : el("p", { class: "note civ-empty" }, h.an?.err ? "AirNow isn't answering." : "Loading the nearest AirNow stations…"),
    el("p", { class: "note" }, "Ozone matters most in summer afternoons, dust and smoke (PM10, PM2.5) on windy and winter days. Arizona's High Pollution Advisories show on Right Now."),
    foot(`${AIRNOW_CREDIT}`)), "scw:air");
}
function carePanel(ctx, h) {
  const d = h.d, near = (k, f) => (d?.osm?.places[k] || []).filter((x) => x.name && (!f || f(x))).map((x) => ({ ...x, km: km(x.ll, ctx.place.ll) })).sort((a, b) => a.km - b.km);
  const hosp = near("hospital", (x) => !/behavioral|destiny|avenir/i.test(x.name)).slice(0, 3), urgent = near("clinic", (x) => /urgent|same day/i.test(x.name)).slice(0, 2);
  return float(el("div", { class: "civ-fp-body" },
    el("div", { class: "scw-kvs" },
      ...hosp.map((x, i) => kv(x.name, `${x.km.toFixed(1)} km`, { note: "hospital", hl: i === 0 })),
      ...urgent.map((x) => kv(x.name, `${x.km.toFixed(1)} km`, { note: "urgent care" })),
      ...coolRows(ctx, h.cool),
      kv("Heat season", "May 1 – Sep 30", { note: "Maricopa County's heat-illness surveillance season" })),
    legend([CARE_C, "hospital / urgent care"], [COOL_C, "cooling / hydration site (grey: closed for the season)"], ...AQI_KEY),
    foot(`Hospitals and clinics © OpenStreetMap contributors (ODbL) · ${COOL_CREDIT} · in an emergency call 911`)), "scw:care");
}
/** the cooling and hydration rows of the Cooling & Care panels (shared with the town pages): a summary, then the nearest two */
function coolRows(ctx, d) {
  const xs = d && !d.err ? d.near.slice(0, 2) : [];
  return [kv("Cooling and hydration sites", d && !d.err ? `${d.near.length}` : "…", { note: coolingNote(d, ctx.place.name), href: COOL_LINK, hl: !!d?.open?.length }),
    ...xs.map((x) => kv(x.name, `${x.km.toFixed(1)} km`, { note: `${x.type.toLowerCase()} · ${x.open ? (x.hours || "open this season") : `closed for the season (${x.season || "summer only"})`}` }))];
}
const heatStage = {
  layout: "map", pane: "none",
  layers: [SCW_FILL, AN_PTS, AN_LBL, COOL_PTS,
    poi("scw-care", "Hospitals and urgent care", { kinds: ["hospital", "clinic"], filter: (x) => x.k === "hospital" ? !/behavioral|destiny|avenir/i.test(x.name) : /urgent|same day/i.test(x.name), color: CARE_C, r: 7, body: (x) => (x.k === "hospital" ? "Hospital" : "Urgent care") })],
  view: scwView(0.06, 11.8),
  panels: (ctx) => { const h = heatNeed(ctx);
    if (!h || h.err) return [{ id: "scw-heat", title: "Heat Risk", place: "left", el: wait(h, "the heat forecast", ctx) }];
    return [{ id: "scw-heat", title: "Heat Risk", place: "left", el: heatPanel(ctx, h) }, { id: "scw-air", title: "Air Quality Nearby", place: "right", el: airPanel(ctx, h) }, { id: "scw-care", title: "Cooling & Care", place: "right", el: carePanel(ctx, h) }]; },
};
export const heatDef = (K) => ({
  id: "scwheat", title: "Heat & Health", tileTitle: "Heat & Health", scale: "muni", at: AT, reach: 3, eyebrow: "Sun City West", heading: "Heat & Health",
  stage: heatStage, need: heatNeed,
  season: (m) => Math.max(0.35, Math.exp(-0.5 * ((Math.min(Math.abs(m - 7.3), 12 - Math.abs(m - 7.3))) / 2.1) ** 2)), seasonal: false,
  status: () => ({ kind: LIVE, text: "Live", long: "Live: NWS HeatRisk at Sun City West (experimental, public domain), Open-Meteo now (CC BY 4.0), NOAA RCC ACIS daily highs at Luke AFB (public domain), EPA AirNow stations (public domain, preliminary). Hospitals: OpenStreetMap (ODbL). Cooling and hydration sites: MAG Heat Relief Network (no licence stated · non-commercial use; seasonal, May to October)." }),
  source: () => "NWS HeatRisk · ACIS · AirNow",
  badge: (d) => (d.hr?.length ? HR_NAMES[d.hr[0].v] : ""),
  tileKpis: (d) => [[d.hr?.length ? `${d.hr[0].v} · ${HR_NAMES[d.hr[0].v]}` : "—", "HeatRisk today (NWS)"], [d.luke?.data ? `${d.luke.data.n110}` : "…", `days ≥ 110 °F at Luke AFB, ${new Date().getFullYear()}`]],
  kpis: (d) => [["HeatRisk today", d.hr?.length ? HR_NAMES[d.hr[0].v] : "—", "NWS, 0–4"], ["110 °F days", d.luke?.data ? `${d.luke.data.n110}` : "…", "Luke AFB, this year"], ["Nearest AQI", d.an?.data?.stations?.[0] ? `${d.an.data.stations[0].aqi}` : "…", "EPA AirNow"]],
  mini: (host, d) => K.rowsList(host, (d.hr || []).map((x, i) => [i ? new Date(x.t).toLocaleDateString([], { weekday: "short" }) : "Today", HR_NAMES[x.v], (x.v + 0.4) / 4.4]), { fit: true, bars: true }),
  // alerts: HeatRisk 3 (major) or 4 (extreme) today or tomorrow at Sun City West
  detect: (d) => (d.hr || []).slice(0, 2).filter((x) => x.v >= 3).map((x, i) => ({ id: `scw:hr:${new Date(x.t).toISOString().slice(0, 10)}:${x.v}`, level: x.v >= 4 ? "warn" : "notice", href: "#hazard/scwheat",
    title: `${HR_NAMES[x.v]} heat risk ${i ? "tomorrow" : "today"} in Sun City West`, body: "NWS HeatRisk: limit time outdoors in the afternoon, drink water, check on neighbours." })),
});

// ================================================================== LOCAL RECREATION
const PB_C = "var(--m-scwplay, var(--accent))";
function playNeed(ctx) {
  const b = both(ctx); if (!b || b.err) return b; const o = b.d.osm; if (!o) return { err: new Error("no OSM section") };
  const me = shape(ctx);
  const inside = (x) => !!me && inGeom(me.geometry, x.ll);
  const courts = o.places.pickleball.map((x) => ({ ...x, in: inside(x), km: km(x.ll, ctx.place.ll) }));
  // courts → a site: the nearest named centre within 500 m (where they are grouped on the ground), else a group of courts
  // within 200 m of each other (unnamed on the map)
  const centres = o.places.centre.map((c) => ({ ...c, n: 0, in: inside(c) }));
  const sites = [];
  for (const c of courts) {
    let best = null; for (const s of centres) { const k = km(c.ll, s.ll); if (k < 0.5 && (!best || k < best.k)) best = { s, k }; }
    let site = best ? sites.find((x) => x.centre === best.s) : sites.find((x) => !x.centre && km(x.ll, c.ll) < 0.2);
    if (!site) sites.push(site = { centre: best?.s || null, name: best?.s.name || "", ll: best ? best.s.ll : c.ll, courts: [] });
    site.courts.push(c); if (best) { best.s.n++; c.at = best.s.name; }
  }
  for (const x of sites) { x.n = x.courts.length; x.in = x.courts.some((c) => c.in); x.km = km(x.ll, ctx.place.ll); if (!x.centre) x.ll = [d3.mean(x.courts, (c) => c.ll[0]), d3.mean(x.courts, (c) => c.ll[1])]; }
  const stadium = o.places.stadium.find((x) => /surprise stadium/i.test(x.name)) || null;
  return { courts, sites: sites.sort((a, b) => b.n - a.n), inN: courts.filter((c) => c.in).length, near5: courts.filter((c) => c.km <= 5).length, centres: centres.filter((c) => c.n).sort((a, b) => b.n - a.n), stadium, wx: weather(ctx.place.ll, ctx).data, d: b.d };
}
/** a simple outdoor-play verdict for now from Open-Meteo: heat, wind (pickleball is wind-sensitive), rain, daylight */
function playVerdict(wx) {
  if (!wx?.current) return null;
  const c = wx.current, i = Math.max(0, wx.hourly.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13))), gust = wx.hourly.wind_gusts_10m?.[i] ?? 0, pop = wx.hourly.precipitation_probability?.[i] ?? 0;
  const R = [], add = (l, t) => R.push({ l, t }), feels = c.apparent_temperature;
  if (!c.is_day) add(2, "After dark: lit courts only");
  if (c.precipitation > 0.2 || pop >= 60) add(2, `Rain likely (${pop}%)`); else if (pop >= 30) add(1, `Showers possible (${pop}%)`);
  if (feels >= 38) add(2, `Too hot: feels like ${toF(feels)}°F`); else if (feels >= 32) add(1, `Hot: feels like ${toF(feels)}°F, play early`);
  if (feels <= 4) add(1, `Cold: ${toF(c.temperature_2m)}°F`);
  if (gust >= 40) add(2, `Gusty: ${Math.round(gust / 1.609)} mph gusts`); else if (gust >= 28) add(1, `Breezy: ${Math.round(gust / 1.609)} mph gusts`);
  const v = R.some((r) => r.l === 2) ? "poor" : R.some((r) => r.l === 1) ? "fair" : "good";
  return { v, R, line: v === "good" ? `${toF(c.temperature_2m)}°F, gusts ${Math.round(gust / 1.609)} mph, dry` : R.map((r) => r.t).join(" · ") };
}
const VL = { good: "Good", fair: "Fair", poor: "Poor" }, VC = { good: "var(--live)", fair: "var(--warn)", poor: "var(--bad)" };
function courtsPanel(ctx, d) {
  const v = playVerdict(d.wx);
  return float(el("div", { class: "civ-fp-body" },
    v ? el("p", { class: "scw-verdict", style: `--c:${VC[v.v]}` }, el("b", {}, `${VL[v.v]} for outdoor play now`), el("span", {}, v.line)) : el("p", { class: "note civ-empty" }, "Loading the weather…"),
    el("div", { class: "scw-kvs" },
      kv("Pickleball courts in Sun City West", `${d.inN}`, { note: `${d.near5} within 5 km · ${d.courts.length} in the area mapped`, hl: true }),
      ...d.sites.filter((x) => x.name && (x.in || x.km < 4)).sort((a, b) => b.in - a.in || b.n - a.n).slice(0, 6).map((x) => kv(x.name, `${x.n} court${x.n === 1 ? "" : "s"}`, { note: `${x.km.toFixed(1)} km${x.in ? " · in Sun City West" : ""}` }))),
    el("p", { class: "note" }, "Courts as mapped in OpenStreetMap: a count of mapped courts, not of bookable ones. Courts at the Recreation Centers are for members and their guests."),
    foot("© OpenStreetMap contributors (ODbL) · Open-Meteo (CC BY 4.0) · a weather verdict, not a court rating")), "scw:courts");
}
function aroundPanel(ctx, d) {
  const s = d.stadium, k = s ? km(s.ll, ctx.place.ll) : null, m = ctx.date.getMonth() + 1 + ctx.date.getDate() / 31;
  const st = m >= 2.5 && m <= 3.95 ? "Spring training is on now" : m > 3.95 && m < 12 ? "Next spring training: from late February" : "Spring training starts in late February";
  return float(el("div", { class: "civ-fp-body" },
    el("div", { class: "scw-kvs" },
      kv("Surprise Stadium", k != null ? `${k.toFixed(1)} km` : "Surprise", { note: "spring home of the Kansas City Royals and the Texas Rangers", hl: true }),
      kv("Cactus League", st, { note: "games late February to late March; schedules and tickets are MLB's (link only)", href: "https://www.mlb.com/spring-training" }),
      kv("Golf", "7 Recreation Centers courses", { note: "4 regulation, 3 executive (the Centers' own count); playing weather on Golfing →", href: "#lifestyle/golf" }),
      kv("Library", "Sun City West Library", { note: (d.d.osm.places.library || []).find((x) => /sun city west/i.test(x.name)) ? `${km(d.d.osm.places.library.find((x) => /sun city west/i.test(x.name)).ll, ctx.place.ll).toFixed(1)} km` : "" })),
    foot("Places © OpenStreetMap contributors (ODbL) · MLB schedules are linked, not shown (MLB's terms)")), "scw:around");
}
// pickleball sites: one circle per site, sized and labelled by its number of courts
const pbSites = (ctx) => { const d = playNeed(ctx); return d && !d.err ? d.sites.filter((x) => x.km <= 12) : null; };
const PB_SITES = { id: "scw-pb", title: "Pickleball courts", icon: "sparkles", color: PB_C, kind: "circle",
  data: (ctx) => { const xs = pbSites(ctx); return xs ? fc(xs.map((x, i) => pt(x.ll, { id: `pb${i}`, title: x.name || "Pickleball courts", body: `${x.n} pickleball court${x.n === 1 ? "" : "s"} mapped`, r: 4 + Math.sqrt(x.n) * 2.2, meta: `${x.km.toFixed(1)} km · © OpenStreetMap contributors` }))) : null; } };
const PB_COUNTS = { id: "scw-pbn", title: "Court counts", kind: "label", passive: true, color: "var(--ink)", minzoom: 11.5,
  data: (ctx) => { const xs = pbSites(ctx); return xs ? fc(xs.filter((x) => x.n > 1).map((x) => pt(x.ll, { label: x.name ? `${x.name.replace(/ Recreation Center$/, "")} · ${x.n}` : `${x.n}` }))) : null; } };
const playStage = {
  layout: "map", pane: "none",
  layers: [SCW_FILL,
    PB_SITES, PB_COUNTS,
    poi("scw-ctr", "Recreation centres", { kinds: ["centre", "library"], color: "var(--ink-2, var(--ink))", r: 6, body: (x) => (x.k === "library" ? "Library" : "Recreation / community centre") }),
    poi("scw-stad", "Surprise Stadium", { kinds: ["stadium"], filter: (x) => /surprise stadium/i.test(x.name), color: "var(--warn)", r: 9, body: () => "Spring training: Royals and Rangers" })],
  view: scwView(0.035, 12.4),
  panels: (ctx) => { const d = playNeed(ctx);
    if (!d || d.err) return [{ id: "scw-courts", title: "Pickleball Courts", place: "left", el: wait(d, "the courts", ctx) }];
    return [{ id: "scw-courts", title: "Pickleball Courts", place: "left", el: courtsPanel(ctx, d) }, { id: "scw-around", title: "Ballpark & Courses", place: "right", el: aroundPanel(ctx, d) },
      { id: "scw-events", title: "Upcoming Events", place: "right", el: float(eventsBody(ctx, { foot }), "scw:events") }]; },
};
export const playDef = (K) => ({
  id: "scwplay", title: "Local Recreation", tileTitle: "Local Recreation", scale: "muni", at: AT, reach: 2, eyebrow: "Sun City West", heading: "Local Recreation",
  stage: playStage, need: playNeed,
  status: () => ({ kind: LIVE, text: "Live", long: "Courts, centres and Surprise Stadium: OpenStreetMap (ODbL), data/phoenix/scw.json. Playing weather now: Open-Meteo (CC BY 4.0), live. Upcoming events: Recreation Centers of Sun City West's calendar (no licence stated · non-commercial use), live. MLB schedules are link only (individual use only)." }),
  source: () => "OpenStreetMap · Open-Meteo",
  badge: (d) => `${d.inN} courts`,
  tileKpis: (d) => { const v = playVerdict(d.wx); return [[`${d.inN}`, "pickleball courts mapped"], [v ? VL[v.v] : "…", "outdoor play weather now"]]; },
  kpis: (d, ctx) => { const v = playVerdict(d.wx), n = ctx ? eventsCount(ctx) : null; return [["Pickleball courts", `${d.inN}`, "in Sun City West (OSM)"], ["Play weather now", v ? VL[v.v] : "…", v?.line || ""], ...(n != null ? [["Events, 7 days", `${n}`, "Recreation Centers calendar"]] : [])]; },
  mini: (host, d) => { const xs = d.sites.filter((x) => x.in && x.name).slice(0, 4); return K.rowsList(host, xs.map((x) => [x.name.replace(/ Recreation Center$/, ""), `${x.n} courts`, x.n / (xs[0]?.n || 1)]), { fit: true, bars: true }); },
});

// ================================================================== Vehicle Traffic at Sun City West: the roads view and Transit & Rides
// the main roads: Grand Avenue (US 60) along the southwest edge, R.H. Johnson Blvd through the middle, Bell Road to the
// south, Loop 303 to the west: the view frames them
export const roadsView = (ctx) => (isSCW(ctx) ? viewOf([[-112.43, 33.62], [-112.30, 33.72]], 12.6) : null);
const RIDES = [
  ["Valley Metro Paratransit", "Door-to-door rides for ADA-certified riders; its Northwest Valley area covers Sun City West", "https://www.valleymetro.org/paratransit"],
  ["Northwest Valley Connect", "Nonprofit rides for people 65+, veterans and people with disabilities in the northwest Valley", "https://www.northwestvalleyconnect.org/"],
  ["Benevilla", "Volunteer rides to medical appointments for homebound older adults", "https://benevilla.org/"],
  ["Valley Metro RideChoice", "Subsidised taxi and rideshare for ADA-certified riders and 65+ in taking-part cities (Surprise; ask about Sun City West)", "https://www.valleymetro.org/ridechoice"],
];
export function ridesPanel(ctx) {
  if (!isSCW(ctx)) return null;
  const d = scwData(ctx).data, t = d?.transit;
  const body = el("div", { class: "civ-fp-body" });
  if (!t) body.append(el("p", { class: "note civ-empty" }, scwData(ctx).err ? "Couldn't load the stops." : "Loading…"));
  else {
    const express = t.stops.find((s) => s.routes.some((r) => r.route === "571")), local = t.stops.find((s) => s.routes.some((r) => r.weekday >= 12));
    body.append(lede("No Valley Metro fixed route enters Sun City West. What runs nearest, from the published timetable:"),
      el("div", { class: "scw-kvs" },
        express ? kv(`${express.name}`, `${express.km.toFixed(1)} km`, { note: `Route 571 Surprise Express to downtown Phoenix: ${express.routes[0].weekday} weekday departures (both ways), commute hours, none at weekends`, hl: true }) : null,
        local ? kv(`${local.name}`, `${local.km.toFixed(1)} km`, { note: local.routes.map((r) => `Route ${r.route} ${r.name}: ${r.weekday} weekday departures`).join(" · ") }) : null),
      el("p", { class: "scw-sub" }, "Rides for older adults"),
      el("div", { class: "scw-kvs" }, ...RIDES.map(([n, note, href]) => kv(n, "↗", { note, href }))));
  }
  body.append(foot(`Valley Metro GTFS via the City of Phoenix Open Data portal (ODC-BY), not endorsed by Valley Metro · services: their own pages (facts and links only)`));
  return { id: "scw-rides", title: "Transit & Rides", place: "right", el: float(body, "scw:rides") };
}

// shared with the northwest Valley's generic town pages (civic-mod-scw-nw.js)
export { kv, f0, pct, money, fMon, parseMon, link, foot, lede, wait, fc, pt, bboxOf, viewOf, legend, popChart, rateChart, ago12, chg,
  lukeDays, LUKE, monthStrip, anLocal, HR_COL, toF, fC, fDay, fDate, CARE_C, PS_C, coolRows };
