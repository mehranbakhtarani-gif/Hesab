import { test, expect, type Page } from '@playwright/test';

const JOURNAL_DB = 'hesab-peer-operation-journal-v1';

async function openWorkspace(page: Page) {
  await page.goto('./');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  if (await page.evaluate(() => 'serviceWorker' in navigator)) {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    if (!controlled) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
    }
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 30_000 }).toBe(true);
  }
}

async function writePendingOperation(page: Page, acknowledgedDeviceIds: string[]) {
  await page.evaluate(async ({ databaseName, acknowledged }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('outbox')) {
          const store = database.createObjectStore('outbox', { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt');
        }
        if (!database.objectStoreNames.contains('inbox')) {
          const store = database.createObjectStore('inbox', { keyPath: 'id' });
          store.createIndex('receivedAt', 'receivedAt');
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('outbox', 'readwrite');
      tx.objectStore('outbox').put({
        id: 'e2e-three-device-operation',
        originDeviceId: 'manager-a',
        createdAt: '2026-12-20T08:00:00.000Z',
        schemaVersion: 1,
        packet: {
          type: 'STATE_DELTA',
          fromDeviceId: 'manager-a',
          fromName: 'مدیر اول',
          storageKey: 'billion_hesab_journals_v2',
          payload: [{ id: 'journal-offline', description: 'pending P2P operation' }],
          sentAt: '2026-12-20T08:00:00.000Z',
        },
        targetDeviceIds: ['manager-b', 'supervisor-c'],
        acknowledgedDeviceIds: acknowledged,
        attemptsByDevice: { 'manager-b': 1 },
        lastAttemptAtByDevice: { 'manager-b': '2026-12-20T08:01:00.000Z' },
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('P2P outbox fixture transaction aborted'));
    });
    db.close();
  }, { databaseName: JOURNAL_DB, acknowledged: acknowledgedDeviceIds });
}

async function readPendingOperation(page: Page) {
  return page.evaluate(async (databaseName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<any>((resolve, reject) => {
        const tx = db.transaction('outbox', 'readonly');
        const request = tx.objectStore('outbox').get('e2e-three-device-operation');
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }, JOURNAL_DB);
}

test('pending P2P operation survives an offline browser reload', async ({ page }) => {
  await openWorkspace(page);
  await writePendingOperation(page, []);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });

  const operation = await readPendingOperation(page);
  expect(operation).toMatchObject({
    id: 'e2e-three-device-operation',
    originDeviceId: 'manager-a',
    targetDeviceIds: ['manager-b', 'supervisor-c'],
    acknowledgedDeviceIds: [],
    packet: { type: 'STATE_DELTA', payload: [{ id: 'journal-offline', description: 'pending P2P operation' }] },
  });
});

test('one manager ACK does not clear delivery still pending for the Supervisor device', async ({ page }) => {
  await openWorkspace(page);
  await writePendingOperation(page, ['manager-b']);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });

  const operation = await readPendingOperation(page);
  expect(operation).toMatchObject({
    targetDeviceIds: ['manager-b', 'supervisor-c'],
    acknowledgedDeviceIds: ['manager-b'],
  });
  expect(operation.acknowledgedDeviceIds).not.toContain('supervisor-c');
});
