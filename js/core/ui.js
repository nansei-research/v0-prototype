// Shared UI helpers: icons (inline SVG, 24 grid, 2 px stroke), status chip, toast, escaping, pictured choices.
import { t } from '../i18n/index.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const P = {
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  leaf: '<path d="M5 19c0-9 6-14 15-15-1 9-6 15-15 15z"/><path d="M5 19l8-8"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z"/><path d="M8 17h11"/><path d="M9 8h6"/>',
  bell: '<path d="M6 17v-6a6 6 0 0 1 12 0v6l2 2H4z"/><path d="M10 21h4"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17 8.5a4.75 4.75 0 0 1 .5 9.5z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  logout: '<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4M18 12H9"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M5 18l5-5 4 4 2-2 3 3"/>',
  wave: '<path d="M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0"/>',
  spray: '<path d="M12 21v-9"/><path d="M12 12C8 12 6 9 5 5M12 12c4 0 6-3 7-7M12 12V4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'
};
P.chev = P.chevron;
// icon(name, size=24) -> inline SVG string. Unknown names draw an empty icon.
export function icon(name, size = 24, cls = '') {
  return `<svg class="ns-icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;
}
const CHIP_ICON = { dry: 'sun', ok: 'check', wet: 'drop' };
// chip('dry'|'ok'|'wet'|null) -> ns-chip markup with icon + word. null/unknown -> neutral "No reading" chip.
export function chip(status) {
  if (!CHIP_ICON[status]) return `<span class="ns-chip app-chip-none">${esc(t('chip_none'))}</span>`;
  return `<span class="ns-chip ns-chip--${status}">${icon(CHIP_ICON[status], 18)}${esc(t('chip_' + status))}</span>`;
}
// zoneLabel('North-East') -> translated place name when the dictionary has `zone_<name>`, else the name from the data.
export function zoneLabel(name) { const k = 'zone_' + name, v = t(k); return v === k ? name : v; }
let toastTimer = null;
// toast(text, ms=2200): one ns-toast at a time.
export function toast(text, ms = 2200) {
  document.querySelectorAll('.ns-toast').forEach(n => n.remove());
  const el = document.createElement('div');
  el.className = 'ns-toast'; el.setAttribute('role', 'status'); el.textContent = text;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), ms);
}
// choiceGroup(container, [{value,label,icon}], {selected, onPick, cols}) -> pictured single-select ns-choice buttons.
export function choiceGroup(container, items, { selected = null, onPick, cols } = {}) {
  container.className = (container.className + ' ns-choices').trim();
  if (cols) container.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  container.innerHTML = items.map(i => `<button type="button" class="ns-choice" aria-pressed="${i.value === selected}" data-v="${esc(i.value)}">${i.icon ? icon(i.icon, 28) : ''}<span>${esc(i.label)}</span></button>`).join('');
  container.querySelectorAll('.ns-choice').forEach(b => b.addEventListener('click', () => {
    container.querySelectorAll('.ns-choice').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (onPick) onPick(b.dataset.v);
  }));
}
