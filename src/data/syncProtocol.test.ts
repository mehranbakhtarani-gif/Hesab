import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSyncBatch,
  compareVersionVectors,
  createSyncHello,
  validateSyncBatch,
} from './syncProtocol';

test('version vector comparison distinguishes ahead and concurrent devices', () => {
  assert.equal(compareVersionVectors({ phone: 2, laptop: 1 }, { phone: 1, laptop: 1 }), 'local_ahead');
  assert.equal(compareVersionVectors({ phone: 1 }, { phone: 2 }), 'remote_ahead');
  assert.equal(compareVersionVectors({ phone: 2 }, { phone: 2 }), 'equal');
  assert.equal(compareVersionVectors({ phone: 2, laptop: 1 }, { phone: 1, laptop: 2 }), 'concurrent');
  assert.throws(() => compareVersionVectors({ phone: -1 }, {}), /بردار نسخه/);
});

test('sync hello advertises protocol capabilities and validates identity', () => {
  const hello = createSyncHello({
    workspaceId: 'workspace-1',
    deviceId: 'phone-1',
    vectorClock: { 'phone-1': 3 },
    sentAt: '2026-12-17T00:00:00.000Z',
  });
  assert.equal(hello.protocolVersion, 1);
  assert.ok(hello.capabilities.includes('tombstone-v1'));
  assert.throws(() => createSyncHello({
    workspaceId: '',
    deviceId: 'phone-1',
    vectorClock: {},
  }), /شناسه فضای کاری/);
});

test('sync batches validate workspace, target, operation ids and origin identity', () => {
  const batch = buildSyncBatch({
    workspaceId: 'workspace-1',
    sourceDeviceId: 'phone-1',
    targetDeviceId: 'laptop-1',
    createdAt: '2026-12-17T00:00:00.000Z',
    outbox: [{
      operationId: 'op-1',
      entityType: 'invoice',
      entityId: 'invoice-1',
      operation: 'create',
      payload: { id: 'invoice-1', amount: 10 },
      status: 'pending',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      retryCount: 0,
    }],
  });
  assert.equal(validateSyncBatch(batch, {
    workspaceId: 'workspace-1',
    targetDeviceId: 'laptop-1',
  }).operations.length, 1);
  assert.throws(() => validateSyncBatch(batch, { workspaceId: 'other-workspace' }), /فضای کاری دیگری/);
  assert.throws(() => validateSyncBatch(batch, { targetDeviceId: 'tablet-1' }), /دستگاه دیگری/);
  assert.throws(() => validateSyncBatch({
    ...batch,
    operations: [...batch.operations, batch.operations[0]],
  }), /تکراری است/);
  assert.throws(() => validateSyncBatch({
    ...batch,
    operations: [{ ...batch.operations[0], originDeviceId: 'forged-device' }],
  }), /مبدأ عملیات/);
});
