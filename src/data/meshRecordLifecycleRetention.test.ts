import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MESH_RECORD_LIFECYCLE_EVENTS,
  planMeshRecordLifecycleRetention,
} from './meshRecordLifecycleRetention';
import type { MeshRecordLifecycleEvent } from './meshRecordLifecycle';

function event(id: string, supersedes: string[] = []): MeshRecordLifecycleEvent {
  return {
    id,
    schemaVersion: 1,
    originDeviceId: 'device-a',
    storageKey: 'invoices',
    recordId: 'invoice-1',
    kind: 'delete',
    supersedes,
  };
}

test('retention accepts history below the hard cap without pruning causal ancestors', () => {
  const existing = [event('delete-1')];
  const incoming = [event('restore-2', ['delete-1'])];
  const plan = planMeshRecordLifecycleRetention(existing, incoming);

  assert.equal(plan.accepted, true);
  assert.equal(plan.reason, 'within-capacity');
  assert.equal(plan.resultingEventCount, 2);
  assert.deepEqual(plan.compactedEventIds, []);
  assert.deepEqual(plan.events.map(({ id }) => id), ['delete-1', 'restore-2']);
});

test('duplicate delivery does not consume retention capacity', () => {
  const existing = [event('delete-1')];
  const plan = planMeshRecordLifecycleRetention(existing, [event('delete-1')]);

  assert.equal(plan.accepted, true);
  assert.equal(plan.incomingUniqueEventCount, 0);
  assert.equal(plan.resultingEventCount, 1);
});

test('exactly 5000 events remain admissible and no history is compacted', () => {
  const existing = Array.from({ length: MAX_MESH_RECORD_LIFECYCLE_EVENTS - 1 }, (_, index) =>
    event(`device-a:event-${index}`));
  const plan = planMeshRecordLifecycleRetention(existing, [event('device-a:event-final')]);

  assert.equal(plan.accepted, true);
  assert.equal(plan.resultingEventCount, MAX_MESH_RECORD_LIFECYCLE_EVENTS);
  assert.deepEqual(plan.compactedEventIds, []);
});

test('the 5001st unique event fails closed instead of pruning unacknowledged history', () => {
  const existing = Array.from({ length: MAX_MESH_RECORD_LIFECYCLE_EVENTS }, (_, index) =>
    event(`device-a:event-${index}`));
  const plan = planMeshRecordLifecycleRetention(existing, [event('device-a:event-overflow')]);

  assert.equal(plan.accepted, false);
  assert.equal(plan.reason, 'checkpoint-required');
  assert.equal(plan.resultingEventCount, MAX_MESH_RECORD_LIFECYCLE_EVENTS + 1);
  assert.deepEqual(plan.compactedEventIds, []);
  assert.deepEqual(plan.events, []);
});

test('an overflow plan never discards a late-arriving causal ancestor', () => {
  const restore = event('restore-2', ['delete-1']);
  const existing = Array.from({ length: MAX_MESH_RECORD_LIFECYCLE_EVENTS }, (_, index) =>
    event(`device-a:event-${index}`));
  const plan = planMeshRecordLifecycleRetention(existing, [restore, event('delete-1')]);

  assert.equal(plan.accepted, false);
  assert.deepEqual(plan.compactedEventIds, []);
});
