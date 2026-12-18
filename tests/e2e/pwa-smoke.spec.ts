import { test, expect } from '@playwright/test';

async function enterOfflineDashboard(page: import('@playwright/test').Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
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
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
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
  await page.goto('/');
  const manifest = page.locator('link[rel="manifest"]');
  await expect(manifest).toHaveAttribute('href', /manifest[.]webmanifest/);

  const response = await page.request.get('/manifest.webmanifest');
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
  await expect(dialog.getByLabel('فاکتور خرید مبدأ (الزامی)')).toHaveCount(0);

  // Exercise the return-type UI only; never submit or persist a sales return.
  await documentType.selectOption('sale');
  await expect(documentType).toHaveValue('sale');
  await expect(dialog.getByLabel('فاکتور خرید مبدأ (الزامی)')).toHaveCount(0);
  await dialog.getByRole('button', { name: /بستن|انصراف/ }).first().click().catch(() => undefined);
  expect(pageErrors).toEqual([]);
});
