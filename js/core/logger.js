import { APP_VERSION, APPS_SCRIPT_URL } from '../config.js';
import { getSession, getItem, setItem } from './store.js';

const QUEUE = 'nansei_queue', LOCAL = 'nansei_local_log', LOCAL_MAX = 500;
let flushing = false;

function uuid() {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
function makeRow(p) {
  const s = getSession() || {};
  return Object.assign({
    event_id: uuid(), ts: new Date().toISOString(), user_id: s.user_id || '', farm_id: s.farm_id || '',
    screen: '', action: '', zone: '', layer: '', reading_date: '', value_shown: '', answer: '', note: '',
    photo_url: '', app_version: APP_VERSION,
    reporter: s.role ? s.role + ':' + (s.name || '') : ''          // who used the app: owner or caretaker + name (21 Dec)
  }, p || {});
}
function appendLocal(row) {
  const a = getItem(LOCAL, []);
  a.push(row);
  setItem(LOCAL, a.slice(-LOCAL_MAX));
}
function updateLocal(row) {
  const a = getItem(LOCAL, []);
  const i = a.findIndex(r => r.event_id === row.event_id);
  if (i >= 0) { a[i] = row; setItem(LOCAL, a); }
}
function enqueue(item) {
  const q = getItem(QUEUE, []);
  q.push(item);
  try { localStorage.setItem(QUEUE, JSON.stringify(q)); }
  catch (e) {                                  // quota: keep the row, drop the picture
    if (item.base64) { const { base64, ...rest } = item; rest.type = 'log'; rest.row = { ...rest.row, note: (rest.row.note || '') + ' [photo not sent: storage full]' }; enqueue(rest); }
  }
}
async function post(item) {
  try {
    const r = await fetch(APPS_SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(item) });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}
export function logAction(partial) {
  const row = makeRow(partial);
  appendLocal(row);
  // Rows without a user (e.g. the pre-login view of the login screen) are kept locally only: the backend rejects them.
  if (APPS_SCRIPT_URL && row.user_id) { enqueue({ type: 'log', row }); flushQueue(); }
  return row;
}
// Answer to a question on a card. A changed answer is a new row (the latest one counts, see team/validate.js latestAnswers);
// tapping the answer that already stands adds nothing. Returns the row, or null when nothing was logged.
export function logAnswer(partial) {
  const row = makeRow(partial);
  const prev = getItem(LOCAL, []).filter(r => ['user_id', 'farm_id', 'action', 'zone', 'layer', 'reading_date'].every(k => r[k] === row[k])).pop();
  if (prev && ['answer', 'value_shown', 'note'].every(k => prev[k] === row[k])) return null;
  return logAction(partial);
}
export async function flushQueue() {
  if (!APPS_SCRIPT_URL || flushing) return;
  flushing = true;
  try {
    let q = getItem(QUEUE, []);
    while (q.length) {
      const res = await post(q[0]);
      if (!res) break;                                   // network failure: keep the queue, retry later
      if (res.ok === false) {                            // server rejected this row for good: drop it so it cannot block the rest
        console.warn('row rejected by backend, dropped:', res.error);
        q = getItem(QUEUE, []); q.shift(); setItem(QUEUE, q); continue;
      }
      if (q[0].type === 'photo' && res.photo_url) { q[0].row.photo_url = res.photo_url; updateLocal(q[0].row); }
      q = getItem(QUEUE, []); q.shift(); setItem(QUEUE, q);
    }
  } finally { flushing = false; }
}
export function getLocalLogs() { return getItem(LOCAL, []); }

// Resize to max 1280 px, JPEG q0.8. Returns {blob, base64, mime, filename}.
export async function resizeImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
    const base64 = await new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(blob); });
    return { blob, base64, mime: 'image/jpeg', filename: 'photo_' + Date.now() + '.jpg' };
  } finally { URL.revokeObjectURL(url); }
}
// Builds, stores and sends the log row itself (callers must NOT also call logAction for this photo).
export async function uploadPhoto(file, partial) {
  const row = makeRow(partial);
  const img = await resizeImage(file);
  appendLocal(row);
  if (!APPS_SCRIPT_URL) return '';
  const item = { type: 'photo', row, filename: img.filename, mime: img.mime, base64: img.base64 };
  const res = await post(item);
  if (res && res.ok) { row.photo_url = res.photo_url || ''; updateLocal(row); return row.photo_url; }
  enqueue(item);
  return '';
}
export function initLogger() {
  window.addEventListener('online', flushQueue);
  flushQueue();
}
