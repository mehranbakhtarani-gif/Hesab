import { test, expect } from '@playwright/test';

test('subcontract fee posting atomically persists P2P intents for journal and subcontract order', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_subcontract_jobs_v2', JSON.stringify([{
      id: 'subcontract-p2p-001',
      orderNumber: 'SUB-P2P-001',
      contractorName: 'پیمانکار تست P2P',
      processType: 'رنگرزی',
      inputWeightKg: 12,
      outputWeightKg: 10,
      wagePerKgIrr: 50000,
      dueDate: '۱۴۰۵/۰۱/۰۱',
      status: 'تکمیل‌شده',
    }]));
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

  const job = page.locator('.bh-mobile-card').filter({ hasText: 'SUB-P2P-001' });
  await expect(job).toBeVisible();
  await job.getByRole('button', { name: 'صدور سند کارمزد' }).click();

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
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_journals_v2' }) }),
    expect.objectContaining({ packet: expect.objectContaining({ storageKey: 'billion_hesab_subcontract_jobs_v2' }) }),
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
  const expectedKeys = ['billion_hesab_journals_v2', 'billion_hesab_subcontract_jobs_v2'];
  const feeIntents = intents.filter((intent) => expectedKeys.includes(intent.packet.storageKey));
  expect(feeIntents).toHaveLength(2);
  expect(new Set(feeIntents.map((intent) => intent.id)).size).toBe(2);
  for (const intent of feeIntents) expect(intent.packet.payload).toBeTruthy();
  expect(pageErrors).toEqual([]);
});
