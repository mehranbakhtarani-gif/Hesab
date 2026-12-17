import test from 'node:test';
import assert from 'node:assert/strict';
import { formatStorageBytes, storageUsagePercent } from './useStorageHealth';

test('storage health formatting is bounded and readable', () => {
  assert.equal(formatStorageBytes(0), '0 B');
  assert.equal(formatStorageBytes(1024), '1.0 KB');
  assert.equal(formatStorageBytes(1024 * 1024), '1.0 MB');
  assert.equal(formatStorageBytes(null), '—');
});

test('storage usage percentage handles unavailable and out-of-range values', () => {
  assert.equal(storageUsagePercent(50, 100), 50);
  assert.equal(storageUsagePercent(150, 100), 100);
  assert.equal(storageUsagePercent(-5, 100), 0);
  assert.equal(storageUsagePercent(5, 0), null);
  assert.equal(storageUsagePercent(null, 100), null);
});
