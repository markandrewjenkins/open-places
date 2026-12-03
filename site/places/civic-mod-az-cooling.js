// Open Places: cooling, hydration and respite sites in Arizona for the Heat & Health pages (Sun City West's and every
// Maricopa County town's), live from two public ArcGIS layers (keyless, CORS-open, fetched once per visit and cached):
//   * MAG Heat Relief Network (Maricopa County, ~120 sites with daily hours and a season, May 1 – Oct 31 in 2026)
//     services1.arcgis.com/MdyCMZnX1raZ7TS3/…/HRN_Public_view/FeatureServer/0
//   * ADHS Statewide Heat Preparedness Network (the other counties: Pima/Tucson, Pinal, Yuma…; some open year-round)
//     services1.arcgis.com/mpVYz37anSdrK4d8/…/Public_Statewide_Heat_Preparedness_Network_Locations/FeatureServer/19
// Neither states a licence, only a disclaimer ("users … should independently verify"); Open Places is non-commercial, so
// they are shown with that wording and a link to each network's own map. No phone numbers or contact names are used.
import * as d3 from "d3";
import { get as cached, km } from "./civic-data.js";

const MAG = "https://services1.arcgis.com/MdyCMZnX1raZ7TS3/arcgis/rest/services/HRN_Public_view/FeatureServer/0/query";
const ADHS = "https://services1.arcgis.com/mpVYz37anSdrK4d8/arcgis/rest/services/Public_Statewide_Heat_Preparedness_Network_Locations/FeatureServer/19/query";
export const COOL_CREDIT = "MAG Heat Relief Network; ADHS Heat Preparedness Network (no licence stated · non-commercial use; verify before going)";
export const COOL_LINK = "https://azmag.gov/Programs/Heat-Relief-Network";
export const COOL_C = "#14a3b8";   // cyan: apart from the hospitals' blue and AirNow's green-to-red

const json = (u, q) => fetch(`${u}?${new URLSearchParams({ f: "json", outSR: "4326", returnGeometry: "true", resultRecordCount: "2000", ...q })}`)
  .then((r) => { if (!r.ok) throw new Error(`${u.split("/services/")[1]?.split("/")[0]}: ${r.status}`); return r.json(); })
  .then((j) => { if (j.error) throw new Error(j.error.message || "ArcGIS error"); return j.features || []; });
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const day = (t) => (t == null ? null : typeof t === "number" ? new Date(t).toISOString().slice(0, 10) : String(t).slice(0, 10));
const t12 = (s) => clean(s).replace(/^(\d{1,2})_(\d{2})_(AM|PM)$/i, (_, h, m, ap) => `${+h}${m === "00" ? "" : `:${m}`} ${ap.toUpperCase()}`);
const TYPE = { "Cooling Center": "Cooling centre", Cooling_Center: "Cooling centre", "Hydration Station": "Hydration station", Hydration_Station: "Hydration station", "Respite Center": "Respite centre", Respite_Center: "Respite centre" };
const fSeason = (a, b) => { const f = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" }); return a && b ? `${f(a)} – ${f(b)}, ${b.slice(0, 4)}` : ""; };

/** every site → [{ id, name, type, addr, hours, open, season, yearRound, src, ll }] (both layers, merged) */
export function coolingSites(ctx) {
  return cached("az:cooling", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const [m, a] = await Promise.allSettled([
      json(MAG, { where: "Active='Yes'", outFields: "OBJECTID,City,Year,Organization,Location,Address,Start_Date,End_Date,HeatRelief_Type,Hours,Pets,ADA_accessible" }),
      json(ADHS, { where: "County <> 'Maricopa County' AND Year >= 2025", outFields: "OBJECTID,City,Year,Organization,Facility,Address,Start_Date,End_Date,HydrationActivities,MondayOpen,MondayClose,SaturdayOpen,Open24seven,YearRound,SeasonStatus,Pets,ADA_accessible,County" }),
    ]);
    if (m.status === "rejected" && a.status === "rejected") throw m.reason;
    const out = [];
    for (const { attributes: x, geometry: g } of m.value || []) {
      if (!g || !Number.isFinite(g.x)) continue;
      const s = day(x.Start_Date), e = day(x.End_Date);
      out.push({ id: `mag${x.OBJECTID}`, name: clean(x.Location) || clean(x.Organization), org: clean(x.Organization), type: TYPE[clean(x.HeatRelief_Type)] || "Heat relief site", addr: clean(x.Address),
        hours: clean(x.Hours), open: !!(s && e && s <= today && today <= e), season: fSeason(s, e), end: e, yearRound: false, src: "MAG", city: clean(x.City), ll: [g.x, g.y] });
    }
    for (const { attributes: x, geometry: g } of a.value || []) {
      if (!g || !Number.isFinite(g.x)) continue;
      const s = day(x.Start_Date), e = day(x.End_Date), yr = /^yes$/i.test(clean(x.YearRound));
      const mo = x.MondayOpen && x.MondayClose ? `Mon ${t12(x.MondayOpen)}–${t12(x.MondayClose)}${x.SaturdayOpen ? "" : ", closed weekends"}` : "";
      out.push({ id: `adhs${x.OBJECTID}`, name: clean(x.Facility) || clean(x.Organization), org: clean(x.Organization), type: TYPE[clean(x.HydrationActivities)] || "Heat relief site", addr: clean(x.Address),
        hours: /^yes$/i.test(clean(x.Open24seven)) ? "Open 24/7" : mo, open: yr || !!(s && e && s <= today && today <= e), season: yr ? "year-round" : fSeason(s, e), end: e, yearRound: yr, src: "ADHS", city: clean(x.City), ll: [g.x, g.y] });
    }
    return { sites: out, magErr: m.status === "rejected", adhsErr: a.status === "rejected" };
  }, ctx);
}

/** the sites near a place: { near (≤ max km, nearest first), open, season (the MAG season text), err } or null while loading */
export function coolingNear(ctx, max = 15) {
  const c = coolingSites(ctx);
  if (c.err) return { err: c.err };
  if (!c.data) return null;
  const near = c.data.sites.map((x) => ({ ...x, km: km(x.ll, ctx.place.ll) })).filter((x) => x.km <= max).sort((a, b) => b.open - a.open || a.km - b.km);
  const mag = c.data.sites.find((x) => x.src === "MAG" && x.season);
  return { near, open: near.filter((x) => x.open), season: mag?.season || "", magOpen: c.data.sites.some((x) => x.src === "MAG" && x.open), all: c.data.sites.length };
}

/** a one-line summary for the Cooling & Care panels */
export function coolingNote(d, n) {
  if (!d) return "Loading the heat relief sites…";
  if (d.err) return "The heat relief networks aren't answering.";
  if (!d.near.length) return `No heat relief site listed within 15 km of ${n}.`;
  if (d.open.length) return `${d.open.length} open now within 15 km${d.near.length > d.open.length ? `, ${d.near.length - d.open.length} more in season only` : ""}.`;
  return `${d.near.length} within 15 km, closed for the season: the network ran ${d.season || "May to October"} and reopens in May.`;
}

/** map layer: open sites full colour, out-of-season ones small and faint */
export const COOL_PTS = { id: "az-cool", title: "Cooling and hydration sites", icon: "droplet", color: COOL_C, kind: "circle",
  data: (ctx) => { const d = coolingNear(ctx, 25); if (!d || d.err) return null;
    return { type: "FeatureCollection", features: d.near.map((x) => ({ type: "Feature", geometry: { type: "Point", coordinates: x.ll },
      properties: { id: x.id, title: x.name, r: x.open ? 6 : 4, color: x.open ? COOL_C : "var(--muted)",
        body: `${x.type}${x.open ? " · open season" : " · closed for the season"}${x.hours ? ` · ${x.hours}` : ""}${x.addr ? ` · ${x.addr}` : ""}`,
        meta: `${x.km.toFixed(1)} km · ${x.src === "MAG" ? "MAG Heat Relief Network" : "ADHS"} (${x.season || "season not stated"}) · no licence stated` } })) }; } };

export const fKm = (v) => `${d3.format(".1f")(v)} km`;
