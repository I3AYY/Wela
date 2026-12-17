/**
 * Wela v1.1.0 — Booking Create / Edit / Preview / Detail / Cancel Native <dialog> Modals
 *
 * - Supports Shift, Leave, and Official Duty booking
 * - Date range (`startDate..endDate`) + Half-day period (`full`/`am`/`pm`)
 * - Proxy target user dropdown for Admin & Head
 * - Live `bookings.preview` showing skipped weekends/public holidays & per-day Confirmed vs Standby status
 * - Soft Warning alert when leave/duty overlaps a shift on same day (explicit user confirm required)
 * - Edit same-date leave category preserves QueueTimestamp; changing date re-queues & auto-promotes old date
 */
import { MIN_CALENDAR_DATE } from '../config.js';
import { apiCall, clearSwrCache } from '../api.js';
import { getState, getAvatarDataUrl } from '../state.js';
import {
  escapeHtml,
  clampToMinDate,
  formatThaiDate,
  formatThaiDateTime,
  getPeriodLabel,
  renderAvatarHtml,
  resolveCategoriesForDepartment,
} from '../utils.js';
import {
  openModal,
  confirmDialog,
  withLoadingModal,
  showToast,
  renderMorphButtonHtml,
  runWithMorphButton,
} from '../ui.js';
import { getIcon } from '../icons.js';

export function openBookingModal({
  initialDate = '',
  editBooking = null,
  members = [],
  categories = [],
  quotaConfigured = true,
  onSaved = null,
}) {
  const st = getState();
  const user = st.user;
  const isEdit = Boolean(editBooking);
  const canProxy = !isEdit && (user?.role === 'admin' || user?.role === 'head');
  const activeDeptId = isEdit
    ? (editBooking.departmentId || st.activeDepartmentId || user?.departmentId || '')
    : (st.activeDepartmentId || user?.departmentId || '');
  const resolvedCats = (categories && categories.length)
    ? categories
    : resolveCategoriesForDepartment(st.allCategories?.length ? st.allCategories : (st.categories || []), activeDeptId);
  const activeCats = resolvedCats.filter((c) => c.isActive !== false);
  const allCatsLookup = [...(st.allCategories || []), ...(st.categories || []), ...resolvedCats];
  const editFallbackCat = isEdit ? allCatsLookup.find((c) => c.categoryId === editBooking?.categoryId) : null;

  const getCatsForTarget = (targetUserId) => {
    if (!targetUserId || !st.allCategories?.length) return activeCats;
    const member = members.find((m) => m.userId === targetUserId);
    const deptId = member?.departmentId || activeDeptId;
    if (!deptId || deptId === activeDeptId) return activeCats;
    return resolveCategoriesForDepartment(st.allCategories, deptId).filter((c) => c.isActive !== false);
  };

  const defaultGroup = isEdit
    ? editBooking.groupType
    : (!quotaConfigured ? 'duty' : 'leave');
  const defaultDate = clampToMinDate(isEdit ? editBooking.date : (initialDate || st.selectedDate || MIN_CALENDAR_DATE));

  let selectedGroup = defaultGroup;
  let lastPreview = null;
  let previewSeq = 0;

  const groupCats = (grp, targetUserId = '') => {
    const base = getCatsForTarget(targetUserId).filter((c) => c.groupType === grp);
    if (isEdit && editFallbackCat && editFallbackCat.groupType === grp && !base.some((c) => c.categoryId === editFallbackCat.categoryId)) {
      return [...base, editFallbackCat];
    }
    return base;
  };

  const bodyHtml = `
    <form id="booking-form" class="stack">
      ${!quotaConfigured && !isEdit ? `
        <div class="banner banner--warn">
          <div class="banner__body">
            ${getIcon('alert', 'wela-ico')}
            <span>กลุ่มงานนี้ยังไม่ได้ตั้งค่าโควต้าประจำวัน จึงเปิดให้ลงเฉพาะกลุ่ม <strong>ไปราชการ / ประชุม / อบรม</strong> จนกว่าจะตั้งค่าโควต้า</span>
          </div>
        </div>
      ` : ''}

      <div class="field">
        <span class="field__label">หมวดหมู่รายการ</span>
        <div class="pill-group" id="bk-group-pills">
          <button type="button" class="pill ${selectedGroup === 'leave' ? 'is-active' : ''}" data-group="leave" ${!quotaConfigured && !isEdit ? 'disabled' : ''}>
            ${getIcon('heart', 'wela-ico wela-ico--sm')} ลางาน
          </button>
          <button type="button" class="pill ${selectedGroup === 'shift' ? 'is-active' : ''}" data-group="shift" ${!quotaConfigured && !isEdit ? 'disabled' : ''}>
            ${getIcon('clock', 'wela-ico wela-ico--sm')} ลงเวร
          </button>
          <button type="button" class="pill ${selectedGroup === 'duty' ? 'is-active' : ''}" data-group="duty">
            ${getIcon('briefcase', 'wela-ico wela-ico--sm')} ไปราชการ / ประชุม / อบรม
          </button>
        </div>
      </div>

      ${canProxy ? `
        <div class="field">
          <label class="field__label" for="bk-target-user">ลงรายการให้เจ้าหน้าที่</label>
          <select id="bk-target-user" name="targetUserId" class="select">
            ${members.map((m) => `
              <option value="${escapeHtml(m.userId)}" ${m.userId === user.userId ? 'selected' : ''}>
                ${escapeHtml(m.nickname)} — ${escapeHtml(m.fullName)} ${m.userId === user.userId ? '(ตนเอง)' : ''}
              </option>
            `).join('')}
          </select>
        </div>
      ` : ''}

      <div class="field">
        <label class="field__label" for="bk-category">ประเภทรายการ *</label>
        <select id="bk-category" name="categoryId" class="select" required></select>
        <span id="bk-cat-hint" class="field__hint"></span>
      </div>

      <div class="form-grid">
        <div class="field">
          <label class="field__label" for="bk-start-date">${isEdit ? 'วันที่ *' : 'ตั้งแต่วันที่ *'}</label>
          <input id="bk-start-date" name="startDate" type="date" class="input num-tabular" min="${MIN_CALENDAR_DATE}" value="${escapeHtml(defaultDate)}" required>
        </div>
        ${!isEdit ? `
          <div class="field">
            <label class="field__label" for="bk-end-date">ถึงวันที่ *</label>
            <input id="bk-end-date" name="endDate" type="date" class="input num-tabular" min="${MIN_CALENDAR_DATE}" value="${escapeHtml(defaultDate)}" required>
          </div>
        ` : `
          <div class="field">
            <span class="field__label">กฎลำดับคิวเมื่อแก้ไข</span>
            <div id="bk-edit-queue-note" class="field__hint" style="padding-top:0.35rem;">
              เปลี่ยนเฉพาะประเภทการลาในวันเดิม จะ<strong>คงลำดับคิวเดิมไว้</strong>
            </div>
          </div>
        `}
      </div>

      <div class="field" id="bk-period-wrap">
        <label class="field__label" for="bk-period">ช่วงเวลา</label>
        <select id="bk-period" name="period" class="select">
          <option value="full">เต็มวัน (1.0 วัน)</option>
          <option value="am">ครึ่งวันเช้า (สถิติ 0.5 วัน · กินโควต้า 1 คิว)</option>
          <option value="pm">ครึ่งวันบ่าย (สถิติ 0.5 วัน · กินโควต้า 1 คิว)</option>
        </select>
      </div>

      <div class="field">
        <label class="field__label" for="bk-note">หมายเหตุเพิ่มเติม (ไม่บังคับ)</label>
        <textarea id="bk-note" name="note" class="textarea" rows="2" placeholder="เช่น ธุระส่วนตัว / อบรมเรื่อง... / แลกเวรกับ...">${escapeHtml(editBooking?.note || '')}</textarea>
      </div>

      ${!isEdit ? `
        <div id="bk-preview-box" class="stack stack--sm">
          <div class="field__label">ตรวจสอบรายการและคิวก่อนบันทึก</div>
          <div id="bk-preview-content" class="preview-list">
            <span class="text-muted" style="font-size:var(--text-xs);">กำลังคำนวณวันทำงานและคิว...</span>
          </div>
        </div>
      ` : ''}

      <div id="bk-soft-warning" class="banner banner--warn hidden">
        <div class="banner__body">
          ${getIcon('alert', 'wela-ico')}
          <div class="stack stack--sm">
            <strong id="bk-soft-warning-text"></strong>
            <label class="row" style="cursor:pointer;font-size:var(--text-xs);">
              <input type="checkbox" id="bk-confirm-warning">
              <span>รับทราบคำเตือนและยืนยันบันทึกควบคู่กัน</span>
            </label>
          </div>
        </div>
      </div>

      <div id="bk-error" class="field__error hidden" role="alert"></div>
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn--secondary" data-modal-close>ยกเลิก</button>
    ${renderMorphButtonHtml({
      id: 'bk-submit-btn',
      type: 'button',
      idleText: isEdit ? 'บันทึกการแก้ไข' : 'ยืนยันบันทึกรายการ',
      pendingText: 'กำลังบันทึก...',
      successText: 'บันทึกสำเร็จ',
      idleIcon: 'check',
    })}
  `;

  openModal({
    title: isEdit ? 'แก้ไขรายการเวร / วันลา' : 'เพิ่มรายการเวร / ลา / ไปราชการ',
    icon: isEdit ? 'edit' : 'calendarPlus',
    bodyHtml,
    footerHtml,
    onMount: (dlg, close) => {
      const catSelect = dlg.querySelector('#bk-category');
      const catHint = dlg.querySelector('#bk-cat-hint');
      const startEl = dlg.querySelector('#bk-start-date');
      const endEl = dlg.querySelector('#bk-end-date');
      const periodWrap = dlg.querySelector('#bk-period-wrap');
      const periodEl = dlg.querySelector('#bk-period');
      const targetEl = dlg.querySelector('#bk-target-user');
      const noteEl = dlg.querySelector('#bk-note');
      const previewContent = dlg.querySelector('#bk-preview-content');
      const softWarnBox = dlg.querySelector('#bk-soft-warning');
      const softWarnText = dlg.querySelector('#bk-soft-warning-text');
      const confirmWarnCb = dlg.querySelector('#bk-confirm-warning');
      const errEl = dlg.querySelector('#bk-error');
      const submitBtn = dlg.querySelector('#bk-submit-btn');
      const editQueueNote = dlg.querySelector('#bk-edit-queue-note');

      const populateCategories = (keepCatId = '') => {
        const list = groupCats(selectedGroup, targetEl ? targetEl.value : '');
        if (!list.length) {
          catSelect.innerHTML = `<option value="">— ไม่มีประเภทที่เปิดใช้งานในหมวดนี้ —</option>`;
          catHint.textContent = 'กลุ่มงานนี้ปิดใช้งานประเภทในหมวดนี้ทั้งหมด กรุณาเลือกหมวดอื่นหรือติดต่อ Admin';
          periodWrap.classList.add('hidden');
          submitBtn.disabled = true;
          return;
        }
        catSelect.innerHTML = list.map((c) => `
          <option value="${escapeHtml(c.categoryId)}" ${c.categoryId === keepCatId ? 'selected' : ''}>
            ${escapeHtml(c.name)}${c.timeRange ? ` (${escapeHtml(c.timeRange)})` : ''}
          </option>
        `).join('');
        updateCategoryMeta();
      };

      const updateCategoryMeta = () => {
        const currentCats = getCatsForTarget(targetEl ? targetEl.value : '');
        const cat = currentCats.find((c) => c.categoryId === catSelect.value)
          || (editFallbackCat?.categoryId === catSelect.value ? editFallbackCat : null);
        if (!cat) return;
        const notes = [];
        if (cat.groupType === 'shift') {
          if (cat.dayRule === 'workday') notes.push('ลงได้เฉพาะวันทำการปกติ (จันทร์–ศุกร์ที่ไม่ใช่วันหยุดราชการ)');
          else if (cat.dayRule === 'holiday') notes.push('ลงได้เฉพาะวันเสาร์–อาทิตย์และวันหยุดราชการ');
        } else {
          notes.push(cat.countsHolidays ? 'นับรวมวันหยุดเสาร์–อาทิตย์และนักขัตฤกษ์' : 'ข้ามวันเสาร์–อาทิตย์และวันหยุดราชการอัตโนมัติ');
          notes.push(cat.consumesQuota ? 'ใช้โควต้าลารายวัน' : 'ไม่กินโควต้าลารายวัน (แต่หักกำลังคนคงเหลือ)');
        }
        catHint.textContent = notes.join(' · ');

        const multiDay = !isEdit && endEl && endEl.value && endEl.value !== startEl.value;
        if (cat.allowHalfDay && !multiDay) {
          periodWrap.classList.remove('hidden');
        } else {
          periodWrap.classList.add('hidden');
          periodEl.value = 'full';
        }
      };

      let previewTimer = 0;
      const schedulePreview = () => {
        if (isEdit) {
          if (editQueueNote) {
            const moved = startEl.value !== editBooking.date;
            editQueueNote.innerHTML = moved
              ? '<span class="text-warn">ย้ายวันที่: จะเข้าคิวต่อท้ายของวันใหม่ และเลื่อนคิวสำรองของวันเดิมอัตโนมัติ</span>'
              : 'เปลี่ยนเฉพาะประเภทในวันเดิม จะ<strong>คงลำดับคิวเดิมไว้</strong>';
          }
          return;
        }
        clearTimeout(previewTimer);
        previewTimer = setTimeout(runPreview, 150);
      };

      const runPreview = async () => {
        if (!previewContent) return;
        const seq = ++previewSeq;
        errEl.classList.add('hidden');
        softWarnBox.classList.add('hidden');
        confirmWarnCb.checked = false;

        if (endEl && endEl.value < startEl.value) {
          endEl.value = startEl.value;
        }
        updateCategoryMeta();

        if (!catSelect.value) {
          previewContent.innerHTML = `<span class="text-muted" style="font-size:var(--text-xs);">กรุณาเลือกประเภทรายการก่อน</span>`;
          submitBtn.disabled = true;
          return;
        }

        previewContent.innerHTML = `<span class="text-muted" style="font-size:var(--text-xs);">กำลังคำนวณวันทำงานและสถานะคิว...</span>`;

        try {
          const res = await apiCall('bookings.preview', {
            targetUserId: targetEl ? targetEl.value : undefined,
            categoryId: catSelect.value,
            startDate: startEl.value,
            endDate: endEl ? endEl.value : startEl.value,
            period: periodEl.value,
          });
          if (seq !== previewSeq) return;
          lastPreview = res;

          const days = res.days || [];
          const included = days.filter((d) => d.willBeIncluded !== false && d.predictedStatus !== 'skipped');
          const skipped = days.filter((d) => d.willBeIncluded === false || d.predictedStatus === 'skipped');

          const hardErrMsgs = [];
          const softWarnMsgs = [];
          for (const d of included) {
            for (const he of d.hardErrors || []) {
              hardErrMsgs.push(typeof he === 'string' ? he : he.message);
            }
            for (const sw of d.softWarnings || []) {
              softWarnMsgs.push(typeof sw === 'string' ? sw : sw.message);
            }
          }

          if (hardErrMsgs.length) {
            errEl.textContent = hardErrMsgs[0];
            errEl.classList.remove('hidden');
          }

          if (softWarnMsgs.length) {
            softWarnText.textContent = softWarnMsgs[0];
            softWarnBox.classList.remove('hidden');
          }

          const rowsHtml = days.map((d) => {
            if (d.willBeIncluded === false || d.predictedStatus === 'skipped') {
              return `
                <div class="preview-row preview-row--skipped">
                  <span class="num-tabular">${escapeHtml(formatThaiDate(d.date, { short: true }))}</span>
                  <span>${escapeHtml(d.skipLabel || d.skipReason || 'ข้ามวันหยุด')}</span>
                </div>
              `;
            }
            const status = d.predictedStatus || 'confirmed';
            const pos = d.predictedPosition || 1;
            const qBadge = status === 'standby'
              ? `<span class="badge badge--standby">สำรอง #${pos}</span>`
              : `<span class="badge badge--festive">คิวหลัก #${pos}</span>`;
            const holTag = d.holidayTitle
              ? `<span class="badge badge--festive">${escapeHtml(d.holidayTitle)}</span>`
              : '';
            return `
              <div class="preview-row">
                <div class="row row--wrap">
                  <strong class="num-tabular">${escapeHtml(formatThaiDate(d.date, { short: true }))}</strong>
                  <span>${escapeHtml(getPeriodLabel(periodEl.value))}</span>
                  ${holTag}
                </div>
                <div class="row">
                  ${d.effectiveLimit !== null && d.effectiveLimit !== undefined ? `<span class="text-subtle num-tabular">โควต้า ${d.effectiveLimit}</span>` : ''}
                  ${qBadge}
                </div>
              </div>
            `;
          }).join('');

          previewContent.innerHTML = rowsHtml || `<span class="text-muted" style="font-size:var(--text-xs);">ไม่มีวันทำงานในช่วงที่เลือก</span>`;
          const canSubmit = included.length > 0 && !res.hasHardErrors && hardErrMsgs.length === 0;
          submitBtn.disabled = !canSubmit;
        } catch (err) {
          if (seq !== previewSeq) return;
          lastPreview = null;
          previewContent.innerHTML = `<span class="text-danger" style="font-size:var(--text-xs);">${escapeHtml(err.message)}</span>`;
          submitBtn.disabled = true;
        }
      };

      // Group pill switching
      dlg.querySelectorAll('#bk-group-pills [data-group]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          selectedGroup = btn.dataset.group;
          dlg.querySelectorAll('#bk-group-pills [data-group]').forEach((b) => b.classList.toggle('is-active', b === btn));
          populateCategories();
          schedulePreview();
        });
      });

      catSelect.addEventListener('change', () => { updateCategoryMeta(); schedulePreview(); });
      startEl.addEventListener('change', () => {
        if (endEl && endEl.value < startEl.value) endEl.value = startEl.value;
        updateCategoryMeta();
        schedulePreview();
      });
      endEl?.addEventListener('change', () => { updateCategoryMeta(); schedulePreview(); });
      periodEl.addEventListener('change', schedulePreview);
      targetEl?.addEventListener('change', () => {
        populateCategories(catSelect.value);
        schedulePreview();
      });

      // Initialize selects
      populateCategories(isEdit ? editBooking.categoryId : '');
      if (isEdit && editBooking.period) periodEl.value = editBooking.period;
      schedulePreview();

      // Submit handler
      submitBtn.addEventListener('click', async () => {
        errEl.classList.add('hidden');
        const hasSoftWarn = !softWarnBox.classList.contains('hidden');
        if (hasSoftWarn && !confirmWarnCb.checked) {
          errEl.textContent = 'กรุณาติ๊กยืนยันรับทราบคำเตือนก่อนบันทึก';
          errEl.classList.remove('hidden');
          return;
        }

        await runWithMorphButton(submitBtn, async () => {
          try {
            if (isEdit) {
              const res = await apiCall('bookings.update', {
                bookingId: editBooking.bookingId,
                categoryId: catSelect.value,
                date: startEl.value,
                period: periodEl.value,
                note: noteEl.value.trim(),
              });
              clearSwrCache('cal_');
              const promoCount = res.promotedBookings?.length || 0;
              showToast(
                promoCount > 0
                  ? `แก้ไขรายการสำเร็จ และเลื่อนคิวสำรองขึ้นเป็นคิวหลักอัตโนมัติ ${promoCount} รายการ`
                  : 'บันทึกการแก้ไขเรียบร้อยแล้ว',
                { tone: 'ok' }
              );
            } else {
              const res = await apiCall('bookings.create', {
                targetUserId: targetEl ? targetEl.value : undefined,
                categoryId: catSelect.value,
                startDate: startEl.value,
                endDate: endEl ? endEl.value : startEl.value,
                period: periodEl.value,
                note: noteEl.value.trim(),
                confirmSoftWarnings: hasSoftWarn && confirmWarnCb.checked,
              });
              clearSwrCache('cal_');
              const created = res.bookings || [];
              const standbyCnt = created.filter((b) => b.queueStatus === 'standby').length;
              showToast(
                standbyCnt > 0
                  ? `บันทึกแล้ว ${created.length} วัน (มีคิวสำรอง ${standbyCnt} วัน ระบบจะเลื่อนคิวอัตโนมัติหากมีที่ว่าง)`
                  : `บันทึกรายการเรียบร้อยแล้ว (${created.length} วัน)`,
                { tone: 'ok' }
              );
            }
            close();
            if (typeof onSaved === 'function') await onSaved();
          } catch (err) {
            errEl.textContent = err.message || 'ไม่สามารถบันทึกได้';
            errEl.classList.remove('hidden');
            throw err;
          }
        }).catch(() => {});
      });
    },
  });
}

/**
 * Colleague Entry Detail Modal (viewable by everyone in the same department; Edit/Cancel gated by RBAC & offline)
 */
export function openBookingDetailModal({
  booking,
  member,
  category,
  allBookings = [],
  onEdit = null,
  onCancelled = null,
}) {
  const st = getState();
  const user = st.user;
  const offline = st.offline;
  const avatarUrl = getAvatarDataUrl(booking.userId, member?.avatarVersion || 0);

  const isOwn = user?.userId === booking.userId;
  const isPrivileged = user?.role === 'admin' || (user?.role === 'head' && user.departmentId === booking.departmentId);
  const canModify = !offline && (isPrivileged || isOwn);

  const sameGroupCount = allBookings.filter(
    (b) => b.bookingGroupId === booking.bookingGroupId && b.queueStatus !== 'cancelled'
  ).length;

  const statusBadge = booking.queueStatus === 'standby'
    ? `<span class="badge badge--standby">คิวสำรอง #${booking.queuePosition || '?'}</span>`
    : (booking.groupType === 'duty'
      ? `<span class="badge badge--duty">ไปราชการ / ยืนยันแล้ว</span>`
      : `<span class="badge badge--festive">คิวหลัก #${booking.queuePosition || 1}</span>`);

  const groupBadgeClass = booking.groupType === 'shift' ? 'badge--shift' : booking.groupType === 'duty' ? 'badge--duty' : 'badge--leave';
  const groupLabel = booking.groupType === 'shift' ? 'เวรปฏิบัติงาน' : booking.groupType === 'duty' ? 'ไปราชการ/อบรม' : 'ลางาน';

  const bodyHtml = `
    <div class="stack">
      <div class="row" style="gap:0.85rem;">
        ${renderAvatarHtml({ userId: booking.userId, nickname: member?.nickname, fullName: member?.fullName, dataUrl: avatarUrl, size: 'md' })}
        <div class="flex-safe">
          <div style="font-weight:600;font-size:1.05rem;">${escapeHtml(member?.fullName || member?.nickname || booking.userId)}</div>
          <div class="text-muted" style="font-size:var(--text-xs);">
            ชื่อเล่น: <strong>${escapeHtml(member?.nickname || '-')}</strong> · ${escapeHtml(member?.position || 'เจ้าหน้าที่')}
          </div>
        </div>
      </div>

      <div class="hairline-section stack stack--sm" style="font-size:var(--text-sm);">
        <div class="row row--between row--wrap">
          <span class="text-muted">ประเภท</span>
          <div class="row">
            <span class="badge ${groupBadgeClass}">${groupLabel}</span>
            <strong>${escapeHtml(category?.name || booking.categoryId)}</strong>
          </div>
        </div>
        ${category?.timeRange ? `
          <div class="row row--between">
            <span class="text-muted">ช่วงเวลาเวร</span>
            <span class="num-tabular">${escapeHtml(category.timeRange)}</span>
          </div>
        ` : ''}
        <div class="row row--between">
          <span class="text-muted">วันที่</span>
          <strong class="num-tabular">${escapeHtml(formatThaiDate(booking.date, { includeWeekday: true }))}</strong>
        </div>
        <div class="row row--between">
          <span class="text-muted">ช่วงเวลา / น้ำหนักสถิติ</span>
          <span class="num-tabular">${escapeHtml(getPeriodLabel(booking.period))} (${booking.statWeight ?? 1} วัน)</span>
        </div>
        <div class="row row--between">
          <span class="text-muted">สถานะคิว</span>
          ${statusBadge}
        </div>
        <div class="row row--between">
          <span class="text-muted">เวลาเข้าคิว</span>
          <span class="num-tabular text-muted" style="font-size:var(--text-xs);">${escapeHtml(formatThaiDateTime(booking.queueTimestamp))}</span>
        </div>
        ${booking.note ? `
          <div class="hairline-section">
            <div class="text-muted" style="font-size:var(--text-xs);margin-bottom:0.2rem;">หมายเหตุ</div>
            <div>${escapeHtml(booking.note)}</div>
          </div>
        ` : ''}
      </div>
    </div>
  `;

  const footerHtml = `
    ${canModify ? `
      <button type="button" id="btn-detail-cancel" class="btn btn--danger-soft">
        ${getIcon('trash', 'wela-ico wela-ico--sm')} ยกเลิกรายการ
      </button>
      ${sameGroupCount > 1 ? `
        <button type="button" id="btn-detail-cancel-group" class="btn btn--ghost" style="color:var(--holiday-ink);">
          ยกเลิกทั้งชุด (${sameGroupCount} วัน)
        </button>
      ` : ''}
      <button type="button" id="btn-detail-edit" class="btn btn--primary">
        ${getIcon('edit', 'wela-ico wela-ico--sm')} แก้ไข
      </button>
    ` : `
      <button type="button" class="btn btn--secondary" data-modal-close>ปิด</button>
    `}
  `;

  openModal({
    title: 'รายละเอียดรายการ',
    icon: 'calendar',
    size: 'sm',
    bodyHtml,
    footerHtml,
    onMount: (dlg, close) => {
      dlg.querySelector('#btn-detail-edit')?.addEventListener('click', () => {
        close();
        onEdit?.(booking);
      });

      const doCancel = async (cancelGroup) => {
        const ok = await confirmDialog({
          title: cancelGroup ? 'ยืนยันยกเลิกรายการทั้งชุด' : 'ยืนยันยกเลิกรายการ',
          message: cancelGroup
            ? `ต้องการยกเลิกรายการชุดนี้ทั้งหมด ${sameGroupCount} วันใช่หรือไม่? หากมีคิวสำรอง ระบบจะเลื่อนคิวสำรองขึ้นเป็นคิวหลักอัตโนมัติ`
            : `ต้องการยกเลิกรายการวันที่ ${formatThaiDate(booking.date, { short: true })} ใช่หรือไม่? หากมีคิวสำรอง ระบบจะเลื่อนคิวสำรองขึ้นเป็นคิวหลักอัตโนมัติ`,
          confirmText: 'ยืนยันยกเลิก',
          cancelText: 'เก็บไว้ก่อน',
          tone: 'danger',
          icon: 'trash',
        });
        if (!ok) return;

        try {
          await withLoadingModal(
            {
              title: 'กำลังยกเลิกรายการ...',
              subtitle: 'ระบบกำลังปรับปรุงปฏิทินและตรวจสอบคิวสำรองอัตโนมัติ',
              successTitle: 'ยกเลิกรายการสำเร็จ',
              errorTitle: 'ไม่สามารถยกเลิกรายการได้',
            },
            async () => {
              const res = await apiCall('bookings.cancel', {
                bookingId: booking.bookingId,
                cancelGroup,
              });
              clearSwrCache('cal_');
              const promoCount = res.promotedBookings?.length || 0;
              showToast(
                promoCount > 0
                  ? `ยกเลิกรายการแล้ว และเลื่อนคิวสำรองขึ้นเป็นคิวหลักอัตโนมัติ ${promoCount} รายการ`
                  : 'ยกเลิกรายการเรียบร้อยแล้ว',
                { tone: 'ok', durationMs: 5000 }
              );
              close();
              await onCancelled?.();
            }
          );
        } catch (err) {
          showToast(err.message || 'ไม่สามารถยกเลิกรายการได้', { tone: 'danger' });
        }
      };

      dlg.querySelector('#btn-detail-cancel')?.addEventListener('click', () => doCancel(false));
      dlg.querySelector('#btn-detail-cancel-group')?.addEventListener('click', () => doCancel(true));
    },
  });
}
