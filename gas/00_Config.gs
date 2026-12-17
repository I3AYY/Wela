/**
 * Wela (เวร + ลา = เวลา) — 00_Config.gs
 * Global constants, 10-sheet database schema, default categories, and PropertiesService helpers.
 * Copy-paste ready for Google Apps Script Web Editor (V8 runtime, no clasp required).
 */

var APP_VERSION = '1.1.0';
var SCHEMA_VERSION = 2;
var MIN_CALENDAR_DATE = '2027-01-01';
var WELA_TIMEZONE = 'Asia/Bangkok';
var LEAVE_POOL_SCOPE = 'LEAVE_POOL';
var SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
var STAFF_BACKDATE_DAYS = 30;
var MAX_AVATAR_CHARS = 25000;
var CACHE_CHUNK_SIZE = 85000;
var CACHE_KEY_VERSION = 'v2';
var THAI_HOLIDAY_CALENDAR_ID = 'th.th#holiday@group.v.calendar.google.com';

var PROP_KEYS = {
  SHEET_ID: 'SHEET_ID',
  TOKEN_SECRET: 'TOKEN_SECRET',
  PASSWORD_PEPPER: 'PASSWORD_PEPPER',
  BOOTSTRAP_SETUP_CODE: 'BOOTSTRAP_SETUP_CODE',
  TELEGRAM_BOT_TOKEN: 'TELEGRAM_BOT_TOKEN',
  TELEGRAM_CHAT_ID: 'TELEGRAM_CHAT_ID',
  TELEGRAM_ENABLED: 'TELEGRAM_ENABLED',
  LAST_HOLIDAY_SYNC: 'LAST_HOLIDAY_SYNC',
  CAL_EPOCH: 'wela_cal_epoch'
};

var SHEET_NAMES = {
  USERS: 'Users',
  AVATARS: 'Avatars',
  DEPARTMENTS: 'Departments',
  CATEGORIES: 'Categories',
  QUOTAS: 'Quotas',
  BOOKINGS: 'Bookings',
  HOLIDAYS: 'Holidays',
  NOTIFICATIONS: 'Notifications',
  AUDIT_LOGS: 'AuditLogs',
  SETTINGS: 'Settings'
};

var SHEET_HEADERS = {
  Users: [
    'UserID',
    'Username',
    'PasswordHash',
    'PasswordSalt',
    'FullName',
    'Nickname',
    'Email',
    'DepartmentID',
    'Position',
    'Role',
    'Status',
    'CountsInHeadcount',
    'HasAvatar',
    'AvatarVersion',
    'TokenVersion',
    'CreatedAt',
    'UpdatedAt',
    'ApprovedBy'
  ],
  Avatars: [
    'UserID',
    'DataURL',
    'Version',
    'UpdatedAt'
  ],
  Departments: [
    'DepartmentID',
    'Name',
    'Code',
    'IsActive',
    'QuotaConfigured',
    'SortOrder',
    'CreatedAt'
  ],
  Categories: [
    'CategoryID',
    'GroupType',
    'Name',
    'ShortLabel',
    'TimeRange',
    'DayRule',
    'CountsHolidays',
    'AllowHalfDay',
    'ConsumesQuota',
    'ColorToken',
    'IsActive',
    'SortOrder',
    'IsSystemDefault',
    'DepartmentID',
    'BaseCategoryID'
  ],
  Quotas: [
    'QuotaID',
    'DepartmentID',
    'ScopeKey',
    'SpecificDate',
    'DailyLimit',
    'Reason',
    'UpdatedBy',
    'UpdatedAt'
  ],
  Bookings: [
    'BookingID',
    'BookingGroupID',
    'DepartmentID',
    'UserID',
    'GroupType',
    'CategoryID',
    'Date',
    'Period',
    'StatWeight',
    'QuotaScopeKey',
    'QueueStatus',
    'QueuePosition',
    'QueueTimestamp',
    'Note',
    'CreatedBy',
    'CreatedAt',
    'UpdatedBy',
    'UpdatedAt',
    'CancelledAt'
  ],
  Holidays: [
    'HolidayID',
    'Date',
    'Title',
    'HolidayKind',
    'IsNonWorkingDay',
    'Source',
    'IsActive',
    'UpdatedBy',
    'UpdatedAt'
  ],
  Notifications: [
    'NotifID',
    'UserID',
    'Kind',
    'Title',
    'Message',
    'RefDate',
    'IsRead',
    'CreatedAt'
  ],
  AuditLogs: [
    'LogID',
    'Timestamp',
    'ActorUserID',
    'ActorName',
    'TargetUserID',
    'TargetName',
    'DepartmentID',
    'ActionType',
    'Summary',
    'MetaJSON'
  ],
  Settings: [
    'Key',
    'Value',
    'UpdatedAt',
    'UpdatedBy'
  ]
};

/**
 * Columns that must be formatted as plain text ('@') so Google Sheets
 * never auto-coerces ISO dates, time ranges, or leading-zero strings.
 */
var SHEET_TEXT_COLUMNS = {
  Users: ['UserID', 'Username', 'PasswordHash', 'PasswordSalt', 'DepartmentID'],
  Avatars: ['UserID', 'DataURL'],
  Departments: ['DepartmentID', 'Code'],
  Categories: ['CategoryID', 'TimeRange', 'DepartmentID', 'BaseCategoryID'],
  Quotas: ['QuotaID', 'DepartmentID', 'ScopeKey', 'SpecificDate'],
  Bookings: ['BookingID', 'BookingGroupID', 'DepartmentID', 'UserID', 'CategoryID', 'Date', 'QuotaScopeKey', 'QueueTimestamp'],
  Holidays: ['HolidayID', 'Date'],
  Notifications: ['NotifID', 'UserID', 'RefDate'],
  AuditLogs: ['LogID', 'Timestamp', 'ActorUserID', 'TargetUserID', 'DepartmentID'],
  Settings: ['Key', 'Value']
};

var DEFAULT_CATEGORIES = [
  // Shifts (3)
  {
    CategoryID: 'shift_morning_blood',
    GroupType: 'shift',
    Name: 'เจาะเลือดเช้า',
    ShortLabel: 'เจาะเลือด',
    TimeRange: '07:00–08:00',
    DayRule: 'workday',
    CountsHolidays: false,
    AllowHalfDay: false,
    ConsumesQuota: true,
    ColorToken: 'shift-morning',
    IsActive: true,
    SortOrder: 10,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'shift_afternoon',
    GroupType: 'shift',
    Name: 'เวรบ่าย',
    ShortLabel: 'เวรบ่าย',
    TimeRange: '16:00–24:00',
    DayRule: 'workday',
    CountsHolidays: false,
    AllowHalfDay: false,
    ConsumesQuota: true,
    ColorToken: 'shift-afternoon',
    IsActive: true,
    SortOrder: 20,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'shift_holiday_full',
    GroupType: 'shift',
    Name: 'เวรเช้า-บ่าย วันหยุดราชการและนักขัตฤกษ์',
    ShortLabel: 'เวรวันหยุด',
    TimeRange: '08:00–24:00',
    DayRule: 'holiday',
    CountsHolidays: false,
    AllowHalfDay: false,
    ConsumesQuota: true,
    ColorToken: 'shift-holiday',
    IsActive: true,
    SortOrder: 30,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },

  // Thai Civil Service Leave Types (11)
  {
    CategoryID: 'leave_sick',
    GroupType: 'leave',
    Name: 'ลาป่วย',
    ShortLabel: 'ป่วย',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: false,
    AllowHalfDay: true,
    ConsumesQuota: true,
    ColorToken: 'leave-sick',
    IsActive: true,
    SortOrder: 110,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_personal',
    GroupType: 'leave',
    Name: 'ลากิจส่วนตัว',
    ShortLabel: 'กิจ',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: false,
    AllowHalfDay: true,
    ConsumesQuota: true,
    ColorToken: 'leave-personal',
    IsActive: true,
    SortOrder: 120,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_annual',
    GroupType: 'leave',
    Name: 'ลาพักผ่อน',
    ShortLabel: 'พักผ่อน',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: false,
    AllowHalfDay: true,
    ConsumesQuota: true,
    ColorToken: 'leave-annual',
    IsActive: true,
    SortOrder: 130,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_paternity',
    GroupType: 'leave',
    Name: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร',
    ShortLabel: 'ช่วยคลอด',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: false,
    AllowHalfDay: false,
    ConsumesQuota: true,
    ColorToken: 'leave-paternity',
    IsActive: true,
    SortOrder: 140,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_maternity',
    GroupType: 'leave',
    Name: 'ลาคลอดบุตร',
    ShortLabel: 'ลาคลอด',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: true,
    AllowHalfDay: false,
    ConsumesQuota: false,
    ColorToken: 'leave-maternity',
    IsActive: true,
    SortOrder: 150,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_ordain_hajj',
    GroupType: 'leave',
    Name: 'ลาอุปสมบท หรือลาไปประกอบพิธีฮัจย์',
    ShortLabel: 'อุปสมบท/ฮัจย์',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: true,
    AllowHalfDay: false,
    ConsumesQuota: false,
    ColorToken: 'leave-ordain',
    IsActive: true,
    SortOrder: 160,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_military',
    GroupType: 'leave',
    Name: 'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล',
    ShortLabel: 'ตรวจเลือก',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: true,
    AllowHalfDay: false,
    ConsumesQuota: false,
    ColorToken: 'leave-military',
    IsActive: true,
    SortOrder: 170,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_study',
    GroupType: 'leave',
    Name: 'ลาไปศึกษา ฝึกอบรม ปฏิบัติการวิจัย หรือดูงาน',
    ShortLabel: 'ลาศึกษา',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: true,
    AllowHalfDay: false,
    ConsumesQuota: false,
    ColorToken: 'leave-study',
    IsActive: true,
    SortOrder: 180,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_intl_org',
    GroupType: 'leave',
    Name: 'ลาไปปฏิบัติงานในองค์การระหว่างประเทศ',
    ShortLabel: 'องค์การฯ',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: true,
    AllowHalfDay: false,
    ConsumesQuota: false,
    ColorToken: 'leave-intl',
    IsActive: true,
    SortOrder: 190,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_spouse',
    GroupType: 'leave',
    Name: 'ลาติดตามคู่สมรส',
    ShortLabel: 'ติดตามคู่สมรส',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: true,
    AllowHalfDay: false,
    ConsumesQuota: false,
    ColorToken: 'leave-spouse',
    IsActive: true,
    SortOrder: 200,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'leave_rehab',
    GroupType: 'leave',
    Name: 'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ',
    ShortLabel: 'ฟื้นฟูอาชีพ',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: true,
    AllowHalfDay: false,
    ConsumesQuota: false,
    ColorToken: 'leave-rehab',
    IsActive: true,
    SortOrder: 210,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },

  // Official Duties (3)
  {
    CategoryID: 'duty_official',
    GroupType: 'duty',
    Name: 'ไปราชการ',
    ShortLabel: 'ไปราชการ',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: false,
    AllowHalfDay: true,
    ConsumesQuota: false,
    ColorToken: 'duty-official',
    IsActive: true,
    SortOrder: 310,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'duty_meeting',
    GroupType: 'duty',
    Name: 'ประชุม / สัมมนา',
    ShortLabel: 'ประชุม',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: false,
    AllowHalfDay: true,
    ConsumesQuota: false,
    ColorToken: 'duty-meeting',
    IsActive: true,
    SortOrder: 320,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  },
  {
    CategoryID: 'duty_training',
    GroupType: 'duty',
    Name: 'อบรม / ดูงาน',
    ShortLabel: 'อบรม',
    TimeRange: '',
    DayRule: 'all',
    CountsHolidays: false,
    AllowHalfDay: true,
    ConsumesQuota: false,
    ColorToken: 'duty-training',
    IsActive: true,
    SortOrder: 330,
    IsSystemDefault: true,
    DepartmentID: '',
    BaseCategoryID: ''
  }
];

var DEFAULT_SETTINGS = [
  { Key: 'org_name', Value: '' },
  { Key: 'org_bootstrapped', Value: 'false' },
  { Key: 'min_calendar_date', Value: MIN_CALENDAR_DATE },
  { Key: 'app_version', Value: APP_VERSION },
  { Key: 'schema_version', Value: String(SCHEMA_VERSION) },
  { Key: 'email_notify_enabled', Value: 'true' }
];

/**
 * Normalize scope keys ('leave' or 'LEAVE_POOL' -> 'LEAVE_POOL').
 */
function normalizeScopeKey_(scopeKey) {
  var s = String(scopeKey || '').trim();
  if (!s) return '';
  if (s.toLowerCase() === 'leave' || s.toUpperCase() === LEAVE_POOL_SCOPE) {
    return LEAVE_POOL_SCOPE;
  }
  return s;
}

/**
 * ScriptProperties helpers (zero hardcoded secrets).
 */
function getScriptProp_(key, fallback) {
  var val = PropertiesService.getScriptProperties().getProperty(key);
  if (val === null || typeof val === 'undefined') {
    return typeof fallback !== 'undefined' ? fallback : '';
  }
  return val;
}

function setScriptProp_(key, val) {
  PropertiesService.getScriptProperties().setProperty(key, String(val));
}

function deleteScriptProp_(key) {
  PropertiesService.getScriptProperties().deleteProperty(key);
}

/**
 * Open the organization's private Google Spreadsheet via PropertiesService SHEET_ID,
 * falling back to the container-bound active spreadsheet and saving its ID automatically.
 */
function getSpreadsheet_() {
  var sheetId = getScriptProp_(PROP_KEYS.SHEET_ID, '');
  if (sheetId) {
    return SpreadsheetApp.openById(sheetId);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    setScriptProp_(PROP_KEYS.SHEET_ID, active.getId());
    return active;
  }
  throw createError_(
    'DB_NOT_INITIALIZED',
    'ยังไม่ได้ตั้งค่าฐานข้อมูล Google Sheet กรุณารันฟังก์ชัน setupWelaDatabase() ใน Apps Script ก่อนใช้งาน'
  );
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    APP_VERSION: APP_VERSION,
    SCHEMA_VERSION: SCHEMA_VERSION,
    MIN_CALENDAR_DATE: MIN_CALENDAR_DATE,
    WELA_TIMEZONE: WELA_TIMEZONE,
    LEAVE_POOL_SCOPE: LEAVE_POOL_SCOPE,
    SESSION_TTL_SECONDS: SESSION_TTL_SECONDS,
    STAFF_BACKDATE_DAYS: STAFF_BACKDATE_DAYS,
    MAX_AVATAR_CHARS: MAX_AVATAR_CHARS,
    CACHE_CHUNK_SIZE: CACHE_CHUNK_SIZE,
    CACHE_KEY_VERSION: CACHE_KEY_VERSION,
    PROP_KEYS: PROP_KEYS,
    SHEET_NAMES: SHEET_NAMES,
    SHEET_HEADERS: SHEET_HEADERS,
    SHEET_TEXT_COLUMNS: SHEET_TEXT_COLUMNS,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    normalizeScopeKey_: normalizeScopeKey_
  };
}
