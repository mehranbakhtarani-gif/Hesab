import test from 'node:test';
import assert from 'node:assert/strict';
import { isSameOutboxRevision, shouldQueueLocalSync } from './localDatabase';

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
