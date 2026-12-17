/**
 * Wela (เวร + ลา = เวลา) — 06_Notifications.gs
 * In-App Notifications sheet writer, Thai Celadon HTML Email sender via MailApp
 * (always checking MailApp.getRemainingDailyQuota() and NEVER invoked inside ScriptLock),
 * and optional Telegram Bot HTML sender via UrlFetchApp (off by default).
 */

/* =========================================================================
 * HTML Escaping & Email Quota
 * ========================================================================= */

function escapeHtml_(str) {
  return String(str === null || typeof str === 'undefined' ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEmailQuotaRemaining_() {
  try {
    return MailApp.getRemainingDailyQuota();
  } catch (e) {
    return 0;
  }
}

/* =========================================================================
 * In-App Notifications Sheet Writers
 * ========================================================================= */

function buildNotificationRow_(userId, kind, title, message, refDate) {
  return {
    NotifID: generateId_('ntf'),
    UserID: String(userId || ''),
    Kind: String(kind || 'system'),
    Title: String(title || ''),
    Message: String(message || ''),
    RefDate: normalizeDateIso_(refDate || ''),
    IsRead: false,
    CreatedAt: nowIso_()
  };
}

function createInAppNotification_(userId, kind, title, message, refDate) {
  var row = buildNotificationRow_(userId, kind, title, message, refDate);
  appendSheetRow_(SHEET_NAMES.NOTIFICATIONS, row);
  return row;
}

function createInAppNotificationsBatch_(items) {
  if (!items || !items.length) return [];
  var rows = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    rows.push(buildNotificationRow_(it.userId, it.kind, it.title, it.message, it.refDate));
  }
  return appendSheetRows_(SHEET_NAMES.NOTIFICATIONS, rows);
}

/* =========================================================================
 * Thai Celadon HTML Email Templates & Sender (Run OUTSIDE ScriptLock!)
 * ========================================================================= */

function buildWelaEmailHtml_(title, greeting, bodyLines, highlightBoxHtml, orgName) {
  var safeOrg = escapeHtml_(orgName || 'Wela · ปฏิทินเวรและวันลา');
  var safeTitle = escapeHtml_(title || 'แจ้งเตือนจากระบบ Wela');
  var safeGreeting = escapeHtml_(greeting || 'เรียนผู้ใช้งาน');

  var paragraphs = '';
  var lines = Array.isArray(bodyLines) ? bodyLines : [String(bodyLines || '')];
  for (var i = 0; i < lines.length; i++) {
    if (!lines[i]) continue;
    paragraphs += '<p style="margin:0 0 12px 0;color:#274441;font-size:15px;line-height:1.7;">' + escapeHtml_(lines[i]) + '</p>';
  }

  var box = highlightBoxHtml
    ? '<div style="margin:18px 0;padding:16px 18px;background:#EBF7F4;border:1px solid #BFE3DC;border-radius:12px;color:#173B37;font-size:15px;line-height:1.65;">' + highlightBoxHtml + '</div>'
    : '';

  return ''
    + '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"></head>'
    + '<body style="margin:0;padding:24px 12px;background:#F3FAF8;font-family:\'IBM Plex Sans Thai\',\'Noto Sans Thai\',Tahoma,sans-serif;">'
    + '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:16px;border:1px solid #DCECE8;overflow:hidden;">'
    + '<tr><td style="padding:20px 24px;background:#2A9D8F;color:#FFFFFF;">'
    + '<div style="font-size:13px;opacity:0.9;margin-bottom:4px;">' + safeOrg + '</div>'
    + '<div style="font-size:20px;font-weight:700;line-height:1.4;">Wela · ' + safeTitle + '</div>'
    + '</td></tr>'
    + '<tr><td style="padding:24px;">'
    + '<p style="margin:0 0 14px 0;font-weight:600;color:#173B37;font-size:16px;">' + safeGreeting + '</p>'
    + paragraphs
    + box
    + '<hr style="border:none;border-top:1px solid #E4EFEA;margin:22px 0 14px 0;">'
    + '<p style="margin:0;font-size:12px;color:#627A77;line-height:1.6;">อีเมลนี้ส่งอัตโนมัติจากระบบ Wela (เวร + ลา = เวลา) เวอร์ชัน ' + escapeHtml_(APP_VERSION) + '</p>'
    + '</td></tr></table></body></html>';
}

function sendWelaEmail_(toEmails, subject, htmlBody, plainBody, options) {
  var opts = options || {};
  if (!opts.forceSend) {
    var settings = getSettingsMap_(false);
    if (settings.email_notify_enabled === 'false') {
      return { ok: false, skipped: true, reason: 'EMAIL_DISABLED' };
    }
  }

  var list = Array.isArray(toEmails)
    ? toEmails
    : String(toEmails || '').split(',');
  var recipients = [];
  for (var i = 0; i < list.length; i++) {
    var e = String(list[i] || '').trim();
    if (e && isValidEmail_(e)) recipients.push(e);
  }
  if (recipients.length === 0) {
    return { ok: false, error: 'ไม่พบที่อยู่อีเมลผู้รับที่ถูกต้อง' };
  }

  var remaining = getEmailQuotaRemaining_();
  if (remaining < recipients.length) {
    return {
      ok: false,
      error: 'โควต้าการส่งอีเมลรายวันของ Google Apps Script ไม่เพียงพอ (คงเหลือ ' + remaining + ' ฉบับ)',
      remainingQuota: remaining
    };
  }

  try {
    var orgLabel = opts.orgName ? 'Wela · ' + opts.orgName : 'Wela · ปฏิทินเวรและวันลา';
    MailApp.sendEmail({
      to: recipients.join(','),
      subject: String(subject || 'แจ้งเตือนจากระบบ Wela'),
      body: String(plainBody || 'กรุณาเปิดดูอีเมลในโหมด HTML'),
      htmlBody: htmlBody,
      name: orgLabel
    });
    return { ok: true, remainingQuota: getEmailQuotaRemaining_() };
  } catch (err) {
    Logger.log('[WELA EMAIL ERROR] ' + (err && err.message ? err.message : String(err)));
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

function sendOtpEmail_(email, code, purpose, orgName) {
  var purposeLabels = {
    register: 'ยืนยันอีเมลสำหรับการสมัครสมาชิก',
    login: 'เข้าสู่ระบบด้วยรหัส OTP',
    reset_password: 'ตั้งรหัสผ่านใหม่'
  };
  var label = purposeLabels[purpose] || 'ยืนยันตัวตน';
  var subject = '[Wela] รหัส OTP 6 หลักสำหรับ' + label;
  var highlight = '<div style="text-align:center;">'
    + '<div style="font-size:13px;color:#456864;margin-bottom:6px;">รหัส OTP ของคุณ (ใช้ได้ครั้งเดียวภายใน 10 นาที)</div>'
    + '<div style="font-size:32px;font-weight:700;letter-spacing:6px;color:#186B61;font-family:monospace;">' + escapeHtml_(code) + '</div>'
    + '</div>';
  var html = buildWelaEmailHtml_(
    'รหัสยืนยันตัวตน (OTP)',
    'สวัสดีครับ/ค่ะ',
    ['คุณได้ร้องขอรหัส OTP สำหรับ' + label + ' กรุณานำรหัส 6 หลักด้านล่างไปกรอกในแอป Wela', 'หากคุณไม่ได้เป็นผู้ดำเนินการ สามารถเพิกเฉยอีเมลนี้ได้ทันที'],
    highlight,
    orgName
  );
  var plain = 'รหัส OTP สำหรับ' + label + ' คือ ' + code + ' (ใช้งานได้ภายใน 10 นาที)';
  return sendWelaEmail_(email, subject, html, plain, { forceSend: true, orgName: orgName });
}

function sendStandbyPromotedEmail_(user, booking, categoryName, orgName) {
  if (!user || !user.Email) return { ok: false, skipped: true };
  var thaiDate = formatThaiDateLabel_(booking.Date);
  var nameLabel = user.Nickname || user.FullName || user.Username;
  var subject = '[Wela] คิวสำรองของคุณได้รับสิทธิ์คิวหลักแล้ว (' + thaiDate + ')';
  var highlight = '<strong>รายการ:</strong> ' + escapeHtml_(categoryName) + '<br>'
    + '<strong>วันที่:</strong> ' + escapeHtml_(thaiDate) + '<br>'
    + '<strong>สถานะใหม่:</strong> คิวหลัก (ลำดับที่ #' + escapeHtml_(String(booking.QueuePosition || 1)) + ')';
  var html = buildWelaEmailHtml_(
    'เลื่อนคิวสำรองเป็นคิวหลัก',
    'สวัสดีคุณ' + nameLabel,
    ['รายการที่คุณลงคิวสำรองไว้ได้รับการเลื่อนขึ้นเป็น "คิวหลัก" เรียบร้อยแล้ว เนื่องจากมีสิทธิ์ว่างเพิ่มขึ้นในวันดังกล่าว'],
    highlight,
    orgName
  );
  var plain = 'คิวสำรองรายการ ' + categoryName + ' วันที่ ' + thaiDate + ' ได้รับการเลื่อนเป็นคิวหลัก (#' + (booking.QueuePosition || 1) + ') แล้ว';
  return sendWelaEmail_(user.Email, subject, html, plain, { orgName: orgName });
}

function sendAccountStatusEmail_(user, newStatus, orgName) {
  if (!user || !user.Email) return { ok: false, skipped: true };
  var nameLabel = user.Nickname || user.FullName || user.Username;
  var approved = newStatus === 'active';
  var subject = approved
    ? '[Wela] บัญชีของคุณได้รับการอนุมัติแล้ว'
    : '[Wela] แจ้งการระงับการใช้งานบัญชีชั่วคราว';
  var lines = approved
    ? ['ผู้ดูแลระบบได้อนุมัติบัญชีผู้ใช้งานของคุณเรียบร้อยแล้ว คุณสามารถเข้าสู่ระบบเพื่อใช้งานปฏิทินเวรและวันลาได้ทันที']
    : ['บัญชีผู้ใช้งานของคุณถูกปรับสถานะเป็น "ระงับการใช้งาน" ชั่วคราว หากมีข้อสงสัยกรุณาติดต่อผู้ดูแลระบบของหน่วยงาน'];
  var highlight = '<strong>ชื่อผู้ใช้:</strong> ' + escapeHtml_(user.Username) + '<br>'
    + '<strong>สถานะบัญชี:</strong> ' + (approved ? 'เปิดใช้งาน (Active)' : 'ระงับการใช้งาน (Suspended)');
  var html = buildWelaEmailHtml_(
    approved ? 'อนุมัติบัญชีผู้ใช้งาน' : 'แจ้งสถานะบัญชีผู้ใช้งาน',
    'สวัสดีคุณ' + nameLabel,
    lines,
    highlight,
    orgName
  );
  return sendWelaEmail_(user.Email, subject, html, lines.join('\n'), { orgName: orgName });
}

function sendNewRegistrationAdminEmails_(admins, newUser, deptName, orgName) {
  if (!admins || !admins.length) return { ok: false, skipped: true };
  var emails = [];
  for (var i = 0; i < admins.length; i++) {
    if (admins[i].Email) emails.push(admins[i].Email);
  }
  if (!emails.length) return { ok: false, skipped: true };

  var subject = '[Wela] มีผู้สมัครสมาชิกใหม่รอการอนุมัติ (' + (newUser.Nickname || newUser.FullName) + ')';
  var highlight = '<strong>ชื่อ-สกุล:</strong> ' + escapeHtml_(newUser.FullName) + ' (' + escapeHtml_(newUser.Nickname) + ')<br>'
    + '<strong>ตำแหน่ง:</strong> ' + escapeHtml_(newUser.Position || '-') + '<br>'
    + '<strong>กลุ่มงาน:</strong> ' + escapeHtml_(deptName || '-') + '<br>'
    + '<strong>ชื่อผู้ใช้:</strong> ' + escapeHtml_(newUser.Username);
  var html = buildWelaEmailHtml_(
    'มีผู้สมัครสมาชิกใหม่รอตรวจสอบ',
    'เรียนผู้ดูแลระบบ',
    ['มีเจ้าหน้าที่สมัครสมาชิกเข้ามาใหม่ กรุณาเข้าสู่ระบบหน้าจัดการผู้ใช้เพื่อตรวจสอบและอนุมัติบัญชี'],
    highlight,
    orgName
  );
  return sendWelaEmail_(emails, subject, html, 'มีผู้สมัครสมาชิกใหม่: ' + newUser.FullName + ' (' + newUser.Username + ')', { orgName: orgName });
}

/* =========================================================================
 * Optional Telegram Bot Sender (Off by Default; parse_mode: 'HTML')
 * ========================================================================= */

function sendTelegramHtml_(htmlText, customBotToken, customChatId, forceSend) {
  var enabled = forceSend || getScriptProp_(PROP_KEYS.TELEGRAM_ENABLED, 'false') === 'true';
  if (!enabled) {
    return { ok: false, skipped: true, reason: 'TELEGRAM_DISABLED' };
  }
  var token = customBotToken || getScriptProp_(PROP_KEYS.TELEGRAM_BOT_TOKEN, '');
  var chatId = customChatId || getScriptProp_(PROP_KEYS.TELEGRAM_CHAT_ID, '');
  if (!token || !chatId) {
    return { ok: false, skipped: true, error: 'ยังไม่ได้ตั้งค่า Telegram Bot Token หรือ Chat ID' };
  }

  try {
    var url = 'https://api.telegram.org/bot' + token + '/sendMessage';
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: String(chatId).trim(),
        text: String(htmlText || ''),
        parse_mode: 'HTML',
        disable_web_page_preview: true
      }),
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    var body = {};
    try {
      body = JSON.parse(res.getContentText() || '{}');
    } catch (e) {
      body = {};
    }
    if (code !== 200 || !body.ok) {
      return {
        ok: false,
        error: 'Telegram Error (' + code + '): ' + (body.description || 'ไม่สามารถส่งข้อความได้')
      };
    }
    return { ok: true, messageId: body.result ? body.result.message_id : null };
  } catch (err) {
    // Never log raw bot token!
    Logger.log('[WELA TELEGRAM ERROR] Failed to deliver Telegram message');
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อ Telegram API ได้' };
  }
}

/* =========================================================================
 * Deferred Notification Dispatcher (ALWAYS run OUTSIDE ScriptLock)
 * ========================================================================= */

function dispatchDeferredNotificationJobs_(jobs, orgName) {
  if (!jobs || !jobs.length) return;
  for (var i = 0; i < jobs.length; i++) {
    var job = jobs[i];
    try {
      if (job.type === 'standby_promoted') {
        sendStandbyPromotedEmail_(job.user, job.booking, job.categoryName, orgName);
        if (getScriptProp_(PROP_KEYS.TELEGRAM_ENABLED, 'false') === 'true') {
          var tgMsg = '<b>[Wela] เลื่อนคิวสำรองเป็นคิวหลัก</b>\n'
            + 'ผู้ใช้งาน: ' + escapeHtml_(job.user.Nickname || job.user.FullName) + '\n'
            + 'รายการ: ' + escapeHtml_(job.categoryName) + '\n'
            + 'วันที่: ' + escapeHtml_(formatThaiDateLabel_(job.booking.Date)) + '\n'
            + 'ลำดับคิวหลัก: #' + escapeHtml_(String(job.booking.QueuePosition || 1));
          sendTelegramHtml_(tgMsg);
        }
      } else if (job.type === 'account_status') {
        sendAccountStatusEmail_(job.user, job.newStatus, orgName);
      } else if (job.type === 'new_registration') {
        sendNewRegistrationAdminEmails_(job.admins, job.newUser, job.deptName, orgName);
        if (getScriptProp_(PROP_KEYS.TELEGRAM_ENABLED, 'false') === 'true') {
          var regMsg = '<b>[Wela] มีผู้สมัครสมาชิกใหม่รออนุมัติ</b>\n'
            + 'ชื่อ: ' + escapeHtml_(job.newUser.FullName) + ' (' + escapeHtml_(job.newUser.Nickname) + ')\n'
            + 'กลุ่มงาน: ' + escapeHtml_(job.deptName || '-');
          sendTelegramHtml_(regMsg);
        }
      }
    } catch (e) {
      Logger.log('[WELA NOTIFY DISPATCH WARN] type=' + job.type + ' err=' + (e && e.message ? e.message : String(e)));
    }
  }
}
