// F5 Log watering (21 Dec): one plot at a time, the last 4 days as rows, hours of watering per day.
// Plots are pictures (farm with the plot highlighted) with a tick once saved. Each day: – (no water) / <1 / 1 / 2 / 3 / 4+ hours,
// or "Not sure" (the caretaker can fill those in later). Rows are prefilled from earlier saves; the latest row for a plot
// and day wins. The watering method is not asked: it is recorded when the farm is set up.
// Row: action watering_log, zone = plot, answer watered | not_watered | not_sure, note {when: YYYY-MM-DD, hours}.
import '../i18n/fieldcards.js';
import { LOG_CFG } from '../config.js';
import { logAction, getLocalLogs } from '../core/logger.js';
import { fmtDate } from '../core/data.js';
import { icon, esc, toast, zoneLabel } from '../core/ui.js';
import { latestDayRows, dayKey, addDays } from '../lib/fieldcards.js';
import { plotPicture } from '../lib/plotpic.js';
import { ensureCss, cssTok } from './water.js';

const HOURS = ['none', 'lt2', '2to4', 'gt4'];   // walkthrough 21 Dec: three hour options + No + Not sure
const OLD = { lt1: 'lt2', 1: 'lt2', 2: '2to4', 3: '2to4', '4plus': 'gt4' };   // rows saved with the earlier 5 options
const localDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

export async function render(el, ctx) {
  ensureCss();
  const { farm, user, t, navigate } = ctx;
  const zones = farm.zoneStats.zones.length ? farm.zoneStats.zones : [{ zone_id: 'FARM', zone_name: '' }];
  const today = localDay();
  const days = Array.from({ length: LOG_CFG.days_shown }, (_, i) => addDays(today, -i));
  const pics = { grey: cssTok('--ns-stone-200', '#E6DED6'), line: cssTok('--ns-text', '#221F1B'), fill: cssTok('--ns-sage-300', '#B4D9A9') };
  const pic = (z, cls) => z.zone_id === 'FARM' ? '' : plotPicture({ farm, zoneId: z.zone_id, fill: pics.fill, grey: pics.grey, line: pics.line, label: zoneLabel(z.zone_name) }).replace('class="wc-plotpic"', `class="wc-plotpic ${cls}"`);
  const mine = () => getLocalLogs().filter(r => r.farm_id === user.farm_id);   // owner and caretaker share the farm's log on a shared phone
  const key = (zid, d) => dayKey(user.farm_id, zid, d);
  const saved = () => latestDayRows(mine());
  const valueOf = r => !r ? null : r.answer === 'not_sure' ? 'not_sure' : r.answer === 'not_watered' ? 'none' : r.answer === 'watered' ? (HOURS.includes(r.hours) ? r.hours : OLD[r.hours] || 'lt2') : null;
  const doneFor = zid => days.every(d => saved().has(key(zid, d)));
  let cur = (zones.find(z => !doneFor(z.zone_id)) || zones[0]).zone_id;
  let pick = {};

  function load() { const s = saved(); pick = {}; days.forEach(d => { pick[d] = valueOf(s.get(key(cur, d))); }); }
  function dayName(d, i) { return i === 0 ? t('fc_today') : i === 1 ? t('fc_yesterday') : t('fc_dow_' + new Date(d + 'T00:00:00Z').getUTCDay()); }

  function draw() {
    const z = zones.find(x => x.zone_id === cur);
    el.innerHTML = `<div class="ns-body">
      <h1 class="ns-h1">${esc(t('fc_log_title'))}</h1>
      ${zones.length > 1 ? `<div class="fc-plottabs" role="tablist" aria-label="${esc(t('fc_plots'))}">${zones.map(x => `
        <button type="button" role="tab" class="fc-plottab" data-z="${esc(x.zone_id)}" aria-selected="${x.zone_id === cur}" aria-label="${esc(zoneLabel(x.zone_name))}">
          ${pic(x, 'fc-plottab__pic')}${doneFor(x.zone_id) ? `<span class="fc-tick">${icon('check', 16)}</span>` : ''}</button>`).join('')}</div>` : ''}
      ${z.zone_id !== 'FARM' ? `<div class="fc-bigpic">${pic(z, 'fc-bigpic__svg')}</div>` : ''}
      <p class="fc-hourshead">${esc(t('fc_hours_q'))}</p>
      <div class="fc-days">${days.map((d, i) => `
        <div class="fc-day" data-d="${d}">
          <div class="fc-day__head"><span><b>${esc(dayName(d, i))}</b> <span class="fc-day__date ns-num">${esc(fmtDate(d))}</span></span>
            <button type="button" class="fc-chip fc-chip--unsure" data-v="not_sure" aria-pressed="${pick[d] === 'not_sure'}">${esc(t('fc_not_sure'))}</button></div>
          <div class="fc-hours">${HOURS.map(h => `<button type="button" class="fc-chip" data-v="${h}" aria-pressed="${pick[d] === h}" aria-label="${esc(t('fc_h_' + h + '_long'))}">${esc(t('fc_h_' + h))}</button>`).join('')}</div>
        </div>`).join('')}</div>
      <p class="app-err" id="err" role="alert"></p>
    </div>
    <div class="ns-action-bar app-actions">
      <button class="ns-btn ns-btn--primary" id="save">${esc(t('save'))}</button>
      ${zones.length > 1 ? `<button class="ns-btn ns-btn--quiet" id="all">${esc(t('fc_same_all'))}</button>` : ''}
    </div>`;
    el.querySelectorAll('.fc-plottab').forEach(b => b.onclick = () => { cur = b.dataset.z; load(); draw(); });
    el.querySelectorAll('.fc-day').forEach(row => row.querySelectorAll('.fc-chip').forEach(b => b.onclick = () => {
      const d = row.dataset.d; pick[d] = b.dataset.v;
      row.querySelectorAll('.fc-chip').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      el.querySelector('#err').textContent = '';
    }));
    el.querySelector('#save').onclick = () => save([cur]);
    const all = el.querySelector('#all'); if (all) all.onclick = () => save(zones.map(x => x.zone_id));
  }

  function save(zids) {
    if (days.some(d => !pick[d])) { el.querySelector('#err').textContent = t('fc_pick_each'); return; }
    const s = saved();
    zids.forEach(zid => days.forEach(d => {
      const v = pick[d];
      if (valueOf(s.get(key(zid, d))) === v) return;              // unchanged: the earlier row still stands
      const answer = v === 'not_sure' ? 'not_sure' : v === 'none' ? 'not_watered' : 'watered';
      logAction({ screen: 'log', action: 'watering_log', zone: zid, reading_date: d, answer,
        note: JSON.stringify(answer === 'watered' ? { when: d, hours: v } : { when: d }) });
    }));
    const next = zones.find(z => !doneFor(z.zone_id));
    if (next) { toast(t('fc_saved_plot')); cur = next.zone_id; load(); draw(); return; }
    finished();
  }

  function finished() {
    const s = saved();
    const unsure = zones.some(z => days.some(d => { const r = s.get(key(z.zone_id, d)); return r && r.answer === 'not_sure'; }));
    el.innerHTML = `<div class="ns-body">
        <div class="app-big"><span class="app-bigcheck">${icon('check', 44)}</span><h1 class="ns-h1">${esc(t('thanks'))}</h1></div>
        ${unsure ? `<div class="ns-notice" role="status">${icon('info', 22)}<span>${esc(t(user.role === 'caretaker' ? 'fc_unsure_owner' : 'fc_unsure_caretaker'))}</span></div>` : ''}
      </div>
      <div class="ns-action-bar app-actions"><button class="ns-btn ns-btn--primary" id="home">${esc(t('back_home'))}</button>
        <button class="ns-btn ns-btn--quiet" id="edit">${esc(t('fc_edit'))}</button></div>`;
    el.querySelector('#home').onclick = () => navigate('home');
    el.querySelector('#edit').onclick = () => { cur = zones[0].zone_id; load(); draw(); };
  }

  load(); draw();
}
