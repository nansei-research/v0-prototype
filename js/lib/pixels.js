// pixels.js: farm pixel maps (builder H). Reads the RAW GeoTIFFs in the browser (geotiff.js, global `GeoTIFF`),
// paints one canvas pixel per raster pixel, clipped to the farm boundary, and classifies values.
// No imports on purpose: Node loads it via a data: URL in dev/pixels.test.mjs. Callers pass MOISTURE_BANDS in.
// Browser-only parts: loadBand(), toDataURL(). Everything else is pure.

export const PIXEL_ALPHA = 200;                 // ~78% opaque so the field underneath still shows a little
export const GEOTIFF_CDN = 'https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js';
const DEFAULT_NODATA = -9999;
// Contract section 3 band order, used when a file carries no band descriptions.
export const CONTRACT_BANDS = {
  S2: ['NDVI', 'NDMI_LSWI', 'NDRE', 'EVI', 'SAVI', 'CLOUD_MASK'],
  S1: ['SOIL_MOISTURE', 'VH_dB', 'STANDING_WATER']
};
// Colours come from the design-system tokens (design-system/tokens.css), read at runtime; the hex values are the
// tokens' own values so Node tests (no document) still work. Darker = further into the class.
const MOISTURE_SPAN = 0.08;                     // m3/m3 beyond a band edge where the darkest shade is reached
const FALLBACK = {
  '--ns-data-dry-1': '#D8BDA2', '--ns-data-dry-2': '#9A6428', '--ns-data-dry-3': '#5B3B22',
  '--ns-data-ok-1': '#D1E8CB', '--ns-data-ok-2': '#B4D9A9', '--ns-data-ok-3': '#1E7B3B',
  '--ns-data-wet-1': '#A8C9DB', '--ns-data-wet-2': '#3673A1', '--ns-data-wet-3': '#325B88',
  '--ns-data-green-1': '#EDE1D1', '--ns-data-green-2': '#B4D9A9', '--ns-data-green-3': '#255430',
  '--ns-dry': '#9A6428', '--ns-ok': '#1E7B3B', '--ns-wet': '#3673A1'
};
export function token(name) {
  try {
    if (typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    }
  } catch (e) { /* fall through */ }
  return FALLBACK[name];
}
let PAL = null;
function pal() {
  if (PAL) return PAL;
  const g = n => [1, 2, 3].map(i => token(`--ns-data-${n}-${i}`));
  const p = { dry: g('dry'), ok: g('ok'), wet: g('wet'), green: g('green') };
  if (typeof document !== 'undefined') PAL = p;
  return p;
}
export const GREEN_RAMP = FALLBACK && ['--ns-data-green-1', '--ns-data-green-2', '--ns-data-green-3'].map(n => FALLBACK[n]);   // fallback values; use greenRamp() in the browser
export const greenRamp = () => pal().green.slice();

// ---------------------------------------------------------------- geometry
export function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// rings[0] = outer ring, the rest are holes.
export function pointInPolygon(x, y, rings) {
  if (!rings || !rings.length || !pointInRing(x, y, rings[0])) return false;
  for (let k = 1; k < rings.length; k++) if (pointInRing(x, y, rings[k])) return false;
  return true;
}
function polysOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}
// Farm boundary as an array of polygons (each an array of rings).
export function farmPolygons(geojson) {
  const f = geojson && (geojson.features || []).find(x => x.properties && x.properties.kind === 'farm');
  return f ? polysOf(f.geometry) : [];
}
export function inAnyPolygon(x, y, polys) { return polys.some(p => pointInPolygon(x, y, p)); }
// zone_id of the zone polygon containing the point, or null.
export function zoneAt(geojson, x, y) {
  const z = geojson && (geojson.features || []).find(f => f.properties && f.properties.kind === 'zone' && inAnyPolygon(x, y, polysOf(f.geometry)));
  return z ? z.properties.zone_id : null;
}

// ---------------------------------------------------------------- grid helpers
// grid = {width, height, bounds:[TL,TR,BR,BL]}
export function gridGeo(grid) {
  const b = grid.bounds;
  const west = b[0][0], north = b[0][1], east = b[1][0], south = b[2][1];
  return { west, east, north, south, dx: (east - west) / grid.width, dy: (north - south) / grid.height };
}
export function pixelCenter(grid, col, row) {
  const g = gridGeo(grid);
  return [g.west + (col + 0.5) * g.dx, g.north - (row + 0.5) * g.dy];
}
// 1 where the pixel CENTRE lies inside the farm polygon(s).
export function insideMask(grid, polys) {
  const m = new Uint8Array(grid.width * grid.height);
  for (let r = 0; r < grid.height; r++) for (let c = 0; c < grid.width; c++) {
    const [x, y] = pixelCenter(grid, c, r);
    if (inAnyPolygon(x, y, polys)) m[r * grid.width + c] = 1;
  }
  return m;
}
export function isValid(v, nodata) {
  return v !== null && v !== undefined && Number.isFinite(v) && v !== nodata && v !== DEFAULT_NODATA;
}
// Tapped point -> pixel. Returns null when outside the grid.
export function pixelAt(layer, lngLat) {
  const lng = Array.isArray(lngLat) ? lngLat[0] : lngLat.lng, lat = Array.isArray(lngLat) ? lngLat[1] : lngLat.lat;
  const g = gridGeo(layer);
  const col = Math.floor((lng - g.west) / g.dx), row = Math.floor((g.north - lat) / g.dy);
  if (col < 0 || row < 0 || col >= layer.width || row >= layer.height) return null;
  const i = row * layer.width + col, value = layer.values[i];
  const inside = layer.inside ? layer.inside[i] === 1 : true;
  const valid = inside && isValid(value, layer.nodata);
  return { col, row, value: valid ? value : null, inside, valid, center: pixelCenter(layer, col, row),
    cls: valid && layer.classOf ? layer.classOf(value) : null };
}
// Corner ring of one pixel square, for outlining a tapped pixel.
export function pixelRing(grid, col, row) {
  const g = gridGeo(grid), x0 = g.west + col * g.dx, y0 = g.north - row * g.dy;
  return [[x0, y0], [x0 + g.dx, y0], [x0 + g.dx, y0 - g.dy], [x0, y0 - g.dy], [x0, y0]];
}

// Outer edge of a group of squares (a crop patch) as MultiLineString coordinates: only the sides that do not touch
// another square of the group, so the outline goes round the patch instead of drawing every square.
export function patchOutline(grid, squares) {
  const set = new Set(squares), W = grid.width, g = gridGeo(grid), out = [];
  squares.forEach(i => {
    const r = Math.floor(i / W), c = i % W, x0 = g.west + c * g.dx, y0 = g.north - r * g.dy, x1 = x0 + g.dx, y1 = y0 - g.dy;
    if (r === 0 || !set.has(i - W)) out.push([[x0, y0], [x1, y0]]);
    if (!set.has(i + W)) out.push([[x0, y1], [x1, y1]]);
    if (c === 0 || !set.has(i - 1)) out.push([[x0, y0], [x0, y1]]);
    if (c === W - 1 || !set.has(i + 1)) out.push([[x1, y0], [x1, y1]]);
  });
  return out;
}

// ---------------------------------------------------------------- colours
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
// f in 0..1 along a list of hex stops -> [r,g,b].
function ramp(stops, f) {
  f = clamp01(f) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  return mix(hex(stops[i]), hex(stops[i + 1]), f - i);
}
export function classifyMoisture(v, bands) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return null;
  v = Number(v);
  if (v < bands.dry_below) return 'dry';
  if (v > bands.wet_above) return 'wet';
  return 'ok';
}
// [r,g,b] for a moisture value; the class always matches the Dry / OK / Wet chips.
export function moistureColor(v, bands) {
  const c = classifyMoisture(v, bands);
  const P = pal();
  if (c === 'dry') return ramp(P.dry, clamp01((bands.dry_below - v) / MOISTURE_SPAN));
  if (c === 'wet') return ramp(P.wet, clamp01((v - bands.wet_above) / MOISTURE_SPAN));
  if (c === 'ok') return ramp(P.ok, clamp01((v - bands.dry_below) / (bands.wet_above - bands.dry_below)));
  return null;
}
// f in 0..1 -> [r,g,b] on the greenness ramp.
export function greenColor(f) { return ramp(pal().green, f); }
// Strong status colours (legend squares, icons): --ns-dry / --ns-ok / --ns-wet.
export const MOISTURE_SWATCH = { get dry() { return token('--ns-dry'); }, get ok() { return token('--ns-ok'); }, get wet() { return token('--ns-wet'); } };

export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const k = (sorted.length - 1) * p, lo = Math.floor(k), hi = Math.ceil(k);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (k - lo);
}

// ---------------------------------------------------------------- render: moisture
// layer: {width,height,values,nodata,inside,bounds}. Returns {rgba, classes, counts, total, shares, centroids, farmCenter, half}.
// Pixels outside the farm, nodata and cloud stay fully transparent.
export function buildMoisture(layer, bands, alpha = PIXEL_ALPHA) {
  const n = layer.width * layer.height, rgba = new Uint8ClampedArray(n * 4), classes = new Uint8Array(n);
  const counts = { dry: 0, ok: 0, wet: 0 }, sum = { dry: [0, 0], ok: [0, 0], wet: [0, 0] };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, total = 0;
  const code = { dry: 1, ok: 2, wet: 3 };
  for (let r = 0; r < layer.height; r++) for (let c = 0; c < layer.width; c++) {
    const i = r * layer.width + c;
    if (layer.inside && !layer.inside[i]) continue;
    const v = layer.values[i];
    if (!isValid(v, layer.nodata)) continue;
    const col = moistureColor(v, bands), cls = classifyMoisture(v, bands);
    rgba[i * 4] = col[0]; rgba[i * 4 + 1] = col[1]; rgba[i * 4 + 2] = col[2]; rgba[i * 4 + 3] = alpha;
    classes[i] = code[cls]; counts[cls]++; total++;
    const [x, y] = pixelCenter(layer, c, r);
    sum[cls][0] += x; sum[cls][1] += y;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const shares = { dry: 0, ok: 0, wet: 0 }, centroids = {};
  ['dry', 'ok', 'wet'].forEach(k => {
    shares[k] = total ? counts[k] / total : 0;
    centroids[k] = counts[k] ? { lon: sum[k][0] / counts[k], lat: sum[k][1] / counts[k] } : null;
  });
  layer.classOf = v => classifyMoisture(v, bands);
  return { rgba, classes, counts, total, shares, centroids,
    farmCenter: total ? { lon: (x0 + x1) / 2, lat: (y0 + y1) / 2 } : null,
    half: total ? { x: Math.max((x1 - x0) / 2, 1e-12), y: Math.max((y1 - y0) / 2, 1e-12) } : null };
}

// ---------------------------------------------------------------- render: greenness (relative inside the farm)
export function buildGreenness(layer, alpha = PIXEL_ALPHA) {
  const vals = [];
  const ok = i => (!layer.inside || layer.inside[i]) && isValid(layer.values[i], layer.nodata);
  for (let i = 0; i < layer.width * layer.height; i++) if (ok(i)) vals.push(layer.values[i]);
  vals.sort((a, b) => a - b);
  const stats = { count: vals.length, p5: percentile(vals, 0.05), p25: percentile(vals, 0.25), p75: percentile(vals, 0.75), p95: percentile(vals, 0.95),
    mean: vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null };
  const rgba = new Uint8ClampedArray(layer.width * layer.height * 4);
  if (vals.length) {
    const span = stats.p95 - stats.p5;
    for (let i = 0; i < layer.width * layer.height; i++) {
      if (!ok(i)) continue;
      const f = span > 1e-9 ? (layer.values[i] - stats.p5) / span : 0.5, c = greenColor(f);
      rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = alpha;
    }
  }
  layer.classOf = v => greenClass(v, stats);
  return { rgba, stats };
}
// Same as buildGreenness but for any of the three crop maps (21 Dec): colour stops (hex) low -> high, and an optional mask
// (1 = paint; 0 = leave blank, e.g. plots too young for the yellowing and leaf-water maps). Scale = p5..p95 of painted squares.
export function buildRelative(layer, stops, mask = null, alpha = PIXEL_ALPHA) {
  const ok = i => (!layer.inside || layer.inside[i]) && (!mask || mask[i] === 1) && isValid(layer.values[i], layer.nodata);
  const vals = [];
  for (let i = 0; i < layer.width * layer.height; i++) if (ok(i)) vals.push(layer.values[i]);
  vals.sort((a, b) => a - b);
  const stats = { count: vals.length, p5: percentile(vals, 0.05), p25: percentile(vals, 0.25), median: percentile(vals, 0.5), p75: percentile(vals, 0.75), p95: percentile(vals, 0.95) };
  const rgba = new Uint8ClampedArray(layer.width * layer.height * 4);
  if (vals.length) {
    const span = stats.p95 - stats.p5;
    for (let i = 0; i < layer.width * layer.height; i++) {
      if (!ok(i)) continue;
      const c = ramp(stops, span > 1e-9 ? (layer.values[i] - stats.p5) / span : 0.5);
      rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = alpha;
    }
  }
  layer.classOf = v => greenClass(v, stats);
  return { rgba, stats, ok };
}
// Colour of one value on the same p5..p95 scale (plot pictures).
export function relativeColor(v, stats, stops) {
  if (!stats || !stats.count || !Number.isFinite(v)) return null;
  const span = stats.p95 - stats.p5;
  return ramp(stops, span > 1e-9 ? (v - stats.p5) / span : 0.5);
}
// 'less' | 'avg' | 'more' relative to the farm's own pixels (bottom / middle half / top quarter-ish split on p25 and p75).
export function greenClass(v, stats) {
  if (!stats || stats.count === 0 || !Number.isFinite(v)) return null;
  if (v < stats.p25) return 'less';
  if (v > stats.p75) return 'more';
  return 'avg';
}

// ---------------------------------------------------------------- plain-words summary
const OCT = ['e', 'ne', 'n', 'nw', 'w', 'sw', 's', 'se'];
// Direction of the dry (or wet) pixels' centroid from the farm centre: one of n/ne/e/se/s/sw/w/nw, or null when
// they sit near the middle (no honest direction to give).
export function directionOf(centroid, center, half, minOffset = 0.25) {
  if (!centroid || !center || !half) return null;
  const nx = (centroid.lon - center.lon) / half.x, ny = (centroid.lat - center.lat) / half.y;   // north = +y
  if (Math.hypot(nx, ny) < minOffset) return null;
  const deg = (Math.atan2(ny, nx) * 180) / Math.PI;                     // 0 = east, 90 = north
  return OCT[Math.round(((deg + 360) % 360) / 45) % 8];
}
// Share -> wording bucket (sentence-start phrases live in i18n as frac_<key>).
export function fracKey(share) {
  if (share >= 0.95) return 'all';
  if (share >= 0.8) return 'almost';
  if (share >= 0.6) return 'most';
  if (share >= 0.42) return 'half';
  if (share >= 0.28) return 'third';
  if (share >= 0.2) return 'quarter';
  if (share >= 0.1) return 'some';
  return null;
}
// res = buildMoisture() result. Returns {main:'dry'|'wet'|'ok', frac, dir, share}.
export function summarise(res) {
  if (!res || !res.total) return null;
  const { dry, wet } = res.shares;
  const main = Math.max(dry, wet) >= 0.1 ? (dry >= wet ? 'dry' : 'wet') : 'ok';
  if (main === 'ok') return { main, frac: null, dir: null, share: res.shares.ok };
  const share = res.shares[main], frac = fracKey(share);
  const dir = share >= 0.6 ? null : directionOf(res.centroids[main], res.farmCenter, res.half);
  return { main, frac, dir, share };
}

// ---------------------------------------------------------------- moisture heat map (farmer app, decided 19 Dec)
// The satellite output is a backscatter-based index, not calibrated soil moisture (no m3/m3 until it is calibrated
// against field readings). The farmer app shows a unitless WETNESS INDEX 0..1 on a continuous drier -> wetter ramp:
// 0 = the driest value on this farm in the last 30 days of readings, 1 = the wettest. The same scale is used for the map,
// the plots and the 30-day line, so colours and numbers can be compared across dates. No Dry / OK / Wet classes.
export const INDEX_DAYS = 30;        // window that fixes the 0..1 scale
export const HEAT_EVEN = 0.10;       // index: p95 - p5 below this = "about even across the farm" (placeholder, tune with Kamal)
export const HEAT_SAME = 0.07;       // index: a spot within this of the farm median counts as "about the same" (at least)
// Live values (21 Dec): the team view can change these; js/settings.js writes into this object. Defaults above.
export const HEAT = { even: HEAT_EVEN, same: HEAT_SAME };
const HEAT_FALLBACK = ['#9A6428', '#D8BDA2', '#EDE1D1', '#A8C9DB', '#3673A1'];
const HEAT_TOKENS = ['--ns-data-dry-2', '--ns-data-dry-1', '--ns-data-green-1', '--ns-data-wet-1', '--ns-data-wet-2'];
export function heatStops() { return HEAT_TOKENS.map((n, i) => token(n) || HEAT_FALLBACK[i]); }
export function heatColor(f) { return ramp(heatStops(), f); }

const addDaysIso = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// Index scale {lo, hi} in raw units from the farm's readings in the INDEX_DAYS before `date` (plus the reading just before
// that window, which the 30-day line also draws). zoneStats = farm.zoneStats; uses the FARM min / max of each reading.
export function indexScale(zoneStats, date, layer = 'SOIL_MOISTURE', days = INDEX_DAYS) {
  const st = (zoneStats && zoneStats.stats) || {}, from = addDaysIso(date, -days);
  const dates = Object.keys(st).sort().filter(d => d <= date && st[d][layer] && st[d][layer].FARM && Number.isFinite(st[d][layer].FARM.min));
  const i = dates.findIndex(d => d >= from);
  const use = i < 0 ? dates.slice(-1) : dates.slice(Math.max(0, i - 1));
  if (!use.length) return null;
  let lo = Math.min(...use.map(d => st[d][layer].FARM.min)), hi = Math.max(...use.map(d => st[d][layer].FARM.max));
  if (!(hi - lo > 1e-9)) { lo -= 0.5; hi += 0.5; }   // flat history: put it in the middle
  return { lo, hi };
}
// Raw value -> index 0..1 (clamped). null for missing values.
export function toIndex(v, scale) {
  if (!scale || !Number.isFinite(v)) return null;
  return Math.min(1, Math.max(0, (v - scale.lo) / (scale.hi - scale.lo)));
}
// Copy of a band layer with values turned into the index (nodata kept). raw values stay in .raw.
export function indexLayer(layer, scale) {
  const values = new Float32Array(layer.values.length);
  for (let i = 0; i < values.length; i++) {
    const v = layer.values[i];
    values[i] = isValid(v, layer.nodata) ? toIndex(v, scale) : (layer.nodata != null ? layer.nodata : DEFAULT_NODATA);
  }
  return { ...layer, values, raw: layer.values, scale };
}

// Sorted valid values inside the farm -> {count, min, max, mean, p5, p25, median, p75, p95}.
export function heatStats(layer) {
  const vals = [];
  for (let i = 0; i < layer.width * layer.height; i++) {
    if (layer.inside && !layer.inside[i]) continue;
    if (isValid(layer.values[i], layer.nodata)) vals.push(layer.values[i]);
  }
  vals.sort((a, b) => a - b);
  if (!vals.length) return { count: 0 };
  return { count: vals.length, min: vals[0], max: vals[vals.length - 1], mean: vals.reduce((s, v) => s + v, 0) / vals.length,
    p5: percentile(vals, 0.05), p25: percentile(vals, 0.25), median: percentile(vals, 0.5), p75: percentile(vals, 0.75), p95: percentile(vals, 0.95) };
}
// A spot compared with the rest of the farm: 'drier' | 'same' | 'wetter'.
export function relativeOf(v, stats) {
  if (!stats || !stats.count || !Number.isFinite(v)) return null;
  const d = Math.max(HEAT.same, (stats.p75 - stats.p25) / 2);
  if (v < stats.median - d) return 'drier';
  if (v > stats.median + d) return 'wetter';
  return 'same';
}
// Paints the heat map from an INDEX layer (values 0..1, see indexLayer). Returns {rgba, stats, even, dryDir, wetDir};
// dryDir / wetDir = where the driest and wettest quarter of the farm sit (n/ne/.../nw, or null when in the middle).
export function buildMoistureHeat(layer, alpha = PIXEL_ALPHA) {
  const stats = heatStats(layer);
  const n = layer.width * layer.height, rgba = new Uint8ClampedArray(n * 4);
  layer.classOf = v => relativeOf(v, stats);
  if (!stats.count) return { rgba, stats, even: null, dryDir: null, wetDir: null };
  const acc = { dry: [0, 0, 0], wet: [0, 0, 0] };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let r = 0; r < layer.height; r++) for (let c = 0; c < layer.width; c++) {
    const i = r * layer.width + c;
    if (layer.inside && !layer.inside[i]) continue;
    const v = layer.values[i];
    if (!isValid(v, layer.nodata)) continue;
    const col = heatColor(v);
    rgba[i * 4] = col[0]; rgba[i * 4 + 1] = col[1]; rgba[i * 4 + 2] = col[2]; rgba[i * 4 + 3] = alpha;
    const [x, y] = pixelCenter(layer, c, r);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (v <= stats.p25) { acc.dry[0] += x; acc.dry[1] += y; acc.dry[2]++; }
    if (v >= stats.p75) { acc.wet[0] += x; acc.wet[1] += y; acc.wet[2]++; }
  }
  const center = { lon: (x0 + x1) / 2, lat: (y0 + y1) / 2 }, half = { x: Math.max((x1 - x0) / 2, 1e-12), y: Math.max((y1 - y0) / 2, 1e-12) };
  const cen = a => (a[2] ? { lon: a[0] / a[2], lat: a[1] / a[2] } : null);
  const even = stats.p95 - stats.p5 < HEAT.even;
  return { rgba, stats, even,
    dryDir: even ? null : directionOf(cen(acc.dry), center, half),
    wetDir: even ? null : directionOf(cen(acc.wet), center, half) };
}
// Index with two decimals.
export const fmtIdx = v => (Number.isFinite(v) ? v.toFixed(2) : '');

// ---------------------------------------------------------------- browser only
// Paints the pixels as crisp squares. With clip = {grid, polys} the squares are scaled up (nearest-neighbour) and cut
// along the farm boundary, so squares that straddle the edge do not poke out of the farm.
export function toDataURL(rgba, width, height, clip) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  c.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
  if (!clip || !clip.polys || !clip.polys.length) return c.toDataURL('image/png');
  let k = Math.max(1, Math.min(16, Math.floor(2048 / Math.max(width, height))));
  // MapLibre 4.7.1 draws a square power-of-two image (e.g. 256 x 256, farm f04) as solid black: use one step smaller.
  const side = width * k;
  if (width === height && k > 1 && (side & (side - 1)) === 0) k -= 1;
  const big = document.createElement('canvas');
  big.width = width * k; big.height = height * k;
  const g = big.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(c, 0, 0, big.width, big.height);
  if (clip.cloud) {                               // squares hidden by cloud: striped, so they never look like bare ground
    g.save(); g.beginPath();
    clip.cloud.forEach((v, i) => { if (v) g.rect((i % width) * k, Math.floor(i / width) * k, k, k); });
    g.clip();
    g.fillStyle = token('--ns-surface'); g.fillRect(0, 0, big.width, big.height);
    g.strokeStyle = token('--ns-text-muted'); g.lineWidth = Math.max(1, k / 8);
    g.beginPath();
    for (let x = -big.height; x < big.width; x += Math.max(3, k / 2)) { g.moveTo(x, big.height); g.lineTo(x + big.height, 0); }
    g.stroke(); g.restore();
  }
  const geo = gridGeo(clip.grid);
  g.globalCompositeOperation = 'destination-in';
  g.beginPath();
  clip.polys.forEach(poly => poly.forEach(ring => ring.forEach((pt, i) => {
    const x = ((pt[0] - geo.west) / geo.dx) * k, y = ((geo.north - pt[1]) / geo.dy) * k;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  })));
  g.fill('evenodd');
  return big.toDataURL('image/png');
}
export function geotiffAvailable() { return typeof GeoTIFF !== 'undefined' && !!GeoTIFF.fromArrayBuffer; }

const cache = new Map();   // file url -> Promise<{width,height,bounds,bands:{name:Float32Array},nodata}>
function bandNames(image, count, fallback) {
  const names = [];
  for (let i = 0; i < count; i++) {
    let d = null;
    try { const md = image.getGDALMetadata(i); d = md && (md.DESCRIPTION || md.description); } catch (e) { /* no metadata */ }
    names.push(d || null);
  }
  if (names.every(Boolean)) return names;
  try {   // second try: raw XML
    const xml = image.fileDirectory && image.fileDirectory.GDAL_METADATA;
    if (typeof xml === 'string') {
      const re = /<Item name="DESCRIPTION" sample="(\d+)"[^>]*>([^<]*)<\/Item>/g; let m;
      while ((m = re.exec(xml))) names[+m[1]] = m[2];
    }
  } catch (e) { /* ignore */ }
  return names.map((n, i) => n || fallback[i] || ('band' + i));
}
async function readFile(url, fallbackBands) {
  if (!geotiffAvailable()) throw new Error('geotiff.js is not loaded');
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' ' + res.status);
  const tiff = await GeoTIFF.fromArrayBuffer(await res.arrayBuffer());
  const image = await tiff.getImage();
  const [w, h] = [image.getWidth(), image.getHeight()], bb = image.getBoundingBox();   // [minX,minY,maxX,maxY]
  const rasters = await image.readRasters();
  const names = bandNames(image, rasters.length, fallbackBands);
  const bands = {}; names.forEach((n, i) => { bands[n] = rasters[i]; });
  let nodata = DEFAULT_NODATA;
  try { const nd = image.getGDALNoData(); if (nd !== null && nd !== undefined && Number.isFinite(nd)) nodata = nd; } catch (e) { /* default */ }
  return { width: w, height: h, bounds: [[bb[0], bb[3]], [bb[2], bb[3]], [bb[2], bb[1]], [bb[0], bb[1]]], bands, nodata };
}
// farm = loadFarm() result. src 'S1'|'S2', date from manifest.sources[src].dates[], band by name.
// Returns {width,height,bounds,values,nodata,inside,date,band,src}. Rejects if geotiff.js or the file is unavailable.
export async function loadBand(farm, src, date, band) {
  const s = farm.manifest.sources[src];
  const d = s && (s.dates || []).find(x => x.date === date);
  if (!d || !d.file) throw new Error(`no ${src} file for ${date}`);
  const url = farm.basePath + d.file;
  if (!cache.has(url)) cache.set(url, readFile(url, CONTRACT_BANDS[src] || s.bands || []).catch(e => { cache.delete(url); throw e; }));
  const f = await cache.get(url);
  const values = f.bands[band];
  if (!values) throw new Error(`band ${band} not in ${url}`);
  let vals = values, cloud = null;
  if (src === 'S2' && band !== 'CLOUD_MASK' && f.bands.CLOUD_MASK) {   // belt and braces: cloudy pixels are nodata
    vals = Float32Array.from(values); const cm = f.bands.CLOUD_MASK;
    for (let i = 0; i < vals.length; i++) if (cm[i] === 1) vals[i] = f.nodata;
    cloud = Uint8Array.from(cm, v => (v === 1 ? 1 : 0));
  }
  const grid = { width: f.width, height: f.height, bounds: f.bounds };
  const inside = insideMask(grid, farmPolygons(farm.geojson));
  if (cloud) for (let i = 0; i < cloud.length; i++) if (!inside[i]) cloud[i] = 0;      // cloud = 1: a farm square hidden by cloud
  return { ...grid, values: vals, nodata: f.nodata, inside, cloud, date, band, src,
    pixelSizeM: s.pixel_size_m || null };
}

// ---------------------------------------------------------------- screen helpers (browser: need geotiff.js + canvas)
// Soil-moisture pixel layer ready for setPixelOverlay: {layer, res, url, summary}. Rejects if GeoTIFF loading fails,
// so callers can fall back to the overlay PNGs.
export async function moistureLayer(farm, date, bands, alpha = PIXEL_ALPHA) {
  const layer = await loadBand(farm, 'S1', date, 'SOIL_MOISTURE');
  const res = buildMoisture(layer, bands, alpha);
  return { layer, res, url: toDataURL(res.rgba, layer.width, layer.height, { grid: layer, polys: farmPolygons(farm.geojson) }), summary: summarise(res) };
}
// Soil-moisture heat map for setPixelOverlay: {layer, heat, scale, url}. layer values are the 0..1 index (raw in layer.raw);
// heat = buildMoistureHeat() result; scale = indexScale() for turning zone / farm means into the same index.
export async function heatLayer(farm, date, alpha = PIXEL_ALPHA) {
  const scale = indexScale(farm.zoneStats, date);
  if (!scale) throw new Error('no soil readings to scale the index');
  const layer = indexLayer(await loadBand(farm, 'S1', date, 'SOIL_MOISTURE'), scale);
  const heat = buildMoistureHeat(layer, alpha);
  return { layer, heat, scale, url: toDataURL(heat.rgba, layer.width, layer.height, { grid: layer, polys: farmPolygons(farm.geojson) }) };
}
// Greenness (NDVI, relative inside the farm) for a clear S2 date: {layer, stats, url}.
export async function greenLayer(farm, date, alpha = PIXEL_ALPHA) {
  const layer = await loadBand(farm, 'S2', date, 'NDVI');
  const g = buildGreenness(layer, alpha);
  return { layer, stats: g.stats, url: toDataURL(g.rgba, layer.width, layer.height, { grid: layer, polys: farmPolygons(farm.geojson) }) };
}
// One plain sentence from summarise(). t = i18n function.
export function summaryText(sum, t) {
  if (!sum) return '';
  if (sum.main === 'ok') return t('px_sum_ok');
  return t('px_sum_' + sum.main, { frac: t('frac_' + sum.frac) }) + (sum.dir ? t('px_where', { dir: t('dir_' + sum.dir) }) : '');
}
