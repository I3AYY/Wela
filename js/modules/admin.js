/**
 * Wela v1.1.0 — Admin & Head Management Console (`data-archetype="dashboard"`)
 *
 * Scoped cleanly by RBAC:
 * - Head & Admin: Quotas + SpecificDate Overrides (clears Quota Gate) & Audit Logs (Head sees own only; Admin sees all)
 * - Admin ONLY: Users (Approve/Suspend/RBAC/CountsInHeadcount/Reset Password), Departments CRUD,
 *   Categories CRUD, Special Holidays + Sync Now, Org Settings + Magic Link & QR Generator + Email Quota Meter + Optional Telegram
 */
import { MIN_CALENDAR_DATE, buildMagicLink, resolveConnection } from '../config.js';
import { apiCall, clearSwrCache } from '../api.js';
import { getState, setState } from '../state.js';
import {
  escapeHtml,
  formatThaiDate,
  formatThaiDateTime,
  generateQrSvg,
  qrSvgToPngBlob,
  copyTextToClipboard,
  downloadCsvFile,
  effectiveCategoryScopeKey,
  resolveCategoriesForDepartment,
} from '../utils.js';
import {
  openModal,
  confirmDialog,
  withLoadingModal,
  showToast,
  renderMorphButtonHtml,
  runWithMorphButton,
  renderStateBoxHtml,
} from '../ui.js';
import { getIcon } from '../icons.js';

let activeTab = 'quotas';
let activeContainer = null;
let selectedQuotaDeptId = '';
let selectedCatDeptId = '';
let selectedCatGroupFilter = 'all';
let userStatusFilter = 'all';
let cachedAdminHolidays = null;

async function syncAllCategoriesFromMe() {
  clearSwrCache('auth_me');
  const me = await apiCall('auth.me', {}, { swrKey: 'auth_me' });
  const st = getState();
  const activeDeptId = st.activeDepartmentId || st.user?.departmentId || '';
  const allCats = me.allCategories || me.categories || [];
  const deptCats = me.departmentCategories || resolveCategoriesForDepartment(allCats, activeDeptId);
  setState({
    allCategories: allCats,
    categories: deptCats,
    departments: me.departments || st.departments,
  });
  return me;
}

export function setAdminTab(tab) {
  activeTab = tab;
}

export async function mountAdminView(container, { initialTab = '' } = {}) {
  activeContainer = container;
  const st = getState();
  const isAdmin = st.user?.role === 'admin';
  const isHead = st.user?.role === 'head';

  if (!isAdmin && !isHead) {
    container.innerHTML = renderStateBoxHtml({
      tone: 'error',
      icon: 'lock',
      title: 'จำกัดสิทธิ์การเข้าถึง',
      description: 'หน้านี้สำหรับหัวหน้ากลุ่มงาน (Head) และผู้ดูแลระบบ (Admin) เท่านั้น',
    });
    return;
  }

  if (initialTab) activeTab = initialTab;
  if (!isAdmin && !['quotas', 'audit'].includes(activeTab)) {
    activeTab = 'quotas';
  }
  if (!selectedQuotaDeptId) {
    selectedQuotaDeptId = st.activeDepartmentId || st.user?.departmentId || '';
  }

  renderAdminShell();
  await loadActiveTab();
}

function renderAdminShell() {
  if (!activeContainer) return;
  const st = getState();
  const isAdmin = st.user?.role === 'admin';

  const tabs = [
    { key: 'quotas', label: 'โควต้าและวันพิเศษ', icon: 'sliders', allow: true },
    { key: 'audit', label: 'ประวัติการใช้งาน (Audit)', icon: 'history', allow: true },
    { key: 'users', label: 'ผู้ใช้งาน & สิทธิ์', icon: 'users', allow: isAdmin },
    { key: 'departments', label: 'กลุ่มงาน', icon: 'building', allow: isAdmin },
    { key: 'categories', label: 'ประเภทเวร–ลา', icon: 'layers', allow: isAdmin },
    { key: 'holidays', label: 'วันหยุดไทย', icon: 'calendar', allow: isAdmin },
    { key: 'settings', label: 'ตั้งค่า & Magic Link', icon: 'settings', allow: isAdmin },
  ].filter((t) => t.allow);

  activeContainer.innerHTML = `
    <div class="stack stack--lg" data-archetype="dashboard">
      <header class="row row--between row--wrap">
        <div>
          <h2>${isAdmin ? 'ศูนย์จัดการระบบ (Admin Console)' : 'จัดการกลุ่มงาน (Head Console)'}</h2>
          <p class="text-muted" style="font-size:var(--text-xs);">
            ${isAdmin ? 'จัดการโควต้า บัญชีผู้ใช้ กลุ่มงาน ประเภทเวร–ลา วันหยุด และลิงก์เชิญเข้าองค์กร' : 'กำหนดโควต้าลารายวัน โควต้าเวร โควต้าวันพิเศษ และดูประวัติของตนเอง'}
          </p>
        </div>
      </header>

      <nav class="tab-bar" role="tablist" aria-label="หมวดการจัดการ">
        ${tabs.map((t) => `
          <button type="button" role="tab" class="tab-btn ${activeTab === t.key ? 'is-active' : ''}" data-admin-tab="${t.key}" aria-selected="${activeTab === t.key}">
            ${getIcon(t.icon, 'wela-ico wela-ico--sm')}
            <span>${escapeHtml(t.label)}</span>
          </button>
        `).join('')}
      </nav>

      <div id="admin-tab-stage" class="stack"></div>
    </div>
  `;

  activeContainer.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.adminTab;
      renderAdminShell();
      loadActiveTab();
    });
  });
}

async function loadActiveTab() {
  const stage = activeContainer?.querySelector('#admin-tab-stage');
  if (!stage) return;
  stage.innerHTML = `<div class="skeleton skeleton--cell" style="height:10rem;"></div>`;

  try {
    if (activeTab === 'quotas') await renderQuotasTab(stage);
    else if (activeTab === 'audit') await renderAuditTab(stage);
    else if (activeTab === 'users') await renderUsersTab(stage);
    else if (activeTab === 'departments') await renderDepartmentsTab(stage);
    else if (activeTab === 'categories') await renderCategoriesTab(stage);
    else if (activeTab === 'holidays') await renderHolidaysTab(stage);
    else if (activeTab === 'settings') await renderSettingsTab(stage);
  } catch (err) {
    stage.innerHTML = renderStateBoxHtml({
      tone: 'error',
      icon: 'alert',
      title: 'โหลดข้อมูลไม่สำเร็จ',
      description: err.message || 'เกิดข้อผิดพลาดในการดึงข้อมูล',
      actionId: 'admin-retry',
      actionLabel: 'ลองใหม่',
    });
    stage.querySelector('#admin-retry')?.addEventListener('click', loadActiveTab);
  }
}

/* ==========================================================================
   TAB 1: Quotas + SpecificDate Overrides (Head & Admin)
   ========================================================================== */
async function renderQuotasTab(stage) {
  const st = getState();
  const isAdmin = st.user?.role === 'admin';
  const deptId = isAdmin ? (selectedQuotaDeptId || st.user.departmentId) : st.user.departmentId;
  const res = await apiCall('quota.get', { departmentId: deptId });
  const dept = res.department || {};
  const defaults = res.defaults || [];
  const overrides = res.overrides || [];
  const allCatsPool = st.allCategories?.length ? st.allCategories : (st.categories || []);
  const resolvedDeptCats = resolveCategoriesForDepartment(allCatsPool, deptId);
  const shiftCats = Array.isArray(res.shiftCategories)
    ? res.shiftCategories
    : resolvedDeptCats.filter((c) => c.groupType === 'shift' && c.isActive !== false);

  const getLimit = (scope) => {
    const found = defaults.find((q) => q.scopeKey === scope || (scope === 'LEAVE_POOL' && q.scopeKey === 'leave'));
    return found ? Number(found.dailyLimit) : 2;
  };

  const scopeLabel = (scope) => {
    if (scope === 'LEAVE_POOL' || scope === 'leave') return 'โควต้าลารวมต่อวัน (Leave Pool)';
    const cat = resolvedDeptCats.find((c) => effectiveCategoryScopeKey(c) === scope || c.categoryId === scope)
      || allCatsPool.find((c) => effectiveCategoryScopeKey(c) === scope || c.categoryId === scope);
    return cat ? `เวร: ${cat.name}` : scope;
  };

  const isConfigured = Boolean(res.department?.quotaConfigured ?? res.quotaConfigured);
  stage.innerHTML = `
    <div class="stack stack--lg">
      ${!isConfigured ? `
        <div class="banner banner--warn">
          <div class="banner__body">
            ${getIcon('alert', 'wela-ico')}
            <span>กลุ่มงาน <strong>${escapeHtml(dept.name)}</strong> ยังไม่ได้ยืนยันโควต้า — กรุณากด <strong>"บันทึกโควต้าประจำวัน"</strong> ด้านล่างเพื่อปลดล็อกปฏิทิน</span>
          </div>
        </div>
      ` : `
        <div class="banner banner--ok">
          <div class="banner__body">
            ${getIcon('checkCircle', 'wela-ico')}
            <span>กลุ่มงาน <strong>${escapeHtml(dept.name)}</strong> ตั้งค่าโควต้าเรียบร้อยและเปิดใช้งานปกติ (เพิ่มโควต้าจะเลื่อนคิวสำรองอัตโนมัติ · ลดโควต้าจะไม่ลดขั้นผู้ที่ได้คิวหลักแล้ว)</span>
          </div>
        </div>
      `}

      ${isAdmin && (st.departments || []).length > 1 ? `
        <div class="row">
          <label class="field__label" for="quota-dept-sel">เลือกกลุ่มงาน:</label>
          <select id="quota-dept-sel" class="select" style="width:auto;">
            ${st.departments.map((d) => `<option value="${escapeHtml(d.departmentId)}" ${d.departmentId === dept.departmentId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}
          </select>
        </div>
      ` : ''}

      <form id="quota-defaults-form" class="surface-panel stack">
        <h3>โควต้าปกติประจำวัน (Default Quotas)</h3>
        <div class="form-grid">
          <div class="field">
            <label class="field__label" for="q-leave-pool">โควต้าลารวมต่อวัน (คน/วัน) *</label>
            <input id="q-leave-pool" name="LEAVE_POOL" type="number" min="0" max="50" class="input num-tabular" value="${getLimit('LEAVE_POOL')}" required ${st.offline ? 'disabled' : ''}>
            <span class="field__hint">นับรวมลาป่วย ลากิจ ลาพักผ่อน (ครึ่งวันนับกินโควต้า 1 คิว แต่สถิตินับ 0.5 วัน)</span>
          </div>
          ${shiftCats.map((sc) => {
            const scopeKey = effectiveCategoryScopeKey(sc);
            return `
              <div class="field">
                <label class="field__label" for="q-${escapeHtml(scopeKey)}">เวร: ${escapeHtml(sc.name)} (คน/วัน)</label>
                <input id="q-${escapeHtml(scopeKey)}" name="${escapeHtml(scopeKey)}" type="number" min="0" max="50" class="input num-tabular" value="${getLimit(scopeKey)}" required ${st.offline ? 'disabled' : ''}>
                <span class="field__hint">${escapeHtml(sc.timeRange || '')} · ${sc.dayRule === 'holiday' ? 'เฉพาะวันหยุด' : 'วันทำการ'}</span>
              </div>
            `;
          }).join('')}
        </div>
        <div class="row" style="justify-content:flex-end;">
          ${renderMorphButtonHtml({
            id: 'btn-save-quotas',
            idleText: 'บันทึกโควต้าประจำวัน',
            pendingText: 'กำลังบันทึก...',
            successText: 'บันทึกแล้ว',
            disabled: st.offline,
          })}
        </div>
      </form>

      <!-- SpecificDate Overrides -->
      <section class="surface-panel stack">
        <div class="row row--between row--wrap">
          <div>
            <h3>โควต้าเฉพาะวันพิเศษ (SpecificDate Overrides)</h3>
            <p class="text-muted" style="font-size:var(--text-xs);">ใช้เพิ่มหรือลดโควต้าเฉพาะวันที่ระบุ เช่น ช่วงสงกรานต์ ปีใหม่ หรือช่วงตรวจประเมินคุณภาพ</p>
          </div>
        </div>

        <form id="quota-override-form" class="form-grid" style="align-items:end;">
          <div class="field">
            <label class="field__label" for="ovr-date">วันที่ *</label>
            <input id="ovr-date" name="specificDate" type="date" min="${MIN_CALENDAR_DATE}" value="${MIN_CALENDAR_DATE}" class="input num-tabular" required ${st.offline ? 'disabled' : ''}>
          </div>
          <div class="field">
            <label class="field__label" for="ovr-scope">ขอบเขตโควต้า *</label>
            <select id="ovr-scope" name="scopeKey" class="select" ${st.offline ? 'disabled' : ''}>
              <option value="LEAVE_POOL">โควต้าลารวมต่อวัน</option>
              ${shiftCats.map((sc) => {
                const scopeKey = effectiveCategoryScopeKey(sc);
                return `<option value="${escapeHtml(scopeKey)}">เวร: ${escapeHtml(sc.name)}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="ovr-limit">จำนวนโควต้าเฉพาะวัน (คน) *</label>
            <input id="ovr-limit" name="dailyLimit" type="number" min="0" max="50" value="3" class="input num-tabular" required ${st.offline ? 'disabled' : ''}>
          </div>
          <div class="field">
            <label class="field__label" for="ovr-reason">เหตุผล</label>
            <div class="row">
              <input id="ovr-reason" name="reason" class="input flex-safe" placeholder="เช่น เทศกาล / หลังตรวจ HA" ${st.offline ? 'disabled' : ''}>
              <button type="submit" class="btn btn--soft" ${st.offline ? 'disabled' : ''}>เพิ่มวันพิเศษ</button>
            </div>
          </div>
        </form>

        ${!overrides.length ? `<p class="text-muted" style="font-size:var(--text-sm);">ยังไม่มีโควต้าเฉพาะวันพิเศษ</p>` : `
          <div class="table-scroll-frame">
            <table class="wela-table">
              <colgroup><col style="width:20%;"><col style="width:28%;"><col style="width:14%;"><col style="width:26%;"><col style="width:12%;"></colgroup>
              <thead><tr><th>วันที่</th><th>ประเภทโควต้า</th><th class="col-num">โควต้า</th><th>เหตุผล</th><th>จัดการ</th></tr></thead>
              <tbody>
                ${overrides.map((ov) => `
                  <tr>
                    <td class="num-tabular"><strong>${escapeHtml(formatThaiDate(ov.specificDate, { short: true }))}</strong></td>
                    <td>${escapeHtml(scopeLabel(ov.scopeKey))}</td>
                    <td class="col-num"><strong>${ov.dailyLimit}</strong> คน</td>
                    <td>${escapeHtml(ov.reason || '-')}</td>
                    <td>
                      <button type="button" class="btn btn--ghost btn--sm" style="color:var(--holiday-ink);" data-del-ovr="${escapeHtml(ov.quotaId)}" data-ovr-scope="${escapeHtml(ov.scopeKey)}" data-ovr-date="${escapeHtml(ov.specificDate)}" ${st.offline ? 'disabled' : ''}>
                        ${getIcon('trash', 'wela-ico wela-ico--sm')} ลบ
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </section>
    </div>
  `;

  stage.querySelector('#quota-dept-sel')?.addEventListener('change', (e) => {
    selectedQuotaDeptId = e.target.value;
    loadActiveTab();
  });

  stage.querySelector('#quota-defaults-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = stage.querySelector('#btn-save-quotas');
    const fd = new FormData(e.currentTarget);
    const defs = [];
    for (const [k, v] of fd.entries()) {
      defs.push({ scopeKey: k, dailyLimit: Number(v) });
    }
    await runWithMorphButton(btn, async () => {
      const saved = await apiCall('quota.save', { departmentId: dept.departmentId, defaults: defs });
      clearSwrCache('cal_');
      const promo = saved.promotedBookings?.length || 0;
      showToast(promo ? `บันทึกโควต้าแล้ว และเลื่อนคิวสำรองอัตโนมัติ ${promo} รายการ` : 'บันทึกโควต้าประจำวันเรียบร้อยแล้ว', { tone: 'ok' });
      await loadActiveTab();
    }).catch((err) => showToast(err.message || 'บันทึกโควต้าไม่สำเร็จ', { tone: 'danger' }));
  });

  stage.querySelector('#quota-override-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      const saved = await apiCall('quota.save', {
        departmentId: dept.departmentId,
        defaults: [],
        overrides: [{
          specificDate: String(fd.get('specificDate')),
          scopeKey: String(fd.get('scopeKey')),
          dailyLimit: Number(fd.get('dailyLimit')),
          reason: String(fd.get('reason') || '').trim(),
        }],
      });
      clearSwrCache('cal_');
      const promo = saved.promotedBookings?.length || 0;
      showToast(promo ? `บันทึกวันพิเศษแล้ว + เลื่อนคิวสำรอง ${promo} รายการ` : 'บันทึกโควต้าวันพิเศษแล้ว', { tone: 'ok' });
      await loadActiveTab();
    } catch (err) {
      showToast(err.message || 'เพิ่มโควต้าวันพิเศษไม่สำเร็จ', { tone: 'danger' });
    }
  });

  stage.querySelectorAll('[data-del-ovr]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'ลบโควต้าวันพิเศษ',
        message: 'ต้องการลบโควต้าเฉพาะวันนี้และกลับไปใช้โควต้าปกติใช่หรือไม่?',
        confirmText: 'ลบ',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        await apiCall('quota.save', {
          departmentId: dept.departmentId,
          defaults: [],
          overrides: [{ quotaId: btn.dataset.delOvr, scopeKey: btn.dataset.ovrScope, specificDate: btn.dataset.ovrDate, delete: true }],
        });
        clearSwrCache('cal_');
        showToast('ลบโควต้าวันพิเศษเรียบร้อยแล้ว', { tone: 'ok' });
        await loadActiveTab();
      } catch (err) {
        showToast(err.message || 'ลบไม่สำเร็จ', { tone: 'danger' });
      }
    });
  });
}

/* ==========================================================================
   TAB 2: Audit Logs (Admin sees ALL; Head/Staff see OWN ONLY)
   ========================================================================== */
async function renderAuditTab(stage) {
  const st = getState();
  const isAdmin = st.user?.role === 'admin';
  const res = await apiCall('audit.list', {});
  const logs = res.logs || [];

  stage.innerHTML = `
    <div class="stack">
      <div class="banner banner--info">
        <div class="banner__body">
          ${getIcon('shield', 'wela-ico')}
          <span>
            ${isAdmin
              ? 'สิทธิ์ Admin: แสดงประวัติการเปลี่ยนแปลงทั้งหมดของทุกกลุ่มงานในระบบ'
              : 'สิทธิ์หัวหน้ากลุ่มงาน: ตามนโยบายความเป็นส่วนตัว คุณจะเห็นเฉพาะประวัติที่เกี่ยวข้องกับบัญชีของคุณเท่านั้น'}
          </span>
        </div>
        ${logs.length ? `<button type="button" id="audit-export-csv" class="btn btn--secondary btn--sm">${getIcon('download', 'wela-ico wela-ico--sm')} Export CSV</button>` : ''}
      </div>

      ${!logs.length ? renderStateBoxHtml({
        icon: 'history',
        title: 'ยังไม่มีประวัติการทำรายการ',
        description: 'การสร้าง แก้ไข ยกเลิกรายการ หรือการเลื่อนคิวอัตโนมัติจะถูกบันทึกไว้ที่นี่',
      }) : `
        <div class="table-scroll-frame">
          <table class="wela-table">
            <colgroup><col style="width:19%;"><col style="width:14%;"><col style="width:15%;"><col style="width:52%;"></colgroup>
            <thead><tr><th>วัน-เวลา</th><th>ผู้ดำเนินการ</th><th>เหตุการณ์</th><th>รายละเอียด</th></tr></thead>
            <tbody>
              ${logs.map((l) => `
                <tr>
                  <td class="num-tabular" style="font-size:var(--text-xs);">${escapeHtml(formatThaiDateTime(l.timestamp))}</td>
                  <td><strong>${escapeHtml(l.actorName || '-')}</strong></td>
                  <td><span class="badge badge--neutral">${escapeHtml(l.actionType)}</span></td>
                  <td>${escapeHtml(l.summary)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;

  stage.querySelector('#audit-export-csv')?.addEventListener('click', () => {
    downloadCsvFile(
      'wela-audit-logs',
      ['วัน-เวลา', 'ผู้ดำเนินการ', 'เป้าหมาย', 'ประเภทเหตุการณ์', 'รายละเอียด'],
      logs.map((l) => [l.timestamp, l.actorName, l.targetName, l.actionType, l.summary])
    );
    showToast('ส่งออก Audit Log (CSV) เรียบร้อยแล้ว', { tone: 'ok' });
  });
}

/* ==========================================================================
   TAB 3: Users Approval, RBAC, Headcount Switch & Password Reset (Admin Only)
   ========================================================================== */
async function renderUsersTab(stage) {
  const st = getState();
  const res = await apiCall('admin.users.list', {});
  const allUsers = res.users || [];
  const depts = st.departments || [];
  const deptNameById = Object.fromEntries(depts.map((d) => [d.departmentId, d.name]));

  const filtered = allUsers.filter((u) => userStatusFilter === 'all' || u.status === userStatusFilter);
  const pendingCount = allUsers.filter((u) => u.status === 'pending').length;

  stage.innerHTML = `
    <div class="stack">
      <div class="row row--between row--wrap">
        <div class="pill-group">
          <button type="button" class="pill ${userStatusFilter === 'all' ? 'is-active' : ''}" data-u-filter="all">ทั้งหมด (${allUsers.length})</button>
          <button type="button" class="pill ${userStatusFilter === 'pending' ? 'is-active' : ''}" data-u-filter="pending">รออนุมัติ (${pendingCount})</button>
          <button type="button" class="pill ${userStatusFilter === 'active' ? 'is-active' : ''}" data-u-filter="active">ใช้งานอยู่</button>
          <button type="button" class="pill ${userStatusFilter === 'suspended' ? 'is-active' : ''}" data-u-filter="suspended">ระงับ</button>
        </div>
      </div>

      <div class="table-scroll-frame">
        <table class="wela-table">
          <colgroup><col style="width:24%;"><col style="width:17%;"><col style="width:15%;"><col style="width:13%;"><col style="width:11%;"><col style="width:20%;"></colgroup>
          <thead>
            <tr>
              <th>ผู้ใช้</th>
              <th>กลุ่มงาน</th>
              <th>บทบาท</th>
              <th>สถานะ</th>
              <th>นับกำลังคน</th>
              <th>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map((u) => `
              <tr>
                <td>
                  <div><strong>${escapeHtml(u.nickname)}</strong> · ${escapeHtml(u.fullName)}</div>
                  <div class="text-subtle" style="font-size:var(--text-xs);">${escapeHtml(u.username)} · ${escapeHtml(u.position || '')}</div>
                </td>
                <td>
                  <select class="select" style="min-height:2rem;padding:0.2rem 0.5rem;" data-user-dept="${escapeHtml(u.userId)}" ${st.offline ? 'disabled' : ''}>
                    ${depts.map((d) => `<option value="${escapeHtml(d.departmentId)}" ${d.departmentId === u.departmentId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}
                  </select>
                </td>
                <td>
                  <select class="select" style="min-height:2rem;padding:0.2rem 0.5rem;" data-user-role="${escapeHtml(u.userId)}" ${st.offline ? 'disabled' : ''}>
                    <option value="staff" ${u.role === 'staff' ? 'selected' : ''}>Staff</option>
                    <option value="head" ${u.role === 'head' ? 'selected' : ''}>Head</option>
                    <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
                  </select>
                </td>
                <td>
                  <span class="badge ${u.status === 'active' ? 'badge--festive' : u.status === 'pending' ? 'badge--standby' : 'badge--holiday'}">
                    ${u.status === 'active' ? 'ใช้งานอยู่' : u.status === 'pending' ? 'รออนุมัติ' : 'ระงับ'}
                  </span>
                </td>
                <td>
                  <input type="checkbox" role="switch" class="wela-switch" data-user-hc="${escapeHtml(u.userId)}" ${u.countsInHeadcount ? 'checked' : ''} ${st.offline ? 'disabled' : ''} aria-label="นับในกำลังคน ${escapeHtml(u.nickname)}">
                </td>
                <td>
                  <div class="row row--wrap" style="gap:0.3rem;">
                    ${u.status !== 'active' ? `<button type="button" class="btn btn--soft btn--sm" data-user-status="${escapeHtml(u.userId)}" data-next-status="active" ${st.offline ? 'disabled' : ''}>อนุมัติ</button>` : ''}
                    ${u.status === 'active' && u.userId !== st.user?.userId ? `<button type="button" class="btn btn--danger-soft btn--sm" data-user-status="${escapeHtml(u.userId)}" data-next-status="suspended" ${st.offline ? 'disabled' : ''}>ระงับ</button>` : ''}
                    <button type="button" class="btn btn--ghost btn--sm" data-user-reset="${escapeHtml(u.userId)}" data-user-nick="${escapeHtml(u.nickname)}" ${st.offline ? 'disabled' : ''} title="รีเซ็ตรหัสผ่าน">
                      ${getIcon('key', 'wela-ico wela-ico--sm')}
                    </button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  stage.querySelectorAll('[data-u-filter]').forEach((b) => {
    b.addEventListener('click', () => { userStatusFilter = b.dataset.uFilter; renderUsersTab(stage); });
  });

  const updateUser = async (userId, patch, msg) => {
    try {
      await withLoadingModal(
        {
          title: 'กำลังอัปเดตข้อมูลผู้ใช้',
          subtitle: 'กำลังบันทึกการเปลี่ยนแปลงสิทธิ์และสถานะ...',
          successTitle: 'บันทึกสำเร็จ',
          errorTitle: 'อัปเดตผู้ใช้ไม่สำเร็จ',
        },
        async () => {
          await apiCall('admin.users.update', { userId, ...patch });
          clearSwrCache('cal_');
          showToast(msg, { tone: 'ok' });
        }
      );
      await renderUsersTab(stage);
    } catch {
      await renderUsersTab(stage);
    }
  };

  stage.querySelectorAll('[data-user-role]').forEach((sel) => {
    sel.addEventListener('change', () => updateUser(sel.dataset.userRole, { role: sel.value }, 'อัปเดตบทบาทเรียบร้อยแล้ว'));
  });
  stage.querySelectorAll('[data-user-dept]').forEach((sel) => {
    sel.addEventListener('change', () => updateUser(sel.dataset.userDept, { departmentId: sel.value }, `ย้ายกลุ่มงานเป็น ${deptNameById[sel.value] || ''} แล้ว`));
  });
  stage.querySelectorAll('[data-user-hc]').forEach((cb) => {
    cb.addEventListener('change', () => updateUser(cb.dataset.userHc, { countsInHeadcount: cb.checked }, 'อัปเดตการนับกำลังคนแล้ว'));
  });
  stage.querySelectorAll('[data-user-status]').forEach((btn) => {
    btn.addEventListener('click', () => updateUser(btn.dataset.userStatus, { status: btn.dataset.nextStatus }, btn.dataset.nextStatus === 'active' ? 'อนุมัติบัญชีเรียบร้อยแล้ว' : 'ระงับบัญชีเรียบร้อยแล้ว'));
  });
  stage.querySelectorAll('[data-user-reset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: `รีเซ็ตรหัสผ่านของ ${btn.dataset.userNick}`,
        message: 'ระบบจะออกรหัสผ่านชั่วคราวใหม่และบังคับออกจากระบบทุกอุปกรณ์เดิมทันที ต้องการดำเนินการต่อหรือไม่?',
        confirmText: 'รีเซ็ตรหัสผ่าน',
        tone: 'danger',
        icon: 'key',
      });
      if (!ok) return;
      try {
        const res = await withLoadingModal(
          {
            title: 'กำลังรีเซ็ตรหัสผ่าน',
            subtitle: 'กำลังสร้างรหัสผ่านชั่วคราวและยกเลิกเซสชันเดิม...',
            successTitle: 'ออกรหัสผ่านชั่วคราวแล้ว',
            errorTitle: 'รีเซ็ตรหัสผ่านไม่สำเร็จ',
          },
          () => apiCall('admin.users.resetPassword', { userId: btn.dataset.userReset })
        );
        const tempPw = res.temporaryPassword || res.tempPassword || 'Wela2570!';
        openModal({
          title: 'รหัสผ่านชั่วคราวใหม่',
          icon: 'key',
          size: 'sm',
          bodyHtml: `
            <div class="stack">
              <p>แจ้งรหัสผ่านชั่วคราวนี้ให้ <strong>${escapeHtml(btn.dataset.userNick)}</strong> เพื่อเข้าสู่ระบบและเปลี่ยนรหัสผ่านใหม่:</p>
              <div class="surface-panel code-id" style="text-align:center;font-size:1.2rem;font-weight:700;">${escapeHtml(tempPw)}</div>
            </div>
          `,
          footerHtml: `
            <button type="button" id="copy-temp-pw" class="btn btn--primary">${getIcon('copy', 'wela-ico wela-ico--sm')} คัดลอกรหัส</button>
            <button type="button" class="btn btn--secondary" data-modal-close>ปิด</button>
          `,
          onMount: (dlg) => {
            dlg.querySelector('#copy-temp-pw')?.addEventListener('click', async () => {
              await copyTextToClipboard(tempPw);
              showToast('คัดลอกรหัสผ่านชั่วคราวแล้ว', { tone: 'ok' });
            });
          },
        });
      } catch {
        // Error already displayed by withLoadingModal
      }
    });
  });
}

/* ==========================================================================
   TAB 4: Departments CRUD (Admin Only)
   ========================================================================== */
async function renderDepartmentsTab(stage) {
  const st = getState();
  const depts = st.departments || [];

  stage.innerHTML = `
    <div class="stack">
      <form id="dept-add-form" class="surface-panel form-grid" style="align-items:end;">
        <div class="field">
          <label class="field__label" for="new-dept-name">เพิ่มกลุ่มงานใหม่ *</label>
          <input id="new-dept-name" name="name" class="input" placeholder="เช่น กลุ่มงานพยาธิวิทยากายวิภาค" required ${st.offline ? 'disabled' : ''}>
        </div>
        <div class="field">
          <label class="field__label" for="new-dept-code">รหัสย่อ *</label>
          <div class="row">
            <input id="new-dept-code" name="code" class="input code-id flex-safe" placeholder="ANATPATH" required ${st.offline ? 'disabled' : ''}>
            <button type="submit" class="btn btn--primary" ${st.offline ? 'disabled' : ''}>${getIcon('plus', 'wela-ico wela-ico--sm')} เพิ่มกลุ่มงาน</button>
          </div>
        </div>
      </form>

      <div class="table-scroll-frame">
        <table class="wela-table">
          <colgroup><col style="width:40%;"><col style="width:16%;"><col style="width:24%;"><col style="width:20%;"></colgroup>
          <thead><tr><th>ชื่อกลุ่มงาน</th><th>รหัสย่อ</th><th>สถานะโควต้า</th><th>เปิดใช้งาน</th></tr></thead>
          <tbody>
            ${depts.map((d) => `
              <tr>
                <td><strong>${escapeHtml(d.name)}</strong></td>
                <td class="code-id">${escapeHtml(d.code)}</td>
                <td><span class="badge ${d.quotaConfigured ? 'badge--festive' : 'badge--standby'}">${d.quotaConfigured ? 'ตั้งโควต้าแล้ว' : 'ยังไม่ตั้งโควต้า'}</span></td>
                <td>
                  <input type="checkbox" role="switch" class="wela-switch" data-dept-active="${escapeHtml(d.departmentId)}" ${d.isActive !== false ? 'checked' : ''} ${st.offline ? 'disabled' : ''}>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  stage.querySelector('#dept-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await withLoadingModal(
        {
          title: 'กำลังเพิ่มกลุ่มงานใหม่',
          subtitle: 'กำลังบันทึกข้อมูลกลุ่มงานและสร้างรายการเริ่มต้น...',
          successTitle: 'เพิ่มกลุ่มงานสำเร็จ',
          errorTitle: 'บันทึกกลุ่มงานไม่สำเร็จ',
        },
        async () => {
          const res = await apiCall('admin.departments.save', {
            name: String(fd.get('name')).trim(),
            code: String(fd.get('code')).trim().toUpperCase(),
          });
          if (res.departments) setState({ departments: res.departments });
          showToast('เพิ่มกลุ่มงานเรียบร้อยแล้ว (อย่าลืมตั้งค่าโควต้าของกลุ่มงานใหม่)', { tone: 'ok' });
        }
      );
      await renderDepartmentsTab(stage);
    } catch {
      // Error already displayed by withLoadingModal
    }
  });

  stage.querySelectorAll('[data-dept-active]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const target = depts.find((d) => d.departmentId === cb.dataset.deptActive);
      if (!target) return;
      try {
        await withLoadingModal(
          {
            title: 'กำลังอัปเดตสถานะกลุ่มงาน',
            subtitle: `กำลังปรับสถานะของ ${target.name}...`,
            successTitle: 'อัปเดตสถานะแล้ว',
            errorTitle: 'อัปเดตกลุ่มงานไม่สำเร็จ',
          },
          async () => {
            const res = await apiCall('admin.departments.save', {
              departmentId: target.departmentId,
              name: target.name,
              code: target.code,
              isActive: cb.checked,
            });
            if (res.departments) setState({ departments: res.departments });
            showToast('อัปเดตสถานะกลุ่มงานแล้ว', { tone: 'ok' });
          }
        );
      } catch {
        cb.checked = !cb.checked;
      }
    });
  });
}

/* ==========================================================================
   TAB 5: Categories CRUD (Shifts, Leaves, Duties — Admin Only)
   ========================================================================== */
async function renderCategoriesTab(stage) {
  let st = getState();
  if (!st.allCategories?.length) {
    await syncAllCategoriesFromMe();
    st = getState();
  }
  const depts = st.departments || [];
  if (!selectedCatDeptId) {
    selectedCatDeptId = st.activeDepartmentId || st.user?.departmentId || depts[0]?.departmentId || 'ALL';
  }
  if (selectedCatDeptId !== 'ALL' && !depts.some((d) => d.departmentId === selectedCatDeptId)) {
    selectedCatDeptId = depts[0]?.departmentId || 'ALL';
  }

  const deptScope = selectedCatDeptId === 'ALL' ? '' : selectedCatDeptId;
  const targetDept = depts.find((d) => d.departmentId === deptScope);
  const allCats = st.allCategories?.length ? st.allCategories : (st.categories || []);
  const resolvedCats = resolveCategoriesForDepartment(allCats, deptScope);
  const visibleCats = resolvedCats.filter(
    (c) => selectedCatGroupFilter === 'all' || c.groupType === selectedCatGroupFilter
  );

  const dayRuleLabel = (rule) => {
    if (rule === 'workday') return 'วันทำการ';
    if (rule === 'holiday') return 'วันหยุด';
    return 'ทุกวัน';
  };

  stage.innerHTML = `
    <div class="stack">
      <!-- Department Selector + Group Filter Bar -->
      <section class="surface-panel stack stack--sm">
        <div class="row row--between row--wrap" style="gap:0.75rem;">
          <div class="row row--wrap" style="gap:0.5rem;">
            <label class="field__label" for="cat-dept-sel">จัดการประเภทสำหรับกลุ่มงาน:</label>
            <select id="cat-dept-sel" class="select" style="width:auto;min-width:15rem;">
              <option value="ALL" ${selectedCatDeptId === 'ALL' ? 'selected' : ''}>ค่าเริ่มต้นกลาง (ใช้ร่วมกันทุกกลุ่มงาน)</option>
              ${depts.map((d) => `
                <option value="${escapeHtml(d.departmentId)}" ${selectedCatDeptId === d.departmentId ? 'selected' : ''}>
                  ${escapeHtml(d.name)} (${escapeHtml(d.code)})
                </option>
              `).join('')}
            </select>
          </div>
          <div class="pill-group" role="group" aria-label="กรองตามหมวดหมู่">
            <button type="button" class="pill ${selectedCatGroupFilter === 'all' ? 'is-active' : ''}" data-cat-grp="all" aria-pressed="${selectedCatGroupFilter === 'all'}">ทั้งหมด (${resolvedCats.length})</button>
            <button type="button" class="pill ${selectedCatGroupFilter === 'shift' ? 'is-active' : ''}" data-cat-grp="shift" aria-pressed="${selectedCatGroupFilter === 'shift'}">เวร</button>
            <button type="button" class="pill ${selectedCatGroupFilter === 'leave' ? 'is-active' : ''}" data-cat-grp="leave" aria-pressed="${selectedCatGroupFilter === 'leave'}">ลา</button>
            <button type="button" class="pill ${selectedCatGroupFilter === 'duty' ? 'is-active' : ''}" data-cat-grp="duty" aria-pressed="${selectedCatGroupFilter === 'duty'}">ไปราชการ</button>
          </div>
        </div>
        <p class="field__hint">
          ${selectedCatDeptId === 'ALL'
            ? 'กำลังแก้ไข <strong>ค่าเริ่มต้นกลาง</strong> — การเปลี่ยนแปลงมีผลกับทุกกลุ่มงานที่ยังไม่ได้ปรับแต่งแยกเฉพาะ'
            : `กำลังจัดการสำหรับ <strong>${escapeHtml(targetDept?.name || selectedCatDeptId)}</strong> — การแก้ไขหรือสลับเปิด/ปิดค่าเริ่มต้นกลางจะสร้างการปรับแต่งเฉพาะกลุ่มงานนี้โดยไม่กระทบกลุ่มงานอื่น`}
        </p>
      </section>

      <form id="cat-add-form" class="surface-panel stack">
        <div class="row row--between row--wrap" style="gap:0.5rem;">
          <h3>เพิ่มประเภทเวร / ลา / ไปราชการ</h3>
          ${selectedCatDeptId === 'ALL'
            ? `<span class="badge badge--neutral">เพิ่มเป็นค่าเริ่มต้นกลาง (ใช้ร่วมกันทุกกลุ่มงาน)</span>`
            : `<span class="badge badge--brand">เพิ่มเฉพาะกลุ่มงาน: ${escapeHtml(targetDept?.name || selectedCatDeptId)}</span>`}
        </div>
        <div class="form-grid">
          <div class="field">
            <label class="field__label" for="cat-grp">หมวดหมู่ *</label>
            <select id="cat-grp" name="groupType" class="select" ${st.offline ? 'disabled' : ''}>
              <option value="shift">เวรปฏิบัติงาน (shift)</option>
              <option value="leave">ประเภทการลา (leave)</option>
              <option value="duty">ไปราชการ / อบรม (duty)</option>
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="cat-name">ชื่อเต็ม *</label>
            <input id="cat-name" name="name" class="input" placeholder="เช่น เวรเตรียมชิ้นเนื้อ / ลาพิเศษ" required ${st.offline ? 'disabled' : ''}>
          </div>
          <div class="field">
            <label class="field__label" for="cat-short">ชื่อย่อบนปฏิทิน *</label>
            <input id="cat-short" name="shortLabel" class="input" placeholder="เช่น ชิ้นเนื้อ" required ${st.offline ? 'disabled' : ''}>
          </div>
          <div class="field">
            <label class="field__label" for="cat-time">ช่วงเวลา (สำหรับเวร)</label>
            <input id="cat-time" name="timeRange" class="input" placeholder="เช่น 00:00–08:00" ${st.offline ? 'disabled' : ''}>
          </div>
          <div class="field">
            <label class="field__label" for="cat-dayrule">กฎวันลงรายการ</label>
            <select id="cat-dayrule" name="dayRule" class="select" ${st.offline ? 'disabled' : ''}>
              <option value="all">ทุกวัน (all)</option>
              <option value="workday">เฉพาะวันทำการ (workday)</option>
              <option value="holiday">เฉพาะวันหยุด (holiday)</option>
            </select>
          </div>
        </div>
        <div class="row row--wrap" style="gap:1rem;font-size:var(--text-sm);">
          <label class="row"><input type="checkbox" name="consumesQuota" checked ${st.offline ? 'disabled' : ''}> กินโควต้า</label>
          <label class="row"><input type="checkbox" name="allowHalfDay" ${st.offline ? 'disabled' : ''}> อนุญาตครึ่งวัน</label>
          <label class="row"><input type="checkbox" name="countsHolidays" ${st.offline ? 'disabled' : ''}> นับรวมวันหยุด</label>
          <button type="submit" class="btn btn--primary btn--sm" style="margin-left:auto;" ${st.offline ? 'disabled' : ''}>${getIcon('plus', 'wela-ico wela-ico--sm')} เพิ่มประเภท</button>
        </div>
      </form>

      <div class="table-scroll-frame">
        <table class="wela-table">
          <colgroup>
            <col style="width:10%;">
            <col style="width:26%;">
            <col style="width:12%;">
            <col style="width:9%;">
            <col style="width:9%;">
            <col style="width:9%;">
            <col style="width:9%;">
            <col style="width:16%;">
          </colgroup>
          <thead>
            <tr>
              <th>กลุ่ม</th>
              <th>ชื่อประเภท / ที่มา</th>
              <th>เวลา/เงื่อนไข</th>
              <th>กินโควต้า</th>
              <th>ครึ่งวัน</th>
              <th>นับวันหยุด</th>
              <th>เปิดใช้</th>
              <th>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${visibleCats.map((c) => {
              const isOverride = Boolean(c.departmentId && c.baseCategoryId);
              const isDeptCustom = Boolean(c.departmentId && !c.baseCategoryId);
              const originBadge = isOverride
                ? '<span class="badge badge--standby">ปรับแต่งเฉพาะกลุ่มงาน</span>'
                : isDeptCustom
                  ? '<span class="badge badge--brand">เฉพาะกลุ่มงานนี้</span>'
                  : '<span class="badge badge--neutral">ค่าเริ่มต้นกลาง</span>';
              return `
                <tr>
                  <td><span class="badge badge--${c.groupType}">${c.groupType === 'shift' ? 'เวร' : c.groupType === 'duty' ? 'ไปราชการ' : 'ลา'}</span></td>
                  <td>
                    <div><strong>${escapeHtml(c.name)}</strong> <span class="text-subtle">(${escapeHtml(c.shortLabel)})</span></div>
                    <div style="margin-top:0.2rem;">${originBadge}</div>
                  </td>
                  <td style="font-size:var(--text-xs);">${escapeHtml(c.timeRange || dayRuleLabel(c.dayRule))}</td>
                  <td><input type="checkbox" role="switch" class="wela-switch" data-cat-flag="${escapeHtml(c.categoryId)}" data-flag="consumesQuota" ${c.consumesQuota ? 'checked' : ''} ${st.offline ? 'disabled' : ''}></td>
                  <td><input type="checkbox" role="switch" class="wela-switch" data-cat-flag="${escapeHtml(c.categoryId)}" data-flag="allowHalfDay" ${c.allowHalfDay ? 'checked' : ''} ${st.offline ? 'disabled' : ''}></td>
                  <td><input type="checkbox" role="switch" class="wela-switch" data-cat-flag="${escapeHtml(c.categoryId)}" data-flag="countsHolidays" ${c.countsHolidays ? 'checked' : ''} ${st.offline ? 'disabled' : ''}></td>
                  <td><input type="checkbox" role="switch" class="wela-switch" data-cat-flag="${escapeHtml(c.categoryId)}" data-flag="isActive" ${c.isActive !== false ? 'checked' : ''} ${st.offline ? 'disabled' : ''}></td>
                  <td>
                    <div class="row row--wrap" style="gap:0.25rem;">
                      <button type="button" class="btn btn--ghost btn--sm" data-cat-edit="${escapeHtml(c.categoryId)}" ${st.offline ? 'disabled' : ''} title="แก้ไขประเภท">
                        ${getIcon('edit', 'wela-ico wela-ico--sm')} แก้ไข
                      </button>
                      ${isOverride ? `
                        <button type="button" class="btn btn--soft btn--sm" data-cat-reset="${escapeHtml(c.categoryId)}" ${st.offline ? 'disabled' : ''} title="คืนค่าเริ่มต้นกลาง">
                          ${getIcon('rotateCcw', 'wela-ico wela-ico--sm')} คืนค่าเริ่มต้น
                        </button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  stage.querySelector('#cat-dept-sel')?.addEventListener('change', (e) => {
    selectedCatDeptId = e.target.value;
    renderCategoriesTab(stage);
  });

  stage.querySelectorAll('[data-cat-grp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCatGroupFilter = btn.dataset.catGrp;
      renderCategoriesTab(stage);
    });
  });

  stage.querySelector('#cat-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await withLoadingModal(
        {
          title: 'กำลังเพิ่มประเภทรายการ',
          subtitle: 'กำลังบันทึกและอัปเดตข้อมูลประเภทเวร–ลา...',
          successTitle: 'เพิ่มประเภทสำเร็จ',
          errorTitle: 'เพิ่มประเภทไม่สำเร็จ',
        },
        async () => {
          await apiCall('admin.categories.save', {
            departmentId: deptScope,
            groupType: String(fd.get('groupType')),
            name: String(fd.get('name')).trim(),
            shortLabel: String(fd.get('shortLabel')).trim(),
            timeRange: String(fd.get('timeRange') || '').trim(),
            dayRule: String(fd.get('dayRule') || 'all'),
            consumesQuota: fd.get('consumesQuota') === 'on',
            allowHalfDay: fd.get('allowHalfDay') === 'on',
            countsHolidays: fd.get('countsHolidays') === 'on',
          });
          clearSwrCache('cal_');
          await syncAllCategoriesFromMe();
          showToast('เพิ่มประเภทเรียบร้อยแล้ว', { tone: 'ok' });
        }
      );
      await renderCategoriesTab(stage);
    } catch {
      // Error already displayed by withLoadingModal
    }
  });

  stage.querySelectorAll('[data-cat-flag]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const cat = resolvedCats.find((c) => c.categoryId === cb.dataset.catFlag);
      if (!cat) return;
      try {
        await withLoadingModal(
          {
            title: 'กำลังบันทึกการตั้งค่าประเภท',
            subtitle: `${cat.name}...`,
            successTitle: 'บันทึกการตั้งค่าแล้ว',
            errorTitle: 'บันทึกไม่สำเร็จ',
            autoCloseMs: 1100,
          },
          async () => {
            await apiCall('admin.categories.save', {
              categoryId: cat.categoryId,
              departmentId: deptScope,
              groupType: cat.groupType,
              name: cat.name,
              shortLabel: cat.shortLabel,
              timeRange: cat.timeRange || '',
              dayRule: cat.dayRule || 'all',
              countsHolidays: cat.countsHolidays,
              allowHalfDay: cat.allowHalfDay,
              consumesQuota: cat.consumesQuota,
              isActive: cat.isActive !== false,
              [cb.dataset.flag]: cb.checked,
            });
            clearSwrCache('cal_');
            await syncAllCategoriesFromMe();
            showToast('บันทึกการตั้งค่าประเภทแล้ว', { tone: 'ok' });
          }
        );
        await renderCategoriesTab(stage);
      } catch {
        cb.checked = !cb.checked;
      }
    });
  });

  stage.querySelectorAll('[data-cat-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = resolvedCats.find((c) => c.categoryId === btn.dataset.catEdit);
      if (!cat) return;
      openModal({
        title: `แก้ไขประเภท: ${cat.name}`,
        icon: 'edit',
        size: 'sm',
        bodyHtml: `
          <form id="cat-edit-modal-form" class="stack">
            <div class="field">
              <label class="field__label" for="edit-cat-name">ชื่อเต็ม *</label>
              <input id="edit-cat-name" name="name" class="input" value="${escapeHtml(cat.name)}" required>
            </div>
            <div class="field">
              <label class="field__label" for="edit-cat-short">ชื่อย่อบนปฏิทิน *</label>
              <input id="edit-cat-short" name="shortLabel" class="input" value="${escapeHtml(cat.shortLabel)}" required>
            </div>
            <div class="field">
              <label class="field__label" for="edit-cat-time">ช่วงเวลา (สำหรับเวร)</label>
              <input id="edit-cat-time" name="timeRange" class="input" value="${escapeHtml(cat.timeRange || '')}" placeholder="เช่น 08:00–16:00">
            </div>
            <div class="field">
              <label class="field__label" for="edit-cat-rule">กฎวันลงรายการ</label>
              <select id="edit-cat-rule" name="dayRule" class="select">
                <option value="all" ${(cat.dayRule || 'all') === 'all' ? 'selected' : ''}>ทุกวัน (all)</option>
                <option value="workday" ${cat.dayRule === 'workday' ? 'selected' : ''}>เฉพาะวันทำการ (workday)</option>
                <option value="holiday" ${cat.dayRule === 'holiday' ? 'selected' : ''}>เฉพาะวันหยุด (holiday)</option>
              </select>
            </div>
            <div class="row row--wrap" style="gap:0.9rem;font-size:var(--text-sm);">
              <label class="row"><input type="checkbox" name="consumesQuota" ${cat.consumesQuota ? 'checked' : ''}> กินโควต้า</label>
              <label class="row"><input type="checkbox" name="allowHalfDay" ${cat.allowHalfDay ? 'checked' : ''}> ครึ่งวัน</label>
              <label class="row"><input type="checkbox" name="countsHolidays" ${cat.countsHolidays ? 'checked' : ''}> นับวันหยุด</label>
              <label class="row"><input type="checkbox" name="isActive" ${cat.isActive !== false ? 'checked' : ''}> เปิดใช้</label>
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn--secondary" data-modal-close>ยกเลิก</button>
          <button type="submit" form="cat-edit-modal-form" class="btn btn--primary">${getIcon('check', 'wela-ico wela-ico--sm')} บันทึกการแก้ไข</button>
        `,
        onMount: (dlg, close) => {
          dlg.querySelector('#cat-edit-modal-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.currentTarget);
            try {
              await withLoadingModal(
                {
                  title: 'กำลังบันทึกการแก้ไขประเภท',
                  subtitle: `${String(fd.get('name')).trim()}...`,
                  successTitle: 'บันทึกการแก้ไขแล้ว',
                  errorTitle: 'แก้ไขประเภทไม่สำเร็จ',
                },
                async () => {
                  await apiCall('admin.categories.save', {
                    categoryId: cat.categoryId,
                    departmentId: deptScope,
                    groupType: cat.groupType,
                    name: String(fd.get('name')).trim(),
                    shortLabel: String(fd.get('shortLabel')).trim(),
                    timeRange: String(fd.get('timeRange') || '').trim(),
                    dayRule: String(fd.get('dayRule') || 'all'),
                    consumesQuota: fd.get('consumesQuota') === 'on',
                    allowHalfDay: fd.get('allowHalfDay') === 'on',
                    countsHolidays: fd.get('countsHolidays') === 'on',
                    isActive: fd.get('isActive') === 'on',
                  });
                  clearSwrCache('cal_');
                  await syncAllCategoriesFromMe();
                  close();
                  showToast('บันทึกการแก้ไขประเภทเรียบร้อยแล้ว', { tone: 'ok' });
                }
              );
              await renderCategoriesTab(stage);
            } catch {
              // Error already displayed by withLoadingModal
            }
          });
        },
      });
    });
  });

  stage.querySelectorAll('[data-cat-reset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cat = resolvedCats.find((c) => c.categoryId === btn.dataset.catReset);
      if (!cat) return;
      const ok = await confirmDialog({
        title: 'คืนค่าเริ่มต้นกลาง',
        message: `ต้องการลบการปรับแต่งเฉพาะกลุ่มงานของ "${cat.name}" และกลับไปใช้ค่าเริ่มต้นกลางใช่หรือไม่?`,
        confirmText: 'คืนค่าเริ่มต้น',
        tone: 'danger',
        icon: 'rotateCcw',
      });
      if (!ok) return;
      try {
        await withLoadingModal(
          {
            title: 'กำลังคืนค่าเริ่มต้นกลาง',
            subtitle: `กำลังกู้คืนค่าเริ่มต้นสำหรับ ${cat.name}...`,
            successTitle: 'คืนค่าเริ่มต้นแล้ว',
            errorTitle: 'คืนค่าเริ่มต้นไม่สำเร็จ',
          },
          async () => {
            await apiCall('admin.categories.save', {
              categoryId: cat.categoryId,
              departmentId: deptScope,
              resetToDefault: true,
            });
            clearSwrCache('cal_');
            await syncAllCategoriesFromMe();
            showToast('คืนค่าเริ่มต้นกลางเรียบร้อยแล้ว', { tone: 'ok' });
          }
        );
        await renderCategoriesTab(stage);
      } catch {
        // Error already displayed by withLoadingModal
      }
    });
  });
}

/* ==========================================================================
   TAB 6: Special Holidays CRUD + Sync Thai Holidays Now (Admin Only)
   ========================================================================== */
async function renderHolidaysTab(stage) {
  const st = getState();
  const settingsRes = await apiCall('admin.settings.get', {});
  const holidays = cachedAdminHolidays || settingsRes.holidays || st.monthData?.holidays || [];

  stage.innerHTML = `
    <div class="stack">
      <div class="banner banner--info">
        <div class="banner__body">
          ${getIcon('calendar', 'wela-ico')}
          <div>
            <strong>ซิงก์วันหยุดไทยอัตโนมัติรายวัน (Google Thai Holidays)</strong>
            <div style="font-size:var(--text-xs);">
              ซิงก์ล่าสุด: ${escapeHtml(formatThaiDateTime(settingsRes.lastHolidaySync))} · แยกวันหยุดราชการ (หยุดจริง) ออกจากเทศกาลสากล (เช่น คริสต์มาส) และไม่เขียนทับวันที่ Admin ตั้งเอง
            </div>
          </div>
        </div>
        <button type="button" id="btn-sync-holidays" class="btn btn--primary btn--sm" ${st.offline ? 'disabled' : ''}>
          ${getIcon('refresh', 'wela-ico wela-ico--sm')} ซิงก์วันหยุดตอนนี้
        </button>
      </div>

      <form id="holiday-add-form" class="surface-panel form-grid" style="align-items:end;">
        <div class="field">
          <label class="field__label" for="hol-date">วันที่ *</label>
          <input id="hol-date" name="date" type="date" min="${MIN_CALENDAR_DATE}" value="${MIN_CALENDAR_DATE}" class="input num-tabular" required>
        </div>
        <div class="field">
          <label class="field__label" for="hol-title">ชื่อวันสำคัญ / วันหยุดพิเศษ *</label>
          <input id="hol-title" name="title" class="input" placeholder="เช่น วันหยุดราชการกรณีพิเศษ" required>
        </div>
        <div class="field">
          <label class="field__label" for="hol-kind">ประเภทวัน *</label>
          <select id="hol-kind" name="holidayKind" class="select">
            <option value="public_holiday">วันหยุดราชการ (หยุดจริง / ข้ามเมื่อลา)</option>
            <option value="observance">วันสำคัญ / เทศกาลสากล (วันทำงานปกติ)</option>
          </select>
        </div>
        <div class="field">
          <button type="submit" class="btn btn--primary" ${st.offline ? 'disabled' : ''}>${getIcon('plus', 'wela-ico wela-ico--sm')} บันทึกวันหยุด (Admin)</button>
        </div>
      </form>

      <div class="table-scroll-frame">
        <table class="wela-table">
          <colgroup><col style="width:20%;"><col style="width:36%;"><col style="width:18%;"><col style="width:14%;"><col style="width:12%;"></colgroup>
          <thead><tr><th>วันที่</th><th>ชื่อวันหยุด / เทศกาล</th><th>ประเภท</th><th>แหล่งข้อมูล</th><th>จัดการ</th></tr></thead>
          <tbody>
            ${holidays.map((h) => `
              <tr>
                <td class="num-tabular"><strong>${escapeHtml(formatThaiDate(h.date, { short: true }))}</strong></td>
                <td>${escapeHtml(h.title)}</td>
                <td><span class="badge ${h.isNonWorkingDay ? 'badge--holiday' : 'badge--festive'}">${h.isNonWorkingDay ? 'วันหยุดราชการ' : 'เทศกาล (ทำงานปกติ)'}</span></td>
                <td><span class="badge ${h.source === 'admin' ? 'badge--brand' : 'badge--neutral'}">${h.source === 'admin' ? 'Admin ตั้งเอง' : 'Google Sync'}</span></td>
                <td>
                  <button type="button" class="btn btn--ghost btn--sm" style="color:var(--holiday-ink);" data-del-hol="${escapeHtml(h.holidayId)}" ${st.offline ? 'disabled' : ''}>
                    ${getIcon('trash', 'wela-ico wela-ico--sm')} ลบ
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  stage.querySelector('#btn-sync-holidays')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await withLoadingModal(
        {
          title: 'กำลังซิงก์วันหยุดไทย',
          subtitle: 'กำลังดึงวันหยุดจาก Google Thai Holidays โดยไม่ทับวันที่ Admin ตั้ง...',
          successTitle: 'ซิงก์วันหยุดสำเร็จ',
          errorTitle: 'ซิงก์วันหยุดไม่สำเร็จ',
        },
        async () => {
          const res = await apiCall('admin.holidays.syncNow', {});
          clearSwrCache('cal_');
          const total = res.totalCount ?? res.totalHolidays ?? 0;
          const preserved = res.preservedAdminCount ?? res.adminPreserved ?? 0;
          showToast(`ซิงก์วันหยุดไทยสำเร็จ (${total} รายการ · คงวันหยุดของ Admin ${preserved} รายการ)`, { tone: 'ok' });
        }
      );
      await renderHolidaysTab(stage);
    } catch {
      btn.disabled = false;
    }
  });

  stage.querySelector('#holiday-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await withLoadingModal(
        {
          title: 'กำลังบันทึกวันหยุด',
          subtitle: 'กำลังอัปเดตรายการวันหยุดในปฏิทิน...',
          successTitle: 'บันทึกวันหยุดแล้ว',
          errorTitle: 'บันทึกวันหยุดไม่สำเร็จ',
        },
        async () => {
          const saved = await apiCall('admin.holidays.save', {
            date: String(fd.get('date')),
            title: String(fd.get('title')).trim(),
            holidayKind: String(fd.get('holidayKind')),
          });
          if (Array.isArray(saved.holidays)) cachedAdminHolidays = saved.holidays;
          clearSwrCache('cal_');
          showToast('บันทึกวันหยุดเรียบร้อยแล้ว (ซิงก์อัตโนมัติจะไม่เขียนทับรายการนี้)', { tone: 'ok' });
        }
      );
      await renderHolidaysTab(stage);
    } catch {
      // Error already displayed by withLoadingModal
    }
  });

  stage.querySelectorAll('[data-del-hol]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'ลบรายการวันหยุด',
        message: 'ต้องการลบรายการวันหยุดนี้ออกจากปฏิทินใช่หรือไม่?',
        confirmText: 'ลบ',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        await withLoadingModal(
          {
            title: 'กำลังลบวันหยุด',
            subtitle: 'กำลังอัปเดตปฏิทิน...',
            successTitle: 'ลบวันหยุดแล้ว',
            errorTitle: 'ลบวันหยุดไม่สำเร็จ',
          },
          async () => {
            const delRes = await apiCall('admin.holidays.save', { holidayId: btn.dataset.delHol, delete: true });
            if (Array.isArray(delRes.holidays)) cachedAdminHolidays = delRes.holidays;
            clearSwrCache('cal_');
            showToast('ลบวันหยุดเรียบร้อยแล้ว', { tone: 'ok' });
          }
        );
        await renderHolidaysTab(stage);
      } catch {
        // Error already displayed by withLoadingModal
      }
    });
  });
}

/* ==========================================================================
   TAB 7: Org Settings + Magic Link & QR Generator + Email Quota + Telegram
   ========================================================================== */
async function renderSettingsTab(stage) {
  const st = getState();
  const cfg = await apiCall('admin.settings.get', {});
  const conn = resolveConnection();
  const liveMagicLink = conn.apiUrl
    ? buildMagicLink(conn.apiUrl)
    : `${window.location.origin}${window.location.pathname}`;
  const qrSvg = generateQrSvg(liveMagicLink, { size: 210 });
  const emailQuota = Number(cfg.emailQuotaRemaining ?? 100);
  const emailPct = Math.min(100, Math.max(0, emailQuota));

  stage.innerHTML = `
    <div class="stack stack--lg">
      <!-- Magic Link & QR Code Invitation -->
      <section class="surface-panel stack">
        <h3>สร้าง Magic Link & QR Code เชื่อมต่อองค์กร</h3>
        <p class="text-muted" style="font-size:var(--text-sm);">
          ส่งลิงก์หรือแปะ QR Code นี้ในห้องแล็บ เพื่อให้เจ้าหน้าที่เชื่อมต่อเซิร์ฟเวอร์องค์กรใน 1 คลิก โดยไม่ต้องฝัง URL ไว้ในโค้ดสาธารณะ
        </p>

        <div class="row row--wrap" style="gap:1.5rem;align-items:flex-start;">
          <div class="qr-card">
            ${qrSvg}
            <strong style="font-size:var(--text-sm);text-align:center;">${escapeHtml(cfg.orgName || st.orgName)}</strong>
            <span style="font-size:var(--text-2xs);color:#466661;">สแกนด้วยกล้องมือถือเพื่อเปิด Wela</span>
          </div>

          <div class="stack flex-safe" style="min-width:16rem;">
            <div class="field">
              <label class="field__label" for="magic-link-box">Magic Link ${conn.mode === 'demo' ? '(ตัวอย่างในโหมดทดลอง)' : 'องค์กรของคุณ'}</label>
              <input id="magic-link-box" class="input code-id" value="${escapeHtml(liveMagicLink)}" readonly>
            </div>
            <div class="row row--wrap">
              <button type="button" id="btn-copy-magic" class="btn btn--primary btn--sm">
                ${getIcon('copy', 'wela-ico wela-ico--sm')} คัดลอก Magic Link
              </button>
              <button type="button" id="btn-download-qr" class="btn btn--secondary btn--sm">
                ${getIcon('download', 'wela-ico wela-ico--sm')} ดาวน์โหลด QR (.svg)
              </button>
              <button type="button" id="btn-download-qr-png" class="btn btn--secondary btn--sm">
                ${getIcon('download', 'wela-ico wela-ico--sm')} ดาวน์โหลด QR (.png)
              </button>
              <button type="button" id="btn-print-qr" class="btn btn--ghost btn--sm">
                ${getIcon('printer', 'wela-ico wela-ico--sm')} พิมพ์ใบแปะห้องแล็บ
              </button>
            </div>
            <div class="banner banner--info" style="font-size:var(--text-xs);">
              <div class="banner__body">
                ${getIcon('smartphone', 'wela-ico wela-ico--sm')}
                <span>
                  <strong>หมายเหตุสำหรับ iOS Safari PWA:</strong> แนะนำให้เจ้าหน้าที่เปิด Magic Link ใน Safari -> กดปุ่มแชร์ -> เลือก "เพิ่มไปยังหน้าจอโฮม" และหากตัวแอปบนหน้าจอโฮมถามหาเซิร์ฟเวอร์ครั้งแรก ให้คัดลอก Magic Link นี้ไปวาง 1 ครั้ง (เพราะ iOS แยกพื้นที่จัดเก็บระหว่าง Safari กับ Home Screen PWA)
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Org Name, Email Quota Meter & Optional Telegram Bot -->
      <form id="org-settings-form" class="surface-panel stack">
        <h3>การตั้งค่าองค์กรและการแจ้งเตือน</h3>

        <div class="field">
          <label class="field__label" for="set-org-name">ชื่อหน่วยงาน / องค์กร (เช่น โรงพยาบาล, บริษัท) *</label>
          <input id="set-org-name" name="orgName" class="input" value="${escapeHtml(cfg.orgName || '')}" required ${st.offline ? 'disabled' : ''}>
        </div>

        <div class="hairline-section stack stack--sm">
          <div class="row row--between">
            <div>
              <strong>เปิดการแจ้งเตือนทางอีเมล (GAS MailApp)</strong>
              <div class="field__hint">ส่งอีเมล HTML เมื่อเลื่อนคิวสำรอง อนุมัติบัญชี และมีผู้สมัครใหม่ (ไม่กระทบการส่ง OTP)</div>
            </div>
            <input type="checkbox" role="switch" name="emailNotifyEnabled" class="wela-switch" ${cfg.emailNotifyEnabled !== false ? 'checked' : ''} ${st.offline ? 'disabled' : ''}>
          </div>
          <div class="stack stack--sm" style="margin-top:0.35rem;">
            <div class="row row--between" style="font-size:var(--text-xs);">
              <span class="text-muted">โควต้าส่งอีเมลคงเหลือวันนี้ (GAS MailApp)</span>
              <strong class="num-tabular">${emailQuota} ฉบับ</strong>
            </div>
            <div style="height:8px;border-radius:99px;background:var(--surface-sunken);overflow:hidden;">
              <div style="height:100%;width:${emailPct}%;background:${emailQuota < 20 ? 'var(--holiday)' : 'var(--brand)'};border-radius:99px;"></div>
            </div>
          </div>
        </div>

        <div class="hairline-section stack">
          <div class="row row--between">
            <div>
              <strong>Telegram Bot แจ้งเตือนเสริม (ไม่บังคับ — ปิดเป็นค่าเริ่มต้น)</strong>
              <div class="field__hint">Bot Token ถูกเก็บใน GAS PropertiesService เท่านั้น และไม่เคยส่งค่าดิบกลับมาที่หน้าเว็บ</div>
            </div>
            <input type="checkbox" role="switch" name="telegramEnabled" class="wela-switch" ${cfg.telegramEnabled ? 'checked' : ''} ${st.offline ? 'disabled' : ''}>
          </div>

          <div class="form-grid">
            <div class="field">
              <label class="field__label" for="set-tg-token">Telegram Bot Token ${cfg.hasTelegramToken ? '<span class="badge badge--festive">บันทึก Token ไว้แล้ว</span>' : ''}</label>
              <input id="set-tg-token" name="telegramBotToken" type="password" class="input code-id" placeholder="${cfg.hasTelegramToken ? 'เว้นว่างไว้หากต้องการใช้ Token เดิม' : 'กรอก Bot Token จาก BotFather'}" ${st.offline ? 'disabled' : ''}>
            </div>
            <div class="field">
              <label class="field__label" for="set-tg-chat">Telegram Chat ID / Group ID</label>
              <input id="set-tg-chat" name="telegramChatId" class="input code-id" value="${escapeHtml(cfg.telegramChatId || '')}" placeholder="-100xxxxxxxxxx" ${st.offline ? 'disabled' : ''}>
            </div>
          </div>
        </div>

        <div class="row row--between row--wrap">
          <button type="button" id="btn-test-notify" class="btn btn--secondary" ${st.offline ? 'disabled' : ''}>
            ${getIcon('send', 'wela-ico wela-ico--sm')} ทดสอบส่งแจ้งเตือน
          </button>
          ${renderMorphButtonHtml({
            id: 'btn-save-settings',
            idleText: 'บันทึกการตั้งค่า',
            pendingText: 'กำลังบันทึก...',
            successText: 'บันทึกแล้ว',
            disabled: st.offline,
          })}
        </div>
      </form>
    </div>
  `;

  stage.querySelector('#btn-copy-magic')?.addEventListener('click', async () => {
    await copyTextToClipboard(liveMagicLink);
    showToast('คัดลอก Magic Link เรียบร้อยแล้ว', { tone: 'ok' });
  });

  stage.querySelector('#btn-download-qr')?.addEventListener('click', () => {
    const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wela-magic-link-qr.svg';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 400);
  });

  stage.querySelector('#btn-download-qr-png')?.addEventListener('click', async () => {
    try {
      const blob = await qrSvgToPngBlob(qrSvg, 640);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'wela-magic-link-qr.png';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 500);
      showToast('ดาวน์โหลด QR Code (.png) เรียบร้อยแล้ว', { tone: 'ok' });
    } catch (err) {
      showToast(err.message || 'สร้างไฟล์ PNG ไม่สำเร็จ', { tone: 'danger' });
    }
  });

  stage.querySelector('#btn-print-qr')?.addEventListener('click', () => window.print());

  stage.querySelector('#org-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = stage.querySelector('#btn-save-settings');
    const fd = new FormData(e.currentTarget);
    const payload = {
      orgName: String(fd.get('orgName') || '').trim(),
      emailNotifyEnabled: fd.get('emailNotifyEnabled') === 'on',
      telegramEnabled: fd.get('telegramEnabled') === 'on',
      telegramChatId: String(fd.get('telegramChatId') || '').trim(),
    };
    const rawToken = String(fd.get('telegramBotToken') || '').trim();
    if (rawToken) payload.telegramBotToken = rawToken;

    await runWithMorphButton(btn, async () => {
      await withLoadingModal(
        {
          title: 'กำลังบันทึกการตั้งค่าองค์กร',
          subtitle: 'กำลังอัปเดตชื่อองค์กรและการตั้งค่าการแจ้งเตือน...',
          successTitle: 'บันทึกการตั้งค่าสำเร็จ',
          errorTitle: 'บันทึกการตั้งค่าไม่สำเร็จ',
        },
        async () => {
          const saved = await apiCall('admin.settings.save', payload);
          setState({ orgName: saved.orgName || payload.orgName });
          showToast('บันทึกการตั้งค่าองค์กรเรียบร้อยแล้ว', { tone: 'ok' });
        }
      );
      await renderSettingsTab(stage);
    }).catch(() => {});
  });

  stage.querySelector('#btn-test-notify')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await withLoadingModal(
        {
          title: 'กำลังทดสอบส่งการแจ้งเตือน',
          subtitle: 'กำลังส่งข้อความทดสอบไปยังช่องทางที่เปิดใช้งาน...',
          successTitle: 'ส่งการแจ้งเตือนทดสอบสำเร็จ',
          errorTitle: 'ทดสอบแจ้งเตือนไม่สำเร็จ',
        },
        async () => {
          const res = await apiCall('admin.settings.testNotify', {});
          showToast(res.message || 'ส่งการแจ้งเตือนทดสอบเรียบร้อยแล้ว', { tone: 'ok' });
        }
      );
    } catch {
      // Error already displayed by withLoadingModal
    } finally {
      if (btn.isConnected) btn.disabled = false;
    }
  });
}
