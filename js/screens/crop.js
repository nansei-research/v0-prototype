// F4 Crop: greenness pixels (last clear date), weak patch outlined, weekly claim with True / Not true (+ reason) / Send photo.
import '../i18n/water-crop.js';
import { CLAIMS } from '../config.js';
import { fmtDate } from '../core/data.js';
import { logAction, getLocalLogs } from '../core/logger.js';
import { icon, esc, toast, choiceGroup, zoneLabel } from '../core/ui.js';
import { createMap, addFarm, setPixelOverlay, tapOnly, setSpot, raiseSpot } from '../lib/map.js';
import { greenLayer, pixelAt, pixelRing } from '../lib/pixels.js';
import { weeklyClaim, summary } from '../lib/claims.js';
import { ensureCss, farmBbox, setMap, releaseMap } from './water.js';

const REASONS = [['harvested', 'sun'], ['waterlogged', 'drop'], ['new_planting', 'leaf'], ['other', 'list']];

export async function render(el, ctx) {
  ensureCss();
  const { farm, user, t, navigate } = ctx;
  releaseMap();
  const claim = weeklyClaim(farm, CLAIMS);
  const nextS2 = farm.manifest.sources.S2.next_expected;
  const zoneName = claim.zone ? (farm.zoneStats.zones.find(z => z.zone_id === claim.zone) || {}).zone_name : '';
  const prevRow = () => getLocalLogs().filter(r => r.user_id === user.user_id && r.action === 'claim_answer' && r.reading_date === claim.image_date && r.value_shown === summary(claim)).pop();
  const st = { reason: '', text: '' };

  // greenness pixels from the raw GeoTIFF (last clear date); on failure fall back to the overlay PNG
  let gp = null;
  if (claim.image_date) {
    try { gp = await greenLayer(farm, claim.image_date); }
    catch (e) { console.warn('pixels: GeoTIFF path unavailable, falling back to the overlay PNG', e); }
  }
  const ovN = farm.overlays && farm.overlays.layers && farm.overlays.layers.NDVI && farm.overlays.layers.NDVI.dates && farm.overlays.layers.NDVI.dates[claim.image_date];
  const s2m = (farm.manifest.sources.S2 && farm.manifest.sources.S2.pixel_size_m) || 10;
  const dateLine = (claim.image_date ? t('wc_c_image', { date: fmtDate(claim.image_date) }) : t('wc_c_no_image')) + (nextS2 ? ' · ' + t('wc_c_next', { date: fmtDate(nextS2) }) : '');

  el.innerHTML = `<div class="ns-body">
    <div><h1 class="ns-h1">${esc(t('wc_crop_title'))}</h1></div>
    <p class="wc-readline">${icon('clock', 18)}<span>${esc(dateLine)}</span></p>
    ${claim.cloudy_latest || !claim.image_date ? `<div class="ns-notice" role="status">${icon('cloud', 22)}<span>${esc(claim.last_clear_date ? t('wc_c_cloud', { date: fmtDate(claim.last_clear_date) }) : t('wc_c_cloud_none'))}</span></div>` : ''}
    <div class="ns-map wc-map" id="cmap"><div class="wc-spot" id="cspot" hidden></div></div>
    <div class="ns-legend wc-legend">
      <span class="wc-legend-word">${esc(t('wc_c_less'))}</span><i class="ns-legend__ramp"></i><span class="wc-legend-word">${esc(t('wc_c_more'))}</span>
      ${claim.zone ? `<span><i class="wc-sw wc-sw--outline"></i>${esc(t('wc_c_outlined', { zone: zoneLabel(zoneName) }))}</span>` : ''}
      <span>${esc(t('px_each', { m: s2m }))}</span>
    </div>
    ${gp ? `<p class="ns-caption wc-tight">${esc(t('wc_c_tap'))}</p>` : ''}
    <section class="ns-card ns-card--sand wc-claim">
      <p class="wc-claim__text">${esc(t(claim.text_key, { ...claim.vars, zone: claim.vars.zone ? zoneLabel(claim.vars.zone) : undefined }))}</p>
      <p class="ns-caption">${esc(t('wc_c_help'))}</p>
      <div id="main"></div>
      <p class="wc-said" id="said"></p>
    </section>
    <div class="wc-why" id="why" hidden>
      <h2 class="ns-h2">${esc(t('wc_c_why'))}</h2>
      <div id="reasons"></div>
      <input type="text" class="ns-input" id="other" maxlength="120" placeholder="${esc(t('wc_c_other_ph'))}" aria-label="${esc(t('wc_c_other_ph'))}" hidden>
    </div>
  </div>
  <div class="ns-action-bar" id="cta" hidden><button type="button" class="ns-btn ns-btn--primary" id="send">${esc(t('wc_send'))}</button></div>`;

  const said = el.querySelector('#said'), why = el.querySelector('#why'), cta = el.querySelector('#cta'), other = el.querySelector('#other'), send = el.querySelector('#send');
  const row = (answer, note) => logAction({ screen: 'crop', action: 'claim_answer', zone: claim.zone || 'FARM', layer: claim.values.layer || '',
    reading_date: claim.image_date || '', value_shown: summary(claim), answer, note: note || '' });
  const showSaid = a => { said.textContent = a ? t('wc_c_you_said', { answer: t(a === 'true' ? 'wc_c_true' : 'wc_c_not_true') }) : ''; };
  const updateSend = () => { send.disabled = !st.reason || (st.reason === 'other' && !st.text.trim()); };

  choiceGroup(el.querySelector('#main'), [
    { value: 'true', label: t('wc_c_true'), icon: 'check' }, { value: 'not_true', label: t('wc_c_not_true'), icon: 'x' }, { value: 'photo', label: t('wc_c_photo'), icon: 'camera' }
  ], { cols: 2, selected: (prevRow() || {}).answer || null, onPick: v => {
    if (v === 'photo') { try { sessionStorage.setItem('nansei_photo_ctx', JSON.stringify({ zone: claim.zone || 'FARM', tag: 'other' })); } catch (e) { /* ignore */ } navigate('photo'); return; }
    if (v === 'true') { row('true', ''); why.hidden = true; cta.hidden = true; showSaid('true'); toast(t('wc_thanks')); return; }
    why.hidden = false; cta.hidden = false; showSaid(null); updateSend();
    why.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } });
  const p = prevRow(); showSaid(p && p.answer);
  choiceGroup(el.querySelector('#reasons'), REASONS.map(([v, i]) => ({ value: v, label: t('wc_r_' + v), icon: i })), { cols: 2, onPick: v => {
    st.reason = v; other.hidden = v !== 'other'; if (v === 'other') other.focus(); updateSend();
  } });
  other.oninput = e => { st.text = e.target.value; updateSend(); };
  send.disabled = true;
  send.onclick = () => {
    row('not_true', st.reason === 'other' ? 'other:' + st.text.trim() : st.reason);
    showSaid('not_true'); why.hidden = true; cta.hidden = true; toast(t('wc_thanks'));
  };

  const mapEl = el.querySelector('#cmap');
  try {
    const map = await createMap(mapEl, { bbox: farmBbox(farm, 0.1) });
    setMap(map);
    tapOnly(map, { zoom: true });
    if (gp) setPixelOverlay(map, 'gp', { url: gp.url, bounds: gp.layer.bounds, opacity: 1 });
    else if (ovN) setPixelOverlay(map, 'gp', { url: farm.basePath + ovN.file, bounds: farm.overlays.S2.bounds, opacity: 0.8 });
    addFarm(map, farm.geojson, { showNeighbours: false, highlightZone: claim.zone, quiet: true, labels: false });
    const cspot = el.querySelector('#cspot');
    const hide = () => { cspot.hidden = true; setSpot(map, null); };
    map.on('click', e => {
      if (!gp) return;
      const h = pixelAt(gp.layer, e.lngLat);
      if (!h || !h.valid) { hide(); return; }
      cspot.classList.toggle('is-top', e.point.y > mapEl.clientHeight / 2);
      cspot.innerHTML = `<div class="wc-spot__head"><span class="wc-spot__title">${esc(t('wc_c_spot_' + h.cls))}</span><button type="button" class="wc-spot__x" aria-label="${esc(t('wc_close'))}">${icon('x', 24)}</button></div>`;
      cspot.hidden = false; cspot.querySelector('.wc-spot__x').onclick = hide;
      setSpot(map, pixelRing(gp.layer, h.col, h.row)); raiseSpot(map);
    });
  } catch (e) { console.error(e); mapEl.insertAdjacentHTML('beforeend', `<div class="ns-notice ns-notice--error wc-maperr" role="alert">${esc(t('wc_map_error'))}</div>`); }
}
