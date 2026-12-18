// Team view UI helpers (self-contained so the team view does not depend on the farmer shell).
export const esc = s => String(s === null || s === undefined ? '' : s)
  .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PATHS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  drop: '<path d="M12 3c3.5 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-11z"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5 4 4 0 0 1 17 18z"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  logout: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
};
export function icon(name, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
}
// Chip with icon + word. kind: ok | dry | wet | miss | quiet
export function chip(kind, text, iconName) {
  const cls = kind === 'miss' ? 'ns-chip tv-chip--miss' : kind === 'quiet' ? 'ns-chip tv-chip--quiet' : 'ns-chip ns-chip--' + kind;
  return `<span class="${cls}">${iconName ? icon(iconName, 18) : ''}${esc(text)}</span>`;
}
const MOIST = { dry: ['dry', 'Dry', 'sun'], ok: ['ok', 'OK', 'check'], wet: ['wet', 'Wet', 'drop'] };
export function moistChip(cls) { const m = MOIST[cls]; return m ? chip(m[0], m[1], m[2]) : ''; }

let toastTimer;
export function toast(text) {
  let el = document.getElementById('tvToast');
  if (!el) { el = document.createElement('div'); el.id = 'tvToast'; el.className = 'ns-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = text; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}
export const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
