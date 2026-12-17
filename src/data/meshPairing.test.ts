import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, generateKeyPairSync } from 'node:crypto';
import { createMeshPairingInvitation, parseMeshPairingInvitation } from './meshPairing';

Object.defineProperty(globalThis, 'crypto', {value:webcrypto, configurable:true});

test('creates short-lived pairing invitation with a strong random bearer credential', async () => {
  const {publicKey} = generateKeyPairSync('ed25519');
  const publicKeySpki = publicKey.export({format:'der',type:'spki'}).toString('base64');
  const invite = await createMeshPairingInvitation('device-A',publicKeySpki,10_000);
  assert.equal(invite.version,1);
  assert.equal(invite.deviceId,'device-A');
  assert.match(invite.invitationId,/^[A-Za-z0-9_-]{43}$/);
  assert.equal('bearerToken' in invite,false);
  assert.equal(invite.expiresAt - invite.issuedAt,15*60*1000);
  assert.deepEqual(await parseMeshPairingInvitation(JSON.stringify(invite),10_001),invite);
});

test('rejects expired, malformed, overlong and invalid-key pairing invitations', async () => {
  const {publicKey} = generateKeyPairSync('ed25519');
  const publicKeySpki = publicKey.export({format:'der',type:'spki'}).toString('base64');
  const invite = await createMeshPairingInvitation('device-A',publicKeySpki,10_000);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify(invite),invite.expiresAt),/منقضی/);
  await assert.rejects(parseMeshPairingInvitation('{broken',10_001),/قابل‌خواندن/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,deviceId:'../bad'}),10_001),/فیلدها/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,publicKeySpki:'bm90LWEtcHVibGljLWtleQ=='}),10_001),/کلید عمومی/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,invitationId:'short'}),10_001),/فیلدها/);
  await assert.rejects(parseMeshPairingInvitation(JSON.stringify({...invite,expiresAt:invite.issuedAt+60*60*1000}),10_001),/منقضی/);
});
