// Open Places · Greater Vancouver: king tides and storm surge at Point Atkinson (CHS station 07795).
//
// Source: the Canadian Hydrographic Service's IWLS API. Licence: "Tides and Water Levels" on open.canada.ca (dataset
// 87b08750-4180-4d31-9414-a9470eba9b42), predictions included, is under the Open Government Licence – Canada; credit
// CREDIT below. Not for navigation. Heights are metres above chart datum (roughly the lowest normal tide).
//
//  * King tides: the daily snapshot (pipelines/climate/build.py → climate/ocean.json tides.metrovan): a year of predicted
//    highs, the line at the top 5% of the year's daily highest highs (the NOAA stations' rule), windows in the next 60 days.
//  * Storm surge: observed minus predicted water level at Point Atkinson, last 6 hours, through the relay's
//    /chs/surge.json (IWLS's firewall turns browsers away, so the page can't call it directly), every 15 min while a page
//    that shows it is open. Until the relay is redeployed with that route the surge is simply left out.
// vanTide(ctx, ocean) returns the climate module's tide shape (civic-mod-climate.js oceanData) plus `surge` for Greater
// Vancouver places, or null elsewhere / without the snapshot entry (the page then keeps the province's NOAA station).
import { chainOf } from "./civic-data.js";
import { relayURL } from "../src/shared/relay.js";

export const CREDIT = "Canadian Hydrographic Service, Fisheries and Oceans Canada · Open Government Licence – Canada · not for navigation";
const SURGE_MS = 15 * 60e3;
const inVan = (ctx) => !!ctx?.place && chainOf(ctx.place).some((n) => n.id === "metrovan");
const st = { surge: null, at: 0, busy: false, off: false, ctx: null };

function loadSurge() {
  if (st.busy || st.off || Date.now() - st.at < SURGE_MS) return;
  const base = (() => { try { return relayURL(); } catch { return ""; } })();
  if (!base) { st.off = true; return; }
  st.busy = true;
  fetch(`${base}/chs/surge.json`)
    .then(async (r) => {
      if (r.status === 404) { st.off = true; return; }   // a relay without the route (not redeployed yet): no surge this visit
      if (!r.ok) throw new Error(`relay /chs/surge.json: ${r.status}`);
      const j = await r.json();
      st.surge = j.t ? { now_m: j.now_m, max_m: j.max_m, obs_m: j.obs_m, pred_m: j.pred_m, t: j.t } : null;
    })
    .catch((e) => console.warn("[open-places] CHS surge:", e?.message || e))
    .finally(() => { st.busy = false; st.at = Date.now(); st.ctx?.refresh?.(); });
}

/** Point Atkinson for Greater Vancouver places: the snapshot's king tides plus the live surge, else null */
export function vanTide(ctx, ocean) {
  const t = ocean?.tides?.metrovan;
  if (!t || !inVan(ctx)) return null;
  if (ctx?.refresh) st.ctx = ctx;
  loadSurge();
  return { ...t, surge: st.surge };
}
