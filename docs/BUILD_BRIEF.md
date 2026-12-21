# V0 prototype: build brief (18 Dec 2026)

Binding for everyone building in this repo. Read in this order:
1. This file.
2. `design-system/DESIGN_SYSTEM.md` (sections 1, 3, 5, 6, 7, 8, 9). **The design system is binding.**
3. `docs/PROTOTYPE_REQUIREMENTS.md` (product spec, screens F1–F7, team view, Done-when).
4. `docs/CONTRACT_v1.md` sections 3 (data files), 4 (log rows, transport, backend routes). Its sections 1b and 2 are **replaced** by this file.

Reference for behaviour only (not in this repo): the earlier clickable prototype, whose UI this repo replaces.

## 1. What this repo is
A static phone web app (no build step, ES modules, CDN libraries only: MapLibre GL 4.7.1, Turf 7.1.0, geotiff.js 2.1.3) for GitHub Pages, rebuilt from scratch on the Nansei design system. Farmer app at `index.html`, team view at `team.html`. Demo mode (empty `APPS_SCRIPT_URL`) must work with no backend.

## 2. Carried over (tested; do not rewrite)
These modules are kept as they are. You may fix a real bug in them only with a test that shows it, and you must keep all tests passing:
- `data/` and `tools/` (sample data, raw→derived converter, checks), `backend/` (Apps Script + local mock).
- `js/core/data.js` (loads a farm, merges Open-Meteo rain), `js/core/logger.js` (log rows, offline queue, photo upload), `js/core/store.js`, `js/core/moisture.js` (classify), `js/config.js`.
- `js/lib/claims.js` (weekly claim, "looks watered" prompts incl. rain-unknown), `js/lib/pixels.js` (GeoTIFF pixels, clipping, classification, summary sentence), `js/lib/map.js`, `js/lib/chart.js`, `js/weather/*`, `js/team/api.js`, `js/team/validate.js`.
- Tests: `node dev/claims.test.mjs`, `node dev/watered.test.mjs`, `node dev/pixels.test.mjs`, `node dev/weather.test.mjs`, `tools/.venv/bin/python tools/check_sample_data.py` (create the venv with `python3 -m venv tools/.venv && tools/.venv/bin/pip install -r tools/requirements.txt` if you need it).

Read these modules' exports before using them; their APIs are the contract.

**Colour changes allowed in carried-over modules:** replace hard-coded colours in `moisture.js`, `pixels.js`, `map.js`, `chart.js` with design-system tokens (read at runtime with `getComputedStyle(document.documentElement).getPropertyValue('--ns-…')`, with the token's hex as a fallback so Node tests still run). Moisture pixels use `--ns-data-dry-1..3 / ok-1..3 / wet-1..3`; greenness `--ns-data-green-1..3`; outline `--ns-map-outline`; highlight `--ns-map-highlight`; chart series `--ns-chart-1..5`, rain `--ns-data-rain`. Keep the classification logic unchanged.

## 3. Product decisions since the requirements (all binding)
1. **Map first.** Farms are small and odd-shaped, so Water and Crop lead with a satellite map showing the farm's own pixels as crisp squares, clipped to the boundary (`pixels.js`). Pixels are always on (no "Pixel detail" switch). Zones are secondary: a collapsed "By area" section.
2. **Tap a square** → bubble "This spot: Dry · reading 15 Dec" with Right / Wetter / Drier → `moisture_answer` with zone = containing zone, note `{"spot":[lon,lat],"px":[col,row]}`. Per-zone answers stay available under "By area".
3. **Summary sentence** under the Water map from pixel shares (e.g. "About a third of your farm looks dry, mostly in the north-east corner"). **Home headline is short**: "North-east corner looks dry" / "All of your farm looks OK"; the longer sentence lives on Water.
4. **Home**: greeting "Vanakkam, <name>", farm name and crop, short headline + status chip, a non-interactive mini map with moisture pixels (tap → Water), tiles Water / Crop / My logs with badges for open questions, a strip with last reading per source, next expected date, rain last 7 days (shows "–" when unknown).
5. **"Looks watered" prompt** (from `wateredPrompts`): when rain is known, "Looks like West was watered between 21 Nov and 3 Dec. Right?" Yes / No. When rain is unknown (`rain_known === false`), "West got wetter between … Did you water it, or did it rain?" I watered / It rained / Not sure. Logged as `watered_prompt_answer`.
6. **Crop**: greenness pixel map (last clear date), weak patch outlined, legend "Less green ↔ Greener", the weekly claim card with True / Not true (+ reason chips: harvested, waterlogged, new planting, other + text) / Send photo, cloud notice when the latest image is cloudy.
7. **No floating camera button.** Photo entry: button on Home and Updates, "Add a photo" per spot/zone on Water, "Send photo" on Crop. Photo screen preselects zone and tag from sessionStorage `nansei_photo_ctx` = `{zone, tag}` (read and clear).
8. **Header**: `design-system/logo/nansei-logo-horizontal.svg` (28–32 px tall), language toggle (EN / தமிழ்), log out. Favicon/app icon: `nansei-mark-*.png`.
9. **Map credit** collapsed to a small ⓘ, text "© Esri, Maxar, Earthstar", 10 px.
10. **No bottom sheets or drawers.** Full-page screens, one main action at the bottom.
11. **Team view**: desktop first, same design system (tokens + components); every layer for every date as pixels with real-number legend, per-area stats, time-series chart with rain and logs, validation table with match rate vs 7 of 10, field-check entry, team reply, CSV export, team key typed in (never in the repo), `?api=` override on localhost only.
12. Login: demo phone `9999999999`, OTP `1234`, name on first use, required consent checkbox, unknown number → "Contact your field officer".
13. **Moisture display (19 Dec, replaces the Dry / OK / Wet parts of 2, 3, 4):** the farmer app shows soil moisture as m³/m³ on a continuous drier → wetter heat map (range = the farm's own min..max, at least 0.08 wide), with no Dry / OK / Wet words or chips. Home headline is contrast-based ("North part is driest" / "Soil water is about even across your farm") with the farm's m³/m³ range below. Tapping a square shows "This spot: 0.14 m³/m³ · 15 Dec" and asks "Compared with the rest of your farm, does this spot feel: Drier / About the same / Wetter", logged as `moisture_answer` with `value_shown = rel=<drier|same|wetter>|<m³/m³>` (match = answer equals what the map showed). The 30-day chart is one whole-farm line with dots only at satellite readings. Neighbour outlines are shown in the team view only. Thresholds `HEAT_EVEN` 0.03 and `HEAT_SAME` 0.02 in `js/lib/pixels.js` are placeholders. Unit to be confirmed with Ragul (volumetric vs relative index).
14. **Wetness index, plots shown not named, less text (19 Dec, replaces the m³/m³ parts of 13):** the satellite output is a backscatter-based index that needs field calibration, so the farmer app shows **no units**. Values are a unitless **wetness index 0–1**: 0 = the driest FARM reading in the last 30 days of readings (plus the reading just before that window), 1 = the wettest (`indexScale`, `toIndex`, `indexLayer` in `js/lib/pixels.js`). The same scale is used for the map, the plots and the 30-day line (y axis fixed 0–1), so colours compare across dates. Legend: ramp with "0 Drier … Wetter 1". Tapped spot: "This spot: 0.14". Home shows only the headline and "Reading 15 Dec". `value_shown = rel=<drier|same|wetter>|idx=<0..1>`. `HEAT_EVEN` 0.10 and `HEAT_SAME` 0.07 are now in index units (placeholders). **Plots:** "By plot" replaces "By area"; each plot (a zone in the sample data) is a picture of the whole farm with that plot's squares in colour and the rest grey (`js/lib/plotpic.js`), with no plot name; the "looks watered" prompt uses the same picture ("This plot looks watered between …"). **Scale:** a MapLibre scale bar on interactive maps replaces "Each square ≈ 20 m". Removed text: the m³/m³ range sentence, the chart note, per-plot ranges. Not yet changed: the Crop claim still names a zone ("North-East looks weaker…"); the team view still shows raw values.

## 4. Who builds what (parallel; touch only your files)
| Builder | Owns |
|---|---|
| **A: shell + core screens** | `index.html`, `css/app.css`, `js/app.js` (boot), `js/core/router.js`, `js/core/ui.js` (icons, chips, toast, esc), `js/core/moisture.js` colour change, `js/i18n/index.js` (t, setLang, getLang; merges dictionaries from `js/i18n/*.js`), `js/i18n/core.js`, `js/screens/{login,home,logwater,photo,updates}.js`, `README.md` (top part) |
| **B: Water + Crop + map/data visuals** | `js/screens/water.js`, `js/screens/crop.js`, `css/water-crop.css`, `js/i18n/water-crop.js`, colour changes in `js/lib/{pixels,map,chart}.js` |
| **C: Team view** | `team.html`, `css/team.css`, `js/team/main.js` (+ any new `js/team/*.js` UI files), `js/i18n/team.js` (English only is fine) |

Shared interfaces (A creates them first; B and C code against them and may create a local shim if A's file is not there yet, then delete the shim):
- `js/i18n/index.js`: `export function t(key, vars)`, `setLang('en'|'ta')`, `getLang()`, `export function register(dict /* {en:{}, ta:{}} */)`. Each dictionary module calls `register(...)` on import; `index.html` / `team.html` import the dictionaries they need.
- `js/core/ui.js`: `icon(name, size)` returning inline SVG (names at least: drop, sun, check, x, leaf, camera, book, bell, home, cloud, clock, pin, chevron, info, logout), `chip(status)` returning `ns-chip` markup with icon + word, `toast(text)`, `esc(s)`.
- Router: hash routes `#/login #/home #/water #/crop #/log #/photo #/updates`; each screen exports `async function render(el, ctx)` with `ctx = {farm, user, t, navigate}`. The router logs the `view` action; screens must not.
- Use `design-system/components.css` classes; your own CSS files may only use `var(--ns-…)` tokens (no hex, no font names, no px font sizes outside tokens).

## 5. Verify (each builder, before reporting)
- All tests in section 2 still pass.
- Serve the repo root (`python3 -m http.server <port>`) and drive it with Playwright (needs Node 20+). Keep test scripts outside the repo.
- Phone 390×844 (farmer) / 1280×900 and 390×844 (team): no console errors, no horizontal scroll at 360 px, Tamil toggle works, every action writes the right log row (contract §4 names) to `nansei_local_log`.
- Screenshot your screens, look at them, and compare against `design-system/preview.html` and the DESIGN_SYSTEM.md checklist (section 9). Fix what doesn't match.
- Stop your server. No git commits or pushes. No real names, phone numbers or farm locations.

## 6. Done when (whole repo)
Requirements §8, plus: every screen follows DESIGN_SYSTEM.md section 9; tests pass; demo mode works end to end; a QA pass at 390×844 finds no overlap, no clipped text and no off-palette colours.

15. **21 Dec interview changes (built):** Water asks about two app-picked plots (driest, wettest: Drier / About the same / Wetter); tapping a plot highlights it and asks "Does this look right?" Yes / No; square taps only show the value. Crop has three maps as tabs (Greenness NDVI, Yellowing CI_RE or NDRE, Water in leaves NDMI), one weak patch (≥2 neighbouring squares among the farm's lowest 10% on that map, farm-relative so it works on every index scale) asked per map; young plots get no patches, yellowing and leaf-water start per plot once its greenness reaches 0.4 (canopy covers the ground; not a day count), plots not greened up 21 days after sowing get "Has the crop come up?"; whole-farm greenness line. Log: plots as pictures, last 4 days, hours chips + Not sure, prefilled, latest wins, "same for all plots", no method question. Login: mobile + password, 10 wrong = 15 min lock, Owner / Caretaker + name tagged on rows. Team view: "Not sure" share per farm (flag > 50%, placeholder), CI_RE layer. Thresholds in `config.js` (`CROP_CHECKS`, `LOG_CFG`) are placeholders for Kamal.
16. **Walkthrough 21 Dec (built):** Soil moisture (renamed) has one card per plot: plot name, picture, value, "Compared with the rest?", the plot's 30-day line; tapping a plot jumps to its card; no farm-average line, no "looks watered" question. Crop: each plot's lowest 10% outlined on every map, "Looks right?" About right / Somewhat wrong <30% / Very wrong 30%+, greenness line per plot; "Plant water stress" = NDMI flipped for display; growth-stage rules off (Settings switch). Watering hours: No / <2 h / 2–4 h / 4+ h / Not sure. All wording cut to the shortest form. Still parked: soil moisture value bands (waiting for the real index range).
