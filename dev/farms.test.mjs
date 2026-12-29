// Run: node dev/farms.test.mjs. Tests which farms a login may open (js/core/farms.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// loaded as text so Node treats it as an ES module without a package.json
const src = readFileSync(new URL('../js/core/farms.js', import.meta.url), 'utf8');
const { isMulti, pickFarms } = await import('data:text/javascript,' + encodeURIComponent(src));
const F = JSON.parse(readFileSync(new URL('../data/farms.json', import.meta.url)));
assert.equal(isMulti('f01'), false); assert.equal(isMulti(' f01 '), false); assert.equal(isMulti(''), false);
assert.equal(isMulti('all'), true); assert.equal(isMulti('f01,f02'), true); assert.equal(isMulti('f01 f02'), true);
assert.deepEqual(pickFarms('ALL', F), F.map(f => f.farm_id).filter(x => x !== 'demo01'));
assert.deepEqual(pickFarms('F03, f01; nope', F), ['f01', 'f03']);
assert.deepEqual(pickFarms('demo01,f02', F), ['demo01', 'f02']);
assert.deepEqual(pickFarms('nope,zzz', F), []);
console.log('farms: all passed');
