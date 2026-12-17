import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { canonicalPeerRequest, createPeerReplayGuard, parsePeerPublicKeys, verifyPeerSignature } from './peer-signatures.mjs';

test('verifies Ed25519 signatures bound to sender, method, path, timestamp, nonce and body', () => {
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  const publicDer = publicKey.export({format:'der',type:'spki'}).toString('base64');
  const keys = parsePeerPublicKeys(JSON.stringify({'device-A':publicDer}));
  const body = JSON.stringify({to:'device-B',id:'message-1',ciphertext:'encrypted'});
  const timestamp = Date.now();
  const nonce = '12345678-1234-4234-8234-123456789abc';
  const canonical = canonicalPeerRequest('POST','/enqueue',timestamp,nonce,body);
  const signature = sign(null,Buffer.from(canonical),privateKey).toString('base64');
  const request = {deviceId:'device-A',method:'POST',path:'/enqueue',timestamp,nonce,body,signature};
  assert.equal(verifyPeerSignature(request,keys),true);
  assert.equal(verifyPeerSignature({...request,deviceId:'device-C'},keys),false);
  assert.equal(verifyPeerSignature({...request,path:'/ack'},keys),false);
  assert.equal(verifyPeerSignature({...request,body:body+' '},keys),false);
  assert.equal(verifyPeerSignature({...request,timestamp:timestamp-6*60*1000},keys),false);
});

test('accepts only valid Ed25519 SPKI keys', () => {
  assert.throws(() => parsePeerPublicKeys('broken'));
  assert.throws(() => parsePeerPublicKeys('[]'));
  assert.throws(() => parsePeerPublicKeys(JSON.stringify({'../device':'abc'})));
  assert.throws(() => parsePeerPublicKeys(JSON.stringify({'device-A':Buffer.from('not a key').toString('base64')})));
});

test('rejects duplicate nonce values per device and bounds replay cache', () => {
  const accept = createPeerReplayGuard({ttlMs:1000,maxEntries:2});
  const now = 1_000_000;
  assert.equal(accept('device-A','nonce-000000000001',now,now),true);
  assert.equal(accept('device-A','nonce-000000000001',now,now),false);
  assert.equal(accept('device-B','nonce-000000000001',now,now),true);
  assert.equal(accept('device-C','nonce-000000000001',now,now),false);
  assert.equal(accept('device-C','nonce-000000000002',now,now+1001),true);
});
