// Team view boot: login, tabs, shared rows. Tabs live in explore.js / validation.js / actions.js.
import { fetchRows, isDemo, getKey, setKey } from './api.js';
import { esc, icon } from './ui.js';
import * as explore from './explore.js';
import * as validation from './validation.js';
import * as actions from './actions.js';
import * as settingsTab from './settings.js';
import { loadSettings } from '../settings.js';
import { backendUrl } from './api.js';

const $ = id => document.getElementById(id);
const S = { rows: [], key: '', ready: false };
const DEMO_BANNER = 'Demo mode: sample logs plus logs from this browser. Nothing here is real farmer data.';

function banner(text, bad) {
  $('banner').innerHTML = text ? `<div class="ns-notice${bad ? ' ns-notice--error' : ''}" role="${bad ? 'alert' : 'status'}">${icon('info', 22)}<span>${esc(text)}</span></div>` : '';
}
const showApp = on => {
  $('login').hidden = on; $('app').hidden = !on;
  ['refreshBtn', 'logoutBtn', 'modeBadge'].forEach(i => { $(i).hidden = !on; });
};
function showLogin(err) {
  showApp(false);
  $('loginErr').innerHTML = err ? `<div class="ns-notice ns-notice--error" role="alert">${icon('info', 22)}<span>${esc(err)}</span></div>` : '';
  $('loginHint').textContent = isDemo()
    ? 'Demo mode: any key works. You will see sample logs plus this browser\'s own logs. The key stays in this browser only.'
    : 'Type the team key. It is kept in this browser only and never sent anywhere except the Nansei backend.';
  $('keyIn').value = ''; $('keyIn').focus();
}
function renderRows() { validation.render(); actions.render(); explore.renderChart(); }

async function enter(key) {
  const { rows, source } = await fetchRows(key);          // throws on a wrong key or no network
  S.key = key; setKey(key); S.rows = rows;
  showApp(true);
  const mb = $('modeBadge'); mb.textContent = source === 'demo' ? 'Demo data' : 'Live data';
  banner(source === 'demo' ? DEMO_BANNER : '');
  if (!S.ready) {
    const loaded = await loadSettings(backendUrl());           // live thresholds, before anything uses them
    settingsTab.initSettings(() => S.key, () => renderRows(), loaded);
    const farms = await (await fetch('data/farms.json', { cache: 'no-cache' })).json();
    const getRows = () => S.rows;
    await explore.initExplore(farms, getRows);
    validation.initValidation(getRows, farms);
    actions.initActions({ getRows, getKey: () => S.key, onChange: () => { validation.render(); explore.renderChart(); actions.render(); } }, farms);
    S.ready = true;
  }
  explore.render(); validation.render(); actions.render();
}

function tab(name) {
  document.querySelectorAll('.tv-tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  document.querySelectorAll('.tv-pane').forEach(p => { p.hidden = p.id !== 'tab-' + name; });
  if (name === 'explore') explore.resizeMap();
}
async function refresh() {
  try { S.rows = (await fetchRows(S.key)).rows; banner(isDemo() ? DEMO_BANNER : ''); renderRows(); }
  catch (e) { banner(e.message, true); }
}
async function boot() {
  $('refreshBtn').innerHTML = icon('refresh', 20) + 'Refresh';
  $('logoutBtn').innerHTML = icon('logout', 20) + 'Log out';
  $('prevDate').innerHTML = icon('left', 22); $('nextDate').innerHTML = icon('right', 22);
  $('exportBtn').innerHTML = icon('download', 22) + 'Download all rows as CSV';
  document.querySelectorAll('.tv-tab').forEach(t => { t.onclick = () => tab(t.dataset.tab); });
  $('loginForm').onsubmit = async e => {
    e.preventDefault();
    const k = $('keyIn').value.trim(); if (!k) return;
    const btn = e.submitter; if (btn) btn.disabled = true;
    try { await enter(k); } catch (err) { showLogin(err.message); } finally { if (btn) btn.disabled = false; }
  };
  $('logoutBtn').onclick = () => { setKey(''); S.key = ''; showLogin(); };
  $('refreshBtn').onclick = refresh;
  const k = getKey();
  if (k) { try { await enter(k); return; } catch (err) { showLogin(err.message); return; } }
  showLogin();
}
boot().catch(e => { console.error(e); showLogin('Startup error: ' + e.message); });
