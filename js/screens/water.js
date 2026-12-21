// F3 Water: wetness heat map first (19 Dec: a unitless 0..1 index until the satellite output is calibrated; no units, no
// Dry / OK / Wet words), contrast sentence, then (21 Dec) two app-picked plot cards (driest and wettest plot, shown as a
// picture of the farm with that plot highlighted) answered Drier / About the same / Wetter. Tapping a plot on the map
// highlights it and asks "Does this look right?" Yes / No; tapping outside the plots only shows the value.
// Then the "looks watered" prompts and the whole-farm 30-day line.
import '../i18n/water-crop.js';
import '../i18n/fieldcards.js';
import { CLAIMS } from '../config.js';
import { seriesFor, statsFor, fmtDate, upcoming } from '../core/data.js';
import { logAction, getLocalLogs } from '../core/logger.js';
import { icon, esc, toast, choiceGroup, zoneLabel } from '../core/ui.js';
import { createMap, addFarm, setPixelOverlay, removeOverlay, addHatch, pixelsToGeoJSON, tapOnly, setSpot, raiseSpot, highlightZone, clearPlotLines } from '../lib/map.js';
import { heatLayer, heatStops, heatColor as heatColorRGB, relativeOf, fmtIdx, toIndex, indexScale, HEAT, pixelAt, pixelRing, zoneAt, farmPolygons, inAnyPolygon } from '../lib/pixels.js';
import { timeSeriesChart } from '../lib/chart.js';
import { wateredPrompts } from '../lib/claims.js';
import { plotPicture } from '../lib/plotpic.js';
import { pickWaterPlots } from '../lib/fieldcards.js';

let liveMap = null;                       // one map at a time (WebGL context limit)

// ---- helpers shared with crop.js
export function ensureCss() {
  if (document.querySelector('link[href$="water-crop.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = 'css/water-crop.css'; l.dataset.wcCss = '1';
  document.head.appendChild(l);
}
export const cssTok = (name, fb) => { try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb; } catch (e) { return fb; } };
export function farmBbox(farm, margin = 0.12) {
  const polys = farmPolygons(farm.geojson);
  const pts = polys.flatMap(p => p[0] || []);
  if (!pts.length) return farm.manifest.bbox;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const [a, b, c, d] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], dx = (c - a) * margin, dy = (d - b) * margin;
  return [a - dx, b - dy, c + dx, d + dy];
}
export function setMap(m) { if (liveMap && liveMap !== m) { try { liveMap.remove(); } catch (e) { /* already gone */ } } liveMap = m; }
export function releaseMap() { setMap(null); }

const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const REL_CHOICES = t => [
  { value: 'drier', label: t('wc_drier'), icon: 'sun' }, { value: 'same', label: t('wc_same'), icon: 'check' }, { value: 'wetter', label: t('wc_wetter'), icon: 'drop' }];
// Contrast sentence for the Water screen from buildMoistureHeat(): "Driest in the north-east corner, wettest in the west part."
export function contrastText(heat, t) {
  if (!heat || !heat.stats || !heat.stats.count) return '';
  if (heat.even) return t('wc_even');
  if (heat.dryDir && heat.wetDir && heat.dryDir !== heat.wetDir) return t('wc_contrast_both', { dry: t('dir_' + heat.dryDir), wet: t('dir_' + heat.wetDir) });
  if (heat.dryDir) return t('wc_contrast_dry', { dry: t('dir_' + heat.dryDir) });
  if (heat.wetDir) return t('wc_contrast_wet', { wet: t('dir_' + heat.wetDir) });
  return t('wc_contrast_patchy');
}

// The two plot cards for this reading (shared with Home for the badge): [{zone_id, zone_name, mean, pick}] on the index.
export function waterCards(farm, date) {
  const scale = indexScale(farm.zoneStats, date);
  return pickWaterPlots(farm.zoneStats.zones.map(z => ({ ...z, mean: toIndex((statsFor(farm.zoneStats, date, 'SOIL_MOISTURE', z.zone_id) || {}).mean, scale) })));
}

export async function render(el, ctx) {
  ensureCss();
  const { farm, user, t, navigate } = ctx;
  releaseMap();
  const zones = farm.zoneStats.zones;
  const src = farm.manifest.sources;
  const farmSeries = seriesFor(farm.zoneStats, 'SOIL_MOISTURE', 'FARM').filter(p => p.mean != null);
  const date = farmSeries.length ? farmSeries[farmSeries.length - 1].date : null;
  const ovL = farm.overlays && farm.overlays.layers && farm.overlays.layers.SOIL_MOISTURE;
  const ovE = date && ovL && ovL.dates && ovL.dates[date];
  const mine = () => getLocalLogs().filter(r => r.user_id === user.user_id);
  const ansWord = a => t('wc_ans_' + a);

  if (!date) {
    el.innerHTML = `<div class="ns-body"><h1 class="ns-h1">${esc(t('wc_water_title'))}</h1><div class="ns-card"><p>${esc(t('wc_no_reading'))}</p></div></div>`;
    return;
  }
  const scale = indexScale(farm.zoneStats, date);          // raw -> 0..1 index, same scale as the map and the line
  const info = zones.map(z => ({ ...z, mean: toIndex((statsFor(farm.zoneStats, date, 'SOIL_MOISTURE', z.zone_id) || {}).mean, scale) }));
  const cards = pickWaterPlots(info);
  const lastAns = (zone, kind) => mine().filter(r => r.action === 'moisture_answer' && r.zone === zone && r.reading_date === date
    && (kind === 'tap' ? /"tap"/.test(r.note || '') : !/"tap"|"spot"/.test(r.note || ''))).pop();

  // standing water inside the farm?
  const swStat = statsFor(farm.zoneStats, date, 'STANDING_WATER', 'FARM');
  const swL = farm.overlays && farm.overlays.layers && farm.overlays.layers.STANDING_WATER;
  const swE = swL && swL.dates && swL.dates[date];
  const hasSW = !!(swStat && swStat.mean > 0 && swE);

  // "looks watered" prompts in the last 30 days (answered ones stay visible so the answer can be changed)
  const wlogs = mine().filter(r => r.action === 'watering_log');
  const recent = addDays(date, -30);
  const prompts = () => wateredPrompts(farm, wlogs, CLAIMS).filter(p => p.to_date >= recent);
  const promptAnswer = p => mine().filter(r => r.action === 'watered_prompt_answer' && r.zone === p.zone && r.reading_date === p.to_date).pop();

  // farm pixels from the raw GeoTIFF; if that fails fall back to the overlay PNG (plot taps still work, from the plot averages)
  let pix = null;
  try { pix = await heatLayer(farm, date); }
  catch (e) { console.warn('pixels: GeoTIFF path unavailable, falling back to the overlay PNG', e); }
  heatColorCss = v => (Number.isFinite(v) ? 'rgb(' + heatColorRGB(v).join(',') + ')' : 'transparent');
  const picColours = { grey: cssTok('--ns-stone-200', '#E6DED6'), line: cssTok('--ns-text', '#221F1B') };
  const picture = (zoneId, mean, label) => plotPicture({ farm, zoneId, layer: pix ? pix.layer : null, colorOf: heatColorCss, fill: heatColorCss(mean), label, ...picColours });
  const next = src.S1 && upcoming(src.S1.next_expected);
  // plot vs the farm's pixels (or vs the other plots' averages when the pixel picture is unavailable)
  function zoneRel(z) {
    if (pix && pix.heat.stats.count) return relativeOf(z.mean, pix.heat.stats);
    const ms = info.filter(x => x.mean != null).map(x => x.mean).sort((a, b) => a - b);
    const med = ms[Math.floor(ms.length / 2)];
    return z.mean < med - HEAT.same ? 'drier' : z.mean > med + HEAT.same ? 'wetter' : 'same';
  }

  el.innerHTML = `<div class="ns-body">
    <div><h1 class="ns-h1">${esc(t('wc_water_title'))}</h1></div>
    <p class="wc-readline">${icon('clock', 18)}<span>${esc(t('wc_reading', { date: fmtDate(date) }))} · ${esc(next ? t('wc_next', { date: fmtDate(next) }) : t('wc_next_unknown'))}</span></p>
    <div class="ns-map wc-map" id="wmap"><div class="wc-spot" id="spot" hidden></div></div>
    ${pix ? `<p class="wc-summary" id="sum">${esc(contrastText(pix.heat, t))}</p>`
      : (ovE ? `<div class="ns-notice" role="status">${icon('info', 22)}<span>${esc(t('wc_fallback'))}</span></div>` : '')}
    ${pix ? `<div class="wc-heatlegend" id="legend">
      <div class="wc-heatlegend__bar" style="background:linear-gradient(to right,${heatStops().join(',')})"></div>
      <div class="wc-heatlegend__words"><span><b class="ns-num">0</b> ${esc(t('wc_l_drier'))}</span><span>${esc(t('wc_l_wetter'))} <b class="ns-num">1</b></span></div>
      ${hasSW ? `<p class="ns-caption wc-tight"><i class="wc-sw wc-sw--hatch"></i>${esc(t('wc_standing'))}</p>` : ''}
    </div>` : ''}
    ${zones.length ? `<p class="ns-caption wc-tight">${esc(t('fc_tap_plot'))}</p>` : ''}
    <div class="wc-zones" id="cards"></div>
    <div id="prompts" class="wc-contents"></div>
    <section class="ns-card wc-chart"><h2 class="ns-h2">${esc(t('wc_chart_title'))}</h2><div id="chart"></div></section>
  </div>`;

  // ---------- map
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

  // ---------- tap: a plot -> highlight it, value + "Does this look right?"; outside the plots -> the value only
  function hideSpot() { spotEl.hidden = true; if (map) { setSpot(map, null); highlightZone(map, null); } }
  function showPlot(z, e) {
    const rel = zoneRel(z), prev = lastAns(z.zone_id, 'tap');
    spotEl.classList.toggle('is-top', e.point.y > mapEl.clientHeight / 2);
    spotEl.innerHTML = `<div class="wc-spot__head"><span class="wc-sw wc-sw--flush" style="background:${heatColorCss(z.mean)}"></span><span class="wc-spot__title">${esc(t('fc_this_plot', { value: fmtIdx(z.mean) }))}</span>
      <button type="button" class="wc-spot__x" aria-label="${esc(t('wc_close'))}">${icon('x', 24)}</button></div>
      <p class="wc-rel">${esc(t('wc_rel_' + rel))}</p>
      <b>${esc(t('fc_look_right'))}</b>
      <div id="spot-ans"></div><p class="wc-said"></p>
      <button type="button" class="ns-btn ns-btn--secondary" id="spot-photo">${icon('camera', 22)}${esc(t('wc_add_photo'))}</button>`;
    spotEl.hidden = false;
    spotEl.querySelector('.wc-spot__x').onclick = hideSpot;
    const said = spotEl.querySelector('.wc-said');
    const show = a => { said.textContent = a ? t('wc_you_said', { answer: t('wc_' + a).toLowerCase() }) : ''; };
    show(prev && prev.answer);
    choiceGroup(spotEl.querySelector('#spot-ans'), [{ value: 'yes', label: t('wc_yes'), icon: 'check' }, { value: 'no', label: t('wc_no'), icon: 'x' }],
      { cols: 2, selected: prev ? prev.answer : null, onPick: v => {
        logAction({ screen: 'water', action: 'moisture_answer', zone: z.zone_id, layer: 'SOIL_MOISTURE', reading_date: date,
          value_shown: `rel=${rel}|idx=${z.mean.toFixed(3)}`, answer: v, note: JSON.stringify({ tap: true }) });
        show(v); toast(t('wc_thanks'));
      } });
    spotEl.querySelector('#spot-photo').onclick = () => { try { sessionStorage.setItem('nansei_photo_ctx', JSON.stringify({ zone: z.zone_id, tag: 'moisture' })); } catch (x) { /* ignore */ } navigate('photo'); };
    setSpot(map, null); highlightZone(map, z.zone_id);
  }
  function showSquare(h, e) {
    spotEl.classList.toggle('is-top', e.point.y > mapEl.clientHeight / 2);
    spotEl.innerHTML = `<div class="wc-spot__head"><span class="wc-sw wc-sw--flush" style="background:${heatColorCss(h.value)}"></span><span class="wc-spot__title">${esc(t('wc_spot', { value: fmtIdx(h.value) }))}</span>
      <button type="button" class="wc-spot__x" aria-label="${esc(t('wc_close'))}">${icon('x', 24)}</button></div>
      <p class="wc-rel">${esc(t('wc_rel_' + h.cls))}</p>`;
    spotEl.hidden = false;
    spotEl.querySelector('.wc-spot__x').onclick = hideSpot;
    highlightZone(map, null); setSpot(map, pixelRing(pix.layer, h.col, h.row)); raiseSpot(map);
  }
  try {
    map = await createMap(mapEl, { bbox: farmBbox(farm, 0.1) });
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
      const zid = zoneAt(farm.geojson, e.lngLat.lng, e.lngLat.lat), z = zid && info.find(x => x.zone_id === zid);
      if (z && z.mean != null) { showPlot(z, e); return; }
      const h = pix && pixelAt(pix.layer, e.lngLat);
      if (h && h.valid) showSquare(h, e); else hideSpot();
    });
  } catch (e) { console.error(e); mapEl.insertAdjacentHTML('beforeend', `<div class="ns-notice ns-notice--error wc-maperr" role="alert">${esc(t('wc_map_error'))}</div>`); }

  // ---------- the two plot cards: driest and wettest plot, Drier / About the same / Wetter
  const cHost = el.querySelector('#cards');
  cHost.innerHTML = cards.map(z => `<div class="ns-card wc-zone" data-z="${esc(z.zone_id)}">
      <div class="wc-plotrow">${picture(z.zone_id, z.mean, zoneLabel(z.zone_name))}
        <div class="wc-zone__info"><span class="wc-zone__val ns-num"><i class="wc-sw wc-sw--flush" style="background:${heatColorCss(z.mean)}"></i>${esc(fmtIdx(z.mean))}</span>
          <p class="wc-rel">${esc(t('wc_rel_' + zoneRel(z)))}</p></div></div>
      <b>${esc(t('wc_q_rel_zone'))}</b><div class="wc-za"></div><p class="wc-said"></p>
    </div>`).join('');
  cards.forEach(z => {
    const card = cHost.querySelector(`[data-z="${z.zone_id}"]`), said = card.querySelector('.wc-said');
    const show = a => { said.textContent = a ? t('wc_you_said', { answer: ansWord(a) }) : ''; };
    const prev = lastAns(z.zone_id, 'card'); show(prev && prev.answer);
    choiceGroup(card.querySelector('.wc-za'), REL_CHOICES(t), { selected: prev ? prev.answer : null, onPick: v => {
      logAction({ screen: 'water', action: 'moisture_answer', zone: z.zone_id, layer: 'SOIL_MOISTURE', reading_date: date,
        value_shown: `rel=${zoneRel(z)}|idx=${z.mean.toFixed(3)}`, answer: v, note: JSON.stringify({ card: z.pick }) });
      show(v); toast(t('wc_thanks'));
    } });
  });

  // ---------- watered prompts
  const pHost = el.querySelector('#prompts');
  function drawPrompts() {
    const list = prompts();
    pHost.innerHTML = list.map((p, i) => `<div class="ns-card ns-card--mist wc-prompt" data-i="${i}">
        <div class="wc-plotrow">${picture(p.zone, null, zoneLabel(p.zone_name))}
          <p>${esc(t(p.rain_known === false ? 'wc_prompt_cause_plot' : 'wc_prompt_plot', { from: fmtDate(p.from_date), to: fmtDate(p.to_date) }))}</p></div>
        <div class="wc-pa"></div></div>`).join('');
    pHost.querySelectorAll('.wc-prompt').forEach(card => {
      const p = list[+card.dataset.i], unknown = p.rain_known === false, prev = promptAnswer(p);
      const items = unknown
        ? [{ value: 'watered', label: t('wc_cause_watered'), icon: 'drop' }, { value: 'rained', label: t('wc_cause_rained'), icon: 'cloud' }, { value: 'not_sure', label: t('wc_cause_unsure'), icon: 'info' }]
        : [{ value: 'yes', label: t('wc_yes'), icon: 'check' }, { value: 'no', label: t('wc_no'), icon: 'x' }];
      choiceGroup(card.querySelector('.wc-pa'), items, { cols: items.length, selected: prev ? prev.answer : null, onPick: v => {
        const a0 = statsFor(farm.zoneStats, p.from_date, 'SOIL_MOISTURE', p.zone), a1 = statsFor(farm.zoneStats, p.to_date, 'SOIL_MOISTURE', p.zone);
        logAction({ screen: 'water', action: 'watered_prompt_answer', zone: p.zone, layer: 'SOIL_MOISTURE', reading_date: p.to_date,
          value_shown: `jump|${a0 ? a0.mean.toFixed(2) : ''}->${a1 ? a1.mean.toFixed(2) : ''}`, answer: v, note: p.from_date + '..' + p.to_date + (unknown ? '|rain_unknown' : '') });
        toast(t('wc_thanks'));
      } });
    });
  }
  drawPrompts();

  // ---------- 30-day line: whole-farm average on the 0..1 index; a dot only where there is a satellite reading
  const chartEl = el.querySelector('#chart');
  const from = addDays(date, -30);
  const idx = farmSeries.findIndex(p => p.date >= from);
  const pts = farmSeries.slice(Math.max(0, idx - 1)).map(p => ({ date: p.date, value: +toIndex(p.mean, scale).toFixed(3) }));   // one reading before the window so the line has a start
  if (pts.length >= 2) {
    const start = pts[0].date;
    const zname = id => zoneLabel((zones.find(z => z.zone_id === id) || {}).zone_name || '');
    const marks = wlogs.filter(r => r.answer === 'watered').map(r => {
      let d = String(r.ts).slice(0, 10); try { const n = JSON.parse(r.note || '{}'); if (n.when) d = String(n.when).slice(0, 10); } catch (e) { /* use ts */ }
      return { date: d, label: `${t('wc_marker')}${r.zone && r.zone !== 'FARM' ? ' ' + zname(r.zone) : ''}`, color: cssTok('--ns-text', '#221F1B') };
    }).filter(m => m.date >= start && m.date <= addDays(date, 3));
    timeSeriesChart(chartEl, {
      series: [{ name: t('wc_chart_farm'), color: cssTok('--ns-chart-1', '#3673A1'), points: pts }],
      yLabel: t('wc_chart_y'), yDomain: [0, 1], height: 230, markers: marks, rainLabel: t('wc_rain'),
      rain: farm.weather.filter(w => w.date >= start && w.date <= addDays(date, 3)).map(w => ({ date: w.date, rain_mm: w.rain_mm }))
    });
  } else chartEl.innerHTML = `<p class="ns-caption">${esc(t('wc_chart_none'))}</p>`;
}

// CSS colour for a value on the current heat ramp (legend swatches); set per render.
let heatColorCss = () => 'transparent';
