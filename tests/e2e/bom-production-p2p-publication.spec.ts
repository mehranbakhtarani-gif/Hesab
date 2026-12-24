import { test, expect } from '@playwright/test';

test('BOM production atomically persists P2P intents for inventory, FIFO, movements and journal', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_bom_v2', JSON.stringify([{
      id: 'bom-p2p-001',
      outputSku: 'PROD-BOM-P2P-001',
      outputName: 'محصول آزمایشی تولید P2P',
      batchSizeKg: 10,
      wastePct: 10,
      components: [{ sku: 'RAW-BOM-P2P-001', name: 'ماده اولیه آزمایشی P2P', qtyPerBatch: 5 }],
    }]));
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify([{
      id: 'inventory-bom-p2p-raw',
      sku: 'RAW-BOM-P2P-001',
      name: 'ماده اولیه آزمایشی P2P',
      category: 'مواد اولیه',
      warehouse: 'انبار مواد اولیه',
      qtyOnHand: 100,
      unit: 'کیلوگرم',
      reorderPoint: 5,
      fifoUnitCost: 1000,
      purchasePrice: 1000,
      totalValue: 100000,
    }]));
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify([{
      id: 'fifo-bom-p2p-raw',
      sku: 'RAW-BOM-P2P-001',
      productName: 'ماده اولیه آزمایشی P2P',
      warehouse: 'انبار مواد اولیه',
      date: '۱۴۰۵/۰۱/۰۱',
      lotNumber: 'LOT-BOM-P2P-001',
      initialQty: 100,
      remainingQty: 100,
      unitCost: 1000,
      sourceDoc: 'OPENING-BOM-P2P-001',
    }]));
    localStorage.setItem('billion_hesab_movements_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([]));
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'تولید، لات رنگ و اقساط', exact: true }).click();
  await expect(page.getByRole('heading', { name: /مدیریت لات رنگرزی/ })).toBeVisible();
  await page.getByRole('button', { name: 'فرمول ساخت (BOM)' }).click();

  const formula = page.locator('div').filter({ hasText: 'محصول آزمایشی تولید P2P' }).filter({
    has: page.getByRole('button', { name: 'اجرای دستور تولید و صدور سند' }),
  }).last();
  await expect(formula).toBeVisible();
  await formula.getByRole('button', { name: 'اجرای دستور تولید و صدور سند' }).click();
  await expect(page.getByText(/دستور تولید اجرا شد/)).toBeVisible({ timeout: 15_000 });

  const intents = await expect.poll(() => page.evaluate(async () => {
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
  })).toPass({ timeout: 15_000 }).then(async () => page.evaluate(async () => {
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
  }));

  const expectedKeys = [
    'billion_hesab_inventory_v2',
    'billion_hesab_fifo_layers_v2',
    'billion_hesab_movements_v2',
    'billion_hesab_journals_v2',
  ];
  const productionIntents = intents.filter((intent) => expectedKeys.includes(intent.packet.storageKey));
  expect(productionIntents).toHaveLength(4);
  expect(new Set(productionIntents.map((intent) => intent.id)).size).toBe(4);
  for (const intent of productionIntents) expect(intent.packet.payload).toBeTruthy();
  expect(pageErrors).toEqual([]);
});
