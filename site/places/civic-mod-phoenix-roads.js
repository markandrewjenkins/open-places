// Open Places: Vehicle Traffic for Arizona places (Phoenix, Tucson) from AZ511, the Arizona DOT's traveller service:
// incidents, closures and roadwork, and the camera list, through the relay (workers/bct-relay/src/az511.js).
//
// AZ511's developer API needs a free key, which is the owner's to request; the relay reads it only from its Worker
// secret AZ511_KEY. Until then the relay answers 503 { needs_key } and this page says so plainly (nothing is invented).
// Before the owner redeploys the relay the route doesn't exist (404) and the page says that instead.
// ADOT's WZDx work-zone feed needs no key, but it publishes no licence or terms, so it stays planned (docs/metro-phoenix.md).
//
// withAZ511(def) wraps the shared Vehicle Traffic module (civic-modules.js roads) like withCaltrans: Arizona places get
// need/status/source from here, and every data part when need() answers { az: true }.

import { el } from "../src/shared/ui.js";
import { get as cached, km, provinceOf } from "./civic-data.js";
import { relayURL } from "../src/shared/relay.js";

const NEAR = 40, CLOSE = 25;
const CREDIT = "AZ511, Arizona Department of Transportation";
const WZDX = "ADOT's WZDx work-zone feed needs no key but publishes no licence, so it stays planned.";
export const covers = (ctx) => provinceOf(ctx.place)?.id === "az" && !ctx.place.anywhere;
const fc = (features) => ({ type: "FeatureCollection", features });
const pt = (ll, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties });

const relay = (file) => { const base = relayURL(); if (!base) return Promise.reject(Object.assign(new Error("no relay"), { status: 0 }));
  return fetch(`${base}/az511/${file}`).then(async (r) => { const j = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error(`relay ${r.status}`), { status: r.status, needsKey: !!j?.needs_key }); return j; }); };
const evData = (ctx) => cached(`az511:ev:${Math.floor(Date.now() / 120e3)}`, () => relay("events.json"), ctx);   // a fresh copy every 2 min
const camData = (ctx) => cached("az511:cams", () => relay("cameras.json"), ctx);

/** { az, p, ev, closed, cams, needsKey, relayOld, at } for an Arizona place, null while loading */
export function need(ctx) {
  const e = evData(ctx), c = camData(ctx), ll = ctx.place.ll;
  if (!e.data && !e.err) return null;
  const err = e.err || c.err, needsKey = !!(e.err?.needsKey || e.err?.status === 503), relayOld = e.err?.status === 404;
  const ev = e.data ? e.data.events.map((x) => ({ ...x, km: km([x.lon, x.lat], ll) })).filter((x) => x.km <= NEAR).sort((a, b) => b.closed - a.closed || a.km - b.km) : null;
  const cams = c.data ? c.data.cameras.map((x) => ({ ...x, km: km([x.lon, x.lat], ll) })).filter((x) => x.km <= NEAR).sort((a, b) => a.km - b.km) : null;
  return { az: true, p: ctx.place, ev, closed: ev?.filter((x) => x.closed) || null, cams, needsKey, relayOld, err: !ev && !needsKey && !relayOld ? err : null, at: e.at };
}
const why = (d) => (d.needsKey ? "AZ511 events and cameras light up once the owner adds a free AZ511 developer key to the relay (Worker secret AZ511_KEY)."
  : d.relayOld ? "AZ511 comes through the relay's new route, which goes live once the owner redeploys the relay (and adds the AZ511 key)."
  : "AZ511 didn't answer.");
const evLabel = (x) => `${x.road || "Road"}${x.dir && !/both|all/i.test(x.dir) ? ` ${x.dir}` : ""}`;
const evWhat = (x) => (x.closed ? "closed" : (x.sub || x.type || "event").toLowerCase());

const PARTS = {
  status: (ctx) => { const d = need(ctx);
    if (!d) return { kind: "live", text: "…", long: CREDIT };
    if (!d.ev) return { kind: "planned", text: d.needsKey ? "Needs key" : d.relayOld ? "Relay update" : "Feed down", long: `${why(d)} ${WZDX}` };
    return { kind: "live", text: "Live", long: `${CREDIT}: ${d.ev.length} events within ${NEAR} km, through the relay every 2 min${d.cams ? `; ${d.cams.length} cameras` : ""}. ${WZDX}` }; },
  source: (ctx) => { const d = need(ctx); return d?.ev ? "AZ511 (ADOT) · live" : "AZ511 (ADOT) · needs key"; },
  badge: (d) => (d.ev ? `${d.ev.length}` : "—"),
  tileKpis: (d) => d.ev ? [[`${d.ev.length}`, `AZ511 events within ${NEAR} km${d.closed.length ? ` · ${d.closed.length} closures` : ""}`], [d.cams ? `${d.cams.length}` : "—", "ADOT cameras nearby"]]
    : [["—", d.needsKey ? "AZ511 needs the owner's key" : "AZ511 needs the relay update"], ["—", "cameras: same"]],
  kpis: (d) => d.ev ? [["Events nearby", `${d.ev.length}`, `within ${NEAR} km · AZ511, live`], ["Closures", `${d.closed.length}`, "full closures"], ["Cameras", d.cams ? `${d.cams.length}` : "—", `within ${NEAR} km`], ["Work zones (WZDx)", "Planned", "no licence published"]]
    : [["Road feed", d.needsKey ? "Needs key" : "Relay update", "AZ511 (ADOT)"], ["Work zones (WZDx)", "Planned", "no licence published"]],
  mini: (host, d) => host.replaceChildren(el("p", { class: "note civ-empty" }, d.ev ? (d.ev.length ? `${d.ev.length} AZ511 events within ${NEAR} km${d.closed.length ? `, ${d.closed.length} closed` : ""}.` : `No AZ511 events within ${NEAR} km.`) : why(d))),
  main: (d) => ({
    title: "Road Events",
    sub: d.ev ? `AZ511 incidents, closures and roadwork within ${NEAR} km of ${d.p.name}, closures first (live, every 2 min).` : `${why(d)} ${WZDX}`,
    draw: (host) => {
      if (!d.ev) return host.replaceChildren(el("p", { class: "note civ-empty" }, `No road events or cameras are shown for ${d.p.name} yet. ${why(d)} Nothing here is invented.`));
      if (!d.ev.length) return host.replaceChildren(el("p", { class: "note civ-empty" }, `No AZ511 events within ${NEAR} km.`));
      host.replaceChildren(el("ul", { class: "civ-list" }, ...d.ev.slice(0, 30).map((x) => el("li", { title: x.text || "" }, el("b", {}, evLabel(x)), ` · ${evWhat(x)} · ${Math.round(x.km)} km${x.text ? ` · ${x.text.slice(0, 120)}` : ""}`))));
    },
    listTitle: "Cameras",
    list: (host) => host.replaceChildren(el("p", { class: "note civ-empty" }, d.cams ? `${d.cams.length} ADOT cameras within ${NEAR} km: click one on the map for its picture.` : d.ev ? "Loading the camera list…" : "None shown until AZ511 is wired.")),
  }),
  extra: () => [],
};
/** the Alert Feed detector: each new full closure within CLOSE km once */
function detect(d) {
  if (!d?.ev) return [];
  return d.closed.filter((x) => x.km <= CLOSE).map((x) => ({ id: `az511:${x.id}:closed`, level: x.km <= 15 ? "warn" : "notice", title: `${evLabel(x)} closed`, body: `${x.text || ""} (AZ511)`.trim().slice(0, 220), href: "#getting-around/roads", geo: { type: "Point", coordinates: [x.lon, x.lat] }, zoom: 13 }));
}
export function withAZ511(def) {
  const out = { ...def };
  for (const k of ["need", "status", "source"]) { const orig = def[k]; out[k] = (ctx, ...a) => (covers(ctx) ? (k === "need" ? need(ctx) : PARTS[k](ctx)) : orig?.(ctx, ...a)); }
  for (const k of ["badge", "tileKpis", "kpis", "main", "extra"]) { const orig = def[k]; out[k] = (d, ctx, ...a) => (d?.az ? PARTS[k](d, ctx) : orig?.(d, ctx, ...a)); }
  { const orig = def.mini; out.mini = (host, d, ...a) => (d?.az ? PARTS.mini(host, d) : orig(host, d, ...a)); }
  { const orig = def.detect; out.detect = (d, ctx) => (d?.az ? detect(d) : orig ? orig(d, ctx) : []); }
  return out;
}

/** Right Now: full closures within CLOSE km → { items, checked } for Arizona places, null elsewhere */
export function roadAlerts(ctx) {
  if (!covers(ctx)) return null;
  const d = need(ctx);
  if (!d?.ev) return { items: [], checked: [["AZ511 road events", !d ? "…" : d.needsKey ? "needs key" : d.relayOld ? "needs relay update" : "error"]] };
  const lvl = ctx.place.level === "muni" ? "muni" : ctx.place.level;
  return { checked: [["AZ511 road events", "live"]], items: d.closed.filter((x) => x.km <= CLOSE).slice(0, 3).map((x) => ({ sev: 2, title: `${evLabel(x)} closed`, where: `${Math.round(x.km)} km away`,
    since: x.start, until: x.end, src: "AZ511", kind: "live", level: x.km <= 15 ? lvl : "region", here: x.km <= 15, scaleName: "Vehicle Traffic", text: x.text || "", closure: true, km: x.km,
    href: "#getting-around/roads", id: `az511:${x.id}:closed`, geo: { type: "Point", coordinates: [x.lon, x.lat] }, zoom: 13 })) };
}

/** map layers for STAGES.roads: AZ511 events (closures red) and cameras (click for the still) */
export const LAYERS = [
  { id: "az-events", when: covers, title: "AZ511 events", icon: "car", color: "var(--m-roads, var(--accent))", kind: "circle", optional: true,
    data: (ctx) => { if (!covers(ctx)) return null; const d = need(ctx); if (!d?.ev) return null;
      return fc(d.ev.map((x) => pt([x.lon, x.lat], { id: x.id, title: `${evLabel(x)}: ${evWhat(x)}`, body: x.text || "", r: x.closed ? 7 : 5, color: x.closed ? "var(--bad)" : "var(--warn)", meta: "AZ511 · live", href: "#getting-around/roads" }))); } },
  { id: "az-cams", when: covers, title: "ADOT cameras", icon: "camera", color: "var(--ink)", kind: "circle", optional: true,
    data: (ctx) => { if (!covers(ctx)) return null; const d = need(ctx); if (!d?.cams) return null; camById.clear();
      return fc(d.cams.map((c) => { camById.set(c.id, c); return pt([c.lon, c.lat], { id: c.id, title: c.name || c.road || "Camera", body: c.road || "", r: 4, meta: "ADOT camera (AZ511)" }); })); },
    select: (f) => { const c = camById.get(String(f.properties.id)); return c ? el("div", {}, el("img", { src: c.url, alt: `ADOT camera: ${c.name || c.road || ""}`, style: "width:100%;border-radius:6px" }), el("p", { class: "note" }, `${c.name || ""} · ${CREDIT}`)) : null; } },
];
const camById = new Map();
