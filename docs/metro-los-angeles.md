# Metro Plan: Los Angeles (`la`)

Stage 1 audit and plan, 2026-11-27. Place `la` (region under `cal`, `site/places/civic-data.js`): data `{ water: "ca" }`,
`roadsrc: "Caltrans"`, mock `transit`/`cams: 40` fields. Feeds were checked with curl (User-Agent `openplaces`, about 70
requests over ~25 hosts) and the live site was read headless at 2560×1440 (`?p=la`, every topic). The local dev server
(5173) was not running, so the published site was used. No fetched page contained text addressed to an AI.

## 1. Today

| Page (leaf) | Applies via | Real state in LA (seen 2026-11-27, ~3:40 pm PT) |
|---|---|---|
| Alerts / Weather Warnings | basic, `us` | LIVE. NWS point alerts: none for LA. National: 150 land alerts. Tsunami and quakes feed the list. No road events (Caltrans not wired). |
| Forecast (+ rain map) | basic | LIVE. Open-Meteo 28°, high 30° / low 13°. Radar from NOAA nowCOAST. |
| Air Quality | basic | LIVE. Open-Meteo US AQI 60 (moderate), PM2.5 13. |
| Unusual Weather | `bc`, `wa` only | Not shown. `climate/ocean.json` already has `cal` tides. |
| Weather Patterns, Atmospheric Rivers | `cal` | LIVE / ESTIMATE. AR2 Pineapple Express estimate (peak Tue), bomb cyclone watch. |
| Seasonal Outlook, El Niño / La Niña | `us`, world | DATA (Nov 27 snapshots). The ENSO "What It Means Here" text is about the BC coast. |
| Transit | basic, `UNCOVERED.la` | MOCK "Needs key". No stops: LA Metro's static GTFS isn't in the network pipeline either. **Bug:** the Network & Alerts panel falls back to Greater Victoria ("buses live in Greater Victoria", 74 BC Transit alerts). |
| Vehicle Traffic | basic | PLANNED ("Caltrans, not wired"). No events, no cameras. The rail's Quiet→Heavy rating is DriveBC-only. |
| Air Traffic | `*`, relay city pool `la` (40 nm) | LIVE. 68 aircraft within 40 km, next pass and nearest airport (HHR, 17 km). |
| Sea Traffic | `waterways-next` | PLANNED. No ships. `waterways` covers only crd / metrovan / seattle. |
| Biking, Bike Share | `crd` / `toronto` | Not shown. |
| Wildfires | `cal` | LIVE. NIFC WFIGS: 36 not contained, 9,340 CA fires in 2026 (397,404 ac), red flag 0. Noise: 0-acre "Lac-4291xx" LA County incidents show up in the Overview's "What you need to know". Evacuations: "no open feed". |
| Earthquakes | `*` | LIVE. USGS: 11 M2.5+ within 300 km in 7 d, largest M3.6. |
| Tsunamis | `cal` | LIVE. No threat. Latest NTWC message Nov 24 (M4.1 information). |
| Water Supply | `la` | DATA (Nov 24 build). Lake Mead 1,041 ft, CA reservoirs 56%, Sierra precip 145%. The reservoirs listed are all northern (Shasta, Oroville…). No LA sources (LA Aqueduct, Castaic, Pyramid). |
| Electricity Grid | `cal` | DATA. CAISO. The City of LA is LADWP, its own balancing authority outside CAISO: not shown. |
| Wildlife Sightings | basic | LIVE. iNaturalist: 743 sightings and 291 species in 7 d (top: birds, 369). |
| Parks & Trails | `*` (US) | PLANNED. NPS alerts need a key; `climate/nps.json` already lists `la: samo, chis, jotr`. |
| Light Pollution | `bc`, `az` | Not shown (no `ca` sky model). |
| Whale Watching, Cherry Blossom, Fall Foliage, Garry Oaks, Surf, Golf, Events, Sunday Wanders, Growth, Notices, Public Safety | crd / metrovan / Langford | Not shown. |

## 2. Page-by-page plan

Effort: S ≤ half a day, M 1–2 days, L 3+ days. "Browser" means CORS-open (ACAO `*` seen); "relay" or "pipeline" means no CORS.

| Topic · page | Do | Source (verified 2026-11-27) | Licence / terms | Key | CORS | Updates | Effort |
|---|---|---|---|---|---|---|---|
| Right Now · Alerts | adapt | Add Caltrans full closures, CHP incidents (type + place only), red flag / wind advisories, quakes with a ShakeAlert flag | as below | no | mixed | min | S (once the feeds exist) |
| Weather · Forecast, Air Quality | keep | Open-Meteo. AirNow is an option but needs a key: not needed. | CC BY 4.0 | no | browser | hourly | — |
| Weather · Unusual Weather | **build for `cal`** | Santa Ana winds: LAX–Daggett pressure gradient (METARs already in the relay `/air/metar.json`, or Open-Meteo SLP at two points) + NWS Wind/Red Flag alerts. Marine layer / June gloom: Open-Meteo low cloud + `api.weather.gov/products/types/AFD/locations/LOX` (200, CORS `*`; today's text mentions Santa Ana and offshore gradients). Heat: NWS heat alerts + WPC HeatRisk (`wpc.ncep.noaa.gov/heatrisk/data/`, listing 200, no CORS). King tides: `ocean.json` `cal`. | public domain / CC BY | no | browser (HeatRisk: pipeline) | hourly | M |
| Weather · Patterns, AR, Outlook, ENSO | keep, adapt text | ENSO effects for Southern California (wet El Niño winters, drier La Niña). | — | — | — | — | S |
| Getting Around · Transit | **adapt** | Static: LA Metro bus `gitlab.com/LACMTA/gtfs_bus/-/raw/master/gtfs_bus.zip` (200, 22 MB) and rail `gitlab.com/LACMTA/gtfs_rail/-/raw/master/gtfs_rail.zip` (200, 1.2 MB). Add both to `pipelines/blink/agencies.py` as `live: "static"` (TransLink pattern). Live: Swiftly `api.goswift.ly/real-time/{lametro, lametro-rail}/gtfs-rt-vehicle-positions` and `…/gtfs-rt-trip-updates`: 401 without a key. Metro's own keyless `api.metro.net`: canceled bus trips work (`/canceled_service_summary`, 200, CORS `*`, every ~5 min), but its `trip_detail` realtime answered `[]` for routes 720, 20 and 801 on a Friday afternoon: dormant, don't rely on it. | Metro developer terms: display allowed (1.1–1.2), credit Metro, unmodified, no Metro marks; static under the same site | static no, live **Swiftly key** | static pipeline; live relay | live 5–10 s | M (static + bug), S once the key exists |
| Getting Around · Vehicle Traffic | **build** | Caltrans CWWP2 District 7: lane closures `cwwp2.dot.ca.gov/data/d7/lcs/lcsStatusD07.json` (200, CORS `*`, **10.7 MB uncompressed**, 3,519 records, 29 in effect now: 19 full, 10 lane), cameras `…/d7/cctv/cctvStatusD07.json` (591, 489 in service; JPG stills CORS `*`, refreshed every 2 min), message signs `…/d7/cms/cmsStatusD07.json` (145 signs, live; 2 showed "minutes to…" travel times). Travel times `…/d7/tt/…`: 500, District 7 isn't published. | Caltrans Conditions of Use: "in general… public domain". CCTV fair use: no bulk video streaming (10+ streams) without an agreement, so use stills only. No marks. | no | LCS too big for a browser: relay trims it; cams / CMS browser | minutes | L |
| Vehicle Traffic · incidents | build (terms check first) | CHP: `media.chp.ca.gov/sa_xml/sa.xml` (200, no CORS) was 3 h stale with 5 LA logs, so not usable. Caltrans QuickMap `quickmap.dot.ca.gov/data/chp-only.kml` (200, no CORS, 101 current statewide incidents) is undocumented. Its detail text holds free text and plates: show only type, road and time. | none published (treat as unverified; QuickMap is a Caltrans site) | no | relay | min | M |
| Vehicle Traffic · congestion | ESTIMATE or PLANNED | Caltrans PeMS needs an account (not registered). Until then the rating = closures + incidents; later Metro bus speeds (Swiftly) as in Victoria. | — | PeMS account | — | — | S |
| Getting Around · Biking / Bike Share | **build** | Metro Bike Share GBFS `gbfs.bcycle.com/bcycle_lametro/gbfs.json` (200, CORS `*`; station_status 200) + OSM bike network. Reuse the Toronto bike-share code (`civic-stage-civic.js`). | published for developers on bikeshare.metro.net/about/data, no licence stated: credit Metro Bike Share | no | browser | 60 s | S |
| Getting Around · Sea Traffic | **build** | Live: aisstream area for San Pedro Bay + Santa Monica Bay (relay, §4). Typical week: NOAA / BOEM Marine Cadastre AIS (the ships pipeline already downloads the national daily files; add a SoCal box and named areas: LA Main Channel, LB Harbor, the San Pedro anchorages, Queen's Gate, Angels Gate). Ports' own Port Optimizer and the Marine Exchange queue aren't open. | Marine Cadastre public domain; aisstream has no published terms (owner accepted non-commercial display, 2026-11-13) | aisstream key (existing) | relay | s / weekly | M |
| Getting Around · Air Traffic | keep + adapt | Live already (city pool). Add LAX delays: FAA `nasstatus.faa.gov/api/airport-status-information` (200 XML, no CORS; it lists an LAX closure NOTAM, so filter delay programs from closures). | US gov, public domain | no | relay | 1–5 min | S |
| Getting Around · Ferries, Route 95, Malahat, Galloping Goose | drop | Catalina ferries have no open feed. A Metro line spotlight (e.g. the A Line) could follow once Swiftly is in. | — | — | — | — | — |
| Hazards · Wildfires | adapt | Keep WFIGS. Hide incidents under ~10 ac unless within 10 km. Add the SPC fire weather outlook (`mapservices.weather.noaa.gov/vector/rest/services/fire_weather/SPC_firewx/MapServer`, 200, CORS for our origin) and red flag / Santa Ana. CAL FIRE incidents `fire.ca.gov/umbraco/api/IncidentApi/List`: **403 (Akamai) to non-browser clients**, so not relayable. Leave it out (WFIGS carries the bigger CAL FIRE fires). Smoke: NOAA HMS polygons (`satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/`, 200, no CORS). Evacuations: LA County uses Genasys Protect, which has no open feed, so link to it. | public domain | no | browser / pipeline (HMS) | 10–30 min | M |
| Hazards · Earthquakes | keep prominent, adapt | USGS ComCat: add whether ShakeAlert issued an alert (`producttype=shake-alert` works: 4 SoCal events since Sep incl. M3.9 Commerce), DYFI, and the USGS Quaternary fault layer. ShakeAlert's real-time alerts go out only through MyShake / WEA / Android: no public stream found, so say so. | public domain | no | browser | min | S |
| Hazards · Tsunamis | keep | Live already. Optional: CGS tsunami hazard areas layer (licence to check). | public domain | no | browser | — | S |
| Civic · Water Supply | adapt | Add LA's own sources: CDEC `JSONDataServlet` Castaic (CAS) and Pyramid (PYM) storage (200, daily, no CORS; Silverwood/Diamond Valley gave no data), Eastern Sierra snow sensors for the LA Aqueduct (station codes to pick), Lake Mead (have). DWR's SWP allocation has no API: text. | CDEC "terms unverified" (as in data-limits.md); USBR public domain | no | pipeline | daily | S–M |
| Civic · Electricity Grid | adapt | Keep CAISO for the state. Add LADWP (city of LA): EIA-930 `eia.gov/electricity/gridmonitor/sixMonthFiles/EIA930_BALANCE_2026_Jul_Dec.csv` (200, 39 MB, updated daily, keyless) or the EIA API (free key). | US gov, public domain | no (bulk) | pipeline | daily (hourly values) | M |
| Civic · City Notices → City Requests | build | MyLA311 Cases 2026 `data.lacity.org/resource/2cy6-i7zn.json` (200, CORS `*`; newest case created 15:39 today): dumping, graffiti, streetlights, potholes on a map. | CC0 (dataset metadata) | no | browser | hourly | M |
| Civic · Public Safety | build (DATA, not live) | LAPD NIBRS Offenses `data.lacity.org/resource/k7nn-b2ep.json` (200, CORS `*`; newest 2026-11-07: ~3-week lag; hundred-block points, no names). The old "Crime Data 2020–2024" has stopped. The LAPD newsroom feed is 403 (Akamai), so link to it. | Victims set CC0; the Offenses set has no licence in metadata: check | no | browser | weekly | M |
| Civic · Growth & Building | build | LADBS Permits Issued 2020– `data.lacity.org/resource/pi9x-tg5x.json` (200; newest issue 2026-11-21). | no licence in metadata: check (most LA sets are CC0) | no | browser | weekly | M |
| Nature · Cherry Blossom → **Jacaranda Watch** | build | Bloom signal: iNaturalist Jacaranda mimosifolia (taxon 77541) within 40 km. Street trees are "captive" in iNat, so query `captive=true`: monthly counts peak May (378) and June (304). Tree layer: City of LA Street Tree Inventory 1990s `data.lacity.org/resource/vt5t-mscf` (CC0; 21,042 jacarandas, 3,925 with coordinates). StreetsLA's current inventory isn't on the open portal. Season Apr–Jun. | iNat CC0 / CC BY / CC BY-NC records; inventory CC0 | no | browser | daily | M |
| Nature · Garry Oaks → **Poppy Superbloom** | build (optional) | iNaturalist California poppy flowering near Antelope Valley (LA County), Mar–Apr; link the state reserve. | iNat as above | no | browser | daily | M |
| Nature · Whale Watching → **Gray Whale Migration** | adapt | iNaturalist cetaceans (taxon 152871): 46 observations within 60 km in the last month; gray whale (41478) peaks Jan–Apr. Acartia: 0 of 189 current sightings are off SoCal (Salish only). Happywhale / Whale Alert / ACS-LA census have no open feed: link them. | iNat as above | no | browser | 15 min | M |
| Nature · Fall Foliage | drop | No foliage season worth watching. | — | — | — | — | — |
| Nature · Wildlife Sightings | keep | Live. | — | — | — | — | — |
| Nature · Light Pollution | build `ca` view | Run the darksky pipeline for SoCal (VIIRS model): Griffith Observatory (bright city), Mt Wilson, Mt Pinos, Joshua Tree / Anza-Borrego dark sites. | as the AZ view | no | pipeline | yearly | M–L |
| Things to Do · Surf | **build** | Open-Meteo Marine (200, CORS `*`) for named breaks (Zuma, Malibu Surfrider, Venice, El Porto, Hermosa, Redondo, Cabrillo) + buoys NDBC 46221 Santa Monica Bay / 46025 (200, no CORS, ~30 min) + NOAA CO-OPS tides (CORS `*`; station 9410660 has no water temperature, so use 9410840 Santa Monica). | CC BY 4.0 / public domain | no | browser + relay (NDBC) | hourly | M |
| Things to Do · Beach Water Quality | build | State Water Board BeachWatch "postings and closures" on data.ca.gov (ODC-By; monthly CSVs, last 2026-10-01: not live). LA County DPH's live closures are HTML only: link to them. Heal the Bay grades: no documented API, copyrighted: link only. Rain advisory as an ESTIMATE (≥0.1 in rain in the last 72 h, from Open-Meteo). Never call it official. | ODC-By / — | no | pipeline | monthly | M |
| Things to Do · Parks & Trails | adapt | NPS alerts for samo / chis (403 `API_KEY_MISSING` today) once the owner's key is set. OSM trails map now. Angeles NF closure orders: no feed, link. | public domain / ODbL | NPS key | browser | daily | S |
| Things to Do · Golf | build | OSM courses (Griffith Park, Rancho Park, Hansen Dam…) + Open-Meteo playability (golf pipeline region `losangeles`). | ODbL / CC BY | no | pipeline + browser | hourly | M |
| Things to Do · Events | build (DATA) | No open live events feed: LA City Events stopped in 2025, TSE permits are 2012-era, Discover LA has no API. Use holidays + OSM culture venues as for the CRD. | ODbL | no | pipeline | — | M |
| Things to Do · Sunday Wanders | drop | (CicLAvia has no feed.) | — | — | — | — | — |

## 3. Local tailoring: findings

- **LA Metro real-time needs a Swiftly key.** Keyless Swiftly gives 401. Metro's own API realtime is empty. What works keyless: static GTFS (bus weekly, rail daily), bus cancellations, Metro Bike GBFS. Metrolink also needs a key.
- **Caltrans CWWP2 is the big win.** It's keyless and CORS-open, with lane closures, ~489 live camera stills and live sign messages for District 7. The LCS file is 10.7 MB and served without compression, so a relay route has to cut it down to what's in effect, inside the LA box. There are no District 7 travel times. PeMS needs an account.
- **CHP:** the media XML feed is stale, so QuickMap's KML is the only current source, and it's undocumented with no stated terms. Ask the owner before showing it, and strip the free text.
- **Wildfire and Santa Ana:** WFIGS + NWS + SPC + LAX–Daggett gradient are all keyless. CAL FIRE's API blocks non-browser clients. Fire-season trail closures have no feed (link only).
- **Marine layer / June gloom:** no official product, so build it as an ESTIMATE (low cloud cover, AFD mentions). Label it as such.
- **Beaches:** no live open feed. The state data is monthly and LA County is HTML only, so keep the official word as links.
- **Jacaranda:** iNaturalist only works with `captive=true` (planted trees). Its May–June peak is a usable bloom curve.
- **Whales:** Acartia has no SoCal coverage. iNaturalist is the open option.
- **LADWP is not CAISO.** The grid page should say which grid serves the city.
- **LA open data:** most data.lacity.org sets are CC0. A few (NIBRS Offenses, LADBS permits) have no licence in their metadata, so check each one before publishing.

## 4. Relay needs

| Need | Change | Load / cost |
|---|---|---|
| AIS for the ports | New box `[[33.2, -118.9], [34.1, -117.75]]` (San Pedro Bay, Santa Monica Bay, Catalina). **Option A:** a second area = a second DO holding its own socket: +~324,000 GB-s/month if watched all month (README estimate). Today's ~356,000 would rise to ~680,000 against 400,000 included, ~$3.50/month over, close to the $5 DO limit. **Option B (recommended):** one socket subscribing to both boxes (`BoundingBoxes` takes several), split on output: no extra duration, some extra CPU per message. But the socket then stays awake whenever either area is watched. | A: $; B: CPU only (2 of aisstream's 3 connections stay free) |
| Aircraft | LA is in the `cities` pool (200 calls a day shared by 6 cities, 60 s clock while watched). **Option:** a `socal` zone at 33.9, -117.6, r 250 nm covers LA (75 nm worst case), San Diego (113) and Las Vegas (222). Budgets would need re-splitting, e.g. pnw 375 / phx 225 / socal 250 / cities 100 (950 of 1,000). A zone watched all day then refreshes every ~5.8 min, slower than the city 60 s. A 250 nm SoCal answer is large (dense airspace). Owner's call; no change is also fine. | 0 extra calls (re-split) |
| Live hub set `la` | `sets.js`: `la` with air (city or zone), ais (above), transit (`lametro`, `lametro-rail` once keyed), roads (a new Caltrans source in place of DriveBC: LCS + CMS trimmed every 5 min). | LCS parse ~10 MB every 5 min = 288 a day, tiny against Paid CPU. One fetch per clock, whatever the number of viewers. |
| Agency feeds | `agencies.js`: `lametro` and `lametro-rail` (Swiftly, `big: true`), needing key support in `rt.js` / `hub.js` (an `Authorization` header from `env.SWIFTLY_API_KEY`; without it, answer `needs_key`). Small cached pass-through routes for FAA NAS status, NDBC buoys and (if approved) QuickMap CHP. | 1 upstream call per source per TTL |

## 5. Owner actions

1. **Swiftly key (LA Metro live):** open https://developer.metro.net/api/ and use "Swiftly's API Key Request Form" (https://forms.gle/hXGY6kRGAChDqWwz5). Describe it as a non-commercial public dashboard. When the key arrives: `cd workers/bct-relay` then `npx.cmd wrangler secret put SWIFTLY_API_KEY`, then redeploy. Agency keys are `lametro` (bus) and `lametro-rail`. Check the rate limit that comes with the key (Swiftly refreshes vehicles every 5 s, trips every 10 s). The same key likely covers Las Vegas RTC.
2. **NPS key** (Santa Monica Mountains, Channel Islands advisories): nps.gov/subjects/developer → set `NPS_API_KEY` for `python -m pipelines.climate.build nps` (step already documented).
3. **Decide:** AIS option A or B; whether LA gets an air zone and the new budget split (`ADSBLOL_BUDGETS` var or `airzones.js`). (QuickMap CHP incidents: settled by the 2026-11-29 licence rule, now built.)
4. **Relay redeploy** (`npx.cmd wrangler deploy` in `workers/bct-relay`) after the stage-2 relay changes (Caltrans roads source, `la` set, AIS box, Swiftly, small pass-throughs).
5. Optional: a free EIA API key (only if hourly LADWP via the API is preferred to the daily bulk file); a PeMS account (freeway speeds) is the owner's choice, not needed for stage 2.

## 6. Build order (stage 2, real-time first)

1. **Vehicle Traffic:** Caltrans D7 closures + camera stills + message signs on the map, closure alerts in Right Now, and the rail rating from closures (relay roads source). L
2. **Transit:** fix the Greater Victoria fallback; add Metro static GTFS (timetables, honest "live needs a key"); wire Swiftly behind `SWIFTLY_API_KEY`; add bus cancellations. M
3. **Bike Share:** Metro Bike GBFS live. S
4. **Hazards:** wildfire noise filter, SPC fire weather outlook, Santa Ana / red flag card; Earthquakes ShakeAlert flag + faults. S–M
5. **Sea Traffic:** SoCal AIS (option B) + Marine Cadastre typical week for the ports. M
6. **Air Traffic:** LAX delays (FAA); zone decision. S
7. **Unusual Weather for `cal`:** Santa Ana gradient, marine layer (ESTIMATE), heat, king tides. M
8. **Surf + Beach Water Quality.** M
9. **Civic:** City Requests (311), Water Supply LA sources, LADWP grid, Public Safety (NIBRS, no names), Growth & Building. M each
10. **Nature / Things to Do:** Jacaranda Watch (ready before April), Gray Whale Migration, Light Pollution `ca`, Golf, Events, Parks & Trails (key), Poppy Superbloom. Drop Fall Foliage, Cherry Blossom, Garry Oaks, Sunday Wanders and BC Ferries for LA.

## Stage 2 status (2026-11-27)

| # | Item | State |
|---|------|-------|
| 1 | Vehicle Traffic | **Live**: Caltrans closures (relay `/caltrans/d7.json`, needs redeploy; cameras and signs work without it), 446 cameras within 40 km, message signs, closure alerts, rail rating from closures. `civic-mod-la-roads.js` |
| 2 | Transit | **Timetables live** (115 routes, 12,001 stops); Swiftly realtime lights up with `SWIFTLY_API_KEY`. Bus cancellations dropped: the Metro feed is frozen since 2022-10-04. |
| 3 | Bike Share | **Live**: Metro Bike GBFS, 225 stations (`civic-mod-la-bike.js`, leaf `labike`). Licence: none stated, owner to confirm. |
| 4 | Hazards | **Live**: WFIGS dispatch-record filter (all US), SPC fire weather layer, Santa Ana Winds card (`civic-mod-la-hazards.js`), ShakeAlert flag. Faults layer not built. |
| 5 | Sea Traffic | **Built, needs relay redeploy** (`socal` AIS box on the shared socket; leaf `lasea`). Typical week PLANNED (West Coast Marine Cadastre download). |
| 6 | Air Traffic | **Live**: FAA airport status panel (relay `/faa/status.json`, needs redeploy). LA aircraft stay in the city pool. |

## Licence rule pass (2026-11-29)

Owner's new rule: sources with no stated licence, or non-commercial-only licences, are published (Open Places is
non-commercial), credited "no licence stated · non-commercial use". Still out: explicit prohibitions, anything needing an
account or key, personal names, and "all rights reserved" content beyond headlines, dates and links.

| Item | Was | Now |
|---|---|---|
| CHP incidents (Caltrans QuickMap `chp-only.kml`) | PLANNED, no terms | **Built, needs relay redeploy.** Relay `/caltrans/chp.json` (2-min cache, ~16 kB, 98 statewide on 2026-11-28 ~10 pm): type, road / cross street, time, point rounded to ~100 m; house numbers become hundred blocks; the free-text detail lines are dropped in the relay. Vehicle Traffic: map layer, "CHP Incidents" card, KPI; CHP closures and SigAlerts within 25 km go to Right Now and the rail rating. 15–16 within 40 km of downtown LA in the test. |
| Vehicle Traffic for SF Bay, Sacramento, San Diego | Planned | **Built, closures need the relay redeploy.** The Caltrans module now covers Districts 4, 3 and 11 too (relay allow-list `d3`, `d4`, `d11`); cameras and signs read from Caltrans directly; CHP incidents as for LA. |
| Metro Bike Share | "no formal licence, owner to confirm" | Published; credit "Metro Bike Share (LA Metro) GBFS · no licence stated · non-commercial use". |
| Scooters / dockless e-bikes | not looked at | **Live**: Veo GBFS `veo-xla` (CORS `*`, no licence stated): 654 scooters and 1,096 e-bikes free on 2026-11-28 ~10 pm, on the Bike Share map and panel, every 2 min while open. Bird and Spin (`mds.bird.co`) stay out: their feeds name a "GBFS Data License Agreement" whose PDF is a dead link (404). LADOT MDS needs an agreement. Lime has no LA feed. |
| Beach water quality | link-only (Heal the Bay), county "HTML only" | **Live**: new leaf `labeach` (Things to Do · Beach Water). LA County DPH's sampling map (Google My Maps KML export, CORS `*`): 97 sites, 48 meet / 16 advisory / 0 closed / 33 no recent result, county update Wed Nov 25 3:30 pm. Heal the Bay grades stay **link-only**: healthebay.org says "All rights reserved" and the grades come from an undocumented admin API. |
| LAPD calls for service (`xjgu-z4ju`) | not built (no licence in metadata) | **Data**: new leaf `lacalls` (Civic · Police Calls). Counts only, by day, area and type; 3,609 calls on Fri Nov 20 (newest full day; the set is ~weekly), Central busiest (277). LAPD area polygons from the City's `LAPD_Division` ArcGIS layer (no licence stated). No names, no addresses. |
| LAPD NIBRS Offenses (`k7nn-b2ep`), LADBS permits (`pi9x-tg5x`) | held: no licence in metadata | Allowed now (no licence stated), **not built yet**. Permits must have owner / contractor names stripped. |
| CDEC (Castaic, Pyramid) | "terms unverified" | Allowed now, not built yet (pipeline). |
| Caltrans PeMS (speeds), Swiftly (LA Metro live), NPS alerts | need an account / key | Still out; owner actions in §5. |
