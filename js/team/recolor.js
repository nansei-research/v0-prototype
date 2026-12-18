// Recolours the pre-rendered overlay PNGs (made by tools/build_derived.py with fixed ramps) onto design-system token ramps.
// Each PNG pixel is mapped back to its position t (0..1) on the ramp it was baked with, then painted with the token ramp.
// The numbers in BAKED are only the decoder for those PNG files, not UI colours.
import { cssVar } from './ui.js';

const BAKED = {
  moisture: [[139, 90, 43], [76, 175, 80], [30, 111, 217]],
  ndvi: [[160, 82, 45], [242, 227, 148], [27, 127, 59]],
  vh: [[34, 34, 34], [238, 238, 238]],
};
// token ramps, low -> high (equally spaced, same order as the legend gradient)
export const RAMPS = {
  moisture: ['--ns-data-dry-3', '--ns-data-dry-2', '--ns-data-ok-3', '--ns-data-wet-2', '--ns-data-wet-3'],
  ndvi: ['--ns-data-green-1', '--ns-data-green-2', '--ns-data-green-3'],
  vh: ['--ns-text', '--ns-bg'],
};
export const MASKS = { mask_white: '--ns-honey-300', mask_blue: '--ns-wet' };

let ctx2d;
export function rgbOfToken(name) {
  if (!ctx2d) ctx2d = document.createElement('canvas').getContext('2d');
  ctx2d.fillStyle = '#000000'; ctx2d.fillStyle = cssVar(name) || '#000000';
  const h = ctx2d.fillStyle;                                   // normalised to #rrggbb
  return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
}
function invert(p, stops) {
  let best = Infinity, bt = 0;
  const n = stops.length - 1;
  for (let i = 0; i < n; i++) {
    const a = stops[i], b = stops[i + 1];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l2));
    const q = [a[0] + u * d[0], a[1] + u * d[1], a[2] + u * d[2]];
    const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (e < best) { best = e; bt = (i + u) / n; }
  }
  return bt;
}
function rampAt(cols, t) {
  const n = cols.length - 1, x = Math.max(0, Math.min(1, t)) * n, i = Math.min(n - 1, Math.floor(x)), u = x - i;
  return cols[i].map((v, k) => Math.round(v + (cols[i + 1][k] - v) * u));
}
const cache = new Map();
// palette: overlays.json palette name. Returns Promise<{url, count}> (data URL, number of drawn pixels).
export function recolor(url, palette) {
  const key = url + '|' + palette + '|' + cssVar('--ns-data-ok-3');
  if (cache.has(key)) return cache.get(key);
  const pr = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0);
      const im = g.getImageData(0, 0, w, h), d = im.data;
      const mask = MASKS[palette] ? rgbOfToken(MASKS[palette]) : null;
      const cols = !mask ? (RAMPS[palette] || RAMPS.ndvi).map(rgbOfToken) : null, baked = BAKED[palette] || BAKED.ndvi;
      let count = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const rgb = mask || rampAt(cols, invert([d[i], d[i + 1], d[i + 2]], baked));
        d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255; count++;
      }
      g.putImageData(im, 0, 0);
      resolve({ url: c.toDataURL('image/png'), count, total: w * h });
    };
    img.onerror = () => reject(new Error('Could not load ' + url));
    img.src = url;
  });
  cache.set(key, pr);
  pr.catch(() => cache.delete(key));
  return pr;
}
