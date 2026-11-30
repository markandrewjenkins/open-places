# Metro Plan: Phoenix (`phoenix`)

Stage 1 audit and plan, 2026-11-27. No code changed. Feeds probed with User-Agent `openplaces` (about 60 requests in total),
CORS checked with an `Origin` header. The page states come from a headless Edge load of the **live site**
(`?p=phoenix`, every leaf by hash), because nothing answered on localhost:5173. Probes ran about 23:00 to 23:45 UTC
(16:00 to 16:45 in Phoenix, which keeps MST all year: no daylight saving).

Scope: `phoenix` is a region under `az` with no municipalities below it and no boundary outline (`hasBoundary()` only
knows `crd` among regions), so a circle stands in. Tucson shares `az`, so every state-level item below lights Tucson too.

No fetched page carried text addressed to an AI.

## 1. Today

| Topic | Page shown for Phoenix | Real state (probed) | Verdict |
|---|---|---|---|
| Right Now | Alerts, Weather Warnings | NWS point alerts + USGS: "All clear", **2 sources checked**. No road, transit, heat-closure or air-quality emitters | Partial |
| Weather · Forecast | Forecast | Open-Meteo live (24°, clear), NOAA nowCOAST radar | Good |
| Weather · Air Quality | Air Quality | Open-Meteo model only (US AQI 61). The page says "AirNow needs a key, so the map shows no stations". **Wrong**: AirNow's file products are keyless (§2) | Adapt |
| Weather · Weather Patterns | Weather Patterns (Arizona) | Live, but Pacific-built: AR watch, bomb cyclone 2,001 km NW, heat dome card (587 dam). No monsoon, dust or flash-flood card | Adapt |
| Weather · Unusual Weather | (hidden: `at: ["bc","wa"]`) | Blob, king tides, snow do not fit | Adapt for `az` |
| Weather · Seasonal Outlook, El Niño / La Niña | Seasonal Outlook (USA) | CPC Southwest region shown | Good |
| Getting Around · Transit | Transit | **"Needs a key"** (regions.js `UNCOVERED.phoenix`). The stage still shows **BC Transit's** Network & Alerts panel ("buses live in Greater Victoria", 73 alerts) and a "BC Transit open data" footer: a leak from `civic-transit-stage.js` | Build + fix |
| Getting Around · Vehicle Traffic | Vehicle Traffic | **PLANNED** "ADOT, not wired" (honest). `cams: 24` in civic-data.js is an old mock field nothing shows | Build |
| Getting Around · Air Traffic | Air Traffic | **LIVE**, `phx` zone: 43 aircraft within 40 km, 125 within 130 km; PHX Sky Harbor 6 km | Good |
| Getting Around · Sea Traffic, ferries, Route 95, Malahat | hidden | Inland | Drop |
| Hazards · Wildfires | Wildfires (Arizona) | **LIVE** NIFC WFIGS: quiet; 2026 season 1,553 fires, 64,662 ac (Pocket fire 27,393 ac largest); NWS red flags | Good |
| Hazards · Earthquakes | Earthquakes | USGS live: 0 M2.5+ within 300 km this week | Keep as is |
| Hazards · Tsunamis | hidden (`at` bc/wa/cal) | Direct hash shows "No tsunami threat for the Arizona coast": harmless, odd wording | Drop |
| Civic · Water Supply | Water Supply | **DATA** water.json: Lake Mead 1,041 ft, 96% odds below Tier 1 on Jan 1. The list half is **California reservoirs** (Shasta, Oroville…), irrelevant here | Adapt |
| Civic · Electricity Grid | hidden (`at: ["cal"]`, CAISO) | — | Build for `az` |
| Civic · notices, police, growth | hidden (CRD only) | — | Build police (§2) |
| Nature · Wildlife Sightings | Wildlife Sightings | **LIVE** iNaturalist: 275 sightings, 130 species, 7 days | Good |
| Nature · Light Pollution | Light Pollution (Arizona) | **DATA**: Bortle 6 downtown (19.17), nearest Bortle 3 "Sunset Crater & Wupatki, 222 km". The 13-site list misses closer designated places | Adapt (S) |
| Nature · blossom, foliage, oaks, whales | hidden | Visiting `#nature/blossom` throws `blossom: Cannot read properties of null (reading 'k')` | Drop |
| Things to Do · Parks & Trails | Parks & Trails | **PLANNED** "NPS key needed", "No park map for this region yet". NPS barely matters here: Phoenix's trails are City and County preserves | Adapt |
| Things to Do · Events, Golf, Surf, Sunday Wanders | hidden | `#lifestyle/golf` requests `golf/geo_undefined.json` (404) | Build Events, Golf |

## 2. Page-by-page plan

Effort: S = under half a day, M = 1 to 2 days, L = 3 days or more. "Relay" = the browser can't or shouldn't call it
(no CORS, a key, or a heavy file). US federal sources (NWS, NOAA, USGS, EPA AirNow, EIA, NIFC) are public domain.

| Page | Plan | Source (URL) | Licence | Keyless | CORS | Updates | Effort |
|---|---|---|---|---|---|---|---|
| **Alerts** | Adapt: emitters for Extreme Heat Warning + trail restrictions, ADEQ High Pollution Advisory, Dust Storm Warning, Flash Flood Warning, freeway full closures, Valley Metro rail disruptions | rows below | — | — | — | — | S |
| **Forecast** | Keep. Add heat lines: today's HeatRisk level, "110 °F days this year" | NWS HeatRisk ImageServer `mapservices.weather.noaa.gov/experimental/rest/services/NWS_HeatRisk/ImageServer/getSamples` (7 daily rasters; Phoenix = 0 today) · NOAA ACIS `data.rcc-acis.org/StnData` sid `PHXthr` (39 days ≥ 110 °F in 2026, max 117 °F) | Public domain (HeatRisk is "experimental") | Yes | Yes (both) | HeatRisk daily; ACIS daily | S |
| **Air Quality** | Adapt: real station map + ADEQ forecast + HPA flag; fix the "needs a key" note for every US place | EPA AirNow file products: `files.airnowtech.org/airnow/YYYY/YYYYMMDD/HourlyAQObs_YYYYMMDDHH.dat` (4,367 sites, **45 in the Phoenix box**: Maricopa County AQD, ADEQ, SRP-MIC, Fort McDowell) and `.../today/reportingarea.dat` (Phoenix PM2.5 / O3 / PM10 AQI, ADEQ forecast text, `ActionDay` = HPA) | Public domain; AirNow calls it preliminary, unvalidated | Yes | Yes, but 1.0–1.4 MB per file → **relay** trims to AZ | Hourly | M |
| **Weather Patterns** | Adapt for `az`: Monsoon card (Jun 15–Sep 30: season rain vs normal, storm / dust / flash-flood alert counts), keep heat dome; hide AR and bomb cyclone for `az` | ACIS (monsoon 2026 at Sky Harbor: 2.46 in vs 2.43 normal) · NWS alerts | Public domain | Yes | Yes | Daily / live | M |
| **Unusual Weather** | Adapt: add `az` with its own rows: extreme heat (HeatRisk 3–4), dust storms / haboobs, flash floods, wildfire smoke, freeze (Dec–Jan). Drop Blob, king tides, snow for `az` | NWS alerts; HeatRisk; ACIS | Public domain | Yes | Yes | Live | M |
| **Transit** | Build: Valley Metro region (bus, A / B Line rail, S streetcar). Fix the stage so its agency panel and footer follow the region | Static: Phoenix Open Data `valley-metro-bus-schedule` (googletransit.zip, 7.2 MB, updated 2026-11-10). Live: `https://mna.mecatran.com/utw/ws/gtfsfeed/{vehicles,alerts,realtime}/valleymetro?apiKey=…` (`app.mecatran.com` 301s there). **617 vehicles** on 78 routes (A 12, B 11, S 4), **28 alerts**; trip updates 489 KB | Static ODC-BY; the RT URLs are published *with* the shared key as Phoenix Open Data dataset `general-transit-feed-specification`, **CC BY** | A shared, published key (not ours to register) | Yes (`*`) | 20–30 s | M |
| **Vehicle Traffic** | Build in two steps. Now: ADOT work zones and lane closures (keyless). With a key: AZ511 incidents, closures and cameras; rail rating from both | Keyless: AZ511 WZDx v4.1 `https://az511.com/api/wzdx` (2,998 work zones statewide, **211 in the Phoenix box**; 108 all-lanes-closed). Keyed: `az511.com/api/v2/get/{event,cameras,messagesigns,alerts}?key=` ("Invalid Key" without; throttle **10 calls / 60 s**) | No licence or API terms published on az511.com (docs + disclaimer read); terms appear at key request | WZDx yes; rest no | No (WZDx 4.3 MB) → **relay** | WZDx ~minutes; events live | M (WZDx), M (511) |
| **Air Traffic** | Keep. Sky Harbor card exists | adsb.lol via relay `phx` zone | ODbL | Key (owner's, set) | Relay | 30–230 s | — |
| **Wildfires** | Keep. Add smoke: AirNow PM2.5 stations above | NIFC WFIGS | Public domain | Yes | Yes | 10–30 min | — |
| **Flood & Monsoon** (built inside Unusual Weather, 2026-11-29) | Built: live rain at 378 County gauges, 141 stream gauges, flash-flood warnings, dust | FCDMC ALERT `https://gis.maricopa.gov/flood/rest/services/ALERT/RainGaugeMeasurement/MapServer` (layers 10 min … 7 day + year to date, 378 gauges; `alert.fcd.maricopa.gov` itself Cloudflare-blocks us) · USGS IV `waterservices.usgs.gov/nwis/iv` (Salt nr Roosevelt 623 cfs; Indian Bend Wash) · NWS | FCDMC: disclaimer + indemnity, provisional, **no licence** (same class as Langford's layers) · USGS public domain | Yes | FCDMC echoes Origin; USGS `*` | 10 min; 15 min | M |
| **Earthquakes** | Keep (low reach; no work) | USGS | Public domain | Yes | Yes | Live | — |
| **Water Supply** | Adapt for `az`: Lake Mead + Powell, Arizona's shortage tier, Salt–Verde reservoirs; drop the California list for `az` | water.json (Mead) · USGS IV storage: Lake Powell 3,541 ft, Horseshoe 90,560 af, Bartlett 170,700 af, Cragin, San Carlos, Mohave · SRP Daily Water Report `streamflow.watershedconnection.com/Dwr` (system 73% full vs 56% a year ago) | USGS public domain. **SRP forbids reproduction** (srpnet.com terms) → link only. Roosevelt Lake has no USGS IV storage series | Yes | USGS yes | 15 min / daily | S–M |
| **Electricity Grid** | Build for `az`: APS (AZPS) and SRP hourly demand, day-ahead forecast, summer peak | EIA-930. Keyless, undocumented: `www.eia.gov/electricity/930-api/region_data/series_data?type[0]=D&type[1]=DF&respondent[0]=SRP&respondent[1]=AZPS…` (works, `ACAO: *`; last hour arrives partial). Documented: `api.eia.gov/v2/electricity/rto/region-data` (**API_KEY_MISSING**) | Public domain | 930-api yes; v2 no | Yes | Hourly | M |
| **Police / Public Safety** | Build: calls for service by police grid, last 7 days of the published file, no names (the file has none: hundred-block address + grid) | Phoenix Open Data `calls-for-service` (2026 CSV, **97 MB**, daily by 11 am, 7-day lag) · grid outlines `maps.phoenix.gov/pub/rest/services/Public/PoliceCrimeGrid/MapServer/0` · crime incidents `crime-data` (through 2025-12-31 only) | ODC-BY (calls, crime); grid CC BY | Yes | — | Daily | **pipeline** M–L |
| **City Notices** | Drop for now (no open feed found; phoenix.gov news is not licensed) | — | — | — | — | — | — |
| **Growth & Building** | Later (Phoenix Open Data has permits; not checked) | — | — | — | — | — | — |
| **Wildlife Sightings** | Keep | iNaturalist | per observer | Yes | Yes | 15 min | — |
| **Desert Bloom Watch** (replaces Cherry Blossom) | Build: wildflowers Feb–Apr, saguaro May–Jun, from flowering-annotated observations | iNaturalist `term_id=12&term_value_id=13`: flowering plants within 60 km peak Mar (3,893) / Apr (3,328); saguaro (taxon 54449) within 80 km peak May (348), only 13 annotated in 2026 → aggregate years | CC0 / CC BY / CC BY-NC per observer | Yes | Yes | Daily | M |
| **Light Pollution** | Adapt (S): add designated places nearer Phoenix (Fountain Hills and McDowell Mountain Regional Park: check against DarkSky International's list before adding) | pipelines/darksky/config.py | facts + existing model | — | — | Static | S |
| **Parks & Trails** | Adapt: Phoenix preserves map, the **Trail Heat Safety Program** restrictions as a rule (NWS Extreme Heat Warning in effect → Echo Canyon + Cholla (Camelback), Piestewa Peak summit trail, South Mountain's Holbert, Mormon, Hau'pal Loop and National via Pima Canyon, 8 am–5 pm), plus named closures (North Mountain Park closed Dec 1 2026 to early 2028) | Rule and closures: phoenix.gov trail heat-safety page (read today; facts, linked) · parks: `parks-boundaries` (Phoenix Open Data, CC BY, ArcGIS) · trails: OSM (ODbL) · trail counters `hiking-trail-usage` (CC BY, to 2025-12) | as listed | Yes | — | Live (NWS) | M |
| **Heat Relief** (built into Heat & Health's Cooling & Care, 2026-11-29) | Built: cooling / hydration / respite sites near each place, open or closed for the season (ADHS layer 19 for the rest of Arizona) | MAG Heat Relief Network `services1.arcgis.com/MdyCMZnX1raZ7TS3/arcgis/rest/services/HRN_Public_view/FeatureServer/0` | **No licence**, disclaimer only | Yes | Yes (`*`) | Seasonal | M |
| **Heat deaths** | Planned, link only (or yearly totals typed in as facts with credit) | Maricopa County Heat Surveillance (dashboard embed + PDFs, no open data file) | County copyright notice | — | — | Weekly in season | S |
| **Golf** | Adapt: add a `phoenix` region to pipelines/golf (OSM courses), heat in the verdict (too hot after late morning in summer; frost delays rare), daylight | Open-Meteo multipoint (CC BY 4.0) · OSM | as listed | Yes | Yes | 30 min cache | M |
| **Events** | Build: US + Arizona holidays (computed), OSM culture venues and markets, Cactus League ballparks (OSM) with the Feb–Mar season window; games linked only | MLB Stats API returns 469 spring-training games for 2027 but is "Copyright MLB Advanced Media", individual non-commercial use only → **not displayable** | OSM ODbL | Yes | — | Static | S–M |
| **Biking** | Later (low reach in summer heat). OSM network; Bird / Spin scooter GBFS in Tempe and Phoenix (633 Bird vehicles in Tempe, `ACAO` echoes Origin, licence unstated) | `mds.bird.co/gbfs/v2/public/tempe/gbfs.json` | unstated | Yes | Yes | 60 s | L |
| **Dust & Visibility** | Optional layer: airport visibility and gusts (haboob detection) | `aviationweather.gov/api/data/metar?ids=KPHX,KDVT,KIWA…&format=json` (no CORS header → relay) | Public domain | Yes | No | 1–5 min | S |

Drop for Phoenix: Whale Watching, Cherry Blossom, Fall Foliage, Garry Oaks & Arbutus, Surf, BC / WA ferries, Sea Traffic,
Tsunamis, Atmospheric Rivers, Sunday Wanders, Route 95, Malahat.

## 3. Local tailoring

| Greater Victoria has | Phoenix gets | Why |
|---|---|---|
| Whales, Sea Traffic, ferries | **Heat**: HeatRisk 7-day, Extreme Heat Warnings, 110 °F day count, trail restrictions, Heat Relief sites (if allowed) | Heat is the city's main hazard; trail rescues drive the City's closure rule |
| Atmospheric rivers / Pineapple Express | **Monsoon** (Jun 15–Sep 30): storms, haboobs, flash floods, County rain gauges | The Valley's summer storm season |
| Cherry Blossom Watch | **Desert Bloom Watch**: wildflowers Feb–Apr, saguaro bloom May–Jun | The spring draw |
| Garry Oaks & Arbutus | Saguaros, inside Desert Bloom | The signature plant |
| Surf | Golf (heat-aware) and spring training (ballparks, season window) | What visitors come for Jan–Apr |
| Malahat corridor | Optional later: **I-10 Phoenix–Tucson** (the Picacho dust zone), from WZDx / AZ511 + dust alerts | Dust closures on I-10 |
| AQHI | US AQI with stations, ADEQ forecast and High Pollution Advisories (ozone in summer, PM2.5 / PM10 in winter) | ADEQ's daily forecast is the local reference |
| Snowpack to tap | Colorado River (Mead, Powell, shortage tier) and Salt–Verde reservoirs | Phoenix runs on CAP + SRP water |

## 4. Relay needs

| Need | Change | Load / call cost |
|---|---|---|
| Valley Metro live | `agencies.js`: `valleymetro` (vehicles, trips, alerts; `big: true`, ttl 20–30 s), key from a Worker secret (not in code); `pipelines/blink/agencies.py` + `regions.js` region `phoenix` | Vehicles 67 KB per poll, alerts 24 KB per 60 s, trips 489 KB (pass-through, page decodes). At a 20 s clock while watched: ~3 subrequests a minute; ~2 GB/day if trips were polled all day, so poll trips every 60 s or only on request. Sleeps after 10 min idle |
| Live hub set `phoenix` | `sets.js`: `{ transit: "valleymetro", air: [33.45, -112.07, ≤ 70] inside the phx zone, roads: "az" }`, no `ais` | Air part costs **no** extra adsb.lol calls (cut from the `phx` zone, 375 calls/day, already polled) |
| Roads | New `az511.js` route: WZDx fetched every 5–10 min, trimmed to a bbox (~211 features from 4.3 MB); later AZ511 events every 120 s and the camera list daily (well under 10 calls / 60 s) | 1 call per 5–10 min keyless; with a key ~1 call per 2 min. Parsing 4.3 MB JSON is a few tens of ms CPU: fine on Workers Paid |
| Air quality stations | New `airnow.js`: latest HourlyAQObs + reportingarea trimmed to one state (or a point) | 2 calls per hour total, ~2.5 MB in, a few KB out |
| WZDx work zones (built 2026-11-29) | `arizona.js` route `/az/wzdx.json?bbox=w,s,e,n` (box at most 3° a side): the statewide feed cached 5 min, trimmed to current zones in the box, no contact names or phone numbers | 1 upstream call per 5 min per Cloudflare location while pages ask; a Phoenix-area answer is ~375 KB, cached 5 min |
| County headlines (built 2026-11-29) | `arizona.js` route `/az/news.json`: Maricopa County News Flash RSS, headline, date and link only (the feed has no CORS header) | 1 upstream call per 30 min per location |
| METAR (optional) | Tiny proxy for a fixed list of Valley airports | 1 call per 5 min |
| Not needed | NWS, HeatRisk, ACIS, USGS, iNaturalist, EIA-930 (keyless), FCDMC: CORS-open, called from the browser and cached | — |

## 5. Owner actions

1. **Valley Metro key (decide, then 2 minutes).** The key is Valley Metro's shared one, published by the City in the CC BY
   dataset `general-transit-feed-specification` on phoenixopendata.com. Open `https://www.valleymetro.org/developers` in a
   normal browser (it shows bots a Cloudflare check, so its terms were not read) and confirm reuse is fine. Then, in
   `workers/bct-relay`: `npx.cmd wrangler secret put VALLEYMETRO_KEY` and paste the `apiKey=` value from that dataset page.
2. **AZ511 developer key** (events, closures, cameras). Make an account at `https://az511.com/my511/register`, sign in, request
   a key on `https://az511.com/developers/doc`, and read the terms shown there (whether camera images may be shown publicly).
   Then `npx.cmd wrangler secret put AZ511_KEY`.
3. **EIA key (optional).** Only if the documented API is preferred over the keyless 930 endpoint:
   `https://www.eia.gov/opendata/register.php` (key arrives by email), set `EIA_API_KEY` for the pipeline.
4. **Licence calls, decided 2026-11-29**: sources with no licence stated, or a non-commercial-only licence, are published
   (Open Places is non-commercial), credited "no licence stated · non-commercial use" or by the NC licence's name:
   - FCDMC ALERT rain and stream gauges: built into Unusual Weather for Arizona (`civic-mod-phoenix-monsoon.js`), live,
     378 rain gauges and 141 stream gauges, mapped; called from the browser every 10 minutes while open.
   - MAG Heat Relief Network (Maricopa) and the ADHS cooling map (rest of Arizona): Heat & Health's Cooling & Care panel
     for every Phoenix municipality (`civic-mod-az-cooling.js`): sites within 15 km, open or closed for the season, no
     phone numbers.
   - ADOT WZDx: Vehicle Traffic work zones for every Phoenix place through the relay's new `/az/wzdx.json?bbox=`
     (`workers/bct-relay/src/arizona.js`, keyless): 1,062 current zones in the Phoenix box on 2026-11-29 of 2,944
     statewide. Live once the relay is redeployed.
   - Police calls: Glendale (no licence stated), Scottsdale (City of Scottsdale Open Database License, non-commercial),
     Chandler (no licence stated; daily pipeline `python -m pipelines.phoenix.calls`).
   - Still out: Buckeye ("no license to distribute or reproduce"), SRP (forbids reproduction: link only), MLB schedules
     ("only individual, non-commercial, non-bulk use": link only), Bird / Spin GBFS (not built).
5. **Relay redeploy** after stage 2 touches `agencies.js`, `sets.js`, `index.js` routes and the new `az511.js` / `airnow.js`:
   `npx.cmd wrangler deploy` in `workers/bct-relay`.

## 6. Build order (stage 2)

1. **Transit, live** (M): Valley Metro static GTFS now; vehicles and alerts light up once `VALLEYMETRO_KEY` is set. Fix the
   transit stage's Victoria panel and footer for every non-BC region at the same time.
2. **Heat in Right Now and Forecast** (S): HeatRisk, Extreme Heat Warning, 110 °F days, trail restrictions as alerts.
3. **Air Quality stations** (M): AirNow files through the relay, ADEQ forecast and HPA alert. The same relay route corrects the
   "AirNow needs a key" note for every US place (Los Angeles, Seattle…).
4. **Vehicle Traffic** (M): WZDx work zones and lane closures now, rail Quiet → Heavy rating from them; AZ511 incidents and
   cameras when `AZ511_KEY` lands.
5. **Monsoon, flood and dust** (M): Weather Patterns monsoon card, Unusual Weather for `az`, USGS washes; FCDMC gauges if approved.
6. **Water Supply for Arizona** (S–M): Mead, Powell, tier, Salt–Verde (USGS); drop the California list for `az`.
7. **Electricity Grid for Arizona** (M): APS + SRP demand and forecast (EIA-930).
8. **Parks & Trails** (M): preserves map, heat restrictions, closures.
9. **Public Safety** (M–L): calls-for-service pipeline by police grid.
10. **Desert Bloom Watch** (M), **Golf** (M), **Events + spring training** (S–M), **Light Pollution sites** (S).
11. Later: Heat Relief map (if allowed), Biking, I-10 corridor, METAR dust layer.

Small fixes seen on the way: `#nature/blossom` throws on a place it doesn't cover; `#lifestyle/golf` fetches
`golf/geo_undefined.json`; the hidden Tsunamis pane names "the Arizona coast"; the `phoenix` place's `cams: 24` and the
`T("Valley Metro", "A Line", …)` mock fields should go once real feeds are wired.
