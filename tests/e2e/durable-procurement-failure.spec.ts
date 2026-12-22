import { test, expect, type Page } from '@playwright/test';

const purchaseOrdersKey = 'billion_hesab_purchase_orders_v1';
const abortFlag = '__hesab_abort_next_records_put';

async function seedAndInstallIndexedDbFailure(page: Page) {
  await page.addInitScript(async ({ purchaseOrdersKey, flag }) => {
    localStorage.setItem(purchaseOrdersKey, JSON.stringify([]));
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('__hesab_idb_abort_count', '0');

    const nativePut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value: unknown, key?: IDBValidKey) {
      const request = key === undefined
        ? nativePut.call(this, value)
        : nativePut.call(this, value, key);
      const recordKey = value && typeof value === 'object'
        ? (value as { key?: string }).key
        : undefined;
      if (this.name === 'records' && recordKey === 'purchaseOrders' && localStorage.getItem(flag) === '1') {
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
        transaction.oncomplete = () => {
          localStorage.setItem('__hesab_test_db_ready', '1');
          db.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      };
    });
  }, { purchaseOrdersKey, flag: abortFlag });
}

test('failed durable purchase-order creation keeps the draft inputs and does not publish an order', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await seedAndInstallIndexedDbFailure(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_test_db_ready'))).toBe('1');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const workspace = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'سفارش‌های خرید' }),
  }).first();
  await expect(workspace).toBeVisible();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]').length
  ), { timeout: 30_000 }).toBeGreaterThan(0);
  const baseline = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    orders: localStorage.getItem('billion_hesab_purchase_orders_v1'),
  }));
  expect(baseline.inventory.length).toBeGreaterThan(0);
  expect(baseline.orders).toBe('[]');

  const orderNumber = workspace.locator('input[placeholder="شماره سفارش (اختیاری)"]');
  await orderNumber.fill('PO-E2E-IDB-FAIL-001');
  const selects = workspace.locator('select');
  await selects.nth(0).selectOption('p-3');
  await selects.nth(1).selectOption(baseline.inventory[0].id);
  const quantities = workspace.locator('input[type="number"]');
  await quantities.nth(0).fill('2');
  await quantities.nth(1).fill('750');

  await page.evaluate((flag) => localStorage.setItem(flag, '1'), abortFlag);
  await workspace.getByRole('button', { name: 'ایجاد پیش‌نویس سفارش' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_idb_abort_count'))).toBe('1');

  await expect(orderNumber).toHaveValue('PO-E2E-IDB-FAIL-001');
  await expect(workspace.locator('article').filter({ hasText: 'PO-E2E-IDB-FAIL-001' })).toHaveCount(0);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), purchaseOrdersKey)).toBe('[]');
  expect(pageErrors).toEqual([]);
});
