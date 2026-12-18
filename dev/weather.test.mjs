// Run: node dev/weather.test.mjs [--live]   (from prototype/)
// Weather layer tests with a fake fetch (no network). --live also calls Open-Meteo once for the demo area.
import assert from 'node:assert/strict';
const W = '../js/weather/';
const { createOpenMeteoProvider, normalizeDaily, openMeteoUrl } = await import(W + 'openmeteo.js');
const { mergeDaily, farmPoint, makeCache } = await import(W + 'provider.js');
const { createImdProvider } = await import(W + 'imd.js');

const NOW = () => new Date('2026-12-18T06:00:00Z');            // 11:30 in Kolkata, local date 2026-12-18
const body = (over = {}) => ({ latitude: 11.9156, longitude: 79.7489, daily_units: { precipitation_sum: 'mm' },
  daily: { time: ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'], precipitation_sum: [0, 4.2, 1, 12],
           temperature_2m_max: [29, 28, 27, 26], temperature_2m_min: [22, 22, 21, 21] }, ...over });
const resp = (status, json, text) => ({ ok: status >= 200 && status < 300, status, json: async () => json, text: async () => text ?? JSON.stringify(json) });
function fakeFetch(script) { const calls = []; const f = async (url, opts) => { calls.push(url); const step = script[Math.min(calls.length - 1, script.length - 1)]; return step(opts); }; f.calls = calls; return f; }
const never = opts => new Promise((_, rej) => opts.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));

const cases = [
  ['1. Normal response -> rows normalised, grid centre kept', async () => {
    const r = await createOpenMeteoProvider({ fetchFn: fakeFetch([() => resp(200, body())]), now: NOW }).getDaily(11.91, 79.73);
    assert.equal(r.ok, true); assert.equal(r.rows.length, 4); assert.deepEqual(r.grid, { lat: 11.9156, lon: 79.7489 });
    assert.equal(r.rows[1].rain_mm, 4.2); assert.equal(r.rows[1].source, 'open-meteo'); }],
  ['2. Today and later count as forecast, earlier days as past', async () => {
    const r = normalizeDaily(body(), '2026-12-18');
    assert.deepEqual(r.rows.map(x => x.kind), ['past', 'past', 'forecast', 'forecast']); }],
  ['3. Request uses timezone Asia/Kolkata, no API key, clamps past_days to 92 and forecast_days to 16', async () => {
    const u = new URL(openMeteoUrl(11.91, 79.73, { pastDays: 500, forecastDays: 40 }));
    assert.equal(u.searchParams.get('timezone'), 'Asia/Kolkata'); assert.equal(u.searchParams.get('past_days'), '92');
    assert.equal(u.searchParams.get('forecast_days'), '16'); assert.equal(u.searchParams.has('apikey'), false); }],
  ['4. Timeout -> retried once, then clean error (no throw)', async () => {
    const f = fakeFetch([never]);
    const r = await createOpenMeteoProvider({ fetchFn: f, now: NOW, timeoutMs: 50, retries: 1 }).getDaily(11.91, 79.73);
    assert.equal(r.ok, false); assert.match(r.error, /timeout/); assert.equal(f.calls.length, 2); }],
  ['5. 429 rate limit then success -> retried and succeeds', async () => {
    const f = fakeFetch([() => resp(429, { reason: 'limit' }), () => resp(200, body())]);
    const r = await createOpenMeteoProvider({ fetchFn: f, now: NOW, retries: 1 }).getDaily(11.91, 79.73);
    assert.equal(r.ok, true); assert.equal(f.calls.length, 2); }],
  ['6. 400 bad request -> not retried, error includes the reason', async () => {
    const f = fakeFetch([() => resp(400, { error: true, reason: 'Latitude must be in range' })]);
    const r = await createOpenMeteoProvider({ fetchFn: f, now: NOW, retries: 2 }).getDaily(11.91, 79.73);
    assert.equal(r.ok, false); assert.equal(f.calls.length, 1); assert.match(r.error, /400.*Latitude/); }],
  ['7. Network error -> clean error', async () => {
    const r = await createOpenMeteoProvider({ fetchFn: fakeFetch([() => { throw new TypeError('Failed to fetch'); }]), now: NOW, retries: 0 }).getDaily(11.91, 79.73);
    assert.equal(r.ok, false); assert.match(r.error, /Failed to fetch/); }],
  ['8. Unexpected schema (no daily) -> clean error', async () => {
    const r = await createOpenMeteoProvider({ fetchFn: fakeFetch([() => resp(200, { hourly: {} })]), now: NOW }).getDaily(11.91, 79.73);
    assert.equal(r.ok, false); assert.match(r.error, /no daily/); }],
  ['9. Rain in inches -> rejected rather than misread', async () => {
    const r = normalizeDaily(body({ daily_units: { precipitation_sum: 'inch' } }), '2026-12-18');
    assert.equal(r.ok, false); }],
  ['10. Null / missing values -> null, not 0', async () => {
    const b = body(); b.daily.precipitation_sum = [null, 'x', 1];
    const r = normalizeDaily(b, '2026-12-18');
    assert.deepEqual(r.rows.map(x => x.rain_mm), [null, null, 1, null]); }],
  ['11. Bad coordinates -> error without a network call', async () => {
    const f = fakeFetch([() => resp(200, body())]);
    const r = await createOpenMeteoProvider({ fetchFn: f, now: NOW }).getDaily(NaN, 79.73);
    assert.equal(r.ok, false); assert.equal(f.calls.length, 0); }],
  ['12. Cache: second call within TTL makes no request; after TTL it fetches again', async () => {
    const f = fakeFetch([() => resp(200, body())]); let t = new Date('2026-12-18T06:00:00Z');
    const p = createOpenMeteoProvider({ fetchFn: f, now: () => t, cacheMinutes: 180 });
    await p.getDaily(11.91, 79.73); const r2 = await p.getDaily(11.91, 79.73);
    assert.equal(f.calls.length, 1); assert.equal(r2.cached, true);
    t = new Date('2026-12-18T09:30:00Z'); await p.getDaily(11.91, 79.73); assert.equal(f.calls.length, 2); }],
  ['13. Failed responses are not cached', async () => {
    const f = fakeFetch([() => resp(500, {}), () => resp(200, body())]);
    const p = createOpenMeteoProvider({ fetchFn: f, now: NOW, retries: 0 });
    assert.equal((await p.getDaily(11.91, 79.73)).ok, false); assert.equal((await p.getDaily(11.91, 79.73)).ok, true); }],
  ['14. Merge: file rows win, provider past rows fill gaps, forecast rows never enter history', async () => {
    const file = [{ date: '2026-12-16', rain_mm: 9 }];
    const prov = normalizeDaily(body(), '2026-12-18').rows;
    const m = mergeDaily(file, prov);
    assert.deepEqual(m.map(r => [r.date, r.rain_mm, r.source]), [['2026-12-16', 9, 'file'], ['2026-12-17', 4.2, 'open-meteo']]); }],
  ['15. Farm point is the boundary centre rounded to 2 decimals (~1 km), so the exact farm is not sent', async () => {
    const gj = { features: [{ properties: { kind: 'farm' }, geometry: { type: 'Polygon', coordinates: [[[79.7312, 11.9101], [79.7331, 11.9101], [79.7331, 11.9117], [79.7312, 11.9101]]] } }] };
    assert.deepEqual(farmPoint(gj, 2), { lat: 11.91, lon: 79.73 }); assert.equal(farmPoint({ features: [] }), null); }],
  ['16. Cache survives a full storage (setItem throws) without breaking', async () => {
    const c = makeCache({ getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => {} });
    c.set('k', 1, 1000); assert.equal(c.get('k'), null); }],
  ['17. IMD adapter reports "not configured" instead of failing', async () => {
    const r = await createImdProvider().getNowcast('Puducherry'); assert.equal(r.ok, false); assert.match(r.error, /not configured/); }],
];
if (process.argv.includes('--live')) cases.push(['18. LIVE: Open-Meteo for the demo area returns past rain for the last 31 days', async () => {
  const r = await createOpenMeteoProvider({ retries: 1 }).getDaily(11.91, 79.73, { pastDays: 31, forecastDays: 3 });
  assert.equal(r.ok, true, r.error); const past = r.rows.filter(x => x.kind === 'past');
  assert.equal(past.length, 31); assert.ok(past.every(x => typeof x.rain_mm === 'number'));
  console.log(`      grid cell ${r.grid.lat},${r.grid.lon}; last past day ${past.at(-1).date}; 31-day rain ${past.reduce((s, x) => s + x.rain_mm, 0).toFixed(1)} mm`); }]);

let fail = 0;
for (const [name, fn] of cases) { try { await fn(); console.log('PASS  ' + name); } catch (e) { fail++; console.log('FAIL  ' + name + '\n      ' + e.message); } }
console.log(`\n${cases.length - fail}/${cases.length} passed`); assert.equal(fail, 0);
