// Team view data access: rows (sample + local in demo mode, Sheet in live mode), team-only POSTs, CSV.
import { APP_VERSION, APPS_SCRIPT_URL } from '../config.js';
import { getItem, setItem } from '../core/store.js';

export const COLUMNS = ['event_id', 'ts', 'user_id', 'farm_id', 'screen', 'action', 'zone', 'layer',
  'reading_date', 'value_shown', 'answer', 'note', 'photo_url', 'app_version'];
export const KEY_STORE = 'nansei_team_key';
const LOCAL = 'nansei_local_log', LOCAL_MAX = 500;

// Backend URL. config.js is not edited for tests: on localhost only, ?api=<url> (or
// localStorage nansei_team_api) overrides it; ?api= (empty) forces demo mode.
// Not honoured on other hosts, so a crafted link cannot send the team key elsewhere.
function isLocalHost() { return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname); }
export function backendUrl() {
  if (isLocalHost()) {
    const q = new URLSearchParams(location.search);
    if (q.has('api')) return q.get('api') || '';
    try { const v = localStorage.getItem('nansei_team_api'); if (v !== null) return v; } catch (e) {}
  }
  return APPS_SCRIPT_URL;
}
export const isDemo = () => !backendUrl();

export function getKey() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } }
export function setKey(k) { try { k ? localStorage.setItem(KEY_STORE, k) : localStorage.removeItem(KEY_STORE); } catch (e) {} }

function uuid() {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
export function makeRow(p) {
  return Object.assign({
    event_id: uuid(), ts: new Date().toISOString(), user_id: 'team', farm_id: '', screen: 'team', action: '',
    zone: '', layer: '', reading_date: '', value_shown: '', answer: '', note: '', photo_url: '', app_version: APP_VERSION
  }, p || {});
}

async function getJSON(url) {
  let r;
  try { r = await fetch(url, { cache: 'no-cache' }); } catch (e) { throw new Error('Could not reach the backend (' + e.message + ')'); }
  if (!r.ok) throw new Error('Backend answered HTTP ' + r.status);
  try { return await r.json(); } catch (e) { throw new Error('Backend did not return JSON'); }
}

// Returns {rows, source}. Throws Error('forbidden') style messages on a wrong key.
export async function fetchRows(key) {
  const url = backendUrl();
  if (!url) {
    let sample = [];
    try { const r = await fetch('data/farms/demo01/sample_logs.json', { cache: 'no-cache' }); if (r.ok) sample = await r.json(); } catch (e) {}
    const local = getItem(LOCAL, []);
    const seen = new Set(), rows = [];
    sample.concat(local).forEach(r => { if (r && r.event_id && !seen.has(r.event_id)) { seen.add(r.event_id); rows.push(r); } });
    return { rows, source: 'demo' };
  }
  const j = await getJSON(url + (url.includes('?') ? '&' : '?') + 'type=rows&key=' + encodeURIComponent(key));
  if (!j.ok) throw new Error(j.error === 'forbidden' ? 'Wrong team key (the backend said forbidden).' : 'Backend error: ' + (j.error || 'unknown'));
  return { rows: j.rows || [], source: 'live' };
}

// Team-only POST: carries the key at top level (text/plain, no preflight). Demo mode: local log only.
export async function postTeamAction(partial, key) {
  const row = makeRow(partial);
  const url = backendUrl();
  if (!url) {
    const a = getItem(LOCAL, []); a.push(row); setItem(LOCAL, a.slice(-LOCAL_MAX));
    return row;
  }
  let res;
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ type: 'log', row, key }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    res = await r.json();
  } catch (e) { throw new Error('Not saved: could not reach the backend (' + e.message + ').'); }
  if (!res || !res.ok) throw new Error(res && res.error === 'forbidden' ? 'Not saved: wrong team key (forbidden).' : 'Not saved: ' + ((res && res.error) || 'backend error'));
  return row;
}

// ---- CSV
function cell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+@\t\r]/.test(s) || /^-[^0-9.]/.test(s)) s = "'" + s;      // spreadsheet formula guard
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export function toCSV(rows) {
  const head = COLUMNS.concat(['demo']);
  const lines = [head.join(',')];
  rows.forEach(r => lines.push(head.map(c => cell(c === 'demo' ? (r.demo ? 'true' : 'false') : r[c])).join(',')));
  return '﻿' + lines.join('\r\n') + '\r\n';
}
