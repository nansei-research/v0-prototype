// Run: node dev/heat.test.mjs  — moisture heat map (m3/m3, contrast) and the new relative-answer validation.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const load = f => import('data:text/javascript;base64,' + fs.readFileSync(new URL('../js/' + f, import.meta.url)).toString('base64'));
const P = await load('lib/pixels.js');
const V = await load('team/validate.js');

// 10x10 grid, values rise west -> east (0.10 .. 0.28): driest west, wettest east
const W = 10, H = 10, values = new Float32Array(W * H);
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) values[r * W + c] = 0.10 + c * 0.02;
const grid = { width: W, height: H, bounds: [[79.0, 12.0], [79.01, 12.0], [79.01, 11.99], [79.0, 11.99]], values, nodata: -9999 };

// 1. stats and range
const st = P.heatStats(grid);
assert.equal(st.count, 100);
assert.ok(Math.abs(st.min - 0.10) < 1e-6 && Math.abs(st.max - 0.28) < 1e-6, 'min/max');
const rg = P.heatRange(st);
assert.ok(rg.lo <= st.min && rg.hi >= st.max - 1e-6, 'range covers min..max ' + JSON.stringify(rg));
// 2. narrow spread is widened to HEAT_MIN_SPAN (noise not blown up)
const narrow = P.heatRange({ count: 5, min: 0.20, max: 0.21 });
assert.ok(narrow.hi - narrow.lo >= P.HEAT_MIN_SPAN - 1e-9, 'min span ' + JSON.stringify(narrow));
// 3. heat map: direction of driest / wettest quarter
const h = P.buildMoistureHeat(grid);
assert.equal(h.even, false);
assert.equal(h.dryDir, 'w', 'driest in the west');
assert.equal(h.wetDir, 'e', 'wettest in the east');
// colours: drier end is brown (red > blue), wetter end is blue (blue > red)
const px = i => [h.rgba[i * 4], h.rgba[i * 4 + 1], h.rgba[i * 4 + 2]];
assert.ok(px(0)[0] > px(0)[2], 'west pixel brown');
assert.ok(px(9)[2] > px(9)[0], 'east pixel blue');
// 4. even farm -> "about even", no directions
const flat = { ...grid, values: new Float32Array(W * H).map((_, i) => 0.20 + (i % 3) * 0.005) };
const hf = P.buildMoistureHeat(flat);
assert.equal(hf.even, true); assert.equal(hf.dryDir, null);
// 5. nodata and outside pixels are transparent and not counted
const holes = { ...grid, values: Float32Array.from(values), inside: new Uint8Array(W * H).fill(1) };
holes.values[0] = -9999; holes.inside[1] = 0;
const hh = P.buildMoistureHeat(holes);
assert.equal(hh.stats.count, 98); assert.equal(hh.rgba[3], 0); assert.equal(hh.rgba[7], 0);
// 6. relative position of a spot
assert.equal(P.relativeOf(0.10, st), 'drier');
assert.equal(P.relativeOf(st.median, st), 'same');
assert.equal(P.relativeOf(0.28, st), 'wetter');
assert.equal(P.relativeOf(NaN, st), null);
assert.equal(P.fmtM3(0.1449), '0.14');
// 7. validation of the new answers
const row = (answer, shown) => ({ action: 'moisture_answer', answer, value_shown: shown });
assert.equal(V.verdict(row('drier', 'rel=drier|0.142')), 'match');
assert.equal(V.verdict(row('same', 'rel=drier|0.142')), 'miss');
assert.equal(V.verdict(row('wetter', 'rel=same|0.200')), 'miss');
assert.equal(V.verdict(row('same', 'rel=same|0.200')), 'match');
assert.equal(V.verdict(row('right', 'dry|0.14')), 'match', 'old rows still scored');
assert.equal(V.verdict(row('drier', 'dry|0.14')), 'miss', 'old rows still scored');
console.log('heat tests OK (7 groups)');
