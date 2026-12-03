// Open Places: Police Calls for the Maricopa County cities that publish their calls for service:
//   Tempe (CC BY 4.0, live), Mesa (the City of Mesa's open-data terms: open licence, credit the City; a daily file, shown
//   as data), Phoenix (ODC-BY; about a week behind), Glendale (no licence stated, a disclaimer only; daily, a few days
//   behind), Scottsdale (the City of Scottsdale Open Database License, which excludes commercial use; about two weeks
//   behind) and Chandler (Chandler PD's open-data site, no licence stated; its 245 MB daily CSV is cut to two days by
//   pipelines/phoenix/calls.py into data/phoenix/calls_chandler.json). Open Places is non-commercial, so the
//   non-commercial and unlicensed feeds are shown with that wording. One page per city (Civic): the calls of the newest
//   24 hours on the map (Phoenix, Glendale and Scottsdale publish no coordinates: list only), the commonest call types,
//   and the latest calls.
//
// Privacy: no names (no feed has a name field; Tempe's PlaceName and Chandler's place name, a business or venue, are never
// read). Addresses are the cities' own 100-block masks ("6XXX S MAPLE AVE"); Glendale's few "APPROX LOC" house numbers are
// rounded down to the hundred block here; Scottsdale gives the street and its cross streets. Map points are rounded to
// ~100 m (3 decimals). Calls are what people reported, not crimes found.
//
// Polite: fetched in the browser on demand (all keyless and CORS-open), at most once per 15 minutes (live) or hour (daily
// files) per city, the newest rows only, with only the fields shown.
import * as d3 from "d3";
import { el } from "../src/shared/ui.js";
import { file, get as cached, km, tzOf } from "./civic-data.js";
import { float } from "./civic-float.js";
import { LEAF_ICON } from "./civic-icons.js";
import { kv, f0, foot, lede, wait, fc, pt, bboxOf, viewOf, legend } from "./civic-mod-scw.js";

Object.assign(LEAF_ICON, { nwcalls: "siren" });

const json = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u.split("?")[0]}: ${r.status}`); return r.json(); });
const bucket = (live) => Math.floor(Date.now() / (live ? 9e5 : 36e5));   // 15 minutes live, hourly for the daily files
const iso = (t) => new Date(t).toISOString().slice(0, 19);
const r3 = (v) => Math.round(v * 1000) / 1000;
const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
/** a floating local Arizona time ("2026-11-27T21:04:00.000" or "11/20/2026 11:59:44 PM") → epoch ms (Arizona: UTC−7 all year) */
const azLocal = (s) => {
  let m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || "");
  if (m) return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4] + 7, +m[5]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2}) (AM|PM)$/.exec(s || "");
  if (m) { const h = (+m[4] % 12) + (m[7] === "PM" ? 12 : 0); return Date.UTC(+m[3], m[1] - 1, +m[2], h + 7, +m[5], +m[6]); }
  return NaN;
};

const title = (s) => clean(s).toLowerCase().replace(/(^|[\s/(-])\S/g, (x) => x.toUpperCase());
/** a house number → its hundred block ("6691 W THUNDERBIRD RD" → "6600 W THUNDERBIRD RD") */
const block = (s) => clean(s).replace(/^APPROX LOC:\s*/i, "").replace(/^(\d+)(?=\s)/, (n) => String(Math.floor(+n / 100) * 100));
const arcgis = (u, q) => json(`${u}/query?${new URLSearchParams({ returnGeometry: "false", f: "json", ...q })}`).then((j) => { if (j.error) throw new Error(j.error.message || "ArcGIS error"); return j.features || []; });
/** the feeds → [{ t (epoch ms), type, addr, ll|null, pri|null }] */
const FEEDS = {
  tempe: {
    name: "Tempe Police", portal: "https://data.tempe.gov/", credit: "City of Tempe Open Data, Calls for Service (CC BY 4.0)", licence: "CC BY 4.0", live: true,
    load: () => {
      const since = new Date(Date.now() - 48 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
      const q = new URLSearchParams({ where: `OccurrenceDatetime >= TIMESTAMP '${since}'`, outFields: "OccurrenceDatetime,CallType,ObfuscatedAddress,Latitude,Longitude,Priority",
        orderByFields: "OccurrenceDatetime DESC", resultRecordCount: "2000", returnGeometry: "false", f: "json" });
      return json(`https://services.arcgis.com/lQySeXwbBg53XWDi/arcgis/rest/services/Calls_For_Service/FeatureServer/0/query?${q}`).then((j) => {
        if (j.error) throw new Error(j.error.message || "ArcGIS error");
        return (j.features || []).map(({ attributes: a }) => ({ t: a.OccurrenceDatetime, type: clean(a.CallType) || "Unspecified call", addr: clean(a.ObfuscatedAddress), ll: a.Longitude && a.Latitude ? [r3(a.Longitude), r3(a.Latitude)] : null, pri: a.Priority ?? null }));
      });
    },
  },
  mesa: {
    name: "Mesa Police", portal: "https://data.mesaaz.gov/", credit: "City of Mesa Open Data, Police Dispatch Events (City of Mesa open-data terms; credit the City)", licence: "Mesa open-data terms", live: false, lag: "published once a day, so it trails by up to a day",
    load: () => {
      const since = iso(Date.now() - (48 + 7) * 3600e3);   // its times are Arizona local, so look back a little further
      const q = new URLSearchParams({ $select: "received_date_time,final_case_type_description,location,geolocation,final_priority",
        $where: `received_date_time IS NOT NULL AND received_date_time > '${since}'`, $order: "received_date_time DESC", $limit: "3000" });
      return json(`https://data.mesaaz.gov/resource/izhu-764k.json?${q}`).then((rows) => rows.map((r) => {
        const c = r.geolocation?.coordinates;   // Socrata serves this point as [lat, lon]
        const ll = c && Math.abs(c[0]) < 90 && c[1] < 0 ? [r3(c[1]), r3(c[0])] : c ? [r3(c[0]), r3(c[1])] : null;
        return { t: azLocal(r.received_date_time), type: clean(r.final_case_type_description).toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()), addr: clean(r.location), ll, pri: r.final_priority ? +r.final_priority : null };
      }).filter((x) => Number.isFinite(x.t)));
    },
  },
  "phoenix-city": {
    name: "Phoenix Police", portal: "https://www.phoenixopendata.com/", credit: "City of Phoenix Open Data, Calls for Service (ODC-BY)", licence: "ODC-BY", live: false, lag: "published daily but about a week behind",
    load: () => {
      const q = new URLSearchParams({ resource_id: "ed707785-26b6-4949-9b04-5700b8a0125c", fields: "CALL_RECEIVED,FINAL_CALL_TYPE,HUNDREDBLOCKADDR,DISPOSITION", sort: "_id desc", limit: "4000" });
      return json(`https://www.phoenixopendata.com/api/3/action/datastore_search?${q}`).then((j) => {
        const rows = (j.result?.records || []).map((r) => ({ t: azLocal(clean(r.CALL_RECEIVED)), type: clean(r.FINAL_CALL_TYPE).toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()), addr: clean(r.HUNDREDBLOCKADDR), ll: null, pri: null })).filter((x) => Number.isFinite(x.t));
        // the newest whole day in the file (it ends at midnight of the last day published)
        const last = d3.max(rows, (r) => r.t); return rows.filter((r) => r.t > last - 24 * 3600e3);
      });
    },
  },
  glendale: {
    name: "Glendale Police", portal: "https://opendata.glendaleaz.com/", credit: "City of Glendale Open Data, Police Calls for Service (no licence stated · non-commercial use)", licence: "no licence stated · non-commercial use", live: false, lag: "published daily but a few days behind",
    // a table (no coordinates); its times are Arizona wall-clock times stored as if UTC
    load: () => arcgis("https://services1.arcgis.com/9fVTQQSiODPjLUTa/arcgis/rest/services/Police_Calls_for_Service/FeatureServer/1", { where: "1=1", outFields: "CallDatetime,CallType,Location,CallPriority", orderByFields: "CallDatetime DESC", resultRecordCount: "1500" })
      .then((fs) => fs.map(({ attributes: a }) => ({ t: a.CallDatetime + 7 * 3600e3, type: title(clean(a.CallType).replace(/^(\d+-\d+\s+|[A-Z0-9]{1,6}\s*-\s*)/, "")) || "Unspecified call", addr: block(a.Location), ll: null, pri: a.CallPriority ? +a.CallPriority : null }))
        .filter((x) => Number.isFinite(x.t))),
  },
  scottsdale: {
    name: "Scottsdale Police", portal: "https://data.scottsdaleaz.gov/", credit: "Contains information from the City of Scottsdale Open Data Portal, Police Calls for Service, under the City of Scottsdale Open Database License (non-commercial use)", licence: "City of Scottsdale Open Database License (non-commercial)", live: false, lag: "published weekly, about two weeks behind",
    load: () => arcgis("https://maps.scottsdaleaz.gov/arcgis/rest/services/OpenData_Tabular/MapServer/2", { where: "1=1", outFields: "CreateDate,CFS_English,StreetDirectionalPrefix,StreetName,StreetType,CrossStreet1,CrossStreet2", orderByFields: "CreateDate DESC", resultRecordCount: "1000" })
      .then((fs) => fs.map(({ attributes: a }) => { const st = clean([a.StreetDirectionalPrefix, a.StreetName, a.StreetType].filter(Boolean).join(" ")), x = [a.CrossStreet1, a.CrossStreet2].map(clean).filter(Boolean);
        return { t: a.CreateDate + 7 * 3600e3, type: clean(a.CFS_English).replace(/:/g, " · ") || "Unspecified call", addr: st ? `${st}${x.length === 2 ? ` between ${x[0]} and ${x[1]}` : x.length ? ` near ${x[0]}` : ""}` : "", ll: null, pri: null }; })
        .filter((x) => Number.isFinite(x.t))),
  },
  chandler: {
    name: "Chandler Police", portal: "https://data.chandlerpd.com/", credit: "Chandler Police Department Open Data, Calls for Service (no licence stated · non-commercial use)", licence: "no licence stated · non-commercial use", live: false, lag: "a daily file, copied when the Open Places data job runs",
    load: () => json("../data/phoenix/calls_chandler.json").then((j) => j.rows.map((r) => ({ ...r, type: clean(r.type) || "Unspecified call" }))),
  },
};
export const CALL_AT = Object.keys(FEEDS);

// call types → four groups, for the map colours and the legend (a reading of the type's name, not a classification)
const GROUPS = [
  ["violence", /shots|shoot|assault|fight|weapon|gun|robbery|stab|threat|domestic|kidnap|homicide|fired/i, "var(--bad)", "violence or weapons"],
  ["traffic", /traffic|accident|collision|crash|vehicle|hit and run|dui|driving|road/i, "var(--warn)", "traffic"],
  ["property", /theft|burglar|shoplift|vandal|fraud|stolen|trespass|criminal damage|break/i, "var(--m-nwsafety, var(--accent))", "property"],
  ["other", /./, "var(--muted)", "other calls"],
];
const groupOf = (type) => GROUPS.find(([, re]) => re.test(type || "")) || GROUPS[GROUPS.length - 1];

function callsNeed(ctx) {
  const F = FEEDS[ctx.place.id]; if (!F) return null;
  const c = cached(`calls:${ctx.place.id}:${bucket(F.live)}`, F.load, ctx);
  if (c.err) return { err: c.err }; if (!c.data) return null;
  const rows = c.data, newest = d3.max(rows, (r) => r.t) || null;
  const day = rows.filter((r) => newest && r.t > newest - 24 * 3600e3);
  const types = d3.rollups(day, (v) => v.length, (r) => r.type).sort((a, b) => b[1] - a[1]);
  const groups = GROUPS.map(([id, , color, label]) => ({ id, color, label, n: day.filter((r) => groupOf(r.type)[0] === id).length }));
  const ageH = newest ? (Date.now() - newest) / 3600e3 : null;
  return { F, rows, day, newest, ageH, types, groups };
}
const fTime = (t, ctx) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: tzOf(ctx.place) || "America/Phoenix" });
const fDayTime = (t, ctx) => new Date(t).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tzOf(ctx.place) || "America/Phoenix" });
const fDate = (t, ctx) => new Date(t).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: tzOf(ctx.place) || "America/Phoenix" });

function callsPanel(ctx, d) {
  const n = ctx.place.name, max = d.types[0]?.[1] || 1;
  const recent = d.ageH != null && d.ageH < 60;
  const head = d.F.live ? `${f0(d.day.length)} calls in the 24 hours to ${fTime(d.newest, ctx)}` : recent ? `${f0(d.day.length)} calls in the 24 hours to ${fDayTime(d.newest, ctx)}, the city's latest daily update` : `${f0(d.day.length)} calls in the 24 hours to ${fDayTime(d.newest, ctx)}, the newest the city has published`;
  return float(el("div", { class: "civ-fp-body" },
    lede(`Calls for service ${d.F.name} logged in ${n}: what people reported or officers saw, not crimes found. ${head}.`),
    el("div", { class: "scw-kvs" },
      kv(d.F.live ? "Calls, last 24 hours" : "Calls, newest 24 hours", f0(d.day.length), { note: d.F.live || recent ? `newest ${fDayTime(d.newest, ctx)}` : `the file runs about ${Math.round(d.ageH / 24)} days behind`, hl: true }),
      ...d.groups.filter((g) => g.id !== "other").map((g) => kv(g.label[0].toUpperCase() + g.label.slice(1), f0(g.n), { note: "by the call type's name" }))),
    el("p", { class: "scw-sub" }, "Commonest call types"),
    el("div", { class: "scw-bars" }, ...d.types.slice(0, 7).map(([t, v]) => el("div", { class: "scw-bar", title: `${t}: ${v}` },
      el("span", { style: "white-space:nowrap;overflow:hidden;text-overflow:ellipsis" }, t), el("i", {}, el("u", { style: `width:${Math.max(2, (100 * v) / max)}%;background:${groupOf(t)[2]};opacity:.85` })), el("b", {}, f0(v))))),
    foot(`${d.F.credit} · counts and 100-block addresses only, no names`)), "nwc:calls");
}
function latestPanel(ctx, d) {
  return float(el("div", { class: "civ-fp-body" },
    el("div", { class: "scw-kvs" }, ...d.day.slice(0, 9).map((r) => kv(r.type, fTime(r.t, ctx), { note: r.addr || "location withheld" }))),
    legend(...GROUPS.map(([id, , c, l]) => [c, l, id === "traffic" ? "ring" : id === "other" ? "small" : ""])),
    el("p", { class: "note" }, `${d.day.some((r) => r.ll) ? "Map points are rounded to about 100 m; the" : "This file has no coordinates, so nothing is mapped; the"} addresses are the city's own 100-block masks. ${d.F.live ? "Updated every 15 minutes while the page is open." : `The file is ${d.F.lag}.`}`),
    foot(`${d.F.licence} · ${d.F.portal.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}`)), "nwc:latest");
}
const placesFile = (ctx) => file("phoenix/places.json", ctx);
const shape = (ctx) => placesFile(ctx).data?.features.find((f) => f.properties.id === ctx.place.id) || null;
const CALLS = { id: "nwc-pts", title: "Police calls, last 24 hours", icon: "siren", color: "var(--m-nwsafety, var(--accent))", kind: "circle",
  data: (ctx) => { const d = callsNeed(ctx); if (!d || d.err) return null;
    return fc(d.day.filter((r) => r.ll).map((r, i) => pt(r.ll, { id: `c${i}`, title: r.type, body: `${r.addr} · ${fDayTime(r.t, ctx)}`, color: groupOf(r.type)[2], r: groupOf(r.type)[0] === "other" ? 3.5 : 5, hollow: groupOf(r.type)[0] === "traffic" ? 1 : undefined, meta: d.F.credit }))); } };
const ME = { id: "nwc-me", title: "This city", kind: "fill", passive: true, color: "var(--m-nwprofile, var(--accent))",
  data: (ctx) => { const f = shape(ctx); return f ? fc([{ ...f, properties: { title: ctx.place.name, fop: 0.05 } }]) : null; } };
const stage = {
  layout: "map", pane: "none",
  layers: [ME, CALLS],
  view: (ctx) => { const f = shape(ctx); if (!f) return { center: ctx.place.ll, zoom: 11 };
    // Phoenix is vast: frame its populated core around the city hall pin rather than the whole outline
    return ctx.place.id === "phoenix-city" ? viewOf([[-112.25, 33.36], [-111.93, 33.72]], 10.6) : viewOf(bboxOf(f.geometry, 0.01), 11.4); },
  panels: (ctx) => { const d = callsNeed(ctx);
    if (!d || d.err) return [{ id: "nwc-calls", title: "Calls for Service", place: "left", el: wait(d, "the calls") }];
    return [{ id: "nwc-calls", title: "Calls for Service", place: "left", el: callsPanel(ctx, d) }, { id: "nwc-latest", title: "Latest Calls", place: "right", el: latestPanel(ctx, d) }]; },
};
export const callsDef = (K) => ({
  id: "nwcalls", title: "Police Calls", tileTitle: "Police Calls", scale: "muni", at: CALL_AT, reach: 2, eyebrow: "City", heading: "Police Calls",
  stage, need: callsNeed,
  status: (ctx) => { const F = ctx && FEEDS[ctx.place?.id], d = ctx && callsNeed(ctx);
    if (F && !F.live) return { kind: "data", text: d?.newest ? `Data · to ${fDate(d.newest, ctx)}` : "Data", long: `${F.credit}: ${F.lag}, so shown as data. Counts, call types and 100-block addresses only; no names.` };
    return { kind: "live", text: "Live", long: `${F ? F.credit : "City open data"}: calls for service, fetched on demand every 15 minutes while the page is open. 100-block addresses, points rounded to ~100 m, no names.` }; },
  source: (ctx) => (ctx && FEEDS[ctx.place?.id]?.credit) || "City open data",
  badge: (d) => f0(d.day.length),
  tileKpis: (d) => [[f0(d.day.length), d.F.live ? "police calls, last 24 hours" : "police calls, newest day"], [d.types[0]?.[0] || "—", "commonest call type"]],
  kpis: (d) => [["Calls", f0(d.day.length), d.F.live ? "last 24 hours" : "newest day published"], ["Commonest", d.types[0]?.[0] || "—", d.types[0] ? `${d.types[0][1]} calls` : ""]],
  mini: (host, d) => K.rowsList(host, d.types.slice(0, 4).map(([t, v]) => [t, f0(v), v / (d.types[0]?.[1] || 1)]), { fit: true, bars: true }),
});
