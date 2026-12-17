/**
 * Wela (เวร + ลา = เวลา) — 03_Auth_Security.gs
 * Salted HMAC-SHA256 password hashing, stateless 30-day HMAC session tokens with TokenVersion,
 * Email OTP rate-limiting & lockout via CacheService, RBAC & strict Department Isolation.
 *
 * Pure security & RBAC helpers are self-contained and exported via module.exports for Node.js tests.
 */

var AUTH_OTP_TTL_SEC = 600;        // 10 minutes
var AUTH_OTP_COOLDOWN_SEC = 60;    // 60 seconds between OTP requests
var AUTH_OTP_MAX_PER_HOUR = 5;     // max 5 OTP emails per hour per email
var AUTH_OTP_MAX_VERIFY_FAILS = 5; // invalidate OTP after 5 wrong guesses
var AUTH_LOGIN_MAX_FAILS = 5;      // 5 failed logins -> 15-min lockout
var AUTH_LOGIN_LOCKOUT_SEC = 900;  // 15 minutes

/* =========================================================================
 * Self-Contained Helpers (GAS V8 + Node.js unit-test compatible)
 * ========================================================================= */

function authBool_(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v === null || typeof v === 'undefined') return false;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

function authField_(obj, pascalKey, camelKey, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  if (typeof obj[pascalKey] !== 'undefined') return obj[pascalKey];
  if (camelKey && typeof obj[camelKey] !== 'undefined') return obj[camelKey];
  return fallback;
}

function authBytesToHex_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

function hmacSha256Hex_(message, secret) {
  var msg = String(message || '');
  var key = String(secret || '');
  if (typeof Utilities !== 'undefined' && Utilities.computeHmacSha256Signature) {
    var sig = Utilities.computeHmacSha256Signature(msg, key, Utilities.Charset.UTF_8);
    return authBytesToHex_(sig);
  }
  if (typeof require === 'function') {
    var nodeCrypto = require('crypto');
    return nodeCrypto.createHmac('sha256', key).update(msg, 'utf8').digest('hex');
  }
  throw new Error('No HMAC-SHA256 implementation available');
}

function sha256Hex_(message) {
  var msg = String(message || '');
  if (typeof Utilities !== 'undefined' && Utilities.computeDigest) {
    var dig = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, msg, Utilities.Charset.UTF_8);
    return authBytesToHex_(dig);
  }
  if (typeof require === 'function') {
    var nodeCrypto = require('crypto');
    return nodeCrypto.createHash('sha256').update(msg, 'utf8').digest('hex');
  }
  throw new Error('No SHA-256 implementation available');
}

function base64UrlEncodeStr_(str) {
  var input = String(str || '');
  if (typeof Utilities !== 'undefined' && Utilities.base64EncodeWebSafe) {
    return Utilities.base64EncodeWebSafe(input, Utilities.Charset.UTF_8).replace(/=+$/, '');
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(input, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
  throw new Error('No Base64URL encoder available');
}

function base64UrlDecodeStr_(b64url) {
  var input = String(b64url || '');
  if (typeof Utilities !== 'undefined' && Utilities.base64DecodeWebSafe) {
    var bytes = Utilities.base64DecodeWebSafe(input);
    return Utilities.newBlob(bytes).getDataAsString('UTF-8');
  }
  if (typeof Buffer !== 'undefined') {
    var padded = input.replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4 !== 0) padded += '=';
    return Buffer.from(padded, 'base64').toString('utf8');
  }
  throw new Error('No Base64URL decoder available');
}

function timingSafeEqual_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function authParseIsoDateUtcMs_(isoDate) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!m) return NaN;
  return Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
}

function authDaysBetween_(earlierIso, laterIso) {
  var t1 = authParseIsoDateUtcMs_(earlierIso);
  var t2 = authParseIsoDateUtcMs_(laterIso);
  if (isNaN(t1) || isNaN(t2)) return NaN;
  return Math.round((t2 - t1) / 86400000);
}

/* =========================================================================
 * Password Hashing & Validation
 * ========================================================================= */

function validatePasswordStrength_(password) {
  var pwd = String(password || '');
  if (pwd.length < 4) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'รหัสผ่านต้องมีความยาวอย่างน้อย 4 ตัวอักษร'
    };
  }
  if (pwd.length > 128) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'รหัสผ่านต้องมีความยาวไม่เกิน 128 ตัวอักษร'
    };
  }
  return { ok: true };
}

function hashPassword_(password, salt, pepper) {
  var p = typeof pepper !== 'undefined' ? String(pepper) : getScriptProp_(PROP_KEYS.PASSWORD_PEPPER, '');
  if (!p) {
    throw new Error('PASSWORD_PEPPER is not configured');
  }
  return hmacSha256Hex_(String(salt || '') + ':' + String(password || ''), p);
}

function verifyPassword_(password, salt, expectedHash, pepper) {
  if (!expectedHash) return false;
  var computed = hashPassword_(password, salt, pepper);
  return timingSafeEqual_(computed, String(expectedHash));
}

/* =========================================================================
 * Stateless 30-Day HMAC Session Tokens
 * ========================================================================= */

function signToken_(user, secret, nowMs) {
  var sec = typeof secret !== 'undefined' ? String(secret) : getScriptProp_(PROP_KEYS.TOKEN_SECRET, '');
  if (!sec) {
    throw new Error('TOKEN_SECRET is not configured');
  }
  var ttl = typeof SESSION_TTL_SECONDS !== 'undefined' ? SESSION_TTL_SECONDS : (30 * 24 * 60 * 60);
  var nowSec = Math.floor((typeof nowMs === 'number' ? nowMs : Date.now()) / 1000);
  var payload = {
    uid: String(authField_(user, 'UserID', 'userId', '')),
    role: String(authField_(user, 'Role', 'role', 'staff')),
    dept: String(authField_(user, 'DepartmentID', 'departmentId', '')),
    tv: Number(authField_(user, 'TokenVersion', 'tokenVersion', 1)) || 1,
    iat: nowSec,
    exp: nowSec + ttl
  };
  var encoded = base64UrlEncodeStr_(JSON.stringify(payload));
  var sig = hmacSha256Hex_(encoded, sec);
  return encoded + '.' + sig;
}

function verifyToken_(token, secret, nowMs) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'MISSING_TOKEN', payload: null };
  }
  var parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'INVALID_FORMAT', payload: null };
  }
  var sec = typeof secret !== 'undefined' ? String(secret) : getScriptProp_(PROP_KEYS.TOKEN_SECRET, '');
  if (!sec) {
    return { valid: false, reason: 'SECRET_MISSING', payload: null };
  }
  var expectedSig = hmacSha256Hex_(parts[0], sec);
  if (!timingSafeEqual_(expectedSig, parts[1])) {
    return { valid: false, reason: 'INVALID_SIGNATURE', payload: null };
  }
  var payload;
  try {
    payload = JSON.parse(base64UrlDecodeStr_(parts[0]));
  } catch (e) {
    return { valid: false, reason: 'INVALID_PAYLOAD', payload: null };
  }
  if (!payload || !payload.uid || typeof payload.exp !== 'number') {
    return { valid: false, reason: 'INVALID_PAYLOAD', payload: null };
  }
  var nowSec = Math.floor((typeof nowMs === 'number' ? nowMs : Date.now()) / 1000);
  if (payload.exp <= nowSec) {
    return { valid: false, reason: 'EXPIRED', payload: null };
  }
  return { valid: true, reason: 'OK', payload: payload };
}

/**
 * Pure session-state validator checking User Status === 'active' and matching TokenVersion.
 */
function validateSessionUser_(tokenPayload, userRecord) {
  if (!tokenPayload || !userRecord) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      reason: 'USER_NOT_FOUND',
      message: 'ไม่พบบัญชีผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่อีกครั้ง'
    };
  }
  var status = String(authField_(userRecord, 'Status', 'status', '')).toLowerCase();
  if (status === 'pending') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      reason: 'ACCOUNT_PENDING',
      message: 'บัญชีของคุณอยู่ระหว่างรอผู้ดูแลระบบอนุมัติ'
    };
  }
  if (status === 'suspended' || status !== 'active') {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      reason: 'ACCOUNT_SUSPENDED',
      message: 'บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ'
    };
  }
  var currentTv = Number(authField_(userRecord, 'TokenVersion', 'tokenVersion', 1)) || 1;
  var tokenTv = Number(tokenPayload.tv || 0);
  if (currentTv !== tokenTv) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      reason: 'TOKEN_REVOKED',
      message: 'เซสชันของคุณหมดอายุหรือถูกยกเลิกแล้ว กรุณาเข้าสู่ระบบใหม่อีกครั้ง'
    };
  }
  return { ok: true, code: 'OK', reason: 'OK', user: userRecord };
}

/**
 * GAS runtime auth guard called by every protected RPC handler.
 */
function requireAuth_(token, allowedRoles) {
  var verified = verifyToken_(token);
  if (!verified.valid) {
    throw createError_(
      'UNAUTHORIZED',
      verified.reason === 'EXPIRED'
        ? 'เซสชันหมดอายุแล้ว กรุณาเข้าสู่ระบบใหม่'
        : 'กรุณาเข้าสู่ระบบก่อนดำเนินการ'
    );
  }
  var userRecord = findUserByIdCached_(verified.payload.uid, false);
  var check = validateSessionUser_(verified.payload, userRecord);
  if (!check.ok) {
    throw createError_(check.code, check.message);
  }
  if (allowedRoles && allowedRoles.length > 0) {
    var role = String(userRecord.Role || 'staff');
    if (allowedRoles.indexOf(role) === -1) {
      throw createError_(
        'FORBIDDEN',
        'คุณไม่มีสิทธิ์ดำเนินการในส่วนนี้'
      );
    }
  }
  return userRecord;
}

/* =========================================================================
 * Email OTP (CacheService: 10-min TTL, single-use, 60s cooldown, 5/hr limit)
 * ========================================================================= */

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail_(email));
}

function generateOtpCode_() {
  var seed = Utilities.getUuid() + ':' + Date.now() + ':' + Math.random();
  var dig = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed);
  var num = ((dig[0] & 0x7f) << 24) | ((dig[1] & 0xff) << 16) | ((dig[2] & 0xff) << 8) | (dig[3] & 0xff);
  var code = String(Math.abs(num) % 1000000);
  while (code.length < 6) code = '0' + code;
  return code;
}

function issueEmailOtp_(email, purpose) {
  var normEmail = normalizeEmail_(email);
  var normPurpose = String(purpose || 'login').trim().toLowerCase();
  var cache = CacheService.getScriptCache();
  var emailHash = sha256Hex_(normEmail).slice(0, 24);

  var cdKey = 'wela_otp_cd_' + emailHash;
  if (cache.get(cdKey)) {
    throw createError_(
      'RATE_LIMITED',
      'กรุณารอ 60 วินาทีก่อนขอรหัส OTP ใหม่อีกครั้ง'
    );
  }

  var hrKey = 'wela_otp_hr_' + emailHash;
  var hrCount = parseInt(cache.get(hrKey) || '0', 10);
  if (isNaN(hrCount)) hrCount = 0;
  if (hrCount >= AUTH_OTP_MAX_PER_HOUR) {
    throw createError_(
      'RATE_LIMITED',
      'คุณขอรหัส OTP ครบ 5 ครั้งภายใน 1 ชั่วโมงแล้ว กรุณาลองใหม่ภายหลัง'
    );
  }

  var code = generateOtpCode_();
  var secret = getScriptProp_(PROP_KEYS.TOKEN_SECRET, 'wela_otp');
  var valKey = 'wela_otp_val_' + normPurpose + '_' + emailHash;
  var record = {
    hash: hmacSha256Hex_(normEmail + ':' + normPurpose + ':' + code, secret),
    fails: 0,
    createdAt: Date.now()
  };

  cache.put(valKey, JSON.stringify(record), AUTH_OTP_TTL_SEC);
  cache.put(cdKey, '1', AUTH_OTP_COOLDOWN_SEC);
  cache.put(hrKey, String(hrCount + 1), 3600);

  return code;
}

function verifyAndConsumeEmailOtp_(email, purpose, code) {
  var normEmail = normalizeEmail_(email);
  var normPurpose = String(purpose || 'login').trim().toLowerCase();
  var cleanCode = String(code || '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw createError_('VALIDATION_ERROR', 'รหัส OTP ต้องเป็นตัวเลข 6 หลัก');
  }

  var cache = CacheService.getScriptCache();
  var emailHash = sha256Hex_(normEmail).slice(0, 24);
  var valKey = 'wela_otp_val_' + normPurpose + '_' + emailHash;
  var raw = cache.get(valKey);
  if (!raw) {
    throw createError_('UNAUTHORIZED', 'รหัส OTP หมดอายุหรือยังไม่ได้ขอรหัส กรุณาขอรหัสใหม่');
  }

  var record;
  try {
    record = JSON.parse(raw);
  } catch (e) {
    cache.remove(valKey);
    throw createError_('UNAUTHORIZED', 'รหัส OTP ไม่ถูกต้อง กรุณาขอรหัสใหม่');
  }

  var secret = getScriptProp_(PROP_KEYS.TOKEN_SECRET, 'wela_otp');
  var expectedHash = hmacSha256Hex_(normEmail + ':' + normPurpose + ':' + cleanCode, secret);
  if (!timingSafeEqual_(expectedHash, record.hash)) {
    record.fails = (record.fails || 0) + 1;
    if (record.fails >= AUTH_OTP_MAX_VERIFY_FAILS) {
      cache.remove(valKey);
      throw createError_('RATE_LIMITED', 'กรอกรหัส OTP ผิดเกินจำนวนครั้งที่กำหนด กรุณาขอรหัส OTP ใหม่');
    }
    cache.put(valKey, JSON.stringify(record), AUTH_OTP_TTL_SEC);
    throw createError_('UNAUTHORIZED', 'รหัส OTP ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
  }

  // Single-use: immediately consume OTP
  cache.remove(valKey);
  return true;
}

/* =========================================================================
 * Login Brute-Force Protection (5 fails -> 15-min lockout)
 * ========================================================================= */

function checkLoginLockout_(identifier) {
  var idHash = sha256Hex_(String(identifier || '').trim().toLowerCase()).slice(0, 24);
  var cache = CacheService.getScriptCache();
  if (cache.get('wela_login_lock_' + idHash)) {
    throw createError_(
      'RATE_LIMITED',
      'พยายามเข้าสู่ระบบไม่สำเร็จเกินกำหนด บัญชีถูกล็อกชั่วคราว 15 นาที กรุณาลองใหม่ภายหลัง'
    );
  }
}

function recordLoginFailure_(identifier) {
  var idHash = sha256Hex_(String(identifier || '').trim().toLowerCase()).slice(0, 24);
  var cache = CacheService.getScriptCache();
  var failKey = 'wela_login_fail_' + idHash;
  var count = parseInt(cache.get(failKey) || '0', 10);
  if (isNaN(count)) count = 0;
  count++;
  if (count >= AUTH_LOGIN_MAX_FAILS) {
    cache.put('wela_login_lock_' + idHash, '1', AUTH_LOGIN_LOCKOUT_SEC);
    cache.remove(failKey);
  } else {
    cache.put(failKey, String(count), AUTH_LOGIN_LOCKOUT_SEC);
  }
  return count;
}

function clearLoginFailures_(identifier) {
  var idHash = sha256Hex_(String(identifier || '').trim().toLowerCase()).slice(0, 24);
  var cache = CacheService.getScriptCache();
  cache.removeAll(['wela_login_fail_' + idHash, 'wela_login_lock_' + idHash]);
}

/* =========================================================================
 * Pure RBAC & Server-Side Department Isolation Helpers (Exported for Tests)
 * ========================================================================= */

/**
 * Forces non-admin (head/staff) strictly to their own DepartmentID regardless of payload.
 * Admin may target any requestedDepartmentId (defaulting to their own DepartmentID if omitted).
 */
function resolveScopedDepartment_(actor, requestedDepartmentId) {
  var role = String(authField_(actor, 'Role', 'role', 'staff')).toLowerCase();
  var ownDept = String(authField_(actor, 'DepartmentID', 'departmentId', ''));
  if (role === 'admin') {
    var req = String(requestedDepartmentId || '').trim();
    return req || ownDept;
  }
  return ownDept;
}

/**
 * Enforces Quota Setup Gate: blocks shift/leave booking when department QuotaConfigured === false.
 * Official Duty ('duty') is exempt from the quota setup gate.
 */
function assertQuotaConfiguredGate_(department, groupType) {
  var gt = String(groupType || '').toLowerCase();
  if (gt === 'duty') {
    return { ok: true, code: 'OK', message: null };
  }
  var configured = department ? authBool_(authField_(department, 'QuotaConfigured', 'quotaConfigured', false)) : false;
  if (!configured) {
    return {
      ok: false,
      code: 'QUOTA_NOT_CONFIGURED',
      message: 'กรุณาให้ผู้ดูแลระบบหรือหัวหน้ากลุ่มงานตั้งค่าโควต้าของกลุ่มงานนี้ให้เรียบร้อยก่อนลงเวรหรือวันลา'
    };
  }
  return { ok: true, code: 'OK', message: null };
}

/**
 * Enforces booking edit/create/cancel permissions:
 * - admin: any user, any department, unlimited backdate (>= MIN_CALENDAR_DATE checked in queue engine)
 * - head: self or proxy within OWN department only, unlimited backdate
 * - staff: self ONLY (no proxy), backdate limited to <= 30 days from todayIso
 */
function assertCanEditBooking_(actor, targetUser, bookingDate, todayIso) {
  var actorRole = String(authField_(actor, 'Role', 'role', 'staff')).toLowerCase();
  var actorId = String(authField_(actor, 'UserID', 'userId', ''));
  var actorDept = String(authField_(actor, 'DepartmentID', 'departmentId', ''));

  var targetId = String(authField_(targetUser, 'UserID', 'userId', ''));
  var targetDept = String(authField_(targetUser, 'DepartmentID', 'departmentId', ''));

  if (!actorId || !targetId) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'ข้อมูลผู้ใช้งานไม่ครบถ้วน ไม่สามารถตรวจสอบสิทธิ์ได้'
    };
  }

  if (actorRole === 'admin') {
    return { ok: true, code: 'OK', message: null };
  }

  if (actorRole === 'head') {
    if (actorDept !== targetDept) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'หัวหน้ากลุ่มงานสามารถจัดการรายการได้เฉพาะสมาชิกในกลุ่มงานของตนเองเท่านั้น'
      };
    }
    return { ok: true, code: 'OK', message: null };
  }

  // Staff rules
  if (actorId !== targetId) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'เจ้าหน้าที่ทั่วไปสามารถลงหรือแก้ไขรายการได้เฉพาะของตนเองเท่านั้น'
    };
  }

  if (actorDept !== targetDept) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'ไม่สามารถจัดการรายการข้ามกลุ่มงานได้'
    };
  }

  if (bookingDate && todayIso) {
    var limitDays = typeof STAFF_BACKDATE_DAYS !== 'undefined' ? STAFF_BACKDATE_DAYS : 30;
    var diff = authDaysBetween_(bookingDate, todayIso);
    if (!isNaN(diff) && diff > limitDays) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'เจ้าหน้าที่ทั่วไปสามารถลงหรือแก้ไขย้อนหลังได้ไม่เกิน ' + limitDays + ' วัน กรุณาติดต่อหัวหน้ากลุ่มงานหรือผู้ดูแลระบบ'
      };
    }
  }

  return { ok: true, code: 'OK', message: null };
}

/**
 * Strict Audit Log visibility filter:
 * - ONLY Admin sees all logs across all users/departments.
 * - Head and Staff see ONLY their own logs (where ActorUserID or TargetUserID equals their UserID).
 */
function filterAuditLogsForUser_(actor, logs) {
  var list = Array.isArray(logs) ? logs : [];
  var role = String(authField_(actor, 'Role', 'role', 'staff')).toLowerCase();
  if (role === 'admin') {
    return list.slice();
  }
  var actorId = String(authField_(actor, 'UserID', 'userId', ''));
  var filtered = [];
  for (var i = 0; i < list.length; i++) {
    var row = list[i];
    var rowActor = String(authField_(row, 'ActorUserID', 'actorUserId', ''));
    var rowTarget = String(authField_(row, 'TargetUserID', 'targetUserId', ''));
    if (rowActor === actorId || rowTarget === actorId) {
      filtered.push(row);
    }
  }
  return filtered;
}

/**
 * Resolves Dashboard RBAC scope (departmentId & allowed userId filter).
 */
function resolveDashboardScope_(actor, requestedDepartmentId, requestedUserId) {
  var role = String(authField_(actor, 'Role', 'role', 'staff')).toLowerCase();
  var actorId = String(authField_(actor, 'UserID', 'userId', ''));
  var actorDept = String(authField_(actor, 'DepartmentID', 'departmentId', ''));

  if (role === 'admin') {
    var dept = String(requestedDepartmentId || '').trim() || actorDept;
    return {
      departmentId: dept, // may be 'ALL' or specific departmentId
      userId: String(requestedUserId || '').trim() || ''
    };
  }
  if (role === 'head') {
    return {
      departmentId: actorDept,
      userId: String(requestedUserId || '').trim() || ''
    };
  }
  // Staff sees ONLY self
  return {
    departmentId: actorDept,
    userId: actorId
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    hmacSha256Hex_: hmacSha256Hex_,
    sha256Hex_: sha256Hex_,
    timingSafeEqual_: timingSafeEqual_,
    validatePasswordStrength_: validatePasswordStrength_,
    hashPassword_: hashPassword_,
    verifyPassword_: verifyPassword_,
    signToken_: signToken_,
    verifyToken_: verifyToken_,
    validateSessionUser_: validateSessionUser_,
    resolveScopedDepartment_: resolveScopedDepartment_,
    assertQuotaConfiguredGate_: assertQuotaConfiguredGate_,
    assertCanEditBooking_: assertCanEditBooking_,
    filterAuditLogsForUser_: filterAuditLogsForUser_,
    resolveDashboardScope_: resolveDashboardScope_
  };
}
