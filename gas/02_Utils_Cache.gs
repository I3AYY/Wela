/**
 * Wela (เวร + ลา = เวลา) — 02_Utils_Cache.gs
 * LockService wrapper, Chunked CacheService (85KB chunks + epoch invalidation),
 * Batch Google Sheets read/write helpers, Thai/BE date normalization,
 * Result<T> envelope, DTO mappers, and sensitive-field masking logger.
 */

/* =========================================================================
 * Result<T> Envelope & Error Helpers
 * ========================================================================= */

function createError_(code, message, details) {
  var err = new Error(message || 'เกิดข้อผิดพลาดในระบบ');
  err.welaCode = code || 'INTERNAL_ERROR';
  err.welaDetails = typeof details !== 'undefined' ? details : null;
  return err;
}

function okRes_(data, metaExtra) {
  var meta = {
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    serverTime: nowIso_()
  };
  if (metaExtra && typeof metaExtra === 'object') {
    for (var k in metaExtra) {
      if (Object.prototype.hasOwnProperty.call(metaExtra, k)) {
        meta[k] = metaExtra[k];
      }
    }
  }
  return {
    ok: true,
    data: typeof data === 'undefined' ? null : data,
    error: null,
    code: 'OK',
    meta: meta
  };
}

function errRes_(code, message, details) {
  return {
    ok: false,
    data: null,
    error: message || 'เกิดข้อผิดพลาดที่ไม่คาดคิด กรุณาลองใหม่อีกครั้ง',
    code: code || 'INTERNAL_ERROR',
    details: typeof details !== 'undefined' ? details : null,
    meta: {
      appVersion: APP_VERSION,
      schemaVersion: SCHEMA_VERSION,
      serverTime: nowIso_()
    }
  };
}

/* =========================================================================
 * Concurrency Lock (ScriptLock)
 * ========================================================================= */

/**
 * Executes fn() exclusively under LockService.getScriptLock().
 * Always releases the lock in finally. Never wrap slow UrlFetchApp/MailApp calls inside fn().
 */
function withScriptLock_(fn, timeoutMs) {
  var lock = LockService.getScriptLock();
  var waitMs = timeoutMs || 15000;
  if (!lock.tryLock(waitMs)) {
    throw createError_(
      'LOCK_TIMEOUT',
      'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้งในอีกสักครู่'
    );
  }
  try {
    return fn();
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {
      // Ignore release failure if lock already expired
    }
  }
}

/* =========================================================================
 * Masking Logger
 * ========================================================================= */

var SENSITIVE_LOG_KEYS = {
  password: true,
  newpassword: true,
  oldpassword: true,
  currentpassword: true,
  temporarypassword: true,
  passwordhash: true,
  passwordsalt: true,
  token: true,
  otp: true,
  setupcode: true,
  telegrambottoken: true,
  dataurl: true,
  avatardataurl: true,
  avatardata: true
};

function maskSensitive_(value, depth) {
  var d = depth || 0;
  if (d > 4 || value === null || typeof value === 'undefined') return value;
  if (typeof value === 'string') {
    return value.length > 200 ? value.slice(0, 60) + '...[len=' + value.length + ']' : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    var arr = [];
    var cap = Math.min(value.length, 10);
    for (var i = 0; i < cap; i++) {
      arr.push(maskSensitive_(value[i], d + 1));
    }
    if (value.length > cap) arr.push('...+' + (value.length - cap) + ' more');
    return arr;
  }
  var out = {};
  for (var k in value) {
    if (!Object.prototype.hasOwnProperty.call(value, k)) continue;
    if (SENSITIVE_LOG_KEYS[String(k).toLowerCase()]) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = maskSensitive_(value[k], d + 1);
    }
  }
  return out;
}

function logRpc_(stage, action, info) {
  try {
    var safeInfo = info ? JSON.stringify(maskSensitive_(info, 0)) : '';
    Logger.log('[WELA ' + stage + '] action=' + String(action || '') + (safeInfo ? ' ' + safeInfo : ''));
  } catch (e) {
    // Non-fatal logging failure
  }
}

/* =========================================================================
 * Chunked CacheService (85,000 chars per chunk, putAll/getAll, Epoch)
 * ========================================================================= */

function getCalEpoch_() {
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache.get(PROP_KEYS.CAL_EPOCH);
    if (cached) return String(cached);
    var prop = getScriptProp_(PROP_KEYS.CAL_EPOCH, '1');
    cache.put(PROP_KEYS.CAL_EPOCH, String(prop), 21600);
    return String(prop);
  } catch (e) {
    return getScriptProp_(PROP_KEYS.CAL_EPOCH, '1');
  }
}

function bumpCalEpoch_() {
  var current = parseInt(getScriptProp_(PROP_KEYS.CAL_EPOCH, '1'), 10);
  var next = String((isNaN(current) ? 1 : current) + 1);
  setScriptProp_(PROP_KEYS.CAL_EPOCH, next);
  try {
    CacheService.getScriptCache().put(PROP_KEYS.CAL_EPOCH, next, 21600);
  } catch (e) {
    // Non-fatal
  }
  return next;
}

function cacheKey_(scope, parts) {
  var suffix = Array.isArray(parts) ? parts.join('_') : String(parts || '');
  return 'wela_' + CACHE_KEY_VERSION + '_' + scope + (suffix ? '_' + suffix : '');
}

function cachePutChunked_(keyPrefix, obj, ttlSeconds) {
  try {
    var json = JSON.stringify(obj);
    var ttl = Math.min(Math.max(Number(ttlSeconds || 300), 10), 21600);
    var chunkSize = CACHE_CHUNK_SIZE || 85000;
    var count = Math.max(1, Math.ceil(json.length / chunkSize));
    var map = {};
    map[keyPrefix + '_n'] = String(count);
    for (var i = 0; i < count; i++) {
      map[keyPrefix + '_' + i] = json.slice(i * chunkSize, (i + 1) * chunkSize);
    }
    CacheService.getScriptCache().putAll(map, ttl);
    return true;
  } catch (e) {
    return false;
  }
}

function cacheGetChunked_(keyPrefix) {
  try {
    var cache = CacheService.getScriptCache();
    var countStr = cache.get(keyPrefix + '_n');
    if (!countStr) return null;
    var count = parseInt(countStr, 10);
    if (isNaN(count) || count <= 0 || count > 50) return null;

    var keys = [];
    for (var i = 0; i < count; i++) {
      keys.push(keyPrefix + '_' + i);
    }
    var fetched = cache.getAll(keys);
    var parts = [];
    for (var j = 0; j < count; j++) {
      var chunk = fetched[keys[j]];
      if (typeof chunk !== 'string') return null;
      parts.push(chunk);
    }
    return JSON.parse(parts.join(''));
  } catch (e) {
    return null;
  }
}

function cacheRemoveChunked_(keyPrefix) {
  try {
    var cache = CacheService.getScriptCache();
    var countStr = cache.get(keyPrefix + '_n');
    var keys = [keyPrefix + '_n'];
    var count = parseInt(countStr || '0', 10);
    if (!isNaN(count) && count > 0 && count <= 50) {
      for (var i = 0; i < count; i++) {
        keys.push(keyPrefix + '_' + i);
      }
    } else {
      keys.push(keyPrefix + '_0');
    }
    cache.removeAll(keys);
  } catch (e) {
    // Non-fatal
  }
}

function invalidateUserCache_(userId) {
  if (userId) {
    cacheRemoveChunked_(cacheKey_('user', [userId]));
  }
  cacheRemoveChunked_(cacheKey_('users_all', []));
}

function invalidateCoreCaches_() {
  cacheRemoveChunked_(cacheKey_('settings', []));
  cacheRemoveChunked_(cacheKey_('depts', []));
  cacheRemoveChunked_(cacheKey_('cats', []));
  cacheRemoveChunked_(cacheKey_('users_all', []));
  cacheRemoveChunked_(cacheKey_('avatars_all', []));
}

/* =========================================================================
 * Type, ID, and Date / Buddhist Era Helpers
 * ========================================================================= */

function nowIso_() {
  return new Date().toISOString();
}

function todayBangkokIso_() {
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    return Utilities.formatDate(new Date(), WELA_TIMEZONE, 'yyyy-MM-dd');
  }
  var now = new Date(Date.now() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function randomHex_(byteCount) {
  var len = byteCount || 16;
  var out = '';
  while (out.length < len * 2) {
    var seed = Utilities.getUuid() + ':' + Date.now() + ':' + Math.random() + ':' + out.length;
    var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed);
    for (var i = 0; i < digest.length && out.length < len * 2; i++) {
      var v = digest[i] < 0 ? digest[i] + 256 : digest[i];
      out += (v < 16 ? '0' : '') + v.toString(16);
    }
  }
  return out.slice(0, len * 2);
}

function generateId_(prefix) {
  return String(prefix || 'id') + '_' + Date.now().toString(36) + '_' + randomHex_(4);
}

function toBool_(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v === null || typeof v === 'undefined') return false;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

function toInt_(v, fallback) {
  var n = parseInt(v, 10);
  return isNaN(n) ? (typeof fallback === 'number' ? fallback : 0) : n;
}

function toFloat_(v, fallback) {
  var n = parseFloat(v);
  return isNaN(n) ? (typeof fallback === 'number' ? fallback : 0) : n;
}

function pad2_(n) {
  return n < 10 ? '0' + n : String(n);
}

/**
 * Normalizes native Date objects, ISO strings (YYYY-MM-DD), and Thai d/M/yyyy
 * (including Buddhist Era years >= 2400 -> year - 543) to strict 'YYYY-MM-DD'.
 */
function normalizeDateIso_(val) {
  if (val === null || typeof val === 'undefined' || val === '') return '';

  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    var y;
    var m;
    var d;
    if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
      var formatted = Utilities.formatDate(val, WELA_TIMEZONE, 'yyyy-MM-dd');
      var parts = formatted.split('-');
      y = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      d = parseInt(parts[2], 10);
    } else {
      y = val.getUTCFullYear();
      m = val.getUTCMonth() + 1;
      d = val.getUTCDate();
    }
    if (y >= 2400) y -= 543;
    return y + '-' + pad2_(m) + '-' + pad2_(d);
  }

  var str = String(val).trim();
  if (!str) return '';

  // ISO yyyy-mm-dd (optionally with T...)
  var isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(str);
  if (isoMatch) {
    var iy = parseInt(isoMatch[1], 10);
    var im = parseInt(isoMatch[2], 10);
    var id = parseInt(isoMatch[3], 10);
    if (iy >= 2400) iy -= 543;
    if (im >= 1 && im <= 12 && id >= 1 && id <= 31) {
      return iy + '-' + pad2_(im) + '-' + pad2_(id);
    }
    return '';
  }

  // Thai d/M/yyyy or d-M-yyyy
  var thMatch = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(str);
  if (thMatch) {
    var td = parseInt(thMatch[1], 10);
    var tm = parseInt(thMatch[2], 10);
    var ty = parseInt(thMatch[3], 10);
    if (ty >= 2400) ty -= 543;
    if (tm >= 1 && tm <= 12 && td >= 1 && td <= 31) {
      return ty + '-' + pad2_(tm) + '-' + pad2_(td);
    }
  }

  return '';
}

function formatThaiDateLabel_(isoDate) {
  var norm = normalizeDateIso_(isoDate);
  if (!norm) return String(isoDate || '');
  var parts = norm.split('-');
  var y = parseInt(parts[0], 10) + 543;
  var m = parseInt(parts[1], 10);
  var d = parseInt(parts[2], 10);
  var months = [
    '', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];
  return d + ' ' + (months[m] || m) + ' ' + y;
}

/* =========================================================================
 * Batch Google Sheets Read / Write Helpers
 * ========================================================================= */

var DATE_ONLY_COLUMNS = {
  Date: true,
  SpecificDate: true,
  RefDate: true
};

var syncedHeadersThisExec_ = {};

/**
 * Checks Row 1 of `sheet` once per execution and appends any missing columns
 * from `SHEET_HEADERS[sheetName]` at the right end (bold #E6F4F1 header + '@' text format).
 * Ensures existing v1.0.0 Google Sheets self-migrate safely without data loss.
 */
function ensureSheetHeadersSynced_(sheet, sheetName) {
  if (!sheet || !sheetName) return;
  if (syncedHeadersThisExec_[sheetName]) return;

  var expectedHeaders = SHEET_HEADERS[sheetName];
  if (!expectedHeaders || !expectedHeaders.length) {
    syncedHeadersThisExec_[sheetName] = true;
    return;
  }

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var firstRow = (lastRow >= 1 && lastCol >= 1)
    ? sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    : [];

  var nextCol = firstRow.length;
  while (nextCol > 0 && String(firstRow[nextCol - 1] || '').trim() === '') {
    nextCol--;
  }

  if (nextCol === 0) {
    var headerRange = sheet.getRange(1, 1, 1, expectedHeaders.length);
    headerRange.setValues([expectedHeaders]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#E6F4F1');
    headerRange.setFontColor('#183A37');
    if (sheet.getFrozenRows() < 1) {
      sheet.setFrozenRows(1);
    }
    formatTextCellsForRange_(sheet, sheetName, 2, Math.max(sheet.getMaxRows() - 1, 1));
    syncedHeadersThisExec_[sheetName] = true;
    return;
  }

  var existingMap = {};
  for (var i = 0; i < nextCol; i++) {
    var hName = String(firstRow[i] || '').trim();
    if (hName) existingMap[hName] = true;
  }

  var textCols = SHEET_TEXT_COLUMNS[sheetName] || [];
  var textColSet = {};
  for (var t = 0; t < textCols.length; t++) {
    textColSet[textCols[t]] = true;
  }

  var maxRows = Math.max(sheet.getMaxRows(), 2);
  for (var k = 0; k < expectedHeaders.length; k++) {
    var colName = expectedHeaders[k];
    if (!existingMap[colName]) {
      nextCol++;
      var cell = sheet.getRange(1, nextCol);
      cell.setValue(colName);
      cell.setFontWeight('bold');
      cell.setBackground('#E6F4F1');
      cell.setFontColor('#183A37');
      if (textColSet[colName] && maxRows >= 2) {
        sheet.getRange(2, nextCol, maxRows - 1, 1).setNumberFormat('@');
      }
    }
  }

  syncedHeadersThisExec_[sheetName] = true;
}

function getSheetOrThrow_(sheetName) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw createError_(
      'SHEET_MISSING',
      'ไม่พบแท็บฐานข้อมูล "' + sheetName + '" กรุณารัน setupWelaDatabase() อีกครั้ง'
    );
  }
  return sheet;
}

/**
 * Reads an entire sheet in ONE getDataRange().getValues() call.
 * Returns array of objects keyed by SHEET_HEADERS[sheetName], plus _rowIndex (1-based).
 */
function readSheetRows_(sheetName) {
  var sheet = getSheetOrThrow_(sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return [];

  var raw = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var sheetHeaders = raw[0].map(function(h) { return String(h || '').trim(); });
  var schemaHeaders = SHEET_HEADERS[sheetName] || sheetHeaders;

  var colMap = {};
  for (var c = 0; c < sheetHeaders.length; c++) {
    if (sheetHeaders[c]) colMap[sheetHeaders[c]] = c;
  }

  var rows = [];
  for (var r = 1; r < raw.length; r++) {
    var rowArr = raw[r];
    var isBlank = true;
    for (var b = 0; b < rowArr.length; b++) {
      if (rowArr[b] !== '' && rowArr[b] !== null && typeof rowArr[b] !== 'undefined') {
        isBlank = false;
        break;
      }
    }
    if (isBlank) continue;

    var obj = { _rowIndex: r + 1 };
    for (var h = 0; h < schemaHeaders.length; h++) {
      var key = schemaHeaders[h];
      var idx = colMap[key];
      var val = typeof idx === 'number' ? rowArr[idx] : '';
      if (DATE_ONLY_COLUMNS[key]) {
        obj[key] = normalizeDateIso_(val);
      } else if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
        obj[key] = val.toISOString();
      } else {
        obj[key] = val;
      }
    }
    rows.push(obj);
  }
  return rows;
}

function rowObjToArray_(sheetName, rowObj) {
  var headers = SHEET_HEADERS[sheetName];
  var out = [];
  for (var i = 0; i < headers.length; i++) {
    var key = headers[i];
    var v = rowObj[key];
    if (typeof v === 'undefined' || v === null) {
      out.push('');
    } else if (DATE_ONLY_COLUMNS[key]) {
      out.push(normalizeDateIso_(v));
    } else {
      out.push(v);
    }
  }
  return out;
}

function formatTextCellsForRange_(sheet, sheetName, startRow, numRows) {
  var headers = SHEET_HEADERS[sheetName] || [];
  var textCols = SHEET_TEXT_COLUMNS[sheetName] || [];
  for (var i = 0; i < textCols.length; i++) {
    var idx = headers.indexOf(textCols[i]);
    if (idx !== -1) {
      sheet.getRange(startRow, idx + 1, numRows, 1).setNumberFormat('@');
    }
  }
}

function appendSheetRow_(sheetName, rowObj) {
  return appendSheetRows_(sheetName, [rowObj])[0];
}

function appendSheetRows_(sheetName, rowObjs) {
  if (!rowObjs || !rowObjs.length) return [];
  var sheet = getSheetOrThrow_(sheetName);
  ensureSheetHeadersSynced_(sheet, sheetName);
  var headers = SHEET_HEADERS[sheetName];
  var startRow = Math.max(sheet.getLastRow() + 1, 2);
  var values = [];
  var assigned = [];

  for (var i = 0; i < rowObjs.length; i++) {
    values.push(rowObjToArray_(sheetName, rowObjs[i]));
    rowObjs[i]._rowIndex = startRow + i;
    assigned.push(rowObjs[i]);
  }

  formatTextCellsForRange_(sheet, sheetName, startRow, values.length);
  sheet.getRange(startRow, 1, values.length, headers.length).setValues(values);
  return assigned;
}

function updateSheetRow_(sheetName, rowIndex, rowObj) {
  var sheet = getSheetOrThrow_(sheetName);
  ensureSheetHeadersSynced_(sheet, sheetName);
  var headers = SHEET_HEADERS[sheetName];
  var values = [rowObjToArray_(sheetName, rowObj)];
  formatTextCellsForRange_(sheet, sheetName, rowIndex, 1);
  sheet.getRange(rowIndex, 1, 1, headers.length).setValues(values);
}

/**
 * Updates multiple rows by their 1-based _rowIndex.
 * Writes contiguous runs in single setValues() calls to minimize Sheet API round-trips.
 */
function updateSheetRowsByIndex_(sheetName, rowObjs) {
  if (!rowObjs || !rowObjs.length) return;
  var sheet = getSheetOrThrow_(sheetName);
  ensureSheetHeadersSynced_(sheet, sheetName);
  var headers = SHEET_HEADERS[sheetName];

  var sorted = rowObjs.slice().sort(function(a, b) {
    return a._rowIndex - b._rowIndex;
  });

  var runStart = sorted[0]._rowIndex;
  var runValues = [rowObjToArray_(sheetName, sorted[0])];

  for (var i = 1; i < sorted.length; i++) {
    var cur = sorted[i];
    if (cur._rowIndex === runStart + runValues.length) {
      runValues.push(rowObjToArray_(sheetName, cur));
    } else {
      formatTextCellsForRange_(sheet, sheetName, runStart, runValues.length);
      sheet.getRange(runStart, 1, runValues.length, headers.length).setValues(runValues);
      runStart = cur._rowIndex;
      runValues = [rowObjToArray_(sheetName, cur)];
    }
  }
  formatTextCellsForRange_(sheet, sheetName, runStart, runValues.length);
  sheet.getRange(runStart, 1, runValues.length, headers.length).setValues(runValues);
}

/**
 * Replaces all data rows of a table (keeps row 1 headers intact).
 * Only call inside withScriptLock_(). Clears leftover trailing rows cleanly.
 */
function replaceSheetRows_(sheetName, rowObjs) {
  var sheet = getSheetOrThrow_(sheetName);
  ensureSheetHeadersSynced_(sheet, sheetName);
  var headers = SHEET_HEADERS[sheetName];
  var oldLastRow = sheet.getLastRow();
  var newCount = rowObjs ? rowObjs.length : 0;

  if (newCount > 0) {
    var values = [];
    for (var i = 0; i < newCount; i++) {
      values.push(rowObjToArray_(sheetName, rowObjs[i]));
    }
    formatTextCellsForRange_(sheet, sheetName, 2, newCount);
    sheet.getRange(2, 1, newCount, headers.length).setValues(values);
  }

  var newLastRow = 1 + newCount;
  if (oldLastRow > newLastRow) {
    sheet.getRange(newLastRow + 1, 1, oldLastRow - newLastRow, Math.max(sheet.getLastColumn(), headers.length)).clearContent();
  }
}

/* =========================================================================
 * Cached Read Helpers for Reference Tables
 * ========================================================================= */

function getSettingsMap_(bypassCache) {
  var ck = cacheKey_('settings', []);
  if (!bypassCache) {
    var cached = cacheGetChunked_(ck);
    if (cached) return cached;
  }
  var rows = readSheetRows_(SHEET_NAMES.SETTINGS);
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    map[String(rows[i].Key)] = String(rows[i].Value === null || typeof rows[i].Value === 'undefined' ? '' : rows[i].Value);
  }
  cachePutChunked_(ck, map, 3600);
  return map;
}

function setSettingValue_(key, value, actorName) {
  var rows = readSheetRows_(SHEET_NAMES.SETTINGS);
  var now = nowIso_();
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].Key) === String(key)) {
      found = rows[i];
      break;
    }
  }
  var payload = {
    Key: String(key),
    Value: String(value === null || typeof value === 'undefined' ? '' : value),
    UpdatedAt: now,
    UpdatedBy: String(actorName || 'system')
  };
  if (found) {
    updateSheetRow_(SHEET_NAMES.SETTINGS, found._rowIndex, payload);
  } else {
    appendSheetRow_(SHEET_NAMES.SETTINGS, payload);
  }
  cacheRemoveChunked_(cacheKey_('settings', []));
}

function getAllDepartmentsCached_(bypassCache) {
  var ck = cacheKey_('depts', []);
  if (!bypassCache) {
    var cached = cacheGetChunked_(ck);
    if (cached) return cached;
  }
  var rows = readSheetRows_(SHEET_NAMES.DEPARTMENTS);
  rows.sort(function(a, b) {
    return toInt_(a.SortOrder, 999) - toInt_(b.SortOrder, 999);
  });
  cachePutChunked_(ck, rows, 600);
  return rows;
}

function getAllCategoriesCached_(bypassCache) {
  var ck = cacheKey_('cats', []);
  if (!bypassCache) {
    var cached = cacheGetChunked_(ck);
    if (cached) return cached;
  }
  var rows = readSheetRows_(SHEET_NAMES.CATEGORIES);
  rows.sort(function(a, b) {
    return toInt_(a.SortOrder, 999) - toInt_(b.SortOrder, 999);
  });
  cachePutChunked_(ck, rows, 600);
  return rows;
}

function getAllUsersCached_(bypassCache) {
  var ck = cacheKey_('users_all', []);
  if (!bypassCache) {
    var cached = cacheGetChunked_(ck);
    if (cached) return cached;
  }
  var rows = readSheetRows_(SHEET_NAMES.USERS);
  cachePutChunked_(ck, rows, 300);
  return rows;
}

function findUserByIdCached_(userId, bypassCache) {
  var id = String(userId || '');
  if (!id) return null;
  var ck = cacheKey_('user', [id]);
  if (!bypassCache) {
    var cached = cacheGetChunked_(ck);
    if (cached) return cached;
  }
  var users = getAllUsersCached_(bypassCache);
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].UserID) === id) {
      cachePutChunked_(ck, users[i], 300);
      return users[i];
    }
  }
  return null;
}

/* =========================================================================
 * Audit Log Writer
 * ========================================================================= */

function appendAuditLog_(entry) {
  var row = {
    LogID: generateId_('log'),
    Timestamp: nowIso_(),
    ActorUserID: String(entry.actorUserId || ''),
    ActorName: String(entry.actorName || ''),
    TargetUserID: String(entry.targetUserId || ''),
    TargetName: String(entry.targetName || ''),
    DepartmentID: String(entry.departmentId || ''),
    ActionType: String(entry.actionType || ''),
    Summary: String(entry.summary || ''),
    MetaJSON: entry.meta ? JSON.stringify(entry.meta) : '{}'
  };
  appendSheetRow_(SHEET_NAMES.AUDIT_LOGS, row);
  return row;
}

/* =========================================================================
 * DTO Mappers (Sheet PascalCase -> Clean API camelCase; strips secrets)
 * ========================================================================= */

function userRowToDto_(row) {
  if (!row) return null;
  return {
    userId: String(row.UserID || ''),
    username: String(row.Username || ''),
    fullName: String(row.FullName || ''),
    nickname: String(row.Nickname || ''),
    email: String(row.Email || ''),
    departmentId: String(row.DepartmentID || ''),
    position: String(row.Position || ''),
    role: String(row.Role || 'staff'),
    status: String(row.Status || 'pending'),
    countsInHeadcount: toBool_(row.CountsInHeadcount),
    hasAvatar: toBool_(row.HasAvatar),
    avatarVersion: toInt_(row.AvatarVersion, 0),
    tokenVersion: toInt_(row.TokenVersion, 1),
    createdAt: String(row.CreatedAt || ''),
    updatedAt: String(row.UpdatedAt || ''),
    approvedBy: String(row.ApprovedBy || '')
  };
}

function deptRowToDto_(row) {
  if (!row) return null;
  return {
    departmentId: String(row.DepartmentID || ''),
    name: String(row.Name || ''),
    code: String(row.Code || ''),
    isActive: toBool_(row.IsActive),
    quotaConfigured: toBool_(row.QuotaConfigured),
    sortOrder: toInt_(row.SortOrder, 0),
    createdAt: String(row.CreatedAt || '')
  };
}

function catRowField_(row, pascalKey, camelKey) {
  if (!row || typeof row !== 'object') return '';
  if (typeof row[pascalKey] !== 'undefined' && row[pascalKey] !== null) return row[pascalKey];
  if (camelKey && typeof row[camelKey] !== 'undefined' && row[camelKey] !== null) return row[camelKey];
  return '';
}

function effectiveCategoryScopeKey_(catRow) {
  if (!catRow || typeof catRow !== 'object') return '';
  var base = String(catRow.BaseCategoryID || catRow.baseCategoryId || '').trim();
  if (base) return base;
  return String(catRow.CategoryID || catRow.categoryId || '').trim();
}

function resolveCategoriesForDepartment_(allCats, deptId) {
  var list = Array.isArray(allCats) ? allCats : [];
  var targetDept = String(deptId || '').trim();
  if (targetDept === 'ALL') targetDept = '';

  var globals = [];
  var overridesByBase = {};
  var customRows = [];

  for (var i = 0; i < list.length; i++) {
    var row = list[i];
    if (!row) continue;
    var rowDept = String(catRowField_(row, 'DepartmentID', 'departmentId')).trim();
    if (rowDept === 'ALL') rowDept = '';
    var rowBase = String(catRowField_(row, 'BaseCategoryID', 'baseCategoryId')).trim();

    if (!rowDept) {
      globals.push(row);
    } else if (targetDept && rowDept === targetDept) {
      if (rowBase) {
        overridesByBase[rowBase] = row;
      } else {
        customRows.push(row);
      }
    }
  }

  var resolved;
  if (!targetDept) {
    resolved = globals.slice();
  } else {
    resolved = [];
    for (var g = 0; g < globals.length; g++) {
      var gRow = globals[g];
      var gId = String(catRowField_(gRow, 'CategoryID', 'categoryId')).trim();
      resolved.push(overridesByBase[gId] ? overridesByBase[gId] : gRow);
    }
    for (var c = 0; c < customRows.length; c++) {
      resolved.push(customRows[c]);
    }
  }

  resolved.sort(function(a, b) {
    var sa = toInt_(catRowField_(a, 'SortOrder', 'sortOrder'), 999);
    var sb = toInt_(catRowField_(b, 'SortOrder', 'sortOrder'), 999);
    return sa - sb;
  });
  return resolved;
}

function categoryRowToDto_(row) {
  if (!row) return null;
  return {
    categoryId: String(row.CategoryID || ''),
    groupType: String(row.GroupType || ''),
    name: String(row.Name || ''),
    shortLabel: String(row.ShortLabel || ''),
    timeRange: String(row.TimeRange || ''),
    dayRule: String(row.DayRule || 'all'),
    countsHolidays: toBool_(row.CountsHolidays),
    allowHalfDay: toBool_(row.AllowHalfDay),
    consumesQuota: toBool_(row.ConsumesQuota),
    colorToken: String(row.ColorToken || ''),
    isActive: toBool_(row.IsActive),
    sortOrder: toInt_(row.SortOrder, 0),
    isSystemDefault: toBool_(row.IsSystemDefault),
    departmentId: String(row.DepartmentID || ''),
    baseCategoryId: String(row.BaseCategoryID || ''),
    quotaScopeKey: effectiveCategoryScopeKey_(row)
  };
}

function quotaRowToDto_(row) {
  if (!row) return null;
  return {
    quotaId: String(row.QuotaID || ''),
    departmentId: String(row.DepartmentID || ''),
    scopeKey: normalizeScopeKey_(row.ScopeKey),
    specificDate: normalizeDateIso_(row.SpecificDate),
    dailyLimit: toInt_(row.DailyLimit, 0),
    reason: String(row.Reason || ''),
    updatedBy: String(row.UpdatedBy || ''),
    updatedAt: String(row.UpdatedAt || '')
  };
}

function bookingRowToDto_(row) {
  if (!row) return null;
  return {
    bookingId: String(row.BookingID || ''),
    bookingGroupId: String(row.BookingGroupID || ''),
    departmentId: String(row.DepartmentID || ''),
    userId: String(row.UserID || ''),
    groupType: String(row.GroupType || ''),
    categoryId: String(row.CategoryID || ''),
    date: normalizeDateIso_(row.Date),
    period: String(row.Period || 'full'),
    statWeight: toFloat_(row.StatWeight, 1),
    quotaScopeKey: normalizeScopeKey_(row.QuotaScopeKey),
    queueStatus: String(row.QueueStatus || ''),
    queuePosition: toInt_(row.QueuePosition, 0),
    queueTimestamp: String(row.QueueTimestamp || ''),
    note: String(row.Note || ''),
    createdBy: String(row.CreatedBy || ''),
    createdAt: String(row.CreatedAt || ''),
    updatedBy: String(row.UpdatedBy || ''),
    updatedAt: String(row.UpdatedAt || ''),
    cancelledAt: String(row.CancelledAt || '')
  };
}

function holidayRowToDto_(row) {
  if (!row) return null;
  return {
    holidayId: String(row.HolidayID || ''),
    date: normalizeDateIso_(row.Date),
    title: String(row.Title || ''),
    holidayKind: String(row.HolidayKind || 'observance'),
    isNonWorkingDay: toBool_(row.IsNonWorkingDay),
    source: String(row.Source || 'google_sync'),
    isActive: toBool_(row.IsActive),
    updatedBy: String(row.UpdatedBy || ''),
    updatedAt: String(row.UpdatedAt || '')
  };
}

function notifRowToDto_(row) {
  if (!row) return null;
  return {
    notifId: String(row.NotifID || ''),
    userId: String(row.UserID || ''),
    kind: String(row.Kind || 'system'),
    title: String(row.Title || ''),
    message: String(row.Message || ''),
    refDate: normalizeDateIso_(row.RefDate),
    isRead: toBool_(row.IsRead),
    createdAt: String(row.CreatedAt || '')
  };
}

function auditRowToDto_(row) {
  if (!row) return null;
  var metaObj = {};
  if (row.MetaJSON) {
    try {
      metaObj = typeof row.MetaJSON === 'string' ? JSON.parse(row.MetaJSON) : row.MetaJSON;
    } catch (e) {
      metaObj = {};
    }
  }
  return {
    logId: String(row.LogID || ''),
    timestamp: String(row.Timestamp || ''),
    actorUserId: String(row.ActorUserID || ''),
    actorName: String(row.ActorName || ''),
    targetUserId: String(row.TargetUserID || ''),
    targetName: String(row.TargetName || ''),
    departmentId: String(row.DepartmentID || ''),
    actionType: String(row.ActionType || ''),
    summary: String(row.Summary || ''),
    meta: metaObj
  };
}

/**
 * Tolerates both camelCase and snake_case payload keys on inputs.
 */
function pickPayload_(payload, camelKey, snakeKey, fallback) {
  if (!payload || typeof payload !== 'object') return fallback;
  if (typeof payload[camelKey] !== 'undefined') return payload[camelKey];
  if (snakeKey && typeof payload[snakeKey] !== 'undefined') return payload[snakeKey];
  return fallback;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    effectiveCategoryScopeKey_: effectiveCategoryScopeKey_,
    resolveCategoriesForDepartment_: resolveCategoriesForDepartment_,
    categoryRowToDto_: categoryRowToDto_,
    normalizeDateIso_: normalizeDateIso_,
    formatThaiDateLabel_: formatThaiDateLabel_,
    toBool_: toBool_,
    toInt_: toInt_,
    toFloat_: toFloat_,
    pickPayload_: pickPayload_
  };
}
