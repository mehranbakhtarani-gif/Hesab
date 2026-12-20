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
  }, baselineLocalData);
  await page.goto('/');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  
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
  // The remote tombstone can trigger more than one shell navigation. Poll
  // both persistence layers together and treat transient destroyed contexts as
  // an incomplete observation rather than a test failure.
  await expect.poll(async () => {
    try {
      const journals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), JOURNALS_KEY);
      const state = await readConflictState(page, 'e2e-accept-remote-delete');
      return { journals, ...state };
    } catch {
      return null;
    }
  }, { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toMatchObject({
    journals: [],
    conflict: { status: 'resolved' },
    record: { data: null, deleted: true, remoteVersion: 2 },
  });
});


test('durable conflict review retains the latest local edit across reload', async ({ page }) => {
  test.setTimeout(90_000);
  const latestData = [makeJournal('journal-race', 'latest-local-edit')];
  const remoteData = [makeJournal('journal-race', 'remote-version')];

  await enterOfflineDashboard(page);
  await seedConflict(page, {
    id: 'e2e-latest-local-edit',
    localData: latestData,
    remoteData,
  });
  await page.reload();

  const panel = page.getByRole('region', { name: 'تعارض‌های همگام‌سازی' });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toContainText('latest-local-edit');
  await expect(panel).toContainText('remote-version');

  const state = await readConflictState(page, 'e2e-latest-local-edit');
  expect(state.conflict.status).toBe('open');
  expect(state.conflict.localData).toEqual(latestData);
  expect(state.conflict.remoteData).toEqual(remoteData);
  expect(state.record.data).toEqual(latestData);
});
