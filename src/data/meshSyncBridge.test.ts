import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshSyncBridge } from './meshSyncBridge';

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
  const envelope = format === 'hesab-sync-ack-encrypted'\n    ? { format, sourceDeviceId: 'device-A', targetDeviceId: 'device-B' }\n    : { format, sourceDeviceId: 'device-B', targetDeviceId: 'device-A' };
  const bridge = new MeshSyncBridge({
    inbox: async () => [{ id: 'm1', to: 'device-A', ciphertext: JSON.stringify(envelope) }],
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
    inbox: async () => [{id:'m2',to:'device-A',ciphertext:'not-json'}],
    removeAfterApply: async (_to,id) => { h.removed.push(id); },
    enqueue: async () => {},
  } as never, 'a sufficiently long passphrase', 'device-A');
  assert.deepEqual(await bridge.poll(), {applied:0, failed:1});
  assert.deepEqual(h.removed, []);
});
