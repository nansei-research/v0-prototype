// Run: node dev/claims.test.mjs  (from prototype/)
import fs from 'node:fs';
import assert from 'node:assert/strict';
// .js files here are plain ES modules without a package.json "type", so load them via data: URLs.
const load = f => import('data:text/javascript;base64,' + fs.readFileSync(new URL('../js/' + f, import.meta.url)).toString('base64'));
const { weeklyClaim, wateredPrompts, explain } = await load('lib/claims.js');
const { CLAIMS } = await load('config.js');

const base = new URL('../data/farms/demo01/', import.meta.url);
const J = f => JSON.parse(fs.readFileSync(new URL(f, base), 'utf8'));
const manifest = J('manifest.json'), zoneStats = J('zone_stats.json'), geojson = J('farm_demo01.geojson');
const weather = fs.readFileSync(new URL('weather_daily.csv', base), 'utf8').trim().split(/\r?\n/).slice(1)
  .map(l => { const c = l.split(','); return { date: c[0], rain_mm: Number(c[1]) }; });
const farm = { manifest, zoneStats, geojson, weather, info: { crop: 'groundnut' } };

const c = weeklyClaim(farm, CLAIMS);
console.log('claim:', c.type, c.zone, c.image_date, 'cloudy_latest=' + c.cloudy_latest, '|', explain(c));
assert.equal(c.type, 'weaker_zone');
assert.equal(c.vars.zone, 'North-East');
assert.equal(c.cloudy_latest, true);
assert.equal(c.image_date, '2026-12-07');

const p = wateredPrompts(farm, [], CLAIMS);
console.log('prompts:', JSON.stringify(p));
assert.ok(p.some(x => x.zone === 'Z3' && x.from_date === '2026-11-21' && x.to_date === '2026-12-03'));

const logged = [{ action: 'watering_log', zone: 'Z3', answer: 'watered', ts: '2026-12-01T06:00:00Z', note: JSON.stringify({ when: '2026-12-01T06:00:00Z' }) }];
const p2 = wateredPrompts(farm, logged, CLAIMS);
assert.ok(!p2.some(x => x.zone === 'Z3' && x.to_date === '2026-12-03'));
assert.equal(p2.length, 0, 'expected no prompts left, got ' + JSON.stringify(p2));
console.log('OK');
