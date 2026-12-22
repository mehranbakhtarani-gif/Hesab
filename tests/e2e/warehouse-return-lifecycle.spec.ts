import { test, expect } from '@playwright/test';

test('warehouse outbound and staged returns preserve the exact original FIFO layer', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const item = {
    id: 'e2e-warehouse-return-item',
    sku: 'E2E-WH-RETURN',
    name: 'کالای آزمایشی حواله و مرجوعی',
    category: 'مواد اولیه',
    warehouse: 'انبار مرکزی FIFO',
    qtyOnHand: 10,
    unit: 'کیلوگرم',
    reorderPoint: 0,
    fifoUnitCost: 125,
    totalValue: 1250,
    lastBatchDate: '۱۴۰۵/۰۱/۰۱',
    lotNumber: 'E2E-WH-RETURN-LOT',
    cartonCount: 0,
  };
  const layer = {
    id: 'e2e-wh-return-layer',
    sku: item.sku,
    productName: item.name,
    warehouse: item.warehouse,
    date: '۱۴۰۵/۰۱/۰۱',
    lotNumber: item.lotNumber,
    initialQty: 10,
    remainingQty: 10,
    unitCost: 125,
    sourceDoc: 'E2E-WH-OPENING',
  };

  await page.addInitScript(({ inventory, fifoLayers }) => {
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify(inventory));
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify(fifoLayers));
    localStorage.setItem('billion_hesab_slips_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_movements_v2', JSON.stringify([]));
  }, { inventory: [item], fifoLayers: [layer] });

  await page.goto('./');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'تولید، لات رنگ و اقساط', exact: true }).click();
  await page.getByText('حواله و برگه امانی', { exact: true }).click();

  const form = page.locator('form').filter({ has: page.getByPlaceholder('نام طرف‌حساب...') });
  await expect(form).toBeVisible();

  await form.locator('select').first().selectOption('حواله خروج');
  await form.locator('select').nth(1).selectOption(item.sku);
  await form.getByPlaceholder('نام طرف‌حساب...').fill('مشتری آزمایشی');
  await form.getByPlaceholder('وزن کل (کیلوگرم)').fill('4');
  await form.getByRole('button', { name: 'صدور حواله و به‌روزرسانی FIFO' }).click();
  await expect(page.getByText(/صادر و موجودی FIFO به‌روزرسانی شد/)).toBeVisible();

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_slips_v2') || '[]').length)).toBe(1);
  const afterIssue = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    slips: JSON.parse(localStorage.getItem('billion_hesab_slips_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
  }));
  const issuedSlip = afterIssue.slips.find((slip: { slipType: string }) => slip.slipType === 'حواله خروج');
  expect(issuedSlip).toBeTruthy();
  expect(issuedSlip).toMatchObject({
    linkedSku: item.sku, linkedQty: 4, fifoDeducted: true,
    fifoAllocations: [{ layerId: layer.id, qty: 4, unitCost: 125, warehouse: item.warehouse }],
  });
  expect(afterIssue.inventory[0].qtyOnHand).toBe(6);
  expect(afterIssue.fifoLayers[0]).toMatchObject({ id: layer.id, remainingQty: 6, unitCost: 125 });

  const submitReturn = async (qty: string) => {
    await form.locator('select').first().selectOption('برگه مرجوعی');
    await form.locator('select').nth(1).selectOption(issuedSlip.id);
    await form.getByPlaceholder('نام طرف‌حساب...').fill('مشتری آزمایشی');
    await form.getByPlaceholder('وزن کل (کیلوگرم)').fill(qty);
    await form.getByRole('button', { name: 'صدور حواله و به‌روزرسانی FIFO' }).click();
    await expect(page.getByText(/صادر و موجودی FIFO به‌روزرسانی شد/)).toBeVisible();
  };

  await submitReturn('2');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_slips_v2') || '[]').length)).toBe(2);
  const afterPartialReturn = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    slips: JSON.parse(localStorage.getItem('billion_hesab_slips_v2') || '[]'),
  }));
  const partialReturn = afterPartialReturn.slips.find((slip: { slipType: string; returnOfSlipId?: string }) =>
    slip.slipType === 'برگه مرجوعی' && slip.returnOfSlipId === issuedSlip.id);
  expect(partialReturn).toBeTruthy();
  expect(partialReturn.fifoAllocations).toEqual([
    { layerId: layer.id, qty: 2, unitCost: 125, warehouse: item.warehouse },
  ]);
  expect(afterPartialReturn.inventory[0].qtyOnHand).toBe(8);
  expect(afterPartialReturn.fifoLayers[0].remainingQty).toBe(8);

  await submitReturn('2');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('billion_hesab_slips_v2') || '[]').length)).toBe(3);
  const finalState = await page.evaluate(() => ({
    inventory: JSON.parse(localStorage.getItem('billion_hesab_inventory_v2') || '[]'),
    fifoLayers: JSON.parse(localStorage.getItem('billion_hesab_fifo_layers_v2') || '[]'),
    slips: JSON.parse(localStorage.getItem('billion_hesab_slips_v2') || '[]'),
    movements: JSON.parse(localStorage.getItem('billion_hesab_movements_v2') || '[]'),
  }));
  const linkedReturns = finalState.slips.filter((slip: { slipType: string; returnOfSlipId?: string }) =>
    slip.slipType === 'برگه مرجوعی' && slip.returnOfSlipId === issuedSlip.id);
  expect(linkedReturns).toHaveLength(2);
  expect(linkedReturns.map((slip: { linkedQty: number }) => slip.linkedQty)).toEqual([2, 2]);
  expect(finalState.inventory[0]).toMatchObject({ qtyOnHand: 10, totalValue: 1250 });
  expect(finalState.fifoLayers).toEqual([layer]);
  expect(finalState.movements).toHaveLength(3);
  expect(pageErrors).toEqual([]);
});

test('warehouse slip, FIFO, inventory, movement and audit batch roll back together on IndexedDB abort', async ({ page }) => {
  test.setTimeout(120_000);
  const item = {
    id: 'e2e-warehouse-atomic-item',
    sku: 'E2E-WH-ATOMIC',
    name: 'کالای آزمایشی اتمیک انبار',
    category: 'مواد اولیه',
    warehouse: 'انبار مرکزی FIFO',
    qtyOnHand: 10,
    unit: 'کیلوگرم',
    reorderPoint: 0,
    fifoUnitCost: 200,
    totalValue: 2000,
    lastBatchDate: '۱۴۰۵/۰۱/۰۱',
    lotNumber: 'E2E-WH-ATOMIC-LOT',
    cartonCount: 0,
  };
  const layer = {
    id: 'e2e-wh-atomic-layer',
    sku: item.sku,
    productName: item.name,
    warehouse: item.warehouse,
    date: '۱۴۰۵/۰۱/۰۱',
    lotNumber: item.lotNumber,
    initialQty: 10,
    remainingQty: 10,
    unitCost: 200,
    sourceDoc: 'E2E-WH-ATOMIC-OPENING',
  };

  await page.addInitScript(({ inventory, fifoLayers }) => {
    const abortFlag = '__hesab_abort_warehouse_batch';
    localStorage.setItem('hesab_shared_device_v1', 'mehran_mobile');
    localStorage.setItem('billion_hesab_inventory_v2', JSON.stringify(inventory));
    localStorage.setItem('billion_hesab_fifo_layers_v2', JSON.stringify(fifoLayers));
    localStorage.setItem('billion_hesab_slips_v2', JSON.stringify([]));
    localStorage.setItem('billion_hesab_movements_v2', JSON.stringify([]));
    localStorage.setItem('__hesab_warehouse_abort_count', '0');

    const nativePut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value: unknown, key?: IDBValidKey) {
      const request = key === undefined ? nativePut.call(this, value) : nativePut.call(this, value, key);
      const recordKey = value && typeof value === 'object'
        ? (value as { key?: string }).key
        : undefined;
      if (this.name === 'records' &&
          ['inventory', 'fifoLayers', 'warehouseSlips', 'movements'].includes(String(recordKey)) &&
          localStorage.getItem(abortFlag) === '1') {
        localStorage.removeItem(abortFlag);
        localStorage.setItem('__hesab_warehouse_abort_count', String(
          Number(localStorage.getItem('__hesab_warehouse_abort_count') || '0') + 1,
        ));
        const transaction = this.transaction;
        queueMicrotask(() => {
          try { transaction.abort(); } catch { /* transaction may already have completed */ }
        });
      }
      return request;
    };
  }, { inventory: [item], fifoLayers: [layer] });

  await page.goto('./');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'تولید، لات رنگ و اقساط', exact: true }).click();
  await page.getByText('حواله و برگه امانی', { exact: true }).click();

  const form = page.locator('form').filter({ has: page.getByPlaceholder('نام طرف‌حساب...') });
  await expect(form).toBeVisible();
  await form.locator('select').first().selectOption('حواله خروج');
  await form.locator('select').nth(1).selectOption(item.sku);
  await form.getByPlaceholder('نام طرف‌حساب...').fill('مشتری آزمون اتمیک');
  await form.getByPlaceholder('وزن کل (کیلوگرم)').fill('4');

  const before = await page.evaluate(() => ({
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifoLayers: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    slips: localStorage.getItem('billion_hesab_slips_v2'),
    movements: localStorage.getItem('billion_hesab_movements_v2'),
  }));
  await page.evaluate(() => localStorage.setItem('__hesab_abort_warehouse_batch', '1'));
  await form.getByRole('button', { name: 'صدور حواله و به‌روزرسانی FIFO' }).click();

  await expect.poll(() => page.evaluate(() => localStorage.getItem('__hesab_warehouse_abort_count'))).toBe('1');
  await expect(page.getByText(/صدور حواله ثبت نشد؛ وضعیت قبلی حفظ شد/)).toBeVisible();
  await expect(form).toBeVisible();

  const after = await page.evaluate(() => ({
    inventory: localStorage.getItem('billion_hesab_inventory_v2'),
    fifoLayers: localStorage.getItem('billion_hesab_fifo_layers_v2'),
    slips: localStorage.getItem('billion_hesab_slips_v2'),
    movements: localStorage.getItem('billion_hesab_movements_v2'),
  }));
  expect(after).toEqual(before);
  expect(JSON.parse(after.inventory || '[]')[0]).toMatchObject({ qtyOnHand: 10, totalValue: 2000 });
  expect(JSON.parse(after.fifoLayers || '[]')).toEqual([layer]);
  expect(JSON.parse(after.slips || '[]')).toHaveLength(0);
  expect(JSON.parse(after.movements || '[]')).toHaveLength(0);
});
