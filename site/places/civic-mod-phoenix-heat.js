// Open Places: heat for Arizona places (the Forecast page's Heat panel and Right Now items). Heat is the Valley's main
// weather hazard, so the forecast says how risky the coming week is, how many 110 °F days the year has had, and whether
// Phoenix's Trail Heat Safety restrictions are on.
//
// Sources (all public domain, keyless, CORS-open, called from the browser and cached for the session):
//   NWS HeatRisk (experimental) ImageServer getSamples: seven daily rasters, 0 little/none … 4 extreme, at the place
//     mapservices.weather.noaa.gov/experimental/rest/services/NWS_HeatRisk/ImageServer
//   NOAA RCC ACIS StnData: daily highs for the threaded record (PHXthr Sky Harbor; TUSthr for Tucson) this year and last
//   NWS point alerts (civic-data nwsPoint): an Extreme Heat Warning in effect
// The trail rule is the City of Phoenix Trail Heat Safety Program as published on phoenix.gov (checked 2026-11-26):
// on days the NWS has an Extreme Heat Warning for Phoenix, these trails close 8 am to 5 pm. It is a rule applied to the
// live warning, not a City feed, and the panel says so.

import { el } from "../src/shared/ui.js";
import { get as cached, nwsPoint, provinceOf, tzOf } from "./civic-data.js";

const isAZ = (ctx) => provinceOf(ctx.place)?.id === "az";
const isPHX = (ctx) => ctx.place.id === "phoenix";
const HR = "https://mapservices.weather.noaa.gov/experimental/rest/services/NWS_HeatRisk/ImageServer/getSamples";
export const HR_NAMES = ["Little or none", "Minor", "Moderate", "Major", "Extreme"];
const HR_COL = ["var(--live, var(--good))", "var(--warn)", "color-mix(in srgb, var(--warn) 45%, var(--bad))", "var(--bad)", "color-mix(in srgb, var(--bad) 70%, #8a2be2)"];
const TRAILS = ["Echo Canyon and Cholla trails (Camelback Mountain)", "Piestewa Peak Summit Trail and its associated trails", "South Mountain: Holbert, Mormon, Hau'pal Loop and National via Pima Canyon"];
const TRAIL_SRC = "https://www.phoenix.gov/administration/departments/parks/activities-facilities/trails/heat-safety.html";
const WARN = /(extreme|excessive) heat warning/i;

const json = (u, init) => fetch(u, init).then((r) => { if (!r.ok) throw new Error(`${u.split("?")[0]}: ${r.status}`); return r.json(); });

/** HeatRisk for the next seven days at the place: [{ t (valid time, ms), v 0–4 }] in date order */
export function heatRisk(ctx) {
  const [lon, lat] = ctx.place.ll, k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  return cached(`hr:${k}`, () => json(`${HR}?${new URLSearchParams({ geometry: JSON.stringify({ x: lon, y: lat, spatialReference: { wkid: 4326 } }), geometryType: "esriGeometryPoint", returnFirstValueOnly: "false", outFields: "name,idp_validtime", f: "json" })}`)
    .then((j) => (j.samples || []).filter((s) => /^HeatRisk_\d_/.test(s.attributes?.name || "")).map((s) => ({ day: +s.attributes.name.match(/_(\d)_/)[1], t: s.attributes.idp_validtime, v: Math.round(+s.value) }))
      .filter((s) => s.v >= 0 && s.v <= 4).sort((a, b) => a.day - b.day)), ctx);
}
/** days at or over 110 °F at the place's ACIS station this year and last: { name, year, n, max, last, prevN } */
const STN = { tucson: ["TUSthr", "Tucson airport"] }, stnOf = (ctx) => STN[ctx.place.id] || ["PHXthr", "Sky Harbor"];   // ACIS threaded records
export function hotDays(ctx) {
  const y = new Date().getFullYear(), today = new Date().toISOString().slice(0, 10), [sid, name] = stnOf(ctx);
  return cached(`acis:110:${sid}:${today}`, () => json("https://data.rcc-acis.org/StnData", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sid, sdate: `${y - 1}-01-01`, edate: today, elems: [{ name: "maxt" }] }) }).then((j) => {
      const rows = (j.data || []).map(([d, v]) => [d, +v]).filter(([, v]) => Number.isFinite(v));
      const cur = rows.filter(([d]) => d.startsWith(String(y))), prev = rows.filter(([d]) => d.startsWith(String(y - 1)));
      const hot = cur.filter(([, v]) => v >= 110);
      return { name, year: y, n: hot.length, max: cur.length ? Math.max(...cur.map(([, v]) => v)) : null, last: hot.at(-1)?.[0] || null, prevN: prev.filter(([, v]) => v >= 110).length };
    }), ctx);
}
/** an Extreme Heat Warning covering the place now (NWS point alerts), or null */
function heatWarning(ctx) { const c = nwsPoint(ctx.place.ll, ctx); return (c.data || []).find((f) => WARN.test(f.properties.event)) || null; }

const fDay = (t, ctx) => new Date(t).toLocaleDateString([], { weekday: "short", timeZone: tzOf(ctx.place) || undefined });
const fDate = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" });
const fC = (f) => Math.round(((f - 32) * 5) / 9);

/** the Forecast page's Heat panel for Arizona places, or null elsewhere */
export function heatPanel(ctx) {
  if (!isAZ(ctx)) return null;
  const hr = heatRisk(ctx), hd = hotDays(ctx), w = heatWarning(ctx), body = el("div", { class: "civ-fp-body" });
  if (hr.data?.length) {
    const top = hr.data.reduce((a, b) => (b.v > a.v ? b : a));
    body.append(el("p", {}, `HeatRisk today: ${HR_NAMES[hr.data[0].v].toLowerCase()}${top.v > hr.data[0].v ? `; highest this week ${HR_NAMES[top.v].toLowerCase()} on ${fDay(top.t, ctx)}` : " all week"}.`),
      el("div", { role: "img", "aria-label": "HeatRisk, next seven days", style: "display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin:6px 0" },
        ...hr.data.map((s) => el("div", { title: `${fDay(s.t, ctx)}: ${HR_NAMES[s.v]} (${s.v} of 4)`, style: "text-align:center;font-size:11px" },
          // the level as a number on the bar as well as its colour
          el("i", { style: `display:block;height:14px;border-radius:var(--r-xs);background:${HR_COL[s.v]};opacity:${s.v ? 1 : 0.45};font:700 11px/14px var(--fig);font-style:normal;color:${s.v >= 2 ? "#fff" : "var(--ink)"}` }, String(s.v)), el("small", {}, fDay(s.t, ctx))))));
  } else body.append(el("p", { class: "note civ-empty" }, hr.err ? "NWS HeatRisk isn't answering." : "Loading NWS HeatRisk…"));
  if (hd.data) body.append(el("p", {}, `${hd.data.n} day${hd.data.n === 1 ? "" : "s"} at or above 110 °F (43 °C) at ${hd.data.name} in ${hd.data.year}${hd.data.last ? `, the last on ${fDate(hd.data.last)}` : ""}; ${hd.data.prevN} in ${hd.data.year - 1}. Hottest this year ${hd.data.max} °F (${fC(hd.data.max)} °C).`));
  else if (hd.err) body.append(el("p", { class: "note" }, "NOAA ACIS isn't answering, so the 110 °F count is missing."));
  if (isPHX(ctx)) body.append(el("p", {}, w ? `Trail Heat Safety restrictions are on (Extreme Heat Warning until ${new Date(w.properties.ends || w.properties.expires).toLocaleString([], { weekday: "short", hour: "numeric", timeZone: tzOf(ctx.place) || undefined })}): ${TRAILS.join("; ")} close 8 am to 5 pm.`
    : "Phoenix's Trail Heat Safety restrictions are off: they apply only on days with an NWS Extreme Heat Warning."));
  body.append(el("div", { class: "civ-fp-foot" }, el("span", {}, `NWS HeatRisk (experimental) and NOAA ACIS (public domain), live${isPHX(ctx) ? " · trail rule: City of Phoenix Trail Heat Safety Program, applied to the live NWS warning" : ""}`)));
  return { id: "wx-heat", title: "Heat", place: "left", el: body };
}

/** Right Now items for Arizona places: { items, checked }, or null elsewhere */
export function heatAlerts(ctx) {
  if (!isAZ(ctx)) return null;
  const p = ctx.place, items = [], hr = heatRisk(ctx), lvl = p.level === "muni" ? "muni" : p.level, checked = [["NWS HeatRisk", hr.data ? "live" : hr.err ? "error" : "…"]];
  const w = heatWarning(ctx);
  if (isPHX(ctx) && w) items.push({ sev: 2, title: "Trail heat restrictions in effect", where: "Camelback, Piestewa Peak, South Mountain · 8 am to 5 pm",
    text: `${TRAILS.join("; ")} close 8 am to 5 pm while the NWS Extreme Heat Warning lasts (City of Phoenix Trail Heat Safety Program).`, since: w.properties.onset || w.properties.effective,
    until: w.properties.ends || w.properties.expires, src: "City of Phoenix rule", kind: "live", level: lvl, here: true, scaleName: "Heat", href: TRAIL_SRC, id: `phx-trails:${w.properties.id}` });
  const soon = (hr.data || []).slice(0, 2).filter((s) => s.v >= 3);
  if (soon.length && !w) { const s = soon.reduce((a, b) => (b.v > a.v ? b : a));
    items.push({ sev: s.v >= 4 ? 2 : 1, title: `HeatRisk ${HR_NAMES[s.v].toLowerCase()} ${s.day === 1 ? "today" : "tomorrow"}`, where: p.short, text: `NWS HeatRisk level ${s.v} of 4: heat that affects ${s.v >= 4 ? "anyone without cooling or hydration" : "most people, not only the sensitive"}.`,
      src: "NWS HeatRisk", kind: "live", level: lvl, here: true, scaleName: "Heat", href: "#weather", id: `heatrisk:${s.t}:${s.v}` }); }
  if (isPHX(ctx)) checked.push(["Phoenix trail heat rule", nwsPoint(p.ll, ctx).data ? "live" : "…"]);
  return { items, checked };
}
