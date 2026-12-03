# Open Places Design System

The Open Places console (`site/places/`) as it is meant to look. It is one screen at 2560 × 1440 (and 1920 × 1080). A live map fills the main area, glass panels float over it, a left rail lists the topics and one leaf bar shows each topic's pages. See `docs/console.md` for the shell and `docs/places-structure.md` for the pages.

The look is the owner's, kept restrained. It uses one type family with tabular figures, UPPERCASE letter-spaced labels, tinted header bands on panels, a 3 px topic-coloured rule on the lead figure, hairline borders, a one-shot sweep on the header and a live strip saying when the data was last updated. It avoids textures, ornaments, novelty chrome, permanent glow and generic white cards with soft 14 px corners. The skins' gradients and glow stay; this system does not strip them.

Every value below is a token. Rules in `civic.css`, `civic-*.css` and inline styles in `civic-*.js` use the tokens, never raw values. The **Off-System Values** section at the end lists what still breaks this.

---

## Designs (Skins) and Themes

| Design | Selector | Light | Dark |
|---|---|---|---|
| Blue ("Harbour", the default) | no `data-skin` | cool white, survey-red accent | bathymetric navy, amber accent |
| Grey | `data-skin="grey"` | "Fog" | "Graphite" |

- Dark follows `prefers-color-scheme` unless the theme button sets `data-theme="light"` or `"dark"`. Every token set is written three times: light `:root`, `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` and `:root[data-theme="dark"]`.
- Grey changes only the neutrals: page, surfaces, ink, rules, top bar, the "now" band, map and glass. Topic colours, accents, status colours, radii and type stay Blue's.
- The tokens live in `site/src/shared/places-tokens.css`. The standalone dashboards share that file, so console-only tokens (the radius scale, shadows, type scale) live at the top of `civic.css`. Changing `--radius` or `--pill` in `places-tokens.css` would restyle the dashboards too.
- The dashboards' own themed skins (`data-skin="alt"`: QQQ vaporwave, VIX Deus Ex and others) are outside the console. They keep their own tokens.

## Colour

### Neutrals (the grey family)

From back to front: `--page` → `--surface-2` → `--surface` → `--glass` (surface at 0.92 alpha) and `--glass-hi` (the 1 px inner highlight).

| Token | Use |
|---|---|
| `--ink` | headings, values, selected text |
| `--ink-2` | body and secondary text |
| `--muted` | labels, metadata, inactive icons; still at least 4.5 : 1 on `--surface` |
| `--axis` | chart axes, input outlines on hover |
| `--grid` | gridlines, row rules inside panels |
| `--border` | panel and control outlines (an alpha colour, so it works on glass) |
| `--now-bg`, `--now-bg-2`, `--now-ink`, `--now-hi`, `--now-strong` | the dark alert band in both themes |
| `--map-land`, `--map-water` | the basemap |

Mix neutrals only with `color-mix(in oklab, …)` from these tokens. No new hex greys: one-off greys such as `#8a94a7`, `#9aa1ab` and `#56627a` map to `--muted` or `--axis`.

### Accents and Series

- `--accent` is survey red by day and amber by night: links, focus rings, the current place. `--accent-2` is the second accent.
- `--s1`, `--s2` and `--s3` are chart series. Inside a tile or topic, `--s1` is the topic colour.
- Each topic has a colour, `--m-<module id>`. A module sets it as `--tc` on its view, tile and pane, and as `--lc` on chips and leaf tabs. Topic colours mark identity, never status.

### Status Colours

| Token | Light | Dark | Meaning |
|---|---|---|---|
| `--live` | `#1a7d44` | `#4fd08a` | live and fresh, all clear, good |
| `--warn` | `#a06c00` | `#f0b13f` | delayed or stale, notice, moderate |
| `--bad` | `#b8432b` | `#ff7d63` | feed down, warning, closed, severe |
| `--mockc` | `#865c00` | `#f0b13f` | mock data (never shown as live) |

- `--good` is an alias of `--live`. Some modules use it, and it is defined once in `civic.css`.
- In each theme these three colours have about the same lightness. To someone with deuteranopia or protanopia, `--live` and `--warn` (and often `--bad`) look alike, so they always come with a second cue (see **Never Colour Alone**).

### Category Palettes on the Map

A palette of four or more categories on the map must pass a colour-vision check. Every pair must stay apart under simulated deuteranopia and protanopia: Machado 2009, severity 1.0, ΔE2000 ≥ 12 in both themes. Any pair that cannot pass gets a shape, dash or size difference instead. Map marks also need 3 : 1 contrast against `--map-land`.

## Radius

One scale, as tokens on `:root` in `civic.css`:

| Token | Value | Use |
|---|---|---|
| `--r-xs` | 2 px | tiny square marks only (swatches, square status dots, chart bars). The square-versus-round shape is meaningful there. |
| `--r-sm` | 4 px | inner pieces: row highlights, small counters, map controls, inputs inside panels, code-like chips |
| `--r-md` | 8 px | panels, cards, tiles, popovers, menus, popups, buttons, leaf tabs, crumbs, the search box |
| `--r-pill` | 999 px | tags, count badges, layer chips, the rating pill, inset links, the follow pill |
| `50%` | | round dots and round icon buttons |

- Header bands inside a panel use `calc(var(--r-md) - 1px)` on their top corners.
- Nothing else is allowed. 3, 5, 6, 7, 9, 10, 12 and 16 px are retired.

## Elevation (Shadows)

| Token | Value | Use |
|---|---|---|
| `--shadow` | (existing, per theme) | cards and tiles at rest |
| `--shadow-float` | `0 6px 20px -10px rgb(0 20 40 / 0.38)` | anything floating over the map: panels, chips bar, KPI strip, prompts, the follow pill |
| `--shadow-pop` | `0 12px 32px rgb(0 0 0 / 0.24)` | menus, popovers, map popups, the sources panel, rail tooltips |
| `--shadow-modal` | `0 16px 44px rgb(0 0 0 / 0.34)` | the important-alert popup |
| `--ring-hi` | `inset 0 1px 0 var(--glass-hi)` | the glass highlight edge, combined with any of the above |

- Status edges are inset rules, never drop shadows: `inset 3px 0 0 var(--bad)` for a severity edge and `inset 2px 0 0 var(--tc)` for a topic edge.
- A selected tile or chip gets a 1 px ring: `0 0 0 1px color-mix(in oklab, var(--tc) 55%, transparent)`.

## Glass (`backdrop-filter`)

- Blur is used only on a panel that floats over the moving map and is translucent enough to need it (alpha below 0.92):
  - `.civ-fp` panels
  - the layer chips bar
  - the KPI strip
  - the staged leaf bar
  - the place-switch prompt
  - the follow pill
  - the overview section labels
  - the world-map panel and tools
- Blur is always `blur(12px) saturate(1.2)`, set once as `--glass-blur`.
- Cards inside a panel, tiles (already `--glass` at 0.92), tooltips over other panels, and anything on phone widths (where nothing floats over the map) get no blur.
- Since 2026-11-29 every remaining blur reads `var(--glass-blur)`. The blur is gone from `.cx-app .card`, `.cx-tile` and the ferry and trail map cards.

## Type

- Inter throughout (`--font`, `--display`, `--fig`), with tabular figures on every number (`font-variant-numeric: tabular-nums`).
- Labels are UPPERCASE with letter spacing.
- There are two floors:
  - **Read text: at least 12 px.** This covers sentences, values, list rows, metadata, footers and axis labels people read.
  - **Tags: at least 11 px.** This covers UPPERCASE letter-spaced labels and status tags (a tag is one to three words).

| Token | Size / weight | Use |
|---|---|---|
| `--t-tag` | 11 px / 600, +0.08–0.14em, UPPERCASE | status tags, eyebrows, panel kickers, tile labels under figures, chart ticks |
| `--t-xs` | 12 px / 500 | metadata, footers, notes, rail badges, chip labels |
| `--t-sm` | 13 px | rows, popup body, chips, leaf tabs, crumbs |
| `--t-md` | 14 px (`--fs`) | body, alert titles, brief lines |
| `--t-lg` | 16 px / 650 | popup and drawer titles, the clear state |
| `--t-h1` | 23 px / 600 | page h1 (19 px in the overview title chip) |
| `--t-fig-s` | 14 px / 600 `--fig` | secondary tile figures |
| `--t-fig` | 21 px / 600 `--fig` | lead tile figure (26 px in hero tiles, 18 px in the KPI strip) |

- Panel and card titles are 11 px / 700 UPPERCASE in a tinted band (`.civ-fp-h`, `.cx-card-title`).
- Headings are short Title Case factual labels ("Live Bus Map"): never sentences, questions or puns. They use `text-wrap: balance`. Notes and body paragraphs use `text-wrap: pretty`.
- Since 2026-11-29 the floors hold in every `site/places` stylesheet:
  - 209 sizes were raised, either to 11 px (UPPERCASE or letter-spaced rules, and SVG chart text) or to 12 px (everything else).
  - Map symbol text drawn by MapLibre is outside this rule.
- Half-pixel sizes (9.5, 10.5, 11.5, 12.5, 13.5) are retired in new code. Existing 12.5 and 13.5 px may stay until a panel is reworked, because both sit above the floor.

## Icons

- `site/places/civic-icons.js` is the only icon set. Its icons are inline SVG line icons in the Lucide style: 24-unit grid, 1.75 stroke, round caps and joins, `stroke = currentColor`.
- Call `icon(name, { size })`. Sizes are 13, 14, 15 and 17 px (17 in the rail).
- No icon fonts, no downloaded sets and no agency or brand marks.
- An icon takes the colour of its text, which is the topic colour where `--tc` is set.

## Controls

| Control | Recipe |
|---|---|
| **Button** (`.civ-btn`) | 30 px high, `--r-md`, 13 px / 600. Solid: `--ink` on `--page`. Ghost: transparent with a `--border` outline. |
| **Quiet button** (`.civ-fd-all`, `.civ-alpop-ok`, `.civ-swp-go`) | `--r-pill`, 12 px / 600, a `--border` outline or a 6–14 % `--ink` / `--accent` tint. Hover deepens the tint. |
| **Icon button** | 30 px round (50 %), transparent; hover shows `--surface-2`. |
| **Leaf tab** (`.civ-leaf`) | 32 px, `--r-md`, a 42 % topic-tinted outline on `--surface`. Selected: filled `--sel` with `--on-leaf` text and a notch joining it to the content. |
| **Layer chip** (`.civ-chip`) | 24 px, `--r-pill`, 13 px. `aria-pressed="true"` gives a 12 % `--lc` tint, a 45 % `--lc` outline and an icon in `--lc`. |
| **Focus** | `outline: 2px solid var(--accent)` (on a leaf tab, its own colour) with a 2 px offset. Every control has one. |

## Tags and Status

### Tag Recipe

One recipe, `.civ-tag`:

- `font: 600 var(--t-tag)/1 var(--fig)`, letter spacing 0.08em, UPPERCASE
- padding `3px 6px`, `--r-pill`
- a 1 px `currentColor` outline (or a solid tint for MOCK and PLANNED)

The tile chip (`.cx-tile-live`), the source state (`.civ-src-st`), the "New" mark (`.civ-al-new em`, `.civ-ac-new`) and the bell (`.civ-al-bell`) follow it.

### Status Tags

Every tile carries one, and the leaf-tab dot (`.civ-ldot`) repeats it as a shape:

| Tag | Colour | Dot shape | Meaning |
|---|---|---|---|
| `LIVE` | `--live` | filled circle (pulses briefly when new data lands) | fetched from a live feed within its normal interval |
| `DATA` | `--ink-2` | ring (hollow square on tiles) | published JSON from the pipelines |
| `ESTIMATE` | `--warn` text, outline | half-filled circle | modelled or derived (bus speeds, foliage colour) |
| `PLANNED` | `--muted`, tinted chip | dashed ring | not built yet; the reason is in `long` |
| `MOCK` | `--mockc`, tinted chip | filled square | illustrative data, never shown as live |
| `DELAYED` (stale) | `--warn` | amber ring with a filled half | a live feed past its interval; the last data is still shown |
| `FEED DOWN` (down) | `--bad` | red diamond | a live feed that has never answered, or has stopped |

### Severity

Alerts carry severity as both shape and colour (`.civ-sev`, `.civ-fd-ic`):

| Severity | Shape | Colour |
|---|---|---|
| 3 (warning) | triangle | `--bad` |
| 2 (notice) | diamond | `--warn` |
| 1 | ring | `--muted` |
| 0 | small dot | `--live` |

## Never Colour Alone

Every colour-coded value also carries text, a sign, an arrow or a shape:

- **Ratings** (Quiet → Heavy): the word, plus a five-step bar glyph.
- **Changes:** a sign and an arrow ("▲ +9 %", "▼ −14 %"), with the colour only reinforcing them.
- **AQI / AQHI:** the number on the map and the category word wherever a category colour is shown (legend, chip, meter).
- **Map categories:** a legend that uses the same mark the map draws (shape, dash or icon). Lines that differ by status (bus speeds, trail difficulty) also differ by dash or width.
- **Feed state:** the tag text, and the dot shape in the table above.

### Map Marks in Use

| Map | Cue besides colour |
|---|---|
| Bus speeds (`civic-mod-traffic.js`) | free thin and solid, slow dashed (`gap: 1`), congested thick; the legend draws the same lines |
| Trail difficulty (`civic-mod-trails.js`) | easy solid, moderate dashed, difficult dotted; the difficulty pill shows the line |
| Trail advisories | closure ringed dark, wildlife a hollow ring, fire and trail filled, other small |
| Police calls (Toronto, Arizona) | traffic a hollow ring, other calls smaller, violence and property filled (far apart in hue) |
| Beach water (LA) | advisory a hollow ring, closed ringed dark, no result small |
| AQI / AQHI stations | the number on the map; moderate a hollow ring, unhealthy ringed dark; the legend lists the three bands |
| Wildfires | out of control solid, being held solid with a cut "held line", under control hollow, out faded |
| Road signs | the sign's shape is the kind; severity also by size (major larger, minor smaller) |
| Severity dots, alert feed | triangle, diamond, ring, dot |
| Golf hours, HeatRisk, bike gusts | fair half-filled and poor hatched; the HeatRisk level number; ↑ and ↑↑ on gusts |
| Ship arrows (`layers` fallback map) | the kind's letter beside each arrow (P passenger, C cargo, T tanker, Tg tug, F fishing, Y pleasure craft); the Ships Nearby counts and rows draw the same lettered swatch (`.civ-kd-tag`) |
| Fire-danger shading (CWFIS) | the source's own colours, so a click on open map names the class in words ("High (3 of 5)") from CWFIS GetFeatureInfo |
| Hourly AQI / AQHI columns | each band's lower edge is a dashed, labelled line ("moderate ↑"), so a column's band reads from its height (`timeCols` `bands`) |

The stage's generic layers take these as feature properties:

- circles: `hollow: 1` (a ring in the feature's colour), `sc` and `sw` (its own outline colour and width), `r` (radius)
- lines: `gap: 1` (dashed), `w` (width)
- arrows: `tag` (a short letter drawn beside the arrow)

Park classes are checked with the simulation script described under Category Palettes. Every pair is at ΔE2000 ≥ 12 under deuteranopia and protanopia:

| Class | Light | Dark |
|---|---|---|
| national | `#8e2f6c` | `#e8a0d0` |
| provincial | `#2f7d5b` | `#6cc79d` |
| regional | `#3d8fbd` | `#2b78a8` |
| municipal | `#9a7418` | `#dcb85a` |

The status trio (`--live`, `--warn`, `--bad`) cannot pass that check without changing the skins, so wherever it encodes something it always carries one of the cues above.

## Shareable Views

The address is the view. The place is `?p=` and the page is `#topic/leaf/item`. `civic-viewstate.js` adds what a viewer chose on the page:

| Key | Holds | Set by |
|---|---|---|
| `f` | the followed vehicle (`ship:316001234`, `air:c07a1b`, `ferry:…`, `bus:v:victoria:9542`) | `civic-follow.js` startFollow / stopFollow |
| `rt` | the chosen transit route (`r:victoria:95`) | `civic-transit-stage.js` pick |
| `pk` | park classes hidden on Parks & Trails (`municipal,regional`) | `civic-mod-trails.js` key panel |
| `L` | layer chips that differ from the page's defaults (`+cameras,-warnings`) | `civic-stage.js` chips |

- Values are written with `history.replaceState` only, so a choice never adds a history entry.
- A new page drops them (`civic.js` onRoute). A new place drops them too.
- Back and Forward (a Navigation API traversal) keep the entry's values and offer them again.
- A traversal between entries whose query differs fires `popstate` but no `hashchange`, because more than the fragment changed. `civic-viewstate.js` then announces a `hashchange` itself, so the router and every other hash listener still see the page change. Without it, Back to a page with `L=` in its address left the previous page's map and hid the chips.
- Returning to the Overview, by Back or a link, redraws its own map layers and chips at once (`civic.js` onRoute). Before, that waited for the next live refresh.
- A link's values are offered once (`vsTake`) to the module that can restore them, after its data has landed. A followed vehicle is retried each second for two minutes, through any `followGestures` registration with that prefix.
- `L` from a link holds only for the page it opened on. It does not overwrite the viewer's own saved chip choices in localStorage.
- Old links without these keys open as before.

## Motion

- Everything is one-shot, with **no infinite animation**:
  - the header sweep runs once, 1.6 s
  - the new-alert flash runs once, 1.2 s
  - a new alert pulses for what is left of its first 5 minutes
- Live dots pulse twice, 1.2 s each (`civ-landed`, keyframes `civ-ping`), when a module's feed actually delivers new data. After that they stay still. The "following" dot beats twice when following starts or the vehicle is found again.
- UI transitions take 120–250 ms (`ease-out`) and cover colour, border, opacity and short transforms only. They never animate layout.
- `prefers-reduced-motion: reduce` turns every animation and transition off (`civic.css`). The state then reads from the static dot or tag.
- Keyframe names are unique across files, prefixed `civ-<file>-…` where they would collide.

## Numbers, Units and Time

- **Units:** a non-breaking space (U+00A0) joins a number and its unit, as in "5.2 km", "116 °F", "12 km/h", "3 min", "1,012 hPa". A bare degree without a unit sticks to the number ("12°"). Use `nbsp`, `unit()` and `fKm()` from `civic-format.js`.
- **Precision:** one decimal style per panel. A list of distances uses one decimal if any value is under 10 km, otherwise whole kilometres. Never mix 5.2 km and 12 km in one list.
- **Negatives** use the minus sign U+2212 ("−14 %"). Changes always carry a sign.
- **Thousands:** use `toLocaleString` (en-CA style, "12,400"), through `f0`.
- **Relative times:**

  | Age | Shown as |
  |---|---|
  | under a minute | "just now" |
  | under an hour | "12 min ago" |
  | under 48 h | "5 h ago" |
  | under 7 days | "3 d ago" |
  | 7 days or older | an absolute date ("Nov 21", plus the year when it isn't this year) |

  Clock times look like "4:14 pm" (`clock()`).
- **Plurals:** use `plural(n, "ship")` → "1 ship" / "3 ships" (or `plural(n, "ferry", "ferries")`). Never build `${n} ships` by hand.
- **Applied (2026-12-02):** every number and unit in `civic-layers.js`, `civic-mod-goose.js` and `civic-mod-trails.js` is joined by a no-break space. Their lists keep one decimal style through `kmDp` / `fKm`: Ships Nearby distances, the park advisory list and a park's trail lengths (trails under 1 km still read in metres).
- **Where it applies:** these shared helpers all go through `civic-format.js`, so the week-then-date rule holds everywhere they are used:
  - `civic-alerts.js` `rel`
  - `civic-sources.js` `age`
  - `civic-layers.js` `rel`
  - the alert card's "Noticed" row

## Stale, Error and Retry

The shared helper is `stateNote(c, { what, ctx })` in `civic-state.js`. `c` is a `civic-data.js` `get()` entry. Retry calls `retryFailed()`, which forgets the loads that failed and never landed, then repaints through `ctx.refresh`.

It is used by:

- the generic module tile and pane (`civic-modules.js`)
- the Civic stage panels (`civic-stage-civic.js`)
- the Arizona panels (`civic-mod-scw.js`)
- the Nature stage panels (`civic-stage-nature.js` `wait` / `waitNote`): each names the files it waits for. A failed file shows Retry; every file in but nothing for this place reads "No {what} right now."
- Garry Oaks and Wildlife Sightings (`civic-stage-wild.js`)
- Golfing (`civic-mod-golf.js`): the course list is a one-shot load with Retry; the course weather is polled, so it says "isn't answering. Trying again in 30 min."

Other modules write their own notes but use the same wording:

| State | Wording | Look |
|---|---|---|
| Loading | "Loading {what}…" | `--muted` |
| Empty | "No {what} right now." | `--muted` |
| Delayed | "{What} is delayed: last data 12 min ago." | amber ring dot |
| Down | "{What} isn't answering. Trying again in 5 min." | red diamond dot |
| Error (one-shot load) | "Couldn't load {what}." and a **Retry** button | red diamond dot |

- The Retry button appears only where nothing re-fetches on a timer.
- Polled feeds say when they will try again instead.
- "Relay update", "feed not answering" and "didn't answer" are retired in visible text. The wording now reads "isn't answering" and "not live yet".
- The Sources Checked table keeps "needs relay update" as a source state, because it names the owner's action.

---

## Off-System Values (Audit, 2026-11-29)

These are counts across `site/places/*.css` before consolidation. What the 2026-11-29 pass changed:

- **Radii:** every literal radius in `site/places` CSS and inline JS styles maps onto `--r-xs`, `--r-sm`, `--r-md`, `--r-pill` or 50 %:

  | Before | After |
  |---|---|
  | 1–2 px | `--r-xs` |
  | 3–5 px | `--r-sm` |
  | 6–16 px, `--pill`, `--radius` | `--r-md` |
  | 999 px | `--r-pill` |

- **Shadows:** the drop shadows map onto `--shadow-float`, `--shadow-pop` or `--shadow-modal`.
- **Tags:** one recipe.
- **Keyframes:** the duplicate is renamed. `civ-alert-pulse` is the new-alert pulse and `civ-ping` the live dot.
- **Tokens:** `--good`, `--m-waterways` and `--m-torsafety` are now defined in `civic.css`.
- **Colour only:** the list below is covered by the table in **Never Colour Alone**, including the last three (ship arrows, fire-danger shading, hourly AQI columns) since 2026-12-02. Two of those are not on a live page today: the ship arrows draw only where a page has no map of its own (every Sea Traffic and ferry page has one), and the hourly AQI columns sit in the module pane that the console's Air Quality page turns off.

### Radius

About 20 distinct values:

| Value | Count |
|---|---|
| `50%` | 50 |
| 6 px | 42 |
| 3 px | 25 |
| `var(--pill)` (7 px) | 22 |
| 4 px | 22 |
| 2 px | 13 |
| 8 px | 10 |
| `var(--pill, 999px)` (resolves to 7 px, not a pill) | 9 |
| `var(--radius)` (9 px) | 8 |
| 999 px | 8 |
| 5 px | 7 |
| 12 px | 5 |
| 10 px | 5 |
| 7 px | 4 |
| 1 px | 3 |
| 16 px | 1 |

JS inline styles add more 6, 4, 3 and 2 px.

### Type Below the Floors

| Size | Count |
|---|---|
| 9 px | 2 |
| 9.5 px | 20 |
| 10 px | 29 |
| 10.5 px | 53 |
| 11 px read text | many of 75 |
| 11.5 px | 48 |

Chart SVG text is 10.5 px. The tile chip is 9 px, and tile labels and tags are 9.5 px.

### Shadows

About 30 distinct drop shadows, among them:

- `0 6px 18px -10px rgba(0,20,40,.35)`
- `0 4px 14px rgb(0 0 0/.12)`
- `0 8px 24px rgba(0,0,0,.14)`
- `0 10px 30px …`
- `0 12px 32px …` (two alphas)
- `0 14px 44px`
- `0 16px 40px`
- `0 16px 48px`
- `0 24px 50px -30px`

### Glass

`backdrop-filter` appears at 6, 8, 10 and 12 px, with three saturation values. It is on cards and tiles that are already 0.92 opaque, and on two tooltips over panels:

- `civic.css`: lines 48, 184, 241, 331, 347, 412, 441, 493, 524, 566
- `civic-focus.css:26`
- `civic-follow.css:9`
- `civic-mod-ferries.css:18`
- `civic-mod-weather.css:64`
- `civic-mod-trails.css:8`

### Motion

- `civ-pulse 2s infinite` on the tile LIVE chip (`civic.css:254`) and the all-clear dot (`civic.css:87`).
- `civ-follow-beat infinite` (`civic-follow.css:13`).
- `@keyframes civ-pulse` is defined twice, in `civic.css:27` and in `civic-focus.css:90` with a different shape. The later file wins, so the LIVE chips run the alert-pulse keyframes with an undefined `--pc`.
- The shared `theme.css:322` runs `op-pulse 2s infinite` on the dashboards' tiles. That is outside the console; it is left for the dashboards' own pass.

### Colour

- `--good` is used without a fallback but never defined, so the dot is invisible: `civic-mod-la.css` (FAA delay dot) and some module JS.
- Undefined topic tokens fall through: `--m-waterways` (cargo arrows) and `--m-torsafety`.
- Raw hex in console CSS: `#e0a030` (follow "lost", three times), `#8a94a7`, `#56627a`, `#f5f4ef` (world map control).
- Road-sign tones `#f2c12e`, `#f08a24`, `#d8352a`, `#f27a1a` and `#9aa1ab` have no dark variant.

### Colour Only

The audit found these, in priority order:

1. Bus-speed lines (free, slow and congested differ only in colour)
2. Trail advisory markers and trail difficulty lines
3. Police-call dots (violence vs traffic, property vs other)
4. Fire-status flames
5. Road-sign severity
6. Others:
   - the `.civ-sev` dot
   - AQI category on the map and in the hourly chart
   - LA beach advisory vs closed
   - park classes (provincial vs municipal vs regional)
   - golf hour cells and bike gust numbers
   - HeatRisk bars
   - the `layers` ship arrows (no legend)

### Text

- No non-breaking space anywhere before a unit.
- Degree style mixed on one line ("116°F (47 °C)").
- About 35 hand-built plurals that can print "1 ships".
- About a dozen copies of the relative-time helper, none switching to a date after a week.
- Four wording families for the same failure, and no retry button anywhere.
