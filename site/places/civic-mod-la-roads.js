// Open Places: Vehicle Traffic for Los Angeles (place `la`), from Caltrans' Commercial Wholesale Web Portal (CWWP2,
// District 7: Los Angeles and Ventura counties). Wrapped into the shared Vehicle Traffic module (civic-modules.js
// `roads`) by withCaltrans(): for LA places every part of the module comes from here, elsewhere nothing changes.
//
// Sources (keyless; Caltrans Conditions of Use: "in general … public domain"; credited, no Caltrans marks):
//   lane closures + message signs  relay /caltrans/d7.json (workers/bct-relay/src/caltrans.js): the 10.7 MB closure file
//                                  cut down to closures in effect now or starting within 6 h. Before the relay has that
//                                  route (not redeployed yet) the signs are read from Caltrans directly (CORS-open) and
//                                  closures say they need the relay update. Polled every 5 min while the page is open.
//   cameras                        cwwp2.dot.ca.gov/data/d7/cctv/cctvStatusD07.json (CORS-open, ~1.8 MB, read once per
//                                  30 min and cut to in-service cameras); each still is a JPG Caltrans refreshes about
//                                  every 2 min, reloaded only while it is on screen. Stills only: Caltrans' fair-use rule
//                                  forbids bulk video streaming, so no video is opened.
// Not shown: freeway speeds (Caltrans PeMS needs an account) and CHP incidents (the only current feed, QuickMap, states no
// terms). The rail's rating for LA therefore comes from closures alone (busy(), at most Moderate), and says so.
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { relayURL } from "../src/shared/relay.js";
import { km, chainOf } from "./civic-data.js";
import * as RS from "./civic-mod-roadsigns.js";
import { camImage, CAM_SIZE } from "./civic-mod-traffic.js";
import { color, circleFeature } from "./civic-stage.js";
import "./civic-mod-la.css";

export const LA_IDS = new Set(["la"]);
/** the place is in Caltrans District 7's LA coverage */
export const covers = (ctx) => !!ctx?.place && chainOf(ctx.place).some((n) => LA_IDS.has(n.id));
const CAMS_URL = "https://cwwp2.dot.ca.gov/data/d7/cctv/cctvStatusD07.json";
const CMS_URL = "https://cwwp2.dot.ca.gov/data/d7/cms/cmsStatusD07.json";
export const CREDIT = "Caltrans CWWP2 (District 7): lane closures, message signs and camera stills. Public domain under the Caltrans Conditions of Use; not endorsed by Caltrans.";
const NEAR = 40, CLOSE = 25;

// ------------------------------------------------------------------ polite cached fetches (refetched in the background)
const store = new Map();
function ttl(key, ms, fetcher, ctx) {
  let c = store.get(key);
  if (!c || (Date.now() - c.at > ms && !c.busy)) {
    const old = c;
    c = { data: old?.data ?? null, err: null, at: Date.now(), busy: true, ok: old?.ok || 0 };
    store.set(key, c);
    fetcher().then((d) => { c.data = d; c.ok = Date.now(); }, (e) => { c.err = e; console.warn(`[la-roads] ${key}:`, e?.message || e); })
      .finally(() => { c.busy = false; ctx?.refresh?.(); });
  }
  return c;
}
const getJSON = (u) => fetch(u).then((r) => { if (!r.ok) throw Object.assign(new Error(`${u.split("?")[0]}: ${r.status}`), { status: r.status }); return r.json(); });
const num = (v) => (v == null || v === "" || Number.isNaN(+v) ? null : +v);
const clean = (s) => (s == null || s === "Not Reported" || s === "NULL" ? "" : String(s).trim());

/** closures + signs: the relay's trimmed answer, else signs straight from Caltrans (closures then need the relay update) */
async function loadCT() {
  const base = relayURL();
  if (base) {
    try { const j = await getJSON(`${base}/caltrans/d7.json`); if (j.closures || j.signs) return { ...j, via: "relay" }; } catch (e) { if (e.status && e.status !== 404) console.warn("[la-roads] relay:", e.message); }
  }
  const j = await getJSON(CMS_URL);
  const signs = (j.data || []).map((r) => r.cms).filter((s) => s?.inService === "true").map((s) => {
    const m = s.message || {}, loc = s.location || {};
    return { id: String(s.index), route: clean(loc.route), dir: clean(loc.direction), name: clean(loc.locationName), place: clean(loc.nearbyPlace), lat: num(loc.latitude), lon: num(loc.longitude),
      lines: [m.phase1?.phase1Line1, m.phase1?.phase1Line2, m.phase1?.phase1Line3].map(clean).filter(Boolean), lines2: [m.phase2?.phase2Line1, m.phase2?.phase2Line2, m.phase2?.phase2Line3].map(clean).filter(Boolean) };
  }).filter((s) => s.lat);
  return { district: 7, fetched_epoch: Math.floor(Date.now() / 1000), closures: null, signs, via: "caltrans", note: "lane closures need the relay update (owner redeploy)" };
}
async function loadCams() {
  const j = await getJSON(CAMS_URL);
  return (j.data || []).map((r) => r.cctv).filter((c) => c?.inService === "true" && c.imageData?.static?.currentImageURL).map((c) => {
    const l = c.location || {};
    return { id: String(c.index), name: clean(l.locationName).replace(/^[A-Z]+-?\d+[A-Z]?\s*:\s*/, "").replace(/^\(\d+\)\s*/, ""), route: clean(l.route), dir: clean(l.direction), place: clean(l.nearbyPlace),
      ll: [num(l.longitude), num(l.latitude)], url: c.imageData.static.currentImageURL, every: num(c.imageData.static.currentImageUpdateFrequency) || 2 };
  }).filter((c) => c.ll[0] && c.ll[1]);
}
const ctData = (ctx) => ttl("ct:d7", 5 * 60e3, loadCT, ctx);
const camData = (ctx) => ttl("ct:cams", 30 * 60e3, loadCams, ctx);

// ------------------------------------------------------------------ the module's data
const OLD_S = 30 * 86400;   // a "closure" in effect for over 30 days (e.g. SR-39's permanent closure) is listed, never alerted
const clLabel = (c) => `${c.route}${c.dir && !/\//.test(c.dir) ? ` ${c.dir[0]}B` : ""}`;
const isFull = (c) => /full/i.test(c.type);
const isMain = (c) => /mainline|freeway|expressway|conventional/i.test(c.facility || "");
/** { ct, p, closures, now, soon, full, cams, signs, tt, at, via, err } for an LA place */
export function need(ctx) {
  const c = ctData(ctx), cams = camData(ctx), ll = ctx.place.ll;
  if (!c.data && !cams.data) { if (c.err && cams.err) return { err: c.err }; return null; }
  const d = c.data || {}, now = Date.now() / 1000;
  const closures = d.closures ? d.closures.map((x) => ({ ...x, km: km([x.lon, x.lat], ll) })).filter((x) => x.km <= NEAR).sort((a, b) => b.now - a.now || a.km - b.km) : null;
  const signs = (d.signs || []).map((s) => ({ ...s, km: km([s.lon, s.lat], ll) })).filter((s) => s.km <= NEAR).sort((a, b) => a.km - b.km);
  const camList = cams.data ? cams.data.map((x) => ({ ...x, km: km(x.ll, ll) })).sort((a, b) => a.km - b.km) : null;
  const inNow = closures?.filter((x) => x.now) || null;
  return { ct: true, p: ctx.place, closures, now: inNow, soon: closures?.filter((x) => !x.now) || null, full: inNow?.filter(isFull) || null,
    fresh: inNow?.filter((x) => now - x.start < OLD_S) || null,
    cams: camList, camsNear: camList?.filter((x) => x.km <= NEAR) || null, signs, tt: signs.filter((s) => /\bMIN(UTE)?S?\b/.test([...s.lines, ...s.lines2].join(" "))),
    at: c.ok ? new Date(c.ok) : null, via: d.via || null, note: d.note || null, ctErr: c.err && !c.data ? c.err : null, camErr: cams.err && !cams.data ? cams.err : null };
}

// ------------------------------------------------------------------ cameras: stills, refreshed while on screen
// Caltrans serves a "Temporarily Unavailable" card (white top, navy text) in place of a dead camera's still. The stills are
// CORS-open, so each one is checked on load and a card is skipped: the grid and strip show the nearest cameras that work.
const SLOT = 120e3;
const stamp = (cam) => `${cam.url}?t=${Math.floor(Date.now() / SLOT)}`;
function isCard(img) {
  try {
    const w = 64, h = 52, c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, at = (x, y) => px.subarray((y * w + x) * 4, (y * w + x) * 4 + 3);
    let white = 0, top = 0, navy = 0, mid = 0;
    for (let y = 0; y < 10; y++) for (let x = 0; x < w; x++) { const [r, gg, bb] = at(x, y); top++; if (r > 235 && gg > 235 && bb > 235) white++; }
    for (let y = 14; y < 34; y++) for (let x = 0; x < w; x++) { const [r, , bb] = at(x, y); mid++; if (bb - r > 50 && r < 150) navy++; }
    return white / top > 0.95 && navy / mid > 0.03;
  } catch { return false; }   // no CORS: keep the tile
}
function camTile(cam, o = {}) {
  const img = el("img", { alt: `${cam.route} at ${cam.name}${cam.dir ? `, ${cam.dir.toLowerCase()}bound view` : ""}`, crossorigin: "anonymous", decoding: "async", src: stamp(cam) });
  const b = el("button", { class: `la-cam${o.big ? " big" : ""}`, type: "button", title: `${cam.route} · ${cam.name}${cam.place ? ` (${cam.place})` : ""}. Caltrans still, refreshed about every ${cam.every} min. Click for a larger view.` },
    el("span", { class: "la-cam-img" }, img),
    o.caption === false ? null : el("span", { class: "la-cam-cap" }, el("b", {}, cam.route), el("span", {}, cam.name), cam.km != null ? el("i", {}, `${cam.km < 10 ? cam.km.toFixed(1) : Math.round(cam.km)} km`) : null));
  const mark = (off) => { if (b.classList.contains("off") === off) return; b.classList.toggle("off", off); b.dispatchEvent(new Event("la-cam-state", { bubbles: true })); };
  img.addEventListener("load", () => mark(isCard(img)));
  img.addEventListener("error", () => mark(true));
  b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); camDialog(cam); });
  return b;
}
/** a box of candidate tiles showing only the first `max` that work (cards and errors skipped, re-checked as they load) */
function tileBox(cls, cams, max, style, o) {
  const box = el("div", { class: cls, style }, ...cams.map((c) => camTile(c, o)));
  const fit = () => { let k = 0; for (const t of box.children) { const show = !t.classList.contains("off") && k < max; t.hidden = !show; if (show) k++; } };
  box.addEventListener("la-cam-state", fit); fit();
  return box;
}
let refreshTimer = 0;
function keepFresh() {
  if (refreshTimer) return;
  refreshTimer = setInterval(() => {
    if (document.hidden) return;
    const imgs = document.querySelectorAll(".la-cam img");
    if (!imgs.length) { clearInterval(refreshTimer); refreshTimer = 0; return; }
    for (const i of imgs) { const s = i.getAttribute("src") || "", want = `${s.split("?")[0]}?t=${Math.floor(Date.now() / SLOT)}`; if (s !== want) i.setAttribute("src", want); }
  }, 60e3);
}
function camDialog(cam) {
  document.querySelector(".la-cam-dlg")?.remove();
  const close = () => { dlg.remove(); removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const dlg = el("div", { class: "la-cam-dlg", role: "dialog", "aria-label": `${cam.route} camera at ${cam.name}` },
    el("div", { class: "la-cam-dlg-box" },
      el("div", { class: "la-cam-dlg-h" }, el("b", {}, `${cam.route} · ${cam.name}`), el("button", { type: "button", class: "la-x", title: "Close (Esc)", onclick: close }, "×")),
      el("img", { src: stamp(cam), alt: `${cam.route} at ${cam.name}` }),
      el("p", { class: "note" }, `${cam.place ? `${cam.place} · ` : ""}${cam.dir ? `${cam.dir}bound side · ` : ""}a still Caltrans refreshes about every ${cam.every} min. ${CREDIT}`)));
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  addEventListener("keydown", onKey);
  document.body.append(dlg);
}
/** the nearest `max` working cameras of `cams` in as many columns as fit the box */
export function camGrid(host, cams, max = 12) {
  const W = host.clientWidth || 600, H = host.clientHeight || 320, n = Math.min(max, cams.length), gap = 8;
  let cols = Math.max(1, Math.min(n, Math.floor((W + gap) / 150)));
  for (let k = 2; k <= Math.max(2, Math.floor((W + gap) / 150)); k++) { const w = (W - gap * (k - 1)) / k, r = Math.ceil(n / k); if (r * (w * 0.75 + 40) + gap * (r - 1) <= H) { cols = k; break; } }
  host.replaceChildren(tileBox("la-cams", cams.slice(0, max * 2), max, { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }));
  keepFresh();
}
function camStrip(host, cams) {
  const W = host.clientWidth || 200, H = host.clientHeight || 60, w = Math.max(56, H * 4 / 3), k = Math.max(1, Math.min(cams.length, 6, Math.floor((W + 4) / (w + 4))));
  host.replaceChildren(tileBox("la-camstrip", cams.slice(0, k * 2), k, { gridTemplateColumns: `repeat(${k}, minmax(0, 1fr))` }, { caption: false }));
  keepFresh();
}

function signText(s) { return [...s.lines, ...(s.lines2.length ? ["/", ...s.lines2] : [])].join(" "); }

// ------------------------------------------------------------------ map layers (civic-layers.js STAGES.roads)
const fc = (features) => ({ type: "FeatureCollection", features });
const pt = (ll, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties });
const fTime = d3.timeFormat("%a %-I:%M %p");
const when = (c) => (c.now ? (c.end ? `until ${fTime(new Date(c.end * 1000))}` : "no end time given") : `from ${fTime(new Date(c.start * 1000))}`);
const clTitle = (c) => `${clLabel(c)} · ${isFull(c) ? (isMain(c) ? "Full closure" : `${c.facility || "Ramp"} closed`) : `${c.lanes || "?"} of ${c.of || "?"} lanes closed`}`;
const clIcon = (c) => (!c.now ? "works-minor" : isFull(c) ? "closure-major" : "works-moderate");
export const LAYERS = [
  { id: "ct-closures", when: covers, title: "Lane closures", icon: "car", color: "var(--m-roads, var(--accent))", kind: "icon", images: RS.signImages, iconSize: RS.SIGN_SIZE, optional: true,
    data: (ctx) => { if (!covers(ctx)) return null; const d = ctData(ctx).data; if (!d?.closures) return null;
      return fc(d.closures.filter((c) => km([c.lon, c.lat], ctx.place.ll) <= NEAR).map((c) => pt([c.lon, c.lat], { id: c.id, title: clTitle(c), body: `${c.from}${c.to && c.to !== c.from ? ` to ${c.to}` : ""}${c.work ? ` · ${c.work}` : ""}`, icon: clIcon(c), sev: c.now ? (isFull(c) ? 3 : 2) : 0,
        meta: `${when(c)} · Caltrans`, href: "#getting-around/roads" }))); } },
  { id: "ct-cams", when: covers, title: "Cameras", icon: "camera", color: "var(--ink)", kind: "icon", image: camImage, iconSize: CAM_SIZE, optional: true,
    data: (ctx) => { if (!covers(ctx)) return null; const cams = camData(ctx).data; if (!cams) return null; camById.clear();
      const cell = new Set();   // one button per ~3 km cell (446 cameras within 40 km would hide the map): nearest first
      const near = cams.filter((c) => km(c.ll, ctx.place.ll) <= NEAR).sort((a, b) => km(a.ll, ctx.place.ll) - km(b.ll, ctx.place.ll))
        .filter((c) => { const k = `${Math.round(c.ll[0] / 0.033)},${Math.round(c.ll[1] / 0.027)}`; if (cell.has(k)) return false; cell.add(k); return true; });
      return fc(near.map((c) => { camById.set(c.id, c); return pt(c.ll, { id: c.id, title: `${c.route} · ${c.name}`, body: c.place, meta: "Caltrans still" }); })); },
    select: (f) => { const c = camById.get(String(f.properties.id)); if (!c) return null; const n = el("div", { class: "la-cam-pop" }, camTile(c, { big: true })); keepFresh(); return n; } },
  { id: "ct-signs", when: covers, title: "Message signs", icon: "info", color: "var(--warn)", kind: "circle", optional: true,
    data: (ctx) => { if (!covers(ctx)) return null; const d = ctData(ctx).data; if (!d?.signs) return null; const c = color("var(--warn)");
      return fc(d.signs.filter((x) => x.lines.length && km([x.lon, x.lat], ctx.place.ll) <= NEAR).map((x) => pt([x.lon, x.lat], { id: `cms:${x.id}`, title: `${x.route} ${x.dir ? `${x.dir[0]}B ` : ""}sign · ${x.name}`,
        body: signText(x), meta: "Caltrans message sign, live", color: c, r: 4 }))); } },
];
const camById = new Map();
/** the dotted outline and the opening view for LA's Vehicle Traffic map (STAGES.roads) */
export const coverage = (ctx) => (covers(ctx) ? { feature: circleFeature(ctx.place.ll, NEAR, { id: "cov:roads", title: `Within ${NEAR} km` }), label: `Caltrans closures, cameras and signs · within ${NEAR} km` } : null);
export const view = (ctx) => (covers(ctx) ? { center: ctx.place.ll, zoom: 9.6 } : null);

// ------------------------------------------------------------------ alerts (Right Now) and the rail rating
// Only new full freeway closures within 25 km count: a closure in effect for over 30 days (SR-39's permanent one) is
// listed but never alerted, and lane closures, ramps and connectors stay on the Vehicle Traffic page.
const alertable = (d) => (d?.fresh || []).filter((c) => isFull(c) && isMain(c) && c.km <= CLOSE);
const alertOf = (c) => ({ id: `caltrans:${c.id}:closed`, title: `${clLabel(c)} closed near ${c.from}`, body: `${clTitle(c)}, ${when(c)} (Caltrans).` });
/** Right Now items for collectAlerts(): { items, state } */
export function alertItems(ctx) {
  let d = null; try { d = need(ctx); } catch { /* not ready */ }
  // state for Sources Checked: "…" only while loading; "needs relay update" before the owner redeploys (never stuck loading)
  if (!d || d.err || !d.closures) return { items: [], state: !d ? "…" : d.err || d.ctErr ? "error" : d.via ? "needs relay update" : "…" };
  const items = alertable(d).slice(0, 3).map((c) => { const a = alertOf(c);
    return { sev: 2, title: a.title, where: `${Math.round(c.km)} km away`, since: c.start * 1000, until: c.end ? c.end * 1000 : null, src: "Caltrans", kind: "live",
      level: c.km <= 15 ? (ctx.place.level === "muni" ? "muni" : ctx.place.level) : "region", here: c.km <= 15, scaleName: "Vehicle Traffic", text: a.body, closure: true, km: c.km,
      href: "#getting-around/roads", id: a.id, geo: { type: "Point", coordinates: [c.lon, c.lat] }, zoom: 13 }; });
  return { items, state: "live" };
}
/** the Alert Feed detector (civic-alerts.js): each new full closure once; the first load says how many */
function detect(d) {
  if (!d?.closures) return { summary: null, items: [] };
  const xs = alertable(d);
  return { summary: xs.length ? { id: `caltrans:seed:${xs.length}`, level: "notice", title: `${xs.length} full freeway closure${xs.length === 1 ? "" : "s"} within ${CLOSE} km`, body: "Caltrans lane closures, live.", href: "#getting-around/roads" } : null,
    items: xs.map((c) => ({ ...alertOf(c), level: c.km <= 15 ? "warn" : "notice", href: "#getting-around/roads", geo: { type: "Point", coordinates: [c.lon, c.lat] }, zoom: 13 })) };
}
/** the rail's Getting Around rating for LA, from Caltrans closures alone (no speeds: PeMS needs an account), in the
 *  same steps as DriveBC's outside Greater Victoria: one up for closures in effect within 25 km on a freeway's main
 *  lanes, one more for a full closure of one. Ramp and connector closures don't count. */
const BUSY = ["Quiet", "Light", "Moderate", "Busy", "Heavy"];
export function busy(ctx) {
  let d = null; try { d = need(ctx); } catch { /* not ready */ }
  if (!d || d.err || !d.now) return null;
  const near = d.now.filter((c) => c.km <= CLOSE && isMain(c)), full = near.filter(isFull);
  const lv = (near.length ? 1 : 0) + (full.length ? 1 : 0);
  return { lv, label: BUSY[lv], tip: `${BUSY[lv]}: ${near.length ? `${near.length} freeway lane closure${near.length === 1 ? "" : "s"} within ${CLOSE} km${full.length ? `, ${full.length} full` : ""}` : `no freeway lane closures within ${CLOSE} km`} (Caltrans). Closures only: freeway speeds need a Caltrans PeMS account.` };
}

// ------------------------------------------------------------------ the module parts (withCaltrans)
const n = (xs) => (xs ? `${xs.length}` : "—");
const PARTS = {
  status: (ctx) => { const d = need(ctx);
    if (!d || d.err) return { kind: "live", text: "Live", long: CREDIT };
    if (d.ctErr && d.camErr) return { kind: "live", text: "Feed down", long: `Caltrans didn't answer. ${CREDIT}` };
    return { kind: "live", text: "Live", long: `${d.closures ? `${d.now.length} lane closures in effect within ${NEAR} km (Caltrans LCS through the relay, every 5 min)` : "Lane closures need the relay update (owner redeploy)"}; ${d.cams ? `${d.cams.length} Caltrans cameras` : "cameras loading"}; ${d.signs.length} message signs nearby. ${CREDIT} Freeway speeds aren't shown: Caltrans PeMS needs an account. CHP incidents stay planned: their only current feed (QuickMap) states no terms.` }; },
  source: () => "Caltrans CWWP2 · public domain",
  badge: (d) => (d.now ? `${d.now.length}` : d.camsNear ? `${d.camsNear.length} cams` : "…"),
  tileKpis: (d) => [[d.now ? `${d.now.length}` : "—", d.now ? `lane closures within ${NEAR} km${d.full?.length ? ` · ${d.full.length} full` : ""}` : "closures need the relay update"], [n(d.camsNear), `Caltrans cameras within ${NEAR} km`]],
  kpis: (d) => [["Closures now", d.now ? `${d.now.length}` : "—", d.now ? `within ${NEAR} km · ${d.full.length} full, ${d.now.length - d.full.length} lane` : d.note || "waiting for Caltrans"],
    ["Starting soon", d.soon ? `${d.soon.length}` : "—", "within 6 h"], ["Cameras", n(d.camsNear), `within ${NEAR} km · ${d.cams ? d.cams.length : "…"} in District 7`],
    ["Message signs", `${d.signs.length}`, d.tt.length ? `${d.tt.length} showing travel times` : "nearby, live"], ["Freeway speeds", "Not shown", "Caltrans PeMS needs an account"]],
  mini: (host, d) => d.camsNear?.length ? camStrip(host, d.camsNear) : host.replaceChildren(el("p", { class: "note civ-empty" }, d.cams ? "No Caltrans camera nearby." : "Loading Caltrans cameras…")),
  main: (d) => ({
    title: "Traffic Cameras",
    sub: d.camsNear ? `The nearest working cameras of ${d.camsNear.length} Caltrans cameras within ${NEAR} km (ones showing Caltrans' "unavailable" card are skipped). Stills refresh about every 2 min; click one for a larger view.` : "Loading the Caltrans camera list…",
    draw: (host) => (d.camsNear?.length ? camGrid(host, d.camsNear, 12) : host.replaceChildren(el("p", { class: "note civ-empty" }, d.camErr ? "Couldn't load Caltrans' camera list." : "Loading…"))),
    listTitle: "Lane Closures",
    list: (host) => {
      if (!d.closures) return host.replaceChildren(el("p", { class: "note civ-empty" }, d.ctErr ? "Caltrans didn't answer." : `Lane closures come through the relay's new Caltrans route, which goes live once the owner redeploys it. Cameras and signs are live already.`));
      const xs = [...d.now, ...d.soon].slice(0, 40);
      if (!xs.length) return host.replaceChildren(el("p", { class: "note civ-empty" }, `No Caltrans lane closures within ${NEAR} km now or in the next 6 hours.`));
      RS.signRows(host, xs.map((c) => { const [kind, tone] = clIcon(c).split("-");
        return { kind, tone, label: `${clLabel(c)} · ${c.from}${c.km != null ? ` · ${Math.round(c.km)} km` : ""}`, value: c.now ? (isFull(c) ? "closed" : `${c.lanes || "?"}/${c.of || "?"} lanes`) : `from ${d3.timeFormat("%-I %p")(new Date(c.start * 1000))}`,
          title: `${clTitle(c)}. ${c.from}${c.to ? ` to ${c.to}` : ""}${c.work ? ` · ${c.work}` : ""}. ${when(c)}.` }; }));
    },
  }),
  // one face per distinct message (a campaign shows on dozens of boards at once), travel times first, then nearest
  extra: (d) => d.signs.length ? [{ title: "Freeway Message Signs", sub: `What Caltrans' ${d.signs.length} signs within ${NEAR} km say now${d.tt.length ? ", travel times first" : ""}; the same message on several signs shows once (live, every 5 min).`,
    draw: (h) => {
      const by = new Map();
      for (const s of [...d.tt, ...d.signs.filter((x) => !d.tt.includes(x))]) { if (!s.lines.length) continue; const k = s.lines.join("|"); const g = by.get(k); if (g) g.push(s); else by.set(k, [s]); }
      const xs = [...by.values()].slice(0, 12);
      h.replaceChildren(el("div", { class: "la-signs" }, ...xs.map(([s, ...more]) => el("div", { class: "la-sign", title: [s, ...more].slice(0, 8).map((x) => `${x.route} ${x.dir} · ${x.name} · ${Math.round(x.km)} km`).join("\n") + (more.length > 7 ? `\n… and ${more.length - 7} more` : "") },
        el("div", { class: "la-sign-face" }, ...s.lines.map((l) => el("span", {}, l))),
        el("div", { class: "la-sign-at" }, `${s.route} ${s.dir ? `${s.dir[0]}B` : ""} · ${s.name.toLowerCase()}`, more.length ? el("span", { class: "la-sign-n" }, `+${more.length} more`) : null))))); } }] : [],
};
/** wrap the shared Vehicle Traffic definition: LA places get every part from here, others keep the original */
export function withCaltrans(def) {
  const out = { ...def };
  const ctxFns = ["need", "status", "source"];
  for (const k of ctxFns) { const orig = def[k]; out[k] = (ctx, ...a) => (covers(ctx) ? (k === "need" ? need(ctx) : PARTS[k](ctx)) : orig?.(ctx, ...a)); }
  for (const k of ["badge", "tileKpis", "kpis", "main", "extra"]) { const orig = def[k]; out[k] = (d, ctx, ...a) => (d?.ct ? PARTS[k](d, ctx) : orig?.(d, ctx, ...a)); }
  { const orig = def.mini; out.mini = (host, d, ctx) => (d?.ct ? PARTS.mini(host, d, ctx) : orig(host, d, ctx)); }
  { const orig = def.detect; out.detect = (d, ctx) => (d?.ct ? detect(d, ctx) : orig ? orig(d, ctx) : []); }
  return out;
}
