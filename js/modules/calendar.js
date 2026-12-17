/**
 * Wela v1.1.0 — Main Shared Thai Calendar View (พ.ศ. 2570+, Sunday-First)
 *
 * - Desktop 7-column crisp solid `--surface-1` grid:
 *   Header (date + Public Holiday / Festive badge + Remaining X/Y คน)
 *   Zone A (top): Leave & Official Duty ordered by Queue (#1, #2, สำรอง #1) + 20px avatar + nickname + half-day badge
 *   Zone B (bottom): Shifts separated by hairline + soft tint
 * - Mobile (< 768px): Compact Month + Pinned Day Agenda Panel OR Monthly Agenda List toggle
 * - Quick Filter pills (ทั้งหมด / เวร / ลา / ไปราชการ / ของฉัน / คิวสำรอง) + 0ms live search
 * - Department Switcher (Admin only) + Quota Setup Gate warning & booking lock
 * - 1-click Copy for LINE (daily / weekly) + A4 Landscape Print trigger
 */
import { MIN_CALENDAR_YEAR } from '../config.js';
import { apiCall, swrFetch } from '../api.js';
import {
  getState,
  setState,
  getAvatarDataUrl,
  findStaleAvatarUserIds,
  saveAvatarsBatch,
  setMobileCalendarMode,
} from '../state.js';
import {
  THAI_WEEKDAYS_SHORT,
  escapeHtml,
  clampCalendarMonth,
  getDefaultCalendarMonth,
  formatThaiMonthYear,
  formatThaiDate,
  formatThaiDateTime,
  buildSundayFirstMonthGrid,
  getPeriodShort,
  getPeriodLabel,
  formatHalfDayNumber,
  renderAvatarHtml,
  formatLineSummary,
  copyTextToClipboard,
  addDaysIso,
} from '../utils.js';
import {
  openModal,
  showToast,
  renderCalendarSkeletonHtml,
  renderStateBoxHtml,
} from '../ui.js';
import { getIcon, PIXEL_CALENDAR_EMPTY_SVG } from '../icons.js';
import { openBookingModal, openBookingDetailModal } from './bookingModal.js';

let activeContainer = null;
let onNavigateAdminQuota = null;

export async function mountCalendarView(container, { onGoQuotaSettings } = {}) {
  activeContainer = container;
  onNavigateAdminQuota = onGoQuotaSettings || null;
  await loadAndRenderMonth({ forceRefresh: false });
}

export async function refreshCalendarMonth({ forceRefresh = true } = {}) {
  if (!activeContainer) return;
  await loadAndRenderMonth({ forceRefresh });
}

export function triggerQuickAddBooking(date = '') {
  const st = getState();
  const data = st.monthData;
  if (!data) return;
  openBookingModal({
    initialDate: date || st.selectedDate,
    members: data.members || [],
    categories: data.categories || st.categories || [],
    quotaConfigured: data.quotaConfigured !== false,
    onSaved: () => loadAndRenderMonth({ forceRefresh: true }),
  });
}

async function loadAndRenderMonth({ forceRefresh = false } = {}) {
  if (!activeContainer) return;
  const st = getState();
  const { year, month } = clampCalendarMonth(st.calendarYear, st.calendarMonth);
  const deptId = st.user?.role === 'admin'
    ? (st.activeDepartmentId || st.user.departmentId)
    : st.user?.departmentId;

  const swrKey = `cal_${deptId}_${year}_${String(month).padStart(2, '0')}`;
  let skeletonTimer = 0;
  let painted = false;

  const isSwitchingMonthOrDept =
    !st.monthData ||
    st.monthData.year !== year ||
    st.monthData.month !== month ||
    st.monthData.department?.departmentId !== deptId;

  // Immediate subtle loading feedback when switching departments or months
  const gridWrap = activeContainer.querySelector('.cal-grid-wrap');
  const loadingPill = activeContainer.querySelector('#cal-loading-pill');
  const deptSel = activeContainer.querySelector('#cal-dept-select');
  if (isSwitchingMonthOrDept || forceRefresh) {
    if (gridWrap) {
      gridWrap.style.opacity = '0.58';
      gridWrap.style.pointerEvents = 'none';
      gridWrap.setAttribute('aria-busy', 'true');
    }
    if (loadingPill) loadingPill.classList.remove('hidden');
    if (deptSel) deptSel.disabled = true;
  }

  if (isSwitchingMonthOrDept) {
    skeletonTimer = setTimeout(() => {
      if (!painted && activeContainer) {
        activeContainer.innerHTML = renderCalendarSkeletonHtml();
      }
    }, 80);
  }

  try {
    await swrFetch({
      swrKey,
      action: 'calendar.getMonth',
      payload: { year, month, departmentId: deptId, forceRefresh },
      forceRefresh,
      onCached: (cachedData) => {
        clearTimeout(skeletonTimer);
        painted = true;
        setState({
          monthData: cachedData,
          categories: cachedData.categories || st.categories,
          allCategories: cachedData.allCategories || st.allCategories || [],
        });
        renderCalendarDom();
      },
      onFresh: (freshData) => {
        clearTimeout(skeletonTimer);
        painted = true;
        setState({
          monthData: freshData,
          categories: freshData.categories || st.categories,
          allCategories: freshData.allCategories || st.allCategories || [],
          activeDepartmentId: freshData.department?.departmentId || deptId,
        });
        renderCalendarDom();
        syncStaleAvatars(freshData.members || []);
      },
    });
  } catch (err) {
    clearTimeout(skeletonTimer);
    if (gridWrap && gridWrap.isConnected) {
      gridWrap.style.opacity = '';
      gridWrap.style.pointerEvents = '';
      gridWrap.removeAttribute('aria-busy');
    }
    if (loadingPill && loadingPill.isConnected) loadingPill.classList.add('hidden');
    if (deptSel && deptSel.isConnected) deptSel.disabled = false;
    if (!painted && activeContainer) {
      activeContainer.innerHTML = renderStateBoxHtml({
        tone: 'error',
        icon: 'alert',
        title: 'โหลดปฏิทินไม่สำเร็จ',
        description: err.message || 'ไม่สามารถดึงข้อมูลปฏิทินได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
        actionId: 'cal-retry-btn',
        actionLabel: 'ลองใหม่',
      });
      activeContainer.querySelector('#cal-retry-btn')?.addEventListener('click', () => {
        loadAndRenderMonth({ forceRefresh: true });
      });
    } else {
      showToast(err.message || 'อัปเดตข้อมูลล่าสุดไม่สำเร็จ (แสดงข้อมูลแคชล่าสุด)', { tone: 'warn' });
    }
  }
}

async function syncStaleAvatars(members) {
  const staleIds = findStaleAvatarUserIds(members);
  if (!staleIds.length) return;
  try {
    const res = await apiCall('avatars.getBatch', { userIds: staleIds });
    if (res?.avatars && Object.keys(res.avatars).length) {
      saveAvatarsBatch(res.avatars);
      renderCalendarDom();
    }
  } catch {
    // Non-blocking background enhancement
  }
}

function renderCalendarDom() {
  if (!activeContainer) return;
  const st = getState();
  const data = st.monthData;
  if (!data) return;

  const { year, month } = clampCalendarMonth(st.calendarYear, st.calendarMonth);
  const atMinMonth = year <= MIN_CALENDAR_YEAR && month <= 1;
  const dept = data.department || {};
  const quotaOk = data.quotaConfigured !== false;
  const members = data.members || [];
  const membersById = Object.fromEntries(members.map((m) => [m.userId, m]));
  const categories = data.categories || st.categories || [];
  const allCatsMerged = [...(data.allCategories || st.allCategories || []), ...categories];
  const categoriesById = Object.fromEntries(allCatsMerged.map((c) => [c.categoryId, c]));
  const holidaysByDate = {};
  for (const h of data.holidays || []) {
    if (h.isActive !== false) holidaysByDate[h.date] = h;
  }

  // Client-side 0ms filtering
  const rawBookings = (data.bookings || []).filter((b) => b.queueStatus !== 'cancelled');
  const query = (st.searchQuery || '').trim().toLowerCase();
  const filteredBookings = rawBookings.filter((b) => {
    if (st.filterType === 'shift' && b.groupType !== 'shift') return false;
    if (st.filterType === 'leave' && b.groupType !== 'leave') return false;
    if (st.filterType === 'duty' && b.groupType !== 'duty') return false;
    if (st.filterType === 'mine' && b.userId !== st.user?.userId) return false;
    if (st.filterType === 'standby' && b.queueStatus !== 'standby') return false;
    if (query) {
      const m = membersById[b.userId];
      const cat = categoriesById[b.categoryId];
      const hay = `${m?.nickname || ''} ${m?.fullName || ''} ${cat?.name || ''} ${cat?.shortLabel || ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const bookingsByDate = {};
  for (const b of filteredBookings) {
    if (!bookingsByDate[b.date]) bookingsByDate[b.date] = [];
    bookingsByDate[b.date].push(b);
  }

  const allBookingsByDate = {};
  for (const b of rawBookings) {
    if (!allBookingsByDate[b.date]) allBookingsByDate[b.date] = [];
    allBookingsByDate[b.date].push(b);
  }

  const cells = buildSundayFirstMonthGrid(year, month);
  const selectedIso = cells.some((c) => c.date === st.selectedDate && c.inCurrentMonth)
    ? st.selectedDate
    : cells.find((c) => c.inCurrentMonth)?.date || `${year}-${String(month).padStart(2, '0')}-01`;
  if (selectedIso !== st.selectedDate) {
    st.selectedDate = selectedIso;
  }

  const todayIso = getDefaultCalendarMonth().date;
  const totalHeadcount = Number(data.totalHeadcount || 0);
  const dailySummary = data.dailySummary || {};

  const isFiltered = st.filterType !== 'all' || Boolean(query);
  const showFilteredEmpty = isFiltered && filteredBookings.length === 0 && rawBookings.length > 0;
  const showFirstTimeEmpty = !isFiltered && rawBookings.length === 0;

  const filterPills = [
    { key: 'all', label: 'ทั้งหมด' },
    { key: 'leave', label: 'ลา' },
    { key: 'shift', label: 'เวร' },
    { key: 'duty', label: 'ไปราชการ' },
    { key: 'mine', label: 'ของฉัน' },
    { key: 'standby', label: 'คิวสำรอง' },
  ];

  activeContainer.innerHTML = `
    <!-- A4 Print Header -->
    <div class="print-only-header">
      <div>
        <strong>${escapeHtml(st.orgName)} — ${escapeHtml(dept.name || '')}</strong>
        <div>ตารางเวรและวันลาประจำเดือน ${escapeHtml(formatThaiMonthYear(year, month))} (กำลังคน ${totalHeadcount} คน)</div>
      </div>
      <div>พิมพ์เมื่อ ${escapeHtml(formatThaiDateTime(new Date().toISOString()))}</div>
    </div>

    <!-- Quota Setup Gate Banner -->
    ${!quotaOk ? `
      <div class="banner banner--warn" role="alert">
        <div class="banner__body">
          ${getIcon('lock', 'wela-ico')}
          <div>
            <strong>กลุ่มงานนี้ยังไม่ได้ตั้งค่าโควต้าประจำวัน (Quota Gate)</strong>
            <div style="font-size:var(--text-xs);margin-top:0.15rem;">
              ระบบล็อกการลงเวรและการลางานชั่วคราวจนกว่าหัวหน้ากลุ่มงานหรือผู้ดูแลระบบจะกำหนดโควต้าให้ครบ (ยังลงรายการไปราชการได้ตามปกติ)
            </div>
          </div>
        </div>
        ${st.user?.role === 'admin' || st.user?.role === 'head' ? `
          <button type="button" id="cal-goto-quota" class="btn btn--primary btn--sm">
            ${getIcon('sliders', 'wela-ico wela-ico--sm')} ตั้งค่าโควต้า
          </button>
        ` : ''}
      </div>
    ` : ''}

    <!-- Calendar Top Toolbar -->
    <section class="cal-toolbar">
      <div class="cal-month-nav">
        <button type="button" id="cal-prev-btn" class="btn btn--secondary btn--icon" ${atMinMonth ? 'disabled' : ''} aria-label="เดือนก่อนหน้า">
          ${getIcon('chevronLeft', 'wela-ico')}
        </button>
        <h2 class="cal-month-title num-tabular">${escapeHtml(formatThaiMonthYear(year, month))}</h2>
        <button type="button" id="cal-next-btn" class="btn btn--secondary btn--icon" aria-label="เดือนถัดไป">
          ${getIcon('chevronRight', 'wela-ico')}
        </button>
        <button type="button" id="cal-today-btn" class="btn btn--ghost btn--sm">วันนี้</button>
        <span id="cal-loading-pill" class="badge badge--brand hidden" aria-live="polite">
          <span class="wela-spinner" style="width:0.75rem;height:0.75rem;border-width:1.6px;" aria-hidden="true"></span>
          กำลังโหลด...
        </span>
      </div>

      <div class="cal-toolbar__actions">
        ${st.user?.role === 'admin' && (st.departments || []).length > 1 ? `
          <select id="cal-dept-select" class="select" style="width:auto;min-height:2.3rem;" aria-label="เลือกกลุ่มงาน">
            ${st.departments.map((d) => `
              <option value="${escapeHtml(d.departmentId)}" ${d.departmentId === dept.departmentId ? 'selected' : ''}>
                ${escapeHtml(d.name)}
              </option>
            `).join('')}
          </select>
        ` : `
          <span class="badge badge--brand">${getIcon('building', 'wela-ico wela-ico--sm')} ${escapeHtml(dept.name || '')}</span>
        `}

        <button type="button" id="cal-copy-line" class="btn btn--secondary btn--sm">
          ${getIcon('clipboard', 'wela-ico wela-ico--sm')}
          <span>คัดลอกส่ง LINE</span>
        </button>
        <button type="button" id="cal-print-btn" class="btn btn--secondary btn--sm no-print">
          ${getIcon('printer', 'wela-ico wela-ico--sm')}
          <span>พิมพ์ A4</span>
        </button>
        <button type="button" id="cal-add-btn" class="btn btn--primary btn--sm" ${st.offline ? 'disabled' : ''}>
          ${getIcon('plus', 'wela-ico wela-ico--sm')}
          <span>เพิ่มเวร / ลา</span>
        </button>
      </div>
    </section>

    <!-- Quick Filter Bar + Live Search -->
    <section class="cal-filters" aria-label="ตัวกรองปฏิทิน">
      <div class="pill-group" role="group" aria-label="กรองตามประเภท">
        ${filterPills.map((p) => `
          <button type="button" class="pill ${st.filterType === p.key ? 'is-active' : ''}" data-filter-pill="${p.key}" aria-pressed="${st.filterType === p.key}">
            ${escapeHtml(p.label)}
          </button>
        `).join('')}
      </div>

      <div class="row row--wrap" style="flex:1;justify-content:flex-end;">
        <div class="cal-search-wrap">
          ${getIcon('search', 'wela-ico wela-ico--sm')}
          <input id="cal-search-input" type="search" class="input" placeholder="ค้นหาชื่อเล่น / ประเภท..." value="${escapeHtml(st.searchQuery || '')}" aria-label="ค้นหาชื่อเจ้าหน้าที่">
        </div>
        <div class="pill-group cal-mobile-toggle" style="display:none;">
          <button type="button" class="pill ${st.mobileCalendarMode === 'compact' ? 'is-active' : ''}" data-mobile-mode="compact" aria-label="มุมมองปฏิทิน">
            ${getIcon('grid', 'wela-ico wela-ico--sm')} ปฏิทิน
          </button>
          <button type="button" class="pill ${st.mobileCalendarMode === 'agenda' ? 'is-active' : ''}" data-mobile-mode="agenda" aria-label="มุมมองรายการ">
            ${getIcon('list', 'wela-ico wela-ico--sm')} รายการ
          </button>
        </div>
      </div>
    </section>

    <!-- First-Time Empty Month Notice -->
    ${showFirstTimeEmpty ? `
      <div class="banner banner--info cal-empty-banner" role="status">
        <div class="banner__body" style="align-items:center;">
          <span class="cal-empty-banner__art" aria-hidden="true" style="flex-shrink:0;display:inline-flex;">${PIXEL_CALENDAR_EMPTY_SVG}</span>
          <span>ยังไม่มีรายการเวรหรือวันลาในเดือน <strong>${escapeHtml(formatThaiMonthYear(year, month))}</strong> — แตะวันที่บนปฏิทินหรือกดปุ่ม <strong>เพิ่มเวร / ลา</strong> เพื่อบันทึกคนแรก</span>
        </div>
        <button type="button" id="cal-first-add-btn" class="btn btn--primary btn--sm" ${st.offline ? 'disabled' : ''}>
          ${getIcon('plus', 'wela-ico wela-ico--sm')} ลงรายการแรก
        </button>
      </div>
    ` : ''}

    <!-- Filtered Empty Alert -->
    ${showFilteredEmpty ? renderStateBoxHtml({
      icon: 'filter',
      title: 'ไม่พบรายการที่ตรงกับตัวกรอง',
      description: 'ลองเปลี่ยนตัวกรองประเภทหรือล้างคำค้นหา เพื่อดูรายการเวรและวันลาทั้งหมดในเดือนนี้',
      actionId: 'cal-clear-filters',
      actionLabel: 'ล้างตัวกรองทั้งหมด',
      actionVariant: 'btn--secondary',
    }) : ''}

    <!-- Desktop 7-Column Grid -->
    <section class="cal-desktop-view ${showFilteredEmpty ? 'hidden' : ''}" aria-label="ตารางปฏิทินรายเดือน">
      <div class="cal-grid-wrap">
        <div class="cal-weekdays">
          ${THAI_WEEKDAYS_SHORT.map((wd, idx) => `
            <div class="cal-weekday ${idx === 0 || idx === 6 ? 'cal-weekday--weekend' : ''}">${wd}</div>
          `).join('')}
        </div>
        <div class="cal-grid">
          ${cells.map((cell) => renderDesktopCell({
            cell,
            todayIso,
            bookings: bookingsByDate[cell.date] || [],
            holiday: holidaysByDate[cell.date],
            summary: dailySummary[cell.date],
            totalHeadcount,
            membersById,
            categoriesById,
            offline: st.offline,
          })).join('')}
        </div>
      </div>
    </section>

    <!-- Mobile Compact Month + Pinned Day Agenda OR Monthly Agenda List -->
    <section class="cal-mobile-view ${showFilteredEmpty ? 'hidden' : ''}" aria-label="ปฏิทินมุมมองมือถือ">
      <div class="row row--between">
        <span class="text-muted" style="font-size:var(--text-xs);">
          กำลังคนประจำหน่วย <strong class="num-tabular">${totalHeadcount}</strong> คน
        </span>
        <div class="pill-group">
          <button type="button" class="pill ${st.mobileCalendarMode === 'compact' ? 'is-active' : ''}" data-mobile-mode="compact">
            ${getIcon('grid', 'wela-ico wela-ico--sm')} ปฏิทิน
          </button>
          <button type="button" class="pill ${st.mobileCalendarMode === 'agenda' ? 'is-active' : ''}" data-mobile-mode="agenda">
            ${getIcon('list', 'wela-ico wela-ico--sm')} รายการเดือนนี้
          </button>
        </div>
      </div>

      ${st.mobileCalendarMode === 'compact'
        ? renderMobileCompactAndAgenda({
            cells,
            selectedIso,
            bookingsByDate,
            holidaysByDate,
            dailySummary,
            totalHeadcount,
            membersById,
            categoriesById,
            offline: st.offline,
          })
        : renderMobileAgendaList({
            cells,
            bookingsByDate,
            holidaysByDate,
            dailySummary,
            totalHeadcount,
            membersById,
            categoriesById,
          })
      }
    </section>
  `;

  bindCalendarEvents({
    year,
    month,
    dept,
    rawBookings,
    allBookingsByDate,
    holidaysByDate,
    membersById,
    categoriesById,
    totalHeadcount,
    selectedIso,
    quotaOk,
  });
}

function renderDesktopCell({
  cell,
  todayIso,
  bookings,
  holiday,
  summary,
  totalHeadcount,
  membersById,
  categoriesById,
  offline,
}) {
  const isPubHol = Boolean(holiday && holiday.isNonWorkingDay);
  const isObs = Boolean(holiday && !holiday.isNonWorkingDay);
  const classes = ['cal-cell'];
  if (!cell.inCurrentMonth) classes.push('cal-cell--outside');
  if (isPubHol) classes.push('cal-cell--holiday');
  else if (cell.isWeekend) classes.push('cal-cell--weekend');
  if (cell.date === todayIso) classes.push('cal-cell--today');

  const rem = summary ? (summary.remaining ?? summary.remainingHeadcount ?? totalHeadcount) : totalHeadcount;
  const isLow = totalHeadcount > 0 && rem <= Math.max(1, Math.floor(totalHeadcount * 0.6));

  // Zone A (Top): Leave & Duty ordered by queuePosition ASC (confirmed first, then standby)
  const leavesAndDuties = bookings
    .filter((b) => b.groupType === 'leave' || b.groupType === 'duty')
    .sort((a, b) => {
      const aStandby = a.queueStatus === 'standby' ? 1 : 0;
      const bStandby = b.queueStatus === 'standby' ? 1 : 0;
      if (aStandby !== bStandby) return aStandby - bStandby;
      return (a.queuePosition || 99) - (b.queuePosition || 99);
    });

  // Zone B (Bottom): Shifts
  const shifts = bookings
    .filter((b) => b.groupType === 'shift')
    .sort((a, b) => (categoriesById[a.categoryId]?.sortOrder || 0) - (categoriesById[b.categoryId]?.sortOrder || 0));

  return `
    <div class="${classes.join(' ')}" data-cell-date="${cell.date}">
      <div class="cal-cell__head">
        <button
          type="button"
          class="cal-cell__date-btn"
          data-quick-add-date="${cell.date}"
          title="${offline || !cell.inCurrentMonth ? formatThaiDate(cell.date) : `เพิ่มรายการวันที่ ${formatThaiDate(cell.date, { short: true })}`}"
          ${cell.isBeforeMin ? 'disabled' : ''}
        >${cell.day}</button>
        ${cell.inCurrentMonth && totalHeadcount > 0 ? `
          <span class="cal-cell__rem ${isLow ? 'cal-cell__rem--low' : ''}" title="กำลังคนปฏิบัติงานคงเหลือ">
            ${formatHalfDayNumber(rem)}/${totalHeadcount}
          </span>
        ` : ''}
      </div>

      ${holiday ? `
        <div class="cal-cell__holiday-tag ${isPubHol ? 'cal-cell__holiday-tag--public' : 'cal-cell__holiday-tag--observance'} thai-clamp-1" title="${escapeHtml(holiday.title)}">
          ${isObs ? 'เทศกาล: ' : ''}${escapeHtml(holiday.title)}
        </div>
      ` : ''}

      <!-- Zone A: Leave & Official Duty -->
      <div class="cal-zone-leave">
        ${leavesAndDuties.map((b) => renderEntryPill(b, membersById, categoriesById)).join('')}
      </div>

      <!-- Zone B: Shifts (separated by hairline + tint) -->
      ${shifts.length ? `
        <div class="cal-zone-shift">
          <span class="cal-zone-label">เวร</span>
          ${shifts.map((b) => renderEntryPill(b, membersById, categoriesById)).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderEntryPill(booking, membersById, categoriesById) {
  const m = membersById[booking.userId];
  const cat = categoriesById[booking.categoryId];
  const nick = m?.nickname || booking.userId;
  const catShort = cat?.shortLabel || cat?.name || '';
  const periodShort = getPeriodShort(booking.period);
  const avatarUrl = getAvatarDataUrl(booking.userId, m?.avatarVersion || 0);

  let pillClass = 'entry-pill--leave';
  let qLabel = '';
  if (booking.queueStatus === 'standby') {
    pillClass = 'entry-pill--standby';
    qLabel = `สำรอง#${booking.queuePosition || '?'}`;
  } else if (booking.groupType === 'duty') {
    pillClass = 'entry-pill--duty';
    qLabel = 'รชก.';
  } else if (booking.groupType === 'shift') {
    pillClass = 'entry-pill--shift';
    qLabel = '';
  } else {
    pillClass = 'entry-pill--leave';
    qLabel = `#${booking.queuePosition || 1}`;
  }

  return `
    <button
      type="button"
      class="entry-pill ${pillClass}"
      data-booking-id="${escapeHtml(booking.bookingId)}"
      title="${escapeHtml(`${nick} — ${cat?.name || ''} ${booking.period !== 'full' ? `(${getPeriodLabel(booking.period)})` : ''}`)}"
    >
      ${qLabel ? `<span class="entry-pill__q">${escapeHtml(qLabel)}</span>` : ''}
      ${renderAvatarHtml({ userId: booking.userId, nickname: nick, fullName: m?.fullName, dataUrl: avatarUrl, size: 'xs' })}
      <span class="entry-pill__name">${escapeHtml(nick)}</span>
      <span class="entry-pill__meta">${escapeHtml(catShort)}${periodShort ? `·${periodShort}` : ''}</span>
    </button>
  `;
}

function renderMobileCompactAndAgenda({
  cells,
  selectedIso,
  bookingsByDate,
  holidaysByDate,
  dailySummary,
  totalHeadcount,
  membersById,
  categoriesById,
  offline,
}) {
  const selectedBookings = bookingsByDate[selectedIso] || [];
  const selectedHoliday = holidaysByDate[selectedIso];
  const selectedSummary = dailySummary[selectedIso];
  const rem = selectedSummary ? (selectedSummary.remaining ?? selectedSummary.remainingHeadcount ?? totalHeadcount) : totalHeadcount;

  const leavesAndDuties = selectedBookings
    .filter((b) => b.groupType === 'leave' || b.groupType === 'duty')
    .sort((a, b) => (a.queueStatus === 'standby' ? 1 : 0) - (b.queueStatus === 'standby' ? 1 : 0) || (a.queuePosition || 99) - (b.queuePosition || 99));
  const shifts = selectedBookings.filter((b) => b.groupType === 'shift');

  return `
    <div>
      <div class="cal-weekdays" style="border-radius:var(--radius-md) var(--radius-md) 0 0;border:1px solid var(--border-subtle);border-bottom:none;">
        ${THAI_WEEKDAYS_SHORT.map((wd, idx) => `
          <div class="cal-weekday ${idx === 0 || idx === 6 ? 'cal-weekday--weekend' : ''}" style="padding:0.35rem 0;">${wd}</div>
        `).join('')}
      </div>
      <div class="compact-grid" style="border-radius:0 0 var(--radius-md) var(--radius-md);">
        ${cells.map((c) => {
          const list = bookingsByDate[c.date] || [];
          const hol = holidaysByDate[c.date];
          const sum = dailySummary[c.date];
          const hasLeave = list.some((b) => b.groupType === 'leave' && b.queueStatus === 'confirmed');
          const hasDuty = list.some((b) => b.groupType === 'duty');
          const hasShift = list.some((b) => b.groupType === 'shift');
          const hasStandby = list.some((b) => b.queueStatus === 'standby');

          const cls = ['compact-cell'];
          if (!c.inCurrentMonth) cls.push('compact-cell--outside');
          if (hol?.isNonWorkingDay) cls.push('compact-cell--holiday');
          else if (c.isWeekend) cls.push('compact-cell--weekend');
          if (c.date === selectedIso) cls.push('compact-cell--selected');

          return `
            <button type="button" class="${cls.join(' ')}" data-select-day="${c.date}" ${!c.inCurrentMonth ? 'disabled' : ''}>
              <span class="compact-cell__num">${c.day}</span>
              <span class="compact-dots">
                ${hasLeave ? '<span class="compact-dot compact-dot--leave"></span>' : ''}
                ${hasDuty ? '<span class="compact-dot compact-dot--duty"></span>' : ''}
                ${hasShift ? '<span class="compact-dot compact-dot--shift"></span>' : ''}
                ${hasStandby ? '<span class="compact-dot compact-dot--standby"></span>' : ''}
              </span>
              <span class="compact-cell__rem">${c.inCurrentMonth && sum ? formatHalfDayNumber(sum.remaining ?? sum.remainingHeadcount) : ''}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Pinned Day Agenda Panel -->
    <div class="day-agenda-panel">
      <div class="row row--between row--wrap">
        <div>
          <h3 style="font-size:1rem;">${escapeHtml(formatThaiDate(selectedIso, { includeWeekday: true }))}</h3>
          <div class="row row--wrap" style="margin-top:0.2rem;">
            <span class="badge badge--neutral num-tabular">คงเหลือ ${formatHalfDayNumber(rem)}/${totalHeadcount} คน</span>
            ${selectedHoliday ? `
              <span class="badge ${selectedHoliday.isNonWorkingDay ? 'badge--holiday' : 'badge--festive'}">
                ${escapeHtml(selectedHoliday.title)}
              </span>
            ` : ''}
          </div>
        </div>
        <button type="button" class="btn btn--primary btn--sm" data-quick-add-date="${selectedIso}" ${offline ? 'disabled' : ''}>
          ${getIcon('plus', 'wela-ico wela-ico--sm')} ลงรายการวันนี้
        </button>
      </div>

      ${!selectedBookings.length ? `
        <div class="text-muted" style="font-size:var(--text-sm);padding:0.75rem 0;text-align:center;">
          ยังไม่มีรายการเวรหรือวันลาในวันนี้
        </div>
      ` : `
        ${leavesAndDuties.length ? `
          <div class="stack stack--sm">
            <div class="field__label" style="font-size:var(--text-xs);color:var(--ink-2);">ลา / ไปราชการ (เรียงตามลำดับคิว)</div>
            ${leavesAndDuties.map((b) => renderMobileAgendaRow(b, membersById, categoriesById)).join('')}
          </div>
        ` : ''}
        ${shifts.length ? `
          <div class="hairline-section stack stack--sm">
            <div class="field__label" style="font-size:var(--text-xs);color:var(--ink-2);">เวรปฏิบัติงาน</div>
            ${shifts.map((b) => renderMobileAgendaRow(b, membersById, categoriesById)).join('')}
          </div>
        ` : ''}
      `}
    </div>
  `;
}

function renderMobileAgendaList({
  cells,
  bookingsByDate,
  holidaysByDate,
  dailySummary,
  totalHeadcount,
  membersById,
  categoriesById,
}) {
  const activeDays = cells.filter(
    (c) => c.inCurrentMonth && ((bookingsByDate[c.date] || []).length > 0 || holidaysByDate[c.date])
  );

  if (!activeDays.length) {
    return `
      <div class="stack">
        <div style="display:flex;justify-content:center;" aria-hidden="true">${PIXEL_CALENDAR_EMPTY_SVG}</div>
        ${renderStateBoxHtml({
          icon: 'calendar',
          title: 'ยังไม่มีรายการในเดือนนี้',
          description: 'กดปุ่ม "เพิ่มเวร / ลา" เพื่อเริ่มบันทึกตารางของทีมในเดือนนี้',
          actionId: 'cal-empty-add',
          actionLabel: 'เพิ่มรายการแรก',
        })}
      </div>
    `;
  }

  return `
    <div class="stack">
      ${activeDays.map((c) => {
        const list = bookingsByDate[c.date] || [];
        const hol = holidaysByDate[c.date];
        const sum = dailySummary[c.date];
        return `
          <div class="day-agenda-panel">
            <div class="row row--between row--wrap">
              <strong>${escapeHtml(formatThaiDate(c.date, { short: true, includeWeekday: true }))}</strong>
              <span class="badge badge--neutral num-tabular">คงเหลือ ${formatHalfDayNumber(sum ? (sum.remaining ?? sum.remainingHeadcount) : totalHeadcount)}/${totalHeadcount}</span>
            </div>
            ${hol ? `<span class="badge ${hol.isNonWorkingDay ? 'badge--holiday' : 'badge--festive'}" style="align-self:flex-start;">${escapeHtml(hol.title)}</span>` : ''}
            <div class="stack stack--sm">
              ${list.map((b) => renderMobileAgendaRow(b, membersById, categoriesById)).join('')}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderMobileAgendaRow(booking, membersById, categoriesById) {
  const m = membersById[booking.userId];
  const cat = categoriesById[booking.categoryId];
  const avatarUrl = getAvatarDataUrl(booking.userId, m?.avatarVersion || 0);
  const badgeClass = booking.queueStatus === 'standby'
    ? 'badge--standby'
    : booking.groupType === 'shift' ? 'badge--shift' : booking.groupType === 'duty' ? 'badge--duty' : 'badge--leave';
  const badgeText = booking.queueStatus === 'standby'
    ? `สำรอง #${booking.queuePosition || '?'}`
    : booking.groupType === 'shift' ? (cat?.timeRange || 'เวร') : booking.groupType === 'duty' ? 'ไปราชการ' : `คิว #${booking.queuePosition || 1}`;

  return `
    <button type="button" class="agenda-entry-card" data-booking-id="${escapeHtml(booking.bookingId)}">
      <div class="row flex-safe">
        ${renderAvatarHtml({ userId: booking.userId, nickname: m?.nickname, fullName: m?.fullName, dataUrl: avatarUrl, size: 'sm' })}
        <div class="flex-safe">
          <div style="font-weight:600;font-size:var(--text-sm);">${escapeHtml(m?.nickname || booking.userId)} <span class="text-muted" style="font-weight:400;">· ${escapeHtml(cat?.name || '')}</span></div>
          <div class="text-subtle" style="font-size:var(--text-xs);">
            ${escapeHtml(getPeriodLabel(booking.period))}${booking.note ? ` · ${escapeHtml(booking.note)}` : ''}
          </div>
        </div>
      </div>
      <span class="badge ${badgeClass}">${escapeHtml(badgeText)}</span>
    </button>
  `;
}

function bindCalendarEvents({
  year,
  month,
  dept,
  rawBookings,
  allBookingsByDate,
  holidaysByDate,
  membersById,
  categoriesById,
  totalHeadcount,
  selectedIso,
  quotaOk,
}) {
  if (!activeContainer) return;

  activeContainer.querySelector('#cal-prev-btn')?.addEventListener('click', () => {
    const prev = clampCalendarMonth(year, month - 1);
    setState({ calendarYear: prev.year, calendarMonth: prev.month });
    loadAndRenderMonth({ forceRefresh: false });
  });

  activeContainer.querySelector('#cal-next-btn')?.addEventListener('click', () => {
    const next = clampCalendarMonth(year, month + 1);
    setState({ calendarYear: next.year, calendarMonth: next.month });
    loadAndRenderMonth({ forceRefresh: false });
  });

  activeContainer.querySelector('#cal-today-btn')?.addEventListener('click', () => {
    const def = getDefaultCalendarMonth();
    setState({ calendarYear: def.year, calendarMonth: def.month, selectedDate: def.date });
    loadAndRenderMonth({ forceRefresh: false });
  });

  activeContainer.querySelector('#cal-dept-select')?.addEventListener('change', (e) => {
    setState({ activeDepartmentId: e.target.value });
    loadAndRenderMonth({ forceRefresh: false });
  });

  activeContainer.querySelector('#cal-goto-quota')?.addEventListener('click', () => {
    onNavigateAdminQuota?.();
  });

  activeContainer.querySelector('#cal-add-btn')?.addEventListener('click', () => {
    triggerQuickAddBooking(selectedIso);
  });

  activeContainer.querySelector('#cal-empty-add')?.addEventListener('click', () => {
    triggerQuickAddBooking(selectedIso);
  });

  activeContainer.querySelector('#cal-first-add-btn')?.addEventListener('click', () => {
    triggerQuickAddBooking(selectedIso);
  });

  activeContainer.querySelector('#cal-print-btn')?.addEventListener('click', () => {
    window.print();
  });

  // 1-Click Copy for LINE (Daily or 7-Day Weekly Summary)
  activeContainer.querySelector('#cal-copy-line')?.addEventListener('click', () => {
    const st = getState();
    const dailyText = formatLineSummary({
      orgName: st.orgName,
      departmentName: dept.name,
      dates: [selectedIso],
      bookingsByDate: allBookingsByDate,
      holidaysByDate,
      categoriesById,
      membersById,
      headcount: totalHeadcount,
    });
    const weekDates = Array.from({ length: 7 }, (_, i) => addDaysIso(selectedIso, i));
    const weeklyText = formatLineSummary({
      orgName: st.orgName,
      departmentName: dept.name,
      dates: weekDates,
      bookingsByDate: allBookingsByDate,
      holidaysByDate,
      categoriesById,
      membersById,
      headcount: totalHeadcount,
    });

    openModal({
      title: 'คัดลอกสรุปเวร–ลาส่งกลุ่ม LINE',
      icon: 'clipboard',
      bodyHtml: `
        <div class="stack">
          <div class="pill-group">
            <button type="button" class="pill is-active" data-line-scope="daily">สรุปรายวัน (${escapeHtml(formatThaiDate(selectedIso, { short: true }))})</button>
            <button type="button" class="pill" data-line-scope="weekly">สรุปรายสัปดาห์ (7 วัน)</button>
          </div>
          <textarea id="line-summary-text" class="textarea" rows="11" readonly>${escapeHtml(dailyText)}</textarea>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn--secondary" data-modal-close>ปิด</button>
        <button type="button" id="btn-do-copy-line" class="btn btn--primary">
          ${getIcon('copy', 'wela-ico wela-ico--sm')} คัดลอกข้อความ
        </button>
      `,
      onMount: (dlg, close) => {
        const ta = dlg.querySelector('#line-summary-text');
        dlg.querySelectorAll('[data-line-scope]').forEach((b) => {
          b.addEventListener('click', () => {
            dlg.querySelectorAll('[data-line-scope]').forEach((x) => x.classList.toggle('is-active', x === b));
            ta.value = b.dataset.lineScope === 'weekly' ? weeklyText : dailyText;
          });
        });
        dlg.querySelector('#btn-do-copy-line')?.addEventListener('click', async () => {
          await copyTextToClipboard(ta.value);
          showToast('คัดลอกสรุปส่ง LINE เรียบร้อยแล้ว วางลงแชทได้เลย', { tone: 'ok' });
          close();
        });
      },
    });
  });

  // Quick Filter pills
  activeContainer.querySelectorAll('[data-filter-pill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setState({ filterType: btn.dataset.filterPill });
      renderCalendarDom();
    });
  });

  // Live search (0ms client-side)
  const searchInput = activeContainer.querySelector('#cal-search-input');
  searchInput?.addEventListener('input', (e) => {
    const pos = e.target.selectionStart;
    setState({ searchQuery: e.target.value });
    renderCalendarDom();
    const nextInput = activeContainer.querySelector('#cal-search-input');
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(pos, pos);
    }
  });

  activeContainer.querySelector('#cal-clear-filters')?.addEventListener('click', () => {
    setState({ filterType: 'all', searchQuery: '' });
    renderCalendarDom();
  });

  // Mobile mode switcher
  activeContainer.querySelectorAll('[data-mobile-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setMobileCalendarMode(btn.dataset.mobileMode);
      renderCalendarDom();
    });
  });

  // Select day on Mobile compact grid
  activeContainer.querySelectorAll('[data-select-day]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setState({ selectedDate: btn.dataset.selectDay });
      renderCalendarDom();
    });
  });

  // Quick-add on date number click
  activeContainer.querySelectorAll('[data-quick-add-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dt = btn.dataset.quickAddDate;
      setState({ selectedDate: dt });
      if (!getState().offline) triggerQuickAddBooking(dt);
    });
  });

  // Click any booking pill/card -> Colleague Detail Modal
  activeContainer.querySelectorAll('[data-booking-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const booking = rawBookings.find((b) => b.bookingId === btn.dataset.bookingId);
      if (!booking) return;
      openBookingDetailModal({
        booking,
        member: membersById[booking.userId],
        category: categoriesById[booking.categoryId],
        allBookings: rawBookings,
        onEdit: (bk) => {
          const data = getState().monthData;
          openBookingModal({
            editBooking: bk,
            members: data?.members || [],
            categories: data?.categories || [],
            quotaConfigured: quotaOk,
            onSaved: () => loadAndRenderMonth({ forceRefresh: true }),
          });
        },
        onCancelled: () => loadAndRenderMonth({ forceRefresh: true }),
      });
    });
  });
}
