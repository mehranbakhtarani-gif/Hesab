import { test, expect, type Page } from '@playwright/test';

const API_PATTERN = '**/functions/v1/hesab-shared-api';
const journalData = [{
  id: 'offline-retry-journal',
  docNumber: 'E2E-OFFLINE-RETRY',
  date: '2026-12-19',
  description: 'offline mutation remains durable',
  accountCode: '1001',
  accountName: 'صندوق',
  debit: 100,
  credit: 0,
  status: 'قطعی',
  lineItems: [],
}];

async function enterOfflineDashboard(page: Page) {
  await page.addInitScript((initialJournals) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify(initialJournals));
    (window as any).__openLocalDatabase = () => new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('records')) {
          const store = db.createObjectStore('records', { keyPath: 'key' });
          store.createIndex('updatedAt', 'updatedAt');
          store.createIndex('revision', 'revision');
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const store = db.createObjectStore('outbox', { keyPath: 'id' });
          store.createIndex('deviceId', 'deviceId');
          store.createIndex('localRevision', 'localRevision');
          store.createIndex('recordKey', 'recordKey');
          store.createIndex('status', 'status');
          store.createIndex('createdAt', 'createdAt');
          store.createIndex('[status+localRevision]', ['status', 'localRevision']);
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }, journalData);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) throw new Error('Service workers are unavailable');
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 30_000 }).toBe(true);
}

async function seedPendingSyncChange(page: Page) {
  await page.evaluate(async (data) => {
    const db = await (window as any).__openLocalDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['records', 'outbox', 'meta'], 'readwrite');
      tx.objectStore('records').put({
        key: 'journals',
        data,
        updatedAt: new Date().toISOString(),
        revision: 1,
        remoteVersion: 1,
        deleted: false,
      });
      tx.objectStore('outbox').put({
        id: 'e2e-offline-retry',
        deviceId: 'mehran_mobile',
        localRevision: 1,
        recordKey: 'journals',
        expectedVersion: 1,
        data,
        deleted: false,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      tx.objectStore('meta').put({ key: 'localRevision', value: 1 });
      tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
      tx.objectStore('meta').put({ key: 'syncCursor', value: 0 });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Offline sync fixture transaction aborted'));
    });
    db.close();
    localStorage.setItem('hesab_shared_session_v1', JSON.stringify({
      token: 'playwright-isolated-session',
      expiresAt: '2099-12-31T23:59:59.000Z',
      deviceId: 'mehran_mobile',
      deviceLabel: 'موبایل مهران',
    }));
  }, journalData);
}

async function readSyncState(page: Page) {
  return page.evaluate(async () => {
    const db = await (window as any).__openLocalDatabase();
    const result = await new Promise<{ record: any; outbox: any }>((resolve, reject) => {
      const tx = db.transaction(['records', 'outbox'], 'readonly');
      const recordRequest = tx.objectStore('records').get('journals');
      const outboxRequest = tx.objectStore('outbox').get('e2e-offline-retry');
      tx.oncomplete = () => resolve({ record: recordRequest.result, outbox: outboxRequest.result });
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return result;
  });
}

test('offline interruption preserves pending work and online recovery acknowledges the exact outbox revision', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  let failedPullSeen!: () => void;
  const failedPull = new Promise<void>((resolve) => { failedPullSeen = resolve; });

  await enterOfflineDashboard(page);
  await seedPendingSyncChange(page);

  await page.route(API_PATTERN, async (route) => {
    const request = route.request().postDataJSON() as { action?: string };
    if (request.action === 'pull') {
      failedPullSeen();
      await route.abort('internetdisconnected');
      return;
    }
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'network unavailable' }) });
  });

  await page.reload();
  await failedPull;
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible();
  const afterFailure = await readSyncState(page);
  expect(afterFailure.record.data).toEqual(journalData);
  expect(afterFailure.record.remoteVersion).toBe(1);
  expect(afterFailure.outbox.status).toBe('pending');

  // A true offline reload must still render the app and preserve the queued mutation.
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  const afterOfflineReload = await readSyncState(page);
  expect(afterOfflineReload.record.data).toEqual(journalData);
  expect(afterOfflineReload.outbox.status).toBe('pending');

  await page.unroute(API_PATTERN);
  let applyCalls = 0;
  let pullCalls = 0;
  let committedOperations = 0;
  let firstApplyAborted!: () => void;
  const firstApplyAbort = new Promise<void>((resolve) => { firstApplyAborted = resolve; });
  const applyRequests: Array<{ operation_id: string; changes: unknown }> = [];
  const committedOperationIds = new Set<string>();
  await page.route(API_PATTERN, async (route) => {
    const request = route.request().postDataJSON() as {
      action?: string;
      operation_id?: string;
      changes?: unknown;
    };
    if (request.action === 'pull') {
      pullCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ changes: [], cursor: 0, has_more: false, reset_required: false }),
      });
      return;
    }
    if (request.action === 'apply') {
      applyCalls += 1;
      const operationId = String(request.operation_id ?? '');
      applyRequests.push({ operation_id: operationId, changes: request.changes });
      // Simulate the server committing the operation while the response is lost.
      // A retry with the same idempotency key must return the receipt, not commit again.
      if (!committedOperationIds.has(operationId)) {
        committedOperationIds.add(operationId);
        committedOperations += 1;
      }
      if (applyCalls === 1) {
        await route.abort('internetdisconnected');
        firstApplyAborted();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          result: {
            status: 'applied',
            operation_id: operationId,
            records: [{ record_key: 'journals', version: 2 }],
          },
        }),
      });
      return;
    }
    await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'unexpected test action' }) });
  });

  await page.context().setOffline(false);
  await firstApplyAbort;
  // The first request deliberately loses its response. Trigger a fresh online
  // event after that cycle has unwound instead of waiting for the 30s poll.
  await page.waitForTimeout(100);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => (await readSyncState(page)).outbox.status, { timeout: 15_000 }).toBe('synced');

  const afterRecovery = await readSyncState(page);
  expect(afterRecovery.record.data).toEqual(journalData);
  expect(afterRecovery.record.remoteVersion).toBe(2);
  expect(afterRecovery.outbox.syncedAt).toBeTruthy();
  expect(pullCalls).toBeGreaterThan(0);
  expect(applyCalls).toBeGreaterThanOrEqual(2);
  expect(applyRequests[0].operation_id).toBeTruthy();
  expect(applyRequests[1].operation_id).toBe(applyRequests[0].operation_id);
  expect(applyRequests[1].changes).toEqual(applyRequests[0].changes);
  expect(committedOperations).toBe(1);
  expect(pageErrors).toEqual([]);
});


test('a newer local edit made during an in-flight batch survives acknowledgement and uses the acknowledged server version', async ({ page }) => {
  test.setTimeout(120_000);
  await enterOfflineDashboard(page);
  // Force a real offline -> online transition so the app's online listener starts sync.
  await page.context().setOffline(true);
  await seedPendingSyncChange(page);

  let applyStarted!: () => void;
  const firstApplyStarted = new Promise<void>((resolve) => { applyStarted = resolve; });
  let releaseFirstApply!: () => void;
  const firstApplyGate = new Promise<void>((resolve) => { releaseFirstApply = resolve; });
  const applyRequests: Array<{ operation_id: string; changes: any[] }> = [];
  let applyCalls = 0;

  await page.route(API_PATTERN, async (route) => {
    const request = route.request().postDataJSON() as {
      action?: string;
      operation_id?: string;
      changes?: any[];
    };
    if (request.action === 'pull') {
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ changes: [], cursor: 0, has_more: false, reset_required: false }),
      });
      return;
    }
    if (request.action === 'apply') {
      applyCalls += 1;
      applyRequests.push({ operation_id: String(request.operation_id ?? ''), changes: request.changes ?? [] });
      if (applyCalls === 1) {
        applyStarted();
        await firstApplyGate;
      }
      const version = applyCalls === 1 ? 2 : 3;
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({
          result: {
            status: 'applied',
            operation_id: request.operation_id,
            records: [{ record_key: 'journals', version }],
          },
        }),
      });
      return;
    }
    await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'unexpected test action' }) });
  });

  // Trigger the first sync by restoring connectivity; the request remains in flight.
  await page.context().setOffline(false);
  await firstApplyStarted;

  // Make a genuine user edit through the accounting journal composer while
  // the first immutable sync batch is still awaiting its acknowledgement.
  const originalOutboxRevision = (await readSyncState(page)).outbox.localRevision;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'ثبت سند یا فاکتور جدید' }).click();
  await page.getByRole('button', { name: 'ثبت سند حسابداری' }).click();
  const description = 'newer edit created while first batch is in flight';
  await page.getByPlaceholder(/شرح کامل رویداد مالی/).fill(description);
  await page.getByRole('button', { name: 'ثبت سند مرکب' }).click();
  await expect(page.getByText(/سند .* ثبت شد/)).toBeVisible();

  await expect.poll(async () => {
    const state = await readSyncState(page);
    return state.record?.data?.length ?? 0;
  }, { timeout: 30_000 }).toBe(2);
  const newerJournalData = (await readSyncState(page)).record.data;
  expect(newerJournalData).toHaveLength(2);
  expect(newerJournalData[0].description).toBe(description);
  expect(newerJournalData[0].debit).toBeGreaterThan(0);

  // The first request contains the original immutable revision, not the new edit.
  const firstJournalChange = applyRequests[0].changes.find((change) => change.record_key === 'journals');
  expect(firstJournalChange).toBeTruthy();
  expect(firstJournalChange.data).toEqual(journalData);
  releaseFirstApply();

  // The acknowledgement must leave the newer row pending and advance its expected version.
  await expect.poll(async () => {
    const state = await readSyncState(page);
    return { status: state.outbox.status, expectedVersion: state.outbox.expectedVersion };
  }, { timeout: 30_000 }).toEqual({ status: 'pending', expectedVersion: 2 });

  const afterFirstAck = await readSyncState(page);
  expect(afterFirstAck.record.data).toEqual(newerJournalData);
  expect(afterFirstAck.record.remoteVersion).toBe(2);
  expect(afterFirstAck.outbox.data).toEqual(newerJournalData);
  expect(afterFirstAck.outbox.localRevision).toBeGreaterThan(originalOutboxRevision);

  // Start a distinct second cycle only after the first batch has been fully acknowledged.
  // This prevents a queued online event from racing the first cycle's completion.
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await expect.poll(() => applyCalls, { timeout: 45_000 }).toBeGreaterThanOrEqual(2);
  expect(applyRequests[1].operation_id).not.toBe(applyRequests[0].operation_id);
  const secondJournalChange = applyRequests[1].changes.find((change) => change.record_key === 'journals');
  expect(secondJournalChange).toBeTruthy();
  expect(secondJournalChange.expected_version).toBe(2);
  expect(secondJournalChange.data).toEqual(newerJournalData);
  await expect.poll(async () => (await readSyncState(page)).outbox.status, { timeout: 30_000 }).toBe('synced');

  const finalState = await readSyncState(page);
  expect(finalState.record.data).toEqual(newerJournalData);
  expect(finalState.record.remoteVersion).toBe(3);
  // The UI may persist additional bookkeeping revisions during the final
  // cycle. The acknowledged edit must remain at least as new as its pending revision.
  expect(finalState.outbox.localRevision).toBeGreaterThanOrEqual(afterFirstAck.outbox.localRevision);
});


test('replays a persisted P2P conflict-resolution intent from IndexedDB after app reload', async ({ page }) => {
  test.setTimeout(90_000);
  await enterOfflineDashboard(page);

  const conflictId = 'e2e-p2p-resolution-restart';
  const recordKey = 'journals';
  const localPayload = journalData;
  const chosenPayload = [{
    ...journalData[0],
    description: 'remote choice replayed after browser restart',
    debit: 240,
  }];

  // Seed the durable peer journal exactly as it would look if the browser
  // stopped after persisting the user's choice but before finalization.
  await page.evaluate(async ({ conflictId, recordKey, localPayload, chosenPayload }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-peer-operation-journal-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!db.objectStoreNames.contains('conflicts')) {
      db.close();
      throw new Error('Peer conflict store was not initialized by the application');
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('conflicts', 'readwrite');
      tx.objectStore('conflicts').put({
        id: conflictId,
        operationId: null,
        originDeviceId: 'unknown',
        recordKey,
        detectedAt: new Date().toISOString(),
        localPayload,
        remotePayload: chosenPayload,
        status: 'resolving',
        resolution: {
          choice: 'remote',
          chosenPayload,
          startedAt: new Date().toISOString(),
        },
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Peer conflict fixture transaction aborted'));
    });
    db.close();
  }, { conflictId, recordKey, localPayload, chosenPayload });

  // Persist the offline device session as it would exist on a returning device.
  // The dashboard entry button only establishes the current UI session; without
  // this durable session fixture, reload correctly returns to the welcome screen.
  await page.evaluate(() => {
    localStorage.setItem('hesab_shared_session_v1', JSON.stringify({
      token: 'playwright-isolated-session',
      expiresAt: '2099-12-31T23:59:59.000Z',
      deviceId: 'mehran_mobile',
      deviceLabel: 'موبایل مهران',
    }));
  });

  // Reload is the crash/restart boundary. The offline-entry gate may be shown
  // again in an isolated browser context; pass through it before asserting recovery.
  await page.reload();
  const offlineEntry = page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' });
  if (await offlineEntry.isVisible({ timeout: 5_000 }).catch(() => false)) await offlineEntry.click();
  // Wait for the durable recovery saga itself, not a dashboard-specific heading.
  // The intent is finalized only after its selected payload has been committed.
  await expect.poll(async () => page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-peer-operation-journal-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const status = await new Promise<string | undefined>((resolve, reject) => {
      const tx = db.transaction('conflicts', 'readonly');
      const request = tx.objectStore('conflicts').get(id);
      request.onsuccess = () => resolve(request.result?.status);
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => db.close();
    });
    return status;
  }, conflictId), { timeout: 30_000 }).toBe('resolved');

  const recovered = await page.evaluate(async (id) => {
    const peerDb = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-peer-operation-journal-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const localDb = await (window as any).__openLocalDatabase();
    const result = await new Promise<{ conflict: any; record: any }>((resolve, reject) => {
      const tx = peerDb.transaction('conflicts', 'readonly');
      const request = tx.objectStore('conflicts').get(id);
      request.onsuccess = () => {
        const conflict = request.result;
        const localTx = localDb.transaction('records', 'readonly');
        const recordRequest = localTx.objectStore('records').get('journals');
        localTx.oncomplete = () => resolve({ conflict, record: recordRequest.result });
        localTx.onerror = () => reject(localTx.error);
      };
      request.onerror = () => reject(request.error);
    });
    peerDb.close();
    localDb.close();
    return result;
  }, conflictId);

  expect(recovered.conflict.status).toBe('resolved');
  expect(recovered.conflict.resolution.choice).toBe('remote');
  expect(recovered.conflict.resolution.completedAt).toBeTruthy();
  expect(recovered.record.data).toEqual(chosenPayload);
  await expect.poll(
    () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), 'billion_hesab_journals_v2'),
  ).toEqual(chosenPayload);
});
