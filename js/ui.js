/**
 * Wela v1.1.0 — Handcrafted UI Primitives Controller
 * - Native <dialog> Modals, Confirmations & SweetAlert-style Glass Alerts/Loaders (ZERO window.alert / window.confirm)
 * - Top Slim Progress Bar (`topProgress`)
 * - 5-Second Undo Toast & Standard Toasts
 * - Anti-Flicker 80ms GPU Skeleton Helper
 * - Zero-Shift State-Morphing Button Controller
 * - Latency-Masking Branded Intro Curtain + Context-Aware Canvas 2D Burst + Replay
 */
import { STORAGE_KEYS } from './config.js';
import { escapeHtml } from './utils.js';
import {
  getIcon,
  WELA_LOGO_SVG,
  WELA_LOGO_ANIMATED_SVG,
  PIXEL_SPARKLE_SVG,
} from './icons.js';

const BURST_COLORS = ['#27B8A6', '#FF8A65', '#60A5FA', '#A78BFA', '#FBBF24', '#F472B6'];

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia) &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/* ==========================================================================
   1. Context-Aware Canvas 2D Particle Burst & Intro Choreography
   ========================================================================== */

/**
 * Ephemeral Canvas 2D celebration burst (pastel diamonds, 4-point stars, pixels, clock rings).
 * Clamps DPR <= 2 and guarantees `cancelAnimationFrame` + canvas cleanup on completion or abort.
 */
export function triggerContextBurst({ originEl = null, durationMs = 1100, count = 26 } = {}) {
  if (
    prefersReducedMotion() ||
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    typeof requestAnimationFrame === 'undefined'
  ) {
    return () => {};
  }

  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  let cx = vw / 2;
  let cy = vh * 0.44;
  if (originEl && typeof originEl.getBoundingClientRect === 'function') {
    const rect = originEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      cx = rect.left + rect.width / 2;
      cy = rect.top + rect.height / 2;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'wela-burst-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:260;';
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    canvas.remove();
    return () => {};
  }

  const shapes = ['diamond', 'star', 'pixel', 'clock'];
  const particles = Array.from({ length: count }, (_, idx) => {
    const angle = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.35;
    const speed = 130 + Math.random() * 210;
    return {
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      size: 5 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 5.5,
      color: BURST_COLORS[idx % BURST_COLORS.length],
      shape: shapes[idx % shapes.length],
    };
  });

  let rafId = 0;
  let cleaned = false;
  let startTs = 0;
  let prevTs = 0;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (rafId) cancelAnimationFrame(rafId);
    canvas.width = 0;
    canvas.height = 0;
    canvas.remove();
  };

  const drawShape = (p) => {
    const s = p.size;
    ctx.fillStyle = p.color;
    ctx.strokeStyle = p.color;

    if (p.shape === 'pixel') {
      ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
      return;
    }

    if (p.shape === 'diamond') {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.72);
      ctx.lineTo(s * 0.56, 0);
      ctx.lineTo(0, s * 0.72);
      ctx.lineTo(-s * 0.56, 0);
      ctx.closePath();
      ctx.fill();
      return;
    }

    if (p.shape === 'clock') {
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -s * 0.34);
      ctx.moveTo(0, 0);
      ctx.lineTo(s * 0.25, s * 0.12);
      ctx.stroke();
      return;
    }

    // 4-point star
    ctx.beginPath();
    const outer = s * 0.75;
    const inner = s * 0.24;
    for (let i = 0; i < 8; i += 1) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (Math.PI / 4) * i;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  };

  const frame = (ts) => {
    if (cleaned) return;
    if (!startTs) {
      startTs = ts;
      prevTs = ts;
    }
    const elapsed = ts - startTs;
    const dt = Math.min((ts - prevTs) / 1000, 0.05);
    prevTs = ts;

    if (elapsed >= durationMs) {
      cleanup();
      return;
    }

    const progress = elapsed / durationMs;
    const alpha = progress < 0.2 ? 1 : Math.max(0, 1 - (progress - 0.2) / 0.8);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.vx *= 0.965;
      p.vy = p.vy * 0.965 + 165 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      drawShape(p);
      ctx.restore();
    }

    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);
  return cleanup;
}

export async function runIntroWithLatencyMask({
  initPromise = Promise.resolve(),
  minMs = 1550,
  maxMs = 2600,
} = {}) {
  const curtainEl = document.getElementById('intro-curtain');
  const appEl = document.getElementById('app-root');
  const logoSlot = document.getElementById('intro-logo-slot');

  if (logoSlot && (WELA_LOGO_ANIMATED_SVG || WELA_LOGO_SVG)) {
    logoSlot.innerHTML = WELA_LOGO_ANIMATED_SVG || WELA_LOGO_SVG;
  }

  const reduced = prefersReducedMotion();
  let alreadySeen = false;
  try {
    alreadySeen = sessionStorage.getItem(STORAGE_KEYS.INTRO_SEEN) === '1';
  } catch {
    alreadySeen = false;
  }

  if (reduced || alreadySeen || !curtainEl) {
    curtainEl?.remove();
    appEl?.setAttribute('data-revealed', 'true');
    await Promise.race([initPromise.catch(() => null), new Promise((r) => setTimeout(r, 150))]);
    return;
  }

  let finished = false;
  let cancelBurst = () => {};
  let burstTimer = 0;

  const finishIntro = () => {
    if (finished) return;
    finished = true;
    clearTimeout(burstTimer);
    cancelBurst();
    try {
      sessionStorage.setItem(STORAGE_KEYS.INTRO_SEEN, '1');
    } catch {
      // Ignore private browsing quota errors
    }
    curtainEl.setAttribute('data-phase', 'exit');
    appEl?.setAttribute('data-revealed', 'true');
    window.removeEventListener('keydown', onSkip);
    setTimeout(() => curtainEl.remove(), 520);
  };

  const onSkip = (e) => {
    if (e.type === 'keydown' && e.key !== 'Escape' && e.key !== ' ') return;
    if (e.type === 'keydown' && e.key === ' ') e.preventDefault();
    finishIntro();
  };

  curtainEl.addEventListener('pointerdown', onSkip, { once: true });
  window.addEventListener('keydown', onSkip);

  burstTimer = setTimeout(() => {
    if (!finished) {
      cancelBurst = triggerContextBurst({ originEl: logoSlot, durationMs: 1100 });
    }
  }, 950);

  const minWait = new Promise((r) => setTimeout(r, minMs));
  const cappedBoot = Promise.race([
    initPromise.catch(() => null),
    new Promise((r) => setTimeout(r, maxMs)),
  ]);

  await Promise.all([minWait, cappedBoot]);
  finishIntro();
}

/**
 * Mount a temporary #intro-curtain and replay the W-clock + particle burst choreography on demand.
 */
export function replayIntroAnimation({ durationMs = 1750 } = {}) {
  if (typeof document === 'undefined') return Promise.resolve();

  if (prefersReducedMotion()) {
    showToast('ระบบลดแอนิเมชันเปิดอยู่ (prefers-reduced-motion)', { tone: 'info' });
    return Promise.resolve();
  }

  document.getElementById('intro-curtain')?.remove();

  const curtainEl = document.createElement('div');
  curtainEl.id = 'intro-curtain';
  curtainEl.className = 'intro-curtain';
  curtainEl.setAttribute('role', 'status');
  curtainEl.setAttribute('aria-live', 'polite');
  curtainEl.setAttribute('aria-label', 'กำลังเล่นแอนิเมชันเปิดแอป Wela');
  curtainEl.innerHTML = `
    <div class="intro-curtain__halo" aria-hidden="true"></div>
    <div class="intro-curtain__inner">
      <div class="intro-curtain__logo rim-glow" id="intro-logo-slot">${WELA_LOGO_ANIMATED_SVG || WELA_LOGO_SVG}</div>
      <div class="intro-curtain__title">Wela · เวลา</div>
      <div class="intro-curtain__sub">เวร + ลา = เวลา · ปฏิทินร่วมกันสำหรับห้องปฏิบัติการ</div>
      <div class="intro-curtain__hint">${PIXEL_SPARKLE_SVG} แตะหน้าจอ หรือกด Esc เพื่อข้าม</div>
    </div>
  `;
  document.body.appendChild(curtainEl);

  const logoSlot = curtainEl.querySelector('#intro-logo-slot');

  return new Promise((resolve) => {
    let finished = false;
    let cancelBurst = () => {};
    let burstTimer = 0;
    let endTimer = 0;

    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(burstTimer);
      clearTimeout(endTimer);
      cancelBurst();
      window.removeEventListener('keydown', onSkip);
      curtainEl.setAttribute('data-phase', 'exit');
      setTimeout(() => {
        curtainEl.remove();
        resolve();
      }, 520);
    };

    const onSkip = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape' && e.key !== ' ') return;
      if (e.type === 'keydown' && e.key === ' ') e.preventDefault();
      finish();
    };

    curtainEl.addEventListener('pointerdown', onSkip, { once: true });
    window.addEventListener('keydown', onSkip);

    burstTimer = setTimeout(() => {
      if (!finished) {
        cancelBurst = triggerContextBurst({ originEl: logoSlot, durationMs: 1100 });
      }
    }, 950);

    endTimer = setTimeout(finish, durationMs);
  });
}

/* ==========================================================================
   2. Top Slim Progress Bar & SweetAlert-Style Glass Loading / Result Dialog
   ========================================================================== */

let topProgressCount = 0;
let topProgressFinishTimer = 0;

export const topProgress = {
  start() {
    topProgressCount += 1;
    if (typeof document === 'undefined') return;
    const bar = document.getElementById('wela-top-progress');
    if (!bar) return;
    clearTimeout(topProgressFinishTimer);
    bar.classList.remove('is-finishing');
    bar.classList.add('is-active');
  },
  done() {
    topProgressCount = Math.max(0, topProgressCount - 1);
    if (topProgressCount > 0 || typeof document === 'undefined') return;
    const bar = document.getElementById('wela-top-progress');
    if (!bar) return;
    bar.classList.remove('is-active');
    bar.classList.add('is-finishing');
    clearTimeout(topProgressFinishTimer);
    topProgressFinishTimer = setTimeout(() => {
      bar.classList.remove('is-finishing');
    }, 320);
  },
};

export function showLoadingModal({
  title = 'กำลังดำเนินการ...',
  subtitle = 'กรุณารอสักครู่',
} = {}) {
  const dlg = typeof document !== 'undefined' ? document.getElementById('wela-alert-dialog') : null;
  if (!dlg) return null;

  dlg.className = 'wela-modal wela-swal wela-swal--loading';
  dlg.innerHTML = `
    <div class="wela-swal__body">
      <div class="wela-swal__emblem" aria-hidden="true">
        <div class="wela-swal__ring"></div>
        <div class="wela-swal__icon"><span style="width:2.1rem;height:2.1rem;display:grid;place-items:center;">${WELA_LOGO_SVG}</span></div>
      </div>
      <h3 class="wela-swal__title">${escapeHtml(title)}</h3>
      ${subtitle ? `<p class="wela-swal__desc">${escapeHtml(subtitle)}</p>` : ''}
    </div>
  `;

  dlg.oncancel = (e) => e.preventDefault();
  dlg.onclick = null;
  if (!dlg.open) dlg.showModal();
  return dlg;
}

export function closeLoadingModal() {
  const dlg = typeof document !== 'undefined' ? document.getElementById('wela-alert-dialog') : null;
  if (!dlg) return;
  dlg.oncancel = null;
  dlg.onclick = null;
  if (dlg.open) dlg.close();
}

export function showResultAlert({
  tone = 'ok', // 'ok' | 'success' | 'danger' | 'error' | 'warn' | 'info'
  title = '',
  message = '',
  confirmText = 'ตกลง',
  autoCloseMs = 0,
} = {}) {
  const normTone = tone === 'success' ? 'ok' : tone === 'error' ? 'danger' : tone;
  const dlg = typeof document !== 'undefined' ? document.getElementById('wela-alert-dialog') : null;
  if (!dlg) {
    showToast(message || title, { tone: normTone === 'danger' ? 'danger' : normTone === 'warn' ? 'warn' : normTone === 'ok' ? 'ok' : 'info' });
    return Promise.resolve(true);
  }

  const toneClass =
    normTone === 'danger' ? 'wela-swal--error'
      : normTone === 'warn' ? 'wela-swal--warn'
        : normTone === 'info' ? 'wela-swal--info'
          : 'wela-swal--success';

  const emblemInner = normTone === 'ok'
    ? `<svg class="wela-swal__check" viewBox="0 0 24 24" aria-hidden="true">
         <path d="M5 12.5L9.5 17L19 7.5"/>
       </svg>`
    : getIcon(
      normTone === 'danger' ? 'xCircle' : normTone === 'warn' ? 'alert' : 'info',
      'wela-ico wela-ico--lg'
    );

  const btnClass = normTone === 'danger' ? 'btn--danger' : 'btn--primary';

  dlg.className = `wela-modal wela-swal ${toneClass}`;
  dlg.innerHTML = `
    <div class="wela-swal__body">
      <div class="wela-swal__emblem" aria-hidden="true">
        <div class="wela-swal__icon">${emblemInner}</div>
      </div>
      ${title ? `<h3 class="wela-swal__title">${escapeHtml(title)}</h3>` : ''}
      ${message ? `<p class="wela-swal__desc">${escapeHtml(message)}</p>` : ''}
      <div class="wela-swal__actions">
        <button type="button" class="btn ${btnClass}" data-swal-confirm>${escapeHtml(confirmText)}</button>
      </div>
    </div>
  `;

  return new Promise((resolve) => {
    let settled = false;
    let timerId = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timerId);
      dlg.oncancel = null;
      dlg.onclick = null;
      if (dlg.open) dlg.close();
      resolve(true);
    };

    dlg.querySelector('[data-swal-confirm]')?.addEventListener('click', finish);
    dlg.oncancel = (e) => {
      e.preventDefault();
      finish();
    };
    dlg.onclick = (e) => {
      if (e.target === dlg) finish();
    };

    if (!dlg.open) dlg.showModal();
    if (autoCloseMs > 0) {
      timerId = setTimeout(finish, autoCloseMs);
    }
  });
}

export async function withLoadingModal(
  {
    title = 'กำลังดำเนินการ...',
    subtitle = 'กรุณารอสักครู่',
    successTitle = '',
    successMessage = '',
    errorTitle = 'ดำเนินการไม่สำเร็จ',
    autoCloseMs = 1500,
  } = {},
  asyncFn
) {
  showLoadingModal({ title, subtitle });
  try {
    const result = await asyncFn();
    if (successTitle || successMessage) {
      await showResultAlert({
        tone: 'ok',
        title: successTitle || 'ดำเนินการสำเร็จ',
        message: successMessage,
        autoCloseMs,
      });
    } else {
      closeLoadingModal();
    }
    return result;
  } catch (err) {
    await showResultAlert({
      tone: 'danger',
      title: errorTitle || 'ดำเนินการไม่สำเร็จ',
      message: err?.message || 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง',
    });
    throw err;
  }
}

/* ==========================================================================
   3. Native <dialog> Modals & Drawer Controller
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
   4. Toast & 5-Second Undo Toast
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
   5. Zero-Shift State-Morphing Button Helper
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
   6. Anti-Flicker 80ms GPU Skeleton & Reusable State Boxes
   ========================================================================== */

export async function fetchWithAntiFlicker(fetcher, renderSkeleton, delayMs = 80) {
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
