// Team view, Validation tab: every farmer answer beside the value we showed, match rate per layer vs 7 of 10.
import { ANSWER_ACTIONS, TARGET, buildValidation, summarise, checkText, parseNote } from './validate.js';
import { X, layerName, zoneName } from './explore.js';
import { esc, chip, moistChip, icon } from './ui.js';
import { notSureByFarm } from '../lib/fieldcards.js';
import { LOG_CFG } from '../config.js';

const $ = id => document.getElementById(id);
const TYPE = { moisture_answer: 'Moisture', claim_answer: 'Crop claim (old)', watered_prompt_answer: 'Watered?', patch_answer: 'Crop patch (old)', emergence_answer: 'Crop came up?', crop_check_answer: 'Crop lowest 10%' };
const ANSWER = { right: 'Right', wetter: 'Wetter', drier: 'Drier', same: 'About the same', true: 'True', not_true: 'Not true', yes: 'Yes', no: 'No', watered: 'I watered', rained: 'It rained', not_sure: 'Not sure',
  weaker: 'Weaker (agrees)', stronger: 'Stronger', even: 'Yes, evenly', patchy: 'Patchy', not_yet: 'Not yet',
  about_right: 'About right', dry: 'Dry', somewhat_dry: 'Somewhat dry', moist: 'Moist', very_wet: 'Very wet', somewhat_wrong: 'Somewhat wrong', very_wrong: 'Very wrong' };
const SMALL_N = 10, FIRST_LOOK_N = 30;
let getRows = () => [];

export function initValidation(rowsFn, farms) {
  getRows = rowsFn;
  $('vFarm').innerHTML = '<option value="">All farms</option>' + farms.map(f => `<option value="${esc(f.farm_id)}">${esc(f.name)}</option>`).join('');
  $('vType').innerHTML = '<option value="">All types</option>' + Object.entries(TYPE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  ['vFarm', 'vLayer', 'vType', 'vResult'].forEach(i => { $(i).onchange = render; });
}

function whereText(r) {
  const n = parseNote(r.note), z = zoneName(r.farm_id, r.zone) || r.zone || '';
  if (n && n.spot) return `<strong>Spot</strong> in ${esc(z || 'farm')}<br><span class="ns-caption ns-num">square ${esc((n.px || []).join(', '))}</span>`;
  return esc(z);
}
function noteText(r) {
  const n = parseNote(r.note);
  if (n && n.spot) return '';
  return r.note ? `<br><span class="ns-caption">${esc(r.note)}</span>` : '';
}
function shown(r) {
  const [a, ...rest] = String(r.value_shown || '').split('|');
  if (r.action === 'moisture_answer' && ['dry', 'ok', 'wet'].includes(a)) return `${moistChip(a)} <span class="ns-num">${esc(rest.join(' '))}</span>`;
  return esc(String(r.value_shown || '').split('|').join(' · '));
}
const verdictChip = v => v === 'match' ? chip('ok', 'Match', 'check') : v === 'miss' ? chip('miss', 'Miss', 'x') : '<span class="ns-caption">not scored</span>';

export function render() {
  const rows = getRows();
  const farm = $('vFarm').value, type = $('vType').value, res = $('vResult').value;
  const pool = rows.filter(r => ANSWER_ACTIONS.includes(r.action) && (!farm || r.farm_id === farm));
  const layers = [...new Set(pool.map(r => r.layer || '(none)'))].sort();
  const cur = $('vLayer').value;
  $('vLayer').innerHTML = '<option value="">All layers</option>' + layers.map(l => `<option value="${esc(l)}">${esc(layerName(l))}</option>`).join('');
  $('vLayer').value = layers.includes(cur) ? cur : '';
  const lf = $('vLayer').value;
  const sel = pool.filter(r => (!lf || (r.layer || '(none)') === lf) && (!type || r.action === type));
  const items = buildValidation(sel, rows.filter(r => !farm || r.farm_id === farm));
  const sm = summarise(items), a = sm.all, rate = a.n ? a.match / a.n : null;
  const target = Math.round(TARGET * 100);

  const status = (n, m) => n < SMALL_N ? chip('quiet', `Too few to judge (n=${n})`, 'info')
    : m / n >= TARGET ? chip('ok', 'At or above target', 'check') : chip('miss', 'Below target', 'x');
  const cautions = [];
  if (a.n < FIRST_LOOK_N) cautions.push(`Small sample: ${a.n} scored answer${a.n === 1 ? '' : 's'}. One answer moves the rate by about ${a.n ? Math.round(100 / a.n) : '–'} points, so treat anything under ${FIRST_LOOK_N} per layer as a first look, not a validation.`);
  if (rows.some(r => r.demo)) cautions.push('Many of these rows are sample (demo) rows, not real farmers.');
  $('vSummary').innerHTML = `<h2 class="ns-h2">Match rate vs target (7 of 10)</h2>
    <div class="tv-rate"><div class="tv-rate__big ns-num">${a.n ? Math.round(rate * 100) + '%' : '–'}</div>
      <div class="tv-rate__txt">${a.match} of ${a.n} answers match ${a.n ? status(a.n, a.match) : ''}</div></div>
    <div class="tv-bar" role="img" aria-label="Match rate ${a.n ? Math.round(rate * 100) : 0} percent, target ${target} percent">
      <i class="${rate !== null && rate < TARGET ? 'tv-bar--low' : ''}" style="width:${a.n ? Math.round(rate * 100) : 0}%"></i><b style="left:${target}%"></b></div>
    <div class="ns-caption">Target ${target}% (7 of 10). Match: moisture plot card = the same Drier / Same / Wetter the map showed, plot tap "Yes"; crop patch "Less green / More yellow / Drier" or tap "Yes"; crop came up? "Patchy / Not yet"; watered prompt "Yes / I watered / It rained". Everything else is a miss; "Not sure" is not scored.</div>
    ${cautions.map(c => `<div class="ns-notice" role="status">${icon('info', 22)}<span>${esc(c)}</span></div>`).join('')}
    <div class="tv-scroll"><table class="tv-table"><thead><tr><th scope="col">Layer</th><th scope="col" class="n">Answers</th><th scope="col" class="n">Matches</th><th scope="col" class="n">Rate</th><th scope="col">Against 7 of 10</th></tr></thead><tbody>
    ${sm.layers.map(t => `<tr><th scope="row">${esc(layerName(t.layer))}</th><td class="n ns-num">${t.n}</td><td class="n ns-num">${t.match}</td><td class="n ns-num">${Math.round(t.match / t.n * 100)}%</td><td>${status(t.n, t.match)}</td></tr>`).join('') || '<tr><td colspan="5">No scored answers yet.</td></tr>'}
    </tbody></table></div>`;

  // "Not sure" watering days per farm (21 Dec): many = ask the caretaker to fill them in
  const today = new Date().toISOString().slice(0, 10);
  const ns = notSureByFarm(rows.filter(r => !farm || r.farm_id === farm), today, LOG_CFG.not_sure_window_days, LOG_CFG.not_sure_flag_above);
  $('vUnsure').innerHTML = `<h2 class="ns-h2">Watering log: "Not sure" days, last ${LOG_CFG.not_sure_window_days} days</h2>
    <div class="tv-scroll"><table class="tv-table"><thead><tr><th scope="col">Farm</th><th scope="col" class="n">Plot-days logged</th><th scope="col" class="n">Not sure</th><th scope="col" class="n">Share</th><th scope="col">Flag</th></tr></thead><tbody>
    ${ns.map(f => `<tr><th scope="row">${esc(f.farm_id)}</th><td class="n ns-num">${f.days}</td><td class="n ns-num">${f.not_sure}</td><td class="n ns-num">${Math.round(f.share * 100)}%</td><td>${f.flag ? chip('miss', 'Ask the caretaker to fill in', 'x') : chip('ok', 'OK', 'check')}</td></tr>`).join('') || '<tr><td colspan="5">No watering logged in this window.</td></tr>'}
    </tbody></table></div>
    <p class="ns-caption">One row per plot and day (the latest answer wins). Flag above ${Math.round(LOG_CFG.not_sure_flag_above * 100)}% (placeholder).</p>`;

  const shownItems = items.filter(i => !res || i.verdict === res);
  const head = '<tr><th scope="col">Answered</th><th scope="col">Farm</th><th scope="col">Where</th><th scope="col">Type</th><th scope="col">Layer</th><th scope="col">Reading</th><th scope="col">We showed</th><th scope="col">Farmer said</th><th scope="col">Result</th><th scope="col" class="n">Running rate</th><th scope="col">Field check (±1 day)</th></tr>';
  const body = shownItems.slice().reverse().map(i => {
    const r = i.row;
    return `<tr><td class="nw ns-num">${esc(String(r.ts).slice(0, 10))}</td><td>${esc(r.farm_id)}</td><td>${whereText(r)}</td><td>${TYPE[r.action]}</td><td>${esc(layerName(r.layer))}</td>` +
      `<td class="nw ns-num">${esc(r.reading_date)}</td><td>${shown(r)}</td><td><strong>${esc(ANSWER[r.answer] || r.answer)}</strong>${noteText(r)}</td><td>${verdictChip(i.verdict)}</td>` +
      `<td class="n ns-num">${i.running === null ? '–' : Math.round(i.running * 100) + '% (n=' + i.runN + ')'}</td>` +
      `<td>${i.checks.length ? i.checks.map(c => `${esc(checkText(c))} <span class="ns-caption ns-num">${esc(String(c.reading_date || c.ts).slice(0, 10))}</span>`).join('<br>') : '<span class="ns-caption">none</span>'}</td></tr>`;
  }).join('');
  $('vCount').textContent = `${shownItems.length} answer${shownItems.length === 1 ? '' : 's'} shown, newest first (if an answer was changed, only the latest counts)`;
  $('vTbl').innerHTML = `<thead>${head}</thead><tbody>${body || '<tr><td colspan="11">No answers for this filter.</td></tr>'}</tbody>`;
}
