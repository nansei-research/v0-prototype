// Crop maps for the farmer app (21 Dec): three separate maps for the V0 validation (greenness NDVI, yellowing CI_RE or
// NDRE when CI_RE is not delivered yet, water in leaves NDMI), each relative to this farm, with at most one weak patch
// asked about per map. Young plots get no patches (and are left blank on the yellowing and leaf-water maps); a plot that
// has not greened up some weeks after sowing gets a "Has the crop come up?" card. Browser only (geotiff.js + canvas).
import { CROP_CHECKS, CLAIMS } from '../config.js';
import { seriesFor } from '../core/data.js';
import { loadBand, buildRelative, toDataURL, farmPolygons, zoneAt, pixelCenter, token } from './pixels.js';
import { plotStage, stageAllows, sownOf, findPatches, patchKey } from './fieldcards.js';

// low -> high colour stops (design-system tokens, with their values as fallbacks)
const STOPS = {
  green: [['--ns-data-green-1', '#EDE1D1'], ['--ns-data-green-2', '#B4D9A9'], ['--ns-data-green-3', '#255430']],
  yellow: [['--ns-honey-800', '#724A25'], ['--ns-honey-300', '#DBC7A9'], ['--ns-sage-300', '#B4D9A9'], ['--ns-sage-600', '#1E7B3B']],
  leaf: [['--ns-data-dry-2', '#9A6428'], ['--ns-data-dry-1', '#D8BDA2'], ['--ns-data-wet-1', '#A8C9DB'], ['--ns-data-wet-2', '#3673A1']]
};
export const MAPS = ['green', 'yellow', 'leaf'];
export const mapStops = m => STOPS[m].map(([n, fb]) => token(n) || fb);
const BANDS = { green: ['NDVI'], yellow: ['CI_RE', 'NDRE'], leaf: ['NDMI_LSWI'] };

function lastClear(farm) {
  const s = (farm.manifest.sources.S2 || {}).dates || [];
  const clear = s.filter(d => d.cloud_fraction_farm <= CLAIMS.cloud_max_farm).map(d => d.date).sort();
  return clear.length ? clear[clear.length - 1] : null;
}
// Growth stage per plot (and 'FARM' for squares outside any plot) on `date`.
export function stages(farm, date) {
  const out = {};
  const ids = farm.zoneStats.zones.map(z => z.zone_id).concat('FARM');
  ids.forEach(id => {
    const series = seriesFor(farm.zoneStats, 'NDVI', id).map(p => ({ date: p.date, mean: p.mean }));
    out[id] = plotStage(series, sownOf(farm.geojson, id === 'FARM' ? null : id), date, CROP_CHECKS);
  });
  return out;
}

const memo = new Map();
// Everything the Crop screen and the Home badge need for the last clear picture:
// {date, stages, emergence:[zone_id], maps:{green|yellow|leaf: {band, layer, stats, url, patch, key, mask} | {error}}}
export function cropState(farm) {
  const date = lastClear(farm);
  const k = farm.basePath + '|' + date;
  if (!memo.has(k)) memo.set(k, build(farm, date).catch(e => { memo.delete(k); throw e; }));
  return memo.get(k);
}
async function build(farm, date) {
  if (!date) return { date: null, stages: {}, emergence: [], maps: {} };
  const st = stages(farm, date);
  const emergence = farm.zoneStats.zones.filter(z => st[z.zone_id].stage === 'not_up').map(z => z.zone_id);
  const polys = farmPolygons(farm.geojson), maps = {};
  for (const m of MAPS) {
    let layer = null, band = null;
    for (const b of BANDS[m]) { try { layer = await loadBand(farm, 'S2', date, b); band = b; break; } catch (e) { /* try the next band */ } }
    if (!layer) { maps[m] = { error: 'no band' }; continue; }
    const n = layer.width * layer.height, zoneOf = new Array(n).fill(null), allowed = new Uint8Array(n), paint = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!layer.inside[i]) continue;
      const [x, y] = pixelCenter(layer, i % layer.width, Math.floor(i / layer.width));
      const z = zoneAt(farm.geojson, x, y); zoneOf[i] = z;
      const s = st[z || 'FARM'].stage;
      allowed[i] = stageAllows(s, m) ? 1 : 0;
      paint[i] = m === 'green' || allowed[i] ? 1 : 0;           // greenness shows every plot; the other two hide young ones
    }
    const rel = buildRelative(layer, mapStops(m), paint);
    const found = findPatches(layer, allowed, zoneOf, CROP_CHECKS);
    const patch = found.patches[0] || null;
    maps[m] = { band, layer, stats: rel.stats, url: toDataURL(rel.rgba, layer.width, layer.height, { grid: layer, polys }), patch, key: patchKey(patch), paint, zoneOf };
  }
  return { date, stages: st, emergence, maps };
}
// Open questions on the Crop screen (Home badge): unanswered patch cards + unanswered emergence cards.
export function openCropCards(state, rows) {
  if (!state || !state.date) return 0;
  let n = 0;
  MAPS.forEach(m => {
    const x = state.maps[m];
    if (x && x.patch && !rows.some(r => r.action === 'patch_answer' && r.reading_date === state.date && r.layer === x.band && /"card"/.test(r.note || '') && (r.note || '').includes('"' + x.key + '"'))) n++;
  });
  state.emergence.forEach(z => { if (!rows.some(r => r.action === 'emergence_answer' && r.zone === z && r.reading_date === state.date)) n++; });
  return n;
}
