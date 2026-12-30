// Team view, Explore tab: layer/date pickers, pixel map, per-area stats, farmer-app claim, time series.
import { CLAIMS, MOISTURE_BANDS } from '../config.js';
import { loadFarm, statsFor, seriesFor, fmtDate } from '../core/data.js';
import { createMap, addFarm, setPixelOverlay, removeOverlay } from '../lib/map.js';
import { timeSeriesChart } from '../lib/chart.js';
import { weeklyClaim, explain } from '../lib/claims.js';
import { parseNote } from './validate.js';
import { RAMPS, MASKS, recolor } from './recolor.js';
import { esc, icon, cssVar } from './ui.js';
import { farmAcres, fmtAcres } from '../lib/area.js';

export const LAYERS = [
  { id: 'NDVI', label: 'NDVI', note: 'greenness', src: 'S2', ramp: 'ndvi', lo: 'Less green', hi: 'Greener', d: 2 },
  { id: 'NDMI_LSWI', label: 'NDMI (= LSWI)', note: 'leaf water', src: 'S2', ramp: 'ndvi', lo: 'Drier leaves', hi: 'Wetter leaves', d: 2 },
  { id: 'NDRE', label: 'NDRE', note: 'red edge', src: 'S2', ramp: 'ndvi', lo: 'Lower', hi: 'Higher', d: 2 },
  { id: 'CI_RE', label: 'CI red-edge', note: 'chlorophyll / yellowing', src: 'S2', ramp: 'ndvi', lo: 'Yellower', hi: 'Deeper green', d: 2 },
  { id: 'EVI', label: 'EVI', note: 'enhanced vegetation', src: 'S2', ramp: 'ndvi', lo: 'Lower', hi: 'Higher', d: 2 },
  { id: 'SAVI', label: 'SAVI', note: 'soil-adjusted', src: 'S2', ramp: 'ndvi', lo: 'Lower', hi: 'Higher', d: 2 },
  { id: 'CLOUD_MASK', label: 'Cloud mask', src: 'S2', mask: 'mask_white', maskLabel: 'Cloud (pixel = 1)', d: 2 },
  { id: 'SOIL_MOISTURE', label: 'Soil moisture', note: 'radar', src: 'S1', ramp: 'moisture', lo: 'Drier', hi: 'Wetter', d: 3 },
  { id: 'VH_dB', label: 'VH backscatter', note: 'radar, dB', src: 'S1', ramp: 'vh', lo: 'Weaker echo', hi: 'Stronger echo', d: 1 },
  { id: 'STANDING_WATER', label: 'Standing water', note: 'radar', src: 'S1', mask: 'mask_blue', maskLabel: 'Standing water (pixel = 1)', d: 2 },
];
export const LAYER = Object.fromEntries(LAYERS.map(l => [l.id, l]));
export const layerName = id => (LAYER[id] ? LAYER[id].label : id || '');

// series colours per area (tokens)
const AREA_TOKEN = { FARM: '--ns-text', Z1: '--ns-chart-2', Z2: '--ns-chart-3', Z3: '--ns-chart-1', N_PADDY: '--ns-chart-4', N_FALLOW: '--ns-chart-5' };
const areaToken = a => AREA_TOKEN[a] || '--ns-chart-4';

const $ = id => document.getElementById(id);
const fmt = (v, d) => v === null || v === undefined || Number.isNaN(+v) ? '–' : (+v).toFixed(d);
const pct = v => v === null || v === undefined ? '–' : Math.round(v * 100) + '%';

export const X = { farms: [], farmId: '', farm: null, layer: 'SOIL_MOISTURE', date: '', opacity: 0.8, map: null, mapReady: null, hl: null, tok: 0, shown: null, getRows: () => [] };

export function areaName(id) {
  if (id === 'FARM') return 'Whole farm';
  const f = (((X.farm || {}).geojson || {}).features || []).map(x => x.properties).find(p => p.zone_id === id || p.neighbour_id === id);
  if (!f) return id;
  return id.startsWith('Z') ? `${f.zone_name} (${id})` : f.name || id;
}
export const zoneName = (farmId, zone) => (X.farm && X.farm.info.farm_id === farmId ? ((X.farm.zoneStats.zones || []).find(z => z.zone_id === zone) || {}).zone_name : '') || '';
const layerDates = layer => ((X.farm.manifest.sources[LAYER[layer].src] || {}).dates) || [];

export async function initExplore(farms, getRows) {
  X.farms = farms; X.getRows = getRows; X.farmId = farms[0].farm_id;
  const opt = farms.map(f => `<option value="${esc(f.farm_id)}">${esc(f.name)} (${esc(f.farm_id)})</option>`).join('');
  $('farmSel').innerHTML = opt;
  const grp = (src, title) => `<optgroup label="${title}">` + LAYERS.filter(l => l.src === src)
    .map(l => `<option value="${l.id}">${esc(l.label)}${l.note ? ' · ' + esc(l.note) : ''}</option>`).join('') + '</optgroup>';
  $('layerSel').innerHTML = grp('S2', 'Optical (Sentinel-2, 10 m)') + grp('S1', 'Radar (Sentinel-1, 20 m)');
  $('layerSel').value = X.layer;
  $('farmSel').onchange = async () => { X.farmId = $('farmSel').value; await loadFarmData(); render(); };
  $('layerSel').onchange = () => { X.layer = $('layerSel').value; fillDates(X.date); render(); };
  $('dateSel').onchange = () => { X.date = $('dateSel').value; render(); };
  $('prevDate').onclick = () => step(-1); $('nextDate').onclick = () => step(1);
  $('opac').oninput = () => {
    X.opacity = $('opac').value / 100; $('opacV').textContent = $('opac').value + '%';
    if (X.map && X.map.getLayer('layer')) X.map.setPaintProperty('layer', 'raster-opacity', X.opacity);
  };
  await loadFarmData();
}
async function loadFarmData() {
  X.farm = await loadFarm(X.farmId);
  X.shown = new Set(X.farm.zoneStats.areas || ['FARM']);
  X.hl = null; X.date = '';
  if (X.map) { X.map.remove(); X.map = null; X.mapReady = null; }
  // layers this farm's files do not carry (e.g. CI_RE before the pipeline delivers it) cannot be picked
  $('layerSel').querySelectorAll('option').forEach(o => {
    const L = LAYER[o.value], bands = ((X.farm.manifest.sources[L.src] || {}).bands) || [];
    o.disabled = !bands.includes(o.value);
  });
  if (!(((X.farm.manifest.sources[LAYER[X.layer].src] || {}).bands) || []).includes(X.layer)) { X.layer = 'NDVI'; $('layerSel').value = X.layer; }
  fillDates();
}
function fillDates(keep) {
  const ds = layerDates(X.layer);
  X.date = keep && ds.some(d => d.date === keep) ? keep : (ds.length ? ds[ds.length - 1].date : '');
  $('dateSel').innerHTML = ds.slice().reverse().map(d => {
    const c = d.cloud_fraction_farm;
    return `<option value="${d.date}">${fmtDate(d.date)}${c !== undefined ? ' · cloud ' + Math.round(c * 100) + '%' : ''}</option>`;
  }).join('');
  $('dateSel').value = X.date;
}
function step(dir) {
  const ds = layerDates(X.layer).map(d => d.date), i = ds.indexOf(X.date) + dir;
  if (i >= 0 && i < ds.length) { X.date = ds[i]; $('dateSel').value = X.date; render(); }
}
function syncStepButtons() {
  const ds = layerDates(X.layer).map(d => d.date), i = ds.indexOf(X.date);
  $('prevDate').disabled = i <= 0; $('nextDate').disabled = i < 0 || i >= ds.length - 1;
}

// ------------------------------------------------------------ map
async function ensureMap() {
  if (X.mapReady) return X.mapReady;
  X.mapReady = (async () => {
    const m = await createMap($('map'), { bbox: X.farm.manifest.bbox });
    addFarm(m, X.farm.geojson, { showNeighbours: true, highlightZone: X.hl });
    X.map = m; return m;
  })();
  X.mapReady.catch(() => { X.mapReady = null; });
  return X.mapReady;
}
export function resizeMap() { if (X.map) setTimeout(() => X.map.resize(), 50); }

function legendHTML(L, info, ent, geo) {
  const sq = L.src === 'S2' ? '10 m × 10 m' : '20 m × 20 m';
  const size = `Each square ≈ ${sq}.`;
  if (L.mask) {
    return `<div class="ns-legend"><span><span class="ns-legend__swatch" style="background:var(${MASKS[L.mask]})"></span>${esc(L.maskLabel)}</span>` +
      `<span><span class="ns-legend__swatch tv-swatch--none"></span>0 = not drawn</span><span class="ns-caption">${size}</span></div>`;
  }
  const stops = RAMPS[L.ramp].map(t => `var(${t})`).join(', ');
  const units = info && info.units && info.units !== 'index' ? ' ' + info.units : '';
  return `<div class="ns-legend tv-legend"><span class="ns-num tv-legend__v">${fmt(ent.vmin, L.d)}${esc(units)}</span>` +
    `<span class="ns-legend__ramp" style="background:linear-gradient(to right, ${stops})" role="img" aria-label="${esc(L.lo)} to ${esc(L.hi)}"></span>` +
    `<span class="ns-num tv-legend__v">${fmt(ent.vmax, L.d)}${esc(units)}</span></div>` +
    `<div class="tv-legend__words"><span>${esc(L.lo)}</span><span>${esc(L.hi)}</span></div>` +
    `<p class="ns-caption tv-note">${size} Colours stretch from the 5th to the 95th percentile of this farm on this date (values outside are clamped), so compare dates by the numbers, not the colours.</p>`;
}
async function renderMap() {
  const tok = ++X.tok, L = LAYER[X.layer], ov = X.farm.overlays || {};
  const info = ov.layers && ov.layers[X.layer], ent = info && info.dates && info.dates[X.date];
  const note = $('mapNote'), lg = $('legend');
  note.innerHTML = ''; lg.innerHTML = '';
  let m;
  try { m = await ensureMap(); }
  catch (e) { note.innerHTML = noticeHTML('cloud', 'The map could not load: ' + esc(e.message) + '. It needs internet for the satellite basemap.', true); return; }
  if (tok !== X.tok) return;
  if (!ent) { removeOverlay(m, 'layer'); note.innerHTML = noticeHTML('info', 'No image for this layer on this date.'); return; }
  const geo = ov[L.src];
  let rc;
  try { rc = await recolor(X.farm.basePath + ent.file, L.mask || L.ramp); }
  catch (e) { note.innerHTML = noticeHTML('info', esc(e.message), true); return; }
  if (tok !== X.tok) return;
  setPixelOverlay(m, 'layer', { url: rc.url, bounds: geo.bounds, opacity: X.opacity });
  addFarm(m, X.farm.geojson, { showNeighbours: true, highlightZone: X.hl });
  lg.innerHTML = legendHTML(L, info, ent, geo);
  const cf = (layerDates(X.layer).find(d => d.date === X.date) || {}).cloud_fraction_farm;
  const msgs = [];
  if (cf !== undefined && cf > 0.5 && !L.mask) {
    msgs.push(noticeHTML('cloud', cf >= 1 ? 'Fully cloudy on this date: no valid pixels, so the map is empty.' : `Mostly cloudy (${Math.round(cf * 100)}% of the farm): only the clear pixels are drawn. The farmer app skips this date.`));
  } else if (cf !== undefined && cf > 0 && !L.mask) {
    msgs.push(noticeHTML('cloud', `Partly cloudy (${Math.round(cf * 100)}% of the farm): cloudy pixels are left out.`));
  }
  if (L.mask && rc.count === 0) msgs.push(noticeHTML('info', L.id === 'CLOUD_MASK' ? 'No cloudy pixels on this date.' : 'No standing-water pixels on this date.'));
  if (L.id === 'STANDING_WATER' && rc.count) msgs.push(`<p class="ns-caption tv-note">${rc.count} of ${rc.total} radar pixels flagged as standing water (grid includes the neighbours).</p>`);
  note.innerHTML = msgs.join('');
}
const noticeHTML = (ic, text, err) => `<div class="ns-notice${err ? ' ns-notice--error' : ''}" role="status">${icon(ic, 22)}<span>${text}</span></div>`;

// ------------------------------------------------------------ stats
function renderStats() {
  const zs = X.farm.zoneStats, areas = zs.areas || ['FARM'], L = LAYER[X.layer], mask = !!L.mask;
  const head = `<tr><th scope="col">Area</th><th scope="col" class="n">${mask ? 'Share = 1' : 'Mean'}</th><th scope="col" class="n">Min</th><th scope="col" class="n">Max</th><th scope="col" class="n">Valid</th></tr>`;
  let anyValid = false;
  const body = areas.map(a => {
    const s = statsFor(zs, X.date, X.layer, a);
    if (s && s.valid_fraction > 0) anyValid = true;
    const z = /^Z\d/.test(a);
    return `<tr${z ? ` class="tv-click${X.hl === a ? ' tv-sel' : ''}" tabindex="0" role="button" aria-pressed="${X.hl === a}"` : ''} data-area="${a}"><th scope="row"><span class="tv-dot" style="background:var(${areaToken(a)})"></span>${esc(areaName(a))}</th>` +
      (s ? `<td class="n ns-num">${s.mean === null ? '–' : mask ? pct(s.mean) : fmt(s.mean, L.d)}</td><td class="n ns-num">${fmt(s.min, L.d)}</td><td class="n ns-num">${fmt(s.max, L.d)}</td><td class="n ns-num">${pct(s.valid_fraction)}</td>`
        : '<td class="n" colspan="4">no data</td>') + '</tr>';
  }).join('');
  $('statsTbl').innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
  $('statsNote').textContent = (!anyValid ? 'No valid pixels on this date (fully cloudy), so every value is empty. ' : '') +
    (mask ? 'For masks, the mean is the share of pixels equal to 1. ' : '') + 'Valid = share of the area\'s pixels that are not cloud or nodata. Tap a zone row to outline it on the map.';
  $('statsTbl').querySelectorAll('tr.tv-click').forEach(tr => {
    const go = () => {
      X.hl = X.hl === tr.dataset.area ? null : tr.dataset.area;
      if (X.map) addFarm(X.map, X.farm.geojson, { showNeighbours: true, highlightZone: X.hl });
      renderStats();
    };
    tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
  });
}

// ------------------------------------------------------------ claim
function renderClaim() {
  const box = $('claimBox');
  try { box.textContent = explain(weeklyClaim(X.farm, CLAIMS)); }
  catch (e) { box.textContent = 'Claim engine not available here (' + e.message + ').'; }
}

// ------------------------------------------------------------ chart
function markerRows() {
  return X.getRows().filter(r => r.farm_id === X.farmId && ((r.action === 'watering_log' && r.answer === 'watered') || r.action === 'field_check')).map(r => {
    const n = parseNote(r.note) || {};
    const date = String(r.action === 'watering_log' ? (n.when || r.reading_date || r.ts) : (r.reading_date || r.ts)).slice(0, 10);
    const z = zoneName(r.farm_id, r.zone) || r.zone || 'farm';
    return r.action === 'watering_log'
      ? { date, label: `${z} watered${n.hours ? ' ' + ({ lt2: '<2', '2to4': '2–4', gt4: '4+', lt1: '<1', '4plus': '4+' }[n.hours] || n.hours) + ' h' : ''}`, color: cssVar('--ns-text') }
      : { date, label: `${z} field check`, color: cssVar('--ns-dry-text') };
  }).filter(m => /^\d{4}-\d{2}-\d{2}$/.test(m.date));
}
export function renderChart() {
  if (!X.farm) return;
  const zs = X.farm.zoneStats, L = LAYER[X.layer], info = (X.farm.overlays.layers || {})[X.layer] || {};
  const areas = zs.areas || ['FARM'];
  $('seriesPick').innerHTML = areas.map(a => `<label class="tv-check"><input type="checkbox" data-a="${a}" ${X.shown.has(a) ? 'checked' : ''}><span class="tv-dot" style="background:var(${areaToken(a)})"></span>${esc(areaName(a))}</label>`).join('');
  $('seriesPick').querySelectorAll('input').forEach(i => i.onchange = () => { i.checked ? X.shown.add(i.dataset.a) : X.shown.delete(i.dataset.a); renderChart(); });
  const series = areas.filter(a => X.shown.has(a)).map(a => ({
    name: areaName(a), color: cssVar(areaToken(a)),
    points: seriesFor(zs, X.layer, a).map(p => ({ date: p.date, value: p.mean }))
  }));
  const host = $('chart'); host.replaceChildren();
  const units = info.units && info.units !== 'index' ? ` (${info.units})` : '';
  $('chartTitle').textContent = `${L.label}${units} over time`;
  const markers = markerRows();
  if (!series.length) { host.innerHTML = noticeHTML('info', 'Tick at least one area.'); return; }
  const dates = series.flatMap(s => s.points.map(p => p.date)).sort();
  if (!dates.length) { host.innerHTML = noticeHTML('info', 'No satellite data for this farm yet.'); $('chartNote').textContent = ''; return; }
  const lo = dates[0], hi = dates[dates.length - 1];
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const rain = (X.farm.weather || []).filter(w => w.date >= addDays(lo, -3) && w.date <= addDays(hi, 3) && w.rain_mm != null).map(w => ({ date: w.date, rain_mm: w.rain_mm }));
  const opts = { series, rain, markers, yLabel: L.label + units, height: 300 };
  if (X.layer === 'SOIL_MOISTURE') opts.bands = [
    { from: 0, to: MOISTURE_BANDS.dry_below, color: cssVar('--ns-dry') },
    { from: MOISTURE_BANDS.dry_below, to: MOISTURE_BANDS.wet_above, color: cssVar('--ns-ok') },
    { from: MOISTURE_BANDS.wet_above, to: 1, color: cssVar('--ns-wet') }];
  timeSeriesChart(host, opts);
  $('chartNote').textContent = 'Bars at the bottom: daily rain in mm. Triangles: watering logs and field checks for this farm. Gaps mean cloudy or no data.' +
    (X.layer === 'SOIL_MOISTURE' ? ' Background bands use the placeholder dry/wet limits from config, not agronomy-approved ones.' : '') +
    (markers.length ? '' : ' No watering logs or field checks for this farm yet.');
}

// ------------------------------------------------------------ render
export function render() {
  const L = LAYER[X.layer], dt = layerDates(X.layer).find(d => d.date === X.date);
  $('mapTitle').textContent = `${L.label}, ${fmtDate(X.date)}`;
  const acres = fmtAcres(farmAcres(X.farm.geojson));
  $('mapSub').textContent = (L.src === 'S2' ? 'Sentinel-2 optical, 10 m pixels' : 'Sentinel-1 radar, 20 m pixels') + (acres ? ` · Farm area ${acres} acres` : '');
  const cf = dt && dt.cloud_fraction_farm;
  const b = $('cloudBadge'); b.hidden = cf === undefined;
  if (cf !== undefined) b.textContent = `Cloud over farm ${Math.round(cf * 100)}%`;
  syncStepButtons();
  renderStats(); renderChart(); renderMap(); renderClaim();
}
