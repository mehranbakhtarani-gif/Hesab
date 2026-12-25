import { test, expect, type Page } from '@playwright/test';

const DATABASE = 'hesab-local-first-v1';
const JOURNAL_KEY = 'billion_hesab_journals_v2';
const INVOICE_KEY = 'billion_hesab_invoices_v2';

async function seedCanonicalRecord(
  page: Page,
  input: { storageKey: string; recordKey: string; data: unknown; deleted: boolean; revision: number },
) {
  await page.addInitScript(async ({ database, ...seed }) => {
    localStorage.setItem('__hesab_phase3_seed_started', '1');
    const request = indexedDB.open(database, 3);
    await new Promise<void>((resolve, reject) => {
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
        if (!db.objectStoreNames.contains('syncBatches')) {
          const store = db.createObjectStore('syncBatches', { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('peerPublications')) {
          const store = db.createObjectStore('peerPublications', { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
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
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Phase 3 seed transaction aborted')); };
      };
    });
    localStorage.setItem('__hesab_phase3_seed_ready', '1');
  }, { database: DATABASE, ...input });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_phase3_seed_ready'))).toBe('1');
}

async function enterOfflineDashboard(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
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

  await page.addInitScript(({ key }) => localStorage.removeItem(key), { key: JOURNAL_KEY });
  await seedCanonicalRecord(page, {
    storageKey: JOURNAL_KEY,
    recordKey: 'journals',
    data: journals,
    deleted: false,
    revision: 7,
  });
  await enterOfflineDashboard(page);

  const recovered = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), JOURNAL_KEY);
  expect(recovered).toEqual(journals);
  const canonical = await readCanonicalRecord(page, 'journals');
  expect(canonical).toMatchObject({ revision: 7, remoteVersion: 0, deleted: false, data: journals });
  await expect(page.getByText('PHASE3-RECOVERY-001')).toBeVisible();
});

test('startup preserves a canonical tombstone when a stale populated localStorage mirror remains', async ({ page }) => {
  test.setTimeout(90_000);
  const staleInvoices = [{
    id: 'phase3-stale-invoice',
    invoiceNumber: 'PHASE3-STALE-001',
    amount: 990000,
    status: 'نیازمند اقدام',
  }];

  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: INVOICE_KEY,
    value: staleInvoices,
  });
  await seedCanonicalRecord(page, {
    storageKey: INVOICE_KEY,
    recordKey: 'invoices',
    data: staleInvoices,
    deleted: true,
    revision: 9,
  });
  await enterOfflineDashboard(page);

  const mirrorAfterStartup = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), INVOICE_KEY);
  expect(mirrorAfterStartup).toEqual(staleInvoices);
  const canonical = await readCanonicalRecord(page, 'invoices');
  expect(canonical).toMatchObject({ revision: 9, deleted: true, data: staleInvoices });
  await expect(page.getByText('PHASE3-STALE-001')).toHaveCount(0);
});
