// F1 Login: mobile number + OTP, name on first use, required consent. Demo mode: fixed phone and OTP from config.
import { APPS_SCRIPT_URL, DEMO } from '../config.js';
import { setSession, getName, setName } from '../core/store.js';
import { logAction } from '../core/logger.js';
import { esc } from '../core/ui.js';

export async function render(el, ctx) {
  const { t, navigate } = ctx;
  let step = 'phone', phone = '', found = null;
  const demo = !APPS_SCRIPT_URL;

  function draw() {
    el.innerHTML = `
      <div class="ns-body">
        <img class="app-login-logo" src="design-system/logo/nansei-logo.svg" alt="Nansei">
        <div class="app-title"><h1 class="ns-h1">${esc(t('login_title'))}</h1><p class="app-lead">${esc(t('login_sub'))}</p></div>
        ${step === 'phone' ? `
          <label class="ns-field"><span class="ns-label">${esc(t('mobile'))}</span>
            <input class="ns-input" id="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="10" placeholder="9999999999" value="${esc(phone)}"></label>
          ${demo ? `<p class="app-hint">${esc(t('demo_hint', { phone: DEMO.phone, otp: DEMO.otp }))}</p>` : ''}
        ` : `
          <label class="ns-field"><span class="ns-label">${esc(t('otp_label'))}</span>
            <input class="ns-input" id="otp" type="tel" inputmode="numeric" maxlength="6" placeholder="----" autocomplete="one-time-code"></label>
          ${found && found.needName ? `<label class="ns-field"><span class="ns-label">${esc(t('name_label'))}</span>
            <input class="ns-input" id="fname" type="text" autocomplete="given-name" maxlength="40"></label>` : ''}
          <label class="app-check"><input type="checkbox" id="consent"><span>${esc(t('consent'))}</span></label>
        `}
        <p class="app-err" id="err" role="alert"></p>
      </div>
      <div class="ns-action-bar"><button class="ns-btn ns-btn--primary" id="go">${esc(step === 'phone' ? t('send_otp') : t('login_btn'))}</button></div>`;
    const err = msg => { el.querySelector('#err').textContent = msg || ''; };
    const go = el.querySelector('#go');
    if (step === 'phone') {
      const inp = el.querySelector('#phone');
      inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, ''); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
      go.onclick = async () => {
        phone = inp.value.replace(/\D/g, '');
        if (phone.length !== 10) return err(t('bad_phone'));
        go.disabled = true; err('');
        try {
          if (demo) {
            if (phone !== DEMO.phone) { go.disabled = false; return err(t('not_found')); }
            found = { user_id: DEMO.user_id, farm_id: DEMO.farm_id, name: '' };
          } else {
            const r = await fetch(`${APPS_SCRIPT_URL}?type=login&phone=${encodeURIComponent(phone)}`).then(x => x.json());
            if (!r.ok) { go.disabled = false; return err(t('not_found')); }
            found = r;
          }
          found.name = found.name || getName(found.user_id);
          found.needName = !found.name;
          step = 'otp'; draw();
        } catch (e) { go.disabled = false; err(t('net_err')); }
      };
    } else {
      const cons = el.querySelector('#consent');
      go.disabled = true;
      cons.onchange = () => { go.disabled = !cons.checked; err(''); };
      go.onclick = () => {
        if (!cons.checked) return err(t('consent_needed'));
        const otp = el.querySelector('#otp').value.trim();
        if (otp !== DEMO.otp) return err(t('bad_otp'));       // prototype: no SMS, fixed OTP
        const nameEl = el.querySelector('#fname');
        const name = (nameEl ? nameEl.value.trim() : found.name) || '';
        if (found.needName && !name) return err(t('name_needed'));
        if (name) setName(found.user_id, name);
        setSession({ user_id: found.user_id, farm_id: found.farm_id, name, consent: true });
        logAction({ screen: 'login', action: 'login' });
        logAction({ screen: 'login', action: 'consent', answer: 'yes' });
        navigate('home');
      };
    }
  }
  draw();
}
