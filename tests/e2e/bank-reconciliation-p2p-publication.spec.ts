import { test, expect } from '@playwright/test';

async function enterOfflineDashboard(page: import('@playwright/test').Page) {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
}

test('bank SMS transaction commits a durable P2P publication intent before success', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_bank_txs_v2', JSON.stringify([]));
  });
  await enterOfflineDashboard(page);

  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByRole('button', { name: /دارایی، حقوق و گزارش‌ها/ }).click();
  await sidebar.getByRole('button', { name: 'خزانه و چک‌ها', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'خزانه‌داری، چک‌های صیادی، ارز و دفتر اموال ثابت' })).toBeVisible();

  await page.getByRole('button', { name: 'ابزارهای خزانه' }).click();
  await page.getByRole('menuitem', { name: 'تجزیه پیامک بانکی (SMS)' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'تجزیه هوشمند پیامک واریز و برداشت بانکی (SMS Parser)' })).toBeVisible();
  await dialog.locator('textarea').fill('واریز 250000 ریال بانک ملت پیگیری 123456');
  await dialog.getByRole('button', { name: 'ثبت در گردش بانکی و صف تطبیق' }).click();

  await expect.poll(() => page.evaluate(() => {
    const values = JSON.parse(localStorage.getItem('billion_hesab_bank_txs_v2') || '[]');
    return values.length;
  })).toBe(1);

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
    expect.objectContaining({
      packet: expect.objectContaining({
        storageKey: 'billion_hesab_bank_txs_v2',
        payload: expect.anything(),
      }),
    }),
  ]));
  expect(pageErrors).toEqual([]);
});
