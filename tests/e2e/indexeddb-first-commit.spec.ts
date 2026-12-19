import { test, expect } from '@playwright/test';

const journalKey = 'billion_hesab_journals_v2';

async function readDatabase(page: import('@playwright/test').Page) {
  return page.evaluate(async (key) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction(['records', 'meta'], 'readonly');
      const read = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const [record, pending] = await Promise.all([
        read(tx.objectStore('records').get('journals')),
        read(tx.objectStore('meta').get('localStorageMirrorPending')),
      ]);
      return { record, pending: pending?.value ?? [], key };
    } finally {
      db.close();
    }
  }, journalKey);
}

test('durable batch commits IndexedDB before a quota-failing localStorage mirror', async ({ page }) => {
  await page.goto('/');
  const outcome = await page.evaluate(async (key) => {
    const storage = await import('/src/data/storage.ts');
    localStorage.setItem(key, JSON.stringify([{ id: 'legacy-journal' }]));
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(name: string, value: string) {
      if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return originalSetItem.call(this, name, value);
    };
    try {
      return await storage.commitDurableStorageBatch({
        [key]: [{ id: 'durable-journal', debit: 250, credit: 250 }],
      });
    } finally {
      Storage.prototype.setItem = originalSetItem;
    }
  }, journalKey);

  expect(outcome.durableKeys).toEqual([journalKey]);
  expect(outcome.mirrorPendingKeys).toEqual([journalKey]);
  const persisted = await readDatabase(page);
  expect(persisted.record.data).toEqual([{ id: 'durable-journal', debit: 250, credit: 250 }]);
  expect(persisted.pending).toContain(journalKey);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), journalKey))
    .toEqual([{ id: 'legacy-journal' }]);
});

test('IndexedDB transaction failure prevents the localStorage compatibility mirror from changing', async ({ page }) => {
  await page.goto('/');
  const outcome = await page.evaluate(async (key) => {
    const storage = await import('/src/data/storage.ts');
    localStorage.setItem(key, JSON.stringify([{ id: 'before' }]));
    const originalPut = IDBObjectStore.prototype.put;
    let injected = false;
    IDBObjectStore.prototype.put = function(value: unknown, key?: IDBValidKey) {
      const request = key === undefined
        ? originalPut.call(this, value)
        : originalPut.call(this, value, key);
      if (this.name === 'records' && !injected) {
        injected = true;
        queueMicrotask(() => {
          try { this.transaction.abort(); } catch { /* transaction may already have ended */ }
        });
      }
      return request;
    };
    try {
      let rejected = false;
      try {
        await storage.commitDurableStorageBatch({ [key]: [{ id: 'must-not-appear' }] });
      } catch {
        rejected = true;
      }
      return { rejected, injected, mirror: localStorage.getItem(key) };
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
  }, journalKey);

  expect(outcome.injected).toBe(true);
  expect(outcome.rejected).toBe(true);
  expect(outcome.mirror).toBe(JSON.stringify([{ id: 'before' }]));
});
