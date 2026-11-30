# Metro Build Brief (Toronto, Vancouver, Phoenix, Los Angeles)

Read `docs/agent-brief-common.md` first (rules, look, testing, data rules), then this. Where they differ, this wins:
the repo **is** a git repo now (never commit or push; the lead does), the site is live at
https://markandrewjenkins.github.io/open-places/places/, and the owner's screen is 2560×1440.

## The goal

Greater Victoria (place ids `crd`, `langford` and the other CRD municipalities) is the reference build. Bring the
metro areas of **Toronto** (`toronto`), **Greater Vancouver** (`metrovan`), **Phoenix** (`phoenix`) and
**Los Angeles** (`la`) to the same depth, tailored to each place: drop what doesn't fit (no cherry blossom watch where
there are none worth watching, no whales in Phoenix) and add what the place is known for or worries about.

## What Greater Victoria has (the checklist)

Rail topics and their pages (`site/places/civic-modules.js` `TOPICS`, page stages in `civic-stage*.js`):

- **Right Now:** alerts at every scale (ECCC / NWS warnings, DriveBC closures, tsunami, quakes), pulsing when new,
  a dismissable popup for important ones, weather warnings page.
- **Weather:** Forecast (rain outlook line, radar, the rail icon that follows the weather), Air Quality (AQHI in
  Canada, AQI in the US), Unusual Weather, Weather Patterns (atmospheric rivers with the Pineapple Express band),
  Seasonal Outlook, El Niño / La Niña.
- **Getting Around:** live Transit (GTFS-Realtime through the relay: vehicles snap to their route, dull network
  until a route is picked, follow a bus), Vehicle Traffic (DriveBC events and cameras, a bus-speed congestion
  estimate, the rail's Quiet → Heavy rating), Biking, BC Ferries, Sea Traffic (AIS through the relay), Air Traffic
  (adsb.lol through the relay), a route spotlight (Route 95) and a corridor page (Malahat).
- **Hazards:** wildfire, flood, smoke and heat, Earthquakes, Tsunami.
- **Civic:** local notices, police news (no names in headlines), Growth & Building, Water Supply, Electricity Grid.
- **Nature:** Whale Watching, Cherry Blossom Watch, Fall Foliage Watch, Garry Oaks & Arbutus, Wildlife Sightings
  (iNaturalist, photo lightbox), Light Pollution.
- **Things to Do:** Events, Parks & Trails (advisories, filter to one trail), Surf, Golf (weather playability only,
  not course quality), Sunday Wanders.
- **Shell, already shared by every place:** the live map behind every page, follow gestures (double-click follows,
  right-click stops, auto-stop when leaving the covered area), 3D buildings, satellite imagery (USGS NAIP in the US),
  coverage outlines, rail badges.

## What the relay already gives each metro

- **Aircraft (adsb.lol, 1,000 calls/day key):** Vancouver sits in the `pnw` zone and Phoenix in the `phx` zone
  (always polled). Toronto and Los Angeles are in the city pool: polled only while someone has the page open.
  Changing budgets or zones is a relay change (owner redeploys). Don't add calls without saying what they cost.
- **Ships (aisstream.io, one websocket per area):** only the `salish` area (covers Vancouver). Toronto (Lake Ontario
  and the harbour) and Los Angeles (the ports of LA and Long Beach) would each need a new area in
  `workers/bct-relay/src/ais.js`: say what it would cost in load.
- **Live hub sets (`workers/bct-relay/src/sets.js`):** only Greater Victoria. Transit vehicles for other agencies come
  from `rt.js` / `agencies.js` where an open feed exists.
- **Keys:** TransLink, LA Metro and others need API keys. Never register one. Build so it lights up once the owner
  adds a Worker secret, and list the exact steps.

## Rules learned this session (keep them)

- Real-time first, the map central; one-screen layout; headings are short Title Case labels.
- Open data only, credited by name with licence; no logos; no names in police headlines.
- Be polite: fetch on demand, cache, no tight polling; every adsb.lol call counts.
- Don't publish data whose licence forbids it. No licence stated, or non-commercial only, is fine for this personal, non-commercial project (rule of 2026-11-29; e.g. the City of Langford's tracker and aerial photos are now published, credited "no licence stated · non-commercial use").
- Status tags must be honest (LIVE / DATA / ESTIMATE / PLANNED with the reason).
- Headless browsers only; never the shared in-app browser pane.

## Stage 2: the build (four agents at once)

Each metro agent builds from its own plan (`docs/metro-<metro>.md`), in its build order, real-time first, and stops
after its **first six items** done properly (verified with headless screenshots at 2560×1440, light and dark), then
reports. Put new code in new files of your own (`site/places/civic-mod-<metro>-*.js`, `workers/bct-relay/src/<x>.js`);
shared files get small, targeted edits only, re-read right before each edit (others are editing them too).

The dev server runs at http://localhost:5173 (the lead keeps it up; don't start another). Test URL:
`http://localhost:5173/places/?p=<place id>#<topic>/<leaf>`.

**Shared fixes, one owner each** (others don't touch these; wait for them or work around):
- **Phoenix agent:** the transit map leaking Greater Victoria's network, BC Transit panel, alerts and footer onto other
  places (`civic-transit-stage.js`, `tlayers.js`): fix it generally, for every place. Also the "AirNow needs a key"
  note (AirNow file products are keyless) for every US place, `#nature/blossom` throwing where it doesn't apply,
  `golf/geo_undefined.json`, and the hidden Tsunamis page naming "the Arizona coast".
- **Los Angeles agent:** ships for new areas. Extend the relay's existing aisstream connection to several bounding boxes
  (one socket, not a second one: aisstream allows 3 per key and a second Durable Object nearly doubles its cost), and
  add the Ports of LA / Long Beach box **and** a Lake Ontario / Toronto harbour box for the Toronto agent.
- **Vancouver agent:** the Victoria-only "Bus speeds" layer showing on other places' Vehicle Traffic pages.
- **Weather Patterns per region:** each agent adds its own region's card in its own file (Ontario winter storms and
  lake-effect snow; Arizona monsoon; California Santa Ana winds) and registers it with a small edit; the Atmospheric
  River / Pineapple Express card stays for the Pacific Northwest only.
- **Hub sets** (`workers/bct-relay/src/sets.js`): each agent adds its own place's set entry only.

**Decisions already made (defaults until the owner says otherwise):**
- Keys the owner hasn't registered (TransLink, Swiftly for LA Metro, Ontario 511, Metrolinx, AZ511, Valley Metro):
  build so the feature lights up when the Worker secret exists; until then show an honest "needs key" state, never a
  fake one. Read secrets only from `env`; never write a key anywhere.
- TransLink's 1,000 requests/day cap: a daily budget in the relay like the aircraft ledger, polling only while watched.
- Los Angeles aircraft stay in the city pool for now.
- **Licence rule (owner, 2026-11-29; replaces the earlier "no licence stays PLANNED" rule):** Open Places is
  non-commercial. Sources with **no stated licence** (only a disclaimer, or nothing) are published, credited by name with
  "no licence stated · non-commercial use". Sources licensed **for non-commercial use only** (CC BY-NC, NC variants of
  ODbL, "non-commercial reproduction") are published too, credited with that licence. Still kept out, and listed for the
  owner: explicit prohibitions ("internal use only", "no redistribution", scraping forbidden), anything that needs an
  account or key, and personal names. "© all rights reserved" sites: headlines and links only.
- Link-only sources stay link-only (Avalanche Canada, SRP reservoir report, MLB schedules, Heal the Bay; City of
  Vancouver camera pictures are shown since 2026-11-29 under the vancouver.ca non-commercial terms). Strip personal names from permit and police data.
