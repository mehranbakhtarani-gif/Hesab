import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { canonicalPeerRequest } from './peer-signatures.mjs';
import { validatePairingResponse } from './pairing-handshake.mjs';

function fixture() {
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const publicKeySpki=publicKey.export({format:'der',type:'spki'}).toString('base64');
  const invitation={version:1,deviceId:'device-A',invitationId:'A'.repeat(43),expiresAt:2_000_000};
  const response={
    version:1,
    invitationId:invitation.invitationId,
    inviterDeviceId:'device-A',
    responderDeviceId:'device-B',
    publicKeySpki,
    token:Buffer.alloc(32,7).toString('base64url'),
    expiresAt:invitation.expiresAt,
  };
  const rawBody=JSON.stringify(response);
  const timestamp=1_000_000;
  const nonce='0123456789abcdef';
  const canonical=canonicalPeerRequest('POST','/pairing/accept',timestamp,nonce,rawBody);
  const signature=sign(null,Buffer.from(canonical),privateKey).toString('base64');
  const approvedFingerprint=createHash('sha256').update(Buffer.from(publicKeySpki,'base64')).digest('hex');
  return {invitation,response,rawBody,timestamp,nonce,signature,approvedFingerprint};
}

test('accepts a correctly signed response only with the independently approved fingerprint', () => {
  const f=fixture();
  const result=validatePairingResponse({...f,now:1_000_000});
  assert.equal(result.deviceId,'device-B');
  assert.equal(result.token,f.response.token);
  assert.equal(result.fingerprint,f.approvedFingerprint);
  assert.equal(Object.isFrozen(result),true);
});

test('rejects a response whose signed body was modified', () => {
  const f=fixture();
  const rawBody=JSON.stringify({...f.response,token:Buffer.alloc(32,8).toString('base64url')});
  assert.throws(()=>validatePairingResponse({...f,rawBody,now:1_000_000}),/signature/);
});

test('rejects a response bound to another invitation or inviter', () => {
  const f=fixture();
  const rawBody=JSON.stringify({...f.response,inviterDeviceId:'device-C'});
  const canonical=canonicalPeerRequest('POST','/pairing/accept',f.timestamp,f.nonce,rawBody);
  const {privateKey}=generateKeyPairSync('ed25519');
  // Even a freshly signed payload cannot change the invitation's intended inviter.
  const signature=sign(null,Buffer.from(canonical),privateKey).toString('base64');
  assert.throws(()=>validatePairingResponse({...f,rawBody,signature,now:1_000_000}),/does not match/);
});

test('rejects unapproved fingerprint, expired challenge, malformed token and invalid signature', () => {
  const f=fixture();
  assert.throws(()=>validatePairingResponse({...f,approvedFingerprint:'0'.repeat(64),now:1_000_000}),/fingerprint/);
  assert.throws(()=>validatePairingResponse({...f,timestamp:1_800_000,now:2_000_000}),/does not match/);
  const badBody=JSON.stringify({...f.response,token:'short'});
  assert.throws(()=>validatePairingResponse({...f,rawBody:badBody,now:1_000_000}),/does not match/);
  assert.throws(()=>validatePairingResponse({...f,signature:Buffer.alloc(64).toString('base64'),now:1_000_000}),/signature/);
});

test('rejects stale timestamps and oversized request bodies', () => {
  const f=fixture();
  assert.throws(()=>validatePairingResponse({...f,timestamp:1,now:1_000_000}),/envelope/);
  assert.throws(()=>validatePairingResponse({...f,rawBody:'x'.repeat(16_385),now:1_000_000}),/envelope/);
});
