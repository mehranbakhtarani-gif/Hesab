import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonicalPeerRequest } from './peer-signatures.mjs';
import { createPersistentPairingChallengeGuard } from './spool-store.mjs';
import { readPeerRegistry } from './peer-registry.mjs';
import { acceptPairingResponse } from './pairing-acceptance.mjs';

function fixture(directory) {
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const publicKeySpki=publicKey.export({format:'der',type:'spki'}).toString('base64');
  const invitation={version:1,deviceId:'device-A',invitationId:Buffer.alloc(32,3).toString('base64url'),expiresAt:2_000_000};
  const response={version:1,invitationId:invitation.invitationId,inviterDeviceId:'device-A',responderDeviceId:'device-B',
    publicKeySpki,expiresAt:invitation.expiresAt};
  const rawBody=JSON.stringify(response), timestamp=1_000_000, nonce='0123456789abcdef';
  const signature=sign(null,Buffer.from(canonicalPeerRequest('POST','/pairing/accept',timestamp,nonce,rawBody)),privateKey).toString('base64');
  const approvedFingerprint=createHash('sha256').update(Buffer.from(publicKeySpki,'base64')).digest('hex');
  return {rawBody,signature,timestamp,nonce,invitation,approvedFingerprint,registryPath:join(directory,'peers.json'),
    consumeChallenge:createPersistentPairingChallengeGuard(join(directory,'consumed'))};
}

test('operator approval consumes the challenge and atomically installs both peer credentials',()=>{
  const directory=mkdtempSync(join(tmpdir(),'hesab-pair-accept-'));
  try {
    const f=fixture(directory);
    const result=acceptPairingResponse({...f,operatorApproved:true,now:1_000_000});
    const peer=readPeerRegistry(f.registryPath).peers['device-B'];
    assert.equal(result.deviceId,'device-B');
    assert.equal(peer.token,result.token);
    assert.match(result.token,/^[A-Za-z0-9_-]{43}$/);
    assert.equal(peer.publicKeySpki,JSON.parse(f.rawBody).publicKeySpki);
    assert.equal(peer.pairingInvitationId,f.invitation.invitationId);
    const resumed=acceptPairingResponse({...f,operatorApproved:true,now:1_000_000});
    assert.equal(resumed.resumed,true);
    assert.equal(resumed.token,result.token);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('missing operator approval does not consume invitation or modify registry',()=>{
  const directory=mkdtempSync(join(tmpdir(),'hesab-pair-deny-'));
  try {
    const f=fixture(directory);
    assert.throws(()=>acceptPairingResponse({...f,operatorApproved:false,now:1_000_000}),/approval/);
    assert.deepEqual(readPeerRegistry(f.registryPath).peers,{});
    const accepted=acceptPairingResponse({...f,operatorApproved:true,now:1_000_000});
    assert.equal(accepted.deviceId,'device-B');
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('unapproved fingerprint and invalid signature never consume the challenge',()=>{
  const directory=mkdtempSync(join(tmpdir(),'hesab-pair-reject-'));
  try {
    const f=fixture(directory);
    assert.throws(()=>acceptPairingResponse({...f,approvedFingerprint:'0'.repeat(64),operatorApproved:true,now:1_000_000}),/fingerprint/);
    assert.throws(()=>acceptPairingResponse({...f,signature:Buffer.alloc(64).toString('base64'),operatorApproved:true,now:1_000_000}),/signature/);
    const accepted=acceptPairingResponse({...f,operatorApproved:true,now:1_000_000});
    assert.equal(accepted.deviceId,'device-B');
  } finally { rmSync(directory,{recursive:true,force:true}); }
});
