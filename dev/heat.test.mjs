// Run: node dev/heat.test.mjs  — wetness heat map (0..1 index, contrast) and the relative-answer validation.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const load = f => import('data:text/javascript;base64,' + fs.readFileSync(new URL('../js/' + f, import.meta.url)).toString('base64'));
const P = await load('lib/pixels.js');
const V = await load('team/validate.js');

// 10x10 grid, values rise west -> east (0.10 .. 0.28): driest west, wettest east
const W = 10, H = 10, values = new Float32Array(W * H);
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) values[r * W + c] = 0.10 + c * 0.02;
const grid = { width: W, height: H, bounds: [[79.0, 12.0], [79.01, 12.0], [79.01, 11.99], [79.0, 11.99]], values, nodata: -9999 };

// 1. index scale from zone stats: 30-day window plus the reading before it; values clamp to 0..1
const zs = { stats: {
  '2026-10-01': { SOIL_MOISTURE: { FARM: { min: 0.05, max: 0.50, mean: 0.3 } } },   // too old: outside the window
  '2026-11-10': { SOIL_MOISTURE: { FARM: { min: 0.15, max: 0.30, mean: 0.2 } } },   // the reading just before the window
  '2026-11-22': { SOIL_MOISTURE: { FARM: { min: 0.12, max: 0.25, mean: 0.2 } } },
  '2026-12-15': { SOIL_MOISTURE: { FARM: { min: 0.10, max: 0.28, mean: 0.2 } } } } };
const sc = P.indexScale(zs, '2026-12-15');
assert.ok(Math.abs(sc.lo - 0.10) < 1e-9 && Math.abs(sc.hi - 0.30) < 1e-9, 'scale ' + JSON.stringify(sc));
assert.equal(P.toIndex(0.10, sc), 0); assert.equal(P.toIndex(0.30, sc), 1);
assert.ok(Math.abs(P.toIndex(0.20, sc) - 0.5) < 1e-9); assert.equal(P.toIndex(0.9, sc), 1); assert.equal(P.toIndex(null, sc), null);
assert.equal(P.indexScale({ stats: {} }, '2026-12-15'), null);
// 2. index layer keeps nodata and the raw values
const ixl = P.indexLayer({ ...grid, values: Float32Array.from([...values.slice(0, 99), -9999]) }, { lo: 0.10, hi: 0.28 });
assert.ok(Math.abs(ixl.values[0]) < 1e-6); assert.ok(Math.abs(ixl.values[9] - 1) < 1e-6); assert.equal(ixl.values[99], -9999); assert.ok(ixl.raw);
const st = P.heatStats(P.indexLayer(grid, { lo: 0.10, hi: 0.28 }));
assert.equal(st.count, 100);
// 3. heat map: direction of driest / wettest quarter
const IX = { lo: 0.10, hi: 0.28 }, ig = P.indexLayer(grid, IX);
const h = P.buildMoistureHeat(ig);
assert.equal(h.even, false);
assert.equal(h.dryDir, 'w', 'driest in the west');
assert.equal(h.wetDir, 'e', 'wettest in the east');
// colours: drier end is brown (red > blue), wetter end is blue (blue > red)
const px = i => [h.rgba[i * 4], h.rgba[i * 4 + 1], h.rgba[i * 4 + 2]];
assert.ok(px(0)[0] > px(0)[2], 'west pixel brown');
assert.ok(px(9)[2] > px(9)[0], 'east pixel blue');
// 4. even farm -> "about even", no directions
const flat = P.indexLayer({ ...grid, values: new Float32Array(W * H).map((_, i) => 0.20 + (i % 3) * 0.005) }, IX);
const hf = P.buildMoistureHeat(flat);
assert.equal(hf.even, true); assert.equal(hf.dryDir, null);
// 5. nodata and outside pixels are transparent and not counted
const holes = { ...ig, values: Float32Array.from(ig.values), inside: new Uint8Array(W * H).fill(1) };
holes.values[0] = -9999; holes.inside[1] = 0;
const hh = P.buildMoistureHeat(holes);
assert.equal(hh.stats.count, 98); assert.equal(hh.rgba[3], 0); assert.equal(hh.rgba[7], 0);
// 6. relative position of a spot
assert.equal(P.relativeOf(0, st), 'drier');
assert.equal(P.relativeOf(st.median, st), 'same');
assert.equal(P.relativeOf(1, st), 'wetter');
assert.equal(P.relativeOf(NaN, st), null);
assert.equal(P.fmtIdx(0.1449), '0.14');
// 7. validation of the new answers
const row = (answer, shown) => ({ action: 'moisture_answer', answer, value_shown: shown });
assert.equal(V.verdict(row('drier', 'rel=drier|idx=0.142')), 'match');
assert.equal(V.verdict(row('drier', 'rel=drier|0.142')), 'match', '19 Dec m3/m3 rows still scored');
assert.equal(V.verdict(row('same', 'rel=drier|0.142')), 'miss');
assert.equal(V.verdict(row('wetter', 'rel=same|0.200')), 'miss');
assert.equal(V.verdict(row('same', 'rel=same|0.200')), 'match');
assert.equal(V.verdict(row('right', 'dry|0.14')), 'match', 'old rows still scored');
assert.equal(V.verdict(row('drier', 'dry|0.14')), 'miss', 'old rows still scored');
console.log('heat tests OK (7 groups)');
