import { createHash, randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';
import { encryptBackupPayload } from '../../src/data/parityEngines';

const API_URL = process.env.HESAB_SHARED_API_URL
  ?? 'https://uqoswufsvvpgmlsktwpp.supabase.co/functions/v1/hesab-shared-api';
const API_KEY = process.env.HESAB_SHARED_PUBLISHABLE_KEY
  ?? 'sb_publishable_TVI9tGdi_jZR-wxY31ARDQ_vdsYY_PP';
const DEVICE_ID = 'mehran_mobile';

async function api(action: string, payload: Record<string, unknown> = {}, token?: string) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: API_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ action, ...payload }),
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${action} failed: HTTP ${response.status} ${result.code ?? result.error ?? ''}`);
  return result;
}

async function openSettings(page: Page) {
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 45_000 });
  const sidebar = page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
  await sidebar.hover();
  await sidebar.getByPlaceholder('جست‌وجوی سریع ماژول...').fill('تنظیمات سیستم');
  await sidebar.getByRole('button', { name: 'تنظیمات سیستم', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'تنظیمات کاربری، شرکت و فاکتور' });
  await expect(dialog).toBeVisible();
  const backupTab = dialog.getByRole('button', { name: /اسنپ‌شات محلی و پشتیبان/ });
  await expect(backupTab).toBeVisible();
  await backupTab.evaluate((button) => (button as HTMLButtonElement).click());
  await expect(backupTab).toHaveClass(/bg-light-primary/);
  await expect(page.getByText('بکاپ ابری رمزگذاری‌شدهٔ Supabase')).toBeVisible({ timeout: 15_000 });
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
      return await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(['records'], 'readonly');
        const request = tx.objectStore('records').get('journals');
        request.onsuccess = () => resolve((request.result as { data?: unknown[] } | undefined)?.data ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  });
}

test('deployed PWA restores a real encrypted Supabase backup object through Settings UI', async ({ page }) => {
  test.setTimeout(180_000);
  const password = process.env.HESAB_PHASE4_WORKSPACE_PASSWORD ?? '';
  test.skip(password.length < 8, 'Live Supabase restore acceptance requires HESAB_PHASE4_WORKSPACE_PASSWORD; run it in the credential-enabled live acceptance workflow.');

  const backupId = randomUUID();
  const passphrase = `phase5-live-restore-${randomUUID()}`;
  const restoredJournals = [{
    id: `phase5-live-restore-${backupId}`,
    docNumber: 'PHASE5-LIVE-RESTORE',
    date: '1405/09/30',
    description: 'Synthetic live cloud restore acceptance; no financial transaction',
    accountCode: '1001',
    accountName: 'صندوق',
    debit: 0,
    credit: 0,
    status: 'قطعی',
  }];
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    journals: restoredJournals,
    pinnedInvoices: [`PHASE5-LIVE-${backupId}`],
  };

  let token: string | undefined;
  let backupUploaded = false;
  try {
    console.log('[phase5-live-restore] starting live device login');
    const login = await api('login', { device_id: DEVICE_ID, password });
    console.log('[phase5-live-restore] live device login completed');
    token = login.session_token;
    if (!token) throw new Error('Live login returned no session token.');
    const before = await api('cloud_backup_list', {}, token);
    const previousBackups = Array.isArray(before.backups) ? before.backups : [];
    // Never let a production acceptance run prune a real user restore point.
    if (previousBackups.length >= 3) {
      await api('logout', {}, token).catch(() => undefined);
      token = undefined;
      test.skip(true, 'Live restore acceptance skips when three real cloud backups already exist.');
    }
    const envelope = await encryptBackupPayload(JSON.stringify(payload), passphrase);
    const serialized = JSON.stringify(envelope);
    const sha256 = createHash('sha256').update(serialized, 'utf8').digest('hex');
    console.log('[phase5-live-restore] uploading synthetic encrypted backup');
    await api('cloud_backup_upload', { backup_id: backupId, envelope, sha256 }, token);
    backupUploaded = true;
    console.log('[phase5-live-restore] encrypted backup upload completed');
    const afterUpload = await api('cloud_backup_list', {}, token);
    expect(Array.isArray(afterUpload.backups)).toBe(true);
    expect(afterUpload.backups.length).toBeLessThanOrEqual(3);

    await page.addInitScript(({ sessionToken, deviceId }) => {
      localStorage.setItem('hesab_shared_session_v1', JSON.stringify({
        token: sessionToken,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        deviceId,
        deviceLabel: 'موبایل مهران',
      }));
    }, { sessionToken: token, deviceId: DEVICE_ID });

    console.log('[phase5-live-restore] opening deployed PWA');
    await page.goto(process.env.PLAYWRIGHT_BASE_URL ?? 'https://mehranbakhtarani-gif.github.io/Hesab/');
    console.log('[phase5-live-restore] deployed PWA navigation completed');
    const settings = await openSettings(page);
    console.log('[phase5-live-restore] Settings backup panel opened');
    await expect(page.getByText('بکاپ ابری رمزگذاری‌شدهٔ Supabase')).toBeVisible();
    await page.getByRole('button', { name: 'به‌روزرسانی فهرست' }).click();
    await expect(page.getByText(sha256.slice(0, 12))).toBeVisible({ timeout: 30_000 });
    console.log('[phase5-live-restore] uploaded backup manifest is visible in PWA');

    await page.getByPlaceholder('رمز بازیابی بکاپ انتخاب‌شده').fill(passphrase);
    const row = page.getByText(sha256.slice(0, 12)).locator('..').locator('..');
    const restoreButton = row.getByRole('button', { name: 'بازیابی', exact: true });
    await expect(restoreButton).toBeVisible();
    await expect(restoreButton).toBeEnabled();
    let downloadStatus: number | null = null;
    let downloadBody: Record<string, unknown> | null = null;
    const apiActions: string[] = [];
    page.on('request', (request) => {
      if (!request.url().includes('/functions/v1/hesab-shared-api')) return;
      const body = request.postData() ?? '';
      try {
        const action = (JSON.parse(body) as { action?: unknown }).action;
        if (typeof action === 'string') apiActions.push(action);
      } catch { /* Ignore non-JSON API requests. */ }
    });
    page.on('response', async (response) => {
      const body = response.request().postData() ?? '';
      if (!body.includes('cloud_backup_download')) return;
      downloadStatus = response.status();
      downloadBody = await response.json().catch(() => null);
    });
    // Measure the real hit target only after Playwright has scrolled the button
    // into the viewport; before this, elementFromPoint can legitimately return null.
    await restoreButton.scrollIntoViewIfNeeded();
    const clickTarget = await restoreButton.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const top = document.elementFromPoint(x, y);
      const describe = (element: Element | null) => element ? {
        tag: element.tagName,
        id: element.id,
        className: typeof element.className === 'string' ? element.className.slice(0, 240) : '',
        role: element.getAttribute('role'),
        ariaLabel: element.getAttribute('aria-label'),
        text: (element.textContent ?? '').trim().slice(0, 120),
        zIndex: getComputedStyle(element).zIndex,
        position: getComputedStyle(element).position,
      } : null;
      return { button: describe(button), top: describe(top), sameTarget: top === button || button.contains(top) };
    });
    console.log('[phase5-live-restore] restore click hit-test', JSON.stringify(clickTarget));
    console.log('[phase5-live-restore] dispatching restore button click');
    let confirmDialogMessage: string | null = null;
    // A native dialog blocks the page actionability promise until it is handled.
    // Accept it from the dialog event listener rather than awaiting it after click().
    page.once('dialog', (dialog) => {
      confirmDialogMessage = dialog.message();
      void dialog.accept();
    });
    await restoreButton.click({ timeout: 10_000 });
    console.log('[phase5-live-restore] restore button click dispatched');
    if (!confirmDialogMessage?.includes('بکاپ ابری')) {
      throw new Error(`Expected the cloud-restore confirmation dialog, received: ${confirmDialogMessage ?? 'no dialog'}`);
    }
    console.log('[phase5-live-restore] restore confirmation accepted');
    await expect.poll(() => downloadStatus, { timeout: 20_000 }).not.toBeNull();
    console.log(`[phase5-live-restore] cloud download response status: ${downloadStatus}`);
    if (downloadStatus !== 200) {
      const uiText = (await page.locator('body').innerText()).slice(-1200);
      throw new Error(`Cloud restore download returned HTTP ${downloadStatus}; actions=${apiActions.join(',')}; UI=${uiText}`);
    }
    expect(downloadBody?.backup_id).toBe(backupId);
    console.log('[phase5-live-restore] cloud download accepted; waiting for canonical IndexedDB commit');
    await expect.poll(() => readCanonicalJournals(page), { timeout: 45_000 }).toEqual(restoredJournals);
    await expect.poll(
      () => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_pinned_inv_v2') || 'null')),
      { timeout: 30_000 },
    ).toEqual(payload.pinnedInvoices);
  } finally {
    console.log('[phase5-live-restore] entering bounded cleanup');
    if (token && backupUploaded) {
      await api('cloud_backup_delete', { backup_id: backupId }, token).catch(() => undefined);

    }
    if (token) await api('logout', {}, token).catch(() => undefined);
  }
});
