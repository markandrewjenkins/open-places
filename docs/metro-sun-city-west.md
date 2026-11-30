# Phoenix Municipalities (Sun City West First)

Status (2026-11-28): all of Maricopa County's 24 incorporated cities and towns, plus the main census-designated places
(Sun City West, Sun City, Anthem, New River, Sun Lakes, Citrus Park, Rio Verde), sit under the `phoenix` region. That
is 31 municipalities. Sun City West has its own tailored pages. Every other place gets three generic local pages:
Community Profile, Public Safety, and Heat & Health. Tempe, Mesa and Phoenix also get a Police Calls page from their
licensed calls-for-service feeds.

Test: `http://localhost:5173/places/?p=sun-city-west#civic/scwprofile`, `?p=surprise#civic/nwprofile`,
`?p=tempe#civic/nwcalls`.

## Shell: municipalities under any region

- `civic-data.js`: `MUNI_FILE` maps a region to its municipality outline file (`crd` → `langford/crd_csd.json`,
  `phoenix` → `phoenix/places.json`). `REGION_FILE` gives a region its own outline (`phoenix` → `phoenix/region.json`).
  `boundaryOf` and `hasBoundary` read both. Greater Victoria is unchanged.
- The Phoenix region's outline is the union of the two 2020 Census urban areas: Phoenix–Mesa–Scottsdale (69184) and
  Phoenix West–Goodyear–Avondale (69192), 4,396,259 people. The metro's CBSA would add all of Pinal County's desert.
- The city of Phoenix is the place `phoenix-city`, named "City of Phoenix" ("Phoenix (city)" in the breadcrumb), so it
  doesn't clash with the region.
- World map pins (`civic.js`, `civic-mod-scw.css`): every region's municipalities get pins.
  - `DENSE = {phoenix}`: these towns show from zoom 8.8 as small dots. Their names appear only on hover or keyboard focus,
    because the basemap already names each town (one name per town).
  - At zoom 9 the 31 dots are a light scatter across the metro, not a carpet.
  - Greater Victoria's pins still show from zoom 7.5 with their labels, as before.
- The place menu ("Inside Phoenix") lists all 31. Each place's census outline is dashed on its pages.

## Sun City West's own pages (`civic-mod-scw.js`)

| Page | Status | Sources | What it shows (2026-11-28) |
|---|---|---|---|
| Community Profile (Civic) | DATA | ACS 2024 5-year via Census Reporter; 2000–2020 censuses (TIGERweb); Recreation Centers news; Maricopa County news (relay); County permits | 27,425 people (± 1,180), median age 74.8, 85% aged 65+, 13.8% aged 85+; 16,333 households, 88% owner-occupied; 14.6% of homes empty on survey day (seasonal); $63,700 median income, $377,800 median home value; 19.8% veterans. Census counts 26,344 → 24,535 → 25,806. Also a comparison with neighbours, and who serves the place. Local News panel (2026-11-29): the 4 newest Recreation Centers posts, the 3 newest County headlines (headlines, dates and links only; live once the relay is redeployed), and 1,660 County building permits issued in ZIP 85375 in the past 12 months (fences 270, solar 266, additions 242) |
| Public Safety (Civic) | DATA | FBI Crime Data Explorer (MCSO, ORI AZ0070000); OSM | MCSO agency-wide: 1,204 violent offences Oct 2024–Sep 2025 and 3,301 property offences, covering about 342,500 people. Latest month Sep 2025: MCSO has reported nothing newer to the FBI |
| Heat & Health (Hazards) | LIVE | NWS HeatRisk, ACIS (Luke AFB), AirNow, Open-Meteo, OSM | HeatRisk for 7 days at the place. Luke AFB 2026: 39 days at or above 110 °F (29 in 2025) and 124 at or above 100 °F; hottest 116 °F on Jul 25. Also AirNow stations, hospitals and urgent care, and cooling and hydration sites (MAG Heat Relief Network; ADHS state map outside Maricopa County): 9 within 15 km on 2026-11-29, all closed for the season (the network ran May 1 – Oct 31, 2026). Alerts at HeatRisk 3 or more, today or tomorrow |
| Local Recreation (Things to Do) | LIVE | OSM; Open-Meteo; Recreation Centers events calendar | 30 pickleball courts mapped in Sun City West (Palm Ridge 18, RH Johnson 12), 63 within 5 km. Also a play-weather verdict, Surprise Stadium (Cactus League, MLB link only), and Upcoming Events from the Recreation Centers' calendar (17 in the next 7 days on 2026-11-29; titles, times, venues and links; organisers never shown; cancelled events dropped) |
| Golfing (region page, local focus) | LIVE | OSM (198 courses county-wide); Open-Meteo; NWS alerts | 15 courses within 6 km. Desert heat and dust count against play, and summer counts as the quiet season |
| Vehicle Traffic (region page) | LIVE after the relay redeploy | ADOT WZDx work zones (relay `/az/wzdx.json`, keyless); AZ511 events and cameras (need the AZ511 key) | Work zones within 40 km, lane closures first (928 on 2026-11-29: 1 with all lanes closed, 35 with some lanes closed), mapped; Transit & Rides: no fixed route enters Sun City West. Nearest are the Surprise park-and-ride (Route 571 express) and Route 106 |
| Unusual Weather (region page, Arizona) | LIVE / DATA | NWS; USGS; Flood Control District of Maricopa County ALERT gauges | Adds County rain (378 gauges: none in 24 h, 1 in 7 days on 2026-11-29), rain this year at the nearest gauge (Sun City West 6.06 in) and County washes (7 of 141 stream gauges flowing, top 17 ft³/s), both mapped |

## Every other municipality (`civic-mod-scw-nw.js`, generic)

| Page | Status | What it shows |
|---|---|---|
| Community Profile | DATA | ACS facts; census counts 2000–2020 and growth (Queen Creek +126%, Buckeye +80%, Goodyear +46%, Gilbert +29% from 2010 to 2020); bars comparing the place with its seven nearest neighbours, the County and Arizona; who governs it, its police agency, nearest library |
| Public Safety | DATA | The FBI reporting agency's monthly offences, 12-month totals and the trend against Arizona. Cities with their own department use its figures (Phoenix 11,502 violent offences in the 12 months to Oct 2026; Mesa 2,257; Tempe 770; Scottsdale 421; Gilbert 340; Chandler 334). Places that contract with the Sheriff use MCSO's agency-wide figures, labelled as such: Sun City, Youngtown, Fountain Hills, Guadalupe, Cave Creek, Carefree and the CDPs. No Gila Bend agency appears in the FBI's Crime Data Explorer, so the page says so and shows no figures (only police stations within 25 km are listed) |
| Heat & Health | LIVE | NWS HeatRisk at the place; 100 / 110 °F days at the nearest ACIS airport station (Luke AFB, Sky Harbor, Scottsdale, Falcon Field, Deer Valley or Gateway; far towns show the distance); AirNow; hospitals and urgent care; cooling and hydration sites within 15 km (MAG Heat Relief Network, ADHS outside the County), open or closed for the season (Surprise: 11 on 2026-11-29, all closed) |
| Police Calls (Tempe, Mesa, Phoenix, Glendale, Scottsdale, Chandler) | LIVE (Tempe); DATA (the rest) | Calls for service in the newest 24 hours, the commonest call types and the latest calls. Tempe, Mesa and Chandler are mapped, with points rounded to ~100 m (Glendale's and Scottsdale's layers have no coordinates, so they are lists). Tempe updates through the day (re-fetched every 15 minutes while open). Mesa's file is published once a day, so it is shown as data (re-fetched hourly at most). Phoenix's file has no coordinates and runs about 8 days behind, so it shows the newest published day as a list. Glendale's layer runs about 4 days behind; Scottsdale's is published weekly, about 14 days behind, and gives "street between X and Y"; Chandler comes from a pipeline file (the department publishes one 245 MB CSV daily). Addresses are the cities' own 100-block masks (Glendale's house numbers are rounded down to the hundred block, Chandler's GPS-position addresses are withheld); no names. On 2026-11-28: Tempe had 345 calls in the 24 hours to 1:06 am; Mesa 204 in the 24 hours to Nov 27, 2:28 am; Phoenix had 1,982 calls on Nov 20. On 2026-11-29: Glendale 380 in the 24 hours to Nov 24, 1:52 pm; Scottsdale 620 on Nov 15; Chandler 430 in the 24 hours to Nov 27, 9:26 pm |

Golfing focuses on the courses within 6 km of each place. The Phoenix region pages apply everywhere. Sun City Grand is
not a Census place (it lies inside Surprise).

## Sources and licences

| Source | Licence / terms | Used |
|---|---|---|
| U.S. Census Bureau ACS (Census Reporter API, keyless) and TIGERweb | Public domain | DATA |
| FBI Crime Data Explorer (cde.ucr.cjis.gov keyless JSON) | Public domain (federal work) | DATA |
| NWS HeatRisk, NWS alerts, NOAA RCC ACIS | Public domain | LIVE |
| EPA AirNow files | Public domain, preliminary | LIVE (the relay's /airnow route isn't deployed; the direct files work) |
| Open-Meteo | CC BY 4.0 | LIVE |
| OpenStreetMap | ODbL | DATA |
| Valley Metro GTFS (City of Phoenix portal) | ODC-BY | DATA |
| Tempe Calls for Service (data.tempe.gov, ArcGIS, keyless, CORS-open) | CC BY 4.0 | LIVE |
| Mesa Police Dispatch Events (data.mesaaz.gov `izhu-764k`, Socrata) | City of Mesa open-data terms: open licence, credit the City (with an indemnity clause) | DATA (daily file) |
| Phoenix Calls for Service (phoenixopendata.com, CKAN) | ODC-BY | DATA (about 8 days behind) |
| AZ511 (ADOT) events and cameras | Key needed (free developer key); relay route waiting for the owner's redeploy | Relay update |
| ADOT WZDx work zones (az511.com/api/wzdx, keyless) | No licence stated · non-commercial use | LIVE after the relay redeploy (`/az/wzdx.json`) |
| Maricopa County News Flash (RSS) | © all rights reserved | Headlines, dates and links only, through the relay (`/az/news.json`) |
| Recreation Centers of Sun City West news and events (WordPress and The Events Calendar APIs, keyless) | No licence stated · non-commercial use | LIVE (no organiser names) |
| Maricopa County building permits (ArcGIS, keyless) | Download "for commercial intent or resale" prohibited; Open Places is non-commercial | DATA (counts by kind of work only) |
| MAG Heat Relief Network; ADHS cooling map (ArcGIS, keyless) | Disclaimer only (no licence stated · non-commercial use) | LIVE (names, kind, season and distance; no phone numbers) |
| Flood Control District of Maricopa County ALERT rain and stream gauges (ArcGIS, keyless) | No licence stated · non-commercial use; provisional | LIVE (Unusual Weather, Arizona) |
| Glendale Police Calls for Service (ArcGIS, keyless) | No licence stated · non-commercial use | DATA (about 4 days behind) |
| Scottsdale Police Calls for Service (ArcGIS, keyless) | City of Scottsdale Open Database License (non-commercial use) | DATA (weekly, about 14 days behind) |
| Chandler Police Calls for Service (data.chandlerpd.com CSV) | No licence stated (footer copyright only) · non-commercial use | DATA (pipeline file) |
| MCSO calls and incident maps | Not published openly | Not shown |
| Buckeye open data | "no license to distribute or reproduce" | Not used |
| Surprise road closures | Its layer is a test layer with nothing current | Not used |
| Peoria | No open-data portal (Accela back ends; the server answered 522) | Not used |
| El Mirage, Youngtown, Goodyear portals | No usable live layers found for these pages | Not used |
| MLB (Surprise Stadium schedules) | "Only individual, non-commercial, non-bulk use" | Link only |
| SRP outages and water | Terms forbid reproduction | Not used |
| Valley Metro developer terms | Page answered 403 to an automated reader; not read | Report only (GTFS stays on the City of Phoenix's ODC-BY copy) |
| Gilbert permits (data.gilbertaz.gov) | CC BY 4.0, live, no name fields | Candidate (not built yet) |
| Phoenix fire calls, traffic restrictions, pickleball and splash pads | CC BY | Candidates (not built yet) |
| Tempe offences, permits, park amenities | CC BY 4.0 | Candidates (not built yet) |
| Mesa offences, fire/EMS dispatch, permits (names must be dropped) | Mesa open-data terms | Candidates (not built yet) |
| Avondale, Queen Creek, Fountain Hills, Paradise Valley | No portal, or a disclaimer only | — |

"Copyright Esri, Apache License 2.0" on ArcGIS items is the licence of Esri's solution template, not the data's; it is
treated as no licence. No fetched page addressed the agent as an AI.

## Owner decisions

1. **Mesa's terms** grant an open licence with credit, plus an indemnity clause. Mesa Police Calls is built on them;
   remove it if the indemnity is unacceptable.
2. **Licence rule of 2026-11-29** (no licence stated, or non-commercial only: publish, credited as such) is applied:
   Glendale, Scottsdale and Chandler police calls; MAG and ADHS cooling sites; FCDMC gauges; ADOT WZDx; Recreation
   Centers news and events; County headlines (links only) and permit counts.
3. **Relay redeploy** turns on `/az/wzdx.json` (work zones) and `/az/news.json` (County headlines). Load: one upstream
   WZDx fetch per 5 minutes per Cloudflare location while pages ask (a ~375 KB box answer, cached 5 minutes), and one
   County RSS fetch per 30 minutes per location.
4. **Chandler's calls** come from a 245 MB daily CSV. `python -m pipelines.phoenix.calls` is not in the daily refresh
   job; add it there if the owner wants Chandler kept current (about 70 s and 245 MB per run).
5. **County headlines** can name elected officials and other public figures (for example a supervisor or the County
   Attorney). They are not police data, so they are shown as published.
6. **Candidates** ready to build next, if wanted: Gilbert permits; Phoenix fire calls and traffic restrictions; Tempe
   and Mesa offences and permits.
7. **Keys** (none created or written): AZ511 developer key (`npx.cmd wrangler secret put AZ511_KEY`) for incidents and
   cameras; Valley Metro key (`npx.cmd wrangler secret put VALLEYMETRO_KEY`) for live buses; an optional Census API key.
6. **Load:**
   - Police Calls: one request per city per 15 minutes, only while the page is open, fetching two days of rows and only
     the fields shown.
   - Phoenix golf: polls Open-Meteo every 30 minutes while its page is open, for its weather cells (51 cells for 186
     courses before; a few more now that Wickenburg's and Gila Bend's courses are in, 198 courses).

## Pipelines

- `python -m pipelines.phoenix.boundaries` → `phoenix/places.json` (31 outlines, 155 KB) and `phoenix/region.json`.
- `python -m pipelines.phoenix.scw [census|safety|osm|transit|golf|all]` → `phoenix/scw.json`,
  `phoenix/golf_courses.json`, `phoenix/golf_geo.json` (all of Maricopa County's courses).
- `python -m pipelines.phoenix.nw [census|safety|osm|all]` → `phoenix/munis.json` (every other place: census,
  FBI agencies, OSM stations, hospitals, urgent care, libraries).
- `python -m pipelines.phoenix.calls [csv]` → `phoenix/calls_chandler.json` (Chandler PD's newest 48 hours of calls;
  place names dropped, points rounded to 3 decimals, GPS-position addresses withheld). Streams a 245 MB CSV: at most
  once a day.

The FBI series list the months where either violent or property offences were reported, so a small town's real zero
months stay in. The current, partial month is left out. Run the pipelines by hand every few months.

## Fixed in passing

- The shared AirNow map layer (`civic-mod-airnow.js`, `AN_PTS`) labelled UTC times as local. It now shows the hour in
  the place's time zone, for every US place (`anLocalTime`).
- Golf crowding now uses the place's holidays: US federal for US places, Ontario's for Ontario, BC's for BC. The quiet
  season is summer in the desert and winter elsewhere.

## Known gaps

- Basemap tiles in Arizona log a harmless MapLibre "Expected value to be of type number, but found null" warning. It
  comes from the tiles, not from these pages' layers.
- Phoenix's calls file runs about a week behind; the page says so.
