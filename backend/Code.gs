/**
 * Nansei farmer app prototype: Google Apps Script web app (V8 runtime).
 * Spec: prototype/CONTRACT.md section 4.  UNTESTED against real Google services
 * when written; test with the curl commands in SETUP.md.
 *
 * Script Properties (Project Settings -> Script properties):
 *   TEAM_KEY            secret for type=rows (team view)
 *   PHOTO_FOLDER_ID     Drive folder id for photos
 *   PHOTO_LINK_SHARING  "true" = anyone-with-link can view photos (default off)
 *
 * LIMITS TO KNOW
 *  - Quotas: consumer accounts get ~20,000 URL-fetch/trigger-type calls and a
 *    limited number of web-app executions per day; Drive writes and Sheet
 *    appends are also quota-limited. Fine for a pilot of a few farmers, not for scale.
 *  - A single execution may run ~6 minutes; this script finishes in seconds.
 *  - The web-app URL is public (access: Anyone). Anyone who knows it can POST
 *    rows. Only type=rows and the POST actions team_reply / field_check are protected (TEAM_KEY).
 *  - Login (21 Dec): POST {type:'login', phone, password}. The password is kept in
 *    plain text in the Users tab (column `password`) until the proper backend
 *    replaces this script; agreed with Sindhu. 10 wrong passwords lock that number
 *    for 15 minutes (CacheService). A blank password cell = cannot log in.
 *    Log rows are not yet tied to a login (anyone with the URL can still POST rows).
 *  - Settings (21 Dec): GET type=settings (public: thresholds only, nothing personal)
 *    and POST {type:'settings', key, settings} (TEAM_KEY). Stored in the Script
 *    Property APP_SETTINGS; each change is also written to Logs (settings_change).
 *  - type=updates trusts the user_id in the query string (anyone who knows an id
 *    can read that user's rows). Acceptable for a pilot, not for sensitive data.
 */

var LOG_COLUMNS = ['event_id', 'ts', 'user_id', 'farm_id', 'screen', 'action', 'zone',
  'layer', 'reading_date', 'value_shown', 'answer', 'note', 'photo_url', 'app_version', 'reporter'];
var TEAM_ACTIONS = ['team_reply', 'field_check'];   // POST needs the team key
// A changed answer to the same question (same ANSWER_KEY values) overwrites the earlier row (31 Dec).
var ANSWER_ACTIONS = ['crop_check_answer', 'moisture_answer', 'emergence_answer'];
var ANSWER_KEY = ['user_id', 'farm_id', 'action', 'zone', 'layer', 'reading_date', 'note'];
var USER_COLUMNS = ['phone', 'user_id', 'farm_id', 'name', 'role', 'active', 'password'];
var LOGIN_MAX_FAILS = 10;          // wrong passwords before the number is locked
var LOGIN_LOCK_SECONDS = 900;      // 15 minutes
var MAX_NOTE = 2000;               // characters
var MAX_FIELD = 300;               // characters for other fields
var MAX_PHOTO_BYTES = 8 * 1024 * 1024;
var DEDUPE_SCAN_ROWS = 500;
var CACHE_KEY = 'recent_event_ids';
var CACHE_MAX_IDS = 300;

/** Run once from the editor: creates the sheets with headers if missing. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('This script is not attached to a spreadsheet. Open the Sheet, then Extensions > Apps Script, and paste the code there.');
  Logger.log('Spreadsheet: ' + ss.getName() + ' (' + ss.getUrl() + ')');
  ensureSheet_(ss, 'Logs', LOG_COLUMNS);
  ensureSheet_(ss, 'Users', USER_COLUMNS);
  addMissingHeaders_(ss.getSheetByName('Logs'), LOG_COLUMNS);     // 21 Dec: Logs gains `reporter`, Users gains `password`
  addMissingHeaders_(ss.getSheetByName('Users'), USER_COLUMNS);
  // Store every Logs cell as plain text so dates like 2026-12-15 are not converted.
  ss.getSheetByName('Logs').getRange(1, 1, ss.getSheetByName('Logs').getMaxRows(), LOG_COLUMNS.length).setNumberFormat('@');
  // Keep phone numbers and passwords as text so leading digits are not mangled and 1234 stays text.
  var users = ss.getSheetByName('Users');
  users.getRange(1, 1, users.getMaxRows(), 1).setNumberFormat('@');
  users.getRange(1, 7, users.getMaxRows(), 1).setNumberFormat('@');
  Logger.log('Setup done. Add pilot users and their passwords in the Users tab.');
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Writes any header in `headers` that is missing from row 1, in its column position. Existing data is untouched.
 *  Adds columns first if the tab has been trimmed to fewer columns than needed. Logs what it found and did. */
function addMissingHeaders_(sh, headers) {
  if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  var have = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (h, i) {
    var cur = String(have[i] == null ? '' : have[i]).trim();
    var col = String.fromCharCode(65 + i);
    if (cur === '') { sh.getRange(1, i + 1).setValue(h).setFontWeight('bold'); Logger.log(sh.getName() + ' ' + col + '1: added "' + h + '"'); }
    else if (cur !== h) Logger.log(sh.getName() + ' ' + col + '1: has "' + cur + '", expected "' + h + '" (left as is, please check)');
  });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function prop_(name) {
  return PropertiesService.getScriptProperties().getProperty(name) || '';
}

function last10_(s) {
  var d = String(s == null ? '' : s).replace(/\D/g, '');
  return d.slice(-10);
}

/** Clean one value: string, trimmed to max length. Strips leading = + - @ to avoid sheet formula injection. */
function clean_(v, max) {
  var s = (v == null) ? '' : String(v);
  if (s.length > max) s = s.slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function validateRow_(row) {
  if (!row || typeof row !== 'object') return 'row missing';
  if (!row.event_id || String(row.event_id).length > 100) return 'event_id missing or too long';
  if (!row.user_id) return 'user_id missing';
  if (!row.action) return 'action missing';
  if (!row.ts || isNaN(new Date(row.ts).getTime())) return 'ts missing or invalid';
  return '';
}

function rowToArray_(row, photoUrl) {
  var vals = LOG_COLUMNS.map(function (c) {
    var max = (c === 'note') ? MAX_NOTE : MAX_FIELD;
    return clean_(row[c], max);
  });
  if (photoUrl != null) vals[LOG_COLUMNS.indexOf('photo_url')] = photoUrl;
  return vals;
}

// ---------- de-duplication ----------
function cachedIds_() {
  try {
    var raw = CacheService.getScriptCache().get(CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) { return []; }
}

function rememberId_(id) {
  try {
    var ids = cachedIds_();
    ids.push(id);
    if (ids.length > CACHE_MAX_IDS) ids = ids.slice(-CACHE_MAX_IDS);
    CacheService.getScriptCache().put(CACHE_KEY, JSON.stringify(ids), 21600);
  } catch (err) { /* cache is best effort */ }
}

/** Called inside the lock. */
function isDuplicate_(sheet, id) {
  if (cachedIds_().indexOf(id) !== -1) return true;
  var last = sheet.getLastRow();
  if (last < 2) return false;
  var n = Math.min(DEDUPE_SCAN_ROWS, last - 1);
  var ids = sheet.getRange(last - n + 1, 1, n, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return true;
  return false;
}

// ---------- changed answers ----------
function cellText_(v, col) {
  if (v instanceof Date) {     // cells that Sheets turned into dates before the tab was set to plain text
    return col === 'ts' ? v.toISOString()
      : Utilities.formatDate(v, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  }
  return (v == null) ? '' : String(v);
}

/** Called inside the lock. The latest row answering the same question: {rowNumber, ts}, or null.
 *  note is part of the match, so older kinds of question (one square, a plot tap) are never overwritten. */
function findAnswerRow_(sheet, row) {
  if (ANSWER_ACTIONS.indexOf(String(row.action)) === -1 || !row.reading_date) return null;
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var want = rowToArray_(row, null), tsCol = LOG_COLUMNS.indexOf('ts'), found = null;
  var vals = sheet.getRange(2, 1, last - 1, LOG_COLUMNS.length).getValues();
  vals.forEach(function (v, i) {
    var same = ANSWER_KEY.every(function (c) {
      var k = LOG_COLUMNS.indexOf(c);
      return cellText_(v[k], c) === want[k];
    });
    if (!same) return;
    var ts = new Date(cellText_(v[tsCol], 'ts')).getTime() || 0;
    if (!found || ts >= found.ts) found = { rowNumber: i + 2, ts: ts };
  });
  return found;
}

// ---------- POST ----------
function doPost(e) {
  try {
    var body;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '');
    } catch (err) {
      return json_({ ok: false, error: 'bad json' });
    }
    if (body && body.type === 'login') return json_(login_(body));
    if (body && body.type === 'settings') return json_(saveSettings_(body));
    if (!body || (body.type !== 'log' && body.type !== 'photo')) {
      return json_({ ok: false, error: 'unknown type' });
    }
    var row = body.row;
    var bad = validateRow_(row);
    if (bad) return json_({ ok: false, error: bad });
    // Team-only actions must carry the team key (top-level "key", not stored in the row).
    if (TEAM_ACTIONS.indexOf(String(row.action)) !== -1) {
      var tk = prop_('TEAM_KEY');
      if (!tk || body.key !== tk) return json_({ ok: false, error: 'forbidden' });
    }
    row.event_id = String(row.event_id);

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Logs');
    if (!sheet) return json_({ ok: false, error: 'Logs sheet missing: run setup()' });

    var photoUrl = null;
    if (body.type === 'photo') {
      // Quick duplicate check before doing the expensive Drive write.
      var existing = findExistingPhotoUrl_(sheet, row.event_id);
      if (existing !== null) return json_({ ok: true, duplicate: true, photo_url: existing });
      var res = savePhoto_(row, body);
      if (res.error) return json_({ ok: false, error: res.error });
      photoUrl = res.url;
    }

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (isDuplicate_(sheet, row.event_id)) {
        return json_({ ok: true, duplicate: true, photo_url: photoUrl || String(row.photo_url || '') });
      }
      var prev = body.type === 'log' ? findAnswerRow_(sheet, row) : null;
      if (!prev) {
        sheet.appendRow(rowToArray_(row, photoUrl));
      } else if (new Date(row.ts).getTime() >= prev.ts) {      // an older answer arriving late never undoes a newer one
        sheet.getRange(prev.rowNumber, 1, 1, LOG_COLUMNS.length).setNumberFormat('@').setValues([rowToArray_(row, photoUrl)]);
      }
      rememberId_(row.event_id);
    } finally {
      lock.releaseLock();
    }
    return json_({ ok: true, photo_url: photoUrl || '' });
  } catch (err) {
    return json_({ ok: false, error: 'server error: ' + err });
  }
}

/** Returns the stored photo_url if this event_id is already in recent rows, else null. */
function findExistingPhotoUrl_(sheet, id) {
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var n = Math.min(DEDUPE_SCAN_ROWS, last - 1);
  var vals = sheet.getRange(last - n + 1, 1, n, LOG_COLUMNS.length).getValues();
  var pi = LOG_COLUMNS.indexOf('photo_url');
  for (var i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][0]) === id) return String(vals[i][pi] || '');
  }
  return null;
}

function savePhoto_(row, body) {
  var folderId = prop_('PHOTO_FOLDER_ID');
  if (!folderId) return { error: 'PHOTO_FOLDER_ID not set' };
  var b64 = body.base64;
  if (!b64 || typeof b64 !== 'string') return { error: 'base64 missing' };
  if (b64.length * 0.75 > MAX_PHOTO_BYTES) return { error: 'photo too large (max 8 MB)' };
  var mime = String(body.mime || 'image/jpeg');
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(mime)) return { error: 'unsupported mime' };
  var bytes;
  try { bytes = Utilities.base64Decode(b64); } catch (err) { return { error: 'bad base64' }; }
  if (bytes.length > MAX_PHOTO_BYTES) return { error: 'photo too large (max 8 MB)' };

  var safeName = String(body.filename || 'photo.jpg').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60);
  var ts = String(row.ts).replace(/[^0-9TZ]/g, '');
  var name = [row.farm_id || 'nofarm', row.user_id, ts, safeName]
    .map(function (p) { return String(p).replace(/[^A-Za-z0-9._-]/g, '_'); }).join('_');
  var folder = DriveApp.getFolderById(folderId);
  var file = folder.createFile(Utilities.newBlob(bytes, mime, name));
  if (prop_('PHOTO_LINK_SHARING') === 'true') {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }
  return { url: file.getUrl() };
}

// ---------- GET ----------
function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    if (p.type === 'rows') return json_(rows_(p));
    if (p.type === 'settings') return json_(readSettings_());
    if (p.type === 'updates') return json_(updates_(p));
    return json_({ ok: false, error: 'unknown type' });
  } catch (err) {
    return json_({ ok: false, error: 'server error: ' + err });
  }
}

/** POST body {phone, password}. Returns {ok, user_id, farm_id, name} or {ok:false, error:'wrong'|'locked'}. */
function login_(p) {
  var phone = last10_(p.phone);
  if (phone.length !== 10 || !p.password) return { ok: false, error: 'wrong' };
  var cache = CacheService.getScriptCache(), key = 'fail_' + phone;
  var fails = Number(cache.get(key) || 0);
  if (fails >= LOGIN_MAX_FAILS) return { ok: false, error: 'locked' };
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
  var vals = (!sh || sh.getLastRow() < 2) ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, USER_COLUMNS.length).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (last10_(vals[i][0]) !== phone) continue;
    var active = String(vals[i][5]).toLowerCase();
    var pw = String(vals[i][6] == null ? '' : vals[i][6]);
    if (active === 'false' || active === 'no' || active === '0' || active === 'n') break;
    if (pw !== '' && pw === String(p.password)) {
      cache.remove(key);
      return { ok: true, user_id: String(vals[i][1]), farm_id: String(vals[i][2]), name: String(vals[i][3]) };
    }
    break;
  }
  cache.put(key, String(fails + 1), LOGIN_LOCK_SECONDS);   // unknown number, inactive or wrong password: same answer
  return { ok: false, error: fails + 1 >= LOGIN_MAX_FAILS ? 'locked' : 'wrong' };
}

// ---------- live thresholds (team view Settings tab) ----------
function readSettings_() {
  var raw = PropertiesService.getScriptProperties().getProperty('APP_SETTINGS');
  var o = {};
  try { o = raw ? JSON.parse(raw) : {}; } catch (err) { o = {}; }
  return { ok: true, settings: o.settings || {}, updated: o.updated || '' };
}

/** Flat object of numbers with short dotted keys; the app clamps each value to its own range. */
function saveSettings_(body) {
  var tk = prop_('TEAM_KEY');
  if (!tk || body.key !== tk) return { ok: false, error: 'forbidden' };
  var s = body.settings, clean = {};
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, error: 'settings missing' };
  var keys = Object.keys(s);
  if (keys.length > 50) return { ok: false, error: 'too many settings' };
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i], v = Number(s[k]);
    if (!/^[a-z_]{1,20}\.[a-z_]{1,40}$/.test(k) || !isFinite(v)) return { ok: false, error: 'bad setting ' + k };
    clean[k] = v;
  }
  var before = readSettings_().settings, updated = new Date().toISOString();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    PropertiesService.getScriptProperties().setProperty('APP_SETTINGS', JSON.stringify({ settings: clean, updated: updated }));
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Logs');
    if (sheet) sheet.appendRow(rowToArray_({ event_id: Utilities.getUuid(), ts: updated, user_id: 'team', screen: 'team',
      action: 'settings_change', note: JSON.stringify({ before: before, after: clean }) }));
  } finally { lock.releaseLock(); }
  return { ok: true, settings: clean, updated: updated };
}

function allRows_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Logs');
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, LOG_COLUMNS.length).getValues();
  return vals.map(function (r) {
    var o = {};
    LOG_COLUMNS.forEach(function (c, i) {
      var v = r[i];
      if (v instanceof Date) v = v.toISOString();
      o[c] = (v == null) ? '' : String(v);
    });
    return o;
  });
}

function rows_(p) {
  var key = prop_('TEAM_KEY');
  if (!key || p.key !== key) return { ok: false, error: 'forbidden' };
  var rows = allRows_();
  if (p.farm_id) rows = rows.filter(function (r) { return r.farm_id === p.farm_id; });
  return { ok: true, rows: rows };
}

function updates_(p) {
  if (!p.user_id) return { ok: false, error: 'user_id missing' };
  // Own rows, plus team_reply rows addressed to them (team_reply rows carry the
  // farmer's user_id). Team-only field_check rows are not returned to farmers.
  var rows = allRows_().filter(function (r) {
    return r.user_id === p.user_id && r.action !== 'field_check' &&
      (!p.farm_id || r.farm_id === p.farm_id);
  });
  rows.sort(function (a, b) { return a.ts < b.ts ? 1 : (a.ts > b.ts ? -1 : 0); });
  return { ok: true, rows: rows.slice(0, 100) };
}
