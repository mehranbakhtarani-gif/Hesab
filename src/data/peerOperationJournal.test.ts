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


test('P2P conflict resolution is a durable two-phase transition', async () => {
  const { beginPeerConflictResolution, completePeerConflictResolution } = await import('./peerOperationJournal');
  const conflict = {
    id: 'conflict-1',
    operationId: 'operation-1',
    originDeviceId: 'phone-b',
    recordKey: 'invoices',
    detectedAt: '2026-12-23T00:00:00.000Z',
    localPayload: [{ id: 'invoice-1', total: 100 }],
    remotePayload: [{ id: 'invoice-1', total: 120 }],
    status: 'open' as const,
  };

  const resolving = beginPeerConflictResolution(conflict, 'remote', '2026-12-23T00:01:00.000Z');
  assert.equal(resolving.status, 'resolving');
  assert.deepEqual(resolving.resolution?.chosenPayload, conflict.remotePayload);
  assert.equal(resolving.resolution?.completedAt, undefined);

  const resolved = completePeerConflictResolution(resolving, '2026-12-23T00:02:00.000Z');
  assert.equal(resolved.status, 'resolved');
  assert.equal(resolved.resolution?.completedAt, '2026-12-23T00:02:00.000Z');
  assert.deepEqual(resolved.resolution?.chosenPayload, conflict.remotePayload);
});

test('P2P conflict cannot be marked resolved before a resolution intent exists', async () => {
  const { completePeerConflictResolution } = await import('./peerOperationJournal');
  const conflict = {
    id: 'conflict-2',
    operationId: null,
    originDeviceId: 'phone-b',
    recordKey: 'journals',
    detectedAt: '2026-12-23T00:00:00.000Z',
    localPayload: [],
    remotePayload: [],
    status: 'open' as const,
  };
  assert.throws(() => completePeerConflictResolution(conflict), /پیش از ثبت قصد حل/);
});

test('P2P conflict resolution is idempotent for the same choice and rejects a different choice', async () => {
  const { beginPeerConflictResolution, completePeerConflictResolution } = await import('./peerOperationJournal');
  const conflict = {
    id: 'conflict-3',
    operationId: 'operation-3',
    originDeviceId: 'phone-b',
    recordKey: 'cheques',
    detectedAt: '2026-12-23T00:00:00.000Z',
    localPayload: ['local'],
    remotePayload: ['remote'],
    status: 'open' as const,
  };
  const resolving = beginPeerConflictResolution(conflict, 'local', '2026-12-23T00:01:00.000Z');
  assert.equal(beginPeerConflictResolution(resolving, 'local'), resolving);
  assert.throws(() => beginPeerConflictResolution(resolving, 'remote'), /انتخاب متفاوت/);
  const resolved = completePeerConflictResolution(resolving, '2026-12-23T00:02:00.000Z');
  assert.equal(completePeerConflictResolution(resolved), resolved);
  assert.throws(() => beginPeerConflictResolution(resolved, 'remote'), /قبلاً با نسخهٔ دیگری/);
});


test('P2P conflict identity is stable across retries of the same durable operation', async () => {
  const { createDurablePeerConflictId } = await import('./peerOperationJournal');
  const first = createDurablePeerConflictId({
    operationId: 'operation-123', originDeviceId: 'phone-b', recordKey: 'invoices', detectedAt: '2026-12-23T00:00:00.000Z',
  });
  const retry = createDurablePeerConflictId({
    operationId: 'operation-123', originDeviceId: 'phone-b', recordKey: 'invoices', detectedAt: '2026-12-23T00:00:04.000Z',
  });
  assert.equal(first, retry);
  assert.equal(first, 'p2p-operation-operation-123');
  assert.notEqual(createDurablePeerConflictId({
    operationId: 'operation-456', originDeviceId: 'phone-b', recordKey: 'invoices', detectedAt: '2026-12-23T00:00:00.000Z',
  }), first);
});


test('P2P conflict resolution retries reuse a deterministic outbox operation ID', async () => {
  const { createPeerConflictResolutionOperationId } = await import('./peerOperationJournal');
  const first = createPeerConflictResolutionOperationId('p2p-operation-operation-123');
  const retry = createPeerConflictResolutionOperationId('p2p-operation-operation-123');
  assert.equal(first, retry);
  assert.equal(first, 'p2p-conflict-resolution-p2p-operation-operation-123');
  assert.throws(() => createPeerConflictResolutionOperationId('  '), /شناسهٔ تعارض/);
});
