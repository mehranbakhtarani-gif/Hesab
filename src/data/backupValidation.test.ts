import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBackupRootSafely } from './backupValidation';

test('Backup parser removes prototype-sensitive keys recursively', () => {
  const parsed = parseBackupRootSafely(
    '{"version":3,"safe":{"value":1},"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"prototype":2}}'
  );
  assert.deepEqual(parsed, { version: 3, safe: { value: 1 }, nested: {} });
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
});

test('Backup parser rejects invalid JSON and non-object roots', () => {
  assert.throws(() => parseBackupRootSafely('{broken'));
  assert.throws(() => parseBackupRootSafely('[]'));
  assert.throws(() => parseBackupRootSafely('null'));
});
