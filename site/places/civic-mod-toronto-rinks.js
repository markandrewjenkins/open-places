// Open Places · Ice Rinks (leaf `rinks`, Things to Do; place `toronto`).
//   The City of Toronto's outdoor artificial ice rinks and skate trails (data/toronto/rinks.json from
//   pipelines/toronto/live.py: location, ward, lit, boards) with the City's live rink notices (closed for the season,
//   maintenance, technical issues…) through the relay's /toronto/rinks.json, 10-minute cache. Until the relay has that
//   route, the notices published with the site list stand in (tagged Data, with their time).
//   The City posts closures, not openings: a rink with no notice is "no closure posted", never "open".
// Open Government Licence – Toronto. No City marks.
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { file } from "./civic-data.js";
import { isTor, torLive, relayHasToronto, fc, pt, tClock, tDay, foot, OGL_TO } from "./civic-mod-toronto.js";

const parseTO = d3.timeParse("%Y-%m-%d %H:%M:%S");   // the City's "posted" stamps, Toronto local time
const postedDay = (s) => { const d = s && parseTO(s); return d ? d3.timeFormat("%b %-d")(d) : null; };
/** sites joined with notices: { sites: [{ …site, notices, st }], arena: notices without a mapped site, live, gen } */
export function rinksNow(ctx) {
  const S = file("toronto/rinks.json", ctx);
  if (S.err) return { err: S.err };
  if (!S.data) return null;
  const L = relayHasToronto() ? torLive("rinks.json", 600, ctx) : null;
  if (L && !L.data && !L.err) return null;
  const live = !!L?.data, src = live ? L.data : S.data.live, gen = live ? L.data.generated : S.data.live.generated;
  const by = d3.group(src.notices, (n) => n.id);
  const sites = S.data.sites.map((s) => { const ns = by.get(s.id) || [];
    const st = ns.some((n) => n.status === 0) ? "closed" : ns.length ? "notice" : "none";
    return { ...s, notices: ns, st }; });
  const mapped = new Set(S.data.sites.map((s) => s.id));
  const arena = src.notices.filter((n) => !mapped.has(n.id)).sort((a, b) => String(b.posted).localeCompare(String(a.posted)));
  return { sites, arena, live, gen, why: L?.err?.message };
}
const ST = { closed: ["Closed", "var(--sev-off)"], notice: ["Notice posted", "var(--sev-moderate)"], none: ["No closure posted", "var(--accent-2)"] };
const nCount = (d, k) => d.sites.filter((s) => s.st === k).length;
const why = (s) => s.notices.map((n) => [n.reason || (n.status === 0 ? "Closed" : "Notice"), n.note, n.posted ? `posted ${postedDay(n.posted)}` : null].filter(Boolean).join(": ")).join(" · ");

// ------------------------------------------------------------------ map
const RINKS_L = { id: "tor-rinks", title: "Rinks", icon: "snow", color: "var(--m-rinks, var(--accent))", kind: "circle",
  data: (ctx) => { const d = rinksNow(ctx); if (!d?.sites) return null;
    return fc(d.sites.map((s) => pt(s.ll, { id: `rink-${s.id}`, title: s.name.replace(/\s*Outdoor Artificial Ice Rink$/i, ""), color: ST[s.st][1], r: s.pad === "Skate Trail" ? 8 : 6.5, sev: s.st === "notice" ? 1 : 0,
      body: s.notices.length ? why(s) : "No closure posted by the City. Outdoor ice depends on the weather; check before you go.",
      meta: [s.pad === "Skate Trail" ? "Skate trail" : "Outdoor rink", s.lit ? "lit" : null, s.boards ? "boards" : null, s.address, s.ward ? `Ward ${s.ward}` : null, `City of Toronto${d.live ? "" : " (snapshot)"}`].filter(Boolean).join(" · ") }))); } };

// ------------------------------------------------------------------ panels
function statusPanel(ctx) {
  const d = rinksNow(ctx), body = el("div", { class: "civ-fp-body" });
  if (!d?.sites) { body.append(el("p", { class: "note civ-empty" }, d?.err ? "Couldn't load the City's rinks." : "Loading the City's rinks…")); return { id: "torrinks", title: "Outdoor Rinks", place: "left", el: body }; }
  const closed = nCount(d, "closed"), none = nCount(d, "none"), notice = nCount(d, "notice");
  const season = d.sites.filter((s) => s.notices.some((n) => /season/i.test(n.reason || ""))).length;
  body.append(
    el("div", { class: "tor-big" }, el("b", {}, `${none}`), el("span", {}, `of ${d.sites.length} with no closure posted · ${closed} closed${season ? ` (${season} for the season)` : ""}`)),
    el("div", { class: "tor-rows" }, ...["none", "notice", "closed"].map((k) => el("div", { class: "tor-row" }, el("i", { style: `--kc:${ST[k][1]}` }),
      el("span", {}, el("b", {}, ST[k][0]), el("small", {}, k === "none" ? "the City posts closures, not openings" : k === "closed" ? "closed for the season, planned closure or closed" : "open with a notice (maintenance, amenities)")),
      el("em", {}, `${nCount(d, k)}`)))),
    el("h4", { class: "nt-h" }, "Skate Trails"),
    el("div", { class: "tor-rows" }, ...d.sites.filter((s) => s.pad === "Skate Trail").map((s) => el("div", { class: "tor-row", title: why(s) || "No closure posted" }, el("i", { style: `--kc:${ST[s.st][1]}` }),
      el("span", {}, el("b", {}, s.park || s.name), el("small", {}, s.notices[0] ? `${s.notices[0].reason || "Notice"}${s.notices[0].posted ? ` · posted ${postedDay(s.notices[0].posted)}` : ""}` : "no closure posted")), el("em", {}, s.lit ? "lit" : "")))),
    el("p", { class: "tor-note" }, `${d.live ? "Notices live from the City (10-minute cache)." : `Notices as published ${tDay(d.gen)}, ${tClock(d.gen)}: the relay's /toronto/rinks.json isn't deployed yet.`} Outdoor rinks usually open in late November or early December, weather permitting.`),
    foot(`City of Toronto outdoor artificial ice rinks and live rink statuses · ${OGL_TO}`));
  if (notice + closed + none === 0) body.append(el("p", { class: "note" }, "No rinks listed."));
  return { id: "torrinks", title: "Outdoor Rinks", place: "left", el: body };
}
function arenaPanel(ctx) {
  const d = rinksNow(ctx); if (!d?.sites || !d.arena.length) return null;
  const body = el("div", { class: "civ-fp-body" },
    el("div", { class: "tor-rows" }, ...d.arena.slice(0, 12).map((n) => el("div", { class: "tor-row", title: n.note || "" }, el("i", { style: `--kc:${n.status === 0 ? "var(--sev-off)" : "var(--sev-moderate)"}` }),
      el("span", {}, el("b", {}, String(n.name || "Rink").replace(/\s*-\s*(Indoor Ice Rink|Outdoor Artificial Ice Rink)$/i, "")), el("small", {}, ((t) => (t.length > 140 ? `${t.slice(0, 138)}…` : t))([n.reason, n.note].filter(Boolean).join(": ")) || "Notice")),
      el("em", {}, n.status === 0 ? "closed" : postedDay(n.posted) || "notice")))),
    el("p", { class: "tor-note" }, "Notices the City has posted for its indoor arenas and for rinks missing from the open rink locations, so not on the map."));
  return { id: "torarena", title: "Other Rink Notices", place: "right", el: body };
}
const stage = {
  layout: "map", pane: "none",
  view: () => ({ center: [-79.39, 43.7], zoom: 10.7, bounds: [[-79.6, 43.6], [-79.15, 43.83]] }),
  layers: [RINKS_L],
  panels: (ctx) => [statusPanel(ctx), arenaPanel(ctx)].filter(Boolean),
};

/** the leaf (wrapped by mod() in civic-modules.js); h: { LIVE, DATA, PLANNED, rowsList } */
export function rinksDef(h) {
  return {
    id: "rinks", title: "Ice Rinks", tileTitle: "Ice Rinks", scale: "region", at: ["toronto"], reach: 3, eyebrow: "Region", heading: "Ice Rinks",
    stage,
    need: (ctx) => rinksNow(ctx),
    season: (m) => 0.1 + 0.85 * Math.exp(-0.5 * (Math.min(Math.abs(m - 1.3), 12 - Math.abs(m - 1.3)) / 1.6) ** 2),
    status: (ctx) => { const d = rinksNow(ctx);
      const base = `City of Toronto outdoor artificial ice rinks and skate trails with the City's rink notices, ${OGL_TO}. The City posts closures, not openings.`;
      return d?.live || (!d && relayHasToronto()) ? { kind: h.LIVE, text: "Live", long: `Notices live through the relay (10-minute cache). ${base}` }
        : { kind: h.DATA, text: d?.gen ? `Data · ${tClock(d.gen)}` : "Data", long: `Notices as published${d?.gen ? ` ${tDay(d.gen)}, ${tClock(d.gen)}` : ""} (the relay's /toronto/rinks.json isn't deployed yet). ${base}` }; },
    source: (ctx) => (rinksNow(ctx)?.live ? "City of Toronto rinks · live" : "City of Toronto rinks · snapshot"),
    badge: (d) => `${nCount(d, "none")}`,
    tileKpis: (d) => [[`${nCount(d, "none")}`, `of ${d.sites.length} outdoor rinks with no closure posted`], [`${nCount(d, "closed")}`, "closed"]],
    kpis: (d) => [["No closure posted", `${nCount(d, "none")}`, `of ${d.sites.length} outdoor rinks and trails`], ["Closed", `${nCount(d, "closed")}`, "for the season or planned"], ["Notices", `${nCount(d, "notice")}`, "open with a notice"], ["Arenas", `${d.arena.length}`, "indoor notices"]],
    mini: (host, d) => h.rowsList(host, ["none", "notice", "closed"].map((k) => [ST[k][0], `${nCount(d, k)}`, nCount(d, k) / Math.max(1, d.sites.length)]), { fit: true, bars: true }),
  };
}
