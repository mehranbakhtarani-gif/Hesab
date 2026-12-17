import test from 'node:test';
import assert from 'node:assert/strict';
import { isAuthorizedHealthProbe, isAuthorizedPeer, parsePeerTokens } from './peer-auth.mjs';

const tokenA = 'a'.repeat(40);
const tokenB = 'b'.repeat(40);

test('parses a peer allowlist and authorizes only the matching device credential', () => {
  const peers = parsePeerTokens(JSON.stringify({'device-A':tokenA,'device-B':tokenB}));
  assert.equal(isAuthorizedPeer('device-A','Bearer '+tokenA,peers), true);
  assert.equal(isAuthorizedPeer('device-B','Bearer '+tokenA,peers), false);
  assert.equal(isAuthorizedPeer('device-C','Bearer '+tokenA,peers), false);
  assert.equal(isAuthorizedPeer('device-A','Bearer '+'x'.repeat(40),peers), false);
});

test('rejects malformed peer token configuration and identifiers', () => {
  assert.throws(() => parsePeerTokens('not-json'));
  assert.throws(() => parsePeerTokens('[]'));
  assert.throws(() => parsePeerTokens(JSON.stringify({'../device':tokenA})));
  assert.throws(() => parsePeerTokens(JSON.stringify({'device-A':'short'})));
  assert.equal(isAuthorizedPeer('../device','Bearer '+tokenA,{}), false);
});


test('health probes accept the local node token or any configured peer token only', () => {
  const peers = parsePeerTokens(JSON.stringify({'device-A':tokenA,'device-B':tokenB}));
  assert.equal(isAuthorizedHealthProbe('Bearer local-secret-token','local-secret-token',peers), true);
  assert.equal(isAuthorizedHealthProbe('Bearer '+tokenA,'local-secret-token',peers), true);
  assert.equal(isAuthorizedHealthProbe('Bearer '+tokenB,'local-secret-token',peers), true);
  assert.equal(isAuthorizedHealthProbe('Bearer '+'x'.repeat(40),'local-secret-token',peers), false);
  assert.equal(isAuthorizedHealthProbe(undefined,'local-secret-token',peers), false);
});
