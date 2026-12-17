/**
 * Wela v1.1.0 — Runtime Configuration & Connection Resolver
 *
 * Resolution priority for GAS API URL:
 *   1. Magic Link query param `?api=<url>` -> validated, saved to localStorage, stripped via history.replaceState
 *   2. Saved `localStorage('wela_api_url')`
 *   3. Optional `ORG_CONFIG.GAS_API_URL` (empty in public repo)
 *   4. Demo Mode toggle `localStorage('wela_demo_mode') === '1'`
 */
import { ORG_CONFIG } from './org-config.js';
import {
  APP_VERSION,
  SCHEMA_VERSION,
  MIN_CALENDAR_DATE,
  MIN_CALENDAR_YEAR,
  MIN_CALENDAR_BE_YEAR,
  CACHE_NAME,
  LAUNCH_DATE_ISO,
  LAUNCH_DATE_LABEL,
  DEVELOPER_CREDIT,
} from './version.js';

export {
  APP_VERSION,
  SCHEMA_VERSION,
  MIN_CALENDAR_DATE,
  MIN_CALENDAR_YEAR,
  MIN_CALENDAR_BE_YEAR,
  CACHE_NAME,
  LAUNCH_DATE_ISO,
  LAUNCH_DATE_LABEL,
  DEVELOPER_CREDIT,
};

export const PALETTE_PRESETS = Object.freeze([
  { id: 'prism', name: 'Pastel Prism', swatch: '#27B8A6', accent2: '#FF8A65' },
  { id: 'sakura', name: 'Sakura Lavender', swatch: '#E26D9A', accent2: '#9E7BF5' },
  { id: 'mint', name: 'Mint Sky', swatch: '#28B78D', accent2: '#5B9DF9' },
]);

export const STORAGE_KEYS = Object.freeze({
  API_URL: 'wela_api_url',
  DEMO_MODE: 'wela_demo_mode',
  DEMO_DB: 'wela_demo_db_v1',
  TOKEN: 'wela_auth_token',
  THEME: 'wela_theme',
  PALETTE: 'wela_palette',
  SIDEBAR_COLLAPSED: 'wela_sidebar_collapsed',
  SWR_PREFIX: 'wela_swr_v1_',
  AVATAR_PREFIX: 'wela_avatar_v1_',
  INTRO_SEEN: 'wela_intro_seen_v1_1',
  MOBILE_VIEW: 'wela_mobile_cal_view',
});

/**
 * Validate a Google Apps Script Web App URL (or custom HTTPS endpoint).
 * Rejects javascript:, data:, or malformed strings.
 */
export function isValidGasUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

/**
 * Inspect `?api=...` query parameter once on boot.
 * If valid, persists to localStorage, exits Demo Mode, and strips `?api` from the URL bar.
 */
export function captureMagicLinkFromUrl() {
  if (typeof window === 'undefined' || !window.location) return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const rawApi = params.get('api');
    if (!rawApi) return null;

    const decoded = rawApi.trim();
    params.delete('api');
    const cleanSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash || ''}`;
    window.history.replaceState({}, '', cleanUrl);

    if (isValidGasUrl(decoded)) {
      localStorage.setItem(STORAGE_KEYS.API_URL, decoded);
      localStorage.removeItem(STORAGE_KEYS.DEMO_MODE);
      return { ok: true, url: decoded };
    }
    return { ok: false, error: 'ลิงก์เชื่อมต่อเซิร์ฟเวอร์ไม่ถูกต้อง (ต้องเป็น HTTPS URL ของ Google Apps Script)' };
  } catch {
    return null;
  }
}

/**
 * Resolve current active connection mode and URL according to the 4-tier priority.
 */
export function resolveConnection() {
  let savedUrl = '';
  let demoEnabled = false;
  try {
    savedUrl = (localStorage.getItem(STORAGE_KEYS.API_URL) || '').trim();
    demoEnabled = localStorage.getItem(STORAGE_KEYS.DEMO_MODE) === '1';
  } catch {
    // Ignore storage unavailability
  }

  if (demoEnabled) {
    return { mode: 'demo', apiUrl: '', orgName: 'โรงพยาบาลตัวอย่าง (Demo Hospital)', source: 'demo' };
  }

  if (savedUrl && isValidGasUrl(savedUrl)) {
    return { mode: 'live', apiUrl: savedUrl, orgName: ORG_CONFIG.ORG_NAME || '', source: 'localStorage' };
  }

  const configUrl = (ORG_CONFIG.GAS_API_URL || '').trim();
  if (configUrl && isValidGasUrl(configUrl)) {
    return { mode: 'live', apiUrl: configUrl, orgName: ORG_CONFIG.ORG_NAME || '', source: 'orgConfig' };
  }

  return { mode: 'unconfigured', apiUrl: '', orgName: ORG_CONFIG.ORG_NAME || '', source: 'none' };
}

export function setSavedApiUrl(url) {
  const trimmed = String(url || '').trim();
  if (!isValidGasUrl(trimmed)) {
    throw new Error('กรุณากรอก HTTPS URL ของ Google Apps Script Web App ที่ลงท้ายด้วย /exec');
  }
  localStorage.setItem(STORAGE_KEYS.API_URL, trimmed);
  localStorage.removeItem(STORAGE_KEYS.DEMO_MODE);
  return trimmed;
}

export function clearSavedApiUrl() {
  localStorage.removeItem(STORAGE_KEYS.API_URL);
  localStorage.removeItem(STORAGE_KEYS.TOKEN);
}

export function setDemoMode(enabled) {
  if (enabled) {
    localStorage.setItem(STORAGE_KEYS.DEMO_MODE, '1');
  } else {
    localStorage.removeItem(STORAGE_KEYS.DEMO_MODE);
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
  }
}

export function buildMagicLink(apiUrl) {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?api=${encodeURIComponent(apiUrl)}`;
}
