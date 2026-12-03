// Open Places · Los Angeles: Metro Bike Share, live (Getting Around · Bike Share, place `la`).
//
// Metro Bike Share (run for LA Metro on the BCycle platform) publishes GBFS 1.1 at gbfs.bcycle.com/bcycle_lametro:
// station_information (names, addresses; read once an hour, kept in localStorage) and station_status (bikes and docks free,
// by type; every 60 s, only while the page is open: polling stops 3 min after the page last asked). CORS-open, no key.
// Terms: Metro Bike's data page (bikeshare.metro.net/about/data) offers the live station feed (GeoJSON, GBFS) to the public
// alongside its trip data, which it invites anyone to reuse; it states no formal licence. Published under the owner's rule
// for unlicensed sources (2026-11-29): credited "no licence stated · non-commercial use". No Metro or BCycle marks.
// Bikes: "classic" pedal bikes, "electric" e-bikes ("smart" is a retired type, counted with classic).
//
// Scooters and dockless e-bikes (2026-11-29): Veo's public GBFS 2.2 for Los Angeles (`veo-xla`, cluster-prod.veoride.com,
// CORS `*`, no key; ~1,800 vehicles, Westside to downtown). It states no licence: credited the same way. free_bike_status
// is ~600 kB (~75 kB compressed), so it is read every 2 min, only while Bike Share is open. Vehicle ids and rental links are
// dropped. Bird and Spin (mds.bird.co) also publish LA feeds, but their system_information names a "GBFS Data License
// Agreement" whose URL is dead (404), so they stay out until the owner can read it. LADOT's MDS needs an agreement.
// Exports: laBikeDef(h) (the module definition, built with civic-modules.js mod()), LA_BIKE_CREDIT.
import { el } from "../src/shared/ui.js";
import { chainOf, km } from "./civic-data.js";
import { float } from "./civic-float.js";
import { color } from "./civic-stage.js";
import "./civic-mod-la.css";

const GBFS = "https://gbfs.bcycle.com/bcycle_lametro";
export const LA_BIKE_CREDIT = "Metro Bike Share (LA Metro) GBFS · no licence stated · non-commercial use. Not endorsed by Metro.";
export const VEO_CREDIT = "Veo GBFS (Los Angeles) · no licence stated · non-commercial use. Not endorsed by Veo.";
const VEO = "https://cluster-prod.veoride.com/api/shares/name/xla/gbfs";
const INFO_TTL = 3600e3, STATUS_MS = 60e3, VEO_MS = 120e3, IDLE_MS = 3 * 60e3, NEAR = 1.5;
const inLA = (ctx) => !!ctx?.place && chainOf(ctx.place).some((n) => n.id === "la");
const st = { info: null, infoAt: 0, status: null, statusAt: 0, asOf: 0, err: null, busy: false, timer: null, asked: 0, ctx: null };
// Veo: { types: Map(id → { form, power }), list: [{ ll, kind, range }], at, asOf, err, busy }
const veo = { types: null, list: null, at: 0, asOf: 0, err: null, busy: false };
const veoKind = (t) => (!t ? "other" : t.form === "scooter" ? "scooter" : t.power === "human" ? "bike" : "ebike");
async function loadVeo() {
  if (veo.busy) return;
  veo.busy = true;
  try {
    if (!veo.types) {
      const r = await fetch(`${VEO}/vehicle_types`); if (!r.ok) throw new Error(`Veo vehicle_types: ${r.status}`);
      veo.types = new Map((await r.json()).data.vehicle_types.map((t) => [String(t.vehicle_type_id), { form: t.form_factor, power: t.propulsion_type }]));
    }
    const r = await fetch(`${VEO}/free_bike_status`, { cache: "no-store" }); if (!r.ok) throw new Error(`Veo free_bike_status: ${r.status}`);
    const j = await r.json();
    veo.list = (j.data?.bikes || []).filter((b) => !b.is_disabled && !b.is_reserved && Number.isFinite(b.lat) && Number.isFinite(b.lon))
      .map((b) => ({ ll: [Math.round(b.lon * 1e4) / 1e4, Math.round(b.lat * 1e4) / 1e4], kind: veoKind(veo.types.get(String(b.vehicle_type_id))), range: b.current_range_meters ?? null }));
    veo.asOf = (j.last_updated || 0) * 1000; veo.at = Date.now(); veo.err = null;
  } catch (e) { veo.err = e; console.warn("[open-places] Veo:", e?.message || e); }
  finally { veo.busy = false; st.ctx?.refresh?.(); }
}

async function getJSON(name) {
  const r = await fetch(`${GBFS}/${name}.json`, { cache: "no-store" });
  if (!r.ok) throw new Error(`Metro Bike GBFS ${name}: ${r.status}`);
  return r.json();
}
async function load() {
  if (st.busy) return;
  st.busy = true;
  try {
    if (!st.info) { try { const c = JSON.parse(localStorage.getItem("op-la:bike-info") || "null"); if (c && Date.now() - c.at < INFO_TTL) { st.info = c.info; st.infoAt = c.at; } } catch { /* storage off */ } }
    if (!st.info || Date.now() - st.infoAt >= INFO_TTL) {
      const si = await getJSON("station_information");
      st.info = si.data.stations.map((s) => ({ id: s.station_id, name: String(s.name || "").trim(), addr: String(s.address || "").trim(), ll: [Math.round(s.lon * 1e5) / 1e5, Math.round(s.lat * 1e5) / 1e5] }));
      st.infoAt = Date.now();
      try { localStorage.setItem("op-la:bike-info", JSON.stringify({ at: st.infoAt, info: st.info })); } catch { /* full */ }
    }
    const ss = await getJSON("station_status");
    st.status = new Map(ss.data.stations.map((s) => [s.station_id, s]));
    st.asOf = (ss.last_updated || 0) * 1000; st.statusAt = Date.now(); st.err = null;
  } catch (e) { st.err = e; console.warn("[open-places] Metro Bike:", e?.message || e); }
  finally { st.busy = false; st.ctx?.refresh?.(); }
}
function touch(ctx) {
  if (ctx?.refresh) st.ctx = ctx;
  st.asked = Date.now();
  if (!st.status && !st.busy && !st.err) load();
  if (!veo.list && !veo.busy && !veo.err) loadVeo();
  if (!st.timer) st.timer = setInterval(() => {
    if (Date.now() - st.asked > IDLE_MS) { clearInterval(st.timer); st.timer = null; return; }   // the page moved on
    if (!document.hidden && Date.now() - st.statusAt >= STATUS_MS - 2000) load();
    if (!document.hidden && Date.now() - veo.at >= VEO_MS - 2000) loadVeo();
  }, 15e3);
}

/** the live system for an LA place: { p, stations: [{ id, name, addr, ll, km, bikes, ebikes, docks, open }], bikes, ebikes, docks, empty, full, closed, asOf, near } */
function need(ctx) {
  if (!inLA(ctx)) return null;
  touch(ctx);
  if (!st.info || !st.status) return st.err ? { err: st.err } : null;
  const stations = st.info.map((s) => {
    const x = st.status.get(s.id); if (!x) return null;
    return { ...s, km: km(s.ll, ctx.place.ll), bikes: x.num_bikes_available ?? 0, ebikes: x.num_bikes_available_types?.electric ?? 0, docks: x.num_docks_available ?? 0, open: !!(x.is_installed && x.is_renting) };
  }).filter(Boolean);
  const open = stations.filter((s) => s.open), sum = (k) => open.reduce((a, s) => a + s[k], 0);
  const vk = (k) => (veo.list ? veo.list.filter((v) => v.kind === k).length : null);
  return { veo: veo.list ? { n: veo.list.length, scooters: vk("scooter"), ebikes: vk("ebike"), bikes: vk("bike"), asOf: veo.asOf } : veo.err ? { err: veo.err } : null,
    p: ctx.place, stations, bikes: sum("bikes"), ebikes: sum("ebikes"), docks: sum("docks"), empty: open.filter((s) => s.bikes === 0).length, full: open.filter((s) => s.docks === 0).length,
    closed: stations.length - open.length, asOf: st.asOf, stale: Date.now() - st.statusAt > 5 * 60e3, near: open.filter((s) => s.km <= NEAR).sort((a, b) => a.km - b.km) };
}

const fc = (features) => ({ type: "FeatureCollection", features });
const hhmm = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }).replace(/\s?([AP])M/, (m, a) => ` ${a.toLowerCase()}m`);
const tone = (s) => (!s.open ? "var(--muted)" : s.bikes === 0 ? "var(--bad)" : s.docks === 0 ? "var(--warn)" : "var(--m-bike, var(--good))");
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const STATIONS = { id: "la-bike", title: "Metro Bike stations", icon: "bike", color: "var(--m-bike, var(--good))", kind: "circle",
  data: (ctx) => { const d = need(ctx); if (!d?.stations) return null;
    return fc(d.stations.map((s) => ({ type: "Feature", geometry: { type: "Point", coordinates: s.ll },
      properties: { id: s.id, title: `Metro Bike · ${s.name}`, color: color(tone(s)), r: 3.2 + Math.min(4, Math.sqrt(s.bikes + 1)), op: s.open ? 0.92 : 0.45,
        body: s.open ? `${plural(s.bikes, "bike")} free (${plural(s.ebikes, "e-bike")}) · ${plural(s.docks, "empty dock")}` : "Not renting now.",
        meta: `${s.addr ? `${s.addr} · ` : ""}as of ${hhmm(d.asOf)} · ${LA_BIKE_CREDIT}` } }))); } };

const VEO_TONE = { scooter: "var(--m-roads)", ebike: "var(--m-transit)", bike: "var(--muted)", other: "var(--muted)" };
const VEO_NAME = { scooter: "Veo scooter", ebike: "Veo e-bike", bike: "Veo bike", other: "Veo vehicle" };
const VEHICLES = { id: "la-veo", title: "Veo scooters and e-bikes", icon: "bike", color: "var(--m-roads, var(--accent))", kind: "circle", optional: true,
  data: (ctx) => { if (!inLA(ctx) || !veo.list) return null; const cs = {};
    return fc(veo.list.map((v, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: v.ll },
      properties: { id: `veo${i}`, title: VEO_NAME[v.kind], color: cs[v.kind] ??= color(VEO_TONE[v.kind]), r: 2.2, op: 0.7,
        body: v.range != null ? `about ${Math.round(v.range / 1000)} km of charge left` : "free to ride", meta: `as of ${hhmm(veo.asOf)} · ${VEO_CREDIT}` } }))); } };

const foot = (text) => el("div", { class: "civ-fp-foot" }, el("span", { title: text }, text));
/** the Bike Share panel: bikes, e-bikes and docks free now, empty and full stations, the nearest stations */
function panel(ctx) {
  const d = need(ctx), body = el("div", { class: "civ-fp-body la-bk" });
  if (!d?.stations) body.append(el("p", { class: "note civ-empty" }, d?.err ? "Metro Bike's feed isn't answering; trying again in a minute." : "Loading Metro Bike Share…"), foot(LA_BIKE_CREDIT));
  else {
    const n = d.stations.length - d.closed, bar = (v, of, c) => el("div", { class: "la-bk-bar", style: `--bk-c:${c}` }, el("i", { style: `width:${of ? Math.round((100 * v) / of) : 0}%` }));
    body.append(
      el("div", { class: "la-bk-counts" }, el("span", {}, el("b", {}, `${d.bikes}`), " bikes free"), el("span", {}, el("b", {}, `${d.ebikes}`), " e-bikes"), el("span", {}, el("b", {}, `${d.docks}`), " empty docks")),
      el("div", { class: "la-bk-meter" },
        el("span", {}, "Stations with no bike"), el("b", {}, `${d.empty} of ${n}`), bar(d.empty, n, "var(--bad)"),
        el("span", {}, "Stations with no free dock"), el("b", {}, `${d.full} of ${n}`), bar(d.full, n, "var(--warn)")),
      d.near.length ? el("div", { class: "la-bk-near" }, el("small", {}, `Nearest to ${d.p.short || d.p.name}`),
        ...d.near.slice(0, 5).map((s) => el("div", { class: "la-bk-row", title: s.addr || s.name }, el("i", { style: `background:${tone(s)}` }), el("span", {}, s.name), el("em", {}, `${s.bikes} bikes · ${s.docks} docks · ${Math.round(s.km * 1000 / 10) * 10} m`)))) : null,
      el("p", { class: "note" }, `${plural(n, "station")} renting${d.closed ? `, ${d.closed} not renting` : ""}. Dots: green has bikes, red none, amber no dock free; bigger means more bikes. As of ${hhmm(d.asOf)}${d.stale ? " (the feed hasn't updated for a few minutes)" : ""}.`),
      el("div", { class: "la-bk-near" }, el("small", {}, "Scooters and e-bikes (Veo, dockless)"),
        d.veo?.n != null ? el("div", { class: "la-bk-counts" }, el("span", {}, el("b", {}, `${d.veo.scooters}`), " scooters"), el("span", {}, el("b", {}, `${d.veo.ebikes}`), " e-bikes"), d.veo.bikes ? el("span", {}, el("b", {}, `${d.veo.bikes}`), " bikes") : null)
          : el("span", { class: "note" }, d.veo?.err ? "Veo's feed isn't answering." : "Loading Veo…"),
        d.veo?.n != null ? el("span", { class: "note" }, `Free to ride now (reserved and disabled ones left out), small dots on the map; as of ${hhmm(d.veo.asOf)}, every 2 min.`) : null),
      foot(`${LA_BIKE_CREDIT} ${VEO_CREDIT}`));
  }
  return { id: "labike", title: "Bike Share", place: "left", el: float(body, "labike:live") };
}

/** the Bike Share module for Los Angeles (h: { LIVE, rowsList } from civic-modules.js) */
export function laBikeDef(h) {
  return {
    id: "labike", title: "Bike Share", tileTitle: "Bike Share", scale: "region", at: ["la"], reach: 2, eyebrow: "Region", heading: "Bike Share",
    color: "var(--m-bike)",
    need,
    status: () => ({ kind: h.LIVE, text: "Live", long: `Metro Bike Share station status (GBFS), every 60 s while this page is open, and Veo's dockless scooters and e-bikes, every 2 min. ${LA_BIKE_CREDIT} ${VEO_CREDIT} Bird and Spin stay out: their feeds name a licence agreement that can't be read (dead link).` }),
    source: () => "Metro Bike Share + Veo GBFS · no licence stated, non-commercial use",
    badge: (d) => `${d.bikes}`,
    tileKpis: (d) => [[`${d.bikes}`, `bikes free (${d.ebikes} e-bikes) at ${d.stations.length - d.closed} stations`], [`${d.empty}`, `stations empty · ${d.full} full`]],
    kpis: (d) => [["Bikes free", `${d.bikes}`, `${d.ebikes} e-bikes · live`], ["Empty docks", `${d.docks}`], ["Stations", `${d.stations.length - d.closed}`, `${d.empty} with no bike, ${d.full} with no dock`],
      ["Near here", `${d.near.length}`, `stations within ${NEAR} km`], ["Scooters", d.veo?.n != null ? `${d.veo.scooters}` : "—", d.veo?.n != null ? `Veo, free now · ${d.veo.ebikes} e-bikes` : "Veo loading"]],
    mini: (host, d) => h.rowsList(host, [["Bikes free", `${d.bikes}`], ["E-bikes", `${d.ebikes}`], ["Empty stations", `${d.empty}`], ["Full stations", `${d.full}`]], { fit: true }),
    stage: {
      layout: "map", pane: "none", layers: [VEHICLES, STATIONS],
      // the stations cluster downtown, in Hollywood, North Hollywood, the Westside and around USC: open on the whole network
      view: () => ({ center: [-118.36, 34.05], zoom: 10.6, bounds: [[-118.50, 33.92], [-118.22, 34.18]] }),
      panels: (ctx) => [panel(ctx)],
    },
  };
}
