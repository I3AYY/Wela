/**
 * Wela (เวร + ลา = เวลา) — 08_Handlers_Admin.gs
 * Implements the 12 Admin & Head RPC handlers:
 * quota.get, quota.save, admin.users.list, admin.users.update, admin.users.resetPassword,
 * admin.departments.save, admin.categories.save, admin.holidays.save, admin.holidays.syncNow,
 * admin.settings.get, admin.settings.save, admin.settings.testNotify.
 */

/* =========================================================================
 * 21. quota.get (Admin & Head)
 * ========================================================================= */

function handleQuotaGet_(token, payload) {
  var actor = requireAuth_(token, ['admin', 'head']);
  var p = payload || {};
  var deptId = resolveScopedDepartment_(actor, pickPayload_(p, 'departmentId', 'department_id', ''));

  var depts = getAllDepartmentsCached_(false);
  var dept = findDepartmentById_(depts, deptId);
  if (!dept) {
    throw createError_('NOT_FOUND', 'ไม่พบข้อมูลกลุ่มงาน');
  }

  var allQuotas = readSheetRows_(SHEET_NAMES.QUOTAS);
  var defaults = [];
  var overrides = [];

  for (var i = 0; i < allQuotas.length; i++) {
    var q = allQuotas[i];
    if (String(q.DepartmentID) !== deptId) continue;
    var dto = quotaRowToDto_(q);
    if (dto.specificDate) {
      overrides.push(dto);
    } else {
      defaults.push(dto);
    }
  }

  overrides.sort(function(a, b) {
    if (a.specificDate !== b.specificDate) return a.specificDate < b.specificDate ? -1 : 1;
    return a.scopeKey < b.scopeKey ? -1 : 1;
  });

  var cats = getAllCategoriesCached_(false);
  var deptCats = resolveCategoriesForDepartment_(cats, deptId);
  var shiftCats = [];
  for (var c = 0; c < deptCats.length; c++) {
    if (String(deptCats[c].GroupType) === 'shift' && toBool_(deptCats[c].IsActive)) {
      shiftCats.push(categoryRowToDto_(deptCats[c]));
    }
  }

  return {
    department: deptRowToDto_(dept),
    defaults: defaults,
    overrides: overrides,
    shiftCategories: shiftCats
  };
}

/* =========================================================================
 * 22. quota.save (Admin & Head — Auto-Promote on Increase, Grandfather on Decrease)
 * ========================================================================= */

function handleQuotaSave_(token, payload) {
  var actor = requireAuth_(token, ['admin', 'head']);
  var p = payload || {};
  var deptId = resolveScopedDepartment_(actor, pickPayload_(p, 'departmentId', 'department_id', ''));

  var defaultsIn = Array.isArray(p.defaults) ? p.defaults : [];
  var overridesIn = Array.isArray(p.overrides) ? p.overrides : [];
  if (p.override && typeof p.override === 'object') {
    overridesIn = overridesIn.concat([p.override]);
  }

  if (defaultsIn.length === 0 && overridesIn.length === 0) {
    throw createError_('VALIDATION_ERROR', 'กรุณาระบุข้อมูลโควต้าที่ต้องการบันทึก');
  }

  var orgName = getSettingsMap_(false).org_name || '';
  var deferredJobs = [];

  var result = withScriptLock_(function() {
    var depts = readSheetRows_(SHEET_NAMES.DEPARTMENTS);
    var dept = findDepartmentById_(depts, deptId);
    if (!dept) throw createError_('NOT_FOUND', 'ไม่พบข้อมูลกลุ่มงาน');

    var cats = readSheetRows_(SHEET_NAMES.CATEGORIES);
    var catsById = indexCategoriesById_(cats);
    var allQuotas = readSheetRows_(SHEET_NAMES.QUOTAS);
    var now = nowIso_();
    var actorName = actor.Nickname || actor.FullName;

    var touchedScopes = {}; // { scopeKey: { defaultChanged: bool, specificDates: { date: true } } }
    function markTouched_(scopeKey, specDate) {
      if (!touchedScopes[scopeKey]) {
        touchedScopes[scopeKey] = { defaultChanged: false, specificDates: {} };
      }
      if (specDate) {
        touchedScopes[scopeKey].specificDates[specDate] = true;
      } else {
        touchedScopes[scopeKey].defaultChanged = true;
      }
    }

    // 1. Upsert Department Default Quotas (SpecificDate = '')
    for (var d = 0; d < defaultsIn.length; d++) {
      var item = defaultsIn[d];
      var sKey = normalizeScopeKey_(pickPayload_(item, 'scopeKey', 'scope_key', ''));
      var limit = toInt_(pickPayload_(item, 'dailyLimit', 'daily_limit', -1), -1);
      if (!sKey || limit < 0 || limit > 999) {
        throw createError_('VALIDATION_ERROR', 'ค่าโควต้าปกติไม่ถูกต้อง (ต้องเป็นจำนวนเต็ม 0 ขึ้นไป)');
      }
      var existingDef = null;
      for (var q = 0; q < allQuotas.length; q++) {
        if (
          String(allQuotas[q].DepartmentID) === deptId &&
          normalizeScopeKey_(allQuotas[q].ScopeKey) === sKey &&
          !allQuotas[q].SpecificDate
        ) {
          existingDef = allQuotas[q];
          break;
        }
      }
      if (existingDef) {
        existingDef.DailyLimit = limit;
        existingDef.UpdatedBy = actor.UserID;
        existingDef.UpdatedAt = now;
      } else {
        allQuotas.push({
          QuotaID: generateId_('qt'),
          DepartmentID: deptId,
          ScopeKey: sKey,
          SpecificDate: '',
          DailyLimit: limit,
          Reason: '',
          UpdatedBy: actor.UserID,
          UpdatedAt: now
        });
      }
      markTouched_(sKey, '');
    }

    // 2. Upsert or Delete SpecificDate Overrides
    var deletedQuotaIds = {};
    for (var o = 0; o < overridesIn.length; o++) {
      var ov = overridesIn[o];
      var ovId = String(pickPayload_(ov, 'quotaId', 'quota_id', '')).trim();
      var ovScope = normalizeScopeKey_(pickPayload_(ov, 'scopeKey', 'scope_key', ''));
      var ovDate = normalizeDateIso_(pickPayload_(ov, 'specificDate', 'date', ''));
      var isDelete = toBool_(ov.delete);

      if (isDelete) {
        for (var qd = 0; qd < allQuotas.length; qd++) {
          var rowD = allQuotas[qd];
          if (String(rowD.DepartmentID) !== deptId || !rowD.SpecificDate) continue;
          var matchById = ovId && String(rowD.QuotaID) === ovId;
          var matchByKey = ovScope && ovDate && normalizeScopeKey_(rowD.ScopeKey) === ovScope && rowD.SpecificDate === ovDate;
          if (matchById || matchByKey) {
            deletedQuotaIds[rowD.QuotaID] = true;
            markTouched_(normalizeScopeKey_(rowD.ScopeKey), rowD.SpecificDate);
          }
        }
        continue;
      }

      if (!ovScope || !ovDate || ovDate < MIN_CALENDAR_DATE) {
        throw createError_('VALIDATION_ERROR', 'วันที่โควต้าพิเศษต้องไม่น้อยกว่า ' + MIN_CALENDAR_DATE);
      }
      var ovLimit = toInt_(pickPayload_(ov, 'dailyLimit', 'daily_limit', -1), -1);
      if (ovLimit < 0 || ovLimit > 999) {
        throw createError_('VALIDATION_ERROR', 'จำนวนโควต้าพิเศษต้องเป็นจำนวนเต็ม 0 ขึ้นไป');
      }
      var ovReason = String(ov.reason || '').trim().slice(0, 200);

      var existingOv = null;
      for (var qe = 0; qe < allQuotas.length; qe++) {
        var rowE = allQuotas[qe];
        if (
          String(rowE.DepartmentID) === deptId &&
          normalizeScopeKey_(rowE.ScopeKey) === ovScope &&
          rowE.SpecificDate === ovDate
        ) {
          existingOv = rowE;
          break;
        }
      }
      if (existingOv) {
        existingOv.DailyLimit = ovLimit;
        existingOv.Reason = ovReason;
        existingOv.UpdatedBy = actor.UserID;
        existingOv.UpdatedAt = now;
      } else {
        allQuotas.push({
          QuotaID: ovId || generateId_('qto'),
          DepartmentID: deptId,
          ScopeKey: ovScope,
          SpecificDate: ovDate,
          DailyLimit: ovLimit,
          Reason: ovReason,
          UpdatedBy: actor.UserID,
          UpdatedAt: now
        });
      }
      markTouched_(ovScope, ovDate);
    }

    var finalQuotas = [];
    for (var fq = 0; fq < allQuotas.length; fq++) {
      if (!deletedQuotaIds[allQuotas[fq].QuotaID]) {
        finalQuotas.push(allQuotas[fq]);
      }
    }
    replaceSheetRows_(SHEET_NAMES.QUOTAS, finalQuotas);

    // 3. Evaluate whether department now has all required default quotas configured
    var defaultScopeMap = {};
    for (var dq = 0; dq < finalQuotas.length; dq++) {
      if (String(finalQuotas[dq].DepartmentID) === deptId && !finalQuotas[dq].SpecificDate) {
        defaultScopeMap[normalizeScopeKey_(finalQuotas[dq].ScopeKey)] = true;
      }
    }
    var deptCats = resolveCategoriesForDepartment_(cats, deptId);
    var requiredScopes = [LEAVE_POOL_SCOPE];
    for (var c = 0; c < deptCats.length; c++) {
      if (String(deptCats[c].GroupType) === 'shift' && toBool_(deptCats[c].IsActive) && toBool_(deptCats[c].ConsumesQuota)) {
        var scopeReq = effectiveCategoryScopeKey_(deptCats[c]);
        if (scopeReq) requiredScopes.push(scopeReq);
      }
    }
    var allConfigured = true;
    for (var r = 0; r < requiredScopes.length; r++) {
      if (!defaultScopeMap[requiredScopes[r]]) {
        allConfigured = false;
        break;
      }
    }
    if (allConfigured && !toBool_(dept.QuotaConfigured)) {
      dept.QuotaConfigured = true;
      updateSheetRow_(SHEET_NAMES.DEPARTMENTS, dept._rowIndex, dept);
      cacheRemoveChunked_(cacheKey_('depts', []));
    }

    // 4. Recompute affected queues: Auto-promote standby if increased, Grandfather if decreased!
    var allBookings = readSheetRows_(SHEET_NAMES.BOOKINGS);
    var affectedDateScopes = {};
    for (var b = 0; b < allBookings.length; b++) {
      var bk = allBookings[b];
      if (String(bk.DepartmentID) !== deptId) continue;
      if (String(bk.QueueStatus).toLowerCase() === 'cancelled') continue;
      var bkScope = normalizeScopeKey_(bk.QuotaScopeKey);
      if (!bkScope || !touchedScopes[bkScope]) continue;

      var touch = touchedScopes[bkScope];
      if (touch.defaultChanged || touch.specificDates[bk.Date]) {
        affectedDateScopes[bk.Date + '|' + bkScope] = { date: bk.Date, scopeKey: bkScope };
      }
    }

    var changedRowsById = {};
    var promotedBookings = [];
    for (var dsKey in affectedDateScopes) {
      if (!Object.prototype.hasOwnProperty.call(affectedDateScopes, dsKey)) continue;
      var pair = affectedDateScopes[dsKey];
      var eff = resolveEffectiveLimit_(finalQuotas, deptId, pair.date, pair.scopeKey).limit;
      var qRes = recomputeQueueForDateScope_(allBookings, deptId, pair.date, pair.scopeKey, eff);
      for (var cr = 0; cr < qRes.changedRows.length; cr++) {
        changedRowsById[qRes.changedRows[cr].BookingID] = qRes.changedRows[cr];
      }
      promotedBookings = promotedBookings.concat(qRes.promotedBookings);
    }

    var changedBookingList = [];
    for (var bid in changedRowsById) {
      if (Object.prototype.hasOwnProperty.call(changedRowsById, bid)) {
        changedBookingList.push(changedRowsById[bid]);
      }
    }
    if (changedBookingList.length > 0) {
      updateSheetRowsByIndex_(SHEET_NAMES.BOOKINGS, changedBookingList);
    }

    if (promotedBookings.length > 0) {
      var usersById = indexUsersById_(readSheetRows_(SHEET_NAMES.USERS));
      deferredJobs = recordPromotionsLocked_(promotedBookings, usersById, catsById, actorName);
    }

    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actorName,
      targetUserId: '',
      targetName: dept.Name,
      departmentId: deptId,
      actionType: overridesIn.length > 0 && defaultsIn.length === 0 ? 'override_quota' : 'update_quota',
      summary: 'บันทึกการตั้งค่าโควต้ากลุ่มงาน ' + dept.Name
        + (promotedBookings.length > 0 ? ' (เลื่อนคิวสำรองอัตโนมัติ ' + promotedBookings.length + ' รายการ)' : ''),
      meta: { defaultsCount: defaultsIn.length, overridesCount: overridesIn.length, quotaConfigured: toBool_(dept.QuotaConfigured), promotedCount: promotedBookings.length }
    });

    bumpCalEpoch_();

    var deptDefaults = [];
    var deptOverrides = [];
    for (var x = 0; x < finalQuotas.length; x++) {
      if (String(finalQuotas[x].DepartmentID) !== deptId) continue;
      var qDto = quotaRowToDto_(finalQuotas[x]);
      if (qDto.specificDate) deptOverrides.push(qDto);
      else deptDefaults.push(qDto);
    }

    return {
      department: deptRowToDto_(dept),
      defaults: deptDefaults,
      overrides: deptOverrides,
      quotaConfigured: toBool_(dept.QuotaConfigured),
      promotedBookings: promotedBookings.map(bookingRowToDto_)
    };
  }, 15000);

  dispatchDeferredNotificationJobs_(deferredJobs, orgName);
  return result;
}

/* =========================================================================
 * 23. admin.users.list
 * ========================================================================= */

function handleAdminUsersList_(token, payload) {
  requireAuth_(token, ['admin']);
  var p = payload || {};
  var filterDept = String(pickPayload_(p, 'departmentId', 'department_id', '')).trim();
  var filterStatus = String(p.status || '').trim().toLowerCase();
  var filterRole = String(p.role || '').trim().toLowerCase();

  var users = getAllUsersCached_(false);
  var out = [];
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (filterDept && filterDept !== 'ALL' && String(u.DepartmentID) !== filterDept) continue;
    if (filterStatus && String(u.Status).toLowerCase() !== filterStatus) continue;
    if (filterRole && String(u.Role).toLowerCase() !== filterRole) continue;
    out.push(userRowToDto_(u));
  }

  out.sort(function(a, b) {
    var order = { pending: 0, active: 1, suspended: 2 };
    var oa = typeof order[a.status] === 'number' ? order[a.status] : 9;
    var ob = typeof order[b.status] === 'number' ? order[b.status] : 9;
    if (oa !== ob) return oa - ob;
    return a.fullName.localeCompare(b.fullName, 'th');
  });

  return { users: out };
}

/* =========================================================================
 * 24. admin.users.update
 * ========================================================================= */

function handleAdminUsersUpdate_(token, payload) {
  var actor = requireAuth_(token, ['admin']);
  var p = payload || {};
  var targetUserId = String(pickPayload_(p, 'userId', 'user_id', '')).trim();
  if (!targetUserId) {
    throw createError_('VALIDATION_ERROR', 'กรุณาระบุรหัสผู้ใช้งาน');
  }

  var orgName = getSettingsMap_(false).org_name || '';
  var deferredJobs = [];

  var updatedUser = withScriptLock_(function() {
    var users = readSheetRows_(SHEET_NAMES.USERS);
    var target = null;
    var activeAdminCount = 0;
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].Role) === 'admin' && String(users[i].Status) === 'active') {
        activeAdminCount++;
      }
      if (String(users[i].UserID) === targetUserId) {
        target = users[i];
      }
    }
    if (!target) throw createError_('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้งานที่ต้องการแก้ไข');

    var oldStatus = String(target.Status);
    var oldRole = String(target.Role);
    var oldDept = String(target.DepartmentID);

    var nextStatus = typeof p.status === 'string' && p.status.trim() ? p.status.trim().toLowerCase() : oldStatus;
    var nextRole = typeof p.role === 'string' && p.role.trim() ? p.role.trim().toLowerCase() : oldRole;
    var nextDept = typeof pickPayload_(p, 'departmentId', 'department_id', undefined) === 'string'
      ? String(pickPayload_(p, 'departmentId', 'department_id', '')).trim()
      : oldDept;

    if (nextStatus !== 'pending' && nextStatus !== 'active' && nextStatus !== 'suspended') {
      throw createError_('VALIDATION_ERROR', 'สถานะบัญชีไม่ถูกต้อง');
    }
    if (nextRole !== 'admin' && nextRole !== 'head' && nextRole !== 'staff') {
      throw createError_('VALIDATION_ERROR', 'บทบาทผู้ใช้งานไม่ถูกต้อง');
    }

    // Protect the last remaining active Admin from accidental demotion or suspension
    var wasActiveAdmin = oldRole === 'admin' && oldStatus === 'active';
    var staysActiveAdmin = nextRole === 'admin' && nextStatus === 'active';
    if (wasActiveAdmin && !staysActiveAdmin && activeAdminCount <= 1) {
      throw createError_('FORBIDDEN', 'ไม่สามารถลดสิทธิ์หรือระงับผู้ดูแลระบบคนสุดท้ายขององค์กรได้');
    }

    if (nextDept !== oldDept) {
      var depts = readSheetRows_(SHEET_NAMES.DEPARTMENTS);
      if (!findDepartmentById_(depts, nextDept)) {
        throw createError_('NOT_FOUND', 'ไม่พบกลุ่มงานปลายทางที่เลือก');
      }
    }

    var now = nowIso_();
    target.Status = nextStatus;
    target.Role = nextRole;
    target.DepartmentID = nextDept;

    var countsIn = pickPayload_(p, 'countsInHeadcount', 'counts_in_headcount', undefined);
    if (typeof countsIn !== 'undefined') {
      target.CountsInHeadcount = toBool_(countsIn);
    }
    if (typeof p.position === 'string') target.Position = p.position.trim();
    if (typeof p.fullName === 'string' && p.fullName.trim()) target.FullName = p.fullName.trim();
    if (typeof p.nickname === 'string' && p.nickname.trim()) target.Nickname = p.nickname.trim();

    if (oldStatus === 'pending' && nextStatus === 'active') {
      target.ApprovedBy = String(actor.UserID);
    }

    // Revoke active sessions immediately when suspended or role/department changes
    var revokeSessions = (nextStatus === 'suspended' && oldStatus !== 'suspended')
      || nextRole !== oldRole
      || nextDept !== oldDept;
    if (revokeSessions) {
      target.TokenVersion = toInt_(target.TokenVersion, 1) + 1;
    }

    target.UpdatedAt = now;
    updateSheetRow_(SHEET_NAMES.USERS, target._rowIndex, target);

    var statusChanged = nextStatus !== oldStatus;
    if (statusChanged && (nextStatus === 'active' || nextStatus === 'suspended')) {
      createInAppNotification_(
        target.UserID,
        'account_status',
        nextStatus === 'active' ? 'บัญชีของคุณได้รับการอนุมัติแล้ว' : 'บัญชีถูกระงับการใช้งาน',
        nextStatus === 'active'
          ? 'ผู้ดูแลระบบได้อนุมัติบัญชีของคุณเรียบร้อยแล้ว'
          : 'บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ',
        ''
      );
      deferredJobs.push({
        type: 'account_status',
        user: target,
        newStatus: nextStatus
      });
    }

    var actionType = statusChanged ? 'user_status' : (nextRole !== oldRole ? 'role_change' : 'dept_change');
    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: target.UserID,
      targetName: target.Nickname || target.FullName,
      departmentId: target.DepartmentID,
      actionType: actionType,
      summary: 'ปรับปรุงข้อมูลผู้ใช้ ' + (target.Nickname || target.FullName)
        + ' (สถานะ: ' + nextStatus + ', บทบาท: ' + nextRole + ', นับกำลังคน: ' + (toBool_(target.CountsInHeadcount) ? 'ใช่' : 'ไม่') + ')',
      meta: { oldStatus: oldStatus, nextStatus: nextStatus, oldRole: oldRole, nextRole: nextRole, oldDept: oldDept, nextDept: nextDept }
    });

    invalidateUserCache_(target.UserID);
    bumpCalEpoch_();
    return target;
  }, 15000);

  dispatchDeferredNotificationJobs_(deferredJobs, orgName);
  return { user: userRowToDto_(updatedUser) };
}

/* =========================================================================
 * 25. admin.users.resetPassword
 * ========================================================================= */

function handleAdminUsersResetPassword_(token, payload) {
  var actor = requireAuth_(token, ['admin']);
  var p = payload || {};
  var targetUserId = String(pickPayload_(p, 'userId', 'user_id', '')).trim();
  var rawTemp = String(p.temporaryPassword || p.tempPassword || p.newPassword || '').trim();

  if (!targetUserId) {
    throw createError_('VALIDATION_ERROR', 'กรุณาระบุรหัสผู้ใช้งาน');
  }

  var generated = false;
  var newPassword = rawTemp;
  if (!newPassword) {
    newPassword = 'Wela' + randomHex_(4);
    generated = true;
  }
  var pwdCheck = validatePasswordStrength_(newPassword);
  if (!pwdCheck.ok) throw createError_(pwdCheck.code, pwdCheck.message);

  var targetUser = withScriptLock_(function() {
    var users = readSheetRows_(SHEET_NAMES.USERS);
    var target = null;
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].UserID) === targetUserId) {
        target = users[i];
        break;
      }
    }
    if (!target) throw createError_('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้งาน');

    var salt = randomHex_(16);
    target.PasswordSalt = salt;
    target.PasswordHash = hashPassword_(newPassword, salt);
    target.TokenVersion = toInt_(target.TokenVersion, 1) + 1;
    target.UpdatedAt = nowIso_();
    updateSheetRow_(SHEET_NAMES.USERS, target._rowIndex, target);

    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: target.UserID,
      targetName: target.Nickname || target.FullName,
      departmentId: target.DepartmentID,
      actionType: 'password_reset',
      summary: 'ผู้ดูแลระบบรีเซ็ตรหัสผ่านให้ผู้ใช้ ' + (target.Nickname || target.FullName) + ' และยกเลิกเซสชันเก่าทั้งหมด',
      meta: { byAdmin: true }
    });

    invalidateUserCache_(target.UserID);
    return target;
  }, 15000);

  return {
    userId: String(targetUser.UserID),
    reset: true,
    temporaryPassword: generated ? newPassword : null,
    message: 'รีเซ็ตรหัสผ่านเรียบร้อยแล้ว และยกเลิกการเข้าสู่ระบบเดิมของอุปกรณ์ทั้งหมด'
  };
}

/* =========================================================================
 * 26. admin.departments.save
 * ========================================================================= */

function handleAdminDepartmentsSave_(token, payload) {
  var actor = requireAuth_(token, ['admin']);
  var p = payload || {};
  var deptId = String(pickPayload_(p, 'departmentId', 'department_id', '')).trim();
  var name = String(p.name || '').trim();
  var code = String(p.code || '').trim().toUpperCase();

  if (!name || name.length < 2) {
    throw createError_('VALIDATION_ERROR', 'กรุณากรอกชื่อกลุ่มงานอย่างน้อย 2 ตัวอักษร');
  }

  return withScriptLock_(function() {
    var depts = readSheetRows_(SHEET_NAMES.DEPARTMENTS);
    var now = nowIso_();
    var target = deptId ? findDepartmentById_(depts, deptId) : null;

    if (target) {
      target.Name = name;
      if (code) target.Code = code;
      if (typeof p.isActive !== 'undefined') target.IsActive = toBool_(p.isActive);
      if (typeof p.sortOrder !== 'undefined') target.SortOrder = toInt_(p.sortOrder, target.SortOrder);
      updateSheetRow_(SHEET_NAMES.DEPARTMENTS, target._rowIndex, target);
    } else {
      target = {
        DepartmentID: generateId_('dept'),
        Name: name,
        Code: code || ('DEPT' + (depts.length + 1)),
        IsActive: typeof p.isActive === 'undefined' ? true : toBool_(p.isActive),
        QuotaConfigured: false,
        SortOrder: typeof p.sortOrder !== 'undefined' ? toInt_(p.sortOrder, (depts.length + 1) * 10) : (depts.length + 1) * 10,
        CreatedAt: now
      };
      appendSheetRow_(SHEET_NAMES.DEPARTMENTS, target);
      depts.push(target);
    }

    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: '',
      targetName: target.Name,
      departmentId: target.DepartmentID,
      actionType: 'dept_change',
      summary: (deptId ? 'แก้ไขกลุ่มงาน ' : 'เพิ่มกลุ่มงานใหม่ ') + '"' + target.Name + '"',
      meta: { departmentId: target.DepartmentID, code: target.Code, isActive: toBool_(target.IsActive) }
    });

    cacheRemoveChunked_(cacheKey_('depts', []));
    bumpCalEpoch_();

    depts.sort(function(a, b) {
      return toInt_(a.SortOrder, 999) - toInt_(b.SortOrder, 999);
    });

    return {
      department: deptRowToDto_(target),
      departments: depts.map(deptRowToDto_)
    };
  }, 15000);
}

/* =========================================================================
 * 27. admin.categories.save
 * ========================================================================= */

function handleAdminCategoriesSave_(token, payload) {
  var actor = requireAuth_(token, ['admin']);
  var p = payload || {};
  var categoryId = String(pickPayload_(p, 'categoryId', 'category_id', '')).trim();
  var rawDeptId = String(pickPayload_(p, 'departmentId', 'department_id', '')).trim();
  var departmentId = rawDeptId === 'ALL' ? '' : rawDeptId;
  var resetToDefault = toBool_(pickPayload_(p, 'resetToDefault', 'reset_to_default', false));

  if (resetToDefault && !categoryId) {
    throw createError_('VALIDATION_ERROR', 'กรุณาระบุรหัสประเภทที่ต้องการคืนค่าเริ่มต้น');
  }

  return withScriptLock_(function() {
    if (departmentId) {
      var depts = readSheetRows_(SHEET_NAMES.DEPARTMENTS);
      if (!findDepartmentById_(depts, departmentId)) {
        throw createError_('NOT_FOUND', 'ไม่พบข้อมูลกลุ่มงานที่เลือก');
      }
    }

    var cats = readSheetRows_(SHEET_NAMES.CATEGORIES);
    var target = null;
    if (categoryId) {
      for (var i = 0; i < cats.length; i++) {
        if (String(cats[i].CategoryID) === categoryId) {
          target = cats[i];
          break;
        }
      }
    }

    if (resetToDefault) {
      if (target && !String(target.DepartmentID || '').trim() && departmentId) {
        var ovLookupId = String(target.CategoryID) + '__' + departmentId;
        for (var ri = 0; ri < cats.length; ri++) {
          if (
            String(cats[ri].CategoryID) === ovLookupId ||
            (String(cats[ri].DepartmentID || '').trim() === departmentId &&
             String(cats[ri].BaseCategoryID || '').trim() === String(target.CategoryID))
          ) {
            target = cats[ri];
            break;
          }
        }
      }
      if (!target) {
        throw createError_('NOT_FOUND', 'ไม่พบประเภทรายการที่ต้องการคืนค่าเริ่มต้น');
      }
      var targetDept = String(target.DepartmentID || '').trim();
      var targetBase = String(target.BaseCategoryID || '').trim();
      if (!targetDept || !targetBase) {
        throw createError_('VALIDATION_ERROR', 'รายการนี้ไม่ใช่การปรับแต่งเฉพาะกลุ่มงาน จึงไม่สามารถคืนค่าเริ่มต้นได้');
      }
      if (departmentId && targetDept !== departmentId) {
        throw createError_('FORBIDDEN', 'ไม่สามารถคืนค่าเริ่มต้นประเภทรายการของกลุ่มงานอื่นได้');
      }

      var remaining = [];
      var baseRow = null;
      for (var r = 0; r < cats.length; r++) {
        if (String(cats[r].CategoryID) === String(target.CategoryID)) continue;
        remaining.push(cats[r]);
        if (String(cats[r].CategoryID) === targetBase) {
          baseRow = cats[r];
        }
      }
      replaceSheetRows_(SHEET_NAMES.CATEGORIES, remaining);

      var effResetDept = departmentId || targetDept;
      appendAuditLog_({
        actorUserId: actor.UserID,
        actorName: actor.Nickname || actor.FullName,
        targetUserId: '',
        targetName: target.Name,
        departmentId: effResetDept,
        actionType: 'type_change',
        summary: 'คืนค่าเริ่มต้นประเภทรายการ "' + target.Name + '" (' + target.GroupType + ')',
        meta: {
          categoryId: target.CategoryID,
          baseCategoryId: targetBase,
          departmentId: effResetDept,
          resetToDefault: true
        }
      });

      cacheRemoveChunked_(cacheKey_('cats', []));
      bumpCalEpoch_();

      remaining.sort(function(a, b) {
        return toInt_(a.SortOrder, 999) - toInt_(b.SortOrder, 999);
      });

      return {
        reset: true,
        category: baseRow ? categoryRowToDto_(baseRow) : null,
        categories: remaining.map(categoryRowToDto_),
        departmentId: effResetDept
      };
    }

    if (categoryId && !target) {
      throw createError_('NOT_FOUND', 'ไม่พบประเภทรายการที่ต้องการแก้ไข');
    }

    var hasName = typeof p.name !== 'undefined';
    var hasShortLabel = typeof p.shortLabel !== 'undefined' || typeof p.short_label !== 'undefined';
    var hasTimeRange = typeof p.timeRange !== 'undefined' || typeof p.time_range !== 'undefined';
    var hasDayRule = typeof p.dayRule !== 'undefined' || typeof p.day_rule !== 'undefined';
    var hasCountsHolidays = typeof pickPayload_(p, 'countsHolidays', 'counts_holidays', undefined) !== 'undefined';
    var hasAllowHalfDay = typeof pickPayload_(p, 'allowHalfDay', 'allow_half_day', undefined) !== 'undefined';
    var hasConsumesQuota = typeof pickPayload_(p, 'consumesQuota', 'consumes_quota', undefined) !== 'undefined';
    var hasColorToken = typeof p.colorToken === 'string' && Boolean(p.colorToken.trim());
    var hasIsActive = typeof p.isActive !== 'undefined';
    var hasSortOrder = typeof p.sortOrder !== 'undefined';

    var groupType = String(pickPayload_(p, 'groupType', 'group_type', target ? target.GroupType : '')).trim().toLowerCase();
    var name = hasName ? String(p.name || '').trim() : (target ? String(target.Name || '').trim() : '');
    var rawShort = hasShortLabel ? String(pickPayload_(p, 'shortLabel', 'short_label', '')).trim() : (target ? String(target.ShortLabel || '').trim() : '');
    var shortLabel = rawShort || name.slice(0, 12);
    var timeRange = hasTimeRange ? String(pickPayload_(p, 'timeRange', 'time_range', '')).trim() : (target ? String(target.TimeRange || '').trim() : '');
    var dayRule = hasDayRule ? String(pickPayload_(p, 'dayRule', 'day_rule', 'all')).trim().toLowerCase() : (target ? String(target.DayRule || 'all').trim().toLowerCase() : 'all');

    if (groupType !== 'shift' && groupType !== 'leave' && groupType !== 'duty') {
      throw createError_('VALIDATION_ERROR', 'หมวดหมู่ต้องเป็น shift, leave หรือ duty เท่านั้น');
    }
    if (!name) {
      throw createError_('VALIDATION_ERROR', 'กรุณากรอกชื่อรายการ');
    }
    if (dayRule !== 'workday' && dayRule !== 'holiday' && dayRule !== 'all') {
      throw createError_('VALIDATION_ERROR', 'เงื่อนไขวัน (dayRule) ต้องเป็น workday, holiday หรือ all');
    }

    var savedRow = null;
    var actionVerb = 'แก้ไขประเภทรายการ ';

    if (target) {
      var existingDept = String(target.DepartmentID || '').trim();
      if (!existingDept && departmentId !== '') {
        // Editing a global row inside a department context: NEVER mutate the global row!
        var overrideId = String(target.CategoryID) + '__' + departmentId;
        var overrideRow = null;
        for (var oi = 0; oi < cats.length; oi++) {
          var cr = cats[oi];
          if (
            String(cr.CategoryID) === overrideId ||
            (String(cr.DepartmentID || '').trim() === departmentId &&
             String(cr.BaseCategoryID || '').trim() === String(target.CategoryID))
          ) {
            overrideRow = cr;
            break;
          }
        }

        var seed = overrideRow || target;
        var effGroup = String(target.GroupType || groupType).trim().toLowerCase();
        var ovData = {
          CategoryID: overrideRow ? String(overrideRow.CategoryID) : overrideId,
          GroupType: String(target.GroupType),
          Name: hasName ? name : String(seed.Name || ''),
          ShortLabel: hasShortLabel ? shortLabel : String(seed.ShortLabel || ''),
          TimeRange: hasTimeRange ? timeRange : String(seed.TimeRange || ''),
          DayRule: hasDayRule ? dayRule : String(seed.DayRule || 'all'),
          CountsHolidays: hasCountsHolidays ? toBool_(pickPayload_(p, 'countsHolidays', 'counts_holidays', false)) : toBool_(seed.CountsHolidays),
          AllowHalfDay: effGroup === 'shift' ? false : (hasAllowHalfDay ? toBool_(pickPayload_(p, 'allowHalfDay', 'allow_half_day', false)) : toBool_(seed.AllowHalfDay)),
          ConsumesQuota: effGroup === 'duty' ? false : (hasConsumesQuota ? toBool_(pickPayload_(p, 'consumesQuota', 'consumes_quota', false)) : toBool_(seed.ConsumesQuota)),
          ColorToken: hasColorToken ? p.colorToken.trim() : String(seed.ColorToken || ''),
          IsActive: hasIsActive ? toBool_(p.isActive) : toBool_(seed.IsActive),
          SortOrder: hasSortOrder ? toInt_(p.sortOrder, toInt_(seed.SortOrder, 999)) : toInt_(seed.SortOrder, 999),
          IsSystemDefault: toBool_(target.IsSystemDefault),
          DepartmentID: departmentId,
          BaseCategoryID: String(target.CategoryID)
        };

        if (overrideRow) {
          for (var ok in ovData) {
            if (Object.prototype.hasOwnProperty.call(ovData, ok)) {
              overrideRow[ok] = ovData[ok];
            }
          }
          updateSheetRow_(SHEET_NAMES.CATEGORIES, overrideRow._rowIndex, overrideRow);
          savedRow = overrideRow;
        } else {
          appendSheetRow_(SHEET_NAMES.CATEGORIES, ovData);
          cats.push(ovData);
          savedRow = ovData;
        }
      } else {
        if (existingDept && departmentId && existingDept !== departmentId) {
          throw createError_('FORBIDDEN', 'ไม่สามารถแก้ไขประเภทรายการของกลุ่มงานอื่นได้');
        }
        var targetGroup = String(target.GroupType || groupType).trim().toLowerCase();
        if (hasName) target.Name = name;
        if (hasShortLabel || hasName) target.ShortLabel = hasShortLabel ? shortLabel : (String(target.ShortLabel || '').trim() || name.slice(0, 12));
        if (hasTimeRange) target.TimeRange = timeRange;
        if (hasDayRule) target.DayRule = dayRule;
        if (hasCountsHolidays) {
          target.CountsHolidays = toBool_(pickPayload_(p, 'countsHolidays', 'counts_holidays', false));
        }
        if (hasAllowHalfDay) {
          target.AllowHalfDay = targetGroup === 'shift' ? false : toBool_(pickPayload_(p, 'allowHalfDay', 'allow_half_day', false));
        }
        if (hasConsumesQuota) {
          target.ConsumesQuota = targetGroup === 'duty' ? false : toBool_(pickPayload_(p, 'consumesQuota', 'consumes_quota', false));
        }
        if (hasColorToken) {
          target.ColorToken = p.colorToken.trim();
        }
        if (hasIsActive) {
          target.IsActive = toBool_(p.isActive);
        }
        if (hasSortOrder) {
          target.SortOrder = toInt_(p.sortOrder, target.SortOrder);
        }
        target.DepartmentID = existingDept;
        target.BaseCategoryID = String(target.BaseCategoryID || '').trim();
        updateSheetRow_(SHEET_NAMES.CATEGORIES, target._rowIndex, target);
        savedRow = target;
      }
    } else {
      actionVerb = 'เพิ่มประเภทรายการใหม่ ';
      savedRow = {
        CategoryID: groupType + '_' + randomHex_(4),
        GroupType: groupType,
        Name: name,
        ShortLabel: shortLabel,
        TimeRange: timeRange,
        DayRule: dayRule,
        CountsHolidays: toBool_(pickPayload_(p, 'countsHolidays', 'counts_holidays', false)),
        AllowHalfDay: groupType === 'shift' ? false : toBool_(pickPayload_(p, 'allowHalfDay', 'allow_half_day', false)),
        ConsumesQuota: groupType === 'duty' ? false : toBool_(pickPayload_(p, 'consumesQuota', 'consumes_quota', groupType === 'shift')),
        ColorToken: String(p.colorToken || (groupType + '-custom')).trim(),
        IsActive: typeof p.isActive === 'undefined' ? true : toBool_(p.isActive),
        SortOrder: typeof p.sortOrder !== 'undefined' ? toInt_(p.sortOrder, (cats.length + 1) * 10) : (cats.length + 1) * 10,
        IsSystemDefault: false,
        DepartmentID: departmentId,
        BaseCategoryID: ''
      };
      appendSheetRow_(SHEET_NAMES.CATEGORIES, savedRow);
      cats.push(savedRow);
    }

    var effDeptId = departmentId || String(savedRow.DepartmentID || '');
    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: '',
      targetName: savedRow.Name,
      departmentId: effDeptId,
      actionType: 'type_change',
      summary: actionVerb + '"' + savedRow.Name + '" (' + savedRow.GroupType + ')' + (effDeptId ? ' [กลุ่มงาน ' + effDeptId + ']' : ''),
      meta: {
        categoryId: savedRow.CategoryID,
        baseCategoryId: String(savedRow.BaseCategoryID || ''),
        departmentId: effDeptId,
        groupType: savedRow.GroupType,
        consumesQuota: toBool_(savedRow.ConsumesQuota),
        isActive: toBool_(savedRow.IsActive)
      }
    });

    cacheRemoveChunked_(cacheKey_('cats', []));
    bumpCalEpoch_();

    cats.sort(function(a, b) {
      return toInt_(a.SortOrder, 999) - toInt_(b.SortOrder, 999);
    });

    return {
      category: categoryRowToDto_(savedRow),
      categories: cats.map(categoryRowToDto_),
      departmentId: effDeptId
    };
  }, 15000);
}

/* =========================================================================
 * 28. admin.holidays.save (Always Stamps Source = 'admin' — Sync-Protected!)
 * ========================================================================= */

function handleAdminHolidaysSave_(token, payload) {
  var actor = requireAuth_(token, ['admin']);
  var p = payload || {};
  var holidayId = String(pickPayload_(p, 'holidayId', 'holiday_id', '')).trim();
  var date = normalizeDateIso_(p.date);
  var title = String(p.title || '').trim();
  var holidayKind = String(pickPayload_(p, 'holidayKind', 'holiday_kind', 'public_holiday')).trim().toLowerCase();
  var isDelete = toBool_(p.delete);

  if (!isDelete) {
    if (!date || date < MIN_CALENDAR_DATE) {
      throw createError_('VALIDATION_ERROR', 'วันที่วันหยุดต้องไม่น้อยกว่า ' + MIN_CALENDAR_DATE);
    }
    if (!title) {
      throw createError_('VALIDATION_ERROR', 'กรุณากรอกชื่อวันหยุดหรือวันสำคัญ');
    }
    if (holidayKind !== 'public_holiday' && holidayKind !== 'observance') {
      throw createError_('VALIDATION_ERROR', 'ประเภทวันต้องเป็น public_holiday หรือ observance');
    }
  }

  return withScriptLock_(function() {
    var rows = readSheetRows_(SHEET_NAMES.HOLIDAYS);
    var now = nowIso_();
    var target = null;

    if (holidayId) {
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].HolidayID) === holidayId) {
          target = rows[i];
          break;
        }
      }
    }

    if (isDelete) {
      if (!target) throw createError_('NOT_FOUND', 'ไม่พบรายการวันหยุดที่ต้องการลบ');
      // Soft-deactivate and mark Source='admin' so Google Sync won't re-add an unwanted entry!
      target.IsActive = false;
      target.Source = 'admin';
      target.UpdatedBy = actor.UserID;
      target.UpdatedAt = now;
      updateSheetRow_(SHEET_NAMES.HOLIDAYS, target._rowIndex, target);
    } else {
      var nonWork = typeof pickPayload_(p, 'isNonWorkingDay', 'is_non_working_day', undefined) !== 'undefined'
        ? toBool_(pickPayload_(p, 'isNonWorkingDay', 'is_non_working_day', holidayKind === 'public_holiday'))
        : (holidayKind === 'public_holiday');
      var isActive = typeof p.isActive === 'undefined' ? true : toBool_(p.isActive);

      if (target) {
        target.Date = date;
        target.Title = title;
        target.HolidayKind = holidayKind;
        target.IsNonWorkingDay = nonWork;
        target.Source = 'admin'; // Permanently protected from Google Sync overwrite!
        target.IsActive = isActive;
        target.UpdatedBy = actor.UserID;
        target.UpdatedAt = now;
        updateSheetRow_(SHEET_NAMES.HOLIDAYS, target._rowIndex, target);
      } else {
        target = {
          HolidayID: generateId_('hol'),
          Date: date,
          Title: title,
          HolidayKind: holidayKind,
          IsNonWorkingDay: nonWork,
          Source: 'admin',
          IsActive: isActive,
          UpdatedBy: actor.UserID,
          UpdatedAt: now
        };
        appendSheetRow_(SHEET_NAMES.HOLIDAYS, target);
        rows.push(target);
      }
    }

    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: '',
      targetName: target.Title,
      departmentId: '',
      actionType: 'holiday_change',
      summary: (isDelete ? 'ปิดการใช้งานวันหยุด ' : 'บันทึกวันหยุดพิเศษ (Admin) ') + '"' + target.Title + '" วันที่ ' + formatThaiDateLabel_(target.Date),
      meta: { holidayId: target.HolidayID, date: target.Date, holidayKind: target.HolidayKind, isNonWorkingDay: toBool_(target.IsNonWorkingDay), source: 'admin' }
    });

    bumpCalEpoch_();

    rows.sort(function(a, b) {
      return a.Date < b.Date ? -1 : (a.Date > b.Date ? 1 : 0);
    });

    return {
      holiday: holidayRowToDto_(target),
      holidays: rows.filter(function(r) { return toBool_(r.IsActive); }).map(holidayRowToDto_)
    };
  }, 15000);
}

/* =========================================================================
 * 29. admin.holidays.syncNow
 * ========================================================================= */

function handleAdminHolidaysSyncNow_(token, payload) {
  var actor = requireAuth_(token, ['admin']);
  var res = syncThaiHolidays_(actor.Nickname || actor.FullName);
  if (!res || !res.ok) {
    throw createError_(
      'INTERNAL_ERROR',
      (res && res.error) || 'ไม่สามารถดึงข้อมูลวันหยุดจาก Google Calendar ได้ชั่วคราว (คงข้อมูลวันหยุดเดิมไว้ครบถ้วน)'
    );
  }

  withScriptLock_(function() {
    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actor.Nickname || actor.FullName,
      targetUserId: '',
      targetName: 'Google Thai Holidays',
      departmentId: '',
      actionType: 'holiday_change',
      summary: 'ซิงก์ปฏิทินวันหยุดไทยด้วยตนเอง (เพิ่ม ' + res.addedCount + ', อัปเดต ' + res.updatedCount + ', คงรายการ Admin ' + res.preservedAdminCount + ' รายการ)',
      meta: res
    });
  }, 15000);

  return {
    synced: true,
    addedCount: res.addedCount,
    updatedCount: res.updatedCount,
    preservedAdminCount: res.preservedAdminCount,
    totalCount: res.totalCount,
    lastHolidaySync: res.lastHolidaySync
  };
}

/* =========================================================================
 * 30. admin.settings.get (NEVER Exposes Raw Telegram Bot Token!)
 * ========================================================================= */

function buildAdminSettingsDto_() {
  var settings = getSettingsMap_(false);
  var rawTgToken = getScriptProp_(PROP_KEYS.TELEGRAM_BOT_TOKEN, '');
  return {
    orgName: settings.org_name || '',
    emailNotifyEnabled: settings.email_notify_enabled !== 'false',
    telegramEnabled: getScriptProp_(PROP_KEYS.TELEGRAM_ENABLED, 'false') === 'true',
    telegramChatId: getScriptProp_(PROP_KEYS.TELEGRAM_CHAT_ID, ''),
    hasTelegramToken: Boolean(rawTgToken),
    lastHolidaySync: getScriptProp_(PROP_KEYS.LAST_HOLIDAY_SYNC, ''),
    emailQuotaRemaining: getEmailQuotaRemaining_(),
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    minCalendarDate: settings.min_calendar_date || MIN_CALENDAR_DATE
  };
}

function handleAdminSettingsGet_(token, payload) {
  requireAuth_(token, ['admin']);
  return buildAdminSettingsDto_();
}

/* =========================================================================
 * 31. admin.settings.save
 * ========================================================================= */

function handleAdminSettingsSave_(token, payload) {
  var actor = requireAuth_(token, ['admin']);
  var p = payload || {};
  var actorName = actor.Nickname || actor.FullName;

  withScriptLock_(function() {
    var orgName = pickPayload_(p, 'orgName', 'org_name', undefined);
    if (typeof orgName === 'string' && orgName.trim()) {
      setSettingValue_('org_name', orgName.trim(), actorName);
    }

    var emailEnabled = pickPayload_(p, 'emailNotifyEnabled', 'email_notify_enabled', undefined);
    if (typeof emailEnabled !== 'undefined') {
      setSettingValue_('email_notify_enabled', toBool_(emailEnabled) ? 'true' : 'false', actorName);
    }

    var tgEnabled = pickPayload_(p, 'telegramEnabled', 'telegram_enabled', undefined);
    if (typeof tgEnabled !== 'undefined') {
      setScriptProp_(PROP_KEYS.TELEGRAM_ENABLED, toBool_(tgEnabled) ? 'true' : 'false');
    }

    var tgChatId = pickPayload_(p, 'telegramChatId', 'telegram_chat_id', undefined);
    if (typeof tgChatId === 'string') {
      setScriptProp_(PROP_KEYS.TELEGRAM_CHAT_ID, tgChatId.trim());
    }

    var clearToken = toBool_(pickPayload_(p, 'clearTelegramToken', 'clear_telegram_token', false));
    var newTgToken = String(pickPayload_(p, 'telegramBotToken', 'telegram_bot_token', '')).trim();
    if (clearToken) {
      deleteScriptProp_(PROP_KEYS.TELEGRAM_BOT_TOKEN);
    } else if (newTgToken) {
      // Only overwrite stored Bot Token when admin explicitly submits a non-empty new token
      setScriptProp_(PROP_KEYS.TELEGRAM_BOT_TOKEN, newTgToken);
    }

    appendAuditLog_({
      actorUserId: actor.UserID,
      actorName: actorName,
      targetUserId: '',
      targetName: 'System Settings',
      departmentId: '',
      actionType: 'settings_change',
      summary: 'บันทึกการตั้งค่าองค์กรและช่องทางการแจ้งเตือน',
      meta: {
        emailNotifyEnabled: typeof emailEnabled !== 'undefined' ? toBool_(emailEnabled) : undefined,
        telegramEnabled: typeof tgEnabled !== 'undefined' ? toBool_(tgEnabled) : undefined,
        telegramTokenUpdated: Boolean(newTgToken || clearToken)
      }
    });

    cacheRemoveChunked_(cacheKey_('settings', []));
    bumpCalEpoch_();
  }, 15000);

  return buildAdminSettingsDto_();
}

/* =========================================================================
 * 32. admin.settings.testNotify (Runs OUTSIDE ScriptLock)
 * ========================================================================= */

function handleAdminSettingsTestNotify_(token, payload) {
  var actor = requireAuth_(token, ['admin']);
  var p = payload || {};
  var channel = String(p.channel || 'both').trim().toLowerCase();
  var targetEmail = normalizeEmail_(p.email || p.targetEmail || actor.Email);
  var orgName = getSettingsMap_(false).org_name || 'Wela';

  var emailResult = { skipped: true };
  var telegramResult = { skipped: true };

  if (channel === 'email' || channel === 'both') {
    var html = buildWelaEmailHtml_(
      'ทดสอบการส่งอีเมลแจ้งเตือน',
      'สวัสดีคุณ' + (actor.Nickname || actor.FullName),
      ['ระบบ Wela สามารถส่งอีเมลแจ้งเตือน HTML ผ่าน Google Apps Script MailApp ได้ตามปกติ'],
      '<strong>ผู้ทดสอบ:</strong> ' + escapeHtml_(actor.FullName) + '<br><strong>เวลา:</strong> ' + escapeHtml_(nowIso_()),
      orgName
    );
    emailResult = sendWelaEmail_(
      targetEmail,
      '[Wela] ทดสอบการส่งอีเมลแจ้งเตือนสำเร็จ',
      html,
      'ทดสอบการส่งอีเมลแจ้งเตือนจากระบบ Wela สำเร็จ',
      { forceSend: true, orgName: orgName }
    );
  }

  if (channel === 'telegram' || channel === 'both') {
    var tgHtml = '<b>[Wela] ทดสอบการแจ้งเตือน Telegram สำเร็จ</b>\n'
      + 'หน่วยงาน: ' + escapeHtml_(orgName) + '\n'
      + 'ผู้ทดสอบ: ' + escapeHtml_(actor.Nickname || actor.FullName);
    telegramResult = sendTelegramHtml_(tgHtml, null, null, true);
  }

  return {
    email: emailResult,
    telegram: telegramResult,
    emailQuotaRemaining: getEmailQuotaRemaining_()
  };
}
