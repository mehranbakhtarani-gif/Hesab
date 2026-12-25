import { test, expect, type Page } from '@playwright/test';
import { DEFAULT_COMPANY_SETTINGS, DEFAULT_INVOICE_SETTINGS } from '../../src/data/accountingData';

const invoiceStorageKey = 'billion_hesab_invoices_v2';
const journalStorageKey = 'billion_hesab_journals_v2';
const abortFlag = '__hesab_abort_next_records_put';

function invoice() {
  return {
    id: 'test-idb-abort-settlement',
    invoiceNumber: 'INV-TEST-IDB-ABORT-001',
    invoiceType: 'sale',
    partyName: 'مشتری آزمایشی',
    partyCode: 'TEST-IDB-001',
    partyPhone: '',
    partyEmail: '',
    partyNationalId: '',
    warehouse: 'انبار مرکزی FIFO',
    date: '۱۴۰۵/۰۱/۱۲',
    dueDate: '۱۴۰۵/۰۱/۳۰',
    subtotal: 100000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 100000,
    paidAmount: 0,
    creditAmount: 100000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'نیازمند اقدام',
    paymentTerms: 'نقدی',
    notes: 'Isolated Playwright IndexedDB abort fixture',
    items: [{
      id: 'line-test-idb-abort',
      sku: 'TEST-IDB-ABORT-SKU',
      productName: 'کالای آزمایشی',
      lotNumber: 'TEST-IDB-ABORT-LOT',
      quantity: 1,
      unit: 'عدد',
      unitPrice: 100000,
      discountPct: 0,
      vatPct: 0,
      lineTotal: 100000,
    }],
    stockPosted: false,
  };
}

async function seedAndInstallIndexedDbFailure(page: Page, options: { deviceId?: string; session?: { token: string; expiresAt: string; deviceId: string; deviceLabel: string } } = {}) {
  await page.addInitScript(async ({ invoiceKey, journalKey, flag, deviceId, session }) => {
    localStorage.setItem(invoiceKey, JSON.stringify([{
      id: 'test-idb-abort-settlement',
      invoiceNumber: 'INV-TEST-IDB-ABORT-001',
      invoiceType: 'sale',
      partyName: 'مشتری آزمایشی',
      partyCode: 'TEST-IDB-001',
      partyPhone: '',
      partyEmail: '',
      partyNationalId: '',
      warehouse: 'انبار مرکزی FIFO',
      date: '۱۴۰۵/۰۱/۱۲',
      dueDate: '۱۴۰۵/۰۱/۳۰',
      subtotal: 100000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 100000,
      paidAmount: 0,
      creditAmount: 100000,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'نیازمند اقدام',
      paymentTerms: 'نقدی',
      notes: 'Isolated Playwright IndexedDB abort fixture',
      items: [{
        id: 'line-test-idb-abort',
        sku: 'TEST-IDB-ABORT-SKU',
        productName: 'کالای آزمایشی',
        lotNumber: 'TEST-IDB-ABORT-LOT',
        quantity: 1,
        unit: 'عدد',
        unitPrice: 100000,
        discountPct: 0,
        vatPct: 0,
        lineTotal: 100000,
      }],
      stockPosted: false,
    }]));
    localStorage.setItem(journalKey, JSON.stringify([]));
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('__hesab_idb_abort_count', '0');

    const nativePut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value: unknown, key?: IDBValidKey) {
      const request = key === undefined
        ? nativePut.call(this, value)
        : nativePut.call(this, value, key);
      if (this.name === 'records' && localStorage.getItem(flag) === '1') {
        localStorage.removeItem(flag);
        localStorage.setItem('__hesab_idb_abort_count', String(
          Number(localStorage.getItem('__hesab_idb_abort_count') || '0') + 1,
        ));
        const transaction = this.transaction;
        queueMicrotask(() => {
          try { transaction.abort(); } catch { /* transaction may already have completed */ }
        });
      }
      return request;
    };

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('meta', 'readwrite');
        transaction.objectStore('meta').put({ key: 'activeSyncDeviceId', value: 'mehran_mobile' });
        transaction.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        transaction.oncomplete = () => { localStorage.setItem('__hesab_test_db_ready', '1'); db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      };
    });
    if (deviceId) {
      localStorage.setItem('hesab_shared_device_v1', deviceId);
      localStorage.setItem('hesab_local_activated_device_v1', deviceId);
    }
    if (session) localStorage.setItem('hesab_shared_session_v1', JSON.stringify(session));
  }, { invoiceKey: invoiceStorageKey, journalKey: journalStorageKey, flag: abortFlag, ...options });
}

async function openInvoices(page: Page) {
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).click();
  await expect(page.getByRole('button', { name: 'INV-TEST-IDB-ABORT-001 فاکتور فروش رسمی', exact: true })).toBeVisible();
}

async function readLocalDatabase(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = db.transaction(['records', 'outbox', 'meta'], 'readonly');
      const read = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const [records, outbox, meta] = await Promise.all([
        read(transaction.objectStore('records').getAll()),
        read(transaction.objectStore('outbox').getAll()),
        read(transaction.objectStore('meta').getAll()),
      ]);
      return { records, outbox, meta };
    } finally {
      db.close();
    }
  });
}

test('IndexedDB transaction abort rolls back invoice, journal and outbox batch', async ({ page }) => {
  await seedAndInstallIndexedDbFailure(page);
  await openInvoices(page);

  const beforeDatabase = await readLocalDatabase(page);
  const beforeInvoices = await page.evaluate((key) => localStorage.getItem(key), invoiceStorageKey);
  const beforeJournals = await page.evaluate((key) => localStorage.getItem(key), journalStorageKey);
  expect(beforeInvoices).toBeTruthy();
  expect(beforeJournals).toBe('[]');

  await page.evaluate((flag) => localStorage.setItem(flag, '1'), abortFlag);
  await page.getByRole('button', { name: 'INV-TEST-IDB-ABORT-001 فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'تسویه یکجا نقدی', exact: true }).click();

  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_idb_abort_count'))).toBe('1');
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), invoiceStorageKey)).toBe(beforeInvoices);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), journalStorageKey)).toBe(beforeJournals);

  const afterDatabase = await readLocalDatabase(page);
  expect(afterDatabase).toEqual(beforeDatabase);
  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  expect(persistedInvoices[0]).toMatchObject({ status: 'نیازمند اقدام', paidAmount: 0, creditAmount: 100000 });
  expect(persistedInvoices).toHaveLength(1);
  expect(JSON.parse(beforeJournals || '[]')).toHaveLength(0);
});


test('new journal is committed to local-first IndexedDB before success is shown', async ({ page }) => {
  test.setTimeout(90_000);
  await seedAndInstallIndexedDbFailure(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  await page.keyboard.press('F3');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('ثبت سند حسابداری مرکب')).toBeVisible();
  await dialog.getByRole('button', { name: /اجاره دفتر/ }).click();
  await expect(dialog.getByText('تراز دوبل برقرار است')).toBeVisible();
  // This test verifies the successful canonical commit path without injecting a failure.
  await dialog.getByRole('button', { name: 'ثبت سند مرکب' }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  const localJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  expect(localJournals).toHaveLength(1);
  expect(localJournals[0].debit).toBeGreaterThan(0);
  expect(localJournals[0].debit).toBe(localJournals[0].credit);

  await expect.poll(async () => {
    const db = await readLocalDatabase(page);
    const row = db.records.find((item: { key: string }) => item.key === 'journals');
    return Array.isArray(row?.data) ? row.data.length : -1;
  }).toBe(1);
  const database = await readLocalDatabase(page);
  const journalRow = database.records.find((item: { key: string }) => item.key === 'journals');
  expect(journalRow.data[0].id).toBe(localJournals[0].id);
  expect(journalRow.data[0].debit).toBe(journalRow.data[0].credit);

  const publicationIntents = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<Array<{ id: string; packet: { storageKey: string; payload: unknown } }>>((resolve, reject) => {
        const transaction = db.transaction('peerPublications', 'readonly');
        const request = transaction.objectStore('peerPublications').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
  expect(publicationIntents).toContainEqual(expect.objectContaining({
    packet: expect.objectContaining({
      storageKey: journalStorageKey,
      payload: expect.arrayContaining([expect.objectContaining({ id: localJournals[0].id })]),
    }),
  }));
});

test('failed durable journal commit keeps the form open and does not report success', async ({ page }) => {
  test.setTimeout(90_000);
  await seedAndInstallIndexedDbFailure(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const before = await readLocalDatabase(page);
  await page.keyboard.press('F3');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('ثبت سند حسابداری مرکب')).toBeVisible();
  await dialog.getByRole('button', { name: /اجاره دفتر/ }).click();
  await expect(dialog.getByText('تراز دوبل برقرار است')).toBeVisible();
  await page.evaluate((flag) => localStorage.setItem(flag, '1'), abortFlag);
  await dialog.getByRole('button', { name: 'ثبت سند مرکب' }).click();

  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_idb_abort_count'))).toBe('1');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'ثبت سند مرکب' })).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), journalStorageKey)).toBe('[]');
  const after = await readLocalDatabase(page);
  expect(after.records.find((item: { key: string }) => item.key === 'journals'))
    .toEqual(before.records.find((item: { key: string }) => item.key === 'journals'));
  expect(after.outbox).toEqual(before.outbox);
});

test('journal edits wait for durable commit and preserve the draft on IndexedDB failure', async ({ page }) => {
  test.setTimeout(90_000);
  await seedAndInstallIndexedDbFailure(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  await page.keyboard.press('F3');
  const createDialog = page.getByRole('dialog');
  await expect(createDialog.getByText('ثبت سند حسابداری مرکب')).toBeVisible();
  await createDialog.getByRole('button', { name: /اجاره دفتر/ }).click();
  await createDialog.getByRole('button', { name: 'ثبت سند مرکب' }).click();
  await expect(createDialog).toBeHidden({ timeout: 15_000 });

  await page.getByLabel('اسناد حسابداری', { exact: true }).click();
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  expect(stored).toHaveLength(1);
  const editButtonName = `ویرایش سند ${stored[0].docNumber}`;
  await page.getByRole('button', { name: editButtonName, exact: true }).click();
  const editDialog = page.getByRole('dialog');
  await expect(editDialog.getByText(`ویرایش سند مرکب ${stored[0].docNumber}`)).toBeVisible();
  const descriptionInput = editDialog.getByLabel('شرح کلی سند روزنامه *');
  await descriptionInput.fill('ویرایش پایدار شرح سند');
  await editDialog.getByRole('button', { name: 'ذخیره تغییرات سند' }).click();
  await expect(editDialog).toBeHidden({ timeout: 15_000 });

  const afterSuccess = await readLocalDatabase(page);
  const successRow = afterSuccess.records.find((item: { key: string }) => item.key === 'journals');
  expect(successRow.data[0].description).toBe('ویرایش پایدار شرح سند');
  expect(successRow.data[0].debit).toBe(successRow.data[0].credit);

  await page.getByRole('button', { name: editButtonName, exact: true }).click();
  const failedEditDialog = page.getByRole('dialog');
  await failedEditDialog.getByLabel('شرح کلی سند روزنامه *').fill('ویرایش نباید ذخیره شود');
  await page.evaluate((flag) => localStorage.setItem(flag, '1'), abortFlag);
  await failedEditDialog.getByRole('button', { name: 'ذخیره تغییرات سند' }).click();

  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_idb_abort_count'))).toBe('1');
  await expect(failedEditDialog).toBeVisible();
  await expect(failedEditDialog.locator('.animate-shake')).toBeVisible();
  await expect(failedEditDialog.getByLabel('شرح کلی سند روزنامه *')).toHaveValue('ویرایش نباید ذخیره شود');
  const afterFailure = await readLocalDatabase(page);
  const failedRow = afterFailure.records.find((item: { key: string }) => item.key === 'journals');
  expect(failedRow.data[0].description).toBe('ویرایش پایدار شرح سند');
  expect(failedRow.data[0].debit).toBe(failedRow.data[0].credit);
});

test('legacy vault mirror failure is not reported as a failed canonical business commit', async ({ page }) => {
  test.setTimeout(90_000);
  const flag = '__hesab_fail_legacy_vault_mirror';
  const targetKey = 'billion_hesab_journals_v2';
  await seedAndInstallIndexedDbFailure(page);
  await page.addInitScript(({ failureFlag, expectedKey }) => {
    const nativePut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value: unknown, key?: IDBValidKey) {
      const row = value as { key?: string } | null;
      if (
        this.name === 'state_kv' &&
        row?.key === expectedKey &&
        localStorage.getItem(failureFlag) === '1'
      ) {
        localStorage.removeItem(failureFlag);
        localStorage.setItem('__hesab_legacy_vault_failure_count', '1');
        throw new DOMException('Simulated legacy vault write failure', 'QuotaExceededError');
      }
      return key === undefined ? nativePut.call(this, value) : nativePut.call(this, value, key);
    };
  }, { failureFlag: flag, expectedKey: targetKey });

  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  await page.keyboard.press('F3');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('ثبت سند حسابداری مرکب')).toBeVisible();
  await dialog.getByRole('button', { name: /اجاره دفتر/ }).click();
  await expect(dialog.getByText('تراز دوبل برقرار است')).toBeVisible();
  // Trigger only the legacy vault write for the journals key; canonical IndexedDB
  // persistence and the compatibility localStorage mirror must still succeed.
  await page.evaluate((failureFlag) => localStorage.setItem(failureFlag, '1'), flag);
  await dialog.getByRole('button', { name: 'ثبت سند مرکب' }).click();
  await expect.poll(() => page.evaluate(() =>
    localStorage.getItem('__hesab_legacy_vault_failure_count'),
  )).toBe('1');
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  const canonical = await readLocalDatabase(page);
  const row = canonical.records.find((item: { key: string }) => item.key === 'journals');
  expect(row).toBeTruthy();
  expect(row.data).toHaveLength(1);
  expect(row.data[0].debit).toBe(row.data[0].credit);
  await expect(page.getByRole('alert').filter({
    hasText: 'ذخیرهٔ پایدار در مخزن اصلی محلی تأیید نشد',
  })).toHaveCount(0);
});

test('saveStored commits the canonical IndexedDB journal before a localStorage quota failure', async ({ page }) => {
  await seedAndInstallIndexedDbFailure(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');

  const result = await page.evaluate(async () => {
    const key = 'billion_hesab_journals_v2';
    const previous = '[{"id":"previous-local-copy"}]';
    const next = [{ id: 'save-stored-quota-commit', debit: 250, credit: 250 }];
    localStorage.setItem(key, previous);
    const nativeSetItem = Storage.prototype.setItem;
    let injected = false;
    Storage.prototype.setItem = function(storageKey: string, value: string) {
      if (this === localStorage && storageKey === key && !injected) {
        injected = true;
        throw new DOMException('Simulated localStorage quota exhaustion', 'QuotaExceededError');
      }
      return nativeSetItem.call(this, storageKey, value);
    };
    try {
      const saveStored = (window as Window & {
        __hesabTestSaveStored?: (storageKey: string, value: unknown) => Promise<void>;
      }).__hesabTestSaveStored;
      if (!saveStored) throw new Error('Playwright storage test hook was not enabled in the production build');
      await saveStored(key, next);
    } finally {
      Storage.prototype.setItem = nativeSetItem;
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<{ local: string | null; records: any[]; outbox: any[] }>((resolve, reject) => {
        const tx = db.transaction(['records', 'outbox'], 'readonly');
        const recordsRequest = tx.objectStore('records').getAll();
        const outboxRequest = tx.objectStore('outbox').getAll();
        tx.oncomplete = () => resolve({
          local: localStorage.getItem(key),
          records: recordsRequest.result,
          outbox: outboxRequest.result,
        });
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  });

  expect(result.local).toBe('[{"id":"previous-local-copy"}]');
  const journal = result.records.find((row: { key: string }) => row.key === 'journals');
  expect(journal).toBeTruthy();
  expect(journal.data).toEqual([{ id: 'save-stored-quota-commit', debit: 250, credit: 250 }]);
  expect(result.outbox.some((row: { recordKey: string; data: unknown[] }) =>
    row.recordKey === 'journals' && row.data[0]?.id === 'save-stored-quota-commit',
  )).toBe(true);
});

test('saveStored does not advance canonical revision or duplicate outbox for an unchanged value', async ({ page }) => {
  await seedAndInstallIndexedDbFailure(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');

  const result = await page.evaluate(async () => {
    const key = 'billion_hesab_journals_v2';
    const value = [{ id: 'unchanged-save-stored', debit: 75, credit: 75 }];
    const saveStored = (window as Window & {
      __hesabTestSaveStored?: (storageKey: string, value: unknown) => Promise<void>;
    }).__hesabTestSaveStored;
    if (!saveStored) throw new Error('Playwright storage test hook was not enabled in the production build');
    await saveStored(key, value);
    const readState = async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('hesab-local-first-v1');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<{ journal: any; outbox: any[]; revision: any }>((resolve, reject) => {
          const tx = db.transaction(['records', 'outbox', 'meta'], 'readonly');
          const journalRequest = tx.objectStore('records').get('journals');
          const outboxRequest = tx.objectStore('outbox').getAll();
          const revisionRequest = tx.objectStore('meta').get('localRevision');
          tx.oncomplete = () => resolve({
            journal: journalRequest.result,
            outbox: outboxRequest.result.filter((row: any) => row.recordKey === 'journals'),
            revision: revisionRequest.result?.value,
          });
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    };
    const first = await readState();
    await saveStored(key, value);
    const second = await readState();
    return { first, second };
  });

  expect(result.second.journal.data).toEqual([{ id: 'unchanged-save-stored', debit: 75, credit: 75 }]);
  expect(result.second.journal.revision).toBe(result.first.journal.revision);
  expect(result.second.revision).toBe(result.first.revision);
  expect(result.second.outbox).toHaveLength(1);
  expect(result.second.outbox[0].id).toBe(result.first.outbox[0].id);
});

test('QuotaExceededError preserves the prior local journal and exports the new IndexedDB copy', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    const key = 'billion_hesab_journals_v2';
    const quotaFlag = '__hesab_throw_journal_quota';
    const nativeSetItem = Storage.prototype.setItem;
    localStorage.setItem(key, '[]');
    localStorage.setItem(quotaFlag, '0');
    Storage.prototype.setItem = function(storageKey: string, value: string) {
      if (storageKey === key && this === localStorage && localStorage.getItem(quotaFlag) === '1') {
        nativeSetItem.call(localStorage, quotaFlag, '0');
        throw new DOMException('Simulated storage quota exhaustion', 'QuotaExceededError');
      }
      return nativeSetItem.call(this, storageKey, value);
    };
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  await page.evaluate(() => localStorage.setItem('__hesab_throw_journal_quota', '1'));
  await page.keyboard.press('F3');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('ثبت سند حسابداری مرکب')).toBeVisible();
  await dialog.getByRole('button', { name: /اجاره دفتر/ }).click();
  await expect(dialog.getByText('تراز دوبل برقرار است')).toBeVisible();
  await dialog.getByRole('button', { name: 'ثبت سند مرکب' }).click();

  await expect.poll(() => page.evaluate(() => {
    const raw = localStorage.getItem('billion_hesab_journals_v2');
    return raw;
  })).toBe('[]');

  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('billion_hesab_vault_v1', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<number>((resolve, reject) => {
        const tx = db.transaction('state_kv', 'readonly');
        const request = tx.objectStore('state_kv').get('billion_hesab_journals_v2');
        request.onsuccess = () => resolve(Array.isArray(request.result?.value) ? request.result.value.length : -1);
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => db.close();
      });
    } catch (error) {
      db.close();
      throw error;
    }
  })).toBe(1);

  // The canonical local-first database must retain the committed journal too;
  // the legacy vault mirror alone is not the authoritative business record.
  const canonicalJournal = await readLocalDatabase(page);
  const canonicalRow = canonicalJournal.records.find((item: { key: string }) => item.key === 'journals');
  expect(canonicalRow).toBeTruthy();
  expect(canonicalRow.data).toHaveLength(1);
  const canonicalEntry = canonicalRow.data[0] as {
    debit?: number;
    credit?: number;
    lineItems?: Array<{ debit: number; credit: number }>;
  };
  const canonicalDebit = canonicalEntry.lineItems?.reduce((sum, line) => sum + Number(line.debit || 0), 0)
    ?? Number(canonicalEntry.debit || 0);
  const canonicalCredit = canonicalEntry.lineItems?.reduce((sum, line) => sum + Number(line.credit || 0), 0)
    ?? Number(canonicalEntry.credit || 0);
  expect(canonicalDebit).toBeGreaterThan(0);
  expect(canonicalCredit).toBe(canonicalDebit);

  await page.reload();
  const warning = page.getByRole('alert').filter({ hasText: 'اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد' });
  await expect(warning).toBeVisible({ timeout: 30_000 });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    warning.getByRole('button', { name: 'دریافت بستهٔ بازیابی' }).click(),
  ]);
  const stream = await download.createReadStream();
  if (!stream) throw new Error('Recovery bundle download stream is unavailable');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const bundle = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const journalConflict = bundle.conflicts.find((item: { key: string }) => item.key === 'billion_hesab_journals_v2');
  expect(journalConflict).toBeTruthy();
  expect(journalConflict.localStorageRaw).toBe('[]');
  expect(journalConflict.indexedDbValue).toHaveLength(1);
  expect(journalConflict.indexedDbValue[0].description).toBe('پرداخت اجاره ماهیانه دفتر مرکزی');

  // Validate the persisted financial invariant, not merely that one row exists.
  const persistedJournal = journalConflict.indexedDbValue[0] as {
    debit?: number;
    credit?: number;
    lineItems?: Array<{ debit: number; credit: number }>;
  };
  const persistedDebit = persistedJournal.lineItems?.reduce((sum, line) => sum + Number(line.debit || 0), 0)
    ?? Number(persistedJournal.debit || 0);
  const persistedCredit = persistedJournal.lineItems?.reduce((sum, line) => sum + Number(line.credit || 0), 0)
    ?? Number(persistedJournal.credit || 0);
  expect(persistedDebit).toBeGreaterThan(0);
  expect(persistedCredit).toBeGreaterThan(0);
  expect(persistedDebit).toBe(persistedCredit);

  const afterReload = await page.evaluate(() => ({
    journals: localStorage.getItem('billion_hesab_journals_v2'),
  }));
  expect(afterReload.journals).toBe('[]');
  expect(pageErrors).toEqual([]);
});


test('local-first IndexedDB divergence blocks startup writes and exports the durable copy', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(async () => {
    const key = 'billion_hesab_journals_v2';
    localStorage.setItem(key, '[]');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 2);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('records')) {
          const records = database.createObjectStore('records', { keyPath: 'key' });
          records.createIndex('updatedAt', 'updatedAt');
          records.createIndex('revision', 'revision');
        }
        if (!database.objectStoreNames.contains('outbox')) {
          const outbox = database.createObjectStore('outbox', { keyPath: 'id' });
          outbox.createIndex('deviceId', 'deviceId');
          outbox.createIndex('localRevision', 'localRevision');
          outbox.createIndex('recordKey', 'recordKey');
          outbox.createIndex('status', 'status');
          outbox.createIndex('createdAt', 'createdAt');
          outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        }
        if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta', { keyPath: 'key' });
        if (!database.objectStoreNames.contains('syncBatches')) {
          const batches = database.createObjectStore('syncBatches', { keyPath: 'id' });
          batches.createIndex('createdAt', 'createdAt');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['records', 'meta'], 'readwrite');
        tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        tx.objectStore('records').put({
          key: 'journals',
          data: [{ id: 'durable-journal-only', date: '1405/01/01', description: 'نسخه پایدار مستقل', debit: 250000, credit: 250000, lineItems: [] }],
          updatedAt: new Date().toISOString(),
          revision: 1,
          deleted: false,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('alert').filter({ hasText: 'اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد' })).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('alert').getByRole('button', { name: 'دریافت بستهٔ بازیابی' }).click(),
  ]);
  const stream = await download.createReadStream();
  if (!stream) throw new Error('Recovery bundle download stream is unavailable');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const bundle = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const conflict = bundle.conflicts.find((item: { key: string }) => item.key === 'billion_hesab_journals_v2');
  expect(conflict).toBeTruthy();
  expect(conflict.localStorageRaw).toBe('[]');
  expect(conflict.indexedDbValue[0].id).toBe('durable-journal-only');
  expect(conflict.store).toBe('hesab-local-first-v1');
  expect(await page.evaluate(() => localStorage.getItem('billion_hesab_journals_v2'))).toBe('[]');
});

test('journal reversals wait for durable commit and do not publish on IndexedDB failure', async ({ page }) => {
  test.setTimeout(90_000);
  await seedAndInstallIndexedDbFailure(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  await page.keyboard.press('F3');
  const createDialog = page.getByRole('dialog');
  await createDialog.getByRole('button', { name: /اجاره دفتر/ }).click();
  await createDialog.getByRole('button', { name: 'ثبت سند مرکب' }).click();
  await expect(createDialog).toBeHidden({ timeout: 15_000 });

  await page.getByRole('button', { name: 'اسناد حسابداری', exact: true }).click();
  const originalJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  expect(originalJournals).toHaveLength(1);
  const original = originalJournals[0];
  const reversalButton = page.getByRole('button', { name: `سند معکوس ${original.docNumber}`, exact: true });
  await reversalButton.click();

  await expect.poll(async () => {
    const db = await readLocalDatabase(page);
    const row = db.records.find((item: { key: string }) => item.key === 'journals');
    return Array.isArray(row?.data) ? row.data.length : -1;
  }).toBe(2);
  const afterSuccess = await readLocalDatabase(page);
  const durableJournals = afterSuccess.records.find((item: { key: string }) => item.key === 'journals').data;
  expect(durableJournals).toHaveLength(2);
  expect(durableJournals[0].id).not.toBe(original.id);
  expect(durableJournals[0].description).toContain(original.docNumber);
  expect(durableJournals[0].debit).toBe(durableJournals[0].credit);
  expect(durableJournals[1].id).toBe(original.id);

  await page.evaluate((flag) => localStorage.setItem(flag, '1'), abortFlag);
  await page.getByRole('button', { name: `سند معکوس ${original.docNumber}`, exact: true }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_idb_abort_count'))).toBe('1');
  await expect(page.getByText('ثبت پایدار سند معکوس ناموفق بود؛ هیچ تغییری اعمال نشد. دوباره تلاش کنید.')).toBeVisible();
  const afterFailure = await readLocalDatabase(page);
  const finalJournals = afterFailure.records.find((item: { key: string }) => item.key === 'journals').data;
  expect(finalJournals).toHaveLength(2);
  expect(finalJournals.filter((entry: { id: string }) => entry.id === original.id)).toHaveLength(1);
});

test('an interrupted backup restore replays local settings from the durable startup journal', async ({ page }) => {
  await page.addInitScript(async () => {
    localStorage.setItem('billion_hesab_operators_v2', JSON.stringify([{ id: 'old-operator' }]));
    localStorage.setItem('billion_hesab_user_prefs_v2', JSON.stringify({ displayName: 'نسخه قبلی' }));
    localStorage.setItem('billion_hesab_role_v2', JSON.stringify('chief_accountant'));
    localStorage.setItem('billion_hesab_offline_queue_v2', JSON.stringify([{ id: 'old-queue' }]));

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('meta', 'readwrite');
        transaction.objectStore('meta').put({
          key: 'pendingBackupRestoreV1',
          value: {
            version: 1,
            createdAt: new Date().toISOString(),
            values: {
              billion_hesab_operators_v2: [{ id: 'restored-operator' }],
              billion_hesab_user_prefs_v2: { displayName: 'نسخه بازیابی‌شده' },
              billion_hesab_role_v2: 'warehouse',
              billion_hesab_offline_queue_v2: [{ id: 'restored-queue' }],
            },
          },
        });
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      };
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });

  // The application mounts after the offline-session gate is accepted.
  // Enter it first so its startup recovery effect can replay the journal;
  // then wait for the durable marker to clear before asserting hydrated data.
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect.poll(async () => {
    const database = await readLocalDatabase(page);
    return database.meta.find((entry: { key: string }) => entry.key === 'pendingBackupRestoreV1') ?? null;
  }, { timeout: 30_000 }).toBeNull();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_operators_v2') || '[]'))).toEqual([{ id: 'restored-operator' }]);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_user_prefs_v2') || '{}'))).toMatchObject({ displayName: 'نسخه بازیابی‌شده' });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_role_v2') || 'null'))).toBe('warehouse');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_offline_queue_v2') || '[]'))).toEqual([{ id: 'restored-queue' }]);

  const marker = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction('meta', 'readonly');
        const request = transaction.objectStore('meta').get('pendingBackupRestoreV1');
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  });
  expect(marker).toBeNull();
});



test('interrupted backup restore keeps its journal after a localStorage quota failure and retries on next startup', async ({ page }) => {
  await page.addInitScript(async () => {
    // addInitScript runs on every navigation; seed the interrupted restore only once.
    if (sessionStorage.getItem('__hesab_restore_quota_fixture_seeded') === '1') return;
    sessionStorage.setItem('__hesab_restore_quota_fixture_seeded', '1');

    const operatorsKey = 'billion_hesab_operators_v2';
    const prefsKey = 'billion_hesab_user_prefs_v2';
    const quotaFlag = '__hesab_restore_quota_once';
    const nativeSetItem = Storage.prototype.setItem;
    localStorage.setItem(operatorsKey, JSON.stringify([{ id: 'old-operator' }]));
    localStorage.setItem(prefsKey, JSON.stringify({ displayName: 'نسخه قبلی' }));
    localStorage.setItem(quotaFlag, '1');
    Storage.prototype.setItem = function(key: string, value: string) {
      let isRestoredPreference = false;
      if (key === prefsKey && this === localStorage) {
        try {
          isRestoredPreference = JSON.parse(value)?.displayName === 'نسخه بازیابی‌شده';
        } catch {
          // Ignore unrelated/non-JSON writes; the fault targets only the restore payload.
        }
      }
      if (isRestoredPreference && localStorage.getItem(quotaFlag) === '1') {
        nativeSetItem.call(localStorage, quotaFlag, '0');
        throw new DOMException('Simulated restore quota exhaustion', 'QuotaExceededError');
      }
      return nativeSetItem.call(this, key, value);
    };

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({
          key: 'pendingBackupRestoreV1',
          value: {
            version: 1,
            createdAt: new Date().toISOString(),
            values: {
              [operatorsKey]: [{ id: 'restored-operator' }],
              [prefsKey]: { displayName: 'نسخه بازیابی‌شده' },
            },
          },
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();

  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_restore_quota_once'))).toBe('0');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_operators_v2') || '[]')))
    .toEqual([{ id: 'restored-operator' }]);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_user_prefs_v2') || '{}')))
    .toEqual({ displayName: 'نسخه قبلی' });

  const pendingAfterFailure = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('meta', 'readonly');
        const request = tx.objectStore('meta').get('pendingBackupRestoreV1');
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  });
  expect(pendingAfterFailure).toBeTruthy();
  await expect(page.getByRole('alert').filter({ hasText: 'بازیابی تنظیمات دستگاه در localStorage معلق ماند' }))
    .toBeVisible({ timeout: 30_000 });
  // The durable marker plus the unchanged second setting prove replay stopped safely;
  // reload below verifies that the preserved journal can complete on the next startup.

  // Offline-entry state is retained in sessionStorage across reloads, so
  // startup resumes directly into the workspace and replays the pending journal.
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_operators_v2') || '[]')))
    .toEqual([{ id: 'restored-operator' }]);
  // Startup normalizes restored partial preferences with the device defaults.
  // Assert the restored identity plus stable defaults instead of rejecting valid normalized fields.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_user_prefs_v2') || '{}')))
    .toMatchObject({ displayName: 'نسخه بازیابی‌شده', language: 'fa-IR', calendar: 'jalali', currencyUnit: 'IRR' });

  const pendingAfterRetry = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('meta', 'readonly');
        const request = tx.objectStore('meta').get('pendingBackupRestoreV1');
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  });
  expect(pendingAfterRetry).toBeNull();
});

test('corrupt backup restore journal with unsupported key is preserved without overwriting local settings', async ({ page }) => {
  await page.addInitScript(async () => {
    const operatorsKey = 'billion_hesab_operators_v2';
    const prefsKey = 'billion_hesab_user_prefs_v2';
    localStorage.setItem(operatorsKey, JSON.stringify([{ id: 'keep-operator' }]));
    localStorage.setItem(prefsKey, JSON.stringify({ displayName: 'نسخه امن محلی' }));

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({
          key: 'pendingBackupRestoreV1',
          value: {
            version: 1,
            createdAt: new Date().toISOString(),
            values: {
              [operatorsKey]: [{ id: 'must-not-overwrite' }],
              'unsupported-device-secret': 'invalid',
            },
          },
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'بازیابی خودکار اطلاعات محلی ناموفق بود' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('نمای کلی مالی و تراز')).toHaveCount(0);

  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_operators_v2') || '[]')))
    .toEqual([{ id: 'keep-operator' }]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_user_prefs_v2') || '{}')))
    .toEqual({ displayName: 'نسخه امن محلی' });

  const pending = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('meta', 'readonly');
        const request = tx.objectStore('meta').get('pendingBackupRestoreV1');
        request.onsuccess = () => resolve(request.result?.value ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  });
  expect(pending).toMatchObject({
    version: 1,
    values: {
      'unsupported-device-secret': 'invalid',
    },
  });
});


test('invalid backup restore journal value is rejected before any local setting is overwritten', async ({ page }) => {
  await page.addInitScript(async () => {
    const operatorsKey = 'billion_hesab_operators_v2';
    const prefsKey = 'billion_hesab_user_prefs_v2';
    localStorage.setItem(operatorsKey, JSON.stringify([{ id: 'keep-operator' }]));
    localStorage.setItem(prefsKey, JSON.stringify({ displayName: 'نسخه امن محلی' }));

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({
          key: 'pendingBackupRestoreV1',
          value: {
            version: 1,
            createdAt: new Date().toISOString(),
            values: {
              [operatorsKey]: [{ id: 'must-not-overwrite' }],
              [prefsKey]: { displayName: BigInt(1) },
            },
          },
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'بازیابی خودکار اطلاعات محلی ناموفق بود' }))
    .toBeVisible({ timeout: 30_000 });

  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_operators_v2') || '[]')))
    .toEqual([{ id: 'keep-operator' }]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_user_prefs_v2') || '{}')))
    .toEqual({ displayName: 'نسخه امن محلی' });
});


test('matching localStorage mirror does not override canonical IndexedDB startup hydration', async ({ page }) => {
  const journalsKey = 'billion_hesab_journals_v2';
  const inventoryKey = 'billion_hesab_inventory_v2';
  const fifoLayersKey = 'billion_hesab_fifo_layers_v2';
  await page.addInitScript(async ({ journalsKey, inventoryKey, fifoLayersKey }) => {
    const canonicalJournals = [{
      id: 'canonical-journal-idb',
      docNumber: 'CANONICAL-IDB-001',
      date: '1405/01/01',
      description: 'نسخه مرجع IndexedDB',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 100,
      credit: 100,
      status: 'قطعی',
      lineItems: [],
    }];
    const staleInitialJournals = [{
      id: 'stale-react-initializer',
      docNumber: 'STALE-LOCAL-001',
      date: '1405/01/01',
      description: 'مقدار اولیه قدیمی React',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 50,
      credit: 50,
      status: 'قطعی',
      lineItems: [],
    }];
    const canonicalInventory = [{
      id: 'canonical-inventory-idb',
      sku: 'CANONICAL-SKU-IDB',
      name: 'Canonical inventory item',
      category: 'textile',
      warehouse: 'main',
      unit: 'kg',
      qtyOnHand: 5,
      reorderPoint: 1,
      fifoUnitCost: 20,
      totalValue: 100,
      lastBatchDate: '1405/01/01',
      lotNumber: 'CANONICAL-LOT',
      cartonCount: 1,
    }];
    const staleInitialInventory = [{
      ...canonicalInventory[0],
      id: 'stale-inventory-initializer',
      sku: 'STALE-SKU-LOCAL',
      qtyOnHand: 2,
      totalValue: 40,
      lotNumber: 'STALE-LOT',
    }];
    localStorage.setItem(journalsKey, JSON.stringify(canonicalJournals));
    localStorage.setItem(inventoryKey, JSON.stringify(canonicalInventory));
    localStorage.setItem(fifoLayersKey, '[]');

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('records')) {
          const records = db.createObjectStore('records', { keyPath: 'key' });
          records.createIndex('updatedAt', 'updatedAt');
          records.createIndex('revision', 'revision');
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
          outbox.createIndex('deviceId', 'deviceId');
          outbox.createIndex('localRevision', 'localRevision');
          outbox.createIndex('recordKey', 'recordKey');
          outbox.createIndex('status', 'status');
          outbox.createIndex('createdAt', 'createdAt');
          outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('syncBatches')) {
          const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
          batches.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('peerPublications')) {
          const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
          publications.createIndex('createdAt', 'createdAt');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('records', 'readwrite');
        const records = tx.objectStore('records');
        const updatedAt = new Date().toISOString();
        records.put({ key: 'journals', data: canonicalJournals, updatedAt, revision: 1, deleted: false });
        records.put({ key: 'inventory', data: canonicalInventory, updatedAt, revision: 1, deleted: false });
        records.put({ key: 'fifoLayers', data: [], updatedAt, revision: 1, deleted: false });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });

    // React's synchronous initializer sees stale compatibility values once;
    // startup recovery then sees mirrors equal to canonical IndexedDB rows.
    const nativeGetItem = Storage.prototype.getItem;
    const firstReads = new Set([journalsKey, inventoryKey]);
    Storage.prototype.getItem = function(storageKey: string) {
      if (this === localStorage && firstReads.has(storageKey)) {
        firstReads.delete(storageKey);
        return JSON.stringify(storageKey === journalsKey ? staleInitialJournals : staleInitialInventory);
      }
      return nativeGetItem.call(this, storageKey);
    };
  }, { journalsKey, inventoryKey, fifoLayersKey });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const database = await readLocalDatabase(page);
  const fifoRow = database.records.find((row: { key: string }) => row.key === 'fifoLayers');
  expect(fifoRow.data).toEqual(expect.arrayContaining([
    expect.objectContaining({ sku: 'CANONICAL-SKU-IDB', remainingQty: 5, unitCost: 20 }),
  ]));

  await page.getByLabel('اسناد حسابداری', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'CANONICAL-IDB-001', exact: true })).toBeVisible();
  await expect(page.getByText('STALE-LOCAL-001')).toHaveCount(0);
  await expect(page.getByText(/کلید بین localStorage و IndexedDB اختلاف دارد/)).toHaveCount(0);
});


test('canonical IndexedDB tombstones hydrate their domain fallback without a false storage conflict', async ({ page }) => {
  const journalsKey = 'billion_hesab_journals_v2';
  await page.addInitScript(async ({ key }) => {
    localStorage.setItem(key, '[]');
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('records', 'readwrite');
        tx.objectStore('records').put({
          key: 'journals', data: null, updatedAt: new Date().toISOString(),
          revision: 1, remoteVersion: 4, deleted: true,
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, { key: journalsKey });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/کلید بین localStorage و IndexedDB اختلاف دارد/)).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), journalsKey)).toBe('[]');
});


test('canonical local-first IndexedDB data hydrates startup when the localStorage mirror is missing', async ({ page }) => {
  test.setTimeout(90_000);
  const journalsKey = 'billion_hesab_journals_v2';
  const description = 'بازیابی سند پایدار پس از حذف آینه';
  await page.addInitScript(async ({ key, journalDescription }) => {
    localStorage.removeItem(key);
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
        const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
        publications.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['records', 'meta'], 'readwrite');
        tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        tx.objectStore('records').put({
          key: 'journals',
          data: [{
            id: 'durable-journal-after-mirror-loss',
            docNumber: 'LF-RECOVERY-001',
            date: '1405/09/30',
            description: journalDescription,
            accountCode: '1001',
            accountName: 'صندوق',
            debit: 125000,
            credit: 125000,
            status: 'قطعی',
            lineItems: [],
          }],
          updatedAt: new Date().toISOString(),
          revision: 7,
          remoteVersion: 0,
          deleted: false,
        });
        tx.oncomplete = () => { localStorage.setItem('__hesab_test_db_ready', '1'); db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, { key: journalsKey, journalDescription: description });

  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect.poll(async () => {
    const value = await page.evaluate((key) => localStorage.getItem(key), journalsKey);
    return value ? JSON.parse(value).some((entry: { id?: string; description?: string }) =>
      entry.id === 'durable-journal-after-mirror-loss' && entry.description === description
    ) : false;
  }, { timeout: 30_000 }).toBe(true);
  await expect(page.getByText(/کلید بین localStorage و IndexedDB اختلاف دارد/)).toHaveCount(0);
});


test('all shared collection domains hydrate from canonical IndexedDB when their localStorage mirrors are missing', async ({ page }) => {
  test.setTimeout(120_000);
  const sharedCollectionKeys = [
    'billion_hesab_journals_v2',
    'billion_hesab_company_v2',
    'billion_hesab_invoice_settings_v2',
    'billion_hesab_invoices_v2',
    'billion_hesab_cheques_v2',
    'billion_hesab_assets_v2',
    'billion_hesab_inventory_v2',
    'billion_hesab_movements_v2',
    'billion_hesab_purchase_orders_v1',
    'billion_hesab_fifo_layers_v2',
    'billion_hesab_bank_txs_v2',
    'billion_hesab_audit_logs_v2',
    'billion_hesab_notifications_v2',
    'billion_hesab_currencies_v2',
    'billion_hesab_filter_presets_v2',
    'billion_hesab_parties_v2',
    'billion_hesab_cost_centers_v2',
    'billion_hesab_accounts_v2',
    'billion_hesab_employees_v2',
    'billion_hesab_import_dossiers_v2',
    'billion_hesab_voucher_tpls_v2',
    'billion_hesab_petty_cash_v2',
    'billion_hesab_recurring_v2',
    'billion_hesab_loans_v2',
    'billion_hesab_dyelots_v2',
    'billion_hesab_slips_v2',
    'billion_hesab_bom_v2',
    'billion_hesab_subcontract_jobs_v2',
    'billion_hesab_installments_v2',
    'hesab_locked_fiscal_years',
  ];
  const journalDescription = 'بازیابی چنددامنه‌ای از IndexedDB';
  await page.addInitScript(async ({ keys, description, company, invoiceSettings }) => {
    for (const key of keys) localStorage.removeItem(key);
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
        const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
        publications.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['records', 'meta'], 'readwrite');
        tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        for (const key of keys) {
          const recordKey = ({
            billion_hesab_journals_v2: 'journals',
            billion_hesab_company_v2: 'company',
            billion_hesab_invoice_settings_v2: 'invoiceSettings',
            billion_hesab_invoices_v2: 'invoices',
            billion_hesab_cheques_v2: 'cheques',
            billion_hesab_assets_v2: 'assets',
            billion_hesab_inventory_v2: 'inventory',
            billion_hesab_movements_v2: 'movements',
            billion_hesab_purchase_orders_v1: 'purchaseOrders',
            billion_hesab_fifo_layers_v2: 'fifoLayers',
            billion_hesab_bank_txs_v2: 'bankTxs',
            billion_hesab_audit_logs_v2: 'auditLogs',
            billion_hesab_notifications_v2: 'notifications',
            billion_hesab_currencies_v2: 'currencies',
            billion_hesab_filter_presets_v2: 'filterPresets',
            billion_hesab_parties_v2: 'parties',
            billion_hesab_cost_centers_v2: 'costCenters',
            billion_hesab_accounts_v2: 'accounts',
            billion_hesab_employees_v2: 'employees',
            billion_hesab_import_dossiers_v2: 'importDossiers',
            billion_hesab_voucher_tpls_v2: 'voucherTemplates',
            billion_hesab_petty_cash_v2: 'pettyCash',
            billion_hesab_recurring_v2: 'recurringVouchers',
            billion_hesab_loans_v2: 'bankLoans',
            billion_hesab_dyelots_v2: 'dyeLots',
            billion_hesab_slips_v2: 'warehouseSlips',
            billion_hesab_bom_v2: 'bomFormulas',
            billion_hesab_subcontract_jobs_v2: 'subcontractJobs',
            billion_hesab_installments_v2: 'installments',
            hesab_locked_fiscal_years: 'lockedFiscalYears',
          } as Record<string, string>)[key];
          tx.objectStore('records').put({
            key: recordKey,
            data: key === 'billion_hesab_company_v2' ? company
              : key === 'billion_hesab_invoice_settings_v2' ? invoiceSettings
              : key === 'billion_hesab_journals_v2' ? [{
              id: 'durable-multi-domain-recovery-journal',
              docNumber: 'LF-MULTI-001',
              date: '1405/09/30',
              description,
              accountCode: '1001',
              accountName: 'صندوق',
              debit: 250000,
              credit: 250000,
              status: 'قطعی',
              lineItems: [],
            }] : [],
            updatedAt: new Date().toISOString(),
            revision: 10,
            remoteVersion: 0,
            deleted: false,
          });
        }
        tx.oncomplete = () => {
          localStorage.setItem('__hesab_test_db_ready', '1');
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, { keys: sharedCollectionKeys, description: journalDescription, company: DEFAULT_COMPANY_SETTINGS, invoiceSettings: DEFAULT_INVOICE_SETTINGS });

  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect.poll(async () => page.evaluate((keys) =>
    keys.every((key) => localStorage.getItem(key) !== null), sharedCollectionKeys
  ), { timeout: 45_000 }).toBe(true);
  const restored = await page.evaluate((keys) => Object.fromEntries(
    keys.map((key) => [key, JSON.parse(localStorage.getItem(key) ?? 'null')])
  ), sharedCollectionKeys);
  expect(restored['billion_hesab_journals_v2']).toEqual([
    expect.objectContaining({ id: 'durable-multi-domain-recovery-journal', description: journalDescription }),
  ]);
  expect(restored['billion_hesab_company_v2']).toEqual(DEFAULT_COMPANY_SETTINGS);
  expect(restored['billion_hesab_invoice_settings_v2']).toEqual(DEFAULT_INVOICE_SETTINGS);
  for (const key of sharedCollectionKeys.filter((key) => ![
    'billion_hesab_journals_v2',
    'billion_hesab_company_v2',
    'billion_hesab_invoice_settings_v2',
  ].includes(key))) {
    expect(restored[key], key).toEqual([]);
  }
  await expect(page.getByText(/کلید بین localStorage و IndexedDB اختلاف دارد/)).toHaveCount(0);
});


test('all 30 legacy shared keys migrate once into canonical IndexedDB and survive a clean reload', async ({ page }) => {
  test.setTimeout(120_000);
  const legacyJournal = {
    id: 'legacy-only-migration-journal',
    docNumber: 'LF-LEGACY-MIGRATION-001',
    date: '1405/09/30',
    description: 'مهاجرت امن نسخه قدیمی به پایگاه محلی',
    accountCode: '1001',
    accountName: 'صندوق',
    debit: 375000,
    credit: 375000,
    status: 'قطعی',
    lineItems: [],
  };
  const legacyValues: Record<string, unknown> = {
    'billion_hesab_journals_v2': [legacyJournal],
    'billion_hesab_company_v2': DEFAULT_COMPANY_SETTINGS,
    'billion_hesab_invoice_settings_v2': DEFAULT_INVOICE_SETTINGS,
    'billion_hesab_invoices_v2': [],
    'billion_hesab_cheques_v2': [],
    'billion_hesab_assets_v2': [],
    'billion_hesab_inventory_v2': [],
    'billion_hesab_movements_v2': [],
    'billion_hesab_purchase_orders_v1': [],
    'billion_hesab_fifo_layers_v2': [],
    'billion_hesab_bank_txs_v2': [],
    'billion_hesab_audit_logs_v2': [],
    'billion_hesab_notifications_v2': [],
    'billion_hesab_currencies_v2': [],
    'billion_hesab_filter_presets_v2': [],
    'billion_hesab_parties_v2': [],
    'billion_hesab_cost_centers_v2': [],
    'billion_hesab_accounts_v2': [],
    'billion_hesab_employees_v2': [],
    'billion_hesab_import_dossiers_v2': [],
    'billion_hesab_voucher_tpls_v2': [],
    'billion_hesab_petty_cash_v2': [],
    'billion_hesab_recurring_v2': [],
    'billion_hesab_loans_v2': [],
    'billion_hesab_dyelots_v2': [],
    'billion_hesab_slips_v2': [],
    'billion_hesab_bom_v2': [],
    'billion_hesab_subcontract_jobs_v2': [],
    'billion_hesab_installments_v2': [],
    'hesab_locked_fiscal_years': [],
  };
  const storageToRecordKey: Record<string, string> = {
    'billion_hesab_journals_v2': 'journals',
    'billion_hesab_company_v2': 'company',
    'billion_hesab_invoice_settings_v2': 'invoiceSettings',
    'billion_hesab_invoices_v2': 'invoices',
    'billion_hesab_cheques_v2': 'cheques',
    'billion_hesab_assets_v2': 'assets',
    'billion_hesab_inventory_v2': 'inventory',
    'billion_hesab_movements_v2': 'movements',
    'billion_hesab_purchase_orders_v1': 'purchaseOrders',
    'billion_hesab_fifo_layers_v2': 'fifoLayers',
    'billion_hesab_bank_txs_v2': 'bankTxs',
    'billion_hesab_audit_logs_v2': 'auditLogs',
    'billion_hesab_notifications_v2': 'notifications',
    'billion_hesab_currencies_v2': 'currencies',
    'billion_hesab_filter_presets_v2': 'filterPresets',
    'billion_hesab_parties_v2': 'parties',
    'billion_hesab_cost_centers_v2': 'costCenters',
    'billion_hesab_accounts_v2': 'accounts',
    'billion_hesab_employees_v2': 'employees',
    'billion_hesab_import_dossiers_v2': 'importDossiers',
    'billion_hesab_voucher_tpls_v2': 'voucherTemplates',
    'billion_hesab_petty_cash_v2': 'pettyCash',
    'billion_hesab_recurring_v2': 'recurringVouchers',
    'billion_hesab_loans_v2': 'bankLoans',
    'billion_hesab_dyelots_v2': 'dyeLots',
    'billion_hesab_slips_v2': 'warehouseSlips',
    'billion_hesab_bom_v2': 'bomFormulas',
    'billion_hesab_subcontract_jobs_v2': 'subcontractJobs',
    'billion_hesab_installments_v2': 'installments',
    'hesab_locked_fiscal_years': 'lockedFiscalYears',
  };

  await page.addInitScript(async ({ values }) => {
    // Playwright init scripts run on every navigation. Seed the legacy store
    // exactly once so the reload below genuinely exercises missing-mirror recovery.
    if (localStorage.getItem('__hesab_legacy_seed_once') !== '1') {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value));
      localStorage.setItem('__hesab_legacy_seed_once', '1');
    }
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
        const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
        publications.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, { values: legacyValues });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const migrated = await readLocalDatabase(page);
  expect(migrated.records).toHaveLength(30);
  for (const [storageKey, recordKey] of Object.entries(storageToRecordKey)) {
    const row = migrated.records.find((item: { key: string }) => item.key === recordKey);
    expect(row, recordKey).toBeTruthy();
    expect(row.data).toEqual(legacyValues[storageKey]);
  }
  expect(migrated.records.find((row: { key: string }) => row.key === 'journals')?.data).toEqual([
    expect.objectContaining({
      id: legacyJournal.id,
      description: legacyJournal.description,
      debit: 375000,
      credit: 375000,
    }),
  ]);

  // Remove only the compatibility mirror; the canonical IndexedDB row must be
  // sufficient to recover the same accounting entry on the next application boot.
  await page.evaluate(async () => {
    localStorage.removeItem('billion_hesab_journals_v2');
    // Remove the older compatibility vault copy as well, so this reload proves
    // that the canonical local-first records database is independently sufficient.
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('billion_hesab_vault_v1', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains('state_kv')) return;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('state_kv', 'readwrite');
        tx.objectStore('state_kv').delete('billion_hesab_journals_v2');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  });
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => page.evaluate(({ key, id }) => {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return value.some((entry: { id?: string }) => entry.id === id);
  }, { key: 'billion_hesab_journals_v2', id: legacyJournal.id }), { timeout: 30_000 }).toBe(true);

  const afterRestart = await readLocalDatabase(page);
  expect(afterRestart.records).toHaveLength(30);
  const durableAfterRestart = afterRestart.records.find((row: { key: string }) => row.key === 'journals');
  expect(durableAfterRestart?.data).toEqual([expect.objectContaining({ id: legacyJournal.id })]);
});

test('empty canonical IndexedDB collection is never replaced by a stale non-empty legacy mirror', async ({ page }) => {
  test.setTimeout(90_000);
  const key = 'billion_hesab_journals_v2';
  const staleJournal = {
    id: 'stale-legacy-journal-must-not-win',
    docNumber: 'LF-STALE-MIRROR',
    date: '1405/09/30',
    description: 'این نسخه قدیمی نباید جایگزین مجموعه خالی اصلی شود',
    accountCode: '1001',
    accountName: 'صندوق',
    debit: 99000,
    credit: 99000,
    status: 'قطعی',
  };

  await page.addInitScript(async ({ key, staleJournal }) => {
    localStorage.setItem(key, JSON.stringify([staleJournal]));
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('records')) {
          const records = db.createObjectStore('records', { keyPath: 'key' });
          records.createIndex('updatedAt', 'updatedAt');
          records.createIndex('revision', 'revision');
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
          outbox.createIndex('deviceId', 'deviceId');
          outbox.createIndex('localRevision', 'localRevision');
          outbox.createIndex('recordKey', 'recordKey');
          outbox.createIndex('status', 'status');
          outbox.createIndex('createdAt', 'createdAt');
          outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('syncBatches')) {
          const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
          batches.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('peerPublications')) {
          const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
          publications.createIndex('createdAt', 'createdAt');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['records', 'meta'], 'readwrite');
        tx.objectStore('records').put({
          key: 'journals',
          data: [],
          updatedAt: new Date().toISOString(),
          revision: 12,
          remoteVersion: 0,
          deleted: false,
        });
        tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, { key, staleJournal });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  // Assert the persistent recovery alert rather than the transient toast. The alert
  // remains visible for the full recovery workflow and is the user-facing source of truth.
  await expect(
    page.getByRole('alert').filter({ hasText: 'اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد' }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const state = await page.evaluate(async (key) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction('records', 'readonly');
      const row = await new Promise<any>((resolve, reject) => {
        const request = tx.objectStore('records').get('journals');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return {
        canonical: row?.data,
        mirror: JSON.parse(localStorage.getItem(key) || 'null'),
      };
    } finally {
      db.close();
    }
  }, key);

  expect(state.canonical).toEqual([]);
  expect(state.mirror).toEqual([expect.objectContaining({ id: staleJournal.id })]);
});

test('canonical IndexedDB startup hydration survives a blocked localStorage getter', async ({ page }) => {
  test.setTimeout(90_000);
  const key = 'billion_hesab_journals_v2';
  const description = 'بازیابی آفلاین با آینه غیرقابل‌دسترسی';
  await page.addInitScript(async ({ storageKey, journalDescription }) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('records')) {
          const records = db.createObjectStore('records', { keyPath: 'key' });
          records.createIndex('updatedAt', 'updatedAt');
          records.createIndex('revision', 'revision');
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
          outbox.createIndex('deviceId', 'deviceId');
          outbox.createIndex('localRevision', 'localRevision');
          outbox.createIndex('recordKey', 'recordKey');
          outbox.createIndex('status', 'status');
          outbox.createIndex('createdAt', 'createdAt');
          outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('syncBatches')) {
          const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
          batches.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('peerPublications')) {
          const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
          publications.createIndex('createdAt', 'createdAt');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['records', 'meta'], 'readwrite');
        tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        tx.objectStore('records').put({
          key: 'journals',
          data: [{
            id: 'blocked-mirror-canonical-journal',
            docNumber: 'LF-BLOCKED-MIRROR-001',
            date: '1405/09/30',
            description: journalDescription,
            accountCode: '1001',
            accountName: 'صندوق',
            debit: 185000,
            credit: 185000,
            status: 'قطعی',
            lineItems: [],
          }],
          updatedAt: new Date().toISOString(),
          revision: 11,
          remoteVersion: 0,
          deleted: false,
        });
        tx.oncomplete = () => {
          db.close();
          const nativeGetItem = Storage.prototype.getItem;
          Storage.prototype.getItem = function(storageKeyName: string) {
            if (storageKeyName === storageKey) {
              throw new DOMException('Storage access blocked by test', 'SecurityError');
            }
            return nativeGetItem.call(this, storageKeyName);
          };
          resolve();
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, { storageKey: key, journalDescription: description });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('اسناد حسابداری', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'LF-BLOCKED-MIRROR-001', exact: true })).toBeVisible({ timeout: 30_000 });

  const database = await readLocalDatabase(page);
  const canonical = database.records.find((row: { key: string }) => row.key === 'journals');
  expect(canonical?.data).toEqual([
    expect.objectContaining({
      id: 'blocked-mirror-canonical-journal',
      description,
      debit: 185000,
      credit: 185000,
    }),
  ]);

  // A blocked mirror read must not disable new local business writes. The
  // journal transaction still commits to canonical IndexedDB before success.
  await page.keyboard.press('F3');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('ثبت سند حسابداری مرکب')).toBeVisible();
  await dialog.getByRole('button', { name: /اجاره دفتر/ }).click();
  await expect(dialog.getByText('تراز دوبل برقرار است')).toBeVisible();
  await dialog.getByRole('button', { name: 'ثبت سند مرکب' }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  const afterLocalWrite = await readLocalDatabase(page);
  const updatedCanonical = afterLocalWrite.records.find((row: { key: string }) => row.key === 'journals');
  expect(updatedCanonical?.data).toHaveLength(2);
  expect(updatedCanonical?.data).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'blocked-mirror-canonical-journal' }),
    expect.objectContaining({ debit: expect.any(Number), credit: expect.any(Number) }),
  ]));
});

test('deferred sync edits are rebuilt in IndexedDB after authenticated device identity recovery', async ({ page }) => {
  test.setTimeout(90_000);
  let pullRequested = false;

  await page.route('**/functions/v1/hesab-shared-api', async (route) => {
    const body = route.request().postDataJSON() as { action?: string };
    if (body.action === 'pull') {
      pullRequested = true;
      await route.fulfill({
        status: 410,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Shared pull is intentionally disabled in this environment.' }),
      });
      return;
    }
    await route.fulfill({
      status: 410,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Unexpected shared API action.' }),
    });
  });

  // Start with the same unauthenticated first-run fixture as the passing
  // local-first tests. Apply the recovered identity only after the offline
  // workspace is mounted, then reload to exercise the startup sync cycle.
  await seedAndInstallIndexedDbFailure(page);

  // Wait for the same initialized IndexedDB and startup gate used by the
  // other local-first browser tests before applying the recovery fixture.
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  await page.evaluate(() => {
    const session = {
      token: 'test-session-token',
      expiresAt: '2099-12-31T23:59:59.000Z',
      deviceId: 'shop_laptop',
      deviceLabel: 'لپ‌تاپ مغازه',
    };
    localStorage.setItem('hesab_shared_device_v1', 'shop_laptop');
    localStorage.setItem('hesab_local_activated_device_v1', 'shop_laptop');
    localStorage.setItem('hesab_shared_session_v1', JSON.stringify(session));
  });

  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['records', 'outbox', 'meta'], 'readwrite');
      tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
      tx.objectStore('meta').put({
        key: 'syncIdentityDeferredRecordKeys',
        value: ['journals', 'invoices'],
      });
      tx.objectStore('meta').put({
        key: 'syncConflict:journals:remote-v5',
        value: {
          id: 'journals:remote-v5',
          recordKey: 'journals',
          localData: [{ id: 'conflicted-local-journal' }],
          remoteData: [{ id: 'remote-journal' }],
          remoteVersion: 5,
          status: 'open',
        },
      });
      tx.objectStore('records').put({
        key: 'journals',
        data: [{ id: 'conflicted-local-journal' }],
        updatedAt: '2026-12-25T00:00:00.000Z',
        revision: 6,
        remoteVersion: 5,
        deleted: false,
      });
      tx.objectStore('records').put({
        key: 'invoices',
        data: [{ id: 'deferred-invoice', amount: 125 }],
        updatedAt: '2026-12-25T00:01:00.000Z',
        revision: 12,
        remoteVersion: 9,
        deleted: false,
      });
      tx.objectStore('outbox').put({
        id: 'existing-invoice-outbox',
        deviceId: 'mehran_mobile',
        localRevision: 10,
        recordKey: 'invoices',
        expectedVersion: 8,
        data: [{ id: 'deferred-invoice', amount: 100 }],
        deleted: false,
        status: 'pending',
        createdAt: '2026-12-24T23:00:00.000Z',
      });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    // The sync cycle first reconciles legacy mirrors into IndexedDB. Keep
    // these mirrors aligned with the canonical fixture so this test isolates
    // identity recovery instead of importing unrelated UI state.
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([{ id: 'conflicted-local-journal' }]));
    localStorage.setItem('billion_hesab_invoices_v2', JSON.stringify([{ id: 'deferred-invoice', amount: 125 }]));
    db.close();
  });

  // The shared first-run helper has an init script that restores its default
  // device identity on every navigation. Re-apply the recovered session after
  // that helper script so the reload actually boots as shop_laptop.
  await page.addInitScript(() => {
    const session = {
      token: 'test-session-token',
      expiresAt: '2099-12-31T23:59:59.000Z',
      deviceId: 'shop_laptop',
      deviceLabel: 'لپ‌تاپ مغازه',
    };
    localStorage.setItem('hesab_shared_device_v1', 'shop_laptop');
    localStorage.setItem('hesab_local_activated_device_v1', 'shop_laptop');
    localStorage.setItem('hesab_shared_session_v1', JSON.stringify(session));
    // seedAndInstallIndexedDbFailure registered an earlier init script that
    // rewrites the original abort-test mirrors on every navigation. Reassert
    // the deferred-recovery mirrors after that script so startup migration
    // cannot mistake the helper's stale fixture for a new local edit.
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([{ id: 'conflicted-local-journal' }]));
    localStorage.setItem('billion_hesab_invoices_v2', JSON.stringify([{ id: 'deferred-invoice', amount: 125 }]));
  });

  // Reload the application with the recovered session and durable fixture.
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => {
    const raw = localStorage.getItem('hesab_shared_session_v1');
    if (!raw) return null;
    try {
      const session = JSON.parse(raw) as { deviceId?: string; expiresAt?: string };
      return session.deviceId === 'shop_laptop' &&
        Date.parse(session.expiresAt ?? '') > Date.now();
    } catch {
      return false;
    }
  })).toBe(true);

  // Trigger the production App effect through its registered online listener.
  // The preview server serves bundled assets, not source TypeScript modules;
  // dispatching the browser event exercises the same production sync path.
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => pullRequested, { timeout: 30_000 }).toBe(true);

  await expect.poll(async () => {
    const database = await readLocalDatabase(page);
    const identity = database.meta.find((row: { key: string }) => row.key === 'activeSyncDeviceId');
    const deferred = database.meta.find((row: { key: string }) => row.key === 'syncIdentityDeferredRecordKeys');
    const invoiceOutbox = database.outbox.find((row: { id: string }) => row.id === 'existing-invoice-outbox');
    return {
      identity: identity?.value ?? null,
      deferred: deferred?.value ?? null,
      invoiceOutbox: invoiceOutbox ?? null,
    };
  }, { timeout: 30_000 }).toMatchObject({
    identity: 'shop_laptop',
    invoiceOutbox: {
      id: 'existing-invoice-outbox',
      deviceId: 'shop_laptop',
      localRevision: 12,
    },
  });

  const database = await readLocalDatabase(page);
  const invoiceOutbox = database.outbox.find((row: { id: string }) => row.id === 'existing-invoice-outbox');
  expect(invoiceOutbox).toMatchObject({
    id: 'existing-invoice-outbox',
    deviceId: 'shop_laptop',
    localRevision: 12,
    recordKey: 'invoices',
    expectedVersion: 8,
    deleted: false,
    status: 'pending',
    createdAt: '2026-12-24T23:00:00.000Z',
  });
  expect(invoiceOutbox.data).toEqual([{ id: 'deferred-invoice', amount: 125 }]);

  const deferred = database.meta.find((row: { key: string }) => row.key === 'syncIdentityDeferredRecordKeys');
  expect(deferred?.value).toEqual(['journals']);
  expect(database.outbox.some((row: { recordKey: string }) => row.recordKey === 'journals')).toBe(false);
  const conflict = database.meta.find((row: { key: string }) => row.key === 'syncConflict:journals:remote-v5');
  expect(conflict?.value).toMatchObject({ status: 'open', recordKey: 'journals' });
  await expect.poll(() => pullRequested).toBe(true);
});


test('pending device-settings restore does not disable independent local-first business writes when its localStorage mirror is unavailable', async ({ page }) => {
  test.setTimeout(90_000);
  await seedAndInstallIndexedDbFailure(page);
  await page.addInitScript(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({
          key: 'pendingBackupRestoreV1',
          value: {
            version: 1,
            createdAt: new Date().toISOString(),
            values: {
              'billion_hesab_user_prefs_v2': { displayName: 'تنظیمات بازیابی‌شده' },
            },
          },
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }

    const blockedKey = 'billion_hesab_user_prefs_v2';
    const nativeSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key: string, value: string) {
      if (this === localStorage && key === blockedKey) {
        throw new DOMException('Simulated device-settings mirror failure', 'QuotaExceededError');
      }
      return nativeSetItem.call(this, key, value);
    };
  });

  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('alert').filter({ hasText: 'بازیابی تنظیمات دستگاه در localStorage معلق ماند' })).toBeVisible();

  await page.keyboard.press('F3');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('ثبت سند حسابداری مرکب')).toBeVisible();
  await dialog.getByRole('button', { name: /اجاره دفتر/ }).click();
  await expect(dialog.getByText('تراز دوبل برقرار است')).toBeVisible();
  await dialog.getByRole('button', { name: 'ثبت سند مرکب' }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  // The device-settings journal remains pending even though the independent business write succeeded.
  await expect(page.getByRole('alert').filter({ hasText: 'بازیابی تنظیمات دستگاه در localStorage معلق ماند' })).toBeVisible();

  const database = await readLocalDatabase(page);
  const journal = database.records.find((row: { key: string }) => row.key === 'journals');
  expect(journal?.data).toHaveLength(1);
  expect(journal.data[0].debit).toBeGreaterThan(0);
  expect(journal.data[0].debit).toBe(journal.data[0].credit);

  const restoreJournal = database.meta.find((row: { key: string }) => row.key === 'pendingBackupRestoreV1');
  expect(restoreJournal?.value).toMatchObject({
    version: 1,
    values: { 'billion_hesab_user_prefs_v2': { displayName: 'تنظیمات بازیابی‌شده' } },
  });
});


test('malformed legacy-only data is quarantined and exported instead of being overwritten by startup defaults', async ({ page }) => {
  test.setTimeout(90_000);
  await seedAndInstallIndexedDbFailure(page);
  await page.addInitScript(() => {
    localStorage.setItem('billion_hesab_journals_v2', '{malformed-legacy-journal');
  });

  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  const warning = page.getByRole('alert').filter({ hasText: 'اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد' });
  await expect(warning).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const database = await readLocalDatabase(page);
  expect(database.records.some((row: { key: string }) => row.key === 'journals')).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('billion_hesab_journals_v2'))).toBe('{malformed-legacy-journal');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    warning.getByRole('button', { name: 'دریافت بستهٔ بازیابی' }).click(),
  ]);
  const stream = await download.createReadStream();
  if (!stream) throw new Error('Recovery bundle download stream is unavailable');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const bundle = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const conflict = bundle.conflicts.find((item: { key: string }) => item.key === 'billion_hesab_journals_v2');
  expect(conflict).toMatchObject({
    key: 'billion_hesab_journals_v2',
    localStorageRaw: '{malformed-legacy-journal',
    indexedDbPresent: false,
  });
  expect(await page.evaluate(() => localStorage.getItem('billion_hesab_journals_v2'))).toBe('{malformed-legacy-journal');
});


test('recovery export preserves the canonical tombstone state when a stale legacy mirror exists', async ({ page }) => {
  test.setTimeout(90_000);
  const key = 'billion_hesab_journals_v2';
  const staleJournal = [{ id: 'stale-before-tombstone', debit: 100, credit: 100 }];
  await page.addInitScript(async ({ storageKey, staleValue }) => {
    localStorage.setItem(storageKey, JSON.stringify(staleValue));
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
        const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
        publications.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('records', 'readwrite');
        tx.objectStore('records').put({
          key: 'journals',
          data: null,
          updatedAt: new Date().toISOString(),
          revision: 15,
          remoteVersion: 8,
          deleted: true,
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, { storageKey: key, staleValue: staleJournal });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  const warning = page.getByRole('alert').filter({ hasText: 'اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد' });
  await expect(warning).toBeVisible({ timeout: 30_000 });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    warning.getByRole('button', { name: 'دریافت بستهٔ بازیابی' }).click(),
  ]);
  const stream = await download.createReadStream();
  if (!stream) throw new Error('Recovery bundle download stream is unavailable');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const bundle = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const conflict = bundle.conflicts.find((item: { key: string }) => item.key === key);
  expect(conflict).toMatchObject({
    key,
    localStorageRaw: JSON.stringify(staleJournal),
    localFirstIndexedDbPresent: true,
    localFirstIndexedDbValue: [],
    localFirstIndexedDbDeleted: true,
  });
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBe(JSON.stringify(staleJournal));
});


test('an unreadable legacy mirror without a canonical row is quarantined instead of being replaced by defaults', async ({ page }) => {
  test.setTimeout(90_000);
  const key = 'billion_hesab_journals_v2';
  await page.addInitScript(async ({ storageKey }) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        const records = db.createObjectStore('records', { keyPath: 'key' });
        records.createIndex('updatedAt', 'updatedAt');
        records.createIndex('revision', 'revision');
        const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
        outbox.createIndex('deviceId', 'deviceId');
        outbox.createIndex('localRevision', 'localRevision');
        outbox.createIndex('recordKey', 'recordKey');
        outbox.createIndex('status', 'status');
        outbox.createIndex('createdAt', 'createdAt');
        outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        db.createObjectStore('meta', { keyPath: 'key' });
        const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
        batches.createIndex('createdAt', 'createdAt');
        const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
        publications.createIndex('createdAt', 'createdAt');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });

    const nativeGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function(storageKeyName: string) {
      if (storageKeyName === storageKey) {
        throw new DOMException('Simulated inaccessible legacy mirror', 'SecurityError');
      }
      return nativeGetItem.call(this, storageKeyName);
    };
  }, { storageKey: key });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  const warning = page.getByRole('alert').filter({ hasText: 'اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد' });
  await expect(warning).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const database = await readLocalDatabase(page);
  expect(database.records.some((row: { key: string }) => row.key === 'journals')).toBe(false);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    warning.getByRole('button', { name: 'دریافت بستهٔ بازیابی' }).click(),
  ]);
  const stream = await download.createReadStream();
  if (!stream) throw new Error('Recovery bundle download stream is unavailable');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const bundle = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const conflict = bundle.conflicts.find((item: { key: string }) => item.key === key);
  expect(conflict).toMatchObject({
    key,
    indexedDbPresent: false,
    localStorageAccessible: false,
  });
});



const sharedRecoveryMatrix = [
  ['billion_hesab_journals_v2', 'journals'],
  ['billion_hesab_company_v2', 'company'],
  ['billion_hesab_invoice_settings_v2', 'invoiceSettings'],
  ['billion_hesab_invoices_v2', 'invoices'],
  ['billion_hesab_cheques_v2', 'cheques'],
  ['billion_hesab_assets_v2', 'assets'],
  ['billion_hesab_inventory_v2', 'inventory'],
  ['billion_hesab_movements_v2', 'movements'],
  ['billion_hesab_purchase_orders_v1', 'purchaseOrders'],
  ['billion_hesab_fifo_layers_v2', 'fifoLayers'],
  ['billion_hesab_bank_txs_v2', 'bankTxs'],
  ['billion_hesab_audit_logs_v2', 'auditLogs'],
  ['billion_hesab_notifications_v2', 'notifications'],
  ['billion_hesab_currencies_v2', 'currencies'],
  ['billion_hesab_filter_presets_v2', 'filterPresets'],
  ['billion_hesab_parties_v2', 'parties'],
  ['billion_hesab_cost_centers_v2', 'costCenters'],
  ['billion_hesab_accounts_v2', 'accounts'],
  ['billion_hesab_employees_v2', 'employees'],
  ['billion_hesab_import_dossiers_v2', 'importDossiers'],
  ['billion_hesab_voucher_tpls_v2', 'voucherTemplates'],
  ['billion_hesab_petty_cash_v2', 'pettyCash'],
  ['billion_hesab_recurring_v2', 'recurringVouchers'],
  ['billion_hesab_loans_v2', 'bankLoans'],
  ['billion_hesab_dyelots_v2', 'dyeLots'],
  ['billion_hesab_slips_v2', 'warehouseSlips'],
  ['billion_hesab_bom_v2', 'bomFormulas'],
  ['billion_hesab_subcontract_jobs_v2', 'subcontractJobs'],
  ['billion_hesab_installments_v2', 'installments'],
  ['hesab_locked_fiscal_years', 'lockedFiscalYears'],
] as const;

async function seedAllSharedRecoveryMatrix(page: Page, mode: 'empty' | 'tombstone') {
  await page.addInitScript(async ({ entries, mode, company, invoiceSettings }) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    const fallbackFor = (storageKey: string) => storageKey === 'billion_hesab_company_v2'
      ? company
      : storageKey === 'billion_hesab_invoice_settings_v2' ? invoiceSettings : [];
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('records')) {
          const records = db.createObjectStore('records', { keyPath: 'key' });
          records.createIndex('updatedAt', 'updatedAt');
          records.createIndex('revision', 'revision');
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
          outbox.createIndex('deviceId', 'deviceId');
          outbox.createIndex('localRevision', 'localRevision');
          outbox.createIndex('recordKey', 'recordKey');
          outbox.createIndex('status', 'status');
          outbox.createIndex('createdAt', 'createdAt');
          outbox.createIndex('[status+localRevision]', ['status', 'localRevision']);
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('syncBatches')) {
          const batches = db.createObjectStore('syncBatches', { keyPath: 'id' });
          batches.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('peerPublications')) {
          const publications = db.createObjectStore('peerPublications', { keyPath: 'id' });
          publications.createIndex('createdAt', 'createdAt');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['records', 'meta'], 'readwrite');
        tx.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        for (const [storageKey, recordKey] of entries) {
          const canonicalValue = fallbackFor(storageKey);
          const staleMirror = Array.isArray(canonicalValue)
            ? [{ id: 'stale-mirror-' + recordKey }]
            : { ...canonicalValue, __staleCompatibilityMirror: true };
          localStorage.setItem(storageKey, JSON.stringify(staleMirror));
          tx.objectStore('records').put({
            key: recordKey,
            data: canonicalValue,
            updatedAt: new Date().toISOString(),
            revision: 10,
            remoteVersion: 0,
            deleted: mode === 'tombstone',
            ...(mode === 'tombstone' ? { deletedAt: new Date().toISOString() } : {}),
          });
        }
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, {
    entries: sharedRecoveryMatrix,
    mode,
    company: DEFAULT_COMPANY_SETTINGS,
    invoiceSettings: DEFAULT_INVOICE_SETTINGS,
  });
}

async function exportAllSharedRecoveryConflicts(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  const warning = page.getByRole('alert').filter({ hasText: 'اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد' });
  await expect(warning).toBeVisible({ timeout: 45_000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    warning.getByRole('button', { name: 'دریافت بستهٔ بازیابی' }).click(),
  ]);
  const stream = await download.createReadStream();
  if (!stream) throw new Error('Recovery bundle download stream is unavailable');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
    conflicts: Array<{ key: string; localStorageRaw: string | null; indexedDbPresent: boolean; indexedDbValue?: unknown; indexedDbDeleted?: boolean }>;
  };
}

test('recovery matrix: all 30 canonical empty/default records fail closed against stale mirrors', async ({ page }) => {
  test.setTimeout(120_000);
  await seedAllSharedRecoveryMatrix(page, 'empty');
  const bundle = await exportAllSharedRecoveryConflicts(page);
  expect(bundle.conflicts).toHaveLength(30);
  for (const [storageKey, recordKey] of sharedRecoveryMatrix) {
    const conflict = bundle.conflicts.find((item) => item.key === storageKey);
    expect(conflict, recordKey).toBeTruthy();
    expect(conflict?.indexedDbPresent).toBe(true);
    expect(conflict?.localStorageRaw).toContain('stale');
    expect(conflict?.indexedDbDeleted).not.toBe(true);
    expect(conflict?.indexedDbValue).toEqual(
      storageKey === 'billion_hesab_company_v2' ? DEFAULT_COMPANY_SETTINGS
        : storageKey === 'billion_hesab_invoice_settings_v2' ? DEFAULT_INVOICE_SETTINGS : [],
    );
  }
});

test('recovery matrix: tombstones for all 30 shared keys never resurrect stale mirrors', async ({ page }) => {
  test.setTimeout(120_000);
  await seedAllSharedRecoveryMatrix(page, 'tombstone');
  const bundle = await exportAllSharedRecoveryConflicts(page);
  expect(bundle.conflicts).toHaveLength(30);
  for (const [storageKey, recordKey] of sharedRecoveryMatrix) {
    const conflict = bundle.conflicts.find((item) => item.key === storageKey);
    expect(conflict, recordKey).toBeTruthy();
    expect(conflict?.indexedDbPresent).toBe(true);
    expect(conflict?.indexedDbDeleted).toBe(true);
    expect(conflict?.localStorageRaw).toContain('stale');
    expect(conflict?.indexedDbValue).toEqual(
      storageKey === 'billion_hesab_company_v2' ? DEFAULT_COMPANY_SETTINGS
        : storageKey === 'billion_hesab_invoice_settings_v2' ? DEFAULT_INVOICE_SETTINGS : [],
    );
  }
});
