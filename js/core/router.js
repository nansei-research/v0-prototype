// Hash router. Routes: #/login #/home #/water #/crop #/log #/photo #/updates.
// Each screen module exports `async function render(el, ctx)`, ctx = {farm, user, t, navigate}. The router logs the `view` action.
import { t, getLang, setLang } from '../i18n/index.js';
import { getSession, clearSession, patchSession } from './store.js';
import { farmList } from './farms.js';
import { loadFarm } from './data.js';
import { logAction } from './logger.js';
import { icon, esc } from './ui.js';

const ROUTES = {
  login: () => import('../screens/login.js'),
  home: () => import('../screens/home.js'),
  water: () => import('../screens/water.js'),
  crop: () => import('../screens/crop.js'),
  log: () => import('../screens/logwater.js'),
  photo: () => import('../screens/photo.js'),
  updates: () => import('../screens/updates.js')
};
const NAV = [['home', 'home'], ['water', 'drop'], ['crop', 'leaf'], ['log', 'book'], ['updates', 'bell']];
let farmCache = null, token = 0, view, navEl, headEl, langBtn, outBtn, farmBar;

export function currentRoute() { const r = (location.hash || '').replace(/^#\/?/, '').split('?')[0]; return ROUTES[r] ? r : null; }
export function navigate(route) { if (currentRoute() === route) render(); else location.hash = '#/' + route; }
export function resetFarm() { farmCache = null; }

async function getFarm(user) {
  if (farmCache && farmCache.id === user.farm_id) return farmCache.farm;
  const farm = await loadFarm(user.farm_id);
  farmCache = { id: user.farm_id, farm };
  return farm;
}
function labels() {
  navEl.innerHTML = NAV.map(([r, ic]) => `<a href="#/${r}" data-r="${r}">${icon(ic, 24)}<span>${esc(t('nav_' + r))}</span></a>`).join('');
  navEl.setAttribute('aria-label', t('nav_label'));
  outBtn.setAttribute('aria-label', t('logout'));
  langBtn.textContent = getLang() === 'en' ? 'தமிழ்' : 'EN';
  langBtn.setAttribute('aria-label', t('lang_switch'));
}
// Farm list for tester logins (session.farms has more than one farm). Farmers never see it.
async function drawFarmBar(user) {
  const ids = (user && user.farms) || [];
  farmBar.hidden = ids.length < 2;
  if (farmBar.hidden) { farmBar.innerHTML = ''; return; }
  let names = [];
  try { names = await farmList(); } catch (e) { /* ids are shown instead */ }
  const now = getSession(); if (!now) return;
  farmBar.innerHTML = `<label class="ns-label" for="farmPick">${esc(t('farm_pick'))}</label>
    <select class="ns-input" id="farmPick">${ids.map(id => `<option value="${esc(id)}"${id === now.farm_id ? ' selected' : ''}>${esc((names.find(f => f.farm_id === id) || { name: id }).name)}</option>`).join('')}</select>`;
  farmBar.querySelector('select').onchange = e => {
    patchSession({ farm_id: e.target.value });
    logAction({ screen: currentRoute() || '', action: 'farm_switch', answer: e.target.value });
    render();
  };
}
function chrome(route, user) {
  drawFarmBar(route === 'login' ? null : user);
  const showNav = route !== 'login' && !!user;
  navEl.hidden = !showNav;
  outBtn.hidden = !user;
  headEl.classList.toggle('app-header--login', route === 'login');
  navEl.querySelectorAll('a').forEach(a => { if (a.dataset.r === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
export async function render() {
  const my = ++token;
  const user = getSession();
  const route = currentRoute();
  if (!user && route !== 'login') { location.replace('#/login'); return; }
  if (user && (!route || route === 'login')) { location.replace('#/home'); return; }
  if (!route) { location.replace('#/login'); return; }
  chrome(route, user);
  const el = document.createElement('div');
  el.className = 'app-view';
  el.innerHTML = `<div class="ns-body app-center"><div class="app-spinner" role="status" aria-label="${esc(t('loading'))}"></div></div>`;
  view.replaceChildren(el); view.scrollTop = 0;
  try {
    const mod = await ROUTES[route]();
    const farm = user ? await getFarm(user) : null;
    if (my !== token) return;
    el.innerHTML = '';
    logAction({ screen: route, action: 'view' });
    await mod.render(el, { farm, user, t, navigate });
  } catch (e) {
    console.error(e);
    if (my !== token) return;
    el.innerHTML = `<div class="ns-body"><div class="ns-card"><h2 class="ns-h2">${esc(t('err_title'))}</h2><p>${esc(t('err_body'))}</p></div></div>
      <div class="ns-action-bar"><button class="ns-btn ns-btn--primary" id="retry">${esc(t('retry'))}</button></div>`;
    el.querySelector('#retry').onclick = () => { farmCache = null; render(); };
  }
}
export function initRouter() {
  view = document.getElementById('view'); navEl = document.getElementById('nav'); headEl = document.getElementById('app-header');
  langBtn = document.getElementById('langBtn'); outBtn = document.getElementById('logoutBtn');
  farmBar = document.createElement('div'); farmBar.className = 'app-farmbar'; farmBar.hidden = true; headEl.after(farmBar);
  outBtn.innerHTML = icon('logout', 22);
  labels();
  outBtn.onclick = () => { clearSession(); farmCache = null; if (currentRoute() === 'login') render(); else location.hash = '#/login'; };
  langBtn.onclick = () => {
    const l = getLang() === 'en' ? 'ta' : 'en';
    setLang(l);
    logAction({ screen: currentRoute() || 'login', action: 'language', answer: l });
    labels(); chrome(currentRoute(), getSession());
    render();
  };
  window.addEventListener('hashchange', render);
  render();
}
