# Nansei farmer app: prototype requirements (v0, 18 Dec 2026)

For Claude Code. Read `NANSEI_CONTEXT.md` first for background. Build on `Nansei_Farmer_App_V0_v2.2.html` where useful.

## 1. Goal
A clickable phone web app, hosted on GitHub Pages, that:
- shows a farm owner their farm's soil moisture and one weekly crop-health claim,
- lets them confirm or correct what we show, log watering, and send photos,
- gives the Nansei team a view of every index for validation and the grant demo.

First user: Kamal, on one farm, this week. Then the 10 alpha farms. Data is generated (see section 5), never real farmer data in the repo.

## 2. Principles
1. Farmers see **messages and claims**, not index names. Every index is available in the Team view.
2. Every reading shows its **date** and the **next expected** one. Missing or cloudy = say so.
3. Every screen ends in **one action**, and every action is **logged** (section 6).
4. Moisture colours are **Dry (brown) / OK (green) / Wet (blue)**, never good/bad.
5. Phone first, big tap targets, English with a Tamil toggle (labels in one dictionary file).
6. No watering advice, fertilizer advice or disease names in v0.

## 3. Farmer screens

### F1. Login
- Mobile number + OTP (demo OTP fine), name on first use, consent to use field location, language toggle.
- Pilot numbers are pre-registered in config. Unknown number → "Contact your field officer".

### F2. Home (farm pulse)
- One headline sentence for the farm, built from the latest data, e.g. "North-East looks drier than the rest" or "All zones OK".
- Tiles: **Water** (latest zone status), **Crop** (this week's claim), **My logs** (last watering logged).
- Strip: last satellite reading date per source, next expected date, rain in last 7 days.
- Badges for open questions ("1 reading to confirm").

### F3. Water (soil moisture)
- Map: satellite basemap, farm boundary, zones coloured Dry / OK / Wet from radar soil moisture.
- Toggle **"Pixel detail"**: the soil-moisture raster drawn as square pixels (no smoothing into blobs), semi-transparent, with a legend relative to this farm's own range.
- Zone list under the map: status, value range, reading date.
- 30-day strip/line: zone moisture over time, rain bars, logged waterings as markers.
- If moisture rises between two readings with no rain in between: show "Looks like this zone was watered around <date>. Right?" with Yes / No.
- Per zone: **Right / Wetter / Drier** buttons, then optional photo.
- Standing-water pixels (from radar) shown as a blue hatch, only if present.

### F4. Crop claim (weekly)
- One card: a claim generated from optical indices, with the patch outlined on the map. Claim types:
  1. "Your crop is greener / about the same / less green than 3 weeks ago" (NDVI change, whole farm)
  2. "<Zone> looks weaker than the rest of the farm" (zone NDVI below farm mean by a set margin)
  3. "<Zone> plants may be short of water" (NDMI falling while NDVI steady)
  4. Paddy only: "Field looks flooded / dry" (LSWI vs NDVI)
- Buttons: **True / Not true / Send photo**, plus an optional reason ("harvested", "waterlogged", "new planting", other).
- If the latest optical image is cloudy over the farm (>50% cloud pixels): "No clear image this week (clouds). Last clear view: <date>." Use the last clear date for the claim.

### F5. Log watering
- Big button "I watered" and "Didn't water today".
- Fields: zone (or whole farm), duration band (<1 h / 1–3 h / >3 h), method (drip / flood / sprinkler), optional note or photo.
- Date and time default to now, editable to yesterday.
- Shows the user's last 10 logs.

### F6. Send a photo
- Camera or gallery, zone picker (GPS pre-fill if available), tag: Moisture / Disease / Pest / Other, optional note.
- Confirmation: "Kamal will reply within 24 hours" (text configurable).

### F7. Updates
- Replies from the team, newest first, plus the user's own logs and answers as a simple timeline.

## 4. Team view (behind a team login or URL flag)
- Farm picker; date picker over all available dates; layer picker:
  - Optical: NDVI, NDMI (= LSWI), NDRE, EVI, SAVI, cloud mask
  - Radar: soil moisture, VH backscatter, standing water
- Each layer drawn as pixels over the basemap with a legend, plus per-zone mean, min, max and valid-pixel %.
- Time series chart per zone for any layer, with rain and watering logs overlaid.
- Validation table: every farmer answer (Right/Wetter/Drier, True/Not true) beside the value we showed, with a running match rate per layer. Target: 7 of 10.
- Field-check entry: zone, date, method (meter / sensor / feel test), reading, checked by.
- Export all logs as CSV.

## 5. Data: generate realistic sample files
Claude Code generates this data with a script (`tools/make_sample_data.py`). Never put real farmer data in the repo. The script must be easy to swap for Ragul's real files later: same formats, same folder layout.

**Format (what the real pipeline will deliver)**
- One GeoTIFF per source per date, multi-band, float32, `nodata = -9999`, CRS EPSG:4326 (note: raw Sentinel data is UTM 44N; assume reprojected).
  - `S2_indices_<YYYY-MM-DD>.tif`: bands NDVI, NDMI_LSWI, NDRE, EVI, SAVI, CLOUD_MASK (1 = cloud). Pixel ~10 m.
  - `S1_radar_<YYYY-MM-DD>.tif`: bands SOIL_MOISTURE (m³/m³, top ~5 cm, ~20 m pixels), VH_dB, STANDING_WATER (1 = yes).
- `farm_<id>.geojson`: farm boundary + zone polygons (properties: farm_id, name, crop, sown date, acres, zone name).
- `weather_daily.csv`: date, rain_mm, tmax_c, tmin_c.
- `manifest.json`: farm id, bbox, CRS, pixel size, list of dates and files per source, cloud fraction per date.
- `zone_stats.json`: per date, layer and zone: mean, min, max, valid fraction (what the app reads for fast screens).
- Also export each raster as a PNG overlay + bounds for easy display, if GeoTIFF rendering in the browser (geotiff.js / georaster) is too heavy.

**Area and cadence**
- One demo farm near Villianur, Puducherry (~11.91 N, 79.73 E), 3–5 acres, 3 zones, inside a ~600 m × 600 m grid so neighbouring fields are visible.
- Neighbours: a paddy field (flooded in October) and a fallow plot.
- Sentinel-2 dates every 10 days from 1 Oct to 17 Dec; Sentinel-1 every 12 days.

**Values must be realistic**
- Groundnut sown 1 Oct: NDVI rising from ~0.2 to ~0.7 over 8 weeks (S-curve), then flat.
- NDMI roughly 0.6 × NDVI − 0.2; NDRE ~0.55 × NDVI; EVI and SAVI slightly below NDVI.
- Soil moisture 0.10–0.40 m³/m³; rises after rain and after logged watering, decays over ~4–6 days; radar speckle noise.
- VH −22 to −14 dB, rising with crop growth; flooded paddy below −22 dB.
- Northeast-monsoon rain: a few multi-day events in Oct–Nov, dry spells between.
- Clouds: one fully cloudy date, two or three partly cloudy (cloud pixels = nodata).

**Stories the data must contain (to test every screen)**
1. One zone weakens from mid-November (NDVI −0.15, NDMI −0.08, drier soil) → drives the "weaker patch" claim.
2. One zone watered with no rain a couple of days before a radar pass → moisture jump → "Looks like it was watered" prompt.
3. Paddy neighbour flooded in October → LSWI > NDVI and standing-water pixels.
4. The latest optical date partly cloudy → "No clear image" handling.

## 6. Logging and storage
- Hosting: GitHub Pages (static). The repo is public, so no real names or numbers in code or data.
- Every user action is sent as a JSON row to a **Google Sheet via an Apps Script web app** (POST). Provide the Apps Script code and setup steps.
- Each row: timestamp, user id, farm id, screen, action, zone, value shown, answer, note, photo link (if any), app version.
- Photos: upload to a Google Drive folder through the same Apps Script; store the link in the row.
- If offline or the request fails: queue in localStorage and resend on next open.

## 7. Out of scope
Watering advice, fertilizer doses, disease or pest names, yield prediction, drone imagery, farmers drawing their own boundary, payments, native app, real-time data pipeline.

## 8. Done when
- Kamal can open the link on his phone, log in, see Home, Water, Crop claim, log a watering and send a photo, and each action appears as a row in the Google Sheet.
- Team view shows every layer for every date, per-zone stats, and the validation table.
- Swapping the generated files for real files with the same names needs no code change.
