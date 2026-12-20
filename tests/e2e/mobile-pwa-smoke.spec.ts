import { test, expect } from '@playwright/test';

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
});

test('mobile PWA entry renders the accounting workspace without runtime errors or blank screen', async ({ page }) => {
  test.setTimeout(60_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('./');
  const workspace = page.locator('#root .relative.isolate.min-h-screen').first();
  await expect(workspace).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#root')).not.toBeEmpty();
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest[.]webmanifest/);

  const mobileViewport = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    rootWidth: document.documentElement.scrollWidth,
  }));
  expect(mobileViewport.width).toBe(390);
  expect(mobileViewport.height).toBe(844);
  expect(mobileViewport.rootWidth).toBeLessThanOrEqual(mobileViewport.width + 2);
  expect(pageErrors).toEqual([]);
});
