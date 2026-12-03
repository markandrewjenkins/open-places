// Open Places · Greater Vancouver: Vehicle Traffic additions and the Bridges & Tunnels inset.
//
//  * City closures (layer "vanclose", Vehicle Traffic and Bridges & Tunnels): the City of Vancouver's Road Ahead "current
//    road closures" (opendata.vancouver.ca, dataset road-ahead-current-road-closures, Open Government Licence – Vancouver;
//    CORS-open, no key). One GeoJSON export per 30 min, kept in localStorage so reloads don't refetch.
//  * City traffic cameras (layer "vancams"): the 220 camera locations in the City's web-cam-url-links dataset (OGL –
//    Vancouver), plus each camera's picture URLs and directions from roads/vancams.json (pipelines/roads/vancams.py, run
//    weekly at most). The pictures are © City of Vancouver; vancouver.ca's Terms of Use allow non-commercial reproduction
//    with a copyright notice and the Terms of Use URL, so a selected camera shows its pictures, hot-linked from
//    trafficcams.vancouver.ca only while its popup is open (reloaded every 5 min at most), with that credit and link.
//  * Bridges & Tunnels (leaf "bridges", an inset of Vehicle Traffic): the region's crossings of Burrard Inlet, False Creek
//    and the Fraser, each with the DriveBC events on it or within 800 m (Open511, live), its DriveBC highway cameras
//    within 1.2 km (OGL – BC) and nearby City cameras (a thumbnail each). The crossing's state: Closed (a closure in effect), Incident,
//    Works (an event in effect), Scheduled (events listed but not in effect now) or Clear. No camera is named for the
//    Massey Tunnel or the Pattullo Bridge in DriveBC's list; their nearest highway cameras stand in where any are close.
//    Click a crossing (map or list) to select it; click it again to clear.
// Exports: CLOSURES, WEBCAMS (layer specs, `when` = Greater Vancouver only), bridgesDef(h) (the leaf for mod()).
import { el } from "../src/shared/ui.js";
import { chainOf, km, file } from "./civic-data.js";
import * as R from "./civic-mod-roads.js";
import * as RS from "./civic-mod-roadsigns.js";
import { camImage, camPopup, CAM_SIZE } from "./civic-mod-traffic.js";
import { float } from "./civic-float.js";
import "./civic-mod-vancouver.css";

const fc = (features) => ({ type: "FeatureCollection", features });
const pt = (ll, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties });
export const inVan = (ctx) => !!ctx?.place && chainOf(ctx.place).some((n) => n.id === "metrovan");
const COV = "City of Vancouver Open Data · Open Government Licence – Vancouver";
const DBC = "DriveBC Open511 + cameras · Open Government Licence – BC";
const ODS = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets";
const foot = (text) => el("div", { class: "civ-fp-foot" }, el("span", { title: text }, text));
const hhmm = (t) => (t ? new Date(t).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: "America/Vancouver" }).replace(/\s?a\.m\./, " am").replace(/\s?p\.m\./, " pm") : "");

// ------------------------------------------------------------------ City of Vancouver open data (cached fetches)
const store = new Map();   // key → { data, err, at, busy }
function kept(key, url, ttl, ctx, shape) {
  let s = store.get(key);
  if (!s) {
    s = { data: null, err: null, at: 0, busy: false }; store.set(key, s);
    try { const c = JSON.parse(localStorage.getItem(`op-van:${key}`) || "null"); if (c && Date.now() - c.at < ttl) Object.assign(s, { data: c.data, at: c.at }); } catch { /* storage off */ }
  }
  if (!s.busy && Date.now() - s.at >= ttl) {
    s.busy = true;
    fetch(url).then((r) => { if (!r.ok) throw new Error(`City of Vancouver open data: ${r.status}`); return r.json(); })
      .then((j) => { s.data = shape(j); s.err = null; s.at = Date.now(); try { localStorage.setItem(`op-van:${key}`, JSON.stringify({ at: s.at, data: s.data })); } catch { /* full */ } },
        (e) => { s.err = e; s.at = Date.now() - ttl + 5 * 60e3; console.warn("[open-places] vancouver:", e?.message || e); })
      .finally(() => { s.busy = false; ctx?.refresh?.(); });
  }
  return s;
}
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const rnd = (c) => (typeof c?.[0] === "number" ? [r5(c[0]), r5(c[1])] : c.map(rnd));
/** the City's current road closures: [{ id, project, until, url, geometry, ll }]. The list keeps some past their completion
 *  date; those are left out (data: { …, list, stale }) */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Vancouver" });
export const closures = (ctx) => { const s = closuresAll(ctx); if (!s.data) return s; const t = today(); return { ...s, data: s.data.filter((x) => !x.until || x.until >= t), stale: s.data.filter((x) => x.until && x.until < t).length }; };
const closuresAll = (ctx) => kept("closures", `${ODS}/road-ahead-current-road-closures/exports/geojson`, 30 * 60e3, ctx,
  (j) => (j.features || []).filter((f) => f.geometry).map((f, i) => {
    const p = f.properties || {}, g = { type: f.geometry.type, coordinates: rnd(f.geometry.coordinates) };
    return { id: `c${i}`, project: p.project || p.location || "Road closure (no location given)", until: p.comp_date || null, url: p.url_link || null, geometry: g, ll: p.geo_point_2d ? [p.geo_point_2d.lon, p.geo_point_2d.lat] : null };
  }));
/** the City's traffic camera locations: [{ id, name, url, ll, area }] */
export const webcams = (ctx) => kept("webcams", `${ODS}/web-cam-url-links/exports/geojson`, 24 * 3600e3, ctx,
  (j) => (j.features || []).filter((f) => f.geometry?.type === "Point").map((f) => ({ id: f.properties.mapid || f.properties.name, name: f.properties.name, url: f.properties.url, area: f.properties.geo_local_area, ll: rnd(f.geometry.coordinates) })));

const fDate = (s) => (s ? new Date(`${s}T12:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" }) : "");
export const CLOSURES = { id: "vanclose", title: "City closures", icon: "car", color: "var(--bad)", kind: "line", optional: true, when: inVan,
  data: (ctx) => {
    const c = closures(ctx); if (!c.data) return null;
    return fc(c.data.map((x) => ({ type: "Feature", geometry: x.geometry,
      properties: { id: x.id, title: "Road closed (City of Vancouver)", body: x.project, w: 4, op: 0.85, color: "var(--bad)",
        meta: `${x.until ? `Until ${fDate(x.until)} · ` : ""}City of Vancouver Road Ahead · OGL-Vancouver`, href: x.url || undefined, link: x.url ? "City project page ↗" : undefined } })));
  } };
// the pictures: © City of Vancouver, non-commercial reproduction allowed with the notice and the Terms of Use URL
export const VANCAM_TERMS = "https://vancouver.ca/your-government/terms-of-use.aspx";
export const VANCAM_CREDIT = "© City of Vancouver · non-commercial use (vancouver.ca terms of use)";
const RELOAD_MS = 5 * 60e3;
/** camera id → [{ dir, img }] from roads/vancams.json (built weekly at most), or null while it loads */
const camViews = (ctx) => { const c = file("roads/vancams.json", ctx); if (!c.data?.cams) return null; return (c.vmap ||= new Map(c.data.cams.map((x) => [x.id, x.views || []]))); };
/** a City camera picture: lazy, no referrer, a fresh copy every 5 min while it stays on the page */
function camImg(v, alt) {
  const img = el("img", { src: v.img, alt, loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
  const t = setInterval(() => { if (!img.isConnected) { clearInterval(t); return; } img.src = `${v.img}?t=${Math.floor(Date.now() / RELOAD_MS)}`; }, RELOAD_MS);   // gone (popup or panel closed): stop
  img.addEventListener("error", () => img.closest("figure")?.classList.add("off"), { once: true });
  return img;
}
const credit = () => el("p", { class: "civ-popm civ-vcam-cr" }, el("a", { href: VANCAM_TERMS, target: "_blank", rel: "noopener" }, VANCAM_CREDIT));
/** the City camera popup: every direction at the site, the credit with the Terms of Use link, and the City's page */
function vanCamPopup(x, views) {
  return el("div", { class: "civ-popc civ-vcam" },
    el("div", { class: "civ-popk" }, "City camera"),
    el("b", { class: "civ-popt" }, x.name),
    el("p", { class: "civ-popm" }, [x.area, views.length ? `${views.length} ${views.length === 1 ? "view" : "views"} · updated about every 10–15 min` : null].filter(Boolean).join(" · ")),
    views.length ? el("div", { class: "civ-vcam-g", style: { gridTemplateColumns: `repeat(${views.length === 1 ? 1 : 2}, minmax(0, 1fr))` } },
      ...views.map((v) => el("figure", {}, el("a", { href: x.url, target: "_blank", rel: "noopener", title: "Open the City's camera page" }, camImg(v, `${x.name}${v.dir ? `, looking ${v.dir}` : ""}`)), v.dir ? el("figcaption", {}, v.dir) : null)))
      : el("p", { class: "civ-popb" }, "Pictures on the City's camera page."),
    credit(),
    el("a", { class: "civ-popa", href: x.url, target: "_blank", rel: "noopener" }, "City camera page ↗"));
}
const camById = new Map();
export const WEBCAMS = { id: "vancams", title: "City cameras", icon: "camera", color: "var(--ink-2)", kind: "circle", optional: true, on: false, when: inVan,
  data: (ctx) => {
    const c = webcams(ctx); if (!c.data) return null;
    camViews(ctx);
    return fc(c.data.map((x) => { camById.set(String(x.id), x); return pt(x.ll, { id: x.id, title: x.name, body: "A City of Vancouver traffic camera.",
      meta: `${x.area ? `${x.area} · ` : ""}${VANCAM_CREDIT}`, href: x.url, link: "City camera page ↗", r: 3.6, color: "var(--ink-2)" }); }));
  },
  select: (f, ctx) => { const x = camById.get(String(f.properties.id)); return x ? vanCamPopup(x, camViews(ctx)?.get(x.id) || []) : null; } };

// ------------------------------------------------------------------ Bridges & Tunnels
// [id, name, kind, [lon, lat], words that name it in DriveBC's text]
export const CROSSINGS = [
  ["lions-gate", "Lions Gate Bridge", "bridge", [-123.1386, 49.3152], /lions gate|stanley park causeway/i],
  ["ironworkers", "Ironworkers Memorial Bridge", "bridge", [-123.0257, 49.2955], /ironworkers|second narrows/i],
  ["cassiar", "Cassiar Tunnel", "tunnel", [-123.031, 49.283], /cassiar/i],
  ["burrard", "Burrard Bridge", "bridge", [-123.1375, 49.275], /burrard bridge/i],
  ["granville", "Granville Street Bridge", "bridge", [-123.1335, 49.2725], /granville (street )?bridge/i],
  ["cambie", "Cambie Bridge", "bridge", [-123.115, 49.273], /cambie (street )?bridge/i],
  ["arthur-laing", "Arthur Laing Bridge", "bridge", [-123.149, 49.1965], /arthur laing/i],
  ["oak", "Oak Street Bridge", "bridge", [-123.1275, 49.2015], /oak st(reet)? bridge/i],
  ["knight", "Knight Street Bridge", "bridge", [-123.0775, 49.205], /knight st(reet)? bridge/i],
  ["massey", "George Massey Tunnel", "tunnel", [-123.076, 49.1215], /massey/i],
  ["queensborough", "Queensborough Bridge", "bridge", [-122.9395, 49.196], /queensborough/i],
  ["alex-fraser", "Alex Fraser Bridge", "bridge", [-122.942, 49.16], /alex fraser/i],
  ["pattullo", "Pattullo Bridge", "bridge", [-122.895, 49.209], /pattullo/i],
  ["port-mann", "Port Mann Bridge", "bridge", [-122.8125, 49.2195], /port mann/i],
  ["golden-ears", "Golden Ears Bridge", "bridge", [-122.682, 49.2], /golden ears bridge/i],
].map(([id, name, kind, ll, re]) => ({ id, name, kind, ll, re }));
const EV_KM = 0.8, CAM_KM = 1.2, CITYCAM_KM = 0.6, CLOSE_KM = 0.5;
const STATE = { closed: ["Closed", 3, "var(--bad)"], incident: ["Incident", 2, "var(--bad)"], works: ["Works", 1, "var(--warn)"], scheduled: ["Scheduled", 0, "var(--muted)"], clear: ["Clear", 0, "var(--live, #2f8f45)"] };
const COUNT = { closed: "closed", incident: "with incidents", works: "with works", scheduled: "scheduled", clear: "clear" };
const minKm = (g, ll) => { let m = Infinity; const walk = (c) => { if (typeof c?.[0] === "number") m = Math.min(m, km(c, ll)); else if (Array.isArray(c)) c.forEach(walk); }; walk(g?.coordinates); return m; };
const sel = { id: null, map: null };

/** every crossing with its events, cameras and state, or null while DriveBC loads / { err } */
export function bridgesData(ctx) {
  if (!inVan(ctx)) return null;
  const c = R.drivebcEvents(ctx, () => inVan(ctx)); if (c.err && !c.data) return { err: c.err }; if (!c.data) return null;
  const list = R.camList(ctx), cl = closures(ctx).data || [], wc = webcams(ctx).data || [], now = new Date();
  const xs = CROSSINGS.map((x) => {
    const evs = c.data.map((e) => ({ e, d: minKm(e.geography, x.ll) })).filter((y) => y.d <= EV_KM || x.re.test(`${y.e.headline || ""} ${y.e.description || ""}`))
      .map((y) => ({ ...y, live: R.inEffect(y.e, now), closed: R.evClosed(y.e) })).sort((a, b) => (b.live - a.live) || (b.closed - a.closed) || a.d - b.d);
    const city = cl.filter((k) => minKm(k.geometry, x.ll) <= CLOSE_KM);
    const st = evs.some((y) => y.live && y.closed) ? "closed" : evs.some((y) => y.live && y.e.event_type === "INCIDENT") ? "incident" : evs.some((y) => y.live) ? "works" : evs.length ? "scheduled" : "clear";
    const sites = list?.cams ? R.nearCams(list, x.ll, CAM_KM).sites : [];
    return { ...x, evs, city, st, sites, citycams: wc.map((w) => ({ ...w, d: km(w.ll, x.ll) })).filter((w) => w.d <= CITYCAM_KM).sort((a, b) => a.d - b.d) };
  });
  return { xs, at: c.at, camsReady: !!list?.cams };
}
const worst = (d) => [...d.xs].sort((a, b) => STATE[b.st][1] - STATE[a.st][1] || b.evs.length - a.evs.length)[0];
const evText = (y) => `${y.live ? "" : "Scheduled: "}${R.firstLine(y.e.description)}`;

const CROSS = { id: "vanx", title: "Crossings", icon: "car", color: "var(--m-roads, var(--accent))", kind: "circle", when: inVan,
  data: (ctx) => { const d = bridgesData(ctx); if (!d?.xs) return null;
    return fc(d.xs.map((x) => pt(x.ll, { id: x.id, title: `${x.name} · ${STATE[x.st][0]}`, r: x.id === sel.id ? 9 : 6.5, color: STATE[x.st][2], op: 0.95, sev: STATE[x.st][1] || undefined,
      body: x.evs[0] ? evText(x.evs[0]) : x.city[0] ? `City closure nearby: ${x.city[0].project}` : "No DriveBC events on it now.", meta: `${x.sites.length} DriveBC camera site${x.sites.length === 1 ? "" : "s"} · DriveBC, live` }))); },
  select: (f, ctx) => { if (sel.id !== f.properties.id) pick(f.properties.id, ctx, false); return null; } };   // the map selects (its popup); the list toggles
const bridgeSites = new Map();
const XCAMS = { id: "vanxcams", title: "Crossing cameras", icon: "camera", color: "var(--ink)", kind: "icon", optional: true, image: camImage, iconSize: CAM_SIZE, when: inVan,
  data: (ctx) => { const d = bridgesData(ctx); if (!d?.xs) return null; const seen = new Set(), out = [];
    for (const x of d.xs) for (const s of x.sites) { if (seen.has(s.id)) continue; seen.add(s.id); bridgeSites.set(String(s.id), s); out.push(pt(s.main.ll, { id: String(s.id), title: s.name, body: s.main.caption || "", meta: `${s.cams.length} views · near ${x.name}` })); }
    return fc(out); } };
XCAMS.select = (f) => { const s = bridgeSites.get(String(f.properties.id)); return s ? camPopup(s) : null; };
const MAPREF = { id: "vanxmap", custom: (map) => { sel.map = map; return () => { if (sel.map === map) sel.map = null; }; } };

function pick(id, ctx, fly = true) {
  sel.id = sel.id === id ? null : id;   // click the selected crossing again: clear
  const x = CROSSINGS.find((c) => c.id === sel.id);
  if (x && fly && sel.map) sel.map.easeTo({ center: x.ll, zoom: Math.max(sel.map.getZoom(), 13), duration: 700 });
  ctx?.refresh?.();
}

function listPanel(ctx) {
  const d = bridgesData(ctx);
  const body = el("div", { class: "civ-fp-body civ-vx" });
  if (!d?.xs) { body.append(el("p", { class: "note civ-empty" }, d?.err ? "DriveBC isn't answering; trying again shortly." : "Loading DriveBC…"), foot(DBC)); return { id: "vanxlist", title: "Crossings", place: "left", el: float(body, "bridges:list") }; }
  const n = (k) => d.xs.filter((x) => x.st === k).length;
  body.append(
    el("div", { class: "civ-fp-counts" }, ...["closed", "incident", "works", "scheduled", "clear"].filter((k) => n(k)).map((k) => el("span", {}, el("b", {}, `${n(k)}`), ` ${COUNT[k]}`))),
    el("div", { class: "civ-vx-rows" }, ...d.xs.map((x) => {
      const r = el("button", { type: "button", class: `civ-vx-row${x.id === sel.id ? " on" : ""}`, "aria-pressed": String(x.id === sel.id), title: x.evs[0] ? evText(x.evs[0]) : x.city[0] ? `City closure nearby: ${x.city[0].project}` : "No DriveBC events" },
        el("i", { class: "civ-vx-dot", style: `background:${STATE[x.st][2]}` }), el("span", {}, x.name),
        el("small", {}, `${STATE[x.st][0]}${x.sites.length ? ` · ${x.sites.length} cam${x.sites.length === 1 ? "" : "s"}` : ""}`));
      r.addEventListener("click", () => pick(x.id, ctx));
      return r;
    })),
    el("p", { class: "note" }, `State from DriveBC events on each crossing or within ${EV_KM * 1000} m (Closed, Incident, Works: in effect now; Scheduled: listed, not in effect now); City of Vancouver closures within ${CLOSE_KM * 1000} m are listed with the crossing. DriveBC checked ${hhmm(d.at)}.`),
    foot(`${DBC} · ${COV}`));
  return { id: "vanxlist", title: "Crossings", place: "left", el: float(body, "bridges:list") };
}
/** nearby City cameras: the first view of each as a small picture linking to the City's page (names only until the list loads) */
function cityThumbs(cams, views) {
  return el("div", { class: "civ-vcam-near" },
    el("p", { class: "note" }, "City cameras nearby: ", el("a", { href: VANCAM_TERMS, target: "_blank", rel: "noopener" }, VANCAM_CREDIT)),
    el("div", { class: "civ-vcam-g", style: { gridTemplateColumns: `repeat(${Math.min(cams.length, 4)}, minmax(0, 1fr))` } },
      ...cams.map((w) => { const v = views?.get(w.id)?.[0];
        return el("figure", {}, el("a", { href: w.url, target: "_blank", rel: "noopener", title: `${w.name}: the City's camera page` }, v ? camImg(v, `${w.name}${v.dir ? `, looking ${v.dir}` : ""}`) : null),
          el("figcaption", {}, `${w.name}${v?.dir ? ` · ${v.dir}` : ""}`)); })));
}
function detailPanel(ctx) {
  const d = bridgesData(ctx); if (!d?.xs) return null;
  const x = d.xs.find((c) => c.id === sel.id) || worst(d);
  const body = el("div", { class: "civ-fp-body civ-vx" });
  const host = el("div", { class: "civ-trf-cams civ-vx-cams" });
  body.append(...[
    el("div", { class: "civ-vx-head" }, el("b", {}, x.name), el("span", { class: "civ-vx-st", style: `--vx-c:${STATE[x.st][2]}` }, STATE[x.st][0]), sel.id ? null : el("span", { class: "note" }, STATE[x.st][1] ? "the most affected now; pick another in the list" : "none affected now; pick another in the list")),
    x.evs.length ? el("div", { class: "civ-fp-rows" }, ...x.evs.slice(0, 5).map((y) => el("div", { class: "civ-row", title: y.e.description },
      el("span", { class: "civ-row-l" }, RS.evSign(y.e, y.live || y.closed, { size: 15 }), R.firstLine(y.e.description).slice(0, 90)), el("span", { class: "civ-row-v" }, y.live ? (y.closed ? "closed" : "in effect") : "scheduled"))))
      : el("p", { class: "note" }, "DriveBC lists no events on this crossing now."),
    ...x.city.slice(0, 3).map((k) => el("p", { class: "note" }, `City closure nearby: ${k.project}${k.until ? ` (until ${fDate(k.until)})` : ""}.`)),
    x.sites.length ? host : el("p", { class: "note civ-empty" }, d.camsReady ? `No DriveBC highway camera within ${CAM_KM} km of the ${x.kind}.` : "Loading cameras…"),
    x.citycams.length ? cityThumbs(x.citycams.slice(0, 4), camViews(ctx)) : null,
    foot(x.citycams.length ? `${DBC} · City cameras: ${VANCAM_CREDIT}` : DBC)].filter(Boolean));
  if (x.sites.length) requestAnimationFrame(() => { if (host.isConnected) R.camGrid(host, x.sites.slice(0, 6)); });
  return { id: "vanxdetail", title: x.kind === "tunnel" ? "Tunnel" : "Bridge", place: "right", el: float(body, "bridges:detail") };
}

const VIEW = [[-123.27, 49.11], [-122.64, 49.345]];
/** the Bridges & Tunnels leaf (wrapped by mod() in civic-modules.js, an inset of Vehicle Traffic) */
export function bridgesDef(h) {
  const need = (ctx) => bridgesData(ctx);
  const affected = (d) => d.xs.filter((x) => STATE[x.st][1] >= 1);
  return {
    id: "bridges", title: "Bridges & Tunnels", tileTitle: "Bridges & Tunnels", scale: "region", at: ["metrovan"], reach: 3, eyebrow: "Region", heading: "Bridges & Tunnels",
    color: "var(--m-roads)", need,
    urgent: (ctx) => { const d = need(ctx); return !!d?.xs && d.xs.some((x) => x.st === "closed" || x.st === "incident"); },
    status: () => ({ kind: h.LIVE, text: "Live", long: `DriveBC Open511 events and highway cameras at ${CROSSINGS.length} crossings (Open Government Licence – BC), live; City of Vancouver Road Ahead closures and camera locations (Open Government Licence – Vancouver); City camera pictures ${VANCAM_CREDIT}, shown from the City's camera server` }),
    source: () => "DriveBC + City of Vancouver",
    badge: (d) => (affected(d).length ? `${affected(d).length}` : ""),
    tileKpis: (d) => { const a = affected(d); return [[a.length ? `${a.length}` : "Clear", a.length ? `of ${d.xs.length} crossings with events in effect` : `${d.xs.length} crossings, no events in effect`], [`${d.xs.reduce((s, x) => s + x.sites.length, 0)}`, "DriveBC camera sites at crossings"]]; },
    kpis: (d) => [["Crossings", `${d.xs.length}`, "bridges and tunnels"], ["Affected", `${affected(d).length}`, "events in effect now"], ["Closed", `${d.xs.filter((x) => x.st === "closed").length}`, "DriveBC, live"]],
    mini: (host, d) => h.rowsList(host, [...d.xs].sort((a, b) => STATE[b.st][1] - STATE[a.st][1]).slice(0, 8).map((x) => [x.name, STATE[x.st][0]]), { fit: true }),
    stage: {
      layout: "map", pane: "none", layers: [MAPREF, CLOSURES, "roads", XCAMS, CROSS],
      view: () => ({ center: [(VIEW[0][0] + VIEW[1][0]) / 2, (VIEW[0][1] + VIEW[1][1]) / 2], zoom: 11, bounds: VIEW }),
      panels: (ctx) => [listPanel(ctx), detailPanel(ctx)].filter(Boolean),
      coverage: () => false,
    },
  };
}
