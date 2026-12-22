import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePeerOperationTargets, peerOperationRetryDelayMs, shouldRetryPeerOperation } from './peerOperationJournal';

test('allows one or two remote peers for a three-device workspace', () => {
  assert.deepEqual(normalizePeerOperationTargets(['phone-b'], 'phone-a'), ['phone-b']);
  assert.deepEqual(normalizePeerOperationTargets(['phone-b', 'phone-c'], 'phone-a'), ['phone-b', 'phone-c']);
});

test('rejects more than two remote peers because the origin is also enrolled', () => {
  assert.throws(
    () => normalizePeerOperationTargets(['phone-b', 'phone-c', 'laptop-d'], 'phone-a'),
    /حداکثر سه دستگاه/,
  );
});

test('rejects duplicate, blank and self-targeted peer IDs', () => {
  assert.throws(() => normalizePeerOperationTargets(['phone-b', 'phone-b'], 'phone-a'), /تکراری/);
  assert.throws(() => normalizePeerOperationTargets([' '], 'phone-a'), /معتبر/);
  assert.throws(() => normalizePeerOperationTargets(['phone-a'], 'phone-a'), /مبدأ/);
});

test('rejects empty or non-array target lists', () => {
  assert.throws(() => normalizePeerOperationTargets([], 'phone-a'), /معتبر/);
  assert.throws(() => normalizePeerOperationTargets(null as unknown as string[], 'phone-a'), /معتبر/);
});


test('accepts an immutable retry with reordered object keys and equivalent targets', async () => {
  const { isSamePeerOperationIdentity } = await import('./peerOperationJournal');
  assert.equal(isSamePeerOperationIdentity(
    { originDeviceId: 'phone-a', packet: { type: 'STATE_DELTA', payload: { a: 1, b: 2 } }, targetDeviceIds: ['phone-b', 'phone-c'] },
    { originDeviceId: 'phone-a', packet: { payload: { b: 2, a: 1 }, type: 'STATE_DELTA' }, targetDeviceIds: ['phone-c', 'phone-b'] },
  ), true);
});

test('rejects reusing an operation ID for a different payload or origin', async () => {
  const { isSamePeerOperationIdentity } = await import('./peerOperationJournal');
  const existing = { originDeviceId: 'phone-a', packet: { type: 'STATE_DELTA', payload: [1] }, targetDeviceIds: ['phone-b'] };
  assert.equal(isSamePeerOperationIdentity(existing, { ...existing, packet: { type: 'STATE_DELTA', payload: [2] } }), false);
  assert.equal(isSamePeerOperationIdentity(existing, { ...existing, originDeviceId: 'phone-c' }), false);
});


test('P2P delivery retry uses capped exponential backoff per peer', () => {
  assert.equal(peerOperationRetryDelayMs(1), 4000);
  assert.equal(peerOperationRetryDelayMs(2), 8000);
  assert.equal(peerOperationRetryDelayMs(3), 16000);
  assert.equal(peerOperationRetryDelayMs(99), 60000);
  const operation = { attemptsByDevice: { 'phone-b': 2 }, lastAttemptAtByDevice: { 'phone-b': '2026-12-22T00:00:00.000Z' } };
  const last = Date.parse('2026-12-22T00:00:00.000Z');
  assert.equal(shouldRetryPeerOperation(operation, 'phone-b', last + 7999), false);
  assert.equal(shouldRetryPeerOperation(operation, 'phone-b', last + 8000), true);
  assert.equal(shouldRetryPeerOperation(operation, 'phone-c', last), true);
});
