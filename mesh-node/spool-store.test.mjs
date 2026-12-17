import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  atomicStoreMessage, createRateLimiter, getSpoolUsage,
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
