/**
 * Wela v1.1.0 — CORS-Safe GAS JSON RPC Transport + Local SWR Cache + Demo Router
 *
 * - Always uses POST with `Content-Type: text/plain;charset=utf-8` & `redirect: 'follow'`
 *   to avoid CORS OPTIONS preflight rejected by Google Apps Script.
 * - Routes transparently to `js/mockApi.js` when Demo Mode is active.
 * - Enforces Offline Read-Only guard and QuotaExceededError-safe localStorage SWR caching.
 */
import { resolveConnection, STORAGE_KEYS } from './config.js';
import { getState, setState } from './state.js';
import { handleMockRpc } from './mockApi.js';
import { topProgress } from './ui.js';

export const RPC_ACTIONS = Object.freeze([
  'system.status',
  'system.bootstrapOrg',
  'auth.requestOtp',
  'auth.register',
  'auth.loginPassword',
  'auth.loginOtp',
  'auth.resetPassword',
  'auth.me',
  'profile.update',
  'profile.uploadAvatar',
  'avatars.getBatch',
  'calendar.getMonth',
  'bookings.preview',
  'bookings.create',
  'bookings.update',
  'bookings.cancel',
  'notifications.list',
  'notifications.markRead',
  'dashboard.getStats',
  'audit.list',
  'quota.get',
  'quota.save',
  'admin.users.list',
  'admin.users.update',
  'admin.users.resetPassword',
  'admin.departments.save',
  'admin.categories.save',
  'admin.holidays.save',
  'admin.holidays.syncNow',
  'admin.settings.get',
  'admin.settings.save',
  'admin.settings.testNotify',
]);

const READ_ONLY_ACTIONS = new Set([
  'system.status',
  'auth.me',
  'avatars.getBatch',
  'calendar.getMonth',
  'notifications.list',
  'dashboard.getStats',
  'audit.list',
  'quota.get',
  'admin.users.list',
  'admin.settings.get',
]);

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export class ApiError extends Error {
  constructor(message, code = 'API_ERROR', raw = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.raw = raw;
  }
}

export function readSwrCache(swrKey) {
  if (!swrKey) return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_KEYS.SWR_PREFIX}${swrKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSwrCache(swrKey, data) {
  if (!swrKey) return;
  const record = JSON.stringify({ data, cachedAt: Date.now() });
  const key = `${STORAGE_KEYS.SWR_PREFIX}${swrKey}`;
  try {
    localStorage.setItem(key, record);
  } catch (err) {
    if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
      evictOldSwrEntries();
      try {
        localStorage.setItem(key, record);
      } catch {
        // Still full — silently skip cache write
      }
    }
  }
}

function evictOldSwrEntries() {
  try {
    const entries = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_KEYS.SWR_PREFIX)) {
        let ts = 0;
        try {
          ts = JSON.parse(localStorage.getItem(k) || '{}').cachedAt || 0;
        } catch {
          ts = 0;
        }
        entries.push({ k, ts });
      }
    }
    entries.sort((a, b) => a.ts - b.ts);
    const removeCount = Math.max(1, Math.ceil(entries.length * 0.5));
    entries.slice(0, removeCount).forEach((e) => localStorage.removeItem(e.k));
  } catch {
    // Ignore
  }
}

export function clearSwrCache(subPrefix = '') {
  try {
    const fullPrefix = `${STORAGE_KEYS.SWR_PREFIX}${subPrefix}`;
    const toDelete = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(fullPrefix)) toDelete.push(k);
    }
    toDelete.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

export function getStoredToken() {
  const mem = getState().token;
  if (mem) return mem;
  try {
    return localStorage.getItem(STORAGE_KEYS.TOKEN) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  setState({ token: token || '' });
  try {
    if (token) localStorage.setItem(STORAGE_KEYS.TOKEN, token);
    else localStorage.removeItem(STORAGE_KEYS.TOKEN);
  } catch {
    // Ignore
  }
}

/**
 * Core RPC call matching GAS backend contract `{ action, token, payload }`.
 */
export async function apiCall(action, payload = {}, { swrKey = '', timeoutMs = 25000, customApiUrl = '' } = {}) {
  topProgress.start();
  try {
    const conn = resolveConnection();
    const token = getStoredToken();
    const isReadOnly = READ_ONLY_ACTIONS.has(action);

    // Demo Mode routes 100% locally
    if (conn.mode === 'demo' && !customApiUrl) {
      if (getState().offline && !isReadOnly) {
        throw new ApiError(
          'ขณะนี้อยู่ในโหมดออฟไลน์ (อ่านได้อย่างเดียว) กรุณาเชื่อมต่ออินเทอร์เน็ตก่อนบันทึกข้อมูล',
          'OFFLINE_READ_ONLY'
        );
      }
      const res = await handleMockRpc(action, token || null, payload || {});
      if (!res || !res.ok) {
        if (res?.code === 'UNAUTHORIZED' && !action.startsWith('auth.login') && action !== 'auth.register') {
          unauthorizedHandler?.(res);
        }
        throw new ApiError(res?.error || 'เกิดข้อผิดพลาดในโหมดทดลองใช้งาน', res?.code || 'API_ERROR', res);
      }
      if (swrKey) writeSwrCache(swrKey, res.data);
      return res.data;
    }

    const targetUrl = customApiUrl || conn.apiUrl;
    if (!targetUrl) {
      throw new ApiError('ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์ Google Apps Script ขององค์กร', 'UNCONFIGURED');
    }

    // Offline Read-Only Guard
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setState({ offline: true });
      if (!isReadOnly) {
        throw new ApiError(
          'ขณะนี้อยู่ในโหมดออฟไลน์ (อ่านได้อย่างเดียว) ไม่สามารถบันทึกหรือแก้ไขข้อมูลได้',
          'OFFLINE_READ_ONLY'
        );
      }
      const cached = readSwrCache(swrKey);
      if (cached) return cached.data;
      throw new ApiError('ขณะนี้ออฟไลน์และยังไม่มีข้อมูลชุดนี้ในแคชของเครื่อง', 'OFFLINE_NO_CACHE');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        redirect: 'follow',
        signal: controller.signal,
        body: JSON.stringify({
          action,
          token: token || null,
          payload: payload || {},
        }),
      });

      if (!response.ok) {
        throw new ApiError(`เซิร์ฟเวอร์ตอบกลับผิดปกติ (HTTP ${response.status})`, 'HTTP_ERROR');
      }

      const text = await response.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new ApiError(
          'ข้อมูลที่ได้รับจาก Google Apps Script ไม่ใช่ JSON ที่ถูกต้อง กรุณาตรวจสอบสิทธิ์ Deploy (Who has access: Anyone)',
          'INVALID_JSON'
        );
      }

      if (!json || json.ok !== true) {
        const code = json?.code || 'API_ERROR';
        if (code === 'UNAUTHORIZED' && !action.startsWith('auth.login') && action !== 'auth.register') {
          unauthorizedHandler?.(json);
        }
        throw new ApiError(json?.error || 'ไม่สามารถดำเนินการได้ กรุณาลองใหม่อีกครั้ง', code, json);
      }

      if (swrKey) writeSwrCache(swrKey, json.data);
      return json.data;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (err && err.name === 'AbortError') {
        throw new ApiError('การเชื่อมต่อใช้เวลานานเกินกำหนด กรุณากดลองใหม่อีกครั้ง', 'TIMEOUT');
      }
      // Network error fallback to SWR cache for reads
      if (isReadOnly && swrKey) {
        const cached = readSwrCache(swrKey);
        if (cached) {
          setState({ offline: true });
          return cached.data;
        }
      }
      throw new ApiError(
        'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตหรือ URL ขององค์กร',
        'NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timer);
    }
  } finally {
    topProgress.done();
  }
}

/**
 * Stale-While-Revalidate helper: immediately invokes `onCached` if local cache exists,
 * then fetches fresh data in the background and invokes `onFresh`.
 */
export async function swrFetch({ swrKey, action, payload = {}, onCached, onFresh, forceRefresh = false }) {
  const cached = !forceRefresh ? readSwrCache(swrKey) : null;
  if (cached && typeof onCached === 'function') {
    onCached(cached.data, cached.cachedAt);
  }
  const fresh = await apiCall(action, payload, { swrKey });
  if (typeof onFresh === 'function') {
    onFresh(fresh);
  }
  return fresh;
}
