// Open Places · Greater Vancouver: Mobi bike share, live, on the Biking page.
//
// Mobi by Rogers (operator Vancouver Bike Share) publishes GBFS 2.2 through its platform provider: station_information
// (names, places, capacity; fetched once an hour, kept in localStorage) and station_status (bikes and docks free; every
// 60 s, its ttl, only while the Biking page is open: polling stops 3 min after the page last asked). Licence ODbL 1.0, as
// the feed's own system_information states; credit "Mobi by Rogers (Vancouver Bike Share)". CORS-open, no key. No logos.
// Bikes are counted by vehicle type: "fusion2" and "electric_smoovebox" are e-bikes (propulsion electric_assist), the
// classic "smoovebox" is pedal only.
// Exports: MOBI (map layer, Greater Vancouver only), mobi(ctx) (live summary or null), mobiPanel(ctx), MOBI_CREDIT.
import { el } from "../src/shared/ui.js";
import { chainOf } from "./civic-data.js";
import { float } from "./civic-float.js";
import "./civic-mod-vancouver.css";
import { plural } from "./civic-format.js";

const GBFS = "https://gbfs.kappa.fifteen.eu/gbfs/2.2/mobi/en";
export const MOBI_CREDIT = "Mobi by Rogers (Vancouver Bike Share) GBFS · ODbL 1.0";
const INFO_TTL = 3600e3, STATUS_MS = 60e3, IDLE_MS = 3 * 60e3;
export const inVan = (ctx) => !!ctx?.place && chainOf(ctx.place).some((n) => n.id === "metrovan");
const st = { info: null, infoAt: 0, status: null, statusAt: 0, asOf: 0, err: null, busy: false, timer: null, asked: 0, ctx: null, ebike: new Set(["2", "3"]) };

async function getJSON(name) {
  const r = await fetch(`${GBFS}/${name}.json`, { cache: "no-store" });
  if (!r.ok) throw new Error(`Mobi GBFS ${name}: ${r.status}`);
  return r.json();
}
async function load() {
  if (st.busy) return;
  st.busy = true;
  try {
    if (!st.info) { try { const c = JSON.parse(localStorage.getItem("op-van:mobi-info") || "null"); if (c && Date.now() - c.at < INFO_TTL) { st.info = c.info; st.infoAt = c.at; } } catch { /* storage off */ } }
    if (!st.info || Date.now() - st.infoAt >= INFO_TTL) {
      const [si, vt] = await Promise.all([getJSON("station_information"), getJSON("vehicle_types").catch(() => null)]);
      st.info = si.data.stations.map((s) => ({ id: s.station_id, name: s.name, ll: [Math.round(s.lon * 1e5) / 1e5, Math.round(s.lat * 1e5) / 1e5], cap: s.capacity ?? null }));
      st.infoAt = Date.now();
      if (vt?.data?.vehicle_types) st.ebike = new Set(vt.data.vehicle_types.filter((v) => v.propulsion_type !== "human").map((v) => v.vehicle_type_id));
      try { localStorage.setItem("op-van:mobi-info", JSON.stringify({ at: st.infoAt, info: st.info })); } catch { /* full */ }
    }
    const ss = await getJSON("station_status");
    st.status = new Map(ss.data.stations.map((s) => [s.station_id, s]));
    st.asOf = (ss.last_updated || 0) * 1000; st.statusAt = Date.now(); st.err = null;
  } catch (e) { st.err = e; console.warn("[open-places] Mobi:", e?.message || e); }
  finally { st.busy = false; st.ctx?.refresh?.(); }
}
function touch(ctx) {
  if (ctx?.refresh) st.ctx = ctx;
  st.asked = Date.now();
  if (!st.status && !st.busy && !st.err) load();
  if (!st.timer) st.timer = setInterval(() => {
    if (Date.now() - st.asked > IDLE_MS) { clearInterval(st.timer); st.timer = null; return; }   // the page moved on
    if (!document.hidden && Date.now() - st.statusAt >= STATUS_MS - 2000) load();
  }, 15e3);
}

/** the live system: { stations: [{ id, name, ll, cap, bikes, ebikes, docks, open }], bikes, ebikes, docks, empty, full, closed, asOf } */
export function mobi(ctx) {
  if (!inVan(ctx)) return null;
  touch(ctx);
  if (!st.info || !st.status) return st.err ? { err: st.err } : null;
  const stations = st.info.map((s) => {
    const x = st.status.get(s.id); if (!x) return null;
    const eb = (x.vehicle_types_available || []).filter((v) => st.ebike.has(String(v.vehicle_type_id))).reduce((a, v) => a + (v.count || 0), 0);
    return { ...s, bikes: x.num_bikes_available ?? 0, ebikes: eb, docks: x.num_docks_available ?? 0, open: !!(x.is_installed && x.is_renting) };
  }).filter(Boolean);
  const open = stations.filter((s) => s.open), sum = (k) => open.reduce((a, s) => a + s[k], 0);
  return { stations, bikes: sum("bikes"), ebikes: sum("ebikes"), docks: sum("docks"), empty: open.filter((s) => s.bikes === 0).length, full: open.filter((s) => s.docks === 0).length,
    closed: stations.length - open.length, asOf: st.asOf, stale: Date.now() - st.statusAt > 5 * 60e3 };
}

const fc = (features) => ({ type: "FeatureCollection", features });
const hhmm = (t) => new Date(t).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: "America/Vancouver" }).replace(/\s?a\.m\./, " am").replace(/\s?p\.m\./, " pm");
const tone = (s) => (!s.open ? "var(--muted)" : s.bikes === 0 ? "var(--bad)" : s.docks === 0 ? "var(--warn)" : "var(--m-bike, #2f8f45)");
export const MOBI = { id: "mobi", title: "Mobi bike share", icon: "bike", color: "var(--m-bike, #2f8f45)", kind: "circle", optional: true, when: inVan,
  data: (ctx) => { const d = mobi(ctx); if (!d?.stations) return null;
    return fc(d.stations.map((s) => ({ type: "Feature", geometry: { type: "Point", coordinates: s.ll },
      properties: { id: `mobi:${s.id}`, title: `Mobi · ${s.name}`, color: tone(s), r: 3.2 + Math.min(4, Math.sqrt(s.bikes + 1)), op: 0.92,
        body: s.open ? `${s.bikes} bike${s.bikes === 1 ? "" : "s"} free (${s.ebikes} e-bike${s.ebikes === 1 ? "" : "s"}) · ${s.docks} empty dock${s.docks === 1 ? "" : "s"}${s.cap ? ` of ${s.cap}` : ""}` : "Not renting now.",
        meta: `As of ${hhmm(d.asOf)} · ${MOBI_CREDIT}` } }))); } };

const foot = (text) => el("div", { class: "civ-fp-foot" }, el("span", { title: text }, text));
/** the Bike Share panel: bikes, e-bikes and docks free now, empty and full stations */
export function mobiPanel(ctx) {
  if (!inVan(ctx)) return null;
  const d = mobi(ctx), body = el("div", { class: "civ-fp-body civ-vx" });
  if (!d?.stations) body.append(el("p", { class: "note civ-empty" }, d?.err ? "Mobi's feed isn't answering; trying again in a minute." : "Loading Mobi bike share…"), foot(MOBI_CREDIT));
  else {
    const n = d.stations.length - d.closed, bar = (v, of, c) => el("div", { class: "civ-vx-bar", style: `--vx-c:${c}` }, el("i", { style: `width:${of ? Math.round((100 * v) / of) : 0}%` }));
    body.append(
      el("div", { class: "civ-fp-counts" }, el("span", {}, el("b", {}, `${d.bikes}`), " bikes free"), el("span", {}, el("b", {}, `${d.ebikes}`), " e-bikes"), el("span", {}, el("b", {}, `${d.docks}`), " empty docks")),
      el("div", { class: "civ-vx-meter" },
        el("span", {}, "Stations with no bike"), el("b", {}, `${d.empty} of ${n}`), bar(d.empty, n, "var(--bad)"),
        el("span", {}, "Stations with no free dock"), el("b", {}, `${d.full} of ${n}`), bar(d.full, n, "var(--warn)")),
      el("p", { class: "note" }, `${plural(n, "station")} renting${d.closed ? `, ${d.closed} not renting` : ""}. Dots: green has bikes, red none, amber no dock free; bigger means more bikes. As of ${hhmm(d.asOf)}${d.stale ? " (the feed hasn't updated for a few minutes)" : ""}, every minute.`),
      foot(MOBI_CREDIT));
  }
  return { id: "mobi", title: "Bike Share", place: "left", el: float(body, "biking:mobi") };
}
