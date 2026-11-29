// Open Places · Toronto transit pages (place `toronto`):
//   Subway Status (leaf `subway`, Getting Around): each TTC rapid-transit line (1, 2, 4, 5, 6) and its service now, from
//     the TTC's GTFS-Realtime service alerts through the relay (/rt/ttc/alerts.json, the agency feed the Transit page
//     already uses); disrupted stretches drawn on the map between the stations an alert names; station elevators out of
//     service. TTC open data licence (City of Toronto Open Government Licence), credited, no TTC marks.
//   Island Ferry, live (wraps the published forecast leaf `ferry`): Toronto Island ferry tickets sold and redeemed in
//     15-minute counts, through the relay's /toronto/ferry.json (OGL-Toronto). The City posts the counts a few hours
//     behind, so the page shows how old the latest count is.
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { relayURL } from "../src/shared/relay.js";
import * as TR from "../src/blink/transit.js";
import { isTor, ttlGet, torLive, fc, pt, ln, tClock, tDay, ago, foot, addTorAlerts, TZ } from "./civic-mod-toronto.js";

// ================================================================== Subway Status
const LINES = [["1", "Line 1 Yonge-University"], ["2", "Line 2 Bloor-Danforth"], ["4", "Line 4 Sheppard"], ["5", "Line 5 Eglinton"], ["6", "Line 6 Finch West"]];
const LINE_NAME = Object.fromEntries(LINES);
const TTC_CREDIT = "TTC service alerts (GTFS-Realtime) and timetable, City of Toronto Open Government Licence.";
const norm = (s) => String(s || "").toLowerCase().replace(/\bst\.?\b/g, "st").replace(/[^a-z0-9]/g, "");

/** the rapid-transit lines with their shapes and stations (from the published TTC timetable) */
function network(ctx) {
  const c = ttlGet("tor:ttcnet", 864e5, async () => {
    const [net, stops] = await Promise.all([TR.loadNetwork("ttc"), TR.loadStops("ttc")]);
    const lines = new Map();
    for (const [id, name] of LINES) {
      const r = net.byId.get(id); if (!r) continue;
      const shape = r.d.map((x) => x.line).filter(Boolean).sort((a, b) => b.length - a.length)[0] || null;
      const st = new Map();
      for (const s of stops.list) {
        if (!s.serves.some((v) => v.route === r) || !/station/i.test(s.name)) continue;
        // "Lawrence Station", "Yonge St at Lawrence Ave … - Lawrence Station" → Lawrence
        const part = s.name.split(" - ").find((x) => /\bStation\b/i.test(x)), base = part?.replace(/\s*\bStation\b.*$/i, "").trim();
        const k = norm(base); if (k.length < 3) continue;
        const o =st.get(k) || { name: base, n: 0, lon: 0, lat: 0 };
        o.n++; o.lon += s.lon; o.lat += s.lat; st.set(k, o);
      }
      const stations = [...st.entries()].map(([k, o]) => ({ k, name: o.name, ll: [o.lon / o.n, o.lat / o.n] }));
      lines.set(id, { id, name, color: r.color, mode: r.mode, shape, stations });
    }
    return lines;
  }, ctx);
  return c;
}
const ttcAlerts = (ctx) => ttlGet("tor:ttcal", 60e3, () => TR.alerts("ttc"), ctx);

// an alert's text → its line, what it does to service, and the stations it names
const SEV_RULES = [[/no (subway |train )?service|suspended|closed between|service is not running|shuttle buses/i, 3, "Part closed"],
  [/bypass|not stopping|will not stop/i, 2, "Stations bypassed"], [/delay|slower|reduced speed|holding|longer wait|reduced service/i, 2, "Delays"]];
function readAlert(a) {
  const text = `${a.description || a.header || ""}`.trim();
  const lm = /^Line\s*(\d)\b[^:]*:\s*(.*)$/i.exec(text);
  if (lm) {
    const id = lm[1], body = lm[2];
    const rule = SEV_RULES.find(([re]) => re.test(body)) || [null, 1, "Notice"];
    const between = /between\s+(.+?)\s+and\s+(.+?)\s+stations?\b/i.exec(body), at = !between && /\bat\s+(.+?)\s+station\b/i.exec(body);
    return { kind: "line", line: id, sev: rule[1], label: rule[2], body, text, between: between ? [between[1], between[2]] : null, at: at ? at[1] : null, id: a.id };
  }
  const em = /^([^:]{2,40}):\s*(Elevator|Escalator)\b(.*)$/i.exec(text);
  if (em) return { kind: "access", station: em[1].trim(), what: em[2], body: `${em[2]}${em[3]}`.replace(/\s+[\w-]*ELV[\w-]*\s/i, " ").trim(), text, id: a.id };
  return null;
}
function findStation(line, name) {
  const k = norm(name); if (k.length < 3) return null;
  return line.stations.find((s) => s.k === k) || line.stations.find((s) => s.k.startsWith(k) || k.startsWith(s.k)) || null;
}
/** the stretch of a line's shape between two stations (nearest vertices) */
function stretch(line, a, b) {
  if (!line.shape || !a || !b) return null;
  const near = (ll) => d3.minIndex(line.shape, (p) => (p[0] - ll[0]) ** 2 + ((p[1] - ll[1]) * 1.4) ** 2);
  const i = near(a.ll), j = near(b.ll);
  return i === j ? null : line.shape.slice(Math.min(i, j), Math.max(i, j) + 1);
}

/** everything the page draws: { lines: [{ id, name, color, sev, label, alerts }], access, other, at, live } | { err } | null */
export function subwayNow(ctx) {
  const n = network(ctx), al = relayURL() ? ttcAlerts(ctx) : null;
  if (n.err) return { err: n.err };
  if (!n.data) return null;
  const read = (al?.data?.alerts || []).map(readAlert).filter(Boolean);
  const lines = LINES.filter(([id]) => n.data.has(id)).map(([id]) => {
    const L = n.data.get(id), xs = read.filter((x) => x.kind === "line" && x.line === id).sort((a, b) => b.sev - a.sev);
    for (const x of xs) {
      const a = x.between && findStation(L, x.between[0]), b = x.between && findStation(L, x.between[1]), s = x.at && findStation(L, x.at);
      x.geo = a && b ? stretch(L, a, b) : null; x.pts = [a, b, s].filter(Boolean);
    }
    return { ...L, alerts: xs, sev: xs[0]?.sev || 0, label: xs.length ? xs[0].label : "Good service" };
  });
  return { lines, access: read.filter((x) => x.kind === "access"), other: (al?.data?.alerts || []).length - read.length, at: al?.data?.as_of_epoch || al?.data?.fetched_epoch || null,
    live: !!al?.data, relay: !!relayURL(), err: al?.err || null, net: n.data };
}
const SEV_CSS = ["var(--sev-ok, var(--good, #2e9d5b))", "var(--sev-minor)", "var(--sev-moderate)", "var(--sev-major)"];

// ------------------------------------------------------------------ map
const LINES_L = { id: "tor-sub", title: "Subway lines", kind: "line", passive: true, color: "var(--ink)",
  data: (ctx) => { const d = subwayNow(ctx); if (!d?.lines) return null;
    return fc(d.lines.filter((l) => l.shape).map((l) => ln(l.shape, { id: `line-${l.id}`, title: l.name, color: l.color, w: l.mode === "subway" ? 5 : 4, op: 0.95 }))); } };
const DISRUPT = { id: "tor-subx", title: "Disrupted stretches", kind: "line", passive: true, color: "var(--sev-major)",
  data: (ctx) => { const d = subwayNow(ctx); if (!d?.lines) return null;
    return fc(d.lines.flatMap((l) => l.alerts.filter((x) => x.geo).map((x) => ln(x.geo, { id: x.id, title: `${l.name}: ${x.label}`, color: SEV_CSS[x.sev], w: 11, op: 0.55 })))); } };
const STATIONS = { id: "tor-stn", title: "Stations", icon: "train", color: "var(--ink)", kind: "circle", optional: true,
  data: (ctx) => { const d = subwayNow(ctx); if (!d?.lines) return null;
    const flagged = new Map();
    for (const l of d.lines) for (const x of l.alerts) for (const s of x.pts) flagged.set(s.k, { l, x });
    for (const a of d.access) flagged.has(norm(a.station)) || flagged.set(norm(a.station), { access: a });
    const seen = new Set();
    return fc(d.lines.flatMap((l) => l.stations.filter((s) => !seen.has(s.k) && seen.add(s.k)).map((s) => { const f = flagged.get(s.k), lift = d.access.filter((a) => norm(a.station) === s.k);
      return pt(s.ll, { id: `stn-${s.k}`, title: `${s.name} Station`, color: f?.x ? SEV_CSS[f.x.sev] : lift.length ? "var(--sev-minor)" : "var(--ink)", r: f?.x ? 7 : lift.length ? 5 : 3.2,
        sev: f?.x ? f.x.sev : 0, op: 1, body: f?.x ? f.x.body : lift.length ? lift.map((a) => a.body).join(" ") : "No alerts for this station.", meta: `${d.lines.filter((m) => m.stations.some((t) => t.k === s.k)).map((m) => m.name).join(" · ")} · TTC` }); }))); } };

// ------------------------------------------------------------------ panels
function lineRows(d) {
  return el("div", { class: "tor-rows" }, ...d.lines.map((l) => el("div", { class: "tor-row", title: l.alerts.map((x) => x.text).join("\n") || `${l.name}: no service alerts` },
    el("i", { class: "bar", style: `--kc:${l.color}` }),
    el("span", {}, el("b", {}, l.name), el("small", {}, l.alerts[0] ? l.alerts[0].body.replace(/\s*Thank you for your patience\.?/i, "") : "No alerts on this line")),
    el("em", l.sev ? { "data-sev": String(l.sev) } : { "data-ok": "" }, l.label))));
}
function statusPanel(ctx) {
  const d = subwayNow(ctx), body = el("div", { class: "civ-fp-body" });
  if (!d || d.err && !d.lines) body.append(el("p", { class: "note civ-empty" }, d?.err ? "Couldn't load the TTC lines." : "Loading the TTC lines…"));
  else {
    const bad = d.lines.filter((l) => l.sev >= 2).length;
    body.append(
      el("div", { class: "tor-big" }, el("b", {}, bad ? `${bad}` : "All"), el("span", {}, bad ? `line${bad === 1 ? "" : "s"} disrupted of ${d.lines.length}` : `${d.lines.length} lines running normally`)),
      lineRows(d),
      el("p", { class: "tor-note" }, !d.relay ? "Live alerts need the relay; showing the lines only." : d.live ? `TTC service alerts, live (checked every minute; feed time ${d.at ? tClock(d.at * 1000) : "unknown"}). A disrupted stretch is drawn between the stations an alert names.` : d.err ? "The TTC alert feed isn't answering right now." : "Loading TTC alerts…"),
      foot(TTC_CREDIT));
  }
  return { id: "torsub", title: "Line Status", place: "left", el: body };
}
function accessPanel(ctx) {
  const d = subwayNow(ctx); if (!d?.lines || !d.live) return null;
  const body = el("div", { class: "civ-fp-body" },
    el("div", { class: "tor-big" }, el("b", {}, `${d.access.length}`), el("span", {}, `station elevator${d.access.length === 1 ? "" : "s"} or escalators out of service`)),
    d.access.length ? el("div", { class: "tor-rows" }, ...d.access.map((a) => el("div", { class: "tor-row", title: a.text }, el("i", { style: "--kc:var(--sev-minor)" }), el("span", {}, el("b", {}, a.station), el("small", {}, a.body)), el("em", {}, a.what))))
      : el("p", { class: "note" }, "Every station elevator is in service."),
    el("p", { class: "tor-note" }, `${d.other} other TTC alerts (bus and streetcar detours) are on the Transit page.`));
  return { id: "toracc", title: "Elevators", place: "right", el: body };
}
const torBounds = [[-79.56, 43.62], [-79.18, 43.8]];
const subStage = {
  layout: "map", pane: "none",
  view: () => ({ center: [-79.39, 43.71], zoom: 11, bounds: torBounds }),
  layers: [LINES_L, DISRUPT, STATIONS],
  panels: (ctx) => [statusPanel(ctx), accessPanel(ctx)].filter(Boolean),
};

// Right Now: a line closed in part (warning) or with delays or bypasses (advisory)
addTorAlerts("TTC service alerts", (ctx) => {
  const d = subwayNow(ctx); if (!d) return null; if (!d.relay) return { items: [], kind: "not wired" };
  if (!d.live) return d.err ? { items: [], kind: "error" } : null;
  return { kind: "live", items: d.lines.flatMap((l) => l.alerts.filter((x) => x.sev >= 2).map((x) => ({ sev: x.sev, title: `${l.name}: ${x.label.toLowerCase()}`, where: x.between ? `${x.between[0]} to ${x.between[1]}` : x.at || "Toronto",
    text: x.body, src: "TTC", kind: "live", level: "region", here: true, scaleName: "Subway Status", href: "#getting-around/subway", id: `ttc:${x.id}`,
    geo: x.geo ? { type: "LineString", coordinates: x.geo } : x.pts[0] ? { type: "Point", coordinates: x.pts[0].ll } : null, zoom: 13 }))) };
});

/** the leaf (wrapped by mod() in civic-modules.js); h: { LIVE, DATA, PLANNED, rowsList } */
export function subwayDef(h) {
  return {
    id: "subway", title: "Subway Status", tileTitle: "Subway Status", scale: "region", at: ["toronto"], reach: 3, eyebrow: "Region", heading: "Subway Status",
    stage: subStage,
    need: (ctx) => subwayNow(ctx),
    season: () => 0.8, seasonal: false,
    urgent: (d) => !!d?.lines?.some((l) => l.sev >= 3),
    status: (ctx) => { const d = subwayNow(ctx);
      if (!relayURL()) return { kind: h.DATA, text: "Timetable", long: `Live alerts need the relay. ${TTC_CREDIT}` };
      if (d?.err && !d.live) return { kind: h.LIVE, text: "Feed down", long: `The TTC alert feed isn't answering. ${TTC_CREDIT}` };
      return { kind: h.LIVE, text: "Live", long: `TTC GTFS-Realtime service alerts through the relay, checked every minute; lines and stations from the TTC timetable. ${TTC_CREDIT}` }; },
    source: () => "TTC service alerts · live",
    badge: (d) => { const n = d.lines.filter((l) => l.sev >= 2).length; return n ? `${n}` : "ok"; },
    tileKpis: (d) => { const bad = d.lines.filter((l) => l.sev >= 2); return [[bad.length ? `${bad.length}` : "All", bad.length ? `line${bad.length === 1 ? "" : "s"} disrupted · ${bad.map((l) => `Line ${l.id}`).join(", ")}` : "lines running normally"], [`${d.access.length}`, "elevators out"]]; },
    kpis: (d) => [["Lines", `${d.lines.filter((l) => !l.sev).length} of ${d.lines.length}`, "with no alerts"], ["Disrupted", `${d.lines.filter((l) => l.sev >= 2).length}`, d.lines.filter((l) => l.sev >= 2).map((l) => `Line ${l.id}`).join(", ") || "none"],
      ["Elevators out", `${d.access.length}`, "stations"], ["Other alerts", `${Math.max(0, d.other)}`, "bus and streetcar"]],
    mini: (host, d) => h.rowsList(host, d.lines.slice().sort((a, b) => b.sev - a.sev).map((l) => [l.name.replace(/^Line (\d) /, "Line $1 · "), l.label]), { fit: true }),
  };
}

// ================================================================== Island Ferry, live counts
// rows [time (local, "2026-11-27T16:45:00"), sales, redemptions]
const parseLocal = d3.timeParse("%Y-%m-%dT%H:%M:%S");
const torNowParts = () => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
/** the live counts summarised: today's and yesterday's totals by the same time, the latest count and its age */
export function ferryLive(ctx) {
  const c = torLive("ferry.json", 300, ctx); if (!c.data) return c.err ? { err: c.err } : null;
  const n = torNowParts(), today = `${n.year}-${n.month}-${n.day}`;
  const rows = c.data.rows.map(([t, s, r]) => ({ t, day: t.slice(0, 10), hm: t.slice(11, 16), s, r, d: parseLocal(t) })).filter((x) => x.d);
  if (!rows.length) return { err: new Error("no ferry counts") };
  const last = rows[rows.length - 1];
  const days = [...new Set(rows.map((x) => x.day))].sort();
  const latestDay = last.day, prevDay = days[days.indexOf(latestDay) - 1] || null;
  const upTo = last.hm, sum = (day, k) => d3.sum(rows.filter((x) => x.day === day && x.hm <= upTo), (x) => x[k]);
  // how far behind: the latest count's local wall time against Toronto's wall time now
  const nowLocal = parseLocal(`${today}T${n.hour}:${n.minute}:00`), lagMin = Math.max(0, Math.round((nowLocal - last.d) / 6e4) - 15);
  return { rows, last, latestDay, prevDay, isToday: latestDay === today, red: sum(latestDay, "r"), sold: sum(latestDay, "s"), prevRed: prevDay ? sum(prevDay, "r") : null, lagMin, gen: c.data.generated };
}
const fHM = (hm) => { const [H, M] = hm.split(":").map(Number); return `${H % 12 || 12}:${String(M).padStart(2, "0")} ${H < 12 ? "am" : "pm"}`; };
const fLag = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim());
function ferryChart(host, f) {
  const day = f.rows.filter((x) => x.day === f.latestDay), W = host.clientWidth || 360, H = host.clientHeight || 150, m = { l: 30, r: 6, t: 8, b: 18 };
  const x = d3.scaleBand(day.map((r) => r.hm), [m.l, W - m.r]).padding(0.15), y = d3.scaleLinear([0, d3.max(day, (r) => Math.max(r.r, r.s)) || 1], [H - m.b, m.t]).nice();
  const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`);
  svg.append("g").attr("class", "ax").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r))).call((g) => g.select(".domain").remove()).call((g) => g.selectAll(".tick line").attr("stroke-opacity", 0.35));
  svg.append("g").selectAll("rect").data(day).join("rect").attr("x", (r) => x(r.hm)).attr("width", x.bandwidth()).attr("y", (r) => y(r.r)).attr("height", (r) => y(0) - y(r.r)).attr("rx", 1.5).attr("fill", "var(--m-ferry, var(--m-ferries, var(--accent)))")
    .append("title").text((r) => `${fHM(r.hm)}: ${r.r} boarded, ${r.s} sold`);
  const ticks = day.filter((r) => r.hm.endsWith(":00") && +r.hm.slice(0, 2) % 3 === 0);
  svg.append("g").selectAll("text").data(ticks).join("text").attr("x", (r) => x(r.hm) + x.bandwidth() / 2).attr("y", H - 4).attr("text-anchor", "middle").text((r) => fHM(r.hm).replace(":00", ""));
  host.replaceChildren(svg.node());
}
/** the ferry page's live panel (civic-stage-civic.js adds it to the ferry stage) */
export function ferryNowPanel(ctx) {
  if (!isTor(ctx)) return null;
  const f = ferryLive(ctx), body = el("div", { class: "civ-fp-body" });
  if (!f || f.err) {
    body.append(el("p", { class: "note civ-empty" }, f?.err ? (relayURL() ? "The live ticket counts need the relay's /toronto/ferry.json (not deployed yet); the forecast below is published data." : "Live counts need the relay.") : "Loading the live ticket counts…"));
    return { id: "torferry", title: "Ferry Now", place: "left", el: body };
  }
  const chart = el("div", { class: "tor-chart" });
  body.append(
    el("div", { class: "tor-big" }, el("b", {}, d3.format(",")(f.red)), el("span", {}, `boarded ${f.isToday ? "today" : tDay(f.last.d)} to ${fHM(f.last.hm)} · ${d3.format(",")(f.sold)} tickets sold`)),
    el("div", { class: "tor-rows" },
      el("div", { class: "tor-row" }, el("i", { style: "--kc:var(--m-ferry, var(--accent))" }), el("span", {}, el("b", {}, "Latest 15 minutes"), el("small", {}, `to ${fHM(f.last.hm)}, posted ${fLag(f.lagMin)} behind`)), el("em", {}, `${f.last.r} boarded`)),
      f.prevRed != null ? el("div", { class: "tor-row" }, el("i", { style: "--kc:var(--muted)" }), el("span", {}, el("b", {}, "Same time yesterday"), el("small", {}, `${f.prevDay} to ${fHM(f.last.hm)}`)), el("em", {}, `${d3.format(",")(f.prevRed)} boarded`)) : null),
    chart,
    el("p", { class: "tor-note" }, `Each bar is 15 minutes of tickets redeemed at Jack Layton Ferry Terminal (boardings to the islands). The City posts the counts with a delay (the latest is ${fLag(f.lagMin)} old); fetched ${ago(Date.parse(f.gen))}.`),
    foot("City of Toronto, Toronto Island Ferry Ticket Counts · Open Government Licence – Toronto"));
  requestAnimationFrame(() => ferryChart(chart, f));
  return { id: "torferry", title: "Ferry Now", place: "left", el: body };
}
/** wrap the published forecast leaf: live status, badge and tile when the counts load; the forecast stays the page */
export function withFerryLive(def, h) {
  const out = { ...def };
  out.status = (ctx) => { const f = ferryLive(ctx);
    if (f && !f.err) return { kind: h.LIVE, text: "Live", long: `City of Toronto ferry ticket counts through the relay (15-minute counts, posted with a delay: latest ${fHM(f.last.hm)}), Open Government Licence – Toronto. The seven-day forecast is an estimate from the weather (published data).` };
    return def.status(ctx); };
  out.source = (ctx) => (ferryLive(ctx)?.red != null ? "City of Toronto ticket counts · live" : def.source(ctx));
  out.badge = (d, ctx) => { const f = ferryLive(ctx); return f?.red != null ? d3.format(",")(f.red) : def.badge(d, ctx); };
  out.tileKpis = (d, ctx) => { const f = ferryLive(ctx); const k = def.tileKpis(d, ctx);
    return f?.red != null ? [[d3.format(",")(f.red), `boarded ${f.isToday ? "today" : tDay(f.last.d)} to ${fHM(f.last.hm)} · live`], k[0]] : k; };
  out.kpis = (d, ctx) => { const f = ferryLive(ctx), k = def.kpis(d, ctx);
    return f?.red != null ? [["Boarded today", d3.format(",")(f.red), `to ${fHM(f.last.hm)} · live, posted ${fLag(f.lagMin)} behind`], ...k] : k; };
  return out;
}
