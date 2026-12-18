// Run: node dev/watered.test.mjs  (from prototype/)
// Tests the "Looks like <zone> was watered" rule (wateredPrompts in js/lib/claims.js) on small synthetic farms,
// one scenario per case, independent of the generated sample data.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const load = f => import('data:text/javascript;base64,' + fs.readFileSync(new URL('../js/' + f, import.meta.url)).toString('base64'));
const { wateredPrompts } = await load('lib/claims.js');
const { CLAIMS } = await load('config.js');

// Build a farm with two radar dates (D1 -> D2), zone moisture means and daily rain.
const D1 = '2026-11-21', D2 = '2026-12-03';
function farm({ before = {}, after = {}, rain = {}, dates = [D1, D2], extra = {}, noWeather = false, gap = null }) {
  const zones = [{ zone_id: 'Z1', zone_name: 'North-East' }, { zone_id: 'Z2', zone_name: 'South' }, { zone_id: 'Z3', zone_name: 'West' }];
  const sm = vals => Object.fromEntries(zones.map(z => [z.zone_id, { mean: vals[z.zone_id] === undefined ? 0.20 : vals[z.zone_id] }]));
  const stats = { [D1]: { SOIL_MOISTURE: sm(before) }, [D2]: { SOIL_MOISTURE: sm(after) }, ...extra };
  const weather = [];
  for (let d = new Date('2026-11-15'); d <= new Date('2026-12-10'); d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (!noWeather && iso !== gap) weather.push({ date: iso, rain_mm: rain[iso] || 0 });
  }
  return { manifest: { sources: { S1: { dates: dates.map(date => ({ date })) } } }, zoneStats: { zones, stats }, weather };
}
const log = (zone, when, answer = 'watered') => ({ action: 'watering_log', zone, answer, ts: '2026-12-05T10:00:00Z', note: JSON.stringify({ when: when + 'T07:00:00Z' }) });
const zonesOf = p => p.map(x => x.zone).sort().join(',');

const cases = [
  // Core behaviour
  ['1. Jump with no rain -> prompt for that zone only',
    () => wateredPrompts(farm({ after: { Z3: 0.31 } }), [], CLAIMS), p => zonesOf(p) === 'Z3' && p[0].from_date === D1 && p[0].to_date === D2],
  ['2. Same jump but 6 mm rain in between -> no prompt',
    () => wateredPrompts(farm({ after: { Z3: 0.31 }, rain: { '2026-11-28': 6 } }), [], CLAIMS), p => p.length === 0],
  ['3. Small rise (0.03, radar noise) -> no prompt',
    () => wateredPrompts(farm({ after: { Z3: 0.23 } }), [], CLAIMS), p => p.length === 0],
  ['4. Moisture falls -> no prompt',
    () => wateredPrompts(farm({ before: { Z3: 0.30 }, after: { Z3: 0.18 } }), [], CLAIMS), p => p.length === 0],
  ['5. Farmer already logged watering West on 1 Dec -> no prompt',
    () => wateredPrompts(farm({ after: { Z3: 0.31 } }), [log('Z3', '2026-12-01')], CLAIMS), p => p.length === 0],
  ['6. Logged watering for a different zone -> West still prompted',
    () => wateredPrompts(farm({ after: { Z3: 0.31 } }), [log('Z1', '2026-12-01')], CLAIMS), p => zonesOf(p) === 'Z3'],
  ['7. Logged "whole farm" watering -> no prompt',
    () => wateredPrompts(farm({ after: { Z3: 0.31 } }), [log('FARM', '2026-12-01')], CLAIMS), p => p.length === 0],
  ['8. "Didn\'t water" log does not suppress -> prompt',
    () => wateredPrompts(farm({ after: { Z3: 0.31 } }), [log('Z3', '2026-12-01', 'not_watered')], CLAIMS), p => zonesOf(p) === 'Z3'],
  ['9. Logged watering outside the window (20 Nov) -> still prompted',
    () => wateredPrompts(farm({ after: { Z3: 0.31 } }), [log('Z3', '2026-11-20')], CLAIMS), p => zonesOf(p) === 'Z3'],
  ['10. Two zones jump -> two prompts',
    () => wateredPrompts(farm({ after: { Z1: 0.30, Z3: 0.31 } }), [], CLAIMS), p => zonesOf(p) === 'Z1,Z3'],
  ['11. Missing reading (no data for zone) -> no prompt, no crash',
    () => wateredPrompts(farm({ after: { Z3: null } }), [], CLAIMS), p => p.length === 0],
  // Boundaries
  ['12. Rise of exactly 0.05 (threshold) -> prompt',
    () => wateredPrompts(farm({ before: { Z3: 0.20 }, after: { Z3: 0.25 } }), [], CLAIMS), p => zonesOf(p) === 'Z3'],
  ['13. Rain of exactly 2 mm (limit) -> prompt',
    () => wateredPrompts(farm({ after: { Z3: 0.31 }, rain: { '2026-11-28': 2 } }), [], CLAIMS), p => zonesOf(p) === 'Z3'],
  ['14. Rain on the first radar day itself (before the pass) is ignored -> prompt',
    () => wateredPrompts(farm({ after: { Z3: 0.31 }, rain: { [D1]: 20 } }), [], CLAIMS), p => zonesOf(p) === 'Z3'],
  ['15. Rain on the second radar day counts -> no prompt',
    () => wateredPrompts(farm({ after: { Z3: 0.31 }, rain: { [D2]: 20 } }), [], CLAIMS), p => p.length === 0],
  ['16. Three radar dates: jump only in the 2nd window -> one prompt with the right dates',
    () => wateredPrompts(farm({ dates: [D1, D2, '2026-12-15'], after: { Z3: 0.20 },
      extra: { '2026-12-15': { SOIL_MOISTURE: { Z1: { mean: 0.2 }, Z2: { mean: 0.2 }, Z3: { mean: 0.29 } } } } }), [], CLAIMS),
    p => p.length === 1 && p[0].zone === 'Z3' && p[0].from_date === D2 && p[0].to_date === '2026-12-15'],
  // No weather provider yet
  ['17. Weather known and dry -> prompt marked rain_known=true (asks "watered?")',
    () => wateredPrompts(farm({ after: { Z3: 0.31 } }), [], CLAIMS), p => p.length === 1 && p[0].rain_known === true],
  ['18. No weather data at all -> still flagged, but rain_known=false (asks "watered or rain?")',
    () => wateredPrompts(farm({ after: { Z3: 0.31 }, noWeather: true }), [], CLAIMS), p => zonesOf(p) === 'Z3' && p[0].rain_known === false],
  ['19. No weather data, whole farm wets up after unseen rain -> every zone asked the cause, none claimed as watering',
    () => wateredPrompts(farm({ after: { Z1: 0.31, Z2: 0.30, Z3: 0.32 }, noWeather: true }), [], CLAIMS),
    p => zonesOf(p) === 'Z1,Z2,Z3' && p.every(x => x.rain_known === false)],
  ['20. One missing weather day in the window -> rain unknown, even if the other days are dry',
    () => wateredPrompts(farm({ after: { Z3: 0.31 }, gap: '2026-11-28' }), [], CLAIMS), p => zonesOf(p) === 'Z3' && p[0].rain_known === false],
  ['21. Missing weather day outside the window -> rain still known',
    () => wateredPrompts(farm({ after: { Z3: 0.31 }, gap: '2026-11-18' }), [], CLAIMS), p => p[0].rain_known === true],
];

let fail = 0;
for (const [name, run, ok] of cases) {
  let res, pass;
  try { res = run(); pass = ok(res); } catch (e) { res = 'ERROR ' + e.message; pass = false; }
  if (!pass) fail++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '\n      got: ' + JSON.stringify(res)}`);
}
console.log(`\n${cases.length - fail}/${cases.length} passed`);
assert.equal(fail, 0);
