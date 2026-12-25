import test from 'node:test';
import assert from 'node:assert/strict';
import { isSameLocalRecordValue, isSameOutboxRevision, isSamePeerPublicationIntent, normalizeLocalSyncDeviceId, planDeferredSyncOutbox, shouldQueueLocalSync } from './localDatabase';

test('an unchanged outbox revision can be acknowledged', () => {
  assert.equal(isSameOutboxRevision(12, 12), true);
});

test('a newer local edit is not acknowledged by an older in-flight request', () => {
  assert.equal(isSameOutboxRevision(12, 13), false);
});

test('an older stored revision is not mistaken for the sent revision', () => {
  assert.equal(isSameOutboxRevision(13, 12), false);
});


test('local persistence does not require a shared device before sync bootstrap', () => {
  assert.equal(shouldQueueLocalSync(true, false), false);
  assert.equal(shouldQueueLocalSync(false, false), false);
});

test('shared device identity is required once sync is bootstrapped and enqueue is requested', () => {
  assert.equal(shouldQueueLocalSync(true, true), true);
  assert.equal(shouldQueueLocalSync(false, true), false);
});


test('identical canonical JSON data does not require a new local revision', () => {
  const existing = { data: { debit: 10, credit: 10 }, deleted: false };
  assert.equal(isSameLocalRecordValue(existing, { debit: 10, credit: 10 }), true);
});

test('canonical value comparison ignores object key order but detects business changes', () => {
  const existing = { data: { debit: 10, credit: 10 }, deleted: false };
  assert.equal(isSameLocalRecordValue(existing, { credit: 10, debit: 10 }), true);
  assert.equal(isSameLocalRecordValue(existing, { debit: 11, credit: 10 }), false);
});

test('canonical value comparison treats tombstone changes as mutations', () => {
  const existing = { data: { id: 'journal-1' }, deleted: false };
  assert.equal(isSameLocalRecordValue(existing, { id: 'journal-1' }, true), false);
  assert.equal(isSameLocalRecordValue({ ...existing, deleted: true }, { id: 'journal-1' }, true), true);
});


test('a publication intent retry with the same stable ID and canonical packet is idempotent', () => {
  const existing = { id: 'peer-op-1', packet: { type: 'STATE_DELTA', payload: { journals: [1], invoices: [2] } } };
  const retry = { id: 'peer-op-1', packet: { payload: { invoices: [2], journals: [1] }, type: 'STATE_DELTA' } };
  assert.equal(isSamePeerPublicationIntent(existing, retry), true);
});

test('a publication intent ID cannot be reused for a different packet', () => {
  const existing = { id: 'peer-op-1', packet: { type: 'STATE_DELTA', payload: [1] } };
  const changedPayload = { id: 'peer-op-1', packet: { type: 'STATE_DELTA', payload: [2] } };
  const changedId = { id: 'peer-op-2', packet: existing.packet };
  assert.equal(isSamePeerPublicationIntent(existing, changedPayload), false);
  assert.equal(isSamePeerPublicationIntent(existing, changedId), false);
});


test('durable sync identity accepts only one of the configured device IDs', () => {
  assert.equal(normalizeLocalSyncDeviceId('mehran_mobile'), 'mehran_mobile');
  assert.equal(normalizeLocalSyncDeviceId('ehsan_mobile'), 'ehsan_mobile');
  assert.equal(normalizeLocalSyncDeviceId('shop_laptop'), 'shop_laptop');
  assert.equal(normalizeLocalSyncDeviceId('unknown-device'), null);
  assert.equal(normalizeLocalSyncDeviceId(null), null);
  assert.equal(normalizeLocalSyncDeviceId(undefined), null);
});


test('deferred local edits are rebuilt into the outbox with the restored device identity', () => {
  const record = {
    key: 'journals' as const,
    data: [{ id: 'offline-journal' }],
    updatedAt: '2026-12-24T10:00:00.000Z',
    revision: 17,
    remoteVersion: 4,
    deleted: false,
  };
  const plan = planDeferredSyncOutbox(
    [{ record, hasOpenConflict: false }],
    'mehran_mobile',
    () => 'outbox-rebuilt-1',
    '2026-12-24T11:00:00.000Z',
  );
  assert.deepEqual(plan.remainingDeferredKeys, []);
  assert.equal(plan.plans.length, 1);
  assert.deepEqual(plan.plans[0], {
    replacePending: false,
    row: {
      id: 'outbox-rebuilt-1',
      deviceId: 'mehran_mobile',
      localRevision: 17,
      recordKey: 'journals',
      expectedVersion: 4,
      data: [{ id: 'offline-journal' }],
      deleted: false,
      status: 'pending',
      createdAt: '2026-12-24T11:00:00.000Z',
    },
  });
});

test('deferred records with open conflicts remain deferred and are not published', () => {
  const record = {
    key: 'journals' as const,
    data: [{ id: 'conflicted-journal' }],
    updatedAt: '2026-12-24T10:00:00.000Z',
    revision: 18,
    remoteVersion: 5,
    deleted: false,
  };
  const plan = planDeferredSyncOutbox(
    [{ record, hasOpenConflict: true }],
    'mehran_mobile',
    () => 'must-not-be-used',
  );
  assert.deepEqual(plan.plans, []);
  assert.deepEqual(plan.remainingDeferredKeys, ['journals']);
});

test('deferred outbox reconstruction updates an existing pending row without resetting its version', () => {
  const record = {
    key: 'invoices' as const,
    data: [{ id: 'invoice-1', total: 250 }],
    updatedAt: '2026-12-24T10:00:00.000Z',
    revision: 22,
    remoteVersion: 7,
    deleted: true,
  };
  const pending = {
    id: 'outbox-original',
    deviceId: 'ehsan_mobile' as const,
    localRevision: 20,
    recordKey: 'invoices' as const,
    expectedVersion: 6,
    data: [{ id: 'invoice-1', total: 200 }],
    deleted: false,
    status: 'pending' as const,
    createdAt: '2026-12-24T09:00:00.000Z',
  };
  const plan = planDeferredSyncOutbox(
    [{ record, pending, hasOpenConflict: false }],
    'shop_laptop',
    () => 'must-not-be-used',
    '2026-12-24T11:00:00.000Z',
  );
  assert.equal(plan.plans.length, 1);
  assert.equal(plan.plans[0].replacePending, true);
  assert.equal(plan.plans[0].row.id, 'outbox-original');
  assert.equal(plan.plans[0].row.deviceId, 'shop_laptop');
  assert.equal(plan.plans[0].row.localRevision, 22);
  assert.equal(plan.plans[0].row.expectedVersion, 6);
  assert.equal(plan.plans[0].row.deleted, true);
  assert.equal(plan.plans[0].row.createdAt, '2026-12-24T09:00:00.000Z');
});
