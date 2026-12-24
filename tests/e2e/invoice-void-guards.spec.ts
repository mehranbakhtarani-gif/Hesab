import { test, expect, type Page } from '@playwright/test';

const invoiceStorageKey = 'billion_hesab_invoices_v2';
const journalStorageKey = 'billion_hesab_journals_v2';
const lockedYearsStorageKey = 'hesab_locked_fiscal_years';

function invoice(id: string, invoiceNumber: string, stockPosted: boolean, invoiceType: 'sale' | 'purchase' | 'sale_return' | 'purchase_return' = 'sale') {
  return {
    id,
    invoiceNumber,
    invoiceType,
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
  journals: unknown[] = [],
) {
  await page.addInitScript(({ invoiceKey, journalKey, lockedKey, rows, years, journalRows }) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem(invoiceKey, JSON.stringify(rows));
    localStorage.setItem(journalKey, JSON.stringify(journalRows));
    localStorage.setItem(lockedKey, JSON.stringify(years));
  }, {
    invoiceKey: invoiceStorageKey,
    journalKey: journalStorageKey,
    lockedKey: lockedYearsStorageKey,
    rows: invoices,
    years: lockedYears,
    journalRows: journals,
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


test('single invoice settlement persists invoice balance and balanced journal together', async ({ page }) => {
  const row = invoice('test-single-settlement', 'INV-TEST-SETTLE-001', false);
  await seedIsolatedInvoices(page, [row]);
  await openInvoices(page);

  await page.getByRole('button', { name: 'INV-TEST-SETTLE-001 فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'تسویه یکجا نقدی', exact: true }).click();

  await expect(page.getByText('فاکتور INV-TEST-SETTLE-001 با ثبت اتمی تسویه شد.')).toBeVisible();
  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  expect(persistedInvoices[0]).toMatchObject({ status: 'تسویه شده', paidAmount: 100000, creditAmount: 0 });
  expect(persistedJournals).toHaveLength(1);
  expect(persistedJournals[0].lineItems.reduce((sum: number, line: { debit: number }) => sum + line.debit, 0)).toBe(100000);
  expect(persistedJournals[0].lineItems.reduce((sum: number, line: { credit: number }) => sum + line.credit, 0)).toBe(100000);
});

test('bulk invoice settlement persists all balances and journals together', async ({ page }) => {
  const rows = [
    invoice('test-bulk-settle-a', 'INV-TEST-SETTLE-002', false),
    invoice('test-bulk-settle-b', 'INV-TEST-SETTLE-003', false),
  ];
  await seedIsolatedInvoices(page, rows);
  await openInvoices(page);

  await page.locator('table input[aria-label="انتخاب فاکتور INV-TEST-SETTLE-002"]').check();
  await page.locator('table input[aria-label="انتخاب فاکتور INV-TEST-SETTLE-003"]').check();
  await page.getByRole('button', { name: 'ثبت تسویه گروهی', exact: true }).click();

  await expect(page.getByText('۲ فاکتور به‌صورت اتمی تسویه شد.')).toBeVisible();
  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  expect(persistedInvoices.map((item: { status: string; paidAmount: number; creditAmount: number }) => item))
    .toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'تسویه شده', paidAmount: 100000, creditAmount: 0 }),
      expect.objectContaining({ status: 'تسویه شده', paidAmount: 100000, creditAmount: 0 }),
    ]));
  expect(persistedJournals).toHaveLength(2);
  for (const journal of persistedJournals) {
    expect(journal.lineItems.reduce((sum: number, line: { debit: number }) => sum + line.debit, 0)).toBe(100000);
    expect(journal.lineItems.reduce((sum: number, line: { credit: number }) => sum + line.credit, 0)).toBe(100000);
  }
});


test('mixed invoice settlement persists cheque, invoice balance and balanced journal atomically', async ({ page }) => {
  const row = invoice('test-mixed-cheque', 'INV-TEST-MIX-001', false);
  await seedIsolatedInvoices(page, [row]);
  await page.addInitScript(() => {
    localStorage.setItem('billion_hesab_cheques_v2', JSON.stringify([]));
  });
  await openInvoices(page);

  await page.getByRole('button', { name: 'INV-TEST-MIX-001 فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'تسویه (F9)', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'تسویه ترکیبی فاکتور' });
  const amounts = dialog.locator('input[type="number"]');
  await amounts.nth(0).fill('20000');
  await amounts.nth(1).fill('30000');
  await amounts.nth(2).fill('50000');
  await dialog.getByRole('button', { name: 'ثبت تسویه ترکیبی', exact: true }).click();

  await expect(page.getByText('تسویه ترکیبی فاکتور INV-TEST-MIX-001 به‌صورت اتمی ثبت شد.')).toBeVisible();
  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  const persistedCheques = await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_cheques_v2') || '[]'));
  expect(persistedInvoices[0]).toMatchObject({ status: 'تسویه شده', paidAmount: 100000, creditAmount: 0 });
  expect(persistedCheques).toHaveLength(1);
  expect(persistedCheques[0]).toMatchObject({ amount: 50000, type: 'دریافتنی', status: 'در جریان' });
  expect(persistedCheques[0].dueDate).toBeTruthy();
  expect(persistedJournals).toHaveLength(1);
  expect(persistedJournals[0].lineItems.reduce((sum: number, line: { debit: number }) => sum + line.debit, 0)).toBe(100000);
  expect(persistedJournals[0].lineItems.reduce((sum: number, line: { credit: number }) => sum + line.credit, 0)).toBe(100000);
});



test('supplier payment settlement debits payable and records an issued cheque', async ({ page }) => {
  const row = invoice('test-purchase-pay', 'INV-TEST-PUR-PAY-001', false, 'purchase');
  await seedIsolatedInvoices(page, [row]);
  await page.addInitScript(() => {
    localStorage.setItem('billion_hesab_cheques_v2', JSON.stringify([]));
  });
  await openInvoices(page);

  const invoiceRow = page.getByRole('row').filter({ hasText: 'INV-TEST-PUR-PAY-001' });
  await invoiceRow.getByRole('button', { name: 'تسویه (F9)' }).click();
  const dialog = page.getByRole('dialog', { name: 'تسویه ترکیبی فاکتور' });
  const amounts = dialog.locator('input[type="number"]');
  await amounts.nth(0).fill('20000');
  await amounts.nth(1).fill('30000');
  await amounts.nth(2).fill('50000');
  await dialog.getByRole('button', { name: 'ثبت تسویه ترکیبی', exact: true }).click();
  await expect(page.getByText('تسویه ترکیبی فاکتور INV-TEST-PUR-PAY-001 به‌صورت اتمی ثبت شد.')).toBeVisible();

  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  const persistedCheques = await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_cheques_v2') || '[]'));
  expect(persistedInvoices[0]).toMatchObject({ status: 'تسویه شده', paidAmount: 100000, creditAmount: 0 });
  expect(persistedCheques[0]).toMatchObject({ amount: 50000, type: 'پرداختنی', status: 'در جریان' });
  expect(persistedJournals[0].lineItems.map((line: { accountCode: string; debit: number; credit: number }) => [line.accountCode, line.debit, line.credit])).toEqual([
    ['30101', 100000, 0], ['10101', 0, 20000], ['10201', 0, 30000], ['30201', 0, 50000],
  ]);
});

test('customer sales-return refund debits receivables and records an issued cheque', async ({ page }) => {
  const row = invoice('test-sale-return-refund', 'INV-TEST-SALE-RETURN-001', false, 'sale_return');
  await seedIsolatedInvoices(page, [row]);
  await page.addInitScript(() => {
    localStorage.setItem('billion_hesab_cheques_v2', JSON.stringify([]));
  });
  await openInvoices(page);

  const invoiceRow = page.getByRole('row').filter({ hasText: 'INV-TEST-SALE-RETURN-001' });
  await invoiceRow.getByRole('button', { name: 'تسویه (F9)' }).click();
  const dialog = page.getByRole('dialog', { name: 'تسویه ترکیبی فاکتور' });
  const amounts = dialog.locator('input[type="number"]');
  await amounts.nth(0).fill('20000');
  await amounts.nth(1).fill('30000');
  await amounts.nth(2).fill('50000');
  await dialog.getByRole('button', { name: 'ثبت تسویه ترکیبی', exact: true }).click();
  await expect(page.getByText('تسویه ترکیبی فاکتور INV-TEST-SALE-RETURN-001 به‌صورت اتمی ثبت شد.')).toBeVisible();

  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  const persistedCheques = await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_cheques_v2') || '[]'));
  expect(persistedInvoices[0]).toMatchObject({ status: 'تسویه شده', paidAmount: 100000, creditAmount: 0 });
  expect(persistedCheques[0]).toMatchObject({ amount: 50000, type: 'پرداختنی', status: 'در جریان' });
  expect(persistedJournals[0].lineItems.map((line: { accountCode: string; debit: number; credit: number }) => [line.accountCode, line.debit, line.credit])).toEqual([
    ['10401', 100000, 0], ['10101', 0, 20000], ['10201', 0, 30000], ['30201', 0, 50000],
  ]);
});



test('supplier purchase-return refund receives a cheque against supplier balance', async ({ page }) => {
  const row = invoice('test-purchase-return-refund', 'INV-TEST-PUR-RETURN-001', false, 'purchase_return');
  await seedIsolatedInvoices(page, [row]);
  await page.addInitScript(() => {
    localStorage.setItem('billion_hesab_cheques_v2', JSON.stringify([]));
  });
  await openInvoices(page);

  const invoiceRow = page.getByRole('row').filter({ hasText: 'INV-TEST-PUR-RETURN-001' });
  await invoiceRow.getByRole('button', { name: 'تسویه (F9)' }).click();
  const dialog = page.getByRole('dialog', { name: 'تسویه ترکیبی فاکتور' });
  const amounts = dialog.locator('input[type="number"]');
  await amounts.nth(0).fill('20000');
  await amounts.nth(1).fill('30000');
  await amounts.nth(2).fill('50000');
  await dialog.getByRole('button', { name: 'ثبت تسویه ترکیبی', exact: true }).click();
  await expect(page.getByText('تسویه ترکیبی فاکتور INV-TEST-PUR-RETURN-001 به‌صورت اتمی ثبت شد.')).toBeVisible();

  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  const persistedCheques = await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_cheques_v2') || '[]'));
  expect(persistedInvoices[0]).toMatchObject({ status: 'تسویه شده', paidAmount: 100000, creditAmount: 0 });
  expect(persistedCheques[0]).toMatchObject({ amount: 50000, type: 'دریافتنی', status: 'در جریان' });
  expect(persistedJournals[0].lineItems.map((line: { accountCode: string; debit: number; credit: number }) => [line.accountCode, line.debit, line.credit])).toEqual([
    ['10101', 20000, 0], ['10201', 30000, 0], ['10301', 50000, 0], ['30101', 0, 100000],
  ]);
});


test('single invoice settlement is blocked in a locked fiscal year without changing invoice or journal', async ({ page }) => {
  const row = invoice('test-single-settle-locked', 'INV-TEST-SETTLE-LOCK-001', false);
  await seedIsolatedInvoices(page, [row], ['1404']);
  await openInvoices(page);

  await page.getByRole('button', { name: 'INV-TEST-SETTLE-LOCK-001 فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'تسویه یکجا نقدی', exact: true }).click();

  await expect(page.getByText('تسویه فاکتور به دلیل قفل بودن دوره مالی متوقف شد.')).toBeVisible();
  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  expect(persistedInvoices[0]).toMatchObject({ status: 'نیازمند اقدام', paidAmount: 0, creditAmount: 100000 });
  expect(persistedJournals).toHaveLength(0);
});

test('bulk invoice settlement fails atomically when one selected invoice belongs to a locked fiscal year', async ({ page }) => {
  const rows = [
    { ...invoice('test-bulk-settle-open', 'INV-TEST-SETTLE-OPEN-001', false), date: '۱۴۰۵/۰۱/۱۲' },
    invoice('test-bulk-settle-locked', 'INV-TEST-SETTLE-LOCK-002', false),
  ];
  await seedIsolatedInvoices(page, rows, ['1404']);
  await openInvoices(page);

  await page.locator('table input[aria-label="انتخاب فاکتور INV-TEST-SETTLE-OPEN-001"]').check();
  await page.locator('table input[aria-label="انتخاب فاکتور INV-TEST-SETTLE-LOCK-002"]').check();
  await page.getByRole('button', { name: 'ثبت تسویه گروهی', exact: true }).click();

  await expect(page.getByText('تسویه گروهی به دلیل قفل بودن دوره مالی متوقف شد.')).toBeVisible();
  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  expect(persistedInvoices.map((item: { status: string; paidAmount: number; creditAmount: number }) => item))
    .toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'نیازمند اقدام', paidAmount: 0, creditAmount: 100000 }),
      expect.objectContaining({ status: 'نیازمند اقدام', paidAmount: 0, creditAmount: 100000 }),
    ]));
  expect(persistedJournals).toHaveLength(0);
});


test('mixed settlement is blocked in a locked fiscal year without creating a cheque or journal', async ({ page }) => {
  const row = {
    ...invoice('test-mixed-settle-locked-cheque', 'INV-TEST-MIX-LOCK-CHEQUE', false),
    date: '۱۴۰۴/۰۹/۱۲',
    dueDate: '۱۴۰۴/۰۹/۳۰',
  };
  await seedIsolatedInvoices(page, [row], ['1404']);
  await page.addInitScript(() => {
    localStorage.setItem('billion_hesab_cheques_v2', JSON.stringify([]));
  });
  await openInvoices(page);

  await page.getByRole('button', { name: 'INV-TEST-MIX-LOCK-CHEQUE فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'تسویه (F9)', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'تسویه ترکیبی فاکتور' });
  const amounts = dialog.locator('input[type="number"]');
  await amounts.nth(0).fill('20000');
  await amounts.nth(1).fill('30000');
  await amounts.nth(2).fill('50000');
  await dialog.getByRole('button', { name: 'ثبت تسویه ترکیبی', exact: true }).click();

  await expect(page.getByText('تسویه به دلیل قفل بودن دوره مالی متوقف شد.')).toBeVisible();
  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  const persistedCheques = await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_cheques_v2') || '[]'));
  expect(persistedInvoices[0]).toMatchObject({ status: 'نیازمند اقدام', paidAmount: 0, creditAmount: 100000 });
  expect(persistedJournals).toHaveLength(0);
  expect(persistedCheques).toHaveLength(0);
});


test('single invoice void persists its invoice publication intent before reporting success', async ({ page }) => {
  const row = invoice('test-p2p-void', 'INV-TEST-P2P-VOID-001', false);
  await seedIsolatedInvoices(page, [row], [], [{ id: 'j-inv-test-p2p-void-original', docNumber: 'JV-TEST-001', date: '۱۴۰۴/۰۹/۱۲', description: 'سند اولیه فاکتور آزمایشی', accountCode: '30101', accountName: 'حساب‌های دریافتنی', debit: 100000, credit: 100000, status: 'قطعی', lineItems: [{ accountCode: '30101', accountName: 'حساب‌های دریافتنی', description: 'فاکتور آزمایشی', debit: 100000, credit: 0 }, { accountCode: '40101', accountName: 'فروش', description: 'فاکتور آزمایشی', debit: 0, credit: 100000 }] }]);
  await openInvoices(page);

  await page.getByRole('button', { name: 'INV-TEST-P2P-VOID-001 فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'ابطال فاکتور', exact: true }).click();
  await expect(page.getByText('فاکتور INV-TEST-P2P-VOID-001 با ثبت اتمی ابطال شد.')).toBeVisible();

  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  expect(persistedInvoices[0].status).toBe('ابطال‌شده');

  const intents = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<Array<{ packet: { storageKey: string; payload: unknown } }>>((resolve, reject) => {
        const transaction = db.transaction('peerPublications', 'readonly');
        const request = transaction.objectStore('peerPublications').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
  expect(intents.some((intent) =>
    intent.packet.storageKey === invoiceStorageKey &&
    Array.isArray(intent.packet.payload) &&
    intent.packet.payload.some((item: { id: string; status: string }) =>
      item.id === 'test-p2p-void' && item.status === 'ابطال‌شده'
    )
  )).toBe(true);
});
