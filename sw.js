/**
 * sw.js — Service Worker for Budget Buddy
 *
 * Strategy: Cache-first for all app shell assets; network-first for
 * anything else (future API calls, etc.).
 *
 * On install  : pre-cache all app shell files.
 * On activate : delete any stale caches from earlier versions.
 * On fetch    : serve from cache; fall back to network; re-cache on success.
 *
 * Bump CACHE_VERSION when deploying a new build so users get fresh files.
 */

const CACHE_VERSION  = 'v1.2.0';
const CACHE_NAME     = `budget-buddy-${CACHE_VERSION}`;

// Files that must be cached for the app to work offline
const APP_SHELL = [
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/db.js',
  './js/store.js',
  './js/ui.js',
  './js/periods.js',
  './js/budget.js',
  './js/export.js',
  './js/goals.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// ─── install ────────────────────────────────────────────────────

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL))
  );
  // Activate immediately without waiting for open tabs to close
  self.skipWaiting();
});

// ─── activate ───────────────────────────────────────────────────

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k.startsWith('budget-buddy-') && k !== CACHE_NAME)
          .map(k  => caches.delete(k))
      )
    )
  );
  // Take control of all pages immediately
  self.clients.claim();
});

// ─── fetch ──────────────────────────────────────────────────────

self.addEventListener('fetch', (event) => {
  // Only handle GET requests for same-origin resources
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;

      // Not in cache — fetch from network and store for next time
      return fetch(event.request).then(response => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response;
        }
        const toCache = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, toCache));
        return response;
      }).catch(() => {
        // Network failed and not cached: return the offline shell for navigation requests
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
      });
    })
  );
});
