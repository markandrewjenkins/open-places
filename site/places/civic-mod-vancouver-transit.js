// Open Places · Greater Vancouver: TransLink live data, keyed on the relay.
//
// TransLink's GTFS-Realtime (vehicles, trip updates, alerts) needs a developer key and allows 1,000 requests a day per key
// (TransLink Open API Terms of Use). The relay holds the key as the Worker secret TRANSLINK_API_KEY and polls TransLink
// from one hub source on a daily ledger, only while someone watches (workers/bct-relay/src/translink.js). The page never
// sees the key.
//
// The Vancouver transit region (src/blink/regions.js) starts as timetable-only ("static"). tlProbe() asks the relay once
// per 10 minutes whether TransLink is live (/rt/translink/vehicles.json): until the owner adds the secret the relay answers
// needs_key (or, before the relay is redeployed, "unknown agency"), and the page keeps saying "live feed needs a key";
// once it answers with vehicles, the region is switched to live ("rt") for the rest of the visit and every transit view
// (tile, map, departures) reads vehicles, predictions and alerts through the relay like any other live region.
//
// TransLink's disclaimer (its terms require it, prominently) is TL_CREDIT; the static timetable's own credit is in
// data/blink/agencies/index.json.
import { relayURL } from "../src/shared/relay.js";
import { REGION } from "../src/blink/regions.js";

export const TL_CREDIT = "Some of the data used in this product or service is provided by permission of TransLink. TransLink assumes no responsibility for the accuracy or currency of the Data used in this product or service.";
const AGAIN_MS = 10 * 60e3;
// state: "unknown" (not asked yet) | "live" | "needs-key" (relay has no TRANSLINK_API_KEY) | "not-deployed" (relay
// predates the TransLink route) | "down" (relay not answering)
const st = { state: "unknown", at: 0, busy: false, count: null };
export const tlState = () => st;
const WHY = {
  "needs-key": "The relay has no TransLink developer key yet (the owner's step), so TransLink shows timetables only.",
  "not-deployed": "TransLink's live feed waits for the relay's next deploy and a TransLink developer key, so it shows timetables only.",
  down: "The relay isn't answering, so TransLink shows timetables only.",
};
/** one sentence for the transit tile when TransLink isn't live (null when it is, or not asked yet) */
export const tlWhy = () => WHY[st.state] || null;

/** ask the relay whether TransLink is live (at most once per 10 min); refreshes ctx when the answer changes */
export function tlProbe(ctx) {
  if (st.busy || st.state === "live" || Date.now() - st.at < AGAIN_MS) return st;
  const base = (() => { try { return relayURL(); } catch { return ""; } })();
  if (!base) { st.state = "down"; st.at = Date.now(); return st; }
  st.busy = true;
  const was = st.state;
  fetch(`${base}/rt/translink/vehicles.json`, { cache: "no-store" })
    .then(async (r) => {
      const j = await r.json().catch(() => null);
      if (r.ok && j && !j.needs_key && Array.isArray(j.vehicles)) { st.state = "live"; st.count = j.vehicles.length; goLive(); }
      else st.state = j?.needs_key || r.status === 503 ? "needs-key" : r.status === 404 ? "not-deployed" : "down";
    }, () => { st.state = "down"; })
    .finally(() => { st.busy = false; st.at = Date.now(); if (st.state !== was) ctx?.refresh?.(); });
  return st;
}
function goLive() {
  const r = REGION.get("vancouver");
  if (!r || r.live === "rt") return;
  r.live = "rt";
  r.missing = "TransLink live data through the relay, on a daily request allowance: positions update every 30 s to about 2 min.";
}
