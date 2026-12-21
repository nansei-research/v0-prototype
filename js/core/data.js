// Loads one farm's derived files (contract section 3) and offers small helpers.
import { WEATHER, CLAIMS } from '../config.js';
import { createOpenMeteoProvider } from '../weather/openmeteo.js';
import { mergeDaily, farmPoint } from '../weather/provider.js';
async function getJSON(url, optional) {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return await r.json();
  } catch (e) { if (optional) return null; throw e; }
}
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  const head = lines.shift().split(',').map(s => s.trim());
  return lines.filter(Boolean).map(l => {
    const c = l.split(','); const o = {};
    head.forEach((h, i) => { o[h] = h === 'date' ? c[i].trim() : (c[i] === '' || c[i] === undefined ? null : Number(c[i])); });
    return o;
  });
}
export async function loadFarm(farmId) {
  let basePath = `data/farms/${farmId}/`, info = { farm_id: farmId, name: farmId, crop: '' };
  const list = await getJSON('data/farms.json', true);
  const hit = Array.isArray(list) && list.find(f => f.farm_id === farmId);
  if (hit) { info = hit; basePath = hit.path.endsWith('/') ? hit.path : hit.path + '/'; }
  const manifest = await getJSON(basePath + 'manifest.json');
  const [zoneStats, geojson, overlays, wtext] = await Promise.all([
    getJSON(basePath + manifest.zone_stats),
    getJSON(basePath + manifest.boundary, true),
    manifest.overlays ? getJSON(basePath + manifest.overlays, true) : null,
    fetch(basePath + manifest.weather).then(r => r.ok ? r.text() : '').catch(() => '')
  ]);
  const fileWeather = wtext ? parseCSV(wtext) : [];
  const { weather, weatherInfo } = await addProviderWeather(fileWeather, geojson);
  return { manifest, zoneStats, weather, weatherInfo, overlays, geojson, basePath, info };
}
// Fill days the farm's weather file doesn't cover with provider estimates (Open-Meteo). Never throws:
// if the provider fails, the app keeps the file rows and the "looks watered" rule treats missing days as rain unknown.
async function addProviderWeather(fileWeather, geojson) {
  const weatherInfo = { file_days: fileWeather.length, provider: null, provider_days: 0, forecast: [], error: null };
  const pt = WEATHER && WEATHER.provider === 'open-meteo' ? farmPoint(geojson, WEATHER.coordDecimals) : null;
  if (!pt) return { weather: fileWeather, weatherInfo };
  const storage = typeof localStorage !== 'undefined' ? localStorage : null;
  const res = await createOpenMeteoProvider({ storage, cacheMinutes: WEATHER.cacheMinutes, timeoutMs: WEATHER.timeoutMs, retries: WEATHER.retries })
    .getDaily(pt.lat, pt.lon, { pastDays: WEATHER.pastDays, forecastDays: WEATHER.forecastDays });
  weatherInfo.provider = 'open-meteo';
  if (!res.ok) { weatherInfo.error = res.error; console.warn('Weather provider unavailable:', res.error); return { weather: fileWeather, weatherInfo }; }
  const weather = mergeDaily(fileWeather, res.rows);
  weatherInfo.provider_days = weather.filter(r => r.source === 'open-meteo').length;
  weatherInfo.forecast = res.rows.filter(r => r.kind === 'forecast');
  weatherInfo.grid = res.grid;
  return { weather, weatherInfo };
}
export function latestDate(manifest, src) {
  const s = manifest && manifest.sources && manifest.sources[src];
  if (!s) return null;
  return s.last_date || (s.dates && s.dates.length ? s.dates[s.dates.length - 1].date : null);
}
// A "next reading" date only while it is still ahead (old files give dates already past: show nothing then).
export function upcoming(d) { return d && d >= new Date().toISOString().slice(0, 10) ? d : null; }
export function lastClearS2(manifest) {
  const s = manifest.sources.S2;
  if (!s) return null;
  if (s.last_clear_date) return s.last_clear_date;
  const clear = (s.dates || []).filter(d => d.cloud_fraction_farm <= CLAIMS.cloud_max_farm);
  return clear.length ? clear[clear.length - 1].date : null;
}
export function statsFor(zoneStats, date, layer, area) {
  const x = zoneStats && zoneStats.stats && zoneStats.stats[date] && zoneStats.stats[date][layer];
  return (x && x[area]) || null;
}
export function seriesFor(zoneStats, layer, area) {
  const out = [];
  Object.keys((zoneStats && zoneStats.stats) || {}).sort().forEach(date => {
    const x = zoneStats.stats[date][layer];
    if (x && x[area]) out.push({ date, mean: x[area].mean, min: x[area].min, max: x[area].max, valid_fraction: x[area].valid_fraction });
  });
  return out;
}
// Sum of rain_mm for d1 < date <= d2 (ISO strings compare correctly).
export function rainBetween(weather, d1, d2) {
  let s = 0;
  (weather || []).forEach(w => { if (w.date > d1 && w.date <= d2 && w.rain_mm != null) s += w.rain_mm; });
  return Math.round(s * 10) / 10;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(iso) {
  if (!iso) return '';
  const p = String(iso).slice(0, 10).split('-');
  return `${parseInt(p[2], 10)} ${MON[parseInt(p[1], 10) - 1]}`;
}
