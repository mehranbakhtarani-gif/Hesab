import { test, expect, type Page } from '@playwright/test';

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

async function seedAndInstallIndexedDbFailure(page: Page) {
  await page.addInitScript(async ({ invoiceKey, journalKey, flag }) => {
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
        transaction.objectStore('meta').put({ key: 'syncBootstrapped', value: true });
        transaction.oncomplete = () => { localStorage.setItem('__hesab_test_db_ready', '1'); db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      };
    });
  }, { invoiceKey: invoiceStorageKey, journalKey: journalStorageKey, flag: abortFlag });
}

async function openInvoices(page: Page) {
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).click();
  await expect(page.getByRole('button', { name: 'INV-TEST-IDB-ABORT-001 فاکتور فروش رسمی', exact: true })).toBeVisible();
}

async function readLocalDatabase(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1', 1);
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
