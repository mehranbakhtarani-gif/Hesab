import { test, expect, type Page } from '@playwright/test';

const JOURNALS_KEY = 'billion_hesab_journals_v2';
const DATABASE_NAME = 'billion_hesab_vault_v1';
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
  await page.addInitScript(({ key, initialJournals }) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify(initialJournals));
    }
  }, { key: JOURNALS_KEY, initialJournals: baselineLocalData });
  await page.goto('/');
  await expect(page.locator('#root .warehouse-app-shell').first()).toBeVisible({ timeout: 30_000 });
}

async function seedPeerConflict(page: Page, options: {
  id: string;
  localPayload: unknown;
  remotePayload: unknown;
}) {
  await page.evaluate(async ({ id, localPayload, remotePayload }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('billion_hesab_vault_v1', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('state_kv')) db.createObjectStore('state_kv', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('auto_snapshots')) db.createObjectStore('auto_snapshots', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('mesh_identity')) db.createObjectStore('mesh_identity', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('mesh_challenges')) db.createObjectStore('mesh_challenges', { keyPath: 'challengeId' });
        if (!db.objectStoreNames.contains('mesh_peers')) db.createObjectStore('mesh_peers', { keyPath: 'deviceId' });
        if (!db.objectStoreNames.contains('mesh_conflicts')) db.createObjectStore('mesh_conflicts', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('mesh_conflicts', 'readwrite');
      tx.objectStore('mesh_conflicts').put({
        id,
        storageKey: 'billion_hesab_journals_v2',
        fromDeviceId: 'ehsan_mobile',
        fromName: 'ehsan_mobile',
        sentAt: new Date().toISOString(),
        detectedAt: new Date().toISOString(),
        localPayload,
        remotePayload,
        status: 'open',
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('P2P conflict fixture transaction aborted'));
    });
    db.close();
  }, options);
}

async function openP2PConflictReview(page: Page) {
  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'کنترل و سیستم' }).click();
  await sidebar.getByRole('button', { name: 'تنظیمات سیستم', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'تنظیمات کاربری، شرکت و فاکتور' });
  await expect(settings).toBeVisible();
  await settings.getByRole('button', { name: 'همگام‌سازی P2P، آفلاین و سیستم' }).click();
  await expect(settings.getByText('تعارض‌های همگام‌سازی P2P')).toBeVisible();
  return settings;
}

async function readPeerConflict(page: Page, id: string) {
  return page.evaluate(async (conflictId) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('billion_hesab_vault_v1', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const row = await new Promise<any>((resolve, reject) => {
      const tx = db.transaction('mesh_conflicts', 'readonly');
      const request = tx.objectStore('mesh_conflicts').get(conflictId);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => db.close();
    });
    return row;
  }, id);
}

test('P2P conflict review preserves the local journal version when explicitly selected', async ({ page }) => {
  test.setTimeout(90_000);
  await enterOfflineDashboard(page);
  await seedPeerConflict(page, {
    id: 'e2e-keep-local',
    localPayload: baselineLocalData,
    remotePayload: [makeJournal('remote-journal', 'remote-version')],
  });
  await page.reload();

  const settings = await openP2PConflictReview(page);
  await expect(settings.getByRole('button', { name: 'حفظ نسخه محلی' })).toBeVisible();
  await settings.getByRole('button', { name: 'حفظ نسخه محلی' }).click();
  await expect(settings.getByText('تعارض بازی برای بررسی ثبت نشده است.')).toBeVisible();

  const conflict = await readPeerConflict(page, 'e2e-keep-local');
  expect(conflict).toMatchObject({ status: 'resolved', resolution: 'local' });
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), JOURNALS_KEY))
    .toEqual(baselineLocalData);
});

test('P2P conflict review applies a selected remote tombstone and records the decision', async ({ page }) => {
  test.setTimeout(90_000);
  await enterOfflineDashboard(page);
  await seedPeerConflict(page, {
    id: 'e2e-accept-remote-delete',
    localPayload: baselineLocalData,
    remotePayload: { payload: [], deletedRecords: [makeJournal('local-journal', 'local-version')] },
  });
  await page.reload();

  const settings = await openP2PConflictReview(page);
  await expect(settings.getByText(/حذف همتا قطعی است/)).toBeVisible();
  await settings.getByRole('button', { name: 'اعمال نسخه همتا' }).click();
  await expect(settings.getByText('تعارض بازی برای بررسی ثبت نشده است.')).toBeVisible();

  const conflict = await readPeerConflict(page, 'e2e-accept-remote-delete');
  expect(conflict).toMatchObject({ status: 'resolved', resolution: 'remote' });
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), JOURNALS_KEY))
    .toEqual([]);
});

test('durable P2P conflict review retains the latest local edit across reload', async ({ page }) => {
  test.setTimeout(90_000);
  const latestData = [makeJournal('journal-race', 'latest-local-edit')];
  const remoteData = [makeJournal('journal-race', 'remote-version')];

  await enterOfflineDashboard(page);
  await seedPeerConflict(page, {
    id: 'e2e-latest-local-edit',
    localPayload: latestData,
    remotePayload: remoteData,
  });
  await page.reload();

  const settings = await openP2PConflictReview(page);
  await expect(settings.getByRole('button', { name: 'حفظ نسخه محلی' })).toBeVisible();
  const conflict = await readPeerConflict(page, 'e2e-latest-local-edit');
  expect(conflict).toMatchObject({
    status: 'open',
    localPayload: latestData,
    remotePayload: remoteData,
  });
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), JOURNALS_KEY))
    .toEqual(baselineLocalData);
});
