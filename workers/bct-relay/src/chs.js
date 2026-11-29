// Storm surge at Point Atkinson (Greater Vancouver) for Open Places' Unusual Weather page.
//
// The Canadian Hydrographic Service's IWLS API (api-iwls.dfo-mpo.gc.ca) sends CORS headers to plain clients, but its
// firewall answers browsers (Chromium, checked 2026-11-27) with a 500 page and no CORS header, so a github.io page can't
// read it. This route fetches observed (wlo) and predicted (wlp) water levels for the last 6 hours, at 15-minute steps, at
// most once per 15 min per Cloudflare location, and answers the difference.
// Licence: Open Government Licence – Canada ("Tides and Water Levels", open.canada.ca dataset
// 87b08750-4180-4d31-9414-a9470eba9b42, predictions included). Not for navigation.
//
//   /chs/surge.json   { station, name, t, obs_m, pred_m, now_m, max_m, points: [[t, obs, pred]], credit }
// The year's king tides come from the daily snapshot instead (pipelines/climate/build.py → climate/ocean.json tides.metrovan).

const API = "https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/5cebf1de3d0f4a073c4bb94c/data";   // 07795 Point Atkinson
const TTL = 900;
export const CHS_CREDIT = "Canadian Hydrographic Service, Fisheries and Oceans Canada · Open Government Licence – Canada · not for navigation";
const UA = { "User-Agent": "openplaces relay (chs)", Accept: "application/json" };
const iso = (t) => new Date(t).toISOString().slice(0, 17) + "00Z";

/** observed minus predicted, matched by time: the summary the page shows */
export function surgeOf(obs, pred) {
  const P = new Map(pred.filter((x) => x.value != null).map((x) => [x.eventDate, +x.value]));
  const pts = obs.filter((x) => x.value != null && P.has(x.eventDate)).map((x) => [x.eventDate, +x.value, P.get(x.eventDate)]);
  const last = pts.at(-1);
  if (!last) return null;
  const r2 = (v) => Math.round(v * 100) / 100;
  return { t: last[0], obs_m: last[1], pred_m: last[2], now_m: r2(last[1] - last[2]), max_m: r2(Math.max(...pts.map((p) => p[1] - p[2]))), points: pts };
}

export async function chsRoute(file, ctx) {
  if (file !== "surge.json") return null;
  const cache = globalThis.caches?.default, key = new Request("https://relay.cache/chs/surge.json");
  const hit = cache && (await cache.match(key));
  if (hit) return { body: await hit.json(), ttl: TTL };
  const to = Date.now(), from = to - 6 * 3600e3;
  const get = async (code) => {
    const r = await fetch(`${API}?time-series-code=${code}&from=${iso(from)}&to=${iso(to)}&resolution=FIFTEEN_MINUTES`, { headers: UA });
    if (!r.ok) throw new Error(`CHS IWLS ${code} returned ${r.status}`);
    return r.json();
  };
  const [obs, pred] = await Promise.all([get("wlo"), get("wlp")]);
  const body = { station: "07795", name: "Point Atkinson, BC", datum: "chart datum", fetched: new Date().toISOString(), ...(surgeOf(obs, pred) || { t: null }), credit: CHS_CREDIT };
  if (cache) ctx?.waitUntil?.(cache.put(key, new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${TTL}` } })));
  return { body, ttl: TTL };
}
