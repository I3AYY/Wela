/**
 * Wela (เวร + ลา = เวลา) — 04_QueueEngine.gs
 * Core 1-row-per-day Bookings Engine (BookingGroupID + QueueTimestamp),
 * holiday-aware date expansion, same-day conflict detection, FIFO standby promotion,
 * grandfathering on quota decrease, edit-vs-move queue rules, and daily headcount math.
 *
 * 100% pure, deterministic, self-contained, and exported via module.exports for Node.js tests.
 */

var QE_MIN_DATE = typeof MIN_CALENDAR_DATE !== 'undefined' ? MIN_CALENDAR_DATE : '2027-01-01';
var QE_LEAVE_POOL = typeof LEAVE_POOL_SCOPE !== 'undefined' ? LEAVE_POOL_SCOPE : 'LEAVE_POOL';
var QE_MAX_RANGE_DAYS = 366;

/* =========================================================================
 * Self-Contained Pure Helpers
 * ========================================================================= */

function qeBool_(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v === null || typeof v === 'undefined') return false;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

function qeField_(obj, pascalKey, camelKey, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  if (typeof obj[pascalKey] !== 'undefined') return obj[pascalKey];
  if (camelKey && typeof obj[camelKey] !== 'undefined') return obj[camelKey];
  return fallback;
}

function qeNormalizeScope_(scopeKey) {
  var s = String(scopeKey || '').trim();
  if (!s) return '';
  if (s.toLowerCase() === 'leave' || s.toUpperCase() === QE_LEAVE_POOL) {
    return QE_LEAVE_POOL;
  }
  return s;
}

function qePad2_(n) {
  return n < 10 ? '0' + n : String(n);
}

function qeParseIsoDate_(isoStr) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoStr || '').trim());
  if (!m) return null;
  var y = parseInt(m[1], 10);
  var mo = parseInt(m[2], 10);
  var d = parseInt(m[3], 10);
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

function qeFormatIsoDate_(utcDate) {
  return utcDate.getUTCFullYear() + '-' + qePad2_(utcDate.getUTCMonth() + 1) + '-' + qePad2_(utcDate.getUTCDate());
}

function qeRound1_(n) {
  return Math.round(n * 10) / 10;
}

function qeCloneObj_(obj) {
  var out = {};
  for (var k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      out[k] = obj[k];
    }
  }
  return out;
}

/**
 * Normalizes holidayMap inputs: supports
 * - Array of holiday rows: [{ Date, Title, HolidayKind, IsNonWorkingDay, IsActive }]
 * - Object map by date -> single holiday object
 * - Object map by date -> array of holiday objects
 */
function qeNormalizeHolidayMap_(holidayInput) {
  var map = {};
  if (!holidayInput) return map;

  if (Array.isArray(holidayInput)) {
    for (var i = 0; i < holidayInput.length; i++) {
      var row = holidayInput[i];
      if (!row) continue;
      if (typeof qeField_(row, 'IsActive', 'isActive', true) !== 'undefined' && !qeBool_(qeField_(row, 'IsActive', 'isActive', true))) {
        continue;
      }
      var d = String(qeField_(row, 'Date', 'date', '')).trim();
      if (!d) continue;
      if (!map[d]) map[d] = [];
      map[d].push(row);
    }
    return map;
  }

  if (typeof holidayInput === 'object') {
    for (var dateKey in holidayInput) {
      if (!Object.prototype.hasOwnProperty.call(holidayInput, dateKey)) continue;
      var val = holidayInput[dateKey];
      if (!val) continue;
      var items = Array.isArray(val) ? val : [val];
      var activeItems = [];
      for (var j = 0; j < items.length; j++) {
        var item = items[j];
        if (!item) continue;
        if (typeof qeField_(item, 'IsActive', 'isActive', true) !== 'undefined' && !qeBool_(qeField_(item, 'IsActive', 'isActive', true))) {
          continue;
        }
        activeItems.push(item);
      }
      if (activeItems.length > 0) {
        map[dateKey] = activeItems;
      }
    }
  }
  return map;
}

/* =========================================================================
 * Scope Key, Stat Weight & Day Classification
 * ========================================================================= */

/**
 * Returns the quota scope key for a category:
 * - duty or ConsumesQuota === false -> '' (unlimited / always confirmed)
 * - leave + ConsumesQuota === true -> 'LEAVE_POOL'
 * - shift + ConsumesQuota === true -> BaseCategoryID || CategoryID
 */
function getQuotaScopeKey_(category) {
  if (!category) return '';
  var groupType = String(qeField_(category, 'GroupType', 'groupType', '')).toLowerCase();
  var consumes = qeBool_(qeField_(category, 'ConsumesQuota', 'consumesQuota', false));
  if (groupType === 'duty' || !consumes) return '';
  if (groupType === 'leave') return QE_LEAVE_POOL;
  if (groupType === 'shift') {
    var baseId = String(qeField_(category, 'BaseCategoryID', 'baseCategoryId', '')).trim();
    if (baseId) return baseId;
    return String(qeField_(category, 'CategoryID', 'categoryId', '')).trim();
  }
  return '';
}

/**
 * Half-day ('am'/'pm') leave/duty counts 0.5 for statistics & headcount
 * while still consuming 1 daily slot in LEAVE_POOL.
 */
function computeStatWeight_(groupType, period) {
  var gt = String(groupType || '').toLowerCase();
  var p = String(period || 'full').toLowerCase();
  if (gt === 'shift') return 1;
  if (p === 'am' || p === 'pm') return 0.5;
  return 1;
}

/**
 * Evaluates whether a date is a non-working day (Sat/Sun or active public_holiday).
 * Observances (e.g. Christmas with IsNonWorkingDay = false) are WORKING days when Mon-Fri.
 */
function inspectCalendarDay_(dateStr, holidayMap) {
  var dt = qeParseIsoDate_(dateStr);
  if (!dt) {
    return { valid: false, isWeekend: false, isPublicHoliday: false, isNonWorking: false, holidayTitle: '' };
  }
  var dow = dt.getUTCDay(); // 0 = Sun, 6 = Sat
  var isWeekend = dow === 0 || dow === 6;
  var items = holidayMap[dateStr] || [];
  var isPublicHoliday = false;
  var holidayTitle = '';
  var observanceTitle = '';

  for (var i = 0; i < items.length; i++) {
    var h = items[i];
    var kind = String(qeField_(h, 'HolidayKind', 'holidayKind', 'observance')).toLowerCase();
    var nonWork = qeBool_(qeField_(h, 'IsNonWorkingDay', 'isNonWorkingDay', kind === 'public_holiday'));
    var title = String(qeField_(h, 'Title', 'title', ''));
    if (nonWork || kind === 'public_holiday') {
      isPublicHoliday = true;
      if (!holidayTitle) holidayTitle = title;
    } else if (!observanceTitle) {
      observanceTitle = title;
    }
  }

  return {
    valid: true,
    dayOfWeek: dow,
    isWeekend: isWeekend,
    isPublicHoliday: isPublicHoliday,
    isNonWorking: isWeekend || isPublicHoliday,
    holidayTitle: holidayTitle || observanceTitle
  };
}

/* =========================================================================
 * Date Range Expansion (Skips Weekends & Public Holidays, Never Observances)
 * ========================================================================= */

function expandDateRange_(startDate, endDate, category, holidayInput, period) {
  var minDate = typeof MIN_CALENDAR_DATE !== 'undefined' ? MIN_CALENDAR_DATE : QE_MIN_DATE;
  var startStr = String(startDate || '').trim();
  var endStr = String(endDate || startStr).trim();
  var p = String(period || 'full').trim().toLowerCase();

  var startDt = qeParseIsoDate_(startStr);
  var endDt = qeParseIsoDate_(endStr);

  if (!startDt || !endDt) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'รูปแบบวันที่ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)',
      includedDates: [],
      skippedDates: []
    };
  }
  if (startStr < minDate || endStr < minDate) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'ระบบรองรับการลงข้อมูลตั้งแต่วันที่ 1 มกราคม พ.ศ. 2570 (' + minDate + ') เป็นต้นไปเท่านั้น',
      includedDates: [],
      skippedDates: []
    };
  }
  if (endDt.getTime() < startDt.getTime()) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น',
      includedDates: [],
      skippedDates: []
    };
  }

  var spanDays = Math.round((endDt.getTime() - startDt.getTime()) / 86400000) + 1;
  if (spanDays > QE_MAX_RANGE_DAYS) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'ไม่สามารถเลือกช่วงวันที่เกิน ' + QE_MAX_RANGE_DAYS + ' วันในครั้งเดียว',
      includedDates: [],
      skippedDates: []
    };
  }

  if (p !== 'full' && p !== 'am' && p !== 'pm') {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'ช่วงเวลาไม่ถูกต้อง (ต้องเป็น full, am หรือ pm)',
      includedDates: [],
      skippedDates: []
    };
  }

  var groupType = String(qeField_(category, 'GroupType', 'groupType', '')).toLowerCase();
  var allowHalfDay = qeBool_(qeField_(category, 'AllowHalfDay', 'allowHalfDay', false));
  var countsHolidays = qeBool_(qeField_(category, 'CountsHolidays', 'countsHolidays', false));
  var dayRule = String(qeField_(category, 'DayRule', 'dayRule', 'all')).toLowerCase();

  if (p !== 'full') {
    if (!allowHalfDay || groupType === 'shift') {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'รายการประเภทนี้ไม่รองรับการลงครึ่งวัน',
        includedDates: [],
        skippedDates: []
      };
    }
    if (startStr !== endStr) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'การลงครึ่งวัน (เช้า/บ่าย) สามารถเลือกได้ทีละ 1 วันเท่านั้น',
        includedDates: [],
        skippedDates: []
      };
    }
  }

  var holidayMap = qeNormalizeHolidayMap_(holidayInput);
  var includedDates = [];
  var skippedDates = [];

  for (var i = 0; i < spanDays; i++) {
    var cur = new Date(startDt.getTime() + i * 86400000);
    var iso = qeFormatIsoDate_(cur);
    var info = inspectCalendarDay_(iso, holidayMap);

    if (groupType === 'shift') {
      if (dayRule === 'workday' && info.isNonWorking) {
        skippedDates.push({
          date: iso,
          reason: 'SHIFT_WORKDAY_ONLY',
          label: info.isPublicHoliday ? 'วันหยุดราชการ (เวรนี้ลงเฉพาะวันทำการ)' : 'เสาร์–อาทิตย์ (เวรนี้ลงเฉพาะวันทำการ)',
          holidayTitle: info.holidayTitle
        });
        continue;
      }
      if (dayRule === 'holiday' && !info.isNonWorking) {
        skippedDates.push({
          date: iso,
          reason: 'SHIFT_HOLIDAY_ONLY',
          label: 'วันทำการปกติ (เวรนี้ลงเฉพาะวันหยุดเสาร์–อาทิตย์และนักขัตฤกษ์)',
          holidayTitle: info.holidayTitle
        });
        continue;
      }
      includedDates.push(iso);
    } else {
      // Leave or Duty
      if (!countsHolidays && info.isNonWorking) {
        skippedDates.push({
          date: iso,
          reason: info.isPublicHoliday ? 'PUBLIC_HOLIDAY' : 'WEEKEND',
          label: info.isPublicHoliday
            ? ('วันหยุดราชการ' + (info.holidayTitle ? ': ' + info.holidayTitle : ''))
            : 'วันหยุดเสาร์–อาทิตย์',
          holidayTitle: info.holidayTitle
        });
        continue;
      }
      includedDates.push(iso);
    }
  }

  return {
    ok: true,
    code: 'OK',
    error: null,
    includedDates: includedDates,
    skippedDates: skippedDates
  };
}

/* =========================================================================
 * Same-Day Conflict Detection (Hard Blocks vs Soft Warnings)
 * ========================================================================= */

function evaluateConflicts_(existingBookings, userId, date, category, period, excludeBookingId) {
  var list = Array.isArray(existingBookings) ? existingBookings : [];
  var uid = String(userId || '');
  var d = String(date || '');
  var p = String(period || 'full').toLowerCase();
  var exId = excludeBookingId ? String(excludeBookingId) : '';
  var groupType = String(qeField_(category, 'GroupType', 'groupType', '')).toLowerCase();
  var catId = String(qeField_(category, 'CategoryID', 'categoryId', ''));
  var catScope = String(qeField_(category, 'BaseCategoryID', 'baseCategoryId', '') || catId).trim();

  var hardErrors = [];
  var softWarnings = [];

  for (var i = 0; i < list.length; i++) {
    var b = list[i];
    if (!b) continue;
    var bStatus = String(qeField_(b, 'QueueStatus', 'queueStatus', '')).toLowerCase();
    if (bStatus === 'cancelled') continue;

    var bId = String(qeField_(b, 'BookingID', 'bookingId', ''));
    if (exId && bId === exId) continue;

    if (String(qeField_(b, 'UserID', 'userId', '')) !== uid) continue;
    if (String(qeField_(b, 'Date', 'date', '')) !== d) continue;

    var bGroup = String(qeField_(b, 'GroupType', 'groupType', '')).toLowerCase();
    var bCatId = String(qeField_(b, 'CategoryID', 'categoryId', ''));
    var bPeriod = String(qeField_(b, 'Period', 'period', 'full')).toLowerCase();

    if (groupType === 'shift') {
      if (bGroup === 'shift') {
        var isSameShift = bCatId === catId || (catScope && (bCatId === catScope || bCatId.indexOf(catScope + '__') === 0));
        if (isSameShift) {
          hardErrors.push({
            code: 'DUPLICATE_SHIFT',
            date: d,
            message: 'คุณลงเวรประเภทนี้ในวันที่ ' + d + ' แล้ว ไม่สามารถลงเวรประเภทเดิมซ้ำในวันเดียวกันได้'
          });
        }
        // Multiple distinct shift types on the same day are explicitly allowed!
      } else if (bGroup === 'leave' || bGroup === 'duty') {
        softWarnings.push({
          code: 'SHIFT_OVERLAPS_ABSENCE',
          date: d,
          existingBookingId: bId,
          existingGroupType: bGroup,
          existingPeriod: bPeriod,
          message: 'วันที่ ' + d + ' คุณมีรายการ' + (bGroup === 'leave' ? 'ลา' : 'ไปราชการ/ประชุม/อบรม') + 'อยู่แล้ว กรุณาตรวจสอบก่อนยืนยันลงเวร'
        });
      }
    } else {
      // New booking is leave or duty
      if (bGroup === 'leave' || bGroup === 'duty') {
        var overlaps = p === 'full' || bPeriod === 'full' || p === bPeriod;
        if (overlaps) {
          hardErrors.push({
            code: 'OVERLAPPING_ABSENCE',
            date: d,
            existingBookingId: bId,
            message: 'วันที่ ' + d + ' คุณมีรายการลาหรือไปราชการในช่วงเวลานี้อยู่แล้ว (สามารถลงครึ่งเช้าคู่กับครึ่งบ่ายได้เท่านั้น)'
          });
        }
      } else if (bGroup === 'shift') {
        softWarnings.push({
          code: 'ABSENCE_OVERLAPS_SHIFT',
          date: d,
          existingBookingId: bId,
          existingCategoryId: bCatId,
          message: 'วันที่ ' + d + ' คุณมีรายการเวรอยู่แล้ว กรุณาตรวจสอบก่อนยืนยัน'
        });
      }
    }
  }

  return {
    ok: hardErrors.length === 0,
    hardErrors: hardErrors,
    softWarnings: softWarnings
  };
}

/* =========================================================================
 * Effective Quota Resolution (SpecificDate Override > Department Default)
 * ========================================================================= */

function resolveEffectiveLimit_(quotas, deptId, date, scopeKey) {
  var list = Array.isArray(quotas) ? quotas : [];
  var targetDept = String(deptId || '');
  var targetDate = String(date || '');
  var targetScope = qeNormalizeScope_(scopeKey);

  if (!targetScope) {
    return { limit: Infinity, isOverride: false, reason: '', configured: true };
  }

  var defaultRow = null;
  var overrideRow = null;

  for (var i = 0; i < list.length; i++) {
    var q = list[i];
    if (!q) continue;
    if (String(qeField_(q, 'DepartmentID', 'departmentId', '')) !== targetDept) continue;
    if (qeNormalizeScope_(qeField_(q, 'ScopeKey', 'scopeKey', '')) !== targetScope) continue;

    var specDate = String(qeField_(q, 'SpecificDate', 'specificDate', '')).trim();
    if (specDate && specDate === targetDate) {
      overrideRow = q;
    } else if (!specDate) {
      defaultRow = q;
    }
  }

  if (overrideRow) {
    return {
      limit: parseInt(qeField_(overrideRow, 'DailyLimit', 'dailyLimit', 0), 10),
      isOverride: true,
      reason: String(qeField_(overrideRow, 'Reason', 'reason', '')),
      configured: true
    };
  }
  if (defaultRow) {
    return {
      limit: parseInt(qeField_(defaultRow, 'DailyLimit', 'dailyLimit', 0), 10),
      isOverride: false,
      reason: '',
      configured: true
    };
  }
  return { limit: 0, isOverride: false, reason: '', configured: false };
}

/* =========================================================================
 * Core Queue Engine: FIFO Ordering, Grandfathering & Auto-Promotion
 * ========================================================================= */

function qeCompareBookingsFifo_(a, b) {
  var ta = String(qeField_(a, 'QueueTimestamp', 'queueTimestamp', ''));
  var tb = String(qeField_(b, 'QueueTimestamp', 'queueTimestamp', ''));
  if (ta < tb) return -1;
  if (ta > tb) return 1;
  var ia = String(qeField_(a, 'BookingID', 'bookingId', ''));
  var ib = String(qeField_(b, 'BookingID', 'bookingId', ''));
  if (ia < ib) return -1;
  if (ia > ib) return 1;
  return 0;
}

/**
 * Recomputes queue statuses and positions for a single (deptId, date, scopeKey).
 * Rules:
 * - Active rows sorted by QueueTimestamp ASC, BookingID ASC.
 * - Existing 'confirmed' rows are NEVER demoted when effectiveLimit decreases (Grandfathered).
 * - When open slots exist (confirmedCount < effectiveLimit), non-confirmed rows ('standby' or
 *   newly-created 'pending'/'') are confirmed in FIFO order.
 * - Rows that transition from 'standby' -> 'confirmed' are returned in promotedBookings[].
 * - Confirmed rows receive QueuePosition 1..K; Standby rows receive QueuePosition 1..M.
 */
function recomputeQueueForDateScope_(allBookings, deptId, date, scopeKey, effectiveLimit) {
  var list = Array.isArray(allBookings) ? allBookings : [];
  var targetDept = String(deptId || '');
  var targetDate = String(date || '');
  var targetScope = qeNormalizeScope_(scopeKey);
  var limit = Math.max(0, Number(effectiveLimit) || 0);

  if (!targetScope) {
    return {
      scopeRows: [],
      changedRows: [],
      promotedBookings: [],
      confirmedCount: 0,
      standbyCount: 0
    };
  }

  var activeRows = [];
  for (var i = 0; i < list.length; i++) {
    var b = list[i];
    if (!b) continue;
    var st = String(qeField_(b, 'QueueStatus', 'queueStatus', '')).toLowerCase();
    if (st === 'cancelled') continue;
    if (String(qeField_(b, 'DepartmentID', 'departmentId', '')) !== targetDept) continue;
    if (String(qeField_(b, 'Date', 'date', '')) !== targetDate) continue;
    if (qeNormalizeScope_(qeField_(b, 'QuotaScopeKey', 'quotaScopeKey', '')) !== targetScope) continue;
    activeRows.push(b);
  }

  activeRows.sort(qeCompareBookingsFifo_);

  // Partition already-confirmed rows (grandfathered — NEVER demoted) vs eligible queue rows
  var confirmed = [];
  var candidates = [];
  var prevStateById = {};

  for (var j = 0; j < activeRows.length; j++) {
    var row = activeRows[j];
    var id = String(qeField_(row, 'BookingID', 'bookingId', ''));
    var prevStatus = String(qeField_(row, 'QueueStatus', 'queueStatus', '')).toLowerCase();
    var prevPos = parseInt(qeField_(row, 'QueuePosition', 'queuePosition', 0), 10) || 0;
    prevStateById[id] = { status: prevStatus, position: prevPos };

    if (prevStatus === 'confirmed') {
      confirmed.push(row);
    } else {
      candidates.push(row);
    }
  }

  // Fill open slots in strict FIFO order
  var openSlots = Math.max(0, limit - confirmed.length);
  var standby = [];
  var promotedBookings = [];

  for (var k = 0; k < candidates.length; k++) {
    var cand = candidates[k];
    var candId = String(qeField_(cand, 'BookingID', 'bookingId', ''));
    if (openSlots > 0) {
      confirmed.push(cand);
      openSlots--;
      if (prevStateById[candId].status === 'standby') {
        promotedBookings.push(cand);
      }
    } else {
      standby.push(cand);
    }
  }

  // Re-sort confirmed and standby independently by FIFO for clean sequential positions
  confirmed.sort(qeCompareBookingsFifo_);
  standby.sort(qeCompareBookingsFifo_);

  var changedRows = [];
  var scopeRows = [];

  for (var c = 0; c < confirmed.length; c++) {
    var cRow = confirmed[c];
    var cId = String(qeField_(cRow, 'BookingID', 'bookingId', ''));
    var newPos = c + 1;
    var cPrev = prevStateById[cId];
    cRow.QueueStatus = 'confirmed';
    cRow.QueuePosition = newPos;
    scopeRows.push(cRow);
    if (cPrev.status !== 'confirmed' || cPrev.position !== newPos) {
      changedRows.push(cRow);
    }
  }

  for (var s = 0; s < standby.length; s++) {
    var sRow = standby[s];
    var sId = String(qeField_(sRow, 'BookingID', 'bookingId', ''));
    var sPos = s + 1;
    var sPrev = prevStateById[sId];
    sRow.QueueStatus = 'standby';
    sRow.QueuePosition = sPos;
    scopeRows.push(sRow);
    if (sPrev.status !== 'standby' || sPrev.position !== sPos) {
      changedRows.push(sRow);
    }
  }

  return {
    scopeRows: scopeRows,
    changedRows: changedRows,
    promotedBookings: promotedBookings,
    confirmedCount: confirmed.length,
    standbyCount: standby.length
  };
}

/* =========================================================================
 * Edit Booking Planner (Same-Date Preserves QueueTimestamp vs Date-Move Requeues)
 * ========================================================================= */

/**
 * Pure planner for bookings.update:
 * - Same Date + same QuotaScopeKey: preserves QueueTimestamp, QueueStatus, QueuePosition 100%!
 * - Same Date + different QuotaScopeKey: preserves QueueTimestamp, recomputes old & new scopes.
 * - Different Date: sets QueueTimestamp = nowIso, recomputes BOTH old date (auto-promoting
 *   standby) AND new date (placing moved booking at the tail of the new date).
 */
function planBookingEdit_(allBookings, bookingId, updates, categoriesById, quotas, holidayInput, nowIso) {
  var list = Array.isArray(allBookings) ? allBookings : [];
  var targetId = String(bookingId || '');
  var existing = null;
  var existingIdx = -1;

  for (var i = 0; i < list.length; i++) {
    if (String(qeField_(list[i], 'BookingID', 'bookingId', '')) === targetId) {
      existing = list[i];
      existingIdx = i;
      break;
    }
  }

  if (!existing) {
    return { ok: false, code: 'NOT_FOUND', error: 'ไม่พบรายการที่ต้องการแก้ไข' };
  }
  if (String(existing.QueueStatus).toLowerCase() === 'cancelled') {
    return { ok: false, code: 'VALIDATION_ERROR', error: 'ไม่สามารถแก้ไขรายการที่ถูกยกเลิกไปแล้วได้' };
  }

  var oldDate = String(existing.Date);
  var oldCatId = String(existing.CategoryID);
  var oldPeriod = String(existing.Period || 'full');
  var oldScopeKey = qeNormalizeScope_(existing.QuotaScopeKey);
  var deptId = String(existing.DepartmentID);
  var userId = String(existing.UserID);

  var newDate = updates && updates.date ? String(updates.date).trim() : oldDate;
  var newCatId = updates && updates.categoryId ? String(updates.categoryId).trim() : oldCatId;
  var newPeriod = updates && updates.period ? String(updates.period).trim().toLowerCase() : oldPeriod;
  var newNote = updates && typeof updates.note !== 'undefined' ? String(updates.note) : String(existing.Note || '');

  var newCategory = categoriesById[newCatId];
  if (!newCategory) {
    return { ok: false, code: 'NOT_FOUND', error: 'ไม่พบประเภทเวรหรือการลาที่เลือก' };
  }

  // Validate new date & period against category rules and holidays
  var rangeCheck = expandDateRange_(newDate, newDate, newCategory, holidayInput, newPeriod);
  if (!rangeCheck.ok) {
    return { ok: false, code: rangeCheck.code, error: rangeCheck.error };
  }
  if (rangeCheck.includedDates.length === 0) {
    var skipReason = rangeCheck.skippedDates[0] ? rangeCheck.skippedDates[0].label : 'วันที่เลือกไม่ตรงเงื่อนไขของรายการประเภทนี้';
    return { ok: false, code: 'VALIDATION_ERROR', error: skipReason };
  }

  // Validate conflicts on new date (excluding self)
  var conflict = evaluateConflicts_(list, userId, newDate, newCategory, newPeriod, targetId);
  if (!conflict.ok) {
    return {
      ok: false,
      code: 'CONFLICT',
      error: conflict.hardErrors[0].message,
      hardErrors: conflict.hardErrors,
      softWarnings: conflict.softWarnings
    };
  }

  var newGroupType = String(qeField_(newCategory, 'GroupType', 'groupType', '')).toLowerCase();
  var newScopeKey = getQuotaScopeKey_(newCategory);
  var newStatWeight = computeStatWeight_(newGroupType, newPeriod);
  var dateChanged = newDate !== oldDate;
  var scopeChanged = newScopeKey !== oldScopeKey;

  // Work on shallow-cloned booking array so callers get clean immutable diffs
  var working = [];
  for (var w = 0; w < list.length; w++) {
    working.push(qeCloneObj_(list[w]));
  }
  var edited = working[existingIdx];
  edited.CategoryID = newCatId;
  edited.GroupType = newGroupType;
  edited.Date = newDate;
  edited.Period = newPeriod;
  edited.StatWeight = newStatWeight;
  edited.QuotaScopeKey = newScopeKey;
  edited.Note = newNote;
  edited.UpdatedAt = nowIso || new Date().toISOString();

  var changedById = {};
  changedById[targetId] = edited;
  var promotedBookings = [];

  if (!dateChanged) {
    // SAME DATE: MUST preserve QueueTimestamp unchanged!
    if (!scopeChanged) {
      // Same date & same quota scope: keep QueueTimestamp, QueueStatus, QueuePosition untouched!
      if (!newScopeKey) {
        edited.QueueStatus = 'confirmed';
        edited.QueuePosition = 0;
      }
    } else {
      // Same date, quota scope changed (e.g., quota-consuming <-> non-quota, or shift A <-> shift B)
      if (oldScopeKey) {
        var oldLim = resolveEffectiveLimit_(quotas, deptId, oldDate, oldScopeKey).limit;
        var oldRes = recomputeQueueForDateScope_(working, deptId, oldDate, oldScopeKey, oldLim);
        for (var oc = 0; oc < oldRes.changedRows.length; oc++) {
          changedById[oldRes.changedRows[oc].BookingID] = oldRes.changedRows[oc];
        }
        promotedBookings = promotedBookings.concat(oldRes.promotedBookings);
      }
      if (newScopeKey) {
        // Entering a new quota scope on the same date -> evaluate cleanly (do not grandfather into a different pool!)
        edited.QueueStatus = 'pending';
        edited.QueuePosition = 0;
        var newLimSame = resolveEffectiveLimit_(quotas, deptId, newDate, newScopeKey).limit;
        var newResSame = recomputeQueueForDateScope_(working, deptId, newDate, newScopeKey, newLimSame);
        for (var nc = 0; nc < newResSame.changedRows.length; nc++) {
          changedById[newResSame.changedRows[nc].BookingID] = newResSame.changedRows[nc];
        }
        promotedBookings = promotedBookings.concat(newResSame.promotedBookings);
      } else {
        edited.QueueStatus = 'confirmed';
        edited.QueuePosition = 0;
      }
    }
  } else {
    // DATE CHANGED: reset QueueTimestamp = now() and recompute BOTH old date and new date!
    edited.QueueTimestamp = nowIso || new Date().toISOString();
    if (newScopeKey) {
      edited.QueueStatus = 'pending';
      edited.QueuePosition = 0;
    } else {
      edited.QueueStatus = 'confirmed';
      edited.QueuePosition = 0;
    }

    // 1. Recompute OLD date (auto-promotes standby if slot freed)
    if (oldScopeKey) {
      var oldDateLim = resolveEffectiveLimit_(quotas, deptId, oldDate, oldScopeKey).limit;
      var oldDateRes = recomputeQueueForDateScope_(working, deptId, oldDate, oldScopeKey, oldDateLim);
      for (var m1 = 0; m1 < oldDateRes.changedRows.length; m1++) {
        changedById[oldDateRes.changedRows[m1].BookingID] = oldDateRes.changedRows[m1];
      }
      promotedBookings = promotedBookings.concat(oldDateRes.promotedBookings);
    }

    // 2. Recompute NEW date (places moved booking at tail)
    if (newScopeKey) {
      var newDateLim = resolveEffectiveLimit_(quotas, deptId, newDate, newScopeKey).limit;
      var newDateRes = recomputeQueueForDateScope_(working, deptId, newDate, newScopeKey, newDateLim);
      for (var m2 = 0; m2 < newDateRes.changedRows.length; m2++) {
        changedById[newDateRes.changedRows[m2].BookingID] = newDateRes.changedRows[m2];
      }
      promotedBookings = promotedBookings.concat(newDateRes.promotedBookings);
    }
  }

  var changedRows = [];
  for (var cid in changedById) {
    if (Object.prototype.hasOwnProperty.call(changedById, cid)) {
      changedRows.push(changedById[cid]);
    }
  }

  return {
    ok: true,
    code: 'OK',
    updatedBooking: edited,
    changedRows: changedRows,
    promotedBookings: promotedBookings,
    softWarnings: conflict.softWarnings,
    dateChanged: dateChanged,
    scopeChanged: scopeChanged
  };
}

/* =========================================================================
 * Pre-Save Preview Simulator (Read-Only, Zero Side Effects)
 * ========================================================================= */

function previewBookings_(params) {
  var startDate = params.startDate;
  var endDate = params.endDate || params.startDate;
  var category = params.category;
  var period = params.period || 'full';
  var userId = String(params.userId || '');
  var deptId = String(params.deptId || '');
  var existingBookings = Array.isArray(params.existingBookings) ? params.existingBookings : [];
  var quotas = Array.isArray(params.quotas) ? params.quotas : [];
  var holidayInput = params.holidays || {};
  var excludeBookingId = params.excludeBookingId || '';

  var expanded = expandDateRange_(startDate, endDate, category, holidayInput, period);
  if (!expanded.ok) {
    return {
      ok: false,
      code: expanded.code,
      error: expanded.error,
      days: [],
      hasHardErrors: true,
      hasSoftWarnings: false,
      totalIncluded: 0,
      totalSkipped: 0,
      totalStatWeight: 0
    };
  }

  var groupType = String(qeField_(category, 'GroupType', 'groupType', '')).toLowerCase();
  var scopeKey = getQuotaScopeKey_(category);
  var statWeight = computeStatWeight_(groupType, period);

  var skippedByDate = {};
  for (var s = 0; s < expanded.skippedDates.length; s++) {
    skippedByDate[expanded.skippedDates[s].date] = expanded.skippedDates[s];
  }

  var includedSet = {};
  for (var inc = 0; inc < expanded.includedDates.length; inc++) {
    includedSet[expanded.includedDates[inc]] = true;
  }

  var startDt = qeParseIsoDate_(startDate);
  var endDt = qeParseIsoDate_(endDate);
  var spanDays = Math.round((endDt.getTime() - startDt.getTime()) / 86400000) + 1;

  var days = [];
  var hasHardErrors = false;
  var hasSoftWarnings = false;
  var totalStatWeight = 0;

  for (var i = 0; i < spanDays; i++) {
    var dIso = qeFormatIsoDate_(new Date(startDt.getTime() + i * 86400000));
    if (skippedByDate[dIso]) {
      var sk = skippedByDate[dIso];
      days.push({
        date: dIso,
        willBeIncluded: false,
        skipReason: sk.reason,
        skipLabel: sk.label,
        holidayTitle: sk.holidayTitle || '',
        predictedStatus: 'skipped',
        predictedPosition: 0,
        effectiveLimit: null,
        confirmedCount: 0,
        statWeight: 0,
        hardErrors: [],
        softWarnings: []
      });
      continue;
    }

    var conflict = evaluateConflicts_(existingBookings, userId, dIso, category, period, excludeBookingId);
    if (conflict.hardErrors.length > 0) hasHardErrors = true;
    if (conflict.softWarnings.length > 0) hasSoftWarnings = true;

    var predictedStatus = 'confirmed';
    var predictedPosition = 0;
    var effectiveLimit = null;
    var confirmedCount = 0;
    var isOverride = false;
    var overrideReason = '';

    if (scopeKey) {
      var limInfo = resolveEffectiveLimit_(quotas, deptId, dIso, scopeKey);
      effectiveLimit = limInfo.limit;
      isOverride = limInfo.isOverride;
      overrideReason = limInfo.reason;

      // Simulate adding a candidate row at the tail without mutating existingBookings
      var simBookings = [];
      for (var b = 0; b < existingBookings.length; b++) {
        var row = existingBookings[b];
        if (!row) continue;
        if (excludeBookingId && String(qeField_(row, 'BookingID', 'bookingId', '')) === String(excludeBookingId)) continue;
        if (String(qeField_(row, 'Date', 'date', '')) !== dIso) continue;
        if (String(qeField_(row, 'DepartmentID', 'departmentId', '')) !== deptId) continue;
        if (qeNormalizeScope_(qeField_(row, 'QuotaScopeKey', 'quotaScopeKey', '')) !== scopeKey) continue;
        if (String(qeField_(row, 'QueueStatus', 'queueStatus', '')).toLowerCase() === 'cancelled') continue;
        simBookings.push(qeCloneObj_(row));
      }

      var candidate = {
        BookingID: '__preview__',
        DepartmentID: deptId,
        UserID: userId,
        Date: dIso,
        QuotaScopeKey: scopeKey,
        QueueStatus: 'pending',
        QueuePosition: 0,
        QueueTimestamp: '9999-12-31T23:59:59.999Z'
      };
      simBookings.push(candidate);

      var sim = recomputeQueueForDateScope_(simBookings, deptId, dIso, scopeKey, effectiveLimit);
      predictedStatus = candidate.QueueStatus;
      predictedPosition = candidate.QueuePosition;
      confirmedCount = sim.confirmedCount - (predictedStatus === 'confirmed' ? 1 : 0);
    }

    totalStatWeight = qeRound1_(totalStatWeight + statWeight);

    days.push({
      date: dIso,
      willBeIncluded: true,
      skipReason: null,
      skipLabel: '',
      holidayTitle: '',
      predictedStatus: predictedStatus,
      predictedPosition: predictedPosition,
      effectiveLimit: effectiveLimit,
      isQuotaOverride: isOverride,
      overrideReason: overrideReason,
      confirmedCount: confirmedCount,
      statWeight: statWeight,
      hardErrors: conflict.hardErrors,
      softWarnings: conflict.softWarnings
    });
  }

  return {
    ok: true,
    code: 'OK',
    error: null,
    days: days,
    hasHardErrors: hasHardErrors,
    hasSoftWarnings: hasSoftWarnings,
    totalIncluded: expanded.includedDates.length,
    totalSkipped: expanded.skippedDates.length,
    totalStatWeight: totalStatWeight
  };
}

/* =========================================================================
 * Daily Remaining Headcount Calculator
 * ========================================================================= */

/**
 * Remaining(D) = Active members with CountsInHeadcount=true
 *                - sum_u min(1, confirmed leave/duty StatWeight on date D)
 * Note: Standby & cancelled rows are NOT subtracted; shift rows are NOT subtracted.
 */
function computeRemainingHeadcount_(members, bookings, date) {
  var memberList = Array.isArray(members) ? members : [];
  var bookingList = Array.isArray(bookings) ? bookings : [];
  var targetDate = String(date || '');

  var countedUsers = {};
  var totalHeadcount = 0;

  for (var i = 0; i < memberList.length; i++) {
    var m = memberList[i];
    if (!m) continue;
    var status = String(qeField_(m, 'Status', 'status', '')).toLowerCase();
    var counts = qeBool_(qeField_(m, 'CountsInHeadcount', 'countsInHeadcount', true));
    if (status === 'active' && counts) {
      var uid = String(qeField_(m, 'UserID', 'userId', ''));
      if (uid && !countedUsers[uid]) {
        countedUsers[uid] = true;
        totalHeadcount++;
      }
    }
  }

  var userAbsence = {};
  for (var j = 0; j < bookingList.length; j++) {
    var b = bookingList[j];
    if (!b) continue;
    if (String(qeField_(b, 'Date', 'date', '')) !== targetDate) continue;
    var qStatus = String(qeField_(b, 'QueueStatus', 'queueStatus', '')).toLowerCase();
    if (qStatus !== 'confirmed') continue;

    var gt = String(qeField_(b, 'GroupType', 'groupType', '')).toLowerCase();
    if (gt !== 'leave' && gt !== 'duty') continue;

    var bUid = String(qeField_(b, 'UserID', 'userId', ''));
    if (!countedUsers[bUid]) continue;

    var rawWeight = qeField_(b, 'StatWeight', 'statWeight', null);
    var weight = (rawWeight !== null && rawWeight !== '' && !isNaN(Number(rawWeight)))
      ? Number(rawWeight)
      : computeStatWeight_(gt, qeField_(b, 'Period', 'period', 'full'));

    userAbsence[bUid] = (userAbsence[bUid] || 0) + weight;
  }

  var absentWeight = 0;
  for (var u in userAbsence) {
    if (Object.prototype.hasOwnProperty.call(userAbsence, u)) {
      absentWeight += Math.min(1, userAbsence[u]);
    }
  }
  absentWeight = qeRound1_(absentWeight);

  return {
    totalHeadcount: totalHeadcount,
    absentWeight: absentWeight,
    remaining: Math.max(0, qeRound1_(totalHeadcount - absentWeight))
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    getQuotaScopeKey_: getQuotaScopeKey_,
    computeStatWeight_: computeStatWeight_,
    inspectCalendarDay_: inspectCalendarDay_,
    expandDateRange_: expandDateRange_,
    evaluateConflicts_: evaluateConflicts_,
    resolveEffectiveLimit_: resolveEffectiveLimit_,
    recomputeQueueForDateScope_: recomputeQueueForDateScope_,
    planBookingEdit_: planBookingEdit_,
    previewBookings_: previewBookings_,
    computeRemainingHeadcount_: computeRemainingHeadcount_
  };
}
