import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullBackupSnapshot, STORAGE_KEYS } from './storage';

test('version 3 backup includes enterprise collections and excludes device PIN credentials', () => {
  const values = new Map<string, string>([
    [STORAGE_KEYS.userPrefs, JSON.stringify({ sessionPin: 'pbkdf2-sha256$120000$salt$digest' })],
    [STORAGE_KEYS.operators, JSON.stringify([{ id: 'op-1', fullName: 'اپراتور آزمون' }])],
    [STORAGE_KEYS.bankLoans, JSON.stringify([{ id: 'loan-1' }])],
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
    assert.equal(snapshot.version, 3);
    assert.equal(snapshot.userPrefs.sessionPin, '');
    assert.equal(snapshot.operators[0]?.id, 'op-1');
    assert.equal(snapshot.bankLoans[0]?.id, 'loan-1');
    assert.equal(snapshot.dyeLots[0]?.id, 'dye-1');
    assert.equal(snapshot.offlineQueue[0]?.id, 'queue-1');
    assert.deepEqual(snapshot.lockedFiscalYears, ['1404']);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
