/**
 * Wela v1.1.0 — Auth, Org Connect, First-Run Bootstrap Wizard, Login, Register, Reset Password
 */
import { APP_VERSION, setSavedApiUrl, clearSavedApiUrl, setDemoMode, isValidGasUrl } from '../config.js';
import { apiCall, setStoredToken, clearSwrCache } from '../api.js';
import { getState, toggleTheme } from '../state.js';
import { escapeHtml, processAvatarFile, renderAvatarHtml } from '../utils.js';
import { showToast, renderMorphButtonHtml, runWithMorphButton } from '../ui.js';
import { getIcon, WELA_LOGO_SVG } from '../icons.js';
import { getDemoRoleAccounts } from '../mockApi.js';

let authView = 'login'; // 'connect' | 'bootstrap' | 'login' | 'register' | 'reset'
let loginTab = 'password'; // 'password' | 'otp'
let pendingAvatarDataUrl = '';
let cachedStatus = null;

export function setInitialAuthView(view, statusData = null) {
  authView = view;
  cachedStatus = statusData;
  pendingAvatarDataUrl = '';
}

export function renderAuthStage(container, { onAuthenticated, onConnectionChanged }) {
  const st = getState();
  const isWide = authView === 'bootstrap' || authView === 'register';
  const themeIcon = st.theme === 'dark' ? 'sun' : 'moon';
  const themeLabel = st.theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด';

  let cardContent = '';
  if (authView === 'connect') cardContent = renderConnectCard();
  else if (authView === 'bootstrap') cardContent = renderBootstrapCard();
  else if (authView === 'register') cardContent = renderRegisterCard();
  else if (authView === 'reset') cardContent = renderResetCard();
  else cardContent = renderLoginCard();

  container.innerHTML = `
    <div class="ambient-stage">
      <div class="ambient-orb ambient-orb--1" aria-hidden="true"></div>
      <div class="ambient-orb ambient-orb--2" aria-hidden="true"></div>
      <div class="ambient-scrim" aria-hidden="true"></div>

      <main class="auth-stage">
        <section class="auth-card wela-glass rim-glow ${isWide ? 'auth-card--wide' : ''}" aria-label="การเชื่อมต่อและเข้าสู่ระบบ Wela">
          <header class="auth-brand">
            <div class="auth-brand__left">
              <div class="auth-brand__mark wela-logo-living">${WELA_LOGO_SVG}</div>
              <div class="flex-safe">
                <h1 style="font-size:1.3rem;">Wela · เวลา</h1>
                <p class="text-muted" style="font-size:var(--text-xs);">
                  ${escapeHtml(cachedStatus?.orgName || st.orgName || 'เวร + ลา = เวลา · ปฏิทินเวรและวันลาร่วมกัน')}
                </p>
              </div>
            </div>
            <button type="button" id="auth-theme-btn" class="btn btn--ghost btn--icon" title="${themeLabel}" aria-label="${themeLabel}">
              ${getIcon(themeIcon, 'wela-ico')}
            </button>
          </header>

          ${cardContent}

          <footer class="row row--between" style="padding-top:0.5rem;border-top:1px solid var(--border-subtle);font-size:var(--text-2xs);color:var(--ink-3);">
            <span>Wela <span class="font-pixel">v${escapeHtml(APP_VERSION)}</span></span>
            <span>ปฏิทินไทย พ.ศ. 2570+</span>
          </footer>
        </section>
      </main>
    </div>
  `;

  container.querySelector('#auth-theme-btn')?.addEventListener('click', () => {
    toggleTheme();
    renderAuthStage(container, { onAuthenticated, onConnectionChanged });
  });

  bindAuthEvents(container, { onAuthenticated, onConnectionChanged });
}

/* ── View 1: Connect Organization / Demo Mode ── */
function renderConnectCard() {
  return `
    <div class="stack">
      <div>
        <h2 style="font-size:1.12rem;">เชื่อมต่อเซิร์ฟเวอร์องค์กร</h2>
        <p class="text-muted" style="font-size:var(--text-sm);margin-top:0.2rem;">
          วางลิงก์ Magic Link หรือ URL ของ Google Apps Script Web App ของโรงพยาบาล หรือทดลองใช้งานได้ทันทีในโหมดจำลอง
        </p>
      </div>

      <button type="button" id="btn-enter-demo" class="btn btn--primary btn--full">
        ${getIcon('sparkles', 'wela-ico')}
        <span>เข้าสู่โหมดทดลองใช้งาน (Demo Mode)</span>
      </button>

      <div class="auth-divider">หรือเชื่อมต่อองค์กรจริง</div>

      <form id="form-connect-org" class="stack">
        <div class="field">
          <label class="field__label" for="input-gas-url">GAS Web App URL หรือ Magic Link</label>
          <input
            id="input-gas-url"
            name="apiUrl"
            type="url"
            class="input code-id"
            placeholder="วาง URL ลงท้ายด้วย /exec หรือ Magic Link (?api=...)"
            required
          >
          <span class="field__hint">URL จะถูกบันทึกเฉพาะในเครื่องนี้ (localStorage) ไม่มีข้อมูลฝังในซอร์สโค้ด</span>
        </div>

        <div id="connect-error" class="field__error hidden" role="alert"></div>

        <div class="row row--wrap">
          ${renderMorphButtonHtml({
            id: 'btn-connect-submit',
            variant: 'btn--secondary',
            extraClass: 'flex-safe',
            idleText: 'เชื่อมต่อเซิร์ฟเวอร์',
            pendingText: 'กำลังตรวจสอบ...',
            successText: 'เชื่อมต่อสำเร็จ',
            idleIcon: 'externalLink',
          })}
          <button type="button" id="btn-scan-qr" class="btn btn--ghost" title="สแกน QR Code เชื่อมต่อ">
            ${getIcon('qr', 'wela-ico')}
            <span>สแกน QR</span>
          </button>
        </div>
      </form>

      <div class="banner banner--info" style="font-size:var(--text-xs);">
        <div class="banner__body">
          ${getIcon('smartphone', 'wela-ico wela-ico--sm')}
          <span>
            <strong>ผู้ใช้ iOS PWA:</strong> หากเปิดผ่านไอคอนบนหน้าจอโฮมครั้งแรก กรุณาวางลิงก์องค์กร 1 ครั้ง เนื่องจาก Safari แยกพื้นที่เก็บข้อมูลกับแอปบนหน้าจอโฮม
          </span>
        </div>
      </div>
    </div>
  `;
}

/* ── View 2: First-Run Bootstrap Admin Wizard ── */
function renderBootstrapCard() {
  return `
    <div class="stack">
      <div class="banner banner--info">
        <div class="banner__body">
          ${getIcon('shield', 'wela-ico')}
          <div>
            <strong>ตั้งค่าองค์กรและบัญชีผู้ดูแลระบบคนแรก</strong>
            <div style="font-size:var(--text-xs);margin-top:0.15rem;">
              นำรหัส <code>BOOTSTRAP_SETUP_CODE</code> จาก Execution Log หลังรัน <code>setupWelaDatabase()</code> มากรอกด้านล่าง (ใช้ได้เพียงครั้งเดียว)
            </div>
          </div>
        </div>
      </div>

      <form id="form-bootstrap" class="stack">
        <div class="form-grid">
          <div class="field">
            <label class="field__label" for="bs-code">รหัสตั้งค่าเริ่มต้น (Setup Code) *</label>
            <input id="bs-code" name="setupCode" class="input code-id" placeholder="WELA-XXXX-XXXX" required>
          </div>
          <div class="field">
            <label class="field__label" for="bs-org">ชื่อหน่วยงาน / องค์กร *</label>
            <input id="bs-org" name="orgName" class="input" placeholder="เช่น โรงพยาบาลตัวอย่าง / บริษัท..." required>
          </div>
        </div>

        <div class="hairline-section stack stack--sm">
          <div class="row row--between">
            <label class="field__label">กลุ่มงานเริ่มต้น (อย่างน้อย 1 กลุ่มงาน)</label>
            <button type="button" id="btn-add-bs-dept" class="btn btn--ghost btn--sm">
              ${getIcon('plus', 'wela-ico wela-ico--sm')} เพิ่มกลุ่มงาน
            </button>
          </div>
          <div id="bs-dept-list" class="stack stack--sm">
            <div class="form-grid bs-dept-row">
              <input class="input bs-dept-name" placeholder="ชื่อกลุ่มงาน" value="กลุ่มงานพยาธิวิทยาคลินิกและเทคนิคการแพทย์" required>
              <input class="input bs-dept-code code-id" placeholder="รหัสย่อ (เช่น CLINPATH)" value="CLINPATH" required>
            </div>
            <div class="form-grid bs-dept-row">
              <input class="input bs-dept-name" placeholder="ชื่อกลุ่มงาน" value="กลุ่มงานพยาธิวิทยากายวิภาค" required>
              <input class="input bs-dept-code code-id" placeholder="รหัสย่อ (เช่น ANATPATH)" value="ANATPATH" required>
            </div>
          </div>
        </div>

        <div class="hairline-section stack stack--sm">
          <div class="field__label">ข้อมูลบัญชีผู้ดูแลระบบ (Admin คนแรก)</div>
          <div class="form-grid">
            <div class="field">
              <label class="field__label" for="bs-user">ชื่อผู้ใช้ (Username) *</label>
              <input id="bs-user" name="username" class="input" required pattern="[A-Za-z0-9._-]{3,32}">
            </div>
            <div class="field">
              <label class="field__label" for="bs-pass">รหัสผ่าน (อย่างน้อย 4 ตัว) *</label>
              <input id="bs-pass" name="password" type="password" class="input" required minlength="4">
            </div>
            <div class="field">
              <label class="field__label" for="bs-full">ชื่อ-สกุล *</label>
              <input id="bs-full" name="fullName" class="input" required>
            </div>
            <div class="field">
              <label class="field__label" for="bs-nick">ชื่อเล่น *</label>
              <input id="bs-nick" name="nickname" class="input" required>
            </div>
            <div class="field">
              <label class="field__label" for="bs-email">อีเมล *</label>
              <input id="bs-email" name="email" type="email" class="input" required>
            </div>
            <div class="field">
              <label class="field__label" for="bs-pos">ตำแหน่ง *</label>
              <input id="bs-pos" name="position" class="input" placeholder="นักเทคนิคการแพทย์ชำนาญการ" required>
            </div>
          </div>
        </div>

        <div id="bs-error" class="field__error hidden" role="alert"></div>

        <div class="row row--between row--wrap">
          <button type="button" id="btn-back-connect" class="btn btn--ghost">เปลี่ยนเซิร์ฟเวอร์</button>
          ${renderMorphButtonHtml({
            id: 'btn-bs-submit',
            idleText: 'สร้างองค์กรและเข้าสู่ระบบ',
            pendingText: 'กำลังตั้งค่า...',
            successText: 'ตั้งค่าสำเร็จ',
            idleIcon: 'checkCircle',
          })}
        </div>
      </form>
    </div>
  `;
}

/* ── View 3: Login (Username+Password OR Email OTP) ── */
function renderLoginCard() {
  const st = getState();
  const isDemo = st.connectionMode === 'demo';
  const demoRoles = isDemo ? getDemoRoleAccounts() : [];

  return `
    <div class="stack">
      <div class="tab-bar" role="tablist">
        <button type="button" role="tab" class="tab-btn ${loginTab === 'password' ? 'is-active' : ''}" data-login-tab="password" aria-selected="${loginTab === 'password'}">
          ${getIcon('key', 'wela-ico wela-ico--sm')} ชื่อผู้ใช้และรหัสผ่าน
        </button>
        <button type="button" role="tab" class="tab-btn ${loginTab === 'otp' ? 'is-active' : ''}" data-login-tab="otp" aria-selected="${loginTab === 'otp'}">
          ${getIcon('mail', 'wela-ico wela-ico--sm')} อีเมล OTP
        </button>
      </div>

      ${loginTab === 'password' ? `
        <form id="form-login-pass" class="stack">
          <div class="field">
            <label class="field__label" for="login-username">ชื่อผู้ใช้ (Username)</label>
            <input id="login-username" name="username" class="input" autocomplete="username" required placeholder="${isDemo ? 'admin / head_clinpath / staff_clinpath' : 'กรอกชื่อผู้ใช้'}">
          </div>
          <div class="field">
            <label class="field__label" for="login-password">รหัสผ่าน</label>
            <input id="login-password" name="password" type="password" class="input" autocomplete="current-password" required placeholder="${isDemo ? 'password123' : 'กรอกรหัสผ่าน'}">
          </div>
          <div id="login-error" class="field__error hidden" role="alert"></div>
          ${renderMorphButtonHtml({
            id: 'btn-login-submit',
            extraClass: 'btn--full',
            idleText: 'เข้าสู่ระบบ',
            pendingText: 'กำลังตรวจสอบ...',
            successText: 'ยินดีต้อนรับ',
            idleIcon: 'login',
          })}
        </form>
      ` : `
        <form id="form-login-otp" class="stack">
          <div class="field">
            <label class="field__label" for="login-otp-email">อีเมลที่ลงทะเบียนไว้</label>
            <div class="row">
              <input id="login-otp-email" name="email" type="email" class="input flex-safe" required placeholder="กรอกอีเมลของคุณ">
              <button type="button" id="btn-send-login-otp" class="btn btn--soft">ส่ง OTP</button>
            </div>
            ${isDemo ? `<span class="field__hint">โหมดทดลอง: ใช้รหัส OTP <strong>123456</strong></span>` : ''}
          </div>
          <div class="field">
            <label class="field__label" for="login-otp-code">รหัส OTP 6 หลัก</label>
            <input id="login-otp-code" name="otpCode" class="input code-id" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required placeholder="000000">
          </div>
          <div id="login-error" class="field__error hidden" role="alert"></div>
          ${renderMorphButtonHtml({
            id: 'btn-login-otp-submit',
            extraClass: 'btn--full',
            idleText: 'ยืนยัน OTP และเข้าสู่ระบบ',
            pendingText: 'กำลังตรวจสอบ...',
            successText: 'เข้าสู่ระบบแล้ว',
            idleIcon: 'checkCircle',
          })}
        </form>
      `}

      ${isDemo && demoRoles.length ? `
        <div class="hairline-section stack stack--sm">
          <div class="field__hint">เข้าสู่ระบบด่วน (โหมดทดลองใช้งาน):</div>
          <div class="pill-group">
            ${demoRoles.map((r) => `
              <button type="button" class="pill" data-demo-quick-token="${escapeHtml(r.token)}">
                ${getIcon('userCheck', 'wela-ico wela-ico--sm')} ${escapeHtml(r.label)}
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="row row--between row--wrap" style="font-size:var(--text-xs);">
        <button type="button" id="btn-goto-register" class="btn btn--ghost btn--sm">
          ${getIcon('userPlus', 'wela-ico wela-ico--sm')} สมัครสมาชิกใหม่
        </button>
        <button type="button" id="btn-goto-reset" class="btn btn--ghost btn--sm">ลืมรหัสผ่าน?</button>
        <button type="button" id="btn-switch-org" class="btn btn--ghost btn--sm">เปลี่ยนเซิร์ฟเวอร์</button>
      </div>
    </div>
  `;
}

/* ── View 4: Self-Registration with Email OTP & 1:1 Avatar Cropper ── */
function renderRegisterCard() {
  const depts = cachedStatus?.departments || getState().departments || [];
  const isDemo = getState().connectionMode === 'demo';
  return `
    <div class="stack">
      <div class="row row--between">
        <h2 style="font-size:1.1rem;">สมัครสมาชิกใหม่</h2>
        <button type="button" id="btn-back-login" class="btn btn--ghost btn--sm">กลับหน้าเข้าสู่ระบบ</button>
      </div>

      <form id="form-register" class="stack">
        <div class="row" style="gap:1rem;">
          <div id="reg-avatar-preview">
            ${renderAvatarHtml({ nickname: 'รูป', dataUrl: pendingAvatarDataUrl, size: 'lg' })}
          </div>
          <div class="stack stack--sm flex-safe">
            <label class="field__label" for="reg-avatar-input">รูปโปรไฟล์ (ไม่บังคับ)</label>
            <input id="reg-avatar-input" type="file" accept="image/*" class="input" style="padding:0.35rem;">
            <span class="field__hint">ครอปเป็นสี่เหลี่ยมจัตุรัส 160×160 px และบีบอัดไม่เกิน 15 KB อัตโนมัติ</span>
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label class="field__label" for="reg-username">ชื่อผู้ใช้ (Username) *</label>
            <input id="reg-username" name="username" class="input" required pattern="[A-Za-z0-9._-]{3,32}" placeholder="a-z, 0-9, ._-">
          </div>
          <div class="field">
            <label class="field__label" for="reg-password">รหัสผ่าน (อย่างน้อย 4 ตัว) *</label>
            <input id="reg-password" name="password" type="password" class="input" required minlength="4">
          </div>
          <div class="field">
            <label class="field__label" for="reg-full">ชื่อ-สกุล *</label>
            <input id="reg-full" name="fullName" class="input" required placeholder="ทนพ. / ทนพญ. / นาย / นางสาว">
          </div>
          <div class="field">
            <label class="field__label" for="reg-nick">ชื่อเล่น (แสดงบนปฏิทิน) *</label>
            <input id="reg-nick" name="nickname" class="input" required>
          </div>
          <div class="field">
            <label class="field__label" for="reg-dept">กลุ่มงานที่สังกัด *</label>
            <select id="reg-dept" name="departmentId" class="select" required>
              ${depts.map((d) => `<option value="${escapeHtml(d.departmentId)}">${escapeHtml(d.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="reg-pos">ตำแหน่ง *</label>
            <input id="reg-pos" name="position" class="input" required placeholder="นักเทคนิคการแพทย์ปฏิบัติการ">
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label class="field__label" for="reg-email">อีเมลยืนยันตัวตน *</label>
            <div class="row">
              <input id="reg-email" name="email" type="email" class="input flex-safe" required>
              <button type="button" id="btn-send-reg-otp" class="btn btn--soft">ส่ง OTP</button>
            </div>
            ${isDemo ? `<span class="field__hint">โหมดทดลอง: ใช้รหัส <strong>123456</strong></span>` : ''}
          </div>
          <div class="field">
            <label class="field__label" for="reg-otp">รหัส OTP 6 หลัก *</label>
            <input id="reg-otp" name="otpCode" class="input code-id" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required placeholder="000000">
          </div>
        </div>

        <div id="reg-error" class="field__error hidden" role="alert"></div>

        ${renderMorphButtonHtml({
          id: 'btn-reg-submit',
          extraClass: 'btn--full',
          idleText: 'ส่งใบสมัครสมาชิก',
          pendingText: 'กำลังสมัคร...',
          successText: 'สมัครเรียบร้อย',
          idleIcon: 'userPlus',
        })}
      </form>
    </div>
  `;
}

/* ── View 5: Reset Password via Email OTP ── */
function renderResetCard() {
  const isDemo = getState().connectionMode === 'demo';
  return `
    <div class="stack">
      <div class="row row--between">
        <h2 style="font-size:1.1rem;">ตั้งรหัสผ่านใหม่ด้วย OTP</h2>
        <button type="button" id="btn-back-login" class="btn btn--ghost btn--sm">กลับหน้าเข้าสู่ระบบ</button>
      </div>

      <form id="form-reset" class="stack">
        <div class="field">
          <label class="field__label" for="reset-email">อีเมลที่ลงทะเบียนไว้ *</label>
          <div class="row">
            <input id="reset-email" name="email" type="email" class="input flex-safe" required>
            <button type="button" id="btn-send-reset-otp" class="btn btn--soft">ส่ง OTP</button>
          </div>
          ${isDemo ? `<span class="field__hint">โหมดทดลอง: ใช้รหัส <strong>123456</strong></span>` : ''}
        </div>
        <div class="field">
          <label class="field__label" for="reset-otp">รหัส OTP 6 หลัก *</label>
          <input id="reset-otp" name="otpCode" class="input code-id" inputmode="numeric" maxlength="6" required>
        </div>
        <div class="field">
          <label class="field__label" for="reset-pass">รหัสผ่านใหม่ (อย่างน้อย 4 ตัว) *</label>
          <input id="reset-pass" name="newPassword" type="password" class="input" minlength="4" required>
        </div>
        <div id="reset-error" class="field__error hidden" role="alert"></div>
        ${renderMorphButtonHtml({
          id: 'btn-reset-submit',
          extraClass: 'btn--full',
          idleText: 'บันทึกรหัสผ่านใหม่',
          pendingText: 'กำลังอัปเดต...',
          successText: 'ตั้งรหัสผ่านแล้ว',
          idleIcon: 'key',
        })}
      </form>
    </div>
  `;
}

/* ── Event Bindings ── */
function bindAuthEvents(container, { onAuthenticated, onConnectionChanged }) {
  // Demo Mode 1-click entry
  container.querySelector('#btn-enter-demo')?.addEventListener('click', async () => {
    setDemoMode(true);
    clearSwrCache();
    const roles = getDemoRoleAccounts();
    if (roles[0]) setStoredToken(roles[0].token);
    showToast('เข้าสู่โหมดทดลองใช้งาน (Demo Mode) แล้ว — สลับบทบาท Admin/Head/Staff ได้ที่แถบด้านบน', { tone: 'ok' });
    await onConnectionChanged();
  });

  // Connect live GAS URL (also accepts pasted Magic Link ?api=...)
  container.querySelector('#form-connect-org')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = container.querySelector('#connect-error');
    const btn = container.querySelector('#btn-connect-submit');
    errEl.classList.add('hidden');

    let raw = container.querySelector('#input-gas-url').value.trim();
    try {
      const maybeUrl = new URL(raw);
      if (maybeUrl.searchParams.has('api')) {
        raw = maybeUrl.searchParams.get('api').trim();
      }
    } catch {
      // Keep raw for validation
    }

    if (!isValidGasUrl(raw)) {
      errEl.textContent = 'กรุณากรอก URL ของ Google Apps Script Web App (/exec) หรือ Magic Link ที่ถูกต้อง';
      errEl.classList.remove('hidden');
      return;
    }

    await runWithMorphButton(btn, async () => {
      try {
        const status = await apiCall('system.status', {}, { customApiUrl: raw });
        setSavedApiUrl(raw);
        clearSwrCache();
        cachedStatus = status;
        showToast(`เชื่อมต่อ ${status.orgName || 'เซิร์ฟเวอร์องค์กร'} สำเร็จ`, { tone: 'ok' });
        await onConnectionChanged();
      } catch (err) {
        errEl.textContent = err.message || 'เชื่อมต่อไม่สำเร็จ';
        errEl.classList.remove('hidden');
        throw err;
      }
    }).catch(() => {});
  });

  // QR Scan via BarcodeDetector (when available)
  container.querySelector('#btn-scan-qr')?.addEventListener('click', async () => {
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
      showToast('เบราว์เซอร์นี้ยังไม่รองรับการสแกน QR ในหน้าเว็บ กรุณาใช้กล้องมือถือสแกน Magic Link หรือคัดลอกวาง URL แทน', { tone: 'warn', durationMs: 5000 });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.playsInline = true;
      await video.play();
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      showToast('กำลังสแกน QR Code... (เล็งกล้องไปที่ QR องค์กร)', { tone: 'info' });
      const start = Date.now();
      const poll = async () => {
        if (Date.now() - start > 12000) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const codes = await detector.detect(video);
        if (codes.length && codes[0].rawValue) {
          stream.getTracks().forEach((t) => t.stop());
          const input = container.querySelector('#input-gas-url');
          if (input) input.value = codes[0].rawValue;
          showToast('อ่าน QR Code สำเร็จ กดเชื่อมต่อเซิร์ฟเวอร์ได้เลย', { tone: 'ok' });
          return;
        }
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    } catch {
      showToast('ไม่สามารถเปิดกล้องได้ กรุณาวางลิงก์ Magic Link ในช่องด้านบนแทน', { tone: 'warn' });
    }
  });

  // Bootstrap add department row
  container.querySelector('#btn-add-bs-dept')?.addEventListener('click', () => {
    const list = container.querySelector('#bs-dept-list');
    if (!list) return;
    const row = document.createElement('div');
    row.className = 'form-grid bs-dept-row';
    row.innerHTML = `
      <input class="input bs-dept-name" placeholder="ชื่อกลุ่มงานใหม่" required>
      <input class="input bs-dept-code code-id" placeholder="รหัสย่อ" required>
    `;
    list.appendChild(row);
  });

  container.querySelector('#form-bootstrap')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const errEl = container.querySelector('#bs-error');
    const btn = container.querySelector('#btn-bs-submit');
    errEl.classList.add('hidden');

    const deptRows = Array.from(container.querySelectorAll('.bs-dept-row')).map((row) => ({
      name: row.querySelector('.bs-dept-name')?.value.trim() || '',
      code: row.querySelector('.bs-dept-code')?.value.trim().toUpperCase() || '',
    })).filter((d) => d.name);

    if (!deptRows.length) {
      errEl.textContent = 'กรุณาระบุชื่อกลุ่มงานอย่างน้อย 1 กลุ่มงาน';
      errEl.classList.remove('hidden');
      return;
    }

    const fd = new FormData(form);
    await runWithMorphButton(btn, async () => {
      try {
        const res = await apiCall('system.bootstrapOrg', {
          setupCode: String(fd.get('setupCode') || '').trim(),
          orgName: String(fd.get('orgName') || '').trim(),
          departments: deptRows,
          admin: {
            username: String(fd.get('username') || '').trim(),
            password: String(fd.get('password') || ''),
            fullName: String(fd.get('fullName') || '').trim(),
            nickname: String(fd.get('nickname') || '').trim(),
            email: String(fd.get('email') || '').trim(),
            position: String(fd.get('position') || '').trim(),
            departmentIndex: 0,
          },
        });
        setStoredToken(res.token);
        showToast('ตั้งค่าองค์กรและสร้างบัญชีผู้ดูแลระบบเรียบร้อยแล้ว', { tone: 'ok' });
        await onAuthenticated();
      } catch (err) {
        errEl.textContent = err.message || 'ตั้งค่าไม่สำเร็จ';
        errEl.classList.remove('hidden');
        throw err;
      }
    }).catch(() => {});
  });

  // Login tab switcher
  container.querySelectorAll('[data-login-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      loginTab = btn.dataset.loginTab;
      renderAuthStage(container, { onAuthenticated, onConnectionChanged });
    });
  });

  // Demo quick role login
  container.querySelectorAll('[data-demo-quick-token]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      setStoredToken(btn.dataset.demoQuickToken);
      await onAuthenticated();
    });
  });

  // Login with Password
  container.querySelector('#form-login-pass')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = container.querySelector('#login-error');
    const btn = container.querySelector('#btn-login-submit');
    const fd = new FormData(e.currentTarget);
    errEl.classList.add('hidden');

    await runWithMorphButton(btn, async () => {
      try {
        const res = await apiCall('auth.loginPassword', {
          username: String(fd.get('username') || '').trim(),
          password: String(fd.get('password') || ''),
        });
        setStoredToken(res.token);
        await onAuthenticated();
      } catch (err) {
        errEl.textContent = err.message || 'เข้าสู่ระบบไม่สำเร็จ';
        errEl.classList.remove('hidden');
        throw err;
      }
    }).catch(() => {});
  });

  // OTP Request Helper
  const bindOtpBtn = (btnSelector, emailSelector, purpose) => {
    const btn = container.querySelector(btnSelector);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const email = container.querySelector(emailSelector)?.value.trim();
      if (!email) {
        showToast('กรุณากรอกอีเมลก่อนขอรับรหัส OTP', { tone: 'warn' });
        return;
      }
      btn.disabled = true;
      try {
        const res = await apiCall('auth.requestOtp', { email, purpose });
        showToast(res.message || 'ส่งรหัส OTP 6 หลักไปยังอีเมลของคุณแล้ว (มีอายุ 10 นาที)', { tone: 'ok', durationMs: 5000 });
        let sec = Number(res.cooldownSeconds || 60);
        const timer = setInterval(() => {
          sec -= 1;
          if (!btn.isConnected || sec <= 0) {
            clearInterval(timer);
            btn.disabled = false;
            btn.textContent = 'ส่ง OTP';
          } else {
            btn.textContent = `ส่งอีก (${sec}วิ)`;
          }
        }, 1000);
      } catch (err) {
        btn.disabled = false;
        showToast(err.message || 'ส่ง OTP ไม่สำเร็จ', { tone: 'danger' });
      }
    });
  };
  bindOtpBtn('#btn-send-login-otp', '#login-otp-email', 'login');
  bindOtpBtn('#btn-send-reg-otp', '#reg-email', 'register');
  bindOtpBtn('#btn-send-reset-otp', '#reset-email', 'reset_password');

  // Login with OTP
  container.querySelector('#form-login-otp')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = container.querySelector('#login-error');
    const btn = container.querySelector('#btn-login-otp-submit');
    const fd = new FormData(e.currentTarget);
    errEl.classList.add('hidden');

    await runWithMorphButton(btn, async () => {
      try {
        const res = await apiCall('auth.loginOtp', {
          email: String(fd.get('email') || '').trim(),
          otp: String(fd.get('otpCode') || '').trim(),
        });
        setStoredToken(res.token);
        await onAuthenticated();
      } catch (err) {
        errEl.textContent = err.message || 'ยืนยัน OTP ไม่สำเร็จ';
        errEl.classList.remove('hidden');
        throw err;
      }
    }).catch(() => {});
  });

  // Avatar crop during self-registration
  container.querySelector('#reg-avatar-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await processAvatarFile(file);
      pendingAvatarDataUrl = processed.dataUrl;
      const preview = container.querySelector('#reg-avatar-preview');
      if (preview) {
        preview.innerHTML = renderAvatarHtml({ nickname: 'รูป', dataUrl: pendingAvatarDataUrl, size: 'lg' });
      }
      showToast(`ย่อขนาดรูปโปรไฟล์เรียบร้อย (${Math.round(processed.bytes / 1024)} KB)`, { tone: 'ok' });
    } catch (err) {
      showToast(err.message || 'ประมวลผลรูปภาพไม่สำเร็จ', { tone: 'danger' });
    }
  });

  // Self-Registration submit
  container.querySelector('#form-register')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = container.querySelector('#reg-error');
    const btn = container.querySelector('#btn-reg-submit');
    const fd = new FormData(e.currentTarget);
    errEl.classList.add('hidden');

    await runWithMorphButton(btn, async () => {
      try {
        const res = await apiCall('auth.register', {
          username: String(fd.get('username') || '').trim(),
          password: String(fd.get('password') || ''),
          fullName: String(fd.get('fullName') || '').trim(),
          nickname: String(fd.get('nickname') || '').trim(),
          email: String(fd.get('email') || '').trim(),
          departmentId: String(fd.get('departmentId') || ''),
          position: String(fd.get('position') || '').trim(),
          otp: String(fd.get('otpCode') || '').trim(),
          avatarDataUrl: pendingAvatarDataUrl || '',
        });
        showToast(res.message || 'สมัครสมาชิกสำเร็จ กรุณารอ Admin อนุมัติบัญชี', { tone: 'ok', durationMs: 6000 });
        authView = 'login';
        pendingAvatarDataUrl = '';
        renderAuthStage(container, { onAuthenticated, onConnectionChanged });
      } catch (err) {
        errEl.textContent = err.message || 'สมัครสมาชิกไม่สำเร็จ';
        errEl.classList.remove('hidden');
        throw err;
      }
    }).catch(() => {});
  });

  // Reset Password submit
  container.querySelector('#form-reset')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = container.querySelector('#reset-error');
    const btn = container.querySelector('#btn-reset-submit');
    const fd = new FormData(e.currentTarget);
    errEl.classList.add('hidden');

    await runWithMorphButton(btn, async () => {
      try {
        await apiCall('auth.resetPassword', {
          email: String(fd.get('email') || '').trim(),
          otp: String(fd.get('otpCode') || '').trim(),
          newPassword: String(fd.get('newPassword') || ''),
        });
        showToast('ตั้งรหัสผ่านใหม่สำเร็จ กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่', { tone: 'ok', durationMs: 5000 });
        authView = 'login';
        renderAuthStage(container, { onAuthenticated, onConnectionChanged });
      } catch (err) {
        errEl.textContent = err.message || 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ';
        errEl.classList.remove('hidden');
        throw err;
      }
    }).catch(() => {});
  });

  // Navigation buttons inside Auth Card
  container.querySelector('#btn-goto-register')?.addEventListener('click', () => {
    authView = 'register';
    renderAuthStage(container, { onAuthenticated, onConnectionChanged });
  });
  container.querySelector('#btn-goto-reset')?.addEventListener('click', () => {
    authView = 'reset';
    renderAuthStage(container, { onAuthenticated, onConnectionChanged });
  });
  container.querySelector('#btn-back-login')?.addEventListener('click', () => {
    authView = 'login';
    renderAuthStage(container, { onAuthenticated, onConnectionChanged });
  });
  container.querySelector('#btn-back-connect')?.addEventListener('click', () => {
    clearSavedApiUrl();
    setDemoMode(false);
    authView = 'connect';
    onConnectionChanged();
  });
  container.querySelector('#btn-switch-org')?.addEventListener('click', () => {
    setDemoMode(false);
    setStoredToken('');
    authView = 'connect';
    renderAuthStage(container, { onAuthenticated, onConnectionChanged });
  });
}
