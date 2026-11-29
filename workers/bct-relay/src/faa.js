// FAA National Airspace System status (https://nasstatus.faa.gov/api/airport-status-information) for Open Places' Air
// Traffic page: ground stops, ground delay programs, arrival / departure delays and closures at US airports. Keyless XML,
// no CORS headers, so the relay turns it into small JSON, fetched at most once per CACHE_S per Cloudflare location.
// US government data (public domain). Not for flight planning.
//
//   /faa/status.json[?airports=LAX,BUR]   { update, fetched_epoch, items: [{ arpt, kind, reason, ... }], credit }
//     kind: "ground_stop" | "ground_delay" | "delay" | "closure" | "restriction" (a NOTAM closing the field only to some
//     traffic, e.g. "AD AP CLSD TO NON SKED TRANSIENT GA": not a closure for passengers, so pages don't call it one)

const URL_ = "https://nasstatus.faa.gov/api/airport-status-information";
const CACHE_S = 120;
export const FAA_CREDIT = "FAA National Airspace System status (public domain). Not for flight planning.";
const KIND = { "Ground Stops": "ground_stop", "Ground Delay Programs": "ground_delay", "General Arrival/Departure Delay Info": "delay", "Airport Closures": "closure" };

const text = (s) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
/** every airport entry of the status XML, flattened (exported for tests) */
export function parseStatus(xml) {
  const items = [], update = /<Update_Time>([^<]*)<\/Update_Time>/.exec(xml)?.[1] || null;
  for (const [, block] of xml.matchAll(/<Delay_type>([\s\S]*?)<\/Delay_type>/g)) {
    const name = /<Name>([^<]*)<\/Name>/.exec(block)?.[1]?.trim() || "", kind = KIND[name] || "other";
    // an entry = the smallest element holding an <ARPT>: Ground_Delay, Program, Delay, Airport
    for (const [, tag, inner] of block.matchAll(/<(Ground_Delay|Program|Delay|Airport)>([\s\S]*?)<\/\1>/g)) {
      if (!/<ARPT>/.test(inner)) continue;
      const it = { arpt: text(/<ARPT>([^<]*)<\/ARPT>/.exec(inner)[1]), kind, list: tag };
      for (const [, k, v] of inner.matchAll(/<(Reason|Avg|Max|Min|Trend|End_Time|Start|Reopen)>([^<]*)<\/\1>/g)) it[k.toLowerCase()] ??= text(v);
      const ad = /<Arrival_Departure Type="([^"]+)">/.exec(inner); if (ad) it.flow = ad[1].toLowerCase();
      if (kind === "closure" && /\bCLSD TO\b/i.test(it.reason || "")) it.kind = "restriction";
      items.push(it);
    }
  }
  return { update, items };
}

/** { body, ttl } for /faa/<file>, or null */
export async function faaRoute(file, q, ctx) {
  if (file !== "status.json") return null;
  const cache = globalThis.caches?.default, key = new Request("https://faa.cache/status.json");
  let all = null;
  const hit = cache && (await cache.match(key));
  if (hit) all = await hit.json();
  else {
    const r = await fetch(URL_, { headers: { "User-Agent": "openplaces relay (faa)", Accept: "application/xml" } });
    if (!r.ok) throw Object.assign(new Error(`FAA NAS status returned ${r.status}`), { status: r.status });
    all = { ...parseStatus(await r.text()), fetched_epoch: Math.floor(Date.now() / 1000), credit: FAA_CREDIT };
    if (cache) ctx?.waitUntil?.(cache.put(key, new Response(JSON.stringify(all), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${CACHE_S}` } })));
  }
  const want = new Set(String(q?.get("airports") || "").toUpperCase().split(",").map((s) => s.trim()).filter((s) => /^[A-Z0-9]{3,4}$/.test(s)).slice(0, 20));
  const items = want.size ? all.items.filter((x) => want.has(x.arpt)) : all.items;
  return { body: { ...all, airports: want.size ? [...want] : null, items }, ttl: CACHE_S };
}
