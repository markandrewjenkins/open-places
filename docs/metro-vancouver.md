# Greater Vancouver (`metrovan`): Stage 1 Audit and Plan

Audit date 2026-11-27. Sources: the code (`civic-modules.js` `at` / `applies`, `civic-data.js` place `data`, the module files),
the published JSON in `site/public/data/`, and a headless run on the live site (`?p=metrovan`, every leaf, Edge headless,
screenshots kept in the agent's scratchpad). Feeds checked with curl (UA `openplaces`, about 30 requests spread over 15 hosts).
No text addressed to an AI was found in anything fetched.

## 1. Today

What shows for Greater Vancouver now, and how well it works. Numbers are what the live site showed at 4:37 pm PT.

| Topic / page | Shows? | Real state for Vancouver | Verdict |
|---|---|---|---|
| Right Now: Alerts | yes | LIVE. 4 alerts: DriveBC closures within 50 km, a BC evacuation order (Sumas FN, atmospheric river, 71 km), Bomb Cyclone watch | Works. DriveBC "Other Roads closed" headlines read badly (Open511 road name "Other Roads") |
| Right Now: Weather Warnings | yes | LIVE (ECCC, Canada) | Works |
| Weather: Forecast, rain line, radar | yes | LIVE (Open-Meteo, RainViewer) | Works |
| Weather: Air Quality | yes | LIVE. Uses ECCC AQHI station observations (Metro Vancouver NW, AQHI 2), Open-Meteo chart | Works. Tile still says "AQHI estimated" while the pane has real stations |
| Weather: Unusual Weather | yes (BC) | King tides come from NOAA **Port Angeles** (2.56 m) | Adapt: use CHS Point Atkinson for Vancouver |
| Weather: Patterns, Atmospheric Rivers (Pineapple Express band), Seasonal Outlook, El Niño / La Niña | yes | LIVE / DATA, BC-wide or Canada-wide | Works |
| Getting Around: Transit | yes | DATA (timetable). TransLink static GTFS: 238 routes, 8,748 stops, next departures from the nearest stops | Works as timetable, with **bugs**: footer credit says "BC Transit open data · GTFS-Realtime via the relay"; "Connecting to the live feed…" never resolves; "Service alerts: 0 in effect / No service alerts in effect" is false (there is no alerts feed); route numbers show zero-padded ("017"); TransLink's required disclaimer is not shown; tile tag says LIVE while loading |
| Getting Around: Vehicle Traffic | yes | LIVE. 24 DriveBC events within 40 km, **242 cameras at 93 sites**, incl. Ironworkers, Lions Gate north end, Cassiar Tunnel, Port Mann, Alex Fraser, Causeway. Rail rating "Moderate" from DriveBC events only | Works. Victoria-only "Bus speeds" layer chip still appears (empty). No City of Vancouver closures or cameras yet. No camera named for the Massey Tunnel or Pattullo Bridge |
| Getting Around: Biking | hidden (`at: ["crd"]`) | Direct link shows "Doesn't cover Greater Vancouver" over Victoria's network | Build |
| Getting Around: BC Ferries | yes | LIVE AIS: 10 BC Ferries vessels heard, Horseshoe Bay, Tsawwassen, Langdale with ETAs | Works |
| Getting Around: Sea Traffic | yes | LIVE AIS (salish area): 209 ships; "Burrard Inlet & Port of Vancouver" typical-week chart | Works. English Bay anchorage not called out |
| Getting Around: Air Traffic | yes | LIVE (pnw zone): 7 aircraft within 40 km, nearest airport YVR | Works, at no extra adsb.lol cost |
| Route spotlight / corridor | no | Route 95 and the Malahat are Victoria-only | Build Vancouver versions |
| Hazards: Wildfires | yes (BC) | LIVE BCWS + CWFIS + evacuation orders | Works |
| Hazards: Earthquakes | yes | LIVE USGS + NRCan, 1 quake M2.5+ within 300 km this week | Works |
| Hazards: Tsunamis | yes (BC) | LIVE NTWC / PTWC | Works |
| Hazards: flood | partly | Fraser at Hope / Mission are in `hazards/live.json` (daily, percentile) and on the "Rivers running high" layer; no flood page | Build (Fraser & floods) |
| Civic (whole topic) | **empty** | City Notices, Public Safety, Growth & Building are Langford / CRD only; rail shows only "Summary" | Build |
| Nature: Whale Watching | yes | DATA (salish.json): 436 reports in 14 days, Orcasound outlook | Keep: same Salish Sea data |
| Nature: Cherry Blossom Watch | yes | DATA: Spring 2027 forecast, **29,720 City of Vancouver trees** mapped, Yoshino peak Mar 28 | Works (City of Vancouver trees only, not the other municipalities) |
| Nature: Fall Foliage Watch | yes | ESTIMATE / DATA: 163,391 mapped trees, peak Oct 11 | Works |
| Nature: Garry Oaks & Arbutus | hidden | Victoria data | Drop |
| Nature: Wildlife Sightings | yes | LIVE iNaturalist: 584 sightings, 177 species in 7 days | Works |
| Nature: Light Pollution | yes (BC) | MODEL: downtown 18.9 mag/arcsec², nearest dark sky "Jordan River, 115 km" | Works; check why Cypress / Golden Ears / McDonald Park (in `sites.json`) aren't offered nearer |
| Things to Do: Parks & Trails | yes | LIVE BC Parks advisories: 34 at 17 parks within 50 km (Cypress, Seymour winter conditions). Map pane says "No park map for this region yet" | Adapt (parks map) |
| Things to Do: Golfing | yes | LIVE playability, 52 courses | Works |
| Things to Do: Sunday Wanders | yes | DATA: 13 curated loops, 4,984 stops | Works |
| Things to Do: Events | hidden | CRD only | Adapt |
| Things to Do: Surf | hidden | Vancouver Island breaks | Drop (no surf in the region) |
| Shell: outline | no | `boundaries.json` has no `metrovan`; a 40 km circle stands in | Build (StatCan CD 5915) |
| Shell: live hub set | no | Not in `sets.js`; Vancouver reads DriveBC Open511 directly from each browser | Build |

## 2. Page-by-Page Plan

Effort: S under a day, M one to two days, L more. CORS "browser" = called from the page; "relay" = needs the Worker.
All "verified" rows answered a request on 2026-11-27.

| Page | Action | Source (URL) | Licence | Key? | CORS | Updates | Effort |
|---|---|---|---|---|---|---|---|
| Alerts | adapt | DriveBC Open511 (have); add BC River Forecast Centre advisories, CHS surge, TransLink alerts (after key) | OGL-BC / OGL-Canada | no | browser | live | S |
| Air Quality | adapt | Tile wording: say "ECCC stations" when a station is near (`api.weather.gc.ca/collections/aqhi-observations-realtime`, verified: Metro Vancouver NW / SW / SE) | OGL-Canada | no | browser | hourly | S |
| Unusual Weather: king tides | adapt | CHS IWLS Point Atkinson `api-iwls.dfo-mpo.gc.ca/api/v1/stations/5cebf1de3d0f4a073c4bb94c/data?time-series-code=wlp-hilo` (verified: 4.945 m high Nov 28 09:19 PT) | Open Government Licence – Canada (CHS: not for navigation; confirm wording on the IWLS terms) | no | browser | predictions static; `wlo` observed every few min | S |
| Transit | adapt + fix | Static: `gtfs-static.translink.ca/gtfs/google_transit.zip` (verified, 16 MB, refreshed today, already in the pipeline). Live: `gtfsapi.translink.ca/v3/gtfsposition`, `/v3/gtfsrealtime` (trip updates), `/v3/gtfsalerts`, `?apikey=` (verified: 403 without a key) | TransLink Open API Terms: use, reproduce, redistribute with the disclaimer shown prominently; no TransLink marks; **1,000 requests per day per key** | **yes** | relay | ~30 s upstream | S (bugs) + M (RT, after key) |
| Vehicle Traffic | adapt | Add City of Vancouver Road Ahead closures `opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/road-ahead-current-road-closures/records` (verified: 23) and the 220 City webcam locations `…/web-cam-url-links/records` (verified) as link-out markers. Hide the Bus Speeds chip outside the CRD. Tidy "Other Roads" headlines | OGL-Vancouver (dataset). Camera **images** are on `trafficcams.vancouver.ca` pages, not in the dataset; covered only by vancouver.ca's general terms: link, don't hotlink | no | browser | closures as posted; cams ~1 min | M |
| Bridges & Tunnels (inset of Vehicle Traffic) | build | DriveBC cameras and events filtered to Lions Gate (LGB North End 1/2, Causeway), Ironworkers (7 cams), Cassiar Tunnel, Port Mann, Alex Fraser; Massey Tunnel and Pattullo via nearest Hwy 99 / no camera; City webcams for Burrard / Granville / Cambie bridges as links | OGL-BC | no | browser | ~15 min images | M |
| Biking | build | OSM bike network (pipeline `bike`, as for the CRD); City bikeways `…/bikeways` (OGL-Vancouver); **Mobi live** `gbfs.kappa.fifteen.eu/gbfs/2.2/mobi/en/gbfs.json` (verified: 262 stations, 1,957 bikes, ttl 60 s); Lime GBFS listed in MobilityData too | Mobi: ODbL-1.0 (stated in its `system_information`); OSM ODbL | no | browser (`Access-Control-Allow-Origin: *`) | 60 s | M |
| BC Ferries | keep | AIS through the relay (have). Capacity / waits: no open BC Ferries feed | aisstream.io terms | relay key (have) | relay | 60 s | – |
| Sea Traffic | adapt | Same AIS; add "at anchor in English Bay / Burrard Inlet" count (AIS nav status 1) and anchorage outlines from OSM `seamark:type=anchorage` | ODbL | no | relay (have) | 60 s | S |
| Air Traffic | keep | adsb.lol pnw zone (have) | adsb.lol (ODbL) | relay key (have) | relay | ~30–230 s | – |
| Route spotlight: 99 B-Line | build after key | TransLink RT vehicles vs the static schedule (as Route 95 does with BC Transit); until then a schedule-only headway view would be DATA | TransLink terms | yes | relay | 30 s | M |
| Corridor: Sea to Sky (Hwy 99) | build | DriveBC events and cameras Horseshoe Bay–Squamish (Lions Bay, Furry Creek, Culliton, Alice Lake…), reuse the Malahat code (`civic-mod-roads.js` corridor helpers) | OGL-BC | no | browser | live | M |
| Fraser & Floods (Hazards) | build | ECCC real-time hydrometric `api.weather.gc.ca/collections/hydrometric-realtime/items?STATION_NUMBER=08MH024` (verified: Fraser at Mission 1.98 m) and 08MF005 (Hope); BC RFC advisories ArcGIS `services6.arcgis.com/ubm4tcTYICKBpist/…/BC_Flood_Advisory_and_Warning_Notifications_(Public_View)/FeatureServer/0` (verified, 286 basins; map the `Advisory` code domain); City designated floodplain `…/designated-floodplain` (OGL-Vancouver); CHS storm surge (observed − predicted) | OGL-Canada / OGL-BC / OGL-Vancouver | no | browser (all three CORS-open) | 5 min data, hourly posting | M |
| Earthquakes, Tsunamis, Wildfires | keep | (have) | – | – | – | – | – |
| Police News (Civic) | build | VPD news RSS `vpd.ca/feed/` (verified: 10 items, "News Releases"); RCMP newsrooms (Burnaby, Richmond, North Vancouver, Coquitlam, Ridge Meadows, Langley; `rcmp.ca/en/bc/<detachment>/news`, same parser as West Shore); Surrey, Delta, New Westminster, West Vancouver, Port Moody police (feeds not yet checked) | VPD: © VPD, headline + link only; RCMP: non-commercial reproduction with attribution. No crests. Names redacted (`redact-names.js`) | no | relay (`local.js`) | 15 min cache | M |
| City Notices (Civic) | build | City of Vancouver Road Ahead closures and projects (3 datasets), 3-1-1 service requests `…/3-1-1-service-requests` (updated daily) as a "what people report" layer; City news feed not yet found | OGL-Vancouver | no | browser | daily | M |
| Growth & Building (Civic) | adapt | BC Stats building permits by municipality for Metro Vancouver's 21 municipalities + Vancouver CMA starts (same pipeline as the CRD); City of Vancouver issued permits `…/issued-building-permits` (52,787 records, daily) for a live permit map. **Drop the `applicant` fields** (people's names) | OGL-BC, StatCan Open Licence, OGL-Vancouver | no | pipeline / browser | daily | M |
| Water Supply (Civic) | build | BC RFC automated snow pillows (ArcGIS `AutomatedSnowStationsPROD`, OGL-BC) for North Shore / Coquitlam watersheds; BC drought levels (Lower Mainland basin, OGL-BC). Metro Vancouver reservoir levels and watering stage: web page only, link | OGL-BC | no | browser | daily | M |
| Electricity Grid (Civic) | PLANNED | BC Hydro outage map JSON `bchydro.com/power-outages/app/outages-map-data.json` answers (no CORS) but has **no open licence**; leave PLANNED with the reason, ask BC Hydro | © BC Hydro | no | relay | 5 min | – |
| Whale Watching | keep | salish.json (have) | – | – | – | daily | – |
| Cherry Blossom Watch | keep (+ optional) | City trees (have: `public-trees`, 29,821 *Prunus*). Optional: Burnaby / North Vancouver tree inventories (not checked) | OGL-Vancouver | no | pipeline | weekly | – / M |
| Fall Foliage, Wildlife, Light Pollution | keep | (have); Light Pollution: check nearest-site rule | – | – | – | – | S |
| Garry Oaks & Arbutus, Surf | drop | Victoria / Vancouver Island only | – | – | – | – | – |
| Events | adapt | BC holidays (computed) + OSM venues and farmers' markets: run `pipelines/events` for a `vancouver` region; City "cultural-spaces" (OGL-Vancouver) as a cross-check. No openly licensed event calendar found | ODbL / OGL-Vancouver | no | pipeline | daily | S |
| Parks & Trails | adapt | Advisories live (have). Parks map: run `pipelines/outdoors` for a `vancouver` region (BC Data Catalogue parks OGL-BC + OSM parks and trails ODbL; City `parks-polygon-representation` OGL-Vancouver). Link Metro Vancouver Regional Parks alerts and Grouse Grind status (no feeds) | OGL-BC / ODbL / OGL-Vancouver | no | pipeline + browser | daily / 15 min | M |
| Golf, Sunday Wanders | keep | (have) | – | – | – | – | – |
| North Shore Mountains (new) | build | Open-Meteo snowfall / snow depth at Cypress, Grouse, Seymour (ESTIMATE), BC Parks winter conditions (have), BC RFC snow pillows; Avalanche Canada **linked only** | CC BY 4.0 / OGL-BC | no | browser | hourly | M |
| Beaches (new) | PLANNED | Vancouver Coastal Health posts weekly E. coli results on vch.ca (curl got 403; no feed, no open licence found) | – | – | – | weekly | – |
| Outline | build | StatCan census division 5915 (Greater Vancouver) via `tools/fetch_boundaries.mjs` | StatCan Open Licence | no | static | – | S |

Terms that forbid or don't allow public display (keep linked, not shown):

- **Avalanche Canada**: the API answers keyless and CORS-open, but the site terms say material "may not be reproduced or copied without prior written consent". Link only.
- **BC Hydro outages**: its legal page forbids re-use of its content "for any purpose" without permission (checked 2026-11-29), so still out under the new rule. **City of Vancouver camera images**: shown since 2026-11-29 (vancouver.ca terms allow non-commercial reproduction with the notice; see data-limits.md). **VCH beach results**: no open feed (and vch.ca refuses automated requests). **YVR flight boards, BC Ferries capacity, ski resort reports, Grouse Grind status**: no open feed.

## 3. Local Tailoring

| Theme | What Vancouver cares about | Plan |
|---|---|---|
| Transit | SkyTrain, SeaBus, B-Lines, delays | TransLink RT once keyed (vehicles, alerts incl. SkyTrain / SeaBus). Keyless now: timetable departures and the network map. RTTI is deprecated, so GTFS-RT is the only live route |
| Bridges and tunnels | Lions Gate, Ironworkers, Massey, Pattullo, Port Mann, Alex Fraser | Bridges & Tunnels inset with the DriveBC cameras listed above and events by name |
| Sea to Sky | Rockfall, closures, atmospheric-river washouts | Corridor page, Malahat pattern |
| Cherry city | ~30,000 City cherries and plums | Already the deepest Vancouver page |
| Atmospheric rivers | Nov 2021 floods; one is active today (Sumas FN evacuation order) | Keep the AR page and Pineapple Express band; tie AR scores to Fraser & Floods |
| Fraser freshet | May–July peak at Hope / Mission | Fraser & Floods page, in season in late spring |
| King tides, sea level | Dec–Jan highs ~5 m at Point Atkinson; seawall overtopping | Point Atkinson tides and surge in Unusual Weather and Alerts |
| North Shore mountains | Snow, avalanche danger, Grouse Grind | North Shore Mountains page (estimates + links) |
| Wildfire smoke | August smoke seasons | AQHI stations (have) and BC fires (have) |
| Earthquakes | Cascadia, Strait of Georgia | Have |
| Port of Vancouver | Ships at anchor in English Bay | Sea Traffic anchorage count |
| Bike share | Mobi, 262 stations | Live in Biking |
| Police | VPD and RCMP detachments, no names | Police News via the relay |
| Whales | Southern Residents, humpbacks in the Strait of Georgia | Keep Whale Watching (same Salish data) |
| Golf | Many public courses | Have |

## 4. Relay Needs

| Change | File | Load / cost |
|---|---|---|
| Live hub set `metrovan` (air, ais, roads; transit once keyed) | `sets.js` | **Air**: a 40 nm circle around 49.25, −123.10 fits the pnw zone (~25 nm from its centre), so **no extra adsb.lol calls**; Vancouver viewers share the pnw budget (375/day; the clock stretches to ~230 s if watched all day). **AIS**: the salish box already covers Vancouver (to 49.45° N), no new websocket. **Roads**: one DriveBC box `-124.5,48.5,-122,50` polled every 60 s while watched (≤ 1,440/day), and it **replaces** each browser's own Open511 poll (kinder to DriveBC). Option: widen the CRD box to `-125,47.5,-122,50.5` (3° × 3°) so both regions share one poll |
| TransLink agency (keyed) | `agencies.js`, `hub.js` | Key in a Worker secret `TRANSLINK_API_KEY`. **The terms cap a key at 1,000 requests/day for all three feeds together.** Proposal: a daily budget like adsb.lol's, polled only while watched: positions 700 (clock max(30 s, seconds left ÷ calls left), ~2 min if watched all day), alerts 150 (~10 min), trip updates 150 (on demand for predictions, `big: true` pass-through). Durable Object cost is small next to the $5 limit |
| Police news for Metro Vancouver | `local.js` | VPD RSS + RCMP newsrooms: one fetch per source per 15 min cache, ~10 sources |
| CHS storm surge (built: `/chs/surge.json`, `chs.js`) | `chs.js`, `index.js` | IWLS turns browsers away (a 500 page with no CORS header; plain clients get CORS `*`), so surge goes through the relay: 2 calls per 15 min per Cloudflare location. King tides come from the daily climate snapshot instead. |
| Optional: BC RFC advisories | none | Browser-direct, no relay |

## 5. Owner Actions

1. **TransLink API key**:
   - Open https://developer.translink.ca/Account/Register (also linked from translink.ca → About → Doing business with TransLink → App Developer Resources → Register).
   - Fill in: Username (6–20 letters or digits), Full name, Email (twice), Password (twice), and **Purpose**. Suggested Purpose: "Open Places, a free, non-commercial open-data dashboard (markandrewjenkins.github.io/open-places). Vehicle positions, trip updates and alerts are fetched by one caching Cloudflare Worker and shared by all viewers, with your disclaimer shown."
   - Tick "I have read the Terms of Use", pass the reCAPTCHA, confirm the email, then log in and copy the API key from the account page.
   - The terms also ask users to tell TransLink in writing who they are, where the data is shown and whether use is commercial. The Purpose field likely covers this; an email to TransLink asking for a limit above 1,000 a day would help.
   - Add the key with `cd workers/bct-relay` then `npx.cmd wrangler secret put TRANSLINK_API_KEY`. Redeploy after the stage-2 code lands.
2. **Relay redeploy** (`npx.cmd wrangler deploy` in `workers/bct-relay`) after stage 2 adds the `metrovan` set, the Metro Vancouver police sources and the TransLink agency.
3. **Optional permissions** (only if wanted): Avalanche Canada written consent to show danger ratings; BC Hydro for outage data; Vancouver Coastal Health for beach results.

## 6. Build Order for Stage 2 (real-time first)

Items 1–6 built 2026-11-27 (not deployed). CHS licence: "Tides and Water Levels" on open.canada.ca (dataset 87b08750-4180-4d31-9414-a9470eba9b42) is under the Open Government Licence – Canada, predictions included; credit "Canadian Hydrographic Service, Fisheries and Oceans Canada", not for navigation.


1. **Transit fixes** (S): TransLink credit and disclaimer, no "Connecting…" / "0 alerts" for timetable-only regions, unpadded route numbers, honest tile tag while loading.
2. **Hub set `metrovan`** (S, relay): roads, air and AIS through one poll; DriveBC off the browsers.
3. **Mobi bike share + Biking page** (M): live GBFS, OSM / City bike network.
4. **Vehicle Traffic adapt + Bridges & Tunnels** (M): City Road Ahead closures, City webcam links, hide Bus Speeds, tidy headlines.
5. **TransLink GTFS-RT, keyed** (M, relay): vehicles, alerts (SkyTrain / SeaBus), predictions, within a 1,000/day budget; lights up when the secret exists, timetable until then.
6. **Point Atkinson tides and surge** (S): king tides in Unusual Weather and an Alerts item.
7. **Fraser & Floods** (M): ECCC hydrometric, BC RFC advisories, floodplain.
8. **Police News** (M, relay): VPD + RCMP detachments, names redacted.
9. **Sea to Sky corridor** (M), then **Sea Traffic anchorages** (S).
10. **Outline** (S), **Events** (S), **Parks map** (M), **Growth & Building** (M).
11. **North Shore Mountains** (M), **Water Supply** (M), **City Notices** (M).
12. **99 B-Line spotlight** (M, after the key). Electricity Grid and Beaches stay PLANNED with their reasons.
