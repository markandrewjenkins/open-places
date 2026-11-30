// Open Places: Maricopa County's municipalities other than Sun City West (which has its own pages, civic-mod-scw.js):
// the northwest Valley around it first (Sun City, Surprise, El Mirage, Youngtown, Peoria, Glendale, Buckeye, Goodyear),
// then every other city and town and the main census-designated places. Each gets the same three local pages, from
// sources with a stated licence that cover every one of them (see docs/metro-sun-city-west.md):
//   * Community Profile (Civic): ACS facts, census counts 2000–2020, growth / age / income next to the neighbours, who
//     governs it and who polices it
//   * Public Safety (Civic): the reporting police agency's monthly violent and property offences (FBI), the city's own
//     department where it has one, else the Sheriff's agency-wide figures, labelled; stations and hospitals on the map
//   * Heat & Health (Hazards): NWS HeatRisk at the town, 100 / 110 °F days at the nearest ACIS airport station, AirNow, hospitals and
//     urgent care, and the nearest cooling and hydration sites (MAG Heat Relief Network: no licence stated, non-commercial
//     use; civic-mod-az-cooling.js)
// Golfing (civic-mod-golf.js) shows the courses within 6 km of each town; the Phoenix region's pages apply as well.
//
// Sources: data/phoenix/munis.json (pipelines/phoenix/nw.py): U.S. Census Bureau ACS 2024 5-year via Census Reporter and the
// 2000–2020 censuses (public domain); FBI Crime Data Explorer (public domain); OpenStreetMap (ODbL). Outlines:
// data/phoenix/places.json (Census TIGERweb, public domain). Live: NWS HeatRisk, NOAA RCC ACIS, EPA AirNow (public
// domain), Open-Meteo (CC BY 4.0), MAG Heat Relief Network (no licence stated · non-commercial use).
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { file, weather, km } from "./civic-data.js";
import { float } from "./civic-float.js";
import { heatRisk, HR_NAMES } from "./civic-mod-phoenix-heat.js";
import { airnowNear, AN_PTS, AN_LBL, aqiCat, aqiColor, AIRNOW_CREDIT } from "./civic-mod-airnow.js";
import { LEAF_ICON } from "./civic-icons.js";
import { kv, f0, pct, money, fMon, parseMon, foot, lede, wait, fc, pt, bboxOf, viewOf, legend, popChart, rateChart, ago12, chg,
  lukeDays, monthStrip, anLocal, HR_COL, toF, fC, fDay, fDate, CARE_C, PS_C, coolRows } from "./civic-mod-scw.js";
import { coolingNear, COOL_PTS, COOL_C, COOL_CREDIT } from "./civic-mod-az-cooling.js";
import { CALL_AT } from "./civic-mod-scw-calls.js";

Object.assign(LEAF_ICON, { nwprofile: "building", nwsafety: "shield", nwheat: "thermo" });

/** the towns with these pages, and what the census and the FBI can't say about each: who governs it, its site */
export const NW = {
  "sun-city": { gov: "Maricopa County", note: "Unincorporated census-designated place: the County governs it (Board of Supervisors, District 4)", href: "https://www.maricopa.gov/",
    more: [["Recreation", "Recreation Centers of Sun City", "A private nonprofit owned by its members: golf, pools, clubs", "https://www.suncityaz.org/"]],
    about: "an age-restricted Del Webb community, the first Sun City (1960)" },
  surprise: { gov: "City of Surprise", note: "Incorporated city with its own council, police and fire departments", href: "https://surpriseaz.gov/", about: "one of the Valley's fastest-growing cities, around both Sun Cities" },
  "el-mirage": { gov: "City of El Mirage", note: "Incorporated city with its own council and police department", href: "https://elmirageaz.gov/", about: "a young, mostly residential city between Surprise and Youngtown" },
  youngtown: { gov: "Town of Youngtown", note: "Incorporated town; it contracts policing to the Maricopa County Sheriff's Office", href: "https://www.youngtownaz.org/", about: "a small town, founded in 1954 as an early retirement community" },
  peoria: { gov: "City of Peoria", note: "Incorporated city with its own council, police and fire departments", href: "https://www.peoriaaz.gov/", about: "a large city running north to Lake Pleasant" },
  glendale: { gov: "City of Glendale", note: "Incorporated city with its own council, police and fire departments", href: "https://www.glendaleaz.gov/", about: "the northwest Valley's largest city, home to the stadium district and Luke AFB" },
  buckeye: { gov: "City of Buckeye", note: "Incorporated city with its own council, police and fire departments", href: "https://www.buckeyeaz.gov/", about: "a vast, fast-growing city on the Valley's western edge" },
  goodyear: { gov: "City of Goodyear", note: "Incorporated city with its own council, police and fire departments", href: "https://www.goodyearaz.gov/", about: "a growing city south of I-10 along the Estrella Mountains" },
  // the rest of Maricopa County
  "phoenix-city": { gov: "City of Phoenix", note: "Incorporated city: mayor and council, its own police and fire departments", href: "https://www.phoenix.gov/", about: "the state capital and the fifth-largest city in the United States" },
  mesa: { gov: "City of Mesa", note: "Incorporated city with its own council, police and fire departments", href: "https://www.mesaaz.gov/", about: "the Valley's second-largest city, in the East Valley" },
  chandler: { gov: "City of Chandler", note: "Incorporated city with its own council, police and fire departments", href: "https://www.chandleraz.gov/", about: "an East Valley city with a large technology industry" },
  gilbert: { gov: "Town of Gilbert", note: "Incorporated town with its own council, police and fire departments", href: "https://www.gilbertaz.gov/", about: "the largest incorporated town in the United States" },
  scottsdale: { gov: "City of Scottsdale", note: "Incorporated city with its own council, police and fire departments", href: "https://www.scottsdaleaz.gov/", about: "a resort city running north from Old Town to the McDowell Mountains" },
  tempe: { gov: "City of Tempe", note: "Incorporated city with its own council, police and fire departments", href: "https://www.tempe.gov/", about: "home to Arizona State University's main campus and Tempe Town Lake" },
  avondale: { gov: "City of Avondale", note: "Incorporated city with its own council, police and fire departments", href: "https://www.avondaleaz.gov/", about: "a West Valley city along I-10 and the Agua Fria" },
  "queen-creek": { gov: "Town of Queen Creek", note: "Incorporated town; its own police department since 2022", href: "https://www.queencreekaz.gov/", about: "a fast-growing town in the southeast Valley, partly in Pinal County" },
  "fountain-hills": { gov: "Town of Fountain Hills", note: "Incorporated town; it contracts policing to the Maricopa County Sheriff's Office", href: "https://www.fountainhillsaz.gov/", about: "a town in the northeast Valley, named for its large fountain" },
  "paradise-valley": { gov: "Town of Paradise Valley", note: "Incorporated town with its own council and police department", href: "https://www.paradisevalleyaz.gov/", about: "a small residential town between Phoenix and Scottsdale" },
  wickenburg: { gov: "Town of Wickenburg", note: "Incorporated town with its own council and police department", href: "https://wickenburgaz.gov/", about: "a historic town on the Hassayampa River, at the county's northwest edge" },
  tolleson: { gov: "City of Tolleson", note: "Incorporated city with its own council and police department", href: "https://www.tolleson.az.gov/", about: "a small West Valley city surrounded by Phoenix" },
  "litchfield-park": { gov: "City of Litchfield Park", note: "Incorporated city with its own council and police department", href: "https://www.litchfieldpark.gov/", about: "a small West Valley city, home of the Wigwam resort" },
  guadalupe: { gov: "Town of Guadalupe", note: "Incorporated town; it contracts policing to the Maricopa County Sheriff's Office", href: "https://www.guadalupeaz.org/", about: "a small town between Tempe and Phoenix, founded by Yaqui and Mexican families" },
  "cave-creek": { gov: "Town of Cave Creek", note: "Incorporated town; it contracts policing to the Maricopa County Sheriff's Office", href: "https://www.cavecreekaz.gov/", about: "a town in the desert foothills north of Phoenix" },
  carefree: { gov: "Town of Carefree", note: "Incorporated town; it contracts policing to the Maricopa County Sheriff's Office", href: "https://www.carefree.org/", about: "a small town beside Cave Creek in the northern foothills" },
  "gila-bend": { gov: "Town of Gila Bend", note: "Incorporated town with its own mayor and council", href: "https://www.gilabendaz.org/", about: "a small town near the Gila River in the county's southwest" },
  anthem: { gov: "Maricopa County", note: "Unincorporated census-designated place: the County governs it", href: "https://www.maricopa.gov/", about: "a planned community along I-17 north of Phoenix" },
  "new-river": { gov: "Maricopa County", note: "Unincorporated census-designated place: the County governs it", href: "https://www.maricopa.gov/", about: "a rural desert community along I-17" },
  "sun-lakes": { gov: "Maricopa County", note: "Unincorporated census-designated place: the County governs it", href: "https://www.maricopa.gov/", about: "an age-restricted community south of Chandler" },
  "citrus-park": { gov: "Maricopa County", note: "Unincorporated census-designated place: the County governs it", href: "https://www.maricopa.gov/", about: "a West Valley community beside Goodyear" },
  "rio-verde": { gov: "Maricopa County", note: "Unincorporated census-designated place: the County governs it", href: "https://www.maricopa.gov/", about: "a community in the northeast desert near the Verde River" },
};
const AT = Object.keys(NW);
const LIVE = "live", DATA = "data";
const nwData = (ctx) => file("phoenix/munis.json", ctx);
const placesFile = (ctx) => file("phoenix/places.json", ctx);
const shape = (ctx, id = ctx.place.id) => placesFile(ctx).data?.features.find((f) => f.properties.id === id) || null;
const both = (ctx) => { const a = nwData(ctx), b = placesFile(ctx); if (a.err || b.err) return { err: a.err || b.err }; return a.data && b.data ? { d: a.data, p: b.data } : null; };
const isTown = (ctx) => /town$/.test(shape(ctx)?.properties.census_name || "");
const kindOf = (ctx) => { const k = shape(ctx)?.properties; return !k ? "" : k.kind === "CDP" ? "census-designated place" : isTown(ctx) ? "town" : "city"; };
/** the town's view: its outline with a margin (Buckeye and Peoria are huge: their populated core sets the zoom) */
const townView = (pad, z) => (ctx) => { const f = shape(ctx); return f ? viewOf(bboxOf(f.geometry, pad), z) : { center: ctx.place.ll, zoom: z }; };

// ------------------------------------------------------------------ map layers
const C_ME = "var(--m-nwprofile, var(--accent))";
const ME_FILL = { id: "nw-fill", title: "This town", kind: "fill", passive: true, color: C_ME,
  data: (ctx) => { const f = shape(ctx); return f ? fc([{ ...f, properties: { title: ctx.place.name, fop: 0.07 } }]) : null; } };
const NEIGH_FILL = { id: "nw-nb", title: "Neighbours", kind: "fill", passive: true, color: "var(--muted)",
  data: (ctx) => { const p = placesFile(ctx).data; return p ? fc(p.features.filter((f) => f.properties.id !== ctx.place.id).map((f) => ({ ...f, properties: { title: f.properties.name, fop: 0.025 } }))) : null; } };
const NEIGH_LBL = { id: "nw-nbl", title: "Place names", kind: "label", passive: true, color: "var(--ink)",
  data: (ctx) => { const p = placesFile(ctx).data, d = nwData(ctx).data; if (!p) return null;
    return fc(p.features.map((f) => { const c = d?.census?.places?.[f.properties.id]; return pt(f.properties.ll, { title: f.properties.name, label: `${f.properties.name}\n${f0(c?.pop ?? f.properties.pop2020)} people` }); })); } };
const poi = (id, title, o) => ({ id, title, icon: o.icon || "pin", color: o.color, kind: "circle",
  data: (ctx) => { const d = nwData(ctx).data; if (!d?.osm) return null; const f = shape(ctx);
    const xs = o.kinds.flatMap((k) => (d.osm.places[k] || []).map((x) => ({ ...x, k }))).filter((x) => (o.filter ? o.filter(x) : true)).filter((x) => km(x.ll, ctx.place.ll) <= (o.max || 25));
    return f ? fc(xs.map((x) => pt(x.ll, { id: x.id, title: x.name || o.unnamed || title, body: o.body ? o.body(x) : "", r: o.r || 6, meta: `${km(x.ll, ctx.place.ll).toFixed(1)} km · © OpenStreetMap contributors` }))) : null; } });
const nearest = (ctx, d, k, f) => (d?.osm?.places[k] || []).filter((x) => x.name && (!f || f(x))).map((x) => ({ ...x, km: km(x.ll, ctx.place.ll) })).sort((a, b) => a.km - b.km);
const HOSP = (x) => !/behavioral|destiny|avenir|rehab|psychiatric|veterinary|surgery center|surgical/i.test(x.name);
const URGENT = (x) => /urgent|same day/i.test(x.name);

// ================================================================== COMMUNITY PROFILE
/** the places to compare with: this one and its seven nearest (by census interior point) */
const rowsFor = (ctx, d) => { const p = placesFile(ctx).data, me = shape(ctx); if (!p || !me) return [ctx.place.id];
  return p.features.map((f) => ({ id: f.properties.id, k: km(f.properties.ll, me.properties.ll) })).filter((x) => d.c.places[x.id]).sort((a, b) => a.k - b.k).slice(0, 8).map((x) => x.id); };
function profileNeed(ctx) {
  const b = both(ctx); if (!b || b.err) return b; const c = b.d.census; if (!c?.places?.[ctx.place.id]) return { err: new Error("no census section") };
  const hist = c.decennial[ctx.place.id] || [];
  const g = hist.length >= 2 ? (hist.at(-1).pop - hist.at(-2).pop) / hist.at(-2).pop : null;
  return { c, me: c.places[ctx.place.id], hist, growth: g, d: b.d };
}
function factsPanel(ctx, d) {
  const m = d.me, n = ctx.place.name, cfg = NW[ctx.place.id];
  const pts = [...d.hist.map((h) => ({ x: h.year, y: h.pop, k: "census" })), { x: 2022, y: m.pop, k: "acs" }];
  const lo = d3.min(pts, (p) => p.y), hi = d3.max(pts, (p) => p.y), pad = (hi - lo) * 0.18 || hi * 0.1;
  const chart = el("div", { class: "scw-chart", style: "height:118px" });
  requestAnimationFrame(() => { if (chart.isConnected) popChart(chart, pts, [Math.max(0, lo - pad), hi + pad]); });
  return float(el("div", { class: "civ-fp-body" },
    lede(`${n} is ${/^[aeiou]/i.test(kindOf(ctx)) ? "an" : "a"} ${kindOf(ctx)}: ${cfg.about}.`),
    el("div", { class: "scw-kvs" },
      kv("People", f0(m.pop), { note: `± ${f0(m.pop_moe)} · ACS ${d.c.years}`, hl: true }),
      kv("Growth 2010–2020", d.growth == null ? "—" : `${d.growth > 0 ? "+" : ""}${Math.round(d.growth * 100)}%`, { note: d.hist.length >= 2 ? `${f0(d.hist.at(-2).pop)} → ${f0(d.hist.at(-1).pop)} (census counts)` : "", hl: true }),
      kv("Median age", `${m.median_age}`, { note: `± ${m.median_age_moe} · Maricopa County ${d.c.places.maricopa.median_age}` }),
      kv("Aged 65 and over", pct(m.pct65), { note: `85 and over: ${pct(m.pct85)} · under 18: ${pct(m.pct_u18)}` }),
      kv("Households", f0(m.households), { note: `${f0(m.housing_units)} homes · ${pct(m.owner_pct)} owner-occupied` }),
      kv("Homes empty on survey day", pct(m.vacant_pct), { note: "includes seasonal homes (winter residents)" }),
      kv("Median household income", money(m.income), { note: `± ${money(m.income_moe)}` }),
      kv("Median home value", money(m.home_value)),
      kv("Veterans", pct(m.veterans_pct), { note: "of adults" })),
    el("p", { class: "scw-sub" }, "People over time: census counts 2000–2020, then the ACS estimate (hollow)"),
    chart,
    foot(`${d.c.credit} · public domain · ACS figures are 5-year estimates with a margin of error; the census counts are exact.`)), "nw:facts");
}
function neighboursPanel(ctx, d) {
  const name = (k) => (k === "maricopa" ? "Maricopa County" : k === "az" ? "Arizona" : d.c.places[k]?.name.replace(/, AZ$/, "") || k);
  const growth = (k) => { const h = d.c.decennial[k]; return h?.length >= 2 ? (h.at(-1).pop - h.at(-2).pop) / h.at(-2).pop : null; };
  const rows = [...rowsFor(ctx, d), "maricopa", "az"].filter((k) => d.c.places[k]).map((k) => ({ k, n: name(k), x: { ...d.c.places[k], growth: growth(k) } }));
  const bars = (key, fmt, max, sub) => el("div", { class: "scw-bars" }, ...rows.filter((r) => r.x[key] != null).map((r) => el("div", { class: `scw-bar${r.k === ctx.place.id ? " me" : ""}`, title: `${r.x.name}: ${fmt(r.x[key])}` },
    el("span", {}, r.n), el("i", {}, el("u", { style: `width:${Math.max(2, (100 * Math.max(0, r.x[key] || 0)) / max)}%` })), el("b", {}, fmt(r.x[key])))));
  return float(el("div", { class: "civ-fp-body" },
    el("p", { class: "scw-sub" }, "Growth 2010–2020 (census counts)"), bars("growth", (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`), Math.max(0.3, ...rows.map((r) => r.x.growth || 0))),
    el("p", { class: "scw-sub" }, "Median age"), bars("median_age", (v) => (v == null ? "—" : v.toFixed(1)), 80),
    el("p", { class: "scw-sub" }, "Median household income"), bars("income", money, 130000),
    foot(`${d.c.credit} · public domain · the seven nearest places · Maricopa County and Arizona have no 2010–2020 bar`)), "nw:nb");
}
function servesPanel(ctx, d) {
  const cfg = NW[ctx.place.id], s = d.d.safety, ori = s?.by_place?.[ctx.place.id], ag = s?.agencies?.[ori];
  const lib = nearest(ctx, d.d, "library")[0];
  return float(el("div", { class: "civ-fp-body" },
    el("div", { class: "scw-kvs" },
      kv("Government", cfg.gov, { note: cfg.note, href: cfg.href }),
      ag ? kv("Police", ag.agency, { note: ori === "AZ0070000" ? "the Sheriff patrols here (FBI reporting agency)" : "the city's own department (FBI reporting agency)", href: "#civic/nwsafety" }) : null,
      ...(cfg.more || []).map(([l, v, note, href]) => kv(l, v, { note, href })),
      lib ? kv("Nearest library", lib.name, { note: `${lib.km.toFixed(1)} km from the centre (OpenStreetMap)` }) : null,
      kv("Emergencies", "911")),
    el("p", { class: "scw-sub" }, "Local data not shown, and why"),
    el("div", { class: "scw-kvs" },
      CALL_AT.includes(ctx.place.id) ? kv("Police calls", el("em", { class: "civ-tag", "data-kind": ctx.place.id === "tempe" ? "live" : "data" }, ctx.place.id === "tempe" ? "Live" : "Data"), { note: "the city's calls for service: see the Police Calls page", href: "#civic/nwcalls" }) : null,
      ctx.place.id === "buckeye" ? kv("City open data", el("em", { class: "civ-tag", "data-kind": "planned" }, "Not shown"), { note: "Buckeye's GIS terms say users have \"no license to distribute or reproduce\" its data without written permission" })
        : kv("City open data", el("em", { class: "civ-tag", "data-kind": "planned" }, "Planned"), { note: "No other city dataset is wired here yet (closures, permits): see docs/metro-sun-city-west.md" }),
      kv("City news and events", el("em", { class: "civ-tag", "data-kind": "planned" }, "Planned"), { note: "No city news feed is wired yet: the city's own site is linked above" })),
    foot("Government facts from each body's own site · police agency: FBI Crime Data Explorer · no logos, no endorsement")), "nw:serves");
}
const profileStage = {
  layout: "map", pane: "none",
  layers: [NEIGH_FILL, ME_FILL, NEIGH_LBL],
  view: townView(0.05, 11.2),
  panels: (ctx) => { const d = profileNeed(ctx);
    if (!d || d.err) return [{ id: "nw-facts", title: "Census Facts", place: "left", el: wait(d, "the census facts") }];
    return [{ id: "nw-facts", title: "Census Facts", place: "left", el: factsPanel(ctx, d) },
      { id: "nw-nb", title: "Neighbours Compared", place: "right", el: neighboursPanel(ctx, d) },
      { id: "nw-serves", title: "Who Serves It", place: "right", el: servesPanel(ctx, d) }]; },
};
export const profileDef = (K) => ({
  id: "nwprofile", title: "Community Profile", tileTitle: "Community Profile", scale: "muni", at: AT, reach: 2, eyebrow: "Town", heading: "Community Profile",
  stage: profileStage, need: profileNeed,
  status: (ctx) => { const d = profileNeed(ctx); return { kind: DATA, text: "Data", long: `${d?.c?.credit || "U.S. Census Bureau, ACS 2024 5-year and the 2000–2020 censuses"} (public domain); outlines: Census TIGERweb (public domain). Police calls where the city publishes them: the Police Calls page.` }; },
  source: () => "U.S. Census Bureau",
  badge: (d) => f0(d.me.pop),
  tileKpis: (d) => [[f0(d.me.pop), "people (ACS)"], [d.growth == null ? "—" : `${d.growth > 0 ? "+" : ""}${Math.round(d.growth * 100)}%`, "growth 2010–2020"]],
  kpis: (d) => [["People", f0(d.me.pop), `ACS ${d.c.years}`], ["Growth", d.growth == null ? "—" : `${d.growth > 0 ? "+" : ""}${Math.round(d.growth * 100)}%`, "2010–2020 census"], ["Median age", `${d.me.median_age}`, "years"], ["Households", f0(d.me.households)]],
  mini: (host, d, ctx) => K.rowsList(host, [["People", f0(d.me.pop)], ["Median age", `${d.me.median_age}`], ["Aged 65+", pct(d.me.pct65)], ["Median income", money(d.me.income)]], { fit: true }),
});

// ================================================================== PUBLIC SAFETY
const MCSO = "AZ0070000";
function safetyNeed(ctx) {
  const b = both(ctx); if (!b || b.err) return b; const S = b.d.safety; if (!S) return { err: new Error("no safety section") };
  const ori = S.by_place?.[ctx.place.id], s = S.agencies?.[ori];
  if (!s?.violent) return { none: true, d: b.d };
  const roll = (k) => { const x = s[k], n = x.count.length; const last12 = d3.sum(x.count.slice(-12)), prev12 = d3.sum(x.count.slice(-24, -12)); return { last12, prev12, last: x.months[n - 1], change: prev12 ? (last12 - prev12) / prev12 : null }; };
  const v = roll("violent"), pr = roll("property"), pop = s.population;
  return { s, ori, mcso: ori === MCSO, v, pr, per: (n) => (pop ? (n / pop) * 1e5 : null), d: b.d };
}
const shortAg = (s) => s.agency.replace(" Police Department", " PD").replace("Maricopa County Sheriff's Office", "MCSO");
function reportsPanel(ctx, d) {
  const s = d.s, host = el("div", { class: "scw-chart", style: "height:150px" }), n = ctx.place.name;
  requestAnimationFrame(() => { if (host.isConnected) try { rateChart(host, s, shortAg(s)); } catch (e) { console.warn("[nw] rates:", e?.message || e); } });
  const per = (x) => { const r = d.per(x); return r == null ? "" : ` · ${f0(r)} per 100,000`; };
  return float(el("div", { class: "civ-fp-body" },
    lede(d.mcso ? `Offences the Sheriff's Office reported to the FBI. These cover all of MCSO's patrol area (unincorporated Maricopa County and its contract towns, about ${f0(s.population)} people), not ${n} alone: no open source publishes ${n}'s own numbers.`
      : `Offences the ${s.agency} reported to the FBI: the whole city, about ${f0(s.population)} people. Counts only, no incidents or names.`),
    el("div", { class: "scw-kvs" },
      kv("Violent offences", f0(d.v.last12), { note: `${ago12(d.v.last)}${d.mcso ? "" : per(d.v.last12)} · ${chg(d.v.change)}`, hl: true }),
      kv("Property offences", f0(d.pr.last12), { note: `${ago12(d.pr.last)}${d.mcso ? "" : per(d.pr.last12)} · ${chg(d.pr.change)}`, hl: true }),
      kv("Latest month reported", fMon(parseMon(d.v.last)), { note: "the FBI publishes with a lag of months" })),
    el("p", { class: "scw-leg" }, el("i", { class: "scw-key v" }), "violent", el("i", { class: "scw-key p" }), "property · offences per 100,000 people over the past 12 months · dashed: Arizona"),
    host,
    foot(`${s.credit} (cde.ucr.cjis.gov), public domain · counts only, no names`)), "nw:reports");
}
function nonePanel(ctx, d) {
  const n = ctx.place.name, police = nearest(ctx, d.d, "police").filter((x) => x.km <= 25).slice(0, 2), hosp = nearest(ctx, d.d, "hospital", HOSP).slice(0, 1);
  return float(el("div", { class: "civ-fp-body" },
    lede(`No ${n} agency appears in the FBI's Crime Data Explorer, so there are no offence figures to show. Nothing here is estimated.`),
    el("div", { class: "scw-kvs" },
      ...(police.length ? police.map((x) => kv("Police", x.name, { note: `${x.km.toFixed(1)} km (OpenStreetMap)` })) : [kv("Police", "None mapped within 25 km", { note: "OpenStreetMap" })]),
      ...hosp.map((x) => kv("Nearest hospital", x.name, { note: `${x.km.toFixed(1)} km (OpenStreetMap)` })),
      kv("Emergencies", "911")),
    legend([PS_C, "police / sheriff"], ["var(--bad)", "fire station"], [CARE_C, "hospital"]),
    foot("FBI Crime Data Explorer (public domain): no agency listed · stations © OpenStreetMap contributors (ODbL)")), "nw:none");
}
function respondsPanel(ctx, d) {
  const n = ctx.place.name, police = nearest(ctx, d.d, "police", (x) => (d.mcso ? /sheriff/i : /police|sheriff/i).test(x.name)).slice(0, 2), fire = nearest(ctx, d.d, "fire").slice(0, 3), hosp = nearest(ctx, d.d, "hospital", HOSP).slice(0, 2);
  return float(el("div", { class: "civ-fp-body" },
    el("div", { class: "scw-kvs" },
      kv("Police", d.s.agency, { note: police.map((x) => `${x.name}, ${x.km.toFixed(1)} km`).join(" · ") || "", hl: true }),
      fire.length ? kv("Nearest fire stations", `${fire[0].km.toFixed(1)} km`, { note: fire.map((x) => `${x.name || "Fire station"} ${x.km.toFixed(1)} km`).join(" · ") }) : null,
      ...hosp.map((x) => kv("Hospital", x.name, { note: `${x.km.toFixed(1)} km from the centre of ${n}` })),
      kv("Emergencies", "911")),
    el("p", { class: "scw-sub" }, "Not shown, and why"),
    el("div", { class: "scw-kvs" },
      CALL_AT.includes(ctx.place.id) ? kv("Police calls", el("em", { class: "civ-tag", "data-kind": ctx.place.id === "tempe" ? "live" : "data" }, ctx.place.id === "tempe" ? "Live" : "Data"), { note: "The city's calls for service: see the Police Calls page", href: "#civic/nwcalls" }) : kv("Calls and incident maps", el("em", { class: "civ-tag", "data-kind": "planned" }, "Planned"), { note: d.mcso ? "The Sheriff's Office publishes no open calls-for-service or incident data" : "No open calls-for-service or incident data found for this city" })),
    legend([PS_C, "police / sheriff"], ["var(--bad)", "fire station"], [CARE_C, "hospital"]),
    foot("Stations and hospitals © OpenStreetMap contributors (ODbL), distances from the town's centre · no crests or logos")), "nw:responds");
}
const safetyStage = {
  layout: "map", pane: "none",
  layers: [ME_FILL,
    poi("nw-hosp", "Hospitals", { kinds: ["hospital"], filter: HOSP, color: CARE_C, r: 7, body: () => "Hospital" }),
    poi("nw-fire", "Fire stations", { kinds: ["fire"], color: "var(--bad)", r: 5.5, unnamed: "Fire station", body: () => "Fire station" }),
    poi("nw-police", "Police and sheriff", { kinds: ["police"], color: PS_C, r: 7, unnamed: "Police", body: () => "Police / sheriff station" })],
  view: townView(0.02, 11.6),
  panels: (ctx) => { const d = safetyNeed(ctx);
    if (!d || d.err) return [{ id: "nw-rep", title: "Police Reports", place: "left", el: wait(d, "the police figures") }];
    if (d.none) return [{ id: "nw-rep", title: "Police Reports", place: "left", el: nonePanel(ctx, d) }];
    return [{ id: "nw-rep", title: d.mcso ? "Sheriff's Office Reports" : "Police Reports", place: "left", el: reportsPanel(ctx, d) }, { id: "nw-resp", title: "Who Responds", place: "right", el: respondsPanel(ctx, d) }]; },
};
export const safetyDef = (K) => ({
  id: "nwsafety", title: "Public Safety", tileTitle: "Public Safety", scale: "muni", at: AT, reach: 2, eyebrow: "Town", heading: "Public Safety",
  stage: safetyStage, need: safetyNeed,
  status: (ctx) => { const d = safetyNeed(ctx); return { kind: DATA, text: d?.v ? `Data · to ${fMon(parseMon(d.v.last))}` : d?.none ? "No figures" : "Data",
    long: "FBI Uniform Crime Reporting, Crime Data Explorer: the reporting agency's monthly violent and property offences (public domain), from data/phoenix/nw.json. Stations and hospitals: OpenStreetMap (ODbL). No incident data or names." }; },
  source: () => "FBI Crime Data Explorer · OSM",
  badge: (d) => (d.none ? "" : f0(d.v.last12)),
  tileKpis: (d) => (d.none ? [["—", "no FBI figures for this town"], ["911", "emergencies"]] : [[f0(d.v.last12), `violent offences, ${shortAg(d.s)}, 12 months`], [f0(d.pr.last12), "property offences"]]),
  kpis: (d) => (d.none ? [["Offences", "—", "not reported to the FBI"]] : [["Violent, 12 months", f0(d.v.last12), `${shortAg(d.s)} · ${chg(d.v.change)}`], ["Property, 12 months", f0(d.pr.last12), chg(d.pr.change)], ["Latest month", fMon(parseMon(d.v.last)), "FBI, with a lag"]]),
  mini: (host, d) => (d.none ? K.rowsList(host, [["FBI figures", "none reported"], ["Emergencies", "911"]], { fit: true }) : K.rowsList(host, [[`Violent (${shortAg(d.s)}, 12 mo)`, f0(d.v.last12)], [`Property (${shortAg(d.s)}, 12 mo)`, f0(d.pr.last12)], ["Change, violent", chg(d.v.change).replace(" on the year before", "")], ["Latest month", fMon(parseMon(d.v.last))]], { fit: true })),
});

// ================================================================== HEAT & HEALTH
// the nearest NOAA RCC ACIS first-order station with daily highs (all CORS-open, public domain); far towns say how far
const STNS = [{ sid: "LUF", name: "Luke AFB", ll: [-112.367, 33.55] }, { sid: "PHX", name: "Sky Harbor", ll: [-112.004, 33.428] }, { sid: "SDL", name: "Scottsdale Airport", ll: [-111.923, 33.612] },
  { sid: "FFZ", name: "Falcon Field", ll: [-111.721, 33.466] }, { sid: "DVT", name: "Deer Valley Airport", ll: [-112.066, 33.69] }, { sid: "IWA", name: "Gateway Airport", ll: [-111.667, 33.3] }];
const stnFor = (ctx) => STNS.map((x) => ({ ...x, km: km(x.ll, ctx.place.ll) })).sort((a, b) => a.km - b.km)[0];
function heatNeed(ctx) {
  const hr = heatRisk(ctx), wx = weather(ctx.place.ll, ctx), b = both(ctx);
  if (!hr.data && !hr.err && !wx.data) return null;
  if (!hr.data && !wx.data) return { err: hr.err || wx.err };
  return { hr: hr.data || null, hrErr: hr.err, wx: wx.data || null, luke: lukeDays(ctx, stnFor(ctx)), stn: stnFor(ctx), an: airnowNear(ctx), cool: coolingNear(ctx), d: b?.d || null };
}
function heatPanel(ctx, h) {
  const cur = h.wx?.current, daily = h.wx?.daily, days = h.hr || [];
  const cells = el("div", { class: "scw-hr" }, ...days.map((x, i) => el("div", { class: "scw-hr-d", style: `--c:${HR_COL[x.v]}`, title: `${fDay(x.t, ctx)}: HeatRisk ${HR_NAMES[x.v].toLowerCase()} (NWS)` },
    el("b", {}, i ? fDay(x.t, ctx) : "Today"), el("i", {}), el("span", {}, `${x.v}`), daily?.temperature_2m_max?.[i] != null ? el("small", {}, `${toF(daily.temperature_2m_max[i])}°F`) : null)));
  const top = days.length ? days.reduce((a, b) => (b.v > a.v ? b : a)) : null, L = h.luke?.data;
  return float(el("div", { class: "civ-fp-body" },
    lede(`Heat is the Valley's deadliest weather. NWS HeatRisk rates each day 0 to 4 for ${ctx.place.name} itself, counting how unusual the heat is and how little it cools at night.`),
    cur ? el("div", { class: "scw-kvs" },
      kv("Now", `${toF(cur.temperature_2m)}°F`, { note: `feels like ${toF(cur.apparent_temperature)}°F · ${Math.round(cur.temperature_2m)} °C (Open-Meteo)`, hl: true }),
      top ? kv("This week", HR_NAMES[top.v], { note: top.v > (days[0]?.v ?? 0) ? `highest on ${fDay(top.t, ctx)}` : "highest HeatRisk all week" }) : kv("HeatRisk", h.hrErr ? "not answering" : "loading…")) : null,
    days.length ? cells : el("p", { class: "note civ-empty" }, h.hrErr ? "NWS HeatRisk didn't answer." : "Loading HeatRisk…"),
    el("p", { class: "scw-sub" }, `Hot days at ${h.stn.name}, ${L?.year ?? ""}${h.stn.km > 15 ? ` · ${Math.round(h.stn.km)} km away` : ""}`),
    L ? el("div", { class: "scw-kvs" },
      kv("110 °F or hotter", `${L.n110} days`, { note: `${L.prev110} in ${L.year - 1}`, hl: true }),
      kv("100 °F or hotter", `${L.n100} days`, { note: `${L.prev100} in ${L.year - 1}` }),
      kv("Hottest", L.max != null ? `${L.max}°F` : "—", { note: L.maxDay ? `${fDate(L.maxDay)} (${fC(L.max)} °C) · data to ${fDate(L.last)}` : "" })) : el("p", { class: "note civ-empty" }, h.luke?.err ? "ACIS didn't answer." : "Loading…"),
    L ? monthStrip(L) : null,
    foot(`NWS HeatRisk (experimental, public domain) · NOAA RCC ACIS, ${h.stn.name} daily highs (public domain) · Open-Meteo (CC BY 4.0)`)), "nw:heat");
}
function airPanel(ctx, h) {
  const a = h.an?.data, st = a?.stations?.slice(0, 5) || [];
  return float(el("div", { class: "civ-fp-body" },
    st.length ? el("div", { class: "scw-kvs" }, ...st.map((s, i) => kv(s.name, el("span", { class: "scw-aqi", style: `--c:${aqiColor(s.aqi)}` }, `${s.aqi}`), { note: `${aqiCat(s.aqi)} · ${s.km.toFixed(0)} km · ${anLocal(s, ctx)}`, hl: i === 0 })))
      : el("p", { class: "note civ-empty" }, h.an?.err ? "AirNow didn't answer." : "Loading the nearest AirNow stations…"),
    el("p", { class: "note" }, "Ozone matters most on summer afternoons, dust and smoke (PM10, PM2.5) on windy and winter days."),
    foot(AIRNOW_CREDIT)), "nw:air");
}
function carePanel(ctx, h) {
  const hosp = nearest(ctx, h.d, "hospital", HOSP).slice(0, 3), urgent = nearest(ctx, h.d, "clinic", URGENT).slice(0, 2);
  return float(el("div", { class: "civ-fp-body" },
    el("div", { class: "scw-kvs" },
      ...hosp.map((x, i) => kv(x.name, `${x.km.toFixed(1)} km`, { note: "hospital", hl: i === 0 })),
      ...urgent.map((x) => kv(x.name, `${x.km.toFixed(1)} km`, { note: "urgent care" })),
      ...coolRows(ctx, h.cool),
      kv("Heat season", "May 1 – Sep 30", { note: "Maricopa County's heat-illness surveillance season" })),
    legend([CARE_C, "hospital / urgent care"], [COOL_C, "cooling / hydration site (grey: closed for the season)"], ["var(--live, var(--good))", "AirNow station (AQI colour)"]),
    foot(`Hospitals and clinics © OpenStreetMap contributors (ODbL), distances from the town's centre · ${COOL_CREDIT} · in an emergency call 911`)), "nw:care");
}
const heatStage = {
  layout: "map", pane: "none",
  layers: [ME_FILL, AN_PTS, AN_LBL, COOL_PTS,
    poi("nw-care", "Hospitals and urgent care", { kinds: ["hospital", "clinic"], filter: (x) => (x.k === "hospital" ? HOSP(x) : URGENT(x)), color: CARE_C, r: 7, body: (x) => (x.k === "hospital" ? "Hospital" : "Urgent care") })],
  view: townView(0.05, 11.2),
  panels: (ctx) => { const h = heatNeed(ctx);
    if (!h || h.err) return [{ id: "nw-heat", title: "Heat Risk", place: "left", el: wait(h, "the heat forecast") }];
    return [{ id: "nw-heat", title: "Heat Risk", place: "left", el: heatPanel(ctx, h) }, { id: "nw-air", title: "Air Quality Nearby", place: "right", el: airPanel(ctx, h) }, { id: "nw-care", title: "Cooling & Care", place: "right", el: carePanel(ctx, h) }]; },
};
export const heatDef = (K) => ({
  id: "nwheat", title: "Heat & Health", tileTitle: "Heat & Health", scale: "muni", at: AT, reach: 3, eyebrow: "Town", heading: "Heat & Health",
  stage: heatStage, need: heatNeed,
  season: (m) => Math.max(0.35, Math.exp(-0.5 * ((Math.min(Math.abs(m - 7.3), 12 - Math.abs(m - 7.3))) / 2.1) ** 2)), seasonal: false,
  status: () => ({ kind: LIVE, text: "Live", long: "Live: NWS HeatRisk at the town (experimental, public domain), Open-Meteo now (CC BY 4.0), NOAA RCC ACIS daily highs at the nearest airport station (public domain), EPA AirNow stations (public domain, preliminary). Hospitals: OpenStreetMap (ODbL). Cooling and hydration sites: MAG Heat Relief Network (no licence stated · non-commercial use; seasonal, May to October)." }),
  source: () => "NWS HeatRisk · ACIS · AirNow",
  badge: (d) => (d.hr?.length ? HR_NAMES[d.hr[0].v] : ""),
  tileKpis: (d) => [[d.hr?.length ? `${d.hr[0].v} · ${HR_NAMES[d.hr[0].v]}` : "—", "HeatRisk today (NWS)"], [d.luke?.data ? `${d.luke.data.n110}` : "…", `days ≥ 110 °F at ${d.stn.name}, ${new Date().getFullYear()}`]],
  kpis: (d) => [["HeatRisk today", d.hr?.length ? HR_NAMES[d.hr[0].v] : "—", "NWS, 0–4"], ["110 °F days", d.luke?.data ? `${d.luke.data.n110}` : "…", `${d.stn.name}, this year`], ["Nearest AQI", d.an?.data?.stations?.[0] ? `${d.an.data.stations[0].aqi}` : "…", "EPA AirNow"]],
  mini: (host, d) => K.rowsList(host, (d.hr || []).map((x, i) => [i ? new Date(x.t).toLocaleDateString([], { weekday: "short" }) : "Today", HR_NAMES[x.v], (x.v + 0.4) / 4.4]), { fit: true, bars: true }),
  detect: (d, ctx) => (d.hr || []).slice(0, 2).filter((x) => x.v >= 3).map((x, i) => ({ id: `nw:hr:${ctx?.place?.id || ""}:${new Date(x.t).toISOString().slice(0, 10)}:${x.v}`, level: x.v >= 4 ? "warn" : "notice", href: "#hazard/nwheat",
    title: `${HR_NAMES[x.v]} heat risk ${i ? "tomorrow" : "today"}${ctx?.place?.name ? ` in ${ctx.place.name}` : ""}`, body: "NWS HeatRisk: limit time outdoors in the afternoon, drink water, check on neighbours." })),
});
