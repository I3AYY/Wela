/**
 * Wela (เวร + ลา = เวลา) — 01_Setup.gs
 * One-click idempotent database initialization: creates all 10 tabs, applies plain-text
 * formatting on Date/ID columns, seeds Categories & Settings, generates cryptographic secrets
 * and BOOTSTRAP_SETUP_CODE in PropertiesService, installs daily Thai holiday sync trigger,
 * and runs the initial holiday sync. Zero hardcoded emails or credentials.
 */

/**
 * Run this function ONCE from the Google Apps Script Editor after pasting all 10 files
 * into your organization's Google Sheet container script.
 */
function setupWelaDatabase() {
  var ss = getSpreadsheet_();
  setScriptProp_(PROP_KEYS.SHEET_ID, ss.getId());

  // 1. Create / verify all 10 tabs + headers + text '@' format
  var tabNames = [
    SHEET_NAMES.USERS,
    SHEET_NAMES.AVATARS,
    SHEET_NAMES.DEPARTMENTS,
    SHEET_NAMES.CATEGORIES,
    SHEET_NAMES.QUOTAS,
    SHEET_NAMES.BOOKINGS,
    SHEET_NAMES.HOLIDAYS,
    SHEET_NAMES.NOTIFICATIONS,
    SHEET_NAMES.AUDIT_LOGS,
    SHEET_NAMES.SETTINGS
  ];

  for (var i = 0; i < tabNames.length; i++) {
    ensureSheetStructure_(ss, tabNames[i]);
  }

  // 2. Seed default Categories (idempotent)
  seedDefaultCategories_();

  // 3. Seed default Settings (idempotent)
  seedDefaultSettings_();

  // 4. Generate cryptographic secrets if not yet initialized
  if (!getScriptProp_(PROP_KEYS.TOKEN_SECRET, '')) {
    setScriptProp_(PROP_KEYS.TOKEN_SECRET, randomHex_(32));
  }
  if (!getScriptProp_(PROP_KEYS.PASSWORD_PEPPER, '')) {
    setScriptProp_(PROP_KEYS.PASSWORD_PEPPER, randomHex_(32));
  }
  if (!getScriptProp_(PROP_KEYS.TELEGRAM_ENABLED, '')) {
    setScriptProp_(PROP_KEYS.TELEGRAM_ENABLED, 'false');
  }
  if (!getScriptProp_(PROP_KEYS.CAL_EPOCH, '')) {
    setScriptProp_(PROP_KEYS.CAL_EPOCH, '1');
  }

  // 5. Generate BOOTSTRAP_SETUP_CODE if org is not yet bootstrapped
  var settings = getSettingsMap_(true);
  var existingUsers = readSheetRows_(SHEET_NAMES.USERS);
  var isBootstrapped = toBool_(settings.org_bootstrapped) && existingUsers.length > 0;
  var setupCode = '';

  if (!isBootstrapped) {
    setupCode = getScriptProp_(PROP_KEYS.BOOTSTRAP_SETUP_CODE, '');
    if (!setupCode) {
      setupCode = generateBootstrapCode_();
      setScriptProp_(PROP_KEYS.BOOTSTRAP_SETUP_CODE, setupCode);
    }
    Logger.log('============================================================');
    Logger.log('Wela v' + APP_VERSION + ' — First-Time Setup Ready');
    Logger.log('BOOTSTRAP_SETUP_CODE: ' + setupCode);
    Logger.log('นำรหัสนี้ไปกรอกในหน้า "ตั้งค่าองค์กรและผู้ดูแลระบบคนแรก" บนเว็บแอป');
    Logger.log('รหัสนี้จะถูกลบทิ้งอัตโนมัติทันทีหลังสร้างบัญชี Admin คนแรกเสร็จสิ้น');
    Logger.log('============================================================');
  } else {
    Logger.log('Wela v' + APP_VERSION + ' — Database verified (organization already bootstrapped).');
  }

  // 6. Install daily Thai holiday sync trigger (02:00-03:00 Asia/Bangkok)
  installHolidaySyncTrigger_();

  // 7. Run initial Thai holiday sync (>= 2027-01-01)
  var holidayResult = { ok: false, error: 'skipped' };
  try {
    holidayResult = syncThaiHolidays_('system_setup');
  } catch (err) {
    Logger.log('Initial holiday sync warning: ' + (err && err.message ? err.message : String(err)));
    holidayResult = { ok: false, error: err && err.message ? err.message : String(err) };
  }

  // 8. Clear caches and bump epoch
  invalidateCoreCaches_();
  bumpCalEpoch_();

  return {
    ok: true,
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    spreadsheetId: ss.getId(),
    bootstrapped: isBootstrapped,
    bootstrapCodeGenerated: !isBootstrapped,
    holidaySync: holidayResult
  };
}

/**
 * Helper for admin to regenerate BOOTSTRAP_SETUP_CODE if lost BEFORE first-time bootstrap.
 * Refuses to run once an Admin account already exists.
 */
function regenerateBootstrapCode() {
  var settings = getSettingsMap_(true);
  var existingUsers = readSheetRows_(SHEET_NAMES.USERS);
  if (toBool_(settings.org_bootstrapped) || existingUsers.length > 0) {
    throw createError_(
      'FORBIDDEN',
      'องค์กรตั้งค่าผู้ดูแลระบบเรียบร้อยแล้ว ไม่สามารถสร้างรหัส Bootstrap ใหม่ได้'
    );
  }
  var code = generateBootstrapCode_();
  setScriptProp_(PROP_KEYS.BOOTSTRAP_SETUP_CODE, code);
  Logger.log('NEW BOOTSTRAP_SETUP_CODE: ' + code);
  return { ok: true, codeGenerated: true };
}

/**
 * Ensures a sheet exists with the exact header row, frozen header, styling, and '@' text columns.
 */
function ensureSheetStructure_(ss, sheetName) {
  var headers = SHEET_HEADERS[sheetName];
  if (!headers) {
    throw createError_('INTERNAL_ERROR', 'Unknown sheet schema: ' + sheetName);
  }

  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  var existingLastCol = Math.max(sheet.getLastColumn(), headers.length);
  var firstRow = sheet.getLastRow() >= 1
    ? sheet.getRange(1, 1, 1, existingLastCol).getValues()[0]
    : [];

  var isEmptyHeader = true;
  for (var h = 0; h < firstRow.length; h++) {
    if (String(firstRow[h] || '').trim() !== '') {
      isEmptyHeader = false;
      break;
    }
  }

  if (isEmptyHeader) {
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#E6F4F1');
    headerRange.setFontColor('#183A37');
    sheet.setFrozenRows(1);
  } else {
    // Ensure any newly introduced columns in future schema updates exist at the end
    var existingMap = {};
    for (var j = 0; j < firstRow.length; j++) {
      existingMap[String(firstRow[j] || '').trim()] = true;
    }
    var nextCol = firstRow.length;
    while (nextCol > 0 && String(firstRow[nextCol - 1] || '').trim() === '') {
      nextCol--;
    }
    for (var k = 0; k < headers.length; k++) {
      if (!existingMap[headers[k]]) {
        nextCol++;
        var cell = sheet.getRange(1, nextCol);
        cell.setValue(headers[k]);
        cell.setFontWeight('bold');
        cell.setBackground('#E6F4F1');
        cell.setFontColor('#183A37');
      }
    }
    if (sheet.getFrozenRows() < 1) {
      sheet.setFrozenRows(1);
    }
  }

  applySheetTextColumnFormats_(sheet, sheetName);
  return sheet;
}

/**
 * Applies plain text '@' format to Date, TimeRange, QueueTimestamp, and ID columns
 * across the entire column so Google Sheets never mangles ISO dates or strings.
 */
function applySheetTextColumnFormats_(sheet, sheetName) {
  var headers = SHEET_HEADERS[sheetName] || [];
  var textCols = SHEET_TEXT_COLUMNS[sheetName] || [];
  if (!textCols.length) return;

  var maxRows = Math.max(sheet.getMaxRows(), 2);
  for (var i = 0; i < textCols.length; i++) {
    var colIdx = headers.indexOf(textCols[i]);
    if (colIdx !== -1) {
      sheet.getRange(2, colIdx + 1, maxRows - 1, 1).setNumberFormat('@');
    }
  }
}

/**
 * Seeds DEFAULT_CATEGORIES idempotently without overwriting admin customizations.
 */
function seedDefaultCategories_() {
  var existing = readSheetRows_(SHEET_NAMES.CATEGORIES);
  var byId = {};
  for (var i = 0; i < existing.length; i++) {
    byId[String(existing[i].CategoryID)] = true;
  }

  var toInsert = [];
  for (var j = 0; j < DEFAULT_CATEGORIES.length; j++) {
    var cat = DEFAULT_CATEGORIES[j];
    if (!byId[cat.CategoryID]) {
      toInsert.push(cat);
    }
  }
  if (toInsert.length > 0) {
    appendSheetRows_(SHEET_NAMES.CATEGORIES, toInsert);
  }
}

/**
 * Seeds DEFAULT_SETTINGS idempotently and keeps app_version & schema_version synced.
 */
function seedDefaultSettings_() {
  var existing = readSheetRows_(SHEET_NAMES.SETTINGS);
  var byKey = {};
  for (var i = 0; i < existing.length; i++) {
    byKey[String(existing[i].Key)] = existing[i];
  }

  var now = nowIso_();
  var toInsert = [];
  for (var j = 0; j < DEFAULT_SETTINGS.length; j++) {
    var item = DEFAULT_SETTINGS[j];
    if (!byKey[item.Key]) {
      toInsert.push({
        Key: item.Key,
        Value: item.Value,
        UpdatedAt: now,
        UpdatedBy: 'system_setup'
      });
    }
  }
  if (toInsert.length > 0) {
    appendSheetRows_(SHEET_NAMES.SETTINGS, toInsert);
  }

  // Always keep version stamps current
  setSettingValue_('app_version', APP_VERSION, 'system_setup');
  setSettingValue_('schema_version', String(SCHEMA_VERSION), 'system_setup');
}

/**
 * Installs a single daily time-driven trigger for syncThaiHolidaysTrigger() around 02:00-03:00.
 */
function installHolidaySyncTrigger_() {
  var triggers = ScriptApp.getProjectTriggers();
  var hasTrigger = false;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'syncThaiHolidaysTrigger') {
      if (!hasTrigger) {
        hasTrigger = true;
      } else {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }
  }
  if (!hasTrigger) {
    ScriptApp.newTrigger('syncThaiHolidaysTrigger')
      .timeBased()
      .everyDays(1)
      .atHour(2)
      .create();
  }
}

/**
 * Generates an unambiguous human-typeable setup code: WELA-XXXX-XXXX.
 */
function generateBootstrapCode_() {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    Utilities.getUuid() + ':' + Date.now() + ':' + Math.random()
  );
  var out = [];
  for (var i = 0; i < 8; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out.push(alphabet.charAt(b % alphabet.length));
  }
  return 'WELA-' + out.slice(0, 4).join('') + '-' + out.slice(4, 8).join('');
}
