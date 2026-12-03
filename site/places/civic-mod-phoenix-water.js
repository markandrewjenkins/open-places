// Open Places: Water Supply for Arizona places (Phoenix, Tucson). The Valley runs on two systems: the Colorado River
// through the Central Arizona Project (Lake Mead, Lake Powell, the shortage tiers) and SRP's Salt and Verde reservoirs.
// The shared Water Supply page shows Lake Mead and its odds from water/water.json; for Arizona this file adds Lake Powell
// and the Salt–Verde and Gila reservoirs live from USGS gauges, and drops the California reservoir list.
//
// Source: USGS Water Services IV (public domain, keyless, CORS-open): Lake Powell elevation (62614) and reservoir storage
// (00054, acre-feet) at Horseshoe and Bartlett (Verde, SRP), Cragin (C.C. Cragin, SRP), San Carlos (Gila) and Lake Mohave.
// Roosevelt, the Salt system's largest, has no USGS storage series; SRP's Daily Water Report has it, and stays a link
// (its terms don't cover republishing).

import { get as cached, provinceOf } from "./civic-data.js";

export const covers = (ctx) => provinceOf(ctx.place)?.id === "az";
export const SRP_LINK = "https://streamflow.watershedconnection.com/Dwr";
const SITES = [
  ["09379900", "Lake Powell", "Colorado River · Glen Canyon Dam", "elev"],
  ["09422500", "Lake Mohave", "Colorado River · Davis Dam", "af"],
  ["09509502", "Bartlett", "Verde River · SRP", "af"],
  ["09509501", "Horseshoe", "Verde River · SRP", "af"],
  ["09398300", "C.C. Cragin", "East Clear Creek · SRP", "af"],
  ["09469000", "San Carlos", "Gila River · Coolidge Dam", "af"],
];
export const W_CREDIT_AZ = "Bureau of Reclamation (Lake Mead, via water/water.json) · USGS reservoir gauges, live · USDA NRCS SNOTEL (public domain) · SRP reservoirs: SRP Daily Water Report (link)";

/** the USGS reservoir readings: [{ id, name, sub, kind, v, t, ll }] */
export function reservoirs(ctx) {
  return cached("usgs:az:res", () => fetch(`https://waterservices.usgs.gov/nwis/iv/?${new URLSearchParams({ format: "json", sites: SITES.map((s) => s[0]).join(","), parameterCd: "62614,00054" })}`)
    .then((r) => { if (!r.ok) throw new Error(`USGS ${r.status}`); return r.json(); })
    .then((j) => SITES.map(([id, name, sub, kind]) => {
      const t = j.value.timeSeries.find((x) => x.sourceInfo.siteCode[0].value === id && x.variable.variableCode[0].value === (kind === "elev" ? "62614" : "00054"));
      const v = t?.values[0]?.value.at(-1), g = t?.sourceInfo.geoLocation.geogLocation;
      return v && g ? { id, name, sub, kind, v: +v.value, t: v.dateTime, ll: [g.longitude, g.latitude] } : null;
    }).filter(Boolean)), ctx);
}
const f0 = (v) => Math.round(v).toLocaleString("en-US");
const fmt = (r) => (r.kind === "elev" ? `${f0(r.v)} ft` : r.v >= 1e6 ? `${(r.v / 1e6).toFixed(2)} M af` : `${f0(r.v / 1000)}k af`);

/** where Lake Mead sits among the shortage bands today (water.json levels), as a short phrase */
export function meadBand(w) {
  const e = w.projections.mead.elev_now, lv = w.levels.mead.filter(([x]) => x > 900).sort((a, b) => b[0] - a[0]);
  const below = lv.filter(([x]) => e < x).at(-1);
  return below ? `${f0(e)} ft, below the ${below[1]} line (${f0(below[0])} ft)` : `${f0(e)} ft, above the Tier 1 line (1,075 ft)`;
}
/** the odds panel's second half for Arizona: [title, rows] with rows [label, value, bar, highlight] */
export function azRows(ctx, w) {
  const c = reservoirs(ctx);
  const rows = c.data ? c.data.map((r) => [`${r.name} · ${r.sub}`, fmt(r), r.kind === "elev" && w ? Math.max(0, Math.min(1, (r.v - 3370) / (w.full_pool.powell - 3370))) : null, r.kind === "elev"])
    : [[c.err ? "USGS isn't answering" : "Loading USGS gauges…", "", null, false]];
  rows.push(["Roosevelt and the Salt system", "SRP report ↗", null, false]);
  return rows;
}
export const azLede = (w) => `Odds Lake Mead sits below each shortage tier on January 1 (our model; Mead is at ${meadBand(w)}), then Arizona's reservoirs from USGS gauges, live. Powell's bar runs from dead pool (3,370 ft) to full (3,700 ft).`;

const fc = (features) => ({ type: "FeatureCollection", features });
export const AZ_RES = { id: "w-azres", title: "Arizona reservoirs", kind: "circle", icon: "droplet", color: "var(--m-water, var(--accent))",
  data: (ctx) => { if (!covers(ctx)) return null; const c = reservoirs(ctx).data; if (!c) return null;
    return fc(c.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { id: r.id, title: `${r.name}: ${fmt(r)}`, r: r.kind === "elev" ? 10 : 6 + Math.sqrt(r.v / 1e5) * 2.5,
      color: "var(--m-water, var(--s1))", body: r.kind === "elev" ? `${r.sub}. Elevation above sea level; full pool 3,700 ft, minimum power pool 3,490 ft.` : `${r.sub}. Storage in acre-feet.`, meta: `USGS ${r.id} · live` } }))); } };
export const azView = (ctx) => (covers(ctx) ? { center: [-112.6, 35.0], zoom: 6.3 } : null);

/** wrap the shared Water Supply module for Arizona: Powell and the SRP reservoirs instead of California's list */
export function withArizona(def, h) {
  const out = { ...def };
  out.need = (ctx, ...a) => { const d = def.need(ctx, ...a); if (!d || d.err || !covers(ctx)) return d; const r = reservoirs(ctx); return { ...d, az: true, res: r.data, resErr: r.err }; };
  out.source = (ctx) => (covers(ctx) ? "USBR + USGS" : def.source(ctx));
  out.status = (ctx) => { const s = def.status(ctx); return covers(ctx) ? { ...s, long: "Published data (water/water.json): Lake Mead and its shortage odds; USGS reservoir gauges live (Powell, Mohave, Bartlett, Horseshoe, Cragin, San Carlos); SRP's own report linked" } : s; };
  const powell = (d) => d.res?.find((r) => r.kind === "elev")?.v ?? d.w.projections.powell?.elev_now;
  const sv = (d) => d.res?.filter((r) => /SRP/.test(r.sub)).reduce((a, r) => a + r.v, 0);
  out.tileKpis = (d, ...a) => (d?.az ? [[`${Math.round(d.mead)} ft`, "Lake Mead (Tier 1 < 1,075)"], [powell(d) ? `${f0(powell(d))} ft` : "—", "Lake Powell (full 3,700)"]] : def.tileKpis(d, ...a));
  out.kpis = (d, ...a) => (d?.az ? [["Lake Mead", `${Math.round(d.mead)} ft`, "Tier 1 below 1,075"], ["Odds below 1,075 Jan 1", `${Math.round(d.t1.p_below_jan1 * 100)}%`, "our model"],
    ["Lake Powell", powell(d) ? `${f0(powell(d))} ft` : "—", "full pool 3,700 · power 3,490"], ["Verde + Cragin (SRP)", sv(d) ? `${f0(sv(d) / 1000)}k af` : "—", "USGS, live · Roosevelt: SRP report"]] : def.kpis(d, ...a));
  out.main = (d, ...a) => { const m = def.main(d, ...a); if (!d?.az) return m;
    return { ...m, listTitle: "Arizona Reservoirs", list: (host) => h.rowsList(host, d.res ? d.res.map((r) => [`${r.name} · ${r.sub}`, fmt(r)]).concat([["Roosevelt and the Salt system", "SRP Daily Water Report (link)"]]) : [[d.resErr ? "USGS isn't answering" : "Loading USGS gauges…", ""]]) }; };
  return out;
}
