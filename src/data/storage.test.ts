import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullBackupSnapshot, isStorageKeyWriteBlocked, readLocalStorageSafely, saveStored, saveStoredBatch, commitDurableStorageBatch, commitBackupRestoreBatch, setStorageConflictKeys, SHARED_STORAGE_KEY_MAP, STORAGE_KEYS, resetAllDemoData } from './storage';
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

test('purchase orders are stored under the local-first shared record allowlist', () => {
  assert.equal(STORAGE_KEYS.purchaseOrders, 'billion_hesab_purchase_orders_v1');
  assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.purchaseOrders], 'purchaseOrders');
  assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.fifoLayers], 'fifoLayers');
  assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.subcontractJobs], 'subcontractJobs');
  assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.pinnedInvoices], undefined);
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


test('saveStored refuses a shared write before touching localStorage when IndexedDB is unavailable', async () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.journals, '[{"id":"before"}]'],
  ]);
  let mirrorWrites = 0;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousIndexedDb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { mirrorWrites += 1; values.set(key, value); },
      removeItem: (key: string) => values.delete(key),
    } },
  });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
  try {
    await assert.rejects(
      () => saveStored(STORAGE_KEYS.journals, [{ id: 'after' }]),
      /ذخیره‌سازی پایدار مرورگر/,
    );
    assert.equal(mirrorWrites, 0, 'the compatibility mirror must not be written before the durable commit');
    assert.equal(values.get(STORAGE_KEYS.journals), '[{"id":"before"}]');
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousIndexedDb) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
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
    [STORAGE_KEYS.pinnedInvoices, '["old-pin"]'],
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
          [STORAGE_KEYS.snapshots]: [],
          [STORAGE_KEYS.aiModels]: [{ id: 'default-model' }],
          [STORAGE_KEYS.themeMode]: 'light',
          [STORAGE_KEYS.theme]: false,
          [STORAGE_KEYS.userPrefs]: { displayName: 'نسخه جدید' },
          [STORAGE_KEYS.role]: 'inventory_manager',
          [STORAGE_KEYS.offlineQueue]: [{ id: 'new-queue-item' }],
          [STORAGE_KEYS.pinnedInvoices]: ['new-pin'],
        },
      ),
      /ذخیره‌سازی پایدار مرورگر/,
    );
    assert.equal(values.get(STORAGE_KEYS.operators), '[{"id":"old-operator"}]');
    assert.equal(values.get(STORAGE_KEYS.userPrefs), '{"displayName":"نسخه قبلی"}');
    assert.equal(values.get(STORAGE_KEYS.role), '"chief_accountant"');
    assert.equal(values.get(STORAGE_KEYS.pinnedInvoices), '["old-pin"]');
    assert.equal(values.has(STORAGE_KEYS.offlineQueue), false);
    assert.equal(values.has(STORAGE_KEYS.journals), false);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousIndexedDb) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});

test('device-local RBAC session changes remain unapplied when the durable settings journal cannot commit', async () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.role, '"chief_accountant"'],
    [STORAGE_KEYS.userPrefs, '{"displayName":"نسخه قبلی"}'],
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
      () => commitBackupRestoreBatch({}, {
        [STORAGE_KEYS.role]: 'inventory_manager',
        [STORAGE_KEYS.userPrefs]: { displayName: 'اپراتور جدید' },
      }),
      /ذخیره‌سازی پایدار مرورگر/,
    );
    assert.equal(values.get(STORAGE_KEYS.role), '"chief_accountant"');
    assert.equal(values.get(STORAGE_KEYS.userPrefs), '{"displayName":"نسخه قبلی"}');
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousIndexedDb) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});
test('demo reset cleanup preserves explicitly committed device-local settings', () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.role, '"inventory_manager"'],
    [STORAGE_KEYS.userPrefs, '{"displayName":"اپراتور"}'],
    [STORAGE_KEYS.themeMode, '"dark"'],
    [STORAGE_KEYS.theme, 'true'],
    [STORAGE_KEYS.journals, '[]'],
  ]);
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } },
  });
  try {
    resetAllDemoData([STORAGE_KEYS.role, STORAGE_KEYS.userPrefs, STORAGE_KEYS.themeMode, STORAGE_KEYS.theme]);
    assert.equal(values.get(STORAGE_KEYS.role), '"inventory_manager"');
    assert.equal(values.get(STORAGE_KEYS.userPrefs), '{"displayName":"اپراتور"}');
    assert.equal(values.get(STORAGE_KEYS.themeMode), '"dark"');
    assert.equal(values.get(STORAGE_KEYS.theme), 'true');
    assert.equal(values.has(STORAGE_KEYS.journals), false);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


test('pinned invoices persist as a device-local preference without IndexedDB or P2P publication', async () => {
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
    await saveStored(STORAGE_KEYS.pinnedInvoices, ['invoice-local-1']);
    assert.equal(values.get(STORAGE_KEYS.pinnedInvoices), '["invoice-local-1"]');
    assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.pinnedInvoices], undefined);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousIndexedDb) Object.defineProperty(globalThis, 'indexedDB', previousIndexedDb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});


test('safe localStorage reads distinguish inaccessible storage from a missing key', () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => { throw new Error('SecurityError'); } } },
  });
  try {
    assert.equal(readLocalStorageSafely(STORAGE_KEYS.journals), undefined);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


test('shared local-first contract contains exactly 30 unique business keys and excludes device-only preferences', () => {
  const entries = Object.entries(SHARED_STORAGE_KEY_MAP);
  const legacyKeys = entries.map(([legacyKey]) => legacyKey);
  const canonicalKeys = entries.map(([, recordKey]) => recordKey);

  assert.equal(entries.length, 30, 'the shared-record recovery contract must cover all 30 business keys');
  assert.equal(new Set(legacyKeys).size, 30, 'legacy storage keys must be unique');
  assert.equal(new Set(canonicalKeys).size, 30, 'canonical IndexedDB keys must be unique');
  assert.ok(entries.some(([, recordKey]) => recordKey === 'company'));
  assert.ok(entries.some(([, recordKey]) => recordKey === 'invoiceSettings'));
  assert.equal(SHARED_STORAGE_KEY_MAP[STORAGE_KEYS.pinnedInvoices], undefined);
  assert.ok(legacyKeys.every((key) => Object.values(STORAGE_KEYS).includes(key as (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS])));
});

test('clean-slate backup omits seeded business and enterprise records but retains the chart of accounts', () => {
  const values = new Map<string, string>();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: (key: string) => values.get(key) ?? null } },
  });
  try {
    const snapshot = createFullBackupSnapshot({ cleanSlate: true });
    assert.deepEqual(snapshot.journals, []);
    assert.deepEqual(snapshot.invoices, []);
    assert.deepEqual(snapshot.cheques, []);
    assert.deepEqual(snapshot.assets, []);
    assert.deepEqual(snapshot.inventory, []);
    assert.deepEqual(snapshot.movements, []);
    assert.deepEqual(snapshot.employees, []);
    assert.deepEqual(snapshot.importDossiers, []);
    assert.deepEqual(snapshot.accounts, INITIAL_ACCOUNTS);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
