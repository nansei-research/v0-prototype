// F4 Crop (21 Dec): three maps as tabs, Greenness / Yellowing / Water in leaves, each relative to this farm (separate maps on
// purpose for the V0 validation). On each map the weakest patch (neighbouring squares that stand out) is outlined and asked
// about once: "<weaker> / About the same / <stronger>". Tapping inside the outlined patch asks "Does this look right?" Yes / No;
// tapping elsewhere only says how that spot compares. Young plots: no patches, a short "too early" note, and no yellowing /
// leaf-water colours; a plot that has not greened up some weeks after sowing gets "Has the crop come up?".
// The whole-farm greenness line shows whether the crop is greening up (it should rise over the weeks after sowing).
import '../i18n/water-crop.js';
import '../i18n/fieldcards.js';
import { fmtDate, seriesFor } from '../core/data.js';
import { logAction, getLocalLogs } from '../core/logger.js';
import { icon, esc, toast, choiceGroup, zoneLabel } from '../core/ui.js';
import { createMap, addFarm, setPixelOverlay, removeOverlay, tapOnly, setSpot, raiseSpot, setPatches, raisePatches, highlightZone, clearPlotLines } from '../lib/map.js';
import { pixelAt, pixelRing, patchOutline, relativeColor, greenClass } from '../lib/pixels.js';
import { cropState, MAPS, mapStops } from '../lib/cropmaps.js';
import { addDays } from '../lib/fieldcards.js';
import { CROP_CHECKS } from '../config.js';
import { plotPicture } from '../lib/plotpic.js';
import { timeSeriesChart } from '../lib/chart.js';
import { ensureCss, farmBbox, setMap, releaseMap, cssTok } from './water.js';

let tab = 'green';

export async function render(el, ctx) {
  ensureCss();
  const { farm, user, t, navigate } = ctx;
  releaseMap();
  const S2 = farm.manifest.sources.S2 || {};
  const latest = (S2.dates || []).slice(-1)[0];
  const st = await cropState(farm);
  const date = st.date, nextS2 = S2.next_expected;
  const zones = farm.zoneStats.zones;
  const zname = id => zoneLabel((zones.find(z => z.zone_id === id) || {}).zone_name || '');
  const mine = () => getLocalLogs().filter(r => r.user_id === user.user_id);
  const grey = cssTok('--ns-stone-200', '#E6DED6'), line = cssTok('--ns-text', '#221F1B');
  const cloudy = latest && date && latest.date !== date;
  const dateLine = (date ? t('wc_c_image', { date: fmtDate(date) }) : t('wc_c_no_image')) + (nextS2 ? ' · ' + t('wc_c_next', { date: fmtDate(nextS2) }) : '');

  el.innerHTML = `<div class="ns-body">
    <div><h1 class="ns-h1">${esc(t('wc_crop_title'))}</h1></div>
    <p class="wc-readline">${icon('clock', 18)}<span>${esc(dateLine)}</span></p>
    ${cloudy || !date ? `<div class="ns-notice" role="status">${icon('cloud', 22)}<span>${esc(date ? t('wc_c_cloud', { date: fmtDate(date) }) : t('wc_c_cloud_none'))}</span></div>` : ''}
    <div id="emerge" class="wc-contents"></div>
    ${date ? `<div class="fc-tabs" role="tablist" aria-label="${esc(t('fc_maps'))}">${MAPS.map(m => `<button type="button" role="tab" class="fc-tab" data-m="${m}" aria-selected="${m === tab}">${esc(t('fc_map_' + m))}</button>`).join('')}</div>
    <div class="ns-map wc-map" id="cmap"><div class="wc-spot" id="cspot" hidden></div></div>
    <div class="wc-heatlegend" id="legend"></div>
    <div id="young" class="wc-contents"></div>
    <div id="patch" class="wc-contents"></div>
    <section class="ns-card wc-chart" id="trend" hidden><h2 class="ns-h2">${esc(t('fc_green_trend'))}</h2><div id="chart"></div></section>` : ''}
  </div>`;
  if (!date) return;

  // ---------- "Has the crop come up?" (plots not greened up some weeks after sowing)
  const eHost = el.querySelector('#emerge');
  eHost.innerHTML = st.emergence.map(z => `<div class="ns-card ns-card--mist wc-prompt" data-z="${esc(z)}">
      <div class="wc-plotrow">${plotPicture({ farm, zoneId: z, fill: cssTok('--ns-honey-300', '#DBC7A9'), grey, line, label: zname(z) })}
        <p>${esc(t('fc_emerge_q'))}</p></div><div class="wc-pa"></div><p class="wc-said"></p></div>`).join('');
  eHost.querySelectorAll('[data-z]').forEach(card => {
    const z = card.dataset.z, s = st.stages[z], said = card.querySelector('.wc-said');
    const prev = mine().filter(r => r.action === 'emergence_answer' && r.zone === z && r.reading_date === date).pop();
    const show = a => { said.textContent = a ? t('wc_you_said', { answer: t('fc_emerge_' + a).toLowerCase() }) : ''; };
    show(prev && prev.answer);
    choiceGroup(card.querySelector('.wc-pa'), ['even', 'patchy', 'not_yet'].map(v => ({ value: v, label: t('fc_emerge_' + v) })), { cols: 3, selected: prev ? prev.answer : null, onPick: v => {
      logAction({ screen: 'crop', action: 'emergence_answer', zone: z, layer: 'NDVI', reading_date: date,
        value_shown: `not_up|days=${s.days}|base=${(s.base ?? 0).toFixed(3)}|now=${(s.latest ?? 0).toFixed(3)}`, answer: v });
      show(v); toast(t('wc_thanks'));
    } });
  });

  // ---------- map
  const mapEl = el.querySelector('#cmap'), spot = el.querySelector('#cspot');
  let map = null;
  try {
    map = await createMap(mapEl, { bbox: farmBbox(farm, 0.1) });
    setMap(map);
    tapOnly(map, { zoom: true });
  } catch (e) { console.error(e); mapEl.insertAdjacentHTML('beforeend', `<div class="ns-notice ns-notice--error wc-maperr" role="alert">${esc(t('wc_map_error'))}</div>`); }

  const hide = () => { spot.hidden = true; if (map) { setSpot(map, null); highlightZone(map, null); } };
  const words = m => ({ low: t('fc_' + m + '_low'), high: t('fc_' + m + '_high') });
  const patchRows = (m, kind) => mine().filter(r => r.action === 'patch_answer' && r.reading_date === date && r.layer === st.maps[m].band && (r.note || '').includes('"' + kind + '"') && (r.note || '').includes('"' + st.maps[m].key + '"'));
  const shown = (m, x) => `map=${m}|rel=weaker|idx=${x.patch.mean.toFixed(3)}|median=${x.stats.median.toFixed(3)}|n=${x.patch.size}`;

  function show(m) {
    tab = m; hide();
    el.querySelectorAll('.fc-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.m === m)));
    const x = st.maps[m] || {}, w = words(m), stops = mapStops(m);
    el.querySelector('#legend').innerHTML = x.layer ? `<div class="wc-heatlegend__bar" style="background:linear-gradient(to right,${stops.join(',')})"></div>
      <div class="wc-heatlegend__words"><span>${esc(w.low)}</span><span>${esc(w.high)}</span></div>
      ${x.patch ? `<p class="ns-caption wc-tight"><i class="wc-sw wc-sw--outline"></i>${esc(t('fc_outlined'))}</p>` : ''}` : `<p class="ns-caption">${esc(t('fc_map_missing'))}</p>`;
    if (map) {
      removeOverlay(map, 'cp');
      if (x.layer) setPixelOverlay(map, 'cp', { url: x.url, bounds: x.layer.bounds, opacity: 1 });
      addFarm(map, farm.geojson, { showNeighbours: false, quiet: true, labels: false }); clearPlotLines(map);
      setPatches(map, x.patch ? [patchOutline(x.layer, x.patch.squares)] : []);
      raisePatches(map); raiseSpot(map);
    }
    // young plots: a short note instead of patches (greenness) or an empty map (yellowing, leaf water)
    const young = zones.filter(z => { const s = st.stages[z.zone_id].stage; return s === 'young' || s === 'not_up' || (m !== 'green' && s === 'growing'); });
    el.querySelector('#young').innerHTML = young.length ? `<div class="ns-card fc-young">${young.map(z => {
      const s = st.stages[z.zone_id], from = m === 'green' || s.stage !== 'growing' ? s.check_from : addDays(String(s.check_from), CROP_CHECKS.canopy_days - CROP_CHECKS.not_up_days);
      return `<div class="wc-plotrow">${plotPicture({ farm, zoneId: z.zone_id, fill: grey, grey, line, label: zoneLabel(z.zone_name) })}
        <p>${esc(t(m === 'green' ? 'fc_young_green' : 'fc_young_other', { date: fmtDate(from > date ? from : addDays(date, 10)) }))}</p></div>`; }).join('')}</div>` : '';
    // the patch card: one per map
    const pHost = el.querySelector('#patch');
    if (!x.patch) { pHost.innerHTML = x.layer ? `<p class="ns-caption">${esc(t('fc_no_patch'))}</p>` : ''; }
    else {
      const colorOf = v => { const c = relativeColor(v, x.stats, stops); return c ? 'rgb(' + c.join(',') + ')' : 'transparent'; };
      const pic = x.patch.zone ? plotPicture({ farm, zoneId: x.patch.zone, layer: { ...x.layer, values: x.layer.values.map((v, i) => x.paint[i] ? v : x.layer.nodata) }, colorOf, grey, line, label: zname(x.patch.zone) }) : '';
      pHost.innerHTML = `<section class="ns-card ns-card--sand wc-claim">
        <div class="wc-plotrow">${pic}<p class="wc-claim__text">${esc(t('fc_patch_' + m))}</p></div>
        <b>${esc(t('fc_patch_q'))}</b><div id="pa"></div><p class="wc-said" id="psaid"></p>
        <button type="button" class="ns-btn ns-btn--secondary" id="pphoto">${icon('camera', 22)}${esc(t('wc_add_photo'))}</button></section>`;
      const said = pHost.querySelector('#psaid');
      const lbl = a => a === 'weaker' ? t('fc_' + m + '_weaker') : a === 'stronger' ? t('fc_' + m + '_stronger') : t('wc_same');
      const showSaid = a => { said.textContent = a ? t('wc_you_said', { answer: lbl(a).toLowerCase() }) : ''; };
      const prev = patchRows(m, 'card').pop(); showSaid(prev && prev.answer);
      choiceGroup(pHost.querySelector('#pa'), [{ value: 'weaker', label: lbl('weaker') }, { value: 'same', label: lbl('same') }, { value: 'stronger', label: lbl('stronger') }],
        { cols: 3, selected: prev ? prev.answer : null, onPick: v => {
          logAction({ screen: 'crop', action: 'patch_answer', zone: x.patch.zone || 'FARM', layer: x.band, reading_date: date, value_shown: shown(m, x), answer: v,
            note: JSON.stringify({ kind: 'card', patch: x.key }) });
          showSaid(v); toast(t('wc_thanks'));
        } });
      pHost.querySelector('#pphoto').onclick = () => { try { sessionStorage.setItem('nansei_photo_ctx', JSON.stringify({ zone: x.patch.zone || 'FARM', tag: 'other' })); } catch (e) { /* ignore */ } navigate('photo'); };
    }
    el.querySelector('#trend').hidden = m !== 'green';
  }

  // ---------- tap: inside the outlined patch -> "Does this look right?"; elsewhere -> how that spot compares
  if (map) map.on('click', e => {
    const x = st.maps[tab];
    if (!x || !x.layer) return;
    const h = pixelAt(x.layer, e.lngLat);
    if (!h || !h.valid || !x.paint[h.row * x.layer.width + h.col]) { hide(); return; }
    const i = h.row * x.layer.width + h.col, inPatch = x.patch && x.patch.squares.includes(i);
    spot.classList.toggle('is-top', e.point.y > mapEl.clientHeight / 2);
    const cls = greenClass(h.value, x.stats) || 'avg';
    spot.innerHTML = `<div class="wc-spot__head"><span class="wc-spot__title">${esc(inPatch ? t('fc_patch_tap_' + tab) : t('fc_spot_' + tab + '_' + cls))}</span>
      <button type="button" class="wc-spot__x" aria-label="${esc(t('wc_close'))}">${icon('x', 24)}</button></div>
      ${inPatch ? `<b>${esc(t('fc_look_right'))}</b><div id="sa"></div><p class="wc-said"></p>` : ''}`;
    spot.hidden = false; spot.querySelector('.wc-spot__x').onclick = hide;
    if (inPatch) {
      const said = spot.querySelector('.wc-said'), showSaid = a => { said.textContent = a ? t('wc_you_said', { answer: t('wc_' + a).toLowerCase() }) : ''; };
      const prev = patchRows(tab, 'tap').pop(); showSaid(prev && prev.answer);
      choiceGroup(spot.querySelector('#sa'), [{ value: 'yes', label: t('wc_yes'), icon: 'check' }, { value: 'no', label: t('wc_no'), icon: 'x' }], { cols: 2, selected: prev ? prev.answer : null, onPick: v => {
        logAction({ screen: 'crop', action: 'patch_answer', zone: x.patch.zone || 'FARM', layer: x.band, reading_date: date, value_shown: shown(tab, x), answer: v,
          note: JSON.stringify({ kind: 'tap', patch: x.key, px: [h.col, h.row] }) });
        showSaid(v); toast(t('wc_thanks'));
      } });
      setSpot(map, null);
    } else setSpot(map, pixelRing(x.layer, h.col, h.row));
    raiseSpot(map);
  });
  el.querySelectorAll('.fc-tab').forEach(b => b.onclick = () => { show(b.dataset.m); logAction({ screen: 'crop', action: 'map_tab', answer: b.dataset.m }); });
  show(MAPS.includes(tab) ? tab : 'green');

  // ---------- greenness over time (whole farm): it should rise in the weeks after sowing
  const series = seriesFor(farm.zoneStats, 'NDVI', 'FARM').filter(p => p.mean != null && p.date <= date && p.date >= addDays(date, -45));
  const clearDates = new Set((S2.dates || []).filter(d => d.cloud_fraction_farm <= 0.5).map(d => d.date));
  const pts = series.filter(p => clearDates.has(p.date)).map(p => ({ date: p.date, value: +p.mean.toFixed(3) }));
  const chartEl = el.querySelector('#chart');
  if (pts.length >= 2) timeSeriesChart(chartEl, { series: [{ name: t('wc_chart_farm'), color: cssTok('--ns-chart-3', '#1E7B3B'), points: pts }], yLabel: t('fc_green_y'), height: 200 });
  else chartEl.innerHTML = `<p class="ns-caption">${esc(t('wc_chart_none'))}</p>`;
}
