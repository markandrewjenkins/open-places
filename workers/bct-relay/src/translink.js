// TransLink (Metro Vancouver) GTFS-Realtime: keyed, and capped at 1,000 requests a day per key.
//
// Terms (TransLink Open API Terms of Use, read 2026-11-27): "Your API Key will authorize you to offer a maximum of 1,000
// requests per day"; the data must always carry TransLink's disclaimer (TL_CREDIT, prominently); no TransLink marks.
// Registration: https://developer.translink.ca/Account/Register (the owner's step; see docs/metro-vancouver.md).
//
// So TransLink is fetched only here, by the hub's one `transit:translink` source (hub.js pollTransit hands budgeted
// agencies to pollBudgeted below), never per request (rt.js refuses budgeted agencies), only while someone watches (the
// hub sleeps after 10 min with no request), and every upstream call first takes one from a daily ledger kept in the
// source's own Durable Object storage (one DO polls TransLink, so one ledger counts every call):
//
//   feed       daily budget   clock (stretched so the budget lasts until 00:00 UTC)
//   vehicles   680            max(30 s, seconds left today / calls left)   ~127 s if watched all day
//   trips      150            max(300 s, …)   trip updates (predictions), passed through as trips.pb (big)
//   alerts     150            max(600 s, …)   SkyTrain, SeaBus and bus service alerts
//   (980 of the 1,000: 20 spare for a restart or a retry). Env TRANSLINK_BUDGETS="vehicles:680,trips:150,alerts:150"
//   overrides; the sum is capped at 1,000.
//
// Without the Worker secret TRANSLINK_API_KEY nothing is fetched: the source answers a well-formed empty body with
// needs_key: true (and an error, so the part reads stale, never LIVE), and looks again every 10 min, so the feature lights up
// on its own once the owner adds the secret and redeploys.

import { Ledger, secsLeftToday } from "./airzones.js";

export const TL_CREDIT = "Some of the data used in this product or service is provided by permission of TransLink. TransLink assumes no responsibility for the accuracy or currency of the Data used in this product or service.";
const API = "https://gtfsapi.translink.ca/v3";
export const TRANSLINK = {
  name: "TransLink", ttl: 30, big: true, keyEnv: "TRANSLINK_API_KEY", budget: true, credit: TL_CREDIT,
  feeds: { vehicles: `${API}/gtfsposition?apikey={key}`, trips: `${API}/gtfsrealtime?apikey={key}`, alerts: `${API}/gtfsalerts?apikey={key}` },
};
export const TL_DAILY = 1000;
export const TL_DEFAULT = { vehicles: 680, trips: 150, alerts: 150 };
export const TL_MIN_S = { vehicles: 30, trips: 300, alerts: 600 };
export const NEEDS_KEY = "TransLink's live feeds need the relay's TRANSLINK_API_KEY secret (not set): timetables only";
const UA = { "User-Agent": "openplaces relay (hub)" };
const LEDGER = "tl-ledger";

/** the day's budget per feed: the defaults, env TRANSLINK_BUDGETS overrides, the sum never above the key's 1,000 */
export function tlBudgets(env) {
  const b = { ...TL_DEFAULT };
  for (const part of String(env?.TRANSLINK_BUDGETS || "").split(",")) {
    const [k, v] = part.split(":").map((s) => s.trim());
    if (k in b && Number.isFinite(+v) && +v >= 0) b[k] = Math.floor(+v);
  }
  const sum = b.vehicles + b.trips + b.alerts;
  if (sum > TL_DAILY) for (const k of Object.keys(b)) b[k] = Math.floor((b[k] * TL_DAILY) / sum);
  return b;
}
/** a feed's clock (s): its floor, stretched so the calls left last until 00:00 UTC; none left: until then */
export function tlEvery(feed, left, ms = Date.now()) {
  const s = secsLeftToday(ms);
  return left > 0 ? Math.max(TL_MIN_S[feed], Math.ceil(s / left)) : Math.ceil(s) + 5;
}
const leftOf = (hub, feed, B) => { const L = hub.tl; if (!L) return B[feed]; L.roll(); return Math.max(0, B[feed] - (L.used[feed] || 0)); };
/** the hub's polling clock for a budgeted source (the vehicles clock), and the alerts part's clock (for its stale flag) */
export function tlClock(hub, feed = "vehicles") {
  if (!hub.env?.[TRANSLINK.keyEnv]) return 600;
  return tlEvery(feed, leftOf(hub, feed, tlBudgets(hub.env)));
}

/** one poll of a budgeted agency for the hub (hub.js tick): { data: { vehicles, alerts, tl }, asOf, error?, until? }.
 *  dec: rt.js's { vehicles, alerts } decoders (passed in, so this file imports nothing that imports agencies.js) */
export async function pollBudgeted(hub, a, t, dec) {
  const env = hub.env || {}, id = hub.src.agency, fetched = Math.floor(t / 1000), credit = a.credit, key = env[a.keyEnv];
  if (!key) {
    const nk = { agency: id, fetched_epoch: fetched, as_of_epoch: null, count: 0, needs_key: true, credit };
    return { data: { vehicles: { ...nk, vehicles: [] }, alerts: { ...nk, alerts: [] } }, asOf: null, error: NEEDS_KEY, until: t + 600000 };
  }
  hub.tl ||= new Ledger((await hub.state.storage.get(LEDGER)) || null);
  const B = tlBudgets(env), prev = hub.snap?.data || {}, last = { ...(prev.tl?.last || {}) };
  const due = (f) => !!a.feeds[f] && (!last[f] || t - last[f] >= tlEvery(f, leftOf(hub, f, B), t) * 1000 - 3000);
  const clean = (s) => String(s).split(key).join("<key>").slice(0, 200);
  const pb = async (f) => {
    const took = hub.tl.take(f, B[f], t);
    if (!took.ok) throw Object.assign(new Error(`the day's TransLink allowance for ${f} (${B[f]} calls) is used up; next update after 00:00 UTC`), { budget: true });
    hub.polls++; last[f] = t;
    let up;
    try { up = await fetch(a.feeds[f].replace("{key}", encodeURIComponent(key)), { headers: UA, redirect: "follow" }); }
    catch (e) { hub.tl.add(f, -1, B[f]); throw new Error(clean(`TransLink ${f}: ${e.message || e}`)); }   // never reached TransLink: give the call back
    if (up.status === 429) throw Object.assign(new Error(`TransLink ${f} rate limit (429)`), { status: 429, retryAfter: +up.headers.get("Retry-After") || 300 });
    if (!up.ok) throw Object.assign(new Error(`TransLink ${f} returned ${up.status}`), { status: up.status });
    return new Uint8Array(await up.arrayBuffer());
  };
  const soft = (p) => p.catch((e) => { if (e.status === 429) throw e; console.log(`hub transit:${id} ${e.message || e}`); return null; });
  try {
    const [vp, tu, al] = await Promise.all([pb("vehicles"), due("trips") ? soft(pb("trips")) : null, due("alerts") || !prev.alerts ? soft(pb("alerts")) : null]);
    const V = dec.vehicles(a, vp, null, null);
    for (const v of V.vehicles) v.delay_s = null;   // trip updates are passed through (trips.pb), not decoded here
    const vehicles = { agency: id, fetched_epoch: fetched, ...V, credit };
    hub.raw.vehicles = vp;
    if (tu) hub.raw.trips = tu;
    let alerts = prev.alerts?.needs_key ? null : prev.alerts || null;
    if (al) { alerts = { agency: id, fetched_epoch: fetched, ...dec.alerts(a, al, null), credit }; hub.raw.alerts = al; }
    const used = { ...hub.tl.used };
    return { data: { vehicles, alerts, tl: { last, day: hub.tl.day, used, budget: B } }, asOf: vehicles.as_of_epoch };
  } finally {
    await hub.state.storage.put(LEDGER, hub.tl.toJSON()).catch(() => {});
  }
}
