// Team view, Actions tab: field check, team reply, CSV export.
import { postTeamAction, isDemo, toCSV } from './api.js';
import { X, zoneName } from './explore.js';
import { esc, icon, toast } from './ui.js';

const $ = id => document.getElementById(id);
let ctx = { getRows: () => [], getKey: () => '', onChange: () => {} };

export function initActions(c, farms) {
  ctx = c;
  $('fcFarm').innerHTML = farms.map(f => `<option value="${esc(f.farm_id)}">${esc(f.name)}</option>`).join('');
  $('fcDate').value = new Date().toISOString().slice(0, 10);
  $('fcFarm').onchange = fillZones;
  $('fcForm').onsubmit = submitCheck; $('rpForm').onsubmit = submitReply; $('exportBtn').onclick = exportCsv;
}
function fillZones() {
  const zones = (X.farm && X.farm.info.farm_id === $('fcFarm').value ? X.farm.zoneStats.zones : []) || [];
  $('fcZone').innerHTML = zones.map(z => `<option value="${esc(z.zone_id)}">${esc(z.zone_name)} (${esc(z.zone_id)})</option>`).join('') || '<option value="">no zones</option>';
}
export function render() {
  fillZones();
  const rows = ctx.getRows(), users = {};
  rows.forEach(r => { if (r.user_id && !/^(team|u_team)/.test(r.user_id)) users[r.user_id] = users[r.user_id] || r.farm_id; });
  const cur = $('rpUser').value;
  $('rpUser').innerHTML = Object.keys(users).sort().map(u => `<option value="${esc(u)}">${esc(u)} (${esc(users[u])})</option>`).join('') || '<option value="">no farmers seen yet</option>';
  if (users[cur]) $('rpUser').value = cur;
  $('exportInfo').textContent = `${rows.length} rows loaded, ${rows.filter(r => r.demo).length} of them sample (demo) rows. Columns: event_id, ts, user_id, farm_id, screen, action, zone, layer, reading_date, value_shown, answer, note, photo_url, app_version, demo.`;
}
function msg(id, text, ok) {
  const m = $(id);
  m.innerHTML = text ? `<div class="ns-notice${ok ? ' tv-notice--ok' : ' ns-notice--error'}" role="${ok ? 'status' : 'alert'}">${icon(ok ? 'check' : 'info', 22)}<span>${esc(text)}</span></div>` : '';
}
async function submitCheck(e) {
  e.preventDefault();
  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    const row = await postTeamAction({
      farm_id: $('fcFarm').value, action: 'field_check', zone: $('fcZone').value, layer: 'SOIL_MOISTURE', reading_date: $('fcDate').value,
      note: JSON.stringify({ method: $('fcMethod').value, reading: $('fcReading').value.trim(), checked_by: $('fcBy').value.trim() })
    }, ctx.getKey());
    ctx.getRows().push(row);
    msg('fcMsg', `Saved: ${zoneName(row.farm_id, row.zone) || row.zone} on ${row.reading_date}.${isDemo() ? ' Demo mode: stored in this browser only.' : ''}`, true);
    toast('Field check saved');
    $('fcReading').value = ''; ctx.onChange();
  } catch (err) { msg('fcMsg', err.message, false); } finally { if (btn) btn.disabled = false; }
}
async function submitReply(e) {
  e.preventDefault();
  const u = $('rpUser').value;
  if (!u) { msg('rpMsg', 'Pick a farmer first.', false); return; }
  const farm = ctx.getRows().find(r => r.user_id === u);
  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    const row = await postTeamAction({ user_id: u, farm_id: (farm && farm.farm_id) || X.farmId, action: 'team_reply', note: $('rpText').value.trim() }, ctx.getKey());
    ctx.getRows().push(row);
    msg('rpMsg', `Reply saved for ${u}.${isDemo() ? ' Demo mode: stored in this browser only.' : ''}`, true);
    toast('Reply saved');
    $('rpText').value = ''; ctx.onChange();
  } catch (err) { msg('rpMsg', err.message, false); } finally { if (btn) btn.disabled = false; }
}
function exportCsv() {
  const blob = new Blob([toCSV(ctx.getRows())], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'), d = new Date().toISOString().slice(0, 10);
  a.href = URL.createObjectURL(blob); a.download = `nansei_logs_${d}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
