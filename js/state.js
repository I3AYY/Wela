/**
 * Wela v1.1.0 — Centralized Reactive Store
 * Holds user, org, departments, activeDepartmentId, categories, allCategories, monthData,
 * avatarsMap (with version diffing & localStorage caching), filters, theme, palette,
 * sidebarCollapsed, offline, demoMode, unreadCount.
 */
import { PALETTE_PRESETS, STORAGE_KEYS } from './config.js';
import { getDefaultCalendarMonth } from './utils.js';

const defaultMonth = getDefaultCalendarMonth();
const VALID_PALETTES = new Set(PALETTE_PRESETS.map((p) => p.id));

const initialTheme = (() => {
  try {
    const t = document.documentElement.getAttribute('data-theme');
    return t === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
})();

const initialPalette = (() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.PALETTE);
    if (saved && VALID_PALETTES.has(saved)) return saved;
    const attr = document.documentElement.getAttribute('data-palette');
    if (attr && VALID_PALETTES.has(attr)) return attr;
    return 'prism';
  } catch {
    return 'prism';
  }
})();

const initialSidebarCollapsed = (() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.SIDEBAR_COLLAPSED);
    if (saved === '1' || saved === 'true') return true;
    return document.documentElement.getAttribute('data-sidebar-collapsed') === 'true';
  } catch {
    return false;
  }
})();

const initialMobileView = (() => {
  try {
    const v = localStorage.getItem(STORAGE_KEYS.MOBILE_VIEW);
    return v === 'agenda' ? 'agenda' : 'compact';
  } catch {
    return 'compact';
  }
})();

const state = {
  route: 'calendar', // 'calendar' | 'dashboard' | 'profile' | 'admin' | 'about'
  connectionMode: 'unconfigured', // 'unconfigured' | 'live' | 'demo'
  apiUrl: '',
  demoMode: false,
  orgBootstrapped: true,
  orgName: 'Wela',
  departments: [],
  activeDepartmentId: '',
  user: null,
  token: '',
  categories: [],
  allCategories: [],
  calendarYear: defaultMonth.year,
  calendarMonth: defaultMonth.month,
  selectedDate: defaultMonth.date,
  monthData: null,
  avatarsMap: {}, // { [userId]: { dataUrl, version } }
  filterType: 'all', // 'all' | 'shift' | 'leave' | 'duty' | 'mine' | 'standby'
  searchQuery: '',
  mobileCalendarMode: initialMobileView, // 'compact' | 'agenda'
  theme: initialTheme,
  palette: initialPalette, // 'prism' | 'sakura' | 'mint'
  sidebarCollapsed: initialSidebarCollapsed,
  offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
  unreadCount: 0,
  swUpdateReady: false,
};

const listeners = new Set();

export function getState() {
  return state;
}

export function setState(patch) {
  Object.assign(state, patch);
  for (const fn of listeners) {
    try {
      fn(state, patch);
    } catch (err) {
      console.error('[Wela State Listener Error]', err);
    }
  }
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Load cached avatar from localStorage if version matches.
 */
export function getAvatarDataUrl(userId, expectedVersion = 0) {
  if (!userId) return '';
  const mem = state.avatarsMap[userId];
  if (mem && (!expectedVersion || mem.version >= expectedVersion)) {
    return mem.dataUrl || '';
  }
  try {
    const raw = localStorage.getItem(`${STORAGE_KEYS.AVATAR_PREFIX}${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (!expectedVersion || parsed.version >= expectedVersion)) {
        state.avatarsMap[userId] = parsed;
        return parsed.dataUrl || '';
      }
    }
  } catch {
    // Ignore parse/storage errors
  }
  return mem?.dataUrl || '';
}

/**
 * Identify which userIds need fresh avatar fetches based on `hasAvatar` and `avatarVersion`.
 */
export function findStaleAvatarUserIds(members = []) {
  const missing = [];
  for (const m of members) {
    if (!m || !m.userId || !m.hasAvatar) continue;
    const ver = Number(m.avatarVersion || 1);
    const cached = getAvatarDataUrl(m.userId, ver);
    if (!cached) {
      missing.push(m.userId);
    }
  }
  return missing;
}

export function saveAvatarsBatch(avatarsObj = {}) {
  const next = { ...state.avatarsMap };
  for (const [uid, entry] of Object.entries(avatarsObj)) {
    if (!entry) continue;
    const record = typeof entry === 'string'
      ? { dataUrl: entry, version: 1 }
      : { dataUrl: entry.dataUrl || '', version: Number(entry.version || 1) };
    next[uid] = record;
    try {
      localStorage.setItem(`${STORAGE_KEYS.AVATAR_PREFIX}${uid}`, JSON.stringify(record));
    } catch {
      // Evict older cached avatars on QuotaExceededError
      evictAvatarCache();
    }
  }
  setState({ avatarsMap: next });
}

function evictAvatarCache() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_KEYS.AVATAR_PREFIX)) keys.push(k);
    }
    keys.slice(0, Math.ceil(keys.length / 2)).forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

export function toggleTheme() {
  const next = state.theme === 'dark' ? 'light' : 'dark';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', next);
  }
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, next);
  } catch {
    // Ignore
  }
  setState({ theme: next });
  return next;
}

export function setPalette(paletteId) {
  const next = VALID_PALETTES.has(paletteId) ? paletteId : 'prism';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-palette', next);
  }
  try {
    localStorage.setItem(STORAGE_KEYS.PALETTE, next);
  } catch {
    // Ignore
  }
  setState({ palette: next });
  return next;
}

export function setSidebarCollapsed(collapsed) {
  const next = Boolean(collapsed);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-sidebar-collapsed', next ? 'true' : 'false');
  }
  try {
    localStorage.setItem(STORAGE_KEYS.SIDEBAR_COLLAPSED, next ? '1' : '0');
  } catch {
    // Ignore
  }
  setState({ sidebarCollapsed: next });
  return next;
}

export function toggleSidebarCollapsed() {
  return setSidebarCollapsed(!state.sidebarCollapsed);
}

export function setMobileCalendarMode(mode) {
  const m = mode === 'agenda' ? 'agenda' : 'compact';
  try {
    localStorage.setItem(STORAGE_KEYS.MOBILE_VIEW, m);
  } catch {
    // Ignore
  }
  setState({ mobileCalendarMode: m });
}
