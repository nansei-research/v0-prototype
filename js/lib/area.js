// area.js: farm area in acres, worked out from the farm outline so it always matches the map (ponds cut out as holes don't
// count). Pure, no imports: Node loads it via a data: URL in dev/area.test.mjs.
const M2_PER_ACRE = 4046.856, RAD = Math.PI / 180;
// Ring area in m2. Points are taken relative to the first one, on a flat plane; good to well under 1% at farm size.
function ringM2(ring) {
  const [x0, y0] = ring[0], lat = ring.reduce((s, p) => s + p[1], 0) / ring.length * RAD;
  const kx = 111412.84 * Math.cos(lat) - 93.5 * Math.cos(3 * lat), ky = 111132.92 - 559.82 * Math.cos(2 * lat);   // metres per degree (WGS84)
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    s += (a[0] - x0) * (b[1] - y0) - (b[0] - x0) * (a[1] - y0);
  }
  return Math.abs(s) / 2 * kx * ky;
}
// Acres inside the farm outline, or null when the farm has none.
export function farmAcres(geojson) {
  const f = geojson && (geojson.features || []).find(x => x.properties && x.properties.kind === 'farm'), g = f && f.geometry;
  const polys = !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const m2 = polys.reduce((sum, p) => sum + p.reduce((s, r, i) => s + (i ? -1 : 1) * ringM2(r), 0), 0);
  return m2 > 0 ? m2 / M2_PER_ACRE : null;
}
// 0.55, 4.4, 134: no more digits than a hand-drawn outline can support. '' when unknown.
export function fmtAcres(a) {
  if (!Number.isFinite(a)) return '';
  return a < 1 ? String(+a.toFixed(2)) : a < 100 ? String(+a.toFixed(1)) : String(Math.round(a));
}
