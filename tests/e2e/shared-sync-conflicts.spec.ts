import { test, expect, type Page } from '@playwright/test';

const JOURNALS_KEY = 'billion_hesab_journals_v2';
const DATABASE_NAME = 'hesab-local-first-v1';
const makeJournal = (id: string, marker: string) => ({
  id,
  docNumber: `E2E-${id}`,
  date: '2026-12-19',
  description: marker,
  accountCode: '1001',
  accountName: 'صندوق',
  debit: 100,
  credit: 0,
  status: 'قطعی' as const,
  marker,
  lineItems: [],
});
const baselineLocalData = [makeJournal('local-journal', 'local-version')];

async function enterOfflineDashboard(page: Page) {
  await page.addInitScript((initialJournals) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    if (localStorage.getItem('billion_hesab_journals_v2') === null) {
      localStorage.setItem('billion_hesab_journals_v2', JSON.stringify(initialJournals));
    }
    (window as any).__openLocalDatabase = () => new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 10);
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
  }, baselineLocalData);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  // The dashboard heading differs across app shells; subsequent assertions target the actual conflict UI.
}

async function seedConflict(page: Page, options: { id: string; localData: unknown; remoteData: unknown; remoteDeleted?: boolean }) {
  await page.evaluate(async ({ id, localData, remoteData, remoteDeleted }) => {
    const db = await (window as any).__openLocalDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['records', 'meta'], 'readwrite');
      tx.objectStore('records').put({
        key: 'journals',
        data: localData,
        updatedAt: new Date().toISOString(),
        revision: 1,
        remoteVersion: 1,
        deleted: false,
      });
      tx.objectStore('meta').put({
        key: `syncConflict:${id}`,
        value: {
          id,
          recordKey: 'journals',
          localData,
          localDeleted: false,
          remoteData,
          remoteVersion: 2,
          remoteDeleted: Boolean(remoteDeleted),
          remoteDevice: 'ehsan_mobile',
          createdAt: new Date().toISOString(),
          status: 'open',
        },
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Conflict fixture transaction aborted'));
    });
    db.close();
  }, options);
}

async function readConflictState(page: Page, id: string) {
  return page.evaluate(async (conflictId) => {
    const db = await (window as any).__openLocalDatabase();
    const result = await new Promise<{ conflict: any; record: any }>((resolve, reject) => {
      const tx = db.transaction(['records', 'meta'], 'readonly');
      const conflictRequest = tx.objectStore('meta').get(`syncConflict:${conflictId}`);
      const recordRequest = tx.objectStore('records').get('journals');
      tx.oncomplete = () => resolve({ conflict: conflictRequest.result?.value, record: recordRequest.result });
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return result;
  }, id);
}

test('sync conflict panel preserves the local journal version when explicitly selected', async ({ page }) => {
  test.setTimeout(90_000);
  const localData = baselineLocalData;
  const remoteData = [makeJournal('remote-journal', 'remote-version')];

  await enterOfflineDashboard(page);
  await seedConflict(page, { id: 'e2e-keep-local', localData, remoteData });
  await page.reload();

  const panel = page.getByRole('region', { name: 'تعارض‌های همگام‌سازی' });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toContainText('نسخه این دستگاه');
  await expect(panel).toContainText('نسخه مشترک');
  await expect(panel).toContainText('local-version');
  await expect(panel).toContainText('remote-version');

  await panel.getByRole('button', { name: 'نگه‌داشتن نسخه این دستگاه' }).click();
  await expect(panel).toHaveCount(0);

  const state = await readConflictState(page, 'e2e-keep-local');
  expect(state.conflict.status).toBe('resolved');
  expect(state.record.data).toEqual(localData);
  expect(state.record.deleted).toBe(false);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), JOURNALS_KEY)).toEqual(localData);
});

test('sync conflict panel applies the selected remote tombstone and marks the conflict resolved', async ({ page }) => {
  test.setTimeout(90_000);
  const localData = baselineLocalData;

  await enterOfflineDashboard(page);
  await seedConflict(page, {
    id: 'e2e-accept-remote-delete',
    localData,
    remoteData: null,
    remoteDeleted: true,
  });
  await page.reload();

  const panel = page.getByRole('region', { name: 'تعارض‌های همگام‌سازی' });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toContainText('این رکورد در نسخه مشترک حذف شده است.');

  await panel.getByRole('button', { name: 'استفاده از نسخه مشترک' }).click();
  // Accepting a remote tombstone may reload the app shell; wait for the new document before reading browser state.
  await page.waitForLoadState('load');
  await expect.poll(async () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), JOURNALS_KEY)).toEqual([]);

  // A second shell navigation can overlap the first post-delete read. Retry the
  // IndexedDB assertion across transient destroyed execution contexts.
  await expect.poll(async () => {
    try {
      return await readConflictState(page, 'e2e-accept-remote-delete');
    } catch {
      return null;
    }
  }, { timeout: 15_000, intervals: [100, 250, 500, 1000] }).toMatchObject({
    conflict: { status: 'resolved' },
    record: { data: null, deleted: true, remoteVersion: 2 },
  });
});


test('a local edit made while the sync request is in flight is captured in the resulting conflict', async ({ page }) => {
  test.setTimeout(120_000);
  const staleData = [makeJournal('journal-race', 'queued-before-flight')];
  const latestData = [makeJournal('journal-race', 'latest-edit-during-flight')];
  let signalApplyStarted!: () => void;
  let releaseApply!: () => void;
  const applyStarted = new Promise<void>((resolve) => { signalApplyStarted = resolve; });
  const applyGate = new Promise<void>((resolve) => { releaseApply = resolve; });

  await enterOfflineDashboard(page);
  await page.evaluate(async ({ staleData }) => {
    const db = await (window as any).__openLocalDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['records', 'outbox', 'meta'], 'readwrite');
      tx.objectStore('records').put({
        key: 'journals', data: staleData, updatedAt: new Date().toISOString(),
        revision: 1, remoteVersion: 1, deleted: false,
      });
      tx.objectStore('outbox').put({
        id: 'e2e-outbox-race', deviceId: 'mehran_mobile', localRevision: 1,
        recordKey: 'journals', expectedVersion: 1, data: staleData,
        deleted: false, status: 'pending', createdAt: new Date().toISOString(),
      });
      tx.objectStore('meta').put({ key: 'localRevision', value: 1 });
      tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
      tx.objectStore('meta').put({ key: 'syncCursor', value: 0 });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Sync race fixture transaction aborted'));
    });
    db.close();
    localStorage.setItem('hesab_shared_session_v1', JSON.stringify({
      token: 'playwright-isolated-session',
      expiresAt: '2099-12-31T23:59:59.000Z',
      deviceId: 'mehran_mobile',
      deviceLabel: 'موبایل مهران',
    }));
  }, { staleData });

  await page.route('https://uqoswufsvvpgmlsktwpp.supabase.co/functions/v1/hesab-shared-api', async (route) => {
    const request = route.request().postDataJSON() as { action?: string };
    if (request.action === 'pull') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ changes: [], cursor: 0, has_more: false, reset_required: false }),
      });
      return;
    }
    if (request.action === 'apply') {
      signalApplyStarted();
      await applyGate;
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'نسخه مشترک تغییر کرده است.',
          conflict: { record_key: 'journals' },
        }),
      });
      return;
    }
    if (request.action === 'snapshot') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          records: [{
            record_key: 'journals',
            record_data: [{ id: 'journal-race', marker: 'remote-version' }],
            version: 2,
            updated_by_device: 'ehsan_mobile',
            updated_at: '2026-12-19T00:00:00.000Z',
            deleted_at: null,
          }],
          latest_event_id: 0,
        }),
      });
      return;
    }
    await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'Unexpected test action' }) });
  });

  await page.reload();
  await applyStarted;
  await page.evaluate(async ({ latestData }) => {
    const db = await (window as any).__openLocalDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['records', 'outbox', 'meta'], 'readwrite');
      tx.objectStore('records').put({
        key: 'journals', data: latestData, updatedAt: new Date().toISOString(),
        revision: 2, remoteVersion: 1, deleted: false,
      });
      tx.objectStore('outbox').put({
        id: 'e2e-outbox-race', deviceId: 'mehran_mobile', localRevision: 2,
        recordKey: 'journals', expectedVersion: 1, data: latestData,
        deleted: false, status: 'pending', createdAt: new Date().toISOString(),
      });
      tx.objectStore('meta').put({ key: 'localRevision', value: 2 });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Concurrent edit fixture transaction aborted'));
    });
    db.close();
  }, { latestData });

  releaseApply();
  const panel = page.getByRole('region', { name: 'تعارض‌های همگام‌سازی' });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toContainText('latest-edit-during-flight');
  await expect(panel).not.toContainText('queued-before-flight');

  const state = await page.evaluate(async () => {
    const db = await (window as any).__openLocalDatabase();
    const result = await new Promise<{ conflict: any; outbox: any; record: any }>((resolve, reject) => {
      const tx = db.transaction(['records', 'outbox', 'meta'], 'readonly');
      const metaRequest = tx.objectStore('meta').getAll();
      const outboxRequest = tx.objectStore('outbox').get('e2e-outbox-race');
      const recordRequest = tx.objectStore('records').get('journals');
      tx.oncomplete = () => {
        const conflictRow = metaRequest.result.find((row: { key: string }) => row.key.startsWith('syncConflict:'));
        resolve({
          conflict: conflictRow?.value,
          outbox: outboxRequest.result,
          record: recordRequest.result,
        });
      };
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return result;
  });
  expect(state.conflict.status).toBe('open');
  expect(state.conflict.localData).toEqual(latestData);
  expect(state.conflict.remoteData).toEqual([{ id: 'journal-race', marker: 'remote-version' }]);
  expect(state.outbox.status).toBe('conflict');
  expect(state.record.data).toEqual(latestData);
});
