// F3 Water: moisture heat map in m3/m3 first (decided 19 Dec: real values, no Dry / OK / Wet words), contrast sentence,
// tap-a-square answers (drier / same / wetter than the rest), "looks watered" prompt, 30-day line, collapsed "By area".
import '../i18n/water-crop.js';
import { CLAIMS } from '../config.js';
import { seriesFor, statsFor, fmtDate } from '../core/data.js';
import { logAction, getLocalLogs } from '../core/logger.js';
import { icon, esc, toast, choiceGroup, zoneLabel } from '../core/ui.js';
import { createMap, addFarm, setPixelOverlay, removeOverlay, addHatch, pixelsToGeoJSON, tapOnly, setSpot, raiseSpot } from '../lib/map.js';
import { heatLayer, heatStops, heatColor as heatColorRGB, relativeOf, fmtM3, pixelAt, pixelRing, zoneAt, farmPolygons, inAnyPolygon } from '../lib/pixels.js';
import { timeSeriesChart } from '../lib/chart.js';
import { wateredPrompts } from '../lib/claims.js';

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
const UNIT = 'm³/m³';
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

export async function render(el, ctx) {
  ensureCss();
  const { farm, user, t, navigate } = ctx;
  releaseMap();
  const zones = farm.zoneStats.zones;
  const src = farm.manifest.sources;
  const series = zones.map(z => ({ z, pts: seriesFor(farm.zoneStats, 'SOIL_MOISTURE', z.zone_id).filter(p => p.mean != null) }));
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
  const info = zones.map(z => {
    const s = statsFor(farm.zoneStats, date, 'SOIL_MOISTURE', z.zone_id) || {};
    return { ...z, mean: s.mean, min: s.min, max: s.max };
  });
  const lastAns = zone => mine().filter(r => r.action === 'moisture_answer' && r.zone === zone && r.reading_date === date && !/"spot"/.test(r.note || '')).pop();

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

  // farm pixels from the raw GeoTIFF; if that fails fall back to the overlay PNG (no tapping)
  let pix = null;
  try { pix = await heatLayer(farm, date); }
  catch (e) { console.warn('pixels: GeoTIFF path unavailable, falling back to the overlay PNG', e); }
  const pxM = (src.S1 && src.S1.pixel_size_m) || 20;
  heatColorCss = v => {
    if (!pix || !pix.heat.range || !Number.isFinite(v)) return 'transparent';
    const f = (v - pix.heat.range.lo) / (pix.heat.range.hi - pix.heat.range.lo);
    return 'rgb(' + heatColorRGB(f).join(',') + ')';
  };
  const next = src.S1 && src.S1.next_expected;

  el.innerHTML = `<div class="ns-body">
    <div><h1 class="ns-h1">${esc(t('wc_water_title'))}</h1></div>
    <p class="wc-readline">${icon('clock', 18)}<span>${esc(t('wc_reading', { date: fmtDate(date) }))} · ${esc(next ? t('wc_next', { date: fmtDate(next) }) : t('wc_next_unknown'))}</span></p>
    <div class="ns-map wc-map" id="wmap"><div class="wc-spot" id="spot" hidden></div></div>
    ${pix ? `<div class="wc-sumblock"><p class="wc-summary" id="sum">${esc(contrastText(pix.heat, t))}</p>
      <p class="wc-range ns-num">${esc(t('wc_range', { min: fmtM3(pix.heat.stats.min), max: fmtM3(pix.heat.stats.max), unit: UNIT }))}</p></div>`
      : (ovE ? `<div class="ns-notice" role="status">${icon('info', 22)}<span>${esc(t('wc_fallback'))}</span></div>` : '')}
    ${pix ? `<div class="wc-heatlegend" id="legend">
      <div class="wc-heatlegend__bar" style="background:linear-gradient(to right,${heatStops().join(',')})"></div>
      <div class="wc-heatlegend__nums ns-num"><span>${esc(fmtM3(pix.heat.range.lo))}</span><span>${esc(UNIT)}</span><span>${esc(fmtM3(pix.heat.range.hi))}</span></div>
      <div class="wc-heatlegend__words"><span>${esc(t('wc_l_drier'))}</span><span>${esc(t('wc_l_wetter'))}</span></div>
      <p class="ns-caption wc-tight">${esc(t('px_each', { m: pxM }))}${hasSW ? ' · ' : ''}${hasSW ? `<i class="wc-sw wc-sw--hatch"></i>${esc(t('wc_standing'))}` : ''}</p>
    </div>` : ''}
    ${pix ? `<p class="ns-caption wc-tight">${esc(t('wc_tap'))}</p>` : ''}
    <div id="prompts" class="wc-contents"></div>
    <section class="ns-card wc-chart"><h2 class="ns-h2">${esc(t('wc_chart_title'))}</h2><div id="chart"></div></section>
    <details class="wc-area" id="area"><summary><span>${esc(t('wc_by_area'))}</span>${icon('chevron', 22)}</summary><div class="wc-zones" id="zones"></div></details>
  </div>`;

  // ---------- map
  const mapEl = el.querySelector('#wmap'), spotEl = el.querySelector('#spot');
  let map = null, hatchGeo = null;
  function paint() {
    removeOverlay(map, 'sm'); removeOverlay(map, 'sw');
    if (pix) setPixelOverlay(map, 'sm', { url: pix.url, bounds: pix.layer.bounds, opacity: 1 });
    else if (ovE) setPixelOverlay(map, 'sm', { url: farm.basePath + ovE.file, bounds: farm.overlays.S1.bounds, opacity: 0.8 });
    addFarm(map, farm.geojson, { showNeighbours: false, quiet: !!pix, labels: !pix });   // neighbours: team view only (19 Dec)
    if (hatchGeo) addHatch(map, 'sw', hatchGeo);
    raiseSpot(map);
  }

  // ---------- tap a square
  function hideSpot() { spotEl.hidden = true; if (map) setSpot(map, null); }
  function showSpot(h, e) {
    const rel = h.cls, [lon, lat] = h.center, zone = zoneAt(farm.geojson, lon, lat) || 'FARM';
    const prev = mine().filter(r => r.action === 'moisture_answer' && r.reading_date === date && (() => { try { const n = JSON.parse(r.note || '{}'); return n.px && n.px[0] === h.col && n.px[1] === h.row; } catch (x) { return false; } })()).pop();
    spotEl.classList.toggle('is-top', e.point.y > mapEl.clientHeight / 2);
    const c = heatColorCss(h.value);
    spotEl.innerHTML = `<div class="wc-spot__head"><span class="wc-sw wc-sw--flush" style="background:${c}"></span><span class="wc-spot__title">${esc(t('wc_spot', { value: fmtM3(h.value), unit: UNIT, date: fmtDate(date) }))}</span>
      <button type="button" class="wc-spot__x" aria-label="${esc(t('wc_close'))}">${icon('x', 24)}</button></div>
      <p class="wc-rel">${esc(t('wc_rel_' + rel))}</p>
      <b>${esc(t('wc_q_rel'))}</b>
      <div id="spot-ans"></div><p class="wc-said"></p>
      <button type="button" class="ns-btn ns-btn--secondary" id="spot-photo">${icon('camera', 22)}${esc(t('wc_add_photo'))}</button>`;
    spotEl.hidden = false;
    spotEl.querySelector('.wc-spot__x').onclick = hideSpot;
    const said = spotEl.querySelector('.wc-said');
    const show = a => { said.textContent = a ? t('wc_you_said', { answer: ansWord(a) }) : ''; };
    show(prev && prev.answer);
    choiceGroup(spotEl.querySelector('#spot-ans'), REL_CHOICES(t), { selected: prev ? prev.answer : null, onPick: v => {
      logAction({ screen: 'water', action: 'moisture_answer', zone, layer: 'SOIL_MOISTURE', reading_date: date,
        value_shown: `rel=${rel}|${h.value.toFixed(3)}`, answer: v, note: JSON.stringify({ spot: [+lon.toFixed(6), +lat.toFixed(6)], px: [h.col, h.row] }) });
      show(v); toast(t('wc_thanks'));
    } });
    spotEl.querySelector('#spot-photo').onclick = () => { try { sessionStorage.setItem('nansei_photo_ctx', JSON.stringify({ zone, tag: 'moisture' })); } catch (x) { /* ignore */ } navigate('photo'); };
    setSpot(map, pixelRing(pix.layer, h.col, h.row)); raiseSpot(map);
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
      if (!pix) return;
      const h = pixelAt(pix.layer, e.lngLat);
      if (!h || !h.valid) { hideSpot(); return; }
      showSpot(h, e);
    });
  } catch (e) { console.error(e); mapEl.insertAdjacentHTML('beforeend', `<div class="ns-notice ns-notice--error wc-maperr" role="alert">${esc(t('wc_map_error'))}</div>`); }

  // ---------- watered prompts
  const pHost = el.querySelector('#prompts');
  function drawPrompts() {
    const list = prompts();
    pHost.innerHTML = list.map((p, i) => `<div class="ns-card ns-card--mist wc-prompt" data-i="${i}">
        <div class="wc-prompt__title">${icon('drop', 24)}<b>${esc(t('wc_prompt_title'))}</b></div>
        <p>${esc(t(p.rain_known === false ? 'wc_prompt_cause' : 'wc_prompt', { zone: zoneLabel(p.zone_name), from: fmtDate(p.from_date), to: fmtDate(p.to_date) }))}</p>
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

  // ---------- zones with answers (collapsed)
  // zone vs the farm's pixels (or vs the other zones' means when the pixel picture is unavailable)
  function zoneRel(z) {
    if (pix && pix.heat.stats.count) return relativeOf(z.mean, pix.heat.stats);
    const ms = info.filter(x => x.mean != null).map(x => x.mean).sort((a, b) => a - b);
    const med = ms[Math.floor(ms.length / 2)];
    return z.mean < med - 0.02 ? 'drier' : z.mean > med + 0.02 ? 'wetter' : 'same';
  }
  const zHost = el.querySelector('#zones');
  zHost.innerHTML = info.map(z => `<div class="ns-card wc-zone" data-z="${esc(z.zone_id)}">
      <div class="wc-zone__head"><b class="wc-zone__name">${esc(zoneLabel(z.zone_name))}</b>${z.mean != null ? `<span class="wc-zone__val ns-num"><i class="wc-sw wc-sw--flush" style="background:${heatColorCss(z.mean)}"></i>${esc(fmtM3(z.mean))} ${esc(UNIT)}</span>` : ''}</div>
      <p class="ns-caption">${z.mean != null ? esc(t('wc_zone_range', { min: fmtM3(z.min), max: fmtM3(z.max), unit: UNIT })) + ' · ' + esc(t('wc_rel_' + zoneRel(z))) : esc(t('wc_zone_none'))} · <span class="wc-nowrap">${esc(fmtDate(date))}</span></p>
      ${z.mean != null ? `<b>${esc(t('wc_q_rel_zone'))}</b><div class="wc-za"></div><p class="wc-said"></p>
      <button type="button" class="ns-btn ns-btn--secondary">${icon('camera', 22)}${esc(t('wc_add_photo'))}</button>` : ''}
    </div>`).join('');
  info.filter(z => z.mean != null).forEach(z => {
    const card = zHost.querySelector(`[data-z="${z.zone_id}"]`), said = card.querySelector('.wc-said');
    const show = a => { said.textContent = a ? t('wc_you_said', { answer: ansWord(a) }) : ''; };
    const prev = lastAns(z.zone_id); show(prev && prev.answer);
    choiceGroup(card.querySelector('.wc-za'), REL_CHOICES(t), { selected: prev ? prev.answer : null, onPick: v => {
      logAction({ screen: 'water', action: 'moisture_answer', zone: z.zone_id, layer: 'SOIL_MOISTURE', reading_date: date, value_shown: `rel=${zoneRel(z)}|${z.mean.toFixed(3)}`, answer: v });
      show(v); toast(t('wc_thanks'));
    } });
    card.querySelector('.ns-btn').onclick = () => { try { sessionStorage.setItem('nansei_photo_ctx', JSON.stringify({ zone: z.zone_id, tag: 'moisture' })); } catch (e) { /* ignore */ } navigate('photo'); };
  });

  // ---------- 30-day line: whole-farm average in m3/m3; a dot only where there is a satellite reading
  const chartEl = el.querySelector('#chart');
  const from = addDays(date, -30);
  const idx = farmSeries.findIndex(p => p.date >= from);
  const pts = farmSeries.slice(Math.max(0, idx - 1)).map(p => ({ date: p.date, value: +p.mean.toFixed(3) }));   // one reading before the window so the line has a start
  if (pts.length >= 2) {
    const start = pts[0].date;
    const zname = id => zoneLabel((zones.find(z => z.zone_id === id) || {}).zone_name || '');
    const marks = wlogs.filter(r => r.answer === 'watered').map(r => {
      let d = String(r.ts).slice(0, 10); try { const n = JSON.parse(r.note || '{}'); if (n.when) d = String(n.when).slice(0, 10); } catch (e) { /* use ts */ }
      return { date: d, label: `${t('wc_marker')}${r.zone && r.zone !== 'FARM' ? ' ' + zname(r.zone) : ''}`, color: cssTok('--ns-text', '#221F1B') };
    }).filter(m => m.date >= start && m.date <= addDays(date, 3));
    timeSeriesChart(chartEl, {
      series: [{ name: t('wc_chart_farm'), color: cssTok('--ns-chart-1', '#3673A1'), points: pts }],
      yLabel: t('wc_chart_y', { unit: UNIT }), height: 230, markers: marks, rainLabel: t('wc_rain'),
      rain: farm.weather.filter(w => w.date >= start && w.date <= addDays(date, 3)).map(w => ({ date: w.date, rain_mm: w.rain_mm }))
    });
    chartEl.insertAdjacentHTML('beforeend', `<p class="ns-caption wc-tight">${esc(t('wc_chart_note'))}</p>`);
  } else chartEl.innerHTML = `<p class="ns-caption">${esc(t('wc_chart_none'))}</p>`;
}

// CSS colour for a value on the current heat ramp (legend swatches); set per render.
let heatColorCss = () => 'transparent';
