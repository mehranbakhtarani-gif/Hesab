import { test, expect } from '@playwright/test';

test('petty cash and bank-loan installment batches persist all P2P publication intents', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('bh_sidebar_groups', JSON.stringify({ core: true, commercial: true, enterprise: true, system: true }));
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_petty_cash_v2', JSON.stringify([{
      id: 'p2p-treasury-petty-1',
      title: 'تنخواه تست خزانه',
      custodianName: 'کاربر آزمایشی',
      accountCode: '10102',
      ceilingIrr: 50000000,
      balanceIrr: 20000000,
      lastReplenished: '۱۴۰۵/۰۱/۰۱',
    }]));
    localStorage.setItem('billion_hesab_loans_v2', JSON.stringify([{
      id: 'p2p-treasury-loan-1',
      bankName: 'بانک آزمایشی',
      contractNumber: 'LOAN-P2P-001',
      principalIrr: 120000000,
      interestRatePct: 18,
      totalInstallments: 12,
      paidInstallments: 2,
      monthlyInstallmentIrr: 11000000,
      nextDueDate: '۱۴۰۵/۰۲/۰۱',
    }]));
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'عملیات مالی و خزانه', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'عملیات مالی، تنخواه‌گردان، اسناد تکرارشونده و تسهیلات' })).toBeVisible();

  await page.getByRole('button', { name: 'شارژ تنخواه (+ سند)' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_petty_cash_v2') || '[]')[0]?.balanceIrr)).toBe(25000000);

  await page.getByRole('button', { name: 'وام‌ها و تسهیلات' }).click();
  await page.getByRole('button', { name: /پرداخت قسط/ }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_loans_v2') || '[]')[0]?.paidInstallments)).toBe(3);
  await expect.poll(async () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const transaction = db.transaction('peerPublications', 'readonly');
        const request = transaction.objectStore('peerPublications').getAll();
        request.onsuccess = () => resolve(request.result.some((intent: { packet?: { storageKey?: string } }) =>
          intent.packet?.storageKey === 'billion_hesab_audit_logs_v2'));
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  })).toBe(true);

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
    'billion_hesab_petty_cash_v2',
    'billion_hesab_journals_v2',
    'billion_hesab_loans_v2',
    'billion_hesab_audit_logs_v2',
  ];
  const matched = intents.filter((intent) => expectedKeys.includes(intent.packet.storageKey));
  for (const key of expectedKeys) {
    expect(matched.some((intent) => intent.packet.storageKey === key), `missing durable P2P intent for ${key}`).toBe(true);
  }
  // Petty cash and loan repayment each publish their own journal intent.
  expect(new Set(matched.map((intent) => intent.id)).size).toBe(5);
  for (const intent of matched) expect(intent.packet.payload).toBeTruthy();
  expect(pageErrors).toEqual([]);
});
