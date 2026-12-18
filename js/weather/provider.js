// Weather provider layer. Each provider is a small adapter with the same shape, so it can be swapped later.
//
// Provider interface (every method resolves, never throws; failures come back as { ok:false, error }):
//   getDaily(lat, lon, { pastDays, forecastDays }) -> { ok, source, grid:{lat,lon}, rows:[DailyRow], error? }
//   getCurrent(lat, lon)                           -> { ok, source, row:CurrentRow, error? }
//   getNowcast(district)                           -> { ok, source, items:[NowcastItem], error? }
//
// DailyRow (one per local calendar day, Asia/Kolkata):
//   { date:'YYYY-MM-DD', rain_mm, tmax_c, tmin_c, kind:'past'|'forecast', source:'open-meteo'|..., grid_lat, grid_lon }
//   'past' days are model estimates (reanalysis/analysis), not rain-gauge readings.
// CurrentRow: { time_utc, time_local, temp_c, wind_kmh, source }
// NowcastItem: { district, category, label, valid_from_utc, valid_to_utc, source }   (official warnings; authoritative)

export function withTimeout(fetchFn, url, ms) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctl && ctl.abort(), ms);
  return fetchFn(url, ctl ? { signal: ctl.signal } : {}).finally(() => clearTimeout(timer));
}

// GET JSON with timeout and limited retries. Retries only on network errors, timeouts, 429 and 5xx.
export async function getJSONRetry(fetchFn, url, { timeoutMs = 8000, retries = 1, backoffMs = 800 } = {}) {
  let last = 'unknown error';
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const r = await withTimeout(fetchFn, url, timeoutMs);
      if (r.ok) return { ok: true, json: await r.json() };
      let body = ''; try { body = (await r.text()).slice(0, 200); } catch (e) {}
      last = `HTTP ${r.status}${body ? ': ' + body : ''}`;
      if (!(r.status === 429 || r.status >= 500)) return { ok: false, error: last, status: r.status };
    } catch (e) {
      last = e && e.name === 'AbortError' ? `timeout after ${timeoutMs} ms` : String((e && e.message) || e);
    }
    if (attempt < retries) await new Promise(res => setTimeout(res, backoffMs * (attempt + 1)));
  }
  return { ok: false, error: last };
}

// Tiny TTL cache over any Storage-like object (localStorage in the browser, a Map shim in tests).
export function makeCache(storage, prefix = 'nansei_wx_') {
  const mem = new Map();
  const st = storage || { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  return {
    get(key, now = Date.now()) {
      try {
        const raw = st.getItem(prefix + key); if (!raw) return null;
        const o = JSON.parse(raw);
        if (!o || o.exp < now) { st.removeItem(prefix + key); return null; }
        return o.val;
      } catch (e) { return null; }
    },
    set(key, val, ttlMs, now = Date.now()) {
      try { st.setItem(prefix + key, JSON.stringify({ exp: now + ttlMs, val })); } catch (e) { /* storage full: skip cache */ }
    }
  };
}

// Merge weather rows by date. File rows (the farm's weather_daily.csv: sample data or a future gauge/station feed)
// win over provider rows; provider 'past' rows fill the gaps. Forecast rows are never merged into history.
export function mergeDaily(fileRows, providerRows) {
  const byDate = new Map();
  (providerRows || []).filter(r => r.kind === 'past' && r.rain_mm != null).forEach(r => byDate.set(r.date, r));
  (fileRows || []).filter(r => r && r.date).forEach(r => byDate.set(r.date, { ...r, source: r.source || 'file' }));
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Centre of the farm boundary (bbox centre is enough for a ~10 km weather grid), rounded so the exact farm
// location is not sent to the weather service.
export function farmPoint(geojson, decimals = 2) {
  const f = geojson && (geojson.features || []).find(x => x.properties && x.properties.kind === 'farm');
  if (!f) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = c => { if (typeof c[0] === 'number') { minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]); minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]); } else c.forEach(walk); };
  walk(f.geometry.coordinates);
  const k = 10 ** decimals;
  return { lat: Math.round(((minY + maxY) / 2) * k) / k, lon: Math.round(((minX + maxX) / 2) * k) / k };
}

export function localToday(tz = 'Asia/Kolkata', now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
