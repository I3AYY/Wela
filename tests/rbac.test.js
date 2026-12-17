/**
 * Wela v1.1.0 — Unit Tests for Auth Security, Department Isolation, RBAC & Per-Department Categories
 * Directly tests gas/03_Auth_Security.gs, gas/02_Utils_Cache.gs, gas/04_QueueEngine.gs & js/mockApi.js
 *
 * Run: node --test tests/rbac.test.js
 */

'use strict';

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const auth = require('../gas/03_Auth_Security.gs');
const cacheUtils = require('../gas/02_Utils_Cache.gs');
const qe = require('../gas/04_QueueEngine.gs');
let mockApi;

before(async () => {
  const mockUrl = pathToFileURL(path.resolve(__dirname, '../js/mockApi.js')).href;
  mockApi = await import(mockUrl);
});

const TEST_PEPPER = 'test-pepper-64-hex-chars-0123456789abcdef0123456789abcdef012345';
const TEST_SECRET = 'test-secret-64-hex-chars-fedcba9876543210fedcba9876543210fedcba';

const ADMIN_USER = {
  UserID: 'u_admin',
  DepartmentID: 'dept_clinpath',
  Role: 'admin',
  Status: 'active',
  TokenVersion: 1,
};

const HEAD_CLINPATH = {
  UserID: 'u_head_clinpath',
  DepartmentID: 'dept_clinpath',
  Role: 'head',
  Status: 'active',
  TokenVersion: 2,
};

const STAFF_CLINPATH = {
  UserID: 'u_clinpath_01',
  DepartmentID: 'dept_clinpath',
  Role: 'staff',
  Status: 'active',
  TokenVersion: 3,
};

const STAFF_ANATPATH = {
  UserID: 'u_anatpath_01',
  DepartmentID: 'dept_anatpath',
  Role: 'staff',
  Status: 'active',
  TokenVersion: 1,
};

describe('Auth Security — Password Hashing & Stateless 30-Day HMAC Tokens', () => {
  it('enforces minimum 4-char password length and verifies salted HMAC-SHA256 hashes', () => {
    const tooShort = auth.validatePasswordStrength_('123');
    assert.equal(tooShort.ok, false);
    assert.equal(tooShort.code, 'VALIDATION_ERROR');

    assert.equal(auth.validatePasswordStrength_('1234').ok, true);
    assert.equal(auth.validatePasswordStrength_('wela2570!').ok, true);

    const hash = auth.hashPassword_('LabSecure2570!', 'salt_abc', TEST_PEPPER);
    assert.equal(hash.length, 64);
    assert.equal(auth.verifyPassword_('LabSecure2570!', 'salt_abc', hash, TEST_PEPPER), true);
    assert.equal(auth.verifyPassword_('WrongPassword!', 'salt_abc', hash, TEST_PEPPER), false);
    assert.equal(auth.verifyPassword_('LabSecure2570!', 'wrong_salt', hash, TEST_PEPPER), false);
  });

  it('signs and verifies 30-day tokens, rejecting tampered signatures and expired tokens', () => {
    const nowMs = Date.UTC(2027, 0, 10, 0, 0, 0);
    const token = auth.signToken_(STAFF_CLINPATH, TEST_SECRET, nowMs);

    const okRes = auth.verifyToken_(token, TEST_SECRET, nowMs + 1000);
    assert.equal(okRes.valid, true);
    assert.equal(okRes.payload.uid, 'u_clinpath_01');
    assert.equal(okRes.payload.tv, 3);

    // Tampered token rejected
    const [body, sig] = token.split('.');
    const tampered = `${body}.${sig.slice(0, -1)}${sig.endsWith('0') ? '1' : '0'}`;
    assert.equal(auth.verifyToken_(tampered, TEST_SECRET, nowMs + 1000).valid, false);

    // Wrong secret rejected
    assert.equal(auth.verifyToken_(token, 'wrong-secret', nowMs + 1000).valid, false);

    // Expired after 30 days + 1 second
    const expiredMs = nowMs + (30 * 24 * 60 * 60 + 1) * 1000;
    const expRes = auth.verifyToken_(token, TEST_SECRET, expiredMs);
    assert.equal(expRes.valid, false);
    assert.equal(expRes.reason, 'EXPIRED');
  });

  it('rejects pending/suspended accounts and stale TokenVersion in validateSessionUser_', () => {
    const nowMs = Date.UTC(2027, 0, 10);
    const token = auth.signToken_(STAFF_CLINPATH, TEST_SECRET, nowMs);
    const payload = auth.verifyToken_(token, TEST_SECRET, nowMs + 1000).payload;

    // Active + matching TokenVersion passes
    assert.equal(auth.validateSessionUser_(payload, STAFF_CLINPATH).ok, true);

    // Pending user blocked
    const pendingRes = auth.validateSessionUser_(payload, { ...STAFF_CLINPATH, Status: 'pending' });
    assert.equal(pendingRes.ok, false);
    assert.equal(pendingRes.reason, 'ACCOUNT_PENDING');

    // Suspended user blocked
    const suspRes = auth.validateSessionUser_(payload, { ...STAFF_CLINPATH, Status: 'suspended' });
    assert.equal(suspRes.ok, false);
    assert.equal(suspRes.reason, 'ACCOUNT_SUSPENDED');

    // Stale TokenVersion (e.g., password reset incremented TokenVersion 3 -> 4) rejected
    const staleRes = auth.validateSessionUser_(payload, { ...STAFF_CLINPATH, TokenVersion: 4 });
    assert.equal(staleRes.ok, false);
    assert.equal(staleRes.reason, 'TOKEN_REVOKED');
  });
});

describe('RBAC — Strict Non-Admin Department Isolation', () => {
  it('forces Staff and Head strictly to their own department regardless of requested payload', () => {
    assert.equal(auth.resolveScopedDepartment_(STAFF_CLINPATH, 'dept_anatpath'), 'dept_clinpath');
    assert.equal(auth.resolveScopedDepartment_(HEAD_CLINPATH, 'dept_anatpath'), 'dept_clinpath');
    assert.equal(auth.resolveScopedDepartment_(ADMIN_USER, 'dept_anatpath'), 'dept_anatpath');
    assert.equal(auth.resolveScopedDepartment_(ADMIN_USER, ''), 'dept_clinpath');
  });

  it('scopes Dashboard visibility by role (Admin: any, Head: own dept, Staff: self only)', () => {
    assert.deepEqual(auth.resolveDashboardScope_(ADMIN_USER, 'dept_anatpath', 'u_anatpath_01'), {
      departmentId: 'dept_anatpath',
      userId: 'u_anatpath_01',
    });
    assert.deepEqual(auth.resolveDashboardScope_(HEAD_CLINPATH, 'dept_anatpath', 'u_clinpath_01'), {
      departmentId: 'dept_clinpath',
      userId: 'u_clinpath_01',
    });
    assert.deepEqual(auth.resolveDashboardScope_(STAFF_CLINPATH, 'dept_anatpath', 'u_head_clinpath'), {
      departmentId: 'dept_clinpath',
      userId: 'u_clinpath_01',
    });
  });
});

describe('RBAC — Backdate Limit & Proxy Booking Scope', () => {
  const today = '2027-05-01';

  it('allows Staff self-booking up to 30 days backdate, blocks >30 days and blocks proxy booking', () => {
    // Exactly 30 days back: 2027-04-01 -> 2027-05-01 = 30 days -> ALLOWED
    assert.equal(auth.assertCanEditBooking_(STAFF_CLINPATH, STAFF_CLINPATH, '2027-04-01', today).ok, true);
    // Future date -> ALLOWED
    assert.equal(auth.assertCanEditBooking_(STAFF_CLINPATH, STAFF_CLINPATH, '2027-06-15', today).ok, true);

    // 31 days back: 2027-03-31 -> BLOCKED
    const tooOld = auth.assertCanEditBooking_(STAFF_CLINPATH, STAFF_CLINPATH, '2027-03-31', today);
    assert.equal(tooOld.ok, false);
    assert.equal(tooOld.code, 'FORBIDDEN');

    // Proxy booking by Staff for colleague in same dept -> BLOCKED
    const proxyDenied = auth.assertCanEditBooking_(STAFF_CLINPATH, HEAD_CLINPATH, '2027-05-10', today);
    assert.equal(proxyDenied.ok, false);
    assert.equal(proxyDenied.code, 'FORBIDDEN');
  });

  it('allows Head unlimited backdate & proxy within OWN dept, blocks OTHER dept; Admin unrestricted', () => {
    // Head self & proxy in own dept with 120-day backdate -> ALLOWED
    assert.equal(auth.assertCanEditBooking_(HEAD_CLINPATH, HEAD_CLINPATH, '2027-01-01', today).ok, true);
    assert.equal(auth.assertCanEditBooking_(HEAD_CLINPATH, STAFF_CLINPATH, '2027-01-01', today).ok, true);

    // Head proxy for member of OTHER department -> BLOCKED
    const crossDept = auth.assertCanEditBooking_(HEAD_CLINPATH, STAFF_ANATPATH, '2027-05-10', today);
    assert.equal(crossDept.ok, false);
    assert.equal(crossDept.code, 'FORBIDDEN');

    // Admin any user, any dept, unlimited backdate -> ALLOWED
    assert.equal(auth.assertCanEditBooking_(ADMIN_USER, STAFF_ANATPATH, '2027-01-01', today).ok, true);
  });
});

describe('RBAC — Audit Log Visibility & Quota Setup Gate', () => {
  const sampleLogs = [
    { LogID: 'L1', ActorUserID: 'u_admin', TargetUserID: 'u_clinpath_01', DepartmentID: 'dept_clinpath' },
    { LogID: 'L2', ActorUserID: 'u_head_clinpath', TargetUserID: 'u_clinpath_01', DepartmentID: 'dept_clinpath' },
    { LogID: 'L3', ActorUserID: 'u_clinpath_01', TargetUserID: 'u_clinpath_01', DepartmentID: 'dept_clinpath' },
    { LogID: 'L4', ActorUserID: 'u_anatpath_01', TargetUserID: 'u_anatpath_01', DepartmentID: 'dept_anatpath' },
  ];

  it('allows ONLY Admin to see all Audit Logs; Head and Staff see ONLY their own logs', () => {
    const adminLogs = auth.filterAuditLogsForUser_(ADMIN_USER, sampleLogs);
    assert.equal(adminLogs.length, 4);

    // Head sees L2 (actor=head), NOT L1 or L3 (staff's own logs in same dept) or L4!
    const headLogs = auth.filterAuditLogsForUser_(HEAD_CLINPATH, sampleLogs);
    assert.deepEqual(
      headLogs.map((l) => l.LogID),
      ['L2']
    );

    // Staff sees L1 (target=u_clinpath_01), L2 (target=u_clinpath_01), L3 (actor/target=u_clinpath_01), NOT L4
    const staffLogs = auth.filterAuditLogsForUser_(STAFF_CLINPATH, sampleLogs);
    assert.deepEqual(
      staffLogs.map((l) => l.LogID),
      ['L1', 'L2', 'L3']
    );
  });

  it('enforces Quota Setup Gate: blocks shift/leave when QuotaConfigured=false, exempts duty', () => {
    const unconfiguredDept = { DepartmentID: 'dept_new', QuotaConfigured: false };
    const configuredDept = { DepartmentID: 'dept_clinpath', QuotaConfigured: true };

    const shiftBlocked = auth.assertQuotaConfiguredGate_(unconfiguredDept, 'shift');
    assert.equal(shiftBlocked.ok, false);
    assert.equal(shiftBlocked.code, 'QUOTA_NOT_CONFIGURED');

    const leaveBlocked = auth.assertQuotaConfiguredGate_(unconfiguredDept, 'leave');
    assert.equal(leaveBlocked.ok, false);
    assert.equal(leaveBlocked.code, 'QUOTA_NOT_CONFIGURED');

    // Official Duty exempt from Quota Setup Gate
    const dutyAllowed = auth.assertQuotaConfiguredGate_(unconfiguredDept, 'duty');
    assert.equal(dutyAllowed.ok, true);

    assert.equal(auth.assertQuotaConfiguredGate_(configuredDept, 'shift').ok, true);
    assert.equal(auth.assertQuotaConfiguredGate_(configuredDept, 'leave').ok, true);
  });
});

describe('Demo Mock API (js/mockApi.js) — Dashboard Duty Separation, Role Scoping & Avatars', () => {
  it('enforces duty separation and Admin/Head/Staff role isolation on dashboard.getStats & audit.list', async () => {
    mockApi.resetDemoDatabase();
    const accounts = mockApi.getDemoRoleAccounts();
    const adminAcc = accounts.find((a) => a.role === 'admin');
    const headClinAcc = accounts.find((a) => a.userId === 'u_head_clinpath');
    const staffClinAcc = accounts.find((a) => a.userId === 'u_clinpath_01');

    // Admin querying dept_clinpath: duty strictly separated from leaveDaysConfirmed & leaveByCategory
    const adminStats = await mockApi.handleMockRpc('dashboard.getStats', adminAcc.token, {
      mode: 'fiscal',
      year: 2027,
      departmentId: 'dept_clinpath',
    });
    assert.equal(adminStats.ok, true);
    assert.equal(adminStats.data.departmentId, 'dept_clinpath');
    assert.equal(adminStats.data.department.code, 'CLINPATH');
    assert.ok(adminStats.data.totals.dutyDaysConfirmed > 0, 'Demo seed must include confirmed Official Duty days');
    assert.ok(adminStats.data.totals.leaveDaysConfirmed > 0, 'Demo seed must include confirmed Leave days');
    for (const u of adminStats.data.byUser) {
      for (const catKey of Object.keys(u.leaveByCategory || {})) {
        assert.ok(!catKey.startsWith('duty_'), `Official duty "${catKey}" must NEVER appear in leaveByCategory`);
      }
    }

    // Admin can switch to dept_anatpath (ANATPATH)
    const adminAnat = await mockApi.handleMockRpc('dashboard.getStats', adminAcc.token, {
      mode: 'fiscal',
      year: 2027,
      departmentId: 'dept_anatpath',
    });
    assert.equal(adminAnat.ok, true);
    assert.equal(adminAnat.data.departmentId, 'dept_anatpath');
    assert.equal(adminAnat.data.department.code, 'ANATPATH');

    // Head (CLINPATH) requesting dept_anatpath is forced strictly to dept_clinpath
    const headStats = await mockApi.handleMockRpc('dashboard.getStats', headClinAcc.token, {
      mode: 'fiscal',
      year: 2027,
      departmentId: 'dept_anatpath',
    });
    assert.equal(headStats.ok, true);
    assert.equal(headStats.data.departmentId, 'dept_clinpath');
    assert.ok(headStats.data.byUser.every((u) => u.departmentId === 'dept_clinpath'));

    // Staff (CLINPATH u_clinpath_01) requesting dept_anatpath & another user sees ONLY self
    const staffStats = await mockApi.handleMockRpc('dashboard.getStats', staffClinAcc.token, {
      mode: 'fiscal',
      year: 2027,
      departmentId: 'dept_anatpath',
      userId: 'u_head_clinpath',
    });
    assert.equal(staffStats.ok, true);
    assert.equal(staffStats.data.byUser.length, 1);
    assert.equal(staffStats.data.byUser[0].userId, 'u_clinpath_01');

    // Audit Log isolation: Head sees ONLY own logs (never unrelated teammate logs)
    const adminAudit = await mockApi.handleMockRpc('audit.list', adminAcc.token, {});
    const headAudit = await mockApi.handleMockRpc('audit.list', headClinAcc.token, {});
    const staffAudit = await mockApi.handleMockRpc('audit.list', staffClinAcc.token, {});
    assert.equal(adminAudit.ok, true);
    assert.equal(headAudit.ok, true);
    assert.equal(staffAudit.ok, true);
    assert.ok(adminAudit.data.logs.length >= headAudit.data.logs.length);
    for (const row of headAudit.data.logs) {
      assert.ok(
        row.actorUserId === headClinAcc.userId || row.targetUserId === headClinAcc.userId,
        'Head must only see Audit Logs where they are actor or target'
      );
    }
    for (const row of staffAudit.data.logs) {
      assert.ok(
        row.actorUserId === staffClinAcc.userId || row.targetUserId === staffClinAcc.userId,
        'Staff must only see Audit Logs where they are actor or target'
      );
    }

    // Demo avatars.getBatch returns real SVG DataURLs for 3 seeded staff members
    const avRes = await mockApi.handleMockRpc('avatars.getBatch', adminAcc.token, {
      userIds: ['u_head_clinpath', 'u_clinpath_01', 'u_clinpath_04'],
    });
    assert.equal(avRes.ok, true);
    for (const uid of ['u_head_clinpath', 'u_clinpath_01', 'u_clinpath_04']) {
      assert.ok(avRes.data.avatars[uid]?.dataUrl?.startsWith('data:image/svg+xml;base64,'));
      assert.ok(avRes.data.avatars[uid].dataUrl.length <= 2048);
    }
  });
});

describe('Per-Department Categories, Overrides, Reset & Quota Gate Isolation', () => {
  it('resolves GAS backend department category overrides & quotaScopeKey consistently', () => {
    const rows = [
      { CategoryID: 'shift_morning_blood', GroupType: 'shift', Name: 'เจาะเลือดเช้า', SortOrder: 10, IsActive: true, ConsumesQuota: true, DepartmentID: '', BaseCategoryID: '' },
      { CategoryID: 'shift_afternoon', GroupType: 'shift', Name: 'เวรบ่าย', SortOrder: 20, IsActive: true, ConsumesQuota: true, DepartmentID: '', BaseCategoryID: '' },
      { CategoryID: 'shift_morning_blood__dept_anatpath', GroupType: 'shift', Name: 'เจาะเลือดเช้า', SortOrder: 10, IsActive: false, ConsumesQuota: true, DepartmentID: 'dept_anatpath', BaseCategoryID: 'shift_morning_blood' },
      { CategoryID: 'shift_anat_gross', GroupType: 'shift', Name: 'เวรเตรียมชิ้นเนื้อด่วน', SortOrder: 35, IsActive: true, ConsumesQuota: true, DepartmentID: 'dept_anatpath', BaseCategoryID: '' },
    ];

    const clinResolved = cacheUtils.resolveCategoriesForDepartment_(rows, 'dept_clinpath');
    assert.deepEqual(
      clinResolved.map((r) => r.CategoryID),
      ['shift_morning_blood', 'shift_afternoon']
    );

    const anatResolved = cacheUtils.resolveCategoriesForDepartment_(rows, 'dept_anatpath');
    assert.deepEqual(
      anatResolved.map((r) => r.CategoryID),
      ['shift_morning_blood__dept_anatpath', 'shift_afternoon', 'shift_anat_gross']
    );
    assert.equal(anatResolved[0].IsActive, false);
    assert.equal(cacheUtils.effectiveCategoryScopeKey_(anatResolved[0]), 'shift_morning_blood');
    assert.equal(qe.getQuotaScopeKey_(anatResolved[0]), 'shift_morning_blood');
    assert.equal(cacheUtils.categoryRowToDto_(anatResolved[0]).quotaScopeKey, 'shift_morning_blood');
  });

  it('isolates custom dept categories, non-mutating global overrides, resetToDefault, Quota Gate & cross-dept booking guards', async () => {
    mockApi.resetDemoDatabase();
    const accounts = mockApi.getDemoRoleAccounts();
    const adminAcc = accounts.find((a) => a.role === 'admin');
    const headAnatAcc = accounts.find((a) => a.userId === 'u_head_anatpath');
    const staffClinAcc = accounts.find((a) => a.userId === 'u_clinpath_01');

    // 1. Seed verification: dept_anatpath has shift_anat_gross & disabled shift_morning_blood, while dept_clinpath does not
    const initClinCal = await mockApi.handleMockRpc('calendar.getMonth', adminAcc.token, {
      year: 2027,
      month: 1,
      departmentId: 'dept_clinpath',
    });
    const initAnatCal = await mockApi.handleMockRpc('calendar.getMonth', adminAcc.token, {
      year: 2027,
      month: 1,
      departmentId: 'dept_anatpath',
    });
    assert.equal(initClinCal.data.categories.some((c) => c.categoryId === 'shift_anat_gross'), false);
    assert.equal(initAnatCal.data.categories.some((c) => c.categoryId === 'shift_anat_gross'), true);
    const anatMorning = initAnatCal.data.categories.find((c) => c.baseCategoryId === 'shift_morning_blood');
    assert.ok(anatMorning && anatMorning.isActive === false);
    assert.equal(initClinCal.data.categories.find((c) => c.categoryId === 'shift_morning_blood')?.isActive, true);

    // 2. Adding a department-specific shift to Dept A (dept_clinpath) does NOT appear in Dept B (dept_anatpath)
    const addCustom = await mockApi.handleMockRpc('admin.categories.save', adminAcc.token, {
      departmentId: 'dept_clinpath',
      groupType: 'shift',
      name: 'เวรเคมีเร่งด่วน',
      shortLabel: 'เคมีด่วน',
      timeRange: '12:00–13:00',
      dayRule: 'workday',
      consumesQuota: true,
    });
    assert.equal(addCustom.ok, true);
    const customShiftId = addCustom.data.category.categoryId;
    assert.equal(addCustom.data.category.departmentId, 'dept_clinpath');
    assert.equal(addCustom.data.category.baseCategoryId, '');

    const clinCalAfterAdd = await mockApi.handleMockRpc('calendar.getMonth', adminAcc.token, {
      year: 2027,
      month: 1,
      departmentId: 'dept_clinpath',
    });
    const anatCalAfterAdd = await mockApi.handleMockRpc('calendar.getMonth', adminAcc.token, {
      year: 2027,
      month: 1,
      departmentId: 'dept_anatpath',
    });
    assert.equal(clinCalAfterAdd.data.categories.some((c) => c.categoryId === customShiftId), true);
    assert.equal(anatCalAfterAdd.data.categories.some((c) => c.categoryId === customShiftId), false);

    // 3. Overriding/disabling a global shift (shift_afternoon) for Dept A (dept_clinpath) does NOT disable it for Dept B (dept_anatpath)
    const disableRes = await mockApi.handleMockRpc('admin.categories.save', adminAcc.token, {
      categoryId: 'shift_afternoon',
      departmentId: 'dept_clinpath',
      isActive: false,
    });
    assert.equal(disableRes.ok, true);
    assert.equal(disableRes.data.category.categoryId, 'shift_afternoon__dept_clinpath');
    assert.equal(disableRes.data.category.baseCategoryId, 'shift_afternoon');
    assert.equal(disableRes.data.category.departmentId, 'dept_clinpath');
    assert.equal(disableRes.data.category.isActive, false);

    const clinCalDisabled = await mockApi.handleMockRpc('calendar.getMonth', adminAcc.token, {
      year: 2027,
      month: 1,
      departmentId: 'dept_clinpath',
    });
    const anatCalStillActive = await mockApi.handleMockRpc('calendar.getMonth', adminAcc.token, {
      year: 2027,
      month: 1,
      departmentId: 'dept_anatpath',
    });
    const clinAfternoon = clinCalDisabled.data.categories.find(
      (c) => c.categoryId === 'shift_afternoon__dept_clinpath'
    );
    assert.ok(clinAfternoon && clinAfternoon.isActive === false);
    const anatAfternoon = anatCalStillActive.data.categories.find((c) => c.categoryId === 'shift_afternoon');
    assert.ok(anatAfternoon && anatAfternoon.isActive === true && anatAfternoon.departmentId === '');

    // 4. Resetting override (resetToDefault: true) restores the global template for Dept A
    const resetRes = await mockApi.handleMockRpc('admin.categories.save', adminAcc.token, {
      categoryId: 'shift_afternoon__dept_clinpath',
      departmentId: 'dept_clinpath',
      resetToDefault: true,
    });
    assert.equal(resetRes.ok, true);

    const clinCalRestored = await mockApi.handleMockRpc('calendar.getMonth', adminAcc.token, {
      year: 2027,
      month: 1,
      departmentId: 'dept_clinpath',
    });
    assert.equal(
      clinCalRestored.data.categories.some((c) => c.categoryId === 'shift_afternoon__dept_clinpath'),
      false
    );
    const restoredAfternoon = clinCalRestored.data.categories.find((c) => c.categoryId === 'shift_afternoon');
    assert.ok(restoredAfternoon && restoredAfternoon.isActive === true && restoredAfternoon.departmentId === '');

    // 5. Dept B users are rejected when trying to book Dept A's private custom category (or Dept B's disabled shift)
    const anatBookCustomPreview = await mockApi.handleMockRpc('bookings.preview', headAnatAcc.token, {
      categoryId: customShiftId,
      startDate: '2027-01-18',
      endDate: '2027-01-18',
    });
    assert.equal(anatBookCustomPreview.ok, false);

    const anatBookCustomCreate = await mockApi.handleMockRpc('bookings.create', headAnatAcc.token, {
      categoryId: customShiftId,
      startDate: '2027-01-18',
      endDate: '2027-01-18',
    });
    assert.equal(anatBookCustomCreate.ok, false);

    const anatBookDisabled = await mockApi.handleMockRpc('bookings.create', headAnatAcc.token, {
      categoryId: 'shift_morning_blood',
      startDate: '2027-01-18',
      endDate: '2027-01-18',
    });
    assert.equal(anatBookDisabled.ok, false);

    // Dept A staff CAN preview Dept A's custom category cleanly
    const clinPreviewCustom = await mockApi.handleMockRpc('bookings.preview', staffClinAcc.token, {
      categoryId: customShiftId,
      startDate: '2027-01-18',
      endDate: '2027-01-18',
    });
    assert.equal(clinPreviewCustom.ok, true);
    assert.equal(clinPreviewCustom.data.category.categoryId, customShiftId);

    // 6. Dept's Quota Gate ignores shifts disabled for that department
    const newDeptRes = await mockApi.handleMockRpc('admin.departments.save', adminAcc.token, {
      name: 'กลุ่มงานห้องปฏิบัติการทดลอง',
      code: 'TESTLAB',
    });
    assert.equal(newDeptRes.ok, true);
    const newDeptId = newDeptRes.data.department.departmentId;
    assert.equal(newDeptRes.data.department.quotaConfigured, false);

    // Disable 2 of the 3 global shifts in newDeptId, leaving ONLY shift_afternoon active
    await mockApi.handleMockRpc('admin.categories.save', adminAcc.token, {
      categoryId: 'shift_morning_blood',
      departmentId: newDeptId,
      isActive: false,
    });
    await mockApi.handleMockRpc('admin.categories.save', adminAcc.token, {
      categoryId: 'shift_holiday_full',
      departmentId: newDeptId,
      isActive: false,
    });

    const qGetRes = await mockApi.handleMockRpc('quota.get', adminAcc.token, { departmentId: newDeptId });
    assert.equal(qGetRes.ok, true);
    assert.deepEqual(
      qGetRes.data.shiftCategories.map((c) => c.categoryId),
      ['shift_afternoon']
    );

    // Missing active shift_afternoon -> Quota Gate remains closed
    const qPartial = await mockApi.handleMockRpc('quota.save', adminAcc.token, {
      departmentId: newDeptId,
      defaults: [{ scopeKey: 'LEAVE_POOL', dailyLimit: 2 }],
    });
    assert.equal(qPartial.ok, true);
    assert.equal(qPartial.data.quotaConfigured, false);

    // Saving ONLY LEAVE_POOL + shift_afternoon (omitting disabled shifts!) opens the Quota Gate!
    const qComplete = await mockApi.handleMockRpc('quota.save', adminAcc.token, {
      departmentId: newDeptId,
      defaults: [
        { scopeKey: 'LEAVE_POOL', dailyLimit: 2 },
        { scopeKey: 'shift_afternoon', dailyLimit: 2 },
      ],
    });
    assert.equal(qComplete.ok, true);
    assert.equal(qComplete.data.quotaConfigured, true);

    // Also confirm 4-char password works in mockApi auth.register & admin.users.resetPassword while 3-char fails
    const regShort = await mockApi.handleMockRpc('auth.register', '', {
      username: 'shortpw_user',
      password: '123',
      fullName: 'ทดสอบ รหัสสั้น',
      nickname: 'สั้น',
      email: 'short@wela.demo',
      otp: '123456',
      departmentId: 'dept_clinpath',
    });
    assert.equal(regShort.ok, false);

    const regValid = await mockApi.handleMockRpc('auth.register', '', {
      username: 'valid4_user',
      password: '1234',
      fullName: 'ทดสอบ รหัสสี่ตัว',
      nickname: 'สี่ตัว',
      email: 'valid4@wela.demo',
      otp: '123456',
      departmentId: 'dept_clinpath',
    });
    assert.equal(regValid.ok, true);
  });
});
