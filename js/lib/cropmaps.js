// Crop maps for the farmer app. Three separate maps for the V0 validation: greenness (NDVI), yellowing (CI_RE, or NDRE until
// CI_RE is delivered) and plant water stress (NDMI shown flipped: low leaf water = high stress). Each map is coloured
// relative to this farm. Walkthrough 21 Dec (later): for every plot on every map, the plot's lowest share of squares
// (CROP_CHECKS.patch_share, default 10%, scattered or not) is outlined and the farmer says whether that looks right.
// Growth-stage rules (no questions on young plots, "Has the crop come up?") are kept but off unless CROP_CHECKS.growth_rules = 1.
// Browser only (geotiff.js + canvas).
import { CROP_CHECKS, CLAIMS } from '../config.js';
import { seriesFor } from '../core/data.js';
import { loadBand, buildRelative, toDataURL, farmPolygons, zoneAt, pixelCenter, token } from './pixels.js';
import { plotStage, stageAllows, sownOf, lowestSquares } from './fieldcards.js';

// low -> high colour stops (design-system tokens, with their values as fallbacks). 'leaf' is drawn flipped (stress).
const STOPS = {
  green: [['--ns-data-green-1', '#EDE1D1'], ['--ns-data-green-2', '#B4D9A9'], ['--ns-data-green-3', '#255430']],
  yellow: [['--ns-honey-800', '#724A25'], ['--ns-honey-300', '#DBC7A9'], ['--ns-sage-300', '#B4D9A9'], ['--ns-sage-600', '#1E7B3B']],
  leaf: [['--ns-data-dry-2', '#9A6428'], ['--ns-data-dry-1', '#D8BDA2'], ['--ns-data-wet-1', '#A8C9DB'], ['--ns-data-wet-2', '#3673A1']]
};
export const MAPS = ['green', 'yellow', 'leaf'];
export const mapStops = m => STOPS[m].map(([n, fb]) => token(n) || fb);
// Legend stops left -> right as shown: plant water stress reads "less stress -> more stress", so its ramp is reversed.
export const legendStops = m => (m === 'leaf' ? mapStops(m).slice().reverse() : mapStops(m));
const BANDS = { green: ['NDVI'], yellow: ['CI_RE', 'NDRE'], leaf: ['NDMI_LSWI'] };

function lastClear(farm) {
  const s = (farm.manifest.sources.S2 || {}).dates || [];
  const clear = s.filter(d => d.cloud_fraction_farm <= CLAIMS.cloud_max_farm).map(d => d.date).sort();
  return clear.length ? clear[clear.length - 1] : null;
}
// Growth stage per plot (and 'FARM' for squares outside any plot) on `date`.
export function stages(farm, date) {
  const out = {};
  farm.zoneStats.zones.map(z => z.zone_id).concat('FARM').forEach(id => {
    const series = seriesFor(farm.zoneStats, 'NDVI', id).map(p => ({ date: p.date, mean: p.mean }));
    out[id] = plotStage(series, sownOf(farm.geojson, id === 'FARM' ? null : id), date, CROP_CHECKS);
  });
  return out;
}
// The plots the Crop screen asks about: the farm's plots, or the whole farm as one "plot" when it has none.
export function cropPlots(farm) {
  const z = farm.zoneStats.zones;
  return z.length ? z.map(x => ({ zone_id: x.zone_id, zone_name: x.zone_name })) : [{ zone_id: 'FARM', zone_name: '' }];
}

const memo = new Map();
// {date, stages, rules, emergence:[zone_id], plots:[{zone_id, zone_name}],
//  maps:{green|yellow|leaf: {band, layer, stats, url, paint, zoneOf, low:{zone_id: {squares, cut, median, count}}} | {error}}}
export function cropState(farm) {
  const date = lastClear(farm);
  const k = farm.basePath + '|' + date + '|' + CROP_CHECKS.patch_share + '|' + CROP_CHECKS.growth_rules + '|' + CROP_CHECKS.canopy_ndvi;
  if (!memo.has(k)) memo.set(k, build(farm, date).catch(e => { memo.delete(k); throw e; }));
  return memo.get(k);
}
async function build(farm, date) {
  const plots = cropPlots(farm), rules = CROP_CHECKS.growth_rules === 1;
  if (!date) return { date: null, stages: {}, rules, emergence: [], plots, maps: {} };
  const st = stages(farm, date);
  const asks = (zid, m) => !rules || stageAllows(st[zid] || st.FARM, m);
  const emergence = rules ? farm.zoneStats.zones.filter(z => st[z.zone_id].stage === 'not_up').map(z => z.zone_id) : [];
  const polys = farmPolygons(farm.geojson), maps = {};
  for (const m of MAPS) {
    let layer = null, band = null;
    for (const b of BANDS[m]) { try { layer = await loadBand(farm, 'S2', date, b); band = b; break; } catch (e) { /* try the next band */ } }
    if (!layer) { maps[m] = { error: 'no band' }; continue; }
    const n = layer.width * layer.height, zoneOf = new Array(n).fill(null), paint = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!layer.inside[i]) continue;
      const [x, y] = pixelCenter(layer, i % layer.width, Math.floor(i / layer.width));
      const z = plots[0].zone_id === 'FARM' ? 'FARM' : zoneAt(farm.geojson, x, y);
      zoneOf[i] = z;
      paint[i] = m === 'green' || asks(z || 'FARM', m) ? 1 : 0;           // with the rules on, young plots stay blank on yellowing / stress
    }
    const rel = buildRelative(layer, mapStops(m), paint);
    const low = {}, cloud = {};                    // cloud: share of each plot's squares hidden by cloud (and FARM)
    const share = f => { let a = 0, c = 0; for (let i = 0; i < n; i++) if (layer.inside[i] && f(i)) { if (layer.cloud && layer.cloud[i]) { a++; c++; } else if (layer.values[i] !== layer.nodata) a++; } return a ? c / a : 0; };
    cloud.FARM = share(() => true);
    plots.forEach(p => { if (p.zone_id !== 'FARM') cloud[p.zone_id] = share(i => zoneOf[i] === p.zone_id); });
    plots.forEach(p => {
      if (!asks(p.zone_id, m)) return;
      const inPlot = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (zoneOf[i] === p.zone_id && paint[i]) inPlot[i] = 1;
      const r = lowestSquares(layer, inPlot, CROP_CHECKS.patch_share);
      if (r.squares.length) low[p.zone_id] = r;
    });
    maps[m] = { band, layer, stats: rel.stats, url: toDataURL(rel.rgba, layer.width, layer.height, { grid: layer, polys, cloud: layer.cloud }), paint, zoneOf, low, cloud };
  }
  return { date, stages: st, rules, emergence, plots, maps };
}
const answered = (rows, date, band, zone) => rows.some(r => r.action === 'crop_check_answer' && r.reading_date === date && r.layer === band && r.zone === zone);
// Open questions on the Crop screen (Home badge): every plot x map with outlined squares not yet answered, + emergence cards.
export function openCropCards(state, rows) {
  if (!state || !state.date) return 0;
  let n = 0;
  MAPS.forEach(m => { const x = state.maps[m]; if (x && x.low) Object.keys(x.low).forEach(z => { if (!answered(rows, state.date, x.band, z)) n++; }); });
  state.emergence.forEach(z => { if (!rows.some(r => r.action === 'emergence_answer' && r.zone === z && r.reading_date === state.date)) n++; });
  return n;
}
