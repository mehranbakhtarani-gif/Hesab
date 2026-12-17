import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, generateKeyPairSync } from 'node:crypto';
import { createMeshPairingInvitation, createMeshPairingResponse, parseMeshPairingInvitation } from './meshPairing';

Object.defineProperty(globalThis, 'crypto', {value:webcrypto, configurable:true});

test('creates a short-lived pairing challenge with a random one-time ID', async () => {
  const {publicKey} = generateKeyPairSync('ed25519');
  const publicKeySpki = publicKey.export({format:'der',type:'spki'}).toString('base64');
  const invite = await createMeshPairingInvitation('device-A',publicKeySpki,10_000);
  assert.equal(invite.version,1);
  assert.equal(invite.deviceId,'device-A');
  assert.match(invite.invitationId,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(Object.hasOwn(invite,'bearerToken'),false);
  const secondInvite = await createMeshPairingInvitation('device-A',publicKeySpki,10_000);
  assert.notEqual(secondInvite.invitationId,invite.invitationId);
  assert.equal(invite.expiresAt - invite.issuedAt,15*60*1000);
  assert.deepEqual(await parseMeshPairingInvitation(JSON.stringify(invite),10_001),invite);
});

test('rejects expired, malformed and invalid-key pairing challenges', async () => {
  const {publicKey} = generateKeyPairSync('ed25519');
  const publicKeySpki = publicKey.export({format:'der',type:'spki'}).toString('base64');
  const invite = await createMeshPairingInvitation('device-A',publicKeySpki,10_000);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify(invite),invite.expiresAt),/منقضی/);
  await assert.rejects(parseMeshPairingInvitation('{broken',10_001),/قابل‌خواندن/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,deviceId:'../bad'}),10_001),/فیلدها/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,publicKeySpki:'bm90LWEtcHVibGljLWtleQ=='}),10_001),/کلید عمومی/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,invitationId:'short'}),10_001),/فیلدها/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,bearerToken:'legacy-secret-value-that-must-not-be-accepted'}),10_001),/اطلاعات عمومی/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,expiresAt:invite.issuedAt+60*60*1000}),10_001),/منقضی/);
});


test('creates a signed reciprocal credential offer without exporting the device private key', async () => {
  const inviter = generateKeyPairSync('ed25519');
  const responder = generateKeyPairSync('ed25519');
  const inviterSpki = inviter.publicKey.export({format:'der',type:'spki'}).toString('base64');
  const responderSpki = responder.publicKey.export({format:'der',type:'spki'}).toString('base64');
  const invitation = await createMeshPairingInvitation('device-A',inviterSpki,20_000);
  let signedBody = '';
  const identity = {
    deviceId:'device-B',
    publicKeySpki:responderSpki,
    signRequest:async (method:string,path:string,body:string) => {
      signedBody = body;
      return {'X-Mesh-Device':'device-B','X-Mesh-Signature':'signature-from-local-key'};
    },
  };
  const result = await createMeshPairingResponse(invitation,identity,20_001);
  assert.equal(result.rawBody,signedBody);
  assert.equal(result.response.inviterDeviceId,'device-A');
  assert.equal(result.response.responderDeviceId,'device-B');
  assert.equal(result.response.invitationId,invitation.invitationId);
  assert.match(result.response.token,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(result.response.publicKeySpki,responderSpki);
  assert.match(result.fingerprint,/^[a-f0-9]{64}$/);
  assert.equal(Object.hasOwn(result,'privateKey'),false);
  assert.deepEqual(result.signatureHeaders,{'X-Mesh-Device':'device-B','X-Mesh-Signature':'signature-from-local-key'});
});

test('rejects reciprocal response creation for expired or self-pairing invitations', async () => {
  const {publicKey} = generateKeyPairSync('ed25519');
  const publicKeySpki = publicKey.export({format:'der',type:'spki'}).toString('base64');
  const invitation = await createMeshPairingInvitation('device-A',publicKeySpki,30_000);
  const identity = {deviceId:'device-A',publicKeySpki,signRequest:async()=>({})};
  await assert.rejects(createMeshPairingResponse(invitation,identity,invitation.expiresAt),/منقضی/);
  await assert.rejects(createMeshPairingResponse(invitation,{...identity,deviceId:'device-B'},invitation.expiresAt+1),/منقضی/);
});
