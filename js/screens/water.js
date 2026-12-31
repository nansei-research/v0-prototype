// F3 Soil moisture (walkthrough 21 Dec): heat map of the unitless 0..1 wetness index (no units until calibrated), one
// contrast line, then one card per plot: heading with the plot name, picture, value, the question for that plot, and that
// plot's 30-day line. Tapping a plot on the map highlights it and scrolls to its card (one place for the question).
// No farm-average chart and no "looks watered" question (a jump between readings already tells us). Value bands: parked.
import '../i18n/water-crop.js';
import '../i18n/fieldcards.js';
import { seriesFor, statsFor, fmtDate, upcoming } from '../core/data.js';
import { logAction, logAnswer, getLocalLogs } from '../core/logger.js';
import { icon, esc, toast, choiceGroup, zoneLabel } from '../core/ui.js';
import { createMap, addFarm, setPixelOverlay, removeOverlay, addHatch, pixelsToGeoJSON, tapOnly, setSpot, raiseSpot, highlightZone, clearPlotLines } from '../lib/map.js';
import { heatLayer, heatStops, heatColor as heatColorRGB, fmtIdx, toIndex, indexScale, pixelAt, pixelRing, zoneAt, farmPolygons, inAnyPolygon } from '../lib/pixels.js';
import { timeSeriesChart } from '../lib/chart.js';
import { plotPicture } from '../lib/plotpic.js';
import { soilBand, SOIL_WORDS } from '../lib/fieldcards.js';
import { SOIL_BANDS } from '../config.js';
import { farmAcres, fmtAcres } from '../lib/area.js';

let liveMap = null;                       // one map at a time (WebGL context limit)

// ---- helpers shared with crop.js
export function ensureCss() {
  if (document.querySelector('link[href$="water-crop.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = 'css/water-crop.css'; l.dataset.wcCss = '1';
  document.head.appendChild(l);
}
export const cssTok = (name, fb) => { try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb; } catch (e) { return fb; } };
// The map box takes the farm's own shape (width / height), so the farm fills it instead of leaving empty land around.
export function shapeMap(mapEl, farm) {
  const [w, s, e, n] = farmBbox(farm, 0);
  const r = ((e - w) * Math.cos(((n + s) / 2) * Math.PI / 180)) / (n - s);
  if (Number.isFinite(r) && r > 0) mapEl.style.setProperty('--wc-map-shape', r.toFixed(3));
}
export function farmBbox(farm, margin = 0.12) {
  const polys = farmPolygons(farm.geojson);
  const pts = polys.flatMap(p => p[0] || []);
  if (!pts.length) return farm.manifest.bbox;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const [a, b, c, d] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], dx = (c - a) * margin, dy = (d - b) * margin;
  return [a - dx, b - dy, c + dx, d + dy];
}
// "Farm area: 4.4 acres", shown with the farm map; empty when the farm has no outline.
export function areaLine(farm, t) {
  const n = fmtAcres(farmAcres(farm.geojson));
  return n ? `<p class="wc-area">${esc(t('farm_area', { n }))}</p>` : '';
}
export function setMap(m) { if (liveMap && liveMap !== m) { try { liveMap.remove(); } catch (e) { /* already gone */ } } liveMap = m; }
export function releaseMap() { setMap(null); }

const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// Contrast sentence for the Water screen from buildMoistureHeat(): "Driest in the north-east corner, wettest in the west part."
export function contrastText(heat, t) {
  if (!heat || !heat.stats || !heat.stats.count) return '';
  if (heat.even) return t('wc_even');
  if (heat.dryDir && heat.wetDir && heat.dryDir !== heat.wetDir) return t('wc_contrast_both', { dry: t('dir_' + heat.dryDir), wet: t('dir_' + heat.wetDir) });
  if (heat.dryDir) return t('wc_contrast_dry', { dry: t('dir_' + heat.dryDir) });
  if (heat.wetDir) return t('wc_contrast_wet', { wet: t('dir_' + heat.wetDir) });
  return t('wc_contrast_patchy');
}

// Card heading: "Plot 1", "Plot 2"… in the order of the farm file, or the farm's name when it has no plots.
export function plotTitle(farm, zoneId, t) {
  if (zoneId === 'FARM') {
    const f = farm.geojson && (farm.geojson.features || []).find(x => x.properties && x.properties.kind === 'farm');
    return (f && f.properties.name) || farm.info.name || t('whole_farm');
  }
  const i = farm.zoneStats.zones.findIndex(x => x.zone_id === zoneId);       // walkthrough 21 Dec: "Plot 1, 2, 3" in the farm file's order
  return i >= 0 ? t('fc_plot_n', { n: i + 1 }) : zoneLabel(zoneId);
}
// Plots with their 0..1 value for this reading (the whole farm as one card when there are no plots). Shared with Home.
export function waterCards(farm, date) {
  const scale = indexScale(farm.zoneStats, date);
  const ids = farm.zoneStats.zones.length ? farm.zoneStats.zones.map(z => z.zone_id) : ['FARM'];
  return ids.map(id => ({ zone_id: id, mean: toIndex((statsFor(farm.zoneStats, date, 'SOIL_MOISTURE', id) || {}).mean, scale) }));
}

export async function render(el, ctx) {
  ensureCss();
  const { farm, user, t, navigate } = ctx;
  releaseMap();
  const src = farm.manifest.sources;
  const farmSeries = seriesFor(farm.zoneStats, 'SOIL_MOISTURE', 'FARM').filter(p => p.mean != null);
  const date = farmSeries.length ? farmSeries[farmSeries.length - 1].date : null;
  const ovL = farm.overlays && farm.overlays.layers && farm.overlays.layers.SOIL_MOISTURE;
  const ovE = date && ovL && ovL.dates && ovL.dates[date];
  const mine = () => getLocalLogs().filter(r => r.user_id === user.user_id && r.farm_id === user.farm_id);
  const title = id => plotTitle(farm, id, t);

  if (!date) {
    el.innerHTML = `<div class="ns-body"><h1 class="ns-h1">${esc(t('wc_water_title'))}</h1>${areaLine(farm, t)}<div class="ns-card"><p>${esc(t('wc_no_reading'))}</p></div></div>`;
    return;
  }
  const scale = indexScale(farm.zoneStats, date);          // raw -> 0..1 index, same scale as the map and the lines
  const cards = waterCards(farm, date);
  const lastAns = zone => mine().filter(r => r.action === 'moisture_answer' && r.zone === zone && r.reading_date === date && !/"tap"|"spot"/.test(r.note || '')).pop();

  // standing water inside the farm?
  const swStat = statsFor(farm.zoneStats, date, 'STANDING_WATER', 'FARM');
  const swL = farm.overlays && farm.overlays.layers && farm.overlays.layers.STANDING_WATER;
  const swE = swL && swL.dates && swL.dates[date];
  const hasSW = !!(swStat && swStat.mean > 0 && swE);

  // farm pixels from the raw GeoTIFF; if that fails fall back to the overlay PNG (plot cards still work, from the plot averages)
  let pix = null;
  try { pix = await heatLayer(farm, date); }
  catch (e) { console.warn('pixels: GeoTIFF path unavailable, falling back to the overlay PNG', e); }
  heatColorCss = v => (Number.isFinite(v) ? 'rgb(' + heatColorRGB(v).join(',') + ')' : 'transparent');
  const picColours = { grey: cssTok('--ns-stone-200', '#E6DED6'), line: cssTok('--ns-text', '#221F1B') };
  const picture = (zoneId, mean, label) => plotPicture({ farm, zoneId, layer: pix ? pix.layer : null, colorOf: heatColorCss, fill: heatColorCss(mean), label, ...picColours });
  const next = src.S1 && upcoming(src.S1.next_expected);
  el.innerHTML = `<div class="ns-body">
    <div><h1 class="ns-h1">${esc(t('wc_water_title'))}</h1></div>
    <p class="wc-readline">${icon('clock', 18)}<span>${esc(t('wc_reading', { date: fmtDate(date) }))}${next ? ' · ' + esc(t('wc_next', { date: fmtDate(next) })) : ''}</span></p>
    <div class="ns-map wc-map" id="wmap"><div class="wc-spot" id="spot" hidden></div></div>
    ${areaLine(farm, t)}
    ${pix ? `<p class="wc-summary" id="sum">${esc(contrastText(pix.heat, t))}</p>`
      : (ovE ? `<div class="ns-notice" role="status">${icon('info', 22)}<span>${esc(t('wc_fallback'))}</span></div>` : '')}
    ${pix ? `<div class="wc-heatlegend" id="legend">
      <div class="wc-heatlegend__bar" style="background:linear-gradient(to right,${heatStops().join(',')})"></div>
      <div class="wc-heatlegend__words"><span><b class="ns-num">0</b> ${esc(t('wc_l_drier'))}</span><span>${esc(t('wc_l_wetter'))} <b class="ns-num">1</b></span></div>
      ${hasSW ? `<p class="ns-caption wc-tight"><i class="wc-sw wc-sw--hatch"></i>${esc(t('wc_standing'))}</p>` : ''}
    </div>` : ''}
    <div class="wc-zones" id="cards"></div>
  </div>`;

  // ---------- map: a tap on a plot highlights it and jumps to its card; elsewhere it shows that square's value
  const mapEl = el.querySelector('#wmap'), spotEl = el.querySelector('#spot');
  let map = null, hatchGeo = null;
  function paint() {
    removeOverlay(map, 'sm'); removeOverlay(map, 'sw');
    if (pix) setPixelOverlay(map, 'sm', { url: pix.url, bounds: pix.layer.bounds, opacity: 1 });
    else if (ovE) setPixelOverlay(map, 'sm', { url: farm.basePath + ovE.file, bounds: farm.overlays.S1.bounds, opacity: 0.8 });
    addFarm(map, farm.geojson, { showNeighbours: false, quiet: !!pix, labels: false });   // neighbours: team view only (19 Dec)
    clearPlotLines(map);
    if (hatchGeo) addHatch(map, 'sw', hatchGeo);
    raiseSpot(map);
  }
  function hideSpot() { spotEl.hidden = true; if (map) setSpot(map, null); }
  function showSquare(h, e) {
    spotEl.classList.toggle('is-top', e.point.y > mapEl.clientHeight / 2);
    spotEl.innerHTML = `<div class="wc-spot__head"><span class="wc-sw wc-sw--flush" style="background:${heatColorCss(h.value)}"></span><span class="wc-spot__title">${esc(t('wc_spot', { value: fmtIdx(h.value) }))}</span>
      <button type="button" class="wc-spot__x" aria-label="${esc(t('wc_close'))}">${icon('x', 24)}</button></div>`;
    spotEl.hidden = false;
    spotEl.querySelector('.wc-spot__x').onclick = hideSpot;
    highlightZone(map, null); setSpot(map, pixelRing(pix.layer, h.col, h.row)); raiseSpot(map);
  }
  try {
    shapeMap(mapEl, farm);
    map = await createMap(mapEl, { bbox: farmBbox(farm, 0), pad: 20 });
    setMap(map);
    tapOnly(map, { zoom: true });
    if (hasSW) {
      try {
        const all = await pixelsToGeoJSON(farm.basePath + swE.file, farm.overlays.S1.bounds, farm.overlays.S1.width, farm.overlays.S1.height, (r, g, b, a) => a > 0);
        const polys = farmPolygons(farm.geojson);
        all.features = all.features.filter(f => { const c = f.geometry.coordinates[0]; return inAnyPolygon((c[0][0] + c[2][0]) / 2, (c[0][1] + c[2][1]) / 2, polys); });
        hatchGeo = all.features.length ? all : null;
      } catch (e) { console.warn('hatch', e); }
    }
    paint();
    map.on('click', e => {
      const zid = zoneAt(farm.geojson, e.lngLat.lng, e.lngLat.lat), card = zid && el.querySelector(`#cards [data-z="${zid}"]`);
      if (card) {
        hideSpot(); highlightZone(map, zid);
        el.querySelectorAll('#cards .wc-zone').forEach(c => c.classList.toggle('is-picked', c === card));
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        logAction({ screen: 'water', action: 'plot_tap', zone: zid, reading_date: date });
        return;
      }
      const h = pix && pixelAt(pix.layer, e.lngLat);
      if (h && h.valid) showSquare(h, e); else hideSpot();
    });
  } catch (e) { console.error(e); mapEl.insertAdjacentHTML('beforeend', `<div class="ns-notice ns-notice--error wc-maperr" role="alert">${esc(t('wc_map_error'))}</div>`); }

  // ---------- one card per plot: name, picture, value, question, 30-day line
  const cHost = el.querySelector('#cards');
  const from = addDays(date, -30);
  const wlogs = mine().filter(r => r.action === 'watering_log' && r.answer === 'watered');
  cHost.innerHTML = cards.map(z => { const band = soilBand(z.mean, SOIL_BANDS); return `<div class="ns-card wc-zone" data-z="${esc(z.zone_id)}">
      <h2 class="ns-h2">${esc(title(z.zone_id))}</h2>
      <div class="wc-plotrow">${picture(z.zone_id, z.mean, title(z.zone_id))}
        <div class="wc-zone__info">${band ? `<span class="wc-zone__val"><i class="wc-sw wc-sw--flush" style="background:${heatColorCss(z.mean)}"></i>${esc(t('fc_soil_' + band))}</span>
          <span class="ns-caption ns-num">${esc(fmtIdx(z.mean))}</span>` : `<p class="ns-caption">${esc(t('wc_zone_none'))}</p>`}</div></div>
      ${band ? `<b>${esc(t('fc_soil_q', { band: t('fc_soil_' + band) }))}</b><div class="wc-yn"></div>
      <div class="wc-pick" hidden><b>${esc(t('fc_soil_pick'))}</b><div class="wc-za"></div></div><p class="wc-said"></p>` : ''}
      <div class="fc-plotchart"></div>
    </div>`; }).join('');
  cards.forEach(z => {
    const card = cHost.querySelector(`[data-z="${z.zone_id}"]`), band = soilBand(z.mean, SOIL_BANDS);
    if (band) {
      // "Somewhat dry?" Yes / No; No opens the other four words to pick from. Logged answer: yes, or the word picked.
      const said = card.querySelector('.wc-said'), pick = card.querySelector('.wc-pick');
      const word = a => t('fc_soil_' + (a === 'yes' ? band : a)).toLowerCase();
      const show = a => { said.textContent = a ? t('wc_you_said', { answer: word(a) }) : ''; };
      const save = v => { logAnswer({ screen: 'water', action: 'moisture_answer', zone: z.zone_id, layer: 'SOIL_MOISTURE', reading_date: date,
        value_shown: `band=${band}|idx=${z.mean.toFixed(3)}`, answer: v, note: JSON.stringify({ card: 'plot' }) }); show(v); toast(t('wc_thanks')); };
      const prev = lastAns(z.zone_id), prevNo = !!prev && SOIL_WORDS.includes(prev.answer);
      show(prev && (prev.answer === 'yes' || prevNo) ? prev.answer : null);
      choiceGroup(card.querySelector('.wc-yn'), [{ value: 'yes', label: t('wc_yes'), icon: 'check' }, { value: 'no', label: t('wc_no'), icon: 'x' }],
        { cols: 2, selected: prev && prev.answer === 'yes' ? 'yes' : prevNo ? 'no' : null,
          onPick: v => { if (v === 'yes') { pick.hidden = true; save('yes'); } else { pick.hidden = false; said.textContent = ''; } } });
      choiceGroup(card.querySelector('.wc-za'), SOIL_WORDS.filter(w => w !== band).map(w => ({ value: w, label: t('fc_soil_' + w) })),
        { cols: 2, selected: prevNo ? prev.answer : null, onPick: save });
      pick.hidden = !prevNo;
    }
    // this plot's 30-day line on the same 0..1 scale; a dot only where there is a reading; watering logs for this plot as marks
    const ser = seriesFor(farm.zoneStats, 'SOIL_MOISTURE', z.zone_id).filter(p => p.mean != null);
    const i0 = ser.findIndex(p => p.date >= from);
    const pts = (i0 < 0 ? [] : ser.slice(Math.max(0, i0 - 1))).map(p => ({ date: p.date, value: +toIndex(p.mean, scale).toFixed(3) }));
    const ch = card.querySelector('.fc-plotchart');
    if (pts.length >= 2) {
      const marks = wlogs.filter(r => r.zone === z.zone_id || r.zone === 'FARM').map(r => {
        let d = String(r.reading_date || r.ts).slice(0, 10); try { const n = JSON.parse(r.note || '{}'); if (n.when) d = String(n.when).slice(0, 10); } catch (e) { /* ts */ }
        return { date: d, label: t('wc_marker'), color: cssTok('--ns-text', '#221F1B') };
      }).filter(m => m.date >= pts[0].date && m.date <= addDays(date, 3));
      timeSeriesChart(ch, { series: [{ name: t('fc_trend'), color: cssTok('--ns-chart-1', '#3673A1'), points: pts }], yLabel: t('wc_chart_y'), yDomain: [0, 1], height: 150, markers: marks });
    } else ch.innerHTML = `<p class="ns-caption">${esc(t('wc_chart_none'))}</p>`;
  });
}

// CSS colour for a value on the current heat ramp (legend swatches); set per render.
let heatColorCss = () => 'transparent';
