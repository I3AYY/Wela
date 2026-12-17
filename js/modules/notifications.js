/**
 * Wela v1.1.0 — In-App Notification Center Drawer
 */
import { apiCall } from '../api.js';
import { setState } from '../state.js';
import { escapeHtml, formatThaiDateTime, formatThaiDate } from '../utils.js';
import { openDrawer, showToast, renderStateBoxHtml } from '../ui.js';
import { getIcon } from '../icons.js';

const KIND_ICON = {
  standby_promoted: 'sparkles',
  account_status: 'shield',
  new_registration: 'userPlus',
  quota_changed: 'sliders',
  system: 'info',
};

export async function openNotificationsDrawer() {
  const drawer = openDrawer({
    title: 'การแจ้งเตือน',
    icon: 'bell',
    bodyHtml: `
      <div class="stack" aria-busy="true">
        <div class="skeleton skeleton--cell" style="height:4.2rem;"></div>
        <div class="skeleton skeleton--cell" style="height:4.2rem;"></div>
      </div>
    `,
    footerHtml: `
      <button type="button" id="btn-mark-all-read" class="btn btn--soft btn--sm">
        ${getIcon('checkSquare', 'wela-ico wela-ico--sm')} ทำเครื่องหมายอ่านทั้งหมด
      </button>
    `,
  });

  if (!drawer) return;
  const bodyEl = drawer.dialog.querySelector('.modal__body');
  const markAllBtn = drawer.dialog.querySelector('#btn-mark-all-read');

  const renderList = (items) => {
    if (!items.length) {
      bodyEl.innerHTML = renderStateBoxHtml({
        icon: 'bell',
        title: 'ยังไม่มีการแจ้งเตือน',
        description: 'เมื่อมีการเลื่อนคิวสำรอง อนุมัติบัญชี หรือปรับโควต้า ระบบจะแจ้งเตือนไว้ที่นี่',
      });
      return;
    }

    bodyEl.innerHTML = `
      <div class="stack stack--sm">
        ${items.map((n) => `
          <button type="button" class="notif-item ${n.isRead ? '' : 'notif-item--unread'}" data-notif-id="${escapeHtml(n.notifId)}">
            <span style="color:var(--brand-ink);margin-top:0.1rem;">${getIcon(KIND_ICON[n.kind] || 'bell', 'wela-ico')}</span>
            <div class="stack stack--sm flex-safe" style="gap:0.2rem;">
              <div class="row row--between">
                <strong style="font-size:var(--text-sm);">${escapeHtml(n.title)}</strong>
                ${!n.isRead ? '<span class="badge badge--brand">ใหม่</span>' : ''}
              </div>
              <p class="text-muted" style="font-size:var(--text-xs);">${escapeHtml(n.message)}</p>
              <div class="row row--between text-subtle" style="font-size:0.7rem;">
                <span>${escapeHtml(formatThaiDateTime(n.createdAt))}</span>
                ${n.refDate ? `<span class="num-tabular">อ้างอิง ${escapeHtml(formatThaiDate(n.refDate, { short: true }))}</span>` : ''}
              </div>
            </div>
          </button>
        `).join('')}
      </div>
    `;

    bodyEl.querySelectorAll('[data-notif-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.notifId;
        const item = items.find((x) => x.notifId === id);
        if (!item || item.isRead) return;
        item.isRead = true;
        btn.classList.remove('notif-item--unread');
        btn.querySelector('.badge--brand')?.remove();
        try {
          const res = await apiCall('notifications.markRead', { notifId: id });
          setState({ unreadCount: Number(res.unreadCount || 0) });
        } catch {
          // Ignore silent failure
        }
      });
    });
  };

  try {
    const res = await apiCall('notifications.list');
    const items = res.notifications || [];
    setState({ unreadCount: Number(res.unreadCount ?? items.filter((n) => !n.isRead).length) });
    renderList(items);

    markAllBtn?.addEventListener('click', async () => {
      markAllBtn.disabled = true;
      try {
        await apiCall('notifications.markRead', { markAll: true });
        items.forEach((n) => { n.isRead = true; });
        setState({ unreadCount: 0 });
        renderList(items);
        showToast('อ่านการแจ้งเตือนทั้งหมดแล้ว', { tone: 'ok' });
      } catch (err) {
        showToast(err.message || 'ไม่สามารถอัปเดตสถานะได้', { tone: 'danger' });
      } finally {
        if (markAllBtn.isConnected) markAllBtn.disabled = false;
      }
    });
  } catch (err) {
    bodyEl.innerHTML = renderStateBoxHtml({
      tone: 'error',
      icon: 'alert',
      title: 'โหลดการแจ้งเตือนไม่สำเร็จ',
      description: err.message || 'กรุณาลองใหม่อีกครั้ง',
    });
  }
}
