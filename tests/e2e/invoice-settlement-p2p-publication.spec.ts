import { test, expect, type Page } from '@playwright/test';

const invoiceStorageKey = 'billion_hesab_invoices_v2';
const journalStorageKey = 'billion_hesab_journals_v2';
const chequeStorageKey = 'billion_hesab_cheques_v2';

async function seedInvoice(page: Page) {
  await page.addInitScript(({ invoiceKey, journalKey, chequeKey }) => {
    localStorage.setItem(invoiceKey, JSON.stringify([{
      id: 'invoice-p2p-settlement',
      invoiceNumber: 'INV-P2P-SETTLE-001',
      invoiceType: 'sale',
      partyName: 'مشتری آزمایشی P2P',
      partyCode: 'P2P-001',
      partyPhone: '',
      partyEmail: '',
      partyNationalId: '',
      warehouse: 'انبار مرکزی FIFO',
      date: '۱۴۰۵/۰۱/۱۲',
      dueDate: '۱۴۰۵/۰۱/۳۰',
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
      notes: 'P2P publication fixture',
      items: [{
        id: 'line-invoice-p2p-settlement',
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
      stockPosted: false,
    }]));
    localStorage.setItem(journalKey, JSON.stringify([]));
    localStorage.setItem(chequeKey, JSON.stringify([]));
  }, { invoiceKey: invoiceStorageKey, journalKey: journalStorageKey, chequeKey: chequeStorageKey });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'فاکتورها و فروش', exact: true }).click();
  await expect(page.getByRole('button', { name: 'INV-P2P-SETTLE-001 فاکتور فروش رسمی', exact: true })).toBeVisible();
}

async function readPeerPublicationIntents(page: Page) {
  return page.evaluate(async () => {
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
}

test('mixed invoice settlement commits invoice, journal and cheque P2P intents durably', async ({ page }) => {
  await seedInvoice(page);
  await page.getByRole('button', { name: 'INV-P2P-SETTLE-001 فاکتور فروش رسمی', exact: true }).click();
  await page.getByRole('button', { name: 'تسویه (F9)', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'تسویه ترکیبی فاکتور' });
  const amounts = dialog.locator('input[type="number"]');
  await amounts.nth(0).fill('20000');
  await amounts.nth(1).fill('30000');
  await amounts.nth(2).fill('50000');
  await dialog.getByRole('button', { name: 'ثبت تسویه ترکیبی', exact: true }).click();

  await expect(page.getByText('تسویه ترکیبی فاکتور INV-P2P-SETTLE-001 به‌صورت اتمی ثبت شد.')).toBeVisible();

  const expectedKeys = [invoiceStorageKey, journalStorageKey, chequeStorageKey];
  await expect.poll(async () => {
    const rows = await readPeerPublicationIntents(page);
    return rows.filter((intent) => expectedKeys.includes(intent.packet.storageKey)).length;
  }, { timeout: 15_000 }).toBe(3);

  const intents = (await readPeerPublicationIntents(page))
    .filter((intent) => expectedKeys.includes(intent.packet.storageKey));
  expect(intents).toHaveLength(3);
  expect(new Set(intents.map((intent) => intent.id)).size).toBe(3);
  for (const intent of intents) expect(intent.packet.payload).toBeTruthy();

  const persistedInvoices = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), invoiceStorageKey);
  const persistedJournals = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), journalStorageKey);
  const persistedCheques = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), chequeStorageKey);
  expect(persistedInvoices[0]).toMatchObject({ status: 'تسویه شده', paidAmount: 100000, creditAmount: 0 });
  expect(persistedJournals).toHaveLength(1);
  expect(persistedCheques).toHaveLength(1);
});
