import { MOISTURE_BANDS } from '../config.js';
// Strong status colours come from the design-system tokens (--ns-dry / --ns-ok / --ns-wet), read at runtime.
// The hex values are the tokens' own values, used only where there is no DOM (Node tests) or the CSS is not loaded.
const FALLBACK = { dry: '#9A6428', ok: '#1E7B3B', wet: '#3673A1' };
function token(name, fallback) {
  try {
    if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') return fallback;
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch (e) { return fallback; }
}
export const COLORS = {
  get dry() { return token('--ns-dry', FALLBACK.dry); },
  get ok() { return token('--ns-ok', FALLBACK.ok); },
  get wet() { return token('--ns-wet', FALLBACK.wet); }
};
export function classify(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return null;
  v = Number(v);
  if (v < MOISTURE_BANDS.dry_below) return 'dry';
  if (v > MOISTURE_BANDS.wet_above) return 'wet';
  return 'ok';
}
