import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshSyncBridge } from './meshSyncBridge';
import type { SyncBatch } from './syncProtocol';

const identity = { workspaceId: 'workspace-1', deviceId: 'device-A' };
const batch = {
  format: 'hesab-sync-v1', protocolVersion: 1, workspaceId: 'workspace-1',
  sourceDeviceId: 'device-B', targetDeviceId: 'device-A', createdAt: new Date().toISOString(),
  vectorClock: {}, operations: [],
};

function harness(format: string) {
  const removed: string[] = [];
  const enqueued: Array<{to:string; envelope:unknown}> = [];
  let received = 0, acknowledged = 0;
  const envelope = format === 'hesab-sync-ack-encrypted'
    ? { format, sourceDeviceId: 'device-A', targetDeviceId: 'device-B' }
    : { format, sourceDeviceId: 'device-B', targetDeviceId: 'device-A' };
  const bridge = new MeshSyncBridge({
    inbox: async () => [{ id: 'm1', to: 'device-A', senderDeviceId: 'device-B', ciphertext: JSON.stringify(envelope) }],
    removeAfterApply: async (_to: string, id: string) => { removed.push(id); },
    enqueue: async (to: string, _id: string, value: unknown) => { enqueued.push({to, envelope:value}); },
  } as never, 'a sufficiently long passphrase', 'device-A', {
    identity: async () => identity,
    decryptBatch: async () => batch as never,
    receiveBatch: async () => { received++; },
    createAcknowledgement: (() => ({ sourceDeviceId:'device-A' })) as never,
    encryptAcknowledgement: async (value) => value as never,
    decryptAcknowledgement: async () => ({ sourceDeviceId:'device-A', targetDeviceId:'device-B' }) as never,
    acknowledgeReceipt: async () => { acknowledged++; },
    makeId: () => 'ack-123456',
  });
  return { bridge, removed, enqueued, get received(){return received;}, get acknowledged(){return acknowledged;} };
}

test('encrypted batch is durably staged, acknowledged to its sender, then removed', async () => {
  const h = harness('hesab-sync-encrypted');
  assert.deepEqual(await h.bridge.poll(), {applied:1, failed:0});
  assert.equal(h.received, 1);
  assert.equal(h.enqueued[0]?.to, 'device-B');
  assert.deepEqual(h.removed, ['m1']);
});

test('encrypted ACK updates the durable outbox receipt before removing the message', async () => {
  const h = harness('hesab-sync-ack-encrypted');
  assert.deepEqual(await h.bridge.poll(), {applied:1, failed:0});
  assert.equal(h.acknowledged, 1);
  assert.deepEqual(h.removed, ['m1']);
});

test('failed processing retains the mailbox message for retry', async () => {
  const h = harness('hesab-sync-encrypted');
  const bridge = new MeshSyncBridge({
    inbox: async () => [{id:'m2',to:'device-A',senderDeviceId:'device-B',ciphertext:'not-json'}],
    removeAfterApply: async (_to: string, id: string) => { h.removed.push(id); },
    enqueue: async () => {},
  } as never, 'a sufficiently long passphrase', 'device-A');
  assert.deepEqual(await bridge.poll(), {applied:0, failed:1});
  assert.deepEqual(h.removed, []);
});

test('sendPending encrypts and queues pending operations before marking them sent', async () => {
  const calls: string[] = [];
  const outgoingBatch = {...batch, sourceDeviceId:'device-A', targetDeviceId:'device-B', operations:[{operationId:'op-1'}]} as never;
  const bridge = new MeshSyncBridge({
    inbox: async () => [], removeAfterApply: async () => {},
    enqueue: async (to: string, id: string, value: unknown) => { calls.push('enqueue:' + to + ':' + id); assert.deepEqual(value, {format:'encrypted-test'}); },
  } as never, 'a sufficiently long passphrase', 'device-A', {
    identity: async () => identity, prepareBatch: async () => outgoingBatch,
    encryptBatch: async () => ({format:'encrypted-test'}) as never,
    markSent: async (to: string, ids: string[]) => { calls.push('sent:' + to + ':' + ids.join(',')); return ids.length; },
    markFailed: async () => 0, makeId: () => 'out-123456',
  });
  assert.equal(await bridge.sendPending('device-B'), 1);
  assert.deepEqual(calls, ['enqueue:device-B:out-123456', 'sent:device-B:op-1']);
});

test('sendPending keeps failed transfers retryable in the durable outbox', async () => {
  let failed = '';
  const bridge = new MeshSyncBridge({ inbox: async () => [], removeAfterApply: async () => {}, enqueue: async () => { throw new Error('offline'); } } as never, 'a sufficiently long passphrase', 'device-A', {
    identity: async () => identity,
    prepareBatch: async () => ({...batch, sourceDeviceId:'device-A', targetDeviceId:'device-B', operations:[{operationId:'op-2'}]}) as never,
    encryptBatch: async () => ({format:'encrypted-test'}) as never, markSent: async () => 0,
    markFailed: async (ids: string[], reason: string) => { failed = ids.join(',') + ':' + reason; return 1; },
  });
  await assert.rejects(() => bridge.sendPending('device-B'), /offline/);
  assert.equal(failed, 'op-2:offline');
});
test('syncRound fans out one durable outbox batch to every peer in a three-device mesh', async () => {
  const targets: string[] = [];
  const sentTo: string[] = [];
  let id = 0;
  const bridge = new MeshSyncBridge({
    inbox: async () => [], removeAfterApply: async () => {},
    enqueue: async (to: string) => { targets.push(to); },
  } as never, 'a sufficiently long passphrase', 'device-A', {
    identity: async () => identity,
    prepareBatch: async (to: string, _limit?: number, _peers?: string[]): Promise<SyncBatch> => ({
      ...batch, sourceDeviceId:'device-A', targetDeviceId:to,
      operations:[{operationId:'op-' + to}],
    } as unknown as SyncBatch),
    encryptBatch: async () => ({format:'encrypted-test'}) as never,
    markSent: async (to: string) => { sentTo.push(to); return 1; },
    markFailed: async () => 0, makeId: () => 'out-' + (++id),
  });
  const result = await bridge.syncRound(['device-B', 'device-C']);
  assert.deepEqual(result, {received:{applied:0,failed:0},sent:{'device-B':1,'device-C':1},errors:{}});
  assert.deepEqual(targets, ['device-B','device-C']);
  assert.deepEqual(sentTo, ['device-B','device-C']);
});
test('middle device forwards a relay packet unchanged without acknowledging final delivery', async () => {
  const relay = {
    format:'hesab-mesh-relay-v1', originDeviceId:'device-A', targetDeviceId:'device-C',
    viaDeviceId:'device-B', hopCount:1, maxHops:2,
    payload:{format:'hesab-sync-encrypted', ciphertextB64:'end-to-end-ciphertext'},
  };
  const forwarded: Array<{to:string; value:unknown}> = [];
  const removed: string[] = [];
  const bridge = new MeshSyncBridge({
    inbox: async () => [{id:'relay-1',to:'device-B',senderDeviceId:'device-A',ciphertext:JSON.stringify(relay)}],
    removeAfterApply: async (_to:string,id:string) => {removed.push(id);},
    enqueue: async (to:string,_id:string,value:unknown) => {forwarded.push({to,value});},
  } as never,'a sufficiently long passphrase','device-B',{
    identity: async () => ({workspaceId:'workspace-1',deviceId:'device-B'}),
  });
  assert.deepEqual(await bridge.poll(),{applied:1,failed:0});
  assert.deepEqual(forwarded,[{to:'device-C',value:relay}]);
  assert.deepEqual(removed,['relay-1']);
});

test('final relay recipient validates the middle hop and stages the original sender batch', async () => {
  const relay = {
    format:'hesab-mesh-relay-v1', originDeviceId:'device-A', targetDeviceId:'device-C',
    viaDeviceId:'device-B', hopCount:1, maxHops:2,
    payload:{format:'hesab-sync-encrypted', ciphertextB64:'end-to-end-ciphertext'},
  };
  const forwarded: Array<{to:string; value:unknown}> = [];
  let received = 0;
  const finalBatch = {...batch,sourceDeviceId:'device-A',targetDeviceId:'device-C'};
  const bridge = new MeshSyncBridge({
    inbox: async () => [{id:'relay-2',to:'device-C',senderDeviceId:'device-B',ciphertext:JSON.stringify(relay)}],
    removeAfterApply: async () => {},
    enqueue: async (to:string,_id:string,value:unknown) => {forwarded.push({to,value});},
  } as never,'a sufficiently long passphrase','device-C',{
    identity: async () => ({workspaceId:'workspace-1',deviceId:'device-C'}),
    decryptBatch: async () => finalBatch as never,
    receiveBatch: async () => {received++;},
    createAcknowledgement: (() => ({sourceDeviceId:'device-A',targetDeviceId:'device-C'})) as never,
    encryptAcknowledgement: async (value) => value as never,
    makeId: () => 'ack-from-C',
  });
  assert.deepEqual(await bridge.poll(),{applied:1,failed:0});
  assert.equal(received,1);
  assert.equal(forwarded[0]?.to,'device-A');
});

test('relay node rejects a packet whose claimed origin differs from the signed sender', async () => {
  const relay = {
    format:'hesab-mesh-relay-v1', originDeviceId:'device-A', targetDeviceId:'device-C',
    viaDeviceId:'device-B', hopCount:1, maxHops:2,
    payload:{format:'hesab-sync-encrypted', ciphertextB64:'end-to-end-ciphertext'},
  };
  const forwarded: string[] = [];
  const bridge = new MeshSyncBridge({
    inbox: async () => [{id:'relay-3',to:'device-B',senderDeviceId:'device-X',ciphertext:JSON.stringify(relay)}],
    removeAfterApply: async () => {},
    enqueue: async (to:string) => {forwarded.push(to);},
  } as never,'a sufficiently long passphrase','device-B',{
    identity: async () => ({workspaceId:'workspace-1',deviceId:'device-B'}),
  });
  assert.deepEqual(await bridge.poll(),{applied:0,failed:1});
  assert.deepEqual(forwarded,[]);
});

test('origin device accepts an encrypted final ACK routed back through the same relay', async () => {
  const relay = {
    format:'hesab-mesh-relay-v1', originDeviceId:'device-C', targetDeviceId:'device-A',
    viaDeviceId:'device-B', hopCount:1, maxHops:2,
    payload:{format:'hesab-sync-ack-encrypted',sourceDeviceId:'device-A',targetDeviceId:'device-C'},
  };
  let acknowledged = 0;
  const bridge = new MeshSyncBridge({
    inbox: async () => [{id:'relay-ack',to:'device-A',senderDeviceId:'device-B',ciphertext:JSON.stringify(relay)}],
    removeAfterApply: async () => {},
    enqueue: async () => {},
  } as never,'a sufficiently long passphrase','device-A',{
    identity: async () => ({workspaceId:'workspace-1',deviceId:'device-A'}),
    decryptAcknowledgement: async () => ({sourceDeviceId:'device-A',targetDeviceId:'device-C'}) as never,
    acknowledgeReceipt: async () => {acknowledged++;},
  });
  assert.deepEqual(await bridge.poll(),{applied:1,failed:0});
  assert.equal(acknowledged,1);
});
