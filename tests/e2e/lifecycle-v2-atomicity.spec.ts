import { test, expect, type Page } from '@playwright/test';

const invoiceStorageKey = 'billion_hesab_invoices_v2';

async function openWorkspace(page: Page) {
  await page.goto('/');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first())
    .toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) !== null, invoiceStorageKey), {
    timeout: 30_000,
  }).toBe(true);
}

async function readLifecycleState(page: Page) {
  return page.evaluate(async () => {
    const { listLocalMetaEntries, readLocalRecord } = await import('/src/data/localDatabase.ts');
    return {
      invoices: await readLocalRecord('invoices'),
      metadata: await listLocalMetaEntries('meshLifecycleV2:'),
    };
  });
}

test('schema-v2 lifecycle origin, sequence and delete event commit atomically with business records', async ({ page }) => {
  await openWorkspace(page);

  const committed = await page.evaluate(async (storageKey) => {
    const { persistLocalRecord, listLocalMetaEntries, readLocalRecord } =
      await import('/src/data/localDatabase.ts');
    const { commitDurableStorageBatch } = await import('/src/data/storage.ts');
    const initial = [{ id: 'lifecycle-v2-atomic-invoice', amount: 125000 }];
    await persistLocalRecord('invoices', initial, { enqueueForSync: false });
    localStorage.setItem(storageKey, JSON.stringify(initial));

    await commitDurableStorageBatch({ [storageKey]: [] });

    return {
      invoices: await readLocalRecord('invoices'),
      metadata: await listLocalMetaEntries('meshLifecycleV2:'),
    };
  }, invoiceStorageKey);

  expect(committed.invoices).toEqual([]);
  const origin = committed.metadata.find((entry) => entry.key === 'meshLifecycleV2:origin');
  expect(origin?.value).toMatchObject({ deviceId: expect.any(String), originEpoch: expect.any(String) });
  const sequence = committed.metadata.find((entry) =>
    entry.key.startsWith('meshLifecycleV2:sequence:'));
  expect(sequence?.value).toBe(1);
  const event = committed.metadata.find((entry) =>
    entry.key.startsWith('meshLifecycleV2:event:'));
  expect(event?.value).toMatchObject({
    schemaVersion: 2,
    originDeviceId: (origin?.value as { deviceId: string }).deviceId,
    originEpoch: (origin?.value as { originEpoch: string }).originEpoch,
    originSequence: 1,
    storageKey: invoiceStorageKey,
    recordId: 'lifecycle-v2-atomic-invoice',
    kind: 'delete',
  });
});

test('aborted business transaction does not persist schema-v2 sequence or lifecycle event', async ({ page }) => {
  await openWorkspace(page);

  await page.evaluate(async (storageKey) => {
    const { persistLocalRecord } = await import('/src/data/localDatabase.ts');
    const initial = [{ id: 'lifecycle-v2-rollback-invoice', amount: 98000 }];
    await persistLocalRecord('invoices', initial, { enqueueForSync: false });
    localStorage.setItem(storageKey, JSON.stringify(initial));
  }, invoiceStorageKey);

  const before = await readLifecycleState(page);
  await page.evaluate(() => {
    const nativePut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value: unknown, key?: IDBValidKey) {
      const request = key === undefined
        ? nativePut.call(this, value)
        : nativePut.call(this, value, key);
      // Dexie may retain a native request reference before this hook is installed.
      // Abort the first business-record write in the target transaction and
      // assert the hook fired, rather than depending on a particular key shape.
      if (this.name === 'records' && localStorage.getItem('__hesab_lifecycle_v2_abort') === '1') {
        localStorage.removeItem('__hesab_lifecycle_v2_abort');
        localStorage.setItem('__hesab_lifecycle_v2_abort_count', String(
          Number(localStorage.getItem('__hesab_lifecycle_v2_abort_count') || '0') + 1,
        ));
        const transaction = this.transaction;
        queueMicrotask(() => {
          try { transaction.abort(); } catch { /* transaction may already have completed */ }
        });
      }
      return request;
    };
    localStorage.setItem('__hesab_lifecycle_v2_abort_count', '0');
    localStorage.setItem('__hesab_lifecycle_v2_abort', '1');
  });

  await expect(page.evaluate(async (storageKey) => {
    const { commitDurableStorageBatch } = await import('/src/data/storage.ts');
    await commitDurableStorageBatch({ [storageKey]: [] });
  }, invoiceStorageKey)).rejects.toThrow();

  expect(await page.evaluate(() => localStorage.getItem('__hesab_lifecycle_v2_abort_count'))).toBe('1');
  const after = await readLifecycleState(page);
  expect(after).toEqual(before);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), invoiceStorageKey))
    .toEqual([{ id: 'lifecycle-v2-rollback-invoice', amount: 98000 }]);
});
