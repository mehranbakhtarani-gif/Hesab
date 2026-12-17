const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createServiceWorkerHarness(fetchImpl, buildAssets = [], scopePath = '/') {
  const listeners = new Map();
  const stores = new Map();
  const cacheApi = {
    async open(name) {
      if (!stores.has(name)) {
        const entries = new Map();
        stores.set(name, {
          async addAll(urls) {
            for (const url of urls) {
              const absoluteUrl = new URL(url, scope).href;
              const response = await fetchImpl(new Request(absoluteUrl));
              if (!response.ok) throw new Error('Precache failed: ' + url);
              entries.set(new URL(absoluteUrl).pathname, response.clone());
            }
          },
          async match(request) {
            const key = typeof request === 'string' ? new URL(request, scope).pathname : new URL(request.url).pathname;
            const value = entries.get(key);
            return value ? value.clone() : undefined;
          },
          async put(request, response) {
            const key = typeof request === 'string' ? new URL(request, 'https://hesab.test').pathname : new URL(request.url).pathname;
            entries.set(key, response.clone());
          },
        });
      }
      return stores.get(name);
    },
    async match(request) {
      for (const cache of stores.values()) {
        const result = await cache.match(request);
        if (result) return result;
      }
      return undefined;
    },
    async keys() { return Array.from(stores.keys()); },
    async delete(name) { return stores.delete(name); },
  };
  const scope = 'https://hesab.test' + (scopePath.endsWith('/') ? scopePath : scopePath + '/');
  const self = {
    location: { origin: 'https://hesab.test' },
    registration: { scope },
    addEventListener(type, handler) { listeners.set(type, handler); },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const source = fs.readFileSync('public/sw.js', 'utf8')
    .replace('const BUILD_ASSETS = [];', 'const BUILD_ASSETS = ' + JSON.stringify(buildAssets) + ';');
  vm.runInNewContext(source, {
    self, caches: cacheApi, fetch: fetchImpl, URL, Promise, Request, Response,
  });
  return { listeners, stores, caches: cacheApi };
}

test('service worker caches copied local assets for repeat offline requests', async () => {
  let networkCalls = 0;
  const harness = createServiceWorkerHarness(async () => {
    networkCalls += 1;
    return new Response('local-image', { status: 200 });
  });
  const handler = harness.listeners.get('fetch');
  const firstEvent = {
    request: new Request('https://hesab.test/src/assets/images/brand.svg'),
    respondWith(promise) { this.response = promise; },
  };
  handler(firstEvent);
  assert.equal(await (await firstEvent.response).text(), 'local-image');
  const secondEvent = {
    request: new Request('https://hesab.test/src/assets/images/brand.svg'),
    respondWith(promise) { this.response = promise; },
  };
  handler(secondEvent);
  assert.equal(await (await secondEvent.response).text(), 'local-image');
  assert.equal(networkCalls, 1);
});

test('service worker serves the cached application shell when navigation is offline', async () => {
  const event = {
    request: { method: 'GET', url: 'https://hesab.test/reports/monthly', mode: 'navigate' },
    respondWith(promise) { this.response = promise; },
  };
  const offlineHarness = createServiceWorkerHarness(async () => { throw new Error('offline'); });
  const offlineCache = await offlineHarness.caches.open('hesab-shell-v5');
  await offlineCache.put('https://hesab.test/index.html', new Response('<main>Offline Hesab</main>'));
  offlineHarness.listeners.get('fetch')(event);
  assert.equal(await (await event.response).text(), '<main>Offline Hesab</main>');
});


test('service worker returns a readable offline shell when the app cache is empty', async () => {
  const offlineHarness = createServiceWorkerHarness(async () => { throw new Error('offline'); });
  const event = {
    request: { method: 'GET', url: 'https://hesab.test/reports/monthly', mode: 'navigate' },
    respondWith(promise) { this.response = promise; },
  };
  offlineHarness.listeners.get('fetch')(event);
  const response = await event.response;
  assert.equal(response.status, 503);
  assert.match(await response.text(), /حساب در حالت آفلاین/);
});


test('service worker install precaches absolute root and index shell URLs', async () => {
  const harness = createServiceWorkerHarness(async (request) =>
    new Response(new URL(request.url).pathname, { status: 200 }),
  );
  const event = {
    waitUntil(promise) { this.promise = promise; },
  };
  harness.listeners.get('install')(event);
  await event.promise;
  assert.equal(await (await harness.caches.match('https://hesab.test/')).text(), '/');
  assert.equal(await (await harness.caches.match('https://hesab.test/index.html')).text(), '/index.html');
});


test('service worker caches the production JavaScript bundle for offline app startup', async () => {
  let online = true;
  let networkCalls = 0;
  const harness = createServiceWorkerHarness(async (request) => {
    networkCalls += 1;
    if (!online) throw new Error('offline');
    return new Response('compiled-app-bundle', { status: 200 });
  });
  const handler = harness.listeners.get('fetch');
  const request = new Request('https://hesab.test/assets/index-abc123.js');
  const firstEvent = {
    request,
    respondWith(promise) { this.response = promise; },
  };
  handler(firstEvent);
  assert.equal(await (await firstEvent.response).text(), 'compiled-app-bundle');

  online = false;
  const offlineEvent = {
    request,
    respondWith(promise) { this.response = promise; },
  };
  handler(offlineEvent);
  assert.equal(await (await offlineEvent.response).text(), 'compiled-app-bundle');
  assert.equal(networkCalls, 1);
});

test('service worker refreshes the cached HTML shell after a successful online navigation', async () => {
  let html = '<main>release A</main>';
  const harness = createServiceWorkerHarness(async () => new Response(html, { status: 200 }));
  const handler = harness.listeners.get('fetch');
  const navigate = () => ({
    request: { method: 'GET', url: 'https://hesab.test/', mode: 'navigate' },
    respondWith(promise) { this.response = promise; },
  });

  const first = navigate();
  handler(first);
  assert.equal(await (await first.response).text(), '<main>release A</main>');

  html = '<main>release B</main>';
  const second = navigate();
  handler(second);
  assert.equal(await (await second.response).text(), '<main>release B</main>');
  assert.equal(
    await (await harness.caches.match('https://hesab.test/index.html')).text(),
    '<main>release B</main>',
  );
});

test('service worker does not intercept cross-origin or non-GET requests', async () => {
  const harness = createServiceWorkerHarness(async () => new Response('network'));
  const handler = harness.listeners.get('fetch');
  let intercepted = false;
  handler({
    request: new Request('https://other.test/assets/app.js'),
    respondWith() { intercepted = true; },
  });
  handler({
    request: new Request('https://hesab.test/api/write', { method: 'POST' }),
    respondWith() { intercepted = true; },
  });
  assert.equal(intercepted, false);
});


test('service worker precaches every generated lazy JavaScript chunk and CSS file', async () => {
  const buildAssets = [
    'assets/index-main.js',
    'assets/InventoryWorkspace-lazy.js',
    'assets/SyncWorkspace-lazy.js',
    'assets/index-style.css',
  ];
  const requested = [];
  const harness = createServiceWorkerHarness(async (request) => {
    const pathname = new URL(request.url).pathname;
    requested.push(pathname);
    return new Response('cached:' + pathname, { status: 200 });
  }, buildAssets);
  const installEvent = {
    waitUntil(promise) { this.promise = promise; },
  };
  harness.listeners.get('install')(installEvent);
  await installEvent.promise;

  for (const asset of buildAssets) {
    const cached = await harness.caches.match('https://hesab.test/' + asset);
    assert.ok(cached, 'expected precached asset ' + asset);
    assert.equal(await cached.text(), 'cached:/' + asset);
  }
  assert.deepEqual(
    requested.filter((url) => buildAssets.some((asset) => url === '/' + asset)),
    buildAssets.map((asset) => '/' + asset),
  );
});

test('lazy-loaded workspace chunks remain available after going offline before first visit', async () => {
  let online = true;
  const lazyChunk = 'assets/AssetsWorkspace-lazy.js';
  const harness = createServiceWorkerHarness(async (request) => {
    if (!online) throw new Error('offline');
    return new Response('lazy-workspace-code', { status: 200 });
  }, [lazyChunk]);
  const installEvent = {
    waitUntil(promise) { this.promise = promise; },
  };
  harness.listeners.get('install')(installEvent);
  await installEvent.promise;

  online = false;
  const event = {
    request: new Request('https://hesab.test/' + lazyChunk),
    respondWith(promise) { this.response = promise; },
  };
  harness.listeners.get('fetch')(event);
  assert.equal(await (await event.response).text(), 'lazy-workspace-code');
});

test('service worker installs and serves a GitHub Pages project-path PWA', async () => {
  const requested = [];
  const harness = createServiceWorkerHarness(async (request) => {
    const url = new URL(request.url);
    requested.push(url.pathname);
    return new Response('asset:' + url.pathname, { status: 200 });
  }, ['assets/index-main.js', 'assets/Workspace-lazy.js'], '/Hesab/');
  const installEvent = { waitUntil(promise) { this.promise = promise; } };
  harness.listeners.get('install')(installEvent);
  await installEvent.promise;

  assert.ok(await harness.caches.match('https://hesab.test/Hesab/'));
  assert.ok(await harness.caches.match('https://hesab.test/Hesab/index.html'));
  assert.ok(await harness.caches.match('https://hesab.test/Hesab/assets/index-main.js'));

  const assetEvent = {
    request: new Request('https://hesab.test/Hesab/assets/Workspace-lazy.js'),
    respondWith(promise) { this.response = promise; },
  };
  harness.listeners.get('fetch')(assetEvent);
  assert.match(await (await assetEvent.response).text(), /Workspace-lazy.js/);

  let outsideScopeIntercepted = false;
  harness.listeners.get('fetch')({
    request: new Request('https://hesab.test/assets/not-this-app.js'),
    respondWith() { outsideScopeIntercepted = true; },
  });
  assert.equal(outsideScopeIntercepted, false);
});
