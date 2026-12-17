/**
 * Wela v1.1.0 — Full L0 Demo Mock Backend (All 32 GAS RPC Actions)
 *
 * Implements complete in-memory + localStorage persistent simulation of Wela's
 * Google Apps Script backend with synthetic Thai medical lab data:
 * - Org: โรงพยาบาลตัวอย่าง (Demo Hospital)
 * - 2 Departments:
 *   1. กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์ (CLINPATH)
 *   2. กลุ่มงานพยาธิวิทยากายวิภาค (ANATPATH)
 * - Per-Department Category Overrides & Custom Categories (e.g. ANATPATH disables เจาะเลือดเช้า and adds เวรเตรียมชิ้นเนื้อด่วน)
 * - Instant Admin / Head / Staff demo role switching
 * - พ.ศ. 2570 (2027) Jan–Mar pre-seeded Bookings (Confirmed, Standby, Half-Day, Duty, Shifts)
 * - Public Holidays vs Observance (Christmas, Valentine's) + Admin holiday protection
 * - Complete Queue Engine (FIFO auto-promotion, same-date type edit preserves queue, grandfathering)
 * - Strict RBAC & Department Isolation (Audit Log visible to Admin only for others; own only for Head/Staff)
 * - Simulated Email OTP: `123456`
 */
import { APP_VERSION, SCHEMA_VERSION, MIN_CALENDAR_DATE, STORAGE_KEYS } from './config.js';
import {
  addDaysIso,
  parseIsoDate,
  getYearRange,
  effectiveCategoryScopeKey,
  resolveCategoriesForDepartment,
} from './utils.js';

const LEAVE_POOL = 'LEAVE_POOL';
const DEMO_AT = String.fromCharCode(64);
const mkEmail = (user) => `${user}${DEMO_AT}demo-lab.example`;

function encodeUtf8Base64(str) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(str, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/**
 * Generates a crisp, tiny (<= 0.9 KB) pastel illustrated lab-staff SVG portrait DataURL
 * for Demo Mode so calendar chips verify real circular <img> profile photos alongside initials.
 */
function makeDemoAvatarDataUrl({ bg, shirt, skin, hair, accent, glasses = false }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">`
    + `<rect width="160" height="160" fill="${bg}"/>`
    + `<circle cx="132" cy="28" r="26" fill="${accent}" fill-opacity="0.22"/>`
    + `<path d="M26 160c6-34 26-50 54-50s48 16 54 50z" fill="${shirt}"/>`
    + `<path d="M64 111l16 20 16-20" fill="#ffffff" fill-opacity="0.92"/>`
    + `<rect x="70" y="92" width="20" height="22" rx="9" fill="${skin}"/>`
    + `<circle cx="80" cy="68" r="30" fill="${skin}"/>`
    + `<path d="M49 66c0-22 13-35 31-35s31 13 31 35c-5-11-16-16-31-16s-26 5-31 16z" fill="${hair}"/>`
    + `<circle cx="69" cy="70" r="3" fill="#233230"/><circle cx="91" cy="70" r="3" fill="#233230"/>`
    + (glasses
      ? `<circle cx="69" cy="70" r="8" fill="none" stroke="${accent}" stroke-width="2.4"/><circle cx="91" cy="70" r="8" fill="none" stroke="${accent}" stroke-width="2.4"/><line x1="77" y1="70" x2="83" y2="70" stroke="${accent}" stroke-width="2.4"/>`
      : '')
    + `<path d="M72 82c4 4 12 4 16 0" fill="none" stroke="#8e5a4d" stroke-width="2.6" stroke-linecap="round"/>`
    + `</svg>`;
  return `data:image/svg+xml;base64,${encodeUtf8Base64(svg)}`;
}

function normalizeScopeKey(scope) {
  const s = String(scope || '').trim();
  if (!s) return '';
  if (s.toLowerCase() === 'leave' || s.toUpperCase() === LEAVE_POOL) return LEAVE_POOL;
  return s;
}

function categoryToDto(cat) {
  if (!cat) return null;
  return {
    ...cat,
    departmentId: String(cat.departmentId || ''),
    baseCategoryId: String(cat.baseCategoryId || ''),
    quotaScopeKey: effectiveCategoryScopeKey(cat),
  };
}

function makeInitialCategories() {
  return [
    // Global Shifts (3)
    { categoryId: 'shift_morning_blood', groupType: 'shift', name: 'เจาะเลือดเช้า', shortLabel: 'เจาะเลือด', timeRange: '07:00–08:00', dayRule: 'workday', countsHolidays: false, allowHalfDay: false, consumesQuota: true, colorToken: 'shift-morning', isActive: true, sortOrder: 10, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'shift_afternoon', groupType: 'shift', name: 'เวรบ่าย', shortLabel: 'เวรบ่าย', timeRange: '16:00–24:00', dayRule: 'workday', countsHolidays: false, allowHalfDay: false, consumesQuota: true, colorToken: 'shift-afternoon', isActive: true, sortOrder: 20, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'shift_holiday_full', groupType: 'shift', name: 'เวรเช้า-บ่าย วันหยุดราชการและนักขัตฤกษ์', shortLabel: 'เวรวันหยุด', timeRange: '08:00–24:00', dayRule: 'holiday', countsHolidays: false, allowHalfDay: false, consumesQuota: true, colorToken: 'shift-holiday', isActive: true, sortOrder: 30, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    // Per-Department Showcase for ANATPATH: disable morning blood draw + add custom tissue-prep shift
    { categoryId: 'shift_morning_blood__dept_anatpath', groupType: 'shift', name: 'เจาะเลือดเช้า', shortLabel: 'เจาะเลือด', timeRange: '07:00–08:00', dayRule: 'workday', countsHolidays: false, allowHalfDay: false, consumesQuota: true, colorToken: 'shift-morning', isActive: false, sortOrder: 10, isSystemDefault: true, departmentId: 'dept_anatpath', baseCategoryId: 'shift_morning_blood' },
    { categoryId: 'shift_anat_gross', groupType: 'shift', name: 'เวรเตรียมชิ้นเนื้อด่วน', shortLabel: 'ชิ้นเนื้อด่วน', timeRange: '16:30–20:30', dayRule: 'workday', countsHolidays: false, allowHalfDay: false, consumesQuota: true, colorToken: 'shift-custom', isActive: true, sortOrder: 35, isSystemDefault: false, departmentId: 'dept_anatpath', baseCategoryId: '' },
    // Global Leaves (11)
    { categoryId: 'leave_sick', groupType: 'leave', name: 'ลาป่วย', shortLabel: 'ป่วย', timeRange: '', dayRule: 'all', countsHolidays: false, allowHalfDay: true, consumesQuota: true, colorToken: 'leave-sick', isActive: true, sortOrder: 110, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_personal', groupType: 'leave', name: 'ลากิจส่วนตัว', shortLabel: 'กิจ', timeRange: '', dayRule: 'all', countsHolidays: false, allowHalfDay: true, consumesQuota: true, colorToken: 'leave-personal', isActive: true, sortOrder: 120, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_annual', groupType: 'leave', name: 'ลาพักผ่อน', shortLabel: 'พักผ่อน', timeRange: '', dayRule: 'all', countsHolidays: false, allowHalfDay: true, consumesQuota: true, colorToken: 'leave-annual', isActive: true, sortOrder: 130, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_paternity', groupType: 'leave', name: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร', shortLabel: 'ช่วยคลอด', timeRange: '', dayRule: 'all', countsHolidays: false, allowHalfDay: false, consumesQuota: true, colorToken: 'leave-paternity', isActive: true, sortOrder: 140, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_maternity', groupType: 'leave', name: 'ลาคลอดบุตร', shortLabel: 'ลาคลอด', timeRange: '', dayRule: 'all', countsHolidays: true, allowHalfDay: false, consumesQuota: false, colorToken: 'leave-maternity', isActive: true, sortOrder: 150, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_ordain_hajj', groupType: 'leave', name: 'ลาอุปสมบท หรือลาไปประกอบพิธีฮัจย์', shortLabel: 'อุปสมบท/ฮัจย์', timeRange: '', dayRule: 'all', countsHolidays: true, allowHalfDay: false, consumesQuota: false, colorToken: 'leave-ordain', isActive: true, sortOrder: 160, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_military', groupType: 'leave', name: 'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล', shortLabel: 'ตรวจเลือก', timeRange: '', dayRule: 'all', countsHolidays: true, allowHalfDay: false, consumesQuota: false, colorToken: 'leave-military', isActive: true, sortOrder: 170, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_study', groupType: 'leave', name: 'ลาไปศึกษา ฝึกอบรม ปฏิบัติการวิจัย หรือดูงาน', shortLabel: 'ลาศึกษา', timeRange: '', dayRule: 'all', countsHolidays: true, allowHalfDay: false, consumesQuota: false, colorToken: 'leave-study', isActive: true, sortOrder: 180, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_intl_org', groupType: 'leave', name: 'ลาไปปฏิบัติงานในองค์การระหว่างประเทศ', shortLabel: 'องค์การฯ', timeRange: '', dayRule: 'all', countsHolidays: true, allowHalfDay: false, consumesQuota: false, colorToken: 'leave-intl', isActive: true, sortOrder: 190, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_spouse', groupType: 'leave', name: 'ลาติดตามคู่สมรส', shortLabel: 'ติดตามคู่สมรส', timeRange: '', dayRule: 'all', countsHolidays: true, allowHalfDay: false, consumesQuota: false, colorToken: 'leave-spouse', isActive: true, sortOrder: 200, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'leave_rehab', groupType: 'leave', name: 'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ', shortLabel: 'ฟื้นฟูอาชีพ', timeRange: '', dayRule: 'all', countsHolidays: true, allowHalfDay: false, consumesQuota: false, colorToken: 'leave-rehab', isActive: true, sortOrder: 210, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    // Global Official Duties (3)
    { categoryId: 'duty_official', groupType: 'duty', name: 'ไปราชการ', shortLabel: 'ไปราชการ', timeRange: '', dayRule: 'all', countsHolidays: false, allowHalfDay: true, consumesQuota: false, colorToken: 'duty-official', isActive: true, sortOrder: 310, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'duty_meeting', groupType: 'duty', name: 'ประชุม / สัมมนา', shortLabel: 'ประชุม', timeRange: '', dayRule: 'all', countsHolidays: false, allowHalfDay: true, consumesQuota: false, colorToken: 'duty-meeting', isActive: true, sortOrder: 320, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
    { categoryId: 'duty_training', groupType: 'duty', name: 'อบรม / ดูงาน', shortLabel: 'อบรม', timeRange: '', dayRule: 'all', countsHolidays: false, allowHalfDay: true, consumesQuota: false, colorToken: 'duty-training', isActive: true, sortOrder: 330, isSystemDefault: true, departmentId: '', baseCategoryId: '' },
  ];
}

function makeSeedDb() {
  const now = '2027-01-02T08:00:00.000Z';
  const departments = [
    { departmentId: 'dept_clinpath', name: 'กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์', code: 'CLINPATH', isActive: true, quotaConfigured: true, sortOrder: 1, createdAt: now },
    { departmentId: 'dept_anatpath', name: 'กลุ่มงานพยาธิวิทยากายวิภาค', code: 'ANATPATH', isActive: true, quotaConfigured: true, sortOrder: 2, createdAt: now },
  ];

  const users = [
    // CLINPATH (10 active + 1 pending)
    { userId: 'u_admin', username: 'admin', password: 'password123', fullName: 'ทนพ. ธนกร ศิริวัฒน์', nickname: 'พี่ต้น', email: mkEmail('admin'), departmentId: 'dept_clinpath', position: 'หัวหน้ากลุ่มงานเทคนิคการแพทย์ (ผู้ดูแลระบบ)', role: 'admin', status: 'active', countsInHeadcount: false, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'system' },
    { userId: 'u_head_clinpath', username: 'head_clinpath', password: 'password123', fullName: 'ทนพญ. ปวีณา อรุณรุ่ง', nickname: 'พี่ปุ้ย', email: mkEmail('head.clinpath'), departmentId: 'dept_clinpath', position: 'นักเทคนิคการแพทย์ชำนาญการ (หัวหน้าพยาธิคลินิก)', role: 'head', status: 'active', countsInHeadcount: true, hasAvatar: true, avatarVersion: 1, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_01', username: 'staff_clinpath', password: 'password123', fullName: 'ทนพ. กิตติภพ จันทร์เพ็ญ', nickname: 'บาส', email: mkEmail('bas.clinpath'), departmentId: 'dept_clinpath', position: 'นักเทคนิคการแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: true, avatarVersion: 1, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_02', username: 'ploy_clinpath', password: 'password123', fullName: 'ทนพญ. พิมพ์ชนก รัตนมณี', nickname: 'พลอย', email: mkEmail('ploy.clinpath'), departmentId: 'dept_clinpath', position: 'นักเทคนิคการแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_03', username: 'oat_clinpath', password: 'password123', fullName: 'ทนพ. ณัฐพล สุขสวัสดิ์', nickname: 'โอ๊ต', email: mkEmail('oat.clinpath'), departmentId: 'dept_clinpath', position: 'นักเทคนิคการแพทย์ชำนาญการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_04', username: 'mint_clinpath', password: 'password123', fullName: 'ทนพญ. ชนิดาภา เกษมสุข', nickname: 'มิ้นท์', email: mkEmail('mint.clinpath'), departmentId: 'dept_clinpath', position: 'นักเทคนิคการแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: true, avatarVersion: 1, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_05', username: 'frame_clinpath', password: 'password123', fullName: 'นาย พีรพัฒน์ วรรณศิลป์', nickname: 'เฟรม', email: mkEmail('frame.clinpath'), departmentId: 'dept_clinpath', position: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_06', username: 'beam_clinpath', password: 'password123', fullName: 'ทนพญ. วรัญญา ทองคำ', nickname: 'บีม', email: mkEmail('beam.clinpath'), departmentId: 'dept_clinpath', position: 'นักเทคนิคการแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_07', username: 'golf_clinpath', password: 'password123', fullName: 'นาย อภิสิทธิ์ บุญเรือง', nickname: 'กอล์ฟ', email: mkEmail('golf.clinpath'), departmentId: 'dept_clinpath', position: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_08', username: 'may_clinpath', password: 'password123', fullName: 'ทนพญ. สุพิชชา ใจดี', nickname: 'เมย์', email: mkEmail('may.clinpath'), departmentId: 'dept_clinpath', position: 'นักเทคนิคการแพทย์ชำนาญการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_clinpath_pending', username: 'new_lab', password: 'password123', fullName: 'ทนพ. ศุภกร อินทร์แก้ว', nickname: 'ไนซ์', email: mkEmail('nice.clinpath'), departmentId: 'dept_clinpath', position: 'นักเทคนิคการแพทย์ปฏิบัติการ (บรรจุใหม่)', role: 'staff', status: 'pending', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: '' },

    // ANATPATH (10 active)
    { userId: 'u_head_anatpath', username: 'head_anatpath', password: 'password123', fullName: 'ทนพญ. ดารารัตน์ แสงทอง', nickname: 'พี่ดา', email: mkEmail('head.anatpath'), departmentId: 'dept_anatpath', position: 'นักวิทยาศาสตร์การแพทย์ชำนาญการ (หัวหน้าพยาธิกายวิภาค)', role: 'head', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_01', username: 'arm_anatpath', password: 'password123', fullName: 'ทนพ. ภาณุพงศ์ เลิศล้ำ', nickname: 'อาร์ม', email: mkEmail('arm.anatpath'), departmentId: 'dept_anatpath', position: 'นักวิทยาศาสตร์การแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_02', username: 'fern_anatpath', password: 'password123', fullName: 'ทนพญ. ภัทรวดี มณีรัตน์', nickname: 'เฟิร์น', email: mkEmail('fern.anatpath'), departmentId: 'dept_anatpath', position: 'นักเทคนิคการแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_03', username: 'bank_anatpath', password: 'password123', fullName: 'ทนพ. พงศกร วัฒนากูล', nickname: 'แบงค์', email: mkEmail('bank.anatpath'), departmentId: 'dept_anatpath', position: 'นักวิทยาศาสตร์การแพทย์ชำนาญการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_04', username: 'bow_anatpath', password: 'password123', fullName: 'ทนพญ. กนกพร พูลทรัพย์', nickname: 'โบว์', email: mkEmail('bow.anatpath'), departmentId: 'dept_anatpath', position: 'นักเทคนิคการแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_05', username: 'top_anatpath', password: 'password123', fullName: 'นาย วรวุฒิ เจริญผล', nickname: 'ท็อป', email: mkEmail('top.anatpath'), departmentId: 'dept_anatpath', position: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_06', username: 'nook_anatpath', password: 'password123', fullName: 'ทนพญ. ปณิดา โชติช่วง', nickname: 'นุ๊ก', email: mkEmail('nook.anatpath'), departmentId: 'dept_anatpath', position: 'นักวิทยาศาสตร์การแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_07', username: 'ice_anatpath', password: 'password123', fullName: 'ทนพ. ธีรภัทร พิทักษ์วงศ์', nickname: 'ไอซ์', email: mkEmail('ice.anatpath'), departmentId: 'dept_anatpath', position: 'นักเทคนิคการแพทย์ปฏิบัติการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_08', username: 'pear_anatpath', password: 'password123', fullName: 'ทนพญ. แพรวา นาคประเสริฐ', nickname: 'แพร', email: mkEmail('pear.anatpath'), departmentId: 'dept_anatpath', position: 'นักวิทยาศาสตร์การแพทย์ชำนาญการ', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
    { userId: 'u_anatpath_09', username: 'job_anatpath', password: 'password123', fullName: 'นาย อนุชา รุ่งโรจน์', nickname: 'จ๊อบ', email: mkEmail('job.anatpath'), departmentId: 'dept_anatpath', position: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์', role: 'staff', status: 'active', countsInHeadcount: true, hasAvatar: false, avatarVersion: 0, tokenVersion: 1, createdAt: now, updatedAt: now, approvedBy: 'u_admin' },
  ];

  const quotas = [
    { quotaId: 'q_clinpath_leave', departmentId: 'dept_clinpath', scopeKey: LEAVE_POOL, specificDate: '', dailyLimit: 2, reason: '', updatedBy: 'u_admin', updatedAt: now },
    { quotaId: 'q_clinpath_sm', departmentId: 'dept_clinpath', scopeKey: 'shift_morning_blood', specificDate: '', dailyLimit: 2, reason: '', updatedBy: 'u_admin', updatedAt: now },
    { quotaId: 'q_clinpath_sa', departmentId: 'dept_clinpath', scopeKey: 'shift_afternoon', specificDate: '', dailyLimit: 2, reason: '', updatedBy: 'u_admin', updatedAt: now },
    { quotaId: 'q_clinpath_sh', departmentId: 'dept_clinpath', scopeKey: 'shift_holiday_full', specificDate: '', dailyLimit: 2, reason: '', updatedBy: 'u_admin', updatedAt: now },
    { quotaId: 'q_clinpath_ovr1', departmentId: 'dept_clinpath', scopeKey: LEAVE_POOL, specificDate: '2027-01-15', dailyLimit: 3, reason: 'หลังตรวจรับรองคุณภาพ HA ขยายโควต้าลาเพิ่ม', updatedBy: 'u_head_clinpath', updatedAt: now },

    { quotaId: 'q_anatpath_leave', departmentId: 'dept_anatpath', scopeKey: LEAVE_POOL, specificDate: '', dailyLimit: 2, reason: '', updatedBy: 'u_admin', updatedAt: now },
    { quotaId: 'q_anatpath_sa', departmentId: 'dept_anatpath', scopeKey: 'shift_afternoon', specificDate: '', dailyLimit: 2, reason: '', updatedBy: 'u_admin', updatedAt: now },
    { quotaId: 'q_anatpath_sh', departmentId: 'dept_anatpath', scopeKey: 'shift_holiday_full', specificDate: '', dailyLimit: 2, reason: '', updatedBy: 'u_admin', updatedAt: now },
    { quotaId: 'q_anatpath_ag', departmentId: 'dept_anatpath', scopeKey: 'shift_anat_gross', specificDate: '', dailyLimit: 1, reason: '', updatedBy: 'u_admin', updatedAt: now },
  ];

  const holidays = [
    { holidayId: 'hol_2027_0101', date: '2027-01-01', title: 'วันขึ้นปีใหม่', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0104_adm', date: '2027-01-04', title: 'วันหยุดราชการกรณีพิเศษ (ประกาศหน่วยงาน)', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'admin', isActive: true, updatedBy: 'u_admin', updatedAt: now },
    { holidayId: 'hol_2027_0214', date: '2027-02-14', title: 'วันวาเลนไทน์', holidayKind: 'observance', isNonWorkingDay: false, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0221', date: '2027-02-21', title: 'วันมาฆบูชา', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0222', date: '2027-02-22', title: 'วันหยุดชดเชยวันมาฆบูชา', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0406', date: '2027-04-06', title: 'วันจักรี', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0413', date: '2027-04-13', title: 'วันสงกรานต์', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0414', date: '2027-04-14', title: 'วันสงกรานต์', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0415', date: '2027-04-15', title: 'วันสงกรานต์', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0504', date: '2027-05-04', title: 'วันฉัตรมงคล', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0520', date: '2027-05-20', title: 'วันวิสาขบูชา', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0603', date: '2027-06-03', title: 'วันเฉลิมพระชนมพรรษาสมเด็จพระนางเจ้าฯ', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0719', date: '2027-07-19', title: 'วันอาสาฬหบูชา', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0728', date: '2027-07-28', title: 'วันเฉลิมพระชนมพรรษา รัชกาลที่ 10', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_0812', date: '2027-08-12', title: 'วันแม่แห่งชาติ', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_1013', date: '2027-10-13', title: 'วันนวมินทรมหาราช', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_1023', date: '2027-10-23', title: 'วันปิยมหาราช', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_1205', date: '2027-12-05', title: 'วันพ่อแห่งชาติ', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_1210', date: '2027-12-10', title: 'วันรัฐธรรมนูญ', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_1225', date: '2027-12-25', title: 'วันคริสต์มาส', holidayKind: 'observance', isNonWorkingDay: false, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
    { holidayId: 'hol_2027_1231', date: '2027-12-31', title: 'วันสิ้นปี', holidayKind: 'public_holiday', isNonWorkingDay: true, source: 'google_sync', isActive: true, updatedBy: 'system', updatedAt: now },
  ];

  // Rich Jan–Mar 2027 (พ.ศ. 2570) Seed Bookings
  const rawBookings = [
    // Jan 5 (Tue): 2 Confirmed Leaves + 1 Standby Leave + 1 Duty + Morning/Afternoon Shifts
    ['bk_001', 'grp_01', 'dept_clinpath', 'u_clinpath_01', 'leave', 'leave_annual', '2027-01-05', 'full', 1, LEAVE_POOL, 'confirmed', 1, '2027-01-02T08:01:00.000Z', 'พาครอบครัวทำธุระต่างจังหวัด'],
    ['bk_002', 'grp_02', 'dept_clinpath', 'u_clinpath_02', 'leave', 'leave_personal', '2027-01-05', 'am', 0.5, LEAVE_POOL, 'confirmed', 2, '2027-01-02T08:15:00.000Z', 'ติดต่อธนาคารช่วงเช้า'],
    ['bk_003', 'grp_03', 'dept_clinpath', 'u_clinpath_03', 'leave', 'leave_annual', '2027-01-05', 'full', 1, LEAVE_POOL, 'standby', 1, '2027-01-02T09:30:00.000Z', 'ต่อคิวสำรองลาพักผ่อน'],
    ['bk_004', 'grp_04', 'dept_clinpath', 'u_head_clinpath', 'duty', 'duty_meeting', '2027-01-05', 'pm', 0.5, '', 'confirmed', 1, '2027-01-02T08:40:00.000Z', 'ประชุมคณะกรรมการคุณภาพห้องแล็บ'],
    ['bk_005', 'grp_05', 'dept_clinpath', 'u_clinpath_04', 'shift', 'shift_morning_blood', '2027-01-05', 'full', 1, 'shift_morning_blood', 'confirmed', 1, '2027-01-02T08:05:00.000Z', ''],
    ['bk_006', 'grp_06', 'dept_clinpath', 'u_clinpath_05', 'shift', 'shift_morning_blood', '2027-01-05', 'full', 1, 'shift_morning_blood', 'confirmed', 2, '2027-01-02T08:06:00.000Z', ''],
    ['bk_007', 'grp_07', 'dept_clinpath', 'u_clinpath_06', 'shift', 'shift_afternoon', '2027-01-05', 'full', 1, 'shift_afternoon', 'confirmed', 1, '2027-01-02T08:10:00.000Z', ''],
    ['bk_008', 'grp_08', 'dept_clinpath', 'u_clinpath_07', 'shift', 'shift_afternoon', '2027-01-05', 'full', 1, 'shift_afternoon', 'confirmed', 2, '2027-01-02T08:11:00.000Z', ''],

    // Jan 6 (Wed): Multi-day annual continuation + Sick leave + Shifts
    ['bk_009', 'grp_01', 'dept_clinpath', 'u_clinpath_01', 'leave', 'leave_annual', '2027-01-06', 'full', 1, LEAVE_POOL, 'confirmed', 1, '2027-01-02T08:01:00.000Z', 'พาครอบครัวทำธุระต่างจังหวัด'],
    ['bk_010', 'grp_09', 'dept_clinpath', 'u_clinpath_08', 'leave', 'leave_sick', '2027-01-06', 'pm', 0.5, LEAVE_POOL, 'confirmed', 2, '2027-01-02T10:00:00.000Z', 'พบแพทย์ตามนัด'],
    ['bk_011', 'grp_10', 'dept_clinpath', 'u_clinpath_02', 'shift', 'shift_morning_blood', '2027-01-06', 'full', 1, 'shift_morning_blood', 'confirmed', 1, '2027-01-02T08:20:00.000Z', ''],
    ['bk_012', 'grp_11', 'dept_clinpath', 'u_clinpath_03', 'shift', 'shift_afternoon', '2027-01-06', 'full', 1, 'shift_afternoon', 'confirmed', 1, '2027-01-02T08:25:00.000Z', ''],

    // Jan 9 (Sat) & Jan 10 (Sun): Holiday full shifts
    ['bk_013', 'grp_12', 'dept_clinpath', 'u_clinpath_04', 'shift', 'shift_holiday_full', '2027-01-09', 'full', 1, 'shift_holiday_full', 'confirmed', 1, '2027-01-02T08:30:00.000Z', ''],
    ['bk_014', 'grp_13', 'dept_clinpath', 'u_clinpath_05', 'shift', 'shift_holiday_full', '2027-01-09', 'full', 1, 'shift_holiday_full', 'confirmed', 2, '2027-01-02T08:31:00.000Z', ''],
    ['bk_015', 'grp_14', 'dept_clinpath', 'u_clinpath_06', 'shift', 'shift_holiday_full', '2027-01-10', 'full', 1, 'shift_holiday_full', 'confirmed', 1, '2027-01-02T08:35:00.000Z', ''],

    // Jan 12 (Tue): Official Training Duty + Shift
    ['bk_016', 'grp_15', 'dept_clinpath', 'u_clinpath_02', 'duty', 'duty_training', '2027-01-12', 'full', 1, '', 'confirmed', 1, '2027-01-03T07:30:00.000Z', 'อบรมเครื่องวิเคราะห์อัตโนมัติประจำปี'],
    ['bk_017', 'grp_16', 'dept_clinpath', 'u_clinpath_01', 'shift', 'shift_morning_blood', '2027-01-12', 'full', 1, 'shift_morning_blood', 'confirmed', 1, '2027-01-03T08:00:00.000Z', ''],
    ['bk_018', 'grp_17', 'dept_clinpath', 'u_clinpath_08', 'shift', 'shift_afternoon', '2027-01-12', 'full', 1, 'shift_afternoon', 'confirmed', 1, '2027-01-03T08:02:00.000Z', ''],

    // Jan 15 (Fri): SpecificDate Quota Override = 3 (3 confirmed leaves!)
    ['bk_019', 'grp_18', 'dept_clinpath', 'u_clinpath_03', 'leave', 'leave_annual', '2027-01-15', 'full', 1, LEAVE_POOL, 'confirmed', 1, '2027-01-03T09:00:00.000Z', ''],
    ['bk_020', 'grp_19', 'dept_clinpath', 'u_clinpath_04', 'leave', 'leave_personal', '2027-01-15', 'full', 1, LEAVE_POOL, 'confirmed', 2, '2027-01-03T09:10:00.000Z', ''],
    ['bk_021', 'grp_20', 'dept_clinpath', 'u_clinpath_07', 'leave', 'leave_annual', '2027-01-15', 'am', 0.5, LEAVE_POOL, 'confirmed', 3, '2027-01-03T09:20:00.000Z', 'โควต้าวันพิเศษ 3 คน'],
    ['bk_022', 'grp_21', 'dept_clinpath', 'u_clinpath_01', 'shift', 'shift_afternoon', '2027-01-15', 'full', 1, 'shift_afternoon', 'confirmed', 1, '2027-01-03T09:30:00.000Z', ''],

    // Jan 20 (Wed): Duty Official + Leave + Standby
    ['bk_023', 'grp_22', 'dept_clinpath', 'u_clinpath_05', 'leave', 'leave_annual', '2027-01-20', 'full', 1, LEAVE_POOL, 'confirmed', 1, '2027-01-04T08:00:00.000Z', ''],
    ['bk_024', 'grp_23', 'dept_clinpath', 'u_clinpath_06', 'leave', 'leave_annual', '2027-01-20', 'full', 1, LEAVE_POOL, 'confirmed', 2, '2027-01-04T08:05:00.000Z', ''],
    ['bk_025', 'grp_24', 'dept_clinpath', 'u_clinpath_01', 'leave', 'leave_personal', '2027-01-20', 'full', 1, LEAVE_POOL, 'standby', 1, '2027-01-04T08:15:00.000Z', 'รอคิวสำรอง'],
    ['bk_026', 'grp_25', 'dept_clinpath', 'u_head_clinpath', 'duty', 'duty_official', '2027-01-20', 'full', 1, '', 'confirmed', 1, '2027-01-04T08:20:00.000Z', 'ตรวจเยี่ยมเครือข่าย รพ.สต.'],

    // Feb 2027 (CLINPATH)
    ['bk_027', 'grp_26', 'dept_clinpath', 'u_clinpath_01', 'leave', 'leave_annual', '2027-02-10', 'full', 1, LEAVE_POOL, 'confirmed', 1, '2027-01-10T08:00:00.000Z', ''],
    ['bk_028', 'grp_27', 'dept_clinpath', 'u_clinpath_02', 'shift', 'shift_morning_blood', '2027-02-10', 'full', 1, 'shift_morning_blood', 'confirmed', 1, '2027-01-10T08:05:00.000Z', ''],
    ['bk_029', 'grp_28', 'dept_clinpath', 'u_clinpath_04', 'shift', 'shift_holiday_full', '2027-02-22', 'full', 1, 'shift_holiday_full', 'confirmed', 1, '2027-01-12T08:00:00.000Z', 'เวรวันหยุดชดเชยมาฆบูชา'],

    // Mar 2027 (CLINPATH)
    ['bk_030', 'grp_29', 'dept_clinpath', 'u_clinpath_08', 'duty', 'duty_training', '2027-03-04', 'full', 1, '', 'confirmed', 1, '2027-02-01T09:00:00.000Z', 'อบรมวิชาการเทคนิคการแพทย์'],
    ['bk_031', 'grp_30', 'dept_clinpath', 'u_clinpath_01', 'shift', 'shift_afternoon', '2027-03-04', 'full', 1, 'shift_afternoon', 'confirmed', 1, '2027-02-01T09:15:00.000Z', ''],

    // Jan–Feb 2027 (ANATPATH — showcases custom shift_anat_gross!)
    ['bk_a01', 'grp_a1', 'dept_anatpath', 'u_anatpath_01', 'leave', 'leave_annual', '2027-01-05', 'full', 1, LEAVE_POOL, 'confirmed', 1, '2027-01-02T08:00:00.000Z', ''],
    ['bk_a02', 'grp_a2', 'dept_anatpath', 'u_anatpath_02', 'leave', 'leave_sick', '2027-01-05', 'am', 0.5, LEAVE_POOL, 'confirmed', 2, '2027-01-02T08:10:00.000Z', ''],
    ['bk_a03', 'grp_a3', 'dept_anatpath', 'u_anatpath_03', 'leave', 'leave_annual', '2027-01-05', 'full', 1, LEAVE_POOL, 'standby', 1, '2027-01-02T08:25:00.000Z', ''],
    ['bk_a04', 'grp_a4', 'dept_anatpath', 'u_head_anatpath', 'duty', 'duty_official', '2027-01-05', 'full', 1, '', 'confirmed', 1, '2027-01-02T08:30:00.000Z', 'ประชุมเครือข่ายพยาธิวิทยาเขตสุขภาพ'],
    ['bk_a05', 'grp_a5', 'dept_anatpath', 'u_anatpath_04', 'shift', 'shift_anat_gross', '2027-01-05', 'full', 1, 'shift_anat_gross', 'confirmed', 1, '2027-01-02T08:05:00.000Z', 'เตรียมชิ้นเนื้อด่วน'],
    ['bk_a06', 'grp_a6', 'dept_anatpath', 'u_anatpath_05', 'shift', 'shift_afternoon', '2027-01-05', 'full', 1, 'shift_afternoon', 'confirmed', 1, '2027-01-02T08:07:00.000Z', ''],
    ['bk_a07', 'grp_a7', 'dept_anatpath', 'u_anatpath_06', 'shift', 'shift_holiday_full', '2027-01-09', 'full', 1, 'shift_holiday_full', 'confirmed', 1, '2027-01-02T08:12:00.000Z', ''],
    ['bk_a08', 'grp_a8', 'dept_anatpath', 'u_anatpath_07', 'leave', 'leave_annual', '2027-02-11', 'full', 1, LEAVE_POOL, 'confirmed', 1, '2027-01-15T08:00:00.000Z', ''],
  ];

  const bookings = rawBookings.map((r) => ({
    bookingId: r[0],
    bookingGroupId: r[1],
    departmentId: r[2],
    userId: r[3],
    groupType: r[4],
    categoryId: r[5],
    date: r[6],
    period: r[7],
    statWeight: r[8],
    quotaScopeKey: r[9],
    queueStatus: r[10],
    queuePosition: r[11],
    queueTimestamp: r[12],
    note: r[13],
    createdBy: r[3],
    createdAt: r[12],
    updatedBy: r[3],
    updatedAt: r[12],
    cancelledAt: '',
  }));

  const notifications = [
    { notifId: 'ntf_01', userId: 'u_admin', kind: 'new_registration', title: 'มีผู้สมัครสมาชิกใหม่รออนุมัติ', message: 'ทนพ. ศุภกร อินทร์แก้ว (ไนซ์) สมัครเข้าสังกัดกลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์', refDate: '2027-01-02', isRead: false, createdAt: '2027-01-02T09:00:00.000Z' },
    { notifId: 'ntf_02', userId: 'u_clinpath_01', kind: 'standby_promoted', title: 'ยินดีต้อนรับสู่ Wela โหมดทดลองใช้งาน', message: 'ลองยกเลิกคิวลาวันที่ 5 ม.ค. 2570 เพื่อดูระบบเลื่อนคิวสำรองอัตโนมัติ', refDate: '2027-01-05', isRead: false, createdAt: '2027-01-02T09:10:00.000Z' },
    { notifId: 'ntf_03', userId: 'u_head_clinpath', kind: 'quota_changed', title: 'บันทึกโควต้าวันพิเศษ 15 ม.ค. 2570', message: 'ปรับโควต้าลาวันที่ 15 ม.ค. 2570 เป็น 3 คนเรียบร้อยแล้ว', refDate: '2027-01-15', isRead: false, createdAt: '2027-01-02T09:15:00.000Z' },
  ];

  const auditLogs = [
    { logId: 'log_01', timestamp: '2027-01-02T08:00:00.000Z', actorUserId: 'u_admin', actorName: 'พี่ต้น', targetUserId: 'u_admin', targetName: 'พี่ต้น', departmentId: 'dept_clinpath', actionType: 'org_setup', summary: 'ตั้งค่าองค์กรเริ่มต้น โรงพยาบาลตัวอย่าง (Demo Hospital)', meta: {} },
    { logId: 'log_02', timestamp: '2027-01-02T08:01:00.000Z', actorUserId: 'u_clinpath_01', actorName: 'บาส', targetUserId: 'u_clinpath_01', targetName: 'บาส', departmentId: 'dept_clinpath', actionType: 'create_booking', summary: 'บันทึก ลาพักผ่อน วันที่ 2027-01-05 ถึง 2027-01-06 (คิวหลัก #1)', meta: { bookingId: 'bk_001' } },
    { logId: 'log_03', timestamp: '2027-01-02T08:40:00.000Z', actorUserId: 'u_head_clinpath', actorName: 'พี่ปุ้ย', targetUserId: 'u_head_clinpath', targetName: 'พี่ปุ้ย', departmentId: 'dept_clinpath', actionType: 'update_quota', summary: 'กำหนดโควต้าวันพิเศษ 2027-01-15 โควต้าลา = 3 คน', meta: { date: '2027-01-15', dailyLimit: 3 } },
  ];

  const avatars = {
    u_head_clinpath: {
      dataUrl: makeDemoAvatarDataUrl({ bg: '#e3f2ef', shirt: '#2f8f83', skin: '#f3d1b8', hair: '#2e2b33', accent: '#625ca8', glasses: true }),
      version: 1,
      updatedAt: now,
    },
    u_clinpath_01: {
      dataUrl: makeDemoAvatarDataUrl({ bg: '#f8ebe3', shirt: '#3a7cb8', skin: '#ecc3a5', hair: '#24292e', accent: '#d97852', glasses: false }),
      version: 1,
      updatedAt: now,
    },
    u_clinpath_04: {
      dataUrl: makeDemoAvatarDataUrl({ bg: '#e8effa', shirt: '#499e8d', skin: '#f6d8c3', hair: '#423029', accent: '#3d82bd', glasses: false }),
      version: 1,
      updatedAt: now,
    },
  };

  return {
    schemaVersion: SCHEMA_VERSION,
    orgBootstrapped: true,
    settings: {
      orgName: 'โรงพยาบาลตัวอย่าง (Demo Hospital)',
      emailNotifyEnabled: true,
      telegramEnabled: false,
      telegramChatId: '',
      hasTelegramToken: false,
      lastHolidaySync: '2027-01-02T02:15:00.000Z',
      emailQuotaRemaining: 94,
    },
    departments,
    users,
    avatars,
    categories: makeInitialCategories(),
    quotas,
    bookings,
    holidays,
    notifications,
    auditLogs,
    epoch: 1,
    seq: 500,
  };
}

let cachedDb = null;

function needsDemoUpgrade(db) {
  if (!db || !Array.isArray(db.users) || !Array.isArray(db.departments)) return true;
  if (Number(db.schemaVersion || 1) < SCHEMA_VERSION) return true;
  if (db.departments.some((d) => d.departmentId === 'dept_chem' || d.departmentId === 'dept_micro')) return true;
  return false;
}

function loadDb() {
  if (cachedDb) return cachedDb;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DEMO_DB);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!needsDemoUpgrade(parsed)) {
        cachedDb = parsed;
        return cachedDb;
      }
    }
  } catch {
    // Fallback to fresh seed
  }
  cachedDb = makeSeedDb();
  saveDb();
  return cachedDb;
}

function saveDb() {
  if (!cachedDb) return;
  try {
    localStorage.setItem(STORAGE_KEYS.DEMO_DB, JSON.stringify(cachedDb));
  } catch {
    // Ignore storage quota errors in Demo Mode
  }
}

export function resetDemoDatabase() {
  cachedDb = makeSeedDb();
  saveDb();
  return cachedDb;
}

/**
 * Convenience helper for the Demo Mode switcher bar: switch instantly between Admin / Head / Staff.
 */
export function getDemoRoleAccounts() {
  const db = loadDb();
  return [
    { role: 'admin', label: 'Admin (พี่ต้น)', userId: 'u_admin', token: makeDemoToken(db.users.find((u) => u.userId === 'u_admin')) },
    { role: 'head', label: 'Head พยาธิคลินิก (พี่ปุ้ย)', userId: 'u_head_clinpath', token: makeDemoToken(db.users.find((u) => u.userId === 'u_head_clinpath')) },
    { role: 'staff', label: 'Staff พยาธิคลินิก (บาส)', userId: 'u_clinpath_01', token: makeDemoToken(db.users.find((u) => u.userId === 'u_clinpath_01')) },
    { role: 'head_anatpath', label: 'Head พยาธิกายวิภาค (พี่ดา)', userId: 'u_head_anatpath', token: makeDemoToken(db.users.find((u) => u.userId === 'u_head_anatpath')) },
  ].filter((x) => x.token);
}

/**
 * Toggle Quota Gate on active department in Demo Mode so QA can test the Quota Lock banner in 1 click.
 */
export function toggleDemoQuotaGate(deptId) {
  const db = loadDb();
  const dept = db.departments.find((d) => d.departmentId === deptId) || db.departments[0];
  if (!dept) return false;
  dept.quotaConfigured = !dept.quotaConfigured;
  db.epoch += 1;
  saveDb();
  return dept.quotaConfigured;
}

function nextId(db, prefix) {
  db.seq = (db.seq || 500) + 1;
  return `${prefix}_${db.seq}_${Date.now().toString(36).slice(-4)}`;
}

function makeDemoToken(user) {
  if (!user) return '';
  return `demo.${user.userId}.v${user.tokenVersion || 1}`;
}

function sanitizeUser(u) {
  if (!u) return null;
  const copy = { ...u };
  delete copy.password;
  return copy;
}

function ok(data) {
  return {
    ok: true,
    data,
    error: null,
    code: 'OK',
    meta: { appVersion: APP_VERSION, schemaVersion: SCHEMA_VERSION, serverTime: new Date().toISOString() },
  };
}

function fail(code, error) {
  return {
    ok: false,
    data: null,
    error,
    code,
    meta: { appVersion: APP_VERSION, schemaVersion: SCHEMA_VERSION, serverTime: new Date().toISOString() },
  };
}

function requireAuth(db, token) {
  if (!token || !String(token).startsWith('demo.')) {
    return { err: fail('UNAUTHORIZED', 'กรุณาเข้าสู่ระบบใหม่อีกครั้ง') };
  }
  const parts = String(token).split('.');
  const userId = parts[1];
  const ver = Number((parts[2] || '').replace(/^v/, ''));
  const user = db.users.find((u) => u.userId === userId);
  if (!user) return { err: fail('UNAUTHORIZED', 'ไม่พบบัญชีผู้ใช้ กรุณาเข้าสู่ระบบใหม่') };
  if (user.status !== 'active') {
    return { err: fail('UNAUTHORIZED', user.status === 'pending' ? 'บัญชีของคุณอยู่ระหว่างรอ Admin อนุมัติ' : 'บัญชีของคุณถูกระงับการใช้งาน') };
  }
  if (ver !== Number(user.tokenVersion || 1)) {
    return { err: fail('UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่') };
  }
  return { user };
}

function resolveDept(db, user, requestedDeptId) {
  if (user.role === 'admin' && requestedDeptId) {
    const found = db.departments.find((d) => d.departmentId === requestedDeptId);
    if (found) return found;
  }
  return db.departments.find((d) => d.departmentId === user.departmentId) || db.departments[0];
}

function buildHolidayMap(db) {
  const map = {};
  for (const h of db.holidays) {
    if (h.isActive !== false) map[h.date] = h;
  }
  return map;
}

function isNonWorkingDay(iso, holidayMap) {
  const p = parseIsoDate(iso);
  if (!p) return false;
  if (p.dayOfWeek === 0 || p.dayOfWeek === 6) return true;
  const h = holidayMap[iso];
  return Boolean(h && h.isNonWorkingDay);
}

function getEffectiveLimit(db, deptId, date, scopeKey) {
  const norm = normalizeScopeKey(scopeKey);
  if (!norm) return 9999;
  const ovr = db.quotas.find((q) => q.departmentId === deptId && normalizeScopeKey(q.scopeKey) === norm && q.specificDate === date);
  if (ovr) return Number(ovr.dailyLimit);
  const def = db.quotas.find((q) => q.departmentId === deptId && normalizeScopeKey(q.scopeKey) === norm && !q.specificDate);
  return def ? Number(def.dailyLimit) : 0;
}

function addAudit(db, actor, target, deptId, actionType, summary, meta = {}) {
  db.auditLogs.unshift({
    logId: nextId(db, 'log'),
    timestamp: new Date().toISOString(),
    actorUserId: actor?.userId || 'system',
    actorName: actor?.nickname || actor?.fullName || 'ระบบ',
    targetUserId: target?.userId || actor?.userId || '',
    targetName: target?.nickname || target?.fullName || actor?.nickname || '',
    departmentId: deptId || actor?.departmentId || '',
    actionType,
    summary,
    meta,
  });
}

function addNotif(db, userId, kind, title, message, refDate = '') {
  db.notifications.unshift({
    notifId: nextId(db, 'ntf'),
    userId,
    kind,
    title,
    message,
    refDate,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
}

function recomputeQueue(db, deptId, date, scopeKey, { grandfather = true } = {}) {
  const norm = normalizeScopeKey(scopeKey);
  if (!norm) return [];
  const limit = getEffectiveLimit(db, deptId, date, norm);
  const active = db.bookings
    .filter((b) => b.departmentId === deptId && b.date === date && normalizeScopeKey(b.quotaScopeKey) === norm && b.queueStatus !== 'cancelled')
    .sort((a, b) => (a.queueTimestamp || '').localeCompare(b.queueTimestamp || '') || a.bookingId.localeCompare(b.bookingId));

  const promoted = [];
  let confirmedCount = 0;

  if (grandfather) {
    // Keep existing confirmed rows grandfathered even if limit decreased
    const existingConfirmed = active.filter((b) => b.queueStatus === 'confirmed');
    const others = active.filter((b) => b.queueStatus !== 'confirmed');

    let pos = 1;
    for (const b of existingConfirmed) {
      b.queuePosition = pos++;
      confirmedCount += 1;
    }

    let standbyPos = 1;
    for (const b of others) {
      if (confirmedCount < limit) {
        const wasStandby = b.queueStatus === 'standby';
        b.queueStatus = 'confirmed';
        b.queuePosition = pos++;
        confirmedCount += 1;
        if (wasStandby) promoted.push(b);
      } else {
        b.queueStatus = 'standby';
        b.queuePosition = standbyPos++;
      }
    }
  } else {
    let confPos = 1;
    let stPos = 1;
    for (const b of active) {
      if (confPos <= limit) {
        const wasStandby = b.queueStatus === 'standby';
        b.queueStatus = 'confirmed';
        b.queuePosition = confPos++;
        if (wasStandby) promoted.push(b);
      } else {
        b.queueStatus = 'standby';
        b.queuePosition = stPos++;
      }
    }
  }

  // Re-number confirmed strictly by QueueTimestamp ASC for clean display
  const allConfirmed = active.filter((b) => b.queueStatus === 'confirmed');
  allConfirmed.forEach((b, idx) => { b.queuePosition = idx + 1; });
  const allStandby = active.filter((b) => b.queueStatus === 'standby');
  allStandby.forEach((b, idx) => { b.queuePosition = idx + 1; });

  return promoted;
}

function evaluateDateBooking(db, deptId, targetUserId, date, category, period, ignoreBookingId = '') {
  const existing = db.bookings.filter(
    (b) => b.departmentId === deptId && b.userId === targetUserId && b.date === date && b.queueStatus !== 'cancelled' && b.bookingId !== ignoreBookingId
  );
  const hardErrors = [];
  const softWarnings = [];

  if (category.groupType === 'shift') {
    const scope = effectiveCategoryScopeKey(category);
    if (existing.some((b) => b.groupType === 'shift' && (b.categoryId === category.categoryId || (scope && b.quotaScopeKey === scope)))) {
      hardErrors.push(`คุณลงเวร "${category.name}" ในวันที่ ${date} ไว้แล้ว`);
    }
    const leaves = existing.filter((b) => b.groupType === 'leave' || b.groupType === 'duty');
    if (leaves.length) {
      softWarnings.push(`วันที่ ${date} มีรายการลา/ไปราชการอยู่แล้ว กรุณาตรวจสอบว่าสามารถขึ้นเวรได้`);
    }
  } else {
    const sameGroup = existing.filter((b) => b.groupType === 'leave' || b.groupType === 'duty');
    for (const b of sameGroup) {
      if (b.period === 'full' || period === 'full' || b.period === period) {
        hardErrors.push(`วันที่ ${date} มีรายการลา/ไปราชการช่วงเวลาทับซ้อนกันแล้ว`);
        break;
      }
    }
    const shifts = existing.filter((b) => b.groupType === 'shift');
    if (shifts.length) {
      softWarnings.push(`วันที่ ${date} คุณมีเวรปฏิบัติงานอยู่แล้ว หากต้องการลาควบคู่กันกรุณายืนยัน`);
    }
  }
  return { hardErrors, softWarnings };
}

function expandRange(db, deptId, targetUserId, category, startDate, endDate, period) {
  const holidayMap = buildHolidayMap(db);
  const days = [];
  const skipped = [];
  const softWarnings = [];
  const hardErrors = [];

  if (!startDate || startDate < MIN_CALENDAR_DATE) {
    hardErrors.push('ไม่สามารถลงรายการก่อนวันที่ 1 มกราคม พ.ศ. 2570 ได้');
    return { days, skipped, softWarnings, hardErrors };
  }
  const end = endDate || startDate;
  if (end < startDate) {
    hardErrors.push('วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น');
    return { days, skipped, softWarnings, hardErrors };
  }

  let cursor = startDate;
  let guard = 0;
  while (cursor <= end && guard < 120) {
    guard += 1;
    const nonWork = isNonWorkingDay(cursor, holidayMap);
    const holiday = holidayMap[cursor];

    if (category.groupType === 'shift') {
      if (category.dayRule === 'workday' && nonWork) {
        skipped.push({ date: cursor, reason: holiday?.isNonWorkingDay ? `ข้ามวันหยุด (${holiday.title})` : 'ข้ามวันเสาร์–อาทิตย์ (เวรวันทำการ)' });
        cursor = addDaysIso(cursor, 1);
        continue;
      }
      if (category.dayRule === 'holiday' && !nonWork) {
        skipped.push({ date: cursor, reason: 'ข้ามวันทำงานปกติ (เวรเฉพาะวันหยุดราชการ/เสาร์–อาทิตย์)' });
        cursor = addDaysIso(cursor, 1);
        continue;
      }
    } else if (!category.countsHolidays && nonWork) {
      skipped.push({ date: cursor, reason: holiday?.isNonWorkingDay ? `ข้ามวันหยุด (${holiday.title})` : 'ข้ามวันเสาร์–อาทิตย์' });
      cursor = addDaysIso(cursor, 1);
      continue;
    }

    const evalRes = evaluateDateBooking(db, deptId, targetUserId, cursor, category, period);
    hardErrors.push(...evalRes.hardErrors);
    softWarnings.push(...evalRes.softWarnings);

    const scopeKey = category.groupType === 'shift'
      ? (category.consumesQuota === false ? '' : effectiveCategoryScopeKey(category))
      : (category.groupType === 'leave' && category.consumesQuota ? LEAVE_POOL : '');

    let queueStatus = 'confirmed';
    let queuePosition = 1;
    let effectiveLimit = null;

    if (scopeKey) {
      effectiveLimit = getEffectiveLimit(db, deptId, cursor, scopeKey);
      const current = db.bookings.filter(
        (b) => b.departmentId === deptId && b.date === cursor && normalizeScopeKey(b.quotaScopeKey) === scopeKey && b.queueStatus !== 'cancelled'
      );
      const confirmedCnt = current.filter((b) => b.queueStatus === 'confirmed').length;
      const standbyCnt = current.filter((b) => b.queueStatus === 'standby').length;
      if (confirmedCnt < effectiveLimit) {
        queueStatus = 'confirmed';
        queuePosition = confirmedCnt + 1;
      } else {
        queueStatus = 'standby';
        queuePosition = standbyCnt + 1;
      }
    }

    days.push({
      date: cursor,
      period,
      statWeight: category.groupType === 'shift' ? 1 : (period === 'full' ? 1 : 0.5),
      quotaScopeKey: scopeKey,
      queueStatus,
      queuePosition,
      effectiveLimit,
      holidayTitle: holiday?.title || '',
      holidayKind: holiday?.holidayKind || '',
      warnings: evalRes.softWarnings,
      errors: evalRes.hardErrors,
    });

    cursor = addDaysIso(cursor, 1);
  }

  return { days, skipped, softWarnings, hardErrors };
}

function computeDailySummary(db, deptId, bookings, year, month) {
  const members = db.users.filter((u) => u.departmentId === deptId && u.status === 'active');
  const headcount = members.filter((u) => u.countsInHeadcount).length;
  const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const summary = {};
  for (let d = 1; d <= totalDays; d += 1) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dayRows = bookings.filter((b) => b.date === iso && b.queueStatus !== 'cancelled');
    const absentByUser = new Map();
    for (const b of dayRows) {
      if ((b.groupType === 'leave' || b.groupType === 'duty') && b.queueStatus === 'confirmed') {
        const w = Number(b.statWeight ?? (b.period === 'full' ? 1 : 0.5));
        absentByUser.set(b.userId, Math.min(1, (absentByUser.get(b.userId) || 0) + w));
      }
    }
    let absentTotal = 0;
    for (const v of absentByUser.values()) absentTotal += v;
    summary[iso] = {
      date: iso,
      totalHeadcount: headcount,
      headcount,
      absentWeight: absentTotal,
      remaining: Math.max(0, headcount - absentTotal),
      remainingHeadcount: Math.max(0, headcount - absentTotal),
      leaveConfirmed: dayRows.filter((b) => b.groupType === 'leave' && b.queueStatus === 'confirmed').length,
      leaveStandby: dayRows.filter((b) => b.groupType === 'leave' && b.queueStatus === 'standby').length,
      dutyCount: dayRows.filter((b) => b.groupType === 'duty').length,
      shiftCount: dayRows.filter((b) => b.groupType === 'shift').length,
    };
  }
  return { summary, totalHeadcount: headcount };
}

function findCategoryForDepartment(db, deptId, categoryId, { allowInactive = false } = {}) {
  const deptCats = resolveCategoriesForDepartment(db.categories, deptId);
  let cat = deptCats.find((c) => c.categoryId === categoryId || c.baseCategoryId === categoryId);
  if (!cat && allowInactive) {
    cat = db.categories.find(
      (c) =>
        c.categoryId === categoryId &&
        (!c.departmentId || c.departmentId === 'ALL' || c.departmentId === deptId)
    );
  }
  if (!cat) return null;
  if (!allowInactive && cat.isActive === false) return null;
  return cat;
}

/**
 * Main dispatcher implementing ALL 32 RPC actions identically to GAS backend.
 */
export async function handleMockRpc(action, token, payload = {}) {
  // Subtle realistic latency so morphing buttons & skeletons remain testable
  await new Promise((r) => setTimeout(r, 45));
  const db = loadDb();

  switch (action) {
    /* ── 1. System & Bootstrap ── */
    case 'system.status': {
      return ok({
        connected: true,
        appVersion: APP_VERSION,
        schemaVersion: SCHEMA_VERSION,
        minCalendarDate: MIN_CALENDAR_DATE,
        orgBootstrapped: db.orgBootstrapped,
        orgName: db.settings.orgName,
        departments: db.departments.filter((d) => d.isActive !== false),
        hasUsers: db.users.length > 0,
      });
    }

    case 'system.bootstrapOrg': {
      if (db.orgBootstrapped) {
        return fail('FORBIDDEN', 'องค์กรนี้ตั้งค่าเริ่มต้นเรียบร้อยแล้ว');
      }
      const { setupCode, orgName, departments = [], admin = {} } = payload;
      if (!setupCode) return fail('VALIDATION_ERROR', 'กรุณากรอกรหัสตั้งค่าเริ่มต้น');
      if (String(admin.password || 'password123').length < 4) {
        return fail('VALIDATION_ERROR', 'รหัสผ่านต้องมีความยาวอย่างน้อย 4 ตัวอักษร');
      }
      db.settings.orgName = orgName || 'โรงพยาบาลตัวอย่าง';
      db.departments = departments.map((d, idx) => ({
        departmentId: nextId(db, 'dept'),
        name: d.name,
        code: d.code || `D${idx + 1}`,
        isActive: true,
        quotaConfigured: false,
        sortOrder: idx + 1,
        createdAt: new Date().toISOString(),
      }));
      const adminDept = db.departments[admin.departmentIndex || 0] || db.departments[0];
      const newAdmin = {
        userId: nextId(db, 'u'),
        username: String(admin.username || 'admin').toLowerCase(),
        password: admin.password || 'password123',
        fullName: admin.fullName || 'ผู้ดูแลระบบ',
        nickname: admin.nickname || 'Admin',
        email: admin.email || mkEmail('admin'),
        departmentId: adminDept.departmentId,
        position: admin.position || 'ผู้ดูแลระบบ',
        role: 'admin',
        status: 'active',
        countsInHeadcount: true,
        hasAvatar: false,
        avatarVersion: 0,
        tokenVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        approvedBy: 'system',
      };
      db.users.push(newAdmin);
      db.orgBootstrapped = true;
      saveDb();
      const allCats = db.categories.map(categoryToDto);
      const deptCats = resolveCategoriesForDepartment(db.categories, adminDept.departmentId).map(categoryToDto);
      return ok({
        token: makeDemoToken(newAdmin),
        user: sanitizeUser(newAdmin),
        orgName: db.settings.orgName,
        departments: db.departments,
        categories: allCats,
        allCategories: allCats,
        departmentCategories: deptCats,
      });
    }

    /* ── 2. Auth & Profile ── */
    case 'auth.requestOtp': {
      const email = String(payload.email || '').trim().toLowerCase();
      if (!email) return fail('VALIDATION_ERROR', 'กรุณากรอกอีเมล');
      return ok({ sent: true, demoOtpHint: '123456', cooldownSeconds: 60, message: 'โหมดทดลอง: ใช้รหัส OTP 123456' });
    }

    case 'auth.register': {
      const { username, password, fullName, nickname, email, departmentId, position, avatarDataUrl } = payload;
      const otpVal = String(payload.otp ?? payload.otpCode ?? '').trim();
      if (otpVal !== '123456') {
        return fail('VALIDATION_ERROR', 'รหัส OTP ไม่ถูกต้อง (ในโหมดทดลองใช้รหัส 123456)');
      }
      const uname = String(username || '').trim().toLowerCase();
      if (!uname || String(password || '').length < 4) {
        return fail('VALIDATION_ERROR', 'กรุณากรอกชื่อผู้ใช้และรหัสผ่านอย่างน้อย 4 ตัวอักษร');
      }
      if (db.users.some((u) => u.username.toLowerCase() === uname)) {
        return fail('VALIDATION_ERROR', 'ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว');
      }
      const now = new Date().toISOString();
      const userId = nextId(db, 'u');
      const hasAvatar = Boolean(avatarDataUrl && avatarDataUrl.startsWith('data:image/'));
      const newUser = {
        userId,
        username: uname,
        password,
        fullName: fullName || uname,
        nickname: nickname || uname,
        email: String(email || '').trim().toLowerCase(),
        departmentId: departmentId || db.departments[0].departmentId,
        position: position || 'นักเทคนิคการแพทย์',
        role: 'staff',
        status: 'pending',
        countsInHeadcount: true,
        hasAvatar,
        avatarVersion: hasAvatar ? 1 : 0,
        tokenVersion: 1,
        createdAt: now,
        updatedAt: now,
        approvedBy: '',
      };
      db.users.push(newUser);
      if (hasAvatar) {
        db.avatars[userId] = { dataUrl: avatarDataUrl, version: 1, updatedAt: now };
      }
      db.users.filter((u) => u.role === 'admin' && u.status === 'active').forEach((adm) => {
        addNotif(db, adm.userId, 'new_registration', 'มีผู้สมัครสมาชิกใหม่รออนุมัติ', `${newUser.fullName} (${newUser.nickname}) รออนุมัติบัญชี`);
      });
      saveDb();
      return ok({ user: sanitizeUser(newUser), message: 'สมัครสมาชิกสำเร็จ บัญชีของคุณอยู่ระหว่างรอ Admin อนุมัติ' });
    }

    case 'auth.loginPassword': {
      const uname = String(payload.username || '').trim().toLowerCase();
      const pass = String(payload.password || '');
      const user = db.users.find((u) => u.username.toLowerCase() === uname || u.email.toLowerCase() === uname);
      if (!user || user.password !== pass) {
        return fail('UNAUTHORIZED', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง (โหมดทดลอง: admin / head_clinpath / staff_clinpath / head_anatpath รหัส password123)');
      }
      if (user.status === 'pending') return fail('FORBIDDEN', 'บัญชีของคุณอยู่ระหว่างรอผู้ดูแลระบบอนุมัติ');
      if (user.status === 'suspended') return fail('FORBIDDEN', 'บัญชีของคุณถูกระงับการใช้งาน');
      return ok({ token: makeDemoToken(user), user: sanitizeUser(user) });
    }

    case 'auth.loginOtp': {
      const email = String(payload.email || '').trim().toLowerCase();
      const otpVal = String(payload.otp ?? payload.otpCode ?? '').trim();
      if (otpVal !== '123456') {
        return fail('UNAUTHORIZED', 'รหัส OTP ไม่ถูกต้อง (ในโหมดทดลองใช้ 123456)');
      }
      const user = db.users.find((u) => u.email.toLowerCase() === email);
      if (!user) return fail('NOT_FOUND', 'ไม่พบบัญชีที่ผูกกับอีเมลนี้');
      if (user.status !== 'active') return fail('FORBIDDEN', 'บัญชียังไม่เปิดใช้งาน');
      return ok({ token: makeDemoToken(user), user: sanitizeUser(user) });
    }

    case 'auth.resetPassword': {
      const email = String(payload.email || '').trim().toLowerCase();
      const otpVal = String(payload.otp ?? payload.otpCode ?? '').trim();
      if (otpVal !== '123456') {
        return fail('VALIDATION_ERROR', 'รหัส OTP ไม่ถูกต้อง (ในโหมดทดลองใช้ 123456)');
      }
      if (String(payload.newPassword || '').length < 4) {
        return fail('VALIDATION_ERROR', 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร');
      }
      const user = db.users.find((u) => u.email.toLowerCase() === email);
      if (!user) return fail('NOT_FOUND', 'ไม่พบอีเมลนี้ในระบบ');
      user.password = payload.newPassword;
      user.tokenVersion = Number(user.tokenVersion || 1) + 1;
      user.updatedAt = new Date().toISOString();
      addAudit(db, user, user, user.departmentId, 'password_reset', 'รีเซ็ตรหัสผ่านด้วย Email OTP');
      saveDb();
      return ok({ reset: true });
    }

    case 'auth.me': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      const unread = db.notifications.filter((n) => n.userId === user.userId && !n.isRead).length;
      const depts = user.role === 'admin'
        ? db.departments.filter((d) => d.isActive !== false)
        : db.departments.filter((d) => d.departmentId === user.departmentId);
      const allCats = db.categories.map(categoryToDto);
      const deptCats = resolveCategoriesForDepartment(db.categories, user.departmentId).map(categoryToDto);
      return ok({
        user: sanitizeUser(user),
        orgName: db.settings.orgName,
        appVersion: APP_VERSION,
        schemaVersion: SCHEMA_VERSION,
        minCalendarDate: MIN_CALENDAR_DATE,
        departments: depts,
        activeDepartmentId: user.departmentId,
        categories: allCats,
        allCategories: allCats,
        departmentCategories: deptCats,
        unreadNotifications: unread,
        avatarDataUrl: db.avatars[user.userId]?.dataUrl || '',
      });
    }

    case 'profile.update': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      if (payload.fullName !== undefined) user.fullName = String(payload.fullName).trim() || user.fullName;
      if (payload.nickname !== undefined) user.nickname = String(payload.nickname).trim() || user.nickname;
      if (payload.position !== undefined) user.position = String(payload.position).trim();
      if (payload.newPassword) {
        if (payload.currentPassword && payload.currentPassword !== user.password) {
          return fail('VALIDATION_ERROR', 'รหัสผ่านเดิมไม่ถูกต้อง');
        }
        if (String(payload.newPassword).length < 4) {
          return fail('VALIDATION_ERROR', 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร');
        }
        user.password = payload.newPassword;
        user.tokenVersion = Number(user.tokenVersion || 1) + 1;
      }
      user.updatedAt = new Date().toISOString();
      saveDb();
      return ok({ user: sanitizeUser(user), token: makeDemoToken(user) });
    }

    case 'profile.uploadAvatar': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      const dataUrl = String(payload.dataUrl || '');
      if (dataUrl && (!dataUrl.startsWith('data:image/') || dataUrl.length > 25000)) {
        return fail('VALIDATION_ERROR', 'รูปโปรไฟล์ต้องเป็นภาพขนาดไม่เกิน 15 KB');
      }
      user.hasAvatar = Boolean(dataUrl);
      user.avatarVersion = Number(user.avatarVersion || 0) + 1;
      user.updatedAt = new Date().toISOString();
      if (dataUrl) {
        db.avatars[user.userId] = { dataUrl, version: user.avatarVersion, updatedAt: user.updatedAt };
      } else {
        delete db.avatars[user.userId];
      }
      saveDb();
      return ok({ userId: user.userId, hasAvatar: user.hasAvatar, avatarVersion: user.avatarVersion, dataUrl });
    }

    case 'avatars.getBatch': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const userIds = Array.isArray(payload.userIds) ? payload.userIds : [];
      const avatars = {};
      for (const uid of userIds) {
        if (db.avatars[uid]) {
          avatars[uid] = { dataUrl: db.avatars[uid].dataUrl, version: db.avatars[uid].version };
        }
      }
      return ok({ avatars });
    }

    /* ── 3. Calendar & Bookings ── */
    case 'calendar.getMonth': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      const year = Math.max(2027, Number(payload.year) || 2027);
      const month = Math.min(12, Math.max(1, Number(payload.month) || 1));
      const dept = resolveDept(db, user, payload.departmentId);
      const prefix = `${year}-${String(month).padStart(2, '0')}`;

      const members = db.users
        .filter((u) => u.departmentId === dept.departmentId && u.status === 'active')
        .map(sanitizeUser);
      const bookings = db.bookings.filter(
        (b) => b.departmentId === dept.departmentId && b.date.startsWith(prefix) && b.queueStatus !== 'cancelled'
      );
      const holidays = db.holidays.filter((h) => h.isActive !== false && h.date.startsWith(prefix));
      const quotas = db.quotas.filter((q) => q.departmentId === dept.departmentId);
      const { summary, totalHeadcount } = computeDailySummary(db, dept.departmentId, bookings, year, month);
      const allCats = db.categories.map(categoryToDto);
      const deptCats = resolveCategoriesForDepartment(db.categories, dept.departmentId).map(categoryToDto);

      return ok({
        year,
        month,
        department: dept,
        quotaConfigured: Boolean(dept.quotaConfigured),
        members,
        categories: deptCats,
        allCategories: allCats,
        holidays,
        quotas,
        bookings,
        dailySummary: summary,
        totalHeadcount,
        epoch: db.epoch,
      });
    }

    case 'bookings.preview': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      const targetUser = (payload.targetUserId && (user.role === 'admin' || user.role === 'head'))
        ? db.users.find((u) => u.userId === payload.targetUserId)
        : user;
      if (!targetUser) return fail('NOT_FOUND', 'ไม่พบเจ้าหน้าที่เป้าหมาย');
      if (user.role === 'head' && targetUser.departmentId !== user.departmentId) {
        return fail('FORBIDDEN', 'หัวหน้ากลุ่มงานสามารถลงแทนเฉพาะสมาชิกในกลุ่มงานตนเองเท่านั้น');
      }
      const dept = db.departments.find((d) => d.departmentId === targetUser.departmentId);
      const cat = findCategoryForDepartment(db, dept.departmentId, payload.categoryId);
      if (!cat) return fail('VALIDATION_ERROR', 'ไม่พบประเภทเวร/ลาที่เลือก');
      if (!dept.quotaConfigured && cat.groupType !== 'duty') {
        return fail('QUOTA_NOT_CONFIGURED', 'กลุ่มงานนี้ยังไม่ได้ตั้งค่าโควต้าประจำวัน กรุณาให้หัวหน้ากลุ่มงานหรือ Admin ตั้งโควต้าก่อน');
      }

      const period = cat.allowHalfDay ? (payload.period || 'full') : 'full';
      const result = expandRange(db, dept.departmentId, targetUser.userId, cat, payload.startDate, payload.endDate || payload.startDate, period);
      const unifiedDays = [
        ...result.days.map((d) => ({
          date: d.date,
          willBeIncluded: true,
          skipReason: null,
          skipLabel: '',
          holidayTitle: d.holidayTitle || '',
          predictedStatus: d.queueStatus,
          predictedPosition: d.queuePosition,
          effectiveLimit: d.effectiveLimit,
          statWeight: d.statWeight,
          hardErrors: (d.errors || []).map((msg) => ({ code: 'CONFLICT', message: msg })),
          softWarnings: (d.warnings || []).map((msg) => ({ code: 'OVERLAP', message: msg })),
        })),
        ...result.skipped.map((s) => ({
          date: s.date,
          willBeIncluded: false,
          skipReason: 'non_working',
          skipLabel: s.reason,
          holidayTitle: '',
          predictedStatus: 'skipped',
          predictedPosition: 0,
          effectiveLimit: null,
          statWeight: 0,
          hardErrors: [],
          softWarnings: [],
        })),
      ].sort((a, b) => a.date.localeCompare(b.date));

      return ok({
        ok: true,
        category: categoryToDto(cat),
        targetUser: sanitizeUser(targetUser),
        days: unifiedDays,
        hasHardErrors: result.hardErrors.length > 0,
        hasSoftWarnings: result.softWarnings.length > 0,
        totalIncluded: result.days.length,
        totalSkipped: result.skipped.length,
        totalStatWeight: result.days.reduce((sum, x) => sum + Number(x.statWeight || 0), 0),
      });
    }

    case 'bookings.create': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      const targetUser = (payload.targetUserId && (user.role === 'admin' || user.role === 'head'))
        ? db.users.find((u) => u.userId === payload.targetUserId)
        : user;
      if (!targetUser) return fail('NOT_FOUND', 'ไม่พบเจ้าหน้าที่เป้าหมาย');
      if (user.role === 'head' && targetUser.departmentId !== user.departmentId) {
        return fail('FORBIDDEN', 'ไม่มีสิทธิ์บันทึกแทนต่างกลุ่มงาน');
      }
      const dept = db.departments.find((d) => d.departmentId === targetUser.departmentId);
      const cat = findCategoryForDepartment(db, dept.departmentId, payload.categoryId);
      if (!cat) return fail('VALIDATION_ERROR', 'ไม่พบประเภทที่เลือก');
      if (!dept.quotaConfigured && cat.groupType !== 'duty') {
        return fail('QUOTA_NOT_CONFIGURED', 'กลุ่มงานนี้ยังไม่ได้ตั้งค่าโควต้า กรุณาตั้งค่าโควต้าก่อนบันทึกเวรหรือวันลา');
      }

      const period = cat.allowHalfDay ? (payload.period || 'full') : 'full';
      const preview = expandRange(db, dept.departmentId, targetUser.userId, cat, payload.startDate, payload.endDate || payload.startDate, period);
      if (preview.hardErrors.length) {
        return fail('VALIDATION_ERROR', preview.hardErrors[0]);
      }
      if (!preview.days.length) {
        return fail('VALIDATION_ERROR', 'ช่วงวันที่เลือกไม่มีวันทำงานที่สามารถลงรายการได้');
      }
      if (preview.softWarnings.length && !payload.confirmSoftWarnings) {
        return fail('SOFT_WARNING_REQUIRED', preview.softWarnings[0]);
      }

      const groupId = nextId(db, 'grp');
      const now = new Date().toISOString();
      const created = [];
      for (const d of preview.days) {
        const rec = {
          bookingId: nextId(db, 'bk'),
          bookingGroupId: groupId,
          departmentId: dept.departmentId,
          userId: targetUser.userId,
          groupType: cat.groupType,
          categoryId: cat.categoryId,
          date: d.date,
          period: d.period,
          statWeight: d.statWeight,
          quotaScopeKey: d.quotaScopeKey,
          queueStatus: 'standby', // assigned immediately by recomputeQueue
          queuePosition: 999,
          queueTimestamp: now,
          note: String(payload.note || '').trim(),
          createdBy: user.userId,
          createdAt: now,
          updatedBy: user.userId,
          updatedAt: now,
          cancelledAt: '',
        };
        if (!rec.quotaScopeKey) {
          rec.queueStatus = 'confirmed';
          rec.queuePosition = 1;
        }
        db.bookings.push(rec);
        if (rec.quotaScopeKey) {
          recomputeQueue(db, dept.departmentId, rec.date, rec.quotaScopeKey, { grandfather: true });
        }
        created.push(rec);
      }

      addAudit(
        db,
        user,
        targetUser,
        dept.departmentId,
        'create_booking',
        `บันทึก ${cat.name} (${created.length} วัน: ${created[0].date}${created.length > 1 ? ` – ${created[created.length - 1].date}` : ''})`,
        { bookingGroupId: groupId, count: created.length }
      );
      db.epoch += 1;
      saveDb();
      return ok({ bookings: created, softWarnings: preview.softWarnings });
    }

    case 'bookings.update': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      const booking = db.bookings.find((b) => b.bookingId === payload.bookingId && b.queueStatus !== 'cancelled');
      if (!booking) return fail('NOT_FOUND', 'ไม่พบรายการที่ต้องการแก้ไข');
      if (user.role === 'staff' && booking.userId !== user.userId) {
        return fail('FORBIDDEN', 'คุณสามารถแก้ไขได้เฉพาะรายการของตนเอง');
      }
      if (user.role === 'head' && booking.departmentId !== user.departmentId) {
        return fail('FORBIDDEN', 'ไม่มีสิทธิ์แก้ไขรายการต่างกลุ่มงาน');
      }

      const oldDate = booking.date;
      const oldScope = booking.quotaScopeKey;
      const nextDate = payload.date || booking.date;
      if (nextDate < MIN_CALENDAR_DATE) return fail('VALIDATION_ERROR', 'ไม่สามารถย้ายรายการก่อนปี พ.ศ. 2570 ได้');

      const nextCatId = payload.categoryId || booking.categoryId;
      const keepingSameCat = nextCatId === booking.categoryId;
      const nextCat = findCategoryForDepartment(db, booking.departmentId, nextCatId, { allowInactive: keepingSameCat });
      if (!nextCat) return fail('VALIDATION_ERROR', 'ไม่พบประเภทที่เลือก');
      const nextPeriod = nextCat.allowHalfDay ? (payload.period || booking.period) : 'full';

      const evalRes = evaluateDateBooking(db, booking.departmentId, booking.userId, nextDate, nextCat, nextPeriod, booking.bookingId);
      if (evalRes.hardErrors.length) return fail('VALIDATION_ERROR', evalRes.hardErrors[0]);

      const nextScope = nextCat.groupType === 'shift'
        ? (nextCat.consumesQuota === false ? '' : effectiveCategoryScopeKey(nextCat))
        : (nextCat.groupType === 'leave' && nextCat.consumesQuota ? LEAVE_POOL : '');

      const dateChanged = nextDate !== oldDate;
      const now = new Date().toISOString();

      booking.categoryId = nextCat.categoryId;
      booking.groupType = nextCat.groupType;
      booking.date = nextDate;
      booking.period = nextPeriod;
      booking.statWeight = nextCat.groupType === 'shift' ? 1 : (nextPeriod === 'full' ? 1 : 0.5);
      booking.quotaScopeKey = nextScope;
      if (payload.note !== undefined) booking.note = String(payload.note).trim();
      booking.updatedBy = user.userId;
      booking.updatedAt = now;

      const promoted = [];
      if (dateChanged) {
        booking.queueTimestamp = now;
        booking.queueStatus = nextScope ? 'standby' : 'confirmed';
        if (oldScope) promoted.push(...recomputeQueue(db, booking.departmentId, oldDate, oldScope, { grandfather: false }));
        if (nextScope) promoted.push(...recomputeQueue(db, booking.departmentId, nextDate, nextScope, { grandfather: true }));
      } else if (oldScope !== nextScope) {
        if (!nextScope) {
          booking.queueStatus = 'confirmed';
          booking.queuePosition = 1;
        } else {
          booking.queueStatus = 'standby';
        }
        if (oldScope) promoted.push(...recomputeQueue(db, booking.departmentId, oldDate, oldScope, { grandfather: false }));
        if (nextScope) promoted.push(...recomputeQueue(db, booking.departmentId, nextDate, nextScope, { grandfather: true }));
      }

      for (const p of promoted) {
        const owner = db.users.find((u) => u.userId === p.userId);
        addNotif(db, p.userId, 'standby_promoted', 'เลื่อนเป็นคิวหลักอัตโนมัติ', `รายการวันที่ ${p.date} ของคุณได้รับการเลื่อนจากคิวสำรองเป็นคิวหลัก (#${p.queuePosition})`, p.date);
        addAudit(db, { userId: 'system', nickname: 'ระบบคิวอัตโนมัติ' }, owner, p.departmentId, 'auto_promote', `เลื่อนคิวสำรองวันที่ ${p.date} ของ ${owner?.nickname || p.userId} เป็นคิวหลัก #${p.queuePosition}`);
      }

      const target = db.users.find((u) => u.userId === booking.userId);
      addAudit(db, user, target, booking.departmentId, 'update_booking', `แก้ไขรายการเป็น ${nextCat.name} วันที่ ${nextDate}${dateChanged ? ` (ย้ายจาก ${oldDate})` : ' (คงลำดับคิวเดิม)'}`);
      db.epoch += 1;
      saveDb();
      return ok({ booking, promotedBookings: promoted, softWarnings: evalRes.softWarnings });
    }

    case 'bookings.cancel': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      const booking = db.bookings.find((b) => b.bookingId === payload.bookingId && b.queueStatus !== 'cancelled');
      if (!booking) return fail('NOT_FOUND', 'ไม่พบรายการหรือรายการถูกยกเลิกไปแล้ว');
      if (user.role === 'staff' && booking.userId !== user.userId) {
        return fail('FORBIDDEN', 'คุณสามารถยกเลิกได้เฉพาะรายการของตนเอง');
      }
      if (user.role === 'head' && booking.departmentId !== user.departmentId) {
        return fail('FORBIDDEN', 'ไม่มีสิทธิ์ยกเลิกรายการต่างกลุ่มงาน');
      }

      const targets = payload.cancelGroup
        ? db.bookings.filter((b) => b.bookingGroupId === booking.bookingGroupId && b.queueStatus !== 'cancelled')
        : [booking];

      const now = new Date().toISOString();
      const cancelledIds = [];
      const promoted = [];
      const touched = new Set();

      for (const b of targets) {
        b.queueStatus = 'cancelled';
        b.cancelledAt = now;
        b.updatedBy = user.userId;
        b.updatedAt = now;
        cancelledIds.push(b.bookingId);
        if (b.quotaScopeKey) touched.add(`${b.departmentId}|${b.date}|${b.quotaScopeKey}`);
      }

      for (const key of touched) {
        const [dId, dt, sc] = key.split('|');
        promoted.push(...recomputeQueue(db, dId, dt, sc, { grandfather: false }));
      }

      for (const p of promoted) {
        const owner = db.users.find((u) => u.userId === p.userId);
        addNotif(db, p.userId, 'standby_promoted', 'เลื่อนเป็นคิวหลักอัตโนมัติ', `รายการวันที่ ${p.date} ของคุณได้รับการเลื่อนจากคิวสำรองเป็นคิวหลัก (#${p.queuePosition})`, p.date);
        addAudit(db, { userId: 'system', nickname: 'ระบบคิวอัตโนมัติ' }, owner, p.departmentId, 'auto_promote', `เลื่อนคิวสำรองวันที่ ${p.date} ของ ${owner?.nickname || p.userId} เป็นคิวหลัก #${p.queuePosition}`);
      }

      const owner = db.users.find((u) => u.userId === booking.userId);
      addAudit(db, user, owner, booking.departmentId, 'cancel_booking', `ยกเลิกรายการวันที่ ${booking.date} (${cancelledIds.length} รายการ)`);
      db.epoch += 1;
      saveDb();
      return ok({ cancelledIds, promotedBookings: promoted });
    }

    /* ── 4. Notifications ── */
    case 'notifications.list': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const items = db.notifications
        .filter((n) => n.userId === auth.user.userId)
        .slice(0, 50);
      return ok({
        notifications: items,
        unreadCount: items.filter((n) => !n.isRead).length,
      });
    }

    case 'notifications.markRead': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      for (const n of db.notifications) {
        if (n.userId !== auth.user.userId) continue;
        if (payload.markAll || n.notifId === payload.notifId) n.isRead = true;
      }
      saveDb();
      const unread = db.notifications.filter((n) => n.userId === auth.user.userId && !n.isRead).length;
      return ok({ unreadCount: unread });
    }

    /* ── 5. Dashboard Stats & Audit Logs ── */
    case 'dashboard.getStats': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      const mode = payload.mode === 'calendar' ? 'calendar' : 'fiscal';
      const rawYear = Number(payload.year) || 2027;
      const ceYear = rawYear >= 2500 ? rawYear - 543 : Math.max(2027, rawYear);
      const beYear = ceYear + 543;
      const range = getYearRange(mode, beYear);
      const dept = resolveDept(db, user, payload.departmentId);

      let scopedMembers = db.users.filter((u) => u.departmentId === dept.departmentId && u.status === 'active');
      if (user.role === 'staff') {
        scopedMembers = scopedMembers.filter((u) => u.userId === user.userId);
      } else if (payload.userId) {
        scopedMembers = scopedMembers.filter((u) => u.userId === payload.userId);
      }
      const allowedUserIds = new Set(scopedMembers.map((u) => u.userId));

      const rows = db.bookings.filter(
        (b) =>
          b.departmentId === dept.departmentId &&
          allowedUserIds.has(b.userId) &&
          b.queueStatus !== 'cancelled' &&
          b.date >= range.startDate &&
          b.date <= range.endDate
      );

      const totals = {
        leaveDaysConfirmed: 0,
        leaveDaysStandby: 0,
        dutyDaysConfirmed: 0,
        shiftCountConfirmed: 0,
        shiftCountStandby: 0,
      };
      const byMonthMap = {};
      const byUserMap = {};

      for (const m of scopedMembers) {
        byUserMap[m.userId] = {
          userId: m.userId,
          fullName: m.fullName,
          nickname: m.nickname,
          position: m.position,
          departmentId: m.departmentId,
          departmentName: dept.name,
          leaveDaysConfirmed: 0,
          leaveDaysStandby: 0,
          dutyDaysConfirmed: 0,
          shiftCountConfirmed: 0,
          shiftCountStandby: 0,
          leaveByCategory: {},
          dutyByCategory: {},
          shiftByCategory: {},
        };
      }

      const startP = parseIsoDate(range.startDate);
      for (let i = 0; i < 12; i += 1) {
        const d = new Date(Date.UTC(startP.year, startP.month - 1 + i, 1));
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        byMonthMap[key] = {
          monthKey: key,
          year: d.getUTCFullYear(),
          month: d.getUTCMonth() + 1,
          leaveDaysConfirmed: 0,
          leaveDaysStandby: 0,
          dutyDaysConfirmed: 0,
          shiftCountConfirmed: 0,
          shiftCountStandby: 0,
        };
      }

      for (const b of rows) {
        const mKey = b.date.slice(0, 7);
        const uRow = byUserMap[b.userId];
        const mRow = byMonthMap[mKey];
        const weight = Number(b.statWeight ?? (b.period === 'full' ? 1 : 0.5));

        if (b.groupType === 'leave') {
          if (b.queueStatus === 'confirmed') {
            totals.leaveDaysConfirmed += weight;
            if (uRow) {
              uRow.leaveDaysConfirmed += weight;
              uRow.leaveByCategory[b.categoryId] = (uRow.leaveByCategory[b.categoryId] || 0) + weight;
            }
            if (mRow) mRow.leaveDaysConfirmed += weight;
          } else {
            totals.leaveDaysStandby += weight;
            if (uRow) uRow.leaveDaysStandby += weight;
            if (mRow) mRow.leaveDaysStandby += weight;
          }
        } else if (b.groupType === 'duty') {
          if (b.queueStatus === 'confirmed') {
            totals.dutyDaysConfirmed += weight;
            if (uRow) {
              uRow.dutyDaysConfirmed += weight;
              uRow.dutyByCategory[b.categoryId] = (uRow.dutyByCategory[b.categoryId] || 0) + weight;
            }
            if (mRow) mRow.dutyDaysConfirmed += weight;
          }
        } else if (b.groupType === 'shift') {
          if (b.queueStatus === 'confirmed') {
            totals.shiftCountConfirmed += 1;
            if (uRow) {
              uRow.shiftCountConfirmed += 1;
              uRow.shiftByCategory[b.categoryId] = (uRow.shiftByCategory[b.categoryId] || 0) + 1;
            }
            if (mRow) mRow.shiftCountConfirmed += 1;
          } else {
            totals.shiftCountStandby += 1;
            if (uRow) uRow.shiftCountStandby += 1;
            if (mRow) mRow.shiftCountStandby += 1;
          }
        }
      }

      return ok({
        mode,
        year: ceYear,
        thaiYear: beYear,
        rangeStart: range.startDate,
        rangeEnd: range.endDate,
        departmentId: dept.departmentId,
        department: dept,
        totals,
        byMonth: Object.values(byMonthMap),
        byUser: Object.values(byUserMap),
        categories: resolveCategoriesForDepartment(db.categories, dept.departmentId).map(categoryToDto),
        allCategories: db.categories.map(categoryToDto),
      });
    }

    case 'audit.list': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      let logs = db.auditLogs.slice();

      // Strict RBAC: ONLY Admin sees all; Head & Staff see ONLY their own logs
      if (user.role !== 'admin') {
        logs = logs.filter((l) => l.actorUserId === user.userId || l.targetUserId === user.userId);
      } else {
        if (payload.departmentId) logs = logs.filter((l) => l.departmentId === payload.departmentId);
        if (payload.actionType) logs = logs.filter((l) => l.actionType === payload.actionType);
      }
      return ok({ logs: logs.slice(0, 150) });
    }

    /* ── 6. Quotas ── */
    case 'quota.get': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      if (user.role === 'staff') return fail('FORBIDDEN', 'เฉพาะหัวหน้ากลุ่มงานหรือผู้ดูแลระบบเท่านั้น');
      const dept = resolveDept(db, user, payload.departmentId);
      const list = db.quotas.filter((q) => q.departmentId === dept.departmentId);
      const shiftCategories = resolveCategoriesForDepartment(db.categories, dept.departmentId)
        .filter((c) => c.groupType === 'shift' && c.isActive !== false)
        .map(categoryToDto);

      return ok({
        department: dept,
        quotaConfigured: Boolean(dept.quotaConfigured),
        defaults: list.filter((q) => !q.specificDate),
        overrides: list.filter((q) => Boolean(q.specificDate)).sort((a, b) => a.specificDate.localeCompare(b.specificDate)),
        shiftCategories,
      });
    }

    case 'quota.save': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      const user = auth.user;
      if (user.role === 'staff') return fail('FORBIDDEN', 'ไม่มีสิทธิ์ตั้งค่าโควต้า');
      const dept = resolveDept(db, user, payload.departmentId);
      const now = new Date().toISOString();

      const defaults = Array.isArray(payload.defaults) ? payload.defaults : [];
      for (const item of defaults) {
        const sc = normalizeScopeKey(item.scopeKey);
        const lim = Math.max(0, Number(item.dailyLimit || 0));
        const existing = db.quotas.find((q) => q.departmentId === dept.departmentId && normalizeScopeKey(q.scopeKey) === sc && !q.specificDate);
        if (existing) {
          existing.dailyLimit = lim;
          existing.updatedBy = user.userId;
          existing.updatedAt = now;
        } else {
          db.quotas.push({ quotaId: nextId(db, 'q'), departmentId: dept.departmentId, scopeKey: sc, specificDate: '', dailyLimit: lim, reason: '', updatedBy: user.userId, updatedAt: now });
        }
      }

      const overrides = Array.isArray(payload.overrides) ? payload.overrides : [];
      for (const ov of overrides) {
        const sc = normalizeScopeKey(ov.scopeKey);
        if (ov.delete && ov.quotaId) {
          db.quotas = db.quotas.filter((q) => q.quotaId !== ov.quotaId);
          continue;
        }
        if (!ov.specificDate) continue;
        const existing = db.quotas.find((q) => q.departmentId === dept.departmentId && normalizeScopeKey(q.scopeKey) === sc && q.specificDate === ov.specificDate);
        if (existing) {
          existing.dailyLimit = Math.max(0, Number(ov.dailyLimit || 0));
          existing.reason = String(ov.reason || '').trim();
          existing.updatedBy = user.userId;
          existing.updatedAt = now;
        } else {
          db.quotas.push({ quotaId: nextId(db, 'q'), departmentId: dept.departmentId, scopeKey: sc, specificDate: ov.specificDate, dailyLimit: Math.max(0, Number(ov.dailyLimit || 0)), reason: String(ov.reason || '').trim(), updatedBy: user.userId, updatedAt: now });
        }
      }

      const defaultScopeMap = new Set(
        db.quotas
          .filter((q) => q.departmentId === dept.departmentId && !q.specificDate)
          .map((q) => normalizeScopeKey(q.scopeKey))
      );
      const deptCats = resolveCategoriesForDepartment(db.categories, dept.departmentId);
      const requiredScopes = [LEAVE_POOL];
      for (const c of deptCats) {
        if (c.groupType === 'shift' && c.isActive !== false && c.consumesQuota !== false) {
          requiredScopes.push(normalizeScopeKey(effectiveCategoryScopeKey(c)));
        }
      }
      if (requiredScopes.every((sc) => defaultScopeMap.has(sc))) {
        dept.quotaConfigured = true;
      }

      // Auto-promote standby on affected dates (grandfathering confirmed if limit decreased)
      const promoted = [];
      const activePairs = new Set(
        db.bookings
          .filter((b) => b.departmentId === dept.departmentId && b.queueStatus !== 'cancelled' && b.quotaScopeKey)
          .map((b) => `${b.date}|${b.quotaScopeKey}`)
      );
      for (const pair of activePairs) {
        const [dt, sc] = pair.split('|');
        promoted.push(...recomputeQueue(db, dept.departmentId, dt, sc, { grandfather: true }));
      }
      for (const p of promoted) {
        addNotif(db, p.userId, 'standby_promoted', 'เลื่อนเป็นคิวหลักจากการปรับโควต้า', `รายการวันที่ ${p.date} ของคุณได้รับการเลื่อนเป็นคิวหลัก (#${p.queuePosition})`, p.date);
      }

      addAudit(db, user, user, dept.departmentId, 'update_quota', `บันทึกโควต้าประจำวันของ ${dept.name}`);
      db.epoch += 1;
      saveDb();

      const updatedList = db.quotas.filter((q) => q.departmentId === dept.departmentId);
      return ok({
        department: dept,
        quotaConfigured: Boolean(dept.quotaConfigured),
        defaults: updatedList.filter((q) => !q.specificDate),
        overrides: updatedList.filter((q) => Boolean(q.specificDate)),
        promotedBookings: promoted,
      });
    }

    /* ── 7. Admin Management ── */
    case 'admin.users.list': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      let users = db.users.map(sanitizeUser);
      if (payload.departmentId) users = users.filter((u) => u.departmentId === payload.departmentId);
      if (payload.status) users = users.filter((u) => u.status === payload.status);
      return ok({ users });
    }

    case 'admin.users.update': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      const target = db.users.find((u) => u.userId === payload.userId);
      if (!target) return fail('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้');
      const prevStatus = target.status;
      if (payload.status) target.status = payload.status;
      if (payload.role) target.role = payload.role;
      if (payload.departmentId) target.departmentId = payload.departmentId;
      if (payload.countsInHeadcount !== undefined) target.countsInHeadcount = Boolean(payload.countsInHeadcount);
      if (payload.position !== undefined) target.position = String(payload.position).trim();
      if (target.status === 'suspended') target.tokenVersion = Number(target.tokenVersion || 1) + 1;
      if (prevStatus === 'pending' && target.status === 'active') target.approvedBy = auth.user.userId;
      target.updatedAt = new Date().toISOString();
      if (prevStatus !== target.status) {
        addNotif(db, target.userId, 'account_status', 'สถานะบัญชีของคุณมีการเปลี่ยนแปลง', `สถานะบัญชีเปลี่ยนเป็น "${target.status}"`);
      }
      addAudit(db, auth.user, target, target.departmentId, 'user_status', `อัปเดตบัญชี ${target.nickname} (บทบาท: ${target.role}, สถานะ: ${target.status})`);
      db.epoch += 1;
      saveDb();
      return ok({ user: sanitizeUser(target) });
    }

    case 'admin.users.resetPassword': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      const target = db.users.find((u) => u.userId === payload.userId);
      if (!target) return fail('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้');
      const tempPassword = String(payload.tempPassword || payload.newPassword || 'Wela2570!');
      if (tempPassword.length < 4) {
        return fail('VALIDATION_ERROR', 'รหัสผ่านต้องมีความยาวอย่างน้อย 4 ตัวอักษร');
      }
      target.password = tempPassword;
      target.tokenVersion = Number(target.tokenVersion || 1) + 1;
      target.updatedAt = new Date().toISOString();
      addAudit(db, auth.user, target, target.departmentId, 'password_reset', `ผู้ดูแลระบบรีเซ็ตรหัสผ่านให้ ${target.nickname}`);
      saveDb();
      return ok({ userId: target.userId, reset: true, temporaryPassword: tempPassword });
    }

    case 'admin.departments.save': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      const now = new Date().toISOString();
      let dept = payload.departmentId ? db.departments.find((d) => d.departmentId === payload.departmentId) : null;
      if (dept) {
        if (payload.name !== undefined) dept.name = String(payload.name).trim();
        if (payload.code !== undefined) dept.code = String(payload.code).trim().toUpperCase();
        if (payload.isActive !== undefined) dept.isActive = Boolean(payload.isActive);
        if (payload.sortOrder !== undefined) dept.sortOrder = Number(payload.sortOrder);
      } else {
        dept = {
          departmentId: nextId(db, 'dept'),
          name: String(payload.name || '').trim(),
          code: String(payload.code || 'NEW').trim().toUpperCase(),
          isActive: true,
          quotaConfigured: false,
          sortOrder: db.departments.length + 1,
          createdAt: now,
        };
        db.departments.push(dept);
      }
      addAudit(db, auth.user, auth.user, dept.departmentId, 'dept_change', `บันทึกกลุ่มงาน "${dept.name}"`);
      db.epoch += 1;
      saveDb();
      return ok({ department: dept, departments: db.departments });
    }

    case 'admin.categories.save': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');

      const rawDept = String(payload.departmentId || '').trim();
      const departmentId = rawDept === 'ALL' ? '' : rawDept;
      const resetToDefault = Boolean(payload.resetToDefault);

      const target = payload.categoryId ? db.categories.find((c) => c.categoryId === payload.categoryId) : null;

      if (resetToDefault) {
        if (!target || !target.departmentId || !target.baseCategoryId) {
          return fail('VALIDATION_ERROR', 'ไม่พบรายการปรับแต่งเฉพาะกลุ่มงานที่ต้องการคืนค่าเริ่มต้น');
        }
        db.categories = db.categories.filter((c) => c.categoryId !== target.categoryId);
        addAudit(db, auth.user, auth.user, target.departmentId, 'category_change', `คืนค่าเริ่มต้น "${target.name}" ของกลุ่มงาน`);
        db.epoch += 1;
        saveDb();
        return ok({ category: null, categories: db.categories.map(categoryToDto), departmentId });
      }

      const applyCategoryPatch = (row, src) => {
        const grp = row.groupType;
        if (src.name !== undefined) row.name = String(src.name).trim();
        if (src.shortLabel !== undefined) row.shortLabel = String(src.shortLabel).trim() || row.name.slice(0, 12);
        if (src.timeRange !== undefined) row.timeRange = String(src.timeRange).trim();
        if (src.dayRule !== undefined) row.dayRule = src.dayRule;
        if (src.countsHolidays !== undefined) row.countsHolidays = Boolean(src.countsHolidays);
        if (src.allowHalfDay !== undefined) row.allowHalfDay = grp === 'shift' ? false : Boolean(src.allowHalfDay);
        if (src.consumesQuota !== undefined) row.consumesQuota = grp === 'duty' ? false : Boolean(src.consumesQuota);
        if (src.colorToken !== undefined && String(src.colorToken).trim()) row.colorToken = String(src.colorToken).trim();
        if (src.isActive !== undefined) row.isActive = Boolean(src.isActive);
        if (src.sortOrder !== undefined) row.sortOrder = Number(src.sortOrder);
      };

      let savedCat = null;

      if (target && !target.departmentId && departmentId !== '') {
        // Never mutate global row when editing within a specific department; create/update dept override!
        let ovr = db.categories.find((c) => c.departmentId === departmentId && c.baseCategoryId === target.categoryId);
        if (!ovr) {
          ovr = {
            ...target,
            categoryId: `${target.categoryId}__${departmentId}`,
            departmentId,
            baseCategoryId: target.categoryId,
          };
          db.categories.push(ovr);
        }
        applyCategoryPatch(ovr, payload);
        savedCat = ovr;
      } else if (target) {
        applyCategoryPatch(target, payload);
        savedCat = target;
      } else {
        const groupType = String(payload.groupType || 'leave').trim().toLowerCase();
        const name = String(payload.name || '').trim();
        if (!name) return fail('VALIDATION_ERROR', 'กรุณากรอกชื่อประเภทรายการ');
        savedCat = {
          categoryId: nextId(db, groupType || 'cat'),
          groupType,
          name,
          shortLabel: String(payload.shortLabel || name).trim(),
          timeRange: String(payload.timeRange || '').trim(),
          dayRule: payload.dayRule || 'all',
          countsHolidays: Boolean(payload.countsHolidays),
          allowHalfDay: groupType === 'shift' ? false : payload.allowHalfDay !== false,
          consumesQuota: groupType === 'duty' ? false : Boolean(payload.consumesQuota),
          colorToken: `${groupType}-custom`,
          isActive: payload.isActive !== false,
          sortOrder: payload.sortOrder !== undefined ? Number(payload.sortOrder) : db.categories.length * 10 + 10,
          isSystemDefault: false,
          departmentId,
          baseCategoryId: '',
        };
        db.categories.push(savedCat);
      }

      db.categories.sort((a, b) => Number(a.sortOrder || 999) - Number(b.sortOrder || 999));
      addAudit(db, auth.user, auth.user, departmentId || auth.user.departmentId, 'category_change', `บันทึกประเภท "${savedCat.name}"${departmentId ? ` (กลุ่มงาน ${departmentId})` : ''}`);
      db.epoch += 1;
      saveDb();
      return ok({ category: categoryToDto(savedCat), categories: db.categories.map(categoryToDto), departmentId });
    }

    case 'admin.holidays.save': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      const now = new Date().toISOString();
      if (payload.delete && payload.holidayId) {
        db.holidays = db.holidays.filter((h) => h.holidayId !== payload.holidayId);
        addAudit(db, auth.user, auth.user, auth.user.departmentId, 'holiday_change', `ลบวันหยุดรหัส ${payload.holidayId}`);
        db.epoch += 1;
        saveDb();
        return ok({ holidays: db.holidays });
      }
      let hol = payload.holidayId
        ? db.holidays.find((h) => h.holidayId === payload.holidayId)
        : db.holidays.find((h) => h.date === payload.date);
      const kind = payload.holidayKind === 'observance' ? 'observance' : 'public_holiday';
      const isNonWorking = kind === 'public_holiday';
      if (hol) {
        hol.date = payload.date || hol.date;
        hol.title = String(payload.title || hol.title).trim();
        hol.holidayKind = kind;
        hol.isNonWorkingDay = isNonWorking;
        hol.source = 'admin';
        hol.isActive = payload.isActive !== false;
        hol.updatedBy = auth.user.userId;
        hol.updatedAt = now;
      } else {
        hol = {
          holidayId: nextId(db, 'hol'),
          date: payload.date,
          title: String(payload.title || '').trim(),
          holidayKind: kind,
          isNonWorkingDay: isNonWorking,
          source: 'admin',
          isActive: true,
          updatedBy: auth.user.userId,
          updatedAt: now,
        };
        db.holidays.push(hol);
      }
      db.holidays.sort((a, b) => a.date.localeCompare(b.date));
      addAudit(db, auth.user, auth.user, auth.user.departmentId, 'holiday_change', `บันทึกวันหยุด "${hol.title}" (${hol.date})`);
      db.epoch += 1;
      saveDb();
      return ok({ holiday: hol, holidays: db.holidays });
    }

    case 'admin.holidays.syncNow': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      db.settings.lastHolidaySync = new Date().toISOString();
      // Preserve every source === 'admin' holiday untouched
      saveDb();
      return ok({
        synced: true,
        addedCount: 0,
        updatedCount: 0,
        preservedAdminCount: db.holidays.filter((h) => h.source === 'admin').length,
        totalCount: db.holidays.length,
        lastHolidaySync: db.settings.lastHolidaySync,
        holidays: db.holidays,
      });
    }

    case 'admin.settings.get': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      return ok({
        orgName: db.settings.orgName,
        emailNotifyEnabled: db.settings.emailNotifyEnabled,
        telegramEnabled: db.settings.telegramEnabled,
        telegramChatId: db.settings.telegramChatId,
        hasTelegramToken: db.settings.hasTelegramToken,
        lastHolidaySync: db.settings.lastHolidaySync,
        emailQuotaRemaining: db.settings.emailQuotaRemaining,
        appVersion: APP_VERSION,
        schemaVersion: SCHEMA_VERSION,
        minCalendarDate: MIN_CALENDAR_DATE,
        holidays: db.holidays,
      });
    }

    case 'admin.settings.save': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      if (payload.orgName !== undefined) db.settings.orgName = String(payload.orgName).trim() || db.settings.orgName;
      if (payload.emailNotifyEnabled !== undefined) db.settings.emailNotifyEnabled = Boolean(payload.emailNotifyEnabled);
      if (payload.telegramEnabled !== undefined) db.settings.telegramEnabled = Boolean(payload.telegramEnabled);
      if (payload.telegramChatId !== undefined) db.settings.telegramChatId = String(payload.telegramChatId).trim();
      if (payload.telegramBotToken) db.settings.hasTelegramToken = true;
      if (payload.clearTelegramToken) db.settings.hasTelegramToken = false;
      addAudit(db, auth.user, auth.user, auth.user.departmentId, 'settings_change', 'อัปเดตการตั้งค่าองค์กรและการแจ้งเตือน');
      saveDb();
      return ok({
        orgName: db.settings.orgName,
        emailNotifyEnabled: db.settings.emailNotifyEnabled,
        telegramEnabled: db.settings.telegramEnabled,
        telegramChatId: db.settings.telegramChatId,
        hasTelegramToken: db.settings.hasTelegramToken,
        lastHolidaySync: db.settings.lastHolidaySync,
        emailQuotaRemaining: db.settings.emailQuotaRemaining,
        appVersion: APP_VERSION,
        schemaVersion: SCHEMA_VERSION,
        minCalendarDate: MIN_CALENDAR_DATE,
      });
    }

    case 'admin.settings.testNotify': {
      const auth = requireAuth(db, token);
      if (auth.err) return auth.err;
      if (auth.user.role !== 'admin') return fail('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
      addNotif(db, auth.user.userId, 'system', 'ทดสอบระบบแจ้งเตือนสำเร็จ', 'โหมดทดลองจำลองการส่งแจ้งเตือน In-App / Email / Telegram เรียบร้อยแล้ว');
      saveDb();
      return ok({
        email: { ok: db.settings.emailNotifyEnabled },
        telegram: { ok: db.settings.telegramEnabled && db.settings.hasTelegramToken },
        emailQuotaRemaining: db.settings.emailQuotaRemaining,
        message: 'ทดสอบแจ้งเตือนสำเร็จ (โหมดทดลอง)',
      });
    }

    default:
      return fail('NOT_FOUND', `ไม่พบคำสั่ง API: ${action}`);
  }
}
