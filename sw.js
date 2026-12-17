/**
 * Wela v1.1.0 — Service Worker
 *
 * Caching strategies:
 * - Network-Only (Bypass): script.google.com & script.googleusercontent.com + non-GET
 * - Stale-While-Revalidate: Google Fonts (fonts.googleapis.com / fonts.gstatic.com)
 * - Cache-First: assets/icons/*
 * - Network-First (Fallback to Cache): .html, .css, .js, manifest.json, VERSION.json
 */

const CACHE_NAME = 'wela-v1.1.0';
const FONT_CACHE = 'wela-fonts-v2';

const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './VERSION.json',
  './css/tokens.css',
  './css/base.css',
  './css/components.css',
  './css/layout.css',
  './assets/icons/favicon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './js/org-config.js',
  './js/version.js',
  './js/config.js',
  './js/icons.js',
  './js/utils.js',
  './js/ui.js',
  './js/state.js',
  './js/api.js',
  './js/mockApi.js',
  './js/app.js',
  './js/modules/auth.js',
  './js/modules/calendar.js',
  './js/modules/bookingModal.js',
  './js/modules/dashboard.js',
  './js/modules/notifications.js',
  './js/modules/profile.js',
  './js/modules/admin.js',
  './js/modules/about.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== FONT_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 1. Network-Only Bypass for Google Apps Script API
  if (
    url.hostname === 'script.google.com' ||
    url.hostname.endsWith('.googleusercontent.com')
  ) {
    return;
  }

  // 2. Stale-While-Revalidate for Google Fonts
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const netPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || netPromise;
      })
    );
    return;
  }

  // Only handle same-origin static assets beyond this point
  if (url.origin !== self.location.origin) return;

  // 3. Cache-First for PWA icons & static images
  if (url.pathname.includes('/assets/icons/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // 4. Network-First (Fallback to Cache) for HTML, CSS, JS, manifest, VERSION.json
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          cache.put(req, res.clone());
        }
        return res;
      } catch {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return cache.match('./index.html');
        }
        return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
      }
    })
  );
});
