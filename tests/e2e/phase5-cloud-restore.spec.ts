import { createHash } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';
import { encryptBackupPayload } from '../../src/data/parityEngines';

const BACKUP_ID = 'f7a16d25-1b4e-4e91-a9c2-85a6e2d88a17';
const PASSPHRASE = 'phase5-cloud-restore-acceptance-passphrase';

async function enterDashboard(page: Page) {
  await page.goto('./');
  // The synthetic shared session intentionally unlocks App at startup, so the
  // offline-entry screen is bypassed. Wait for the hydrated workspace instead.
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
}

async function openSettings(page: Page) {
  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByPlaceholder('جست‌وجوی سریع ماژول...').fill('تنظیمات سیستم');
  await sidebar.getByRole('button', { name: 'تنظیمات سیستم', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'تنظیمات کاربری، شرکت و فاکتور' });
  await expect(dialog).toBeVisible();
  // Cloud backup controls live in the dedicated backup tab, not the profile tab.
  await dialog.getByRole('button', { name: /اسنپ‌شات محلی و پشتیبان/ }).click();
  return dialog;
}

async function readCanonicalJournals(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction(['records', 'peerPublications'], 'readonly');
      const read = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const [journalRow, peerIntents] = await Promise.all([
        read<{ data: unknown[] } | undefined>(tx.objectStore('records').get('journals')),
        read<Array<{ packet?: { storageKey?: string; payload?: unknown } }>>(tx.objectStore('peerPublications').getAll()),
      ]);
      return { journals: journalRow?.data ?? null, peerIntents };
    } finally {
      db.close();
    }
  });
}


async function readPendingRestoreJournal(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(['meta'], 'readonly');
        const request = tx.objectStore('meta').get('pendingBackupRestoreV1');
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
}

test('encrypted cloud backup restores through Settings UI and preserves local state on wrong passphrase', async ({ page }) => {
  test.setTimeout(120_000);

  const restoredJournals = [{
    id: 'phase5-cloud-restore-journal',
    docNumber: 'PHASE5-CLOUD-RESTORE-001',
    date: '1405/09/30',
    description: 'بازیابی واقعی بکاپ رمزگذاری‌شده از فضای ابری',
    accountCode: '1001',
    accountName: 'صندوق',
    debit: 725000,
    credit: 725000,
    status: 'قطعی',
  }];
  const backupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    journals: restoredJournals,
    pinnedInvoices: ['PHASE5-INTERRUPTED-RESTORE-PIN'], 
  };
  const envelope = await encryptBackupPayload(JSON.stringify(backupPayload), PASSPHRASE);
  expect(envelope.alg).toBe('AES-GCM-PBKDF2');
  const serializedEnvelope = JSON.stringify(envelope);
  const manifest = {
    backup_id: BACKUP_ID,
    device_id: 'mehran_mobile',
    sha256: createHash('sha256').update(serializedEnvelope, 'utf8').digest('hex'),
    byte_size: Buffer.byteLength(serializedEnvelope, 'utf8'),
    algorithm: 'AES-GCM-PBKDF2',
    kdf_algorithm: 'PBKDF2-SHA256',
    kdf_iterations: 60000,
    salt: envelope.salt,
    iv: envelope.iv,
    format: 'BILLION_HESAB_ENC_V1',
    created_at: new Date().toISOString(),
  };

  let downloadCount = 0;
  await page.route('**/functions/v1/hesab-shared-api', async (route) => {
    const request = route.request().postDataJSON() as { action?: string; backup_id?: string };
    if (request.action === 'cloud_backup_list') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, backups: [manifest] }),
      });
      return;
    }
    if (request.action === 'cloud_backup_download' && request.backup_id === BACKUP_ID) {
      downloadCount += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, backup_id: BACKUP_ID, envelope }),
      });
      return;
    }
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Unexpected cloud backup action in this acceptance test.' }),
    });
  });

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_session_v1', JSON.stringify({
      token: 'synthetic-e2e-session-token',
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      deviceId: 'mehran_mobile',
      deviceLabel: 'موبایل مهران',
    }));
  });

  await enterDashboard(page);
  const before = await readCanonicalJournals(page);
  const settings = await openSettings(page);
  await expect(settings.getByText('بکاپ ابری رمزگذاری‌شدهٔ Supabase')).toBeVisible();
  await settings.getByRole('button', { name: 'به‌روزرسانی فهرست' }).click();
  await expect(settings.getByText(manifest.sha256.slice(0, 12))).toBeVisible();

  const restorePassphrase = settings.getByPlaceholder('رمز بازیابی بکاپ انتخاب‌شده');
  await restorePassphrase.fill('incorrect-cloud-backup-passphrase');
  page.on('dialog', (dialog) => dialog.accept());

  const backupRow = settings.getByText(manifest.sha256.slice(0, 12)).locator('..').locator('..');
  const restoreButton = backupRow.getByRole('button', { name: 'بازیابی', exact: true });
  await restoreButton.click();
  await expect(settings.getByRole('status').filter({ hasText: 'رمز عبور اشتباه است یا فایل پشتیبان آسیب دیده است.' })).toBeVisible();
  expect(await readCanonicalJournals(page)).toEqual(before);

  // Inject a process-like interruption in the compatibility mirror after the
  // canonical IndexedDB transaction has committed. The durable restore journal
  // must survive and be replayed before the next workspace hydration.
  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    (window as Window & { __phase5OriginalSetItem?: typeof Storage.prototype.setItem }).__phase5OriginalSetItem = originalSetItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'billion_hesab_pinned_inv_v2') {
        throw new DOMException('Injected interruption during restore mirror write', 'QuotaExceededError');
      }
      return originalSetItem.call(this, key, value);
    };
  });

  await restorePassphrase.fill(PASSPHRASE);
  await restoreButton.click();
  await expect(settings.getByRole('status').filter({ hasText: 'داده‌های اصلی بازیابی شدند، اما تکمیل همگام‌سازی محلی نیازمند بررسی است.' })).toBeVisible();

  expect(await readPendingRestoreJournal(page)).toEqual(expect.objectContaining({
    key: 'pendingBackupRestoreV1',
    value: expect.objectContaining({
      version: 1,
      values: { 'billion_hesab_pinned_inv_v2': backupPayload.pinnedInvoices },
    }),
  }));

  const restored = await readCanonicalJournals(page);
  expect(restored.journals).toEqual(restoredJournals);
  expect(restored.peerIntents.some((intent) =>
    intent.packet?.storageKey === 'billion_hesab_journals_v2'
  )).toBe(true);
  expect(downloadCount).toBe(2);

  await page.evaluate(() => {
    const originalSetItem = (window as Window & { __phase5OriginalSetItem?: typeof Storage.prototype.setItem }).__phase5OriginalSetItem;
    if (originalSetItem) Storage.prototype.setItem = originalSetItem;
    delete (window as Window & { __phase5OriginalSetItem?: typeof Storage.prototype.setItem }).__phase5OriginalSetItem;
  });
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  expect((await readCanonicalJournals(page)).journals).toEqual(restoredJournals);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_pinned_inv_v2') || 'null')))
    .toEqual(backupPayload.pinnedInvoices);
  expect(await readPendingRestoreJournal(page)).toBeNull();
});
