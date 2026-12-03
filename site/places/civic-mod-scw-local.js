// Open Places: Sun City West's local news, events and building activity, live:
//   * Recreation Centers of Sun City West: news posts and the events calendar (suncitywest.com WordPress REST API and The
//     Events Calendar API; keyless, CORS-open). The site states no reuse terms (no licence stated · non-commercial use):
//     headlines, dates, venues and links only; organisers' names are never used.
//   * Maricopa County News Flash (maricopa.gov RSS, © all rights reserved): headlines, dates and links only, through the
//     relay's /az/news.json (the County's feed sends no CORS header). Before the owner redeploys the relay the route
//     answers 404 and the panel says so.
//   * Maricopa County building permits (the County's ArcGIS layer, keyless, CORS-open): counts only, by kind of work, for
//     ZIP 85375 over the past 12 months. Its terms prohibit download "for commercial intent or resale"; Open Places is
//     non-commercial. No addresses, parcels, descriptions or names are read.
// Each fetched once per visit (news hourly, events and permits on page load) and cached.
import { el } from "../src/shared/ui.js";
import { get as cached, tzOf } from "./civic-data.js";
import { relayURL } from "../src/shared/relay.js";

const json = (u, init) => fetch(u, init).then((r) => { if (!r.ok) throw Object.assign(new Error(`${u.split("?")[0]}: ${r.status}`), { status: r.status }); return r.json(); });
const un = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const hour = () => Math.floor(Date.now() / 36e5);
export const RC_CREDIT = "Recreation Centers of Sun City West (suncitywest.com; no licence stated · non-commercial use)";
export const MC_CREDIT = "Maricopa County News Flash (© Maricopa County: headlines and links only)";
export const PERMIT_CREDIT = "Maricopa County building permits (counts only; download for commercial intent prohibited, Open Places is non-commercial)";

/** RCSCW news: [{ title, date, link }] */
export const rcNews = (ctx) => cached(`scw:rcnews:${hour()}`, () => json("https://suncitywest.com/wp-json/wp/v2/posts?per_page=8&_fields=id,date,link,title")
  .then((xs) => xs.map((p) => ({ title: un(p.title?.rendered), date: `${String(p.date).slice(0, 19)}-07:00`, link: p.link })).filter((x) => x.title && /^https:\/\/suncitywest\.com\//.test(x.link))), ctx);

/** RCSCW events from today: [{ title, t (epoch ms), allDay, venue, link, cats }] (cancelled ones dropped) */
export const rcEvents = (ctx) => cached(`scw:rcev:${new Date().toISOString().slice(0, 10)}`, () => {
  const today = new Date(Date.now() - 7 * 3600e3).toISOString().slice(0, 10);   // Arizona's date (UTC−7 all year)
  return json(`https://suncitywest.com/wp-json/tribe/events/v1/events?${new URLSearchParams({ per_page: "40", start_date: today })}`).then((j) => (j.events || []).map((e) => {
    const t = Date.parse(`${String(e.utc_start_date || "").replace(" ", "T")}Z`);
    const t2 = Date.parse(`${String(e.utc_end_date || "").replace(" ", "T")}Z`), cats = (e.categories || []).map((c) => un(c.name));
    let venue = un(e.venue?.venue || "").split(",")[0].trim(); if (/^\d+ /.test(venue) && cats.includes("Library Events")) venue = "Library";
    return { title: un(e.title), t, allDay: !!e.all_day || t2 - t >= 20 * 3600e3, venue, link: e.url, cats,
      ll: Number.isFinite(+e.venue?.geo_lng) && Number.isFinite(+e.venue?.geo_lat) && +e.venue.geo_lat ? [+e.venue.geo_lng, +e.venue.geo_lat] : null };
  }).filter((x) => x.title && Number.isFinite(x.t) && !/^cancel+ed\b/i.test(x.title) && /^https:\/\/suncitywest\.com\//.test(x.link)));
}, ctx);

/** Maricopa County headlines through the relay: { items: [{ title, date, link }] } */
export const countyNews = (ctx) => cached(`scw:mcnews:${hour()}`, () => { const base = relayURL(); if (!base) return Promise.reject(Object.assign(new Error("no relay"), { status: 0 }));
  return json(`${base}/az/news.json`); }, ctx);

/** County building permits in ZIP 85375 issued in the past 12 months, by kind of work: { total, rows: [[work, n]] } */
export const countyPermits = (ctx) => cached("scw:permits", () => json(`https://services.arcgis.com/ykpntM6e3tHvzKRJ/arcgis/rest/services/Building_Permits_(view)/FeatureServer/0/query?${new URLSearchParams({
  where: "ZipCode LIKE '85375%' AND IssuedDate >= CURRENT_TIMESTAMP - 365", outStatistics: JSON.stringify([{ statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "n" }]),
  groupByFieldsForStatistics: "WorkClass", orderByFields: "n DESC", f: "json" })}`).then((j) => {
  if (j.error) throw new Error(j.error.message || "ArcGIS error");
  const rows = (j.features || []).map(({ attributes: a }) => [String(a.WorkClass || "Other").replace("Alteration, Remodel, Repair", "Remodel and repair").replace("Web Issued", "Issued online (minor work)"), a.n]);
  return { total: rows.reduce((s, r) => s + r[1], 0), rows };
}), ctx);

const fDay = (t, ctx) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric", timeZone: tzOf(ctx.place) || "America/Phoenix" });
const fWhen = (x, ctx) => new Date(x.t).toLocaleString([], { weekday: "short", month: "short", day: "numeric", ...(x.allDay ? {} : { hour: "numeric", minute: "2-digit" }), timeZone: tzOf(ctx.place) || "America/Phoenix" });
const row = (title, note, href, right) => el("a", { class: "scw-kv", href, target: "_blank", rel: "noopener", title }, el("span", { style: "min-width:0" }, el("span", { style: "display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" }, title), note ? el("small", {}, note) : null), el("b", {}, right || "↗"));

/** the Local News panel body parts (Community Profile): Recreation Centers news, County headlines, permit counts */
export function localNewsBody(ctx, { foot, n = 4 }) {
  const rc = rcNews(ctx), mc = countyNews(ctx), pm = countyPermits(ctx);
  const status = (c, what) => el("p", { class: "note civ-empty" }, c.err ? (c.err.status === 404 ? `${what}: comes through the relay's new route, live once the owner redeploys the relay.` : `${what} isn't answering.`) : "Loading…");
  return el("div", { class: "civ-fp-body" },
    el("p", { class: "scw-sub" }, "Recreation Centers news"),
    rc.data ? el("div", { class: "scw-kvs" }, ...rc.data.slice(0, n).map((x) => row(x.title, fDay(Date.parse(x.date), ctx), x.link))) : status(rc, "The Recreation Centers' site"),
    el("p", { class: "scw-sub" }, "Maricopa County news"),
    mc.data ? el("div", { class: "scw-kvs" }, ...mc.data.items.slice(0, 3).map((x) => row(x.title, x.date ? fDay(Date.parse(x.date), ctx) : "", x.link))) : status(mc, "Maricopa County's headlines"),
    el("p", { class: "scw-sub" }, "Building permits, past 12 months (ZIP 85375)"),
    pm.data ? el("div", { class: "scw-kvs" }, el("div", { class: "scw-kv hl" }, el("span", {}, "Permits issued", el("small", {}, pm.data.rows.slice(0, 3).map(([w, v]) => `${w.toLowerCase()} ${v}`).join(" · "))), el("b", {}, pm.data.total.toLocaleString())))
      : status(pm, "The County's permit layer"),
    foot(`${RC_CREDIT} · ${MC_CREDIT} · ${PERMIT_CREDIT}`));
}

/** the Upcoming Events panel body (Local Recreation) */
export function eventsBody(ctx, { foot, n = 8 }) {
  const ev = rcEvents(ctx);
  const xs = ev.data ? ev.data.filter((x) => x.t >= Date.now() - 2 * 3600e3).sort((a, b) => a.t - b.t).slice(0, n) : null;
  return el("div", { class: "civ-fp-body" },
    xs ? (xs.length ? el("div", { class: "scw-kvs" }, ...xs.map((x) => row(x.title, `${fWhen(x, ctx)}${x.venue ? ` · ${x.venue.replace(/^Rec Center\s*[–-]\s*/i, "")}` : ""}`, x.link)))
      : el("p", { class: "note civ-empty" }, "No upcoming events listed.")) : el("p", { class: "note civ-empty" }, ev.err ? "The Recreation Centers' calendar isn't answering." : "Loading the calendar…"),
    el("p", { class: "note" }, "From the Recreation Centers' public calendar: theatre, library, clubs and centre tours. Many events are for members and their guests."),
    foot(RC_CREDIT));
}
export const eventsCount = (ctx) => rcEvents(ctx).data?.filter((x) => x.t >= Date.now() && x.t < Date.now() + 7 * 864e5).length ?? null;
