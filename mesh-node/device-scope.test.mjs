import test from 'node:test';
import assert from 'node:assert/strict';
import { isScopedToDevice, isValidDeviceId } from './device-scope.mjs';

test('accepts only the mailbox owned by this node', () => {
  assert.equal(isScopedToDevice('device-A','device-A'), true);
  assert.equal(isScopedToDevice('device-B','device-A'), false);
});

test('rejects malformed or missing device identifiers', () => {
  assert.equal(isValidDeviceId('device-A'), true);
  assert.equal(isValidDeviceId('../device-A'), false);
  assert.equal(isScopedToDevice('', 'device-A'), false);
  assert.equal(isScopedToDevice('device-A', ''), false);
});