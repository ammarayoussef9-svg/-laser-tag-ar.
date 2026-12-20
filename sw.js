/* ليزر تاغ AR — عامل خدمة يعمل دون إنترنت. موارد النموذج والخطوط تُحفظ عند أول تحميل ناجح. */
const STATIC_CACHE = 'laser-tag-static-v4';
const RUNTIME_CACHE = 'laser-tag-runtime-v4';
const CORE_FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const NAV_TIMEOUT = 4000;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(c => c.addAll(CORE_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(n => n.startsWith('laser-tag-') && ![STATIC_CACHE, RUNTIME_CACHE].includes(n))
      .map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!['http:', 'https:'].includes(url.protocol)) return;

  // الصفحة: الشبكة أولاً (مهلة 4 ثوانٍ) ثم النسخة المحفوظة
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await withTimeout(fetch(request), NAV_TIMEOUT);
        if (response && response.ok) {
          const cache = await caches.open(STATIC_CACHE);
          await cache.put('./index.html', response.clone()).catch(() => {});
        }
        return response;
      } catch (_) {
        return (await caches.match(request, { ignoreSearch: true }))
          || (await caches.match('./index.html'))
          || new Response('اللعبة غير مخزنة بعد. افتحها بالإنترنت مرة واحدة.', {
            status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
      }
    })());
    return;
  }

  // الملفات الأخرى: من المخزن أولاً ثم الشبكة مع الحفظ
  event.respondWith((async () => {
    const same = url.origin === self.location.origin;
    const cache = await caches.open(same ? STATIC_CACHE : RUNTIME_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (_) {
      return (await caches.match(request)) || new Response('', { status: 503, statusText: 'Offline asset unavailable' });
    }
  })());
});
