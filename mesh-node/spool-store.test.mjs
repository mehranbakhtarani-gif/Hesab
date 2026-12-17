import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  atomicStoreMessage, cleanupOrphanTempFiles, compactSpoolMessages, createPersistentPairingChallengeGuard, createPersistentReplayGuard, createPersistentRateLimiter, createRateLimiter, getSpoolUsage,
  positiveInteger, readSpoolMessages, removeSpoolMessage,
} from './spool-store.mjs';

function temporaryDirectory() { return mkdtempSync(join(tmpdir(),'hesab-mesh-spool-')); }

test('spool writes are atomic, private, immutable and idempotent', () => {
  const directory = temporaryDirectory();
  try {
    const record = JSON.stringify({id:'m1',to:'device-B',senderDeviceId:'device-A',ciphertext:'opaque'});
    assert.equal(atomicStoreMessage(directory,'m1.json',record),'created');
    assert.equal(atomicStoreMessage(directory,'m1.json',record),'duplicate');
    assert.equal(atomicStoreMessage(directory,'m1.json',record+' '),'conflict');
    assert.equal(readFileSync(join(directory,'m1.json'),'utf8'),record);
    assert.equal(statSync(join(directory,'m1.json')).mode & 0o777,0o600);
    assert.deepEqual(readdirSync(directory),['m1.json']);
    assert.deepEqual(getSpoolUsage(directory),{messages:1,bytes:Buffer.byteLength(record)});
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('spool inbox validates records and durable removal is idempotent', () => {
  const directory = temporaryDirectory();
  try {
    const record = JSON.stringify({id:'m2',to:'device-B',senderDeviceId:'device-A',ciphertext:'opaque'});
    atomicStoreMessage(directory,'m2.json',record);
    assert.deepEqual(readSpoolMessages(directory),[JSON.parse(record)]);
    removeSpoolMessage(directory,'m2.json');
    removeSpoolMessage(directory,'m2.json');
    assert.deepEqual(getSpoolUsage(directory),{messages:0,bytes:0});
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('per-sender rate limiter is isolated and resets after its window', () => {
  const allow = createRateLimiter({limit:2,windowMs:100});
  assert.equal(allow('device-A',1000),true);
  assert.equal(allow('device-A',1010),true);
  assert.equal(allow('device-A',1020),false);
  assert.equal(allow('device-B',1020),true);
  assert.equal(allow('device-A',1101),true);
});

test('positive configuration values are bounded and invalid values use safe defaults', () => {
  assert.equal(positiveInteger('10',5,20),10);
  assert.equal(positiveInteger('-1',5,20),5);
  assert.equal(positiveInteger('999',5,20),5);
  assert.equal(positiveInteger('1.5',5,20),5);
});

test('persistent replay guard rejects a nonce after process recreation and expires it safely', () => {
  const directory = temporaryDirectory();
  try {
    const firstProcess = createPersistentReplayGuard(directory,{ttlMs:1000,maxEntries:10,cleanupIntervalMs:0});
    assert.equal(firstProcess('device-A','nonce-one',1000,1000),true);
    const restartedProcess = createPersistentReplayGuard(directory,{ttlMs:1000,maxEntries:10,cleanupIntervalMs:0});
    assert.equal(restartedProcess('device-A','nonce-one',1001,1001),false);
    assert.equal(restartedProcess('device-B','nonce-one',1001,1001),true);
    assert.equal(restartedProcess('device-A','nonce-one',2000,2000),true);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('persistent replay guard fails closed at its configured capacity', () => {
  const directory = temporaryDirectory();
  try {
    const accept = createPersistentReplayGuard(directory,{maxEntries:1,cleanupIntervalMs:0});
    assert.equal(accept('device-A','nonce-one',1000,1000),true);
    let capacityError = false;
    try { accept('device-A','nonce-two',1000,1000); }
    catch (error) { capacityError = error instanceof Error && error.message.includes('capacity'); }
    assert.equal(capacityError,true);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('startup recovery removes orphaned temporary files but preserves committed messages', () => {
  const root = temporaryDirectory();
  try {
    const deviceDirectory = join(root,'device-A');
    const replayDirectory = join(root,'.replay');
    mkdirSync(deviceDirectory);
    mkdirSync(replayDirectory);
    const committed = JSON.stringify({id:'m3',to:'device-A',senderDeviceId:'device-B',ciphertext:'opaque'});
    atomicStoreMessage(deviceDirectory,'m3.json',committed);
    writeFileSync(join(deviceDirectory,'.tmp-interrupted'),'partial');
    writeFileSync(join(replayDirectory,'.tmp-preserve'),'marker');
    assert.equal(cleanupOrphanTempFiles(root),1);
    assert.deepEqual(readdirSync(deviceDirectory),['m3.json']);
    assert.equal(readdirSync(replayDirectory).includes('.tmp-preserve'),true);
  } finally { rmSync(root,{recursive:true,force:true}); }
});


test('persistent per-sender rate limits survive process restart and expire by window', () => {
  const directory = temporaryDirectory();
  try {
    const firstProcess = createPersistentRateLimiter(directory,{limit:2,windowMs:100});
    assert.equal(firstProcess('device-A',1000),true);
    assert.equal(firstProcess('device-A',1010),true);
    assert.equal(firstProcess('device-A',1020),false);
    const restartedProcess = createPersistentRateLimiter(directory,{limit:2,windowMs:100});
    assert.equal(restartedProcess('device-A',1030),false);
    assert.equal(restartedProcess('device-B',1030),true);
    assert.equal(restartedProcess('device-A',1111),true);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('persistent rate-limit state is private and backup-compatible', () => {
  const directory = temporaryDirectory();
  try {
    const allow = createPersistentRateLimiter(directory,{limit:1});
    assert.equal(allow('device-A',2000),true);
    const name = readdirSync(directory).find(file => file.startsWith('rate-'));
    assert.match(name,/^rate-[a-f0-9]{64}\.json$/);
    assert.equal(statSync(join(directory,name)).mode & 0o777,0o600);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});


test('persistent pairing challenge guard consumes an invitation only once across restarts', () => {
  const directory = temporaryDirectory();
  try {
    const invitationId = 'A'.repeat(43);
    const firstProcess = createPersistentPairingChallengeGuard(directory);
    assert.equal(firstProcess(invitationId,5000,1000),true);
    const restartedProcess = createPersistentPairingChallengeGuard(directory);
    assert.equal(restartedProcess(invitationId,5000,1001),false);
    assert.equal(restartedProcess('short',5000,1001),false);
    assert.equal(restartedProcess('B'.repeat(43),1000,1001),false);
    assert.equal(restartedProcess('B'.repeat(43),5000,1001),true);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('persistent pairing challenge guard fails closed at capacity and reclaims expired IDs', () => {
  const directory = temporaryDirectory();
  try {
    const consume = createPersistentPairingChallengeGuard(directory,{maxEntries:1});
    assert.equal(consume('A'.repeat(43),1500,1000),true);
    assert.throws(() => consume('B'.repeat(43),2500,1000),/capacity/);
    assert.equal(consume('B'.repeat(43),2500,1500),true);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('spool compaction removes expired and over-limit records but preserves recent messages', () => {
  const directory = temporaryDirectory();
  try {
    const now = 10_000_000;
    for (const id of ['old','recent-1','recent-2']) {
      const record = JSON.stringify({id,to:'device-A',senderDeviceId:'device-B',ciphertext:'opaque'});
      atomicStoreMessage(directory,id+'.json',record);
    }
    const old = join(directory,'old.json');
    const recent1 = join(directory,'recent-1.json');
    const recent2 = join(directory,'recent-2.json');
    utimesSync(old,(now-5000)/1000,(now-5000)/1000);
    utimesSync(recent1,(now-1000)/1000,(now-1000)/1000);
    utimesSync(recent2,(now-500)/1000,(now-500)/1000);
    assert.deepEqual(compactSpoolMessages(directory,{retentionMs:2000,maxMessages:10,now}),{removed:1,remaining:2});
    assert.deepEqual(compactSpoolMessages(directory,{retentionMs:2000,maxMessages:1,now}),{removed:1,remaining:1});
    assert.deepEqual(readdirSync(directory),['recent-2.json']);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

test('spool compaction rejects invalid retention configuration', () => {
  const directory = temporaryDirectory();
  try {
    assert.throws(()=>compactSpoolMessages(directory,{retentionMs:0}),/configuration/);
    assert.throws(()=>compactSpoolMessages(directory,{retentionMs:1000,maxMessages:0}),/configuration/);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});
