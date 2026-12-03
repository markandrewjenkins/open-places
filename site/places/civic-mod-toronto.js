// Open Places · Toronto (place `toronto`): shared helpers, Vehicle Traffic for Toronto, and Toronto's Right Now items.
//
// Vehicle Traffic in Toronto (the `roads` leaf; civic-modules.js hands its Toronto calls to torRoads below):
//   - City of Toronto road restrictions (closures and lane works under permit), live through the relay's
//     /toronto/roads.json (5-min edge cache; the upstream has no CORS and 403s a bare User-Agent). Until the relay has
//     that route, the published snapshot data/toronto/roads.json (pipelines/toronto/live.py) stands in, tagged Data.
//     Each restriction carries the City's own "impact now" (currImpact), which follows its daily work window. These are
//     planned works, not incidents: the City publishes no open collision or congestion feed.
//   - City of Toronto traffic cameras: the list from data/toronto/cams.json (pipeline), each picture straight from
//     opendata.toronto.ca (an <img>, so no CORS needed; the City refreshes them about every 5 minutes).
// All Open Government Licence – Toronto. No City marks.
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { relayURL } from "../src/shared/relay.js";
import { file, km, chainOf } from "./civic-data.js";
import { icon } from "./civic-icons.js";
import * as RS from "./civic-mod-roadsigns.js";
import { camImage, CAM_SIZE } from "./civic-mod-traffic.js";
import "./civic-mod-toronto.css";
import { plural } from "./civic-format.js";

export const TZ = "America/Toronto";
export const OGL_TO = "Open Government Licence – Toronto";
export const OGL_TO_URL = "https://open.toronto.ca/open-data-licence/";
export const isTor = (ctx) => !!ctx?.place && !ctx.place.anywhere && chainOf(ctx.place).some((n) => n.id === "toronto");
export const fc = (features) => ({ type: "FeatureCollection", features });
export const pt = (ll, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties });
export const ln = (coords, properties) => ({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties });
const CLOCK = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
/** "7:45 pm" in Toronto time */
export const tClock = (t) => CLOCK.format(new Date(t)).replace(/\s?a\.m\./, " am").replace(/\s?p\.m\./, " pm");
/** "Fri, Nov 27" in Toronto time */
export const tDay = (t) => DAY.format(new Date(t));
export const ago = (t) => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
export const foot = (text) => el("div", { class: "civ-fp-foot" }, el("span", { title: text }, text));

// ------------------------------------------------------------------ a small store that re-fetches after ttl
// (the civic-mod-local.js pattern: fetched again once older than ttl when something asks, never while the tab is hidden;
// a failed refresh keeps the last good data)
const store = new Map();
export function ttlGet(key, ttl, fetcher, ctx) {
  let c = store.get(key);
  if (!c) { c = { data: null, err: null, at: 0, busy: false }; store.set(key, c); }
  const due = !c.at || (Date.now() - c.at > ttl && !document.hidden);
  if (due && !c.busy) {
    c.busy = true;
    fetcher().then((d) => { c.data = d; c.err = null; }, (e) => { if (!c.data) c.err = e; console.warn(`[open-places] ${key}:`, e?.message || e); })
      .finally(() => { c.at = Date.now(); c.busy = false; ctx?.refresh?.(); });
  }
  return c;
}
export const getJSON = (url, init) => fetch(url, init).then((r) => { if (!r.ok) throw new Error(`${url.split("?")[0]}: ${r.status}`); return r.json(); });
// a relay without the /toronto/ routes (not redeployed yet) answers 404: stop asking it for the rest of the session
let relayMissing = false;
export const relayHasToronto = () => !!relayURL() && !relayMissing;
export function torRelay(path) {
  const base = relayURL();
  if (!base || relayMissing) return Promise.reject(new Error(base ? "the relay has no /toronto/ routes yet" : "no relay"));
  return getJSON(base + path, { cache: "no-store" }).catch((e) => { if (/: 404$/.test(e.message)) relayMissing = true; throw e; });
}
/** a relay file, live: { data, err, at } (ttl in seconds) */
export const torLive = (name, ttl, ctx) => ttlGet(`tor:${name}`, ttl * 1000, () => torRelay(`/toronto/${name}`), ctx);

// ================================================================== Vehicle Traffic
// road restrictions: live from the relay, else the snapshot; { items, live, gen, err } | null while loading
export function roadsNow(ctx) {
  const live = torLive("roads.json", 300, ctx);
  if (live.data) return { items: live.data.items, live: true, gen: live.data.generated };
  if (live.err || !relayHasToronto()) {
    const s = file("toronto/roads.json", ctx);
    if (s.data) return { items: s.data.items, live: false, gen: s.data.generated, why: live.err?.message || "no relay" };
    if (s.err) return { err: s.err };
  }
  return null;
}
export function camsList(ctx) {
  const c = file("toronto/cams.json", ctx);
  if (c.err) return { err: c.err };
  if (!c.data) return null;
  if (!c.data._cams) c.data._cams = c.data.cams.map(([id, main, cross, lon, lat, img]) => ({ id, main, cross, ll: [lon, lat], img }));
  return { cams: c.data._cams, gen: c.data.generated };
}

// the City's names → what people call them; "F G Gardiner Xy E" → "Gardiner Expressway eastbound"
const ROAD_NAMES = [[/^F G Gardiner (Xy|C)$/i, "Gardiner Expressway"], [/^Don Valley (Parkway|Pkwy)$/i, "Don Valley Parkway"], [/^William R Allen Rd$/i, "Allen Road"],
  [/^Qew( X)?$/i, "QEW"], [/^Lake Shore Blvd$/i, "Lake Shore Boulevard"]];
const DIRS = { N: "northbound", S: "southbound", E: "eastbound", W: "westbound" };
/** an expressway's name as people say it, with its direction; other roads as the City writes them */
export function roadName(r, cls = "Expressway") {
  const s = String(r || "Road").trim();
  if (cls !== "Expressway") return s;
  const m = /^(.*)\s([NSEW])$/.exec(s), base = m ? m[1] : s, dir = m ? DIRS[m[2]] : "";
  const hit = ROAD_NAMES.find(([re]) => re.test(base));
  return `${hit ? hit[1] : base}${dir ? ` ${dir}` : ""}`;
}
const MAIN = (x) => /Expressway|Major Arterial/.test(x.cls || "");
const isXway = (x) => x.cls === "Expressway";   // the expressway itself (ramps are "Expressway Ramp")
export const inEffect = (x) => x.now && x.now !== "None";
/** RS sign kind and tone for a restriction: closures red, works orange (red when the impact now is high), grey when
 *  outside its work window */
export const signKind = (x) => (x.closed ? "closure" : "works");
export const signTone = (x) => (!inEffect(x) ? "off" : x.now === "High" || x.closed ? "major" : x.now === "Medium" ? "moderate" : "minor");
const IMPACT = { High: "high impact now", Medium: "medium impact now", Low: "low impact now", None: "not in effect now" };
/** "Mon 10:00-14:00, Tue 10:00-14:00, …, Fri 10:00-14:00" → "Mon–Fri 10:00-14:00"; "Activity Schedule" (no times) → null */
export function fHours(h) {
  if (!h || !/\d/.test(h)) return null;
  const parts = h.split(/,\s*/).map((x) => /^(\w{3}) (.+)$/.exec(x)).filter(Boolean);
  if (parts.length > 1 && parts.every((m) => m[2] === parts[0][2])) return `${parts[0][1]}–${parts[parts.length - 1][1]} ${parts[0][2]}`;
  return h.replace(/^Daily /, "daily ").replace(/^Weekdays /, "weekdays ");
}
const fEnd = (t) => (t ? `until ${tDay(t)}` : "no end date");
function restrMeta(x) {
  return [x.closed ? (x.both ? "Road closed both ways" : "Road closed one way") : (x.both ? "Lanes closed both ways" : "Lanes closed one way"), IMPACT[x.now] || "", fHours(x.hours), fEnd(x.end)].filter(Boolean).join(" · ");
}
const restrTitle = (x) => `${roadName(x.road, x.cls)} · ${x.closed ? "Closed" : "Lane works"}`;

/** the restrictions near the place, nearest first (the whole city for the region itself) */
function nearRoads(ctx, d, r = 40) {
  return d.items.map((x) => ({ x, km: km(x.ll, ctx.place.ll) })).filter((y) => y.km <= r).sort((a, b) => a.km - b.km);
}
export const torRoadsLayers = () => [ROAD_LINES, ROAD_SIGNS, CAMS];
/** the Vehicle Traffic map for the city itself: fit the City of Toronto (its restrictions and cameras), not a 40 km circle */
export const torView = (ctx) => (isTor(ctx) && ctx.place.id === "toronto" ? { center: [-79.39, 43.71], zoom: 10.6, bounds: [[-79.64, 43.58], [-79.12, 43.86]] } : null);
const ROAD_LINES = { id: "tor-rl", when: isTor, title: "Restricted road", icon: "car", color: "var(--sev-works)", kind: "line", passive: true,
  data: (ctx) => { if (!isTor(ctx)) return null; const d = roadsNow(ctx); if (!d?.items) return null;
    return fc(d.items.filter((x) => x.line).sort((a, b) => inEffect(a) - inEffect(b)).map((x) => ln(x.line, { id: x.id, title: restrTitle(x),
      color: !inEffect(x) ? "var(--sev-off)" : x.closed || x.now === "High" ? "var(--sev-major)" : x.now === "Medium" ? "var(--sev-moderate)" : "var(--sev-works)",
      w: inEffect(x) ? (isXway(x) ? 5 : 3.6) : 2.2, op: inEffect(x) ? 0.95 : 0.55 }))); } };
const ROAD_SIGNS = { id: "tor-rs", when: isTor, title: "Road restrictions", icon: "car", color: "var(--m-roads, var(--accent))", kind: "icon", images: RS.signImages, iconSize: RS.SIGN_SIZE, optional: true,
  data: (ctx) => { if (!isTor(ctx)) return null; const d = roadsNow(ctx); if (!d?.items) return null;
    // a sign where it matters: in effect now on a main road or any full closure in effect, and everything on an expressway
    return fc(d.items.filter((x) => (inEffect(x) && (MAIN(x) || x.closed)) || isXway(x)).map((x) => pt(x.ll, { id: x.id, title: restrTitle(x), body: x.desc || x.name,
      meta: `${restrMeta(x)} · ${x.by ? `${x.by} · ` : ""}City of Toronto${d.live ? "" : " (snapshot)"}`, icon: `${signKind(x)}-${signTone(x)}`, sev: inEffect(x) ? (x.closed ? 3 : 2) : 0, href: "#getting-around/roads" }))); } };
const camById = new Map();
const CAM_SIZE_TO = ["interpolate", ["linear"], ["zoom"], 8, 0.32, 11, 0.55, 13, 0.85, 15, 1];   // 336 of them: small at city zoom
const CAMS = { id: "tor-cams", when: isTor, title: "City cameras", icon: "camera", color: "var(--ink)", kind: "icon", optional: true, image: camImage, iconSize: CAM_SIZE_TO,
  data: (ctx) => { if (!isTor(ctx)) return null; const c = camsList(ctx); if (!c?.cams) return null;
    return fc(c.cams.map((x) => { camById.set(String(x.id), x); return pt(x.ll, { id: String(x.id), title: `${x.main} at ${x.cross}` }); })); },
  select: (f) => { const c = camById.get(String(f.properties.id)); return c ? camCard(c) : null; } };

// ------------------------------------------------------------------ camera pictures
const camSrc = (c) => `${c.img}?t=${Math.floor(Date.now() / 120e3)}`;   // a new URL every 2 min; the City's pictures change about every 5
function camFig(c, o = {}) {
  const img = el("img", { alt: `Traffic camera: ${c.main} at ${c.cross}`, loading: "lazy", decoding: "async", src: camSrc(c) });
  img.addEventListener("error", () => { fig.dataset.state = "off"; });
  // an offline camera answers with the City's 704 × 480 "Image Unavailable" card (the live pictures are 320 × 240)
  img.addEventListener("load", () => { if (img.naturalWidth === 704 && img.naturalHeight === 480) fig.dataset.state = "off"; });
  const fig = el(o.button ? "button" : "figure", { class: "tor-cam", type: o.button ? "button" : null, title: o.title || `${c.main} at ${c.cross}` },
    el("span", { class: "tor-cam-img" }, img),
    o.caption === false ? null : el("span", { class: "tor-cam-cap" }, el("b", {}, c.main), el("small", {}, [c.cross ? `at ${c.cross}` : null, o.note].filter(Boolean).join(" · "))));
  return fig;
}
/** the map popup for a camera: the live picture, roads, credit; the picture opens full size */
export function camCard(c) {
  return el("div", { class: "civ-popc tor-campop" },
    el("div", { class: "civ-popk" }, icon("camera", { size: 13 }), "City of Toronto camera"),
    el("b", { class: "civ-popt" }, `${c.main} at ${c.cross}`),
    el("a", { href: c.img, target: "_blank", rel: "noopener", title: "Open the picture full size" }, camFig(c, { caption: false })),
    el("p", { class: "civ-popm" }, "The City refreshes the picture about every 5 minutes. City of Toronto, ", el("a", { href: OGL_TO_URL, target: "_blank", rel: "noopener" }, OGL_TO), "."));
}
function camGrid(host, cams) {
  const W = host.clientWidth || 600, H = host.clientHeight || 300, n = cams.length, gap = 8;
  let cols = Math.max(1, Math.min(n, Math.floor((W + gap) / 150)));
  for (let k = 2; k <= cols; k++) { const w = (W - gap * (k - 1)) / k, r = Math.ceil(n / k); if (r * (w * 0.75 + 40) + gap * (r - 1) <= H) { cols = k; break; } }
  host.replaceChildren(el("div", { class: "tor-cams", style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } },
    ...cams.map((x) => el("a", { href: x.c.img, target: "_blank", rel: "noopener", class: "tor-cam-a" }, camFig(x.c, { note: x.note })))));
}
function camStrip(host, cams) {
  const W = host.clientWidth || 200, H = host.clientHeight || 60, w = Math.max(56, H * 4 / 3), k = Math.max(1, Math.min(cams.length, 6, Math.floor((W + 4) / (w + 4))));
  host.replaceChildren(el("div", { class: "tor-camstrip", style: { gridTemplateColumns: `repeat(${k}, minmax(0, 1fr))` } }, ...cams.slice(0, k).map((x) => camFig(x.c, { caption: false, title: `${x.c.main} at ${x.c.cross}${x.note ? ` · ${x.note}` : ""}` }))));
}
/** the cameras worth a look: those within 400 m of a restriction in effect on a main road (most first), then the nearest */
function pickCams(ctx, d, cams, n = 8) {
  const hot = d?.items ? d.items.filter((x) => inEffect(x) && (MAIN(x) || x.closed)) : [];
  const scored = cams.map((c) => { const near = hot.filter((x) => km(x.ll, c.ll) <= 0.4); return { c, n: near.length, x: near[0], km: km(c.ll, ctx.place.ll) }; });
  const a = scored.filter((s) => s.n).sort((p, q) => q.n - p.n || p.km - q.km).slice(0, Math.ceil(n * 0.75));
  const rest = scored.filter((s) => !a.includes(s)).sort((p, q) => p.km - q.km).slice(0, n - a.length);
  return [...a, ...rest].map((s) => ({ c: s.c, note: s.x ? `${s.x.closed ? "closure" : "lane works"} nearby` : null }));
}

// ------------------------------------------------------------------ the rail's Quiet → Heavy rating (planned closures only)
const BUSY = ["Quiet", "Light", "Moderate", "Busy", "Heavy"];
export function torBusy(ctx) {
  if (!isTor(ctx)) return null;
  const d = roadsNow(ctx); if (!d?.items) return null;
  const xw = d.items.filter((x) => isXway(x) && inEffect(x)), art = d.items.filter((x) => /Major Arterial/.test(x.cls || "") && inEffect(x) && (x.closed || x.now === "High"));
  const roads = new Set(xw.map((x) => roadName(x.road, x.cls)));
  const s = 2 * roads.size + art.length / 40;   // ~130 high-impact arterial closures on a weekday: Moderate
  const lv = s < 1 ? 0 : s < 2.5 ? 1 : s < 5 ? 2 : s < 8 ? 3 : 4;
  return { lv, label: BUSY[lv], tip: `${BUSY[lv]}: planned lane closures in effect now on ${roads.size} expressway${roads.size === 1 ? "" : "s"}${roads.size ? ` (${[...roads].join(", ")})` : ""} and ${art.length} high-impact closures on major arterials (City of Toronto road restrictions${d.live ? "" : ", snapshot"}). Not a measure of congestion: the City publishes no open traffic-speed feed.` };
}

// ------------------------------------------------------------------ Right Now: expressway closures in effect
/** one item per expressway direction with a restriction in effect now (collectAlerts' shape) */
export function roadAlertItems(ctx) {
  const d = roadsNow(ctx); if (!d?.items) return [];
  const by = d3.groups(d.items.filter((x) => isXway(x) && inEffect(x)), (x) => roadName(x.road, x.cls));
  return by.map(([name, xs]) => {
    const x = xs.find((y) => y.closed) || xs[0];
    return { sev: 2, title: `${name}: ${xs.some((y) => y.closed) ? "closed" : "lanes closed"}`, where: x.name, since: x.start, until: x.end, text: `${x.desc || ""} ${x.hours ? `(${x.hours})` : ""}`.trim(),
      src: "City of Toronto", kind: d.live ? "live" : "data", level: "region", here: true, scaleName: "Vehicle Traffic", closure: true, road: name, major: x.now === "High", href: "#getting-around/roads",
      id: `torroad:${name}`, geo: x.line ? { type: "LineString", coordinates: x.line } : { type: "Point", coordinates: x.ll }, zoom: 14 };
  });
}

// ------------------------------------------------------------------ the `roads` leaf's Toronto half
// civic-modules.js wraps the roads definition with withToronto(): for Toronto places every call goes here instead.
const nIn = (d) => d.items.filter(inEffect).length;
const nClosed = (d) => d.items.filter((x) => x.closed && inEffect(x)).length;
function torRoads(h) {
  const status = (ctx) => { const d = roadsNow(ctx);
    const base = "City of Toronto road restrictions (closures and lane works under permit, with the City's impact now) and traffic cameras, Open Government Licence – Toronto. Planned works only: the City publishes no open incident or traffic-speed feed. Ontario 511 (the 400-series highways) needs a key the owner hasn't registered.";
    if (d?.live) return { kind: h.LIVE, text: "Live", long: `Live through the relay (5-min cache): ${base}` };
    if (d?.items) return { kind: h.DATA, text: `Data · ${tClock(d.gen)}`, long: `Published snapshot of ${tDay(d.gen)}, ${tClock(d.gen)} (the relay's /toronto/ routes aren't deployed yet): ${base}` };
    return { kind: h.LIVE, text: "Live", long: base }; };
  return {
    need: (ctx) => { const d = roadsNow(ctx), c = camsList(ctx); if (d?.err && c?.err) return { err: d.err }; if (!d && !c) return null;
      return { tor: true, p: ctx.place, items: d?.items || null, live: !!d?.live, gen: d?.gen, cams: c?.cams || null, near: d?.items ? nearRoads(ctx, d) : [], ctx }; },
    status, source: (ctx) => (roadsNow(ctx)?.live ? "City of Toronto · live" : "City of Toronto · snapshot"),
    badge: (d) => (d.items ? `${nIn(d)}` : "—"),
    tileKpis: (d) => [[d.items ? `${nIn(d)}` : "…", d.items ? `restrictions in effect · ${plural(nClosed(d), "closure")}` : "road restrictions"], [d.cams ? `${d.cams.length}` : "—", "City cameras"]],
    kpis: (d) => [["In effect now", d.items ? `${nIn(d)}` : "—", d.items ? `of ${d.items.length} restrictions today and tomorrow` : ""], ["Closures now", d.items ? `${nClosed(d)}` : "—", "full road closures"],
      ["Expressways", d.items ? `${new Set(d.items.filter((x) => isXway(x) && inEffect(x)).map((x) => roadName(x.road, x.cls))).size}` : "—", "with lanes closed now"], ["Cameras", d.cams ? `${d.cams.length}` : "—", "City of Toronto"]],
    mini: (host, d) => (d.cams?.length ? camStrip(host, pickCams(d.ctx, d, d.cams, 6)) : h.rowsList(host, [["Road restrictions", d.items ? `${nIn(d)} in effect` : "…"]], { fit: true })),
    main: (d) => ({
      title: "Traffic Cameras",
      sub: d.cams ? `${d.cams.length} City of Toronto cameras; these ${Math.min(8, d.cams.length)} sit by restrictions in effect on main roads, then nearest the centre. The City refreshes each picture about every 5 minutes; click one for full size.` : "The camera list didn't load.",
      draw: (host) => (d.cams?.length ? camGrid(host, pickCams(d.ctx, d, d.cams, 8)) : host.replaceChildren(el("p", { class: "note civ-empty" }, "Couldn't load the City's camera list."))),
      listTitle: "Road Restrictions",
      list: (host) => {
        host.style.overflow = "auto";
        if (!d.items) return host.replaceChildren(el("p", { class: "note civ-empty" }, "Loading the City's road restrictions…"));
        const xs = d.near.filter((y) => inEffect(y.x) && (MAIN(y.x) || y.x.closed)).sort((a, b) => b.x.closed - a.x.closed || (b.x.now === "High") - (a.x.now === "High") || a.km - b.km).slice(0, 40);
        RS.signRows(host, xs.map(({ x }) => ({ kind: signKind(x), tone: signTone(x), label: roadName(x.road, x.cls), value: x.closed ? "closed" : `${x.now.toLowerCase()} impact`, title: `${x.name}. ${x.desc || ""} ${restrMeta(x)}` })));
      },
    }),
    extra: (d) => d.items ? [{ title: "Expressways", sub: `Lane closures on the Gardiner, the DVP, the Allen, Lake Shore and the highways the City runs, now and in the next 36 hours (${d.live ? "live" : `snapshot ${tClock(d.gen)}`}).`,
      draw: (host) => { host.style.overflow = "auto"; host.style.minHeight = "0"; const xs = d.items.filter(isXway).sort((a, b) => inEffect(b) - inEffect(a) || (a.start || 0) - (b.start || 0));
        if (!xs.length) return host.replaceChildren(el("p", { class: "note civ-empty" }, "No expressway restrictions now or in the next 36 hours."));
        RS.signRows(host, xs.slice(0, 30).map((x) => ({ kind: signKind(x), tone: signTone(x), label: roadName(x.road, x.cls), value: inEffect(x) ? "now" : x.start > Date.now() ? `from ${tClock(x.start)} ${tDay(x.start).split(",")[0]}` : fHours(x.hours) || "scheduled",
          title: `${x.name}. ${x.desc || ""} ${restrMeta(x)}` }))); } }] : [],
    // Right Now's feed: an expressway with lanes closed now (a state: reported when it starts, quietly when it ends)
    detect: (d, ctx) => roadAlertItems(ctx).map((x) => ({ id: `${x.id}:${x.title}`, state: true, level: "notice", title: x.title, body: `${x.where}. ${x.text}`.slice(0, 220), href: "#getting-around/roads", geo: x.geo, zoom: 14 })),
  };
}
/** wrap the roads definition: Toronto places get torRoads, everywhere else the original */
export function withToronto(def, h) {
  const T = torRoads(h), out = { ...def };
  const byCtx = (k) => (ctx, ...a) => (isTor(ctx) ? T[k] : def[k])?.(ctx, ...a);
  const byData = (k) => (d, ...a) => (d?.tor ? T[k] : def[k])?.(d, ...a);
  out.need = byCtx("need"); out.status = byCtx("status"); out.source = byCtx("source");
  for (const k of ["badge", "tileKpis", "kpis", "main", "extra", "detect"]) out[k] = byData(k);
  out.mini = (host, d, ...a) => (d?.tor ? T.mini : def.mini)(host, d, ...a);
  return out;
}

// ================================================================== Right Now for Toronto places
// each Toronto page adds its own source of Right Now items here (name, ctx → { items, kind } | null while loading);
// collectAlerts in civic-modules.js asks torontoAlerts() once per pass
const ALERT_SRC = [["City of Toronto road restrictions", (ctx) => { const d = roadsNow(ctx); return d?.items ? { items: roadAlertItems(ctx), kind: d.live ? "live" : "data" } : d?.err ? { items: [], kind: "error" } : null; }]];
export const addTorAlerts = (name, f) => { if (!ALERT_SRC.some(([n]) => n === name)) ALERT_SRC.push([name, f]); };
/** Toronto's Right Now items and what was checked: { items, checked: [[name, kind]] }, or null outside Toronto */
export function torontoAlerts(ctx) {
  if (!isTor(ctx)) return null;
  const items = [], checked = [];
  for (const [name, f] of ALERT_SRC) {
    let r = null; try { r = f(ctx); } catch (e) { console.warn(`[open-places] ${name}:`, e?.message || e); r = { items: [], kind: "error" }; }
    checked.push([name, r ? r.kind : "…"]);
    if (r?.items) items.push(...r.items);
  }
  return { items, checked };
}

// ------------------------------------------------------------------ the Vehicle Traffic page's left panel for Toronto
/** Road Restrictions: how many are in effect now, by road class, the sign key and what the City's feed is (and isn't) */
export function torRoadsPanel(ctx) {
  if (!isTor(ctx)) return null;
  const d = roadsNow(ctx), body = el("div", { class: "civ-fp-body" });
  if (!d?.items) { body.append(el("p", { class: "note civ-empty" }, d?.err ? "Couldn't load the City's road restrictions." : "Loading the City's road restrictions…")); return { id: "torroads", title: "Road Restrictions", place: "left", el: body }; }
  const now = d.items.filter(inEffect), b = torBusy(ctx);
  const CLS = [["Expressways and ramps", (x) => isXway(x) || x.cls === "Expressway Ramp"], ["Major arterials", (x) => /Major Arterial/.test(x.cls || "")], ["Minor arterials", (x) => /Minor Arterial/.test(x.cls || "")], ["Local roads", (x) => !/Expressway|Arterial/.test(x.cls || "")]];
  body.append(
    el("div", { class: "tor-big", title: b?.tip || "" }, el("b", {}, `${now.length}`), el("span", {}, `in effect now · ${now.filter((x) => x.closed).length} full closures${b ? ` · ${b.label}` : ""}`)),
    el("div", { class: "tor-rows" }, ...CLS.map(([label, f]) => { const xs = d.items.filter(f), n = xs.filter(inEffect).length, c = xs.filter((x) => x.closed && inEffect(x)).length;
      return el("div", { class: "tor-row", title: `${xs.length} restrictions today and tomorrow on ${label.toLowerCase()}` }, el("i", { class: "bar", style: `--kc:${n ? (c ? "var(--sev-major)" : "var(--sev-works)") : "var(--sev-off)"}` }),
        el("span", {}, el("b", {}, label), el("small", {}, `${xs.length} listed today and tomorrow`)), el("em", { "data-sev": c ? "3" : n ? "2" : null }, n ? `${n} now${c ? ` · ${c} closed` : ""}` : "none now")); })),
    RS.signLegend(["closure", "works"]),
    el("p", { class: "tor-note" }, `Signs mark restrictions in effect on main roads, full closures, and everything on the expressways; grey ones are scheduled outside their work hours. Planned works under City permit, with the City's own impact now. ${d.live ? `Live, ${ago(Date.parse(d.gen))}.` : `Snapshot of ${tDay(d.gen)}, ${tClock(d.gen)}: the relay's /toronto/ route isn't deployed yet.`}`),
    foot(`City of Toronto road restrictions and traffic cameras · ${OGL_TO}`));
  return { id: "torroads", title: "Road Restrictions", place: "left", el: body };
}
