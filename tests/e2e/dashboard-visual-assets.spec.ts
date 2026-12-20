import { test, expect } from '@playwright/test';

test('warehouse backgrounds are visible in the global shell and overview card on desktop and mobile', async ({ page }) => {
  test.setTimeout(90_000);

  await page.addInitScript(() => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();

  const appShell = page.locator('#root .relative.isolate.min-h-screen').first();
  const globalDayImage = page.locator('.warehouse-day-img').first();
  const globalNightImage = page.locator('.warehouse-night-img').first();
  const cardDayImage = page.locator('.warehouse-day-img').nth(1);
  const cardNightImage = page.locator('.warehouse-night-img').nth(1);

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(async () => globalDayImage.evaluate((image) =>
      (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0
    )).toBe(true);
    await expect.poll(async () => globalNightImage.evaluate((image) =>
      (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0
    )).toBe(true);

    const shellBackground = await appShell.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(shellBackground).toBe('rgba(0, 0, 0, 0)');

    const globalImageBox = await globalDayImage.evaluate((image) => {
      const rect = image.getBoundingClientRect();
      return { width: rect.width, height: rect.height, display: getComputedStyle(image).display };
    });
    expect(globalImageBox.width).toBeGreaterThan(0);
    expect(globalImageBox.height).toBeGreaterThan(0);
    expect(globalImageBox.display).not.toBe('none');

    if (viewport.width < 1024) {
      await expect.poll(async () => cardDayImage.evaluate((image) =>
        (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0 &&
        getComputedStyle(image).display !== 'none' &&
        image.getBoundingClientRect().width > 0 && image.getBoundingClientRect().height > 0
      )).toBe(true);
      await expect.poll(async () => cardNightImage.evaluate((image) =>
        (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0
      )).toBe(true);
    } else {
      await expect(cardDayImage).toBeHidden();
      await expect(cardNightImage).toBeHidden();
    }
  }
});
