// Open Places: Growth & Building, Langford only: the City of Langford's own layers on the Growth & Building map.
//   * Development Tracker (data/langford/tracker.json): every application on the City's rolling public list (~470 files
//     since 2024) as a dot coloured by stage (in review, approved, under construction, complete) and sized by its declared
//     valuation; a floating panel with the stage counts, typical approval times and the biggest projects in review.
//   * Aerial-photo hotspots (data/langford/orthos.json): nine growth hotspots with the share of green cover lost between
//     the City's 2007 and 2026 photos (measured by the pipeline from small exports; no picture is copied here). The
//     before/after swipe itself lives in the Langford Boom Tracker (../langford/#thennow).
// Licence: the City states no licence for its public map services. Under the project rule of 2026-11-29 (no licence
// stated = usable for this personal, non-commercial project) both are shown, credited "City of Langford · no licence
// stated · non-commercial use". Single-family, duplex and alteration permits carry no address or description and sit at
// ~100 m precision; people's names are taken out of descriptions by the pipeline (pipelines/langford/build.py).
// Exports: TRACKER_LAYER, HOTSPOT_LAYER (layer specs, `when` = Langford only), cityPanel(ctx, foot) → float body | null.
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { file, f0, parseDay, fDate } from "./civic-data.js";
import { color } from "./civic-stage.js";
import { float } from "./civic-float.js";

const T_FILE = "langford/tracker.json", O_FILE = "langford/orthos.json";
const HUE = "var(--m-langford, var(--accent))";
export const CITY_CREDIT = "City of Langford Development Tracker and aerial photos · no licence stated · non-commercial use";
const STAGES = [["In review", "var(--s2)"], ["Approved", "var(--accent)"], ["Under construction", "var(--s1)"], ["Complete", "var(--s3)"]];
const STAGE_COL = Object.fromEntries(STAGES);
const onlyLangford = (ctx) => ctx?.place?.id === "langford";
const fc = (features) => ({ type: "FeatureCollection", features });
const pt = (ll, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties });
const money = (v) => (v ? `$${d3.format(".3~s")(v).replace("G", "B")}` : "—");
const day = (s) => (s ? fDate(parseDay(String(s).slice(0, 10))) : "—");

const tracker = (ctx) => file(T_FILE, ctx).data;
const orthos = (ctx) => file(O_FILE, ctx).data;

export const TRACKER_LAYER = { id: "gr-apps", title: "Development applications", icon: "building", color: HUE, kind: "circle", optional: true, on: true, when: onlyLangford,
  data: (ctx) => {
    const t = tracker(ctx); if (!t?.applications) return null;
    const col = Object.fromEntries(STAGES.map(([s, c]) => [s, color(c)]));
    return fc(t.applications.filter((a) => a.lon != null && a.lat != null).sort((a, b) => (a.valuation || 0) - (b.valuation || 0)).map((a) => pt([a.lon, a.lat], {
      id: a.id, title: `${a.type} ${a.id}`, color: col[a.stage], op: a.stage === "Complete" ? 0.45 : 0.85,
      r: Math.min(12, 2.6 + Math.sqrt((a.valuation || 0) / 1e6) * 1.7),
      body: [a.description || a.class || a.work, a.address].filter(Boolean).join(" · ") || "Private home (no address shown)",
      meta: `${a.stage} · entered ${day(a.entered)}${a.issued ? ` · issued ${day(a.issued)}` : ""}${a.valuation ? ` · ${money(a.valuation)} declared` : ""}${a.units_est ? ` · ~${f0(a.units_est)} home${a.units_est === 1 ? "" : "s"}` : ""} · City of Langford, no licence stated`,
    })));
  } };

export const HOTSPOT_LAYER = { id: "gr-hot", title: "Aerial-photo hotspots", icon: "camera", color: "var(--ink)", kind: "circle", optional: true, on: false, when: onlyLangford,
  data: (ctx) => {
    const o = orthos(ctx); if (!o?.hotspots) return null;
    return fc(o.hotspots.map((h) => pt([h.lon, h.lat], { id: h.id, title: h.name, r: 6, op: 0.9, color: color("var(--ink)"),
      body: h.note || "",
      meta: `${h.vegetation_change != null ? `green cover ${Math.round(h.vegetation_change * 100)} points, ${h.before}–${h.after}` : `${h.before}–${h.after}`}${h.tracker_400m ? ` · ${h.tracker_400m.n} applications within 400 m` : ""} · City of Langford aerial photos, no licence stated`,
      href: "../langford/#thennow/swipe", link: "Before / after swipe →" })));
  } };

/** Langford: the Development Tracker at a glance (null while the file loads or if it is missing) */
export function cityPanel(ctx, foot) {
  const t = tracker(ctx); if (!t?.applications) return null;
  const s = t.stage_totals || {}, d = t.durations_days || {}, mx = d3.max(STAGES, ([k]) => s[k] || 0) || 1;
  const bars = el("div", { class: "civ-rows gr-list gr-facts" }, ...STAGES.map(([k, c]) => el("div", { class: "civ-row", title: `${f0(s[k] || 0)} files ${k.toLowerCase()}` },
    el("span", { class: "civ-row-l" }, el("i", { class: "gr-dot", style: `background:${c}` }), k),
    el("span", { class: "civ-row-bar" }, el("i", { style: `width:${Math.max(2, (s[k] || 0) / mx * 100)}%;background:${c}` })),
    el("b", { class: "civ-row-v" }, f0(s[k] || 0)))));
  const med = (typ, k = "entered_to_issued") => d[typ]?.[k]?.median;
  const row = (l, v, tt) => el("div", { class: "civ-row", title: tt || null }, el("span", { class: "civ-row-l" }, l), el("b", { class: "civ-row-v" }, v));
  const times = el("div", { class: "civ-rows gr-facts" },
    med("Building Permit") != null ? row("Building permit", `${f0(med("Building Permit"))} d`, "Median days from application to issue, among issued permits") : null,
    med("Development Permit") != null ? row("Development permit", `${f0(med("Development Permit"))} d`, "Median days from application to issue (Kaplan–Meier: files still open count)") : null,
    med("Rezoning") != null ? row("Rezoning", `${f0(med("Rezoning"))} d`, `Median days from application to adoption; ${d.Rezoning?.entered_to_issued?.censored ?? 0} still open counted`) : null);
  const big = t.applications.filter((a) => a.stage !== "Complete" && a.description && a.valuation).sort((a, b) => b.valuation - a.valuation).slice(0, 4);
  const list = big.length ? el("div", { class: "civ-rows gr-facts gr-big" }, ...big.map((a) => row(`${a.description.replace(/\s+/g, " ").slice(0, 46)}${a.description.length > 46 ? "…" : ""}`, money(a.valuation), `${a.id} · ${a.stage}${a.address ? ` · ${a.address}` : ""}`))) : null;
  const asof = t.fetched ? day(t.fetched) : day(t.generated);
  return float(el("div", { class: "civ-fp-body" },
    el("p", { class: "civ-fp-lede" }, `${f0(t.n)} files on the City's Development Tracker (as of ${asof}): ${f0(s["In review"] || 0)} in review, ${f0(s["Under construction"] || 0)} building permits under construction. Dots on the map, sized by declared value.`),
    bars, el("p", { class: "note gr-sub" }, "Typical time to approval (median)"), times,
    list ? el("p", { class: "note gr-sub" }, "Biggest projects not yet complete") : null, list,
    foot(CITY_CREDIT)), "growth:city");
}
