import { test, expect, type Page } from '@playwright/test';

async function openTreasury(page: Page) {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: /دارایی، حقوق و گزارش‌ها/ }).click();
  await sidebar.getByRole('button', { name: 'خزانه و چک‌ها', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'خزانه‌داری، چک‌های صیادی، ارز و دفتر اموال ثابت' })).toBeVisible();
}

async function readPeerPublications(page: Page) {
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
    } finally { db.close(); }
  });
}

test('cheque lifecycle status persists locally with its journal and both P2P intents', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_cheques_v2', JSON.stringify([{
      id: 'e2e-cheque-lifecycle-1', chequeNumber: 'E2E-CHQ-001', sayadiId: '1234567890123456',
      party: 'طرف حساب آزمون', bank: 'بانک آزمون', issueDate: '۱۴۰۴/۰۱/۰۱',
      dueDate: '۱۴۰۵/۱۲/۲۹', amount: 25_000_000, type: 'دریافتنی', status: 'در جریان',
    }]));
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([]));
  });
  await openTreasury(page);
  await expect(page.getByText('E2E-CHQ-001').first()).toBeVisible();
  await page.getByRole('button', { name: 'پاس', exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_cheques_v2') || '[]')[0]?.status)).toBe('پاس شده');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]').length)).toBe(1);
  const intents = await readPeerPublications(page);
  expect(intents.some((item) => item.packet.storageKey === 'billion_hesab_cheques_v2' && item.packet.payload)).toBe(true);
  expect(intents.some((item) => item.packet.storageKey === 'billion_hesab_journals_v2' && item.packet.payload)).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('monthly depreciation commits the asset and journal once per fiscal month', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_assets_v2', JSON.stringify([{
      id: 'e2e-fixed-asset-1', code: 'E2E-FA-001', name: 'دارایی ثابت آزمون',
      category: 'ماشین‌آلات انبار', acquisitionDate: '۱۴۰۰/۰۱/۰۱', cost: 120_000_000,
      accumulatedDepreciation: 0, usefulLifeYears: 5, method: 'خط مستقیم', status: 'فعال',
    }]));
    localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([]));
  });
  await openTreasury(page);
  await page.getByRole('button', { name: /دارایی‌های ثابت/ }).click();
  await expect(page.getByText('دارایی ثابت آزمون').first()).toBeVisible();
  await page.getByRole('button', { name: 'اجرای استهلاک ماه جاری' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]').filter((entry: { voucherType?: string }) => entry.voucherType === 'استهلاک').length)).toBe(1);
  const firstAccumulated = await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_assets_v2') || '[]')[0]?.accumulatedDepreciation);
  expect(firstAccumulated).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'اجرای استهلاک ماه جاری' }).click();
  await expect(page.getByText(/قبلاً سند استهلاک قطعی ثبت شده است/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_journals_v2') || '[]').filter((entry: { voucherType?: string }) => entry.voucherType === 'استهلاک').length)).toBe(1);
  const intents = await readPeerPublications(page);
  expect(intents.some((item) => item.packet.storageKey === 'billion_hesab_assets_v2' && item.packet.payload)).toBe(true);
  expect(intents.some((item) => item.packet.storageKey === 'billion_hesab_journals_v2' && item.packet.payload)).toBe(true);
  expect(pageErrors).toEqual([]);
});
