// F7 Updates: replies from the team (newest first) plus the user's own logs and answers as a simple timeline.
import { APPS_SCRIPT_URL } from '../config.js';
import { getLocalLogs } from '../core/logger.js';
import { fmtDate } from '../core/data.js';
import { icon, esc, zoneLabel } from '../core/ui.js';
import '../i18n/water-crop.js';
import '../i18n/fieldcards.js';
import { plotTitle } from './water.js';
import { ANSWER_ACTIONS, latestAnswers } from '../team/validate.js';

const SHOW = ['moisture_answer', 'watered_prompt_answer', 'claim_answer', 'watering_log', 'photo', 'patch_answer', 'emergence_answer', 'crop_check_answer'];

export async function render(el, ctx) {
  const { farm, user, t, navigate } = ctx;
  const zname = id => (id && id !== 'FARM' && farm.zoneStats.zones.some(x => x.zone_id === id) ? plotTitle(farm, id, t) : t('whole_farm'));   // "Plot 1"…
  let rows = getLocalLogs().filter(r => r.farm_id === user.farm_id);        // a tester login has several farms
  if (APPS_SCRIPT_URL) {
    try {
      const r = await fetch(`${APPS_SCRIPT_URL}?type=updates&user_id=${encodeURIComponent(user.user_id)}&farm_id=${encodeURIComponent(user.farm_id)}`).then(x => x.json());
      if (r.ok) { const seen = new Set(rows.map(x => x.event_id)); rows = rows.concat(r.rows.filter(x => !seen.has(x.event_id))); }
    } catch (e) { /* offline: local only */ }
  }
  rows = rows.slice().sort((a, b) => (a.ts < b.ts ? 1 : -1));
  const replies = rows.filter(r => r.action === 'team_reply' && r.user_id === user.user_id);
  const own = rows.filter(r => r.user_id === user.user_id && SHOW.includes(r.action));
  const standing = new Set(latestAnswers(own.filter(r => ANSWER_ACTIONS.includes(r.action))));      // a changed answer shows once
  const mine = own.filter(r => !ANSWER_ACTIONS.includes(r.action) || standing.has(r));

  function describe(r) {
    const z = zname(r.zone);
    switch (r.action) {
      case 'moisture_answer': {
        const shownBand = (/^band=(\w+)/.exec(r.value_shown || '') || [])[1];
        if (shownBand) return t('upd_moisture', { zone: z, answer: t('fc_soil_' + (r.answer === 'yes' ? shownBand : r.answer)).toLowerCase() });
        return ['yes', 'no'].includes(r.answer) ? t('fc_upd_moist_yn', { zone: z, answer: t('wc_' + r.answer) }) : t('upd_moisture', { zone: z, answer: t('wc_ans_' + r.answer) });
      }
      case 'watered_prompt_answer': return t('upd_watered_prompt', { zone: z, answer: t(['yes', 'no'].includes(r.answer) ? r.answer : 'ans_' + r.answer) });
      case 'claim_answer': return t('upd_claim', { answer: t(r.answer === 'true' ? 'claim_true' : 'claim_not_true') });
      case 'watering_log': {
        let h = ''; try { h = (JSON.parse(r.note || '{}') || {}).hours || ''; } catch (e) { /* old row */ }
        const day = fmtDate(r.reading_date || r.ts);
        if (r.answer === 'not_sure') return t('fc_upd_unsure', { zone: z, date: day });
        if (r.answer !== 'watered') return t('fc_upd_none', { zone: z, date: day });
        return t('fc_upd_hours', { zone: z, date: day, hours: h ? t('fc_h_' + h + '_long') : '' });
      }
      case 'patch_answer': { const m = (/map=(\w+)/.exec(r.value_shown || '') || [])[1] || 'green';
        return t('fc_upd_patch', { map: t('fc_map_' + m), answer: ['yes', 'no'].includes(r.answer) ? t('wc_' + r.answer) : r.answer === 'same' ? t('wc_same') : t('fc_' + m + '_' + r.answer) }); }
      case 'crop_check_answer': { const m = (/map=(\w+)/.exec(r.value_shown || '') || [])[1] || 'green';
        return t('fc_upd_patch', { map: z + ', ' + t('fc_map_' + m), answer: t('fc_ans_' + r.answer).toLowerCase() }); }
      case 'emergence_answer': return t('fc_upd_emerge', { zone: z, answer: t('fc_emerge_' + r.answer) });
      case 'photo': return t('upd_photo', { tag: t('tag_' + r.answer) });
      default: return r.action;
    }
  }
  const ic = a => ({ moisture_answer: 'drop', watered_prompt_answer: 'drop', claim_answer: 'leaf', patch_answer: 'leaf', emergence_answer: 'leaf', crop_check_answer: 'leaf', watering_log: 'book', photo: 'camera' }[a] || 'list');
  el.innerHTML = `<div class="ns-body">
      <h1 class="ns-h1">${esc(t('upd_title'))}</h1>
      <h2 class="ns-h2">${esc(t('upd_replies'))}</h2>
      ${replies.length ? replies.map(r => `<div class="ns-card ns-card--mist app-reply">${icon('mail', 28)}<div><b>${esc(fmtDate(r.ts))}</b><p>${esc(r.note)}</p></div></div>`).join('') : `<p class="app-hint">${esc(t('upd_no_replies'))}</p>`}
      <h2 class="ns-h2">${esc(t('upd_mine'))}</h2>
      ${mine.length ? `<div class="app-list">` + mine.map(r => `<div class="app-row"><span class="app-dot">${icon(ic(r.action), 22)}</span><div><b>${esc(describe(r))}</b><span class="sub">${esc(fmtDate(r.ts))}${r.reading_date && r.action !== 'watering_log' ? ' · ' + esc(t('upd_reading', { date: fmtDate(r.reading_date) })) : ''}</span></div></div>`).join('') + `</div>` : `<p class="app-hint">${esc(t('upd_none'))}</p>`}
    </div>
    <div class="ns-action-bar"><button type="button" class="ns-btn ns-btn--primary" id="upd-photo">${icon('camera', 22)} ${esc(t('nav_photo'))}</button></div>`;
  el.querySelector('#upd-photo').onclick = () => navigate('photo');
}
