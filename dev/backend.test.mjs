// Run: node dev/backend.test.mjs  — backend/Code.gs doPost against an in-memory Sheet: a changed answer overwrites its row.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

function backend() {
  const rows = [], cache = {};
  const sheet = {
    getLastRow: () => rows.length,
    appendRow: r => rows.push(r.slice()),
    getRange: (r, c, h, w) => {
      const range = {
        getValues: () => rows.slice(r - 1, r - 1 + h).map(x => x.slice(c - 1, c - 1 + w)),
        setNumberFormat: () => range,
        setValues: v => { v.forEach((x, i) => rows[r - 1 + i].splice(c - 1, w, ...x)); return range; }
      };
      return range;
    }
  };
  const g = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: s => ({ setMimeType: () => s }) }
  });
  vm.runInContext(fs.readFileSync(new URL('../backend/Code.gs', import.meta.url), 'utf8'), g);
  rows.push([...g.LOG_COLUMNS]);
  let id = 0;
  const post = (answer, time, more = {}) => {
    const row = { event_id: 'e' + (++id), ts: `2026-12-31T${time}:00.000Z`, user_id: 'u1', farm_id: 'f01', action: 'crop_check_answer',
      zone: 'p1', layer: 'NDVI', reading_date: '2026-12-17', answer, note: '', ...more };
    const res = JSON.parse(g.doPost({ postData: { contents: JSON.stringify({ type: 'log', row }) } }));
    assert.equal(res.ok, true, res.error);
  };
  const answers = () => rows.slice(1).map(r => r[g.LOG_COLUMNS.indexOf('answer')]);
  return { post, answers };
}
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('a changed answer overwrites the earlier row', () => {
  const b = backend();
  b.post('about_right', '05:00'); b.post('', '05:01', { action: 'view' }); b.post('somewhat_wrong', '05:02'); b.post('very_wrong', '05:03');
  assert.deepEqual(b.answers(), ['very_wrong', '']);
});

ok('another plot, map, reading, user or farm keeps its own row', () => {
  const b = backend();
  b.post('about_right', '05:00');
  [{ zone: 'p2' }, { layer: 'NDMI_LSWI' }, { reading_date: '2026-12-07' }, { user_id: 'u2' }, { farm_id: 'f02' }].forEach(m => b.post('very_wrong', '05:01', m));
  assert.deepEqual(b.answers(), ['about_right', ...Array(5).fill('very_wrong')]);
});

ok('an older answer arriving late does not undo a newer one', () => {
  const b = backend();
  b.post('very_wrong', '05:05'); b.post('about_right', '05:00');
  assert.deepEqual(b.answers(), ['very_wrong']);
});

ok('water answers replace too; other actions and older kinds of question are never overwritten', () => {
  const b = backend(), water = { action: 'moisture_answer', layer: 'SOIL_MOISTURE' }, card = { ...water, note: '{"card":"plot"}' };
  b.post('no', '05:00', { ...water, note: '{"tap":true}' });
  b.post('yes', '05:01', card); b.post('wet', '05:02', card);
  b.post('watered', '05:03', { action: 'watering_log' }); b.post('not_sure', '05:04', { action: 'watering_log' });
  assert.deepEqual(b.answers(), ['no', 'wet', 'watered', 'not_sure']);
});

console.log(`backend: ${n} groups passed`);
