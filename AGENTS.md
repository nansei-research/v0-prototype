# AGENTS.md

Instructions for AI coding agents (Claude Code, Cursor, Codex). `CLAUDE.md` imports this file; edit here only.

## Project
Nansei farmer app, V0 prototype: a static phone web app where farm owners see soil moisture and crop from satellite, confirm or correct it, log watering and send photos. `team.html` is the internal validation view. Plain ES modules, no build step; MapLibre GL, Turf and geotiff.js from CDNs. Backend is Google Apps Script (`backend/`). Folder map: see README.md.

## Commands
- Farm from KML + plot sheet: `python3 tools/kml_to_farm.py --kml <file> --plots <sheet.csv> --farm-id f01` (then `tools/build_derived.py`)
- Run: `python3 -m http.server 8000` → http://localhost:8000/ (farmer) and /team.html (team)
- Demo login (when `APPS_SCRIPT_URL` in `js/config.js` is empty): phone `9999999999`, password `demo1234`
- Tests: `node dev/claims.test.mjs && node dev/watered.test.mjs && node dev/pixels.test.mjs && node dev/weather.test.mjs && node dev/heat.test.mjs && node dev/cards.test.mjs && node dev/farms.test.mjs && node dev/area.test.mjs && node dev/backend.test.mjs`
- Sample-data check (once: `python3 -m venv tools/.venv && tools/.venv/bin/pip install -r tools/requirements.txt`): `tools/.venv/bin/python tools/check_sample_data.py`
- No linter or type-checker is set up.

## Rules
- **No real personal data in the repo**: no farmer names, phone numbers, farm locations, or the team key. Sample data comes from `tools/make_sample_data.py`.
- Data files follow `docs/CONTRACT_v1.md`; change the contract doc in the same PR as any format change.
- Every user-visible string goes in `js/i18n/` in English **and** Tamil. Tamil is machine-drafted and needs native review, so flag new Tamil strings in the PR.
- Every user action is logged via `js/core/logger.js` and must work offline (queued).

## Design system
Read `design-system/DESIGN_SYSTEM.md` sections 1, 3, 6 and 9 before any UI work, and run its section 9 checklist before finishing.
- Only `var(--ns-…)` tokens and `ns-` classes; no hex colours, font names or px font sizes in `css/` or `js/`.
- Moisture status = Dry/OK/Wet with colour + word + icon. No index names (NDVI etc.) on farmer screens.
- One main action per screen. Body text ≥ 17 px, tap targets ≥ 48 px, no horizontal scroll at 360 px.

## Team skills (`.agents/skills/`, linked into `.claude/` and `.cursor/`)
- Change bigger than a small fix → `spec-to-plan`
- Any UI work → `design-system`
- Bug or failing test → `debug-root-cause`; writing tests → `test-strategy`
- Before a PR → `pr-ready`; reviewing → `code-review`
- Hard-to-reverse choice → `decision-record`
- Source and updates: https://github.com/nansei-research/agent-skills (`bash install.sh <this repo> --update`). Don't edit skills here; change them upstream.

## Working agreements
- Run the tests before saying a task is done; report failures honestly.
- Don't commit, push or open PRs unless asked.
- Keep changes scoped; propose unrelated refactors separately.
