// The live hub: one Durable Object per live *source* that polls its upstream on a fixed clock, whatever the number of
// viewers, and keeps the latest trimmed snapshot in memory (and in DO storage, so a restart serves the last good copy).
//
// Why: before the hub every route fetched upstream on a cache miss, per Cloudflare location, so upstream calls grew with
// locations x places, and AIS opened a 25-second listen per miss. Now each source is polled once per clock in total:
//
//   source key                  clock                                     upstream
//   transit:<agency>            20 s (vehicles + trip updates), alerts 60 s   BC Transit GTFS-Realtime (agencies.js)
//   air:<zone | city>           zone: 30 s, 10 s while a client asked         adsb.lol, adsb.fi failover (air.js)
//                               fast=air in the last 60 s, stretched to fit
//                               its daily budget; city: 60 s (airzones.js)
//   budget:adsb                 none: the day's adsb.lol call counts per pool (zones, cities), taken before every call
//   ais:all                     one persistent websocket for every AIS area     aisstream.io (ais.js), reconnects with backoff
//                               (its subscription lists every box); housekeeping 60 s
//   roads:<bbox>                60 s                                          DriveBC Open511 (cams.js)
//
// A source wakes on its first request and sleeps (no more alarms; the websocket closes) once nothing has asked for it for
// IDLE_S (10 min), so nothing polls when nobody watches. Upstream 429s are honoured: the source waits out Retry-After
// (air.js's race() also rests a 429'd or 403'd upstream on its own). Which sources a place needs is in sets.js.
//
// Routes (index.js hands them here first when the HUB binding exists; without it, e.g. under dev.mjs, the old
// per-request routes answer as before):
//   GET /live?set=<id>[&parts=transit,alerts,air,ais,roads][&fast=air]
//       { set, name, region, served_epoch, parts: { <part>: { asOf, fetched, served, age_s, every_s, stale, error, data } } }
//       `data` is exactly what the old route returns (see site/src/shared/livehub.js for the shapes); `stale` is true when
//       the last poll failed or the snapshot is older than 2.5 clocks, so pages can say DELAYED instead of LIVE.
//   The old routes, for the sources a set names, now read the hub too (same bodies as before):
//       /rt/<agency>/vehicles.json|alerts.json|vehicles.pb|trips.pb|alerts.pb  (agencies in a set: victoria)
//       /air/point.json for a circle (≤ 30 nm) inside a set's circle, /ais/<area>.json, /drivebc/events.json for a box
//       inside a set's box (both cut down from the region's snapshot).
//
//   GET /track.json?set=<id>&part=air|ais&id=<hex|mmsi>
//       { id, part, span_s, points: [[lon, lat, epoch], ...] } where that aircraft / ship has been in the last TRACK_S
//       (90 min; one point per TRACK_STEP_S at most), kept in the source's memory from its own polls / socket (not saved,
//       so a restart starts it again). Asking doesn't wake a sleeping source. Pages draw it as the selected vehicle's wake.
//
// Air (airzones.js): live aircraft only for two 250 nm zones (pnw: Victoria & Vancouver; phx: Phoenix) and a few named
// cities sharing one pool. Every adsb.lol call, the DO's own polls and edge refreshes alike, first takes one call from
// the budget DO (take), and settles the difference after (add: a retry costs one more, a call that never reached
// adsb.lol is given back), so no path spends the key uncounted. A pool used up serves its last snapshot, stale, until
// 00:00 UTC. A set's aircraft part (/live) and /air/point.json are the zone's or city's snapshot cut down to the circle
// asked for; a circle outside every zone and city gets { uncovered: true } and no upstream call.
//
// Air when the hub's own polls fail (2026-11-23: adsb.lol answered the DO's location 429 for three days, its keyless
// allowance is 500 calls a day per IP and a Worker's outgoing IPs are shared; adsb.fi refuses Workers with 403):
//   - /live, finding the aircraft part stale, refreshes it from the edge location that served the request
//     (edgeAir below: at most once per EDGE_AIR_LOCK_S per location, longer after a 429) and hands the answer to the DO
//     (POST /put), so a viewer's location's outgoing IP can keep the region fed while the DO's is refused;
//   - /air/point.json is always answered from the hub (stale or not), never by a per-request upstream call;
//   - the aircraft part says why: `retry_s` (the DO waits out a 429 this long), `via` ("hub" or "edge"), `last_error`.
//
// Edge caching: each source answer is cached at the Cloudflare location until the source's next poll is due (the DO says
// when), and each /live answer for LIVE_CACHE_S, so a burst of viewers costs one DO request per source per clock.

import { decodeFeed } from "./gtfsrt.js";
import { AGENCIES, feedUrl, feedHeaders } from "./agencies.js";
import { vehicles as decodeVehicles, alerts as decodeAlerts, parseBbox } from "./rt.js";
import { snapPoint, fetchPoint, adsbKey, AIR_CREDIT } from "./air.js";
import { AIR_SOURCES, COVER_NOTE, coverFor, budgets, everyFor, Ledger, packAir, unpackAir, within, utcDay, nextUtcMidnight } from "./airzones.js";
import { AIS_AREAS, AIS_ALL, AIS_CREDIT, allBoxes, cutArea, openWS, subscription, mergeMessage, snapshot as aisSnapshot } from "./ais.js";
import { box as drivebcBox, fetchEvents } from "./cams.js";
import { SETS, PARTS } from "./sets.js";
import { pollBudgeted, tlClock } from "./translink.js";   // TransLink: a daily-capped key, polled on its own ledger

const CLOCK_S = { transit: 20, alerts: 60, air: 30, airFast: 10, ais: 60, roads: 60 };   // ais: housekeeping alarm + edge cache of its snapshot
const FAST_HOLD_MS = 60000;        // fast=air keeps the 10 s clock this long after the last request asking for it
const IDLE_S = 600;                // a source nobody asked for in this long stops polling (env HUB_IDLE_S overrides, for tests)
const MAX_AGE_S = { transit: 900, alerts: 3600, air: 900, ais: 3600, roads: 3600 };   // older snapshots are dropped, not served
const SAVE_MS = 60000;             // the last good snapshot is written to DO storage at most this often
const FIRST_WAIT_MS = 3000;        // waking with an old snapshot: wait this long for a fresh poll, else serve the old one (stale)
const AIS_FIRST_MS = 6000;         // a cold AIS source waits this long for its first ships
const AIS_SILENT_MS = 300000;      // an open socket that has carried no position in this long is reopened
const LIVE_CACHE_S = 5;            // /live answers, per Cloudflare location
const BUDGET_KEY = "budget:adsb";  // the one DO that counts every adsb.lol call per pool and UTC day (airzones.js budgets)
const EDGE_TTL_MAX_S = 120;        // a source answer waits in an edge cache at most this long (a stretched clock is longer)
const REPORT_EVERY_MAX_S = 900;    // every_s as reported while a pool is used up (the real wait is until 00:00 UTC)
const UA = { "User-Agent": "openplaces relay (hub)" };
const TRACK_S = 5400, TRACK_N = 200, TRACK_STEP_S = 20;   // /track.json: 90 min of where each vehicle has been, a point per 20 s at most
const EDGE_AIR_LOCK_S = 45;        // an edge location refreshes a stale aircraft part at most this often (longer after a 429)
const nowS = () => Math.floor(Date.now() / 1000);

// ------------------------------------------------------------------ source keys
/** "transit:victoria" → { key, kind, ... } or null (only allow-listed agencies, known areas, BC boxes, air zones and cities) */
export function parseKey(key) {
  const [kind, arg] = String(key || "").split(/:(.*)/s);
  if (kind === "transit" && AGENCIES[arg]) return { key, kind, agency: arg };
  if (kind === "ais" && arg === AIS_ALL) return { key, kind, area: arg };   // the one socket for every area (ais.js AIS_AREAS)
  if (kind === "roads" && drivebcBox(arg) === arg) return { key, kind, bbox: arg };
  if (kind === "air" && Object.hasOwn(AIR_SOURCES, arg || "")) return { key, ...AIR_SOURCES[arg], kind, src: AIR_SOURCES[arg].kind };
  if (key === BUDGET_KEY) return { key, kind: "budget" };
  return null;
}
const AIS_KEY = `ais:${AIS_ALL}`;   // the one AIS source: every set and /ais/<area>.json read it, cut to their area
const airKey = (set) => `air:${coverFor(...set.air)?.id}`;   // a set's circle sits inside its zone (sets.js)
const sourceOf = (set, part) => (part === "transit" || part === "alerts" ? `transit:${set.transit}` : part === "air" ? airKey(set) : part === "ais" ? AIS_KEY : part === "roads" ? `roads:${set.roads}` : null);

// ------------------------------------------------------------------ the Durable Object
export class LiveHub {
  constructor(state, env) {
    this.state = state; this.env = env || {};
    this.src = null; this.snap = null; this.raw = {};
    this.lastReq = 0; this.fastUntil = 0; this.until = 0; this.polls = 0; this.savedAt = 0; this.metaAt = 0;
    this.inflight = null; this.sleeping = false;
    this.tracks = {};                // id -> [[lon, lat, epoch], ...] (memory only): /track.json
    // AIS
    this.ships = {}; this.statics = {}; this.ws = null; this.connecting = null; this.wsSince = 0; this.lastPos = 0;
    this.heard = 0; this.fails = 0; this.reconnectAt = 0; this.aisErr = null; this.msgs = 0; this.badMsgs = 0;
    state.blockConcurrencyWhile(async () => {
      const meta = await state.storage.get("meta");
      if (meta?.key) { this.src = parseKey(meta.key); this.lastReq = meta.lastReq || 0; this.until = meta.until || 0; this.polls = meta.calls || 0; }
      const snap = (await state.storage.get("snap")) || null;
      this.snap = snap?.data ? { ...snap, data: unpackAir(snap.data) } : snap;
      this.ledger = new Ledger((await state.storage.get("ledger")) || null);   // the budget DO only
      const ais = await state.storage.get("ais");
      if (ais) { this.ships = ais.ships || {}; this.statics = ais.statics || {}; }
    });
  }

  get idleMs() { return (+this.env.HUB_IDLE_S || IDLE_S) * 1000; }
  every() { return this.src.kind === "air" ? this.airEvery() : this.budgeted() ? tlClock(this) : CLOCK_S[this.src.kind]; }
  budgeted() { return this.src.kind === "transit" && !!AGENCIES[this.src.agency]?.budget; }   // translink.js

  // ---- adsb.lol budget (airzones.js): this source's pool as the budget DO last told it ({ day, used, budget, left }); a
  // zone's clock stretches so the calls left last until 00:00 UTC, a city's stays at 60 s until its pool runs out
  airEvery() {
    const b = this.bud && this.bud.day === utcDay() ? this.bud : null;
    return everyFor({ kind: this.src.src }, { fast: Date.now() < this.fastUntil, left: b ? b.left : null });
  }
  airOut() { return !!(this.bud && this.bud.day === utcDay() && this.bud.left <= 0); }   // no calls left today (the last may have just worked)

  /** the budget DO's own routes: /take?pool= reserves one call (or says no), /add?pool=&n= settles, /get lists the day */
  async budgetRoute(u) {
    const q = u.searchParams, pool = q.get("pool") || "", all = budgets(this.env, !!adsbKey(this.env));
    let out;
    if (u.pathname === "/take" && pool in all) out = this.ledger.take(pool, all[pool]);
    else if (u.pathname === "/add" && pool in all) out = this.ledger.add(pool, +q.get("n") || 0, all[pool]);
    else { this.ledger.roll(); return Response.json({ day: this.ledger.day, used: this.ledger.used, budgets: all, keyed: !!adsbKey(this.env) }); }
    await this.state.storage.put("ledger", this.ledger.toJSON());
    return Response.json(out);
  }

  async fetch(req) {
    const u = new URL(req.url), q = u.searchParams;
    const key = q.get("key");
    if (!this.src || this.src.key !== key) { const s = parseKey(key); if (!s) return Response.json({ error: "unknown source" }, { status: 400 }); this.src = s; }
    if (this.src.kind === "budget") return this.budgetRoute(u);
    // where one vehicle has been: answered from memory, without waking a sleeping source
    if (u.pathname === "/track") {
      const id = String(q.get("id") || "").toLowerCase().replace(/[^0-9a-z]/g, "").slice(0, 12);
      return Response.json({ id, part: this.src.kind, span_s: TRACK_S, points: this.tracks[id] || [] });
    }
    // an edge location's own aircraft answer (edgeAir below): taken when it is newer than the snapshot held
    if (u.pathname === "/put" && req.method === "POST" && this.src.kind === "air") {
      const b = await req.json().catch(() => null), d = b?.data;
      if (!d || !Array.isArray(d.aircraft) || !(d.as_of_epoch > (this.snap?.asOf || 0))) return Response.json({ ok: false });
      this.snap = { ...(this.snap || {}), data: d, asOf: d.as_of_epoch, fetched: nowS(), error: null, via: "edge", budgetOut: false };
      if (b.bud) this.bud = b.bud;   // the edge took its call from the budget DO already (edgeAir)
      this.airTracks(d);
      await this.save(false);
      return Response.json({ ok: true });
    }
    const now = Date.now();
    const armed = await this.state.storage.getAlarm();   // null here = the source was asleep (reported as `was_idle`)
    this.wasIdle = armed == null;
    this.lastReq = now; this.sleeping = false;
    if (q.get("fast") === "1" && this.src.kind === "air") this.fastUntil = now + FAST_HOLD_MS;
    if (now - this.metaAt > 30000) { this.metaAt = now; await this.state.storage.put("meta", this.meta()); }

    if (this.src.kind === "ais") {
      if (!this.env.AISSTREAM_API_KEY) return Response.json({ error: "no AISSTREAM_API_KEY secret" }, { status: 503 });
      this.ensureSocket();
      if (!this.lastPos && !Object.keys(this.ships).length) await new Promise((ok) => setTimeout(ok, AIS_FIRST_MS));
    } else {
      const s = this.snap, tried = s?.tried || 0;
      const due = now >= this.until && now - tried >= this.every() * 1000 + 5000;   // the alarm normally keeps it fresh
      if (due || (u.pathname === "/raw" && !this.raw.vehicles)) {
        const t = this.tick();
        if (!s?.fetched || u.pathname === "/raw") await t;
        else { let tm; await Promise.race([t, new Promise((ok) => { tm = setTimeout(ok, FIRST_WAIT_MS); })]); clearTimeout(tm); }
      }
    }
    await this.schedule();

    if (u.pathname === "/raw") {   // transit raw feeds for /rt/<agency>/<feed>.pb
      const buf = this.raw[q.get("feed")];
      if (!buf) return Response.json({ error: this.snap?.error || "feed not available" }, { status: 502 });
      return new Response(buf, { headers: { "Content-Type": "application/x-protobuf", "X-Hub-TTL": String(this.freshFor()) } });
    }
    return new Response(JSON.stringify(this.view()), { headers: { "Content-Type": "application/json", "X-Hub-TTL": String(this.freshFor()) } });
  }

  /** seconds until the next poll's data could exist: how long the edge may cache this answer */
  freshFor() {
    if (this.src.kind === "ais") return 30;
    if (this.inflight) return 2;   // a poll is landing: don't let the edge keep the old copy for a whole clock
    const due = (this.snap?.tried || Date.now()) + this.every() * 1000 + 1500 - Date.now();
    return Math.max(1, Math.min(this.every(), EDGE_TTL_MAX_S, Math.ceil(due / 1000)));
  }

  /** set the alarm for the next poll (sooner if fast mode just shortened the clock) */
  async schedule() {
    const now = Date.now();
    let next;
    if (this.src.kind === "ais") next = Math.min(now + CLOCK_S.ais * 1000, this.reconnectAt > now ? this.reconnectAt : Infinity);
    else next = Math.max(now + 500, this.until, (this.snap?.tried || now) + this.every() * 1000);
    const cur = await this.state.storage.getAlarm();
    if (cur == null || cur > next + 250) await this.state.storage.setAlarm(next);
  }

  async alarm() {
    if (!this.src) { await this.state.storage.deleteAlarm(); return; }
    const now = Date.now();
    if (now - this.lastReq > this.idleMs) {        // nobody watching: stop, keep the last snapshot for a later wake
      this.sleeping = true;
      if (this.ws) { const ws = this.ws; this.ws = null; try { ws.close(1000, "idle"); } catch { /* gone */ } }
      await this.save(true);
      console.log(`hub ${this.src.key} idle, alarms stopped`);
      return;                                      // no setAlarm: nothing runs until the next request
    }
    try {
      if (this.src.kind === "ais") await this.aisTick();
      else if (now >= this.until) await this.tick();
    } catch (e) { console.log(`hub ${this.src.key} tick failed: ${e.message || e}`); }
    await this.schedule();
  }

  // ---------------------------------------------------------------- polling sources (transit, air, roads)
  tick() {
    if (this.inflight) return this.inflight;
    this.inflight = (async () => {
      const t = Date.now();
      this.snap = { ...(this.snap || {}), tried: t };
      try {
        const r = await this.poll(t);
        this.snap = { ...this.snap, ...r, fetched: Math.floor(t / 1000), tried: t, error: null, last_error: null, via: "hub", budgetOut: false };
        this.until = 0;
        if (r.error) this.snap.error = r.error;   // a budgeted agency without its key: an empty body, marked so it never reads LIVE
        if (r.until) this.until = r.until;
        if (this.src.kind === "air") this.airTracks(r.data);
      } catch (e) {
        // an edge location's fresh answer (POST /put) stays good while the DO's own call is refused: keep the reason apart
        const msg = String(e.message || e), edgeFresh = !e.budget && this.snap?.via === "edge" && this.snap.fetched && nowS() - this.snap.fetched <= this.every() * 2.5;
        this.snap = { ...this.snap, tried: t, error: edgeFresh ? null : msg, last_error: msg, budgetOut: !!e.budget };
        if (e.status === 429) this.until = t + (e.retryAfter || 60) * 1000;
        if (e.budget) this.until = nextUtcMidnight(t) + 1000;   // the pool is used up: nothing more today
        console.log(`hub ${this.src.key} upstream error: ${this.snap.error}`);
      }
      await this.save(false);
    })().finally(() => { this.inflight = null; });
    return this.inflight;
  }

  // ---- tracks (/track.json): where each vehicle has been, a point per TRACK_STEP_S at most, for TRACK_S
  trackPush(id, lon, lat, t) {
    if (!id || lon == null || lat == null || !t) return;
    const h = (this.tracks[id] ||= []), l = h[h.length - 1];
    if (l && (t - l[2] < TRACK_STEP_S || (Math.abs(l[0] - lon) < 2e-4 && Math.abs(l[1] - lat) < 2e-4))) return;
    h.push([lon, lat, t]);
    while (h.length > TRACK_N || t - h[0][2] > TRACK_S) h.shift();
  }
  trackPrune() {
    const t = nowS();
    for (const [id, h] of Object.entries(this.tracks)) if (!h.length || t - h[h.length - 1][2] > TRACK_S) delete this.tracks[id];
  }
  airTracks(d) {
    for (const a of d?.aircraft || []) if (a.hex) this.trackPush(a.hex, a.lon, a.lat, (d.as_of_epoch || nowS()) - (a.seen || 0));
    this.trackPrune();
  }

  meta() { return { key: this.src.key, lastReq: this.lastReq, until: this.until, calls: this.polls }; }

  async save(force) {
    const now = Date.now();
    if (!force && now - this.savedAt < SAVE_MS) { await this.state.storage.put("meta", this.meta()).catch(() => {}); return; }   // small: keeps lastReq and the call count across restarts
    this.savedAt = now;
    const puts = { meta: this.meta() };
    if (this.snap) puts.snap = this.src.kind === "air" && this.snap.data ? { ...this.snap, data: packAir(this.snap.data) } : this.snap;
    if (this.src.kind === "ais") puts.ais = { ships: this.ships, statics: this.statics };
    await this.state.storage.put(puts).catch((e) => console.log(`hub ${this.src.key} save failed: ${e.message || e}`));
  }

  async poll(t) {
    const s = this.src;
    if (s.kind === "air") {
      const data = await countedPoint(this.env, s, (b) => { this.bud = b; }, () => { this.polls++; });
      return { data, asOf: data.as_of_epoch };
    }
    if (s.kind === "roads") { this.polls++; const data = await fetchEvents(s.bbox); return { data, asOf: data.fetched_epoch }; }
    if (s.kind === "transit") return this.pollTransit(t);
    throw new Error("not a polled source");
  }

  async pollTransit(t) {
    const a = AGENCIES[this.src.agency], id = this.src.agency;
    if (a.budget) return pollBudgeted(this, a, t, { vehicles: decodeVehicles, alerts: decodeAlerts });   // translink.js
    const pb = async (feed) => {
      this.polls++;
      const u = feedUrl(a, feed, this.env); if (!u) throw Object.assign(new Error(`${feed} needs the ${a.keyEnv} secret`), { status: 503 });
      const up = await fetch(u, { headers: { ...UA, ...feedHeaders(a, this.env) }, redirect: "follow" });
      if (up.status === 429) throw Object.assign(new Error(`${feed} rate limit (429)`), { status: 429, retryAfter: +up.headers.get("Retry-After") || 60 });
      if (!up.ok) throw Object.assign(new Error(`upstream ${feed} returned ${up.status}`), { status: up.status });
      return new Uint8Array(await up.arrayBuffer());
    };
    const soft = (p) => p.catch((e) => { if (e.status === 429) throw e; return null; });   // trips/alerts failing doesn't sink the vehicles
    const prev = this.snap?.data || {};
    const wantAlerts = a.feeds.alerts && (!prev.alerts || t / 1000 - (prev.alerts.fetched_epoch || 0) >= CLOCK_S.alerts - 5);
    const [vp, tu, al] = await Promise.all([a.feeds.vehicles ? pb("vehicles") : null, a.feeds.trips ? soft(pb("trips")) : null, wantAlerts ? soft(pb("alerts")) : null]);
    const fetched = Math.floor(t / 1000), credit = a.credit;
    let vehicles = prev.vehicles || null;
    if (vp) {
      const V = decodeVehicles(a, vp, null, null);
      // each trip's current delay (as /victoria/vehicles.json has it): the first stop-time update still ahead
      const delay = new Map();
      if (tu) for (const e of decodeFeed(tu, { only: "trip_update" }).entities) {
        const tr = e.trip_update; if (!tr?.trip?.trip_id) continue;
        const st = tr.stop_time_update[0], d = tr.delay ?? st?.arrival?.delay ?? st?.departure?.delay;
        if (d != null) delay.set(tr.trip.trip_id, d);
      }
      for (const v of V.vehicles) v.delay_s = v.trip && delay.has(v.trip) ? delay.get(v.trip) : null;
      vehicles = { agency: id, fetched_epoch: fetched, ...V, credit };
      this.raw.vehicles = vp;
    }
    if (tu) this.raw.trips = tu;
    let alerts = prev.alerts || null;
    if (al) { alerts = { agency: id, fetched_epoch: fetched, ...decodeAlerts(a, al, null), credit }; this.raw.alerts = al; }
    if (!vp && !a.feeds.vehicles) vehicles = { agency: id, fetched_epoch: fetched, as_of_epoch: null, count: 0, vehicles: [], credit };
    if (!vehicles) throw new Error("no vehicle feed answered");
    return { data: { vehicles, alerts }, asOf: vehicles.as_of_epoch };
  }

  // ---------------------------------------------------------------- AIS: one persistent websocket
  ensureSocket() {
    if (this.ws || this.connecting || Date.now() < this.reconnectAt || this.sleeping) return this.connecting;
    const key = this.env.AISSTREAM_API_KEY, box = allBoxes();   // every area's box on this one socket
    if (!key) return null;
    this.connecting = (async () => {
      try {
        this.polls++;
        const ws = await openWS();
        ws.addEventListener("message", (ev) => this.onAIS(ev, ws));
        ws.addEventListener("close", () => this.dropSocket(ws, "aisstream closed the stream"));
        ws.addEventListener("error", () => this.dropSocket(ws, "aisstream connection error"));
        ws.send(subscription(key, box));
        this.ws = ws; this.wsSince = Date.now(); this.lastPos = this.lastPos || 0;
        console.log(`hub ${this.src.key} websocket open`);
      } catch (e) { this.backoff(this.clean(e.message || e)); }
      finally { this.connecting = null; }
    })();
    return this.connecting;
  }

  clean(msg) { const k = this.env.AISSTREAM_API_KEY; let s = String(msg); if (k) s = s.split(k).join("<key>"); return s.slice(0, 200); }

  async onAIS(ev, ws) {
    // aisstream sends binary frames; with a recent compatibility date they arrive as Blob unless binaryType is set
    // (openWS sets "arraybuffer"), so accept all three forms and count anything that still doesn't parse
    let m; this.msgs++;
    try { const d = ev.data; m = JSON.parse(typeof d === "string" ? d : new TextDecoder().decode(typeof Blob !== "undefined" && d instanceof Blob ? await d.arrayBuffer() : d)); }
    catch { this.badMsgs++; return; }
    if (m.error) {   // e.g. a bad key: stop hammering, try again in 10 min
      if (this.ws === ws) this.ws = null;
      try { ws.close(1000, "error"); } catch { /* gone */ }
      this.aisErr = `aisstream: ${this.clean(m.error)}`; this.reconnectAt = Date.now() + 600000;
      return;
    }
    if (mergeMessage(this.ships, m)) {
      this.heard++; this.lastPos = Date.now(); this.fails = 0; this.aisErr = null;
      const id = String(m.MetaData?.MMSI ?? m.MetaData?.mmsi ?? ""), s = this.ships[id];
      if (s) this.trackPush(id, s.lon, s.lat, s.t);
    }
  }

  dropSocket(ws, why) { if (this.ws !== ws) return; this.ws = null; if (!this.sleeping) this.backoff(why); }
  backoff(why) {
    this.fails++; this.aisErr = why;
    this.reconnectAt = Math.max(this.reconnectAt, Date.now() + Math.min(300000, 5000 * 2 ** (this.fails - 1)));   // 5 s, 10 s … 5 min
    console.log(`hub ${this.src.key} websocket down (${why}); retry in ${Math.round((this.reconnectAt - Date.now()) / 1000)} s`);
  }

  async aisTick() {
    if (this.ws && this.lastPos && Date.now() - Math.max(this.lastPos, this.wsSince) > AIS_SILENT_MS) {   // open but silent: reopen
      const ws = this.ws; this.ws = null;
      try { ws.close(1000, "silent"); } catch { /* gone */ }
    }
    this.ensureSocket();
    this.aisSnap();
    this.trackPrune();
    await this.save(false);
  }

  aisSnap() {
    const now = Date.now();
    if (this.snap?.builtAt && now - this.snap.builtAt < 2000) return;
    const down = !this.ws && (!this.lastPos || now - this.lastPos > 120000);
    const err = down ? this.aisErr || "not connected" : null;
    const secs = this.ws ? Math.round((now - this.wsSince) / 1000) : 0;
    const data = aisSnapshot(this.src.area, this.ships, this.statics, this.heard, secs, err);
    this.heard = 0;
    this.snap = { data, asOf: data.as_of_epoch, fetched: this.lastPos ? Math.floor(this.lastPos / 1000) : null, tried: now, builtAt: now, error: err };
  }

  // ---------------------------------------------------------------- what a request gets back
  view() {
    const k = this.src.kind, served = nowS();
    if (k === "ais") this.aisSnap();
    const part = (name, every, d, fetched, asOf, error) => {
      const age = fetched ? served - fetched : null;
      const stale = !fetched || !!error || age > every * 2.5 + 5;
      return { asOf: asOf ?? null, fetched: fetched ?? null, served, age_s: age, every_s: every, stale, error: error || null,
        polls: this.polls, data: d && age != null && age <= MAX_AGE_S[name] ? d : null };
    };
    const snap = this.snap || {};
    let parts;
    if (k === "transit") {
      const al = snap.data?.alerts;
      parts = { transit: part("transit", this.budgeted() ? this.every() : CLOCK_S.transit, snap.data?.vehicles, snap.fetched, snap.asOf, snap.error),
        alerts: part("alerts", this.budgeted() ? tlClock(this, "alerts") : CLOCK_S.alerts, al, al?.fetched_epoch, al?.as_of_epoch, al ? null : snap.error) };
    } else if (k === "air") {
      const out = this.airOut(), every = Math.min(this.every(), REPORT_EVERY_MAX_S), b = this.bud && this.bud.day === utcDay() ? this.bud : null;
      const p = part("air", every, snap.data, snap.fetched, snap.asOf, snap.error);
      if (out) {   // used up: the last snapshot, marked stale, until 00:00 UTC
        if (snap.data && !p.data) p.data = snap.data;
        p.stale = true; p.error ||= `the day's adsb.lol allowance for ${this.src.pool === "cities" ? "the city pool" : this.src.name} is used up; next update after 00:00 UTC`;
      }
      parts = { air: { ...p, zone: this.src.id, zone_name: this.src.name, zone_kind: this.src.src, pool: this.src.pool, budget: b?.budget ?? null, used: b?.used ?? null,
        budget_out: out, retry_s: this.until > Date.now() ? Math.ceil((this.until - Date.now()) / 1000) : 0, via: snap.via || "hub", last_error: snap.last_error || snap.error || null } };
    }
    else if (k === "ais") parts = { ais: part("ais", CLOCK_S.ais, snap.data, snap.fetched ?? (snap.data?.count ? snap.data.as_of_epoch : null), snap.asOf, snap.error) };
    else parts = { roads: part("roads", CLOCK_S.roads, snap.data, snap.fetched, snap.asOf, snap.error) };
    return { key: this.src.key, kind: k, upstream_calls: this.polls, was_idle: this.wasIdle, fast: k === "air" ? Date.now() < this.fastUntil : undefined,
      socket: k === "ais" ? (this.ws ? "open" : "closed") : undefined, msgs: k === "ais" ? this.msgs : undefined, bad_msgs: k === "ais" ? this.badMsgs : undefined, parts };
  }
}

// ------------------------------------------------------------------ counted adsb.lol calls (DO polls and edge refreshes)
const budgetStub = (env) => env.HUB.get(env.HUB.idFromName(BUDGET_KEY));
async function budgetCall(env, path, pool, n) {
  const r = await budgetStub(env).fetch(`https://hub${path}?key=${encodeURIComponent(BUDGET_KEY)}&pool=${encodeURIComponent(pool)}${n != null ? `&n=${n}` : ""}`);
  if (!r.ok) throw new Error(`budget ${r.status}`);
  return r.json();
}
/** one counted call for an air source: take a call from its pool first (none left: throw, marked budget), make it, then
 *  settle what was really spent (a retry inside race() costs one more; a call that never reached adsb.lol is given back).
 *  onBudget(b) gets the pool's count ({ day, used, budget, left }); onCall() runs once the call is allowed. */
export async function countedPoint(env, src, onBudget, onCall) {
  const t = await budgetCall(env, "/take", src.pool);
  onBudget?.(t);
  if (!t.ok) throw Object.assign(new Error(`the day's adsb.lol allowance for ${src.pool === "cities" ? "the city pool" : src.name} (${t.budget} calls) is used up; next update after 00:00 UTC`), { budget: true });
  onCall?.();
  const stats = {};
  try { return await fetchPoint(src.lat, src.lon, src.r, env, stats); }
  finally {
    const extra = (stats.adsb_lol || 0) - 1;
    if (extra) { try { onBudget?.(await budgetCall(env, "/add", src.pool, extra)); } catch (e) { console.log(`hub budget settle failed: ${e.message || e}`); } }
  }
}

// ------------------------------------------------------------------ Worker side
async function edge(keyURL, ctx, make) {
  const cache = globalThis.caches?.default, key = new Request(keyURL);
  const hit = cache && (await cache.match(key).catch(() => null));
  if (hit) return hit;
  const res = await make();
  const ttl = +(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "")?.[1] || 0);
  if (cache && res.status === 200 && ttl > 0) ctx?.waitUntil?.(cache.put(key, res.clone()).catch(() => {}));
  return res;
}
const withH = (res, h) => { const r = new Response(res.body, res); for (const [k, v] of Object.entries(h)) r.headers.set(k, v); return r; };
const jsonRes = (body, ttl, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": ttl > 0 ? `public, max-age=${ttl}` : "no-store", ...extra } });

/** age_s and stale as of now (a source answer may have waited in the edge cache until its next poll) */
function restamp(p, served = nowS()) {
  if (!p) return p;
  const age = p.fetched ? served - p.fetched : null;
  return { ...p, served, age_s: age, stale: !p.fetched || !!p.error || age > p.every_s * 2.5 + 5 };
}

/** one source's view from its DO, through the location's cache until its next poll */
async function source(env, ctx, key, fast) {
  const res = await edge(`https://hub.cache/src/${encodeURIComponent(key)}${fast ? "?fast=1" : ""}`, ctx, async () => {
    const stub = env.HUB.get(env.HUB.idFromName(key));
    const r = await stub.fetch(`https://hub/get?key=${encodeURIComponent(key)}${fast ? "&fast=1" : ""}`);
    const ttl = +r.headers.get("X-Hub-TTL") || 1;
    return new Response(await r.text(), { status: r.status, headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}` } });
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `hub ${res.status}`);
  const v = await res.json(), served = nowS();
  for (const k of Object.keys(v.parts || {})) v.parts[k] = restamp(v.parts[k], served);
  return v;
}
async function rawFeed(env, ctx, agency, feed, ttl) {
  const key = `transit:${agency}`;
  return edge(`https://hub.cache/raw/${agency}/${feed}`, ctx, async () => {
    const r = await env.HUB.get(env.HUB.idFromName(key)).fetch(`https://hub/raw?key=${encodeURIComponent(key)}&feed=${feed}`);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `hub ${r.status}`);
    return new Response(r.body, { headers: { "Content-Type": "application/x-protobuf", "Cache-Control": `public, max-age=${Math.min(ttl, +r.headers.get("X-Hub-TTL") || ttl)}` } });
  });
}

const HUB_AGENCIES = new Set(Object.values(SETS).map((s) => s.transit));
/** a zone or city snapshot cut down to a circle (the same body /air/point.json sends) */
function airCut(d, lat, lon, r) {
  const list = within(d.aircraft, lat, lon, r);
  return { ...d, lat, lon, r_nm: r, count: list.length, aircraft: list };
}
/** /air/point.json outside every zone and city */
const uncoveredBody = (p) => ({ as_of_epoch: nowS(), served_epoch: nowS(), lat: p.lat, lon: p.lon, r_nm: p.r, count: 0, aircraft: [], uncovered: true, stale: false,
  note: COVER_NOTE, zones: Object.values(AIR_SOURCES).map((x) => ({ id: x.id, kind: x.kind, name: x.name, lat: x.lat, lon: x.lon, r_nm: x.r })), credit: AIR_CREDIT.adsb_lol });
const HUB_BOXES = [...new Set(Object.values(SETS).map((s) => s.roads))];
const inBox = (inner, outer) => { const a = inner.split(",").map(Number), b = outer.split(",").map(Number); return a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3]; };
function geoBox(g) {   // [w, s, e, n] of a GeoJSON geometry
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const walk = (c) => { if (typeof c?.[0] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else if (Array.isArray(c)) c.forEach(walk); };
  walk(g?.coordinates ?? g?.geometries?.map((x) => x.coordinates));
  return w <= e ? [w, s, e, n] : null;
}
function vehicleFilter(a, route, bbox) {
  return (v) => (!bbox || (v.lon >= bbox[0] && v.lon <= bbox[2] && v.lat >= bbox[1] && v.lat <= bbox[3])) && (!route || v.route === route || v.route_id === route);
}

/** a stale aircraft part, refreshed from this edge location (its own outgoing IP) and handed to the DO: at most once per
 *  EDGE_AIR_LOCK_S per location and source (a 429 holds it for the Retry-After), run after the /live answer has gone
 *  (waitUntil). The call is taken from the source's pool first (countedPoint), so an edge never spends the key uncounted. */
async function edgeAir(env, key) {
  const cache = globalThis.caches?.default, src = parseKey(key);
  if (!cache || src?.kind !== "air") return;
  const lock = new Request(`https://hub.cache/edge-air-lock/${src.id}`);
  if (await cache.match(lock).catch(() => null)) return;
  const hold = (s) => cache.put(lock, new Response("1", { headers: { "Cache-Control": `public, max-age=${s}` } })).catch(() => {});
  await hold(EDGE_AIR_LOCK_S);
  try {
    let bud = null;
    const data = await countedPoint(env, src, (b) => { bud = b; });
    await env.HUB.get(env.HUB.idFromName(key)).fetch(`https://hub/put?key=${encodeURIComponent(key)}`, { method: "POST", body: JSON.stringify({ data, bud }) });
    await cache.delete(new Request(`https://hub.cache/src/${encodeURIComponent(key)}`)).catch(() => {});
    await cache.delete(new Request(`https://hub.cache/src/${encodeURIComponent(key)}?fast=1`)).catch(() => {});
  } catch (e) {
    if (e.budget) await hold(600);
    else if (e.status === 429) await hold(Math.max(EDGE_AIR_LOCK_S, Math.min(600, e.retryAfter || 120)));
    console.log(`hub edge air ${src.id} failed: ${e.message || e}`);
  }
}

/** GET /track.json?set=&part=air|ais&id= : where one aircraft (hex) or ship (MMSI) has been, from the set's source */
async function track(url, env, ctx) {
  const q = url.searchParams, set = SETS[(q.get("set") || "").toLowerCase()], part = q.get("part");
  const id = String(q.get("id") || "").toLowerCase().replace(/[^0-9a-z]/g, "").slice(0, 12);
  if (!set || !id || (part !== "air" && part !== "ais") || (part === "ais" && !env.AISSTREAM_API_KEY)) return jsonRes({ error: "set, part=air|ais and id needed" }, 0, 400);
  const key = sourceOf(set, part);
  return edge(`https://hub.cache/track/${encodeURIComponent(key)}/${id}`, ctx, async () => {
    const r = await env.HUB.get(env.HUB.idFromName(key)).fetch(`https://hub/track?key=${encodeURIComponent(key)}&id=${id}`);
    return jsonRes(await r.json(), 15);
  });
}

/** GET /live */
async function live(url, env, ctx) {
  const res = await liveAnswer(url, env, ctx);
  // the aircraft part stale (the DO's own calls refused): refresh it from here once the answer has gone
  if (env.HUB && ctx?.waitUntil && res.status === 200) {
    const set = SETS[(url.searchParams.get("set") || "").toLowerCase()];
    try { const air = (await res.clone().json()).parts?.air; if (set && air?.stale && !air.budget_out) ctx.waitUntil(edgeAir(env, airKey(set))); } catch { /* not JSON */ }
  }
  return res;
}
async function liveAnswer(url, env, ctx) {
  const q = url.searchParams, id = (q.get("set") || "").toLowerCase(), set = SETS[id];
  if (!set) return jsonRes({ error: "unknown set", sets: Object.keys(SETS) }, 0, 404);
  const want = q.get("parts") ? [...new Set(q.get("parts").split(",").map((s) => s.trim()))].filter((p) => PARTS.includes(p)) : PARTS;
  if (!want.length) return jsonRes({ error: `parts: any of ${PARTS.join(",")}` }, 0, 400);
  const fastAir = (q.get("fast") || "").split(",").includes("air") && want.includes("air");
  const debug = q.get("debug") === "1";   // adds each source's call count and wake state (for tests)
  return edge(`https://hub.cache/live/${id}?parts=${want.join(",")}&fast=${fastAir ? 1 : 0}${debug ? "&debug=1" : ""}`, ctx, async () => {
    const keys = [...new Set(want.map((p) => sourceOf(set, p)))];
    const views = await Promise.all(keys.map(async (k) => {
      if (k.startsWith("ais:") && !env.AISSTREAM_API_KEY) return [k, { parts: { ais: { asOf: null, fetched: null, served: nowS(), age_s: null, every_s: CLOCK_S.ais, stale: true,
        error: "live ships are not set up on this relay (no AISSTREAM_API_KEY secret)", data: { area: set.ais, needs_key: true, count: 0, ships: [], credit: AIS_CREDIT } } } }];
      try { return [k, await source(env, ctx, k, fastAir && k.startsWith("air:"))]; } catch (e) { return [k, { error: String(e.message || e) }]; }
    }));
    const byKey = Object.fromEntries(views), served = nowS(), parts = {};
    for (const p of want) {
      const v = byKey[sourceOf(set, p)];
      parts[p] = v?.parts?.[p] ? { ...v.parts[p], served } : { asOf: null, fetched: null, served, age_s: null, stale: true, error: v?.error || "unavailable", data: null };
      // the zone holds every aircraft within 250 nm: send only the set's own circle (sets.js air)
      if (p === "air" && parts.air.data) parts.air.data = airCut(parts.air.data, ...set.air);
      // the one AIS socket holds every area: send only the set's own area (sets.js ais)
      if (p === "ais" && parts.ais.data && !parts.ais.data.needs_key) parts.ais.data = cutArea(parts.ais.data, set.ais);
    }
    const body = { set: id, name: set.name, region: set.region, ll: set.ll, served_epoch: served, parts };
    if (debug) body.sources = Object.fromEntries(views.map(([k, v]) => [k, { upstream_calls: v.upstream_calls, was_idle: v.was_idle, fast: v.fast, socket: v.socket, msgs: v.msgs, bad_msgs: v.bad_msgs, error: v.error }]));
    return jsonRes(body, LIVE_CACHE_S);
  });
}

/**
 * Hub-served routes. Returns a Response, or null to let index.js's old per-request routes answer (no HUB binding, a
 * path or place the hub doesn't cover, or the hub failing: the old routes are the fallback).
 */
export async function hubRoute(req, url, env, ctx, h) {
  if (!env?.HUB) return null;
  const [, system, a, b] = url.pathname.split("/"), q = url.searchParams;
  try {
    if (system === "live") return withH(await live(url, env, ctx), h);
    if (system === "track.json") return withH(await track(url, env, ctx), h);

    if (system === "rt" && HUB_AGENCIES.has(a) && b) {
      const ag = AGENCIES[a];
      if (b.endsWith(".pb") && ["vehicles", "trips", "alerts"].includes(b.slice(0, -3)) && ag.feeds[b.slice(0, -3)]) return withH(await rawFeed(env, ctx, a, b.slice(0, -3), ag.ttl), h);
      if (b !== "vehicles.json" && b !== "alerts.json") return null;
      const res = await edge(`https://hub.cache/rt${url.pathname}${url.search}`, ctx, async () => {
        const v = await source(env, ctx, `transit:${a}`), part = v.parts[b === "vehicles.json" ? "transit" : "alerts"];
        if (!part.data) throw new Error(part.error || "no data");
        const route = q.get("route")?.replace(/[^0-9A-Za-z_. -]/g, "").slice(0, 40) || null;
        if (b === "alerts.json") {
          const list = part.data.alerts.filter((x) => !route || x.routes.includes(route) || x.route_ids.includes(route));
          return jsonRes({ ...part.data, count: list.length, alerts: list }, ag.ttl);
        }
        const list = part.data.vehicles.filter(vehicleFilter(ag, route, parseBbox(q.get("bbox"))));
        return jsonRes({ ...part.data, count: list.length, vehicles: list }, ag.ttl);
      });
      return withH(res, h);
    }

    if (system === "air" && a === "point.json") {
      const p = snapPoint(q.get("lat"), q.get("lon"), q.get("r"));
      if (!p) return null;
      const c = coverFor(p.lat, p.lon, p.r);
      // outside every zone and city: no live aircraft, no upstream call
      if (!c) return withH(jsonRes(uncoveredBody(p), 3600), h);
      const v = await source(env, ctx, `air:${c.id}`), part = v.parts.air;
      // the zone's or city's snapshot cut down to the circle asked for, stale or not (the relay's own last copy is the
      // fallback now; it never asks upstream per request)
      const d = part.data ? airCut(part.data, p.lat, p.lon, p.r) : { as_of_epoch: part.asOf, lat: p.lat, lon: p.lon, r_nm: p.r, count: 0, aircraft: [], credit: AIR_CREDIT.adsb_lol };
      const body = { ...d, served_epoch: nowS(), cache: "hub", every_s: part.every_s, age_s: part.age_s, stale: !!part.stale || !part.data, error: part.error || (part.data ? undefined : "no snapshot yet"),
        zone: part.zone, zone_name: part.zone_name, zone_kind: part.zone_kind, budget: part.budget, used: part.used, budget_out: part.budget_out };
      return withH(jsonRes(body, Math.max(1, Math.min(15, part.every_s || 15))), h);
    }

    if (system === "ais" && a?.endsWith(".json")) {
      const area = a.slice(0, -5);
      if (!AIS_AREAS[area] || !env.AISSTREAM_API_KEY) return null;
      const v = await source(env, ctx, AIS_KEY), part = v.parts.ais;
      if (!part.data) return null;
      return withH(jsonRes({ ...cutArea(part.data, area), served_epoch: nowS() }, 30), h);
    }

    if (system === "drivebc" && a === "events.json") {
      const bb = drivebcBox(q), outer = bb && HUB_BOXES.find((o) => inBox(bb, o));
      if (!outer) return null;
      const res = await edge(`https://hub.cache/drivebc/${bb}`, ctx, async () => {
        const v = await source(env, ctx, `roads:${outer}`), part = v.parts.roads;
        if (!part.data) throw new Error(part.error || "no data");
        // strict overlap with the asked box; Open511's own match is a little looser at the edges (2026-11-15: one point 0.11°
        // outside the box came back), so an answer can differ from the old route by an event or two far from the place
        const [w, s, e, n] = bb.split(",").map(Number);
        const list = part.data.events.filter((x) => { const g = geoBox(x.geography); return !g || (g[0] <= e && g[2] >= w && g[1] <= n && g[3] >= s); });
        return jsonRes({ fetched_epoch: part.data.fetched_epoch, bbox: bb, count: list.length, events: list, credit: part.data.credit }, 30);
      });
      return withH(res, h);
    }
  } catch (e) {
    if (system === "live") return withH(jsonRes({ error: String(e.message || e) }, 0, 502), h);
    console.log(`hub route ${url.pathname} fell back: ${e.message || e}`);
    return null;
  }
  return null;
}
