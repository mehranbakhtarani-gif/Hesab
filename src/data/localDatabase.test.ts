import test from 'node:test';
import assert from 'node:assert/strict';
import { isSameLocalRecordValue, isSameOutboxRevision, shouldQueueLocalSync } from './localDatabase';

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
