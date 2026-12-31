# Prototype build contract (read before writing any code)

Requirements: `../PROTOTYPE_REQUIREMENTS.md` (section numbers below refer to it). Background: `../NANSEI_CONTEXT.md`. Visual starting point: `../Nansei_Farmer_App_V0_v2.2.html` (MapLibre + Turf already used there; reuse its look and copy).

This file is the single agreement between parallel builders. If you need to change anything here, don't: note it in your final report instead.

## 1. Tech rules
- Static site for GitHub Pages. **No build step.** Plain HTML + CSS + vanilla JS ES modules (`<script type="module">`). Libraries from CDN only: MapLibre GL 4.7.1, Turf 7.1.0 (same URLs as v2.2). No React, no npm install for the app.
- Phone first (design at 390×844), tap targets ≥ 48 px.
- Basemap: Esri World Imagery raster tiles `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` with attribution "Esri, Maxar, Earthstar Geographics".
- All paths relative (site may be served from `/<repo>/`).
- Public repo: **no real names, phone numbers or farm locations** anywhere in code or data. "Kamal" appears only as a configurable reply-text string.
- Local test: `cd prototype && python3 -m http.server 8000`, open `http://localhost:8000/` (farmer) and `http://localhost:8000/team.html` (team).

## 1b. Design direction (decided 18 Dec: v2.2 base, MapLibre, no bottom sheet)
Base: `../Nansei_Farmer_App_V0_v2.2.html`: its header + full-page screens, card style, Inter font and green accent tokens (`--ac #0F5132`, `--ac2 #146C43`, `--acbg #EEF5F1`, `--tx`, `--tx2`, `--mut`, `--bd`, `--bg`, `--card`). Reuse its login and moisture-card markup where it fits. Drop its draw-boundary and processing screens (the team draws boundaries, §7) and its watering-advice rules (§2.6).

Make it warmer and easier for farmers than v2.2 (the users are Tamil Nadu farm owners, many not tech-savvy, often outdoors on mid-range Android phones):
- **Full-page screens, no bottom sheets or drawers.** One screen = one question or one view, with the main action as a big full-width button fixed at the bottom of the screen (56 px, accent green, white text).
- **Big and plain:** body 17 px, headlines 24–28 px, numbers large. Max ~12 words per sentence. No index names, no jargon.
- **Picture-first tiles on Home:** large rounded cards (min 120 px tall) with a simple inline-SVG icon (water drop, leaf, notebook, camera) and a coloured status chip. Not emoji (they render differently on each phone).
- **Colour means something:** Dry #8B5A2B, OK #4CAF50, Wet #1E6FD9 are the only status colours; each chip also has a word and an icon, never colour alone.
- **Warm touches:** greet by name ("Vanakkam, <name>"), the farm name and crop on Home, a soft warm background (#FBF8F2) behind cards instead of v2.2's grey-blue, the satellite map as the hero on Water and Crop.
- **Answer buttons as big pictured choices** (e.g. Right / Wetter / Drier each with an icon, side by side, ≥ 64 px tall), with an immediate "Thank you, noted" confirmation.
- Bottom nav: 5 items with icon + label, active item clearly highlighted.
- Sunlight contrast: text ≥ 4.5:1, no light-grey body text.

## 2. Folder layout and ownership
```
prototype/
  index.html                 B  farmer app entry
  team.html                  F  team view entry
  README.md                  B  (others append a section)
  css/app.css                B  (E may append a clearly marked section)
  css/team.css               F
  js/config.js               B
  js/i18n.js                 B  (E adds keys for its screens; nobody else edits)
  js/core/router.js          B
  js/core/store.js           B  localStorage session + state
  js/core/data.js            B  loads manifest, zone_stats, weather, overlays, geojson
  js/core/logger.js          B  logAction(), offline queue, photo upload
  js/core/moisture.js        B  classify(value) -> 'dry'|'ok'|'wet'
  js/lib/map.js              D
  js/lib/chart.js            D
  js/screens/login.js        B  F1
  js/screens/home.js         B  F2
  js/screens/water.js        E  F3 (B leaves a stub)
  js/screens/crop.js         E  F4 (B leaves a stub)
  js/screens/logwater.js     B  F5
  js/screens/photo.js        B  F6
  js/screens/updates.js      B  F7
  js/lib/claims.js           E  crop-claim engine + "looks watered" detector
  js/team/*.js               F
  data/farms.json            A
  data/farms/<farm_id>/...   A  (see section 3)
  tools/make_sample_data.py  A  writes RAW files only
  tools/build_derived.py     A  RAW -> derived files (works on real files too)
  tools/requirements.txt     A
  backend/Code.gs            C  Apps Script
  backend/SETUP.md           C
  backend/mock_server.py     C  local stand-in for the Apps Script API (same routes) for testing
  dev/libs-demo.html         D  test page for map.js / chart.js
  .gitignore                 A
```
Do not edit files you don't own. If you need something from another owner's module, code against the API in section 5; if it's missing, write a tiny local shim inside your own file and report it.

## 3. Data files (per farm: `data/farms/<farm_id>/`)
Demo farm id: `demo01`. `data/farms.json` = `[{"farm_id":"demo01","name":"Demo Farm 1","crop":"groundnut","path":"data/farms/demo01/"}]`.

### RAW (what Ragul's pipeline will deliver; `make_sample_data.py` fakes these)
- `rasters/S2_indices_<YYYY-MM-DD>.tif`: float32, nodata −9999, EPSG:4326, bands in order NDVI, NDMI_LSWI, NDRE, EVI, SAVI, CLOUD_MASK (band descriptions set), optionally CI_RE (chlorophyll index red-edge, B8A/B05 − 1; corrected 29 Dec from B7/B5 to match the calculation script) as a 7th band from 21 Dec; the app reads bands by description and uses NDRE for the yellowing map until CI_RE arrives. ~10 m pixels. Cloudy pixels: index bands = nodata, CLOUD_MASK = 1. Squares outside the farm: every band nodata, CLOUD_MASK included, because the app draws CLOUD_MASK = 1 as "Cloud cover" (29 Dec).
- `rasters/S1_radar_<YYYY-MM-DD>.tif`: float32, nodata −9999, EPSG:4326, bands SOIL_MOISTURE (backscatter-based index, uncalibrated; the farmer app shows it as a 0–1 wetness index, 19 Dec), VH_dB, STANDING_WATER (0/1). ~20 m pixels.
- `farm_demo01.geojson`: FeatureCollection. Each feature has `properties.kind`:
  - `"farm"`: `farm_id, name, crop, sown_date, acres`
  - `"zone"`: `farm_id, zone_id` (`Z1`,`Z2`,`Z3`), `zone_name` (`North-East`, `South`, `West`)
  - `"neighbour"`: `neighbour_id` (`N_PADDY`,`N_FALLOW`), `name`, `land_use` (`paddy`,`fallow`)
- `weather_daily.csv`: header `date,rain_mm,tmax_c,tmin_c`, one row per day 2026-10-01..2026-12-18.

### DERIVED (`build_derived.py` makes these from RAW; the app reads only these + geojson + weather)
- `manifest.json`
```json
{
  "farm_id": "demo01",
  "crs": "EPSG:4326",
  "bbox": [minLon, minLat, maxLon, maxLat],
  "boundary": "farm_demo01.geojson",
  "weather": "weather_daily.csv",
  "zone_stats": "zone_stats.json",
  "overlays": "overlays/overlays.json",
  "sources": {
    "S2": {"pixel_size_m": 10, "cadence_days": 10,
           "bands": ["NDVI","NDMI_LSWI","NDRE","EVI","SAVI","CLOUD_MASK"],
           "dates": [{"date":"2026-10-08","file":"rasters/S2_indices_2026-10-08.tif","cloud_fraction_farm":0.0,"cloud_fraction_grid":0.0}],
           "last_date": "2026-12-17", "last_clear_date": "2026-12-07", "next_expected": "2026-12-27"},
    "S1": {"pixel_size_m": 20, "cadence_days": 12,
           "bands": ["SOIL_MOISTURE","VH_dB","STANDING_WATER"],
           "dates": [{"date":"2026-10-04","file":"rasters/S1_radar_2026-10-04.tif"}],
           "last_date": "2026-12-15", "next_expected": "2026-12-27"}
  },
  "generated_at": "ISO timestamp",
  "is_sample_data": true
}
```
"Clear" = `cloud_fraction_farm` ≤ 0.5. Dates sorted ascending.
- `zone_stats.json`
```json
{
  "farm_id": "demo01",
  "zones": [{"zone_id":"Z1","zone_name":"North-East"}],
  "areas": ["FARM","Z1","Z2","Z3","N_PADDY","N_FALLOW"],
  "stats": {
    "2026-12-15": {
      "SOIL_MOISTURE": {"FARM": {"mean":0.21,"min":0.15,"max":0.27,"valid_fraction":1.0}, "Z1": {...}}
    }
  }
}
```
A date only carries the layers of its source. CLOUD_MASK and STANDING_WATER `mean` = fraction of pixels = 1. If valid_fraction is 0, mean/min/max are `null`. Pixel-in-polygon = pixel centre inside polygon.
- `overlays/overlays.json` + PNGs `overlays/<SOURCE>_<LAYER>_<date>.png` (one PNG per raster pixel, no smoothing, nodata transparent):
```json
{
  "S2": {"bounds": [[lonW,latN],[lonE,latN],[lonE,latS],[lonW,latS]], "width": 60, "height": 60},
  "S1": {"bounds": [...], "width": 30, "height": 30},
  "layers": {
    "SOIL_MOISTURE": {"source":"S1","units":"m³/m³","palette":"moisture",
      "dates": {"2026-12-15": {"file":"overlays/S1_SOIL_MOISTURE_2026-12-15.png","vmin":0.14,"vmax":0.31}}}
  }
}
```
`bounds` are in MapLibre image-source order (TL, TR, BR, BL). vmin/vmax = 5th/95th percentile of valid pixels **inside the farm boundary** for that date (so the legend is relative to this farm). Palettes (ramp, low→high): `moisture` brown #8B5A2B → green #4CAF50 → blue #1E6FD9; `ndvi` (NDVI, NDRE, EVI, SAVI, NDMI_LSWI) #A0522D → #F2E394 → #1B7F3B; `vh` grey ramp #222 → #EEE; masks (CLOUD_MASK, STANDING_WATER) single colour (white / #1E6FD9) at alpha 160 where 1, transparent where 0. All PNG pixels alpha 180 except transparent nodata.
- `sample_logs.json`: ~25 demo log rows (schema section 4) so Team view's validation table has something to show before the Sheet is connected. Rows carry `"demo": true`.

## 4. Log row (one per user action; logger.js builds it, Code.gs stores it)
```json
{"event_id":"uuid","ts":"ISO","user_id":"u_demo","farm_id":"demo01","screen":"water",
 "action":"moisture_answer","zone":"Z1","layer":"SOIL_MOISTURE","reading_date":"2026-12-15",
 "value_shown":"dry|0.16","answer":"right|wetter|drier","note":"","photo_url":"","app_version":"0.1.0"}
```
Sheet columns in this order: `event_id, ts, user_id, farm_id, screen, action, zone, layer, reading_date, value_shown, answer, note, photo_url, app_version`. `event_id` de-duplicates resends.

Action names (use exactly): `login`, `consent`, `language`, `view` (screen opened), `moisture_answer` (right/wetter/drier), `watered_prompt_answer` (yes/no when rain is known; watered/rained/not_sure when weather data is missing for the window, note ends `|rain_unknown`), `claim_answer` (true/not_true; reason in `note`: harvested/waterlogged/new_planting/other:<text>), `watering_log` (answer = watered/not_watered; note = JSON `{"duration":"lt1h|1to3h|gt3h","method":"drip|flood|sprinkler","when":"ISO","text":""}`), `photo` (answer = moisture/disease/pest/other), `field_check` (team; note = JSON `{"method":"meter|sensor|feel","reading":"...","checked_by":"..."}`), `team_reply` (team; note = reply text; user_id = farmer it is for).

Transport: `POST` to `config.APPS_SCRIPT_URL` with `Content-Type: text/plain;charset=utf-8` (avoids CORS preflight), body `{"type":"log","row":{...}}` or `{"type":"photo","row":{...},"filename":"...","mime":"image/jpeg","base64":"..."}` (photo resized client-side to max 1280 px, JPEG q 0.8). Response JSON `{"ok":true,"photo_url":"..."}`.
Read (team view): `GET <APPS_SCRIPT_URL>?type=rows&key=<TEAM_KEY>[&farm_id=..]`; the team key is typed in at team login and kept in localStorage, **never in the repo** (stored in Apps Script Script Properties). Farmer updates (F7): `GET ?type=updates&user_id=..&farm_id=..` returns only that user's own rows plus `team_reply` rows addressed to them → `{"ok":true,"rows":[...]}`. Login check: `GET ?type=login&phone=<digits>` → `{"ok":true,"user_id":"u_x","farm_id":"demo01","name":""}` or `{"ok":false}`. **Pilot phone numbers live only in a private Sheet tab, never in the repo.** When `APPS_SCRIPT_URL` is empty the app runs in demo mode: phone `9999999999`, OTP `1234`, logs only go to localStorage, team view uses `sample_logs.json` + local logs.

## 5. Module APIs (owners must export exactly these)
### js/config.js (B)
```js
export const APP_VERSION = '0.1.0';
export const APPS_SCRIPT_URL = '';            // empty = demo mode
export const DEMO = { phone: '9999999999', otp: '1234', user_id: 'u_demo', farm_id: 'demo01' };
export const REPLY_PROMISE = { en: 'Kamal will reply within 24 hours', ta: '...' };
export const MOISTURE_BANDS = { dry_below: 0.18, wet_above: 0.32 };   // PLACEHOLDER until Kamal sets them
export const CLAIMS = { cloud_max_farm: 0.5, compare_days: 21, greener_delta: 0.05,
  weaker_zone_margin: 0.08, water_short_ndmi_drop: 0.05, water_short_ndvi_band: 0.03,
  watered_jump: 0.05, watered_max_rain_mm: 2 };
```
### js/i18n.js (B)
`export function t(key, vars={})` (`{name}` placeholders), `export function setLang('en'|'ta')`, `export function getLang()`, `export const DICT = {en:{...}, ta:{...}}`. Tamil strings are machine-drafted: README must say "Tamil needs native review".
### js/core/data.js (B)
`loadFarm(farmId)` → `{manifest, zoneStats, weather /*[{date,rain_mm,tmax_c,tmin_c}]*/, overlays, geojson, basePath}`; helpers `latestDate(manifest,'S1'|'S2')`, `lastClearS2(manifest)`, `statsFor(zoneStats, date, layer, area)`, `seriesFor(zoneStats, layer, area)` → `[{date, mean, min, max, valid_fraction}]`, `rainBetween(weather, d1, d2)` (exclusive d1, inclusive d2), `fmtDate(iso)` → "15 Dec".
### js/core/logger.js (B)
`logAction(partialRow)` → fills event_id/ts/user/farm/app_version, queues in localStorage (`nansei_queue`), tries to send, also appends to `nansei_local_log`; `uploadPhoto(file, partialRow)` → Promise of photo_url ('' in demo mode); `flushQueue()` (called on app open and `online` event); `getLocalLogs()`.
### js/core/router.js (B)
Hash routes: `#/login #/home #/water #/crop #/log #/photo #/updates`. Each screen module exports `async function render(el, ctx)` where `ctx = {farm /*loadFarm result*/, user, t, navigate}`. Bottom nav: Home, Water, Crop, Log, Updates; Photo is a floating button.
### js/core/moisture.js (B)
`classify(v)` → `'dry'|'ok'|'wet'|null`; `COLORS = {dry:'#8B5A2B', ok:'#4CAF50', wet:'#1E6FD9'}`.
### js/lib/map.js (D)
```js
createMap(container, {bbox, interactive=true}) -> Promise<maplibregl.Map>   // satellite basemap, fit to bbox
addFarm(map, geojson, {showNeighbours=true, zoneFill: {Z1:'#..'} | null, highlightZone=null})
setPixelOverlay(map, id, {url, bounds, opacity=0.7})      // raster source, raster-resampling 'nearest'; replaces if exists
removeOverlay(map, id)
addHatch(map, id, geojsonOfPixels)                         // blue diagonal hatch fill for standing-water pixels
pixelsToGeoJSON(pngUrl, bounds, width, height, predicate) -> Promise<FeatureCollection>  // square polygons for pixels where predicate(r,g,b,a)
legendEl({palette, vmin, vmax, units, labels}) -> HTMLElement
PALETTES  // same ramps as section 3
```
### js/lib/chart.js (D)
Dependency-free SVG. `timeSeriesChart(container, {series:[{name, color, points:[{date, value}]}], rain:[{date, rain_mm}], markers:[{date, label, color}], yLabel, height=180, bands /*optional [{from,to,color}] for dry/ok/wet background*/})`. Handles nulls as gaps; dates on x axis as "15 Dec".
### js/lib/claims.js (E)
`weeklyClaim(farm, cfg)` → `{type:'trend'|'weaker_zone'|'water_short'|'paddy'|'no_clear', zone, text_key, vars, image_date, cloudy_latest:bool, last_clear_date, values:{...}}`; `wateredPrompts(farm, wateringLogs, cfg)` → `[{zone, from_date, to_date, jump}]` (moisture rise ≥ `watered_jump` between consecutive S1 dates with rain ≤ `watered_max_rain_mm` between and no logged watering for that zone in that window).

## 6. Sample-data stories (A must make these true; E and F must surface them)
S2 dates: every 10 days counting back from 2026-12-17 (8 dates, first 2026-10-08). S1 dates: every 12 days counting back from 2026-12-15 (7 dates, first 2026-10-04). Grid ~600 m × 600 m around ~11.91 N, 79.73 E (S2 60×60, S1 30×30). Farm ~4 acres groundnut sown 2026-10-01, three zones; paddy neighbour and fallow neighbour adjacent inside the grid. Values as in requirements §5.
1. **Z1 North-East weakens from mid-Nov**: by 2026-12-07 NDVI ~0.15 below other zones, NDMI ~0.08 lower, soil moisture drier → weaker-zone claim + home headline "North-East looks drier than the rest".
2. **Z3 West watered 2026-12-01 with no rain 2026-11-25..2026-12-03** → S1 2026-12-03 moisture jump ≥ 0.08 in Z3 only → "Looks like West was watered" prompt.
3. **Paddy neighbour flooded through October**: LSWI > NDVI, VH < −22 dB, STANDING_WATER = 1 on Oct S1 dates.
4. **Clouds**: 2026-11-17 fully cloudy; 2026-10-28 partly cloudy (<50% over farm); 2026-12-17 (latest) partly cloudy with >50% over the farm → "No clear image this week. Last clear view: 7 Dec."


## 21 Dec additions
- **Farm GeoJSON from KML:** `tools/kml_to_farm.py`. Zone features may carry `crop`, `sown` (YYYY-MM-DD), `water`, `sheet_from` from the plot sheet (`farm_id, plot, crop, sown, water, from`; the row in force = latest `from`). Ponds are holes in the farm and plots. `zone_id` = the plot name in lower case with dashes (`plot 1` → `plot-1`).
- **Logs:** new column `reporter` (`owner:<name>` / `caretaker:<name>`) at the end. New actions: `patch_answer` (layer = band, value_shown `map=<green|yellow|leaf>|rel=weaker|idx=..|median=..|n=<squares>`, answer `weaker|same|stronger|yes|no`, note `{kind: card|tap, patch}`), `emergence_answer` (answer `even|patchy|not_yet`), `map_tab`. `moisture_answer` may now be `yes|no` (plot tap, note `{"tap":true}`) or drier/same/wetter on a plot card (note `{"card":"driest|wettest|only"}`). `watering_log`: one row per plot and day, `reading_date` = the day, answer `watered|not_watered|not_sure`, note `{when, hours: lt1|1|2|3|4plus}`; the latest row for a farm, plot and day wins.
- **Login:** POST `{type:'login', phone, password}` → `{ok, user_id, farm_id, name}` or `{ok:false, error:'wrong'|'locked'}`. Users tab gains a `password` column (plain text until the proper backend). The GET `type=login` route is removed.
- **Live thresholds:** GET `?type=settings` → `{ok, settings: {"crop.canopy_ndvi": 0.35, …}, updated}` (public, numbers only). POST `{type:'settings', key, settings}` with the team key. Keys and allowed ranges: `js/settings.js` (SCHEMA); only values that differ from the code defaults are stored. Logs action `settings_change` (user `team`, note `{before, after}`).
- **Walkthrough 21 Dec (later):** `crop_check_answer` replaces `patch_answer`: one row per plot and map, `zone` = plot (or `FARM` when there are no plots), `layer` = band, `value_shown` `map=<green|yellow|leaf>|lowest=<%>|cut=..|median=..|n=<outlined>/<squares>`, answer `about_right|somewhat_wrong|very_wrong` (somewhat = under 30% wrong, very = 30%+). "Plant water stress" = NDMI shown flipped in the app; the files keep NDMI as is. Watering hours now `lt2|2to4|gt4` (older rows: `lt1|1|2|3|4plus`). `moisture_answer` from a plot card carries note `{"card":"plot"}`; map taps log `plot_tap`. The "looks watered" prompt is no longer shown.
- **Changed answers (31 Dec):** For `crop_check_answer`, `moisture_answer` and `emergence_answer`, the app sends a changed answer as a new row (new `event_id`, `logAnswer()` in `logger.js`) and sends nothing when the standing answer is tapped again. The backend overwrites the earlier row with the same user, farm, action, zone, layer, `reading_date` and note; an older answer arriving late is ignored. All other actions are append-only. Rows from before this change can still hold several answers per question: the latest `ts` wins (`latestAnswers()` in `validate.js`).
- **Soil moisture words (21 Dec, later):** plot cards are headed "Plot 1, 2, 3" (farm file order). Each shows Dry / Somewhat dry / Moist / Wet / Very wet from cut-offs on the 0–1 index (`SOIL_BANDS` in config.js, placeholder fifths, editable in Settings), asks "<word>?" Yes / No, and No opens the other four words. `moisture_answer`: `value_shown` `band=<word>|idx=..`, answer `yes` or the word picked (`dry|somewhat_dry|moist|wet|very_wet`).
