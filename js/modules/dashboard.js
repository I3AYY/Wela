/**
 * Wela v1.1.0 — Statistics & Reporting Dashboard (`data-archetype="dashboard"`)
 *
 * - Fiscal Year (1 Oct – 30 Sep) vs Calendar Year (1 Jan – 31 Dec) switcher in พ.ศ. 2570+
 * - Strict separation: Leave days (0.5 precision) vs Official Duty days vs Shift counts (confirmed/standby)
 * - Handcrafted zero-dependency inline SVG charts (OKLCH Light/Dark adaptive)
 * - Role-scoped: Admin (all depts), Head (own dept), Staff (own stats only)
 * - Formula-safe CSV & Excel export + A4 Landscape Print support
 */
import { MIN_CALENDAR_BE_YEAR } from '../config.js';
import { apiCall } from '../api.js';
import { getState } from '../state.js';
import {
  THAI_MONTHS_SHORT,
  escapeHtml,
  formatHalfDayNumber,
  formatThaiDateTime,
  getYearRange,
  downloadCsvFile,
  downloadExcelFile,
} from '../utils.js';
import { showToast, renderStateBoxHtml } from '../ui.js';
import { getIcon } from '../icons.js';

let dashState = {
  mode: 'fiscal', // 'fiscal' | 'calendar'
  beYear: MIN_CALENDAR_BE_YEAR,
  departmentId: '',
  data: null,
};

let activeContainer = null;

export async function mountDashboardView(container) {
  activeContainer = container;
  const st = getState();
  if (!dashState.departmentId) {
    dashState.departmentId = st.activeDepartmentId || st.user?.departmentId || '';
  }
  await loadAndRenderDashboard();
}

async function loadAndRenderDashboard() {
  if (!activeContainer) return;
  const st = getState();
  const deptId = st.user?.role === 'admin'
    ? (dashState.departmentId || st.activeDepartmentId || st.user.departmentId)
    : st.user?.departmentId;

  let painted = false;
  const skTimer = setTimeout(() => {
    if (!painted && activeContainer) {
      activeContainer.innerHTML = `
        <div class="stack" data-archetype="dashboard" aria-busy="true">
          <div class="skeleton skeleton--title"></div>
          <div class="kpi-strip">${Array.from({ length: 4 }, () => `<div class="kpi-cell"><div class="skeleton skeleton--line"></div><div class="skeleton skeleton--title"></div></div>`).join('')}</div>
          <div class="skeleton skeleton--cell" style="height:14rem;"></div>
        </div>
      `;
    }
  }, 80);

  try {
    const ceYear = dashState.beYear - 543;
    const swrKey = `dash_${deptId}_${dashState.mode}_${ceYear}`;
    const res = await apiCall('dashboard.getStats', {
      mode: dashState.mode,
      year: ceYear,
      departmentId: deptId,
    }, { swrKey });
    clearTimeout(skTimer);
    painted = true;
    dashState.data = res;
    dashState.departmentId = res.department?.departmentId || res.departmentId || deptId;
    renderDashboardDom();
  } catch (err) {
    clearTimeout(skTimer);
    painted = true;
    activeContainer.innerHTML = renderStateBoxHtml({
      tone: 'error',
      icon: 'alert',
      title: 'โหลดสถิติไม่สำเร็จ',
      description: err.message || 'ไม่สามารถดึงรายงานสถิติได้ในขณะนี้',
      actionId: 'dash-retry-btn',
      actionLabel: 'ลองใหม่',
    });
    activeContainer.querySelector('#dash-retry-btn')?.addEventListener('click', loadAndRenderDashboard);
  }
}

function renderDashboardDom() {
  if (!activeContainer || !dashState.data) return;
  const st = getState();
  const d = dashState.data;
  const totals = d.totals || {};
  const totalLeaveDays = Number(totals.leaveDaysConfirmed ?? totals.leaveDays ?? 0);
  const totalDutyDays = Number(totals.dutyDaysConfirmed ?? totals.dutyDays ?? 0);
  const totalShiftConf = Number(totals.shiftCountConfirmed ?? totals.shiftConfirmed ?? 0);
  const totalLeaveStandby = Number(totals.leaveDaysStandby ?? totals.leaveStandby ?? 0);
  const totalShiftStandby = Number(totals.shiftCountStandby ?? totals.shiftStandby ?? 0);
  const byMonth = d.byMonth || [];
  const byUser = d.byUser || [];
  const allCats = [...(d.allCategories || st.allCategories || []), ...(d.categories || st.categories || [])];
  const catById = Object.fromEntries(allCats.map((c) => [c.categoryId, c]));
  const deptName = d.department?.name || (st.departments || []).find((x) => x.departmentId === dashState.departmentId)?.name || '';
  const range = getYearRange(dashState.mode, dashState.beYear);
  const yearChoices = [MIN_CALENDAR_BE_YEAR, MIN_CALENDAR_BE_YEAR + 1, MIN_CALENDAR_BE_YEAR + 2];

  const roleScopeNote = st.user?.role === 'admin'
    ? 'สิทธิ์ Admin: ดูและส่งออกได้ทุกกลุ่มงาน'
    : st.user?.role === 'head'
      ? `สิทธิ์หัวหน้ากลุ่มงาน: สรุปข้อมูลสมาชิกใน${deptName || 'กลุ่มงานตนเอง'}`
      : 'สิทธิ์เจ้าหน้าที่ทั่วไป: แสดงเฉพาะสถิติส่วนตัวของคุณ';

  activeContainer.innerHTML = `
    <div class="stack stack--lg" data-archetype="dashboard">
      <!-- Print Header -->
      <div class="print-only-header">
        <div>
          <strong>${escapeHtml(st.orgName)} — รายงานสรุปเวรและวันลา (${escapeHtml(deptName)})</strong>
          <div>${escapeHtml(range.label)}</div>
        </div>
        <div>พิมพ์เมื่อ ${escapeHtml(formatThaiDateTime(new Date().toISOString()))}</div>
      </div>

      <!-- Controls Header -->
      <header class="row row--between row--wrap">
        <div>
          <h2>สรุปสถิติเวรและวันลา</h2>
          <p class="text-muted" style="font-size:var(--text-xs);margin-top:0.15rem;">
            ${escapeHtml(range.label)} · ${escapeHtml(roleScopeNote)}
          </p>
        </div>

        <div class="row row--wrap no-print">
          <div class="pill-group" role="group" aria-label="โหมดปี">
            <button type="button" class="pill ${dashState.mode === 'fiscal' ? 'is-active' : ''}" data-dash-mode="fiscal">
              ปีงบประมาณ (ต.ค.–ก.ย.)
            </button>
            <button type="button" class="pill ${dashState.mode === 'calendar' ? 'is-active' : ''}" data-dash-mode="calendar">
              ปีปฏิทิน (ม.ค.–ธ.ค.)
            </button>
          </div>

          <select id="dash-year-select" class="select num-tabular" style="width:auto;" aria-label="เลือกปี พ.ศ.">
            ${yearChoices.map((y) => `<option value="${y}" ${y === dashState.beYear ? 'selected' : ''}>พ.ศ. ${y}</option>`).join('')}
          </select>

          ${st.user?.role === 'admin' && (st.departments || []).length > 1 ? `
            <select id="dash-dept-select" class="select" style="width:auto;" aria-label="เลือกกลุ่มงาน">
              ${st.departments.map((dep) => `
                <option value="${escapeHtml(dep.departmentId)}" ${dep.departmentId === dashState.departmentId ? 'selected' : ''}>
                  ${escapeHtml(dep.name)}
                </option>
              `).join('')}
            </select>
          ` : ''}
        </div>
      </header>

      <!-- Hairline KPI Strip (Anti Card-Soup) -->
      <section class="kpi-strip" aria-label="ตัวเลขสรุปรวม">
        <div class="kpi-cell kpi-cell--leave">
          <span class="kpi-cell__label row" style="gap:0.35rem;">${getIcon('heart', 'wela-ico wela-ico--sm')} วันลาสุทธิ (คิวหลัก)</span>
          <span class="kpi-cell__value" style="color:var(--leave-ink);">${formatHalfDayNumber(totalLeaveDays)} <span style="font-size:0.95rem;font-weight:500;">วัน</span></span>
          <span class="kpi-cell__sub">รวมลาครึ่งวัน 0.5 · ไม่รวมไปราชการ</span>
        </div>
        <div class="kpi-cell kpi-cell--duty">
          <span class="kpi-cell__label row" style="gap:0.35rem;">${getIcon('briefcase', 'wela-ico wela-ico--sm')} ไปราชการ / ประชุม / อบรม</span>
          <span class="kpi-cell__value" style="color:var(--duty-ink);">${formatHalfDayNumber(totalDutyDays)} <span style="font-size:0.95rem;font-weight:500;">วัน</span></span>
          <span class="kpi-cell__sub">แยกต่างหากจากโควต้าวันลา</span>
        </div>
        <div class="kpi-cell kpi-cell--shift">
          <span class="kpi-cell__label row" style="gap:0.35rem;">${getIcon('clock', 'wela-ico wela-ico--sm')} จำนวนเวรปฏิบัติงาน</span>
          <span class="kpi-cell__value" style="color:var(--shift-ink);">${totalShiftConf} <span style="font-size:0.95rem;font-weight:500;">เวร</span></span>
          <span class="kpi-cell__sub">นับเฉพาะคิวหลักที่ยืนยันแล้ว</span>
        </div>
        <div class="kpi-cell kpi-cell--standby">
          <span class="kpi-cell__label row" style="gap:0.35rem;">${getIcon('layers', 'wela-ico wela-ico--sm')} คิวสำรอง (Standby)</span>
          <span class="kpi-cell__value" style="color:var(--standby-ink);">${formatHalfDayNumber(totalLeaveStandby + totalShiftStandby)} <span style="font-size:0.95rem;font-weight:500;">รายการ</span></span>
          <span class="kpi-cell__sub">ลา ${formatHalfDayNumber(totalLeaveStandby)} ว. · เวร ${totalShiftStandby}</span>
        </div>
      </section>

      <!-- Handcrafted Inline SVG Charts (Asymmetric 1.35fr / 1fr) -->
      <section class="dash-charts-grid">
        <div class="surface-panel stack">
          <div class="row row--between row--wrap">
            <h3>แนวโน้มรายเดือน (${escapeHtml(dashState.mode === 'fiscal' ? 'ต.ค.–ก.ย.' : 'ม.ค.–ธ.ค.')})</h3>
            <div class="row" style="font-size:var(--text-xs);">
              <span class="badge badge--leave">ลา (วัน)</span>
              <span class="badge badge--duty">ไปราชการ (วัน)</span>
              <span class="badge badge--shift">เวร (ครั้ง)</span>
            </div>
          </div>
          <div class="chart-svg-wrap">
            ${renderMonthlySvgChart(byMonth)}
          </div>
        </div>

        <div class="surface-panel stack">
          <h3>เปรียบเทียบรายบุคคล (วันลา vs เวร)</h3>
          <div class="stack stack--sm">
            ${renderUserBreakdownBars(byUser)}
          </div>
        </div>
      </section>

      <!-- Export Actions + Per-Person Breakdown Table / Mobile Cards -->
      <section class="stack">
        <div class="row row--between row--wrap">
          <h3>ตารางสรุปรายบุคคล (${byUser.length} คน)</h3>
          <div class="row row--wrap no-print">
            <button type="button" id="dash-export-csv" class="btn btn--secondary btn--sm">
              ${getIcon('download', 'wela-ico wela-ico--sm')} ส่งออก CSV
            </button>
            <button type="button" id="dash-export-xls" class="btn btn--secondary btn--sm">
              ${getIcon('download', 'wela-ico wela-ico--sm')} ส่งออก Excel (.xls)
            </button>
            <button type="button" id="dash-print-btn" class="btn btn--soft btn--sm">
              ${getIcon('printer', 'wela-ico wela-ico--sm')} พิมพ์รายงาน A4
            </button>
          </div>
        </div>

        ${!byUser.length ? renderStateBoxHtml({
          icon: 'chart',
          title: 'ยังไม่มีข้อมูลสถิติในช่วงเวลานี้',
          description: 'เมื่อมีการลงเวร จองวันลา หรือไปราชการในช่วงปีที่เลือก ข้อมูลสรุปจะปรากฏที่นี่อัตโนมัติ',
        }) : `
          <!-- Desktop Fixed-Layout Sticky Table (Widths sum cleanly to 100%) -->
          <div class="desktop-table-wrap table-scroll-frame">
            <table class="wela-table">
              <colgroup>
                <col style="width:24%;">
                <col style="width:14%;">
                <col style="width:26%;">
                <col style="width:12%;">
                <col style="width:12%;">
                <col style="width:12%;">
              </colgroup>
              <thead>
                <tr>
                  <th>ชื่อเจ้าหน้าที่</th>
                  <th class="col-num">วันลาสุทธิ</th>
                  <th>แยกตามประเภทการลา</th>
                  <th class="col-num">ไปราชการ</th>
                  <th class="col-num">เวร (คิวหลัก)</th>
                  <th class="col-num">เวรสำรอง</th>
                </tr>
              </thead>
              <tbody>
                ${byUser.map((u) => {
                  const uLeave = Number(u.leaveDaysConfirmed ?? u.leaveDays ?? 0);
                  const uDuty = Number(u.dutyDaysConfirmed ?? u.dutyDays ?? 0);
                  const uShiftConf = Number(u.shiftCountConfirmed ?? u.shiftConfirmed ?? 0);
                  const uShiftStb = Number(u.shiftCountStandby ?? u.shiftStandby ?? 0);
                  const leaveTags = Object.entries(u.leaveByCategory || {})
                    .filter(([, val]) => Number(val) > 0)
                    .map(([cid, val]) => `<span class="badge badge--leave">${escapeHtml(catById[cid]?.shortLabel || catById[cid]?.name || cid)} ${formatHalfDayNumber(val)}</span>`)
                    .join(' ');
                  return `
                    <tr>
                      <td>
                        <div style="font-weight:600;">${escapeHtml(u.nickname)} <span class="text-muted" style="font-weight:400;">(${escapeHtml(u.fullName)})</span></div>
                        <div class="text-subtle" style="font-size:var(--text-xs);">${escapeHtml(u.position || '')}</div>
                      </td>
                      <td class="col-num"><strong style="color:var(--leave-ink);">${formatHalfDayNumber(uLeave)}</strong> วัน</td>
                      <td><div class="row row--wrap" style="gap:0.25rem;">${leaveTags || '<span class="text-subtle">-</span>'}</div></td>
                      <td class="col-num"><strong style="color:var(--duty-ink);">${formatHalfDayNumber(uDuty)}</strong> วัน</td>
                      <td class="col-num"><strong style="color:var(--shift-ink);">${uShiftConf}</strong> เวร</td>
                      <td class="col-num">${uShiftStb > 0 ? `<span class="badge badge--standby">${uShiftStb}</span>` : '<span class="text-subtle">0</span>'}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <!-- Mobile Stacked Cards (< 768px) -->
          <div class="mobile-cards-list">
            ${byUser.map((u) => {
              const uLeave = Number(u.leaveDaysConfirmed ?? u.leaveDays ?? 0);
              const uDuty = Number(u.dutyDaysConfirmed ?? u.dutyDays ?? 0);
              const uShiftConf = Number(u.shiftCountConfirmed ?? u.shiftConfirmed ?? 0);
              const uShiftStb = Number(u.shiftCountStandby ?? u.shiftStandby ?? 0);
              return `
                <div class="surface-panel stack stack--sm">
                  <div class="row row--between">
                    <strong>${escapeHtml(u.nickname)} · ${escapeHtml(u.fullName)}</strong>
                  </div>
                  <div class="text-subtle" style="font-size:var(--text-xs);">${escapeHtml(u.position || '')}</div>
                  <div class="row row--wrap" style="gap:0.4rem;padding-top:0.25rem;">
                    <span class="badge badge--leave num-tabular">ลา ${formatHalfDayNumber(uLeave)} วัน</span>
                    <span class="badge badge--duty num-tabular">ไปราชการ ${formatHalfDayNumber(uDuty)} วัน</span>
                    <span class="badge badge--shift num-tabular">เวร ${uShiftConf} ครั้ง</span>
                    ${uShiftStb > 0 ? `<span class="badge badge--standby num-tabular">สำรอง ${uShiftStb}</span>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </section>
    </div>
  `;

  bindDashboardEvents(byUser, catById, deptName);
}

function renderMonthlySvgChart(byMonth) {
  if (!byMonth.length) return `<p class="text-muted" style="font-size:var(--text-sm);">ยังไม่มีข้อมูลรายเดือน</p>`;
  const getML = (m) => Number(m.leaveDaysConfirmed ?? m.leaveDays ?? 0);
  const getMD = (m) => Number(m.dutyDaysConfirmed ?? m.dutyDays ?? 0);
  const getMS = (m) => Number(m.shiftCountConfirmed ?? m.shiftCount ?? 0);

  const maxVal = Math.max(4, ...byMonth.flatMap((m) => [getML(m), getMD(m), getMS(m)]));
  const W = 620;
  const H = 205;
  const padL = 28;
  const padB = 28;
  const padT = 14;
  const plotH = H - padT - padB;
  const groupW = (W - padL - 10) / byMonth.length;

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const y = padT + plotH * (1 - t);
    const val = Math.round(maxVal * t * 10) / 10;
    return `
      <line x1="${padL}" y1="${y}" x2="${W - 6}" y2="${y}" stroke="var(--border-subtle)" stroke-dasharray="${t === 0 ? '' : '3 3'}"/>
      <text x="${padL - 5}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--ink-3)">${val}</text>
    `;
  }).join('');

  const bars = byMonth.map((m, i) => {
    const x0 = padL + i * groupW + 6;
    const bw = Math.max(5, Math.min(11, (groupW - 14) / 3));
    const lv = getML(m);
    const dv = getMD(m);
    const sv = getMS(m);
    const hLeave = (lv / maxVal) * plotH;
    const hDuty = (dv / maxVal) * plotH;
    const hShift = (sv / maxVal) * plotH;
    const mNum = m.month || Number(String(m.monthKey || '').split('-')[1] || 1);
    const label = THAI_MONTHS_SHORT[mNum - 1] || m.monthKey;

    return `
      <g>
        <rect x="${x0}" y="${padT + plotH - hLeave}" width="${bw}" height="${Math.max(0, hLeave)}" rx="3" fill="url(#wela-chart-leave)">
          <title>${label}: ลา ${formatHalfDayNumber(lv)} วัน</title>
        </rect>
        <rect x="${x0 + bw + 2}" y="${padT + plotH - hDuty}" width="${bw}" height="${Math.max(0, hDuty)}" rx="3" fill="url(#wela-chart-duty)">
          <title>${label}: ไปราชการ ${formatHalfDayNumber(dv)} วัน</title>
        </rect>
        <rect x="${x0 + (bw + 2) * 2}" y="${padT + plotH - hShift}" width="${bw}" height="${Math.max(0, hShift)}" rx="3" fill="url(#wela-chart-shift)">
          <title>${label}: เวร ${sv} ครั้ง</title>
        </rect>
        <text x="${x0 + bw * 1.5 + 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--ink-2)">${label}</text>
      </g>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:440px;height:auto;" role="img" aria-label="กราฟแท่งเปรียบเทียบวันลา ไปราชการ และเวรรายเดือน">
      <defs>
        <linearGradient id="wela-chart-leave" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--leave)" stop-opacity="0.98"/>
          <stop offset="100%" stop-color="var(--accent-2, var(--leave))" stop-opacity="0.72"/>
        </linearGradient>
        <linearGradient id="wela-chart-duty" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--duty)" stop-opacity="0.98"/>
          <stop offset="100%" stop-color="var(--accent-4, var(--duty))" stop-opacity="0.72"/>
        </linearGradient>
        <linearGradient id="wela-chart-shift" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--shift)" stop-opacity="0.98"/>
          <stop offset="100%" stop-color="var(--brand, var(--shift))" stop-opacity="0.75"/>
        </linearGradient>
      </defs>
      ${gridLines}
      ${bars}
    </svg>
  `;
}

function renderUserBreakdownBars(byUser) {
  if (!byUser.length) return `<p class="text-muted" style="font-size:var(--text-sm);">ยังไม่มีข้อมูลสมาชิก</p>`;
  const getUL = (u) => Number(u.leaveDaysConfirmed ?? u.leaveDays ?? 0);
  const getUD = (u) => Number(u.dutyDaysConfirmed ?? u.dutyDays ?? 0);
  const getUS = (u) => Number(u.shiftCountConfirmed ?? u.shiftConfirmed ?? 0);
  const top = byUser
    .slice()
    .sort((a, b) => (getUL(b) + getUS(b)) - (getUL(a) + getUS(a)))
    .slice(0, 7);
  const maxScore = Math.max(1, ...top.map((u) => Math.max(getUL(u), getUS(u), getUD(u))));

  return top.map((u) => {
    const lv = getUL(u);
    const sv = getUS(u);
    const pLeave = Math.min(100, (lv / maxScore) * 100);
    const pShift = Math.min(100, (sv / maxScore) * 100);
    return `
      <div class="stack stack--sm" style="gap:0.25rem;">
        <div class="row row--between" style="font-size:var(--text-xs);">
          <strong>${escapeHtml(u.nickname)}</strong>
          <span class="num-tabular text-muted">ลา ${formatHalfDayNumber(lv)} ว. · เวร ${sv}</span>
        </div>
        <div style="display:grid;gap:4px;">
          <div style="height:7px;border-radius:99px;background:var(--surface-sunken);overflow:hidden;">
            <div style="height:100%;width:${pLeave}%;background:linear-gradient(90deg, var(--leave), var(--accent-2, var(--leave)));border-radius:99px;"></div>
          </div>
          <div style="height:7px;border-radius:99px;background:var(--surface-sunken);overflow:hidden;">
            <div style="height:100%;width:${pShift}%;background:linear-gradient(90deg, var(--shift), var(--brand, var(--shift)));border-radius:99px;"></div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function bindDashboardEvents(byUser, catById, deptName) {
  if (!activeContainer) return;

  activeContainer.querySelectorAll('[data-dash-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dashState.mode = btn.dataset.dashMode;
      loadAndRenderDashboard();
    });
  });

  activeContainer.querySelector('#dash-year-select')?.addEventListener('change', (e) => {
    dashState.beYear = Number(e.target.value);
    loadAndRenderDashboard();
  });

  activeContainer.querySelector('#dash-dept-select')?.addEventListener('change', (e) => {
    dashState.departmentId = e.target.value;
    loadAndRenderDashboard();
  });

  const buildExportTable = () => {
    const headers = ['ชื่อเล่น', 'ชื่อ-สกุล', 'ตำแหน่ง', 'วันลาสุทธิ (วัน)', 'รายละเอียดวันลา', 'ไปราชการ/อบรม (วัน)', 'จำนวนเวรคิวหลัก (ครั้ง)', 'จำนวนเวรสำรอง (ครั้ง)'];
    const rows = byUser.map((u) => {
      const detail = Object.entries(u.leaveByCategory || {})
        .filter(([, val]) => Number(val) > 0)
        .map(([cid, val]) => `${catById[cid]?.name || cid}: ${formatHalfDayNumber(val)}`)
        .join('; ');
      return [
        u.nickname,
        u.fullName,
        u.position || '',
        Number(u.leaveDaysConfirmed ?? u.leaveDays ?? 0),
        detail || '-',
        Number(u.dutyDaysConfirmed ?? u.dutyDays ?? 0),
        Number(u.shiftCountConfirmed ?? u.shiftConfirmed ?? 0),
        Number(u.shiftCountStandby ?? u.shiftStandby ?? 0),
      ];
    });
    return { headers, rows };
  };

  activeContainer.querySelector('#dash-export-csv')?.addEventListener('click', () => {
    const { headers, rows } = buildExportTable();
    const fname = `wela-stats-${dashState.mode}-${dashState.beYear}`;
    downloadCsvFile(fname, headers, rows);
    showToast('ส่งออกไฟล์ CSV เรียบร้อยแล้ว (รองรับภาษาไทย + ป้องกัน Formula Injection)', { tone: 'ok' });
  });

  activeContainer.querySelector('#dash-export-xls')?.addEventListener('click', () => {
    const { headers, rows } = buildExportTable();
    const fname = `wela-stats-${dashState.mode}-${dashState.beYear}`;
    downloadExcelFile(fname, `Wela_${dashState.beYear}`, headers, rows);
    showToast('ส่งออกไฟล์ Excel (.xls) เรียบร้อยแล้ว', { tone: 'ok' });
  });

  activeContainer.querySelector('#dash-print-btn')?.addEventListener('click', () => {
    window.print();
  });
}
