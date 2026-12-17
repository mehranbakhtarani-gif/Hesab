const CACHE_NAME = 'hesab-shell-v5';
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg'];
const BUILD_ASSETS = [];
const scopeUrl = new URL(self.registration.scope);
const shellUrl = (path) => new URL(path.replace(/^\\/+/, ''), scopeUrl).href;

async function getAppShellFallback() {
  const cache = await caches.open(CACHE_NAME);
  const index = await cache.match(shellUrl('index.html'));
  if (index) return index;
  const root = await cache.match(shellUrl('./'));
  if (root) return root;
  return new Response(
    '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>حساب آفلاین</title><main><h1>حساب در حالت آفلاین</h1><p>پوسته برنامه در این دستگاه هنوز ذخیره نشده است. برای بارگذاری کامل، یک بار با اینترنت صفحه را باز کنید.</p></main></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([...APP_SHELL, ...BUILD_ASSETS].map(shellUrl)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('hesab-shell-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scopeUrl.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const copy = response.clone();
          const cache = await caches.open(CACHE_NAME);
          await cache.put(shellUrl('index.html'), copy);
        }
        return response;
      } catch {
        return getAppShellFallback();
      }
    })());
    return;
  }

  const assetsPath = new URL('assets/', scopeUrl).pathname;
  const copiedAssetsPath = new URL('src/assets/', scopeUrl).pathname;
  const manifestPath = new URL('manifest.webmanifest', scopeUrl).pathname;
  const iconPath = new URL('icon.svg', scopeUrl).pathname;
  if (url.pathname.startsWith(assetsPath) || url.pathname.startsWith(copiedAssetsPath) || url.pathname === manifestPath || url.pathname === iconPath) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then(async (response) => {
          if (response.ok) {
            const copy = response.clone();
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, copy);
          }
          return response;
        });
      }),
    );
  }
});
