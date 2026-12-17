/**
 * Wela v1.1.0 — About App, Live Service Uptime, 4-Step Guide & Developer Credit
 */
import {
  APP_VERSION,
  LAUNCH_DATE_ISO,
  LAUNCH_DATE_LABEL,
  DEVELOPER_CREDIT,
} from '../config.js';
import { escapeHtml, computeServiceDuration } from '../utils.js';
import { replayIntroAnimation } from '../ui.js';
import {
  getIcon,
  WELA_LOGO_ANIMATED_SVG,
  PIXEL_CLOCK_MASCOT_SVG,
  PIXEL_SPARKLE_SVG,
  PIXEL_HEART_SVG,
} from '../icons.js';

export async function mountAboutView(container) {
  if (!container) return;
  const duration = computeServiceDuration(LAUNCH_DATE_ISO);
  const durationThai = duration.formattedThai || `${duration.years ?? 0} ปี ${duration.months ?? 0} เดือน ${duration.days ?? 0} วัน`;

  const steps = [
    {
      num: '01',
      icon: 'users',
      title: 'เชื่อมต่อองค์กร & เข้าสู่ระบบ',
      desc: 'เปิดผ่าน Magic Link หรือสแกน QR Code ของหน่วยงาน สมัครสมาชิกด้วยอีเมล OTP หรือทดลองใช้งานใน Demo Mode ได้ทันที',
    },
    {
      num: '02',
      icon: 'sliders',
      title: 'กำหนดโควต้าประจำวัน (หัวหน้า/แอดมิน)',
      desc: 'ตั้งค่าโควต้าลารวมและโควต้าเวรแต่ละประเภทแยกตามกลุ่มงาน เพื่อปลดล็อก Quota Gate และปรับแต่งวันหยุดไทยได้ตามต้องการ',
    },
    {
      num: '03',
      icon: 'calendarPlus',
      title: 'ลงเวร จองวันลา หรือไปราชการ',
      desc: 'แตะวันที่บนปฏิทินหรือกดปุ่ม "+ เพิ่มเวร / ลา" ระบบจะตรวจวันหยุดราชการและแสดงสถานะคิวหลัก/สำรองให้ทราบล่วงหน้า',
    },
    {
      num: '04',
      icon: 'clipboard',
      title: 'ติดตามคิว สรุปส่ง LINE และออกรายงาน',
      desc: 'คัดลอกสรุปเวร–ลาส่งกลุ่ม LINE รายวันหรือรายสัปดาห์ พิมพ์ตาราง A4 หรือส่งออกรายงาน CSV/Excel ได้ในคลิกเดียว',
    },
  ];

  container.innerHTML = `
    <div class="stack stack--lg about-page" style="max-width:60rem;">
      <!-- Hero Banner -->
      <section class="about-hero rim-glow">
        <div class="about-hero__left">
          <div class="about-hero__logo-stage">
            <div class="about-hero__logo wela-logo-living">${WELA_LOGO_ANIMATED_SVG}</div>
            <div class="about-hero__mascot" aria-hidden="true">${PIXEL_CLOCK_MASCOT_SVG}</div>
          </div>
          <div class="flex-safe stack stack--sm">
            <div class="row row--wrap" style="gap:0.5rem;">
              <h2>Wela · เวลา</h2>
              <span class="badge badge--brand font-pixel">v${escapeHtml(APP_VERSION)}</span>
            </div>
            <p class="text-muted" style="font-size:var(--text-sm);">
              <strong>เวร + ลา = เวลา</strong> — ปฏิทินลงเวรปฏิบัติงาน จองวันลา และไปราชการร่วมกันสำหรับทีมและห้องปฏิบัติการ
            </p>
          </div>
        </div>
        <button type="button" id="btn-replay-intro" class="btn btn--primary btn--sm">
          ${getIcon('rotateCcw', 'wela-ico wela-ico--sm')}
          <span>เล่นแอนิเมชันเปิดแอปอีกครั้ง</span>
        </button>
      </section>

      <!-- Live Service Status Grid -->
      <section class="about-uptime-grid" aria-label="สถานะการให้บริการ">
        <article class="about-stat-card">
          <div class="row" style="gap:0.5rem;color:var(--brand-ink);">
            ${getIcon('code', 'wela-ico')}
            <span class="text-muted" style="font-size:var(--text-xs);font-weight:600;">เวอร์ชันปัจจุบัน</span>
          </div>
          <div class="row row--wrap" style="gap:0.45rem;margin-top:0.25rem;">
            <span class="badge badge--brand font-pixel" style="font-size:0.95rem;padding:0.25rem 0.65rem;">v${escapeHtml(APP_VERSION)}</span>
            <span class="text-subtle" style="font-size:var(--text-xs);">Luminous Pastel Prism</span>
          </div>
        </article>

        <article class="about-stat-card">
          <div class="row" style="gap:0.5rem;color:var(--shift-ink);">
            ${getIcon('calendar', 'wela-ico')}
            <span class="text-muted" style="font-size:var(--text-xs);font-weight:600;">เปิดให้บริการเมื่อ</span>
          </div>
          <div style="margin-top:0.25rem;">
            <strong style="font-size:var(--text-base);">17 ธันวาคม 2569</strong>
            <div class="text-subtle font-pixel" style="font-size:var(--text-2xs);margin-top:0.1rem;">(${escapeHtml(LAUNCH_DATE_LABEL)})</div>
          </div>
        </article>

        <article class="about-stat-card">
          <div class="row" style="gap:0.5rem;color:var(--leave-ink);">
            ${getIcon('clock', 'wela-ico')}
            <span class="text-muted" style="font-size:var(--text-xs);font-weight:600;">ระยะเวลาที่ให้บริการแล้ว</span>
          </div>
          <div style="margin-top:0.25rem;">
            <strong class="num-tabular" style="font-size:var(--text-lg);color:var(--brand-ink);">${escapeHtml(durationThai)}</strong>
            <div class="text-subtle num-tabular" style="font-size:var(--text-2xs);margin-top:0.1rem;">
              ${duration.isBeforeLaunch ? 'นับตั้งแต่ 17 ธ.ค. 2569' : `รวมทั้งหมด ${duration.totalDays} วัน`}
            </div>
          </div>
        </article>
      </section>

      <!-- System Concept Explanation -->
      <section class="surface-panel stack">
        <div class="row" style="gap:0.5rem;">
          ${getIcon('sparkles', 'wela-ico')}
          <h3>หลักการทำงานของระบบ Wela</h3>
        </div>
        <div class="form-grid">
          <div class="stack stack--sm">
            <div class="row" style="gap:0.45rem;color:var(--brand-ink);">
              ${getIcon('clock', 'wela-ico wela-ico--sm')}
              <strong>เวร + ลา = เวลา</strong>
            </div>
            <p class="text-muted" style="font-size:var(--text-sm);">
              รวมตารางเวรปฏิบัติงาน วันลา และไปราชการไว้ในปฏิทินเดียวกัน พร้อมคำนวณกำลังคนคงเหลือรายวัน (เช่น <code>8/10</code> คน) แบบเรียลไทม์
            </p>
          </div>
          <div class="stack stack--sm">
            <div class="row" style="gap:0.45rem;color:var(--standby-ink);">
              ${getIcon('shield', 'wela-ico wela-ico--sm')}
              <strong>ระบบคิว FIFO เลื่อนสำรองอัตโนมัติ</strong>
            </div>
            <p class="text-muted" style="font-size:var(--text-sm);">
              จัดลำดับคิวหลัก (<code>#1, #2</code>) และคิวสำรอง (<code>สำรอง #1</code>) ตามเวลาที่ส่งคำขอ เมื่อมีการยกเลิก ย้ายวัน หรือเพิ่มโควต้า ระบบจะเลื่อนคิวสำรองขึ้นทันที
            </p>
          </div>
          <div class="stack stack--sm">
            <div class="row" style="gap:0.45rem;color:var(--duty-ink);">
              ${getIcon('briefcase', 'wela-ico wela-ico--sm')}
              <strong>แยกวันลา vs ไปราชการชัดเจน</strong>
            </div>
            <p class="text-muted" style="font-size:var(--text-sm);">
              วันลารองรับครึ่งวัน (<code>0.5</code> วัน) และใช้โควต้าลารายวัน ส่วนไปราชการ/ประชุม/อบรมแยกนับสถิติต่างหากและไม่กินโควต้าวันลา
            </p>
          </div>
          <div class="stack stack--sm">
            <div class="row" style="gap:0.45rem;color:var(--leave-ink);">
              ${getIcon('heart', 'wela-ico wela-ico--sm')}
              <strong>ปรับแต่งประเภทเวร–ลาแยกตามกลุ่มงาน</strong>
            </div>
            <p class="text-muted" style="font-size:var(--text-sm);">
              ผู้ดูแลระบบสามารถเปิด/ปิด ปรับเวลา หรือเพิ่มประเภทเวร–ลาเฉพาะแต่ละกลุ่มงานได้ โดยไม่กระทบกลุ่มงานอื่นในองค์กร
            </p>
          </div>
        </div>
      </section>

      <!-- 4-Step Quick Guide -->
      <section class="stack">
        <h3>คู่มือใช้งานเบื้องต้น 4 ขั้นตอน</h3>
        <div class="about-guide-grid">
          ${steps.map((s) => `
            <article class="about-step-card">
              <div class="row row--between">
                <span class="about-step-num">${s.num}</span>
                <span style="color:var(--brand-ink);">${getIcon(s.icon, 'wela-ico')}</span>
              </div>
              <h4>${escapeHtml(s.title)}</h4>
              <p class="text-muted" style="font-size:var(--text-sm);">${escapeHtml(s.desc)}</p>
            </article>
          `).join('')}
        </div>
      </section>

      <!-- Developer Credit Card -->
      <section class="about-credit-card rim-glow" aria-label="ผู้พัฒนา">
        <div class="row row--between row--wrap" style="gap:0.9rem;">
          <div class="row" style="gap:0.75rem;">
            <span aria-hidden="true">${PIXEL_SPARKLE_SVG}</span>
            <div class="stack stack--sm" style="gap:0.2rem;">
              <div class="row" style="gap:0.4rem;color:var(--brand-ink);">
                ${getIcon('award', 'wela-ico wela-ico--sm')}
                <span style="font-size:var(--text-xs);font-weight:600;">Developer Credit</span>
              </div>
              <div class="code-id" style="font-size:var(--text-sm);font-weight:700;">
                ${escapeHtml(DEVELOPER_CREDIT)}
              </div>
            </div>
          </div>
          <div class="row" style="gap:0.5rem;">
            <span aria-hidden="true">${PIXEL_HEART_SVG}</span>
            <span class="badge badge--neutral font-pixel">Wela v${escapeHtml(APP_VERSION)}</span>
          </div>
        </div>
      </section>
    </div>
  `;

  container.querySelector('#btn-replay-intro')?.addEventListener('click', () => {
    replayIntroAnimation();
  });
}
