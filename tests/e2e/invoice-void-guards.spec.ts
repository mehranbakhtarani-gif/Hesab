import { test, expect, type Page } from '@playwright/test';

const invoiceStorageKey = 'billion_hesab_invoices_v2';
const journalStorageKey = 'billion_hesab_journals_v2';
const lockedYearsStorageKey = 'hesab_locked_fiscal_years';

function invoice(id: string, invoiceNumber: string, stockPosted: boolean) {
  return {
    id,
    invoiceNumber,
    invoiceType: 'sale',
    partyName: 'مشتری آزمایشی',
    partyCode: 'TEST-001',
    partyPhone: '',
    partyEmail: '',
    partyNationalId: '',
    warehouse: 'انبار مرکزی FIFO',
    date: '۱۴۰۴/۰۹/۱۲',
    dueDate: '۱۴۰۴/۰۹/۳۰',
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
    notes: 'Playwright isolated fixture',
    items: [{
      id: `line-${id}`,
      sku: 'TEST-SKU',
      productName: 'کالای آزمایشی',
      lotNumber: 'TEST-LOT',
      quantity: 1,
      unit: 'عدد',
      unitPrice: 100000,
      discountPct: 0,
      vatPct: 0,
      lineTotal: 100000,
    }],
    stockPosted,
  };
}

async function seedIsolatedInvoices(
  page: Page,
  invoices: ReturnType<typeof invoice>[],
  lockedYears: string[] = [],
) {
  await page.addInitScript(({ invoiceKey, journalKey, lockedKey, rows, years }) => {
    localStorage.setItem(invoiceKey, JSON.stringify(rows));
    localStorage.setItem(journalKey, JSON.stringify([]));
    localStorage.setItem(lockedKey, JSON.stringify(years));
  }, {
    invoiceKey: invoiceStorageKey,
    journalKey: journalStorageKey,
    lockedKey: lockedYearsStorageKey,
    rows: invoices,
    years: lockedYears,
  });
}

async function openInvoices(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).click();
  await expect(page.getByRole('button', { name: /INV-TEST-/ }).first()).toBeVisible();
}

test('single invoice void is blocked when stock/FIFO has already been posted', async ({ page }) => {
  const row = invoice('test-stock-posted', 'INV-TEST-001', true);
  await seedIsolatedInvoices(page, [row]);
  await openInvoices(page);

  await page.getByRole('button', { name: 'INV-TEST-001 فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'ابطال فاکتور', exact: true }).click();

  await expect(page.getByText('ابطال مستقیم این فاکتور مجاز نیست؛ ثبت انبار/FIFO قبلاً انجام شده است. برای برگشت کالا از سند مرجوعی یا اصلاحی استفاده کنید.')).toBeVisible();
  const persisted = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  expect(persisted).toHaveLength(1);
  expect(persisted[0].status).toBe('نیازمند اقدام');
});

test('single invoice void is blocked for a locked fiscal year', async ({ page }) => {
  const row = invoice('test-locked-year', 'INV-TEST-002', false);
  await seedIsolatedInvoices(page, [row], ['1404']);
  await openInvoices(page);

  await page.getByRole('button', { name: 'INV-TEST-002 فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'ابطال فاکتور', exact: true }).click();

  await expect(page.getByText('ابطال فاکتور به دلیل قفل بودن دوره مالی متوقف شد.')).toBeVisible();
  const persisted = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  expect(persisted[0].status).toBe('نیازمند اقدام');
});

test('bulk invoice void fails atomically when any selected invoice has posted stock', async ({ page }) => {
  const rows = [
    invoice('test-open', 'INV-TEST-003', false),
    invoice('test-stock', 'INV-TEST-004', true),
  ];
  await seedIsolatedInvoices(page, rows);
  await openInvoices(page);

  await page.locator('table input[aria-label="انتخاب فاکتور INV-TEST-003"]').check();
  await page.locator('table input[aria-label="انتخاب فاکتور INV-TEST-004"]').check();
  await page.getByRole('button', { name: 'ابطال گروهی', exact: true }).click();

  await expect(page.getByText('ابطال گروهی متوقف شد: حداقل یک فاکتور قبلاً در انبار/FIFO ثبت شده است؛ برای آن از سند مرجوعی یا اصلاحی استفاده کنید.')).toBeVisible();
  const persisted = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  expect(persisted.map((item: { status: string }) => item.status)).toEqual(['نیازمند اقدام', 'نیازمند اقدام']);
});

test('bulk invoice void fails atomically when any selected invoice belongs to a locked fiscal year', async ({ page }) => {
  const rows = [
    invoice('test-open-period', 'INV-TEST-005', false),
    invoice('test-locked-period', 'INV-TEST-006', false),
  ];
  await seedIsolatedInvoices(page, rows, ['1404']);
  await openInvoices(page);

  await page.locator('table input[aria-label="انتخاب فاکتور INV-TEST-005"]').check();
  await page.locator('table input[aria-label="انتخاب فاکتور INV-TEST-006"]').check();
  await page.getByRole('button', { name: 'ابطال گروهی', exact: true }).click();

  await expect(page.getByText('ابطال گروهی به دلیل قفل بودن دوره مالی متوقف شد.')).toBeVisible();
  const persisted = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  expect(persisted.map((item: { status: string }) => item.status)).toEqual(['نیازمند اقدام', 'نیازمند اقدام']);
});
