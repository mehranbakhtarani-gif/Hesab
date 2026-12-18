import { test, expect } from '@playwright/test';

test('offline entry renders the accounting dashboard without a blank screen', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();

  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#root')).not.toBeEmpty();
  expect(pageErrors).toEqual([]);
});

test('the production build exposes the PWA manifest', async ({ page }) => {
  await page.goto('/');
  const manifest = page.locator('link[rel="manifest"]');
  await expect(manifest).toHaveAttribute('href', /manifest\.webmanifest/);

  const response = await page.request.get('/manifest.webmanifest');
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.name).toContain('بیلیون');
  expect(body.start_url).toBeTruthy();
});
