/**
 * Wela (เวร + ลา = เวลา) — 07_Handlers_Core.gs
 * Implements the 20 Core RPC handlers:
 * system.status, system.bootstrapOrg, auth.requestOtp, auth.register, auth.loginPassword,
 * auth.loginOtp, auth.resetPassword, auth.me, profile.update, profile.uploadAvatar,
 * avatars.getBatch, calendar.getMonth, bookings.preview, bookings.create, bookings.update,
 * bookings.cancel, notifications.list, notifications.markRead, dashboard.getStats, audit.list.
 */

/* =========================================================================
 * Internal Shared Helpers for Core Handlers
 * ========================================================================= */

function validateAvatarDataUrl_(dataUrl) {
  if (dataUrl === null || typeof dataUrl === 'undefined' || dataUrl === '') {
    return '';
  }
  var str = String(dataUrl).trim();
  if (!/^data:image\/(webp|jpeg|jpg|png|gif);base64,[a-zA-Z0-9+/=]+$/i.test(str)) {
    throw createError_(
      'VALIDATION_ERROR',
      'รูปแบบรูปโปรไฟล์ไม่ถูกต้อง (รองรับเฉพาะไฟล์ภาพ WebP, JPEG หรือ PNG)'
    );
  }
  if (str.length > MAX_AVATAR_CHARS) {
    throw createError_(
      'VALIDATION_ERROR',
      'ขนาดรูปโปรไฟล์ใหญ่เกินกำหนด (ต้องไม่เกิน ' + MAX_AVATAR_CHARS + ' ตัวอักษร กรุณาย่อขนาดภาพเป็น 160x160 px)'
    );
  }
  return str;
}

function getAllAvatarsCached_(bypassCache) {
  var ck = cacheKey_('avatars_all', []);
  if (!bypassCache) {
    var cached = cacheGetChunked_(ck);
    if (cached) return cached;
  }
  var rows = readSheetRows_(SHEET_NAMES.AVATARS);
  cachePutChunked_(ck, rows, 300);
  return rows;
}

function getUserAvatarDataUrl_(userId) {
  var rows = getAllAvatarsCached_(false);
  var uid = String(userId || '');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].UserID) === uid) {
      return String(rows[i].DataURL || '');
    }
  }
  return '';
}

function upsertUserAvatarLocked_(userRow, dataUrl, now) {
  var existingAvatars = readSheetRows_(SHEET_NAMES.AVATARS);
  var uid = String(userRow.UserID);
  var found = null;
  for (var i = 0; i < existingAvatars.length; i++) {
    if (String(existingAvatars[i].UserID) === uid) {
      found = existingAvatars[i];
      break;
    }
  }

  var nextVersion = toInt_(userRow.AvatarVersion, 0) + 1;
  var hasAvatar = Boolean(dataUrl);
  var avatarPayload = {
    UserID: uid,
    DataURL: dataUrl || '',
    Version: nextVersion,
    UpdatedAt: now
  };

  if (found) {
    updateSheetRow_(SHEET_NAMES.AVATARS, found._rowIndex, avatarPayload);
  } else if (hasAvatar) {
    appendSheetRow_(SHEET_NAMES.AVATARS, avatarPayload);
  }

  userRow.HasAvatar = hasAvatar;
  userRow.AvatarVersion = nextVersion;
  userRow.UpdatedAt = now;
  updateSheetRow_(SHEET_NAMES.USERS, userRow._rowIndex, userRow);
  cacheRemoveChunked_(cacheKey_('avatars_all', []));
  return nextVersion;
}

function countUnreadNotifications_(userId) {
  var rows = readSheetRows_(SHEET_NAMES.NOTIFICATIONS);
  var uid = String(userId || '');
  var count = 0;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].UserID) === uid && !toBool_(rows[i].IsRead)) {
      count++;
    }
  }
  return count;
}

function buildSessionContext_(userRow, token) {
  var settings = getSettingsMap_(false);
  var depts = getAllDepartmentsCached_(false);
  var cats = getAllCategoriesCached_(false);

  var visibleDepts = [];
  for (var i = 0; i < depts.length; i++) {
    if (toBool_(depts[i].IsActive) || String(userRow.Role) === 'admin') {
      visibleDepts.push(deptRowToDto_(depts[i]));
    }
  }

  var catDtos = [];
  for (var j = 0; j < cats.length; j++) {
    catDtos.push(categoryRowToDto_(cats[j]));
  }
  var deptCatDtos = resolveCategoriesForDepartment_(cats, userRow.DepartmentID).map(categoryRowToDto_);

  return {
    token: token,
    user: userRowToDto_(userRow),
    orgName: settings.org_name || '',
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    minCalendarDate: settings.min_calendar_date || MIN_CALENDAR_DATE,
    departments: visibleDepts,
    activeDepartmentId: String(userRow.DepartmentID || ''),
    categories: catDtos,
    departmentCategories: deptCatDtos,
    unreadNotifications: countUnreadNotifications_(userRow.UserID),
    avatarDataUrl: toBool_(userRow.HasAvatar) ? getUserAvatarDataUrl_(userRow.UserID) : ''
  };
}

function indexCategoriesById_(catRows) {
  var map = {};
  for (var i = 0; i < catRows.length; i++) {
    map[String(catRows[i].CategoryID)] = catRows[i];
  }
  return map;
}

function resolveBookingCategoryForDept_(cats, categoryId, targetDeptId, allowResetFallback) {
  var catsById = indexCategoriesById_(cats);
  var reqId = String(categoryId || '').trim();
  var cat = catsById[reqId];
  if (!cat && allowResetFallback && reqId.indexOf('__') !== -1) {
    cat = catsById[reqId.split('__')[0]];
  }
  if (!cat || !toBool_(cat.IsActive)) {
    throw createError_('NOT_FOUND', 'ไม่พบประเภทเวรหรือการลาที่เลือก หรือรายการถูกปิดใช้งาน');
  }
  var catDept = String(cat.DepartmentID || '').trim();
  var deptId = String(targetDeptId || '').trim();
  if (catDept && catDept !== 'ALL' && catDept !== deptId) {
    throw createError_('FORBIDDEN', 'ประเภทเวรหรือการลาที่เลือกไม่สามารถใช้กับกลุ่มงานนี้ได้');
  }
  if ((!catDept || catDept === 'ALL') && deptId) {
    var baseCatId = String(cat.CategoryID);
    for (var i = 0; i < cats.length; i++) {
      var ov = cats[i];
      if (String(ov.DepartmentID || '').trim() === deptId && String(ov.BaseCategoryID || '').trim() === baseCatId) {
        if (!toBool_(ov.IsActive)) {
          throw createError_('NOT_FOUND', 'ประเภทเวรหรือการลานี้ถูกปิดใช้งานสำหรับกลุ่มงานนี้แล้ว');
        }
        break;
      }
    }
  }
  return cat;
}

function indexUsersById_(userRows) {
  var map = {};
  for (var i = 0; i < userRows.length; i++) {
    map[String(userRows[i].UserID)] = userRows[i];
  }
  return map;
}

function findDepartmentById_(deptRows, deptId) {
  var id = String(deptId || '');
  for (var i = 0; i < deptRows.length; i++) {
    if (String(deptRows[i].DepartmentID) === id) return deptRows[i];
  }
  return null;
}

function recordPromotionsLocked_(promotedBookings, usersById, catsById, actorName) {
  var notifItems = [];
  var deferredJobs = [];
  for (var i = 0; i < promotedBookings.length; i++) {
    var b = promotedBookings[i];
    var owner = usersById[String(b.UserID)];
    var bCatId = String(b.CategoryID);
    var cat = catsById[bCatId] || (bCatId.indexOf('__') !== -1 ? catsById[bCatId.split('__')[0]] : null);
    var catName = cat ? String(cat.Name) : bCatId;
    var thaiDate = formatThaiDateLabel_(b.Date);

    notifItems.push({
      userId: String(b.UserID),
      kind: 'standby_promoted',
      title: 'คิวสำรองได้รับสิทธิ์คิวหลักแล้ว',
      message: 'รายการ "' + catName + '" วันที่ ' + thaiDate + ' ได้เลื่อนขึ้นเป็นคิวหลัก (#' + (b.QueuePosition || 1) + ') เรียบร้อยแล้ว',
      refDate: String(b.Date)
    });

    appendAuditLog_({
      actorUserId: 'system',
      actorName: actorName || 'ระบบจัดคิวอัตโนมัติ',
      targetUserId: String(b.UserID),
      targetName: owner ? String(owner.Nickname || owner.FullName) : String(b.UserID),
      departmentId: String(b.DepartmentID),
      actionType: 'auto_promote',
      summary: 'เลื่อนคิวสำรองเป็นคิวหลัก (#' + (b.QueuePosition || 1) + ') รายการ ' + catName + ' วันที่ ' + thaiDate,
      meta: { bookingId: b.BookingID, date: b.Date, scopeKey: b.QuotaScopeKey, queuePosition: b.QueuePosition }
    });

    if (owner) {
      deferredJobs.push({
        type: 'standby_promoted',
        user: owner,
        booking: b,
        categoryName: catName
      });
    }
  }
  if (notifItems.length > 0) {
    createInAppNotificationsBatch_(notifItems);
  }
  return deferredJobs;
}

/* =========================================================================
 * 1. system.status
 * ========================================================================= */

function handleSystemStatus_(payload) {
  var settings = getSettingsMap_(false);
  var depts = getAllDepartmentsCached_(false);
  var users = getAllUsersCached_(false);
  var activeDepts = [];
  for (var i = 0; i < depts.length; i++) {
    if (toBool_(depts[i].IsActive)) {
      activeDepts.push(deptRowToDto_(depts[i]));
    }
  }
  var bootstrapped = toBool_(settings.org_bootstrapped) && users.length > 0;
  return {
    connected: true,
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    minCalendarDate: settings.min_calendar_date || MIN_CALENDAR_DATE,
    orgBootstrapped: bootstrapped,
    orgName: settings.org_name || '',
    departments: activeDepts,
    hasUsers: users.length > 0
  };
}

/* =========================================================================
 * 2. system.bootstrapOrg
 * ========================================================================= */

function handleSystemBootstrapOrg_(payload) {
  var p = payload || {};
  var setupCode = String(pickPayload_(p, 'setupCode', 'setup_code', '')).trim().toUpperCase();
  var orgName = String(pickPayload_(p, 'orgName', 'org_name', '')).trim();
  var deptsInput = Array.isArray(p.departments) ? p.departments : [];
  var adminIn = p.admin || {};

  if (!setupCode) {
    throw createError_('VALIDATION_ERROR', 'กรุณากรอกรหัสตั้งต้น (BOOTSTRAP_SETUP_CODE)');
  }
  if (!orgName || orgName.length < 2) {
    throw createError_('VALIDATION_ERROR', 'กรุณากรอกชื่อโรงพยาบาลหรือหน่วยงาน');
  }
  if (deptsInput.length === 0) {
    throw createError_('VALIDATION_ERROR', 'กรุณากำหนดกลุ่มงานเริ่มต้นอย่างน้อย 1 กลุ่มงาน');
  }

  var username = String(pickPayload_(adminIn, 'username', 'username', '')).trim();
  var password = String(pickPayload_(adminIn, 'password', 'password', ''));
  var fullName = String(pickPayload_(adminIn, 'fullName', 'full_name', '')).trim();
  var nickname = String(pickPayload_(adminIn, 'nickname', 'nickname', '')).trim();
  var email = normalizeEmail_(pickPayload_(adminIn, 'email', 'email', ''));
  var position = String(pickPayload_(adminIn, 'position', 'position', '')).trim();
  var deptIndex = toInt_(pickPayload_(adminIn, 'departmentIndex', 'department_index', 0), 0);

  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
    throw createError_('VALIDATION_ERROR', 'ชื่อผู้ใช้ต้องมี 3-32 ตัวอักษร (a-z, 0-9, ., _, -)');
  }
  var pwdCheck = validatePasswordStrength_(password);
  if (!pwdCheck.ok) throw createError_(pwdCheck.code, pwdCheck.message);
  if (!fullName || !nickname) {
    throw createError_('VALIDATION_ERROR', 'กรุณากรอกชื่อ-สกุล และชื่อเล่นของผู้ดูแลระบบ');
  }
  if (!isValidEmail_(email)) {
    throw createError_('VALIDATION_ERROR', 'รูปแบบอีเมลผู้ดูแลระบบไม่ถูกต้อง');
  }

  var expectedCode = String(getScriptProp_(PROP_KEYS.BOOTSTRAP_SETUP_CODE, '')).trim().toUpperCase();
  if (!expectedCode || !timingSafeEqual_(setupCode, expectedCode)) {
    throw createError_('UNAUTHORIZED', 'รหัสตั้งต้น (BOOTSTRAP_SETUP_CODE) ไม่ถูกต้อง กรุณาตรวจสอบจาก Execution Log ของ Apps Script');
  }

  var result = withScriptLock_(function() {
    var settings = getSettingsMap_(true);
    var existingUsers = readSheetRows_(SHEET_NAMES.USERS);
    if (toBool_(settings.org_bootstrapped) || existingUsers.length > 0) {
      throw createError_('FORBIDDEN', 'องค์กรนี้ได้ตั้งค่าเริ่มต้นเรียบร้อยแล้ว');
    }

    if (!getScriptProp_(PROP_KEYS.TOKEN_SECRET, '')) {
      setScriptProp_(PROP_KEYS.TOKEN_SECRET, randomHex_(32));
    }
    if (!getScriptProp_(PROP_KEYS.PASSWORD_PEPPER, '')) {
      setScriptProp_(PROP_KEYS.PASSWORD_PEPPER, randomHex_(32));
    }

    var now = nowIso_();
    var deptRows = [];
    for (var i = 0; i < deptsInput.length; i++) {
      var dName = String(deptsInput[i].name || '').trim();
      if (!dName) continue;
      var dCode = String(deptsInput[i].code || ('DEPT' + (i + 1))).trim().toUpperCase();
      deptRows.push({
        DepartmentID: generateId_('dept'),
        Name: dName,
        Code: dCode,
        IsActive: true,
        QuotaConfigured: false,
        SortOrder: (i + 1) * 10,
        CreatedAt: now
      });
    }
    if (deptRows.length === 0) {
      throw createError_('VALIDATION_ERROR', 'กรุณากรอกชื่อกลุ่มงานอย่างน้อย 1 กลุ่มงาน');
    }
    appendSheetRows_(SHEET_NAMES.DEPARTMENTS, deptRows);

    var safeDeptIdx = deptIndex >= 0 && deptIndex < deptRows.length ? deptIndex : 0;
    var adminDeptId = deptRows[safeDeptIdx].DepartmentID;
    var salt = randomHex_(16);
    var pwdHash = hashPassword_(password, salt);

    var adminRow = {
      UserID: generateId_('usr'),
      Username: username.toLowerCase(),
      PasswordHash: pwdHash,
      PasswordSalt: salt,
      FullName: fullName,
      Nickname: nickname,
      Email: email,
      DepartmentID: adminDeptId,
      Position: position || 'ผู้ดูแลระบบ',
      Role: 'admin',
      Status: 'active',
      CountsInHeadcount: toBool_(typeof adminIn.countsInHeadcount === 'undefined' ? true : adminIn.countsInHeadcount),
      HasAvatar: false,
      AvatarVersion: 0,
      TokenVersion: 1,
      CreatedAt: now,
      UpdatedAt: now,
      ApprovedBy: 'bootstrap'
    };
    appendSheetRow_(SHEET_NAMES.USERS, adminRow);

    setSettingValue_('org_name', orgName, nickname);
    setSettingValue_('org_bootstrapped', 'true', nickname);

    // Permanently delete setup code after first admin creation!
    deleteScriptProp_(PROP_KEYS.BOOTSTRAP_SETUP_CODE);

    appendAuditLog_({
      actorUserId: adminRow.UserID,
      actorName: adminRow.Nickname,
      targetUserId: adminRow.UserID,
      targetName: adminRow.Nickname,
      departmentId: adminDeptId,
      actionType: 'org_setup',
      summary: 'ตั้งค่าองค์กร "' + orgName + '" และสร้างบัญชีผู้ดูแลระบบคนแรก (' + deptRows.length + ' กลุ่มงาน)',
      meta: { orgName: orgName, departmentCount: deptRows.length }
    });

    invalidateCoreCaches_();
    bumpCalEpoch_();
    return adminRow;
  }, 15000);

  var token = signToken_(result);
  return buildSessionContext_(result, token);
}

/* =========================================================================
 * 3. auth.requestOtp
 * ========================================================================= */

function handleAuthRequestOtp_(payload) {
  var p = payload || {};
  var email = normalizeEmail_(p.email);
  var purpose = String(p.purpose || 'login').trim().toLowerCase();

  if (!isValidEmail_(email)) {
    throw createError_('VALIDATION_ERROR', 'กรุณากรอกที่อยู่อีเมลที่ถูกต้อง');
  }
  if (purpose !== 'register' && purpose !== 'login' && purpose !== 'reset_password') {
    throw createError_('VALIDATION_ERROR', 'วัตถุประสงค์ OTP ไม่ถูกต้อง');
  }

  var users = getAllUsersCached_(false);
  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (normalizeEmail_(users[i].Email) === email) {
      found = users[i];
      break;
    }
  }

  if (purpose === 'register') {
    if (found) {
      throw createError_('VALIDATION_ERROR', 'อีเมลนี้ถูกใช้งานในระบบแล้ว กรุณาเข้าสู่ระบบหรือรีเซ็ตรหัสผ่าน');
    }
  } else {
    if (!found) {
      throw createError_('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้ที่ลงทะเบียนด้วยอีเมลนี้');
    }
    var status = String(found.Status || '').toLowerCase();
    if (purpose === 'login' && status === 'pending') {
      throw createError_('FORBIDDEN', 'บัญชีของคุณอยู่ระหว่างรอผู้ดูแลระบบอนุมัติ');
    }
    if (status === 'suspended') {
      throw createError_('FORBIDDEN', 'บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
    }
  }

  if (getEmailQuotaRemaining_() < 1) {
    throw createError_('RATE_LIMITED', 'โควต้าการส่งอีเมลรายวันของระบบเต็มแล้ว กรุณาเข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่าน หรือลองใหม่วันพรุ่งนี้');
  }

  var code = issueEmailOtp_(email, purpose);
  var settings = getSettingsMap_(false);
  var mailRes = sendOtpEmail_(email, code, purpose, settings.org_name || '');
  if (!mailRes.ok) {
    throw createError_('EMAIL_SEND_FAILED', mailRes.error || 'ไม่สามารถส่งอีเมล OTP ได้ในขณะนี้');
  }

  return {
    sent: true,
    purpose: purpose,
    cooldownSeconds: AUTH_OTP_COOLDOWN_SEC,
    ttlSeconds: AUTH_OTP_TTL_SEC,
    emailQuotaRemaining: mailRes.remainingQuota
  };
}

/* =========================================================================
 * 4. auth.register
 * ========================================================================= */

function handleAuthRegister_(payload) {
  var p = payload || {};
  var username = String(pickPayload_(p, 'username', 'username', '')).trim();
  var password = String(pickPayload_(p, 'password', 'password', ''));
  var fullName = String(pickPayload_(p, 'fullName', 'full_name', '')).trim();
  var nickname = String(pickPayload_(p, 'nickname', 'nickname', '')).trim();
  var email = normalizeEmail_(pickPayload_(p, 'email', 'email', ''));
  var otp = String(pickPayload_(p, 'otp', 'otp', '')).trim();
  var departmentId = String(pickPayload_(p, 'departmentId', 'department_id', '')).trim();
  var position = String(pickPayload_(p, 'position', 'position', '')).trim();
  var avatarDataUrl = validateAvatarDataUrl_(pickPayload_(p, 'avatarDataUrl', 'avatar_data', ''));

  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
    throw createError_('VALIDATION_ERROR', 'ชื่อผู้ใช้ต้องมี 3-32 ตัวอักษร (ภาษาอังกฤษ ตัวเลข . _ - เท่านั้น)');
  }
  var pwdCheck = validatePasswordStrength_(password);
  if (!pwdCheck.ok) throw createError_(pwdCheck.code, pwdCheck.message);
  if (!fullName || !nickname) {
    throw createError_('VALIDATION_ERROR', 'กรุณากรอกชื่อ-สกุล และชื่อเล่น');
  }
  if (!isValidEmail_(email)) {
    throw createError_('VALIDATION_ERROR', 'รูปแบบอีเมลไม่ถูกต้อง');
  }
  if (!departmentId) {
    throw createError_('VALIDATION_ERROR', 'กรุณาเลือกกลุ่มงานที่สังกัด');
  }

  // Verify & consume single-use Email OTP before touching sheet lock
  verifyAndConsumeEmailOtp_(email, 'register', otp);

  var orgName = getSettingsMap_(false).org_name || '';
  var deferredJobs = [];

  var createdUser = withScriptLock_(function() {
    var depts = readSheetRows_(SHEET_NAMES.DEPARTMENTS);
    var dept = findDepartmentById_(depts, departmentId);
    if (!dept || !toBool_(dept.IsActive)) {
      throw createError_('VALIDATION_ERROR', 'ไม่พบกลุ่มงานที่เลือก หรือกลุ่มงานถูกปิดใช้งาน');
    }

    var users = readSheetRows_(SHEET_NAMES.USERS);
    var lowerUser = username.toLowerCase();
    var activeAdmins = [];
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].Username || '').toLowerCase() === lowerUser) {
        throw createError_('VALIDATION_ERROR', 'ชื่อผู้ใช้นี้มีผู้ใช้งานแล้ว กรุณาเปลี่ยนชื่อผู้ใช้ใหม่');
      }
      if (normalizeEmail_(users[i].Email) === email) {
        throw createError_('VALIDATION_ERROR', 'อีเมลนี้ถูกใช้งานในระบบแล้ว');
      }
      if (String(users[i].Role) === 'admin' && String(users[i].Status) === 'active') {
        activeAdmins.push(users[i]);
      }
    }

    var now = nowIso_();
    var salt = randomHex_(16);
    var pwdHash = hashPassword_(password, salt);
    var userRow = {
      UserID: generateId_('usr'),
      Username: lowerUser,
      PasswordHash: pwdHash,
      PasswordSalt: salt,
      FullName: fullName,
      Nickname: nickname,
      Email: email,
      DepartmentID: departmentId,
      Position: position,
      Role: 'staff',
      Status: 'pending',
      CountsInHeadcount: true,
      HasAvatar: Boolean(avatarDataUrl),
      AvatarVersion: avatarDataUrl ? 1 : 0,
      TokenVersion: 1,
      CreatedAt: now,
      UpdatedAt: now,
      ApprovedBy: ''
    };
    appendSheetRow_(SHEET_NAMES.USERS, userRow);

    if (avatarDataUrl) {
      appendSheetRow_(SHEET_NAMES.AVATARS, {
        UserID: userRow.UserID,
        DataURL: avatarDataUrl,
        Version: 1,
        UpdatedAt: now
      });
      cacheRemoveChunked_(cacheKey_('avatars_all', []));
    }

    // Notify all active admins in-app
    var notifItems = [];
    for (var a = 0; a < activeAdmins.length; a++) {
      notifItems.push({
        userId: String(activeAdmins[a].UserID),
        kind: 'new_registration',
        title: 'มีผู้สมัครสมาชิกใหม่รออนุมัติ',
        message: fullName + ' (' + nickname + ') สมัครเข้ากลุ่มงาน ' + dept.Name + ' รอการอนุมัติบัญชี',
        refDate: ''
      });
    }
    if (notifItems.length > 0) {
      createInAppNotificationsBatch_(notifItems);
    }

    appendAuditLog_({
      actorUserId: userRow.UserID,
      actorName: nickname,
      targetUserId: userRow.UserID,
      targetName: nickname,
      departmentId: departmentId,
      actionType: 'user_register',
      summary: 'สมัครสมาชิกใหม่ (' + fullName + ') สถานะรออนุมัติ',
      meta: { username: lowerUser, departmentId: departmentId }
    });

    invalidateUserCache_(userRow.UserID);

    deferredJobs.push({
      type: 'new_registration',
      admins: activeAdmins,
      newUser: userRow,
      deptName: String(dept.Name)
    });

    return userRow;
  }, 15000);

  // Dispatch emails/Telegram OUTSIDE ScriptLock
  dispatchDeferredNotificationJobs_(deferredJobs, orgName);

  return {
    registered: true,
    status: 'pending',
    user: userRowToDto_(createdUser),
    message: 'สมัครสมาชิกสำเร็จ กรุณารอผู้ดูแลระบบอนุมัติบัญชีก่อนเข้าสู่ระบบ'
  };
}

/* =========================================================================
 * 5. auth.loginPassword
 * ========================================================================= */

function handleAuthLoginPassword_(payload) {
  var p = payload || {};
  var rawId = String(pickPayload_(p, 'username', 'email', '')).trim().toLowerCase();
  var password = String(p.password || '');

  if (!rawId || !password) {
    throw createError_('VALIDATION_ERROR', 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
  }

  checkLoginLockout_(rawId);

  var users = getAllUsersCached_(false);
  var found = null;
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (String(u.Username || '').toLowerCase() === rawId || normalizeEmail_(u.Email) === rawId) {
      found = u;
      break;
    }
  }

  if (!found || !verifyPassword_(password, found.PasswordSalt, found.PasswordHash)) {
    recordLoginFailure_(rawId);
    throw createError_('UNAUTHORIZED', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  }

  var status = String(found.Status || '').toLowerCase();
  if (status === 'pending') {
    throw createError_('FORBIDDEN', 'บัญชีของคุณอยู่ระหว่างรอผู้ดูแลระบบอนุมัติ');
  }
  if (status !== 'active') {
    throw createError_('FORBIDDEN', 'บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
  }

  clearLoginFailures_(rawId);
  var token = signToken_(found);
  return buildSessionContext_(found, token);
}

/* =========================================================================
 * 6. auth.loginOtp
 * ========================================================================= */

function handleAuthLoginOtp_(payload) {
  var p = payload || {};
  var email = normalizeEmail_(p.email);
  var otp = String(p.otp || '').trim();

  if (!isValidEmail_(email) || !otp) {
    throw createError_('VALIDATION_ERROR', 'กรุณากรอกอีเมลและรหัส OTP 6 หลัก');
  }

  checkLoginLockout_(email);

  var users = getAllUsersCached_(false);
  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (normalizeEmail_(users[i].Email) === email) {
      found = users[i];
      break;
    }
  }

  if (!found) {
    recordLoginFailure_(email);
    throw createError_('UNAUTHORIZED', 'ไม่พบบัญชีผู้ใช้งานสำหรับอีเมลนี้');
  }

  var status = String(found.Status || '').toLowerCase();
  if (status === 'pending') {
    throw createError_('FORBIDDEN', 'บัญชีของคุณอยู่ระหว่างรอผู้ดูแลระบบอนุมัติ');
  }
  if (status !== 'active') {
    throw createError_('FORBIDDEN', 'บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
  }

  verifyAndConsumeEmailOtp_(email, 'login', otp);
  clearLoginFailures_(email);

  var token = signToken_(found);
  return buildSessionContext_(found, token);
}

/* =========================================================================
 * 7. auth.resetPassword
 * ========================================================================= */

function handleAuthResetPassword_(payload) {
  var p = payload || {};
  var email = normalizeEmail_(p.email);
  var otp = String(p.otp || '').trim();
  var newPassword = String(pickPayload_(p, 'newPassword', 'new_password', ''));

  if (!isValidEmail_(email)) {
    throw createError_('VALIDATION_ERROR', 'รูปแบบอีเมลไม่ถูกต้อง');
  }
  var pwdCheck = validatePasswordStrength_(newPassword);
  if (!pwdCheck.ok) throw createError_(pwdCheck.code, pwdCheck.message);

  verifyAndConsumeEmailOtp_(email, 'reset_password', otp);

  withScriptLock_(function() {
    var users = readSheetRows_(SHEET_NAMES.USERS);
    var target = null;
    for (var i = 0; i < users.length; i++) {
      if (normalizeEmail_(users[i].Email) === email) {
        target = users[i];
        break;
      }
    }
    if (!target) {
      throw createError_('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้งานสำหรับอีเมลนี้');
    }

    var newSalt = randomHex_(16);
    target.PasswordSalt = newSalt;
    target.PasswordHash = hashPassword_(newPassword, newSalt);
    target.TokenVersion = toInt_(target.TokenVersion, 1) + 1;
    target.UpdatedAt = nowIso_();
    updateSheetRow_(SHEET_NAMES.USERS, target._rowIndex, target);

    appendAuditLog_({
      actorUserId: target.UserID,
      actorName: target.Nickname || target.FullName,
      targetUserId: target.UserID,
      targetName: target.Nickname || target.FullName,
      departmentId: target.DepartmentID,
      actionType: 'password_reset',
      summary: 'รีเซ็ตรหัสผ่านด้วยตนเองผ่าน Email OTP (ยกเลิกเซสชันเก่าทุกอุปกรณ์)',
      meta: { via: 'email_otp' }
    });

    invalidateUserCache_(target.UserID);
  }, 15000);

  return {
    reset: true,
    message: 'ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่'
  };
}

/* =========================================================================
 * 8. auth.me
 * ========================================================================= */

function handleAuthMe_(token, payload) {
  var actor = requireAuth_(token);
  return buildSessionContext_(actor, token);
}

/* =========================================================================
 * 9. profile.update
 * ========================================================================= */

function handleProfileUpdate_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};

  var fullName = pickPayload_(p, 'fullName', 'full_name', undefined);
  var nickname = pickPayload_(p, 'nickname', 'nickname', undefined);
  var position = pickPayload_(p, 'position', 'position', undefined);
  var currentPassword = pickPayload_(p, 'currentPassword', 'current_password', '');
  var newPassword = pickPayload_(p, 'newPassword', 'new_password', '');
  var hasInlineAvatar = typeof p.avatarDataUrl !== 'undefined' || typeof p.avatar_data !== 'undefined' || typeof p.dataUrl !== 'undefined';
  var inlineAvatar = hasInlineAvatar
    ? validateAvatarDataUrl_(typeof p.dataUrl !== 'undefined' ? p.dataUrl : pickPayload_(p, 'avatarDataUrl', 'avatar_data', ''))
    : undefined;

  var changingPassword = Boolean(newPassword);
  if (changingPassword) {
    if (!currentPassword) {
      throw createError_('VALIDATION_ERROR', 'กรุณากรอกรหัสผ่านปัจจุบันเพื่อยืนยันการเปลี่ยนรหัสผ่าน');
    }
    var pwdCheck = validatePasswordStrength_(newPassword);
    if (!pwdCheck.ok) throw createError_(pwdCheck.code, pwdCheck.message);
  }

  var updatedUser = withScriptLock_(function() {
    var users = readSheetRows_(SHEET_NAMES.USERS);
    var userRow = null;
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].UserID) === String(actor.UserID)) {
        userRow = users[i];
        break;
      }
    }
    if (!userRow) throw createError_('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้งาน');

    var now = nowIso_();
    if (typeof fullName === 'string' && fullName.trim()) {
      userRow.FullName = fullName.trim();
    }
    if (typeof nickname === 'string' && nickname.trim()) {
      userRow.Nickname = nickname.trim();
    }
    if (typeof position === 'string') {
      userRow.Position = position.trim();
    }

    if (changingPassword) {
      if (!verifyPassword_(currentPassword, userRow.PasswordSalt, userRow.PasswordHash)) {
        throw createError_('UNAUTHORIZED', 'รหัสผ่านปัจจุบันไม่ถูกต้อง');
      }
      var newSalt = randomHex_(16);
      userRow.PasswordSalt = newSalt;
      userRow.PasswordHash = hashPassword_(newPassword, newSalt);
      userRow.TokenVersion = toInt_(userRow.TokenVersion, 1) + 1;
    }

    userRow.UpdatedAt = now;
    if (hasInlineAvatar) {
      upsertUserAvatarLocked_(userRow, inlineAvatar, now);
    } else {
      updateSheetRow_(SHEET_NAMES.USERS, userRow._rowIndex, userRow);
    }

    appendAuditLog_({
      actorUserId: userRow.UserID,
      actorName: userRow.Nickname || userRow.FullName,
      targetUserId: userRow.UserID,
      targetName: userRow.Nickname || userRow.FullName,
      departmentId: userRow.DepartmentID,
      actionType: changingPassword ? 'password_reset' : 'profile_update',
      summary: changingPassword ? 'อัปเดตโปรไฟล์และเปลี่ยนรหัสผ่านด้วยตนเอง' : 'อัปเดตข้อมูลโปรไฟล์ส่วนตัว',
      meta: { passwordChanged: changingPassword, avatarUpdated: hasInlineAvatar }
    });

    invalidateUserCache_(userRow.UserID);
    bumpCalEpoch_();
    return userRow;
  }, 15000);

  var freshToken = changingPassword ? signToken_(updatedUser) : token;
  return {
    user: userRowToDto_(updatedUser),
    token: freshToken,
    passwordChanged: changingPassword,
    avatarDataUrl: toBool_(updatedUser.HasAvatar) ? getUserAvatarDataUrl_(updatedUser.UserID) : ''
  };
}

/* =========================================================================
 * 10. profile.uploadAvatar
 * ========================================================================= */

function handleProfileUploadAvatar_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};
  var rawDataUrl = typeof p.dataUrl !== 'undefined'
    ? p.dataUrl
    : pickPayload_(p, 'avatarDataUrl', 'avatar_data', '');
  var cleanDataUrl = validateAvatarDataUrl_(rawDataUrl);

  var out = withScriptLock_(function() {
    var users = readSheetRows_(SHEET_NAMES.USERS);
    var userRow = null;
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].UserID) === String(actor.UserID)) {
        userRow = users[i];
        break;
      }
    }
    if (!userRow) throw createError_('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้งาน');

    var now = nowIso_();
    var newVersion = upsertUserAvatarLocked_(userRow, cleanDataUrl, now);
    invalidateUserCache_(userRow.UserID);
    bumpCalEpoch_();
    return {
      userId: String(userRow.UserID),
      hasAvatar: Boolean(cleanDataUrl),
      avatarVersion: newVersion,
      dataUrl: cleanDataUrl
    };
  }, 15000);

  return out;
}

/* =========================================================================
 * 11. avatars.getBatch
 * ========================================================================= */

function handleAvatarsGetBatch_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};
  var reqIds = Array.isArray(p.userIds) ? p.userIds : [];
  var clientVersions = p.versions && typeof p.versions === 'object' ? p.versions : {};

  var users = getAllUsersCached_(false);
  var allowedSet = {};
  var isAdmin = String(actor.Role) === 'admin';
  var ownDept = String(actor.DepartmentID);

  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (isAdmin || String(u.DepartmentID) === ownDept) {
      allowedSet[String(u.UserID)] = true;
    }
  }

  var wantedSet = null;
  if (reqIds.length > 0) {
    wantedSet = {};
    for (var j = 0; j < reqIds.length; j++) {
      var id = String(reqIds[j] || '');
      if (allowedSet[id]) wantedSet[id] = true;
    }
  } else {
    wantedSet = allowedSet;
  }

  var avatarRows = getAllAvatarsCached_(false);
  var avatars = {};
  for (var k = 0; k < avatarRows.length; k++) {
    var row = avatarRows[k];
    var uid = String(row.UserID || '');
    if (!wantedSet[uid]) continue;
    var ver = toInt_(row.Version, 0);
    if (typeof clientVersions[uid] !== 'undefined' && toInt_(clientVersions[uid], -1) === ver) {
      continue; // Client already has latest version
    }
    avatars[uid] = {
      dataUrl: String(row.DataURL || ''),
      version: ver
    };
  }

  return { avatars: avatars };
}

/* =========================================================================
 * 12. calendar.getMonth
 * ========================================================================= */

function handleCalendarGetMonth_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};

  var year = toInt_(p.year, 2027);
  var month = toInt_(p.month, 1);
  if (year < 2027 || month < 1 || month > 12) {
    throw createError_(
      'VALIDATION_ERROR',
      'ปฏิทินรองรับตั้งแต่เดือนมกราคม พ.ศ. 2570 (2027-01) เป็นต้นไปเท่านั้น'
    );
  }

  var deptId = resolveScopedDepartment_(actor, pickPayload_(p, 'departmentId', 'department_id', ''));
  var forceRefresh = toBool_(p.forceRefresh);
  var epoch = getCalEpoch_();
  var monthKey = year + '-' + pad2_(month);
  var ck = cacheKey_('cal', [epoch, deptId, year, pad2_(month)]);

  if (!forceRefresh) {
    var cached = cacheGetChunked_(ck);
    if (cached) return cached;
  }

  var depts = getAllDepartmentsCached_(false);
  var dept = findDepartmentById_(depts, deptId);
  if (!dept) {
    throw createError_('NOT_FOUND', 'ไม่พบข้อมูลกลุ่มงานที่ต้องการดูปฏิทิน');
  }

  var cats = getAllCategoriesCached_(false);
  var users = getAllUsersCached_(false);
  var deptMembersRaw = [];
  var deptMembersDto = [];
  for (var u = 0; u < users.length; u++) {
    if (String(users[u].DepartmentID) === deptId && String(users[u].Status) === 'active') {
      deptMembersRaw.push(users[u]);
      deptMembersDto.push(userRowToDto_(users[u]));
    }
  }
  deptMembersDto.sort(function(a, b) {
    return a.nickname.localeCompare(b.nickname, 'th');
  });

  var allQuotas = readSheetRows_(SHEET_NAMES.QUOTAS);
  var deptQuotasRaw = [];
  var deptQuotasDto = [];
  for (var q = 0; q < allQuotas.length; q++) {
    if (String(allQuotas[q].DepartmentID) === deptId) {
      deptQuotasRaw.push(allQuotas[q]);
      deptQuotasDto.push(quotaRowToDto_(allQuotas[q]));
    }
  }

  var allHolidays = readSheetRows_(SHEET_NAMES.HOLIDAYS);
  var monthHolidaysRaw = [];
  var monthHolidaysDto = [];
  for (var h = 0; h < allHolidays.length; h++) {
    if (!toBool_(allHolidays[h].IsActive)) continue;
    var hDate = String(allHolidays[h].Date || '');
    if (hDate.indexOf(monthKey) === 0) {
      monthHolidaysRaw.push(allHolidays[h]);
      monthHolidaysDto.push(holidayRowToDto_(allHolidays[h]));
    }
  }

  var allBookings = readSheetRows_(SHEET_NAMES.BOOKINGS);
  var monthBookingsRaw = [];
  var monthBookingsDto = [];
  for (var b = 0; b < allBookings.length; b++) {
    var bk = allBookings[b];
    if (String(bk.QueueStatus).toLowerCase() === 'cancelled') continue;
    if (String(bk.DepartmentID) !== deptId) continue;
    if (String(bk.Date || '').indexOf(monthKey) === 0) {
      monthBookingsRaw.push(bk);
      monthBookingsDto.push(bookingRowToDto_(bk));
    }
  }

  // Sort bookings deterministically by Date, GroupType, QueueStatus (confirmed before standby), QueuePosition
  monthBookingsDto.sort(function(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.queueStatus !== b.queueStatus) return a.queueStatus === 'confirmed' ? -1 : 1;
    if (a.queuePosition !== b.queuePosition) return a.queuePosition - b.queuePosition;
    return a.queueTimestamp < b.queueTimestamp ? -1 : (a.queueTimestamp > b.queueTimestamp ? 1 : 0);
  });

  // Compute daily summary (headcount, holidays, effective quotas) for every day in the month
  var daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  var holidayMap = qeNormalizeHolidayMap_(monthHolidaysRaw);
  var deptCats = resolveCategoriesForDepartment_(cats, deptId);
  var activeShifts = [];
  for (var c = 0; c < deptCats.length; c++) {
    if (String(deptCats[c].GroupType) === 'shift' && toBool_(deptCats[c].IsActive)) {
      activeShifts.push(deptCats[c]);
    }
  }

  var dailySummary = {};
  var totalHeadcount = 0;
  for (var day = 1; day <= daysInMonth; day++) {
    var dIso = monthKey + '-' + pad2_(day);
    var dayInfo = inspectCalendarDay_(dIso, holidayMap);
    var hc = computeRemainingHeadcount_(deptMembersRaw, monthBookingsRaw, dIso);
    totalHeadcount = hc.totalHeadcount;

    var leaveQuota = resolveEffectiveLimit_(deptQuotasRaw, deptId, dIso, LEAVE_POOL_SCOPE);
    var shiftQuotas = {};
    for (var s = 0; s < activeShifts.length; s++) {
      var sScopeKey = effectiveCategoryScopeKey_(activeShifts[s]);
      if (sScopeKey) {
        shiftQuotas[sScopeKey] = resolveEffectiveLimit_(deptQuotasRaw, deptId, dIso, sScopeKey);
      }
    }

    var dayHolidays = [];
    var hItems = holidayMap[dIso] || [];
    for (var hi = 0; hi < hItems.length; hi++) {
      dayHolidays.push(holidayRowToDto_(hItems[hi]));
    }

    dailySummary[dIso] = {
      date: dIso,
      dayOfWeek: dayInfo.dayOfWeek,
      isWeekend: dayInfo.isWeekend,
      isPublicHoliday: dayInfo.isPublicHoliday,
      isNonWorking: dayInfo.isNonWorking,
      holidays: dayHolidays,
      totalHeadcount: hc.totalHeadcount,
      absentWeight: hc.absentWeight,
      remaining: hc.remaining,
      leaveQuota: leaveQuota,
      shiftQuotas: shiftQuotas
    };
  }

  var payloadOut = {
    year: year,
    month: month,
    department: deptRowToDto_(dept),
    quotaConfigured: toBool_(dept.QuotaConfigured),
    totalHeadcount: totalHeadcount,
    members: deptMembersDto,
    categories: deptCats.map(categoryRowToDto_),
    allCategories: cats.map(categoryRowToDto_),
    holidays: monthHolidaysDto,
    quotas: deptQuotasDto,
    bookings: monthBookingsDto,
    dailySummary: dailySummary,
    epoch: epoch
  };

  cachePutChunked_(ck, payloadOut, 300);
  return payloadOut;
}

/* =========================================================================
 * 13. bookings.preview
 * ========================================================================= */

function handleBookingsPreview_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};

  var targetUserId = String(pickPayload_(p, 'targetUserId', 'target_user_id', '') || actor.UserID).trim();
  var categoryId = String(pickPayload_(p, 'categoryId', 'category_id', '')).trim();
  var startDate = normalizeDateIso_(pickPayload_(p, 'startDate', 'start_date', ''));
  var endDate = normalizeDateIso_(pickPayload_(p, 'endDate', 'end_date', startDate));
  var period = String(p.period || 'full').trim().toLowerCase();
  var excludeBookingId = String(pickPayload_(p, 'excludeBookingId', 'exclude_booking_id', '')).trim();

  var targetUser = findUserByIdCached_(targetUserId, false);
  if (!targetUser || String(targetUser.Status) !== 'active') {
    throw createError_('NOT_FOUND', 'ไม่พบข้อมูลเจ้าหน้าที่ที่เลือก');
  }

  var cats = getAllCategoriesCached_(false);
  var cat = resolveBookingCategoryForDept_(cats, categoryId, targetUser.DepartmentID, false);

  var depts = getAllDepartmentsCached_(false);
  var dept = findDepartmentById_(depts, targetUser.DepartmentID);
  var gate = assertQuotaConfiguredGate_(dept, cat.GroupType);
  if (!gate.ok) throw createError_(gate.code, gate.message);

  var todayIso = todayBangkokIso_();
  var perm = assertCanEditBooking_(actor, targetUser, startDate, todayIso);
  if (!perm.ok) throw createError_(perm.code, perm.message);

  var existingBookings = readSheetRows_(SHEET_NAMES.BOOKINGS);
  var quotas = readSheetRows_(SHEET_NAMES.QUOTAS);
  var holidays = readSheetRows_(SHEET_NAMES.HOLIDAYS);

  var preview = previewBookings_({
    startDate: startDate,
    endDate: endDate || startDate,
    category: cat,
    period: period,
    userId: targetUser.UserID,
    deptId: targetUser.DepartmentID,
    existingBookings: existingBookings,
    quotas: quotas,
    holidays: holidays,
    excludeBookingId: excludeBookingId
  });

  if (!preview.ok) {
    throw createError_(preview.code || 'VALIDATION_ERROR', preview.error);
  }
  return preview;
}

/* =========================================================================
 * 14. bookings.create
 * ========================================================================= */

function handleBookingsCreate_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};

  var targetUserId = String(pickPayload_(p, 'targetUserId', 'target_user_id', '') || actor.UserID).trim();
  var categoryId = String(pickPayload_(p, 'categoryId', 'category_id', '')).trim();
  var startDate = normalizeDateIso_(pickPayload_(p, 'startDate', 'start_date', ''));
  var endDate = normalizeDateIso_(pickPayload_(p, 'endDate', 'end_date', startDate));
  var period = String(p.period || 'full').trim().toLowerCase();
  var note = String(p.note || '').trim().slice(0, 500);
  var confirmSoftWarnings = typeof p.confirmSoftWarnings === 'undefined' ? true : toBool_(p.confirmSoftWarnings);

  var todayIso = todayBangkokIso_();

  return withScriptLock_(function() {
    var users = readSheetRows_(SHEET_NAMES.USERS);
    var usersById = indexUsersById_(users);
    var targetUser = usersById[targetUserId];
    if (!targetUser || String(targetUser.Status) !== 'active') {
      throw createError_('NOT_FOUND', 'ไม่พบข้อมูลเจ้าหน้าที่ที่เลือก หรือบัญชีไม่ได้เปิดใช้งาน');
    }

    var cats = readSheetRows_(SHEET_NAMES.CATEGORIES);
    var cat = resolveBookingCategoryForDept_(cats, categoryId, targetUser.DepartmentID, false);

    var depts = readSheetRows_(SHEET_NAMES.DEPARTMENTS);
    var dept = findDepartmentById_(depts, targetUser.DepartmentID);
    var gate = assertQuotaConfiguredGate_(dept, cat.GroupType);
    if (!gate.ok) throw createError_(gate.code, gate.message);

    var holidays = readSheetRows_(SHEET_NAMES.HOLIDAYS);
    var expanded = expandDateRange_(startDate, endDate || startDate, cat, holidays, period);
    if (!expanded.ok) {
      throw createError_(expanded.code || 'VALIDATION_ERROR', expanded.error);
    }
    if (expanded.includedDates.length === 0) {
      throw createError_('VALIDATION_ERROR', 'ไม่มีวันทำการที่สามารถบันทึกได้ในช่วงวันที่เลือก (วันทั้งหมดถูกข้ามตามเงื่อนไขวันหยุด)');
    }

    // Verify RBAC backdate/proxy permission on EVERY included date
    for (var dIdx = 0; dIdx < expanded.includedDates.length; dIdx++) {
      var perm = assertCanEditBooking_(actor, targetUser, expanded.includedDates[dIdx], todayIso);
      if (!perm.ok) throw createError_(perm.code, perm.message);
    }

    var allBookings = readSheetRows_(SHEET_NAMES.BOOKINGS);
    var quotas = readSheetRows_(SHEET_NAMES.QUOTAS);
    var allSoftWarnings = [];

    for (var cIdx = 0; cIdx < expanded.includedDates.length; cIdx++) {
      var dStr = expanded.includedDates[cIdx];
      var conf = evaluateConflicts_(allBookings, targetUser.UserID, dStr, cat, period, '');
      if (!conf.ok) {
        throw createError_('CONFLICT', conf.hardErrors[0].message, { hardErrors: conf.hardErrors });
      }
      if (conf.softWarnings.length > 0) {
        allSoftWarnings = allSoftWarnings.concat(conf.softWarnings);
      }
    }

    if (allSoftWarnings.length > 0 && !confirmSoftWarnings) {
      throw createError_(
        'SOFT_WARNING_CONFIRM_REQUIRED',
        'พบคำเตือนรายการซ้อนทับกับเวรหรือวันลา กรุณายืนยันก่อนบันทึก',
        { softWarnings: allSoftWarnings }
      );
    }

    var groupId = generateId_('grp');
    var baseNowMs = Date.now();
    var createdAtIso = new Date(baseNowMs).toISOString();
    var groupType = String(cat.GroupType);
    var scopeKey = (groupType === 'duty' || !toBool_(cat.ConsumesQuota))
      ? ''
      : (groupType === 'leave' ? LEAVE_POOL_SCOPE : effectiveCategoryScopeKey_(cat));
    var statWeight = computeStatWeight_(groupType, period);

    var newRows = [];
    for (var i = 0; i < expanded.includedDates.length; i++) {
      var qTs = new Date(baseNowMs + i).toISOString();
      newRows.push({
        BookingID: generateId_('bk'),
        BookingGroupID: groupId,
        DepartmentID: String(targetUser.DepartmentID),
        UserID: String(targetUser.UserID),
        GroupType: groupType,
        CategoryID: String(cat.CategoryID),
        Date: expanded.includedDates[i],
        Period: period,
        StatWeight: statWeight,
        QuotaScopeKey: scopeKey,
        QueueStatus: scopeKey ? 'pending' : 'confirmed',
        QueuePosition: 0,
        QueueTimestamp: qTs,
        Note: note,
        CreatedBy: String(actor.UserID),
        CreatedAt: createdAtIso,
        UpdatedBy: String(actor.UserID),
        UpdatedAt: createdAtIso,
        CancelledAt: ''
      });
    }

    // Batch append new rows to get their _rowIndex, then recompute queues per date
    appendSheetRows_(SHEET_NAMES.BOOKINGS, newRows);
    var combined = allBookings.concat(newRows);
    var toUpdateMap = {};

    if (scopeKey) {
      for (var j = 0; j < expanded.includedDates.length; j++) {
        var dateJ = expanded.includedDates[j];
        var lim = resolveEffectiveLimit_(quotas, targetUser.DepartmentID, dateJ, scopeKey).limit;
        var res = recomputeQueueForDateScope_(combined, targetUser.DepartmentID, dateJ, scopeKey, lim);
        for (var u = 0; u < res.changedRows.length; u++) {
          toUpdateMap[res.changedRows[u].BookingID] = res.changedRows[u];
        }
      }
      var updateList = [];
      for (var key in toUpdateMap) {
        if (Object.prototype.hasOwnProperty.call(toUpdateMap, key)) {
          updateList.push(toUpdateMap[key]);
        }
      }
      if (updateList.length > 0) {
        updateSheetRowsByIndex_(SHEET_NAMES.BOOKINGS, updateList);
      }
    }

    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: targetUser.UserID,
      targetName: targetUser.Nickname || targetUser.FullName,
      departmentId: targetUser.DepartmentID,
      actionType: 'create_entry',
      summary: 'ลงรายการ "' + cat.Name + '" จำนวน ' + newRows.length + ' วัน (' + formatThaiDateLabel_(expanded.includedDates[0])
        + (newRows.length > 1 ? ' – ' + formatThaiDateLabel_(expanded.includedDates[newRows.length - 1]) : '') + ')',
      meta: {
        bookingGroupId: groupId,
        categoryId: cat.CategoryID,
        dates: expanded.includedDates,
        period: period,
        proxy: String(actor.UserID) !== String(targetUser.UserID)
      }
    });

    bumpCalEpoch_();

    return {
      bookingGroupId: groupId,
      bookings: newRows.map(bookingRowToDto_),
      skippedDates: expanded.skippedDates,
      softWarnings: allSoftWarnings
    };
  }, 15000);
}

/* =========================================================================
 * 15. bookings.update
 * ========================================================================= */

function handleBookingsUpdate_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};
  var bookingId = String(pickPayload_(p, 'bookingId', 'booking_id', '')).trim();
  if (!bookingId) {
    throw createError_('VALIDATION_ERROR', 'กรุณาระบุรหัสรายการที่ต้องการแก้ไข');
  }

  var updates = {
    categoryId: pickPayload_(p, 'categoryId', 'category_id', undefined),
    date: typeof p.date !== 'undefined' ? normalizeDateIso_(p.date) : undefined,
    period: typeof p.period !== 'undefined' ? String(p.period).trim().toLowerCase() : undefined,
    note: typeof p.note !== 'undefined' ? String(p.note).trim().slice(0, 500) : undefined
  };

  var todayIso = todayBangkokIso_();
  var orgName = getSettingsMap_(false).org_name || '';
  var deferredJobs = [];

  var result = withScriptLock_(function() {
    var allBookings = readSheetRows_(SHEET_NAMES.BOOKINGS);
    var existing = null;
    for (var i = 0; i < allBookings.length; i++) {
      if (String(allBookings[i].BookingID) === bookingId) {
        existing = allBookings[i];
        break;
      }
    }
    if (!existing) throw createError_('NOT_FOUND', 'ไม่พบรายการที่ต้องการแก้ไข');

    var users = readSheetRows_(SHEET_NAMES.USERS);
    var usersById = indexUsersById_(users);
    var targetUser = usersById[String(existing.UserID)];
    if (!targetUser) throw createError_('NOT_FOUND', 'ไม่พบเจ้าของรายการ');

    // Enforce RBAC on BOTH old date and target new date
    var permOld = assertCanEditBooking_(actor, targetUser, existing.Date, todayIso);
    if (!permOld.ok) throw createError_(permOld.code, permOld.message);
    if (updates.date && updates.date !== existing.Date) {
      var permNew = assertCanEditBooking_(actor, targetUser, updates.date, todayIso);
      if (!permNew.ok) throw createError_(permNew.code, permNew.message);
    }

    var cats = readSheetRows_(SHEET_NAMES.CATEGORIES);
    var catsById = indexCategoriesById_(cats);
    var nextCatId = updates.categoryId || existing.CategoryID;
    var nextCat = resolveBookingCategoryForDept_(cats, nextCatId, targetUser.DepartmentID, !updates.categoryId);
    if (!updates.categoryId && String(nextCat.CategoryID) !== String(nextCatId)) {
      updates.categoryId = String(nextCat.CategoryID);
    }

    var depts = readSheetRows_(SHEET_NAMES.DEPARTMENTS);
    var dept = findDepartmentById_(depts, targetUser.DepartmentID);
    var gate = assertQuotaConfiguredGate_(dept, nextCat.GroupType);
    if (!gate.ok) throw createError_(gate.code, gate.message);

    var quotas = readSheetRows_(SHEET_NAMES.QUOTAS);
    var holidays = readSheetRows_(SHEET_NAMES.HOLIDAYS);
    var now = nowIso_();

    var plan = planBookingEdit_(allBookings, bookingId, updates, catsById, quotas, holidays, now);
    if (!plan.ok) {
      throw createError_(plan.code || 'VALIDATION_ERROR', plan.error, {
        hardErrors: plan.hardErrors || [],
        softWarnings: plan.softWarnings || []
      });
    }

    plan.updatedBooking.UpdatedBy = String(actor.UserID);
    plan.updatedBooking.UpdatedAt = now;

    // Persist changed rows in batch
    updateSheetRowsByIndex_(SHEET_NAMES.BOOKINGS, plan.changedRows);

    // Record auto-promotions in-app & audit logs; collect deferred email jobs
    deferredJobs = recordPromotionsLocked_(plan.promotedBookings, usersById, catsById, actor.Nickname || actor.FullName);

    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: targetUser.UserID,
      targetName: targetUser.Nickname || targetUser.FullName,
      departmentId: targetUser.DepartmentID,
      actionType: 'update_entry',
      summary: 'แก้ไขรายการ "' + nextCat.Name + '" ('
        + (plan.dateChanged ? ('ย้ายจาก ' + formatThaiDateLabel_(existing.Date) + ' -> ' + formatThaiDateLabel_(plan.updatedBooking.Date)) : ('วันที่ ' + formatThaiDateLabel_(existing.Date) + ' คงลำดับคิวเดิม'))
        + ')',
      meta: {
        bookingId: bookingId,
        oldDate: existing.Date,
        newDate: plan.updatedBooking.Date,
        oldCategoryId: existing.CategoryID,
        newCategoryId: plan.updatedBooking.CategoryID,
        dateChanged: plan.dateChanged,
        promotedCount: plan.promotedBookings.length
      }
    });

    bumpCalEpoch_();

    return {
      booking: bookingRowToDto_(plan.updatedBooking),
      promotedBookings: plan.promotedBookings.map(bookingRowToDto_),
      softWarnings: plan.softWarnings || []
    };
  }, 15000);

  dispatchDeferredNotificationJobs_(deferredJobs, orgName);
  return result;
}

/* =========================================================================
 * 16. bookings.cancel
 * ========================================================================= */

function handleBookingsCancel_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};
  var bookingId = String(pickPayload_(p, 'bookingId', 'booking_id', '')).trim();
  var cancelGroup = toBool_(pickPayload_(p, 'cancelGroup', 'cancel_group', false));

  if (!bookingId) {
    throw createError_('VALIDATION_ERROR', 'กรุณาระบุรหัสรายการที่ต้องการยกเลิก');
  }

  var todayIso = todayBangkokIso_();
  var orgName = getSettingsMap_(false).org_name || '';
  var deferredJobs = [];

  var result = withScriptLock_(function() {
    var allBookings = readSheetRows_(SHEET_NAMES.BOOKINGS);
    var seed = null;
    for (var i = 0; i < allBookings.length; i++) {
      if (String(allBookings[i].BookingID) === bookingId) {
        seed = allBookings[i];
        break;
      }
    }
    if (!seed) throw createError_('NOT_FOUND', 'ไม่พบรายการที่ต้องการยกเลิก');

    var targets = [];
    if (cancelGroup && seed.BookingGroupID) {
      for (var j = 0; j < allBookings.length; j++) {
        var r = allBookings[j];
        if (String(r.BookingGroupID) === String(seed.BookingGroupID) && String(r.QueueStatus).toLowerCase() !== 'cancelled') {
          targets.push(r);
        }
      }
    } else if (String(seed.QueueStatus).toLowerCase() !== 'cancelled') {
      targets.push(seed);
    }

    if (targets.length === 0) {
      throw createError_('VALIDATION_ERROR', 'รายการนี้ถูกยกเลิกไปแล้ว');
    }

    var users = readSheetRows_(SHEET_NAMES.USERS);
    var usersById = indexUsersById_(users);
    var cats = readSheetRows_(SHEET_NAMES.CATEGORIES);
    var catsById = indexCategoriesById_(cats);
    var quotas = readSheetRows_(SHEET_NAMES.QUOTAS);
    var now = nowIso_();

    // Check RBAC permission on every target row
    for (var t = 0; t < targets.length; t++) {
      var owner = usersById[String(targets[t].UserID)];
      if (!owner) throw createError_('NOT_FOUND', 'ไม่พบข้อมูลเจ้าของรายการ');
      var perm = assertCanEditBooking_(actor, owner, targets[t].Date, todayIso);
      if (!perm.ok) throw createError_(perm.code, perm.message);
    }

    var changedById = {};
    var affectedScopes = {};
    var cancelledIds = [];

    for (var k = 0; k < targets.length; k++) {
      var row = targets[k];
      row.QueueStatus = 'cancelled';
      row.QueuePosition = 0;
      row.UpdatedBy = String(actor.UserID);
      row.UpdatedAt = now;
      row.CancelledAt = now;
      changedById[row.BookingID] = row;
      cancelledIds.push(row.BookingID);

      var scope = normalizeScopeKey_(row.QuotaScopeKey);
      if (scope) {
        var sKey = row.DepartmentID + '|' + row.Date + '|' + scope;
        affectedScopes[sKey] = { deptId: String(row.DepartmentID), date: String(row.Date), scopeKey: scope };
      }
    }

    var promotedBookings = [];
    for (var sk in affectedScopes) {
      if (!Object.prototype.hasOwnProperty.call(affectedScopes, sk)) continue;
      var sc = affectedScopes[sk];
      var lim = resolveEffectiveLimit_(quotas, sc.deptId, sc.date, sc.scopeKey).limit;
      var res = recomputeQueueForDateScope_(allBookings, sc.deptId, sc.date, sc.scopeKey, lim);
      for (var c = 0; c < res.changedRows.length; c++) {
        changedById[res.changedRows[c].BookingID] = res.changedRows[c];
      }
      promotedBookings = promotedBookings.concat(res.promotedBookings);
    }

    var toWrite = [];
    for (var id in changedById) {
      if (Object.prototype.hasOwnProperty.call(changedById, id)) {
        toWrite.push(changedById[id]);
      }
    }
    updateSheetRowsByIndex_(SHEET_NAMES.BOOKINGS, toWrite);

    deferredJobs = recordPromotionsLocked_(promotedBookings, usersById, catsById, actor.Nickname || actor.FullName);

    var firstOwner = usersById[String(seed.UserID)];
    var seedCatId = String(seed.CategoryID);
    var firstCat = catsById[seedCatId] || (seedCatId.indexOf('__') !== -1 ? catsById[seedCatId.split('__')[0]] : null);
    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: seed.UserID,
      targetName: firstOwner ? (firstOwner.Nickname || firstOwner.FullName) : seed.UserID,
      departmentId: seed.DepartmentID,
      actionType: 'cancel_entry',
      summary: 'ยกเลิกรายการ "' + (firstCat ? firstCat.Name : seed.CategoryID) + '" จำนวน ' + cancelledIds.length + ' วัน (วันที่ ' + formatThaiDateLabel_(seed.Date) + ')',
      meta: { cancelledIds: cancelledIds, cancelGroup: cancelGroup, promotedCount: promotedBookings.length }
    });

    bumpCalEpoch_();

    return {
      cancelledIds: cancelledIds,
      promotedBookings: promotedBookings.map(bookingRowToDto_)
    };
  }, 15000);

  dispatchDeferredNotificationJobs_(deferredJobs, orgName);
  return result;
}

/* =========================================================================
 * 17. notifications.list
 * ========================================================================= */

function handleNotificationsList_(token, payload) {
  var actor = requireAuth_(token);
  var rows = readSheetRows_(SHEET_NAMES.NOTIFICATIONS);
  var uid = String(actor.UserID);

  var mine = [];
  var unreadCount = 0;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].UserID) === uid) {
      var dto = notifRowToDto_(rows[i]);
      if (!dto.isRead) unreadCount++;
      mine.push(dto);
    }
  }

  mine.sort(function(a, b) {
    return a.createdAt > b.createdAt ? -1 : (a.createdAt < b.createdAt ? 1 : 0);
  });

  return {
    notifications: mine.slice(0, 50),
    unreadCount: unreadCount
  };
}

/* =========================================================================
 * 18. notifications.markRead
 * ========================================================================= */

function handleNotificationsMarkRead_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};
  var notifId = String(pickPayload_(p, 'notifId', 'notif_id', '')).trim();
  var rawMarkAll = typeof p.markAll !== 'undefined'
    ? p.markAll
    : (typeof p.mark_all !== 'undefined' ? p.mark_all : p.all);
  var markAll = toBool_(rawMarkAll);
  var uid = String(actor.UserID);

  return withScriptLock_(function() {
    var rows = readSheetRows_(SHEET_NAMES.NOTIFICATIONS);
    var toUpdate = [];
    var unreadCount = 0;

    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (String(r.UserID) !== uid) continue;
      var currentlyRead = toBool_(r.IsRead);
      if (!currentlyRead && (markAll || (notifId && String(r.NotifID) === notifId))) {
        r.IsRead = true;
        toUpdate.push(r);
      } else if (!currentlyRead) {
        unreadCount++;
      }
    }

    if (toUpdate.length > 0) {
      updateSheetRowsByIndex_(SHEET_NAMES.NOTIFICATIONS, toUpdate);
    }

    return {
      updatedCount: toUpdate.length,
      unreadCount: unreadCount
    };
  }, 15000);
}

/* =========================================================================
 * 19. dashboard.getStats (+ Pure Standalone aggregateDashboardStats_ for Tests)
 * ========================================================================= */

function dashField_(obj, pascalKey, camelKey, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  if (typeof obj[pascalKey] !== 'undefined') return obj[pascalKey];
  if (camelKey && typeof obj[camelKey] !== 'undefined') return obj[camelKey];
  return fallback;
}

function dashBool_(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v === null || typeof v === 'undefined') return false;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

function dashInt_(v, fallback) {
  var n = parseInt(v, 10);
  return isNaN(n) ? (typeof fallback === 'number' ? fallback : 0) : n;
}

function dashFloat_(v, fallback) {
  var n = parseFloat(v);
  return isNaN(n) ? (typeof fallback === 'number' ? fallback : 0) : n;
}

function dashPad2_(n) {
  return n < 10 ? '0' + n : String(n);
}

function dashRound1_(n) {
  return Math.round(n * 10) / 10;
}

function dashStatWeight_(groupType, period) {
  var gt = String(groupType || '').toLowerCase();
  var p = String(period || 'full').toLowerCase();
  if (gt === 'shift') return 1;
  if (p === 'am' || p === 'pm') return 0.5;
  return 1;
}

function dashCatDto_(row) {
  if (!row) return null;
  var catId = String(dashField_(row, 'CategoryID', 'categoryId', ''));
  var deptId = String(dashField_(row, 'DepartmentID', 'departmentId', ''));
  var baseId = String(dashField_(row, 'BaseCategoryID', 'baseCategoryId', ''));
  return {
    categoryId: catId,
    groupType: String(dashField_(row, 'GroupType', 'groupType', '')),
    name: String(dashField_(row, 'Name', 'name', '')),
    shortLabel: String(dashField_(row, 'ShortLabel', 'shortLabel', '')),
    timeRange: String(dashField_(row, 'TimeRange', 'timeRange', '')),
    dayRule: String(dashField_(row, 'DayRule', 'dayRule', 'all')),
    countsHolidays: dashBool_(dashField_(row, 'CountsHolidays', 'countsHolidays', false)),
    allowHalfDay: dashBool_(dashField_(row, 'AllowHalfDay', 'allowHalfDay', false)),
    consumesQuota: dashBool_(dashField_(row, 'ConsumesQuota', 'consumesQuota', false)),
    colorToken: String(dashField_(row, 'ColorToken', 'colorToken', '')),
    isActive: dashBool_(dashField_(row, 'IsActive', 'isActive', true)),
    sortOrder: dashInt_(dashField_(row, 'SortOrder', 'sortOrder', 0), 0),
    isSystemDefault: dashBool_(dashField_(row, 'IsSystemDefault', 'isSystemDefault', false)),
    departmentId: deptId,
    baseCategoryId: baseId,
    quotaScopeKey: baseId || catId
  };
}

/**
 * Pure, self-contained Dashboard Statistics Aggregator (exportable for Node.js unit tests).
 * Strictly separates Official Duty ('duty') from Leave ('leave') and Shifts ('shift').
 * Supports Thai Fiscal Year (Oct–Sep: (Y-1)-10-01 .. Y-09-30) and Calendar Year (Jan–Dec).
 */
function aggregateDashboardStats_(users, bookings, cats, depts, scope, mode, year) {
  var normMode = String(mode || 'fiscal').trim().toLowerCase();
  if (normMode !== 'fiscal' && normMode !== 'calendar') normMode = 'fiscal';

  var normYear = dashInt_(year, 2027);
  if (normYear < 2027) normYear = 2027;

  var scopeDeptId = scope && (scope.departmentId || scope.DepartmentID)
    ? String(scope.departmentId || scope.DepartmentID)
    : 'ALL';
  var scopeUserId = scope && (scope.userId || scope.UserID)
    ? String(scope.userId || scope.UserID)
    : '';

  var rangeStart = normMode === 'fiscal' ? ((normYear - 1) + '-10-01') : (normYear + '-01-01');
  var rangeEnd = normMode === 'fiscal' ? (normYear + '-09-30') : (normYear + '-12-31');

  // Build ordered 12-month buckets
  var monthKeys = [];
  var byMonthMap = {};
  if (normMode === 'fiscal') {
    var fm = [
      [normYear - 1, 10], [normYear - 1, 11], [normYear - 1, 12],
      [normYear, 1], [normYear, 2], [normYear, 3], [normYear, 4], [normYear, 5],
      [normYear, 6], [normYear, 7], [normYear, 8], [normYear, 9]
    ];
    for (var fi = 0; fi < fm.length; fi++) {
      monthKeys.push(fm[fi][0] + '-' + dashPad2_(fm[fi][1]));
    }
  } else {
    for (var cm = 1; cm <= 12; cm++) {
      monthKeys.push(normYear + '-' + dashPad2_(cm));
    }
  }

  for (var m = 0; m < monthKeys.length; m++) {
    byMonthMap[monthKeys[m]] = {
      monthKey: monthKeys[m],
      leaveDaysConfirmed: 0,
      leaveDaysStandby: 0,
      dutyDaysConfirmed: 0,
      shiftCountConfirmed: 0,
      shiftCountStandby: 0
    };
  }

  var deptList = Array.isArray(depts) ? depts : [];
  var deptNameById = {};
  for (var di = 0; di < deptList.length; di++) {
    var dRow = deptList[di];
    if (!dRow) continue;
    deptNameById[String(dashField_(dRow, 'DepartmentID', 'departmentId', ''))] = String(dashField_(dRow, 'Name', 'name', ''));
  }

  var userList = Array.isArray(users) ? users : [];
  var byUserMap = {};
  for (var u = 0; u < userList.length; u++) {
    var usr = userList[u];
    if (!usr) continue;
    if (String(dashField_(usr, 'Status', 'status', 'active')).toLowerCase() !== 'active') continue;
    var uDept = String(dashField_(usr, 'DepartmentID', 'departmentId', ''));
    var uId = String(dashField_(usr, 'UserID', 'userId', ''));
    if (scopeDeptId !== 'ALL' && uDept !== scopeDeptId) continue;
    if (scopeUserId && uId !== scopeUserId) continue;

    byUserMap[uId] = {
      userId: uId,
      fullName: String(dashField_(usr, 'FullName', 'fullName', '')),
      nickname: String(dashField_(usr, 'Nickname', 'nickname', '')),
      position: String(dashField_(usr, 'Position', 'position', '')),
      departmentId: uDept,
      departmentName: deptNameById[uDept] || '',
      hasAvatar: dashBool_(dashField_(usr, 'HasAvatar', 'hasAvatar', false)),
      avatarVersion: dashInt_(dashField_(usr, 'AvatarVersion', 'avatarVersion', 0), 0),
      leaveDaysConfirmed: 0,
      leaveDaysStandby: 0,
      dutyDaysConfirmed: 0,
      shiftCountConfirmed: 0,
      shiftCountStandby: 0,
      leaveByCategory: {},
      dutyByCategory: {},
      shiftByCategory: {}
    };
  }

  var totals = {
    leaveDaysConfirmed: 0,
    leaveDaysStandby: 0,
    dutyDaysConfirmed: 0,
    shiftCountConfirmed: 0,
    shiftCountStandby: 0
  };

  var bookingList = Array.isArray(bookings) ? bookings : [];
  for (var b = 0; b < bookingList.length; b++) {
    var row = bookingList[b];
    if (!row) continue;
    var qStatus = String(dashField_(row, 'QueueStatus', 'queueStatus', '')).toLowerCase();
    if (qStatus === 'cancelled') continue;

    var d = String(dashField_(row, 'Date', 'date', ''));
    if (!d || d < rangeStart || d > rangeEnd) continue;

    var bDept = String(dashField_(row, 'DepartmentID', 'departmentId', ''));
    var bUid = String(dashField_(row, 'UserID', 'userId', ''));
    if (scopeDeptId !== 'ALL' && bDept !== scopeDeptId) continue;
    if (scopeUserId && bUid !== scopeUserId) continue;

    var uBucket = byUserMap[bUid];
    if (!uBucket) continue;

    var mBucket = byMonthMap[d.slice(0, 7)];
    var gt = String(dashField_(row, 'GroupType', 'groupType', '')).toLowerCase();
    var catId = String(dashField_(row, 'CategoryID', 'categoryId', ''));
    var period = String(dashField_(row, 'Period', 'period', 'full'));
    var rawW = dashField_(row, 'StatWeight', 'statWeight', undefined);
    var weight = (typeof rawW !== 'undefined' && rawW !== '' && rawW !== null)
      ? dashFloat_(rawW, dashStatWeight_(gt, period))
      : dashStatWeight_(gt, period);

    if (gt === 'leave') {
      if (qStatus === 'confirmed') {
        uBucket.leaveDaysConfirmed = dashRound1_(uBucket.leaveDaysConfirmed + weight);
        uBucket.leaveByCategory[catId] = dashRound1_((uBucket.leaveByCategory[catId] || 0) + weight);
        totals.leaveDaysConfirmed = dashRound1_(totals.leaveDaysConfirmed + weight);
        if (mBucket) mBucket.leaveDaysConfirmed = dashRound1_(mBucket.leaveDaysConfirmed + weight);
      } else if (qStatus === 'standby') {
        uBucket.leaveDaysStandby = dashRound1_(uBucket.leaveDaysStandby + weight);
        totals.leaveDaysStandby = dashRound1_(totals.leaveDaysStandby + weight);
        if (mBucket) mBucket.leaveDaysStandby = dashRound1_(mBucket.leaveDaysStandby + weight);
      }
    } else if (gt === 'duty') {
      // Strictly separated from Leave (NEVER added to leaveDaysConfirmed or leaveByCategory!)
      if (qStatus === 'confirmed') {
        uBucket.dutyDaysConfirmed = dashRound1_(uBucket.dutyDaysConfirmed + weight);
        uBucket.dutyByCategory[catId] = dashRound1_((uBucket.dutyByCategory[catId] || 0) + weight);
        totals.dutyDaysConfirmed = dashRound1_(totals.dutyDaysConfirmed + weight);
        if (mBucket) mBucket.dutyDaysConfirmed = dashRound1_(mBucket.dutyDaysConfirmed + weight);
      }
    } else if (gt === 'shift') {
      if (qStatus === 'confirmed') {
        uBucket.shiftCountConfirmed += 1;
        uBucket.shiftByCategory[catId] = (uBucket.shiftByCategory[catId] || 0) + 1;
        totals.shiftCountConfirmed += 1;
        if (mBucket) mBucket.shiftCountConfirmed += 1;
      } else if (qStatus === 'standby') {
        uBucket.shiftCountStandby += 1;
        totals.shiftCountStandby += 1;
        if (mBucket) mBucket.shiftCountStandby += 1;
      }
    }
  }

  var byMonth = [];
  for (var mi = 0; mi < monthKeys.length; mi++) {
    byMonth.push(byMonthMap[monthKeys[mi]]);
  }

  var byUser = [];
  for (var uidKey in byUserMap) {
    if (Object.prototype.hasOwnProperty.call(byUserMap, uidKey)) {
      byUser.push(byUserMap[uidKey]);
    }
  }
  byUser.sort(function(a, b) {
    return a.nickname.localeCompare(b.nickname, 'th');
  });

  var catList = Array.isArray(cats) ? cats : [];
  var catDtos = [];
  for (var ci = 0; ci < catList.length; ci++) {
    catDtos.push(dashCatDto_(catList[ci]));
  }

  return {
    mode: normMode,
    year: normYear,
    thaiYear: normYear + 543,
    rangeStart: rangeStart,
    rangeEnd: rangeEnd,
    departmentId: scopeDeptId,
    scopedUserId: scopeUserId || null,
    totals: totals,
    byMonth: byMonth,
    byUser: byUser,
    categories: catDtos
  };
}

function handleDashboardGetStats_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};
  var mode = String(p.mode || 'fiscal').trim().toLowerCase();
  if (mode !== 'fiscal' && mode !== 'calendar') mode = 'fiscal';

  var year = toInt_(p.year, 2027);
  if (year < 2027) year = 2027;

  var scope = resolveDashboardScope_(
    actor,
    pickPayload_(p, 'departmentId', 'department_id', ''),
    pickPayload_(p, 'userId', 'user_id', '')
  );

  var epoch = getCalEpoch_();
  var ck = cacheKey_('stats', [epoch, actor.Role, scope.departmentId, scope.userId || 'all', mode, year]);
  if (!toBool_(p.forceRefresh)) {
    var cached = cacheGetChunked_(ck);
    if (cached) return cached;
  }

  var users = getAllUsersCached_(false);
  var cats = getAllCategoriesCached_(false);
  var depts = getAllDepartmentsCached_(false);
  var bookings = readSheetRows_(SHEET_NAMES.BOOKINGS);

  var out = aggregateDashboardStats_(users, bookings, cats, depts, scope, mode, year);
  cachePutChunked_(ck, out, 180);
  return out;
}

/* =========================================================================
 * 20. audit.list
 * ========================================================================= */

function handleAuditList_(token, payload) {
  var actor = requireAuth_(token);
  var p = payload || {};

  var allLogs = readSheetRows_(SHEET_NAMES.AUDIT_LOGS);
  // Strict server-side visibility: ONLY Admin sees all; Head & Staff see ONLY their own logs!
  var scopedLogs = filterAuditLogsForUser_(actor, allLogs);

  var isAdmin = String(actor.Role) === 'admin';
  var filterDept = isAdmin ? String(pickPayload_(p, 'departmentId', 'department_id', '')).trim() : '';
  var filterUser = isAdmin ? String(pickPayload_(p, 'userId', 'user_id', '')).trim() : '';
  var filterAction = String(pickPayload_(p, 'actionType', 'action_type', '')).trim();
  var startDate = normalizeDateIso_(pickPayload_(p, 'startDate', 'start_date', ''));
  var endDate = normalizeDateIso_(pickPayload_(p, 'endDate', 'end_date', ''));
  var search = String(p.search || '').trim().toLowerCase();

  var matched = [];
  for (var i = 0; i < scopedLogs.length; i++) {
    var r = scopedLogs[i];
    if (filterDept && filterDept !== 'ALL' && String(r.DepartmentID) !== filterDept) continue;
    if (filterUser && String(r.ActorUserID) !== filterUser && String(r.TargetUserID) !== filterUser) continue;
    if (filterAction && String(r.ActionType) !== filterAction) continue;
    var tsDate = String(r.Timestamp || '').slice(0, 10);
    if (startDate && tsDate < startDate) continue;
    if (endDate && tsDate > endDate) continue;
    if (search) {
      var hay = (String(r.ActorName) + ' ' + String(r.TargetName) + ' ' + String(r.Summary) + ' ' + String(r.ActionType)).toLowerCase();
      if (hay.indexOf(search) === -1) continue;
    }
    matched.push(auditRowToDto_(r));
  }

  matched.sort(function(a, b) {
    return a.timestamp > b.timestamp ? -1 : (a.timestamp < b.timestamp ? 1 : 0);
  });

  var limit = Math.min(Math.max(toInt_(p.limit, 100), 1), 500);
  var offset = Math.max(toInt_(p.offset, 0), 0);

  return {
    logs: matched.slice(offset, offset + limit),
    total: matched.length,
    limit: limit,
    offset: offset
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    aggregateDashboardStats_: aggregateDashboardStats_
  };
}
