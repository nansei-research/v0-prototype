// F6 Send a photo: camera or gallery, zone (GPS pre-fill when allowed), tag, note. Zone/tag can be preselected via
// sessionStorage `nansei_photo_ctx` = {zone, tag} (read and cleared here).
import { uploadPhoto } from '../core/logger.js';
import { REPLY_PROMISE } from '../config.js';
import { getLang } from '../i18n/index.js';
import { icon, esc, choiceGroup, toast, zoneLabel } from '../core/ui.js';

export async function render(el, ctx) {
  const { farm, user, t, navigate } = ctx;
  const zones = farm.zoneStats.zones;
  const st = { file: null, url: '', zone: 'FARM', tag: '', note: '' };
  try {
    const c = JSON.parse(sessionStorage.getItem('nansei_photo_ctx') || 'null'); sessionStorage.removeItem('nansei_photo_ctx');
    if (c) {
      if (c.zone === 'FARM' || zones.some(z => z.zone_id === c.zone)) st.zone = c.zone;
      if (['moisture', 'disease', 'pest', 'other'].includes(c.tag)) st.tag = c.tag;
    }
  } catch (e) { /* no context */ }

  function pick() {
    el.innerHTML = `<div class="ns-body">
        <div class="app-title"><h1 class="ns-h1">${esc(t('photo_title'))}</h1><p class="app-lead">${esc(t('photo_sub'))}</p></div>
        <button type="button" class="app-bigbtn app-bigbtn--yes" id="cam">${icon('camera', 36)}<span>${esc(t('take_photo'))}</span></button>
        <button type="button" class="app-bigbtn" id="gal">${icon('image', 36)}<span>${esc(t('choose_photo'))}</span></button>
        <input type="file" accept="image/*" capture="environment" id="fcam" hidden>
        <input type="file" accept="image/*" id="fgal" hidden>
      </div>`;
    const got = e => { const f = e.target.files && e.target.files[0]; if (!f) return; st.file = f; st.url = URL.createObjectURL(f); details(); locate(); };
    el.querySelector('#fcam').onchange = got; el.querySelector('#fgal').onchange = got;
    el.querySelector('#cam').onclick = () => el.querySelector('#fcam').click();
    el.querySelector('#gal').onclick = () => el.querySelector('#fgal').click();
  }
  function locate() {
    if (!user.consent || !navigator.geolocation || !window.turf || !farm.geojson) return;
    navigator.geolocation.getCurrentPosition(pos => {
      const pt = turf.point([pos.coords.longitude, pos.coords.latitude]);
      const f = farm.geojson.features.find(x => x.properties.kind === 'zone' && turf.booleanPointInPolygon(pt, x));
      if (f && st.zone === 'FARM' && el.querySelector('#g-zone')) {
        st.zone = f.properties.zone_id;
        zonePick();
        const h = el.querySelector('#gpsnote'); if (h) h.textContent = t('gps_matched', { zone: zoneLabel(f.properties.zone_name) });
      }
    }, () => {}, { timeout: 8000, maximumAge: 60000 });
  }
  function zonePick() {
    choiceGroup(el.querySelector('#g-zone'), [{ value: 'FARM', label: t('not_sure'), icon: 'pin' }, ...zones.map(z => ({ value: z.zone_id, label: zoneLabel(z.zone_name), icon: 'pin' }))], { selected: st.zone, cols: 2, onPick: v => st.zone = v });
  }
  function details() {
    el.innerHTML = `<div class="ns-body">
        <img class="app-preview" src="${esc(st.url)}" alt="">
        <h2 class="ns-h2">${esc(t('q_zone_photo'))}</h2><p class="app-hint" id="gpsnote"></p><div id="g-zone"></div>
        <h2 class="ns-h2">${esc(t('q_tag'))}</h2><div id="g-tag"></div>
        <label class="ns-field"><span class="ns-label">${esc(t('note_label'))}</span><input class="ns-input" id="note" type="text" maxlength="200"></label>
        <p class="app-err" id="err" role="alert"></p>
      </div>
      <div class="ns-action-bar app-actions"><button class="ns-btn ns-btn--primary" id="send" disabled>${esc(t('send'))}</button><button class="ns-btn ns-btn--quiet" id="redo">${esc(t('other_photo'))}</button></div>`;
    zonePick();
    choiceGroup(el.querySelector('#g-tag'), [['moisture', 'drop'], ['disease', 'leaf'], ['pest', 'warn'], ['other', 'list']].map(([v, i]) => ({ value: v, label: t('tag_' + v), icon: i })),
      { selected: st.tag || null, cols: 2, onPick: v => { st.tag = v; el.querySelector('#send').disabled = false; } });
    if (st.tag) el.querySelector('#send').disabled = false;
    el.querySelector('#note').oninput = e => st.note = e.target.value;
    el.querySelector('#redo').onclick = pick;
    const send = el.querySelector('#send');
    send.onclick = async () => {
      send.disabled = true; send.textContent = t('sending');
      try {
        await uploadPhoto(st.file, { screen: 'photo', action: 'photo', zone: st.zone, answer: st.tag, note: st.note });
        toast(t('thanks'));
        confirmed();
      } catch (e) { console.error(e); send.disabled = false; send.textContent = t('send'); el.querySelector('#err').textContent = t('photo_err'); }
    };
  }
  function confirmed() {
    el.innerHTML = `<div class="ns-body"><div class="app-big"><span class="app-bigcheck">${icon('check', 44)}</span>
        <h1 class="ns-h1">${esc(t('thanks'))}</h1><p class="app-lead app-center-t">${esc(REPLY_PROMISE[getLang()] || REPLY_PROMISE.en)}</p></div></div>
      <div class="ns-action-bar app-actions"><button class="ns-btn ns-btn--primary" id="home">${esc(t('back_home'))}</button><button class="ns-btn ns-btn--quiet" id="more">${esc(t('another_photo'))}</button></div>`;
    el.querySelector('#home').onclick = () => navigate('home');
    el.querySelector('#more').onclick = () => { st.file = null; st.tag = ''; st.note = ''; pick(); };
  }
  pick();
}
