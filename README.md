# Nansei farmer app, V0 prototype

A static phone web app for Nansei farm owners: see how your farm's soil moisture and crop look from satellite, confirm or correct what we show, log watering, send photos. A separate team view (`team.html`) shows every layer for validation. No build step: plain ES modules, with MapLibre GL 4.7.1, Turf 7.1.0 and geotiff.js 2.1.3 loaded from CDNs. Built on the [Nansei design system](design-system/DESIGN_SYSTEM.md) (tokens in `design-system/tokens.css`, components in `design-system/components.css`).

All data in the repo is generated sample data (`tools/make_sample_data.py`). There are no real farmer names, phone numbers or farm locations here.

## Run locally

```bash
python3 -m http.server 8000        # from this folder
# farmer app:  http://localhost:8000/
# team view:   http://localhost:8000/team.html
```

Needs internet for the CDN libraries, fonts, satellite tiles and (optionally) Open-Meteo rain.

## Demo login

**Live backend is on:** `APPS_SCRIPT_URL` in `js/config.js` points at the Google Apps Script web app, so logins are checked against the `Users` tab of the logs Sheet and every action and photo is sent there. To log in, the phone number must be in `Users` (columns `phone, user_id, farm_id, name, role, active`). For a test login add a row such as `9999999999, u_demo, demo01, Demo, tester, TRUE`. OTP is always `1234` (no SMS in the prototype).

**Demo mode** (no backend, logs stay in the browser under `localStorage` key `nansei_local_log`): set `APPS_SCRIPT_URL` to `''`. Then phone `9999999999`, OTP `1234`, any name.

## Tests

```bash
node dev/claims.test.mjs
node dev/watered.test.mjs
node dev/pixels.test.mjs
node dev/weather.test.mjs
python3 -m venv tools/.venv && tools/.venv/bin/pip install -r tools/requirements.txt   # once
tools/.venv/bin/python tools/check_sample_data.py
```

## Folder map

| Path | What |
|---|---|
| `index.html`, `js/app.js` | Farmer app shell and boot |
| `js/core/` | `router.js` (hash routes, bottom nav), `ui.js` (icons, chip, toast), `data.js`, `logger.js` (log rows, offline queue, photo upload), `store.js`, `moisture.js` |
| `js/screens/` | `login`, `home`, `water`, `crop`, `logwater`, `photo`, `updates` |
| `js/i18n/` | `index.js` (t, setLang, register), `core.js`, `water-crop.js`, `team.js` |
| `js/lib/` | `claims.js`, `pixels.js`, `map.js`, `chart.js` |
| `js/weather/`, `js/team/` | Rain provider; team view code |
| `css/` | `app.css` (layout glue), `water-crop.css`, `team.css`. Tokens only, no hex values |
| `design-system/` | Tokens, components, logo files, [DESIGN_SYSTEM.md](design-system/DESIGN_SYSTEM.md) |
| `data/` | Sample farm `demo01` (rasters, overlays, stats, weather, sample logs) |
| `tools/` | Sample-data generator, raw-to-derived converter, checks |
| `backend/` | Google Apps Script (`Code.gs`) and a local mock server, see `backend/SETUP.md` |
| `docs/` | `BUILD_BRIEF.md`, `PROTOTYPE_REQUIREMENTS.md`, `CONTRACT_v1.md` |
| `dev/` | Node tests |

## Languages

English and Tamil, toggled in the header and remembered. **The Tamil strings are machine-drafted and need review by a native Tamil speaker before real farmers use them.** Place names from the data (North-East, South, West) have Tamil labels in `js/i18n/core.js` (`zone_<name>` keys).

## Deploy (GitHub Pages)

1. Push the repo to GitHub. **GitHub Pages on the free plan requires a public repository**, so keep real names, phone numbers, farm locations and the team key out of the repo.
2. Settings, Pages, deploy from the `main` branch root. The app is then at `https://<user>.github.io/<repo>/`.
3. To log to a Google Sheet, follow `backend/SETUP.md` and put the web-app URL in `APPS_SCRIPT_URL` (`js/config.js`). Pilot phone numbers live only in the private Sheet tab. The team key is typed in at the team login and is never stored in the repo.
4. To use real satellite files instead of the sample data, replace the files in `data/farms/<farm_id>/` with the same names and formats (see `docs/CONTRACT_v1.md` section 3) and run `tools/build_derived.py`.
