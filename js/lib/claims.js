// Crop-claim engine and "looks watered" detector (owner: builder E). Pure functions, no DOM; runs in Node too.
// Rule: describe changes and comparisons only. No advice, no disease names.
// Self-contained on purpose (no imports) so Node can run dev/claims.test.mjs without a package.json.
function statsFor(zs, date, layer, area) { const x = zs && zs.stats && zs.stats[date] && zs.stats[date][layer]; return (x && x[area]) || null; }
function rainCovered(weather, d1, d2) {
  const have = new Set((weather || []).filter(w => w.rain_mm != null && !Number.isNaN(w.rain_mm)).map(w => w.date));
  for (let m = Date.parse(d1 + 'T00:00:00Z') + 86400000; m <= Date.parse(d2 + 'T00:00:00Z'); m += 86400000) {
    if (!have.has(new Date(m).toISOString().slice(0, 10))) return false;
  }
  return true;
}
function rainBetween(weather, d1, d2) { let s = 0; (weather || []).forEach(w => { if (w.date > d1 && w.date <= d2 && w.rain_mm != null) s += w.rain_mm; }); return Math.round(s * 10) / 10; }

const DAY = 86400000;
const ms = d => Date.parse(d + 'T00:00:00Z');
const iso = m => new Date(m).toISOString().slice(0, 10);
const r3 = x => (x == null ? null : Math.round(x * 1000) / 1000);

function s2Dates(farm) { return ((farm.manifest.sources.S2 || {}).dates || []).slice().sort((a, b) => a.date.localeCompare(b.date)); }
function s1Dates(farm) { return ((farm.manifest.sources.S1 || {}).dates || []).map(d => d.date).sort(); }
function mean(farm, date, layer, area) { const s = statsFor(farm.zoneStats, date, layer, area); return s && s.mean != null ? s.mean : null; }
function farmCrop(farm) {
  const f = farm.geojson && (farm.geojson.features || []).find(x => x.properties && x.properties.kind === 'farm');
  return ((f && f.properties.crop) || (farm.info && farm.info.crop) || '').toLowerCase();
}

export function weeklyClaim(farm, cfg) {
  const dates = s2Dates(farm);
  const latest = dates.length ? dates[dates.length - 1] : null;
  const clear = dates.filter(d => d.cloud_fraction_farm <= cfg.cloud_max_farm);
  const lastClear = clear.length ? clear[clear.length - 1].date : null;
  const cloudy = !!latest && latest.cloud_fraction_farm > cfg.cloud_max_farm;
  const base = { zone: null, vars: {}, image_date: lastClear, cloudy_latest: cloudy, last_clear_date: lastClear, values: {} };
  if (!lastClear) return { ...base, type: 'no_clear', text_key: 'claim_no_clear', image_date: null, values: { layer: 'NDVI' } };

  const zones = farm.zoneStats.zones;
  const D = lastClear;
  const fm = mean(farm, D, 'NDVI', 'FARM');

  // 1. paddy only
  if (farmCrop(farm) === 'paddy') {
    const lswi = mean(farm, D, 'NDMI_LSWI', 'FARM'), ndvi = fm;
    if (lswi != null && ndvi != null) {
      const flooded = lswi > ndvi;
      return { ...base, type: 'paddy', text_key: flooded ? 'claim_paddy_flooded' : 'claim_paddy_dry',
        values: { layer: 'NDMI_LSWI', lswi: r3(lswi), ndvi: r3(ndvi), flooded } };
    }
  }
  // 2. weaker zone: zone NDVI below the farm mean by the margin (weakest zone wins)
  let weak = null;
  zones.forEach(z => {
    const v = mean(farm, D, 'NDVI', z.zone_id);
    if (v != null && fm != null && fm - v >= cfg.weaker_zone_margin && (!weak || v < weak.v)) weak = { z, v };
  });
  if (weak) return { ...base, type: 'weaker_zone', zone: weak.z.zone_id, text_key: 'claim_weaker_zone', vars: { zone: weak.z.zone_name },
    values: { layer: 'NDVI', zone_ndvi: r3(weak.v), farm_ndvi: r3(fm), gap: r3(fm - weak.v) } };

  // reference date: the clear S2 date closest to compare_days earlier
  const target = ms(D) - cfg.compare_days * DAY;
  const prior = clear.filter(d => d.date < D).sort((a, b) => Math.abs(ms(a.date) - target) - Math.abs(ms(b.date) - target))[0];
  const P = prior ? prior.date : null;

  // 3. water short: leaf-water index falling while greenness is steady
  if (P) {
    let ws = null;
    zones.forEach(z => {
      const n0 = mean(farm, P, 'NDMI_LSWI', z.zone_id), n1 = mean(farm, D, 'NDMI_LSWI', z.zone_id);
      const v0 = mean(farm, P, 'NDVI', z.zone_id), v1 = mean(farm, D, 'NDVI', z.zone_id);
      if ([n0, n1, v0, v1].some(x => x == null)) return;
      const drop = n0 - n1;
      if (drop >= cfg.water_short_ndmi_drop && Math.abs(v1 - v0) <= cfg.water_short_ndvi_band && (!ws || drop > ws.drop)) ws = { z, drop, n0, n1, v0, v1 };
    });
    if (ws) return { ...base, type: 'water_short', zone: ws.z.zone_id, text_key: 'claim_water_short', vars: { zone: ws.z.zone_name },
      values: { layer: 'NDMI_LSWI', ndmi_before: r3(ws.n0), ndmi_now: r3(ws.n1), ndvi_before: r3(ws.v0), ndvi_now: r3(ws.v1), compare_date: P } };
  }
  // 4. trend, whole farm
  if (P && fm != null) {
    const before = mean(farm, P, 'NDVI', 'FARM');
    if (before != null) {
      const delta = fm - before;
      const dir = delta >= cfg.greener_delta ? 'greener' : delta <= -cfg.greener_delta ? 'less' : 'same';
      return { ...base, type: 'trend', text_key: 'claim_trend_' + dir, vars: { weeks: Math.round(cfg.compare_days / 7) },
        values: { layer: 'NDVI', ndvi_now: r3(fm), ndvi_before: r3(before), delta: r3(delta), compare_date: P } };
    }
  }
  return { ...base, type: 'no_clear', text_key: 'claim_no_clear', values: { layer: 'NDVI' } };
}

// Date a watering log refers to: JSON note.when if present, else ts.
function logDate(l) {
  try { const n = JSON.parse(l.note || '{}'); if (n && n.when) return String(n.when).slice(0, 10); } catch (e) {}
  return String(l.ts || '').slice(0, 10);
}

export function wateredPrompts(farm, wateringLogs, cfg) {
  const dates = s1Dates(farm), out = [];
  const logs = (wateringLogs || []).filter(l => (l.action === 'watering_log' || !l.action) && l.answer === 'watered');
  for (let i = 1; i < dates.length; i++) {
    const d1 = dates[i - 1], d2 = dates[i];
    // Rain is only "known" if the weather file has a value for every day in (d1, d2]. Missing weather must not
    // count as 0 mm, or every rain event would look like watering. When unknown, the farmer is asked the cause.
    const rainKnown = rainCovered(farm.weather, d1, d2);
    if (rainKnown && rainBetween(farm.weather, d1, d2) > cfg.watered_max_rain_mm) continue;
    farm.zoneStats.zones.forEach(z => {
      const a = mean(farm, d1, 'SOIL_MOISTURE', z.zone_id), b = mean(farm, d2, 'SOIL_MOISTURE', z.zone_id);
      if (a == null || b == null || r3(b - a) < cfg.watered_jump) return;   // r3: 0.25-0.20 is 0.0499999 in floating point
      const logged = logs.some(l => {
        const d = logDate(l);
        return d > d1 && d <= d2 && (!l.zone || l.zone === z.zone_id || l.zone === 'FARM');
      });
      if (!logged) out.push({ zone: z.zone_id, zone_name: z.zone_name, from_date: d1, to_date: d2, jump: r3(b - a), rain_known: rainKnown });
    });
  }
  return out;
}

// Plain-text reason for the Team view.
export function explain(c) {
  if (!c) return '';
  const v = c.values || {};
  const tail = ` Image ${c.image_date || 'none'}${c.cloudy_latest ? ' (latest image cloudy, used last clear date)' : ''}.`;
  switch (c.type) {
    case 'weaker_zone': return `Weaker zone: ${c.vars.zone} NDVI ${v.zone_ndvi} vs farm ${v.farm_ndvi} (gap ${v.gap}).` + tail;
    case 'water_short': return `Water short: ${c.vars.zone} LSWI ${v.ndmi_before} -> ${v.ndmi_now} while NDVI ${v.ndvi_before} -> ${v.ndvi_now} (vs ${v.compare_date}).` + tail;
    case 'trend': return `Trend: farm NDVI ${v.ndvi_before} (${v.compare_date}) -> ${v.ndvi_now}, change ${v.delta}.` + tail;
    case 'paddy': return `Paddy: LSWI ${v.lswi} vs NDVI ${v.ndvi} -> ${v.flooded ? 'flooded' : 'dry'}.` + tail;
    default: return 'No clear optical image available.';
  }
}

// Short machine summary for the log's value_shown field.
export function summary(c) {
  const v = c.values || {};
  const k = c.type === 'weaker_zone' ? `${c.zone}|${v.zone_ndvi}|farm ${v.farm_ndvi}` : c.type === 'water_short' ? `${c.zone}|${v.ndmi_now}|was ${v.ndmi_before}`
    : c.type === 'trend' ? `${v.delta}|${v.ndvi_now}` : c.type === 'paddy' ? `${v.flooded ? 'flooded' : 'dry'}|${v.lswi}|${v.ndvi}` : '';
  return `${c.type}|${k}`;
}
