// Run: node dev/area.test.mjs. Tests the farm area shown with the maps (js/lib/area.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../js/lib/area.js', import.meta.url), 'utf8');
const { farmAcres, fmtAcres } = await import('data:text/javascript,' + encodeURIComponent(src));
const load = id => JSON.parse(readFileSync(new URL(`../data/farms/${id}/farm_${id}.geojson`, import.meta.url)));
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b} +/- ${tol}`);
near(farmAcres(load('demo01')), 4.0, 0.05);            // drawn as 150 x 108 m = 4.0 acres
const sq = (x, y, d) => [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]];
const farm = (type, coordinates) => ({ features: [{ properties: { kind: 'farm' }, geometry: { type, coordinates } }] });
const one = farmAcres(farm('Polygon', [sq(79, 12, 0.002)]));
near(farmAcres(farm('Polygon', [sq(79, 12, 0.002), sq(79.0005, 12.0005, 0.001)])), one * 0.75, one * 0.001);     // a pond is cut out
near(farmAcres(farm('Polygon', [sq(79, 12, 0.002).reverse()])), one, 1e-9);                                       // drawing direction doesn't matter
near(farmAcres(farm('MultiPolygon', [[sq(79, 12, 0.002)], [sq(79.01, 12, 0.002)]])), one * 2, one * 0.001);
assert.equal(farmAcres(null), null); assert.equal(farmAcres({ features: [] }), null);
assert.deepEqual([0.5512, 4.02, 4.37, 18.65, 134.4, null].map(fmtAcres), ['0.55', '4', '4.4', '18.6', '134', '']);
console.log('area: all passed');
