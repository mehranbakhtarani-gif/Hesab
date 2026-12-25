import { test, expect } from '@playwright/test';

async function enterOfflineDashboard(page: import('@playwright/test').Page) {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
}

test('purchase return consumes only its source purchase FIFO layer and reverses supplier payable atomically', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    // Keep this lifecycle test independent of demo-data migration and seed
    // ordering: the purchase flow requires one deterministic stock item.
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify([{
      id: 'purchase-return-fixture-item',
      sku: 'SKU-RETURN-001',
      name: 'کالای آزمایشی مرجوعی',
      category: 'مواد اولیه',
      warehouse: 'انبار مرکزی FIFO',
      qtyOnHand: 10,
      unit: 'عدد',
      reorderPoint: 2,
      fifoUnitCost: 500,
      totalValue: 5000,
      lastBatchDate: '۱۴۰۵/۰۱/۰۱',
      lotNumber: 'LOT-RETURN-001',
    }]));
  });
  await enterOfflineDashboard(page);

  const baseline = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
  }));
  const targetItem = baseline.inventory[0];
  expect(targetItem).toBeTruthy();

  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).click();
  await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();

  const purchaseDialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
  await expect(purchaseDialog).toBeVisible();
  await purchaseDialog.getByLabel('نوع سند').selectOption('purchase');
  await purchaseDialog.getByPlaceholder('مثلاً: نساجی کویر یزد').fill('تامین‌کننده آسیا تجارت');
  await purchaseDialog.getByPlaceholder('شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)...').fill(targetItem.name);
  await purchaseDialog.locator('label').filter({ hasText: 'مقدار (' }).locator('input[type="number"]').fill('1');
  await purchaseDialog.locator('label').filter({ hasText: 'فی واحد (ریال)' }).locator('input[type="number"]').fill('500');
  await purchaseDialog.locator('label').filter({ hasText: 'مالیات (٪)' }).locator('input[type="number"]').fill('0');
  await purchaseDialog.getByRole('button', { name: 'ثبت و صدور فاکتور' }).click();
  await expect(purchaseDialog).toHaveCount(0, { timeout: 30_000 });

  const afterPurchase = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
  }));
  const sourceInvoice = afterPurchase.invoices.find((invoice: {
    id: string; invoiceType: string; partyCode?: string; stockPosted?: boolean; amount: number;
  }) => !baseline.invoices.some((prior: { id: string }) => prior.id === invoice.id) &&
    invoice.invoiceType === 'purchase' && invoice.partyCode === 'S-2015' && invoice.amount === 500);
  expect(sourceInvoice).toBeTruthy();
  expect(sourceInvoice).toMatchObject({
    partyName: 'تامین‌کننده آسیا تجارت',
    partyCode: 'S-2015',
    stockPosted: true,
    amount: 500,
    vatAmount: 0,
  });

  const sourceLayer = afterPurchase.fifoLayers.find((layer: {
    id: string; sku: string; sourceDoc?: string; remainingQty: number; unitCost: number;
  }) => layer.sku === targetItem.sku && layer.sourceDoc === sourceInvoice.invoiceNumber);
  expect(sourceLayer).toBeTruthy();
  expect(sourceLayer).toMatchObject({ remainingQty: 1, unitCost: 500 });

  await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();
  const returnDialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
  await expect(returnDialog).toBeVisible();
  await returnDialog.getByLabel('نوع سند').selectOption('purchase_return');
  await returnDialog.getByLabel('فاکتور خرید مبدأ (الزامی)').selectOption(sourceInvoice.id);
  await expect(returnDialog.getByPlaceholder('مثلاً: نساجی کویر یزد')).toHaveValue('تامین‌کننده آسیا تجارت');
  await returnDialog.getByPlaceholder('شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)...').fill(targetItem.name);
  await returnDialog.locator('label').filter({ hasText: 'مقدار (' }).locator('input[type="number"]').fill('1');
  await returnDialog.locator('label').filter({ hasText: 'فی واحد (ریال)' }).locator('input[type="number"]').fill('500');
  await returnDialog.locator('label').filter({ hasText: 'مالیات (٪)' }).locator('input[type="number"]').fill('0');
  await returnDialog.getByRole('button', { name: 'ثبت و صدور فاکتور' }).click();
  await expect(returnDialog).toHaveCount(0, { timeout: 30_000 });

  const afterReturn = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
  }));
  const returnInvoice = afterReturn.invoices.find((invoice: {
    id: string; invoiceType: string; sourceInvoiceId?: string; stockPosted?: boolean; amount: number;
  }) => !afterPurchase.invoices.some((prior: { id: string }) => prior.id === invoice.id) &&
    invoice.invoiceType === 'purchase_return');
  expect(returnInvoice).toBeTruthy();
  expect(returnInvoice).toMatchObject({
    sourceInvoiceId: sourceInvoice.id,
    partyName: sourceInvoice.partyName,
    partyCode: sourceInvoice.partyCode,
    stockPosted: true,
    amount: 500,
    vatAmount: 0,
  });
  // Only the source invoice's FIFO layer may be consumed by this return.
  expect(afterReturn.fifoLayers.filter((layer: { id: string }) => layer.id !== sourceLayer.id))
    .toEqual(afterPurchase.fifoLayers.filter((layer: { id: string }) => layer.id !== sourceLayer.id));

  const returnedLayer = afterReturn.fifoLayers.find((layer: { id: string }) => layer.id === sourceLayer.id);
  expect(returnedLayer).toMatchObject({ remainingQty: 0, unitCost: 500 });
  const inventoryBeforeReturn = afterPurchase.inventory.find((item: { id: string }) => item.id === targetItem.id);
  const inventoryAfterReturn = afterReturn.inventory.find((item: { id: string }) => item.id === targetItem.id);
  expect(inventoryAfterReturn.qtyOnHand).toBe(inventoryBeforeReturn.qtyOnHand - 1);
  expect(afterReturn.movements.length).toBeGreaterThan(afterPurchase.movements.length);

  const returnJournal = afterReturn.journals.find((journal: { reference?: string }) =>
    journal.reference === returnInvoice.invoiceNumber);
  expect(returnJournal).toBeTruthy();
  const payableLines = returnJournal.lineItems.filter((line: { accountCode: string }) => line.accountCode === '30101');
  const inventoryLines = returnJournal.lineItems.filter((line: { accountCode: string }) => line.accountCode === '10501');
  expect(payableLines).toHaveLength(1);
  expect(payableLines[0]).toMatchObject({ debit: 500, credit: 0, partyName: 'تامین‌کننده آسیا تجارت' });
  expect(inventoryLines).toHaveLength(1);
  expect(inventoryLines[0]).toMatchObject({ debit: 0, credit: 500 });
  expect(returnJournal.debit).toBe(500);
  expect(returnJournal.credit).toBe(500);

  expect(afterReturn.invoices).toHaveLength(afterPurchase.invoices.length + 1);
  expect(afterReturn.journals).toHaveLength(afterPurchase.journals.length + 1);
  expect(pageErrors).toEqual([]);
});
