import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { readPairingChallenge, removePairingChallenge, savePairingChallenge } from './pairing-challenge-store.mjs';

test('stores a short-lived public challenge durably and rejects duplicate registration',()=>{
  const directory=mkdtempSync(join(tmpdir(),'hesab-pair-challenge-'));
  try {
    const {publicKey}=generateKeyPairSync('ed25519');
    const invitation={version:1,deviceId:'device-A',publicKeySpki:publicKey.export({format:'der',type:'spki'}).toString('base64'),
      invitationId:Buffer.alloc(32,5).toString('base64url'),issuedAt:1000,expiresAt:901000};
    const stored=savePairingChallenge(directory,invitation,'device-A',2000);
    assert.deepEqual(stored,invitation);
    assert.deepEqual(readPairingChallenge(directory,invitation.invitationId,'device-A',3000),invitation);
    assert.equal(statSync(join(directory,Object.keys({})[0]||'missing')).isFile(),false);
    assert.throws(()=>savePairingChallenge(directory,invitation,'device-A',3000),/already registered/);
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('rejects challenges for another device, expired challenges and bearer-bearing fields',()=>{
  const directory=mkdtempSync(join(tmpdir(),'hesab-pair-invalid-'));
  try {
    const {publicKey}=generateKeyPairSync('ed25519');
    const invitation={version:1,deviceId:'device-A',publicKeySpki:publicKey.export({format:'der',type:'spki'}).toString('base64'),
      invitationId:Buffer.alloc(32,6).toString('base64url'),issuedAt:1000,expiresAt:901000};
    assert.throws(()=>savePairingChallenge(directory,invitation,'device-B',2000),/Invalid or expired/);
    assert.throws(()=>savePairingChallenge(directory,invitation,'device-A',901000),/Invalid or expired/);
    assert.throws(()=>savePairingChallenge(directory,{...invitation,bearerToken:'secret'},'device-A',2000),/Invalid or expired/);
    assert.equal(readPairingChallenge(directory,invitation.invitationId,'device-A',901000),null);
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('removes a registered challenge idempotently',()=>{
  const directory=mkdtempSync(join(tmpdir(),'hesab-pair-remove-'));
  try {
    const {publicKey}=generateKeyPairSync('ed25519');
    const invitation={version:1,deviceId:'device-A',publicKeySpki:publicKey.export({format:'der',type:'spki'}).toString('base64'),
      invitationId:Buffer.alloc(32,7).toString('base64url'),issuedAt:1000,expiresAt:901000};
    savePairingChallenge(directory,invitation,'device-A',2000);
    assert.equal(removePairingChallenge(directory,invitation.invitationId),true);
    assert.equal(removePairingChallenge(directory,invitation.invitationId),false);
    assert.equal(readPairingChallenge(directory,invitation.invitationId,'device-A',3000),null);
  } finally {rmSync(directory,{recursive:true,force:true});}
});
