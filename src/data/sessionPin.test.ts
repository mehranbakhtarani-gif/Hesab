import test from 'node:test';
import assert from 'node:assert/strict';
import { hashSessionPin, isHashedSessionPin, verifySessionPin } from './sessionPin';

test('Session PIN is stored as salted PBKDF2 verifier and verifies only the right PIN', async () => {
  const stored = await hashSessionPin('4829');
  assert.equal(isHashedSessionPin(stored), true);
  assert.notEqual(stored, '4829');
  assert.equal(await verifySessionPin('4829', stored), true);
  assert.equal(await verifySessionPin('0000', stored), false);
});

test('Session PIN verifier keeps legacy local profiles readable during migration', async () => {
  assert.equal(await verifySessionPin('1234', '1234'), true);
  assert.equal(await verifySessionPin('0000', '1234'), false);
});

test('Session PIN hashing rejects weak values', async () => {
  await assert.rejects(() => hashSessionPin('123'));
});
