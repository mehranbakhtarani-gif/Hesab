import { test, expect } from '@playwright/test';

test('Persian typography and Material Symbols remain readable and available offline', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) throw new Error('Service workers are unavailable');
    await navigator.serviceWorker.ready;
  });
  await expect.poll(
    () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    { timeout: 30_000 },
  ).toBe(true);

  const online = await page.evaluate(async () => {
    const loadedFaces = await document.fonts.load('400 16px "Material Symbols Outlined"', 'home');
    await document.fonts.ready;
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined';
    icon.textContent = 'home';
    document.body.appendChild(icon);
    const iconFamily = getComputedStyle(icon).fontFamily;
    icon.remove();

    const label = document.createElement('span');
    label.className = 'text-[9.5px]';
    label.textContent = 'برچسب آزمون';
    document.body.appendChild(label);
    const labelSize = Number.parseFloat(getComputedStyle(label).fontSize);
    label.remove();

    return {
      iconFamily,
      fontFaceLoaded: loadedFaces.length > 0 && document.fonts.check('400 16px "Material Symbols Outlined"', 'home'),
      bodyFamily: getComputedStyle(document.body).fontFamily,
      labelSize,
      serviceWorkerReady: 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller),
    };
  });

  expect(online.iconFamily).toContain('Material Symbols Outlined');
  expect(online.fontFaceLoaded).toBe(true);
  expect(online.bodyFamily).toContain('Vazirmatn');
  expect(online.labelSize).toBeGreaterThanOrEqual(11.5);
  expect(online.serviceWorkerReady).toBe(true);

  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByText('نمای کلی مالی و تراز')).toBeVisible({ timeout: 30_000 });

  const offline = await page.evaluate(async () => {
    const loadedFaces = await document.fonts.load('400 16px "Material Symbols Outlined"', 'home');
    await document.fonts.ready;
    return {
      fontFaceLoaded: loadedFaces.length > 0 && document.fonts.check('400 16px "Material Symbols Outlined"', 'home'),
      bodyFamily: getComputedStyle(document.body).fontFamily,
    };
  });
  expect(offline.fontFaceLoaded).toBe(true);
  expect(offline.bodyFamily).toContain('Vazirmatn');
});
