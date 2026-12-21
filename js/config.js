// Prototype configuration. Empty APPS_SCRIPT_URL = demo mode (logs stay in this browser).
export const APP_VERSION = '0.1.0';
export const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyVuico49uXW3wV5-O30LlVrjVd3waWHmEp-0CT6zyQqh5qVaOi4qD_YCbIAPkEr_4m/exec';   // live backend; '' = demo mode
export const DEMO = { phone: '9999999999', password: 'demo1234', user_id: 'u_demo', farm_id: 'demo01' };
export const REPLY_PROMISE = {
  en: 'Kamal will reply within 24 hours',
  ta: 'கமல் 24 மணி நேரத்துக்குள் பதில் சொல்வார்'   // machine-drafted, needs native review
};
export const MOISTURE_BANDS = { dry_below: 0.18, wet_above: 0.32 };   // PLACEHOLDER until Kamal sets them (team view chart only)
// Soil moisture words on the farmer app (21 Dec): cut-offs on the 0..1 wetness index between Dry | Somewhat dry | Moist | Wet |
// Very wet. PLACEHOLDER equal fifths until the real range of Ragul's index is known; editable live in the team view Settings.
export const SOIL_BANDS = { b1: 0.2, b2: 0.4, b3: 0.6, b4: 0.8 };
export const CLAIMS = { cloud_max_farm: 0.5, compare_days: 21, greener_delta: 0.05,
  weaker_zone_margin: 0.08, water_short_ndmi_drop: 0.05, water_short_ndvi_band: 0.03,
  watered_jump: 0.05, watered_max_rain_mm: 2 };
// Home headline: a zone counts as "drier/wetter than the rest" when it differs from the mean of the other zones by at least this (m3/m3).
export const HEADLINE_DELTA = 0.04;
// Weather: provider for daily rain where the farm has no weather_daily.csv rows. Open-Meteo free tier = non-commercial only
// (check terms before any paid use). File rows always win over provider rows. pastDays max 92.
export const WEATHER = { provider: 'open-meteo', pastDays: 92, forecastDays: 7, cacheMinutes: 180, timeoutMs: 8000, retries: 1, coordDecimals: 2 };
// Crop checks (21 Dec interview). PLACEHOLDERS until Kamal sets them per crop. Greenness = NDVI plot average.
//  green_rise: NDVI rise over the plot's own first reading after sowing that counts as "greened up";
//  not_up_days: ask "Has the crop come up?" when not risen by then; canopy_ndvi: plot greenness (NDVI) at which the crop
//  covers most of the ground, so the yellowing and leaf-water maps start for that plot (21 Dec, replaces a 45-day wait);
//  patch_min: squares (10 m greenness, 20 m red-edge / leaf water) a patch needs; patch_share: each plot's lowest share of squares that is
//  outlined and asked about (21 Dec walkthrough: lowest 10% per plot); was: share of the farm's lowest squares on that map (farm-relative, so the same rule works on every index's scale; 21 Dec).
export const CROP_CHECKS = { green_rise: 0.08, not_up_days: 21, canopy_ndvi: 0.4, patch_min: 2, patch_share: 0.10, growth_rules: 0 };
// growth_rules: 1 = hide crop questions on young plots and ask "Has the crop come up?"; 0 = ask on every plot (walkthrough
// 21 Dec: show everything for now, turn the rules on later).
// Watering log: days shown, and the team-view flag when more than this share of plot-days are "Not sure" (placeholder).
export const LOG_CFG = { days_shown: 4, not_sure_window_days: 14, not_sure_flag_above: 0.5 };
