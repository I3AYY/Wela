/**
 * Wela v1.1.0 — Profile Editor, 160x160 Avatar Cropper, Password Change & Personal Audit Log
 */
import { apiCall, setStoredToken, clearSwrCache } from '../api.js';
import { getState, setState, getAvatarDataUrl, saveAvatarsBatch } from '../state.js';
import {
  escapeHtml,
  processAvatarFile,
  renderAvatarHtml,
  formatThaiDateTime,
} from '../utils.js';
import {
  showToast,
  confirmDialog,
  withLoadingModal,
  renderMorphButtonHtml,
  runWithMorphButton,
  renderStateBoxHtml,
} from '../ui.js';
import { getIcon } from '../icons.js';

export async function mountProfileView(container, { onProfileUpdated } = {}) {
  const st = getState();
  const user = st.user;
  if (!user) return;

  const avatarUrl = getAvatarDataUrl(user.userId, user.avatarVersion || 0);
  const roleLabel = user.role === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : user.role === 'head' ? 'หัวหน้ากลุ่มงาน (Head)' : 'เจ้าหน้าที่ทั่วไป (Staff)';
  const deptName = (st.departments || []).find((d) => d.departmentId === user.departmentId)?.name || user.departmentId;

  container.innerHTML = `
    <div class="stack stack--lg" style="max-width:52rem;">
      <header>
        <h2>โปรไฟล์และบัญชีของฉัน</h2>
        <p class="text-muted" style="font-size:var(--text-sm);">จัดการข้อมูลส่วนตัว รูปโปรไฟล์ รหัสผ่าน และตรวจสอบประวัติการทำรายการของคุณ</p>
      </header>

      <!-- Avatar Section -->
      <section class="surface-panel stack">
        <h3>รูปโปรไฟล์</h3>
        <div class="row row--wrap" style="gap:1.15rem;">
          <div id="prof-avatar-slot">
            ${renderAvatarHtml({ userId: user.userId, nickname: user.nickname, fullName: user.fullName, dataUrl: avatarUrl, size: 'lg' })}
          </div>
          <div class="stack stack--sm flex-safe">
            <div style="font-size:var(--text-sm);">
              <strong>${escapeHtml(user.fullName)}</strong>
              <span class="badge badge--brand" style="margin-left:0.4rem;">${escapeHtml(roleLabel)}</span>
            </div>
            <div class="text-muted" style="font-size:var(--text-xs);">
              สังกัด: ${escapeHtml(deptName)} · อีเมล: ${escapeHtml(user.email)}
            </div>
            <div class="row row--wrap" style="margin-top:0.35rem;">
              <label class="btn btn--soft btn--sm" for="prof-avatar-file" style="cursor:pointer;">
                ${getIcon('camera', 'wela-ico wela-ico--sm')} เปลี่ยนรูปโปรไฟล์
              </label>
              <input id="prof-avatar-file" type="file" accept="image/*" class="sr-only" ${st.offline ? 'disabled' : ''}>
              ${avatarUrl ? `
                <button type="button" id="prof-avatar-remove" class="btn btn--ghost btn--sm" ${st.offline ? 'disabled' : ''}>
                  ${getIcon('trash', 'wela-ico wela-ico--sm')} ลบรูป (ใช้ตัวอักษรย่อ)
                </button>
              ` : ''}
            </div>
            <span class="field__hint">ระบบจะครอปสี่เหลี่ยมจัตุรัส 160×160 px และบีบอัดไม่เกิน 15 KB โดยอัตโนมัติ (1 รูปต่อคน แทนที่รูปเดิมทันที)</span>
          </div>
        </div>
      </section>

      <!-- Profile Details -->
      <section class="surface-panel stack">
        <h3>ข้อมูลส่วนตัว</h3>
        <form id="prof-info-form" class="stack">
          <div class="form-grid">
            <div class="field">
              <label class="field__label" for="prof-full">ชื่อ-สกุล *</label>
              <input id="prof-full" name="fullName" class="input" value="${escapeHtml(user.fullName)}" required ${st.offline ? 'disabled' : ''}>
            </div>
            <div class="field">
              <label class="field__label" for="prof-nick">ชื่อเล่น (แสดงบนปฏิทิน) *</label>
              <input id="prof-nick" name="nickname" class="input" value="${escapeHtml(user.nickname)}" required ${st.offline ? 'disabled' : ''}>
            </div>
          </div>
          <div class="field">
            <label class="field__label" for="prof-pos">ตำแหน่ง</label>
            <input id="prof-pos" name="position" class="input" value="${escapeHtml(user.position || '')}" ${st.offline ? 'disabled' : ''}>
          </div>
          <div class="row" style="justify-content:flex-end;">
            ${renderMorphButtonHtml({
              id: 'prof-info-submit',
              idleText: 'บันทึกข้อมูลส่วนตัว',
              pendingText: 'กำลังบันทึก...',
              successText: 'อัปเดตแล้ว',
              disabled: st.offline,
            })}
          </div>
        </form>
      </section>

      <!-- Change Password -->
      <section class="surface-panel stack">
        <h3>เปลี่ยนรหัสผ่าน</h3>
        <form id="prof-pass-form" class="stack">
          <div class="form-grid">
            <div class="field">
              <label class="field__label" for="prof-cur-pass">รหัสผ่านปัจจุบัน *</label>
              <input id="prof-cur-pass" name="currentPassword" type="password" class="input" required ${st.offline ? 'disabled' : ''}>
            </div>
            <div class="field">
              <label class="field__label" for="prof-new-pass">รหัสผ่านใหม่ (อย่างน้อย 4 ตัว) *</label>
              <input id="prof-new-pass" name="newPassword" type="password" class="input" minlength="4" required ${st.offline ? 'disabled' : ''}>
            </div>
          </div>
          <div id="prof-pass-err" class="field__error hidden" role="alert"></div>
          <div class="row" style="justify-content:flex-end;">
            ${renderMorphButtonHtml({
              id: 'prof-pass-submit',
              variant: 'btn--secondary',
              idleText: 'เปลี่ยนรหัสผ่าน',
              pendingText: 'กำลังเปลี่ยน...',
              successText: 'เปลี่ยนรหัสแล้ว',
              idleIcon: 'key',
              disabled: st.offline,
            })}
          </div>
        </form>
      </section>

      <!-- Personal Audit Log -->
      <section class="surface-panel stack">
        <div class="row row--between">
          <h3>ประวัติการทำรายการของฉัน (Personal Audit Log)</h3>
          <span class="badge badge--neutral">แสดงเฉพาะของคุณ</span>
        </div>
        <div id="prof-audit-slot" class="stack stack--sm">
          <div class="skeleton skeleton--line"></div>
          <div class="skeleton skeleton--line"></div>
        </div>
      </section>
    </div>
  `;

  // Avatar Upload Handler
  container.querySelector('#prof-avatar-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await withLoadingModal(
        {
          title: 'กำลังอัปโหลดรูปโปรไฟล์',
          subtitle: 'ระบบกำลังครอปสี่เหลี่ยมจัตุรัส 160×160 px และบันทึก...',
          successTitle: 'อัปเดตรูปโปรไฟล์สำเร็จ',
          errorTitle: 'อัปโหลดรูปโปรไฟล์ไม่สำเร็จ',
        },
        async () => {
          const processed = await processAvatarFile(file);
          const res = await apiCall('profile.uploadAvatar', { dataUrl: processed.dataUrl });
          saveAvatarsBatch({ [user.userId]: { dataUrl: res.dataUrl, version: res.avatarVersion } });
          setState({ user: { ...user, hasAvatar: true, avatarVersion: res.avatarVersion } });
          clearSwrCache('cal_');
          showToast(`อัปเดตรูปโปรไฟล์เรียบร้อยแล้ว (${Math.round(processed.bytes / 1024)} KB)`, { tone: 'ok' });
        }
      );
      onProfileUpdated?.();
      mountProfileView(container, { onProfileUpdated });
    } catch {
      // Error already presented by withLoadingModal alert dialog
    }
  });

  // Avatar Remove Handler
  container.querySelector('#prof-avatar-remove')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'ลบรูปโปรไฟล์',
      message: 'ต้องการลบรูปโปรไฟล์และกลับไปใช้ตัวอักษรย่อพาสเทลใช่หรือไม่?',
      confirmText: 'ลบรูปโปรไฟล์',
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await withLoadingModal(
        {
          title: 'กำลังลบรูปโปรไฟล์',
          subtitle: 'กำลังเปลี่ยนกลับเป็นตัวอักษรย่อพาสเทล...',
          successTitle: 'ลบรูปโปรไฟล์แล้ว',
          errorTitle: 'ลบรูปโปรไฟล์ไม่สำเร็จ',
          autoCloseMs: 1100,
        },
        async () => {
          const res = await apiCall('profile.uploadAvatar', { dataUrl: '' });
          saveAvatarsBatch({ [user.userId]: { dataUrl: '', version: res.avatarVersion } });
          setState({ user: { ...user, hasAvatar: false, avatarVersion: res.avatarVersion } });
          clearSwrCache('cal_');
          showToast('ลบรูปโปรไฟล์แล้ว', { tone: 'ok' });
        }
      );
      onProfileUpdated?.();
      mountProfileView(container, { onProfileUpdated });
    } catch {
      // Error already presented by withLoadingModal alert dialog
    }
  });

  // Profile Info Submit
  container.querySelector('#prof-info-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#prof-info-submit');
    const fd = new FormData(e.currentTarget);
    await runWithMorphButton(btn, async () => {
      const res = await apiCall('profile.update', {
        fullName: String(fd.get('fullName') || '').trim(),
        nickname: String(fd.get('nickname') || '').trim(),
        position: String(fd.get('position') || '').trim(),
      });
      if (res.user) setState({ user: res.user });
      clearSwrCache('cal_');
      showToast('อัปเดตข้อมูลส่วนตัวเรียบร้อยแล้ว', { tone: 'ok' });
      onProfileUpdated?.();
    }).catch((err) => {
      showToast(err.message || 'บันทึกไม่สำเร็จ', { tone: 'danger' });
    });
  });

  // Change Password Submit
  container.querySelector('#prof-pass-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const btn = container.querySelector('#prof-pass-submit');
    const errEl = container.querySelector('#prof-pass-err');
    errEl.classList.add('hidden');
    const fd = new FormData(form);

    await runWithMorphButton(btn, async () => {
      try {
        const res = await apiCall('profile.update', {
          currentPassword: String(fd.get('currentPassword') || ''),
          newPassword: String(fd.get('newPassword') || ''),
        });
        if (res.token) setStoredToken(res.token);
        form.reset();
        showToast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว', { tone: 'ok' });
      } catch (err) {
        errEl.textContent = err.message || 'เปลี่ยนรหัสผ่านไม่สำเร็จ';
        errEl.classList.remove('hidden');
        throw err;
      }
    }).catch(() => {});
  });

  // Load Personal Audit Logs
  const auditSlot = container.querySelector('#prof-audit-slot');
  try {
    const res = await apiCall('audit.list', { limit: 30 });
    const logs = (res.logs || []).filter(
      (l) => l.actorUserId === user.userId || l.targetUserId === user.userId
    ).slice(0, 30);

    if (!logs.length) {
      auditSlot.innerHTML = renderStateBoxHtml({
        icon: 'history',
        title: 'ยังไม่มีประวัติการทำรายการ',
        description: 'ทุกการบันทึก แก้ไข หรือยกเลิกเวร–ลาของคุณจะถูกบันทึกไว้ที่นี่',
      });
    } else {
      auditSlot.innerHTML = logs.map((l) => `
        <div class="row row--between row--wrap" style="padding:0.55rem 0;border-bottom:1px solid var(--border-subtle);font-size:var(--text-sm);">
          <div class="flex-safe">
            <div>${escapeHtml(l.summary)}</div>
            <div class="text-subtle" style="font-size:var(--text-xs);">ผู้ดำเนินการ: ${escapeHtml(l.actorName || '-')} · ประเภท: <code>${escapeHtml(l.actionType)}</code></div>
          </div>
          <span class="text-subtle num-tabular" style="font-size:var(--text-xs);">${escapeHtml(formatThaiDateTime(l.timestamp))}</span>
        </div>
      `).join('');
    }
  } catch (err) {
    auditSlot.innerHTML = `<p class="text-danger" style="font-size:var(--text-sm);">${escapeHtml(err.message)}</p>`;
  }
}
