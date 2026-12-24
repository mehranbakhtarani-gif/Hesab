import { test, expect } from '@playwright/test';

test('customs clearance atomically persists P2P intents for dossier, stock, FIFO, movement and journal', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_import_dossiers_v2', JSON.stringify([{
      id: 'import-p2p-clearance-001',
      cotageNumber: 'COT-P2P-001',
      supplierName: 'تأمین‌کننده تست P2P',
      customsOffice: 'گمرک تست',
      goodsDescription: 'مواد اولیه تست ترخیص',
      currencyCode: 'USD',
      foreignTotal: 100,
      customsDutyIrr: 2_000_000,
      etaDate: '۱۴۰۵/۰۱/۰۱',
      status: 'در گمرک',
    }]));
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify([]));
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
  await sidebar.getByRole('button', { name: 'بازرگانی و واردات', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'بازرگانی خارجی، پرونده کوتاژ گمرکی و برون‌سپاری کارمزدی' })).toBeVisible();

  const dossier = page.locator('tr').filter({ hasText: 'COT-P2P-001' });
  await expect(dossier).toBeVisible();
  await dossier.getByRole('button', { name: 'ترخیص و ورود FIFO' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /محاسبه بهای تمام‌شده و ترخیص کوتاژ COT-P2P-001/ })).toBeVisible();
  await dialog.getByLabel('نرخ ارز تسعیر (USD به ریال)').fill('700000');
  await dialog.getByLabel('کرایه حمل و بیمه ترخیص (ریال)').fill('500000');
  await dialog.getByLabel('کد کالای مقصد (SKU)').fill('SKU-CUSTOMS-P2P-001');
  await dialog.getByLabel('انبار مقصد').fill('انبار تست P2P');
  await dialog.getByLabel('مقدار ترخیص‌شده').fill('10');
  await dialog.getByLabel('واحد سنجش').fill('کیلوگرم');
  await dialog.getByRole('button', { name: 'تایید ترخیص و صدور سند مرکب' }).click();

  // The dossier row can remain collapsed after the modal closes; verify the durable transaction directly below.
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
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_import_dossiers_v2' }) }),
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_inventory_v2' }) }),
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_fifo_layers_v2' }) }),
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_movements_v2' }) }),
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_journals_v2' }) }),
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
  const expectedKeys = [
    'billion_hesab_import_dossiers_v2',
    'billion_hesab_inventory_v2',
    'billion_hesab_fifo_layers_v2',
    'billion_hesab_movements_v2',
    'billion_hesab_journals_v2',
  ];
  const clearanceIntents = intents.filter((intent) => expectedKeys.includes(intent.packet.storageKey));
  expect(clearanceIntents).toHaveLength(5);
  expect(new Set(clearanceIntents.map((intent) => intent.id)).size).toBe(5);
  for (const intent of clearanceIntents) expect(intent.packet.payload).toBeTruthy();
  expect(pageErrors).toEqual([]);
});
