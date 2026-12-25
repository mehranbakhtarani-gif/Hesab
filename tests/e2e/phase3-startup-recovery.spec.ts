import { test, expect, type Page } from '@playwright/test';

const DATABASE = 'hesab-local-first-v1';
const JOURNAL_KEY = 'billion_hesab_journals_v2';
const INVOICE_KEY = 'billion_hesab_invoices_v2';

async function enterOfflineDashboard(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
}

async function seedCanonicalRecord(
  page: Page,
  input: { storageKey: string; recordKey: string; data: unknown; deleted: boolean; revision: number },
) {
  await page.evaluate(async ({ database, ...seed }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['records', 'meta'], 'readwrite');
        tx.objectStore('records').put({
          key: seed.recordKey,
          data: seed.data,
          updatedAt: '2026-12-25T10:00:00.000Z',
          revision: seed.revision,
          remoteVersion: 0,
          deleted: seed.deleted,
        });
        tx.objectStore('meta').put({ key: 'localRevision', value: seed.revision });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Phase 3 seed transaction aborted'));
      });
    } finally {
      db.close();
    }
    if (seed.storageKey === 'billion_hesab_journals_v2') localStorage.removeItem(seed.storageKey);
    else localStorage.setItem(seed.storageKey, JSON.stringify(seed.data));
  }, { database: DATABASE, ...input });
}

async function removeCanonicalRecord(page: Page, recordKey: string) {
  await page.evaluate(async ({ database, key }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['records', 'meta'], 'readwrite');
        tx.objectStore('records').delete(key);
        tx.objectStore('meta').delete('localRevision');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Canonical record removal aborted'));
      });
    } finally {
      db.close();
    }
  }, { database: DATABASE, key: recordKey });
}

async function clearLegacyVaultMirror(page: Page) {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('billion_hesab_vault_v1', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains('state_kv')) return;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('state_kv', 'readwrite');
        tx.objectStore('state_kv').clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Legacy vault cleanup aborted'));
      });
    } finally {
      db.close();
    }
  });
}

async function readCanonicalRecord(page: Page, recordKey: string) {
  return page.evaluate(async ({ database, key }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<any>((resolve, reject) => {
        const tx = db.transaction('records', 'readonly');
        const request = tx.objectStore('records').get(key);
        tx.oncomplete = () => resolve(request.result ?? null);
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }, { database: DATABASE, key: recordKey });
}

test('startup restores a missing localStorage mirror from canonical IndexedDB before workspace hydration', async ({ page }) => {
  test.setTimeout(90_000);
  const journals = [{
    id: 'phase3-startup-recovery-journal',
    docNumber: 'PHASE3-RECOVERY-001',
    date: '1405/09/30',
    description: 'بازیابی پس از حذف mirror',
    accountCode: '1001',
    accountName: 'صندوق',
    debit: 725000,
    credit: 725000,
    status: 'قطعی',
  }];

  await enterOfflineDashboard(page);
  await seedCanonicalRecord(page, {
    storageKey: JOURNAL_KEY,
    recordKey: 'journals',
    data: journals,
    deleted: false,
    revision: 7,
  });
  await clearLegacyVaultMirror(page);
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const recovered = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), JOURNAL_KEY);
  expect(recovered).toEqual(journals);
  const canonical = await readCanonicalRecord(page, 'journals');
  expect(canonical).toMatchObject({ revision: 7, remoteVersion: 0, deleted: false, data: journals });
});

test('startup preserves a canonical tombstone when a stale populated localStorage mirror remains', async ({ page }) => {
  test.setTimeout(90_000);
  const staleInvoices = [{
    id: 'phase3-stale-invoice',
    invoiceNumber: 'PHASE3-STALE-001',
    amount: 990000,
    status: 'نیازمند اقدام',
  }];

  await enterOfflineDashboard(page);
  await seedCanonicalRecord(page, {
    storageKey: INVOICE_KEY,
    recordKey: 'invoices',
    data: staleInvoices,
    deleted: true,
    revision: 9,
  });
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const mirrorAfterStartup = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), INVOICE_KEY);
  expect(mirrorAfterStartup).toEqual(staleInvoices);
  const canonical = await readCanonicalRecord(page, 'invoices');
  expect(canonical).toMatchObject({ revision: 9, deleted: true, data: staleInvoices });
  await expect(page.getByText('PHASE3-STALE-001')).toHaveCount(0);
});


test('startup migrates a legacy-only localStorage record into canonical IndexedDB before hydration', async ({ page }) => {
  test.setTimeout(90_000);
  const legacyJournals = [{
    id: 'phase3-legacy-only-journal',
    docNumber: 'PHASE3-MIGRATION-001',
    date: '1405/09/30',
    description: 'مهاجرت داده قدیمی به ذخیره‌سازی پایدار',
    accountCode: '1001',
    accountName: 'صندوق',
    debit: 410000,
    credit: 410000,
    status: 'قطعی',
  }];

  await enterOfflineDashboard(page);
  await removeCanonicalRecord(page, 'journals');
  await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: JOURNAL_KEY,
    value: legacyJournals,
  });
  await clearLegacyVaultMirror(page);
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const canonical = await readCanonicalRecord(page, 'journals');
  expect(canonical).toMatchObject({ data: legacyJournals, revision: 1 });
  // Legacy seeding stores deleted as an omitted field; absence is the canonical non-tombstone state.
  expect(canonical.deleted).not.toBe(true);
  const compatibilityMirror = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), JOURNAL_KEY);
  expect(compatibilityMirror).toEqual(legacyJournals);
});
