// F5 Log watering: "I watered" / "Didn't water today", then zone, duration, method, when, note. Shows the last 10 logs.
import { logAction, getLocalLogs } from '../core/logger.js';
import { fmtDate } from '../core/data.js';
import { icon, esc, choiceGroup, toast, zoneLabel } from '../core/ui.js';

export async function render(el, ctx) {
  const { farm, user, t, navigate } = ctx;
  const zones = farm.zoneStats.zones;
  const zname = id => { const z = zones.find(x => x.zone_id === id); return z ? zoneLabel(z.zone_name) : t('whole_farm'); };
  const form = { zone: 'FARM', duration: '', method: '', when: 'now', text: '' };

  function history() {
    const rows = getLocalLogs().filter(r => r.user_id === user.user_id && r.action === 'watering_log').reverse().slice(0, 10);
    if (!rows.length) return `<p class="app-hint">${esc(t('logs_none'))}</p>`;
    return `<div class="app-list">` + rows.map(r => {
      let n = {}; try { n = JSON.parse(r.note || '{}'); } catch (e) {}
      const w = r.answer === 'watered';
      return `<div class="app-row"><span class="app-dot ${w ? '' : 'app-dot--none'}">${icon(w ? 'drop' : 'x', 22)}</span>
        <div><b>${esc(t(w ? 'logs_watered' : 'logs_not_watered', { date: fmtDate(n.when || r.ts) }))}</b>
        <span class="sub">${esc(zname(r.zone))}${n.duration ? ' · ' + esc(t('dur_' + n.duration)) : ''}${n.method ? ' · ' + esc(t('meth_' + n.method)) : ''}</span></div></div>`;
    }).join('') + `</div>`;
  }
  function save(answer) {
    const when = form.when === 'yesterday' ? new Date(Date.now() - 864e5) : new Date();
    const note = { when: when.toISOString(), text: form.text };
    if (answer === 'watered') { note.duration = form.duration; note.method = form.method; }
    logAction({ screen: 'log', action: 'watering_log', zone: answer === 'watered' ? form.zone : 'FARM', answer, note: JSON.stringify(note) });
    toast(t('thanks'));
    done();
  }
  function done() {
    el.innerHTML = `<div class="ns-body">
        <div class="app-big"><span class="app-bigcheck">${icon('check', 44)}</span><h1 class="ns-h1">${esc(t('thanks'))}</h1></div>
        <h2 class="ns-h2">${esc(t('logs_title'))}</h2>${history()}</div>
      <div class="ns-action-bar"><button class="ns-btn ns-btn--primary" id="home">${esc(t('back_home'))}</button></div>`;
    el.querySelector('#home').onclick = () => navigate('home');
  }
  function start() {
    el.innerHTML = `<div class="ns-body">
        <h1 class="ns-h1">${esc(t('log_title'))}</h1>
        <button type="button" class="app-bigbtn app-bigbtn--yes" id="yes">${icon('drop', 36)}<span>${esc(t('i_watered'))}</span></button>
        <button type="button" class="app-bigbtn" id="no">${icon('x', 36)}<span>${esc(t('not_watered'))}</span></button>
        <h2 class="ns-h2">${esc(t('logs_title'))}</h2>${history()}</div>`;
    el.querySelector('#yes').onclick = formStep;
    el.querySelector('#no').onclick = () => save('not_watered');
  }
  function formStep() {
    el.innerHTML = `<div class="ns-body">
        <h1 class="ns-h1">${esc(t('i_watered'))}</h1>
        <h2 class="ns-h2">${esc(t('q_zone'))}</h2><div id="g-zone"></div>
        <h2 class="ns-h2">${esc(t('q_duration'))}</h2><div id="g-dur"></div>
        <h2 class="ns-h2">${esc(t('q_method'))}</h2><div id="g-meth"></div>
        <h2 class="ns-h2">${esc(t('q_when'))}</h2><div id="g-when"></div>
        <label class="ns-field"><span class="ns-label">${esc(t('note_label'))}</span><input class="ns-input" id="txt" type="text" maxlength="200"></label>
        <p class="app-hint"><a class="app-link" href="#/photo">${esc(t('send_photo_link'))}</a></p>
      </div>
      <div class="ns-action-bar app-actions"><button class="ns-btn ns-btn--primary" id="save" disabled>${esc(t('save'))}</button><button class="ns-btn ns-btn--quiet" id="cancel">${esc(t('cancel'))}</button></div>`;
    const ok = () => { el.querySelector('#save').disabled = !(form.duration && form.method); };
    choiceGroup(el.querySelector('#g-zone'), [{ value: 'FARM', label: t('whole_farm'), icon: 'pin' }, ...zones.map(z => ({ value: z.zone_id, label: zoneLabel(z.zone_name), icon: 'drop' }))], { selected: form.zone, cols: 2, onPick: v => form.zone = v });
    choiceGroup(el.querySelector('#g-dur'), [{ value: 'lt1h', label: t('dur_lt1h'), icon: 'clock' }, { value: '1to3h', label: t('dur_1to3h'), icon: 'clock' }, { value: 'gt3h', label: t('dur_gt3h'), icon: 'clock' }], { cols: 3, onPick: v => { form.duration = v; ok(); } });
    choiceGroup(el.querySelector('#g-meth'), [{ value: 'drip', label: t('meth_drip'), icon: 'drop' }, { value: 'flood', label: t('meth_flood'), icon: 'wave' }, { value: 'sprinkler', label: t('meth_sprinkler'), icon: 'spray' }], { cols: 3, onPick: v => { form.method = v; ok(); } });
    choiceGroup(el.querySelector('#g-when'), [{ value: 'now', label: t('when_now') }, { value: 'yesterday', label: t('when_yesterday') }], { selected: 'now', cols: 2, onPick: v => form.when = v });
    el.querySelector('#txt').oninput = e => form.text = e.target.value;
    el.querySelector('#save').onclick = () => save('watered');
    el.querySelector('#cancel').onclick = start;
  }
  start();
}
