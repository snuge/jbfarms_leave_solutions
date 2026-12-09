/* JB Farms Leave Management service worker. Network-first with offline cache fallback. */
const JB_SW_VERSION = 'jb-leave-2026-12-09-r2';
const SHELL = ['./', './index.html', './manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(JB_SW_VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== JB_SW_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first so new deployments take effect immediately; fall back to cache offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(JB_SW_VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html'))),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

/* Web Push: shows the server-sent alert and opens the app at the leave item. */
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { title: 'JB Farms Leave', body: e.data ? e.data.text() : '' };
  }
  const title = d.title || 'JB Farms Leave';
  e.waitUntil(
    self.registration.showNotification(title, {
      body: d.body || '',
      icon: './assets/logo/jb-mark.svg',
      badge: './assets/logo/jb-mark.svg',
      tag: d.tag || 'jb-leave',
      data: d.link || {},
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = e.notification.data && e.notification.data.view ? './index.html#view-' + e.notification.data.view : './index.html';
  e.waitUntil(
    clients.matchAll({ type: 'window' }).then((ws) => {
      for (const w of ws) {
        if ('focus' in w) {
          w.navigate(link);
          return w.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(link);
    }),
  );
});
