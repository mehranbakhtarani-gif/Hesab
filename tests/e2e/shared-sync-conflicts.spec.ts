import { test, expect, type Page } from '@playwright/test';

const JOURNALS_KEY = 'billion_hesab_journals_v2';
const DATABASE_NAME = 'hesab-local-first-v1';

async function enterOfflineDashboard(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([{ id: 'local-journal', marker: 'local-version' }]));
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
}

async function seedConflict(page: Page, options: { id: string; localData: unknown; remoteData: unknown; remoteDeleted?: boolean }) {
  await page.evaluate(async ({ id, localData, remoteData, remoteDeleted }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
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
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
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
  const localData = [{ id: 'local-journal', marker: 'local-version' }];
  const remoteData = [{ id: 'remote-journal', marker: 'remote-version' }];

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
  const localData = [{ id: 'local-journal', marker: 'local-version' }];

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
  await expect.poll(async () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), JOURNALS_KEY)).toEqual([]);

  const state = await readConflictState(page, 'e2e-accept-remote-delete');
  expect(state.conflict.status).toBe('resolved');
  expect(state.record.data).toBeNull();
  expect(state.record.deleted).toBe(true);
  expect(state.record.remoteVersion).toBe(2);
});
