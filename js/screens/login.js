// F1 Login (21 Dec): mobile number + password (no SMS provider, so no OTP), checked by the backend with a POST; 10 wrong
// passwords lock the number for 15 minutes. Then, once per device and number: "Who are you?" Owner / Caretaker + name,
// which is tagged on every log row (reporter). Consent is required. Demo mode: fixed number and password from config.
import '../i18n/fieldcards.js';
import { APPS_SCRIPT_URL, DEMO } from '../config.js';
import { setSession, getItem, setItem } from '../core/store.js';
import { logAction } from '../core/logger.js';
import { esc, choiceGroup } from '../core/ui.js';
import { farmList, isMulti, pickFarms } from '../core/farms.js';

const WHO = 'nansei_who';   // {user_id: {role, name}} on this device

export async function render(el, ctx) {
  const { t, navigate } = ctx;
  const demo = !APPS_SCRIPT_URL;
  let step = 'login', phone = '', found = null, role = '';

  async function check(pw) {
    if (demo) return phone === DEMO.phone && pw === DEMO.password ? { ok: true, user_id: DEMO.user_id, farm_id: DEMO.farm_id, name: '' } : { ok: false, error: 'wrong' };
    const r = await fetch(APPS_SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ type: 'login', phone, password: pw }) });
    return r.json();
  }
  function finish(who) {
    setSession({ user_id: found.user_id, farm_id: found.farm_id, farms: found.farms, name: who.name, role: who.role, consent: true });
    logAction({ screen: 'login', action: 'login', answer: who.role });
    logAction({ screen: 'login', action: 'consent', answer: 'yes' });
    navigate('home');
  }

  function draw() {
    el.innerHTML = `
      <div class="ns-body">
        <img class="app-login-logo" src="design-system/logo/nansei-logo.svg" alt="Nansei">
        ${step === 'login' ? `
          <div class="app-title"><h1 class="ns-h1">${esc(t('login_title'))}</h1><p class="app-lead">${esc(t('fc_login_sub'))}</p></div>
          <label class="ns-field"><span class="ns-label">${esc(t('mobile'))}</span>
            <input class="ns-input" id="phone" type="tel" inputmode="numeric" autocomplete="username" maxlength="10" placeholder="9999999999" value="${esc(phone)}"></label>
          <label class="ns-field"><span class="ns-label">${esc(t('fc_password'))}</span>
            <input class="ns-input" id="pw" type="password" autocomplete="current-password" maxlength="64"></label>
          <label class="app-check"><input type="checkbox" id="consent"><span>${esc(t('consent'))}</span></label>
          ${demo ? `<p class="app-hint">${esc(t('fc_demo_hint', { phone: DEMO.phone, password: DEMO.password }))}</p>` : ''}
        ` : `
          <div class="app-title"><h1 class="ns-h1">${esc(t('fc_who_title'))}</h1><p class="app-lead">${esc(t('fc_who_sub'))}</p></div>
          <div id="role"></div>
          <label class="ns-field"><span class="ns-label">${esc(t('name_label'))}</span>
            <input class="ns-input" id="fname" type="text" autocomplete="given-name" maxlength="40" value="${esc(found.name || '')}"></label>
        `}
        <p class="app-err" id="err" role="alert"></p>
      </div>
      <div class="ns-action-bar"><button class="ns-btn ns-btn--primary" id="go">${esc(step === 'login' ? t('login_btn') : t('fc_continue'))}</button></div>`;
    const err = msg => { el.querySelector('#err').textContent = msg || ''; };
    const go = el.querySelector('#go');
    if (step === 'login') {
      const inp = el.querySelector('#phone'), pw = el.querySelector('#pw'), cons = el.querySelector('#consent');
      inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, ''); });
      pw.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
      go.onclick = async () => {
        phone = inp.value.replace(/\D/g, '');
        if (phone.length !== 10) return err(t('bad_phone'));
        if (!pw.value) return err(t('fc_pw_needed'));
        if (!cons.checked) return err(t('consent_needed'));
        go.disabled = true; err('');
        try {
          const r = await check(pw.value);
          if (!r.ok) {
            go.disabled = false;
            return err(t(r.error === 'locked' ? 'fc_locked' : r.error === 'unknown type' ? 'fc_server_old' : 'fc_wrong'));
          }
          if (isMulti(r.farm_id)) {                       // tester login: several farms, start on the first
            r.farms = pickFarms(r.farm_id, await farmList());
            if (!r.farms.length) throw new Error('no known farm in ' + r.farm_id);
            r.farm_id = r.farms[0];
          }
          found = r;
          const who = (getItem(WHO, {}) || {})[found.user_id];
          if (who && who.role && who.name) return finish(who);
          step = 'who'; draw();
        } catch (e) { go.disabled = false; err(t('net_err')); }
      };
    } else {
      choiceGroup(el.querySelector('#role'), [{ value: 'owner', label: t('fc_owner'), icon: 'home' }, { value: 'caretaker', label: t('fc_caretaker'), icon: 'leaf' }],
        { cols: 2, onPick: v => { role = v; err(''); } });
      go.onclick = () => {
        const name = el.querySelector('#fname').value.trim();
        if (!role) return err(t('fc_role_needed'));
        if (!name) return err(t('name_needed'));
        const all = getItem(WHO, {}) || {}; all[found.user_id] = { role, name }; setItem(WHO, all);
        finish({ role, name });
      };
    }
  }
  draw();
}
