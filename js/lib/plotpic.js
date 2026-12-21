// Picture of the whole farm with one plot highlighted and the rest greyed out (decided 19 Dec: plots are shown, not named).
// Returns an inline SVG string; no map library, so it is cheap to draw one per plot card.
import { farmPolygons, gridGeo, pixelCenter, isValid } from './pixels.js';

let seq = 0;
const polysOf = g => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
export function plotPolygons(geojson, zoneId) {
  const f = geojson && (geojson.features || []).find(x => x.properties && x.properties.kind === 'zone' && x.properties.zone_id === zoneId);
  return f ? polysOf(f.geometry) : [];
}

// opts: {farm, zoneId, layer?, colorOf(v) -> css colour, fill (plot colour when there is no layer), grey, line, label,
//        marked? Set of square indices drawn with an outline (crop: the plot's lowest 10%), mark (outline colour)}
export function plotPicture({ farm, zoneId, layer = null, colorOf = () => 'transparent', fill = 'transparent',
  grey = '#E6DED6', line = '#221F1B', label = '', marked = null, mark = '#221F1B' }) {
  const farmP = farmPolygons(farm.geojson), plotP = zoneId === 'FARM' ? farmPolygons(farm.geojson) : plotPolygons(farm.geojson, zoneId);
  const pts = farmP.flatMap(p => p[0] || []);
  if (!pts.length) return '';
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const kx = Math.cos(((y0 + y1) / 2) * Math.PI / 180);          // keep the shape's proportions
  const W = 100, pad = 3, s = (W - 2 * pad) / Math.max((x1 - x0) * kx, 1e-12);
  const H = Math.max(30, (y1 - y0) * s + 2 * pad);
  const X = x => (pad + (x - x0) * kx * s).toFixed(2), Y = y => (pad + (y1 - y) * s).toFixed(2);
  const path = polys => polys.map(p => p.map(r => 'M' + r.map(c => X(c[0]) + ' ' + Y(c[1])).join('L') + 'Z').join('')).join('');
  const id = 'pp' + (++seq);

  let body = '', outl = '';
  if (layer) {
    // every valid square is coloured, then clipped to the plot's outline; the rest of the farm stays grey
    const g = gridGeo(layer), w = (g.dx * kx * s + 0.05).toFixed(2), h = (g.dy * s + 0.05).toFixed(2);
    for (let r = 0; r < layer.height; r++) for (let c = 0; c < layer.width; c++) {
      const v = layer.values[r * layer.width + c];
      if (!isValid(v, layer.nodata)) continue;
      const [cx, cy] = pixelCenter(layer, c, r);
      body += `<rect x="${X(cx - g.dx / 2)}" y="${Y(cy + g.dy / 2)}" width="${w}" height="${h}" fill="${colorOf(v)}"/>`;
      if (marked && marked.has(r * layer.width + c)) outl += `<rect x="${X(cx - g.dx / 2)}" y="${Y(cy + g.dy / 2)}" width="${w}" height="${h}" fill="none" stroke="${mark}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`;
    }
    body = `<path d="${path(farmP)}" fill="${grey}"/><clipPath id="${id}"><path d="${path(plotP)}"/></clipPath><g clip-path="url(#${id})"><path d="${path(plotP)}" fill="${grey}"/>${body}${outl}</g>`;
  } else {
    body = `<path d="${path(farmP)}" fill="${grey}"/><path d="${path(plotP)}" fill="${fill}"/>`;
  }
  return `<svg class="wc-plotpic" viewBox="0 0 ${W} ${H.toFixed(2)}" role="img" aria-label="${label.replace(/"/g, '&quot;')}">${body}
    <path d="${path(farmP)}" fill="none" stroke="${line}" stroke-width="0.8" stroke-opacity="0.5" vector-effect="non-scaling-stroke"/>
    <path d="${path(plotP)}" fill="none" stroke="${line}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
