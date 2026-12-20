import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePeerOperationTargets } from './peerOperationJournal';

test('allows one or two remote peers for a three-device workspace', () => {
  assert.deepEqual(normalizePeerOperationTargets(['phone-b'], 'phone-a'), ['phone-b']);
  assert.deepEqual(normalizePeerOperationTargets(['phone-b', 'phone-c'], 'phone-a'), ['phone-b', 'phone-c']);
});

test('rejects more than two remote peers because the origin is also enrolled', () => {
  assert.throws(
    () => normalizePeerOperationTargets(['phone-b', 'phone-c', 'laptop-d'], 'phone-a'),
    /حداکثر سه دستگاه/,
  );
});

test('rejects duplicate, blank and self-targeted peer IDs', () => {
  assert.throws(() => normalizePeerOperationTargets(['phone-b', 'phone-b'], 'phone-a'), /تکراری/);
  assert.throws(() => normalizePeerOperationTargets([' '], 'phone-a'), /معتبر/);
  assert.throws(() => normalizePeerOperationTargets(['phone-a'], 'phone-a'), /مبدأ/);
});

test('rejects empty or non-array target lists', () => {
  assert.throws(() => normalizePeerOperationTargets([], 'phone-a'), /معتبر/);
  assert.throws(() => normalizePeerOperationTargets(null as unknown as string[], 'phone-a'), /معتبر/);
});
