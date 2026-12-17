import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { atomicStoreMessage, readSpoolMessages } from './spool-store.mjs';
import { createPersistentReplayGuard, createPersistentRateLimiter } from './spool-store.mjs';
import { createSpoolBackup, restoreSpoolBackup } from './spool-backup.mjs';

function temp() { return mkdtempSync(join(tmpdir(),'hesab-mesh-backup-')); }

test('spool backup restores queued messages and persistent replay history idempotently', () => {
  const root = temp(), restored = temp(), backupDir = temp();
  try {
    atomicStoreMessage(join(root,'device-A'),'message-1.json',JSON.stringify({
      id:'message-1',to:'device-A',senderDeviceId:'device-B',ciphertext:'encrypted-payload',
    }));
    const accept = createPersistentReplayGuard(join(root,'.replay'),{cleanupIntervalMs:0});\n    const allow = createPersistentRateLimiter(join(root,'.replay'),{limit:1});\n    assert.equal(allow('device-B',Date.now()),true);
    assert.equal(accept('device-B','nonce-restore',Date.now()),true);
    const backupPath = join(backupDir,'spool.backup.json');
    const created = createSpoolBackup(root,backupPath);
    assert.equal(created.fileCount,3);
    assert.throws(() => createSpoolBackup(root,backupPath),/EEXIST/);
    assert.equal(restoreSpoolBackup(backupPath,restored).restored,3);
    assert.deepEqual(readSpoolMessages(join(restored,'device-A')),readSpoolMessages(join(root,'device-A')));
    const afterRestart = createPersistentReplayGuard(join(restored,'.replay'),{cleanupIntervalMs:0});
    assert.equal(afterRestart('device-B','nonce-restore',Date.now()),false);\n    const rateLimitAfterRestart = createPersistentRateLimiter(join(restored,'.replay'),{limit:1});\n    assert.equal(rateLimitAfterRestart('device-B',Date.now()),false);
    assert.equal(restoreSpoolBackup(backupPath,restored).restored,2);
  } finally {
    rmSync(root,{recursive:true,force:true});
    rmSync(restored,{recursive:true,force:true});
    rmSync(backupDir,{recursive:true,force:true});
  }
});

test('restore rejects checksum tampering and path traversal before writing', () => {
  const root = temp(), backupDir = temp();
  try {
    const backupPath = join(backupDir,'tampered.json');
    writeFileSync(backupPath,JSON.stringify({format:'hesab-mesh-spool-backup-v1',files:[
      {path:'../escape.json',sha256:'0'.repeat(64),contentBase64:Buffer.from('x').toString('base64')},
    ]}));
    assert.throws(() => restoreSpoolBackup(backupPath,root),/path/);
    assert.equal(readSpoolMessages(join(root,'device-A')).length,0);
  } finally {
    rmSync(root,{recursive:true,force:true});
    rmSync(backupDir,{recursive:true,force:true});
  }
});

test('backup rejects content changed after the snapshot when restoring', () => {
  const root = temp(), restored = temp(), backupDir = temp();
  try {
    atomicStoreMessage(join(root,'device-A'),'message-2.json',JSON.stringify({
      id:'message-2',to:'device-A',senderDeviceId:'device-B',ciphertext:'encrypted',
    }));
    const backupPath = join(backupDir,'spool.json');
    createSpoolBackup(root,backupPath);
    const doc = JSON.parse(readFileSync(backupPath,'utf8'));
    doc.files[0].contentBase64 = Buffer.from('tampered').toString('base64');
    writeFileSync(backupPath,JSON.stringify(doc));
    assert.throws(() => restoreSpoolBackup(backupPath,restored),/checksum/);
  } finally {
    rmSync(root,{recursive:true,force:true});
    rmSync(restored,{recursive:true,force:true});
    rmSync(backupDir,{recursive:true,force:true});
  }
});
