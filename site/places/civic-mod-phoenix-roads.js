// Open Places: Vehicle Traffic for Arizona places (Phoenix, Tucson) from AZ511, the Arizona DOT's traveller service:
// incidents, closures and roadwork, and the camera list, through the relay (workers/bct-relay/src/az511.js).
//
// AZ511's developer API needs a free key, which is the owner's to request; the relay reads it only from its Worker
// secret AZ511_KEY. Until then the relay answers 503 { needs_key } and this page says so plainly (nothing is invented).
// Before the owner redeploys the relay the route doesn't exist (404) and the page says that instead.
// ADOT's WZDx work-zone feed (az511.com/api/wzdx) needs no key and states no licence or terms ("no licence stated ·
// non-commercial use"; Open Places is non-commercial). It sends no CORS header and is 4 MB statewide, so the relay's
// /az/wzdx.json trims it to the place's box (current zones only, contact names and phone numbers removed) every 5 min.
//
// withAZ511(def) wraps the shared Vehicle Traffic module (civic-modules.js roads) like withCaltrans: Arizona places get
// need/status/source from here, and every data part when need() answers { az: true }.

import { el } from "../src/shared/ui.js";
import { get as cached, km, provinceOf } from "./civic-data.js";
import { relayURL } from "../src/shared/relay.js";
import { plural } from "./civic-format.js";

const NEAR = 40, CLOSE = 25;
const CREDIT = "AZ511, Arizona Department of Transportation";
const WZ_CREDIT = "ADOT WZDx work zones via AZ511 (no licence stated · non-commercial use)";
const IMPACT = { "all-lanes-closed": [0, "all lanes closed"], "some-lanes-closed": [1, "lanes closed"], "all-lanes-open": [2, "lanes open, restrictions"], "alternating-one-way": [1, "alternating one way"] };
const impactOf = (z) => IMPACT[z.impact] || [3, "roadwork"];
export const covers = (ctx) => provinceOf(ctx.place)?.id === "az" && !ctx.place.anywhere;
const fc = (features) => ({ type: "FeatureCollection", features });
const pt = (ll, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties });

const relay = (file) => { const base = relayURL(); if (!base) return Promise.reject(Object.assign(new Error("no relay"), { status: 0 }));
  return fetch(`${base}/az511/${file}`).then(async (r) => { const j = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error(`relay ${r.status}`), { status: r.status, needsKey: !!j?.needs_key }); return j; }); };
const evData = (ctx) => cached(`az511:ev:${Math.floor(Date.now() / 120e3)}`, () => relay("events.json"), ctx);   // a fresh copy every 2 min
const camData = (ctx) => cached("az511:cams", () => relay("cameras.json"), ctx);
/** WZDx work zones in a ~40 km box around the place (rounded to 0.1° so nearby places share the relay's cache) */
const wzData = (ctx) => { const [x, y] = ctx.place.ll, r1 = (v) => Math.round(v * 10) / 10, box = [r1(x - 0.45), r1(y - 0.36), r1(x + 0.45), r1(y + 0.36)].join(",");
  return cached(`az:wzdx:${box}:${Math.floor(Date.now() / 300e3)}`, () => { const base = relayURL(); if (!base) return Promise.reject(Object.assign(new Error("no relay"), { status: 0 }));
    return fetch(`${base}/az/wzdx.json?bbox=${box}`).then((r) => { if (!r.ok) throw Object.assign(new Error(`relay ${r.status}`), { status: r.status }); return r.json(); }); }, ctx); };

/** { az, p, ev, closed, cams, needsKey, relayOld, wz, wzClosed, wzOld, at } for an Arizona place, null while loading */
export function need(ctx) {
  const e = evData(ctx), c = camData(ctx), w = wzData(ctx), ll = ctx.place.ll;
  if ((!e.data && !e.err) || (!w.data && !w.err)) return null;
  const now = Date.now();
  const wz = w.data ? w.data.zones.map((z) => ({ ...z, km: Math.min(...z.pts.map((q) => km(q, ll))), lon: z.pts[1][0], lat: z.pts[1][1], rank: impactOf(z)[0], soon: z.start && Date.parse(z.start) > now }))
    .filter((z) => z.km <= NEAR).sort((a, b) => a.rank - b.rank || a.km - b.km) : null;
  const err = e.err || c.err, needsKey = !!(e.err?.needsKey || e.err?.status === 503), relayOld = e.err?.status === 404;
  const ev = e.data ? e.data.events.map((x) => ({ ...x, km: km([x.lon, x.lat], ll) })).filter((x) => x.km <= NEAR).sort((a, b) => b.closed - a.closed || a.km - b.km) : null;
  const cams = c.data ? c.data.cameras.map((x) => ({ ...x, km: km([x.lon, x.lat], ll) })).filter((x) => x.km <= NEAR).sort((a, b) => a.km - b.km) : null;
  return { az: true, p: ctx.place, ev, closed: ev?.filter((x) => x.closed) || null, cams, needsKey, relayOld, err: !ev && !needsKey && !relayOld ? err : null, at: e.at,
    wz, wzClosed: wz?.filter((z) => z.impact === "all-lanes-closed" && !z.soon) || null, wzOld: w.err?.status === 404, wzUpdated: w.data?.updated || null };
}
const wzWhy = (d) => (d.wz ? "" : d.wzOld ? "ADOT's work zones come through the relay's new route, live once the owner redeploys the relay." : "ADOT's work-zone feed isn't answering.");
const wzLabel = (z) => `${z.road || "Road"}${z.dir && !/both|unknown/i.test(z.dir) ? ` ${z.dir}` : ""}`;
const wzWhat = (z) => `${impactOf(z)[1]}${z.soon ? `, from ${new Date(z.start).toLocaleDateString([], { month: "short", day: "numeric", timeZone: "America/Phoenix" })}` : ""}`;
const why = (d) => (d.needsKey ? "AZ511 events and cameras light up once the owner adds a free AZ511 developer key to the relay (Worker secret AZ511_KEY)."
  : d.relayOld ? "AZ511 comes through the relay's new route, which goes live once the owner redeploys the relay (and adds the AZ511 key)."
  : "AZ511 isn't answering.");
const evLabel = (x) => `${x.road || "Road"}${x.dir && !/both|all/i.test(x.dir) ? ` ${x.dir}` : ""}`;
const evWhat = (x) => (x.closed ? "closed" : (x.sub || x.type || "event").toLowerCase());

const PARTS = {
  status: (ctx) => { const d = need(ctx);
    if (!d) return { kind: "live", text: "…", long: CREDIT };
    if (!d.ev && !d.wz) return { kind: "planned", text: d.needsKey && !d.wzOld ? "Needs key" : d.relayOld || d.wzOld ? "Not live yet" : "Feed down", long: `${why(d)} ${wzWhy(d)}` };
    return { kind: "live", text: "Live", long: `${d.wz ? `${WZ_CREDIT}: ${d.wz.length} current work zones within ${NEAR} km, through the relay every 5 min. ` : wzWhy(d)}${d.ev ? `${CREDIT}: ${plural(d.ev.length, "event")} within ${NEAR} km, every 2 min${d.cams ? `; ${plural(d.cams.length, "camera")}` : ""}.` : why(d)}` }; },
  source: (ctx) => { const d = need(ctx); return d?.ev ? "AZ511 (ADOT) · live" : d?.wz ? "ADOT WZDx work zones · live" : "AZ511 (ADOT) · needs key"; },
  badge: (d) => (d.ev ? `${d.ev.length}` : d.wz ? `${d.wz.length}` : "—"),
  tileKpis: (d) => d.ev ? [[`${d.ev.length}`, `AZ511 events within ${NEAR} km${d.closed.length ? ` · ${plural(d.closed.length, "closure")}` : ""}`], [d.cams ? `${d.cams.length}` : "—", "ADOT cameras nearby"]]
    : d.wz ? [[`${d.wz.length}`, `work zones within ${NEAR} km${d.wzClosed.length ? ` · ${d.wzClosed.length} fully closed` : ""}`], ["—", d.needsKey ? "incidents + cameras need the AZ511 key" : "incidents + cameras: not live yet"]]
    : [["—", d.needsKey ? "AZ511 needs the owner's key" : "AZ511 not live yet"], ["—", "cameras: same"]],
  kpis: (d) => [...(d.ev ? [["Events nearby", `${d.ev.length}`, `within ${NEAR} km · AZ511, live`], ["Closures", `${d.closed.length}`, "full closures"], ["Cameras", d.cams ? `${d.cams.length}` : "—", `within ${NEAR} km`]]
      : [["Incidents + cameras", d.needsKey ? "Needs key" : "Not live yet", "AZ511 (ADOT)"]]),
    d.wz ? ["Work zones", `${d.wz.length}`, `within ${NEAR} km · ${d.wz.filter((z) => z.rank <= 1).length} with lanes closed · ADOT WZDx`] : ["Work zones", d.wzOld ? "Not live yet" : "—", "ADOT WZDx"]],
  mini: (host, d) => host.replaceChildren(el("p", { class: "note civ-empty" }, d.ev ? (d.ev.length ? `${d.ev.length} AZ511 events within ${NEAR} km${d.closed.length ? `, ${d.closed.length} closed` : ""}.` : `No AZ511 events within ${NEAR} km.`)
    : d.wz ? `${d.wz.length} work zones within ${NEAR} km, ${d.wz.filter((z) => z.rank <= 1).length} with lanes closed (ADOT WZDx).` : `${why(d)} ${wzWhy(d)}`)),
  main: (d) => ({
    title: d.ev ? "Road Events" : "Work Zones",
    sub: d.ev ? `AZ511 incidents, closures and roadwork within ${NEAR} km of ${d.p.name}, closures first (live, every 2 min).`
      : d.wz ? `ADOT and city work zones within ${NEAR} km of ${d.p.name}, lane closures first (WZDx, live every 5 min). ${why(d)}` : `${why(d)} ${wzWhy(d)}`,
    draw: (host) => {
      if (!d.ev && d.wz) return host.replaceChildren(d.wz.length ? el("ul", { class: "civ-list" }, ...d.wz.slice(0, 8).map((z) => el("li", { title: z.text || "" }, el("b", {}, wzLabel(z)), ` · ${wzWhat(z)} · ${Math.round(z.km)} km${z.text ? ` · ${z.text.length > 70 ? `${z.text.slice(0, 70)}…` : z.text}` : ""}`)),
          d.wz.length > 8 ? el("li", { class: "note" }, `+${d.wz.length - 8} more on the map`) : null)
        : el("p", { class: "note civ-empty" }, `No current work zones within ${NEAR} km.`));
      if (!d.ev) return host.replaceChildren(el("p", { class: "note civ-empty" }, `No road events or cameras are shown for ${d.p.name} yet. ${why(d)} ${wzWhy(d)} Nothing here is invented.`));
      if (!d.ev.length) return host.replaceChildren(el("p", { class: "note civ-empty" }, `No AZ511 events within ${NEAR} km.`));
      host.replaceChildren(el("ul", { class: "civ-list" }, ...d.ev.slice(0, 30).map((x) => el("li", { title: x.text || "" }, el("b", {}, evLabel(x)), ` · ${evWhat(x)} · ${Math.round(x.km)} km${x.text ? ` · ${x.text.slice(0, 120)}` : ""}`))));
    },
    listTitle: d.ev ? "Cameras" : "Lane Closures",
    list: (host) => d.ev ? host.replaceChildren(el("p", { class: "note civ-empty" }, d.cams ? `${d.cams.length} ADOT cameras within ${NEAR} km: click one on the map for its picture.` : "Loading the camera list…"))
      : host.replaceChildren(el("p", { class: "note civ-empty" }, d.wz ? `${d.wzClosed.length} work zone${d.wzClosed.length === 1 ? "" : "s"} with all lanes closed and ${d.wz.filter((z) => z.rank === 1).length} with some lanes closed within ${NEAR} km. Cameras and incidents need the AZ511 key. ${WZ_CREDIT}.` : "None shown until a road feed answers.")),
  }),
  extra: () => [],
};
/** the Alert Feed detector: each new full closure within CLOSE km once */
function detect(d) {
  if (!d?.ev) return (d?.wzClosed || []).filter((z) => z.km <= 15).map((z) => ({ id: `wzdx:${z.id}`, level: "notice", title: `${wzLabel(z)}: all lanes closed`, body: `${z.text || ""} (ADOT WZDx)`.trim().slice(0, 220), href: "#getting-around/roads", geo: { type: "Point", coordinates: [z.lon, z.lat] }, zoom: 13 }));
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
  const wzChecked = ["ADOT work zones", !d ? "…" : d.wz ? "live" : d.wzOld ? "needs relay update" : "error"];
  if (!d?.ev) return { items: (d?.wzClosed || []).filter((z) => z.km <= 15).slice(0, 3).map((z) => ({ sev: 1, title: `${wzLabel(z)}: all lanes closed`, where: `${Math.round(z.km)} km away`, since: z.start, until: z.end, src: "ADOT WZDx", kind: "live",
      level: "region", here: false, scaleName: "Vehicle Traffic", text: z.text || "", closure: true, km: z.km, href: "#getting-around/roads", id: `wzdx:${z.id}`, geo: { type: "Point", coordinates: [z.lon, z.lat] }, zoom: 13 })),
    checked: [["AZ511 road events", !d ? "…" : d.needsKey ? "needs key" : d.relayOld ? "needs relay update" : "error"], wzChecked] };
  const lvl = ctx.place.level === "muni" ? "muni" : ctx.place.level;
  return { checked: [["AZ511 road events", "live"], wzChecked], items: d.closed.filter((x) => x.km <= CLOSE).slice(0, 3).map((x) => ({ sev: 2, title: `${evLabel(x)} closed`, where: `${Math.round(x.km)} km away`,
    since: x.start, until: x.end, src: "AZ511", kind: "live", level: x.km <= 15 ? lvl : "region", here: x.km <= 15, scaleName: "Vehicle Traffic", text: x.text || "", closure: true, km: x.km,
    href: "#getting-around/roads", id: `az511:${x.id}:closed`, geo: { type: "Point", coordinates: [x.lon, x.lat] }, zoom: 13 })) };
}

/** map layers for STAGES.roads: AZ511 events (closures red) and cameras (click for the still) */
export const LAYERS = [
  { id: "az-wz", when: covers, title: "Work zones (ADOT WZDx)", icon: "signpost", color: "var(--warn)", kind: "circle", optional: true,
    data: (ctx) => { if (!covers(ctx)) return null; const d = need(ctx); if (!d?.wz) return null;
      return fc(d.wz.map((z) => pt([z.lon, z.lat], { id: `wz${z.id}`, title: `${wzLabel(z)}: ${wzWhat(z)}`, body: z.text || "", r: z.rank === 0 ? 6.5 : z.rank === 1 ? 5 : 3.5,
        color: z.rank === 0 ? "var(--bad)" : z.rank === 1 ? "var(--warn)" : "color-mix(in srgb, var(--warn) 45%, var(--muted))", meta: `${z.km.toFixed(1)} km · ${WZ_CREDIT}`, href: "#getting-around/roads" }))); } },
  { id: "az-events", when: covers, title: "AZ511 events", icon: "car", color: "var(--m-roads, var(--accent))", kind: "circle", optional: true,
    data: (ctx) => { if (!covers(ctx)) return null; const d = need(ctx); if (!d?.ev) return null;
      return fc(d.ev.map((x) => pt([x.lon, x.lat], { id: x.id, title: `${evLabel(x)}: ${evWhat(x)}`, body: x.text || "", r: x.closed ? 7 : 5, color: x.closed ? "var(--bad)" : "var(--warn)", meta: "AZ511 · live", href: "#getting-around/roads" }))); } },
  { id: "az-cams", when: covers, title: "ADOT cameras", icon: "camera", color: "var(--ink)", kind: "circle", optional: true,
    data: (ctx) => { if (!covers(ctx)) return null; const d = need(ctx); if (!d?.cams) return null; camById.clear();
      return fc(d.cams.map((c) => { camById.set(c.id, c); return pt([c.lon, c.lat], { id: c.id, title: c.name || c.road || "Camera", body: c.road || "", r: 4, meta: "ADOT camera (AZ511)" }); })); },
    select: (f) => { const c = camById.get(String(f.properties.id)); return c ? el("div", {}, el("img", { src: c.url, alt: `ADOT camera: ${c.name || c.road || ""}`, style: "width:100%;border-radius:var(--r-md)" }), el("p", { class: "note" }, `${c.name || ""} · ${CREDIT}`)) : null; } },
];
const camById = new Map();
