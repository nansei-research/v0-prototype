// Open-Meteo adapter (https://open-meteo.com/en/docs). Free tier: no API key, non-commercial use only,
// ~10,000 calls/day. Values are model estimates for a grid cell (the response lat/lon is the cell centre,
// which can be a few km from the farm); they miss local showers. Treat as guidance, not gauge readings.
import { getJSONRetry, makeCache, localToday } from './provider.js';

const BASE = 'https://api.open-meteo.com/v1/forecast';
const TZ = 'Asia/Kolkata';

export function openMeteoUrl(lat, lon, { pastDays = 31, forecastDays = 7 } = {}) {
  const p = new URLSearchParams({
    latitude: String(lat), longitude: String(lon),
    daily: 'precipitation_sum,temperature_2m_max,temperature_2m_min',
    past_days: String(Math.max(0, Math.min(92, pastDays))),
    forecast_days: String(Math.max(1, Math.min(16, forecastDays))),
    timezone: TZ
  });
  return `${BASE}?${p}`;
}

// Turn an Open-Meteo daily response into DailyRows. Defensive: any missing/odd field -> error, never a throw.
export function normalizeDaily(json, today) {
  const d = json && json.daily;
  if (!d || !Array.isArray(d.time)) return { ok: false, error: 'unexpected response: no daily.time' };
  const units = (json.daily_units || {}).precipitation_sum;
  if (units && units !== 'mm') return { ok: false, error: `unexpected rain unit ${units}` };
  const col = k => (Array.isArray(d[k]) ? d[k] : []);
  const rain = col('precipitation_sum'), tmax = col('temperature_2m_max'), tmin = col('temperature_2m_min');
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const rows = d.time.map((date, i) => ({
    date, rain_mm: num(rain[i]), tmax_c: num(tmax[i]), tmin_c: num(tmin[i]),
    // today is still accumulating, so it counts as forecast, not history
    kind: date < today ? 'past' : 'forecast',
    source: 'open-meteo', grid_lat: num(json.latitude), grid_lon: num(json.longitude)
  }));
  return { ok: true, source: 'open-meteo', grid: { lat: num(json.latitude), lon: num(json.longitude) }, rows };
}

export function createOpenMeteoProvider({ fetchFn = globalThis.fetch?.bind(globalThis), storage = null,
  cacheMinutes = 180, timeoutMs = 8000, retries = 1, now = () => new Date() } = {}) {
  const cache = makeCache(storage);
  return {
    name: 'open-meteo',
    async getDaily(lat, lon, opts = {}) {
      if (!fetchFn) return { ok: false, source: 'open-meteo', error: 'fetch not available' };
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ok: false, source: 'open-meteo', error: 'bad coordinates' };
      const today = localToday(TZ, now());
      const url = openMeteoUrl(lat, lon, opts);
      const key = `om|${today}|${url}`;
      const hit = cache.get(key, now().getTime());
      if (hit) return { ...hit, cached: true };
      const res = await getJSONRetry(fetchFn, url, { timeoutMs, retries });
      if (!res.ok) return { ok: false, source: 'open-meteo', error: res.error };
      const out = normalizeDaily(res.json, today);
      if (out.ok) cache.set(key, out, cacheMinutes * 60000, now().getTime());
      return out.ok ? out : { ...out, source: 'open-meteo' };
    },
    async getCurrent() { return { ok: false, source: 'open-meteo', error: 'not used in v0' }; },
    async getNowcast() { return { ok: false, source: 'open-meteo', error: 'Open-Meteo has no official nowcasts; use IMD' }; }
  };
}
