/**
 * Wela (เวร + ลา = เวลา) — 05_Holidays_Triggers.gs
 * Daily sync with Google Thai Holidays calendar (th.th#holiday@group.v.calendar.google.com),
 * classification of official public_holiday (IsNonWorkingDay=true) vs observance (IsNonWorkingDay=false),
 * strict protection of Source === 'admin' rows, and public iCal fallback parser.
 *
 * Pure classification, merge, and ICS parser helpers are exported via module.exports for Node.js tests.
 */

var HOL_MIN_DATE = typeof MIN_CALENDAR_DATE !== 'undefined' ? MIN_CALENDAR_DATE : '2027-01-01';
var HOL_CAL_ID = typeof THAI_HOLIDAY_CALENDAR_ID !== 'undefined'
  ? THAI_HOLIDAY_CALENDAR_ID
  : 'th.th#holiday@group.v.calendar.google.com';
var HOL_ICS_URL = 'https://calendar.google.com/calendar/ical/th.th%23holiday%40group.v.calendar.google.com/public/basic.ics';

/* =========================================================================
 * Thai Public Holiday vs Observance Classifier (Pure & Exported)
 * ========================================================================= */

/**
 * Classifies a holiday title & description into:
 * - { holidayKind: 'public_holiday', isNonWorkingDay: true }  (official Thai civil service / national holidays & substitutes)
 * - { holidayKind: 'observance', isNonWorkingDay: false }     (festivals / international days e.g. Christmas, Valentine's, Halloween, Loy Krathong, Children's Day)
 */
function classifyThaiHoliday_(title, description) {
  var t = String(title || '').trim().toLowerCase();
  var d = String(description || '').trim().toLowerCase();

  // 1. Explicit Observances (MUST remain working days unless specially overridden by Admin)
  var observancePatterns = [
    'คริสต์มาส',
    'christmas',
    'วาเลนไทน์',
    'valentine',
    'ฮาโลวีน',
    'halloween',
    'ลอยกระทง',
    'loy krathong',
    'วันเด็ก',
    'children\'s day',
    'childrens day',
    'วันครู',
    'teacher',
    'ตรุษจีน',
    'chinese new year',
    'lunar new year',
    'สารทจีน',
    'ไหว้พระจันทร์',
    'mid-autumn',
    'ออกพรรษา',
    'ok phansa',
    'อีสเตอร์',
    'easter',
    'good friday',
    'april fools',
    'thanksgiving',
    'ขอบคุณพระเจ้า',
    'diwali',
    'เหมายัน',
    'ครีษมายัน',
    'วสันตวิษุวัต',
    'ศารทวิษุวัต',
    'solstice',
    'equinox',
    'earth day',
    'วันคุ้มครองโลก',
    'วันสิ่งแวดล้อม',
    'วันภาษาไทย',
    'วันสุนทรภู่',
    'วันพยาบาล',
    'วันเทคนิคการแพทย์'
  ];

  for (var i = 0; i < observancePatterns.length; i++) {
    if (t.indexOf(observancePatterns[i]) !== -1) {
      return { holidayKind: 'observance', isNonWorkingDay: false };
    }
  }

  // 2. Explicit Google Calendar description flags
  var descIsPublic =
    d.indexOf('วันหยุดนักขัตฤกษ์') !== -1 ||
    d.indexOf('วันหยุดราชการ') !== -1 ||
    d.indexOf('วันหยุดชดเชย') !== -1 ||
    d.indexOf('public holiday') !== -1 ||
    d.indexOf('national holiday') !== -1;

  var descIsObservance =
    !descIsPublic && (
      d.indexOf('observance') !== -1 ||
      d.indexOf('วันสำคัญ') !== -1 ||
      d.indexOf('เทศกาล') !== -1
    );

  if (descIsObservance) {
    return { holidayKind: 'observance', isNonWorkingDay: false };
  }

  // 3. Explicit Thai Official Public Holidays & Substitutes
  var publicPatterns = [
    'วันขึ้นปีใหม่',
    'new year\'s day',
    'new years day',
    'วันสิ้นปี',
    'new year\'s eve',
    'new years eve',
    'วันมาฆบูชา',
    'makha bucha',
    'วันจักรี',
    'chakri',
    'วันสงกรานต์',
    'songkran',
    'วันฉัตรมงคล',
    'coronation',
    'วันพืชมงคล',
    'royal ploughing',
    'วันวิสาขบูชา',
    'visakha bucha',
    'vesak',
    'วันเฉลิมพระชนมพรรษา',
    'king\'s birthday',
    'queen\'s birthday',
    'queen mother',
    'วันอาสาฬหบูชา',
    'asahna bucha',
    'asalha bucha',
    'วันเข้าพรรษา',
    'buddhist lent',
    'khao phansa',
    'วันแม่แห่งชาติ',
    'mother\'s day',
    'วันนวมินทรมหาราช',
    'วันคล้ายวันสวรรคต',
    'bhumibol',
    'rama ix',
    'วันปิยมหาราช',
    'chulalongkorn',
    'วันพ่อแห่งชาติ',
    'father\'s day',
    'วันรัฐธรรมนูญ',
    'constitution day',
    'วันหยุดชดเชย',
    'ชดเชย',
    'substitute',
    'in lieu',
    'วันหยุดราชการเพิ่มเติม',
    'วันหยุดพิเศษ'
  ];

  for (var j = 0; j < publicPatterns.length; j++) {
    if (t.indexOf(publicPatterns[j]) !== -1) {
      return { holidayKind: 'public_holiday', isNonWorkingDay: true };
    }
  }

  if (descIsPublic) {
    return { holidayKind: 'public_holiday', isNonWorkingDay: true };
  }

  // Safe default: treat unrecognized calendar entries as non-blocking observance
  return { holidayKind: 'observance', isNonWorkingDay: false };
}

/* =========================================================================
 * Merge Logic (NEVER Overwrites or Deletes Source === 'admin' Rows!)
 * ========================================================================= */

function holField_(obj, pascalKey, camelKey, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  if (typeof obj[pascalKey] !== 'undefined') return obj[pascalKey];
  if (camelKey && typeof obj[camelKey] !== 'undefined') return obj[camelKey];
  return fallback;
}

function holBool_(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v === null || typeof v === 'undefined') return false;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

/**
 * Pure merge of fetched Google Thai holiday events with existing Holidays sheet rows.
 * Guarantees:
 * 1. Every row with Source === 'admin' is preserved 100% intact (never overwritten or deleted).
 * 2. Dates already managed by an Admin row are NOT overwritten or duplicated by google_sync.
 * 3. Only events >= MIN_CALENDAR_DATE (2027-01-01) are imported.
 */
function mergeSyncedHolidays_(existingRows, fetchedEvents, nowIso, windowStart, windowEnd) {
  var existing = Array.isArray(existingRows) ? existingRows : [];
  var fetched = Array.isArray(fetchedEvents) ? fetchedEvents : [];
  var stamp = nowIso || new Date().toISOString();
  var minDate = typeof MIN_CALENDAR_DATE !== 'undefined' ? MIN_CALENDAR_DATE : HOL_MIN_DATE;
  var winStart = windowStart || minDate;
  var winEnd = windowEnd || '2099-12-31';

  var mergedRows = [];
  var adminDates = {};
  var existingGoogleByKey = {};
  var preservedAdminCount = 0;

  // Data-integrity guard: if fetched list is empty (temporary Google Calendar/network outage),
  // preserve ALL existing rows (both admin & google_sync) untouched so nothing is ever wiped.
  if (fetched.length === 0) {
    for (var g = 0; g < existing.length; g++) {
      if (!existing[g]) continue;
      if (String(holField_(existing[g], 'Source', 'source', 'google_sync')).toLowerCase() === 'admin') {
        preservedAdminCount++;
      }
      mergedRows.push(existing[g]);
    }
    return {
      mergedRows: mergedRows,
      addedCount: 0,
      updatedCount: 0,
      preservedAdminCount: preservedAdminCount,
      emptyFetchGuarded: true
    };
  }

  // 1. Preserve ALL Source === 'admin' rows unconditionally, plus google_sync rows outside sync window
  for (var i = 0; i < existing.length; i++) {
    var row = existing[i];
    if (!row) continue;
    var src = String(holField_(row, 'Source', 'source', 'google_sync')).toLowerCase();
    var rDate = String(holField_(row, 'Date', 'date', '')).trim();
    var rTitle = String(holField_(row, 'Title', 'title', '')).trim();

    if (src === 'admin') {
      mergedRows.push({
        HolidayID: String(holField_(row, 'HolidayID', 'holidayId', 'hol_admin_' + i)),
        Date: rDate,
        Title: rTitle,
        HolidayKind: String(holField_(row, 'HolidayKind', 'holidayKind', 'public_holiday')),
        IsNonWorkingDay: holBool_(holField_(row, 'IsNonWorkingDay', 'isNonWorkingDay', true)),
        Source: 'admin',
        IsActive: holBool_(holField_(row, 'IsActive', 'isActive', true)),
        UpdatedBy: String(holField_(row, 'UpdatedBy', 'updatedBy', 'admin')),
        UpdatedAt: String(holField_(row, 'UpdatedAt', 'updatedAt', stamp))
      });
      if (rDate) adminDates[rDate] = true;
      preservedAdminCount++;
    } else {
      var key = rDate + '|' + rTitle;
      existingGoogleByKey[key] = row;
      if (rDate && (rDate < winStart || rDate > winEnd)) {
        mergedRows.push(row);
      }
    }
  }

  // 2. Process fetched Google events within [minDate..winEnd]
  var seenFetchedKeys = {};
  var addedCount = 0;
  var updatedCount = 0;

  for (var j = 0; j < fetched.length; j++) {
    var ev = fetched[j];
    if (!ev) continue;
    var dateStr = String(ev.date || ev.Date || '').trim();
    var title = String(ev.title || ev.Title || '').trim();
    var desc = String(ev.description || ev.Description || '');

    if (!dateStr || !title || dateStr < minDate) continue;

    // Never override or duplicate over a date explicitly managed by Admin
    if (adminDates[dateStr]) continue;

    var dedupKey = dateStr + '|' + title;
    if (seenFetchedKeys[dedupKey]) continue;
    seenFetchedKeys[dedupKey] = true;

    var cls = classifyThaiHoliday_(title, desc);
    var prev = existingGoogleByKey[dedupKey];

    if (prev) {
      var prevKind = String(holField_(prev, 'HolidayKind', 'holidayKind', ''));
      var prevNonWork = holBool_(holField_(prev, 'IsNonWorkingDay', 'isNonWorkingDay', false));
      var changed = prevKind !== cls.holidayKind || prevNonWork !== cls.isNonWorkingDay;
      if (changed) updatedCount++;

      mergedRows.push({
        HolidayID: String(holField_(prev, 'HolidayID', 'holidayId', 'hol_g_' + dateStr.replace(/-/g, '') + '_' + j)),
        Date: dateStr,
        Title: title,
        HolidayKind: cls.holidayKind,
        IsNonWorkingDay: cls.isNonWorkingDay,
        Source: 'google_sync',
        IsActive: true,
        UpdatedBy: 'google_sync',
        UpdatedAt: changed ? stamp : String(holField_(prev, 'UpdatedAt', 'updatedAt', stamp))
      });
    } else {
      addedCount++;
      mergedRows.push({
        HolidayID: 'hol_g_' + dateStr.replace(/-/g, '') + '_' + (j + 1),
        Date: dateStr,
        Title: title,
        HolidayKind: cls.holidayKind,
        IsNonWorkingDay: cls.isNonWorkingDay,
        Source: 'google_sync',
        IsActive: true,
        UpdatedBy: 'google_sync',
        UpdatedAt: stamp
      });
    }
  }

  // 3. Sort chronologically by Date ASC, Source (admin first), Title ASC
  mergedRows.sort(function(a, b) {
    if (a.Date < b.Date) return -1;
    if (a.Date > b.Date) return 1;
    if (a.Source !== b.Source) return a.Source === 'admin' ? -1 : 1;
    if (a.Title < b.Title) return -1;
    if (a.Title > b.Title) return 1;
    return 0;
  });

  return {
    mergedRows: mergedRows,
    addedCount: addedCount,
    updatedCount: updatedCount,
    preservedAdminCount: preservedAdminCount
  };
}

/* =========================================================================
 * Public iCal (.ics) Fallback Parser (Pure & Exported)
 * ========================================================================= */

function parseIcsEvents_(icsText) {
  var raw = String(icsText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Unfold folded iCal lines (RFC 5545: newline + single space or tab)
  var unfolded = raw.replace(/\n[ \t]/g, '');
  var lines = unfolded.split('\n');

  var events = [];
  var inEvent = false;
  var cur = null;

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      cur = { date: '', title: '', description: '' };
      continue;
    }
    if (line === 'END:VEVENT') {
      if (cur && cur.date && cur.title) {
        events.push(cur);
      }
      inEvent = false;
      cur = null;
      continue;
    }
    if (!inEvent || !cur) continue;

    if (line.indexOf('DTSTART') === 0) {
      var m = /:(\d{4})(\d{2})(\d{2})/.exec(line);
      if (m) {
        cur.date = m[1] + '-' + m[2] + '-' + m[3];
      }
    } else if (line.indexOf('SUMMARY') === 0) {
      var idxS = line.indexOf(':');
      if (idxS !== -1) {
        cur.title = line.slice(idxS + 1).replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/g, ' ').trim();
      }
    } else if (line.indexOf('DESCRIPTION') === 0) {
      var idxD = line.indexOf(':');
      if (idxD !== -1) {
        cur.description = line.slice(idxD + 1).replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/g, ' ').trim();
      }
    }
  }
  return events;
}

/* =========================================================================
 * GAS Runtime Sync Functions & Time-Driven Trigger
 * ========================================================================= */

/**
 * Fetches Thai holidays from Google Calendar (primary: CalendarApp, fallback: public ICS).
 * Runs OUTSIDE ScriptLock so slow external fetches never block user mutations.
 */
function fetchGoogleThaiHolidays_(startDateStr, endDateStr) {
  var events = [];
  var startParts = startDateStr.split('-');
  var endParts = endDateStr.split('-');
  var startDate = new Date(parseInt(startParts[0], 10), parseInt(startParts[1], 10) - 1, parseInt(startParts[2], 10), 0, 0, 0);
  var endDate = new Date(parseInt(endParts[0], 10), parseInt(endParts[1], 10) - 1, parseInt(endParts[2], 10), 23, 59, 59);

  // Primary: CalendarApp.getCalendarById
  try {
    var cal = CalendarApp.getCalendarById(HOL_CAL_ID);
    if (cal) {
      var calEvents = cal.getEvents(startDate, endDate);
      for (var i = 0; i < calEvents.length; i++) {
        var ev = calEvents[i];
        var dStr = Utilities.formatDate(ev.getStartTime(), WELA_TIMEZONE, 'yyyy-MM-dd');
        events.push({
          date: dStr,
          title: ev.getTitle() || '',
          description: ev.getDescription() || ''
        });
      }
      if (events.length > 0) return events;
    }
  } catch (e) {
    Logger.log('CalendarApp Thai holiday fetch fallback triggered: ' + (e && e.message ? e.message : String(e)));
  }

  // Fallback: Public Google Calendar ICS feed via UrlFetchApp
  var res = UrlFetchApp.fetch(HOL_ICS_URL, { muteHttpExceptions: true });
  if (res.getResponseCode() === 200) {
    var parsed = parseIcsEvents_(res.getContentText('UTF-8'));
    for (var j = 0; j < parsed.length; j++) {
      if (parsed[j].date >= startDateStr && parsed[j].date <= endDateStr) {
        events.push(parsed[j]);
      }
    }
  }
  return events;
}

/**
 * Daily Time-Driven Trigger target installed by setupWelaDatabase().
 */
function syncThaiHolidaysTrigger() {
  try {
    var result = syncThaiHolidays_('daily_trigger');
    Logger.log('[WELA HOLIDAY SYNC] ' + JSON.stringify(result));
    return result;
  } catch (err) {
    Logger.log('[WELA HOLIDAY SYNC ERROR] ' + (err && err.message ? err.message : String(err)));
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

/**
 * Executes holiday sync from 2027-01-01 through max(2029, currentYear + 2)-12-31.
 * Fetch happens outside ScriptLock; merge + sheet write runs atomically inside ScriptLock.
 */
function syncThaiHolidays_(actorName) {
  var currentYear = new Date().getFullYear();
  var endYear = Math.max(2029, currentYear + 2);
  var windowStart = MIN_CALENDAR_DATE;
  var windowEnd = endYear + '-12-31';

  // Fetch outside lock!
  var fetchedEvents = fetchGoogleThaiHolidays_(windowStart, windowEnd);
  if (!fetchedEvents || fetchedEvents.length === 0) {
    Logger.log('[WELA HOLIDAY SYNC WARN] Fetched 0 events from Google Calendar (' + windowStart + '..' + windowEnd + '); skipping sheet overwrite to preserve existing holidays.');
    return {
      ok: false,
      error: 'ไม่สามารถดึงข้อมูลวันหยุดจาก Google Calendar ได้ชั่วคราว (คงข้อมูลวันหยุดเดิมไว้ครบถ้วน)',
      fetchedCount: 0,
      windowStart: windowStart,
      windowEnd: windowEnd
    };
  }
  var now = nowIso_();

  var mergeResult = withScriptLock_(function() {
    var existingRows = readSheetRows_(SHEET_NAMES.HOLIDAYS);
    var merged = mergeSyncedHolidays_(existingRows, fetchedEvents, now, windowStart, windowEnd);
    replaceSheetRows_(SHEET_NAMES.HOLIDAYS, merged.mergedRows);
    setScriptProp_(PROP_KEYS.LAST_HOLIDAY_SYNC, now);
    bumpCalEpoch_();
    return merged;
  }, 15000);

  return {
    ok: true,
    windowStart: windowStart,
    windowEnd: windowEnd,
    fetchedCount: fetchedEvents.length,
    totalCount: mergeResult.mergedRows.length,
    addedCount: mergeResult.addedCount,
    updatedCount: mergeResult.updatedCount,
    preservedAdminCount: mergeResult.preservedAdminCount,
    lastHolidaySync: now,
    actor: actorName || 'system'
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    classifyThaiHoliday_: classifyThaiHoliday_,
    mergeSyncedHolidays_: mergeSyncedHolidays_,
    parseIcsEvents_: parseIcsEvents_
  };
}
