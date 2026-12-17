/**
 * Wela v1.0.0 — Unit Tests for Auth Security, Department Isolation & RBAC
 * Directly tests gas/03_Auth_Security.gs
 *
 * Run: node --test tests/rbac.test.js
 */

'use strict';

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const auth = require('../gas/03_Auth_Security.gs');
let mockApi;

before(async () => {
  const mockUrl = pathToFileURL(path.resolve(__dirname, '../js/mockApi.js')).href;
  mockApi = await import(mockUrl);
});

const TEST_PEPPER = 'test-pepper-64-hex-chars-0123456789abcdef0123456789abcdef012345';
const TEST_SECRET = 'test-secret-64-hex-chars-fedcba9876543210fedcba9876543210fedcba';

const ADMIN_USER = {
  UserID: 'u_admin',
  DepartmentID: 'dept_chem',
  Role: 'admin',
  Status: 'active',
  TokenVersion: 1,
};

const HEAD_CHEM = {
  UserID: 'u_head_chem',
  DepartmentID: 'dept_chem',
  Role: 'head',
  Status: 'active',
  TokenVersion: 2,
};

const STAFF_CHEM = {
  UserID: 'u_staff_chem',
  DepartmentID: 'dept_chem',
  Role: 'staff',
  Status: 'active',
  TokenVersion: 3,
};

const STAFF_MICRO = {
  UserID: 'u_staff_micro',
  DepartmentID: 'dept_micro',
  Role: 'staff',
  Status: 'active',
  TokenVersion: 1,
};

describe('Auth Security — Password Hashing & Stateless 30-Day HMAC Tokens', () => {
  it('enforces minimum password length and verifies salted HMAC-SHA256 hashes', () => {
    assert.equal(auth.validatePasswordStrength_('1234567').ok, false);
    assert.equal(auth.validatePasswordStrength_('wela2570!').ok, true);

    const hash = auth.hashPassword_('LabSecure2570!', 'salt_abc', TEST_PEPPER);
    assert.equal(hash.length, 64);
    assert.equal(auth.verifyPassword_('LabSecure2570!', 'salt_abc', hash, TEST_PEPPER), true);
    assert.equal(auth.verifyPassword_('WrongPassword!', 'salt_abc', hash, TEST_PEPPER), false);
    assert.equal(auth.verifyPassword_('LabSecure2570!', 'wrong_salt', hash, TEST_PEPPER), false);
  });

  it('signs and verifies 30-day tokens, rejecting tampered signatures and expired tokens', () => {
    const nowMs = Date.UTC(2027, 0, 10, 0, 0, 0);
    const token = auth.signToken_(STAFF_CHEM, TEST_SECRET, nowMs);

    const okRes = auth.verifyToken_(token, TEST_SECRET, nowMs + 1000);
    assert.equal(okRes.valid, true);
    assert.equal(okRes.payload.uid, 'u_staff_chem');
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
    const token = auth.signToken_(STAFF_CHEM, TEST_SECRET, nowMs);
    const payload = auth.verifyToken_(token, TEST_SECRET, nowMs + 1000).payload;

    // Active + matching TokenVersion passes
    assert.equal(auth.validateSessionUser_(payload, STAFF_CHEM).ok, true);

    // Pending user blocked
    const pendingRes = auth.validateSessionUser_(payload, { ...STAFF_CHEM, Status: 'pending' });
    assert.equal(pendingRes.ok, false);
    assert.equal(pendingRes.reason, 'ACCOUNT_PENDING');

    // Suspended user blocked
    const suspRes = auth.validateSessionUser_(payload, { ...STAFF_CHEM, Status: 'suspended' });
    assert.equal(suspRes.ok, false);
    assert.equal(suspRes.reason, 'ACCOUNT_SUSPENDED');

    // Stale TokenVersion (e.g., password reset incremented TokenVersion 3 -> 4) rejected
    const staleRes = auth.validateSessionUser_(payload, { ...STAFF_CHEM, TokenVersion: 4 });
    assert.equal(staleRes.ok, false);
    assert.equal(staleRes.reason, 'TOKEN_REVOKED');
  });
});

describe('RBAC — Strict Non-Admin Department Isolation', () => {
  it('forces Staff and Head strictly to their own department regardless of requested payload', () => {
    assert.equal(auth.resolveScopedDepartment_(STAFF_CHEM, 'dept_micro'), 'dept_chem');
    assert.equal(auth.resolveScopedDepartment_(HEAD_CHEM, 'dept_micro'), 'dept_chem');
    assert.equal(auth.resolveScopedDepartment_(ADMIN_USER, 'dept_micro'), 'dept_micro');
    assert.equal(auth.resolveScopedDepartment_(ADMIN_USER, ''), 'dept_chem');
  });

  it('scopes Dashboard visibility by role (Admin: any, Head: own dept, Staff: self only)', () => {
    assert.deepEqual(auth.resolveDashboardScope_(ADMIN_USER, 'dept_micro', 'u_staff_micro'), {
      departmentId: 'dept_micro',
      userId: 'u_staff_micro',
    });
    assert.deepEqual(auth.resolveDashboardScope_(HEAD_CHEM, 'dept_micro', 'u_staff_chem'), {
      departmentId: 'dept_chem',
      userId: 'u_staff_chem',
    });
    assert.deepEqual(auth.resolveDashboardScope_(STAFF_CHEM, 'dept_micro', 'u_head_chem'), {
      departmentId: 'dept_chem',
      userId: 'u_staff_chem',
    });
  });
});

describe('RBAC — Backdate Limit & Proxy Booking Scope', () => {
  const today = '2027-05-01';

  it('allows Staff self-booking up to 30 days backdate, blocks >30 days and blocks proxy booking', () => {
    // Exactly 30 days back: 2027-04-01 -> 2027-05-01 = 30 days -> ALLOWED
    assert.equal(auth.assertCanEditBooking_(STAFF_CHEM, STAFF_CHEM, '2027-04-01', today).ok, true);
    // Future date -> ALLOWED
    assert.equal(auth.assertCanEditBooking_(STAFF_CHEM, STAFF_CHEM, '2027-06-15', today).ok, true);

    // 31 days back: 2027-03-31 -> BLOCKED
    const tooOld = auth.assertCanEditBooking_(STAFF_CHEM, STAFF_CHEM, '2027-03-31', today);
    assert.equal(tooOld.ok, false);
    assert.equal(tooOld.code, 'FORBIDDEN');

    // Proxy booking by Staff for colleague in same dept -> BLOCKED
    const proxyDenied = auth.assertCanEditBooking_(STAFF_CHEM, HEAD_CHEM, '2027-05-10', today);
    assert.equal(proxyDenied.ok, false);
    assert.equal(proxyDenied.code, 'FORBIDDEN');
  });

  it('allows Head unlimited backdate & proxy within OWN dept, blocks OTHER dept; Admin unrestricted', () => {
    // Head self & proxy in own dept with 120-day backdate -> ALLOWED
    assert.equal(auth.assertCanEditBooking_(HEAD_CHEM, HEAD_CHEM, '2027-01-01', today).ok, true);
    assert.equal(auth.assertCanEditBooking_(HEAD_CHEM, STAFF_CHEM, '2027-01-01', today).ok, true);

    // Head proxy for member of OTHER department -> BLOCKED
    const crossDept = auth.assertCanEditBooking_(HEAD_CHEM, STAFF_MICRO, '2027-05-10', today);
    assert.equal(crossDept.ok, false);
    assert.equal(crossDept.code, 'FORBIDDEN');

    // Admin any user, any dept, unlimited backdate -> ALLOWED
    assert.equal(auth.assertCanEditBooking_(ADMIN_USER, STAFF_MICRO, '2027-01-01', today).ok, true);
  });
});

describe('RBAC — Audit Log Visibility & Quota Setup Gate', () => {
  const sampleLogs = [
    { LogID: 'L1', ActorUserID: 'u_admin', TargetUserID: 'u_staff_chem', DepartmentID: 'dept_chem' },
    { LogID: 'L2', ActorUserID: 'u_head_chem', TargetUserID: 'u_staff_chem', DepartmentID: 'dept_chem' },
    { LogID: 'L3', ActorUserID: 'u_staff_chem', TargetUserID: 'u_staff_chem', DepartmentID: 'dept_chem' },
    { LogID: 'L4', ActorUserID: 'u_staff_micro', TargetUserID: 'u_staff_micro', DepartmentID: 'dept_micro' },
  ];

  it('allows ONLY Admin to see all Audit Logs; Head and Staff see ONLY their own logs', () => {
    const adminLogs = auth.filterAuditLogsForUser_(ADMIN_USER, sampleLogs);
    assert.equal(adminLogs.length, 4);

    // Head sees L2 (actor=head), NOT L1 or L3 (staff_chem's own logs in same dept) or L4!
    const headLogs = auth.filterAuditLogsForUser_(HEAD_CHEM, sampleLogs);
    assert.deepEqual(
      headLogs.map((l) => l.LogID),
      ['L2']
    );

    // Staff sees L1 (target=staff_chem), L2 (target=staff_chem), L3 (actor/target=staff_chem), NOT L4
    const staffLogs = auth.filterAuditLogsForUser_(STAFF_CHEM, sampleLogs);
    assert.deepEqual(
      staffLogs.map((l) => l.LogID),
      ['L1', 'L2', 'L3']
    );
  });

  it('enforces Quota Setup Gate: blocks shift/leave when QuotaConfigured=false, exempts duty', () => {
    const unconfiguredDept = { DepartmentID: 'dept_new', QuotaConfigured: false };
    const configuredDept = { DepartmentID: 'dept_chem', QuotaConfigured: true };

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
    const headChemAcc = accounts.find((a) => a.userId === 'u_head_chem');
    const staffChemAcc = accounts.find((a) => a.userId === 'u_chem_01');

    // Admin querying dept_chem: duty strictly separated from leaveDaysConfirmed & leaveByCategory
    const adminStats = await mockApi.handleMockRpc('dashboard.getStats', adminAcc.token, {
      mode: 'fiscal',
      year: 2027,
      departmentId: 'dept_chem',
    });
    assert.equal(adminStats.ok, true);
    assert.ok(adminStats.data.totals.dutyDaysConfirmed > 0, 'Demo seed must include confirmed Official Duty days');
    assert.ok(adminStats.data.totals.leaveDaysConfirmed > 0, 'Demo seed must include confirmed Leave days');
    for (const u of adminStats.data.byUser) {
      for (const catKey of Object.keys(u.leaveByCategory || {})) {
        assert.ok(!catKey.startsWith('duty_'), `Official duty "${catKey}" must NEVER appear in leaveByCategory`);
      }
    }

    // Admin can switch to dept_micro
    const adminMicro = await mockApi.handleMockRpc('dashboard.getStats', adminAcc.token, {
      mode: 'fiscal',
      year: 2027,
      departmentId: 'dept_micro',
    });
    assert.equal(adminMicro.ok, true);
    assert.equal(adminMicro.data.departmentId, 'dept_micro');

    // Head (CHEM) requesting dept_micro is forced strictly to dept_chem
    const headStats = await mockApi.handleMockRpc('dashboard.getStats', headChemAcc.token, {
      mode: 'fiscal',
      year: 2027,
      departmentId: 'dept_micro',
    });
    assert.equal(headStats.ok, true);
    assert.equal(headStats.data.departmentId, 'dept_chem');
    assert.ok(headStats.data.byUser.every((u) => u.departmentId === 'dept_chem'));

    // Staff (CHEM u_chem_01) requesting dept_micro & another user sees ONLY self
    const staffStats = await mockApi.handleMockRpc('dashboard.getStats', staffChemAcc.token, {
      mode: 'fiscal',
      year: 2027,
      departmentId: 'dept_micro',
      userId: 'u_head_chem',
    });
    assert.equal(staffStats.ok, true);
    assert.equal(staffStats.data.byUser.length, 1);
    assert.equal(staffStats.data.byUser[0].userId, 'u_chem_01');

    // Audit Log isolation: Head sees ONLY own logs (never unrelated teammate logs)
    const adminAudit = await mockApi.handleMockRpc('audit.list', adminAcc.token, {});
    const headAudit = await mockApi.handleMockRpc('audit.list', headChemAcc.token, {});
    const staffAudit = await mockApi.handleMockRpc('audit.list', staffChemAcc.token, {});
    assert.equal(adminAudit.ok, true);
    assert.equal(headAudit.ok, true);
    assert.equal(staffAudit.ok, true);
    assert.ok(adminAudit.data.logs.length >= headAudit.data.logs.length);
    for (const row of headAudit.data.logs) {
      assert.ok(
        row.actorUserId === headChemAcc.userId || row.targetUserId === headChemAcc.userId,
        'Head must only see Audit Logs where they are actor or target'
      );
    }
    for (const row of staffAudit.data.logs) {
      assert.ok(
        row.actorUserId === staffChemAcc.userId || row.targetUserId === staffChemAcc.userId,
        'Staff must only see Audit Logs where they are actor or target'
      );
    }

    // Demo avatars.getBatch returns real SVG DataURLs for 3 seeded staff members
    const avRes = await mockApi.handleMockRpc('avatars.getBatch', adminAcc.token, {
      userIds: ['u_head_chem', 'u_chem_01', 'u_chem_04'],
    });
    assert.equal(avRes.ok, true);
    for (const uid of ['u_head_chem', 'u_chem_01', 'u_chem_04']) {
      assert.ok(avRes.data.avatars[uid]?.dataUrl?.startsWith('data:image/svg+xml;base64,'));
      assert.ok(avRes.data.avatars[uid].dataUrl.length <= 2048);
    }
  });
});
