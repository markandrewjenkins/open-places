// Open Places · Los Angeles: Beach Water Quality (leaf `labeach`, Things to Do; place `la`).
//
// Source: LA County Department of Public Health, Recreational Waters Program. Its beach page
// (publichealth.lacounty.gov/beach) embeds a public Google My Maps map of the ~97 ocean sampling locations, coloured by
// the county's own status: green "meets State Standards", yellow "Advisory" (bacteria exceed State standards; also used
// for every beach during an ocean water quality rain advisory), red "Closed" (sewage or other hazard), white "No recent
// sample results". The map's KML export (google.com/maps/d/kml?mid=…&forcekml=1, ~100 kB, CORS `*`, no key) carries the
// same colours and the time of the county's last update (its folder name). Read in the browser at most every 30 min while
// the page is open. The county states no licence: published under the owner's rule for unlicensed sources (2026-11-29),
// credited "LA County Department of Public Health · no licence stated · non-commercial use". Not official advice: the
// county's page and hotline (1-800-525-5662) are linked.
//
// Heal the Bay's Beach Report Card grades stay link-only: healthebay.org says "All rights reserved" and the grades come
// from an undocumented admin API.
import { el } from "../src/shared/ui.js";
import { chainOf } from "./civic-data.js";
import { LEAF_ICON } from "./civic-icons.js";
import { color } from "./civic-stage.js";
import "./civic-mod-la.css";
import { plural } from "./civic-format.js";

Object.assign(LEAF_ICON, { labeach: "waves" });

const KML = "https://www.google.com/maps/d/kml?mid=1hrin1gMc6ok2dKu9d1i9szZKC6Y&forcekml=1";
const PAGE = "http://publichealth.lacounty.gov/phcommon/public/eh/water_quality/beach_grades.cfm";
const HTB = "https://beachreportcard.org/";
export const BEACH_CREDIT = "LA County Department of Public Health, Recreational Waters Program · no licence stated · non-commercial use. Not official advice.";
const TTL = 30 * 60e3;
const inLA = (ctx) => !!ctx?.place && chainOf(ctx.place).some((n) => n.id === "la");

const ST = {
  ok: { name: "Meets State standards", tone: "var(--m-bike)", n: 0 },
  adv: { name: "Advisory: bacteria above standards", tone: "var(--warn)", n: 1 },
  closed: { name: "Closed to water contact", tone: "var(--bad)", n: 2 },
  none: { name: "No recent sample results", tone: "var(--muted)", n: 3 },
};
/** a My Maps icon colour ("icon-503-F4EB37-labelson") → status; the legend uses green / yellow / red / white pins */
export function statusOf(styleUrl) {
  const m = /icon-\d+-([0-9A-F]{6})/i.exec(styleUrl || ""); if (!m) return "none";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  if (r > 225 && g > 225 && b > 225) return "none";
  if (r > 190 && g > 180 && b < 140) return "adv";
  if (r > 160 && g < 130) return "closed";
  if (g > r) return "ok";
  return "none";
}
/** "Wednesday, November 25th, 2026 03:30 PM" → Date (California time; good enough for "as of") or null */
function updated(s) {
  const m = /([A-Z][a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,\s*(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP])M/.exec(s || ""); if (!m) return null;
  const d = new Date(`${m[1]} ${m[2]}, ${m[3]} ${(+m[4] % 12) + (m[6] === "P" ? 12 : 0)}:${m[5]}:00 GMT-0800`);
  return Number.isNaN(+d) ? null : d;
}
export function parseKML(text) {
  const doc = new DOMParser().parseFromString(text, "text/xml");
  const folder = doc.querySelector("Folder > name")?.textContent || "";
  const sites = [...doc.querySelectorAll("Placemark")].map((p) => {
    const data = Object.fromEntries([...p.querySelectorAll("ExtendedData Data")].map((d) => [d.getAttribute("name"), d.querySelector("value")?.textContent?.trim() || ""]));
    const c = (p.querySelector("Point coordinates")?.textContent || "").trim().split(",").map(Number);
    const raw = (p.querySelector("name")?.textContent || "").trim();
    return { id: data["Station No."] || raw, beach: raw.replace(/^(DPH|SMB|DPH-|SMB-)[\s-]*[0-9A-Z-]+\s+/i, "").replace(/^[A-Z]+[\s-]?\d+[A-Z]?\s+/, "").trim() || raw,
      spot: data.Location || "", freq: data["Inspection Frequency"] || "", st: statusOf(p.querySelector("styleUrl")?.textContent), ll: [c[0], c[1]] };
  }).filter((s) => Number.isFinite(s.ll[0]) && Number.isFinite(s.ll[1]));
  return { sites, asOf: updated(folder), label: folder.trim() };
}

const cache = { data: null, err: null, at: 0, busy: false, ctx: null };
function get(ctx) {
  if (ctx?.refresh) cache.ctx = ctx;
  if (!cache.busy && Date.now() - cache.at > TTL) {
    cache.busy = true; cache.at = Date.now();
    fetch(KML).then((r) => { if (!r.ok) throw new Error(`County beach map: ${r.status}`); return r.text(); })
      .then((t) => { cache.data = parseKML(t); cache.err = null; }, (e) => { cache.err = e; console.warn("[open-places] LA beaches:", e?.message || e); })
      .finally(() => { cache.busy = false; cache.ctx?.refresh?.(); });
  }
  return cache;
}
/** { sites, by: { ok, adv, closed, none }, flagged, sampled, rain, asOf, label } | { err } | null */
function need(ctx) {
  if (!inLA(ctx)) return null;
  const c = get(ctx);
  if (!c.data) return c.err ? { err: c.err } : null;
  const { sites, asOf, label } = c.data, by = { ok: 0, adv: 0, closed: 0, none: 0 };
  for (const s of sites) by[s.st]++;
  const sampled = by.ok + by.adv + by.closed;
  // the county paints every beach yellow during a rain advisory: almost no green left = probably a rain advisory
  const rain = sampled >= 20 && by.ok / sampled < 0.1;
  const flagged = sites.filter((s) => s.st === "adv" || s.st === "closed").sort((a, b) => ST[b.st].n - ST[a.st].n || b.ll[1] - a.ll[1]);
  return { sites, by, sampled, rain, flagged, asOf, label };
}

const fc = (features) => ({ type: "FeatureCollection", features });
const fDate = (d) => (d ? d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }) : "—");
const SITES = { id: "la-beach", title: "Beach sampling sites", icon: "waves", color: "var(--m-bike)", kind: "circle",
  data: (ctx) => { const d = need(ctx); if (!d?.sites) return null; const cs = {};
    return fc(d.sites.map((s) => ({ type: "Feature", geometry: { type: "Point", coordinates: s.ll },
      properties: { id: `bw:${s.id}`, title: s.beach, body: `${ST[s.st].name}${s.spot ? ` · ${s.spot}` : ""}`, color: cs[s.st] ??= color(ST[s.st].tone), r: s.st === "none" ? 3.5 : s.st === "ok" ? 4.5 : 6.5, hollow: s.st === "adv" ? 1 : undefined, sc: s.st === "closed" ? "var(--ink)" : undefined, sw: s.st === "closed" ? 2.4 : undefined, sev: ST[s.st].n === 3 ? 0 : ST[s.st].n,
        meta: `Station ${s.id}${s.freq ? ` · sampled ${s.freq.toLowerCase()}` : ""} · county map as of ${fDate(d.asOf)} · LA County DPH` } }))); } };

const foot = (text) => el("div", { class: "civ-fp-foot" }, el("span", { title: text }, text));
const wait = (d) => ({ id: "labeach", title: "Beach Water Quality", place: "left", el: el("div", { class: "civ-fp-body" }, el("p", { class: "note civ-empty" }, d?.err ? "The county's beach map isn't answering; trying again in 30 minutes." : "Loading LA County's beach map…"), foot(BEACH_CREDIT)) });
function panel(ctx) {
  const d = need(ctx); if (!d?.sites) return wait(d);
  return { id: "labeach", title: "Beach Water Quality", place: "left", el: el("div", { class: "civ-fp-body" },
    el("p", { class: "la-bw-lead" }, d.by.closed ? `${d.by.closed} site${d.by.closed === 1 ? "" : "s"} closed to water contact` : d.rain ? "Rain advisory pattern: nearly every beach flagged" : d.by.adv ? `${plural(d.by.adv, "site")} over the bacteria standard` : "Every sampled site meets State standards"),
    el("div", { class: "la-bw-big" }, ...["ok", "adv", "closed", "none"].map((k) => el("span", {}, el("b", {}, `${d.by[k]}`), ` ${k === "ok" ? "meet" : k === "adv" ? "advisory" : k === "closed" ? "closed" : "no recent result"}`))),
    d.flagged.length ? el("div", { class: "la-bw-rows" }, ...d.flagged.slice(0, 14).map((s) => el("div", { class: "la-bw-row", title: `${s.beach}${s.spot ? ` · ${s.spot}` : ""} · ${ST[s.st].name}` },
      el("i", { "data-st": s.st, style: `--kc:${ST[s.st].tone}` }), el("span", {}, `${s.beach}${s.spot ? ` · ${s.spot}` : ""}`), el("em", {}, s.st === "closed" ? "closed" : "advisory")))) : null,
    el("p", { class: "note" }, `The county's map as of ${fDate(d.asOf)}; it changes as results come in (weekly samples, more after an exceedance). Avoid water contact near flowing storm drains, creeks and rivers at all times, and for 3 days after significant rain. `,
      el("a", { href: PAGE, target: "_blank", rel: "noopener" }, "County beach page"), " · hotline 1-800-525-5662 · ", el("a", { href: HTB, target: "_blank", rel: "noopener" }, "Heal the Bay grades"), " (link only)."),
    foot(BEACH_CREDIT)) };
}

/** the module definition (h: { LIVE, rowsList } from civic-modules.js) */
export function laBeachDef(h) {
  return {
    id: "labeach", title: "Beach Water Quality", tileTitle: "Beach Water", scale: "region", at: ["la"], reach: 2, eyebrow: "Region", heading: "Beach Water Quality",
    color: "var(--m-surf, var(--m-waterways, var(--accent)))",
    need,
    status: () => ({ kind: h.LIVE, text: "Live", long: `LA County Public Health's ocean sampling map (about 97 sites, Leo Carrillo to Long Beach), read every 30 min while this page is open; the county updates it as results come in. ${BEACH_CREDIT} Heal the Bay's grades are linked, not shown (all rights reserved).` }),
    source: () => "LA County DPH · no licence stated, non-commercial use",
    badge: (d) => `${d.by.adv + d.by.closed}`,
    tileKpis: (d) => [[`${d.by.adv + d.by.closed}`, `sites flagged of ${d.sampled} with results${d.by.closed ? ` · ${d.by.closed} closed` : ""}`], [`${d.by.ok}`, "meet State standards"]],
    kpis: (d) => [["Meet standards", `${d.by.ok}`, `of ${plural(d.sampled, "site")} with recent results`], ["Advisory", `${d.by.adv}`, d.rain ? "rain advisory pattern" : "bacteria above State standards"],
      ["Closed", `${d.by.closed}`, "sewage or other hazard"], ["No recent result", `${d.by.none}`], ["County map", d.asOf ? d.asOf.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" }) : "—", "last updated"]],
    mini: (host, d) => h.rowsList(host, [["Meet standards", `${d.by.ok}`], ["Advisory", `${d.by.adv}`], ["Closed", `${d.by.closed}`], ["No recent result", `${d.by.none}`]], { fit: true }),
    stage: {
      layout: "map", pane: "none", layers: [SITES],
      view: () => ({ center: [-118.55, 33.93], zoom: 9.6, bounds: [[-118.95, 33.70], [-118.10, 34.07]] }),
      panels: (ctx) => [panel(ctx)],
    },
  };
}
