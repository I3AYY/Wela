/**
 * Wela (เวร + ลา = เวลา) — 09_Main.gs
 * Headless JSON RPC Router: doPost(e) dispatching all 32 exact actions + doGet(e) health endpoint.
 * CORS-safe transport: Frontend sends POST with Content-Type: text/plain;charset=utf-8 and redirect: 'follow'.
 */

var ACTION_HANDLERS = {
  // Bootstrap & System (2)
  'system.status': function(token, payload) { return handleSystemStatus_(payload); },
  'system.bootstrapOrg': function(token, payload) { return handleSystemBootstrapOrg_(payload); },

  // Auth & Profile & Avatars (9)
  'auth.requestOtp': function(token, payload) { return handleAuthRequestOtp_(payload); },
  'auth.register': function(token, payload) { return handleAuthRegister_(payload); },
  'auth.loginPassword': function(token, payload) { return handleAuthLoginPassword_(payload); },
  'auth.loginOtp': function(token, payload) { return handleAuthLoginOtp_(payload); },
  'auth.resetPassword': function(token, payload) { return handleAuthResetPassword_(payload); },
  'auth.me': function(token, payload) { return handleAuthMe_(token, payload); },
  'profile.update': function(token, payload) { return handleProfileUpdate_(token, payload); },
  'profile.uploadAvatar': function(token, payload) { return handleProfileUploadAvatar_(token, payload); },
  'avatars.getBatch': function(token, payload) { return handleAvatarsGetBatch_(token, payload); },

  // Calendar & Bookings (5)
  'calendar.getMonth': function(token, payload) { return handleCalendarGetMonth_(token, payload); },
  'bookings.preview': function(token, payload) { return handleBookingsPreview_(token, payload); },
  'bookings.create': function(token, payload) { return handleBookingsCreate_(token, payload); },
  'bookings.update': function(token, payload) { return handleBookingsUpdate_(token, payload); },
  'bookings.cancel': function(token, payload) { return handleBookingsCancel_(token, payload); },

  // Notifications, Dashboard & Audit (4)
  'notifications.list': function(token, payload) { return handleNotificationsList_(token, payload); },
  'notifications.markRead': function(token, payload) { return handleNotificationsMarkRead_(token, payload); },
  'dashboard.getStats': function(token, payload) { return handleDashboardGetStats_(token, payload); },
  'audit.list': function(token, payload) { return handleAuditList_(token, payload); },

  // Quotas (2)
  'quota.get': function(token, payload) { return handleQuotaGet_(token, payload); },
  'quota.save': function(token, payload) { return handleQuotaSave_(token, payload); },

  // Admin Management (10)
  'admin.users.list': function(token, payload) { return handleAdminUsersList_(token, payload); },
  'admin.users.update': function(token, payload) { return handleAdminUsersUpdate_(token, payload); },
  'admin.users.resetPassword': function(token, payload) { return handleAdminUsersResetPassword_(token, payload); },
  'admin.departments.save': function(token, payload) { return handleAdminDepartmentsSave_(token, payload); },
  'admin.categories.save': function(token, payload) { return handleAdminCategoriesSave_(token, payload); },
  'admin.holidays.save': function(token, payload) { return handleAdminHolidaysSave_(token, payload); },
  'admin.holidays.syncNow': function(token, payload) { return handleAdminHolidaysSyncNow_(token, payload); },
  'admin.settings.get': function(token, payload) { return handleAdminSettingsGet_(token, payload); },
  'admin.settings.save': function(token, payload) { return handleAdminSettingsSave_(token, payload); },
  'admin.settings.testNotify': function(token, payload) { return handleAdminSettingsTestNotify_(token, payload); }
};

var ACTION_NAMES = Object.keys(ACTION_HANDLERS);

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Health check endpoint for quick deployment verification.
 */
function doGet(e) {
  return jsonOutput_(okRes_({
    service: 'Wela Headless GAS API',
    status: 'healthy',
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    minCalendarDate: MIN_CALENDAR_DATE,
    actionCount: ACTION_NAMES.length
  }));
}

/**
 * Main JSON RPC entry point. Expects JSON body: { action, token, payload }.
 */
function doPost(e) {
  var action = '';
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput_(errRes_('BAD_REQUEST', 'ไม่พบข้อมูลคำขอ (Empty POST body)'));
    }

    var body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return jsonOutput_(errRes_('BAD_REQUEST', 'รูปแบบข้อมูล JSON ไม่ถูกต้อง'));
    }

    action = String(body && body.action ? body.action : '').trim();
    var token = body && body.token ? String(body.token) : '';
    var payload = body && body.payload && typeof body.payload === 'object' ? body.payload : {};

    if (!action) {
      return jsonOutput_(errRes_('BAD_REQUEST', 'กรุณาระบุชื่อคำสั่ง (action)'));
    }

    var handler = ACTION_HANDLERS[action];
    if (typeof handler !== 'function') {
      return jsonOutput_(errRes_('UNKNOWN_ACTION', 'ไม่พบคำสั่งที่ร้องขอ: ' + action));
    }

    logRpc_('REQ', action, payload);
    var data = handler(token, payload);
    logRpc_('OK', action, { ok: true });
    return jsonOutput_(okRes_(data));
  } catch (err) {
    var code = err && err.welaCode ? err.welaCode : 'INTERNAL_ERROR';
    var message = err && err.message ? err.message : 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง';
    var details = err && typeof err.welaDetails !== 'undefined' ? err.welaDetails : null;
    logRpc_('ERR', action, { code: code, message: message });
    return jsonOutput_(errRes_(code, message, details));
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ACTION_HANDLERS: ACTION_HANDLERS,
    ACTION_NAMES: ACTION_NAMES
  };
}
