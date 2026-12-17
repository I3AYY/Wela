/**
 * Wela v1.0.0 — Pure Utilities:
 * - Thai Buddhist Era (>= พ.ศ. 2570 / 2027-01-01) Date & Sunday-First Calendar Grid
 * - Thai Fiscal Year (Oct–Sep) vs Calendar Year (Jan–Dec)
 * - CSV / Excel Export with strict Formula Injection Protection
 * - Client-side 1:1 Center-Crop 160x160 Avatar Processor (<= 15 KB)
 * - Pure-JS ISO/IEC 18004 QR Code SVG Generator (Versions 1–10, Byte Mode, EC L)
 * - Safe HTML Escape, Pastel Initials Avatar, LINE Summary Formatter
 */

export const MIN_DATE_ISO = '2027-01-01';
export const MIN_CE_YEAR = 2027;
export const MIN_BE_YEAR = 2570;

export const THAI_MONTHS_FULL = Object.freeze([
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
]);

export const THAI_MONTHS_SHORT = Object.freeze([
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
]);

export const THAI_WEEKDAYS_SHORT = Object.freeze(['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']);
export const THAI_WEEKDAYS_FULL = Object.freeze([
  'วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์',
]);

/* ==========================================================================
   1. Safe HTML Escaping
   ========================================================================== */

const HTML_ESC_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESC_MAP[ch]);
}

/* ==========================================================================
   2. Thai Calendar (พ.ศ. >= 2570) & Date Utilities
   ========================================================================== */

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function toIsoDate(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseIsoDate(iso) {
  if (typeof iso !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, dayOfWeek: d.getUTCDay() };
}

export function getTodayIso(now = new Date()) {
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function isBeforeMinDate(iso) {
  if (!iso || typeof iso !== 'string') return true;
  return iso.trim() < MIN_DATE_ISO;
}

export function clampToMinDate(iso) {
  if (!iso || isBeforeMinDate(iso)) return MIN_DATE_ISO;
  return iso.trim();
}

export function getDefaultCalendarMonth(now = new Date()) {
  const today = getTodayIso(now);
  if (today < MIN_DATE_ISO) {
    return { year: MIN_CE_YEAR, month: 1, date: MIN_DATE_ISO };
  }
  const p = parseIsoDate(today);
  return { year: p.year, month: p.month, date: today };
}

export function clampCalendarMonth(year, month) {
  let y = Number(year);
  let m = Number(month);
  if (!Number.isFinite(y) || !Number.isFinite(m)) {
    return { year: MIN_CE_YEAR, month: 1 };
  }
  while (m < 1) { m += 12; y -= 1; }
  while (m > 12) { m -= 12; y += 1; }
  if (y < MIN_CE_YEAR) return { year: MIN_CE_YEAR, month: 1 };
  return { year: y, month: m };
}

export function toBuddhistYear(ceYear) {
  return Number(ceYear) + 543;
}

export function toChristianYear(beYear) {
  return Number(beYear) - 543;
}

export function formatThaiMonthYear(ceYear, month, { short = false } = {}) {
  const mName = short ? THAI_MONTHS_SHORT[month - 1] : THAI_MONTHS_FULL[month - 1];
  return `${mName} พ.ศ. ${toBuddhistYear(ceYear)}`;
}

export function formatThaiDate(iso, { short = false, includeWeekday = false } = {}) {
  const p = parseIsoDate(iso);
  if (!p) return iso || '-';
  const mName = short ? THAI_MONTHS_SHORT[p.month - 1] : THAI_MONTHS_FULL[p.month - 1];
  const base = `${p.day} ${mName} ${toBuddhistYear(p.year)}`;
  if (!includeWeekday) return base;
  return `${THAI_WEEKDAYS_FULL[p.dayOfWeek]}ที่ ${base}`;
}

export function formatThaiDateTime(isoTimestamp) {
  if (!isoTimestamp) return '-';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return String(isoTimestamp);
  const dateStr = formatThaiDate(
    toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate()),
    { short: true }
  );
  return `${dateStr} ${pad2(d.getHours())}:${pad2(d.getMinutes())} น.`;
}

export function addDaysIso(iso, deltaDays) {
  const p = parseIsoDate(iso);
  if (!p) return iso;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + deltaDays));
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function daysInMonth(ceYear, month) {
  return new Date(Date.UTC(ceYear, month, 0)).getUTCDate();
}

/**
 * Build Sunday-first 7-column calendar cells (35 or 42 cells) for a given CE year/month.
 */
export function buildSundayFirstMonthGrid(ceYear, month) {
  const clamped = clampCalendarMonth(ceYear, month);
  const y = clamped.year;
  const m = clamped.month;
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  const totalDays = daysInMonth(y, m);
  const totalCells = firstDow + totalDays <= 35 ? 35 : 42;

  const startDate = new Date(Date.UTC(y, m - 1, 1 - firstDow));
  const cells = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cur = new Date(startDate.getTime() + i * 86400000);
    const cy = cur.getUTCFullYear();
    const cm = cur.getUTCMonth() + 1;
    const cd = cur.getUTCDate();
    const dow = cur.getUTCDay();
    const iso = toIsoDate(cy, cm, cd);
    cells.push({
      date: iso,
      year: cy,
      month: cm,
      day: cd,
      dayOfWeek: dow,
      isWeekend: dow === 0 || dow === 6,
      inCurrentMonth: cy === y && cm === m,
      isBeforeMin: iso < MIN_DATE_ISO,
    });
  }
  return cells;
}

/* ==========================================================================
   3. Thai Fiscal Year (1 Oct prev CE – 30 Sep CE) vs Calendar Year (Jan – Dec)
   ========================================================================== */

/**
 * Given a Buddhist Era fiscal year (e.g. 2570 -> CE 2027), returns
 * { mode: 'fiscal', beYear: 2570, ceYear: 2027, startDate: '2026-10-01', endDate: '2027-09-30',
 *   effectiveStartDate: '2027-01-01', label: 'ปีงบประมาณ 2570 (ต.ค. 2569 – ก.ย. 2570)' }.
 * Note: startDate reflects the true fiscal boundary, while effectiveStartDate clamps to 2027-01-01 when needed.
 */
export function getFiscalYearRange(beYear) {
  const be = Math.max(MIN_BE_YEAR, Number(beYear) || MIN_BE_YEAR);
  const ce = toChristianYear(be);
  const startDate = `${ce - 1}-10-01`;
  const endDate = `${ce}-09-30`;
  return {
    mode: 'fiscal',
    beYear: be,
    ceYear: ce,
    startDate,
    endDate,
    effectiveStartDate: startDate < MIN_DATE_ISO ? MIN_DATE_ISO : startDate,
    label: `ปีงบประมาณ ${be} (ต.ค. ${be - 1} – ก.ย. ${be})`,
  };
}

export function getCalendarYearRange(beYear) {
  const be = Math.max(MIN_BE_YEAR, Number(beYear) || MIN_BE_YEAR);
  const ce = toChristianYear(be);
  const startDate = `${ce}-01-01`;
  const endDate = `${ce}-12-31`;
  return {
    mode: 'calendar',
    beYear: be,
    ceYear: ce,
    startDate,
    endDate,
    effectiveStartDate: startDate < MIN_DATE_ISO ? MIN_DATE_ISO : startDate,
    label: `ปีปฏิทิน ${be} (ม.ค. – ธ.ค. ${be})`,
  };
}

export function getYearRange(mode, beYear) {
  return mode === 'fiscal' ? getFiscalYearRange(beYear) : getCalendarYearRange(beYear);
}

/**
 * Determine Thai Fiscal Year (in Buddhist Era) for an ISO date `YYYY-MM-DD`.
 * Oct (10), Nov (11), Dec (12) belong to next year's fiscal year!
 */
export function getFiscalYearBeForDate(iso) {
  const p = parseIsoDate(iso);
  if (!p) return MIN_BE_YEAR;
  const ceFiscal = p.month >= 10 ? p.year + 1 : p.year;
  return toBuddhistYear(ceFiscal);
}

export function getPeriodLabel(period) {
  if (period === 'am') return 'ครึ่งเช้า';
  if (period === 'pm') return 'ครึ่งบ่าย';
  return 'เต็มวัน';
}

export function getPeriodShort(period) {
  if (period === 'am') return 'เช้า';
  if (period === 'pm') return 'บ่าย';
  return '';
}

export function formatHalfDayNumber(num) {
  const n = Number(num || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/* ==========================================================================
   4. CSV / Excel Export with Strict Formula Injection Protection
   ========================================================================== */

const FORMULA_LEAD_RE = /^[=+\-@\t\r]/;

/**
 * Neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * by prefixing a single quote `'`. Numeric primitives remain clean numbers.
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const str = String(value);
  if (FORMULA_LEAD_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

function quoteCsvField(value) {
  const safe = sanitizeCsvCell(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvContent(headers, rows) {
  const lines = [];
  if (Array.isArray(headers) && headers.length) {
    lines.push(headers.map(quoteCsvField).join(','));
  }
  for (const row of rows || []) {
    lines.push((row || []).map(quoteCsvField).join(','));
  }
  // UTF-8 BOM so Microsoft Excel on Windows opens Thai characters cleanly
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvFile(filename, headers, rows) {
  const csv = buildCsvContent(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

/**
 * Formula-safe Excel SpreadsheetML (.xls) export (zero external deps, opens natively in Excel with Thai fonts).
 */
export function buildExcelXml(sheetName, headers, rows) {
  const safeSheet = escapeHtml(String(sheetName || 'Wela').slice(0, 31));
  const rowToXml = (cells, isHeader = false) => {
    const style = isHeader ? ' ss:StyleID="hdr"' : '';
    const cols = cells
      .map((cell) => {
        if (!isHeader && typeof cell === 'number' && Number.isFinite(cell)) {
          return `<Cell><Data ss:Type="Number">${cell}</Data></Cell>`;
        }
        const safe = escapeHtml(sanitizeCsvCell(cell));
        return `<Cell${style}><Data ss:Type="String">${safe}</Data></Cell>`;
      })
      .join('');
    return `<Row>${cols}</Row>`;
  };

  const body = [
    rowToXml(headers || [], true),
    ...(rows || []).map((r) => rowToXml(r, false)),
  ].join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="hdr">
   <Font ss:Bold="1"/>
   <Interior ss:Color="#E6F4F1" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="${safeSheet}">
  <Table>${body}</Table>
 </Worksheet>
</Workbook>`;
}

export function downloadExcelFile(filename, sheetName, headers, rows) {
  const xml = buildExcelXml(sheetName, headers, rows);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const finalName = filename.endsWith('.xls') ? filename : `${filename.replace(/\.xlsx?$/i, '')}.xls`;
  triggerBlobDownload(blob, finalName);
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}

/* ==========================================================================
   5. Avatar Helpers & 1:1 Center-Crop 160x160 Image Processor (<= 15 KB)
   ========================================================================== */

const AVATAR_HUES = [175, 38, 235, 265, 150, 78, 25, 200];

export function getInitials(nickname, fullName) {
  const src = String(nickname || fullName || '?').trim();
  if (!src) return '?';
  return Array.from(src).slice(0, 2).join('');
}

export function getAvatarHue(seed) {
  const str = String(seed || '');
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_HUES[hash % AVATAR_HUES.length];
}

export function renderAvatarHtml({ userId, nickname, fullName, dataUrl, size = 'xs' }) {
  const safeName = escapeHtml(nickname || fullName || 'ผู้ใช้');
  if (dataUrl && typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
    return `<span class="avatar avatar--${size}" title="${safeName}"><img src="${escapeHtml(dataUrl)}" alt="${safeName}" loading="lazy"></span>`;
  }
  const initials = escapeHtml(getInitials(nickname, fullName));
  const hue = getAvatarHue(userId || nickname || fullName);
  const style = `background-color: oklch(0.92 0.045 ${hue}); color: oklch(0.36 0.10 ${hue}); border-color: oklch(0.84 0.055 ${hue});`;
  return `<span class="avatar avatar--${size}" style="${style}" title="${safeName}" aria-hidden="true">${initials}</span>`;
}

/**
 * Center-crop any uploaded image file to 1:1 square, resize to 160x160,
 * and compress as WebP (or JPEG fallback) targeting <= 15 KB (max 24,000 base64 chars).
 */
export async function processAvatarFile(file, { targetPx = 160, maxBytes = 15360 } = {}) {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG หรือ WebP)');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกิน 10 MB');
  }

  const img = await loadImageFromFile(file);
  const canvas = document.createElement('canvas');
  canvas.width = targetPx;
  canvas.height = targetPx;
  const ctx = canvas.getContext('2d');

  const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const sx = Math.floor(((img.naturalWidth || img.width) - side) / 2);
  const sy = Math.floor(((img.naturalHeight || img.height) - side) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetPx, targetPx);

  // Try WebP first, then JPEG, lowering quality until <= maxBytes
  const formats = ['image/webp', 'image/jpeg'];
  let bestUrl = '';
  for (const mime of formats) {
    for (const q of [0.82, 0.72, 0.62, 0.52, 0.42]) {
      const dataUrl = canvas.toDataURL(mime, q);
      if (!dataUrl.startsWith(`data:${mime}`)) break; // Browser lacks WebP encoder
      const approxBytes = Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
      bestUrl = dataUrl;
      if (approxBytes <= maxBytes && dataUrl.length <= 24000) {
        cleanupCanvas(canvas);
        return { dataUrl, bytes: approxBytes, mime };
      }
    }
  }

  cleanupCanvas(canvas);
  if (!bestUrl) throw new Error('ไม่สามารถประมวลผลรูปภาพได้');
  const approxBytes = Math.ceil((bestUrl.length - bestUrl.indexOf(',') - 1) * 0.75);
  return { dataUrl: bestUrl, bytes: approxBytes, mime: 'image/jpeg' };
}

function cleanupCanvas(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ==========================================================================
   6. 1-Click LINE Summary Formatter (Daily / Weekly)
   ========================================================================== */

export function formatLineSummary({
  orgName = 'Wela',
  departmentName = '',
  dates = [],
  bookingsByDate = {},
  holidaysByDate = {},
  categoriesById = {},
  membersById = {},
  headcount = 0,
}) {
  const lines = [];
  lines.push(`Wela · สรุปเวรและวันลา (${departmentName || orgName})`);
  if (dates.length === 1) {
    lines.push(`วันที่ ${formatThaiDate(dates[0], { includeWeekday: true })}`);
  } else if (dates.length > 1) {
    lines.push(`ช่วงวันที่ ${formatThaiDate(dates[0], { short: true })} – ${formatThaiDate(dates[dates.length - 1], { short: true })}`);
  }
  lines.push('──────────────────');

  for (const iso of dates) {
    const list = (bookingsByDate[iso] || []).filter((b) => b.queueStatus !== 'cancelled');
    const holiday = holidaysByDate[iso];
    const header = formatThaiDate(iso, { short: true, includeWeekday: dates.length === 1 });
    const holidayTag = holiday ? ` [${holiday.title}]` : '';

    // Remaining headcount
    const absentByUser = new Map();
    for (const b of list) {
      if ((b.groupType === 'leave' || b.groupType === 'duty') && b.queueStatus === 'confirmed') {
        const w = Number(b.statWeight ?? (b.period === 'full' ? 1 : 0.5));
        absentByUser.set(b.userId, Math.min(1, (absentByUser.get(b.userId) || 0) + w));
      }
    }
    let absentTotal = 0;
    for (const v of absentByUser.values()) absentTotal += v;
    const remaining = Math.max(0, headcount - absentTotal);

    lines.push(`${header}${holidayTag} (คงเหลือ ${formatHalfDayNumber(remaining)}/${headcount} คน)`);

    const leavesAndDuties = list
      .filter((b) => b.groupType === 'leave' || b.groupType === 'duty')
      .sort((a, b) => (a.queuePosition || 99) - (b.queuePosition || 99));
    const shifts = list.filter((b) => b.groupType === 'shift');

    if (!leavesAndDuties.length && !shifts.length) {
      lines.push('  - ไม่มีรายการลงเวร/ลา');
    } else {
      if (leavesAndDuties.length) {
        lines.push('  [ลา / ไปราชการ]');
        for (const b of leavesAndDuties) {
          const u = membersById[b.userId];
          const cat = categoriesById[b.categoryId];
          const nick = u?.nickname || b.nickname || b.userId;
          const catName = cat?.shortLabel || cat?.name || b.categoryName || '';
          const periodTxt = b.period && b.period !== 'full' ? ` (${getPeriodLabel(b.period)})` : '';
          const qTxt = b.queueStatus === 'standby'
            ? `[สำรอง #${b.queuePosition || '?'}]`
            : (b.groupType === 'duty' ? '[ไปราชการ]' : `#${b.queuePosition || 1}`);
          lines.push(`  • ${qTxt} ${nick} — ${catName}${periodTxt}`);
        }
      }
      if (shifts.length) {
        lines.push('  [เวรปฏิบัติงาน]');
        for (const b of shifts) {
          const u = membersById[b.userId];
          const cat = categoriesById[b.categoryId];
          const nick = u?.nickname || b.nickname || b.userId;
          const catName = cat?.name || b.categoryName || '';
          const timeRange = cat?.timeRange ? ` (${cat.timeRange})` : '';
          const qTxt = b.queueStatus === 'standby' ? ` [สำรอง #${b.queuePosition || '?'}]` : '';
          lines.push(`  • ${catName}${timeRange}: ${nick}${qTxt}`);
        }
      }
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

export async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}

/* ==========================================================================
   7. Pure-JS ISO/IEC 18004 QR Code SVG Generator (Versions 1–10, Byte Mode, EC L)
   ========================================================================== */

const QR_SPEC_L = [
  null,
  { size: 21, align: [],           blocks: [[1, 19, 7]] },
  { size: 25, align: [6, 18],      blocks: [[1, 34, 10]] },
  { size: 29, align: [6, 22],      blocks: [[1, 55, 15]] },
  { size: 33, align: [6, 26],      blocks: [[1, 80, 20]] },
  { size: 37, align: [6, 30],      blocks: [[1, 108, 26]] },
  { size: 41, align: [6, 34],      blocks: [[2, 68, 18]] },
  { size: 45, align: [6, 22, 38],  blocks: [[2, 78, 20]] },
  { size: 49, align: [6, 24, 42],  blocks: [[2, 97, 24]] },
  { size: 53, align: [6, 26, 46],  blocks: [[2, 116, 30]] },
  { size: 57, align: [6, 28, 50],  blocks: [[2, 68, 18], [2, 69, 18]] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let v = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = v;
    GF_LOG[v] = i;
    v = v << 1;
    if (v & 0x100) v ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecLen - 1; j += 1) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[ecLen - 1] = gfMul(gen[ecLen], factor);
  }
  return rem;
}

function bchRemainder(value, poly, degree) {
  let rem = value << degree;
  for (let i = 31; i >= degree; i -= 1) {
    if ((rem >>> i) & 1) rem ^= poly << (i - degree);
  }
  return rem;
}

function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let version = -1;
  let totalDataCw = 0;
  for (let v = 1; v < QR_SPEC_L.length; v += 1) {
    const cap = QR_SPEC_L[v].blocks.reduce((acc, [cnt, dc]) => acc + cnt * dc, 0);
    const headerBytes = v >= 10 ? 3 : 2; // 4-bit mode + 8/16-bit len + 4-bit terminator approx
    if (bytes.length + headerBytes <= cap) {
      version = v;
      totalDataCw = cap;
      break;
    }
  }
  if (version === -1) {
    throw new Error('ข้อความยาวเกินขีดจำกัด QR Code (สูงสุด 270 ตัวอักษร)');
  }

  const spec = QR_SPEC_L[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalDataCw * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    dataCw.push(byte);
  }
  let padToggle = 0;
  while (dataCw.length < totalDataCw) {
    dataCw.push(padToggle % 2 === 0 ? 0xec : 0x11);
    padToggle += 1;
  }

  // Split into RS blocks & interleave
  const dataBlocks = [];
  const eccBlocks = [];
  let offset = 0;
  for (const [count, dc, ec] of spec.blocks) {
    for (let b = 0; b < count; b += 1) {
      const slice = dataCw.slice(offset, offset + dc);
      offset += dc;
      dataBlocks.push(slice);
      eccBlocks.push(rsComputeEcc(slice, ec));
    }
  }

  const interleaved = [];
  const maxDc = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDc; i += 1) {
    for (const blk of dataBlocks) if (i < blk.length) interleaved.push(blk[i]);
  }
  const maxEc = Math.max(...eccBlocks.map((b) => b.length));
  for (let i = 0; i < maxEc; i += 1) {
    for (const blk of eccBlocks) if (i < blk.length) interleaved.push(blk[i]);
  }

  const n = spec.size;
  const mat = Array.from({ length: n }, () => new Int8Array(n)); // 0=empty, 1=dark, -1=light
  const isFunc = Array.from({ length: n }, () => new Uint8Array(n));

  const setMod = (r, c, dark, fn = true) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    mat[r][c] = dark ? 1 : -1;
    if (fn) isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setMod(r, c, dark, true);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i += 1) {
    if (!isFunc[6][i]) setMod(6, i, i % 2 === 0, true);
    if (!isFunc[i][6]) setMod(i, 6, i % 2 === 0, true);
  }

  // Alignment patterns
  const centers = spec.align;
  for (const r of centers) {
    for (const c of centers) {
      if (isFunc[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setMod(r + dr, c + dc, dist === 0 || dist === 2, true);
        }
      }
    }
  }

  // Dark module & reserve format areas
  setMod(n - 8, 8, true, true);
  for (let i = 0; i < 9; i += 1) {
    if (!isFunc[8][i]) isFunc[8][i] = 1;
    if (!isFunc[i][8]) isFunc[i][8] = 1;
  }
  for (let i = 0; i < 8; i += 1) {
    isFunc[8][n - 1 - i] = 1;
    isFunc[n - 1 - i][8] = 1;
  }

  // Version info for V >= 7
  if (version >= 7) {
    const vBits = (version << 12) | bchRemainder(version, 0x1f25, 12);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = n - 11 + (i % 3);
      setMod(a, b, dark, true);
      setMod(b, a, dark, true);
    }
  }

  // Place data bits in zig-zag columns
  const bitStream = [];
  for (const byte of interleaved) {
    for (let i = 7; i >= 0; i -= 1) bitStream.push((byte >>> i) & 1);
  }
  let bi = 0;
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step += 1) {
      const r = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        const bit = bi < bitStream.length ? bitStream[bi] : 0;
        bi += 1;
        // Mask pattern 0: (r + c) % 2 === 0
        const masked = ((r + c) % 2 === 0) ? bit ^ 1 : bit;
        mat[r][c] = masked ? 1 : -1;
      }
    }
    upward = !upward;
  }

  // Write format info for EC Level L (01) + Mask 0 (000) => 0b01000 = 8
  const fmtData = (0b01 << 3) | 0;
  const fmtBits = ((fmtData << 10) | bchRemainder(fmtData, 0x537, 10)) ^ 0x5412;
  const fmtBit = (idx) => ((fmtBits >>> idx) & 1) === 1;

  for (let i = 0; i <= 5; i += 1) setMod(8, i, fmtBit(14 - i), true);
  setMod(8, 7, fmtBit(8), true);
  setMod(8, 8, fmtBit(7), true);
  setMod(7, 8, fmtBit(6), true);
  for (let i = 0; i <= 5; i += 1) setMod(5 - i, 8, fmtBit(5 - i), true);

  for (let i = 0; i <= 7; i += 1) setMod(8, n - 1 - i, fmtBit(i), true);
  for (let i = 0; i <= 6; i += 1) setMod(n - 7 + i, 8, fmtBit(14 - i), true);

  return mat;
}

/**
 * Generate a crisp, zero-dependency, scannable QR Code inline SVG string.
 */
export function generateQrSvg(text, { size = 220, fg = '#16332f', bg = '#ffffff', quietZone = 4 } = {}) {
  const mat = encodeQrMatrix(text);
  const n = mat.length;
  const total = n + quietZone * 2;
  let path = '';
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (mat[r][c] === 1) {
        path += `M${c + quietZone},${r + quietZone}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" role="img" aria-label="QR Code เชื่อมต่อ Wela" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${escapeHtml(bg)}"/><path d="${path}" fill="${escapeHtml(fg)}"/></svg>`;
}
