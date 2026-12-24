import { test, expect } from '@playwright/test';

test('physical stocktake atomically persists inventory, FIFO, movement and variance journal P2P intents', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify([{
      id: 'inv-stocktake-p2p-001',
      sku: 'SKU-STK-P2P-001',
      name: 'کالای آزمایشی انبارگردانی',
      category: 'مواد اولیه',
      warehouse: 'انبار مرکزی FIFO',
      qtyOnHand: 10,
      unit: 'کیلوگرم',
      reorderPoint: 1,
      fifoUnitCost: 100000,
      totalValue: 1000000,
      lastBatchDate: '۱۴۰۵/۰۱/۰۱',
      lotNumber: 'LOT-STK-P2P',
      cartonCount: 0,
    }]));
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_movements_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([]));
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'انبار و کالا', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'مدیریت انبار مرکزی و بهای تمام‌شده FIFO' })).toBeVisible();

  await page.getByRole('button', { name: 'ابزارها و عملیات انبار' }).click();
  await page.getByRole('menuitem', { name: 'انبارگردانی فیزیکی' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /تعدیل انبارگردانی فیزیکی/ })).toBeVisible();
  await dialog.locator('input[type="number"]').fill('9');
  await dialog.getByRole('button', { name: 'ثبت سند کسری / اضافی انبارگردانی' }).click();

  const expectedKeys = [
    'billion_hesab_inventory_v2',
    'billion_hesab_fifo_layers_v2',
    'billion_hesab_movements_v2',
    'billion_hesab_journals_v2',
  ];
  await expect.poll(() => page.evaluate(async () => {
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
  })).toEqual(expect.arrayContaining(expectedKeys.map(storageKey =>
    expect.objectContaining({ packet: expect.objectContaining({ storageKey }) })
  )));

  const intents = await page.evaluate(async () => {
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
  const stocktakeIntents = intents.filter(intent => expectedKeys.includes(intent.packet.storageKey));
  expect(stocktakeIntents).toHaveLength(4);
  expect(new Set(stocktakeIntents.map(intent => intent.id)).size).toBe(4);
  for (const intent of stocktakeIntents) expect(intent.packet.payload).toBeTruthy();
  expect(pageErrors).toEqual([]);
});


test('bulk CSV inventory import persists its P2P publication intent before reporting success', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify([]));
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'انبار و کالا', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'مدیریت انبار مرکزی و بهای تمام‌شده FIFO' })).toBeVisible();

  await page.getByRole('button', { name: 'ابزارها و عملیات انبار' }).click();
  await page.getByRole('menuitem', { name: 'ورود گروهی Excel / CSV' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'ورود گروهی کالاها از اکسل / CSV' })).toBeVisible();
  await dialog.getByRole('button', { name: /افزودن/ }).click();

  await expect.poll(() => page.evaluate(async () => {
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
  })).toEqual(expect.arrayContaining([
    expect.objectContaining({
      packet: expect.objectContaining({
        storageKey: 'billion_hesab_inventory_v2',
        payload: expect.anything(),
      }),
    }),
  ]));
  expect(pageErrors).toEqual([]);
});
