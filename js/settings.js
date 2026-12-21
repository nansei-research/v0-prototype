// Live thresholds (21 Dec): every placeholder number the team tunes, editable in the team view (Settings tab) without a
// code change. Stored by the backend (Apps Script: Script Property APP_SETTINGS; demo mode: this browser). The farmer app
// loads them before the first screen and keeps the last copy for offline use. Defaults stay in config.js / pixels.js;
// a stored value only overrides them, and is clamped to the range below.
import { APPS_SCRIPT_URL, CLAIMS, CROP_CHECKS, LOG_CFG, SOIL_BANDS } from './config.js';
import { HEAT } from './lib/pixels.js';

const OBJ = { claims: CLAIMS, crop: CROP_CHECKS, log: LOG_CFG, heat: HEAT, soil: SOIL_BANDS };
// [key, group, label, help, min, max, step]
export const SCHEMA = [
  ['soil.b1', 'Soil moisture', 'Dry | Somewhat dry', 'Soil moisture word cut-off on the 0–1 wetness index: below this the plot reads "Dry".', 0, 1, 0.01],
  ['soil.b2', 'Soil moisture', 'Somewhat dry | Moist', 'Below this (and above the previous cut-off): "Somewhat dry".', 0, 1, 0.01],
  ['soil.b3', 'Soil moisture', 'Moist | Wet', 'Below this: "Moist".', 0, 1, 0.01],
  ['soil.b4', 'Soil moisture', 'Wet | Very wet', 'Below this: "Wet"; at or above it: "Very wet".', 0, 1, 0.01],
  ['heat.even', 'Soil moisture', 'Farm "about even"', 'The Water headline says the farm is about even when its wettest and driest parts differ by less than this (0–1 wetness index).', 0, 0.5, 0.01],
  ['heat.same', 'Soil moisture', 'Plot "about the same"', 'A plot or spot counts as about the same as the rest of the farm when it is within this of the farm\'s middle value (0–1 wetness index; the app uses the larger of this and half the farm\'s spread).', 0, 0.5, 0.01],
  ['claims.watered_jump', 'Soil moisture', '"Looks watered" rise', 'Ask "This plot looks watered between … Right?" when a plot\'s soil reading rises by at least this between two radar passes (raw satellite units, not the 0–1 index).', 0, 1, 0.005],
  ['claims.watered_max_rain_mm', 'Soil moisture', '"Looks watered": rain limit (mm)', 'Do not ask if more rain than this fell between the two passes.', 0, 100, 0.5],
  ['crop.green_rise', 'Crop', 'Greened up: rise', 'A plot has greened up when its greenness (NDVI) is this much above its first clear reading after sowing.', 0, 0.6, 0.01],
  ['crop.not_up_days', 'Crop', '"Has the crop come up?" after (days)', 'Ask this many days after sowing if the plot has not greened up.', 5, 120, 1],
  ['crop.canopy_ndvi', 'Crop', 'Canopy covers the ground (NDVI)', 'Yellowing and leaf-water maps start for a plot once its greenness reaches this. Check against real full-grown crops once the pipeline review is done.', 0.1, 0.95, 0.01],
  ['crop.patch_share', 'Crop', 'Lowest share of each plot', 'On every crop map, each plot\'s lowest share of squares is outlined and asked about (0.10 = lowest 10%). Greenness squares are 10 m, yellowing and plant water stress 20 m.', 0.01, 0.5, 0.01],
  ['crop.growth_rules', 'Crop', 'Growth-stage rules (0 off, 1 on)', '1 = no crop questions on plots that have not greened up, "Has the crop come up?" after the days above, yellowing and plant water stress only once the canopy covers the ground. 0 = ask on every plot.', 0, 1, 1],
  ['claims.cloud_max_farm', 'Crop', 'Cloudy picture limit', 'A satellite picture is used only when less than this share of the farm is under cloud (0.5 = half).', 0, 1, 0.05],
  ['log.days_shown', 'Watering log', 'Days shown', 'How many days (today and earlier) the watering log asks about.', 1, 7, 1],
  ['log.not_sure_window_days', 'Watering log', '"Not sure" window (days)', 'Team view: look back this many days when counting "Not sure" watering days.', 1, 60, 1],
  ['log.not_sure_flag_above', 'Watering log', '"Not sure" flag above', 'Team view: flag a farm when more than this share of its plot-days are "Not sure".', 0, 1, 0.05],
].map(([key, group, label, help, min, max, step]) => ({ key, group, label, help, min, max, step }));

const get = k => { const [o, f] = k.split('.'); return OBJ[o][f]; };
const set = (k, v) => { const [o, f] = k.split('.'); OBJ[o][f] = v; };
export const DEFAULTS = Object.fromEntries(SCHEMA.map(s => [s.key, get(s.key)]));
export const current = () => Object.fromEntries(SCHEMA.map(s => [s.key, get(s.key)]));

// Clamp and keep only known numeric keys.
export function clean(obj) {
  const out = {};
  SCHEMA.forEach(s => {
    const v = Number(obj && obj[s.key]);
    if (obj && obj[s.key] !== '' && obj[s.key] != null && Number.isFinite(v)) out[s.key] = Math.min(s.max, Math.max(s.min, s.step >= 1 ? Math.round(v) : v));
  });
  return out;
}
// Defaults first, then the stored overrides.
export function apply(obj) { const c = clean(obj); SCHEMA.forEach(s => set(s.key, s.key in c ? c[s.key] : DEFAULTS[s.key])); return c; }

const CACHE = 'nansei_settings', DEMO = 'nansei_settings_demo';
function readLS(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }

// Farmer app and team view boot: last copy at once, then the backend's (max timeoutMs). Never throws.
export async function loadSettings(url = APPS_SCRIPT_URL, timeoutMs = 4000) {
  const cached = readLS(CACHE);
  if (cached) apply(cached.settings);
  if (!url) { const d = readLS(DEMO); apply(d ? d.settings : {}); return { source: 'demo', ...(d || {}) }; }
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'type=settings', { cache: 'no-cache', signal: ctl.signal });
    clearTimeout(timer);
    const j = await r.json();
    if (j && j.ok) { apply(j.settings || {}); writeLS(CACHE, { settings: j.settings || {}, updated: j.updated || '' }); return { source: 'live', settings: j.settings || {}, updated: j.updated || '' }; }
  } catch (e) { /* offline or old backend: keep the cached copy or the defaults */ }
  return { source: cached ? 'cache' : 'defaults', ...(cached || {}) };
}

// Team view: save (team key required by the backend). Returns the stored object.
export async function saveSettings(url, key, obj) {
  const settings = clean(obj), updated = new Date().toISOString();
  if (!url) { writeLS(DEMO, { settings, updated }); apply(settings); return { settings, updated }; }
  let j;
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ type: 'settings', key, settings }) });
    j = await r.json();
  } catch (e) { throw new Error('Not saved: could not reach the backend (' + e.message + ').'); }
  if (!j || !j.ok) throw new Error(j && j.error === 'forbidden' ? 'Not saved: wrong team key.' : j && j.error === 'unknown type' ? 'Not saved: the Apps Script needs the new version deployed.' : 'Not saved: ' + ((j && j.error) || 'backend error'));
  apply(j.settings); writeLS(CACHE, { settings: j.settings, updated: j.updated });
  return { settings: j.settings, updated: j.updated };
}
