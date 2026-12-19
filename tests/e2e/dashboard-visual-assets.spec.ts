import { test, expect } from '@playwright/test';

test('overview renders both isometric warehouse backgrounds on desktop and mobile', async ({ page }) => {
  test.setTimeout(90_000);

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const dayImages = page.locator('img.warehouse-day-img');
    const nightImages = page.locator('img.warehouse-night-img');

    await expect(dayImages).toHaveCount(2);
    await expect(nightImages).toHaveCount(2);
    await expect.poll(async () => dayImages.evaluateAll((images) =>
      images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)
    )).toBe(true);
    await expect.poll(async () => nightImages.evaluateAll((images) =>
      images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)
    )).toBe(true);
  }
});
