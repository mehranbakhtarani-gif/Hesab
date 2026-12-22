import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function waitForStableAccountingStorage(page: import('@playwright/test').Page) {
  const keys = [
    'billion_hesab_inventory_v2',
    'billion_hesab_fifo_layers_v2',
    'billion_hesab_invoices_v2',
    'billion_hesab_journals_v2',
    'billion_hesab_movements_v2',
  ];
  await expect.poll(() => page.evaluate(() =>
    ['billion_hesab_inventory_v2', 'billion_hesab_journals_v2']
      .every((key) => localStorage.getItem(key) !== null)
  ), { timeout: 30_000 }).toBe(true);
  let previous = '';
  let stableSamples = 0;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const snapshot = await page.evaluate((storageKeys) =>
      JSON.stringify(storageKeys.map((key) => [key, localStorage.getItem(key)])), keys);
    if (snapshot === previous) stableSamples += 1;
    else stableSamples = 0;
    if (stableSamples >= 3) return;
    previous = snapshot;
    await page.waitForTimeout(300);
  }
  throw new Error('Accounting localStorage did not stabilize after app bootstrap.');
}

async function enterOfflineDashboard(page: import('@playwright/test').Page) {
  await page.goto('./');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  await waitForStableAccountingStorage(page);
}

test('offline entry and a true offline reload render the accounting dashboard', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await enterOfflineDashboard(page);
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) throw new Error('Service workers are unavailable');
    await navigator.serviceWorker.ready;
  });
  await expect.poll(
    () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    { timeout: 30_000 },
  ).toBe(true);

  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#root')).not.toBeEmpty();
  expect(pageErrors).toEqual([]);
});

test('inventory, treasury, and financial reports open without runtime errors or posting data', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await enterOfflineDashboard(page);

  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'سفارش‌های خرید' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'مدیریت انبار مرکزی و بهای تمام‌شده FIFO' })).toBeVisible();

  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: /دارایی، حقوق و گزارش‌ها/ }).click();
  await sidebar.getByRole('button', { name: 'خزانه و چک‌ها', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'خزانه‌داری، چک‌های صیادی، ارز و دفتر اموال ثابت' })).toBeVisible();

  await sidebar.getByRole('button', { name: 'گزارش‌های مالی', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /مرکز جامع گزارش‌های مالی/ })).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test('the production build exposes the PWA manifest', async ({ page }) => {
  await page.goto('./');
  const manifest = page.locator('link[rel="manifest"]');
  await expect(manifest).toHaveAttribute('href', /manifest[.]webmanifest/);

  const response = await page.request.get('manifest.webmanifest');
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.name).toContain('بیلیون');
  expect(body.start_url).toBeTruthy();
});

test('purchase-return composer requires a registered source purchase invoice', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).click();
  await expect(page.getByRole('button', { name: 'صدور فاکتور جدید' })).toBeVisible();

  await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();
  const dialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
  await expect(dialog).toBeVisible();

  const documentType = dialog.getByLabel('نوع سند');
  await documentType.selectOption('purchase_return');
  const sourceInvoice = dialog.getByLabel('فاکتور خرید مبدأ (الزامی)');
  await expect(sourceInvoice).toBeVisible();
  await expect(sourceInvoice).toHaveAttribute('required', '');

  // Changing back to a normal sale must remove the purchase-return-only source field.
  await documentType.selectOption('sale');
  await expect(dialog.getByLabel('فاکتور خرید مبدأ (الزامی)')).toHaveCount(0);
  await documentType.selectOption('purchase_return');
  await expect(dialog.getByLabel('فاکتور خرید مبدأ (الزامی)')).toBeVisible();

  // This is a read-only UI validation: do not submit or persist a test invoice.
  await expect(dialog.getByText('فاکتور خرید مبدأ (الزامی)')).toBeVisible();
  await dialog.getByRole('button', { name: /بستن|انصراف/ }).first().click().catch(() => undefined);
  expect(pageErrors).toEqual([]);
});

test('purchase-order workspace validates a draft without creating orders or FIFO receipts', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const purchaseOrders = page.getByRole('heading', { name: 'سفارش‌های خرید' }).locator('xpath=../..');
  await expect(purchaseOrders).toBeVisible();
  await expect(purchaseOrders.getByText('ثبت سفارش، تأیید، سفارش‌گذاری و دریافت کالا با ثبت لایه FIFO؛ سفارش به‌تنهایی بدهی ایجاد نمی‌کند.')).toBeVisible();

  // Force the supplier selector to its empty option. The validation path must stop
  // before onCreate, so this test never creates a purchase order or inventory layer.
  const supplierSelect = purchaseOrders.locator('select').first();
  await expect(supplierSelect).toBeVisible();
  await supplierSelect.selectOption('');
  await purchaseOrders.getByRole('button', { name: 'ایجاد پیش‌نویس سفارش' }).click();
  await expect(purchaseOrders.getByRole('alert')).toHaveText('تأمین‌کننده و حداقل یک قلم کالا را انتخاب کنید.');

  await expect(purchaseOrders.getByText('هنوز سفارش خریدی ثبت نشده است.')).toBeVisible();
  await expect(purchaseOrders.getByRole('button', { name: 'ثبت دریافت و ورود FIFO' })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('sales-return composer exposes the return document type without purchase-source controls', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).click();
  await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();

  const dialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
  await expect(dialog).toBeVisible();
  const documentType = dialog.getByLabel('نوع سند');
  await expect(documentType.locator('option[value="sale_return"]')).toHaveCount(1);

  await documentType.selectOption('sale_return');
  await expect(documentType).toHaveValue('sale_return');
  const sourceInvoice = dialog.getByLabel('فاکتور فروش مبدأ');
  await expect(sourceInvoice).toBeVisible();
  await expect(sourceInvoice).toHaveAttribute('required', '');
  await expect(sourceInvoice.locator('option').first()).toContainText('انتخاب فاکتور فروش ثبت‌شده');

  // Switching away from a sales return removes its source-invoice requirement.
  await documentType.selectOption('sale');
  await expect(documentType).toHaveValue('sale');
  await expect(dialog.getByLabel('فاکتور فروش مبدأ')).toHaveCount(0);
  await expect(dialog.getByLabel('فاکتور خرید مبدأ (الزامی)')).toHaveCount(0);
  await dialog.getByRole('button', { name: /بستن|انصراف/ }).first().click().catch(() => undefined);
  expect(pageErrors).toEqual([]);
});

test('purchase order receipt updates stock and FIFO atomically without creating a payable or journal', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_purchase_orders_v1', JSON.stringify([]));
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify([]));
  });
  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const workspace = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'سفارش‌های خرید' }),
  }).first();
  await expect(workspace).toBeVisible();

  const baseline = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
  }));
  const targetItem = baseline.inventory[0];
  expect(targetItem).toBeTruthy();

  await workspace.locator('input[placeholder="شماره سفارش (اختیاری)"]').fill('PO-E2E-RECEIPT-001');
  const selects = workspace.locator('select');
  await selects.nth(0).selectOption('p-3');
  await selects.nth(1).selectOption(targetItem.id);
  const orderInputs = workspace.locator('input[type="number"]');
  await orderInputs.nth(0).fill('3');
  await orderInputs.nth(1).fill('500');
  await workspace.getByRole('button', { name: 'ایجاد پیش‌نویس سفارش' }).click();

  const orderCard = workspace.locator('article').filter({ hasText: 'PO-E2E-RECEIPT-001' });
  await expect(orderCard).toContainText('پیش‌نویس');
  await orderCard.getByRole('button', { name: 'تأیید سفارش' }).click();
  await expect(orderCard).toContainText('تأییدشده');
  await orderCard.locator('input[type="date"]').fill('2026-12-20');
  await orderCard.getByRole('button', { name: 'ثبت سفارش نزد فروشنده' }).click();
  await expect(orderCard).toContainText('سفارش‌گذاری‌شده');

  const receiveButton = workspace.getByRole('button', { name: 'ثبت دریافت و ورود FIFO' });
  const receivePanel = receiveButton.locator('xpath=..');
  await receivePanel.locator('input[type="number"]').nth(0).fill('2');
  await receivePanel.locator('input[type="number"]').nth(1).fill('650');
  await receivePanel.locator('input[type="date"]').fill('2026-12-19');
  await receivePanel.locator('input[type="text"], input:not([type])').fill('GRN-E2E-001');
  await receiveButton.click();

  await expect(page.getByText(/رسید GRN-E2E-001 ثبت شد؛ موجودی و FIFO به‌روزرسانی شدند/)).toBeVisible();
  await expect(orderCard).toContainText('دریافت ناقص');
  const persisted = await page.evaluate(() => ({
    orders: JSON.parse(localStorage.getItem('billion_hesab_purchase_orders_v1') || '[]'),
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
  }));
  const savedOrder = persisted.orders.find((order: { orderNumber: string }) => order.orderNumber === 'PO-E2E-RECEIPT-001');
  expect(savedOrder).toBeTruthy();
  expect(savedOrder.lines[0]).toMatchObject({ receivedQuantity: 2, receivedValue: 1300 });
  expect(savedOrder.receipts).toHaveLength(1);
  const savedItem = persisted.inventory.find((item: { id: string }) => item.id === targetItem.id);
  expect(savedItem.qtyOnHand).toBe(targetItem.qtyOnHand + 2);
  expect(savedItem.totalValue).toBe(targetItem.totalValue + 1300);
  expect(persisted.fifoLayers).toHaveLength(baseline.fifoLayers.length + 1);
  expect(persisted.fifoLayers).toEqual(expect.arrayContaining(baseline.fifoLayers));
  const receivedLayer = persisted.fifoLayers.find((layer: { sourceDoc: string }) => layer.sourceDoc === 'GRN-E2E-001');
  expect(receivedLayer).toMatchObject({
    sku: targetItem.sku, initialQty: 2, remainingQty: 2, unitCost: 650, sourceDoc: 'GRN-E2E-001',
  });
  expect(persisted.movements.some((movement: { referenceDoc: string; qty: number; type: string }) =>
    movement.referenceDoc === 'GRN-E2E-001' && movement.qty === 2 && movement.type === 'ورود'
  )).toBe(true);
  expect(persisted.journals).toBe(baseline.journals);
  expect(persisted.invoices).toBe(baseline.invoices);
  expect(pageErrors).toEqual([]);
});

test('purchase order receipt is blocked in a locked fiscal year without changing stock or FIFO', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const order = {
    id: 'po-locked-e2e',
    orderNumber: 'PO-LOCKED-E2E',
    supplierPartyId: 'p-3',
    supplierName: 'تامین‌کننده آسیا تجارت',
    createdAt: '2026-12-18T10:00:00.000Z',
    approvedAt: '2026-12-18T11:00:00.000Z',
    orderedAt: '2026-12-18T12:00:00.000Z',
    status: 'سفارش‌گذاری‌شده',
    notes: 'Playwright locked-period fixture',
    lines: [{
      inventoryItemId: 'inv-k1',
      sku: 'SKU-1042',
      productName: 'پانل کامپوزیت آلومینیوم (بسته ۲۴ عددی)',
      warehouse: 'انبار مرکزی FIFO',
      unit: 'کیلوگرم',
      quantity: 3,
      receivedQuantity: 0,
      estimatedUnitCost: 500,
      receivedValue: 0,
    }],
    receipts: [],
    estimatedTotal: 1500,
  };
  await page.addInitScript((fixture) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_purchase_orders_v1', JSON.stringify([fixture]));
    localStorage.setItem('hesab_locked_fiscal_years', JSON.stringify(['2026']));
  }, order);
  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const workspace = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'سفارش‌های خرید' }),
  }).first();
  await expect.poll(
    () => page.evaluate(() => localStorage.getItem('billion_hesab_fifo_layers_v2')),
    { timeout: 30_000 },
  ).not.toBeNull();
  const baseline = await page.evaluate(() => ({
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifoLayers: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    movements: localStorage.getItem('billion_hesab_movements_v2'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
  }));

  const receiveButton = workspace.getByRole('button', { name: 'ثبت دریافت و ورود FIFO' });
  const receivePanel = receiveButton.locator('xpath=..');
  await receivePanel.locator('input[type="number"]').nth(0).fill('1');
  await receivePanel.locator('input[type="number"]').nth(1).fill('650');
  await receivePanel.locator('input[type="date"]').fill('2026-12-19');
  await receivePanel.locator('input[type="text"], input:not([type])').fill('GRN-LOCKED-E2E');
  await receiveButton.click();

  await expect(workspace.getByRole('alert')).toHaveText('تاریخ رسید در دوره مالی قفل‌شده قرار دارد؛ دریافت کالا متوقف شد.');
  const after = await page.evaluate(() => ({
    orders: JSON.parse(localStorage.getItem('billion_hesab_purchase_orders_v1') || '[]'),
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifoLayers: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    movements: localStorage.getItem('billion_hesab_movements_v2'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
  }));
  expect(after.orders[0]).toMatchObject({
    id: 'po-locked-e2e', status: 'سفارش‌گذاری‌شده', receipts: [],
    lines: [expect.objectContaining({ receivedQuantity: 0, receivedValue: 0 })],
  });
  expect(after.inventory).toBe(baseline.inventory);
  expect(after.fifoLayers).toBe(baseline.fifoLayers);
  expect(after.movements).toBe(baseline.movements);
  expect(after.journals).toBe(baseline.journals);
  expect(after.invoices).toBe(baseline.invoices);
  expect(pageErrors).toEqual([]);
});


test('PO-linked supplier invoice posts one payable and ledger entry without receiving stock twice', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_purchase_orders_v1', JSON.stringify([]));
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify([]));
  });
  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const inventoryWorkspace = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'سفارش‌های خرید' }),
  }).first();
  // IndexedDB hydration can complete after the dashboard shell is visible.
  // Wait for the seeded inventory before taking the test's baseline snapshot.
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]').length,
  ), { timeout: 15_000 }).toBeGreaterThan(0);

  const initial = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
  }));
  const targetItem = initial.inventory[0];
  expect(targetItem).toBeTruthy();

  await inventoryWorkspace.locator('input[placeholder="شماره سفارش (اختیاری)"]').fill('PO-E2E-INVOICE-001');
  const orderSelects = inventoryWorkspace.locator('select');
  await orderSelects.nth(0).selectOption('p-3');
  await orderSelects.nth(1).selectOption(targetItem.id);
  const orderNumbers = inventoryWorkspace.locator('input[type="number"]');
  await orderNumbers.nth(0).fill('3');
  await orderNumbers.nth(1).fill('500');
  await inventoryWorkspace.getByRole('button', { name: 'ایجاد پیش‌نویس سفارش' }).click();

  const orderCard = inventoryWorkspace.locator('article').filter({ hasText: 'PO-E2E-INVOICE-001' });
  await orderCard.getByRole('button', { name: 'تأیید سفارش' }).click();
  await orderCard.locator('input[type="date"]').fill('2026-12-20');
  await orderCard.getByRole('button', { name: 'ثبت سفارش نزد فروشنده' }).click();

  const receiveButton = inventoryWorkspace.getByRole('button', { name: 'ثبت دریافت و ورود FIFO' });
  const receivePanel = receiveButton.locator('xpath=..');
  await receivePanel.locator('input[type="number"]').nth(0).fill('2');
  await receivePanel.locator('input[type="number"]').nth(1).fill('650');
  await receivePanel.locator('input[type="date"]').fill('2026-12-19');
  await receivePanel.locator('input[type="text"], input:not([type])').fill('GRN-E2E-INVOICE-001');
  await receiveButton.click();
  await expect(page.getByText(/رسید GRN-E2E-INVOICE-001 ثبت شد/)).toBeVisible();

  const afterReceipt = await page.evaluate(() => ({
    orders: JSON.parse(localStorage.getItem('billion_hesab_purchase_orders_v1') || '[]'),
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
  }));
  const order = afterReceipt.orders.find((candidate: { orderNumber: string }) =>
    candidate.orderNumber === 'PO-E2E-INVOICE-001');
  expect(order).toBeTruthy();
  const receipt = order.receipts[0];
  const receiptLayerId = `po-receipt-${order.id}-${receipt.id}`;
  const receivedLayer = afterReceipt.fifoLayers.find((layer: { id: string }) => layer.id === receiptLayerId);
  expect(receivedLayer).toBeTruthy();
  const inventoryAfterReceipt = afterReceipt.inventory.find((item: { id: string }) => item.id === targetItem.id);
  const invoicesBefore = afterReceipt.invoices.length;

  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).click();
  await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();
  const dialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('نوع سند').selectOption('purchase');
  await dialog.getByLabel('سفارش خرید مرتبط (اختیاری)').selectOption(order.id);
  await dialog.getByPlaceholder('مثلاً: نساجی کویر یزد').fill('تامین‌کننده آسیا تجارت');

  const productLine = dialog.getByPlaceholder('شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)...');
  await productLine.fill(targetItem.name);
  const quantityInput = dialog.locator('label').filter({ hasText: 'مقدار (' }).locator('input[type="number"]');
  await quantityInput.fill('2');
  const unitPriceInput = dialog.locator('label').filter({ hasText: 'فی واحد (ریال)' }).locator('input[type="number"]');
  await unitPriceInput.fill('650');
  const vatInput = dialog.locator('label').filter({ hasText: 'مالیات (٪)' }).locator('input[type="number"]');
  await vatInput.fill('0');
  await dialog.getByRole('button', { name: 'ثبت و صدور فاکتور' }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });

  const posted = await page.evaluate(() => ({
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
  }));
  const invoice = posted.invoices.find((candidate: { purchaseOrderId?: string; invoiceType: string }) =>
    candidate.invoiceType === 'purchase' && candidate.purchaseOrderId === order.id);
  expect(invoice).toBeTruthy();
  expect(invoice).toMatchObject({
    partyName: 'تامین‌کننده آسیا تجارت',
    partyCode: 'S-2015',
    purchaseOrderId: order.id,
    stockPosted: true,
    amount: 1300,
    vatAmount: 0,
    creditAmount: 1300,
  });
  expect(invoice.fifoConsumptions).toEqual([
    expect.objectContaining({
      layerId: receiptLayerId,
      inventoryItemId: targetItem.id,
      sku: targetItem.sku,
      quantity: 2,
      unitCost: 650,
      totalCost: 1300,
    }),
  ]);

  const savedInventory = posted.inventory.find((item: { id: string }) => item.id === targetItem.id);
  expect(savedInventory).toEqual(inventoryAfterReceipt);
  expect(posted.fifoLayers).toEqual(afterReceipt.fifoLayers);
  expect(posted.movements).toEqual(afterReceipt.movements);

  const newInvoiceJournals = posted.journals.filter(
    (journal: { reference?: string }) => journal.reference === invoice.invoiceNumber,
  );
  expect(newInvoiceJournals).toHaveLength(1);
  const journal = newInvoiceJournals[0];
  const apLines = journal.lineItems.filter((line: { accountCode: string }) => line.accountCode === '30101');
  const inventoryLines = journal.lineItems.filter((line: { accountCode: string }) => line.accountCode === '10501');
  expect(apLines).toHaveLength(1);
  expect(apLines[0]).toMatchObject({ debit: 0, credit: 1300, partyName: 'تامین‌کننده آسیا تجارت' });
  expect(inventoryLines).toHaveLength(1);
  expect(inventoryLines[0]).toMatchObject({ debit: 1300, credit: 0 });
  expect(journal.debit).toBe(1300);
  expect(journal.credit).toBe(1300);
  expect(posted.invoices).toHaveLength(invoicesBefore + 1);
  expect(posted.journals.filter((entry: { reference?: string }) => entry.reference === invoice.invoiceNumber)).toHaveLength(1);

  // The received quantity is fully invoiced. A second invoice against the same
  // PO must fail before changing any canonical record or creating another payable.
  await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();
  const secondDialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
  await secondDialog.getByLabel('نوع سند').selectOption('purchase');
  await secondDialog.getByLabel('سفارش خرید مرتبط (اختیاری)').selectOption(order.id);
  await secondDialog.getByPlaceholder('مثلاً: نساجی کویر یزد').fill('تامین‌کننده آسیا تجارت');
  await secondDialog.getByPlaceholder('شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)...').fill(targetItem.name);
  await secondDialog.locator('label').filter({ hasText: 'مقدار (' }).locator('input[type="number"]').fill('1');
  await secondDialog.locator('label').filter({ hasText: 'فی واحد (ریال)' }).locator('input[type="number"]').fill('650');
  await secondDialog.locator('label').filter({ hasText: 'مالیات (٪)' }).locator('input[type="number"]').fill('0');
  await secondDialog.getByRole('button', { name: 'ثبت و صدور فاکتور' }).click();
  await expect(page.getByText(/از دریافت تأییدشده بیشتر است/)).toBeVisible();

  const afterRejectedInvoice = await page.evaluate(() => ({
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
  }));
  expect(afterRejectedInvoice.invoices).toHaveLength(posted.invoices.length);
  expect(afterRejectedInvoice.journals).toHaveLength(posted.journals.length);
  expect(afterRejectedInvoice.inventory).toEqual(posted.inventory);
  expect(afterRejectedInvoice.fifoLayers).toEqual(posted.fifoLayers);
  expect(afterRejectedInvoice.movements).toEqual(posted.movements);
  expect(pageErrors).toEqual([]);
});


test('sales invoice issues FIFO stock once and posts balanced revenue, receivable and COGS', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_invoices_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_movements_v2', JSON.stringify([]));
  });
  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const baseline = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
  }));
  const targetItem = baseline.inventory.find((item: { qtyOnHand: number }) => item.qtyOnHand >= 1);
  expect(targetItem).toBeTruthy();
  const sourceLayer = baseline.fifoLayers
    .filter((layer: { sku: string; remainingQty: number; warehouse: string }) =>
      layer.sku === targetItem.sku && layer.remainingQty >= 1 && layer.warehouse === targetItem.warehouse)
    .sort((a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date))[0];
  expect(sourceLayer).toBeTruthy();

  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).first().click();
  await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();
  const dialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('نوع سند').selectOption('sale');
  await dialog.getByPlaceholder('مثلاً: نساجی کویر یزد').fill('مشتری آزمون فروش FIFO');
  await dialog.getByPlaceholder('شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)...').fill(targetItem.name);
  await dialog.locator('label').filter({ hasText: 'مقدار (' }).locator('input[type="number"]').fill('1');
  await dialog.locator('label').filter({ hasText: 'فی واحد (ریال)' }).locator('input[type="number"]').fill('2000');
  await dialog.locator('label').filter({ hasText: 'تخفیف (٪)' }).locator('input[type="number"]').fill('0');
  await dialog.locator('label').filter({ hasText: 'مالیات (٪)' }).locator('input[type="number"]').fill('0');
  await dialog.getByRole('button', { name: 'ثبت و صدور فاکتور' }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });

  const posted = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
  }));
  const invoice = posted.invoices.find((item: { invoiceType: string; partyName: string }) =>
    item.invoiceType === 'sale' && item.partyName === 'مشتری آزمون فروش FIFO');
  expect(invoice).toBeTruthy();
  expect(invoice).toMatchObject({ stockPosted: true, amount: 2000, vatAmount: 0, creditAmount: 2000 });
  const inventoryAfter = posted.inventory.find((item: { id: string }) => item.id === targetItem.id);
  expect(inventoryAfter.qtyOnHand).toBe(targetItem.qtyOnHand - 1);
  const consumedLayer = posted.fifoLayers.find((layer: { id: string }) => layer.id === sourceLayer.id);
  expect(consumedLayer.remainingQty).toBe(sourceLayer.remainingQty - 1);
  const movement = posted.movements.find((entry: { referenceDoc: string }) => entry.referenceDoc === invoice.invoiceNumber);
  expect(movement).toMatchObject({ type: 'خروج', sku: targetItem.sku, qty: 1, unitCost: sourceLayer.unitCost });
  const journal = posted.journals.find((entry: { reference?: string }) => entry.reference === invoice.invoiceNumber);
  expect(journal).toBeTruthy();
  const lines = journal.lineItems;
  expect(lines).toEqual(expect.arrayContaining([
    expect.objectContaining({ accountCode: '10401', debit: 2000, credit: 0 }),
    expect.objectContaining({ accountCode: '60101', debit: 0, credit: 2000 }),
    expect.objectContaining({ accountCode: '70101', debit: sourceLayer.unitCost, credit: 0 }),
    expect.objectContaining({ accountCode: '10501', debit: 0, credit: sourceLayer.unitCost }),
  ]));
  expect(journal.debit).toBe(2000 + sourceLayer.unitCost);
  expect(journal.credit).toBe(2000 + sourceLayer.unitCost);
  expect(posted.invoices).toHaveLength(baseline.invoices.length + 1);
  expect(posted.journals.filter((entry: { reference?: string }) => entry.reference === invoice.invoiceNumber)).toHaveLength(1);
  expect(pageErrors).toEqual([]);
});


test('sales return restores exact source FIFO cost and blocks cumulative over-return', async ({ page }) => {
  test.setTimeout(150_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_invoices_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_movements_v2', JSON.stringify([]));
  });
  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();
  const baseline = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
  }));
  const targetItem = baseline.inventory.find((item: { qtyOnHand: number }) => item.qtyOnHand >= 1);
  expect(targetItem).toBeTruthy();

  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).first().click();
  await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();
  let dialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
  await dialog.getByLabel('نوع سند').selectOption('sale');
  await dialog.getByPlaceholder('مثلاً: نساجی کویر یزد').fill('مشتری آزمون مرجوعی FIFO');
  await dialog.getByPlaceholder('شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)...').fill(targetItem.name);
  await dialog.locator('label').filter({ hasText: 'مقدار (' }).locator('input[type="number"]').fill('1');
  await dialog.locator('label').filter({ hasText: 'فی واحد (ریال)' }).locator('input[type="number"]').fill('2000');
  await dialog.locator('label').filter({ hasText: 'تخفیف (٪)' }).locator('input[type="number"]').fill('0');
  await dialog.locator('label').filter({ hasText: 'مالیات (٪)' }).locator('input[type="number"]').fill('0');
  await dialog.getByRole('button', { name: 'ثبت و صدور فاکتور' }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });

  const afterSale = await page.evaluate(() => ({
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
  }));
  const source = afterSale.invoices.find((invoice: { invoiceType: string; partyName: string }) =>
    invoice.invoiceType === 'sale' && invoice.partyName === 'مشتری آزمون مرجوعی FIFO');
  expect(source).toBeTruthy();
  expect(source.fifoConsumptions).toHaveLength(1);
  expect(source.fifoConsumptions[0]).toMatchObject({
    invoiceLineId: source.items[0].id, sku: targetItem.sku, quantity: 1,
    totalCost: source.fifoConsumptions[0].unitCost,
  });

  const issueReturn = async () => {
    await page.getByRole('button', { name: 'صدور فاکتور جدید' }).click();
    const returnDialog = page.getByRole('dialog', { name: 'صدور فاکتور جدید' });
    await returnDialog.getByLabel('نوع سند').selectOption('sale_return');
    await returnDialog.getByLabel('فاکتور فروش مبدأ').selectOption(source.id);
    await returnDialog.getByPlaceholder('شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)...').fill(targetItem.name);
    await returnDialog.locator('label').filter({ hasText: 'مقدار (' }).locator('input[type="number"]').fill('1');
    await returnDialog.locator('label').filter({ hasText: 'فی واحد (ریال)' }).locator('input[type="number"]').fill('2000');
    await returnDialog.locator('label').filter({ hasText: 'تخفیف (٪)' }).locator('input[type="number"]').fill('0');
    await returnDialog.locator('label').filter({ hasText: 'مالیات (٪)' }).locator('input[type="number"]').fill('0');
    await returnDialog.getByRole('button', { name: 'ثبت و صدور فاکتور' }).click();
    return returnDialog;
  };

  dialog = await issueReturn();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  const afterReturn = await page.evaluate(() => ({
    invoices: JSON.parse(localStorage.getItem('billion_hesab_invoices_v2') || '[]'),
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    journals: JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
  }));
  const returned = afterReturn.invoices.find((invoice: { invoiceType: string; sourceInvoiceId?: string }) =>
    invoice.invoiceType === 'sale_return' && invoice.sourceInvoiceId === source.id);
  expect(returned).toBeTruthy();
  expect(returned.items[0].sourceLineId).toBe(source.items[0].id);
  expect(returned.fifoConsumptions).toEqual([
    expect.objectContaining({
      sourceInvoiceLineId: source.items[0].id,
      layerId: source.fifoConsumptions[0].layerId,
      quantity: 1,
      unitCost: source.fifoConsumptions[0].unitCost,
      totalCost: source.fifoConsumptions[0].totalCost,
    }),
  ]);
  const restoredInventory = afterReturn.inventory.find((item: { id: string }) => item.id === targetItem.id);
  expect(restoredInventory.qtyOnHand).toBe(targetItem.qtyOnHand);
  const returnedLayers = afterReturn.fifoLayers.filter((layer: { sourceDoc: string }) =>
    layer.sourceDoc === returned.invoiceNumber);
  expect(returnedLayers).toHaveLength(1);
  expect(returnedLayers[0]).toMatchObject({
    sku: targetItem.sku, initialQty: 1, remainingQty: 1,
    unitCost: source.fifoConsumptions[0].unitCost,
  });
  const returnJournal = afterReturn.journals.find((journal: { reference?: string }) =>
    journal.reference === returned.invoiceNumber);
  expect(returnJournal).toBeTruthy();
  expect(returnJournal.debit).toBe(returnJournal.credit);
  expect(returnJournal.lineItems).toEqual(expect.arrayContaining([
    expect.objectContaining({ accountCode: '10501', debit: source.fifoConsumptions[0].totalCost, credit: 0 }),
    expect.objectContaining({ accountCode: '70101', debit: 0, credit: source.fifoConsumptions[0].totalCost }),
  ]));

  const snapshot = await page.evaluate(() => ({
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifoLayers: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    movements: localStorage.getItem('billion_hesab_movements_v2'),
  }));
  const rejectedDialog = await issueReturn();
  await expect(page.getByText(/از مقدار فروش فاکتور مبدأ بیشتر است/)).toBeVisible();
  expect(await page.evaluate(() => ({
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifoLayers: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    movements: localStorage.getItem('billion_hesab_movements_v2'),
  }))).toEqual(snapshot);
  await rejectedDialog.getByRole('button', { name: /بستن|انصراف/ }).first().click().catch(() => undefined);
  expect(pageErrors).toEqual([]);
});

test('Smart Reorder panel filters and quantity overrides do not post inventory or accounting data', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const panel = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'هوشمندی سفارش مجدد · الگوی Billion' }),
  }).first();
  await expect(panel).toBeVisible();

  const before = await page.evaluate(() => ({
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifo: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
  }));

  await panel.getByLabel('سیاست پوشش سفارش').selectOption('3x');
  await panel.getByLabel('فوریت').selectOption('all');
  const quantityOverride = panel.locator('input[aria-label^="مقدار سفارش"]').first();
  await expect(quantityOverride).toBeVisible();
  await quantityOverride.fill('7');
  await expect(quantityOverride).toHaveValue('7');

  await panel.getByLabel('جستجوی کالا').fill('no-such-inventory-item');
  await expect(panel.getByText('موردی با فیلتر فعلی پیدا نشد.')).toBeVisible();
  await panel.getByLabel('جستجوی کالا').fill('');

  const after = await page.evaluate(() => ({
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifo: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
  }));
  expect(after).toEqual(before);
  expect(pageErrors).toEqual([]);
});


test('Smart Reorder copies and prints the current requisition without posting data', async ({ page }) => {
  test.setTimeout(90_000);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await enterOfflineDashboard(page);
  await page.evaluate(() => {
    Object.defineProperty(window, 'print', {
      configurable: true,
      value: () => {
        (window as unknown as { __smartReorderPrintCalled?: boolean }).__smartReorderPrintCalled = true;
      },
    });
  });
  await page.getByRole('button', { name: 'انبار و کالا', exact: true }).click();

  const panel = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'هوشمندی سفارش مجدد · الگوی Billion' }),
  }).first();
  await expect(panel).toBeVisible();
  const before = await page.evaluate(() => ({
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifo: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
  }));

  const quantityOverride = panel.locator('input[aria-label^="مقدار سفارش"]').first();
  await quantityOverride.fill('9');
  await panel.getByRole('button', { name: 'کپی فهرست سفارش' }).click();
  await expect(panel.getByRole('status')).toContainText('کپی شد');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('SKU');

  await panel.getByRole('button', { name: 'چاپ فهرست سفارش' }).click();
  await expect.poll(() => page.evaluate(() =>
    Boolean((window as unknown as { __smartReorderPrintCalled?: boolean }).__smartReorderPrintCalled)
  )).toBe(true);
  await page.emulateMedia({ media: 'print' });
  const printArea = page.locator('#smart-reorder-print-area');
  await expect(printArea).toHaveCount(1);
  await expect(printArea).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => document.body.classList.remove('smart-reorder-printing'));

  const after = await page.evaluate(() => ({
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifo: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    journals: localStorage.getItem('billion_hesab_journals_v2'),
    invoices: localStorage.getItem('billion_hesab_invoices_v2'),
  }));
  expect(after).toEqual(before);
});


test('storage conflict warning exports both copies without mutating either', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await enterOfflineDashboard(page);

  // Wait for the app's canonical local-first record to be seeded from localStorage.
  await expect.poll(() => page.evaluate(async () => {
    const key = 'billion_hesab_company_v2';
    const raw = localStorage.getItem(key);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction('records', 'readonly');
        const request = tx.objectStore('records').get('company');
        request.onsuccess = () => resolve(
          raw !== null && JSON.stringify(request.result?.data) === raw
        );
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => db.close();
      });
    } catch (error) {
      db.close();
      throw error;
    }
  }), { timeout: 30_000 }).toBe(true);

  const fixture = await page.evaluate(async () => {
    const key = 'billion_hesab_company_v2';
    const originalRaw = localStorage.getItem(key);
    if (!originalRaw) throw new Error('Company settings fixture is missing');
    const original = JSON.parse(originalRaw) as Record<string, unknown>;
    const localCopy = { ...original, __recoveryTestMarker: 'local-copy' };
    const vaultCopy = { ...original, __recoveryTestMarker: 'vault-copy' };
    const localRaw = JSON.stringify(localCopy);
    localStorage.setItem(key, localRaw);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put({
        key: 'company',
        data: vaultCopy,
        updatedAt: '2026-12-19T12:00:00.000Z',
        revision: 999,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    if (localStorage.getItem(key) !== localRaw) {
      throw new Error('localStorage conflict fixture was not written');
    }
    return { localRaw, vaultValue: vaultCopy };
  });

  // Confirm both divergent copies before the startup recovery guard runs.
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction('records', 'readonly');
        const request = tx.objectStore('records').get('company');
        request.onsuccess = () => resolve(
          JSON.parse(localStorage.getItem('billion_hesab_company_v2') ?? 'null')?.__recoveryTestMarker === 'local-copy' &&
          request.result?.data?.__recoveryTestMarker === 'vault-copy'
        );
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => db.close();
      });
    } catch (error) {
      db.close();
      throw error;
    }
  })).toBe(true);

  await page.reload();

  const warning = page.getByRole('alert').filter({ hasText: 'اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد' });
  await expect(warning).toBeVisible({ timeout: 30_000 });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'دریافت بستهٔ بازیابی' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^hesab-storage-recovery-.*[.]json$/);

  const stream = await download.createReadStream();
  if (!stream) throw new Error('Recovery bundle download stream is unavailable');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const bundle = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  expect(bundle.format).toBe('hesab-storage-recovery-v1');
  expect(bundle.conflicts).toHaveLength(1);
  expect(JSON.parse(bundle.conflicts[0].localStorageRaw).__recoveryTestMarker).toBe('local-copy');
  expect(bundle.conflicts[0].indexedDbValue.__recoveryTestMarker).toBe('vault-copy');

  const afterExport = await page.evaluate(async () => {
    const key = 'billion_hesab_company_v2';
    const localStorageRaw = localStorage.getItem(key);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const indexedDbValue = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('records', 'readonly');
      const request = tx.objectStore('records').get('company');
      request.onsuccess = () => resolve(request.result?.data);
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => db.close();
    });
    return { localStorageRaw, indexedDbValue };
  });
  expect(afterExport.localStorageRaw).toBe(fixture.localRaw);
  expect(afterExport.indexedDbValue).toEqual(fixture.vaultValue);
  expect(pageErrors).toEqual([]);
});

test('bank reconciliation review survives a browser reload through IndexedDB', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await enterOfflineDashboard(page);

  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'ثبت سریع' }).click();
  await page.getByRole('button', { name: 'تطبیق بانکی فوری' }).click();
  const dialog = page.getByRole('dialog', { name: 'تطبیق صورت‌حساب بانکی' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('هنوز گزارشی ذخیره نشده است.')).toBeVisible();

  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'bank-statement.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('1404/09/27,واریز پایا,42800000,0,SH-88412', 'utf8'),
  });
  await expect(dialog.getByText(/ردیف وارد و گزارش در IndexedDB همین دستگاه ذخیره شد/)).toBeVisible();
  await dialog.getByRole('button', { name: 'تأیید تطبیق' }).click();
  await expect(dialog.getByText('تطبیق تأیید و در IndexedDB همین دستگاه ذخیره شد.')).toBeVisible();
  await expect(dialog.getByText('وضعیت: تأییدشده')).toBeVisible();

  await page.reload();
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  await sidebar.hover();
  await page.getByRole('button', { name: 'ثبت سریع' }).click();
  await page.getByRole('button', { name: 'تطبیق بانکی فوری' }).click();
  const recoveredDialog = page.getByRole('dialog', { name: 'تطبیق صورت‌حساب بانکی' });
  await expect(recoveredDialog.getByText('آخرین تطبیق از IndexedDB همین دستگاه بازیابی شد.')).toBeVisible();
  await expect(recoveredDialog.getByText('وضعیت: تأییدشده')).toBeVisible();
  expect(pageErrors).toEqual([]);
});


test('full JSON backup restores the complete bank reconciliation session namespace', async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  // Expand the system group deterministically before React hydrates the sidebar.
  await page.addInitScript(() => {
    localStorage.setItem('bh_sidebar_groups', JSON.stringify({
      core: true, commercial: true, enterprise: false, system: true,
    }));
  });
  await enterOfflineDashboard(page);

  const openReconciliation = async () => {
    const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
    await sidebar.hover();
    await sidebar.getByRole('button', { name: 'ثبت سریع' }).click();
    await page.getByRole('button', { name: 'تطبیق بانکی فوری' }).click();
    return page.getByRole('dialog', { name: 'تطبیق صورت‌حساب بانکی' });
  };
  const openBackupSettings = async () => {
    const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
    await sidebar.hover();
    await sidebar.getByRole('button', { name: 'تنظیمات سیستم', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'تنظیمات کاربری، شرکت و فاکتور' });
    await expect(settings).toBeVisible();
    await settings.getByRole('button', { name: 'اسنپ‌شات محلی و پشتیبان' }).click();
    return settings;
  };
  const readReconciliationMeta = async () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const entries = await new Promise<Array<{ key: string; value: unknown }>>((resolve, reject) => {
      const tx = db.transaction('meta', 'readonly');
      const request = tx.objectStore('meta').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => db.close();
    });
    return entries.filter((entry) => entry.key.startsWith('bankReconciliation:session:'));
  });

  // Create and confirm the first report, then export a full backup containing it.
  let dialog = await openReconciliation();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'first-bank-statement.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('1404/09/27,واریز پایا,42800000,0,SH-88412', 'utf8'),
  });
  await expect(dialog.getByText(/ردیف وارد و گزارش در IndexedDB همین دستگاه ذخیره شد/)).toBeVisible();
  await dialog.getByRole('button', { name: 'تأیید تطبیق' }).click();
  await expect(dialog.getByText('وضعیت: تأییدشده')).toBeVisible();
  const firstSessions = await readReconciliationMeta();
  expect(firstSessions).toHaveLength(1);
  const firstSessionId = firstSessions[0].key.slice('bankReconciliation:session:'.length);

  // The reconciliation dialog is modal and blocks pointer events on the sidebar.
  await dialog.getByRole('button', { name: 'بستن' }).click();
  await expect(dialog).toHaveCount(0);

  const settings = await openBackupSettings();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    settings.getByRole('button', { name: 'دانلود فایل پشتیبان JSON' }).click(),
  ]);
  const backupPath = await download.path();
  if (!backupPath) throw new Error('Playwright did not provide the downloaded backup path.');
  const backupBytes = await readFile(backupPath);
  const backupPayload = JSON.parse(backupBytes.toString('utf8')) as {
    bankReconciliation?: { lastSessionId?: string; sessions?: unknown[] };
  };
  expect(backupPayload.bankReconciliation?.lastSessionId).toBe(firstSessionId);
  expect(backupPayload.bankReconciliation?.sessions).toHaveLength(1);
  await settings.getByRole('button', { name: 'بستن تنظیمات' }).click();

  // Create a second, pending report after the backup. It must be removed by restore.
  await page.reload();
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  dialog = await openReconciliation();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'second-bank-statement.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('1404/09/28,برداشت آزمایشی,0,125000,SECOND-991', 'utf8'),
  });
  await expect(dialog.getByText(/ردیف وارد و گزارش در IndexedDB همین دستگاه ذخیره شد/)).toBeVisible();
  const beforeRestore = await readReconciliationMeta();
  expect(beforeRestore).toHaveLength(2);

  // Close the modal before navigating to backup settings; it blocks sidebar pointer events.
  await dialog.getByRole('button', { name: 'بستن' }).click();
  await expect(dialog).toHaveCount(0);

  const restoreSettings = await openBackupSettings();
  const backupInput = restoreSettings.locator('label').filter({ hasText: 'انتخاب فایل پشتیبان' }).locator('input[type="file"]');
  await backupInput.setInputFiles({
    name: 'reconciliation-roundtrip.json',
    mimeType: 'application/json',
    buffer: backupBytes,
  });
  await expect(restoreSettings.getByText('فایل پشتیبان با موفقیت بازیابی شد.')).toBeVisible({ timeout: 30_000 });

  const afterRestore = await readReconciliationMeta();
  expect(afterRestore).toHaveLength(1);
  expect(afterRestore[0].key).toBe(`bankReconciliation:session:${firstSessionId}`);
  await restoreSettings.getByRole('button', { name: 'بستن تنظیمات' }).click();
  await page.reload();
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  dialog = await openReconciliation();
  await expect(dialog.getByText('آخرین تطبیق از IndexedDB همین دستگاه بازیابی شد.')).toBeVisible();
  await expect(dialog.getByText('وضعیت: تأییدشده')).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('active role changes commit local role state and the audit event atomically', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await enterOfflineDashboard(page);

  await page.getByRole('button', { name: 'منوی حساب کاربری و تغییر نقش' }).click();
  await page.getByRole('button', { name: 'مدیر مالی (CFO)', exact: true }).click();

  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('billion_hesab_role_v2') || 'null')
  )).toBe('cfo');
  await expect.poll(() => page.evaluate(() => {
    const entries = JSON.parse(localStorage.getItem('billion_hesab_audit_logs_v2') || '[]');
    return entries.some((entry: { action?: string; module?: string }) =>
      entry.action === 'تغییر نقش فعال' && entry.module === 'تنظیمات RBAC'
    );
  })).toBe(true);

  const persisted = await page.evaluate(() => ({
    role: JSON.parse(localStorage.getItem('billion_hesab_role_v2') || 'null'),
    preferences: JSON.parse(localStorage.getItem('billion_hesab_user_prefs_v2') || '{}'),
    auditLogs: JSON.parse(localStorage.getItem('billion_hesab_audit_logs_v2') || '[]'),
  }));
  expect(persisted.role).toBe('cfo');
  expect(persisted.preferences.permissions).toBeTruthy();
  expect(persisted.auditLogs[0]).toMatchObject({
    action: 'تغییر نقش فعال',
    module: 'تنظیمات RBAC',
  });
  expect(pageErrors).toEqual([]);
});

test('cash shift close commits its Z report, adjustment journal, and audit event together', async ({ page }) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await enterOfflineDashboard(page);

  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: /دارایی، حقوق و گزارش‌ها/ }).click();
  await sidebar.getByRole('button', { name: 'خزانه و چک‌ها', exact: true }).click();
  await expect(page.getByRole('button', { name: 'بستن شیفت و گزارش Z صندوق' })).toBeVisible();
  await page.getByRole('button', { name: 'بستن شیفت و گزارش Z صندوق' }).click();

  const dialog = page.getByRole('dialog', { name: 'بستن شیفت و گزارش Z صندوق روزانه' });
  await expect(dialog).toBeVisible();
  await dialog.locator('input[type="text"]').first().fill('123456789');
  await dialog.getByRole('button', { name: 'تأیید و بستن شیفت صندوق' }).click();

  await expect.poll(() => page.evaluate(() => {
    const rows = JSON.parse(localStorage.getItem('hesab_cash_shift_z_reports_v1') || '[]');
    return rows.some((row: { voucherPosted?: boolean }) => row.voucherPosted === true);
  })).toBe(true);

  const persisted = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('records', 'readonly');
        const request = tx.objectStore('records').getAll();
        request.onsuccess = () => {
          const records = request.result as Array<{ key: string; data: unknown }>;
          const get = (key: string) => records.find((item) => item.key === key)?.data;
          resolve({
            journals: get('journals') as Array<{ id?: string; voucherType?: string }>,
            auditLogs: get('auditLogs') as Array<{ action?: string; module?: string }>,
          });
        };
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
  expect(persisted.journals.some((entry) => entry.id?.startsWith('j-cash-z-') && entry.voucherType === 'خزانه‌داری')).toBe(true);
  expect(persisted.auditLogs.some((entry) =>
    entry.action === 'بستن شیفت و ثبت گزارش Z' && entry.module === 'خزانه و صندوق'
  )).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('encrypted full backup exports from Settings and restores into a clean browser with an audit event', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const passphrase = 'Hesab-E2E-Backup-2026';

  await enterOfflineDashboard(page);
  await page.getByRole('button', { name: 'تنظیمات سیستم' }).click();
  await page.getByRole('button', { name: 'اسنپ‌شات محلی و پشتیبان' }).click();
  await page.getByPlaceholder('رمز عبور رمزگذاری (حداقل ۸ کاراکتر)').fill(passphrase);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'دانلود بکاپ رمزگذاری‌شده' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.bhesab\.enc\.json$/);
  const encryptedText = await readFile((await download.path())!, 'utf8');
  const envelope = JSON.parse(encryptedText);
  expect(envelope.alg).toBe('AES-GCM-PBKDF2');

  const sourceCompany = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('records', 'readonly');
        const request = tx.objectStore('records').get('company');
        request.onsuccess = () => resolve(request.result?.data ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
  expect(sourceCompany).toBeTruthy();

  const cleanContext = await browser.newContext();
  try {
    const cleanPage = await cleanContext.newPage();
    const cleanPageErrors: string[] = [];
    cleanPage.on('pageerror', (error) => cleanPageErrors.push(error.message));
    cleanPage.on('dialog', (dialog) => dialog.accept());
    await enterOfflineDashboard(cleanPage);
    await cleanPage.getByRole('button', { name: 'تنظیمات سیستم' }).click();
    await cleanPage.getByRole('button', { name: 'اسنپ‌شات محلی و پشتیبان' }).click();

    await cleanPage.locator('input[type="file"]').last().setInputFiles({
      name: download.suggestedFilename(),
      mimeType: 'application/json',
      buffer: Buffer.from(encryptedText, 'utf8'),
    });
    await expect(cleanPage.getByPlaceholder('رمز عبور فایل رمزگذاری‌شده...')).toBeVisible();
    await cleanPage.getByPlaceholder('رمز عبور فایل رمزگذاری‌شده...').fill(passphrase);
    await cleanPage.getByRole('button', { name: 'رمزگشایی و بازیابی' }).click();
    await expect(cleanPage.getByText('بکاپ رمزگذاری‌شده با موفقیت بازیابی شد.')).toBeVisible();

    await expect.poll(() => cleanPage.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('hesab-local-first-v1');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction('records', 'readonly');
          const request = tx.objectStore('records').get('company');
          request.onsuccess = () => resolve(request.result?.data ?? null);
          request.onerror = () => reject(request.error);
        });
      } finally {
        db.close();
      }
    })).toEqual(sourceCompany);

    await expect.poll(() => cleanPage.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('hesab-local-first-v1');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<boolean>((resolve, reject) => {
          const tx = db.transaction('records', 'readonly');
          const request = tx.objectStore('records').get('auditLogs');
          request.onsuccess = () => resolve(Array.isArray(request.result?.data) &&
            request.result.data.some((entry: { action?: string; module?: string }) =>
              entry.action === 'بازیابی پشتیبان JSON' && entry.module === 'تنظیمات'
            ));
          request.onerror = () => reject(request.error);
        });
      } finally {
        db.close();
      }
    })).toBe(true);
    expect(cleanPageErrors).toEqual([]);
  } finally {
    await cleanContext.close();
  }
  expect(pageErrors).toEqual([]);
});
