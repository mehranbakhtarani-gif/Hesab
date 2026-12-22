import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMeshRecordLifecycle } from './meshRecordLifecycle';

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
