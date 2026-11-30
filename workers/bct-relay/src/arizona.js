// Arizona feeds for Open Places that browsers can't read directly (no CORS headers), keyless:
//
//   /az/wzdx.json?bbox=w,s,e,n   ADOT's WZDx v4.1 work zones (az511.com/api/wzdx: ~2,900 statewide, 4.1 MB), trimmed to
//                                what the Vehicle Traffic page draws and to the box asked for (the page rounds it to 0.1°)
//   /az/news.json                Maricopa County's News Flash RSS: headline, date and link only (no text, no images)
//
// Terms: AZ511 publishes no licence or API terms for WZDx (docs and disclaimer read 2026-11-27); maricopa.gov is
// "© all rights reserved", so only headlines, dates and links are passed on, each linking to the County's page (County news
// releases, not police: no name redaction, which mangled them). Open Places is non-commercial. Work-zone descriptions lose
// contact names and phone numbers (scrub).
//
// Load: the statewide WZDx file is fetched at most once per 5 minutes per Cloudflare location (Cache API); each box
// answer is cached 5 minutes too. The news feed at most once per 30 minutes per location.

const UA = { "User-Agent": "openplaces relay (arizona)" };
const WZDX = "https://az511.com/api/wzdx";
const NEWS = "https://www.maricopa.gov/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml";
export const WZDX_CREDIT = "ADOT WZDx work zones via AZ511 (no licence stated · non-commercial use)";
export const NEWS_CREDIT = "Maricopa County News Flash (© Maricopa County; headlines and links only)";
const TTL = { wzdx: 300, news: 1800 };

const r5 = (v) => Math.round(v * 1e5) / 1e5, r4 = (v) => Math.round(v * 1e4) / 1e4;
/** a description without contact names or phone numbers (a few carry "*** CONTACT CIVIL INSPECTOR <name> AT <phone> ***") */
export const scrub = (t) => String(t || "").replace(/\*{2,}[^*]*\*{2,}/g, " ").replace(/\bcontact\b(?!\s+(?:rd|road|st|ave|dr|blvd|ln|way)\b)[^.;]*/gi, " ").replace(/\(?\b\d{3}\)?[-. ]?\d{3}[-. ]\d{4}\b/g, " ").replace(/\s+/g, " ").replace(/\s+([.,])/g, "$1").trim();
/** one WZDx feature → { id, road, dir, text, impact, start, end, work, pts: [[lon,lat] start, middle, end], box } or null */
export function trimZone(f) {
  const p = f?.properties || {}, c = p.core_details || {}, g = f?.geometry;
  const line = g?.type === "LineString" ? g.coordinates : g?.type === "MultiPoint" ? g.coordinates : g?.type === "Point" ? [g.coordinates] : g?.type === "MultiLineString" ? g.coordinates.flat() : null;
  if (!line?.length) return null;
  let w = 180, s = 90, e = -180, n = -90; for (const [x, y] of line) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  const pts = [line[0], line[Math.floor(line.length / 2)], line[line.length - 1]].map(([x, y]) => [r4(x), r4(y)]);
  const text = scrub(c.description);
  return { id: String(f.id ?? p.road_event_id ?? `${pts[0]}`), type: c.event_type || "work-zone", road: (c.road_names || [])[0] || null, dir: c.direction || null,
    text: text.length > 160 ? `${text.slice(0, 157)}…` : text, impact: p.vehicle_impact || null, start: p.start_date || null, end: p.end_date || null,
    work: (p.types_of_work || []).map((t) => t?.type_name).filter(Boolean), from: (p.beginning_cross_street || "").trim() || null, to: (p.ending_cross_street || "").trim() || null,
    pts, box: [r5(w), r5(s), r5(e), r5(n)] };
}

async function cachedJSON(key, ttl, ctx, load) {
  const cache = globalThis.caches?.default, ck = new Request(`https://az-cache.local/${key}`);
  const hit = cache && (await cache.match(ck));
  if (hit) return hit.json();
  const body = await load();
  if (cache) ctx?.waitUntil?.(cache.put(ck, new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}` } })));
  return body;
}

async function zones(ctx) {
  return cachedJSON("wzdx-all", TTL.wzdx, ctx, async () => {
    const up = await fetch(WZDX, { headers: { ...UA, Accept: "application/json" } });
    if (!up.ok) throw new Error(`AZ511 WZDx ${up.status}`);
    const j = await up.json();
    return { updated: j?.feed_info?.update_date || null, zones: (j?.features || []).map(trimZone).filter(Boolean) };
  });
}

async function news(ctx) {
  return cachedJSON("mc-news", TTL.news, ctx, async () => {
    const up = await fetch(NEWS, { headers: UA });
    if (!up.ok) throw new Error(`maricopa.gov ${up.status}`);
    const xml = await up.text();
    const un = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
      const g = (t) => (new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`).exec(it) || [])[1];
      const d = new Date(un(g("pubDate")));
      return { title: un(g("title")), date: Number.isNaN(+d) ? null : d.toISOString(), link: un(g("link")) };
    }).filter((x) => x.title && /^https:\/\//.test(x.link)).slice(0, 15);
    return { fetched: new Date().toISOString(), items };
  });
}

/** route handler for /az/<file>: { body, ttl, status? } or null (not found) */
export async function arizonaRoute(file, q, ctx) {
  if (file === "wzdx.json") {
    const b = (q.get("bbox") || "").split(",").map(Number);
    if (b.length !== 4 || b.some((v) => !Number.isFinite(v)) || b[2] - b[0] > 3 || b[3] - b[1] > 3) return { status: 400, body: { error: "bbox=w,s,e,n (at most 3° a side) is required" }, ttl: 0 };
    const all = await zones(ctx);
    // in the box, and current: not ended (6 h grace), started or starting within 7 days (the feed keeps years-old permits)
    const now = Date.now(), t = (s) => (s ? Date.parse(s) : NaN);
    const list = all.zones.filter((z) => z.box[2] >= b[0] && z.box[0] <= b[2] && z.box[3] >= b[1] && z.box[1] <= b[3])
      .filter((z) => !(t(z.end) < now - 6 * 3600e3) && !(t(z.start) > now + 7 * 864e5)).map(({ box, ...z }) => z);
    return { body: { fetched_epoch: Math.floor(Date.now() / 1000), updated: all.updated, statewide: all.zones.length, count: list.length, zones: list, credit: WZDX_CREDIT }, ttl: TTL.wzdx };
  }
  if (file === "news.json") return { body: { ...(await news(ctx)), credit: NEWS_CREDIT }, ttl: TTL.news };
  return null;
}
