import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeshRecordLifecycleEventsForCollection, getMeshRecordLifecycleCausalAncestors, assertMeshLifecycleMetadataBaseline, getRestoredMeshLifecycleTombstoneKeys, mergeMeshRecordLifecycleEvents, resolveMeshRecordLifecycle, resolveMeshRecordLifecycleEvents, validateMeshRecordLifecycleEvents, type MeshRecordLifecycleEvent } from './meshRecordLifecycle';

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


test('collection transition creates delete events and causally supersedes observed history', () => {
  const prior = lifecycleEvent({ id: 'device-a:restore-1', kind: 'restore' });
  const generated = createMeshRecordLifecycleEventsForCollection({
    storageKey: prior.storageKey,
    originDeviceId: 'device-b',
    identityField: 'id',
    previousRecords: [{ id: prior.recordId }],
    nextRecords: [],
    existingEvents: [prior],
    createEventId: () => 'device-b:delete-2',
  });
  assert.deepEqual(generated, [{
    id: 'device-b:delete-2', originDeviceId: 'device-b',
    storageKey: prior.storageKey, recordId: prior.recordId,
    kind: 'delete', supersedes: [prior.id], schemaVersion: 1,
  }]);
  assert.deepEqual(resolveMeshRecordLifecycleEvents(
    [...generated, prior], prior.storageKey, prior.recordId,
  ), { state: 'deleted', maximalOperationIds: ['device-b:delete-2'] });
});

test('collection transition creates restore only from known causal deletion history', () => {
  const deletion = lifecycleEvent();
  const generated = createMeshRecordLifecycleEventsForCollection({
    storageKey: deletion.storageKey,
    originDeviceId: 'device-b',
    identityField: 'id',
    previousRecords: [],
    nextRecords: [{ id: deletion.recordId }],
    existingEvents: [deletion],
    createEventId: () => 'device-b:restore-2',
  });
  assert.deepEqual(generated[0], {
    id: 'device-b:restore-2', originDeviceId: 'device-b',
    storageKey: deletion.storageKey, recordId: deletion.recordId,
    kind: 'restore', supersedes: [deletion.id], schemaVersion: 1,
  });
  assert.deepEqual(resolveMeshRecordLifecycleEvents(
    [deletion, ...generated], deletion.storageKey, deletion.recordId,
  ), { state: 'present', maximalOperationIds: ['device-b:restore-2'] });
  assert.deepEqual(createMeshRecordLifecycleEventsForCollection({
    storageKey: deletion.storageKey, originDeviceId: 'device-b', identityField: 'id',
    previousRecords: [], nextRecords: [{ id: deletion.recordId }],
    existingEvents: [], createEventId: () => 'unused',
  }), [], 'legacy tombstones without causal event history are not inferred');
});

test('collection transition rejects duplicate identities and reused event IDs', () => {
  const base = {
    storageKey: 'billion_hesab_invoices_v2', originDeviceId: 'device-a',
    identityField: 'id', previousRecords: [], existingEvents: [],
    createEventId: () => 'event-1',
  };
  assert.throws(() => createMeshRecordLifecycleEventsForCollection({
    ...base, nextRecords: [{ id: 'same' }, { id: 'same' }],
  }), /duplicate record identity/);
  assert.throws(() => createMeshRecordLifecycleEventsForCollection({
    ...base, nextRecords: [{ id: 'invoice-1' }],
    existingEvents: [lifecycleEvent({ id: 'event-1', storageKey: base.storageKey })],
  }), /unique and non-empty/);
});
test('causal ancestor lookup follows transitive supersedes links and preserves unknown predecessors', () => {
  const deletion: MeshRecordLifecycleEvent = {
    id: 'manager-a:delete', originDeviceId: 'manager-a', storageKey: 'employees', recordId: 'employee-1',
    kind: 'delete', supersedes: ['legacy:unknown-delete'], schemaVersion: 1,
  };
  const restoration: MeshRecordLifecycleEvent = {
    ...deletion, id: 'manager-a:restore', kind: 'restore', supersedes: [deletion.id],
  };
  const laterDeletion: MeshRecordLifecycleEvent = {
    ...deletion, id: 'manager-b:delete-later', originDeviceId: 'manager-b', kind: 'delete', supersedes: [restoration.id],
  };
  assert.deepEqual(getMeshRecordLifecycleCausalAncestors([deletion, restoration, laterDeletion], laterDeletion.id), [
    'legacy:unknown-delete', deletion.id, restoration.id,
  ].sort());
  assert.throws(() => getMeshRecordLifecycleCausalAncestors([deletion], 'missing:event'), /Unknown/);
});


test('restore only clears the exact tombstone linked to a causally superseded delete', () => {
  const deletion = lifecycleEvent({ id: 'device-a:delete-linked' });
  const restore = lifecycleEvent({ id: 'device-b:restore-linked', kind: 'restore', supersedes: [deletion.id] });
  const tombstones = [
    { key: `peerTombstone:${deletion.storageKey}:${deletion.recordId}`, value: {
      storageKey: deletion.storageKey, record: { id: deletion.recordId }, lifecycleEventId: deletion.id,
    } },
    { key: `peerTombstone:${deletion.storageKey}:${deletion.recordId}0`, value: {
      storageKey: deletion.storageKey, record: { id: `${deletion.recordId}0` }, lifecycleEventId: deletion.id,
    } },
    { key: `peerTombstone:${deletion.storageKey}:legacy`, value: {
      storageKey: deletion.storageKey, record: { id: 'legacy' },
    } },
  ];
  assert.deepEqual(getRestoredMeshLifecycleTombstoneKeys(
    [deletion, restore], tombstones, deletion.storageKey, deletion.recordId,
  ), [tombstones[0].key]);
});

test('restore does not clear a tombstone when its delete is concurrent or unlinked', () => {
  const deletion = lifecycleEvent({ id: 'device-a:delete-unseen' });
  const concurrentRestore = lifecycleEvent({ id: 'device-b:restore-concurrent', kind: 'restore' });
  const tombstone = { key: `peerTombstone:${deletion.storageKey}:${deletion.recordId}`, value: {
    storageKey: deletion.storageKey, record: { id: deletion.recordId }, lifecycleEventId: deletion.id,
  } };
  assert.deepEqual(getRestoredMeshLifecycleTombstoneKeys(
    [deletion, concurrentRestore], [tombstone], deletion.storageKey, deletion.recordId,
  ), []);
  assert.deepEqual(getRestoredMeshLifecycleTombstoneKeys(
    [deletion, lifecycleEvent({ id: 'device-b:restore-legacy', kind: 'restore', supersedes: [deletion.id] })],
    [{ ...tombstone, value: { storageKey: deletion.storageKey, record: { id: deletion.recordId } } }],
    deletion.storageKey, deletion.recordId,
  ), []);
});


test('inbound lifecycle baseline guard rejects concurrent lifecycle metadata changes', () => {
  const lifecycle = [{ key: 'meshLifecycle:delete-1', value: { id: 'delete-1', kind: 'delete' } }];
  const tombstones = [{ key: 'peerTombstone:invoices:invoice-1', value: { storageKey: 'invoices' } }];
  assert.doesNotThrow(() => assertMeshLifecycleMetadataBaseline(
    [...lifecycle, ...tombstones, { key: 'unrelated:metadata', value: 1 }],
    lifecycle, tombstones,
  ));
  assert.throws(() => assertMeshLifecycleMetadataBaseline(
    [...lifecycle, ...tombstones, { key: 'meshLifecycle:delete-2', value: { id: 'delete-2' } }],
    lifecycle, tombstones,
  ), /meshLifecycle/);
  assert.throws(() => assertMeshLifecycleMetadataBaseline(
    [...lifecycle, { key: 'peerTombstone:invoices:invoice-1', value: { storageKey: 'invoices', changed: true } }],
    lifecycle, tombstones,
  ), /peerTombstone/);
  assert.throws(() => assertMeshLifecycleMetadataBaseline(
    lifecycle, lifecycle, tombstones,
  ), /peerTombstone/);
});
