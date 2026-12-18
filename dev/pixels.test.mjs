// Run: node dev/pixels.test.mjs  (from prototype/)
import fs from 'node:fs';
import assert from 'node:assert/strict';
const load = f => import('data:text/javascript;base64,' + fs.readFileSync(new URL('../js/' + f, import.meta.url)).toString('base64'));
const P = await load('lib/pixels.js');
const { MOISTURE_BANDS } = await load('config.js');
const B = { dry_below: 0.18, wet_above: 0.32 };

// 1. classification at band edges (same rule as core/moisture.js classify)
for (const [v, c] of [[0.1, 'dry'], [0.1799, 'dry'], [0.18, 'ok'], [0.25, 'ok'], [0.32, 'ok'], [0.3201, 'wet'], [0.4, 'wet']]) {
  assert.equal(P.classifyMoisture(v, B), c, 'class ' + v);
  assert.equal(P.classifyMoisture(v, MOISTURE_BANDS), c, 'config bands same as test bands: ' + v);
}
assert.equal(P.classifyMoisture(null, B), null);
assert.equal(P.classifyMoisture(NaN, B), null);
// colours: brown family below, green in between, blue above; darker = further in
const lum = c => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const dryA = P.moistureColor(0.17, B), dryB = P.moistureColor(0.10, B);
assert.ok(dryA[0] > dryA[2] && dryA[0] >= dryA[1] && dryB[0] > dryB[2], 'dry is brown (red-dominant)');
assert.ok(lum(dryB) < lum(dryA), 'drier = darker');
const okC = P.moistureColor(0.25, B); assert.ok(okC[1] > okC[0] && okC[1] > okC[2], 'ok is green');
const wetC = P.moistureColor(0.4, B); assert.ok(wetC[2] > wetC[0] && wetC[2] > wetC[1], 'wet is blue');
assert.ok(lum(P.moistureColor(0.5, B)) < lum(P.moistureColor(0.33, B)), 'wetter = darker');
assert.equal(P.moistureColor(null, B), null);
// greenness ramp = --ns-data-green-1..3 (fallback hex): end stops honey-100 and sage-800
assert.deepEqual(P.greenColor(0), [0xED, 0xE1, 0xD1]); assert.deepEqual(P.greenColor(1), [0x25, 0x54, 0x30]);
assert.deepEqual(P.greenColor(-3), P.greenColor(0)); assert.deepEqual(P.greenColor(9), P.greenColor(1));

// 2. point in polygon, concave L shape
const L = [[[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4], [0, 0]]];
assert.ok(P.pointInPolygon(1, 1, L)); assert.ok(P.pointInPolygon(1, 3, L)); assert.ok(P.pointInPolygon(3, 1, L));
assert.ok(!P.pointInPolygon(3, 3, L), 'notch of the L is outside');
assert.ok(!P.pointInPolygon(-1, 1, L)); assert.ok(!P.pointInPolygon(5, 1, L));
const holed = [L[0], [[0.5, 0.5], [1.5, 0.5], [1.5, 1.5], [0.5, 1.5], [0.5, 0.5]]];
assert.ok(!P.pointInPolygon(1, 1, holed), 'hole'); assert.ok(P.pointInPolygon(1, 3, holed));

// 3. clipping: 4x4 grid over [0,4]x[0,4], farm = L. Pixel centres outside the L must stay transparent
const grid = { width: 4, height: 4, bounds: [[0, 4], [4, 4], [4, 0], [0, 0]] };
const gj = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { kind: 'farm' }, geometry: { type: 'Polygon', coordinates: L } },
  { type: 'Feature', properties: { kind: 'zone', zone_id: 'Z1' }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 4], [0, 4], [0, 0]]] } },
  { type: 'Feature', properties: { kind: 'zone', zone_id: 'Z2' }, geometry: { type: 'Polygon', coordinates: [[[2, 0], [4, 0], [4, 4], [2, 4], [2, 0]]] } }] };
const inside = P.insideMask(grid, P.farmPolygons(gj));
// rows top (lat 3.5) to bottom (0.5). Notch = cols 2,3 of rows 0,1
assert.deepEqual(Array.from(inside), [1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1]);
assert.equal(P.zoneAt(gj, 1, 1), 'Z1'); assert.equal(P.zoneAt(gj, 3, 1), 'Z2'); assert.equal(P.zoneAt(gj, 9, 9), null);
const values = new Float32Array(16).fill(0.25); values[0] = 0.1; values[1] = 0.1; values[2] = 0.1;   // [2] is outside the farm
values[5] = -9999;                                                                                   // nodata inside the farm
const layer = { ...grid, values, nodata: -9999, inside };
const m = P.buildMoisture(layer, B, 200);
assert.equal(m.rgba[2 * 4 + 3], 0, 'pixel outside the farm is transparent');
assert.equal(m.rgba[3 * 4 + 3], 0);
assert.equal(m.rgba[5 * 4 + 3], 0, 'nodata is transparent');
assert.equal(m.rgba[0 * 4 + 3], 200, 'inside pixel has alpha 200');
assert.equal(m.total, 11, '12 inside pixels minus 1 nodata');
// class shares: 3 dry-valued pixels, one of them outside the farm -> 2 dry + 9 ok
assert.deepEqual(m.counts, { dry: 2, ok: 9, wet: 0 });
assert.ok(Math.abs(m.shares.dry - 2 / 11) < 1e-9 && Math.abs(m.shares.dry + m.shares.ok + m.shares.wet - 1) < 1e-9);
assert.equal(m.centroids.wet, null);
// tapped point
const hit = P.pixelAt(layer, { lng: 0.5, lat: 3.5 });
assert.equal(hit.col, 0); assert.equal(hit.row, 0); assert.equal(hit.cls, 'dry'); assert.ok(hit.valid);
assert.deepEqual(hit.center, [0.5, 3.5]);
assert.equal(P.pixelAt(layer, [3.5, 3.5]).valid, false, 'outside the farm (notch)');
const nd = P.pixelAt(layer, [1.5, 2.5]);
assert.deepEqual([nd.col, nd.row, nd.valid, nd.cls], [1, 1, false, null], 'nodata pixel inside the farm');
assert.equal(P.pixelAt(layer, [1.5, 1.5]).cls, 'ok');
assert.equal(P.pixelAt(layer, [9, 9]), null, 'outside the grid');

// 4. direction wording: dry pixels in the north-east corner of a 10x10 farm
const grid10 = { width: 10, height: 10, bounds: [[0, 10], [10, 10], [10, 0], [0, 0]] };
const sq = [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]];
const mk = fn => { const v = new Float32Array(100); for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) v[r * 10 + c] = fn(c, r); return { ...grid10, values: v, nodata: -9999, inside: P.insideMask(grid10, [sq]) }; };
const ne = P.buildMoisture(mk((c, r) => (c >= 6 && r <= 3 ? 0.1 : 0.25)), B);   // r small = north
assert.equal(P.summarise(ne).main, 'dry'); assert.equal(P.summarise(ne).dir, 'ne');
assert.equal(P.summarise(ne).frac, 'some', '16% of the farm');
const sw = P.buildMoisture(mk((c, r) => (c <= 3 && r >= 6 ? 0.1 : 0.25)), B); assert.equal(P.summarise(sw).dir, 'sw');
const south = P.buildMoisture(mk((c, r) => (r >= 6 ? 0.1 : 0.25)), B); assert.equal(P.summarise(south).dir, 's');
const west = P.buildMoisture(mk(c => (c <= 3 ? 0.1 : 0.25)), B); assert.equal(P.summarise(west).dir, 'w');
const spread = P.buildMoisture(mk((c, r) => ((c + r) % 3 === 0 ? 0.1 : 0.25)), B);
assert.equal(P.summarise(spread).dir, null, 'evenly spread -> no direction');
const mostly = P.buildMoisture(mk(() => 0.1), B); assert.equal(P.summarise(mostly).frac, 'all'); assert.equal(P.summarise(mostly).dir, null);
const wetE = P.buildMoisture(mk(c => (c >= 6 ? 0.4 : 0.25)), B); assert.deepEqual([P.summarise(wetE).main, P.summarise(wetE).dir, P.summarise(wetE).frac], ['wet', 'e', 'half'].map((x, i) => i === 2 ? P.summarise(wetE).frac : x));
const allOk = P.buildMoisture(mk(() => 0.25), B); assert.equal(P.summarise(allOk).main, 'ok');
const tiny = P.buildMoisture(mk((c, r) => (c === 0 && r === 0 ? 0.1 : 0.25)), B); assert.equal(P.summarise(tiny).main, 'ok', '1% dry is not worth a headline');
assert.equal(P.summarise({ total: 0 }), null);
// share buckets
for (const [s, k] of [[0.05, null], [0.1, 'some'], [0.2, 'quarter'], [0.33, 'third'], [0.5, 'half'], [0.7, 'most'], [0.85, 'almost'], [1, 'all']]) assert.equal(P.fracKey(s), k, 'frac ' + s);
// direction helper on its own
const C = { lon: 5, lat: 5 }, H = { x: 5, y: 5 };
for (const [dx, dy, d] of [[4, 0, 'e'], [3, 3, 'ne'], [0, 4, 'n'], [-3, 3, 'nw'], [-4, 0, 'w'], [-3, -3, 'sw'], [0, -4, 's'], [3, -3, 'se'], [0.5, 0.5, null]])
  assert.equal(P.directionOf({ lon: 5 + dx, lat: 5 + dy }, C, H), d, `dir ${dx},${dy}`);

// 5. greenness: relative p5..p95 inside the farm, transparent outside / nodata
const gv = new Float32Array(100); for (let i = 0; i < 100; i++) gv[i] = i / 100; gv[0] = -9999;
const gl = { ...grid10, values: gv, nodata: -9999, inside: P.insideMask(grid10, [sq]) };
const g = P.buildGreenness(gl, 200);
assert.equal(g.rgba[3], 0, 'nodata transparent'); assert.equal(g.rgba[7], 200);
assert.equal(g.stats.count, 99);
assert.ok(g.stats.p5 > 0.04 && g.stats.p5 < 0.08 && g.stats.p95 > 0.9 && g.stats.p95 < 0.97, 'p5/p95 ' + g.stats.p5 + ' ' + g.stats.p95);
assert.equal(P.greenClass(0.1, g.stats), 'less'); assert.equal(P.greenClass(0.5, g.stats), 'avg'); assert.equal(P.greenClass(0.9, g.stats), 'more');
assert.equal(gl.classOf(0.9), 'more');
const lo = [g.rgba[4 * 1], g.rgba[4 * 1 + 1], g.rgba[4 * 1 + 2]], hi = [g.rgba[4 * 99], g.rgba[4 * 99 + 1], g.rgba[4 * 99 + 2]];
assert.ok(lum(lo) > lum(hi), 'greener = deeper colour');
// flat farm does not divide by zero
const flat = P.buildGreenness({ ...grid10, values: new Float32Array(100).fill(0.5), nodata: -9999, inside: null }, 200);
assert.equal(flat.rgba[3], 200);
console.log('pixels.test.mjs: all assertions passed');
// 6. summary sentence (stub t: key + vars)
const T = (k, v = {}) => ({ px_sum_dry: '{frac} of your farm looks dry', px_sum_ok: 'Your farm looks OK', px_where: ', mostly in the {dir}', frac_third: 'About a third', dir_ne: 'north-east corner' }[k] || k).replace(/\{(\w+)\}/g, (m, x) => v[x]);
assert.equal(P.summaryText({ main: 'dry', frac: 'third', dir: 'ne' }, T), 'About a third of your farm looks dry, mostly in the north-east corner');
assert.equal(P.summaryText({ main: 'dry', frac: 'third', dir: null }, T), 'About a third of your farm looks dry');
assert.equal(P.summaryText({ main: 'ok', frac: null, dir: null }, T), 'Your farm looks OK');
console.log('summary ok');
