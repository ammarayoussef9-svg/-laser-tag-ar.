/* Laser Tag AR - offline-first service worker. External model/script assets are
   cached at runtime after the first successful online load. */
const STATIC_CACHE = 'laser-tag-static-v3';
const RUNTIME_CACHE = 'laser-tag-runtime-v3';
const CORE_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => cache.addAll(CORE_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith('laser-tag-') && ![STATIC_CACHE, RUNTIME_CACHE].includes(name))
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!['http:', 'https:'].includes(url.protocol)) return;

  // Navigation: network first, then the saved game shell.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(STATIC_CACHE);
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch (_) {
        return (await caches.match(request))
          || (await caches.match('./index.html'))
          || new Response('اللعبة غير مخزنة بعد. افتحها بالإنترنت مرة واحدة.', {
            status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
      }
    })());
    return;
  }

  // Cache-first for same-origin files and CDN/model assets; save successful
  // responses so TensorFlow scripts and model shards can work offline later.
  event.respondWith((async () => {
    const cache = await caches.open(url.origin === self.location.origin ? STATIC_CACHE : RUNTIME_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (_) {
      const fallback = await cache.match(request) || await caches.match(request);
      return fallback || new Response('', { status: 503, statusText: 'Offline asset unavailable' });
    }
  })());
});
