// Team view, Settings tab (21 Dec): edit the live thresholds (js/settings.js). Saving needs the team key.
import { SCHEMA, DEFAULTS, current, clean, saveSettings } from '../settings.js';
import { backendUrl, isDemo } from './api.js';
import { esc, icon } from './ui.js';

const $ = id => document.getElementById(id);
const fmt = v => String(+Number(v).toFixed(4));
let getKey = () => '', onSaved = () => {};

function draw(values, info) {
  const groups = [...new Set(SCHEMA.map(s => s.group))];
  $('setFields').innerHTML = groups.map(g => `<fieldset class="tv-setgroup"><legend class="ns-h2">${esc(g)}</legend>${SCHEMA.filter(s => s.group === g).map(s => {
    const changed = Number(values[s.key]) !== Number(DEFAULTS[s.key]);
    return `<label class="ns-field tv-setrow"><span class="ns-label">${esc(s.label)}${changed ? ' <span class="ns-badge">changed</span>' : ''}</span>
      <input class="ns-input" type="number" name="${esc(s.key)}" value="${esc(fmt(values[s.key]))}" min="${s.min}" max="${s.max}" step="${s.step}" required>
      <span class="ns-caption">${esc(s.help)} Default ${esc(fmt(DEFAULTS[s.key]))}, allowed ${s.min}–${s.max}.</span></label>`;
  }).join('')}</fieldset>`).join('');
  $('setInfo').textContent = info || '';
}
const msg = (text, bad) => { $('setMsg').innerHTML = text ? `<div class="ns-notice${bad ? ' ns-notice--error' : ''}" role="${bad ? 'alert' : 'status'}">${icon('info', 22)}<span>${esc(text)}</span></div>` : ''; };

export function initSettings(keyFn, savedFn, loaded) {
  getKey = keyFn; onSaved = savedFn || onSaved;
  draw(current(), loaded && loaded.updated ? 'Last changed ' + String(loaded.updated).slice(0, 16).replace('T', ' ') + ' UTC' : 'Using the defaults');
  $('setReset').onclick = () => { draw(DEFAULTS, 'Defaults filled in, not saved yet'); msg(''); };
  $('setForm').onsubmit = async e => {
    e.preventDefault();
    const vals = Object.fromEntries([...new FormData($('setForm')).entries()]);
    const c = clean(vals), bad = SCHEMA.filter(s => !(s.key in c) || Number(vals[s.key]) !== c[s.key]);
    if (bad.length) { msg('Out of range or empty: ' + bad.map(s => s.label).join(', ') + '. Allowed ranges are under each box.', true); return; }
    // store only what differs from the defaults, so a later default change in code still reaches unchanged settings
    const diff = Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== DEFAULTS[k]));
    const btn = e.submitter; if (btn) btn.disabled = true;
    try {
      const r = await saveSettings(backendUrl(), getKey(), diff);
      draw(current(), 'Last changed ' + String(r.updated).slice(0, 16).replace('T', ' ') + ' UTC');
      msg(isDemo() ? 'Saved in this browser only (demo mode).' : 'Saved. Farmers get it the next time they open the app.');
      onSaved();
    } catch (err) { msg(err.message, true); } finally { if (btn) btn.disabled = false; }
  };
}
