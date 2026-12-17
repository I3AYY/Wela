/**
 * Wela v1.0.0 — Handcrafted UI Primitives Controller
 * - Native <dialog> Modals & Confirmations (ZERO window.alert / window.confirm)
 * - 5-Second Undo Toast & Standard Toasts
 * - Anti-Flicker 180ms GPU Skeleton Helper
 * - Zero-Shift State-Morphing Button Controller
 * - Latency-Masking Branded Intro Curtain (<= 2.4s, once/session, Tap/Esc/Space skip)
 */
import { STORAGE_KEYS } from './config.js';
import { escapeHtml } from './utils.js';
import { getIcon, WELA_LOGO_SVG } from './icons.js';

/* ==========================================================================
   1. Latency-Masking Intro Curtain (<= 2.4s, once/session, 0ms reduced-motion)
   ========================================================================== */

export async function runIntroWithLatencyMask({ initPromise = Promise.resolve(), minMs = 950, maxMs = 2400 } = {}) {
  const curtainEl = document.getElementById('intro-curtain');
  const appEl = document.getElementById('app-root');
  const logoSlot = document.getElementById('intro-logo-slot');

  if (logoSlot && WELA_LOGO_SVG) {
    logoSlot.innerHTML = WELA_LOGO_SVG;
  }

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let alreadySeen = false;
  try {
    alreadySeen = sessionStorage.getItem(STORAGE_KEYS.INTRO_SEEN) === '1';
  } catch {
    alreadySeen = false;
  }

  if (prefersReduced || alreadySeen || !curtainEl) {
    curtainEl?.remove();
    appEl?.setAttribute('data-revealed', 'true');
    await Promise.race([initPromise.catch(() => null), new Promise((r) => setTimeout(r, 150))]);
    return;
  }

  let finished = false;
  const finishIntro = () => {
    if (finished) return;
    finished = true;
    try {
      sessionStorage.setItem(STORAGE_KEYS.INTRO_SEEN, '1');
    } catch {
      // Ignore private browsing quota errors
    }
    curtainEl.setAttribute('data-phase', 'exit');
    appEl?.setAttribute('data-revealed', 'true');
    window.removeEventListener('keydown', onSkip);
    setTimeout(() => curtainEl.remove(), 500);
  };

  const onSkip = (e) => {
    if (e.type === 'keydown' && e.key !== 'Escape' && e.key !== ' ') return;
    if (e.type === 'keydown' && e.key === ' ') e.preventDefault();
    finishIntro();
  };

  curtainEl.addEventListener('pointerdown', onSkip, { once: true });
  window.addEventListener('keydown', onSkip);

  const minWait = new Promise((r) => setTimeout(r, minMs));
  const cappedBoot = Promise.race([
    initPromise.catch(() => null),
    new Promise((r) => setTimeout(r, maxMs)),
  ]);

  await Promise.all([minWait, cappedBoot]);
  finishIntro();
}

/* ==========================================================================
   2. Native <dialog> Modals & Drawer Controller
   ========================================================================== */

export function openModal({
  title = '',
  icon = '',
  bodyHtml = '',
  footerHtml = '',
  size = 'md',
  onMount = null,
  onClose = null,
}) {
  const dlg = document.getElementById('wela-dialog');
  if (!dlg) return null;

  dlg.className = `wela-modal ${size === 'lg' ? 'wela-modal--lg' : size === 'sm' ? 'wela-modal--sm' : ''}`;
  dlg.innerHTML = `
    <div class="modal__header">
      <div class="modal__title">
        ${icon ? getIcon(icon, 'wela-ico') : ''}
        <span>${escapeHtml(title)}</span>
      </div>
      <button type="button" class="btn btn--ghost btn--icon" data-modal-close aria-label="ปิดหน้าต่าง">
        ${getIcon('x', 'wela-ico')}
      </button>
    </div>
    <div class="modal__body">${bodyHtml}</div>
    ${footerHtml ? `<div class="modal__footer">${footerHtml}</div>` : ''}
  `;

  const close = () => {
    if (dlg.open) dlg.close();
  };

  dlg.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', close);
  });

  const handleBackdrop = (e) => {
    if (e.target === dlg) close();
  };
  dlg.onclick = handleBackdrop;

  dlg.onclose = () => {
    if (typeof onClose === 'function') onClose();
  };

  if (typeof onMount === 'function') {
    onMount(dlg, close);
  }

  if (!dlg.open) dlg.showModal();
  return { dialog: dlg, close };
}

export function closeModal() {
  const dlg = document.getElementById('wela-dialog');
  if (dlg && dlg.open) dlg.close();
}

export function openDrawer({ title = '', icon = 'bell', bodyHtml = '', footerHtml = '', onMount = null }) {
  const dlg = document.getElementById('wela-drawer');
  if (!dlg) return null;

  dlg.innerHTML = `
    <div class="modal__header">
      <div class="modal__title">
        ${icon ? getIcon(icon, 'wela-ico') : ''}
        <span>${escapeHtml(title)}</span>
      </div>
      <button type="button" class="btn btn--ghost btn--icon" data-drawer-close aria-label="ปิดแถบด้านข้าง">
        ${getIcon('x', 'wela-ico')}
      </button>
    </div>
    <div class="modal__body">${bodyHtml}</div>
    ${footerHtml ? `<div class="modal__footer">${footerHtml}</div>` : ''}
  `;

  const close = () => {
    if (dlg.open) dlg.close();
  };

  dlg.querySelectorAll('[data-drawer-close]').forEach((btn) => btn.addEventListener('click', close));
  dlg.onclick = (e) => {
    if (e.target === dlg) close();
  };

  if (typeof onMount === 'function') onMount(dlg, close);
  if (!dlg.open) dlg.showModal();
  return { dialog: dlg, close };
}

/**
 * Native <dialog> Confirmation (Strictly replaces window.confirm).
 * Returns Promise<boolean>.
 */
export function confirmDialog({
  title = 'ยืนยันการดำเนินการ',
  message = '',
  confirmText = 'ยืนยัน',
  cancelText = 'ยกเลิก',
  tone = 'primary', // 'primary' | 'danger'
  icon = 'alert',
} = {}) {
  return new Promise((resolve) => {
    const dlg = document.getElementById('wela-confirm-dialog');
    if (!dlg) {
      resolve(false);
      return;
    }

    const btnClass = tone === 'danger' ? 'btn--danger' : 'btn--primary';
    dlg.innerHTML = `
      <div class="modal__header">
        <div class="modal__title">
          ${getIcon(icon, 'wela-ico')}
          <span>${escapeHtml(title)}</span>
        </div>
        <button type="button" class="btn btn--ghost btn--icon" data-confirm-no aria-label="ปิด">
          ${getIcon('x', 'wela-ico')}
        </button>
      </div>
      <div class="modal__body">
        <p>${escapeHtml(message)}</p>
      </div>
      <div class="modal__footer">
        <button type="button" class="btn btn--secondary" data-confirm-no>${escapeHtml(cancelText)}</button>
        <button type="button" class="btn ${btnClass}" data-confirm-yes>${escapeHtml(confirmText)}</button>
      </div>
    `;

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      if (dlg.open) dlg.close();
      resolve(val);
    };

    dlg.querySelectorAll('[data-confirm-no]').forEach((el) => el.addEventListener('click', () => finish(false)));
    dlg.querySelector('[data-confirm-yes]')?.addEventListener('click', () => finish(true));
    dlg.oncancel = () => finish(false);
    dlg.onclick = (e) => {
      if (e.target === dlg) finish(false);
    };

    if (!dlg.open) dlg.showModal();
  });
}

/* ==========================================================================
   3. Toast & 5-Second Undo Toast
   ========================================================================== */

export function showToast(message, { tone = 'info', durationMs = 3600, actionText = '', onAction = null } = {}) {
  const stack = document.getElementById('wela-toast-stack');
  if (!stack) return () => {};

  const el = document.createElement('div');
  el.className = `toast toast--${tone}`;
  el.setAttribute('role', tone === 'danger' ? 'alert' : 'status');

  const textSpan = document.createElement('span');
  textSpan.textContent = message;
  el.appendChild(textSpan);

  let dismissed = false;
  let timerId = 0;

  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    clearTimeout(timerId);
    el.remove();
  };

  if (actionText && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast__action';
    btn.textContent = actionText;
    btn.addEventListener('click', async () => {
      dismiss();
      await onAction();
    });
    el.appendChild(btn);

    const bar = document.createElement('div');
    bar.className = 'toast__timer';
    bar.style.animationDuration = `${durationMs}ms`;
    el.appendChild(bar);
  }

  stack.appendChild(el);
  timerId = setTimeout(dismiss, durationMs);
  return dismiss;
}

export function showUndoToast(message, onUndo, durationMs = 5000) {
  return showToast(message, {
    tone: 'warn',
    durationMs,
    actionText: 'เลิกทำ (Undo)',
    onAction: onUndo,
  });
}

/* ==========================================================================
   4. Zero-Shift State-Morphing Button Helper
   ========================================================================== */

export function renderMorphButtonHtml({
  id = '',
  type = 'submit',
  variant = 'btn--primary',
  extraClass = '',
  idleText = 'บันทึก',
  pendingText = 'กำลังบันทึก...',
  successText = 'บันทึกแล้ว',
  idleIcon = 'check',
  disabled = false,
}) {
  return `
    <button
      ${id ? `id="${escapeHtml(id)}"` : ''}
      type="${escapeHtml(type)}"
      class="btn ${escapeHtml(variant)} morph-btn ${escapeHtml(extraClass)}"
      data-state="idle"
      ${disabled ? 'disabled' : ''}
    >
      <span class="morph-layer layer-idle">${idleIcon ? getIcon(idleIcon, 'wela-ico wela-ico--sm') : ''}${escapeHtml(idleText)}</span>
      <span class="morph-layer layer-pending"><span class="wela-spinner" aria-hidden="true"></span>${escapeHtml(pendingText)}</span>
      <span class="morph-layer layer-success">${getIcon('check', 'wela-ico wela-ico--sm')}${escapeHtml(successText)}</span>
    </button>
  `;
}

export async function runWithMorphButton(btnEl, asyncFn) {
  if (!btnEl) return asyncFn();
  if (btnEl.disabled && btnEl.dataset.state === 'pending') return null;

  btnEl.disabled = true;
  btnEl.setAttribute('aria-busy', 'true');
  btnEl.dataset.state = 'pending';

  try {
    const result = await asyncFn();
    btnEl.dataset.state = 'success';
    await new Promise((r) => setTimeout(r, 480));
    return result;
  } finally {
    btnEl.disabled = false;
    btnEl.removeAttribute('aria-busy');
    if (btnEl.isConnected) btnEl.dataset.state = 'idle';
  }
}

/* ==========================================================================
   5. Anti-Flicker 180ms GPU Skeleton & Reusable State Boxes
   ========================================================================== */

export async function fetchWithAntiFlicker(fetcher, renderSkeleton, delayMs = 180) {
  let shown = false;
  const timer = setTimeout(() => {
    shown = true;
    renderSkeleton();
  }, delayMs);
  try {
    return await fetcher();
  } finally {
    clearTimeout(timer);
    void shown;
  }
}

export function renderCalendarSkeletonHtml() {
  const cells = Array.from({ length: 14 }, () => `<div class="skeleton skeleton--cell"></div>`).join('');
  return `
    <div class="stack" aria-busy="true" aria-label="กำลังโหลดปฏิทิน">
      <div class="row row--between">
        <div class="skeleton skeleton--title" style="max-width:14rem;"></div>
        <div class="skeleton skeleton--line" style="max-width:10rem;"></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:0.6rem;">
        ${cells}
      </div>
    </div>
  `;
}

export function renderStateBoxHtml({
  tone = 'empty', // 'empty' | 'error'
  icon = 'calendar',
  title = '',
  description = '',
  actionId = '',
  actionLabel = '',
  actionVariant = 'btn--primary',
}) {
  return `
    <div class="state-box ${tone === 'error' ? 'state-box--error' : ''}">
      <div class="state-box__icon">${getIcon(icon, 'wela-ico wela-ico--lg')}</div>
      <div class="state-box__title">${escapeHtml(title)}</div>
      <p class="state-box__desc">${escapeHtml(description)}</p>
      ${actionLabel ? `<button type="button" ${actionId ? `id="${escapeHtml(actionId)}"` : ''} class="btn ${escapeHtml(actionVariant)}">${escapeHtml(actionLabel)}</button>` : ''}
    </div>
  `;
}
