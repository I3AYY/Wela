/**
 * Wela v1.0.0 — Main Application Bootstrap, Router, Shell, SW Registration & PWA Install Guide
 */
import {
  APP_VERSION,
  captureMagicLinkFromUrl,
  resolveConnection,
  setDemoMode,
} from './config.js';
import {
  apiCall,
  getStoredToken,
  setStoredToken,
  clearSwrCache,
  setUnauthorizedHandler,
} from './api.js';
import {
  getState,
  setState,
  subscribe,
  toggleTheme,
  getAvatarDataUrl,
  saveAvatarsBatch,
} from './state.js';
import { escapeHtml, renderAvatarHtml } from './utils.js';
import {
  runIntroWithLatencyMask,
  openModal,
  confirmDialog,
  showToast,
  renderStateBoxHtml,
} from './ui.js';
import { getIcon, WELA_LOGO_SVG } from './icons.js';
import { getDemoRoleAccounts, resetDemoDatabase, toggleDemoQuotaGate } from './mockApi.js';
import { setInitialAuthView, renderAuthStage } from './modules/auth.js';
import { mountCalendarView, refreshCalendarMonth, triggerQuickAddBooking } from './modules/calendar.js';
import { mountDashboardView } from './modules/dashboard.js';
import { openNotificationsDrawer } from './modules/notifications.js';
import { mountProfileView } from './modules/profile.js';
import { mountAdminView, setAdminTab } from './modules/admin.js';

let deferredInstallPrompt = null;
let waitingSw = null;

/* ==========================================================================
   1. Boot Entry Point
   ========================================================================== */

async function initApp() {
  const magicRes = captureMagicLinkFromUrl();
  if (magicRes) {
    if (magicRes.ok) {
      showToast('เชื่อมต่อองค์กรผ่าน Magic Link เรียบร้อยแล้ว', { tone: 'ok' });
    } else {
      showToast(magicRes.error, { tone: 'danger', durationMs: 5500 });
    }
  }

  registerGlobalListeners();
  registerServiceWorker();

  setUnauthorizedHandler(() => {
    setStoredToken('');
    setState({ user: null });
    setInitialAuthView('login');
    renderUnauthenticated();
    showToast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง', { tone: 'warn' });
  });

  await runIntroWithLatencyMask({
    initPromise: bootstrapSession(),
    minMs: 900,
    maxMs: 2400,
  });
}

async function bootstrapSession() {
  const root = document.getElementById('app-root');
  if (!root) return;

  const conn = resolveConnection();
  setState({
    connectionMode: conn.mode,
    apiUrl: conn.apiUrl,
    demoMode: conn.mode === 'demo',
    orgName: conn.orgName || 'Wela',
  });

  if (conn.mode === 'unconfigured') {
    setInitialAuthView('connect');
    renderUnauthenticated();
    return;
  }

  // Query backend system.status
  let status = null;
  try {
    status = await apiCall('system.status', {}, { swrKey: 'sys_status' });
    setState({
      orgBootstrapped: status.orgBootstrapped !== false,
      orgName: status.orgName || conn.orgName || 'Wela',
      departments: status.departments || [],
    });
  } catch (err) {
    // Allow offline entry if user token + cached auth.me exist
    if (!getStoredToken()) {
      root.innerHTML = `
        <main class="auth-stage">
          <div class="auth-card wela-glass">
            ${renderStateBoxHtml({
              tone: 'error',
              icon: 'wifiOff',
              title: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์องค์กรได้',
              description: err.message || 'กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต หรือเปลี่ยน URL เซิร์ฟเวอร์',
              actionId: 'boot-retry-btn',
              actionLabel: 'ลองเชื่อมต่อใหม่',
            })}
            <button type="button" id="boot-connect-btn" class="btn btn--secondary btn--full">ตั้งค่าเซิร์ฟเวอร์ใหม่ / เข้าโหมดทดลอง</button>
          </div>
        </main>
      `;
      root.querySelector('#boot-retry-btn')?.addEventListener('click', bootstrapSession);
      root.querySelector('#boot-connect-btn')?.addEventListener('click', () => {
        setInitialAuthView('connect');
        renderUnauthenticated();
      });
      return;
    }
  }

  if (status && status.orgBootstrapped === false) {
    setInitialAuthView('bootstrap', status);
    renderUnauthenticated();
    return;
  }

  const token = getStoredToken();
  if (!token) {
    setInitialAuthView('login', status);
    renderUnauthenticated();
    return;
  }

  // Hydrate authenticated session via auth.me
  try {
    const me = await apiCall('auth.me', {}, { swrKey: 'auth_me' });
    if (me.avatarDataUrl && me.user?.userId) {
      saveAvatarsBatch({ [me.user.userId]: { dataUrl: me.avatarDataUrl, version: me.user.avatarVersion || 1 } });
    }
    setState({
      user: me.user,
      orgName: me.orgName || getState().orgName,
      departments: me.departments || getState().departments,
      activeDepartmentId: me.activeDepartmentId || me.user?.departmentId || '',
      categories: me.categories || [],
      unreadCount: Number(me.unreadNotifications || 0),
    });
    renderAuthenticatedShell();
    await mountCurrentRoute();
  } catch {
    setStoredToken('');
    setState({ user: null });
    setInitialAuthView('login', status);
    renderUnauthenticated();
  }
}

function renderUnauthenticated() {
  const root = document.getElementById('app-root');
  if (!root) return;
  renderAuthStage(root, {
    onAuthenticated: async () => {
      await bootstrapSession();
    },
    onConnectionChanged: async () => {
      await bootstrapSession();
    },
  });
}

/* ==========================================================================
   2. Authenticated App Shell (Desktop Sidebar + Glass Topbar + Mobile Dock)
   ========================================================================== */

function renderAuthenticatedShell() {
  const root = document.getElementById('app-root');
  if (!root) return;
  const st = getState();
  const user = st.user;
  if (!user) return;

  const isPrivileged = user.role === 'admin' || user.role === 'head';
  const avatarUrl = getAvatarDataUrl(user.userId, user.avatarVersion || 0);
  const roleShort = user.role === 'admin' ? 'Admin' : user.role === 'head' ? 'Head' : 'Staff';
  const themeIcon = st.theme === 'dark' ? 'sun' : 'moon';
  const themeLabel = st.theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด';
  const demoAccounts = st.demoMode ? getDemoRoleAccounts() : [];

  const navItems = [
    { key: 'calendar', label: 'ปฏิทินเวร–ลา', icon: 'calendar', show: true },
    { key: 'dashboard', label: 'สรุปสถิติ', icon: 'chart', show: true },
    { key: 'admin', label: user.role === 'admin' ? 'จัดการระบบ' : 'จัดการกลุ่มงาน', icon: 'sliders', show: isPrivileged },
    { key: 'profile', label: 'โปรไฟล์ของฉัน', icon: 'user', show: true },
  ].filter((item) => item.show);

  const routeTitles = {
    calendar: 'ปฏิทินเวร–ลา',
    dashboard: 'สรุปสถิติ',
    admin: user.role === 'admin' ? 'จัดการระบบ' : 'จัดการกลุ่มงาน',
    profile: 'โปรไฟล์ของฉัน',
  };

  root.innerHTML = `
    <div class="app-shell">
      <!-- Desktop Sidebar -->
      <aside class="sidebar no-print" aria-label="เมนูนำทางหลัก">
        <div class="sidebar__brand">
          <div class="sidebar__brand-mark">${WELA_LOGO_SVG}</div>
          <div class="sidebar__brand-text">
            <div class="sidebar__brand-name">Wela · เวลา</div>
            <div class="sidebar__brand-org thai-clamp-1">${escapeHtml(st.orgName)}</div>
          </div>
        </div>

        <nav class="sidebar__nav">
          ${navItems.map((item) => `
            <button type="button" class="nav-item ${st.route === item.key ? 'is-active' : ''}" data-route="${item.key}">
              ${getIcon(item.icon, 'wela-ico')}
              <span>${escapeHtml(item.label)}</span>
            </button>
          `).join('')}
        </nav>

        <div class="sidebar__footer">
          <div class="sidebar__user">
            ${renderAvatarHtml({ userId: user.userId, nickname: user.nickname, fullName: user.fullName, dataUrl: avatarUrl, size: 'sm' })}
            <div class="flex-safe">
              <div class="thai-clamp-1" style="font-size:var(--text-sm);font-weight:600;">${escapeHtml(user.nickname)}</div>
              <div class="text-subtle" style="font-size:var(--text-2xs);">${escapeHtml(roleShort)} · ${escapeHtml(user.username)}</div>
            </div>
          </div>
          <div class="row">
            <button type="button" id="sidebar-pwa-btn" class="btn btn--ghost btn--sm flex-safe">
              ${getIcon('smartphone', 'wela-ico wela-ico--sm')} ติดตั้งแอป
            </button>
            <button type="button" id="sidebar-logout-btn" class="btn btn--ghost btn--sm" title="ออกจากระบบ" aria-label="ออกจากระบบ">
              ${getIcon('logout', 'wela-ico wela-ico--sm')}
            </button>
          </div>
          <div class="sidebar__meta">
            <span>Wela v${escapeHtml(APP_VERSION)}</span>
            <span>${st.demoMode ? 'Demo Mode' : 'Live GAS'}</span>
          </div>
        </div>
      </aside>

      <!-- Right Content Column (Non-sticky Demo/Status Bars + Sticky Glass Topbar + Main Stage) -->
      <div class="app-content">
        ${st.demoMode ? `
          <div class="demo-bar no-print" role="region" aria-label="แถบควบคุมโหมดทดลองใช้งาน">
            <div class="row row--wrap" style="gap:0.4rem;">
              <strong>${getIcon('sparkles', 'wela-ico wela-ico--sm')} โหมดทดลอง (Demo Mode):</strong>
              <div class="demo-bar__controls">
                ${demoAccounts.map((acc) => `
                  <button type="button" class="btn btn--sm ${acc.userId === user.userId ? 'btn--primary' : 'btn--secondary'}" style="min-height:1.75rem;padding:0.15rem 0.55rem;" data-demo-switch="${escapeHtml(acc.token)}">
                    ${escapeHtml(acc.label)}
                  </button>
                `).join('')}
              </div>
            </div>
            <div class="demo-bar__controls">
              <button type="button" id="demo-toggle-quota-gate" class="btn btn--ghost btn--sm" style="min-height:1.75rem;color:inherit;">
                ${getIcon('lock', 'wela-ico wela-ico--sm')} สลับ Quota Gate
              </button>
              <button type="button" id="demo-reset-btn" class="btn btn--ghost btn--sm" style="min-height:1.75rem;color:inherit;">
                ${getIcon('refresh', 'wela-ico wela-ico--sm')} รีเซ็ต Demo
              </button>
              <button type="button" id="demo-exit-btn" class="btn btn--ghost btn--sm" style="min-height:1.75rem;color:inherit;">
                ออก/ต่อองค์กรจริง
              </button>
            </div>
          </div>
        ` : ''}

        <div id="offline-banner" class="offline-banner no-print ${st.offline ? '' : 'hidden'}" role="status">
          ${getIcon('wifiOff', 'wela-ico wela-ico--sm')}
          <span>โหมดออฟไลน์ (อ่านได้อย่างเดียว) — แสดงข้อมูลล่าสุดจากแคชในเครื่อง</span>
        </div>

        <div id="sw-update-banner" class="sw-update-banner no-print ${st.swUpdateReady ? '' : 'hidden'}" role="status">
          <span>มีอัปเดตเวอร์ชันใหม่ของ Wela พร้อมใช้งานแล้ว</span>
          <button type="button" id="btn-apply-sw-update" class="btn btn--primary btn--sm">รีเฟรชเพื่ออัปเดต</button>
        </div>

        <header class="topbar wela-glass no-print">
          <div class="topbar__left">
            <div class="topbar__mobile-brand">
              <span style="width:1.95rem;height:1.95rem;flex-shrink:0;">${WELA_LOGO_SVG}</span>
              <span class="topbar__mobile-wordmark" style="font-family:var(--font-display);font-weight:700;font-size:1rem;">Wela</span>
            </div>
            <h1 id="topbar-title" class="topbar__title" style="font-size:1.1rem;font-weight:600;">${escapeHtml(routeTitles[st.route] || 'Wela')}</h1>
          </div>

          <div class="topbar__right">
            <button type="button" id="topbar-refresh-btn" class="btn btn--ghost btn--icon" title="รีเฟรชข้อมูล" aria-label="รีเฟรชข้อมูล">
              ${getIcon('refresh', 'wela-ico')}
            </button>
            <button type="button" id="topbar-notif-btn" class="btn btn--ghost btn--icon notif-btn" title="การแจ้งเตือน" aria-label="การแจ้งเตือน">
              ${getIcon('bell', 'wela-ico')}
              <span id="topbar-notif-badge" class="notif-dot ${st.unreadCount > 0 ? '' : 'hidden'}">${st.unreadCount > 99 ? '99+' : st.unreadCount}</span>
            </button>
            <button type="button" id="topbar-theme-btn" class="btn btn--ghost btn--icon" title="${themeLabel}" aria-label="${themeLabel}">
              ${getIcon(themeIcon, 'wela-ico')}
            </button>
            <button type="button" id="topbar-pwa-btn" class="btn btn--ghost btn--icon" title="คู่มือติดตั้งเป็นแอปบนมือถือ" aria-label="ติดตั้งแอป PWA">
              ${getIcon('smartphone', 'wela-ico')}
            </button>
          </div>
        </header>

        <!-- Main Route View Stage -->
        <main id="route-stage" class="app-main"></main>
      </div>

      <!-- Mobile Thumb-Zone Bottom Dock (< 1024px) -->
      <nav class="bottom-dock wela-glass no-print" aria-label="เมนูมือถือ">
        <div class="bottom-dock__grid">
          <button type="button" class="dock-item ${st.route === 'calendar' ? 'is-active' : ''}" data-route="calendar">
            ${getIcon('calendar', 'wela-ico')}
            <span>ปฏิทิน</span>
          </button>
          <button type="button" class="dock-item ${st.route === 'dashboard' ? 'is-active' : ''}" data-route="dashboard">
            ${getIcon('chart', 'wela-ico')}
            <span>สถิติ</span>
          </button>
          <button type="button" id="dock-quick-add" class="dock-item dock-item--cta" aria-label="เพิ่มรายการเวรหรือวันลา" ${st.offline ? 'disabled' : ''}>
            ${getIcon('plus', 'wela-ico')}
            <span>ลงรายการ</span>
          </button>
          ${isPrivileged ? `
            <button type="button" class="dock-item ${st.route === 'admin' ? 'is-active' : ''}" data-route="admin">
              ${getIcon('sliders', 'wela-ico')}
              <span>จัดการ</span>
            </button>
          ` : `
            <button type="button" id="dock-notif-btn" class="dock-item">
              ${getIcon('bell', 'wela-ico')}
              <span>แจ้งเตือน</span>
            </button>
          `}
          <button type="button" class="dock-item ${st.route === 'profile' ? 'is-active' : ''}" data-route="profile">
            ${getIcon('user', 'wela-ico')}
            <span>โปรไฟล์</span>
          </button>
        </div>
      </nav>
    </div>
  `;

  bindShellEvents(root);
}

function bindShellEvents(root) {
  root.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateTo(btn.dataset.route);
    });
  });

  root.querySelector('#dock-quick-add')?.addEventListener('click', async () => {
    if (getState().route !== 'calendar') {
      await navigateTo('calendar');
    }
    triggerQuickAddBooking();
  });

  root.querySelector('#dock-notif-btn')?.addEventListener('click', () => openNotificationsDrawer());
  root.querySelector('#topbar-notif-btn')?.addEventListener('click', () => openNotificationsDrawer());

  root.querySelector('#topbar-theme-btn')?.addEventListener('click', () => {
    toggleTheme();
    renderAuthenticatedShell();
    mountCurrentRoute();
  });

  root.querySelector('#topbar-refresh-btn')?.addEventListener('click', async () => {
    clearSwrCache();
    await mountCurrentRoute({ forceRefresh: true });
    showToast('รีเฟรชข้อมูลล่าสุดแล้ว', { tone: 'ok' });
  });

  root.querySelector('#sidebar-pwa-btn')?.addEventListener('click', openPwaInstallGuide);
  root.querySelector('#topbar-pwa-btn')?.addEventListener('click', openPwaInstallGuide);

  root.querySelector('#sidebar-logout-btn')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'ออกจากระบบ',
      message: 'ต้องการออกจากระบบบัญชีปัจจุบันใช่หรือไม่?',
      confirmText: 'ออกจากระบบ',
      icon: 'logout',
    });
    if (!ok) return;
    setStoredToken('');
    clearSwrCache();
    setState({ user: null, route: 'calendar' });
    setInitialAuthView('login');
    renderUnauthenticated();
  });

  // SW Update Button
  root.querySelector('#btn-apply-sw-update')?.addEventListener('click', () => {
    if (waitingSw) {
      waitingSw.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  });

  // Demo Mode Switcher Controls
  root.querySelectorAll('[data-demo-switch]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      setStoredToken(btn.dataset.demoSwitch);
      clearSwrCache();
      setState({ route: 'calendar', monthData: null });
      await bootstrapSession();
      showToast(`สลับบัญชีทดลองเป็น ${btn.textContent.trim()} แล้ว`, { tone: 'ok' });
    });
  });

  root.querySelector('#demo-toggle-quota-gate')?.addEventListener('click', async () => {
    const st = getState();
    const deptId = st.activeDepartmentId || st.user?.departmentId;
    const configured = toggleDemoQuotaGate(deptId);
    clearSwrCache('cal_');
    showToast(
      configured ? 'ปลดล็อก Quota Gate แล้ว (สถานะตั้งค่าโควต้าเรียบร้อย)' : 'เปิดโหมดทดสอบ Quota Gate (ยังไม่ตั้งโควต้า — ล็อกการลงเวร/ลา)',
      { tone: configured ? 'ok' : 'warn' }
    );
    await mountCurrentRoute({ forceRefresh: true });
  });

  root.querySelector('#demo-reset-btn')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'รีเซ็ตข้อมูลโหมดทดลอง',
      message: 'ล้างการเปลี่ยนแปลงทั้งหมดและคืนค่าข้อมูลตัวอย่างเริ่มต้นของปี พ.ศ. 2570 ใช่หรือไม่?',
      confirmText: 'รีเซ็ตข้อมูล',
      tone: 'danger',
      icon: 'refresh',
    });
    if (!ok) return;
    resetDemoDatabase();
    clearSwrCache();
    const roles = getDemoRoleAccounts();
    if (roles[0]) setStoredToken(roles[0].token);
    await bootstrapSession();
    showToast('รีเซ็ตข้อมูลทดลองกลับเป็นค่าเริ่มต้นแล้ว', { tone: 'ok' });
  });

  root.querySelector('#demo-exit-btn')?.addEventListener('click', () => {
    setDemoMode(false);
    setStoredToken('');
    clearSwrCache();
    setState({ user: null, demoMode: false, connectionMode: 'unconfigured' });
    setInitialAuthView('connect');
    renderUnauthenticated();
  });
}

/* ==========================================================================
   3. Route Mounting
   ========================================================================== */

async function navigateTo(route, opts = {}) {
  const st = getState();
  const isPrivileged = st.user?.role === 'admin' || st.user?.role === 'head';
  const target = route === 'admin' && !isPrivileged ? 'calendar' : route;
  setState({ route: target });
  renderAuthenticatedShell();
  await mountCurrentRoute(opts);
}

async function mountCurrentRoute({ forceRefresh = false, adminTab = '' } = {}) {
  const stage = document.getElementById('route-stage');
  if (!stage) return;
  const st = getState();

  if (st.route === 'dashboard') {
    await mountDashboardView(stage);
  } else if (st.route === 'profile') {
    await mountProfileView(stage, {
      onProfileUpdated: () => renderAuthenticatedShell(),
    });
  } else if (st.route === 'admin') {
    await mountAdminView(stage, { initialTab: adminTab });
  } else {
    if (forceRefresh) {
      await mountCalendarView(stage, {
        onGoQuotaSettings: () => {
          setAdminTab('quotas');
          navigateTo('admin', { adminTab: 'quotas' });
        },
      });
      await refreshCalendarMonth({ forceRefresh: true });
    } else {
      await mountCalendarView(stage, {
        onGoQuotaSettings: () => {
          setAdminTab('quotas');
          navigateTo('admin', { adminTab: 'quotas' });
        },
      });
    }
  }
}

/* ==========================================================================
   4. PWA Install Guide Modal (iOS Safari + Android Chrome)
   ========================================================================== */

function openPwaInstallGuide() {
  openModal({
    title: 'ติดตั้ง Wela เป็นแอปบนมือถือ (PWA)',
    icon: 'smartphone',
    bodyHtml: `
      <div class="stack">
        ${deferredInstallPrompt ? `
          <div class="banner banner--ok">
            <div class="banner__body">
              ${getIcon('download', 'wela-ico')}
              <span>อุปกรณ์ของคุณพร้อมติดตั้ง Wela เป็นแอปทันที</span>
            </div>
            <button type="button" id="btn-trigger-install" class="btn btn--primary btn--sm">ติดตั้งตอนนี้</button>
          </div>
        ` : ''}

        <div class="surface-panel stack stack--sm">
          <h4>iPhone / iPad (iOS Safari)</h4>
          <ol style="margin:0;padding-left:1.25rem;font-size:var(--text-sm);display:grid;gap:0.35rem;">
            <li>เปิดหน้าเว็บ Wela ด้วยเบราว์เซอร์ <strong>Safari</strong></li>
            <li>แตะปุ่ม <strong>แชร์ (Share)</strong> ที่แถบด้านล่าง</li>
            <li>เลื่อนลงแล้วเลือก <strong>"เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)"</strong> -> กด <strong>เพิ่ม</strong></li>
            <li><strong>ข้อควรรู้สำหรับ iOS:</strong> แอปบนหน้าจอโฮมจะแยกพื้นที่จัดเก็บออกจาก Safari หากเปิดครั้งแรกแล้วถามหาเซิร์ฟเวอร์องค์กร ให้วาง Magic Link 1 ครั้ง ระบบจะจำไว้ตลอดไป</li>
          </ol>
        </div>

        <div class="surface-panel stack stack--sm">
          <h4>Android (Google Chrome)</h4>
          <ol style="margin:0;padding-left:1.25rem;font-size:var(--text-sm);display:grid;gap:0.35rem;">
            <li>เปิดหน้าเว็บ Wela ด้วย <strong>Chrome</strong></li>
            <li>แตะเมนูจุด 3 จุดมุมขวาบน -> เลือก <strong>"ติดตั้งแอป (Install app)"</strong> หรือ <strong>"เพิ่มลงหน้าจอหลัก"</strong></li>
            <li>เปิดใช้งานแบบเต็มหน้าจอและรองรับดูปฏิทินล่าสุดแบบออฟไลน์ได้ทันที</li>
          </ol>
        </div>

        <div class="text-subtle" style="font-size:var(--text-xs);text-align:center;">
          Wela v${escapeHtml(APP_VERSION)} · Progressive Web App
        </div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn--secondary" data-modal-close>ปิดหน้าต่าง</button>`,
    onMount: (dlg, close) => {
      dlg.querySelector('#btn-trigger-install')?.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (choice?.outcome === 'accepted') {
          showToast('เริ่มติดตั้งแอป Wela แล้ว', { tone: 'ok' });
        }
        close();
      });
    },
  });
}

/* ==========================================================================
   5. Global Event Listeners & Service Worker Registration
   ========================================================================== */

function registerGlobalListeners() {
  window.addEventListener('online', () => {
    setState({ offline: false });
    showToast('กลับมาออนไลน์แล้ว', { tone: 'ok' });
  });
  window.addEventListener('offline', () => {
    setState({ offline: true });
    showToast('ขาดการเชื่อมต่อ — สลับเป็นโหมดออฟไลน์ (อ่านได้อย่างเดียว)', { tone: 'warn' });
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  // Live lightweight DOM sync for badge & banners
  subscribe((st, patch) => {
    if ('unreadCount' in patch) {
      const badge = document.getElementById('topbar-notif-badge');
      if (badge) {
        badge.textContent = st.unreadCount > 99 ? '99+' : String(st.unreadCount);
        badge.classList.toggle('hidden', st.unreadCount <= 0);
      }
    }
    if ('offline' in patch) {
      const bar = document.getElementById('offline-banner');
      if (bar) bar.classList.toggle('hidden', !st.offline);
    }
    if ('swUpdateReady' in patch) {
      const swBar = document.getElementById('sw-update-banner');
      if (swBar) swBar.classList.toggle('hidden', !st.swUpdateReady);
    }
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      if (reg.waiting) {
        waitingSw = reg.waiting;
        setState({ swUpdateReady: true });
      }
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            waitingSw = installing;
            setState({ swUpdateReady: true });
          }
        });
      });

      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading) return;
        reloading = true;
        window.location.reload();
      });
    } catch {
      // Service Worker unavailable (e.g. file:// protocol)
    }
  });
}

// Kick off boot!
initApp();
