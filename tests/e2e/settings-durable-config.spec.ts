import { test, expect, type Page } from '@playwright/test';

type SettingsSnapshot = {
  company: { companyName: string } | null;
  invoiceSettings: { template: string; nextInvoiceSeq: number } | null;
  peerIntents: Array<{
    id: string;
    packet: { storageKey?: string; payload?: { companyName?: string; template?: string; nextInvoiceSeq?: number } };
  }>;
};

async function enterOfflineDashboard(page: Page) {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
}

async function openSettings(page: Page) {
  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  // Search forces the matching accordion open regardless of its persisted state.
  await sidebar.getByPlaceholder('جست‌وجوی سریع ماژول...').fill('تنظیمات سیستم');
  await sidebar.getByRole('button', { name: 'تنظیمات سیستم', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'تنظیمات کاربری، شرکت و فاکتور' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function readLocalSettings(page: Page): Promise<SettingsSnapshot> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(['records', 'peerPublications'], 'readonly');
    const read = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const [companyRow, invoiceRow, peerIntents] = await Promise.all([
      read<{ data: { companyName: string } } | undefined>(tx.objectStore('records').get('company')),
      read<{ data: { template: string; nextInvoiceSeq: number } } | undefined>(tx.objectStore('records').get('invoiceSettings')),
      read<Array<{ id: string; packet: { storageKey?: string; payload?: { template?: string; nextInvoiceSeq?: number } } }>>(tx.objectStore('peerPublications').getAll()),
    ]);
    db.close();
    return {
      company: companyRow?.data ?? null,
      invoiceSettings: invoiceRow?.data ?? null,
      peerIntents,
    };
  });
}

test('company and invoice settings remain drafts until their durable commits succeed', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await enterOfflineDashboard(page);
  const settings = await openSettings(page);

  await settings.getByRole('button', { name: 'مشخصات شرکت و مودیان' }).click();
  const companyBefore = await readLocalSettings(page);
  expect(companyBefore.company).not.toBeNull();
  const originalCompanyName = companyBefore.company!.companyName;
  const draftCompanyName = 'شرکت آزمایشی ذخیره پایدار';
  await settings.getByLabel('نام حقوقی شرکت / فروشگاه').fill(draftCompanyName);

  // Editing is draft-only: no canonical record changes before the Save action.
  expect((await readLocalSettings(page)).company?.companyName).toBe(originalCompanyName);
  await settings.getByRole('button', { name: 'ذخیره تنظیمات شرکت' }).click();
  await expect(page.getByText('تنظیمات شرکت پس از ثبت پایدار محلی ذخیره شد.')).toBeVisible();
  expect((await readLocalSettings(page)).company?.companyName).toBe(draftCompanyName);

  await settings.getByRole('button', { name: 'طراحی فاکتور و چاپ' }).click();
  const invoiceBefore = await readLocalSettings(page);
  expect(invoiceBefore.invoiceSettings).not.toBeNull();
  const originalTemplate = invoiceBefore.invoiceSettings!.template;
  const nextTemplate = originalTemplate === 'official_tax' ? 'holoo_classic' : 'official_tax';
  await settings.getByLabel('سبک قالب فاکتور').selectOption(nextTemplate);

  // The invoice settings row and its P2P publication intent are committed together.
  expect((await readLocalSettings(page)).invoiceSettings?.template).toBe(originalTemplate);
  await settings.getByRole('button', { name: 'ذخیره تنظیمات فاکتور' }).click();
  await expect(page.getByText('تنظیمات فاکتور به‌صورت پایدار ثبت شد و قصد انتشار P2P در صف محلی ذخیره شد.')).toBeVisible();

  const saved = await readLocalSettings(page);
  expect(saved.invoiceSettings?.template).toBe(nextTemplate);
  expect(saved.invoiceSettings!.nextInvoiceSeq).toBeGreaterThanOrEqual(invoiceBefore.invoiceSettings!.nextInvoiceSeq);
  expect(saved.peerIntents.some((row) =>
    row.packet.storageKey === 'billion_hesab_invoice_settings_v2'
      && row.packet.payload?.template === nextTemplate
  )).toBe(true);
  expect(saved.peerIntents.some((row) =>
    row.packet.storageKey === 'billion_hesab_company_v2'
      && row.packet.payload?.companyName === draftCompanyName
  )).toBe(true);

  await settings.getByRole('button', { name: 'بستن تنظیمات' }).click();
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  const reopenedSettings = await openSettings(page);
  await reopenedSettings.getByRole('button', { name: 'مشخصات شرکت و مودیان' }).click();
  await expect(reopenedSettings.getByLabel('نام حقوقی شرکت / فروشگاه')).toHaveValue(draftCompanyName);
  await reopenedSettings.getByRole('button', { name: 'طراحی فاکتور و چاپ' }).click();
  await expect(reopenedSettings.getByLabel('سبک قالب فاکتور')).toHaveValue(nextTemplate);

  expect(pageErrors).toEqual([]);
});
