/**
 * Wela v1.1.0 — Unit Tests for Frontend Utilities (js/utils.js)
 * Tests:
 * - พ.ศ. 2570 (2027-01-01) calendar floor & Sunday-first grid
 * - Service duration calculation (calendar years / months / days + leap years)
 * - Per-department category scope resolution & effective scope key
 * - Thai Fiscal Year (Oct–Sep) vs Calendar Year (Jan–Dec) boundaries
 * - CSV / Excel Formula Injection neutralizer (=, +, -, @, \t, \r)
 * - Real ISO/IEC 18004 QR Decoder + Reed-Solomon syndrome=0 verification (V3, V9, V12)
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

/* ==========================================================================
   Independent ISO/IEC 18004 QR Matrix Verifier & Decoder (EC Level L)
   ========================================================================== */

const ISO_QR_SPEC_L = {
  1:  { size: 21, align: [],              blocks: [[1, 19, 7]] },
  2:  { size: 25, align: [6, 18],         blocks: [[1, 34, 10]] },
  3:  { size: 29, align: [6, 22],         blocks: [[1, 55, 15]] },
  4:  { size: 33, align: [6, 26],         blocks: [[1, 80, 20]] },
  5:  { size: 37, align: [6, 30],         blocks: [[1, 108, 26]] },
  6:  { size: 41, align: [6, 34],         blocks: [[2, 68, 18]] },
  7:  { size: 45, align: [6, 22, 38],     blocks: [[2, 78, 20]] },
  8:  { size: 49, align: [6, 24, 42],     blocks: [[2, 97, 24]] },
  9:  { size: 53, align: [6, 26, 46],     blocks: [[2, 116, 30]] },
  10: { size: 57, align: [6, 28, 50],     blocks: [[2, 68, 18], [2, 69, 18]] },
  11: { size: 61, align: [6, 30, 54],     blocks: [[4, 81, 20]] },
  12: { size: 65, align: [6, 32, 58],     blocks: [[2, 92, 24], [2, 93, 24]] },
  13: { size: 69, align: [6, 34, 62],     blocks: [[4, 107, 26]] },
  14: { size: 73, align: [6, 26, 46, 66], blocks: [[3, 115, 30], [1, 116, 30]] },
};

const QR_GF_EXP = new Uint8Array(512);
const QR_GF_LOG = new Uint8Array(256);
(() => {
  let v = 1;
  for (let i = 0; i < 255; i += 1) {
    QR_GF_EXP[i] = v;
    QR_GF_LOG[v] = i;
    v <<= 1;
    if (v & 0x100) v ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    QR_GF_EXP[i] = QR_GF_EXP[i - 255];
  }
})();

function qrGfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]];
}

function qrBchRemainder(value, poly, degree) {
  let rem = value;
  for (let i = 31; i >= degree; i -= 1) {
    if ((rem >>> i) & 1) {
      rem ^= poly << (i - degree);
    }
  }
  return rem;
}

function qrMaskBit(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: throw new Error(`Invalid maskId ${maskId}`);
  }
}

function verifyAndDecodeQrMatrix(mat, expectedVersion = null) {
  assert.ok(Array.isArray(mat) && mat.length >= 21, 'QR matrix must be an array of rows');
  const n = mat.length;
  const version = (n - 17) / 4;
  assert.equal(Number.isInteger(version) && version >= 1 && version <= 14, true, `Unexpected matrix size ${n}`);
  if (expectedVersion !== null) {
    assert.equal(version, expectedVersion, `Expected QR Version ${expectedVersion}, got V${version} (${n}x${n})`);
  }
  const spec = ISO_QR_SPEC_L[version];
  assert.ok(spec && spec.size === n, `Missing spec for V${version}`);

  for (let r = 0; r < n; r += 1) {
    assert.equal(mat[r].length, n, `Row ${r} length mismatch`);
    for (let c = 0; c < n; c += 1) {
      assert.ok(mat[r][c] === 1 || mat[r][c] === -1, `Module (${r},${c}) must be 1 or -1, got ${mat[r][c]}`);
    }
  }

  const isFunc = Array.from({ length: n }, () => new Uint8Array(n));
  const bitAt = (r, c) => (mat[r][c] === 1 ? 1 : 0);

  // 1. Verify all 3 Finder Patterns + 1-module white separators
  const verifyFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const expectedDark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        assert.equal(mat[r][c], expectedDark ? 1 : -1, `Finder/separator mismatch at (${r},${c})`);
        isFunc[r][c] = 1;
      }
    }
  };
  verifyFinder(0, 0);
  verifyFinder(0, n - 7);
  verifyFinder(n - 7, 0);

  // 2. Verify Dark Module at (4V+9, 8) = (n-8, 8)
  assert.equal(mat[n - 8][8], 1, 'Dark module (n-8, 8) must be dark');
  isFunc[n - 8][8] = 1;

  // 3. Verify Timing Patterns along row 6 and col 6
  for (let i = 8; i < n - 8; i += 1) {
    const expected = i % 2 === 0 ? 1 : -1;
    assert.equal(mat[6][i], expected, `Horizontal timing mismatch at (6,${i})`);
    assert.equal(mat[i][6], expected, `Vertical timing mismatch at (${i},6)`);
    isFunc[6][i] = 1;
    isFunc[i][6] = 1;
  }

  // 4. Verify ALL Alignment Patterns (crucially including centers on row 6 and col 6 for V >= 7!)
  const verifiedAlignCenters = [];
  for (const r of spec.align) {
    for (const c of spec.align) {
      // Skip ONLY the 3 finder+separator corners
      if ((r <= 8 && c <= 8) || (r <= 8 && c >= n - 9) || (r >= n - 9 && c <= 8)) {
        continue;
      }
      verifiedAlignCenters.push([r, c]);
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          const expected = dist === 0 || dist === 2 ? 1 : -1;
          assert.equal(
            mat[r + dr][c + dc],
            expected,
            `Alignment pattern (${r},${c}) mismatch at offset (${dr},${dc})`
          );
          isFunc[r + dr][c + dc] = 1;
        }
      }
    }
  }
  if (version >= 7) {
    assert.ok(
      verifiedAlignCenters.some(([r]) => r === 6),
      `V${version} must retain alignment pattern(s) centered on row 6`
    );
    assert.ok(
      verifiedAlignCenters.some(([, c]) => c === 6),
      `V${version} must retain alignment pattern(s) centered on col 6`
    );
  }

  // 5. Verify BOTH Format Information copies (unmasked with 0x5412 + BCH(15,5) check)
  let rawFmt1 = 0;
  for (let i = 0; i <= 5; i += 1) {
    rawFmt1 = (rawFmt1 << 1) | bitAt(8, i);
    isFunc[8][i] = 1;
  }
  rawFmt1 = (rawFmt1 << 1) | bitAt(8, 7);
  isFunc[8][7] = 1;
  rawFmt1 = (rawFmt1 << 1) | bitAt(8, 8);
  isFunc[8][8] = 1;
  rawFmt1 = (rawFmt1 << 1) | bitAt(7, 8);
  isFunc[7][8] = 1;
  for (let i = 0; i <= 5; i += 1) {
    rawFmt1 = (rawFmt1 << 1) | bitAt(5 - i, 8);
    isFunc[5 - i][8] = 1;
  }

  let rawFmt2 = 0;
  for (let i = 0; i <= 6; i += 1) {
    rawFmt2 = (rawFmt2 << 1) | bitAt(n - 1 - i, 8);
    isFunc[n - 1 - i][8] = 1;
  }
  for (let i = 7; i >= 0; i -= 1) {
    rawFmt2 = (rawFmt2 << 1) | bitAt(8, n - 1 - i);
    isFunc[8][n - 1 - i] = 1;
  }

  assert.equal(rawFmt1, rawFmt2, `Format info copies disagree: ${rawFmt1.toString(2)} vs ${rawFmt2.toString(2)}`);
  const fmt = rawFmt1 ^ 0x5412;
  assert.equal(qrBchRemainder(fmt, 0x537, 10), 0, 'Format info BCH(15,5) syndrome must be 0');
  const ecLevelBits = (fmt >>> 13) & 0x3;
  assert.equal(ecLevelBits, 0b01, 'EC Level must be L (01)');
  const maskId = (fmt >>> 10) & 0x7;

  // 6. Verify Version Information on V >= 7 (both 6x3 blocks + BCH(18,6) check)
  if (version >= 7) {
    let vBits1 = 0;
    let vBits2 = 0;
    for (let i = 0; i < 18; i += 1) {
      const a = Math.floor(i / 3);
      const b = n - 11 + (i % 3);
      vBits1 |= bitAt(a, b) << i;
      vBits2 |= bitAt(b, a) << i;
      isFunc[a][b] = 1;
      isFunc[b][a] = 1;
    }
    assert.equal(vBits1, vBits2, 'Version info copies (top-right vs bottom-left) must match');
    assert.equal(qrBchRemainder(vBits1, 0x1f25, 12), 0, 'Version info BCH(18,6) syndrome must be 0');
    assert.equal(vBits1 >>> 12, version, 'Decoded version info must match matrix version');
  }

  // 7. Unmask zig-zag data bits using winning maskId
  const rawBits = [];
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step += 1) {
      const r = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        const maskedBit = bitAt(r, c);
        const unmaskedBit = qrMaskBit(maskId, r, c) ? (maskedBit ^ 1) : maskedBit;
        rawBits.push(unmaskedBit);
      }
    }
    upward = !upward;
  }

  const totalCodewords = spec.blocks.reduce((sum, [cnt, dc, ec]) => sum + cnt * (dc + ec), 0);
  assert.ok(rawBits.length >= totalCodewords * 8, 'Insufficient data modules for codeword capacity');

  const codewords = [];
  for (let i = 0; i < totalCodewords; i += 1) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) {
      byte = (byte << 1) | rawBits[i * 8 + j];
    }
    codewords.push(byte);
  }

  // 8. De-interleave EC Level L Data + ECC blocks
  const blockDefs = [];
  for (const [cnt, dc, ec] of spec.blocks) {
    for (let b = 0; b < cnt; b += 1) {
      blockDefs.push({ dc, ec, data: [], ecc: [] });
    }
  }

  let cwIdx = 0;
  const maxDc = Math.max(...blockDefs.map((b) => b.dc));
  for (let i = 0; i < maxDc; i += 1) {
    for (const blk of blockDefs) {
      if (i < blk.dc) {
        blk.data.push(codewords[cwIdx]);
        cwIdx += 1;
      }
    }
  }
  const maxEc = Math.max(...blockDefs.map((b) => b.ecc.length || b.ec));
  for (let i = 0; i < maxEc; i += 1) {
    for (const blk of blockDefs) {
      if (i < blk.ec) {
        blk.ecc.push(codewords[cwIdx]);
        cwIdx += 1;
      }
    }
  }
  assert.equal(cwIdx, totalCodewords, 'De-interleaver must consume all data + ECC codewords');

  // 9. Verify Reed-Solomon syndrome S_k = c(alpha^k) === 0 for every block & every root k=0..ec-1
  for (let bIdx = 0; bIdx < blockDefs.length; bIdx += 1) {
    const blk = blockDefs[bIdx];
    const codeword = [...blk.data, ...blk.ecc];
    for (let k = 0; k < blk.ec; k += 1) {
      const alphaK = QR_GF_EXP[k];
      let syndrome = 0;
      for (let pos = 0; pos < codeword.length; pos += 1) {
        syndrome = qrGfMul(syndrome, alphaK) ^ codeword[pos];
      }
      assert.equal(
        syndrome,
        0,
        `RS syndrome S_${k} non-zero (${syndrome}) in V${version} block ${bIdx}`
      );
    }
  }

  // 10. Decode Byte-Mode UTF-8 payload verbatim
  const dataBits = [];
  for (const blk of blockDefs) {
    for (const byte of blk.data) {
      for (let i = 7; i >= 0; i -= 1) {
        dataBits.push((byte >>> i) & 1);
      }
    }
  }

  let cursor = 0;
  const readBits = (len) => {
    let val = 0;
    for (let i = 0; i < len; i += 1) {
      val = (val << 1) | dataBits[cursor];
      cursor += 1;
    }
    return val;
  };

  const mode = readBits(4);
  assert.equal(mode, 0b0100, 'QR data must use Byte Mode (0100)');
  const charCountBits = version >= 10 ? 16 : 8;
  const byteLen = readBits(charCountBits);
  const payloadBytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i += 1) {
    payloadBytes[i] = readBits(8);
  }
  const decoded = new TextDecoder().decode(payloadBytes);
  return { version, maskId, blockCount: blockDefs.length, decoded };
}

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

describe('Service Duration Calculator (computeServiceDuration)', () => {
  it('computes exact calendar years, months, days from 2026-12-17 including leap years', () => {
    // Same day (2026-12-17 -> 2026-12-17) => 0-0-0
    const sameDay = utils.computeServiceDuration('2026-12-17', '2026-12-17');
    assert.equal(sameDay.years, 0);
    assert.equal(sameDay.months, 0);
    assert.equal(sameDay.days, 0);
    assert.equal(sameDay.totalDays, 0);
    assert.equal(sameDay.isBeforeLaunch, false);
    assert.equal(sameDay.formattedThai, '0 ปี 0 เดือน 0 วัน');
    assert.equal(sameDay.formattedShort, '0 วัน');

    // Before launch clamps safely
    const before = utils.computeServiceDuration('2026-12-17', '2026-12-10');
    assert.equal(before.isBeforeLaunch, true);
    assert.equal(before.totalDays, 0);
    assert.equal(before.formattedThai, '0 ปี 0 เดือน 0 วัน');

    // +15 days (2026-12-17 -> 2027-01-01)
    const plus15 = utils.computeServiceDuration('2026-12-17', '2027-01-01');
    assert.equal(plus15.years, 0);
    assert.equal(plus15.months, 0);
    assert.equal(plus15.days, 15);
    assert.equal(plus15.totalDays, 15);
    assert.equal(plus15.formattedThai, '0 ปี 0 เดือน 15 วัน');

    // +1 yr 2 mo 10 days (2026-12-17 -> 2028-02-27)
    const plus1y2m10d = utils.computeServiceDuration('2026-12-17', '2028-02-27');
    assert.equal(plus1y2m10d.years, 1);
    assert.equal(plus1y2m10d.months, 2);
    assert.equal(plus1y2m10d.days, 10);
    assert.equal(plus1y2m10d.formattedThai, '1 ปี 2 เดือน 10 วัน');

    // Leap year arithmetic: 2028 is leap year (Feb has 29 days)
    const leapDay = utils.computeServiceDuration('2026-12-17', '2028-02-29');
    assert.equal(leapDay.years, 1);
    assert.equal(leapDay.months, 2);
    assert.equal(leapDay.days, 12);
    assert.equal(leapDay.totalDays, 439);

    // Next day (2028-03-01): Feb 29 included -> 13 days past 2028-02-17 (vs 12 days in non-leap 2027)
    const afterLeap = utils.computeServiceDuration('2026-12-17', '2028-03-01');
    assert.equal(afterLeap.years, 1);
    assert.equal(afterLeap.months, 2);
    assert.equal(afterLeap.days, 13);
    assert.equal(afterLeap.totalDays, 440);

    const nonLeapMarch1 = utils.computeServiceDuration('2026-12-17', '2027-03-01');
    assert.equal(nonLeapMarch1.years, 0);
    assert.equal(nonLeapMarch1.months, 2);
    assert.equal(nonLeapMarch1.days, 12);

    // Clamped shorter month: 2028-02-29 -> 2029-02-28 (1 yr 0 mo 0 days)
    const clampedYear = utils.computeServiceDuration('2028-02-29', '2029-02-28');
    assert.equal(clampedYear.years, 1);
    assert.equal(clampedYear.months, 0);
    assert.equal(clampedYear.days, 0);
  });
});

describe('Per-Department Category Scope Resolution (resolveCategoriesForDepartment & effectiveCategoryScopeKey)', () => {
  const sampleCategories = [
    { categoryId: 'shift_morning', groupType: 'shift', name: 'เจาะเลือดเช้า', sortOrder: 10, isActive: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'shift_afternoon', groupType: 'shift', name: 'เวรบ่าย', sortOrder: 20, isActive: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'shift_morning__dept_anatpath', groupType: 'shift', name: 'เจาะเลือดเช้า (ปิด)', sortOrder: 10, isActive: false, departmentId: 'dept_anatpath', baseCategoryId: 'shift_morning' },
    { categoryId: 'shift_anat_gross', groupType: 'shift', name: 'เวรเตรียมชิ้นเนื้อด่วน', sortOrder: 35, isActive: true, departmentId: 'dept_anatpath', baseCategoryId: '' },
    { categoryId: 'leave_annual', groupType: 'leave', name: 'ลาพักผ่อน', sortOrder: 130, isActive: true, departmentId: '', baseCategoryId: '' },
  ];

  it('maps department overrides back to baseCategoryId via effectiveCategoryScopeKey', () => {
    assert.equal(utils.effectiveCategoryScopeKey({ categoryId: 'shift_morning', baseCategoryId: '' }), 'shift_morning');
    assert.equal(
      utils.effectiveCategoryScopeKey({ categoryId: 'shift_morning__dept_anatpath', baseCategoryId: 'shift_morning' }),
      'shift_morning'
    );
    assert.equal(
      utils.effectiveCategoryScopeKey({ CategoryID: 'shift_afternoon__dept_clinpath', BaseCategoryID: 'shift_afternoon' }),
      'shift_afternoon'
    );
  });

  it('resolves global templates, department overrides, and custom department categories cleanly', () => {
    // Global ('ALL' or ''): only global rows, never department overrides or dept customs
    const globalList = utils.resolveCategoriesForDepartment(sampleCategories, 'ALL');
    assert.deepEqual(
      globalList.map((c) => c.categoryId),
      ['shift_morning', 'shift_afternoon', 'leave_annual']
    );

    // Dept A (dept_clinpath): inherits all global rows untouched
    const clinList = utils.resolveCategoriesForDepartment(sampleCategories, 'dept_clinpath');
    assert.deepEqual(
      clinList.map((c) => c.categoryId),
      ['shift_morning', 'shift_afternoon', 'leave_annual']
    );
    assert.equal(clinList.find((c) => c.categoryId === 'shift_morning').isActive, true);

    // Dept B (dept_anatpath): global shift_morning replaced by override (isActive=false) + custom shift_anat_gross appended
    const anatList = utils.resolveCategoriesForDepartment(sampleCategories, 'dept_anatpath');
    assert.deepEqual(
      anatList.map((c) => c.categoryId),
      ['shift_morning__dept_anatpath', 'shift_afternoon', 'shift_anat_gross', 'leave_annual']
    );
    assert.equal(anatList[0].isActive, false);
    assert.equal(utils.effectiveCategoryScopeKey(anatList[0]), 'shift_morning');
  });
});

describe('Security Escaping, Pure-JS ISO/IEC 18004 QR Decoder & LINE Summary', () => {
  it('escapes HTML special characters and generates valid inline QR SVG', () => {
    assert.equal(
      utils.escapeHtml('<script>alert("x")</script> & \'test\''),
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;test&#39;'
    );

    const svg = utils.generateQrSvg('https://example.org/wela/?api=demo');
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
    assert.ok(svg.includes('<path d="M'));
  });

  it('decodes QR matrices via full ISO/IEC 18004 structure, alignment, format/version BCH, mask, RS syndrome=0 & UTF-8 payload', () => {
    // (a) Short URL (V3)
    const shortUrl = 'https://example.org/wela/?api=demo';
    const resShort = verifyAndDecodeQrMatrix(utils.encodeQrMatrix(shortUrl), 3);
    assert.equal(resShort.decoded, shortUrl);

    // (b) ~200-char real-length Magic Link URL (V9, avoiding real AKfy token prefix)
    const deployV9 =
      'WELA_TEST_DEPLOY_1234567890_ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789_ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789';
    const magicUrlV9 =
      'https://example-user.github.io/wela/?api=' +
      encodeURIComponent(`https://script.google.com/macros/s/${deployV9}/exec`);
    assert.ok(magicUrlV9.length >= 195 && magicUrlV9.length <= 210, `Expected ~200 chars, got ${magicUrlV9.length}`);
    const resV9 = verifyAndDecodeQrMatrix(utils.encodeQrMatrix(magicUrlV9), 9);
    assert.equal(resV9.decoded, magicUrlV9);

    // (c) ~320-char extra-long URL (V12)
    const deployV12 =
      'WELA_TEST_DEPLOY_' +
      '0123456789_ABCDEFGHIJKLMNOPQRSTUVWXYZ_'.repeat(5) +
      'EXTRA_LONG_TOKEN_01234567';
    const magicUrlV12 =
      'https://example-user.github.io/wela/?api=' +
      encodeURIComponent(`https://script.google.com/macros/s/${deployV12}/exec`);
    assert.ok(magicUrlV12.length >= 322 && magicUrlV12.length <= 340, `Expected ~325 chars for V12, got ${magicUrlV12.length}`);
    const resV12 = verifyAndDecodeQrMatrix(utils.encodeQrMatrix(magicUrlV12), 12);
    assert.equal(resV12.decoded, magicUrlV12);

    // (d) UTF-8 Thai payload round-trip check
    const utf8Payload = 'https://example.org/wela/?org=โรงพยาบาลตัวอย่าง';
    const resUtf8 = verifyAndDecodeQrMatrix(utils.encodeQrMatrix(utf8Payload));
    assert.equal(resUtf8.decoded, utf8Payload);
  });

  it('formats Thai LINE summary with remaining headcount and queue labels', () => {
    const text = utils.formatLineSummary({
      orgName: 'โรงพยาบาลตัวอย่าง (Demo Hospital)',
      departmentName: 'กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์',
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
    assert.ok(text.includes('กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์'));
    assert.ok(text.includes('คงเหลือ 9.5/10 คน'));
    assert.ok(text.includes('#1 แนน — พักผ่อน (ครึ่งเช้า)'));
    assert.ok(text.includes('[สำรอง #1] ต้น — กิจ'));
  });
});
