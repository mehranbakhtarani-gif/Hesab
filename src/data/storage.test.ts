import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullBackupSnapshot, isStorageKeyWriteBlocked, saveStored, saveStoredBatch, commitDurableStorageBatch, commitBackupRestoreBatch, filterRecordsByTombstoneIds, setStorageConflictKeys, SHARED_STORAGE_KEY_MAP, STORAGE_KEYS, P2P_SYNC_STORAGE_KEYS } from './storage';
import { INITIAL_ACCOUNTS, INITIAL_EMPLOYEES, INITIAL_IMPORT_DOSSIERS } from './enterpriseEngines';

test('version 5 backup includes purchase orders and enterprise collections, excluding device PIN credentials', () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.userPrefs, JSON.stringify({ sessionPin: 'pbkdf2-sha256$120000$salt$digest' })],
    [STORAGE_KEYS.operators, JSON.stringify([{ id: 'op-1', fullName: 'اپراتور آزمون' }])],
    [STORAGE_KEYS.accounts, JSON.stringify([{ code: '101', title: 'صندوق' }])],
    [STORAGE_KEYS.employees, JSON.stringify([{ id: 'emp-1', fullName: 'کارمند آزمون' }])],
    [STORAGE_KEYS.importDossiers, JSON.stringify([{ id: 'imp-1', cotageNumber: 'COT-1' }])],
    [STORAGE_KEYS.bankLoans, JSON.stringify([{ id: 'loan-1' }])],
    [STORAGE_KEYS.purchaseOrders, JSON.stringify([{ id: 'po-1', orderNumber: 'PO-001' }])],
    [STORAGE_KEYS.dyeLots, JSON.stringify([{ id: 'dye-1' }])],
    [STORAGE_KEYS.offlineQueue, JSON.stringify([{ id: 'queue-1', status: 'pending' }])],
    ['hesab_locked_fiscal_years', JSON.stringify(['1404'])],
  ]);
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    },
  });
  try {
    const snapshot = createFullBackupSnapshot();
    assert.equal(snapshot.version, 5);
    assert.equal(snapshot.userPrefs.sessionPin, '');
    assert.equal(snapshot.operators[0]?.id, 'op-1');
    assert.equal(snapshot.accounts[0]?.code, '101');
    assert.equal(snapshot.employees[0]?.id, 'emp-1');
    assert.equal(snapshot.importDossiers[0]?.id, 'imp-1');
    assert.equal(snapshot.bankLoans[0]?.id, 'loan-1');
    assert.equal(snapshot.purchaseOrders[0]?.id, 'po-1');
    assert.equal(snapshot.dyeLots[0]?.id, 'dye-1');
    assert.equal(snapshot.offlineQueue[0]?.id, 'queue-1');
    assert.deepEqual(snapshot.lockedFiscalYears, ['1404']);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


test('first-run backup retains seeded accounts, employees, and import dossiers', () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } },
  });
  try {
    const snapshot = createFullBackupSnapshot();
    assert.deepEqual(snapshot.accounts, INITIAL_ACCOUNTS);
    assert.deepEqual(snapshot.employees, INITIAL_EMPLOYEES);
    assert.deepEqual(snapshot.importDossiers, INITIAL_IMPORT_DOSSIERS);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('every canonical shared storage record is covered by the direct P2P sync allowlist', () => {
  const sharedKeys = Object.keys(SHARED_STORAGE_KEY_MAP).sort();
  const p2pKeys = [...P2P_SYNC_STORAGE_KEYS].sort();
  assert.deepEqual(p2pKeys, sharedKeys);
  assert.equal(new Set(Object.values(SHARED_STORAGE_KEY_MAP)).size, sharedKeys.length,
    'each canonical storage key must map to a unique shared record family');
});

test('purchase orders are stored under the local-first shared record allowlist', () => {
  assert.equal(STORAGE_KEYS.purchaseOrders, 'billion_hesab_purchase_orders_v1');
  assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.purchaseOrders], 'purchaseOrders');
  assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.fifoLayers], 'fifoLayers');
  assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.subcontractJobs], 'subcontractJobs');
});


test('batch storage rolls back localStorage when atomic IndexedDB persistence is unavailable', async () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.invoices, JSON.stringify([{ id: 'old-invoice' }])],
    [STORAGE_KEYS.journals, JSON.stringify([{ id: 'old-journal' }])],
    [STORAGE_KEYS.inventory, JSON.stringify([{ id: 'old-item' }])],
    [STORAGE_KEYS.fifoLayers, JSON.stringify([{ id: 'old-layer' }])],
    [STORAGE_KEYS.movements, JSON.stringify([{ id: 'old-movement' }])],
    [STORAGE_KEYS.invoiceSettings, JSON.stringify({ nextInvoiceSeq: 7 })],
  ]);
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousIndexedDb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    },
  });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
  try {
    await assert.rejects(() => saveStoredBatch({
      [STORAGE_KEYS.invoices]: [{ id: 'new-invoice' }],
      [STORAGE_KEYS.journals]: [{ id: 'new-journal' }],
      [STORAGE_KEYS.inventory]: [{ id: 'new-item' }],
      [STORAGE_KEYS.fifoLayers]: [{ id: 'new-layer' }],
      [STORAGE_KEYS.movements]: [{ id: 'new-movement' }],
      [STORAGE_KEYS.invoiceSettings]: { nextInvoiceSeq: 8 },
      [STORAGE_KEYS.cheques]: [{ id: 'new-cheque' }],
    }), /ذخیره‌سازی پایدار مرورگر/);
    assert.deepEqual(JSON.parse(values.get(STORAGE_KEYS.invoices) ?? 'null'), [{ id: 'old-invoice' }]);
    assert.deepEqual(JSON.parse(values.get(STORAGE_KEYS.journals) ?? 'null'), [{ id: 'old-journal' }]);
    assert.deepEqual(JSON.parse(values.get(STORAGE_KEYS.inventory) ?? 'null'), [{ id: 'old-item' }]);
    assert.deepEqual(JSON.parse(values.get(STORAGE_KEYS.fifoLayers) ?? 'null'), [{ id: 'old-layer' }]);
    assert.deepEqual(JSON.parse(values.get(STORAGE_KEYS.movements) ?? 'null'), [{ id: 'old-movement' }]);
    assert.deepEqual(JSON.parse(values.get(STORAGE_KEYS.invoiceSettings) ?? 'null'), { nextInvoiceSeq: 7 });
    assert.equal(values.has(STORAGE_KEYS.cheques), false, 'newly introduced keys must be removed after rollback');
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousIndexedDb) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});


test('batch storage restores earlier localStorage writes when a later key write throws', async () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.invoices, JSON.stringify([{ id: 'before-invoice' }])],
    [STORAGE_KEYS.journals, JSON.stringify([{ id: 'before-journal' }])],
  ]);
  let failJournalWrite = true;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => {
          if (key === STORAGE_KEYS.journals && failJournalWrite) {
            failJournalWrite = false;
            throw new Error('simulated localStorage quota failure');
          }
          values.set(key, value);
        },
        removeItem: (key: string) => values.delete(key),
      },
    },
  });
  try {
    await assert.rejects(() => saveStoredBatch({
      [STORAGE_KEYS.invoices]: [{ id: 'after-invoice' }],
      [STORAGE_KEYS.journals]: [{ id: 'after-journal' }],
      [STORAGE_KEYS.inventory]: [{ id: 'new-inventory' }],
    }), /simulated localStorage quota failure/);
    assert.deepEqual(JSON.parse(values.get(STORAGE_KEYS.invoices) ?? 'null'), [{ id: 'before-invoice' }]);
    assert.deepEqual(JSON.parse(values.get(STORAGE_KEYS.journals) ?? 'null'), [{ id: 'before-journal' }]);
    assert.equal(values.has(STORAGE_KEYS.inventory), false);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


test('direct and batch writers refuse to overwrite keys with unresolved storage conflicts', async () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.journals, '[{"id":"local-copy"}]'],
  ]);
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    },
  });
  setStorageConflictKeys([STORAGE_KEYS.journals]);
  try {
    assert.equal(isStorageKeyWriteBlocked(STORAGE_KEYS.journals), true);
    saveStored(STORAGE_KEYS.journals, [{ id: 'attempted-overwrite' }]);
    assert.equal(values.get(STORAGE_KEYS.journals), '[{"id":"local-copy"}]');
    await assert.rejects(
      () => saveStoredBatch({
        [STORAGE_KEYS.journals]: [{ id: 'batch-overwrite' }],
        [STORAGE_KEYS.invoices]: [{ id: 'new-invoice' }],
      }),
      /اختلاف نسخه‌های ذخیره‌سازی/,
    );
    assert.equal(values.has(STORAGE_KEYS.invoices), false);
  } finally {
    setStorageConflictKeys([]);
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


test('IndexedDB-first batch does not touch the compatibility mirror when the durable transaction cannot open', async () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.journals, '[{"id":"before"}]'],
  ]);
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousIndexedDb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } },
  });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
  try {
    await assert.rejects(
      () => commitDurableStorageBatch({ [STORAGE_KEYS.journals]: [{ id: 'after' }] }),
      /ذخیره‌سازی پایدار مرورگر/,
    );
    assert.equal(values.get(STORAGE_KEYS.journals), '[{"id":"before"}]');
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousIndexedDb) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});

test('IndexedDB-first batch rejects unclassified keys before attempting any write', async () => {
  const values = new Map<string, string>();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousIndexedDb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } },
  });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
  try {
    await assert.rejects(
      () => commitDurableStorageBatch({ 'unclassified-device-setting': { enabled: true } }),
      /هنوز در مسیر ذخیره‌سازی پایدار دسته‌بندی نشده/,
    );
    assert.equal(values.size, 0);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousIndexedDb) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});


test('backup restore rolls back device-local settings when the durable business commit fails', async () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.operators, '[{"id":"old-operator"}]'],
    [STORAGE_KEYS.userPrefs, '{"displayName":"نسخه قبلی"}'],
    [STORAGE_KEYS.role, '"chief_accountant"'],
  ]);
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousIndexedDb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } },
  });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
  try {
    await assert.rejects(
      () => commitBackupRestoreBatch(
        { [STORAGE_KEYS.journals]: [{ id: 'new-journal' }] },
        {
          [STORAGE_KEYS.operators]: [{ id: 'new-operator' }],
          [STORAGE_KEYS.userPrefs]: { displayName: 'نسخه جدید' },
          [STORAGE_KEYS.role]: 'inventory_manager',
          [STORAGE_KEYS.offlineQueue]: [{ id: 'new-queue-item' }],
          [STORAGE_KEYS.snapshots]: [{ id: 'new-snapshot' }],
          ['hesab_cash_shift_z_reports_v1']: [{ id: 'new-shift' }],
        },
      ),
      /ذخیره‌سازی پایدار مرورگر/,
    );
    assert.equal(values.get(STORAGE_KEYS.operators), '[{"id":"old-operator"}]');
    assert.equal(values.get(STORAGE_KEYS.userPrefs), '{"displayName":"نسخه قبلی"}');
    assert.equal(values.get(STORAGE_KEYS.role), '"chief_accountant"');
    assert.equal(values.has(STORAGE_KEYS.offlineQueue), false);
    assert.equal(values.has(STORAGE_KEYS.snapshots), false);
    assert.equal(values.has('hesab_cash_shift_z_reports_v1'), false);
    assert.equal(values.has(STORAGE_KEYS.journals), false);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousIndexedDb) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});


test('backup restore tombstone filter excludes deleted records while preserving unrelated and malformed rows', () => {
  const snapshot = [
    { id: 'deleted-invoice', invoiceNumber: 'INV-DEL' },
    { id: 'active-invoice', invoiceNumber: 'INV-ACTIVE' },
    { invoiceNumber: 'legacy-without-id' },
    null,
  ];
  const filtered = filterRecordsByTombstoneIds(
    STORAGE_KEYS.invoices,
    snapshot,
    new Set(['deleted-invoice']),
  );
  assert.deepEqual(filtered, [
    { id: 'active-invoice', invoiceNumber: 'INV-ACTIVE' },
    { invoiceNumber: 'legacy-without-id' },
    null,
  ]);
});
