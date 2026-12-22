import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeMeshRecordLifecycleEvents, resolveMeshRecordLifecycle, resolveMeshRecordLifecycleEvents, validateMeshRecordLifecycleEvents, type MeshRecordLifecycleEvent } from './meshRecordLifecycle';

test('a restore supersedes the exact delete it observed, independent of delivery order', () => {
  const deletion = { id: 'manager-a:delete-1', kind: 'delete' as const, supersedes: [] };
  const restoration = { id: 'manager-a:restore-2', kind: 'restore' as const, supersedes: [deletion.id] };

  assert.deepEqual(resolveMeshRecordLifecycle([deletion, restoration]), {
    state: 'present', maximalOperationIds: [restoration.id],
  });
  assert.deepEqual(resolveMeshRecordLifecycle([restoration, deletion]), {
    state: 'present', maximalOperationIds: [restoration.id],
  });
});

test('a later delete that observes a restore wins over that restore', () => {
  const deletion = { id: 'a:delete', kind: 'delete' as const, supersedes: [] };
  const restoration = { id: 'a:restore', kind: 'restore' as const, supersedes: [deletion.id] };
  const laterDeletion = { id: 'b:delete-later', kind: 'delete' as const, supersedes: [restoration.id] };

  assert.deepEqual(resolveMeshRecordLifecycle([deletion, restoration, laterDeletion]), {
    state: 'deleted', maximalOperationIds: [laterDeletion.id],
  });
});

test('concurrent delete and restore resolve conservatively to deleted', () => {
  assert.deepEqual(resolveMeshRecordLifecycle([
    { id: 'a:delete', kind: 'delete', supersedes: [] },
    { id: 'b:restore', kind: 'restore', supersedes: [] },
  ]), { state: 'deleted', maximalOperationIds: ['a:delete', 'b:restore'] });
});

test('duplicate, malformed, and self-referential lifecycle operations are rejected', () => {
  assert.throws(() => resolveMeshRecordLifecycle([
    { id: 'same', kind: 'delete', supersedes: [] },
    { id: 'same', kind: 'restore', supersedes: [] },
  ]));
  assert.throws(() => resolveMeshRecordLifecycle([
    { id: 'self', kind: 'restore', supersedes: ['self'] },
  ]));
  assert.throws(() => resolveMeshRecordLifecycle([
    { id: 'bad', kind: 'restore', supersedes: [''] },
  ]));
});


test('a restore arriving before its delete remains present when the stale delete is replayed later', () => {
  const deletion = { id: 'manager-a:delete-outbox-17', kind: 'delete' as const, supersedes: [] };
  const restoration = {
    id: 'manager-a:restore-outbox-22',
    kind: 'restore' as const,
    supersedes: [deletion.id],
  };

  // First delivery contains only the restore. Its unknown predecessor must be
  // retained so a later replay of that exact delete cannot become maximal.
  assert.deepEqual(resolveMeshRecordLifecycle([restoration]), {
    state: 'present', maximalOperationIds: [restoration.id],
  });
  assert.deepEqual(resolveMeshRecordLifecycle([restoration, deletion]), {
    state: 'present', maximalOperationIds: [restoration.id],
  });
});

test('a restore does not supersede an unseen concurrent delete with another identity', () => {
  const restoration = { id: 'manager-a:restore-1', kind: 'restore' as const, supersedes: ['manager-a:delete-1'] };
  const concurrentDeletion = { id: 'manager-b:delete-9', kind: 'delete' as const, supersedes: [] };

  assert.deepEqual(resolveMeshRecordLifecycle([restoration, concurrentDeletion]), {
    state: 'deleted',
    maximalOperationIds: ['manager-a:restore-1', 'manager-b:delete-9'],
  });
});

test('cyclic causal references are rejected instead of silently erasing all maxima', () => {
  assert.throws(() => resolveMeshRecordLifecycle([
    { id: 'a:delete', kind: 'delete', supersedes: ['b:restore'] },
    { id: 'b:restore', kind: 'restore', supersedes: ['a:delete'] },
  ]), /Cyclic record lifecycle history/);
  assert.throws(() => resolveMeshRecordLifecycle([
    { id: 'a:delete', kind: 'delete', supersedes: ['b:restore'] },
    { id: 'b:restore', kind: 'restore', supersedes: ['c:delete'] },
    { id: 'c:delete', kind: 'delete', supersedes: ['a:delete'] },
  ]), /Cyclic record lifecycle history/);
});


function lifecycleEvent(overrides: Partial<MeshRecordLifecycleEvent> = {}): MeshRecordLifecycleEvent {
  return {
    id: 'device-a:event-1',
    schemaVersion: 1,
    originDeviceId: 'device-a',
    storageKey: 'billion_hesab_invoices_v2',
    recordId: 'invoice-1',
    kind: 'delete',
    supersedes: [],
    ...overrides,
  };
}

test('versioned lifecycle event merge is idempotent and independent of delivery order', () => {
  const deletion = lifecycleEvent();
  const restoration = lifecycleEvent({
    id: 'device-a:event-2', kind: 'restore', supersedes: [deletion.id],
  });
  assert.deepEqual(mergeMeshRecordLifecycleEvents([deletion], [restoration, deletion]), [
    deletion, restoration,
  ]);
  assert.deepEqual(mergeMeshRecordLifecycleEvents([restoration], [deletion]), [
    deletion, restoration,
  ]);
  assert.deepEqual(resolveMeshRecordLifecycleEvents(
    [restoration, deletion], deletion.storageKey, deletion.recordId,
  ), { state: 'present', maximalOperationIds: [restoration.id] });
});

test('lifecycle event merge rejects reuse of an immutable event ID with changed content', () => {
  const deletion = lifecycleEvent();
  const forged = lifecycleEvent({ kind: 'restore' });
  assert.throws(() => mergeMeshRecordLifecycleEvents([deletion], [forged]),
    /Conflicting contents for a record lifecycle event ID/);
});

test('lifecycle event validation rejects malformed scope and cross-record causal edges', () => {
  const deletion = lifecycleEvent();
  assert.throws(() => validateMeshRecordLifecycleEvents([
    lifecycleEvent({ schemaVersion: 2 as unknown as 1 }),
  ]), /Invalid record lifecycle event/);
  assert.throws(() => validateMeshRecordLifecycleEvents([
    deletion,
    lifecycleEvent({
      id: 'device-b:event-2', kind: 'restore', supersedes: [deletion.id], recordId: 'invoice-2',
    }),
  ]), /cannot supersede a different record/);
});

test('lifecycle event resolver does not let one record deletion affect another record', () => {
  const deletion = lifecycleEvent();
  const unrelatedRestore = lifecycleEvent({
    id: 'device-b:event-2', kind: 'restore', recordId: 'invoice-2',
  });
  assert.deepEqual(resolveMeshRecordLifecycleEvents(
    [deletion, unrelatedRestore], deletion.storageKey, deletion.recordId,
  ), { state: 'deleted', maximalOperationIds: [deletion.id] });
});


test('versioned event validation and merge reject cyclic causal histories', () => {
  const deletion = lifecycleEvent({
    id: 'device-a:cycle-delete',
    supersedes: ['device-a:cycle-restore'],
  });
  const restoration = lifecycleEvent({
    id: 'device-a:cycle-restore',
    kind: 'restore',
    supersedes: [deletion.id],
  });

  assert.throws(() => validateMeshRecordLifecycleEvents([deletion, restoration]),
    /Cyclic record lifecycle history/);
  assert.throws(() => mergeMeshRecordLifecycleEvents([], [deletion, restoration]),
    /Cyclic record lifecycle history/);
});
