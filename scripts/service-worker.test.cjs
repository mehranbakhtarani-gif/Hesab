const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createServiceWorkerHarness(fetchImpl) {
  const listeners = new Map();
  const stores = new Map();
  const cacheApi = {
    async open(name) {
      if (!stores.has(name)) {
        const entries = new Map();
        stores.set(name, {
          async addAll(urls) {
            for (const url of urls) {
              const absoluteUrl = new URL(url, 'https://hesab.test').href;
              const response = await fetchImpl(new Request(absoluteUrl));
              if (!response.ok) throw new Error('Precache failed: ' + url);
              entries.set(new URL(absoluteUrl).pathname, response.clone());
            }
          },
          async match(request) {
            const key = typeof request === 'string' ? new URL(request, 'https://hesab.test').pathname : new URL(request.url).pathname;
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
  const self = {
    location: { origin: 'https://hesab.test' },
    addEventListener(type, handler) { listeners.set(type, handler); },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const source = fs.readFileSync('public/sw.js', 'utf8');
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
  const offlineCache = await offlineHarness.caches.open('hesab-shell-v3');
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
