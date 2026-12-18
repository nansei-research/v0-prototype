// Small localStorage wrapper with in-memory fallback (private mode / blocked storage).
const mem = {};
function rd(k, def) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; }
  catch (e) { return k in mem ? mem[k] : def; }
}
function wr(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { mem[k] = v; }
}
export function getItem(k, def) { return rd(k, def); }
export function setItem(k, v) { wr(k, v); }
export function getSession() { return rd('nansei_session', null); }
export function setSession(s) { wr('nansei_session', s); }
export function patchSession(p) { const s = getSession(); if (s) wr('nansei_session', { ...s, ...p }); }
export function clearSession() { try { localStorage.removeItem('nansei_session'); } catch (e) {} delete mem.nansei_session; }
export function getLangPref() { return rd('nansei_lang', 'en'); }
export function setLangPref(l) { wr('nansei_lang', l); }
export function getName(user_id) { return (rd('nansei_names', {}) || {})[user_id] || ''; }
export function setName(user_id, name) { const m = rd('nansei_names', {}) || {}; m[user_id] = name; wr('nansei_names', m); }
