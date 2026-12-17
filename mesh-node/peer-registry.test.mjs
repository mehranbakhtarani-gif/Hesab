import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { installPeerCredentials, readPeerRegistry, revokePeerCredentials } from './peer-registry.mjs';

function fixture() {
  const directory = mkdtempSync(join(tmpdir(),'hesab-peer-registry-'));
  const {publicKey} = generateKeyPairSync('ed25519');
  return {
    directory,
    path:join(directory,'peers.json'),
    credentials:{token:'t'.repeat(48),publicKeySpki:publicKey.export({format:'der',type:'spki'}).toString('base64')},
  };
}

test('peer credential installation commits token and public key together and survives reload', () => {
  const f = fixture();
  try {
    const installed = installPeerCredentials(f.path,'device-B',f.credentials);
    assert.deepEqual(Object.keys(installed.peers),['device-B']);
    assert.equal(installed.peers['device-B'].token,f.credentials.token);
    assert.equal(installed.peers['device-B'].publicKeySpki,f.credentials.publicKeySpki);
    const reloaded = readPeerRegistry(f.path);
    assert.deepEqual(reloaded,installed);
    assert.equal(statSync(f.path).mode & 0o777,0o600);
    assert.deepEqual(JSON.parse(readFileSync(f.path,'utf8')),installed);
  } finally { rmSync(f.directory,{recursive:true,force:true}); }
});

test('invalid credentials never replace an existing valid peer registry', () => {
  const f = fixture();
  try {
    installPeerCredentials(f.path,'device-B',f.credentials);
    const before = readFileSync(f.path,'utf8');
    assert.throws(() => installPeerCredentials(f.path,'device-C',{token:'short',publicKeySpki:f.credentials.publicKeySpki}));
    assert.equal(readFileSync(f.path,'utf8'),before);
  } finally { rmSync(f.directory,{recursive:true,force:true}); }
});

test('revocation removes token and public key together and is idempotent', () => {
  const f = fixture();
  try {
    installPeerCredentials(f.path,'device-B',f.credentials);
    const revoked = revokePeerCredentials(f.path,'device-B');
    assert.deepEqual(revoked.peers,{});
    assert.deepEqual(revokePeerCredentials(f.path,'device-B'),revoked);
    assert.deepEqual(readPeerRegistry(f.path),revoked);
  } finally { rmSync(f.directory,{recursive:true,force:true}); }
});

test('corrupt registry fails closed rather than returning an empty allowlist', async () => {
  const f = fixture();
  try {
    installPeerCredentials(f.path,'device-B',f.credentials);
    const {writeFileSync} = await import('node:fs');
    writeFileSync(f.path,'{broken');
    assert.throws(() => readPeerRegistry(f.path),/refusing to start/);
  } finally { rmSync(f.directory,{recursive:true,force:true}); }
});
