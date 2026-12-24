import { test, expect } from '@playwright/test';

test('shared accounting writes commit locally while the browser is offline', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });

  await context.setOffline(true);
  const key = 'billion_hesab_journals_v2';
  const journal = {
    id: 'e2e-offline-durable-journal',
    docNumber: 'E2E-OFFLINE-DURABLE',
    date: '1405/09/30',
    description: 'ثبت محلی بدون شبکه',
    accountCode: '1001',
    accountName: 'صندوق',
    debit: 420000,
    credit: 420000,
    status: 'قطعی',
  };

  const result = await page.evaluate(async ({ key, journal }) => {
    const saveStored = (window as Window & {
      __hesabTestSaveStored?: (storageKey: string, value: unknown) => Promise<void>;
    }).__hesabTestSaveStored;
    if (!saveStored) throw new Error('Local-first test hook is unavailable');
    await saveStored(key, [journal]);

    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction(['records', 'outbox'], 'readonly');
      const read = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const [records, outbox] = await Promise.all([
        read(tx.objectStore('records').get('journals')),
        read(tx.objectStore('outbox').getAll()),
      ]);
      return {
        canonical: (records as { data?: unknown[] } | undefined)?.data ?? null,
        outbox: (outbox as Array<{ recordKey: string; data: unknown[]; status: string }>).filter(
          (row) => row.recordKey === 'journals' && row.data?.some((item: any) => item.id === journal.id),
        ),
        mirror: JSON.parse(localStorage.getItem(key) || 'null'),
      };
    } finally {
      db.close();
    }
  }, { key, journal });

  expect(result.canonical).toEqual([expect.objectContaining({ id: journal.id, debit: 420000, credit: 420000 })]);
  expect(result.mirror).toEqual([expect.objectContaining({ id: journal.id })]);
  expect(result.outbox.length).toBeGreaterThan(0);
  expect(result.outbox.every((row) => row.status === 'pending')).toBe(true);
  await context.setOffline(false);
});
