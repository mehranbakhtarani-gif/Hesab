import { test, expect } from '@playwright/test';

test('purchase receipt atomically persists P2P intents for order, inventory, FIFO and movement', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify([{
      id: 'purchase-receipt-p2p-item',
      sku: 'SKU-RECEIPT-P2P-001',
      name: 'کالای آزمایشی دریافت P2P',
      category: 'مواد اولیه',
      warehouse: 'انبار مرکزی FIFO',
      qtyOnHand: 5,
      unit: 'عدد',
      reorderPoint: 1,
      fifoUnitCost: 400,
      totalValue: 2000,
      lastBatchDate: '۱۴۰۵/۰۱/۰۱',
      lotNumber: 'LOT-RECEIPT-P2P-001',
    }]));
    localStorage.setItem('billion_hesab_purchase_orders_v1', JSON.stringify([]));
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_movements_v2', JSON.stringify([]));
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const workspace = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'سفارش‌های خرید' }),
  }).first();
  await expect(workspace).toBeVisible();

  const orderNumber = 'PO-P2P-RECEIPT-001';
  await workspace.locator('input[placeholder="شماره سفارش (اختیاری)"]').fill(orderNumber);
  await workspace.locator('select').nth(0).selectOption({ index: 1 });
  await workspace.locator('select').nth(1).selectOption('purchase-receipt-p2p-item');
  await workspace.locator('input[type="number"]').nth(0).fill('3');
  await workspace.locator('input[type="number"]').nth(1).fill('650');
  await workspace.getByRole('button', { name: 'ایجاد پیش‌نویس سفارش' }).click();

  const orderCard = workspace.locator('article').filter({ hasText: orderNumber });
  await expect(orderCard).toBeVisible();
  await orderCard.getByRole('button', { name: 'تأیید سفارش' }).click();
  await expect(orderCard.getByText('تأییدشده')).toBeVisible();
  await orderCard.getByRole('button', { name: 'ثبت سفارش نزد فروشنده' }).click();
  await expect(orderCard.getByText('سفارش‌گذاری‌شده')).toBeVisible();


  const publicationIdsBeforeReceipt = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<string[]>((resolve, reject) => {
        const transaction = db.transaction('peerPublications', 'readonly');
        const request = transaction.objectStore('peerPublications').getAllKeys();
        request.onsuccess = () => resolve(request.result.map(String));
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });

  await orderCard.getByRole('button', { name: 'انتخاب برای دریافت' }).click();
  await workspace.locator('input[placeholder="مقدار دریافت"]').fill('2');
  await workspace.locator('input[placeholder="بهای واقعی واحد"]').fill('700');
  await workspace.locator('input[placeholder="تاریخ دریافت"]').fill('2026-12-24');
  await workspace.locator('input[placeholder="شماره رسید انبار"]').fill('GRN-P2P-001');
  await workspace.getByRole('button', { name: 'ثبت دریافت و ورود FIFO' }).click();

  await expect(orderCard.getByText('دریافت ناقص')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains('peerPublications')) return [];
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
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_purchase_orders_v1' }) }),
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_inventory_v2' }) }),
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_fifo_layers_v2' }) }),
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_movements_v2' }) }),
  ]));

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
  const receiptKeys = [
    'billion_hesab_purchase_orders_v1',
    'billion_hesab_inventory_v2',
    'billion_hesab_fifo_layers_v2',
    'billion_hesab_movements_v2',
  ];
  const priorIntentIds = new Set(publicationIdsBeforeReceipt);
  const receiptIntents = intents.filter((intent) => !priorIntentIds.has(intent.id) && receiptKeys.includes(intent.packet.storageKey));
  expect(receiptIntents).toHaveLength(4);
  expect(new Set(receiptIntents.map((intent) => intent.id)).size).toBe(4);
  for (const intent of receiptIntents) expect(intent.packet.payload).toBeTruthy();
  expect(pageErrors).toEqual([]);
});
