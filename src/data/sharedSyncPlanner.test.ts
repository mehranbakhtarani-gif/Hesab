import test from 'node:test';
import assert from 'node:assert/strict';
import { planSnapshotReconciliation, selectConflictLocalValue } from './sharedSyncPlanner';
import type { LocalRecordRow } from './localDatabase';
import type { SharedRecord } from './sharedSync';

const remote = (record_key: SharedRecord['record_key'], record_data: unknown, deleted_at: string | null = null): SharedRecord => ({
  record_key, record_data, version: 3, updated_by_device: 'mehran_mobile',
  updated_at: '2026-12-18T10:00:00.000Z', deleted_at,
});
const local = (key: LocalRecordRow['key'], data: unknown, deleted = false): LocalRecordRow => ({
  key, data, revision: 1, updatedAt: '2026-12-18T09:00:00.000Z', deleted,
});

test('remote-only rows are safe to apply locally', () => {
  const result = planSnapshotReconciliation([], [remote('journals', [{ id: 'remote' }])]);
  assert.equal(result[0].kind, 'apply_remote');
});

test('matching rows are recognized independent of object key order', () => {
  const result = planSnapshotReconciliation(
    [local('journals', { b: 2, a: 1 })],
    [remote('journals', { a: 1, b: 2 })],
  );
  assert.equal(result[0].kind, 'already_in_sync');
});

test('different local and remote values are preserved as a conflict, never overwritten', () => {
  const localValue = local('journals', [{ id: 'local' }]);
  const remoteValue = remote('journals', [{ id: 'remote' }]);
  const result = planSnapshotReconciliation([localValue], [remoteValue]);
  assert.deepEqual(result[0], { kind: 'preserve_local_conflict', local: localValue, remote: remoteValue });
});

test('remote tombstones are not treated as an empty live value', () => {
  const result = planSnapshotReconciliation(
    [local('invoices', [{ id: 'still-local' }])],
    [remote('invoices', null, '2026-12-18T10:00:00.000Z')],
  );
  assert.equal(result[0].kind, 'preserve_local_conflict');
});

test('a remote tombstone remains explicit even when local data is null', () => {
  const result = planSnapshotReconciliation(
    [local('invoices', null)],
    [remote('invoices', null, '2026-12-18T10:00:00.000Z')],
  );
  assert.equal(result[0].kind, 'preserve_local_conflict');
});

test('matching local and remote tombstones are already in sync', () => {
  const result = planSnapshotReconciliation(
    [local('invoices', null, true)],
    [remote('invoices', null, '2026-12-18T10:00:00.000Z')],
  );
  assert.equal(result[0].kind, 'already_in_sync');
});

test('a local-only row omitted from a remote snapshot is preserved, not deleted', () => {
  const localValue = local('journals', [{ id: 'offline-only' }]);
  const result = planSnapshotReconciliation([localValue], []);
  assert.deepEqual(result, []);
  assert.deepEqual(localValue.data, [{ id: 'offline-only' }]);
});

test('a local tombstone and a remote live value require an explicit conflict decision', () => {
  const localValue = local('invoices', null, true);
  const remoteValue = remote('invoices', [{ id: 'remote-live' }]);
  const result = planSnapshotReconciliation([localValue], [remoteValue]);
  assert.deepEqual(result[0], {
    kind: 'preserve_local_conflict',
    local: localValue,
    remote: remoteValue,
  });
});



test('conflict capture prefers the latest durable local value over a stale queued payload', () => {
  const captured = selectConflictLocalValue(
    { data: [{ id: 'sent-before-edit' }], deleted: false },
    { data: [{ id: 'latest-local-edit' }], deleted: false },
  );
  assert.deepEqual(captured, { data: [{ id: 'latest-local-edit' }], deleted: false });
});

test('conflict capture preserves a latest local deletion over a stale queued update', () => {
  const captured = selectConflictLocalValue(
    { data: [{ id: 'queued-update' }], deleted: false },
    { data: null, deleted: true },
  );
  assert.deepEqual(captured, { data: null, deleted: true });
});

test('conflict capture falls back to the queued value if the local row is unavailable', () => {
  const captured = selectConflictLocalValue({ data: [{ id: 'queued' }], deleted: false });
  assert.deepEqual(captured, { data: [{ id: 'queued' }], deleted: false });
});
