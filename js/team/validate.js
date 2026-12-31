// Validation logic: farmer answers vs value shown, with field-check lookup. Pure functions.
export const TARGET = 0.7;
export const ANSWER_ACTIONS = ['moisture_answer', 'claim_answer', 'watered_prompt_answer', 'patch_answer', 'emergence_answer', 'crop_check_answer'];

export function verdict(r) {
  if (r.action === 'moisture_answer') {
    // since 19 Dec the farmer app asks "drier / about the same / wetter than the rest of your farm?" and logs
    // value_shown = "rel=<what the map showed>|idx=<0..1 wetness index>" (19 Dec rows before the index change: "|<m3/m3>"):
    // a match when the farmer's answer equals what the map showed.
    const m = /^rel=(drier|same|wetter)\b/.exec(String(r.value_shown || ''));
    // 21 Dec (later): value_shown "band=<word>|idx=.."; answer yes (match) or the word the farmer picked instead (miss).
    const bm = /^band=(\w+)/.exec(String(r.value_shown || ''));
    if (bm) return r.answer === 'yes' || r.answer === bm[1] ? 'match' : ['dry', 'somewhat_dry', 'moist', 'wet', 'very_wet', 'no'].includes(r.answer) ? 'miss' : null;
    // 21 Dec: tapping a plot on the map asks "Does this look right?" -> yes = match, no = miss.
    if (m && (r.answer === 'yes' || r.answer === 'no')) return r.answer === 'yes' ? 'match' : 'miss';
    if (m) return ['drier', 'same', 'wetter'].includes(r.answer) ? (r.answer === m[1] ? 'match' : 'miss') : null;
    return r.answer === 'right' ? 'match' : (r.answer === 'wetter' || r.answer === 'drier') ? 'miss' : null;   // older rows
  }
  // 21 Dec crop maps: we showed a weaker patch. Card answers weaker / same / stronger, map taps yes / no.
  // walkthrough 21 Dec: each plot's lowest 10% outlined -> about right (match) / somewhat wrong / very wrong (miss)
  if (r.action === 'crop_check_answer') return r.answer === 'about_right' ? 'match' : ['somewhat_wrong', 'very_wrong'].includes(r.answer) ? 'miss' : null;
  if (r.action === 'patch_answer') return ['weaker', 'yes'].includes(r.answer) ? 'match' : ['same', 'stronger', 'no'].includes(r.answer) ? 'miss' : null;
  // We asked because greenness had not risen: "Patchy" or "Not yet" agrees, "Yes, evenly" does not.
  if (r.action === 'emergence_answer') return ['patchy', 'not_yet'].includes(r.answer) ? 'match' : r.answer === 'even' ? 'miss' : null;
  if (r.action === 'claim_answer') return r.answer === 'true' ? 'match' : r.answer === 'not_true' ? 'miss' : null;
  // yes / watered / rained = the radar saw real wetting (match); no = it didn't happen (miss); not_sure = not scored.
  if (r.action === 'watered_prompt_answer') return ['yes', 'watered', 'rained'].includes(r.answer) ? 'match' : r.answer === 'no' ? 'miss' : null;
  return null;
}
const day = s => Date.parse(String(s || '').slice(0, 10) + 'T00:00:00Z');
export function parseNote(n) { try { const o = JSON.parse(n); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } }

// all field_checks for the same farm + zone within +-1 day of the answer's reading_date (fallback: answer date)
export function findChecks(row, checks) {
  const ref = day(row.reading_date || row.ts);
  if (isNaN(ref)) return [];
  return checks.filter(c => c.farm_id === row.farm_id && c.zone === row.zone && Math.abs(day(c.reading_date || c.ts) - ref) <= 86400000);
}
export function checkText(c) {
  if (!c) return '';
  const n = parseNote(c.note) || {};
  const m = { meter: 'meter', sensor: 'sensor', feel: 'feel test' }[n.method] || n.method || '';
  return [m, n.reading, n.checked_by ? '(' + n.checked_by + ')' : ''].filter(Boolean).join(' ') || String(c.note || '');
}

// A farmer who changes an answer leaves one row per tap; only the latest (by ts) counts. Same question = same user, farm,
// action, plot, layer and reading. Older rows could also ask about one square, a plot tap or a patch: those stay separate.
export function latestAnswers(rows) {
  const out = new Map();
  rows.forEach(r => {
    const n = parseNote(r.note) || {};
    const k = JSON.stringify([r.user_id, r.farm_id, r.action, r.zone, r.layer, r.reading_date || String(r.ts || '').slice(0, 10),
      n.spot ? n.px || 'spot' : '', !!n.tap, n.patch || ''].map(x => x ?? ''));
    const prev = out.get(k);
    if (!prev || String(r.ts) >= String(prev.ts)) out.set(k, r);
  });
  return [...out.values()];
}

// Builds validation rows (latest answer per question, chronological, with running rate per layer) and summary stats.
export function buildValidation(rows, allRows) {
  const checks = (allRows || rows).filter(r => r.action === 'field_check');
  const ans = latestAnswers(rows.filter(r => ANSWER_ACTIONS.includes(r.action))).sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  const tally = {};
  const out = ans.map(r => {
    const v = verdict(r), L = r.layer || '(none)';
    const t = tally[L] || (tally[L] = { n: 0, match: 0 });
    if (v) { t.n++; if (v === 'match') t.match++; }
    return { row: r, verdict: v, checks: findChecks(r, checks), running: v && t.n ? t.match / t.n : null, runN: t.n };
  });
  return out;
}
export function summarise(items) {
  const by = {};
  let all = { n: 0, match: 0 };
  items.forEach(i => {
    if (!i.verdict) return;
    const L = i.row.layer || '(none)';
    const t = by[L] || (by[L] = { layer: L, n: 0, match: 0 });
    t.n++; all.n++;
    if (i.verdict === 'match') { t.match++; all.match++; }
  });
  return { all, layers: Object.values(by).sort((a, b) => b.n - a.n) };
}
