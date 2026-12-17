import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSyncBatch,
  compareVersionVectors,
  createSyncAcknowledgement,
  createSyncHello,
  validateSyncBatch,
  validateSyncHello,
  validateSyncAcknowledgement,
} from './syncProtocol';

test('version vector comparison distinguishes ahead and concurrent devices', () => {
  assert.equal(compareVersionVectors({ phone: 2, laptop: 1 }, { phone: 1, laptop: 1 }), 'local_ahead');
  assert.equal(compareVersionVectors({ phone: 1 }, { phone: 2 }), 'remote_ahead');
  assert.equal(compareVersionVectors({ phone: 2 }, { phone: 2 }), 'equal');
  assert.equal(compareVersionVectors({ phone: 2, laptop: 1 }, { phone: 1, laptop: 2 }), 'concurrent');
  assert.throws(() => compareVersionVectors({ phone: -1 }, {}), /بردار نسخه/);
  assert.throws(() => compareVersionVectors({ '': 1 }, {}), /شناسه دستگاه‌ها/);
  assert.throws(() => compareVersionVectors(
    Object.fromEntries(Array.from({ length: 51 }, (_, index) => [`device-${index}`, 1])),
    {},
  ), /تعداد یا شناسه دستگاه‌ها/);
});

test('sync hello advertises protocol capabilities and validates identity', () => {
  const hello = createSyncHello({
    workspaceId: 'workspace-1',
    deviceId: 'phone-1',
    vectorClock: { 'phone-1': 3 },
    sentAt: '2026-12-17T00:00:00.000Z',
  });
  assert.equal(hello.protocolVersion, 5);
  assert.ok(hello.capabilities.includes('tombstone-v1'));
  assert.ok(hello.capabilities.includes('supplier-invoice-v1'));
  assert.ok(hello.capabilities.includes('supplier-payment-v1'));
  assert.ok(hello.capabilities.includes('purchase-order-v1'));
  assert.throws(() => createSyncHello({
    workspaceId: '',
    deviceId: 'phone-1',
    vectorClock: {},
  }), /شناسه فضای کاری/);
});

test('peer hello requires the same workspace, peer identity and all protocol capabilities', () => {
  const hello = createSyncHello({
    workspaceId: 'paired-workspace',
    deviceId: 'peer-device-01',
    vectorClock: { 'peer-device-01': 4 },
    sentAt: '2026-12-17T00:00:00.000Z',
  });
  assert.equal(validateSyncHello(hello, {
    workspaceId: 'paired-workspace',
    deviceId: 'peer-device-01',
  }).deviceId, 'peer-device-01');
  assert.throws(() => validateSyncHello(hello, {
    workspaceId: 'another-workspace',
    deviceId: 'peer-device-01',
  }), /فضای کاری\/نسخه پروتکل/);
  assert.throws(() => validateSyncHello({
    ...hello,
    capabilities: ['outbox-v1'],
  }, {
    workspaceId: 'paired-workspace',
    deviceId: 'peer-device-01',
  }), /قابلیت‌های دستگاه همتا/);
  assert.throws(() => validateSyncHello({
    ...hello,
    vectorClock: { 'peer-device-01': -1 },
  }, {
    workspaceId: 'paired-workspace',
    deviceId: 'peer-device-01',
  }), /بردار نسخه/);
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
  assert.equal(batch.operations[0].originSequence, 1);
  const laterBatch = buildSyncBatch({
    workspaceId: 'workspace-1', sourceDeviceId: 'phone-1', targetDeviceId: 'laptop-1',
    operationOrder: ['earlier-op', 'later-op'],
    outbox: [{
      operationId: 'later-op', entityType: 'invoice', entityId: 'invoice-2', operation: 'update',
      payload: { id: 'invoice-2' }, status: 'pending', createdAt: '2026-12-17T00:00:01.000Z',
      updatedAt: '2026-12-17T00:00:01.000Z', retryCount: 0,
    }],
  });
  assert.equal(laterBatch.operations[0].originSequence, 2);
  assert.equal(laterBatch.operations[0].previousOperationId, 'earlier-op');
  assert.deepEqual(batch.vectorClock, {});
  const withVector = buildSyncBatch({
    workspaceId: 'workspace-1', sourceDeviceId: 'phone-1', targetDeviceId: 'laptop-1',
    vectorClock: { 'phone-1': 3, 'tablet-1': 2 }, outbox: [],
  });
  assert.deepEqual(withVector.vectorClock, { 'phone-1': 3, 'tablet-1': 2 });
  assert.throws(() => validateSyncBatch({ ...batch, vectorClock: { 'phone-1': -1 } }), /بردار نسخه/);
  assert.throws(() => validateSyncBatch({
    ...batch,
    operations: [{ ...batch.operations[0], payload: { blob: 'x'.repeat(2 * 1024 * 1024) } }],
  }), /حجم بسته همگام‌سازی/);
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
  assert.throws(() => validateSyncBatch({
    ...batch,
    operations: [{ ...batch.operations[0], originSequence: 0 }],
  }), /ساختار معتبر/);
  const brokenChain = buildSyncBatch({
    workspaceId: 'workspace-1', sourceDeviceId: 'phone-1', targetDeviceId: 'laptop-1',
    operationOrder: ['chain-1', 'chain-2'],
    outbox: [{
      operationId: 'chain-1', entityType: 'invoice', entityId: 'chain-invoice-1', operation: 'create',
      payload: { id: 'chain-invoice-1' }, status: 'pending', createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z', retryCount: 0,
    }, {
      operationId: 'chain-2', entityType: 'invoice', entityId: 'chain-invoice-2', operation: 'create',
      payload: { id: 'chain-invoice-2' }, status: 'pending', createdAt: '2026-12-17T00:00:01.000Z',
      updatedAt: '2026-12-17T00:00:01.000Z', retryCount: 0,
    }],
  });
  assert.throws(() => validateSyncBatch({
    ...brokenChain,
    operations: [brokenChain.operations[0], { ...brokenChain.operations[1], previousOperationId: 'forged-predecessor' }],
  }), /پیوند عملیات قبلی/);
  assert.throws(() => validateSyncBatch({
    ...batch,
    operations: [{ ...batch.operations[0], originSequence: 2 }],
  }), /ساختار معتبر/);
});

test('sync acknowledgements are scoped to the batch and expected device identities', () => {
  const batch = buildSyncBatch({
    workspaceId: 'workspace-ack',
    sourceDeviceId: 'phone-ack',
    targetDeviceId: 'laptop-ack',
    outbox: [{
      operationId: 'ack-op-1',
      entityType: 'journal',
      entityId: 'journal-1',
      operation: 'create',
      payload: { id: 'journal-1' },
      status: 'pending',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      retryCount: 0,
    }],
  });
  const ack = createSyncAcknowledgement(batch, 'laptop-ack');
  assert.equal(ack.operationIds[0], 'ack-op-1');
  assert.equal(validateSyncAcknowledgement(ack, {
    workspaceId: 'workspace-ack',
    sourceDeviceId: 'phone-ack',
    targetDeviceId: 'laptop-ack',
  }).targetDeviceId, 'laptop-ack');
  assert.throws(() => createSyncAcknowledgement(batch, 'other-device'), /مقصد بسته/);
  assert.throws(() => validateSyncAcknowledgement(ack, {
    workspaceId: 'other-workspace',
    sourceDeviceId: 'phone-ack',
    targetDeviceId: 'laptop-ack',
  }), /بسته تأیید دریافت/);
  assert.throws(() => createSyncAcknowledgement(batch, 'laptop-ack', ['not-in-batch']), /خارج از بسته/);
});


test('settings packets do not advance the accounting-operation causal frontier', () => {
  const batch = buildSyncBatch({
    workspaceId: 'workspace-settings-frontier', sourceDeviceId: 'source-settings-frontier',
    targetDeviceId: 'target-settings-frontier', operationOrder: ['invoice-frontier-op'],
    outbox: [{
      operationId: 'settings-frontier-op', entityType: 'settings', entityId: 'workspace.settings',
      operation: 'update', payload: { unsupported: true }, status: 'pending',
      createdAt: '2026-12-17T00:00:00.000Z', updatedAt: '2026-12-17T00:00:00.000Z', retryCount: 0,
    }, {
      operationId: 'invoice-frontier-op', entityType: 'invoice', entityId: 'frontier-invoice',
      operation: 'create', payload: { id: 'frontier-invoice' }, status: 'pending',
      createdAt: '2026-12-17T00:00:01.000Z', updatedAt: '2026-12-17T00:00:01.000Z', retryCount: 0,
    }],
  });
  assert.equal(batch.operations[0].originSequence, undefined);
  assert.equal(batch.operations[1].originSequence, 1);
});


test('sync acknowledgement rejects malformed, duplicated, stale and oversized receipts', () => {
  const batch = buildSyncBatch({
    workspaceId: 'workspace-ack-validation',
    sourceDeviceId: 'phone-ack-validation',
    targetDeviceId: 'laptop-ack-validation',
    outbox: [{
      operationId: 'ack-validation-op',
      entityType: 'invoice',
      entityId: 'ack-validation-invoice',
      operation: 'create',
      payload: { id: 'ack-validation-invoice' },
      status: 'pending',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      retryCount: 0,
    }],
  });
  const ack = createSyncAcknowledgement(batch, 'laptop-ack-validation');
  const expected = {
    workspaceId: 'workspace-ack-validation',
    sourceDeviceId: 'phone-ack-validation',
    targetDeviceId: 'laptop-ack-validation',
  };

  assert.equal(validateSyncAcknowledgement(ack, expected).operationIds[0], 'ack-validation-op');
  assert.throws(() => validateSyncAcknowledgement(null, expected), /بسته تأیید دریافت/);
  assert.throws(() => validateSyncAcknowledgement({ ...ack, protocolVersion: 4 }, expected), /بسته تأیید دریافت/);
  assert.throws(() => validateSyncAcknowledgement({ ...ack, acknowledgedAt: 'not-a-date' }, expected), /بسته تأیید دریافت/);
  assert.throws(() => validateSyncAcknowledgement({ ...ack, operationIds: [''] }, expected), /شناسه‌های عملیات در ACK/);
  assert.throws(() => validateSyncAcknowledgement({
    ...ack, operationIds: ['same-operation', 'same-operation'],
  }, expected), /شناسه‌های عملیات در ACK/);
  assert.throws(() => validateSyncAcknowledgement({
    ...ack, operationIds: Array.from({ length: 201 }, (_, index) => 'operation-' + index),
  }, expected), /بسته تأیید دریافت/);
  assert.throws(() => validateSyncAcknowledgement(ack, {
    ...expected, targetDeviceId: 'different-device',
  }), /بسته تأیید دریافت/);
});
