import { test, expect, type Page } from '@playwright/test';

const invoiceStorageKey = 'billion_hesab_invoices_v2';

async function openWorkspace(page: Page) {
  await page.goto('/');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first())
    .toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) !== null, invoiceStorageKey), {
    timeout: 30_000,
  }).toBe(true);
  // Do not start fixture writes while startup recovery can still hydrate stale React state.
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.dataset.hesabStorageReady === 'true'
  ), { timeout: 30_000 }).toBe(true);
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
  // Install the fault before the app imports Dexie; Dexie caches native IDB methods at module load.
  await page.addInitScript(() => {
    const nativePut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value: unknown, key?: IDBValidKey) {
      const request = key === undefined
        ? nativePut.call(this, value)
        : nativePut.call(this, value, key);
      if (this.name === 'meta' && value && typeof value === 'object' &&
        (value as { key?: unknown }).key &&
        String((value as { key: unknown }).key).startsWith('meshLifecycleV2:event:') &&
        localStorage.getItem('__hesab_lifecycle_v2_abort') === '1') {
        localStorage.removeItem('__hesab_lifecycle_v2_abort');
        localStorage.setItem('__hesab_lifecycle_v2_abort_count', String(
          Number(localStorage.getItem('__hesab_lifecycle_v2_abort_count') || '0') + 1,
        ));
        try { this.transaction.abort(); } catch { /* transaction may already have completed */ }
      }
      return request;
    };
    localStorage.setItem('__hesab_lifecycle_v2_abort_count', '0');
  });
  await openWorkspace(page);

  await page.evaluate(async (storageKey) => {
    const { persistLocalRecord } = await import('/src/data/localDatabase.ts');
    const initial = [{ id: 'lifecycle-v2-rollback-invoice', amount: 98000 }];
    await persistLocalRecord('invoices', initial, { enqueueForSync: false });
    localStorage.setItem(storageKey, JSON.stringify(initial));
  }, invoiceStorageKey);

  const before = await readLifecycleState(page);
  await page.evaluate(() => {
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


test('two tabs serialize concurrent lifecycle commits into unique contiguous origin sequences', async ({ page, context }) => {
  const secondTab = await context.newPage();
  await Promise.all([openWorkspace(page), openWorkspace(secondTab)]);

  const initial = [
    { id: 'lifecycle-v2-tab-invoice-a', amount: 41000 },
    { id: 'lifecycle-v2-tab-invoice-b', amount: 52000 },
  ];
  await page.evaluate(async ({ storageKey, records }) => {
    const { persistLocalRecord } = await import('/src/data/localDatabase.ts');
    await persistLocalRecord('invoices', records, { enqueueForSync: false });
    localStorage.setItem(storageKey, JSON.stringify(records));
  }, { storageKey: invoiceStorageKey, records: initial });

  // Both tabs must observe the same durable fixture before either mutation
  // starts. The app shell can render before startup hydration has settled.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await expect.poll(async () => Promise.all([page, secondTab].map((tab) =>
      tab.evaluate(async () => {
        const { readLocalRecord } = await import('/src/data/localDatabase.ts');
        return await readLocalRecord<Array<{ id: string; amount: number }>>('invoices') ?? [];
      }),
    ))).toEqual([initial, initial]);
    await page.waitForTimeout(100);
  }

  const baseline = await readLifecycleState(page);
  const originBefore = baseline.metadata.find((entry) => entry.key === 'meshLifecycleV2:origin');
  const sequenceBefore = baseline.metadata.find((entry) =>
    entry.key.startsWith('meshLifecycleV2:sequence:'));
  const baselineSequence = typeof sequenceBefore?.value === 'number' ? sequenceBefore.value : 0;
  const baselineOrigin = originBefore?.value as { deviceId?: string; originEpoch?: string } | undefined;

  const deleteInvoiceFromTab = (tab: Page, recordId: string) => tab.evaluate(async ({ storageKey, targetId }) => {
    const { readLocalRecord } = await import('/src/data/localDatabase.ts');
    const { commitDurableStorageBatch } = await import('/src/data/storage.ts');
    const current = await readLocalRecord<Array<{ id: string; amount: number }>>('invoices') ?? [];
    if (!current.some((record) => record.id === targetId)) {
      // A concurrent tab may already have committed this exact delete while
      // this tab was waiting for the IndexedDB write lock. Treat it as
      // idempotent success only when the durable v2 event proves that commit.
      const { listLocalMetaEntries } = await import('/src/data/localDatabase.ts');
      const events = await listLocalMetaEntries('meshLifecycleV2:event:');
      const alreadyCommitted = events.some((entry) => {
        const event = entry.value as {
          storageKey?: string; recordId?: string; kind?: string;
        };
        return event.storageKey === storageKey && event.recordId === targetId &&
          event.kind === 'delete';
      });
      if (alreadyCommitted) return true;
      throw new Error(`Durable invoice ${targetId} disappeared without a committed lifecycle delete`);
    }
    await commitDurableStorageBatch({
      [storageKey]: current.filter((record) => record.id !== targetId),
    });
    return true;
  }, { storageKey: invoiceStorageKey, targetId: recordId });

  const retryLifecycleBaselineConflict = async (tab: Page, recordId: string) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        expect(await deleteInvoiceFromTab(tab, recordId)).toBe(true);
        return;
      } catch (error) {
        const message = String(error);
        if (!message.includes('تاریخچهٔ lifecycle هم‌زمان تغییر کرده') &&
            !message.includes('هم‌زمان تغییر کرده است؛ برای جلوگیری از بازنویسی دادهٔ جدید')) throw error;
      }
    }
    throw new Error(`Lifecycle baseline remained contended while deleting ${recordId}`);
  };

  // Start independent business mutations from separate tabs at the same time.
  const tabs = [page, secondTab];
  const recordIds = ['lifecycle-v2-tab-invoice-a', 'lifecycle-v2-tab-invoice-b'];
  const initialResults = await Promise.allSettled(
    tabs.map((tab, index) => deleteInvoiceFromTab(tab, recordIds[index])),
  );
  for (let index = 0; index < initialResults.length; index += 1) {
    const result = initialResults[index];
    if (result.status === 'fulfilled') {
      expect(result.value).toBe(true);
      continue;
    }
    if (!String(result.reason).includes('تاریخچهٔ lifecycle هم‌زمان تغییر کرده') &&
        !String(result.reason).includes('هم‌زمان تغییر کرده است؛ برای جلوگیری از بازنویسی دادهٔ جدید')) {
      throw result.reason;
    }
    await retryLifecycleBaselineConflict(tabs[index], recordIds[index]);
  }

  const finalState = await readLifecycleState(page);
  expect(finalState.invoices).toEqual([]);
  const origin = finalState.metadata.find((entry) => entry.key === 'meshLifecycleV2:origin');
  expect(origin?.value).toMatchObject({
    deviceId: baselineOrigin?.deviceId ?? expect.any(String),
    originEpoch: baselineOrigin?.originEpoch ?? expect.any(String),
  });
  const sequence = finalState.metadata.find((entry) =>
    entry.key.startsWith('meshLifecycleV2:sequence:'));
  const events = finalState.metadata
    .filter((entry) => entry.key.startsWith('meshLifecycleV2:event:'))
    .map((entry) => entry.value as {
      originDeviceId: string;
      originEpoch: string;
      originSequence: number;
      recordId: string;
      kind: string;
    });
  const originEvents = events
    .filter((event) => event.originDeviceId === (origin?.value as { deviceId: string }).deviceId &&
      event.originEpoch === (origin?.value as { originEpoch: string }).originEpoch)
    .sort((left, right) => left.originSequence - right.originSequence);
  const originSequences = originEvents.map((event) => event.originSequence);
  expect(new Set(originSequences).size).toBe(originSequences.length);
  expect(originSequences).toEqual(Array.from(
    { length: originSequences.length }, (_, index) => index + 1,
  ));
  expect(sequence?.value).toBe(originSequences.at(-1) ?? 0);

  const targetEvents = originEvents
    .filter((event) => recordIds.includes(event.recordId));
  expect(targetEvents).toHaveLength(2);
  expect(targetEvents.every((event) => Number.isInteger(event.originSequence) &&
    event.originSequence > baselineSequence)).toBe(true);
  expect(new Set(targetEvents.map((event) => event.originSequence)).size).toBe(2);
  expect(targetEvents.map((event) => event.recordId).sort()).toEqual(recordIds.slice().sort());
  expect(targetEvents.every((event) =>
    event.originDeviceId === (origin?.value as { deviceId: string }).deviceId &&
    event.originEpoch === (origin?.value as { originEpoch: string }).originEpoch &&
    event.kind === 'delete')).toBe(true);

  await secondTab.close();
});
