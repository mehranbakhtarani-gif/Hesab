import test from 'node:test';
import assert from 'node:assert/strict';
import { isSameOutboxRevision, shouldQueueLocalSync, shouldQueueSupabaseRecord } from './localDatabase';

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

test('metadata exact deletion is normalized as an exact-key operation', async () => {
  const { resolveLocalMetaMutation } = await import('./localDatabase');
  assert.deepEqual(resolveLocalMetaMutation({ key: 'peerTombstone:employees:emp-1', deleteExact: true }), {
    kind: 'delete-exact', key: 'peerTombstone:employees:emp-1',
  });
});

test('metadata prefix deletion remains a distinct explicit operation', async () => {
  const { resolveLocalMetaMutation } = await import('./localDatabase');
  assert.deepEqual(resolveLocalMetaMutation({ key: 'peerTombstone:employees:', deletePrefix: true }), {
    kind: 'delete-prefix', key: 'peerTombstone:employees:',
  });
});

test('metadata deletion rejects ambiguous or value-bearing mutations', async () => {
  const { resolveLocalMetaMutation } = await import('./localDatabase');
  assert.throws(() => resolveLocalMetaMutation({ key: 'meta:key', deleteExact: true, deletePrefix: true }), /حذف فراداده/);
  assert.throws(() => resolveLocalMetaMutation({ key: 'meta:key', deleteExact: true, value: null }), /حذف فراداده/);
  assert.throws(() => resolveLocalMetaMutation({ key: 'meta:key' }), /مقدار فراداده/);
});


test('P2P-only follow-up notes never enter the Supabase outbox', () => {
  assert.equal(shouldQueueSupabaseRecord('followupNotes', true), false);
  assert.equal(shouldQueueSupabaseRecord('journals', true), true);
  assert.equal(shouldQueueSupabaseRecord('journals', false), false);
});


test('missing device identity never blocks local-first persistence or queues Supabase writes', () => {
  assert.equal(shouldQueueLocalSync(true, true, false), false);
  assert.equal(shouldQueueLocalSync(true, true, true), true);
  assert.equal(shouldQueueLocalSync(true, false, true), false);
});
