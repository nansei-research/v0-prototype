// Run: node dev/cards.test.mjs  — 21 Dec question logic: Water plot picks, crop growth stage, weak patches, watering log,
// "Not sure" share, and how the team view scores the new answers.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const load = f => import('data:text/javascript;base64,' + fs.readFileSync(new URL('../js/' + f, import.meta.url)).toString('base64'));
const F = await load('lib/fieldcards.js');
const V = await load('team/validate.js');
const CFG = { green_rise: 0.08, not_up_days: 21, canopy_ndvi: 0.4, patch_min: 2, patch_share: 0.10 };
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('water: driest and wettest plot, skipping plots without a reading', () => {
  const p = F.pickWaterPlots([{ zone_id: 'A', mean: 0.5 }, { zone_id: 'B', mean: 0.1 }, { zone_id: 'C', mean: null }, { zone_id: 'D', mean: 0.9 }]);
  assert.deepEqual(p.map(x => [x.zone_id, x.pick]), [['B', 'driest'], ['D', 'wettest']]);
  assert.deepEqual(F.pickWaterPlots([{ zone_id: 'A', mean: 0.4 }]).map(x => x.pick), ['only']);
  assert.deepEqual(F.pickWaterPlots([]), []);
});

ok('crop stage: young, not up, growing, established, unknown', () => {
  const s = (pts, today) => F.plotStage(pts, '2026-11-01', today, CFG);
  const flat = [{ date: '2026-11-03', mean: 0.15 }, { date: '2026-11-13', mean: 0.16 }, { date: '2026-11-23', mean: 0.17 }];
  assert.equal(s(flat.slice(0, 2), '2026-11-14').stage, 'young');                  // 13 days, not risen
  assert.equal(s(flat, '2026-11-25').stage, 'not_up');                              // 24 days, still flat
  assert.equal(s([...flat, { date: '2026-12-03', mean: 0.30 }], '2026-12-04').stage, 'growing');
  assert.equal(s([...flat, { date: '2026-12-03', mean: 0.30 }, { date: '2026-12-20', mean: 0.5 }], '2026-12-20').stage, 'established');
  // canopy, not days: a fast crop that covers the ground in 3 weeks is established, a slow one at 60 days is not
  assert.equal(s([...flat.slice(0, 2), { date: '2026-11-22', mean: 0.45 }], '2026-11-22').stage, 'established');
  assert.equal(s([...flat, { date: '2026-12-31', mean: 0.30 }], '2026-12-31').stage, 'growing');
  // one hazy low reading after a rise does not undo it (latest of the last two)
  assert.equal(s([...flat, { date: '2026-12-03', mean: 0.30 }, { date: '2026-12-13', mean: 0.12 }], '2026-12-14').stage, 'growing');
  // readings before sowing are ignored (the old crop or bare soil)
  assert.equal(s([{ date: '2026-10-20', mean: 0.6 }, ...flat], '2026-11-25').stage, 'not_up');
  assert.equal(F.plotStage(flat, '', '2026-11-25', CFG).stage, 'unknown');
  assert.equal(s(flat, '2026-11-25').check_from, '2026-11-22');
});

ok('crop stage: which maps may show patches', () => {
  assert.equal(F.stageAllows({ stage: 'young' }, 'green'), false);
  assert.equal(F.stageAllows({ stage: 'not_up' }, 'green'), false);
  assert.equal(F.stageAllows({ stage: 'growing', canopy: false }, 'green'), true);
  assert.equal(F.stageAllows({ stage: 'growing', canopy: false }, 'yellow'), false);
  assert.equal(F.stageAllows({ stage: 'established', canopy: true }, 'leaf'), true);
  assert.equal(F.stageAllows({ stage: 'unknown', canopy: true }, 'yellow'), true);
  assert.equal(F.stageAllows({ stage: 'unknown', canopy: false }, 'leaf'), false);
  assert.equal(F.plotStage([{ date: '2026-12-01', mean: 0.55 }], '', '2026-12-02', CFG).canopy, true);
});

ok('sowing date: plot property, else the farm', () => {
  const gj = { features: [{ properties: { kind: 'farm', sown_date: '2026-10-01' } }, { properties: { kind: 'zone', zone_id: 'p1', sown: '2026-11-20' } }, { properties: { kind: 'zone', zone_id: 'p2' } }] };
  assert.equal(F.sownOf(gj, 'p1'), '2026-11-20');
  assert.equal(F.sownOf(gj, 'p2'), '2026-10-01');
  assert.equal(F.sownOf(gj, null), '2026-10-01');
});

ok('patches: lowest 10% of the farm, neighbouring, at least 2 squares, not in blocked squares', () => {
  const W = 6, H = 6, values = new Float32Array(W * H).fill(0.6);
  [[1, 1], [1, 2], [2, 1]].forEach(([r, c]) => { values[r * W + c] = 0.3; });          // 3-square patch
  values[4 * W + 4] = 0.2;                                                                 // single square: too small
  [[0, 5], [1, 5]].forEach(([r, c]) => { values[r * W + c] = 0.45; });                    // mild dip: not in the lowest 10%
  values[5 * W + 0] = -9999;                                                               // nodata
  const zoneOf = Array.from({ length: W * H }, (_, i) => (i % W < 3 ? 'west' : 'east'));
  const res = F.findPatches({ width: W, height: H, values, nodata: -9999 }, null, zoneOf, CFG);
  assert.equal(res.patches.length, 1);
  assert.deepEqual(res.patches[0].squares, [7, 8, 13]);
  assert.equal(res.patches[0].zone, 'west');
  assert.equal(F.patchKey(res.patches[0]), '7+3');
  const allowed = new Uint8Array(W * H).fill(1); [7, 8, 13].forEach(i => { allowed[i] = 0; });   // young plot: blocked
  const rest = F.findPatches({ width: W, height: H, values, nodata: -9999 }, allowed, zoneOf, CFG);   // the mild dip is now the weakest part
  assert.equal(rest.patches.length, 1); assert.deepEqual(rest.patches[0].squares, [5, 11]);
  // same shape on a different scale (CI_RE-like, x5) gives the same patch: the rule has no units
  const big = F.findPatches({ width: W, height: H, values: values.map(v => v === -9999 ? v : v * 5), nodata: -9999 }, null, zoneOf, CFG);
  assert.deepEqual(big.patches[0].squares, [7, 8, 13]);
  // an even field has no patches
  assert.equal(F.findPatches({ width: W, height: H, values: new Float32Array(W * H).fill(0.5), nodata: -9999 }, null, null, CFG).patches.length, 0);
});

ok('watering log: latest row per plot and day wins; old rows still read', () => {
  const rows = [
    { action: 'watering_log', zone: 'p1', ts: '2026-12-20T05:00:00Z', answer: 'not_sure', note: '{"when":"2026-12-19"}', farm_id: 'f01' },
    { action: 'watering_log', zone: 'p1', ts: '2026-12-21T05:00:00Z', answer: 'watered', note: '{"when":"2026-12-19","hours":"2"}', farm_id: 'f01' },
    { action: 'watering_log', zone: 'FARM', ts: '2026-12-10T05:00:00Z', answer: 'watered', note: '{"when":"2026-12-10T04:00:00Z","duration":"1to3h"}', farm_id: 'f01' },
    { action: 'view', ts: '2026-12-21T05:00:00Z' }];
  const m = F.latestDayRows(rows);
  assert.equal(m.size, 2);
  assert.equal(m.get(F.dayKey('f01', 'p1', '2026-12-19')).hours, '2');
  assert.equal(m.get(F.dayKey('f01', 'FARM', '2026-12-10')).day, '2026-12-10');
});

ok('team: share of "Not sure" plot-days per farm, flag above the limit', () => {
  const r = (farm, zone, day, answer, ts = day + 'T08:00:00Z') => ({ action: 'watering_log', farm_id: farm, zone, ts, answer, note: JSON.stringify({ when: day }) });
  const rows = [r('f01', 'p1', '2026-12-20', 'not_sure'), r('f01', 'p2', '2026-12-20', 'not_sure'), r('f01', 'p1', '2026-12-19', 'watered'),
    r('f02', 'p1', '2026-12-20', 'watered'), r('f02', 'p1', '2026-12-19', 'not_sure'), r('f02', 'p1', '2026-12-19', 'not_watered', '2026-12-21T09:00:00Z'),
    r('f03', 'p1', '2026-11-01', 'not_sure')];                                             // outside the window
  const s = F.notSureByFarm(rows, '2026-12-21', 14, 0.5);
  assert.deepEqual(s.map(x => [x.farm_id, x.days, x.not_sure, x.flag]), [['f01', 3, 2, true], ['f02', 2, 0, false]]);
});

ok('team scoring of the new answers', () => {
  const m = (action, answer, value_shown = '') => V.verdict({ action, answer, value_shown });
  assert.equal(m('moisture_answer', 'yes', 'rel=drier|idx=0.140'), 'match');
  assert.equal(m('moisture_answer', 'no', 'rel=drier|idx=0.140'), 'miss');
  assert.equal(m('moisture_answer', 'drier', 'rel=drier|idx=0.140'), 'match');
  assert.equal(m('moisture_answer', 'same', 'rel=drier|idx=0.140'), 'miss');
  assert.equal(m('patch_answer', 'weaker'), 'match'); assert.equal(m('patch_answer', 'yes'), 'match');
  assert.equal(m('patch_answer', 'same'), 'miss'); assert.equal(m('patch_answer', 'no'), 'miss');
  assert.equal(m('emergence_answer', 'not_yet'), 'match'); assert.equal(m('emergence_answer', 'patchy'), 'match');
  assert.equal(m('emergence_answer', 'even'), 'miss');
  assert.ok(V.ANSWER_ACTIONS.includes('patch_answer') && V.ANSWER_ACTIONS.includes('emergence_answer'));
});

ok('crop: each plot\'s lowest 10% of squares, scattered or not; an even plot gets none', () => {
  const W = 10, H = 2, values = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) values[i] = 0.5 + (i % 7) * 0.01;
  values[3] = 0.1; values[17] = 0.12; values[19] = -9999;                       // two low squares far apart, one nodata
  const inPlot = new Uint8Array(W * H).fill(1);
  const r = F.lowestSquares({ width: W, height: H, values, nodata: -9999 }, inPlot, 0.10);
  assert.deepEqual(r.squares, [3, 17]); assert.equal(r.count, 19);
  inPlot.fill(0); for (let i = 0; i < 10; i++) inPlot[i] = 1;                    // only the first row belongs to this plot
  assert.deepEqual(F.lowestSquares({ width: W, height: H, values, nodata: -9999 }, inPlot, 0.10).squares, [3]);
  assert.deepEqual(F.lowestSquares({ width: W, height: H, values: new Float32Array(W * H).fill(0.4), nodata: -9999 }, null, 0.10).squares, []);
  assert.equal(V.verdict({ action: 'crop_check_answer', answer: 'about_right' }), 'match');
  assert.equal(V.verdict({ action: 'crop_check_answer', answer: 'somewhat_wrong' }), 'miss');
});

ok('soil moisture words, Yes/No and pick scoring', () => {
  const C = { b1: 0.2, b2: 0.4, b3: 0.6, b4: 0.8 };
  assert.deepEqual([0, 0.19, 0.2, 0.45, 0.6, 0.99].map(v => F.soilBand(v, C)), ['dry', 'dry', 'somewhat_dry', 'moist', 'wet', 'very_wet']);
  assert.equal(F.soilBand(null, C), null);
  assert.equal(F.soilBand(0.5, { b1: 0.8, b2: 0.2, b3: 0.4, b4: 0.6 }), 'moist');          // cut-offs typed out of order still work
  assert.equal(V.verdict({ action: 'moisture_answer', value_shown: 'band=moist|idx=0.5', answer: 'yes' }), 'match');
  assert.equal(V.verdict({ action: 'moisture_answer', value_shown: 'band=moist|idx=0.5', answer: 'wet' }), 'miss');
});

ok('team: a changed answer counts once, the latest wins; other questions stay separate', () => {
  const r = (answer, ts, more = {}) => ({ user_id: 'u1', farm_id: 'f01', action: 'crop_check_answer', zone: 'p1', layer: 'NDVI', reading_date: '2026-12-17', answer, ts, note: '', ...more });
  const rows = [r('very_wrong', '2026-12-20T05:02:00Z'), r('about_right', '2026-12-20T05:00:00Z'), r('somewhat_wrong', '2026-12-20T05:01:00Z')];   // Sheet order is not time order
  const items = V.buildValidation(rows);
  assert.deepEqual(items.map(i => i.row.answer), ['very_wrong']);
  assert.deepEqual(V.summarise(items).all, { n: 1, match: 0 });
  const t = '2026-12-20T06:00:00Z';
  const others = [{ zone: 'p2' }, { layer: 'NDMI_LSWI' }, { reading_date: '2026-12-07' }, { user_id: 'u2' }, { farm_id: 'f02' }].map(m => r('about_right', t, m));
  assert.equal(V.latestAnswers([...rows, ...others]).length, 6);
  const spot = px => r('drier', t, { action: 'moisture_answer', note: JSON.stringify({ spot: true, px }) });
  assert.equal(V.latestAnswers([spot([1, 2]), spot([3, 4]), spot([1, 2])]).length, 2);     // older rows about single squares
  assert.deepEqual(V.latestAnswers([]), []);
});

// logger.js imports config and store: swap those two lines for in-memory stand-ins.
const mem = globalThis.__logMem = {};
const loggerSrc = fs.readFileSync(new URL('../js/core/logger.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '');
const L = await import('data:text/javascript;base64,' + Buffer.from(`const APP_VERSION = 't', APPS_SCRIPT_URL = '', mem = globalThis.__logMem;
const getSession = () => ({ user_id: 'u1', farm_id: 'f01' }), getItem = (k, d) => mem[k] ?? d, setItem = (k, v) => { mem[k] = v; };
${loggerSrc}`).toString('base64'));
ok('app: tapping the standing answer again logs nothing, changing it (and changing back) does', () => {
  const tap = (answer, zone = 'p1') => L.logAnswer({ action: 'crop_check_answer', zone, layer: 'NDVI', reading_date: '2026-12-17', value_shown: 'map=green', answer });
  tap('about_right'); assert.equal(tap('about_right'), null);
  tap('very_wrong'); tap('about_right'); tap('about_right', 'p2');
  assert.deepEqual(L.getLocalLogs().map(r => r.zone + ':' + r.answer), ['p1:about_right', 'p1:very_wrong', 'p1:about_right', 'p2:about_right']);
});

console.log(`cards: ${n} groups passed`);
