import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { closeHesabDatabase, openHesabDatabase } from './db';
import { fingerprintMeshPublicKey, getOrCreateMeshSigningIdentity, rotateMeshSigningIdentity } from './meshDeviceIdentity';

test('persists a non-extractable Ed25519 key and signs requests verifiable by the mesh node', async () => {
  const identity = await getOrCreateMeshSigningIdentity('device-A');
  const again = await getOrCreateMeshSigningIdentity('device-A');
  assert.equal(again.publicKeySpki, identity.publicKeySpki);
  const db = await openHesabDatabase();
  const stored = await db.workspaceMeta.get('mesh.ed25519.identity.v1');
  const value = stored?.value as {privateKey:CryptoKey};
  assert.equal(value.privateKey.extractable, false);

  const body = JSON.stringify({to:'device-B',id:'message-1',ciphertext:'opaque'});
  const headers = await identity.signRequest('POST','/enqueue',body);
  const bodyHash = createHash('sha256').update(body).digest('hex');
  const canonical = ['POST','/enqueue',headers['X-Mesh-Timestamp'],headers['X-Mesh-Nonce'],bodyHash].join('\n');
  const publicKey = createPublicKey({key:Buffer.from(identity.publicKeySpki,'base64'),format:'der',type:'spki'});
  assert.equal(verify(null,Buffer.from(canonical),publicKey,Buffer.from(headers['X-Mesh-Signature'],'base64')),true);
  const fingerprint = await fingerprintMeshPublicKey(identity.publicKeySpki);
  assert.equal(fingerprint,await fingerprintMeshPublicKey(again.publicKeySpki));
  const rotated = await rotateMeshSigningIdentity('device-A');
  assert.notEqual(rotated.publicKeySpki,identity.publicKeySpki);
  assert.notEqual(await fingerprintMeshPublicKey(rotated.publicKeySpki),fingerprint);
  closeHesabDatabase();
});
