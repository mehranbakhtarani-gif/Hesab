import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateMeshLifecycleV2EventBatch,
  assertMeshLifecycleV2MatchesV1,
  assertMeshLifecycleV2MetadataBaseline,
  mergeMeshRecordLifecycleEventsV2,
  resolveMeshRecordLifecycleEventsV2,
  nextMeshLifecycleOriginSequence,
  validateMeshLifecycleContiguousFrontier,
  validateMeshRecordLifecycleEventsV2,
  type MeshRecordLifecycleEventV2,
} from './meshLifecycleCheckpoint';

function event(overrides: Partial<MeshRecordLifecycleEventV2> = {}): MeshRecordLifecycleEventV2 {
  return {
    id: 'event-1',
    schemaVersion: 2,
    originDeviceId: 'manager-a',
    originEpoch: 'install-epoch-1',
    originSequence: 1,
    storageKey: 'invoices',
    recordId: 'invoice-1',
    kind: 'delete',
    supersedes: [],
    ...overrides,
  };
}


test('schema-v2 batch allocation advances a durable counter snapshot contiguously', () => {
  const batch = allocateMeshLifecycleV2EventBatch({
    originDeviceId: 'manager-a',
    originEpoch: 'install-epoch-1',
    currentSequence: 4,
    sourceEvents: [
      { id: 'delete-1', storageKey: 'invoices', recordId: 'invoice-1', kind: 'delete', supersedes: [] },
      { id: 'delete-2', storageKey: 'journals', recordId: 'journal-1', kind: 'delete', supersedes: [] },
    ],
  });
  assert.deepEqual(batch.events.map((item) => item.originSequence), [5, 6]);
  assert.equal(batch.nextSequence, 6);
  assert.equal(batch.events[0].id, 'delete-1');
});

test('schema-v2 batch allocation rejects event ID reuse and sequence overflow', () => {
  assert.throws(() => allocateMeshLifecycleV2EventBatch({
    originDeviceId: 'manager-a',
    originEpoch: 'install-epoch-1',
    currentSequence: 1,
    sourceEvents: [{ id: 'event-1', storageKey: 'invoices', recordId: 'invoice-1', kind: 'delete', supersedes: [] }],
    existingEvents: [event()],
  }), /Conflicting schema-v2 lifecycle event ID/);
  assert.throws(() => allocateMeshLifecycleV2EventBatch({
    originDeviceId: 'manager-a',
    originEpoch: 'install-epoch-1',
    currentSequence: Number.MAX_SAFE_INTEGER - 1,
    sourceEvents: [
      { id: 'event-2', storageKey: 'invoices', recordId: 'invoice-2', kind: 'delete', supersedes: [] },
      { id: 'event-3', storageKey: 'invoices', recordId: 'invoice-3', kind: 'delete', supersedes: [] },
    ],
  }), /invalid or exhausted/);
});

test('origin sequence allocator starts at one and increments monotonically', () => {
  assert.equal(nextMeshLifecycleOriginSequence(undefined), 1);
  assert.equal(nextMeshLifecycleOriginSequence(1), 2);
  assert.equal(nextMeshLifecycleOriginSequence(41), 42);
});

test('origin sequence allocator rejects invalid and exhausted counters', () => {
  for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER, '2', null]) {
    assert.throws(() => nextMeshLifecycleOriginSequence(value));
  }
});

test('schema-v2 validation accepts independent origin epochs and sequences', () => {
  assert.doesNotThrow(() => validateMeshRecordLifecycleEventsV2([
    event(),
    event({ id: 'event-2', originDeviceId: 'manager-b', originEpoch: 'install-epoch-b', originSequence: 1 }),
    event({ id: 'event-3', originSequence: 2 }),
  ]));
});

test('schema-v2 allocation rejects a counter behind its durable event history', () => {
  assert.throws(() => allocateMeshLifecycleV2EventBatch({
    originDeviceId: 'manager-a',
    originEpoch: 'install-epoch-1',
    currentSequence: 0,
    sourceEvents: [
      { id: 'event-2', storageKey: 'invoices', recordId: 'invoice-2', kind: 'delete', supersedes: [] },
    ],
    existingEvents: [event({ originSequence: 1 })],
  }), /counter is behind/);
});

test('schema-v2 validation rejects sequence reuse within an origin epoch', () => {
  assert.throws(() => validateMeshRecordLifecycleEventsV2([
    event(),
    event({ id: 'forged-event-2', originSequence: 1 }),
  ]), /sequence was reused/);
});

test('schema-v2 validation permits same sequence after a device incarnation changes', () => {
  assert.doesNotThrow(() => validateMeshRecordLifecycleEventsV2([
    event(),
    event({ id: 'event-new-install', originEpoch: 'install-epoch-2', originSequence: 1 }),
  ]));
});

test('checkpoint frontier rejects gaps and accepts a contiguous prefix', () => {
  const events = [
    event({ id: 'event-1', originSequence: 1 }),
    event({ id: 'event-2', originSequence: 2 }),
    event({ id: 'event-3', originSequence: 3 }),
  ];
  assert.doesNotThrow(() => validateMeshLifecycleContiguousFrontier(events, {
    originDeviceId: 'manager-a', originEpoch: 'install-epoch-1', coveredThroughSequence: 3,
  }));
  assert.throws(() => validateMeshLifecycleContiguousFrontier(
    [events[0], events[2]],
    { originDeviceId: 'manager-a', originEpoch: 'install-epoch-1', coveredThroughSequence: 3 },
  ), /sequence gap/);
});

test('checkpoint frontier ignores events from another origin epoch', () => {
  assert.throws(() => validateMeshLifecycleContiguousFrontier([
    event({ id: 'event-old-epoch', originEpoch: 'old-epoch', originSequence: 1 }),
  ], {
    originDeviceId: 'manager-a', originEpoch: 'install-epoch-1', coveredThroughSequence: 1,
  }), /sequence gap/);
});

test('same-origin causal predecessor must have a lower sequence', () => {
  assert.throws(() => validateMeshRecordLifecycleEventsV2([
    event({ id: 'later', originSequence: 2, kind: 'delete' }),
    event({ id: 'earlier', originSequence: 1, kind: 'restore', supersedes: ['later'] }),
  ]), /non-ancestor origin sequence/);
});

test('frontier validation rejects unbounded claims before iterating', () => {
  assert.throws(() => validateMeshLifecycleContiguousFrontier([], {
    originDeviceId: 'manager-a', originEpoch: 'install-epoch-1',
    coveredThroughSequence: Number.MAX_SAFE_INTEGER,
  }), /Invalid lifecycle checkpoint frontier/);
});


test('schema-v2 receiver merge is idempotent across exact redelivery', () => {
  const merged = mergeMeshRecordLifecycleEventsV2([event()], [event()]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'event-1');
});

test('schema-v2 receiver merge rejects reused event IDs with changed content', () => {
  assert.throws(() => mergeMeshRecordLifecycleEventsV2(
    [event()],
    [event({ kind: 'restore' })],
  ), /Conflicting schema-v2 lifecycle event ID/);
});

test('schema-v2 receiver merge rejects sequence collisions across batches', () => {
  assert.throws(() => mergeMeshRecordLifecycleEventsV2(
    [event()],
    [event({ id: 'forged-event', recordId: 'invoice-2' })],
  ), /sequence was reused/);
});

test('schema-v2 receiver merge validates causal references across batches', () => {
  assert.throws(() => mergeMeshRecordLifecycleEventsV2(
    [event({ storageKey: 'invoices', recordId: 'invoice-1' })],
    [event({
      id: 'restore-other-record',
      originDeviceId: 'manager-b',
      originEpoch: 'install-epoch-b',
      originSequence: 1,
      storageKey: 'journals',
      recordId: 'journal-1',
      kind: 'restore',
      supersedes: ['event-1'],
    })],
  ), /different record/);
});

test('schema-v2 receiver merge rejects a same-origin sequence inversion across batches', () => {
  assert.throws(() => mergeMeshRecordLifecycleEventsV2(
    [event({ originSequence: 2 })],
    [event({ id: 'earlier-event', originSequence: 1, kind: 'restore', supersedes: ['event-1'] })],
  ), /non-ancestor origin sequence/);
});


test('schema-v2 receiver merge treats supersedes ordering as set-equivalent for immutable duplicates', () => {
  const original = event({ supersedes: ['delete-a', 'delete-b'] });
  const redelivery = event({ supersedes: ['delete-b', 'delete-a'] });
  const merged = mergeMeshRecordLifecycleEventsV2([original], [redelivery]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].supersedes, original.supersedes);
});


test('schema-v2 receiver requires an exact schema-v1 compatibility shadow', () => {
  const v1 = {
    id: 'event-1', schemaVersion: 1 as const, originDeviceId: 'manager-a',
    storageKey: 'invoices', recordId: 'invoice-1', kind: 'delete' as const, supersedes: [],
  };
  assertMeshLifecycleV2MatchesV1([v1], [event()]);
  assert.throws(() => assertMeshLifecycleV2MatchesV1([v1], []), /must match every schema-v1 event/);
  assert.throws(() => assertMeshLifecycleV2MatchesV1(
    [v1], [event({ recordId: 'invoice-other' })],
  ), /does not match its schema-v1 event/);
});

test('schema-v2 receiver baseline detects concurrent event insertion or mutation', () => {
  const baseline = [{ key: 'meshLifecycleV2:event:event-1', value: event() }];
  assertMeshLifecycleV2MetadataBaseline(baseline, baseline);
  assert.throws(() => assertMeshLifecycleV2MetadataBaseline(
    [...baseline, { key: 'meshLifecycleV2:event:event-2', value: event({ id: 'event-2', originSequence: 2 }) }],
    baseline,
  ), /changed concurrently/);
});


test('schema-v2 resolver follows causal restore edges independent of delivery order', () => {
  const deletion = event({ id: 'delete-invoice', originSequence: 1, kind: 'delete' });
  const restoration = event({
    id: 'restore-invoice',
    originDeviceId: 'manager-b',
    originEpoch: 'install-epoch-b',
    originSequence: 1,
    kind: 'restore',
    supersedes: ['delete-invoice'],
  });
  const resolution = resolveMeshRecordLifecycleEventsV2(
    [restoration, deletion],
    'invoices',
    'invoice-1',
  );
  assert.deepEqual(resolution, {
    state: 'present',
    maximalOperationIds: ['restore-invoice'],
  });
});

test('schema-v2 resolver conservatively resolves concurrent delete and restore', () => {
  const deletion = event({ id: 'delete-a', kind: 'delete' });
  const concurrentRestore = event({
    id: 'restore-b',
    originDeviceId: 'manager-b',
    originEpoch: 'install-epoch-b',
    kind: 'restore',
  });
  const resolution = resolveMeshRecordLifecycleEventsV2(
    [concurrentRestore, deletion],
    'invoices',
    'invoice-1',
  );
  assert.deepEqual(resolution, {
    state: 'deleted',
    maximalOperationIds: ['delete-a', 'restore-b'],
  });
});

test('schema-v2 resolver scopes results to the requested record', () => {
  const invoiceDeletion = event({ id: 'invoice-delete', recordId: 'invoice-1' });
  const journalRestore = event({
    id: 'journal-restore',
    originDeviceId: 'manager-b',
    originEpoch: 'install-epoch-b',
    originSequence: 1,
    storageKey: 'journals',
    recordId: 'journal-1',
    kind: 'restore',
  });
  assert.deepEqual(
    resolveMeshRecordLifecycleEventsV2(
      [journalRestore, invoiceDeletion],
      'journals',
      'journal-1',
    ),
    { state: 'present', maximalOperationIds: ['journal-restore'] },
  );
});

test('schema-v2 resolver rejects cyclic causal history', () => {
  const first = event({
    id: 'cycle-a',
    originDeviceId: 'manager-a',
    originEpoch: 'epoch-a',
    originSequence: 1,
    supersedes: ['cycle-b'],
  });
  const second = event({
    id: 'cycle-b',
    originDeviceId: 'manager-b',
    originEpoch: 'epoch-b',
    originSequence: 1,
    kind: 'restore',
    supersedes: ['cycle-a'],
  });
  assert.throws(
    () => resolveMeshRecordLifecycleEventsV2([first, second], 'invoices', 'invoice-1'),
    /Cyclic record lifecycle history/,
  );
});
