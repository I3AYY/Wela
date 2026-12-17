/**
 * Wela v1.0.0 — Unit Tests for Queue Engine & Thai Holidays Classifier
 * Directly tests gas/00_Config.gs, gas/04_QueueEngine.gs, and gas/05_Holidays_Triggers.gs
 *
 * Run: node --test tests/queueEngine.test.js
 */

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const cfg = require('../gas/00_Config.gs');
const qe = require('../gas/04_QueueEngine.gs');
const hol = require('../gas/05_Holidays_Triggers.gs');
const core = require('../gas/07_Handlers_Core.gs');

const categoriesById = Object.fromEntries(
  cfg.DEFAULT_CATEGORIES.map((c) => [c.CategoryID, c])
);

const SAMPLE_HOLIDAYS = [
  {
    HolidayID: 'h_ny',
    Date: '2027-01-01',
    Title: 'วันขึ้นปีใหม่',
    HolidayKind: 'public_holiday',
    IsNonWorkingDay: true,
    Source: 'google_sync',
    IsActive: true,
  },
  {
    HolidayID: 'h_songkran1',
    Date: '2027-04-13',
    Title: 'วันสงกรานต์',
    HolidayKind: 'public_holiday',
    IsNonWorkingDay: true,
    Source: 'google_sync',
    IsActive: true,
  },
  {
    HolidayID: 'h_xmas',
    Date: '2027-12-24', // Friday observance test
    Title: 'วันคริสต์มาสอีฟ',
    HolidayKind: 'observance',
    IsNonWorkingDay: false,
    Source: 'google_sync',
    IsActive: true,
  },
  {
    HolidayID: 'h_xmas_day',
    Date: '2028-12-25', // Monday Christmas 2028
    Title: 'วันคริสต์มาส',
    HolidayKind: 'observance',
    IsNonWorkingDay: false,
    Source: 'google_sync',
    IsActive: true,
  },
];

describe('Queue Engine — FIFO Ordering & Auto-Promotion', () => {
  it('assigns confirmed (1..limit) and standby (1..M) in strict FIFO order with BookingID tie-break', () => {
    const bookings = [
      {
        BookingID: 'b3',
        DepartmentID: 'dept_chem',
        UserID: 'u3',
        Date: '2027-02-10',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'pending',
        QueuePosition: 0,
        QueueTimestamp: '2027-01-10T09:00:00.000Z',
      },
      {
        BookingID: 'b2',
        DepartmentID: 'dept_chem',
        UserID: 'u2',
        Date: '2027-02-10',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'pending',
        QueuePosition: 0,
        QueueTimestamp: '2027-01-10T08:00:00.000Z',
      },
      {
        BookingID: 'b1',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        Date: '2027-02-10',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'pending',
        QueuePosition: 0,
        QueueTimestamp: '2027-01-10T08:00:00.000Z', // same timestamp as b2 -> b1 wins tie-break
      },
      {
        BookingID: 'b4',
        DepartmentID: 'dept_chem',
        UserID: 'u4',
        Date: '2027-02-10',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'pending',
        QueuePosition: 0,
        QueueTimestamp: '2027-01-10T10:00:00.000Z',
      },
    ];

    const res = qe.recomputeQueueForDateScope_(bookings, 'dept_chem', '2027-02-10', 'LEAVE_POOL', 2);
    assert.equal(res.confirmedCount, 2);
    assert.equal(res.standbyCount, 2);

    const byId = Object.fromEntries(bookings.map((b) => [b.BookingID, b]));
    assert.equal(byId.b1.QueueStatus, 'confirmed');
    assert.equal(byId.b1.QueuePosition, 1);
    assert.equal(byId.b2.QueueStatus, 'confirmed');
    assert.equal(byId.b2.QueuePosition, 2);
    assert.equal(byId.b3.QueueStatus, 'standby');
    assert.equal(byId.b3.QueuePosition, 1);
    assert.equal(byId.b4.QueueStatus, 'standby');
    assert.equal(byId.b4.QueuePosition, 2);
  });

  it('auto-promotes standby #1 to confirmed on cancel and shifts standby #2 to #1', () => {
    const bookings = [
      {
        BookingID: 'b1',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        Date: '2027-02-10',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'cancelled', // cancelled confirmed booking
        QueuePosition: 1,
        QueueTimestamp: '2027-01-10T08:00:00.000Z',
      },
      {
        BookingID: 'b2',
        DepartmentID: 'dept_chem',
        UserID: 'u2',
        Date: '2027-02-10',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'confirmed',
        QueuePosition: 2,
        QueueTimestamp: '2027-01-10T08:05:00.000Z',
      },
      {
        BookingID: 'b3',
        DepartmentID: 'dept_chem',
        UserID: 'u3',
        Date: '2027-02-10',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'standby',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-10T09:00:00.000Z',
      },
      {
        BookingID: 'b4',
        DepartmentID: 'dept_chem',
        UserID: 'u4',
        Date: '2027-02-10',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'standby',
        QueuePosition: 2,
        QueueTimestamp: '2027-01-10T10:00:00.000Z',
      },
    ];

    const res = qe.recomputeQueueForDateScope_(bookings, 'dept_chem', '2027-02-10', 'LEAVE_POOL', 2);
    assert.equal(res.promotedBookings.length, 1);
    assert.equal(res.promotedBookings[0].BookingID, 'b3');

    const byId = Object.fromEntries(bookings.map((b) => [b.BookingID, b]));
    assert.equal(byId.b2.QueueStatus, 'confirmed');
    assert.equal(byId.b2.QueuePosition, 1);
    assert.equal(byId.b3.QueueStatus, 'confirmed');
    assert.equal(byId.b3.QueuePosition, 2);
    assert.equal(byId.b4.QueueStatus, 'standby');
    assert.equal(byId.b4.QueuePosition, 1);
  });

  it('promotes standby on quota increase and grandfathers confirmed rows on quota decrease (never demotes)', () => {
    const bookings = [
      {
        BookingID: 'b1',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        Date: '2027-02-12',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'confirmed',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-01T08:00:00.000Z',
      },
      {
        BookingID: 'b2',
        DepartmentID: 'dept_chem',
        UserID: 'u2',
        Date: '2027-02-12',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'confirmed',
        QueuePosition: 2,
        QueueTimestamp: '2027-01-01T08:10:00.000Z',
      },
      {
        BookingID: 'b3',
        DepartmentID: 'dept_chem',
        UserID: 'u3',
        Date: '2027-02-12',
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'standby',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-01T09:00:00.000Z',
      },
    ];

    // Quota increase 2 -> 3 promotes b3
    const inc = qe.recomputeQueueForDateScope_(bookings, 'dept_chem', '2027-02-12', 'LEAVE_POOL', 3);
    assert.equal(inc.promotedBookings.length, 1);
    assert.equal(inc.promotedBookings[0].BookingID, 'b3');
    assert.equal(inc.confirmedCount, 3);

    // Quota decrease 3 -> 1 MUST grandfather all 3 confirmed rows (NEVER demote!)
    const dec = qe.recomputeQueueForDateScope_(bookings, 'dept_chem', '2027-02-12', 'LEAVE_POOL', 1);
    assert.equal(dec.confirmedCount, 3);
    assert.equal(dec.standbyCount, 0);
    assert.ok(bookings.every((b) => b.QueueStatus === 'confirmed'));

    // New booking added after quota decrease goes to standby
    bookings.push({
      BookingID: 'b4',
      DepartmentID: 'dept_chem',
      UserID: 'u4',
      Date: '2027-02-12',
      QuotaScopeKey: 'LEAVE_POOL',
      QueueStatus: 'pending',
      QueuePosition: 0,
      QueueTimestamp: '2027-01-02T08:00:00.000Z',
    });
    const afterNew = qe.recomputeQueueForDateScope_(bookings, 'dept_chem', '2027-02-12', 'LEAVE_POOL', 1);
    assert.equal(afterNew.confirmedCount, 3);
    assert.equal(afterNew.standbyCount, 1);
    assert.equal(bookings[3].QueueStatus, 'standby');
    assert.equal(bookings[3].QueuePosition, 1);
  });
});

describe('Queue Engine — Same-Date Edit vs Date-Move Rules', () => {
  const quotas = [
    { DepartmentID: 'dept_chem', ScopeKey: 'LEAVE_POOL', SpecificDate: '', DailyLimit: 1 },
  ];

  it('preserves QueueTimestamp and QueuePosition 100% when editing leave type on SAME date', () => {
    const bookings = [
      {
        BookingID: 'b1',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        GroupType: 'leave',
        CategoryID: 'leave_personal',
        Date: '2027-03-15',
        Period: 'full',
        StatWeight: 1,
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'confirmed',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-15T07:00:00.000Z',
        Note: 'ธุระส่วนตัว',
      },
      {
        BookingID: 'b2',
        DepartmentID: 'dept_chem',
        UserID: 'u2',
        GroupType: 'leave',
        CategoryID: 'leave_annual',
        Date: '2027-03-15',
        Period: 'full',
        StatWeight: 1,
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'standby',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-15T08:00:00.000Z',
        Note: '',
      },
    ];

    const plan = qe.planBookingEdit_(
      bookings,
      'b1',
      { categoryId: 'leave_annual', date: '2027-03-15', period: 'full', note: 'เปลี่ยนเป็นลาพักผ่อน' },
      categoriesById,
      quotas,
      SAMPLE_HOLIDAYS,
      '2027-02-01T12:00:00.000Z'
    );

    assert.equal(plan.ok, true);
    assert.equal(plan.dateChanged, false);
    assert.equal(plan.scopeChanged, false);
    assert.equal(plan.updatedBooking.CategoryID, 'leave_annual');
    assert.equal(plan.updatedBooking.QueueTimestamp, '2027-01-15T07:00:00.000Z');
    assert.equal(plan.updatedBooking.QueueStatus, 'confirmed');
    assert.equal(plan.updatedBooking.QueuePosition, 1);
    assert.equal(plan.promotedBookings.length, 0);
  });

  it('moves booking to tail of NEW date AND auto-promotes standby on OLD date when date changes', () => {
    const bookings = [
      {
        BookingID: 'b1',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        GroupType: 'leave',
        CategoryID: 'leave_annual',
        Date: '2027-03-15',
        Period: 'full',
        StatWeight: 1,
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'confirmed',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-15T07:00:00.000Z',
        Note: '',
      },
      {
        BookingID: 'b2',
        DepartmentID: 'dept_chem',
        UserID: 'u2',
        GroupType: 'leave',
        CategoryID: 'leave_annual',
        Date: '2027-03-15',
        Period: 'full',
        StatWeight: 1,
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'standby',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-15T08:00:00.000Z',
        Note: '',
      },
      {
        BookingID: 'b3',
        DepartmentID: 'dept_chem',
        UserID: 'u3',
        GroupType: 'leave',
        CategoryID: 'leave_sick',
        Date: '2027-03-16',
        Period: 'full',
        StatWeight: 1,
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'confirmed',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-20T09:00:00.000Z',
        Note: '',
      },
    ];

    const moveTime = '2027-02-01T12:34:56.000Z';
    const plan = qe.planBookingEdit_(
      bookings,
      'b1',
      { date: '2027-03-16' },
      categoriesById,
      quotas,
      SAMPLE_HOLIDAYS,
      moveTime
    );

    assert.equal(plan.ok, true);
    assert.equal(plan.dateChanged, true);
    // Moved booking gets new QueueTimestamp and lands at tail (standby #1 because b3 already fills limit=1)
    assert.equal(plan.updatedBooking.Date, '2027-03-16');
    assert.equal(plan.updatedBooking.QueueTimestamp, moveTime);
    assert.equal(plan.updatedBooking.QueueStatus, 'standby');
    assert.equal(plan.updatedBooking.QueuePosition, 1);

    // Standby b2 on OLD date (2027-03-15) MUST be auto-promoted!
    assert.equal(plan.promotedBookings.length, 1);
    assert.equal(plan.promotedBookings[0].BookingID, 'b2');
    assert.equal(plan.promotedBookings[0].QueueStatus, 'confirmed');
    assert.equal(plan.promotedBookings[0].QueuePosition, 1);
  });
});

describe('Queue Engine — Half-Day Leave, Official Duty & Remaining Headcount', () => {
  it('half-day leave (am/pm) consumes 1 daily quota slot, counts 0.5 stat weight, and deducts 0.5 headcount (max 1.0/user/day)', () => {
    const leaveAnnual = categoriesById.leave_annual;
    assert.equal(qe.getQuotaScopeKey_(leaveAnnual), 'LEAVE_POOL');
    assert.equal(qe.computeStatWeight_('leave', 'am'), 0.5);
    assert.equal(qe.computeStatWeight_('leave', 'pm'), 0.5);
    assert.equal(qe.computeStatWeight_('leave', 'full'), 1);

    const quotas = [{ DepartmentID: 'dept_chem', ScopeKey: 'LEAVE_POOL', SpecificDate: '', DailyLimit: 1 }];
    const existing = [
      {
        BookingID: 'b_am',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        GroupType: 'leave',
        CategoryID: 'leave_annual',
        Date: '2027-02-15',
        Period: 'am',
        StatWeight: 0.5,
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'confirmed',
        QueuePosition: 1,
        QueueTimestamp: '2027-01-10T08:00:00.000Z',
      },
    ];

    // Second user booking on same day hits standby because half-day consumed the 1 quota slot
    const prev = qe.previewBookings_({
      startDate: '2027-02-15',
      endDate: '2027-02-15',
      category: leaveAnnual,
      period: 'pm',
      userId: 'u2',
      deptId: 'dept_chem',
      existingBookings: existing,
      quotas,
      holidays: SAMPLE_HOLIDAYS,
    });
    assert.equal(prev.ok, true);
    assert.equal(prev.days[0].predictedStatus, 'standby');
    assert.equal(prev.days[0].statWeight, 0.5);

    // Remaining headcount calculation
    const members = [
      { UserID: 'u1', Status: 'active', CountsInHeadcount: true },
      { UserID: 'u2', Status: 'active', CountsInHeadcount: true },
      { UserID: 'u3', Status: 'active', CountsInHeadcount: true },
      { UserID: 'u_admin', Status: 'active', CountsInHeadcount: false }, // executive admin excluded
      { UserID: 'u_susp', Status: 'suspended', CountsInHeadcount: true }, // suspended excluded
    ];

    const hc1 = qe.computeRemainingHeadcount_(members, existing, '2027-02-15');
    assert.equal(hc1.totalHeadcount, 3);
    assert.equal(hc1.absentWeight, 0.5);
    assert.equal(hc1.remaining, 2.5);

    // Same user with am + pm confirmed + extra overlapping row is capped at max 1.0/user/day; standby NOT deducted
    const combined = [
      ...existing,
      {
        BookingID: 'b_pm',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        GroupType: 'leave',
        CategoryID: 'leave_personal',
        Date: '2027-02-15',
        Period: 'pm',
        StatWeight: 0.5,
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'confirmed',
        QueuePosition: 2,
      },
      {
        BookingID: 'b_extra',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        GroupType: 'duty',
        CategoryID: 'duty_meeting',
        Date: '2027-02-15',
        Period: 'pm',
        StatWeight: 0.5,
        QuotaScopeKey: '',
        QueueStatus: 'confirmed',
        QueuePosition: 0,
      },
      {
        BookingID: 'b_standby',
        DepartmentID: 'dept_chem',
        UserID: 'u2',
        GroupType: 'leave',
        CategoryID: 'leave_annual',
        Date: '2027-02-15',
        Period: 'full',
        StatWeight: 1,
        QuotaScopeKey: 'LEAVE_POOL',
        QueueStatus: 'standby', // MUST NOT deduct from headcount
        QueuePosition: 1,
      },
    ];
    const hc2 = qe.computeRemainingHeadcount_(members, combined, '2027-02-15');
    assert.equal(hc2.totalHeadcount, 3);
    assert.equal(hc2.absentWeight, 1); // capped at 1.0 for u1; u2 standby ignored
    assert.equal(hc2.remaining, 2);
  });

  it('Official Duty (duty) skips leave quota & stays confirmed, while deducting remaining headcount', () => {
    const duty = categoriesById.duty_official;
    assert.equal(qe.getQuotaScopeKey_(duty), '');

    const quotas = [{ DepartmentID: 'dept_chem', ScopeKey: 'LEAVE_POOL', SpecificDate: '', DailyLimit: 0 }];
    const prev = qe.previewBookings_({
      startDate: '2027-02-16',
      endDate: '2027-02-16',
      category: duty,
      period: 'full',
      userId: 'u1',
      deptId: 'dept_chem',
      existingBookings: [],
      quotas,
      holidays: SAMPLE_HOLIDAYS,
    });
    assert.equal(prev.ok, true);
    assert.equal(prev.days[0].predictedStatus, 'confirmed');
    assert.equal(prev.days[0].effectiveLimit, null);

    const members = [
      { UserID: 'u1', Status: 'active', CountsInHeadcount: true },
      { UserID: 'u2', Status: 'active', CountsInHeadcount: true },
    ];
    const dutyBookings = [
      {
        BookingID: 'd1',
        DepartmentID: 'dept_chem',
        UserID: 'u1',
        GroupType: 'duty',
        CategoryID: 'duty_official',
        Date: '2027-02-16',
        Period: 'full',
        StatWeight: 1,
        QuotaScopeKey: '',
        QueueStatus: 'confirmed',
      },
      {
        BookingID: 's1',
        DepartmentID: 'dept_chem',
        UserID: 'u2',
        GroupType: 'shift',
        CategoryID: 'shift_afternoon',
        Date: '2027-02-16',
        Period: 'full',
        StatWeight: 1,
        QuotaScopeKey: 'shift_afternoon',
        QueueStatus: 'confirmed',
      },
    ];
    const hc = qe.computeRemainingHeadcount_(members, dutyBookings, '2027-02-16');
    assert.equal(hc.totalHeadcount, 2);
    assert.equal(hc.absentWeight, 1); // duty deducted, shift NOT deducted
    assert.equal(hc.remaining, 1);
  });
});

describe('Queue Engine — Multi-Day Range, Holidays & Observances', () => {
  it('skips Sat/Sun and public_holiday, INCLUDES Christmas observance, and enforces 2027-01-01 floor', () => {
    const leaveAnnual = categoriesById.leave_annual;

    // Floor enforcement: 2026-12-31 rejected
    const beforeFloor = qe.expandDateRange_('2026-12-31', '2027-01-04', leaveAnnual, SAMPLE_HOLIDAYS, 'full');
    assert.equal(beforeFloor.ok, false);

    // 2027-04-12 (Mon) .. 2027-04-14 (Wed), where 2027-04-13 is Songkran public_holiday
    // Also test weekend 2027-04-10 (Sat) .. 2027-04-14 (Wed)
    const songkranSpan = qe.expandDateRange_('2027-04-10', '2027-04-14', leaveAnnual, SAMPLE_HOLIDAYS, 'full');
    assert.equal(songkranSpan.ok, true);
    assert.deepEqual(songkranSpan.includedDates, ['2027-04-12', '2027-04-14']);
    const skippedReasons = Object.fromEntries(songkranSpan.skippedDates.map((s) => [s.date, s.reason]));
    assert.equal(skippedReasons['2027-04-10'], 'WEEKEND');
    assert.equal(skippedReasons['2027-04-11'], 'WEEKEND');
    assert.equal(skippedReasons['2027-04-13'], 'PUBLIC_HOLIDAY');

    // Christmas 2028-12-25 (Mon, observance IsNonWorkingDay=false) MUST be INCLUDED!
    const xmasSpan = qe.expandDateRange_('2028-12-23', '2028-12-26', leaveAnnual, SAMPLE_HOLIDAYS, 'full');
    assert.equal(xmasSpan.ok, true);
    assert.deepEqual(xmasSpan.includedDates, ['2028-12-25', '2028-12-26']);

    // Maternity leave (CountsHolidays = true) includes weekends & public holidays
    const matSpan = qe.expandDateRange_('2027-04-10', '2027-04-14', categoriesById.leave_maternity, SAMPLE_HOLIDAYS, 'full');
    assert.equal(matSpan.ok, true);
    assert.equal(matSpan.includedDates.length, 5);
    assert.equal(matSpan.skippedDates.length, 0);

    // Shift DayRule enforcement: workday shift skips Songkran, holiday shift includes Songkran & weekend only
    const workdayShift = qe.expandDateRange_('2027-04-11', '2027-04-13', categoriesById.shift_afternoon, SAMPLE_HOLIDAYS, 'full');
    assert.deepEqual(workdayShift.includedDates, ['2027-04-12']);
    const holidayShift = qe.expandDateRange_('2027-04-11', '2027-04-13', categoriesById.shift_holiday_full, SAMPLE_HOLIDAYS, 'full');
    assert.deepEqual(holidayShift.includedDates, ['2027-04-11', '2027-04-13']);
  });
});

describe('Queue Engine — Conflict Detection (Hard Block vs Soft Warning)', () => {
  const existing = [
    {
      BookingID: 's_am',
      UserID: 'u1',
      Date: '2027-02-18',
      GroupType: 'shift',
      CategoryID: 'shift_morning_blood',
      Period: 'full',
      QueueStatus: 'confirmed',
    },
    {
      BookingID: 'l_am',
      UserID: 'u2',
      Date: '2027-02-18',
      GroupType: 'leave',
      CategoryID: 'leave_annual',
      Period: 'am',
      QueueStatus: 'confirmed',
    },
  ];

  it('hard-blocks duplicate same shift type, allows distinct shift types on same day', () => {
    const dup = qe.evaluateConflicts_(existing, 'u1', '2027-02-18', categoriesById.shift_morning_blood, 'full');
    assert.equal(dup.ok, false);
    assert.equal(dup.hardErrors[0].code, 'DUPLICATE_SHIFT');

    const distinct = qe.evaluateConflicts_(existing, 'u1', '2027-02-18', categoriesById.shift_afternoon, 'full');
    assert.equal(distinct.ok, true);
    assert.equal(distinct.hardErrors.length, 0);
  });

  it('hard-blocks overlapping leave/duty period, allows am + pm on same day', () => {
    const overlapFull = qe.evaluateConflicts_(existing, 'u2', '2027-02-18', categoriesById.leave_sick, 'full');
    assert.equal(overlapFull.ok, false);
    assert.equal(overlapFull.hardErrors[0].code, 'OVERLAPPING_ABSENCE');

    const overlapAm = qe.evaluateConflicts_(existing, 'u2', '2027-02-18', categoriesById.duty_meeting, 'am');
    assert.equal(overlapAm.ok, false);
    assert.equal(overlapAm.hardErrors[0].code, 'OVERLAPPING_ABSENCE');

    const okPm = qe.evaluateConflicts_(existing, 'u2', '2027-02-18', categoriesById.leave_personal, 'pm');
    assert.equal(okPm.ok, true);
    assert.equal(okPm.hardErrors.length, 0);
  });

  it('emits softWarning (without hard block) when leave/duty overlaps shift on same day', () => {
    const leaveOnShiftDay = qe.evaluateConflicts_(existing, 'u1', '2027-02-18', categoriesById.leave_personal, 'pm');
    assert.equal(leaveOnShiftDay.ok, true);
    assert.equal(leaveOnShiftDay.hardErrors.length, 0);
    assert.equal(leaveOnShiftDay.softWarnings.length, 1);
    assert.equal(leaveOnShiftDay.softWarnings[0].code, 'ABSENCE_OVERLAPS_SHIFT');

    const shiftOnLeaveDay = qe.evaluateConflicts_(existing, 'u2', '2027-02-18', categoriesById.shift_afternoon, 'full');
    assert.equal(shiftOnLeaveDay.ok, true);
    assert.equal(shiftOnLeaveDay.hardErrors.length, 0);
    assert.equal(shiftOnLeaveDay.softWarnings.length, 1);
    assert.equal(shiftOnLeaveDay.softWarnings[0].code, 'SHIFT_OVERLAPS_ABSENCE');
  });
});

describe('Holiday Classifier & Admin Overwrite Protection', () => {
  it('classifies official Thai holidays as public_holiday and Christmas/Valentine/Halloween/Loy Krathong as observance', () => {
    const pubCases = [
      ['วันขึ้นปีใหม่', 'วันหยุดนักขัตฤกษ์'],
      ['วันสงกรานต์', 'Public holiday'],
      ['วันหยุดชดเชยวันจักรี', ''],
      ['วันมาฆบูชา', ''],
    ];
    for (const [title, desc] of pubCases) {
      const c = hol.classifyThaiHoliday_(title, desc);
      assert.equal(c.holidayKind, 'public_holiday', `Expected public_holiday for ${title}`);
      assert.equal(c.isNonWorkingDay, true, `Expected isNonWorkingDay=true for ${title}`);
    }

    const obsCases = [
      ['วันคริสต์มาส', 'เทศกาล'],
      ['Christmas Day', 'Observance'],
      ['วันวาเลนไทน์', ''],
      ['Halloween', ''],
      ['วันลอยกระทง', ''],
      ['วันเด็กแห่งชาติ', ''],
    ];
    for (const [title, desc] of obsCases) {
      const c = hol.classifyThaiHoliday_(title, desc);
      assert.equal(c.holidayKind, 'observance', `Expected observance for ${title}`);
      assert.equal(c.isNonWorkingDay, false, `Expected isNonWorkingDay=false for ${title}`);
    }
  });

  it('NEVER overwrites or deletes Source === "admin" holiday rows during Google sync merge', () => {
    const existingRows = [
      {
        HolidayID: 'hol_admin_1',
        Date: '2027-04-16',
        Title: 'วันหยุดราชการกรณีพิเศษ (ประกาศ ครม.)',
        HolidayKind: 'public_holiday',
        IsNonWorkingDay: true,
        Source: 'admin',
        IsActive: true,
        UpdatedBy: 'admin_1',
        UpdatedAt: '2027-01-05T00:00:00.000Z',
      },
      {
        HolidayID: 'hol_admin_xmas',
        Date: '2027-12-25',
        Title: 'คริสต์มาส (Admin ปรับเอง)',
        HolidayKind: 'observance',
        IsNonWorkingDay: false,
        Source: 'admin',
        IsActive: true,
        UpdatedBy: 'admin_1',
        UpdatedAt: '2027-01-05T00:00:00.000Z',
      },
    ];

    const fetchedFromGoogle = [
      { date: '2026-12-31', title: 'วันสิ้นปี 2569', description: 'วันหยุดนักขัตฤกษ์' }, // below 2027-01-01 -> ignored
      { date: '2027-01-01', title: 'วันขึ้นปีใหม่', description: 'วันหยุดนักขัตฤกษ์' },
      { date: '2027-12-25', title: 'Christmas Day', description: 'Observance' }, // same date as admin -> MUST NOT overwrite or duplicate
    ];

    const res = hol.mergeSyncedHolidays_(
      existingRows,
      fetchedFromGoogle,
      '2027-01-10T02:00:00.000Z',
      '2027-01-01',
      '2029-12-31'
    );

    assert.equal(res.preservedAdminCount, 2);
    const dates = res.mergedRows.map((r) => r.Date);
    assert.ok(!dates.includes('2026-12-31'), 'Dates prior to 2027-01-01 must not be synced');
    assert.ok(dates.includes('2027-01-01'));

    const adminSpecial = res.mergedRows.find((r) => r.Date === '2027-04-16');
    assert.ok(adminSpecial);
    assert.equal(adminSpecial.Source, 'admin');
    assert.equal(adminSpecial.Title, 'วันหยุดราชการกรณีพิเศษ (ประกาศ ครม.)');

    const dec25Rows = res.mergedRows.filter((r) => r.Date === '2027-12-25');
    assert.equal(dec25Rows.length, 1);
    assert.equal(dec25Rows[0].Source, 'admin');
    assert.equal(dec25Rows[0].Title, 'คริสต์มาส (Admin ปรับเอง)');
  });

  it('preserves ALL existing google_sync and admin holidays when Google fetch returns 0 events (empty-fetch guard)', () => {
    const existingRows = [
      {
        HolidayID: 'hol_g_20270101',
        Date: '2027-01-01',
        Title: 'วันขึ้นปีใหม่',
        HolidayKind: 'public_holiday',
        IsNonWorkingDay: true,
        Source: 'google_sync',
        IsActive: true,
      },
      {
        HolidayID: 'hol_admin_special',
        Date: '2027-04-16',
        Title: 'วันหยุดพิเศษ ครม.',
        HolidayKind: 'public_holiday',
        IsNonWorkingDay: true,
        Source: 'admin',
        IsActive: true,
      },
    ];

    const res = hol.mergeSyncedHolidays_(
      existingRows,
      [], // temporary Google Calendar outage -> 0 events
      '2027-01-12T02:00:00.000Z',
      '2027-01-01',
      '2029-12-31'
    );

    assert.equal(res.emptyFetchGuarded, true);
    assert.equal(res.mergedRows.length, 2);
    assert.equal(res.addedCount, 0);
    assert.equal(res.updatedCount, 0);
    assert.equal(res.preservedAdminCount, 1);
    assert.ok(res.mergedRows.some((r) => r.HolidayID === 'hol_g_20270101'));
    assert.ok(res.mergedRows.some((r) => r.HolidayID === 'hol_admin_special'));
  });
});

describe('Dashboard Stats Aggregation (gas/07_Handlers_Core.gs — aggregateDashboardStats_)', () => {
  it('strictly excludes Official Duty from leaveDaysConfirmed & leaveByCategory while counting dutyDaysConfirmed separately', () => {
    const depts = [
      { DepartmentID: 'dept_chem', Name: 'กลุ่มงานเคมีคลินิก' },
      { DepartmentID: 'dept_micro', Name: 'กลุ่มงานจุลชีววิทยา' },
    ];
    const users = [
      { UserID: 'u1', FullName: 'ทนพ. กิตติภพ', Nickname: 'บาส', Position: 'ทนพ.', DepartmentID: 'dept_chem', Status: 'active' },
      { UserID: 'u2', FullName: 'ทนพญ. ดารารัตน์', Nickname: 'พี่ดา', Position: 'หน.', DepartmentID: 'dept_micro', Status: 'active' },
    ];
    const bookings = [
      // Confirmed leaves: 1.0 + 0.5 = 1.5
      { BookingID: 'b1', DepartmentID: 'dept_chem', UserID: 'u1', GroupType: 'leave', CategoryID: 'leave_annual', Date: '2027-01-05', Period: 'full', StatWeight: 1, QueueStatus: 'confirmed' },
      { BookingID: 'b2', DepartmentID: 'dept_chem', UserID: 'u1', GroupType: 'leave', CategoryID: 'leave_personal', Date: '2027-01-06', Period: 'am', StatWeight: 0.5, QueueStatus: 'confirmed' },
      // Standby & cancelled leaves MUST NOT be in leaveDaysConfirmed
      { BookingID: 'b3', DepartmentID: 'dept_chem', UserID: 'u1', GroupType: 'leave', CategoryID: 'leave_sick', Date: '2027-01-07', Period: 'full', StatWeight: 1, QueueStatus: 'standby' },
      { BookingID: 'b4', DepartmentID: 'dept_chem', UserID: 'u1', GroupType: 'leave', CategoryID: 'leave_sick', Date: '2027-01-08', Period: 'full', StatWeight: 1, QueueStatus: 'cancelled' },
      // Official duties: 1.0 + 0.5 = 1.5 -> MUST NEVER leak into leaveDaysConfirmed or leaveByCategory!
      { BookingID: 'b5', DepartmentID: 'dept_chem', UserID: 'u1', GroupType: 'duty', CategoryID: 'duty_official', Date: '2027-02-10', Period: 'full', StatWeight: 1, QueueStatus: 'confirmed' },
      { BookingID: 'b6', DepartmentID: 'dept_chem', UserID: 'u1', GroupType: 'duty', CategoryID: 'duty_meeting', Date: '2027-02-11', Period: 'pm', StatWeight: 0.5, QueueStatus: 'confirmed' },
      // Shifts: 1 confirmed, 1 standby
      { BookingID: 'b7', DepartmentID: 'dept_chem', UserID: 'u1', GroupType: 'shift', CategoryID: 'shift_afternoon', Date: '2027-01-10', Period: 'full', StatWeight: 1, QueueStatus: 'confirmed' },
      { BookingID: 'b8', DepartmentID: 'dept_chem', UserID: 'u1', GroupType: 'shift', CategoryID: 'shift_morning_blood', Date: '2027-01-11', Period: 'full', StatWeight: 1, QueueStatus: 'standby' },
      // Other dept booking (excluded when scoped to dept_chem)
      { BookingID: 'b9', DepartmentID: 'dept_micro', UserID: 'u2', GroupType: 'leave', CategoryID: 'leave_annual', Date: '2027-01-15', Period: 'full', StatWeight: 1, QueueStatus: 'confirmed' },
    ];

    const fiscal = core.aggregateDashboardStats_(
      users,
      bookings,
      cfg.DEFAULT_CATEGORIES,
      depts,
      { departmentId: 'dept_chem', userId: '' },
      'fiscal',
      2027
    );

    assert.equal(fiscal.mode, 'fiscal');
    assert.equal(fiscal.rangeStart, '2026-10-01');
    assert.equal(fiscal.rangeEnd, '2027-09-30');
    assert.equal(fiscal.byMonth.length, 12);
    assert.equal(fiscal.byMonth[0].monthKey, '2026-10');
    assert.equal(fiscal.byMonth[11].monthKey, '2027-09');

    assert.equal(fiscal.byUser.length, 1);
    const u1 = fiscal.byUser[0];
    assert.equal(u1.leaveDaysConfirmed, 1.5);
    assert.equal(u1.leaveDaysStandby, 1);
    assert.equal(u1.dutyDaysConfirmed, 1.5);
    assert.equal(u1.shiftCountConfirmed, 1);
    assert.equal(u1.shiftCountStandby, 1);
    assert.deepEqual(u1.leaveByCategory, { leave_annual: 1, leave_personal: 0.5 });
    assert.equal(u1.leaveByCategory.duty_official, undefined);
    assert.equal(u1.leaveByCategory.duty_meeting, undefined);
    assert.deepEqual(u1.dutyByCategory, { duty_official: 1, duty_meeting: 0.5 });

    assert.equal(fiscal.totals.leaveDaysConfirmed, 1.5);
    assert.equal(fiscal.totals.dutyDaysConfirmed, 1.5);
    assert.equal(fiscal.totals.shiftCountConfirmed, 1);

    // Calendar year boundaries
    const cal = core.aggregateDashboardStats_(
      users,
      bookings,
      cfg.DEFAULT_CATEGORIES,
      depts,
      { departmentId: 'ALL', userId: '' },
      'calendar',
      2027
    );
    assert.equal(cal.rangeStart, '2027-01-01');
    assert.equal(cal.rangeEnd, '2027-12-31');
    assert.equal(cal.byMonth[0].monthKey, '2027-01');
    assert.equal(cal.byMonth[11].monthKey, '2027-12');
    assert.equal(cal.totals.leaveDaysConfirmed, 2.5); // 1.5 chem + 1.0 micro
  });
});
