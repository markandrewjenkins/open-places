// Open Places · Los Angeles: Sea Traffic (module `lasea`, place `la`): live ships in San Pedro Bay, the Ports of Los
// Angeles and Long Beach and the LA coast, on the same map stage as the Salish Sea (civic-mod-sea.js seaStage, its `la`
// view) from the same AIS client (civic-mod-ferries.js, which listens to the relay's `socal` area for LA places).
//
// Live: aisstream.io through the Open Places relay (/ais/socal.json, one shared websocket for every area; not for
// navigation). Until the owner redeploys the relay with the socal box the page says so plainly.
// Typical week (vessels by hour on named stretches, like the Salish Sea's): PLANNED. It needs one week of NOAA / BOEM
// Marine Cadastre AIS for the whole US West Coast (the raw files kept for the Salish Sea are clipped to that box), about
// 1–2 GB a day to download and cut; the pipeline (pipelines/ships) takes a box, so it is a download, not new code.
import { startAIS, aisState, aisShips, aisAge } from "./civic-mod-ferries.js";
import { classOf, CLASSES } from "../src/ships/classes.js";
import { km } from "./civic-data.js";
import { seaStage } from "./civic-mod-sea.js";
import { plural } from "./civic-format.js";

const BAY = [-118.22, 33.70], NEAR_KM = 40, MAX_AGE_S = 1800;
const ANCHOR = /anchor|moored/i;
const CREDIT = "AIS positions from aisstream.io via the Open Places relay. Not for navigation.";
const TYPICAL = "Typical week planned: one week of NOAA / BOEM Marine Cadastre AIS for the West Coast needs downloading (the Salish Sea files are clipped to that box).";

/** { st, ships: [{ s, cls, km }], by: Map(cls → n), cargo, tanker, anchored } — always an object, so the tile can explain a missing feed */
function need(ctx) {
  startAIS(ctx);
  const st = aisState();
  const ships = st.at ? aisShips().filter((s) => s.lat != null && s.lon != null && aisAge(s) <= MAX_AGE_S).map((s) => ({ s, cls: classOf(s), km: km([s.lon, s.lat], BAY) })).filter((x) => x.km <= NEAR_KM) : [];
  const by = new Map(); for (const x of ships) by.set(x.cls, (by.get(x.cls) || 0) + 1);
  const big = ships.filter((x) => x.cls === "cargo" || x.cls === "tanker");
  return { st, ships, by, cargo: by.get("cargo") || 0, tanker: by.get("tanker") || 0, anchored: big.filter((x) => (x.s.sog ?? 0) < 0.5 || ANCHOR.test(String(x.s.navText || ""))).length, live: !!st.at };
}
const why = (st) => { const m = String(st.why || st.err?.message || st.err || "");
  return /redeploy|relay update|400/i.test(m) ? "Live ships here need the relay update (owner redeploy)" : /not set up|needs_key|AISSTREAM/i.test(m) ? "Live ships are not set up on this relay (no AIS key)"
    : /no relay/i.test(m) ? "No relay configured" : m ? `Live ships aren't answering (${m.slice(0, 60)})` : "Listening for ships…"; };

/** the module definition (h: { LIVE, PLANNED, rowsList } from civic-modules.js) */
export function laSeaDef(h) {
  return {
    id: "lasea", title: "Sea Traffic", tileTitle: "Sea Traffic", scale: "region", at: ["la"], reach: 2, eyebrow: "Region", heading: "Sea Traffic",
    color: "var(--m-waterways, var(--m-ferries, var(--accent)))", tag: "San Pedro Bay",
    stage: seaStage,
    need,
    status: () => { const st = aisState();
      if (st.n && Date.now() - st.asOf < 15 * 60e3) return { kind: h.LIVE, text: "Live", long: `${plural(st.n, "ship")} live in the LA area from aisstream.io through the relay. ${CREDIT} ${TYPICAL}` };
      if (st.n) return { kind: "stale", text: "Delayed", since: st.asOf, reason: st.why || "no new ship reports", long: `Ships from the last good AIS snapshot, drawn faded where old. ${CREDIT}` };
      if (st.err) return { kind: h.PLANNED, text: "Needs relay", long: `${why(st)}. ${CREDIT} ${TYPICAL}` };
      return { kind: h.LIVE, text: "Live", long: `Live AIS from aisstream.io through the relay (loading). ${TYPICAL}` }; },
    source: () => "aisstream.io via the relay · not for navigation",
    badge: (d) => (d.live ? `${d.ships.length}` : "—"),
    tileKpis: (d) => d.live ? [[`${d.ships.length}`, `ships within ${NEAR_KM} km of San Pedro Bay, live`], [`${d.cargo + d.tanker}`, `cargo ships and tankers · ${d.anchored} at anchor or stopped`]]
      : [["—", why(d.st)], ["Planned", "typical week (NOAA AIS)"]],
    kpis: (d) => d.live ? [["Ships", `${d.ships.length}`, `within ${NEAR_KM} km of San Pedro Bay · live`], ["Cargo ships", `${d.cargo}`], ["Tankers", `${d.tanker}`],
      ["At anchor or stopped", `${d.anchored}`, "cargo ships and tankers"], ["Typical week", "Planned", "NOAA Marine Cadastre download needed"]]
      : [["Live ships", "—", why(d.st)], ["Typical week", "Planned", "NOAA Marine Cadastre download needed"]],
    mini: (host, d) => h.rowsList(host, d.live && d.ships.length ? CLASSES.filter((c) => d.by.has(c.id)).sort((a, b) => d.by.get(b.id) - d.by.get(a.id)).slice(0, 5).map((c) => [c.name, `${d.by.get(c.id)}`])
      : [[d.live ? "No ships heard nearby" : why(d.st), "—"]], { fit: true }),
  };
}
