/* global self, caches */
/* ZEMA service worker (generated at build time: __BUILD_ID__ is replaced by a hash of the emitted files).
 *
 * Privacy rules:
 *  - Requests to /api/ (accounts, recordings, signed media, AI, sharing) are NEVER intercepted or cached.
 *  - Only the application's own static files are cached, so nothing belonging to a user is stored here.
 */
const BUILD = '__BUILD_ID__';
const CACHE = `zema-app-${BUILD}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const res = await fetch('/precache-manifest.json', { cache: 'no-store' });
      const { files } = await res.json();
      const cache = await caches.open(CACHE);
      await cache.addAll(['/', ...files]);
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('zema-app-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') void self.skipWaiting();
  if (event.data === 'clear-caches') {
    event.waitUntil(
      (async () => {
        for (const key of await caches.keys()) if (key.startsWith('zema-')) await caches.delete(key);
      })(),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // private data: always the network, never the cache
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match('/', { ignoreVary: true })) ?? Response.error()));
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ??
        fetch(req).then((res) => {
          if (res.ok && url.pathname.startsWith('/assets/')) {
            const copy = res.clone();
            void caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
