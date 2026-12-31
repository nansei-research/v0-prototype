// F4 Crop (walkthrough 21 Dec): three maps as tabs, Greenness / Yellowing / Plant water stress, each coloured relative to this
// farm. On every map, each plot's lowest 10% of squares (scattered or not) is outlined, and each plot has a card: heading
// with the plot name, picture with those squares outlined, a short phrase, and "Looks about right / Somewhat wrong / Very
// wrong". On the Greenness tab each card also shows that plot's greenness line. Squares stay squares (any smoothing is a
// backend job). Growth-stage rules (young plots, "Has the crop come up?") only when CROP_CHECKS.growth_rules = 1.
import '../i18n/water-crop.js';
import '../i18n/fieldcards.js';
import { fmtDate, seriesFor, upcoming } from '../core/data.js';
import { logAction, logAnswer, getLocalLogs } from '../core/logger.js';
import { icon, esc, toast, choiceGroup, zoneLabel } from '../core/ui.js';
import { createMap, addFarm, setPixelOverlay, removeOverlay, tapOnly, setSpot, raiseSpot, setPatches, raisePatches, clearPlotLines } from '../lib/map.js';
import { pixelAt, pixelRing, patchOutline, relativeColor, greenClass } from '../lib/pixels.js';
import { cropState, MAPS, mapStops, legendStops } from '../lib/cropmaps.js';
import { addDays } from '../lib/fieldcards.js';
import { CLAIMS } from '../config.js';
import { plotPicture } from '../lib/plotpic.js';
import { timeSeriesChart } from '../lib/chart.js';
import { ensureCss, farmBbox, shapeMap, areaLine, setMap, releaseMap, cssTok, plotTitle } from './water.js';

let tab = 'green';
const ANSWERS = ['about_right', 'somewhat_wrong', 'very_wrong'];

export async function render(el, ctx) {
  ensureCss();
  const { farm, user, t, navigate } = ctx;
  releaseMap();
  const S2 = farm.manifest.sources.S2 || {};
  const latest = (S2.dates || []).slice(-1)[0];
  const st = await cropState(farm);
  const date = st.date, nextS2 = upcoming(S2.next_expected);
  const title = z => plotTitle(farm, z, t);
  const mine = () => getLocalLogs().filter(r => r.user_id === user.user_id && r.farm_id === user.farm_id);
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
    ${areaLine(farm, t)}
    <div class="wc-heatlegend" id="legend"></div>
    <div class="wc-zones" id="plots"></div>
    <button type="button" class="ns-btn ns-btn--secondary" id="cphoto">${icon('camera', 22)}${esc(t('wc_add_photo'))}</button>` : ''}
  </div>`;
  if (!date) return;

  // ---------- "Has the crop come up?" (only with the growth-stage rules on)
  const eHost = el.querySelector('#emerge');
  eHost.innerHTML = st.emergence.map(z => `<div class="ns-card ns-card--mist wc-prompt" data-z="${esc(z)}">
      <h2 class="ns-h2">${esc(title(z))}</h2>
      <div class="wc-plotrow">${plotPicture({ farm, zoneId: z, fill: cssTok('--ns-honey-300', '#DBC7A9'), grey, line, label: title(z) })}
        <p>${esc(t('fc_emerge_q'))}</p></div><div class="wc-pa"></div><p class="wc-said"></p></div>`).join('');
  eHost.querySelectorAll('[data-z]').forEach(card => {
    const z = card.dataset.z, s = st.stages[z], said = card.querySelector('.wc-said');
    const prev = mine().filter(r => r.action === 'emergence_answer' && r.zone === z && r.reading_date === date).pop();
    const show = a => { said.textContent = a ? t('wc_you_said', { answer: t('fc_emerge_' + a).toLowerCase() }) : ''; };
    show(prev && prev.answer);
    choiceGroup(card.querySelector('.wc-pa'), ['even', 'patchy', 'not_yet'].map(v => ({ value: v, label: t('fc_emerge_' + v) })), { cols: 3, selected: prev ? prev.answer : null, onPick: v => {
      logAnswer({ screen: 'crop', action: 'emergence_answer', zone: z, layer: 'NDVI', reading_date: date,
        value_shown: `not_up|days=${s.days}|base=${(s.base ?? 0).toFixed(3)}|now=${(s.latest ?? 0).toFixed(3)}`, answer: v });
      show(v); toast(t('wc_thanks'));
    } });
  });

  // ---------- map
  const mapEl = el.querySelector('#cmap'), spot = el.querySelector('#cspot');
  let map = null;
  try {
    shapeMap(mapEl, farm);
    map = await createMap(mapEl, { bbox: farmBbox(farm, 0), pad: 20 });
    setMap(map);
    tapOnly(map, { zoom: true });
  } catch (e) { console.error(e); mapEl.insertAdjacentHTML('beforeend', `<div class="ns-notice ns-notice--error wc-maperr" role="alert">${esc(t('wc_map_error'))}</div>`); }
  const hide = () => { spot.hidden = true; if (map) setSpot(map, null); };
  const prevAns = (band, z) => mine().filter(r => r.action === 'crop_check_answer' && r.reading_date === date && r.layer === band && r.zone === z).pop();
  const ansLabel = a => t('fc_ans_' + a);

  function show(m) {
    tab = m; hide();
    el.querySelectorAll('.fc-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.m === m)));
    const x = st.maps[m] || {}, stops = mapStops(m);
    const anyLow = x.low && Object.keys(x.low).length;
    el.querySelector('#legend').innerHTML = x.layer ? `<div class="wc-heatlegend__bar" style="background:linear-gradient(to right,${legendStops(m).join(',')})"></div>
      <div class="wc-heatlegend__words"><span>${esc(t('fc_' + m + '_low'))}</span><span>${esc(t('fc_' + m + '_high'))}</span></div>
      ${x.cloud.FARM > 0 ? `<p class="ns-caption wc-tight"><i class="wc-sw wc-sw--cloud"></i>${esc(t('fc_cloud'))}</p>` : ''}
      ${anyLow ? `<p class="ns-caption wc-tight"><i class="wc-sw wc-sw--outline"></i>${esc(t('fc_outlined_' + m))}</p>` : ''}` : `<p class="ns-caption">${esc(t('fc_map_missing'))}</p>`;
    if (map) {
      removeOverlay(map, 'cp');
      if (x.layer) setPixelOverlay(map, 'cp', { url: x.url, bounds: x.layer.bounds, opacity: 1 });
      addFarm(map, farm.geojson, { showNeighbours: false, quiet: true, labels: false }); clearPlotLines(map);
      setPatches(map, anyLow ? Object.values(x.low).map(r => patchOutline(x.layer, r.squares)) : []);
      raisePatches(map); raiseSpot(map);
    }
    // one card per plot
    const host = el.querySelector('#plots');
    if (!x.layer) { host.innerHTML = ''; return; }
    const colorOf = v => { const c = relativeColor(v, x.stats, stops); return c ? 'rgb(' + c.join(',') + ')' : 'transparent'; };
    const shownLayer = { ...x.layer, values: x.layer.values.map((v, i) => x.paint[i] ? v : x.layer.nodata) };
    host.innerHTML = st.plots.map(p => {
      const r = x.low[p.zone_id], cl = x.cloud[p.zone_id] || 0;
      const pic = plotPicture({ farm, zoneId: p.zone_id, layer: shownLayer, colorOf, grey, line, label: title(p.zone_id), marked: r ? new Set(r.squares) : null, mark: line });
      return `<div class="ns-card wc-zone" data-z="${esc(p.zone_id)}"><h2 class="ns-h2">${esc(title(p.zone_id))}</h2>
        <div class="wc-plotrow">${pic}<p class="wc-claim__text">${esc(r ? t('fc_phrase_' + m) : cl > 0 ? t('fc_cloud') : st.rules ? t('fc_young_plot') : t('fc_no_low'))}</p></div>
        ${r && cl > 0 ? `<p class="ns-caption wc-tight">${esc(t('fc_cloud_part'))}</p>` : ''}
        ${r ? `<b>${esc(t('fc_look_right'))}</b><div class="wc-za"></div><p class="wc-said"></p>` : ''}
        ${m === 'green' ? `<div class="fc-plotchart"></div>` : ''}</div>`;
    }).join('');
    st.plots.forEach(p => {
      const card = host.querySelector(`[data-z="${p.zone_id}"]`), r = x.low[p.zone_id];
      if (r) {
        const said = card.querySelector('.wc-said'), showSaid = a => { said.textContent = a ? t('wc_you_said', { answer: ansLabel(a).toLowerCase() }) : ''; };
        const prev = prevAns(x.band, p.zone_id); showSaid(prev && prev.answer);
        choiceGroup(card.querySelector('.wc-za'), ANSWERS.map(a => ({ value: a, label: ansLabel(a) })), { cols: 3, selected: prev ? prev.answer : null, onPick: v => {
          logAnswer({ screen: 'crop', action: 'crop_check_answer', zone: p.zone_id, layer: x.band, reading_date: date,
            value_shown: `map=${m}|lowest=${Math.round(100 * (r.squares.length / r.count))}%|cut=${r.cut.toFixed(3)}|median=${r.median.toFixed(3)}|n=${r.squares.length}/${r.count}`, answer: v });
          showSaid(v); toast(t('wc_thanks'));
        } });
      }
      const ch = card.querySelector('.fc-plotchart');
      if (ch) {
        const clear = new Set((S2.dates || []).filter(d => d.cloud_fraction_farm <= CLAIMS.cloud_max_farm).map(d => d.date));
        const pts = seriesFor(farm.zoneStats, 'NDVI', p.zone_id).filter(q => q.mean != null && clear.has(q.date) && q.date <= date && q.date >= addDays(date, -45)).map(q => ({ date: q.date, value: +q.mean.toFixed(3) }));
        if (pts.length >= 2) timeSeriesChart(ch, { series: [{ name: t('fc_green_y'), color: cssTok('--ns-chart-3', '#1E7B3B'), points: pts }], yLabel: t('fc_green_y'), height: 150 });
        else ch.innerHTML = `<p class="ns-caption">${esc(t('wc_chart_none'))}</p>`;
      }
    });
  }

  // ---------- tap: how that square compares, and which plot it is in (questions are on the plot cards)
  if (map) map.on('click', e => {
    const x = st.maps[tab];
    if (!x || !x.layer) return;
    const h = pixelAt(x.layer, e.lngLat);
    if (h && x.layer.cloud && x.layer.cloud[h.row * x.layer.width + h.col]) {
      spot.classList.toggle('is-top', e.point.y > mapEl.clientHeight / 2);
      spot.innerHTML = `<div class="wc-spot__head"><span class="wc-spot__title">${esc(t('fc_cloud'))}</span>
        <button type="button" class="wc-spot__x" aria-label="${esc(t('wc_close'))}">${icon('x', 24)}</button></div>`;
      spot.hidden = false; spot.querySelector('.wc-spot__x').onclick = hide;
      setSpot(map, pixelRing(x.layer, h.col, h.row)); raiseSpot(map);
      return;
    }
    if (!h || !h.valid || !x.paint[h.row * x.layer.width + h.col]) { hide(); return; }
    const i = h.row * x.layer.width + h.col, z = x.zoneOf[i], r = z && x.low[z], inLow = r && r.squares.includes(i);
    const cls = greenClass(h.value, x.stats) || 'avg';
    spot.classList.toggle('is-top', e.point.y > mapEl.clientHeight / 2);
    spot.innerHTML = `<div class="wc-spot__head"><span class="wc-spot__title">${esc(z ? title(z) + ': ' : '')}${esc(inLow ? t('fc_tap_low_' + tab) : t('fc_spot_' + tab + '_' + cls))}</span>
      <button type="button" class="wc-spot__x" aria-label="${esc(t('wc_close'))}">${icon('x', 24)}</button></div>
      ${z && r ? `<button type="button" class="ns-btn ns-btn--secondary" id="goplot">${esc(t('fc_go_question'))}</button>` : ''}`;
    spot.hidden = false; spot.querySelector('.wc-spot__x').onclick = hide;
    const go = spot.querySelector('#goplot');
    if (go) go.onclick = () => { hide(); el.querySelector(`#plots [data-z="${z}"]`).scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    setSpot(map, pixelRing(x.layer, h.col, h.row)); raiseSpot(map);
  });
  el.querySelectorAll('.fc-tab').forEach(b => b.onclick = () => { show(b.dataset.m); logAction({ screen: 'crop', action: 'map_tab', answer: b.dataset.m }); });
  el.querySelector('#cphoto').onclick = () => { try { sessionStorage.setItem('nansei_photo_ctx', JSON.stringify({ zone: 'FARM', tag: 'other' })); } catch (e) { /* ignore */ } navigate('photo'); };
  show(MAPS.includes(tab) ? tab : 'green');
}
