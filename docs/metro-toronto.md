# Metro Plan: Toronto (`toronto`)

Stage 1 audit and plan, 2026-11-27. No code changed. Feeds probed with User-Agent `openplaces` (about 45 requests in total),
CORS checked with `Origin: https://markandrewjenkins.github.io`. The tab list comes from a headless Edge load of the live site
(`?p=toronto`, 2560×1440). Probes ran at about 23:00 to 23:30 UTC (18:00 to 18:30 in Toronto).

Scope: the `toronto` place is the **City of Toronto** (it is a region with no municipalities under it). That matches the
scope of every City, TTC and Toronto Police feed. It has no boundary outline yet: `hasBoundary()` only covers `crd`
among regions, so a circle stands in.

## 1. Today

| Topic | Page shown for Toronto | Real state (probed) | Verdict |
|---|---|---|---|
| Right Now | Alerts, Weather Warnings | ECCC alerts (OGL-Canada) and quakes work. No road or transit alerts: road alerts are DriveBC only, and TTC service alerts are not turned into overview alerts | Partial |
| Weather | Forecast, Air Quality, Weather Patterns (Ontario), Seasonal Outlook, El Niño / La Niña inset | Open-Meteo live. Radar: ECCC / RainViewer. ECCC AQHI station "Toronto Downtown" live (2.36 at 23:00Z). Patterns uses the NW Atlantic ("east") grid but still leads with the Atmospheric River / Pineapple Express card | Good, but Patterns needs an Ontario card set |
| Getting Around · Transit | Transit | **LIVE.** Relay `/rt/ttc/vehicles.json` returned 1,815 vehicles on 184 routes (280 with no route) and 15 alerts. Static TTC GTFS built 2026-11-17 (229 routes, 9,341 stops). The GTFS-RT feed has buses and streetcars only: **no subway trains and no Line 5 Eglinton / Line 6 Finch West positions**. Lines 5 and 6 are in the static GTFS as tram routes (`t=0`). The open.toronto.ca page for the feed is marked "Retired" although the feed answers (data-limits.md) | Good |
| Getting Around · Vehicle Traffic | Vehicle Traffic | **PLANNED**: no events, no cameras. `roadsrc` "City of Toronto + Ontario 511" | Build (see §2) |
| Getting Around · Air Traffic | Air Traffic | **LIVE** through the relay's city pool: 39 aircraft in 30 nm, `key: used`. Only polled while someone watches. Pearson and Billy Bishop are both inside the 40 nm circle | Good |
| Getting Around · Island Ferry | Island Ferry | **DATA**: daily snapshot (toronto.json of 2026-11-24, last full day 2026-11-23) with a weather forecast (ESTIMATE). The source is **live in 15-minute buckets**: CKAN `datastore_search` sorted by Timestamp showed 16:45 local at about 18:30 local. Not used live | Adapt: make it live |
| Getting Around · Bike Share | Bike Share | **LIVE** docks: GBFS `station_status` (ttl 7 s, `ACAO: *`), polled every 60 s on the stage. Trip history is DATA (through 2026-09-29). The feed states no licence, but the City portal lists it (dataset `bike-share-toronto`, "Real-time") under OGL-Toronto; credited that way since 2026-11-29 | Good |
| Getting Around · TTC Subway Delays | TTC Subway Delays | **DATA**: delay log 2022-01 to 2026-10 (43,886 delays), stations on the subway map. The heading uses an acronym; "Subway Delays" would follow the rule | Keep, rename |
| Getting Around · Sea Traffic | (hidden) `waterways-next` PLANNED | No AIS area for Lake Ontario | Build (relay) |
| Hazards | Earthquakes | USGS + NRCan, works (western Quebec seismic zone). Wildfires and Tsunamis don't apply to `on` | Partial |
| Civic | **none** (summary only) | Empty topic | Build |
| Nature | Wildlife Sightings, Fall Foliage Watch | iNaturalist live. Foliage uses City street trees (OGL-Toronto), season almost over | Good |
| Things to Do | **none** (summary only) | Events is CRD only; Parks & Trails is BC/US only (`only:`); Golf is CRD/Vancouver | Build |

Leftovers: the `toronto` place carries `transit: T("TTC", "Line 1", "Union", 2, 3)` and `cams: 22`. Both look like old mock
fields that nothing reads any more. Remove them, or at least never display them.

## 2. Page-by-page plan

Effort: S = under half a day, M = 1 to 2 days, L = 3 days or more. "Relay" means the browser can't call the feed
(no CORS, a key, or a size problem). Every City of Toronto feed below is under the Open Government Licence – Toronto
(OGL-Toronto, commercial use allowed, no implied endorsement).

| Page | Plan | Source (URL) | Licence | Keyless | CORS | Updates | Effort |
|---|---|---|---|---|---|---|---|
| **Alerts** | Adapt: add Toronto emitters for road full closures (Gardiner, DVP, Lake Shore), TTC subway closures and delays (from the GTFS-RT alerts), and the Lake Ontario level / Don River rise below | as rows below | — | yes | — | live | S |
| Weather Warnings | Keep | ECCC GeoMet `weather-alerts` | OGL-Canada | yes | yes | live | — |
| Forecast | Keep | Open-Meteo | CC BY 4.0 | yes | yes | hourly | — |
| Air Quality | Keep. Already shows the Toronto Downtown station | `api.weather.gc.ca/collections/aqhi-observations-realtime` | OGL-Canada | yes | yes | hourly | — |
| Unusual Weather | Adapt to `on`: Great Lakes ice cover, Lake Ontario high water, snow squall and freezing-rain warnings, extreme humidex. Replaces the NE Pacific marine heat and king tides | GLERL `glerl.noaa.gov/data/ice/glicd/daily/ont.txt`; CHS IWLS (below); ECCC alerts | public domain; OGL-Canada | yes | GLERL unchecked (pipeline) | daily | M |
| Weather Patterns | Adapt: for `on`, swap the Atmospheric River / Pineapple Express card for **Winter Storms** (Colorado and Texas lows, Alberta clippers, lake-effect or lake-enhanced snow from 850 hPa temperature against the lake and the wind fetch). Keep Arctic air, bomb cyclone, heat dome, and tropical remnants (Hazel 1954) | Open-Meteo GFS (already fetched) | CC BY 4.0 | yes | yes | hourly | M |
| Seasonal Outlook · El Niño / La Niña | Keep | ECCC CanSIPS · NOAA CPC | OGL-Canada · PD | yes | snapshot | daily | — |
| Atmospheric Rivers | Drop (already not shown) | — | — | — | — | — | — |
| **Transit** | Keep the live TTC feed. Add a **Subway Status** panel: each line's alerts, weekend closures and elevator outages from the GTFS-RT alerts the relay already serves. No train positions exist (say so). Later: GO Transit timetables (keyless static) and live GO (key) | relay `/rt/ttc/*`; GO static `assets.metrolinx.com/raw/upload/Documents/Metrolinx/Open%20Data/GO-GTFS.zip` (15.8 MB, modified 2026-11-27) | OGL-Toronto; Metrolinx Open Data licence (terms to read) | TTC yes, GO static yes, GO live **no** (401) | relay | 15 s | S (status), M (GO timetables) |
| **Vehicle Traffic** | Build: **City road restrictions** (2,001 entries, with geometry, `currImpact` / `maxImpact`, Gardiner and DVP entries, schedules) plus **336 City traffic cameras** (`IMAGEURL` JPEG / PNG on opendata.toronto.ca, usable as `<img>`). Rail rating Quiet → Heavy from restrictions impacting now within 10 km plus TTC bus speeds (`speed_kmh` is in the feed). Ontario 511 (401, 427, QEW, 404) once a key exists | `secure.toronto.ca/opendata/cart/road_restrictions/v3?format=json`; camera list `ckan0…/traffic-camera-list-4326.geojson`; 511: `511on.ca/api/v2/get/{event,cameras}` | OGL-Toronto; 511 terms to read (`/developers/doc`, `/about/disclaimer`) | City yes; **511 no**: "Invalid Key", 10 calls / 60 s | **relay** (no CORS; Akamai 403s a bare `openplaces` UA but serves `Mozilla/5.0 (compatible; openplaces)`; 2.9 MB) | restrictions real-time; camera images ~minutes | M (City), S more (511) |
| Biking | Adapt for Toronto: the City cycling network plus Bike Share live docks (merge, or keep Bike Share as its own leaf) | CKAN `cycling-network` (not probed) | OGL-Toronto | yes | pipeline | as available | M |
| BC Ferries | Drop | — | — | — | — | — | — |
| **Island Ferry** | Adapt to LIVE: the last 24 h of 15-minute sales and redemptions ("busy now" against the same hour last summer), with the weather forecast kept as ESTIMATE | CKAN `datastore_search?resource_id=0da005de-…&sort=Timestamp desc` | OGL-Toronto | yes | **relay** (CKAN sends no CORS header) | 15 min | S |
| **Sea Traffic** | Build once the relay has a Lake Ontario area: harbour, Island ferries, lakers, the Welland approach | aisstream.io (relay key) | aisstream terms unclear (data-limits) | relay key | relay | live | M (needs relay) |
| Air Traffic | Keep | relay `/air/point.json` (adsb.lol) | ODbL | relay key | relay | 60 s city clock | — |
| Route spotlight | Adapt: **501 Queen** (the longest streetcar route) or the King Street priority corridor, from GTFS-RT speeds and headways. Replaces Route 95 | relay `/rt/ttc/vehicles.json?route=501` | OGL-Toronto | yes | relay | 15 s | M |
| Corridor page | Adapt: **Gardiner & DVP**: restrictions, cameras, closures (the Gardiner rebuild runs through 2027; the DVP flooded in July 2024). Replaces the Malahat | as Vehicle Traffic | OGL-Toronto | yes | relay | real-time | M |
| Wildfires | Adapt to **Wildfire Smoke** for `on`: active fires across Canada and the FireWork smoke forecast, with AQHI. Smoke (2023, 2025) is Toronto's fire risk | CWFIS GeoServer (same server as `fdr_current`; the active-fire layer name is unverified); GeoMet FireWork WMS | OGL-Canada | yes | WMS yes | 3-hourly / daily | M |
| Earthquakes | Keep | USGS · NRCan | PD · OGL-Canada | yes | yes | live | — |
| Tsunamis | Drop. Replaced by Lake Ontario & Flooding (below) | — | — | — | — | — | — |
| City Notices | Adapt later: Council and committee meetings (TMMIS) and City news. Feeds not checked yet | to check: CKAN meeting datasets, toronto.ca news RSS | OGL-Toronto (if listed) | ? | ? | daily | M |
| **Public Safety** | Build: **live calls for service** (103 active calls; call type, cross streets, division; **no names**), plus Major Crime Indicators and StatCan CSI. TPS news headlines only after a no-names filter: missing-person headlines carry names | `services.arcgis.com/S9th0jAJ7bqgIRjw/arcgis/rest/services/C4S_Public_NoGO/FeatureServer/0/query`; MCI layers on the same org | **OGL-Ontario** (TPS version): the layer's copyrightText is empty, but its ArcGIS item (`d6d48b3d9ccf42faa8e656b78f8289d3`) carries the licence; published 2026-11-29 as Police Calls | yes | **yes** (`ACAO: *`) | minutes (last edit seconds before the probe) | M |
| Growth & Building | Adapt: City building permits (active and cleared), CMHC starts for the Toronto CMA | CKAN `building-permits-active-permits` (not probed for freshness) | OGL-Toronto | yes | pipeline | daily? | M |
| Water Supply | Drop (Lake Ontario supply is not a worry) | — | — | — | — | — | — |
| **Electricity Grid** | Adapt to `on`: Ontario demand now (Total Load 19,670 MW, hour 19), the supply mix, and the peak day | `reports-public.ieso.ca/public/RealtimeTotals/PUB_RealtimeTotals.xml` (5-min); `…/GenOutputbyFuelHourly/` | IESO Terms of Use: a limited licence to use and reproduce, with the notice "Copyright © 2004-2026 Independent Electricity System Operator, all rights reserved. This information is subject to the Terms of Use set out in the IESO's website (www.ieso.ca)" (read 2026-11-29). Usable; not built yet | yes | **relay or pipeline** (no CORS, XML) | 5 min | M |
| Whale Watching | Drop. Nothing replaces it in Nature; its slot goes to Lake Ontario | — | — | — | — | — | — |
| Cherry Blossom Watch | **Drop the page.** High Park's sakura are real but last about a week in one park, and nobody publishes open bloom data (the City posts status on a web page). Add a **High Park Sakura** calendar card in What's Hot (CALENDAR tag, late April to mid May, link to the City page) | toronto.ca page (link only) | — | — | — | — | S |
| Fall Foliage Watch | Keep (season ends now) | City street trees + iNaturalist | OGL-Toronto · CC | yes | data | daily | — |
| Garry Oaks & Arbutus | Drop | — | — | — | — | — | — |
| Wildlife Sightings | Keep. Bird migration is the local strength (Tommy Thompson Park, Humber Bay); a migration filter is optional | iNaturalist | per observer | yes | yes | live | — |
| Light Pollution | Later: Ontario's dark-sky preserves are 2 h or more north | darksky pipeline `on` | — | — | — | — | L, low |
| **Events** | Build: the City's Festivals & Events feed (29,299 dated entries, 2025-02 to 2027-12) cut to the next 60 days | `ckan0…/festivals-events/…/file.json` | OGL-Toronto | yes | **pipeline only**: the file is **245 MB** | "Real-time" (modified 21:53 today) | M |
| Parks & Trails | Drop for now (no open advisory feed found). Ravines come later as a map layer | — | — | — | — | — | — |
| Surf | Drop | — | — | — | — | — | — |
| Golf | Later: weather playability only, City-run courses from OSM. April to October | Open-Meteo + OSM | CC BY · ODbL | yes | yes | hourly | M, low |
| Sunday Wanders | Later | foliage / sunday pipelines | — | — | — | — | L, low |

## 3. Local tailoring

| Idea | Finding | Decision |
|---|---|---|
| TTC live vehicles | Open and keyless now (1,815 vehicles), already live. No subway or LRT positions | Keep, add Subway Status (alerts) |
| GO Transit / UP Express | Live API needs a key (401 from `api.openmetrolinx.com`). Static GTFS is keyless | Add GO timetables now; live once keyed |
| **Lake Ontario & Flooding** (new, Hazards) | CHS IWLS Toronto station 13320: keyless, `ACAO: *`, a reading every 3 min (0.438 m above chart datum, about 74.64 m IGLD85, at 23:00Z) plus forecasts (`wlf`). ECCC hydrometric Don River at Todmorden (02HC024): keyless, CORS-open, 5-min. GLERL ice cover daily (public domain). The Islands flooded in 2017 and 2019; the Don flooded the DVP in July 2024 | **Build** (S/M): level against the 2017 and 2019 flood peaks, Don / Humber / Highland Creek gauges, ice in winter. Alerts on threshold crossings |
| Beach water quality (E. coli) | CKAN `toronto-beaches-water-quality`, daily in season, last refreshed 2026-09-24 (season over). No CORS | Build for June (M): pipeline daily in season; off-season the tile says "Season over · reopens June" |
| **Ice Rinks** (new, Things to Do) | `toronto.ca/data/parks/live/skate_allupdates.json`: keyless, 18 KB, 105 locations, 59 with posted statuses (posted today). No CORS. Rink locations: CKAN `outdoor-artificial-ice-rinks` (refreshed 2026-11-23) | **Build** (S/M): live in season (late Nov to Mar), through a relay route |
| Lake-effect snow, winter storms | Toronto sits outside the main snow belts, but storms and squalls on the 400-series highways are its winter worry | Replaces the Pineapple Express band (Weather Patterns card) |
| Extreme heat, cooling centres | The City's own heat-alert dataset ended in 2019 ("Will not be Refreshed"); ECCC heat warnings replaced it. CKAN `air-conditioned-and-cool-spaces-heat-relief-network` exists (freshness not checked) | Seasonal **Extreme Heat** card (Jun to Sep): ECCC warning, humidex, cool spaces map. M |
| Smog / AQHI | Already live | Keep |
| High Park cherry blossoms | See Cherry Blossom Watch | Calendar card only |
| Fall colours | Already a page | Keep |
| Island ferries live (AIS) | Needs a relay area; whether the City ferries transmit AIS and whether aisstream receives them on the lake is **unverified** | Test after the relay change, then decide |
| Billy Bishop airport | Inside the Toronto air circle already | Optional "YTZ" filter in Air Traffic (S) |
| Gardiner / DVP closures | In the City road restrictions feed | Corridor page plus alerts |
| Road restrictions, construction | 2,001 entries live | Vehicle Traffic |
| 311 | Open311 API retired (2019). Yearly request files refreshed monthly (2026 file of 2026-11-08) | Later, DATA only (M) |
| Toronto Police | Live calls for service (no names) and the MCI layers are CORS-open; both under OGL-Ontario (TPS) | Police Calls (live) + Public Safety (data), 2026-11-29 |
| Events, festivals | 245 MB City feed | Events via pipeline |
| Ravines and trails | No advisory feed; OSM plus City park data | Later |
| Ski hills nearby | No open conditions feed found | Drop |
| Snow plows | Ontario 511 "Track My Plow" is in the keyed API; City PlowTO has no open feed that I found | Later with the 511 key |

## 4. Relay needs

| Change | Where | Load / cost |
|---|---|---|
| `/toronto/ferry.json`: the last 96 ticket buckets from CKAN | new `src/toronto.js` + one route line | 1 upstream call per 5 min per Cloudflare location while watched; about 2 KB |
| `/toronto/roads.json`: City road restrictions, trimmed to now and the next 24 h, polylines simplified | same file | 1 call per 5 min (2.9 MB upstream; parsing is tens of ms of CPU, fine on Workers Paid). Needs the `Mozilla/5.0 (compatible; openplaces)` UA |
| `/toronto/rinks.json` | same file | 1 call per 10 min in season, 18 KB |
| `/ieso/now.json` (demand + fuel mix), if not a pipeline | new `src/ieso.js` | 2 calls per 5 min while watched |
| AIS area `toronto` (harbour and the west end of Lake Ontario, about 43.55,-79.70 to 43.75,-79.10) | `ais.js` `AIS_AREAS` | aisstream allows **3 sockets per key**, and each area currently opens its own listen per location. Better: put the Toronto box into the **same subscription** (`BoundingBoxes` takes several boxes) and split the ships by box. Expected traffic is light (tens of vessels) |
| Live hub set `toronto` | `sets.js` | `{ transit: "ttc", air: [43.65, -79.38, 40], ais: "toronto", roads: <new toronto roads part> }`. The `roads` part is DriveBC-shaped, so a City roads source is needed. Hub cost: one Durable Object clock per part while watched; TTC vehicles every 20 s ≈ 180 fetches per watched hour, well inside the $5 limits |
| Air budget | `airzones.js` | No change needed to start. The city pool (200 a day, 60 s clock) is shared by six cities, which is about 3.3 watched hours a day in all. If Toronto gets a hub set that keeps aircraft on the map, give it its own pool, e.g. `cities:200` → `toronto:150, cities:150`, with pnw / phx trimmed to 350 each (stays inside 1,000) |
| Ontario 511 `/on511/{events,cameras}.json` | new `src/on511.js` | 10 calls / 60 s limit: events every 2 min and the camera list daily, so about 720 calls a day while watched. Only after the key exists |
| GO live `/rt/go/*` | `agencies.js` (keyed entry) | Only after the key exists; the 15 s ttl as for TTC |

## 5. Owner actions

1. **Ontario 511 key** (for 400-series events and MTO cameras): create an account at https://511on.ca/my511/register →
   log in → https://511on.ca/developers/help → "request an API key". Read `/developers/doc` and `/about/disclaimer` for
   display terms. Then, in `workers/bct-relay`: `npx.cmd wrangler secret put ONTARIO511_KEY`.
2. **Metrolinx key** (GO Transit and UP Express live): request API access on Metrolinx's Open Data page
   (metrolinx.com → About us → Open data; the key comes by email after approval) → `npx.cmd wrangler secret put METROLINX_KEY`.
   Read the Metrolinx Open Data licence for display and commercial terms.
3. ~~**Confirm terms by email**~~ (settled 2026-11-29 under the owner's licence rule: publish unlicensed and non-commercial sources; see §8): Toronto Police calls-for-service layer (is it covered by the Public Safety Data Portal
   licence?), IESO public reports, Bike Share Toronto GBFS (keyless and CORS-open, but no licence stated), and whether the
   "Retired" TTC GTFS-RT dataset page matters.
4. **Relay redeploy** after stage 2's relay work: `npx.cmd wrangler deploy` in `workers/bct-relay` (new Toronto routes, AIS box,
   hub set, any budget change).
5. Optional: rerun `python -m pipelines.toronto.build` weekly until ferry and roads are live (toronto.json is from Nov 24).

## 6. Build order (stage 2, real-time first)

1. **Vehicle Traffic: City road restrictions + 336 City cameras** (relay route, map signs, camera grid, rail rating, closure
   alerts). The biggest gap: Toronto shows PLANNED today.
2. **Subway Status + TTC alerts into Right Now** (data already live in the relay; S).
3. **Island Ferry live** (15-min counts through the relay; S).
4. **Lake Ontario & Flooding** (IWLS level + Don River gauges, browser-direct, CORS-open; alerts on thresholds).
5. **Ice Rinks** (live statuses, in season now).
6. **Public Safety**: build it against the live calls layer but ship it PLANNED until the licence is confirmed; MCI + CSI as DATA.
7. **Weather Patterns Ontario cards** (Winter Storms in place of the Pineapple Express; Unusual Weather adapted to the Great Lakes).
8. **Events** (pipeline, next 60 days) and **Electricity Grid** (IESO).
9. **Wildfire Smoke** for Ontario, **Sea Traffic** (after the relay AIS box), Gardiner & DVP corridor, 501 Queen spotlight.
10. Seasonal next: Beaches (June), Extreme Heat (June), High Park Sakura card (April). Later: GO live and Ontario 511 (keys),
    Biking network, Growth & Building, City Notices, 311, Golf.
11. Small fixes: a City of Toronto boundary (StatCan CSD 3520005) in `places/boundaries.json`; rename "TTC Subway Delays" →
    "Subway Delays"; drop the unused `transit` / `cams` mock fields on the place.

Fetched content contained no text addressed to an AI.

## 7. Stage 2 status (2026-11-27)

Build-order items 1 to 6 are built (files `site/places/civic-mod-toronto*.js`, `workers/bct-relay/src/toronto.js`,
`pipelines/toronto/live.py`):

| Page | State | Notes |
|---|---|---|
| Vehicle Traffic | LIVE after redeploy (snapshot Data until then) | road restriction lines and signs, 336 camera buttons and grid, Road Restrictions panel, Expressways list, Quiet to Heavy rail rating from planned closures, Right Now item per expressway direction with lanes closed |
| Subway Status (new leaf `subway`) | LIVE | lines 1, 2, 4, 5, 6 from TTC alerts; disrupted stretch drawn between named stations; elevators; Right Now items |
| Island Ferry | LIVE counts after redeploy | Ferry Now panel (today's boardings, latest 15 min and its lag, same time yesterday, 15-min bars); forecast unchanged |
| Lake & Rivers (new leaf `torlake`) | LIVE | IWLS direct, relay fallback; four ECCC gauges against their median yearly peak; Right Now on high marks |
| Ice Rinks (new leaf `rinks`) | LIVE after redeploy (snapshot Data until then) | 69 outdoor rinks and trails, notices; "no closure posted", never "open" |
| Public Safety (new leaf `torsafety`) | DATA | TPS Community Safety Indicators (OGL-Ontario), year to date vs last year, by neighbourhood; its right panel links to Police Calls with the live count |
| Police Calls (new leaf `torcalls`, 2026-11-29) | LIVE | TPS calls in progress (`C4S_Public_NoGO`, 79 open at 01:13 Toronto time on 2026-11-29): map coloured by call group, counts, commonest types, latest 10; cross streets as published, points rounded to ~100 m, no names; browser-direct every 5 min while open |

Not done yet: Sea Traffic for Lake Ontario (waits for the aisstream area from the Los Angeles work), the Crime Severity
Index (StatCan table), Bike Share live GBFS, the rest of the build order.

## 8. Licence rule of 2026-11-29

The owner's rule: no licence stated → publish (credit "no licence stated · non-commercial use"); non-commercial-only licences →
publish; keep out explicit prohibitions, anything needing an account or key, and personal names. Toronto under it:

| Item | Before | Now |
|---|---|---|
| TPS calls for service | PLANNED (layer states no licence) | **Published**, leaf `torcalls` (Police Calls, LIVE). The ArcGIS item turned out to carry the TPS's OGL-Ontario, so it is credited under that licence, not as unlicensed. The licence's own limits (no linking to identify people, no TPS marks) are kept |
| Bike Share Toronto GBFS | "terms unconfirmed" | Credited as listed on City of Toronto Open Data under OGL-Toronto (the feed has no `license_id`); the Bike Share leaf is tagged Live (live docks) |
| IESO public reports | "to read" | Terms read: a limited licence to use and reproduce with IESO's copyright notice. Usable; Electricity Grid for Ontario still to build (no CORS: relay or pipeline) |
| GO Transit static GTFS | "terms to read" | Metrolinx open data is under OGL-Ontario – Metrolinx (open-data page) and a GTFS Access and Use Agreement (use, reproduce, redistribute; revocable). Usable; GO timetables still to build |
| aisstream (Sea Traffic) | terms unclear | No longer a blocker by licence; still waits for the relay's Lake Ontario area (shared AIS work) |
| TPS news headlines | left out | Still out: missing-person releases carry names; would need a reliable no-names filter |
| Ontario 511, GO live (Metrolinx API) | need keys | Still out: accounts and keys are the owner's (§5) |
