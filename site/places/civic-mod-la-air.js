// Open Places · Los Angeles: Airport Status on the Air Traffic page (FAA National Airspace System status, through the relay's
// /faa/status.json; workers/bct-relay/src/faa.js turns the FAA's XML, which has no CORS headers, into small JSON). Ground
// stops, ground delay programs, arrival / departure delays and closures at LAX and the other LA-area airports, polled
// every 5 min while the page is open. US government data (public domain); not for flight planning.
// A NOTAM that closes a field only to some traffic ("CLSD TO NON SKED TRANSIENT GA") is shown as a restriction for
// private flights, never as a closure, and its raw text (with operators' phone numbers) is not shown.
// LA's aircraft stay in the relay's city pool (Air Traffic itself is unchanged); this only adds the panel.
import { el } from "../src/shared/ui.js";
import { relayURL } from "../src/shared/relay.js";
import { chainOf } from "./civic-data.js";
import { float } from "./civic-float.js";
import "./civic-mod-la.css";

const AIRPORTS = [["LAX", "Los Angeles International"], ["BUR", "Hollywood Burbank"], ["LGB", "Long Beach"], ["SNA", "John Wayne (Orange County)"], ["ONT", "Ontario International"], ["VNY", "Van Nuys"]];
const CREDIT = "FAA National Airspace System status (public domain), via the Open Places relay. Not for flight planning.";
const EVERY = 5 * 60e3, IDLE = 3 * 60e3;
const inLA = (ctx) => !!ctx?.place && chainOf(ctx.place).some((n) => n.id === "la");
const st = { data: null, err: null, at: 0, busy: false, timer: 0, asked: 0, ctx: null };

async function load() {
  if (st.busy) return;
  st.busy = true;
  try {
    const base = relayURL(); if (!base) throw new Error("no relay configured");
    const r = await fetch(`${base}/faa/status.json?airports=${AIRPORTS.map((a) => a[0]).join(",")}`, { cache: "no-store" });
    if (r.status === 404) throw Object.assign(new Error("FAA airport status needs the relay update (owner redeploy)"), { relay: true });
    if (!r.ok) throw new Error(`relay ${r.status}`);
    st.data = await r.json(); st.err = null; st.at = Date.now();
  } catch (e) { st.err = e; console.warn("[open-places] FAA status:", e?.message || e); }
  finally { st.busy = false; st.ctx?.refresh?.(); }
}
function touch(ctx) {
  if (ctx?.refresh) st.ctx = ctx;
  st.asked = Date.now();
  if (!st.at && !st.busy && !st.err) load();
  if (!st.timer) st.timer = setInterval(() => {
    if (Date.now() - st.asked > IDLE) { clearInterval(st.timer); st.timer = 0; return; }
    if (!document.hidden && Date.now() - st.at >= EVERY - 2000) load();
  }, 30e3);
}

const SEV = { ground_stop: 3, closure: 3, ground_delay: 2, delay: 2, restriction: 0, other: 1 };
const range = (x) => (x.min && x.max ? `${x.min.replace(/ minutes?/, "")}–${x.max}` : x.avg ? `average ${x.avg}` : x.max ? `up to ${x.max}` : "");
/** one FAA item as a plain line */
function line(x) {
  if (x.kind === "ground_stop") return `Ground stop${x.end_time ? ` until ${x.end_time}` : ""}${x.reason ? ` (${x.reason.toLowerCase()})` : ""}`;
  if (x.kind === "ground_delay") return `Ground delay program${range(x) ? `, ${range(x)}` : ""}${x.reason ? ` (${x.reason.toLowerCase()})` : ""}`;
  if (x.kind === "delay") return `${x.flow === "arrival" ? "Arrival" : x.flow === "departure" ? "Departure" : "Arrival and departure"} delays${range(x) ? ` ${range(x)}` : ""}${x.trend ? `, ${x.trend.toLowerCase()}` : ""}`;
  if (x.kind === "closure") return `Closed${x.reopen ? ` until ${x.reopen.replace(/\.$/, "")}` : ""}`;
  if (x.kind === "restriction") return /NON SKED TRANSIENT GA/i.test(x.reason || "") ? "Closed to unscheduled private flights without a reservation (NOTAM); airlines unaffected" : "Restricted for some traffic (NOTAM); airlines unaffected";
  return x.reason ? x.reason.slice(0, 80) : "Status reported";
}
/** the LA airports' FAA status: [{ code, name, items, sev }] or { err } or null */
export function faaNeed(ctx) {
  if (!inLA(ctx)) return null;
  touch(ctx);
  if (!st.data) return st.err ? { err: st.err } : null;
  return AIRPORTS.map(([code, name]) => { const items = st.data.items.filter((x) => x.arpt === code); return { code, name, items, sev: Math.max(0, ...items.map((x) => SEV[x.kind] ?? 1)) }; });
}
const foot = (text) => el("div", { class: "civ-fp-foot" }, el("span", { title: text }, text));
/** the Airport Status panel for the Air Traffic stage (null outside LA) */
export function faaPanel(ctx) {
  if (!inLA(ctx)) return null;
  const d = faaNeed(ctx), body = el("div", { class: "civ-fp-body la-faa" });
  if (!d || d.err) body.append(el("p", { class: "note civ-empty" }, d?.err ? (d.err.relay ? "FAA airport status comes through the relay's new route, which goes live once the owner redeploys it." : `The FAA status didn't load (${d.err.message || d.err}); trying again in 5 min.`) : "Loading the FAA's airport status…"), foot(CREDIT));
  else {
    const bad = d.filter((a) => a.sev >= 2).length;
    body.append(el("p", { class: "la-faa-lead" }, bad ? `${bad} of ${d.length} LA-area airports with delays or a stop now.` : "No delays or ground stops at LA-area airports now."),
      el("div", { class: "la-faa-rows" }, ...d.map((a) => el("div", { class: "la-faa-row", "data-sev": a.sev, title: a.items.map(line).join("\n") || "No FAA delays reported" },
        el("i"), el("b", {}, a.code), el("span", {}, a.name), el("em", {}, a.items.length ? a.items.map(line).join("; ") : "No delays")))),
      el("p", { class: "note" }, `FAA status as of ${st.data.update ? new Date(st.data.update.replace(/ GMT$/, "Z").replace(/^\w+ (\w+ \d+) ([\d:]+) (\d+)Z$/, "$1 $3 $2 GMT")).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }) : "just now"}; checked every 5 min.`),
      foot(CREDIT));
  }
  return { id: "la-faa", title: "Airport Status", place: "right", el: float(body, "air:la-faa") };
}
