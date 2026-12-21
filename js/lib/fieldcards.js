// fieldcards.js: which questions the farmer app asks (decided in the 19-21 Dec interview). Pure functions, no imports, so
// Node can load it in dev/cards.test.mjs. Thresholds come in as `cfg` (CROP_CHECKS / LOG_CFG in config.js).
//  - Water: two app-picked plots per reading (driest and wettest), answered Drier / About the same / Wetter.
//  - Crop: one patch per map (greenness, yellowing, water in leaves). A patch = at least `patch_min` neighbouring squares
//    that stand out as weaker than the rest of the farm. Young plots get no patches; a plot that has not greened up
//    `not_up_days` after sowing gets one "Has the crop come up?" card instead.
//  - Log: watering per plot per day; the latest row for a plot and day wins.

const DAY = 864e5;
const ms = d => Date.parse(String(d).slice(0, 10) + 'T00:00:00Z');
export const addDays = (d, n) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
const valid = (v, nodata) => v !== null && v !== undefined && Number.isFinite(v) && v !== nodata && v !== -9999;
function pct(sorted, p) {
  if (!sorted.length) return null;
  const k = (sorted.length - 1) * p, lo = Math.floor(k), hi = Math.ceil(k);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (k - lo);
}

// ---------------------------------------------------------------- Water: which two plots to ask about
// zones = [{zone_id, mean}] with mean on the 0..1 index (null = no reading). Returns up to 2: driest first, then wettest.
export function pickWaterPlots(zones) {
  const z = (zones || []).filter(x => Number.isFinite(x.mean)).slice().sort((a, b) => a.mean - b.mean);
  if (!z.length) return [];
  if (z.length === 1) return [{ ...z[0], pick: 'only' }];
  return [{ ...z[0], pick: 'driest' }, { ...z[z.length - 1], pick: 'wettest' }];
}

// Soil moisture word for a 0..1 wetness value (21 Dec): cuts = {b1, b2, b3, b4}, sorted so a typo in Settings cannot break it.
export const SOIL_WORDS = ['dry', 'somewhat_dry', 'moist', 'wet', 'very_wet'];
export function soilBand(v, cuts) {
  if (!Number.isFinite(v)) return null;
  const c = [cuts.b1, cuts.b2, cuts.b3, cuts.b4].map(Number).sort((a, b) => a - b);
  let i = 0; while (i < 4 && v >= c[i]) i++;
  return SOIL_WORDS[i];
}

// ---------------------------------------------------------------- Crop: growth stage of one plot
// series = [{date, mean}] plot-average greenness (NDVI) on clear dates, sorted or not. sown = 'YYYY-MM-DD' or ''.
// Returns {stage, days, base, latest, rise, check_from}:
//   'unknown'     no sowing date: greenness patches on; the other maps follow the canopy rule below. Fill the sheet.
//   'young'       greenness has not risen yet and it is less than not_up_days since sowing: no patches, a "too early" note
//   'not_up'      not risen although not_up_days have passed: ask "Has the crop come up?"
//   'growing'     risen; greenness patches on, yellowing and leaf-water not yet (canopy still open)
//   'established' risen and the plot's greenness has reached cfg.canopy_ndvi: all three maps
// canopy = true when the plot's recent greenness is at or above cfg.canopy_ndvi (21 Dec: the crop covers most of the
// ground, so leaf-water and yellowing read leaves rather than the soil between plants). Days since sowing do not matter.
// "Risen" compares with the plot's own start (the first clear reading from sowing on), not a crop curve we do not have.
// Clouds leave gaps and haze gives odd low readings, so the latest of the last two readings is used, not a strict rise.
export function plotStage(series, sown, today, cfg) {
  const recent = (series || []).filter(p => Number.isFinite(p.mean) && p.date <= today).sort((a, b) => a.date.localeCompare(b.date)).slice(-2);
  const canopy = recent.length > 0 && Math.max(...recent.map(p => p.mean)) >= cfg.canopy_ndvi;
  if (!sown) return { stage: 'unknown', days: null, canopy };
  const days = Math.round((ms(today) - ms(sown)) / DAY);
  const pts = (series || []).filter(p => Number.isFinite(p.mean) && p.date >= sown && p.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const check_from = addDays(sown, cfg.not_up_days);
  if (days < 0) return { stage: 'young', days, check_from, canopy: false };
  const base = pts.length ? pts[0].mean : null;
  const latest = pts.length > 1 ? Math.max(pts[pts.length - 1].mean, pts[pts.length - 2].mean) : null;
  const rise = base != null && latest != null ? latest - base : null;
  const risen = rise != null && rise >= cfg.green_rise;
  if (!risen) return { stage: days >= cfg.not_up_days && pts.length > 1 ? 'not_up' : 'young', days, base, latest, rise, check_from, canopy: false };
  return { stage: canopy ? 'established' : 'growing', days, base, latest, rise, check_from, canopy };
}
// Which maps may show patches for a plot: st = plotStage() result. Greenness once it has greened up; yellowing and
// leaf water only once the canopy covers the ground.
export function stageAllows(st, map) {
  if (st.stage === 'young' || st.stage === 'not_up') return false;
  return map === 'green' || !!st.canopy;
}

// Plot rows from the farm geojson + plot sheet: sowing date per zone (zone property `sown`, else the farm's `sown_date`).
export function sownOf(geojson, zoneId) {
  const fs = (geojson && geojson.features) || [];
  const z = fs.find(f => f.properties && f.properties.kind === 'zone' && f.properties.zone_id === zoneId);
  const farm = fs.find(f => f.properties && f.properties.kind === 'farm');
  return (z && (z.properties.sown || z.properties.sown_date)) || (farm && farm.properties.sown_date) || '';
}

// ---------------------------------------------------------------- Crop: weak patches on one map
// layer = {width, height, values, nodata}; allowed = Uint8Array (1 = this square may be part of a patch: inside the farm and
// in a plot old enough for this map). zoneOf = Array of zone ids per square (or null).
// A square is "weak" when it is among the lowest cfg.patch_share of the allowed squares on this map AND strictly below the
// farm's lower quarter (p25), so a perfectly even field has no weak squares. Farm-relative on purpose (21 Dec): no fixed
// gap in index units, which would mean different things on NDVI (about -1..1) and CI_RE (about 0..4).
// Weak squares that touch (side by side) form a patch; patches smaller than cfg.patch_min squares are dropped.
// Returns {stats:{count, median, p25, p75}, patches:[{squares:[i...], size, mean, depth, zone}]} strongest first.
export function findPatches(layer, allowed, zoneOf, cfg) {
  const { width: W, height: H, values, nodata } = layer;
  const ok = i => (!allowed || allowed[i] === 1) && valid(values[i], nodata);
  const vals = [];
  for (let i = 0; i < W * H; i++) if (ok(i)) vals.push(values[i]);
  vals.sort((a, b) => a - b);
  const stats = { count: vals.length, median: pct(vals, 0.5), p25: pct(vals, 0.25), p75: pct(vals, 0.75), cut: pct(vals, cfg.patch_share) };
  if (vals.length < Math.max(4, cfg.patch_min * 2)) return { stats, patches: [] };
  const weak = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (ok(i) && values[i] <= stats.cut && values[i] < stats.p25) weak[i] = 1;
  const seen = new Uint8Array(W * H), patches = [];
  for (let i = 0; i < W * H; i++) {
    if (!weak[i] || seen[i]) continue;
    const stack = [i], sq = []; seen[i] = 1;
    while (stack.length) {
      const k = stack.pop(); sq.push(k);
      const r = Math.floor(k / W), c = k % W;
      [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].forEach(([rr, cc]) => {
        if (rr < 0 || cc < 0 || rr >= H || cc >= W) return;
        const j = rr * W + cc;
        if (weak[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      });
    }
    if (sq.length < cfg.patch_min) continue;
    const mean = sq.reduce((s, k) => s + values[k], 0) / sq.length;
    const count = {};
    sq.forEach(k => { const z = zoneOf ? zoneOf[k] : null; if (z) count[z] = (count[z] || 0) + 1; });
    const zone = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
    patches.push({ squares: sq.sort((a, b) => a - b), size: sq.length, mean, depth: stats.median - mean, zone });
  }
  patches.sort((a, b) => b.size * b.depth - a.size * a.depth);
  return { stats, patches };
}
// Walkthrough 21 Dec (later): per plot, the plot's lowest `share` of squares, scattered or not (no patch shape needed).
// layer = {width, height, values, nodata}; inPlot = Uint8Array (1 = square belongs to this plot and may be counted).
// Returns {squares, cut, median, count}: squares at or below the plot's `share` percentile, and strictly below its median,
// so an even plot (all values equal) gets none. At least 1 square when the plot has any spread.
export function lowestSquares(layer, inPlot, share) {
  const { width: W, height: H, values, nodata } = layer, idx = [];
  for (let i = 0; i < W * H; i++) if ((!inPlot || inPlot[i] === 1) && valid(values[i], nodata)) idx.push(i);
  const vals = idx.map(i => values[i]).sort((a, b) => a - b);
  const median = pct(vals, 0.5), cut = pct(vals, share);
  if (!vals.length) return { squares: [], cut: null, median: null, count: 0 };
  let squares = idx.filter(i => values[i] <= cut && values[i] < median);
  if (!squares.length && vals[0] < median) squares = idx.filter(i => values[i] === vals[0]);
  return { squares, cut, median, count: vals.length };
}

// Short id for a patch, stable for the same squares on the same date: "<first square>+<size>".
export const patchKey = p => p ? p.squares[0] + '+' + p.size : '';

// ---------------------------------------------------------------- Log: watering per plot per day
// rows = log rows. Returns Map dayKey(farm, zone, day) -> latest row (by ts) for action watering_log with a note.when date.
export const dayKey = (farm, zone, day) => (farm || '') + '|' + (zone || 'FARM') + '|' + day;
export function latestDayRows(rows) {
  const out = new Map();
  (rows || []).filter(r => r.action === 'watering_log').forEach(r => {
    let n = {}; try { n = JSON.parse(r.note || '{}') || {}; } catch (e) { /* old row */ }
    const day = String(n.when || r.ts || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const k = dayKey(r.farm_id, r.zone, day), prev = out.get(k);
    if (!prev || String(r.ts) >= String(prev.ts)) out.set(k, { ...r, day, hours: n.hours || n.duration || '' });
  });
  return out;
}
// Team view: share of "Not sure" plot-days per farm over the last `days` days up to `today`.
// Returns [{farm_id, days, not_sure, share, flag}] for farms with any plot-day rows in the window.
export function notSureByFarm(rows, today, days, flagAbove) {
  const from = addDays(today, -days), by = {};
  latestDayRows(rows).forEach(r => {
    if (r.day <= from || r.day > today) return;
    const f = by[r.farm_id] || (by[r.farm_id] = { farm_id: r.farm_id, days: 0, not_sure: 0 });
    f.days++; if (r.answer === 'not_sure') f.not_sure++;
  });
  return Object.values(by).map(f => ({ ...f, share: f.days ? f.not_sure / f.days : 0, flag: f.days > 0 && f.not_sure / f.days > flagAbove }))
    .sort((a, b) => b.share - a.share);
}
