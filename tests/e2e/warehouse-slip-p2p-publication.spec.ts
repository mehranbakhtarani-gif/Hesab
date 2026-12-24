import { test, expect } from '@playwright/test';

test('warehouse slip persists its slip, inventory, FIFO and movement P2P intents together', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_slips_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify([{
      id: 'inventory-slip-p2p-raw',
      sku: 'RAW-SLIP-P2P-001',
      name: 'ماده اولیه حواله P2P',
      category: 'مواد اولیه',
      warehouse: 'انبار مرکزی',
      qtyOnHand: 100,
      unit: 'کیلوگرم',
      reorderPoint: 5,
      fifoUnitCost: 1000,
      purchasePrice: 1000,
      totalValue: 100000,
    }]));
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify([{
      id: 'fifo-slip-p2p-raw',
      sku: 'RAW-SLIP-P2P-001',
      productName: 'ماده اولیه حواله P2P',
      warehouse: 'انبار مرکزی',
      date: '۱۴۰۵/۰۱/۰۱',
      lotNumber: 'LOT-SLIP-P2P-001',
      initialQty: 100,
      remainingQty: 100,
      unitCost: 1000,
      sourceDoc: 'OPENING-SLIP-P2P-001',
    }]));
    localStorage.setItem('billion_hesab_movements_v2', JSON.stringify([]));
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'تولید، لات رنگ و اقساط', exact: true }).click();
  await expect(page.getByText(/کنترل کیفیت شید رنگی/)).toBeVisible();
  await page.getByRole('button', { name: 'حواله و برگه امانی' }).click();

  await page.getByRole('combobox').filter({ has: page.locator('option[value="RAW-SLIP-P2P-001"]') }).selectOption('RAW-SLIP-P2P-001');
  await page.getByPlaceholder('نام طرف‌حساب...').fill('مشتری آزمایشی حواله P2P');
  await page.getByPlaceholder('وزن کل (کیلوگرم)').fill('7');
  await page.getByPlaceholder('نام راننده و پلاک...').fill('راننده تست');
  await page.getByRole('button', { name: 'صدور حواله و به‌روزرسانی FIFO' }).click();

  const readIntents = () => page.evaluate(async () => {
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

  const expectedKeys = [
    'billion_hesab_slips_v2',
    'billion_hesab_inventory_v2',
    'billion_hesab_fifo_layers_v2',
    'billion_hesab_movements_v2',
  ];
  await expect.poll(async () => {
    const rows = await readIntents();
    return rows.filter((intent) => expectedKeys.includes(intent.packet.storageKey)).length;
  }, { timeout: 15_000 }).toBe(4);

  const intents = await readIntents();
  const productionIntents = intents.filter((intent) => expectedKeys.includes(intent.packet.storageKey));
  expect(productionIntents).toHaveLength(4);
  expect(new Set(productionIntents.map((intent) => intent.id)).size).toBe(4);
  for (const intent of productionIntents) expect(intent.packet.payload).toBeTruthy();
  expect(pageErrors).toEqual([]);
});
