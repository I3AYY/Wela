/**
 * Wela v1.0.0 — Unit Tests for Frontend Utilities (js/utils.js)
 * Tests:
 * - พ.ศ. 2570 (2027-01-01) calendar floor & Sunday-first grid
 * - Thai Fiscal Year (Oct–Sep) vs Calendar Year (Jan–Dec) boundaries
 * - CSV / Excel Formula Injection neutralizer (=, +, -, @, \t, \r)
 * - Safe HTML escape, QR SVG generator & LINE summary formatter
 *
 * Run: node --test tests/utils.test.js
 */

'use strict';

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let utils;

before(async () => {
  const utilsUrl = pathToFileURL(path.resolve(__dirname, '../js/utils.js')).href;
  utils = await import(utilsUrl);
});

describe('Thai Calendar พ.ศ. 2570 (2027-01-01) Floor & Sunday-First Grid', () => {
  it('enforces MIN_DATE_ISO = 2027-01-01 (พ.ศ. 2570) across date & month helpers', () => {
    assert.equal(utils.MIN_DATE_ISO, '2027-01-01');
    assert.equal(utils.MIN_BE_YEAR, 2570);
    assert.equal(utils.toBuddhistYear(2027), 2570);
    assert.equal(utils.toChristianYear(2570), 2027);

    // Dates before 2027-01-01 flagged and clamped
    assert.equal(utils.isBeforeMinDate('2026-12-31'), true);
    assert.equal(utils.isBeforeMinDate('2025-06-15'), true);
    assert.equal(utils.isBeforeMinDate('2027-01-01'), false);
    assert.equal(utils.clampToMinDate('2026-12-17'), '2027-01-01');
    assert.equal(utils.clampToMinDate('2027-03-20'), '2027-03-20');

    // Opening app before 2027-01-01 jumps straight to Jan 2027 (ม.ค. 2570)
    const pre2027 = utils.getDefaultCalendarMonth(new Date(2026, 11, 17));
    assert.deepEqual(pre2027, { year: 2027, month: 1, date: '2027-01-01' });

    // Opening app in 2027-05-14 uses actual month
    const in2027 = utils.getDefaultCalendarMonth(new Date(2027, 4, 14));
    assert.deepEqual(in2027, { year: 2027, month: 5, date: '2027-05-14' });

    // Navigating backwards before Jan 2027 clamps to Jan 2027
    assert.deepEqual(utils.clampCalendarMonth(2027, 0), { year: 2027, month: 1 });
    assert.deepEqual(utils.clampCalendarMonth(2026, 12), { year: 2027, month: 1 });
    assert.deepEqual(utils.clampCalendarMonth(2027, 13), { year: 2028, month: 1 });
  });

  it('builds Sunday-first 7-column calendar grid and flags leading pre-2027 cells as isBeforeMin', () => {
    const grid = utils.buildSundayFirstMonthGrid(2027, 1); // Jan 2027 starts on Friday (dow=5)
    assert.ok(grid.length === 35 || grid.length === 42);
    assert.equal(grid[0].dayOfWeek, 0, 'First cell must be Sunday');
    assert.equal(grid[6].dayOfWeek, 6, 'Seventh cell must be Saturday');

    // Leading Dec 2026 cells are out-of-month and before 2027-01-01
    const dec31 = grid.find((c) => c.date === '2026-12-31');
    assert.ok(dec31);
    assert.equal(dec31.inCurrentMonth, false);
    assert.equal(dec31.isBeforeMin, true);

    const jan1 = grid.find((c) => c.date === '2027-01-01');
    assert.ok(jan1);
    assert.equal(jan1.inCurrentMonth, true);
    assert.equal(jan1.isBeforeMin, false);
    assert.equal(jan1.dayOfWeek, 5);

    assert.equal(utils.formatThaiMonthYear(2027, 1), 'มกราคม พ.ศ. 2570');
    assert.equal(utils.formatThaiDate('2027-01-01'), '1 มกราคม 2570');
  });
});

describe('Thai Fiscal Year (ต.ค.–ก.ย.) vs Calendar Year (ม.ค.–ธ.ค.) Boundaries', () => {
  it('computes exact Thai Fiscal Year boundaries (1 Oct prev year – 30 Sep year) and Calendar Year boundaries', () => {
    // Fiscal Year 2570 (CE 2027): 2026-10-01 .. 2027-09-30 (effectiveStartDate clamped to 2027-01-01)
    const fy2570 = utils.getFiscalYearRange(2570);
    assert.equal(fy2570.mode, 'fiscal');
    assert.equal(fy2570.beYear, 2570);
    assert.equal(fy2570.ceYear, 2027);
    assert.equal(fy2570.startDate, '2026-10-01');
    assert.equal(fy2570.endDate, '2027-09-30');
    assert.equal(fy2570.effectiveStartDate, '2027-01-01');

    // Fiscal Year 2571 (CE 2028): 2027-10-01 .. 2028-09-30 (effectiveStartDate = 2027-10-01)
    const fy2571 = utils.getFiscalYearRange(2571);
    assert.equal(fy2571.startDate, '2027-10-01');
    assert.equal(fy2571.endDate, '2028-09-30');
    assert.equal(fy2571.effectiveStartDate, '2027-10-01');

    // Calendar Year 2570 (CE 2027): 2027-01-01 .. 2027-12-31
    const cy2570 = utils.getCalendarYearRange(2570);
    assert.equal(cy2570.mode, 'calendar');
    assert.equal(cy2570.startDate, '2027-01-01');
    assert.equal(cy2570.endDate, '2027-12-31');

    // getYearRange dispatcher
    assert.equal(utils.getYearRange('fiscal', 2571).startDate, '2027-10-01');
    assert.equal(utils.getYearRange('calendar', 2571).startDate, '2028-01-01');

    // Boundary transition: 30 Sep 2027 is FY 2570, 1 Oct 2027 is FY 2571!
    assert.equal(utils.getFiscalYearBeForDate('2027-09-30'), 2570);
    assert.equal(utils.getFiscalYearBeForDate('2027-10-01'), 2571);
    assert.equal(utils.getFiscalYearBeForDate('2027-12-31'), 2571);
    assert.equal(utils.getFiscalYearBeForDate('2028-01-01'), 2571);
  });
});

describe('CSV & Excel Formula Injection Neutralizer', () => {
  it('neutralizes ALL 6 dangerous formula lead characters (=, +, -, @, \\t, \\r)', () => {
    const dangerous = [
      ['=SUM(A1:A10)', "'=SUM(A1:A10)"],
      ['=cmd|\' /C calc\'!A0', "'=cmd|' /C calc'!A0"],
      ['+1+1', "'+1+1"],
      ['-2+3', "'-2+3"],
      ['@SUM(1,2)', "'@SUM(1,2)"],
      ['\t=1+1', "'\t=1+1"],
      ['\r=1+1', "'\r=1+1"],
    ];

    for (const [input, expected] of dangerous) {
      assert.equal(utils.sanitizeCsvCell(input), expected, `Failed to neutralize ${JSON.stringify(input)}`);
    }

    // Safe text & numeric primitives remain clean
    assert.equal(utils.sanitizeCsvCell('สมชาย ใจดี'), 'สมชาย ใจดี');
    assert.equal(utils.sanitizeCsvCell(2.5), '2.5');
    assert.equal(utils.sanitizeCsvCell(null), '');
  });

  it('builds UTF-8 BOM CSV and Formula-Safe Excel XML cleanly', () => {
    const csv = utils.buildCsvContent(
      ['ชื่อเล่น', 'หมายเหตุ', 'วันลา'],
      [['แนน', '=HYPERLINK("http://evil.test","click")', 1.5]]
    );
    assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM for Thai Excel support');
    assert.ok(csv.includes("'=HYPERLINK("), 'Formula payload must be prefixed with single quote');
    assert.ok(csv.includes('1.5'));

    const xml = utils.buildExcelXml(
      'สรุปวันลา',
      ['ชื่อ', 'หมายเหตุ', 'จำนวน'],
      [['ต้น', '+cmd|calc', 0.5]]
    );
    assert.ok(
      xml.includes('&#39;+cmd|calc') || xml.includes("'+cmd|calc"),
      'Excel XML must neutralize formula string and XML-escape single quote'
    );
    assert.ok(xml.includes('<Data ss:Type="Number">0.5</Data>'), 'Numeric cell preserved as Number');
  });
});

describe('Security Escaping, Pure-JS QR SVG & LINE Summary', () => {
  it('escapes HTML special characters and generates valid inline QR SVG', () => {
    assert.equal(
      utils.escapeHtml('<script>alert("x")</script> & \'test\''),
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;test&#39;'
    );

    const svg = utils.generateQrSvg('https://example.org/wela/?api=demo');
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
    assert.ok(svg.includes('<path d="M'));
  });

  it('formats Thai LINE summary with remaining headcount and queue labels', () => {
    const text = utils.formatLineSummary({
      orgName: 'ห้องแล็บตัวอย่าง',
      departmentName: 'กลุ่มงานเคมีคลินิก',
      dates: ['2027-01-04'],
      bookingsByDate: {
        '2027-01-04': [
          {
            userId: 'u1',
            groupType: 'leave',
            categoryId: 'leave_annual',
            period: 'am',
            statWeight: 0.5,
            queueStatus: 'confirmed',
            queuePosition: 1,
          },
          {
            userId: 'u2',
            groupType: 'leave',
            categoryId: 'leave_personal',
            period: 'full',
            statWeight: 1,
            queueStatus: 'standby',
            queuePosition: 1,
          },
        ],
      },
      categoriesById: {
        leave_annual: { shortLabel: 'พักผ่อน', name: 'ลาพักผ่อน' },
        leave_personal: { shortLabel: 'กิจ', name: 'ลากิจส่วนตัว' },
      },
      membersById: {
        u1: { nickname: 'แนน' },
        u2: { nickname: 'ต้น' },
      },
      headcount: 10,
    });
    assert.ok(text.includes('กลุ่มงานเคมีคลินิก'));
    assert.ok(text.includes('คงเหลือ 9.5/10 คน'));
    assert.ok(text.includes('#1 แนน — พักผ่อน (ครึ่งเช้า)'));
    assert.ok(text.includes('[สำรอง #1] ต้น — กิจ'));
  });
});
