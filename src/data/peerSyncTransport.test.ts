import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import Peer, { type PeerOptions } from 'peerjs';
import { HesabPeerSyncTransport } from './peerSyncTransport';
import { createSyncHello, buildSyncBatch } from './syncProtocol';
import type { HesabSyncIdentity } from './workspaceRepository';

class FakeConnection extends EventEmitter {
  open = false;
  readonly sent: unknown[] = [];
  constructor(readonly peer: string) { super(); }
  send(message: unknown) {
    if (!this.open) throw new Error('connection is closed');
    this.sent.push(message);
  }
  close() { this.open = false; this.emit('close'); }
  openConnection() { this.open = true; this.emit('open'); }
  receive(message: unknown) { this.emit('data', message); }
}
class FakePeer extends EventEmitter {
  destroyed = false;
  open = true;
  constructor(readonly connection: FakeConnection) { super(); }
  connect(_peerId: string) { return this.connection; }
  destroy() { this.destroyed = true; }
}
const identity = { workspaceId: 'workspace-transport', deviceId: 'phone-transport' } as HesabSyncIdentity;
function createHarness() {
  const connection = new FakeConnection('laptop-transport');
  const peer = new FakePeer(connection);
  const statuses: string[] = [], errors: string[] = [], staged: string[] = [], receipts: string[] = [];
  const transport = new HesabPeerSyncTransport(identity, 'shared-pairing-secret-2026', {
    onStatus: status => statuses.push(status),
    onBatch: async (batch, peerId) => { staged.push(`${peerId}:${batch.operations.length}`); },
    onReceipt: async (receipt, peerId) => { receipts.push(`${peerId}:${receipt.operationIds.length}`); },
    getVectorClock: async () => ({ 'phone-transport': 2 }),
    onError: message => errors.push(message),
  }, {}, (() => peer as unknown as Peer) as (id: string, options: PeerOptions) => Peer);
  return { connection, peer, statuses, errors, staged, receipts, transport };
}
function makeBatch() {
  return buildSyncBatch({
    workspaceId: 'workspace-transport', sourceDeviceId: 'phone-transport',
    targetDeviceId: 'laptop-transport',
    outbox: [{
      operationId: 'transport-op-1', entityType: 'invoice', entityId: 'invoice-transport-1',
      operation: 'create', payload: { id: 'invoice-transport-1', total: 1200 },
      status: 'pending', createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z', retryCount: 0,
    }],
  });
}
async function flushAsyncHandlers() { await new Promise(resolve => setTimeout(resolve, 0)); }

test('PeerJS transport validates handshake and persists handoff before encrypted send', async () => {
  const h = createHarness();
  h.transport.start();
  h.peer.emit('open');
  h.transport.connect('laptop-transport');
  h.connection.openConnection();
  await flushAsyncHandlers();
  assert.equal((h.connection.sent[0] as { type: string }).type, 'hesab:hello');
  h.connection.receive({ type: 'hesab:hello', hello: createSyncHello({
    workspaceId: 'workspace-transport', deviceId: 'laptop-transport',
    vectorClock: { 'laptop-transport': 4 },
  }) });
  await flushAsyncHandlers();
  assert.ok(h.statuses.includes('online'));
  const events: string[] = [];
  await h.transport.sendBatch('laptop-transport', makeBatch(), async () => { events.push('durable-handoff'); });
  events.push((h.connection.sent.at(-1) as { type: string }).type);
  assert.deepEqual(events, ['durable-handoff', 'hesab:batch']);
  assert.deepEqual(h.transport.getConnectedPeerIds(), ['laptop-transport']);
  h.transport.destroy();
  assert.equal(h.peer.destroyed, true);
});

test('PeerJS transport keeps the durable handoff when the network send fails', async () => {
  const h = createHarness();
  h.transport.start();
  h.peer.emit('open');
  h.transport.connect('laptop-transport');
  h.connection.openConnection();
  await flushAsyncHandlers();
  h.connection.receive({ type: 'hesab:hello', hello: createSyncHello({
    workspaceId: 'workspace-transport', deviceId: 'laptop-transport', vectorClock: {},
  }) });
  await flushAsyncHandlers();

  const originalSend = h.connection.send.bind(h.connection);
  h.connection.send = (message: unknown) => {
    if ((message as { type?: string }).type === 'hesab:batch') throw new Error('simulated network failure');
    originalSend(message);
  };
  const events: string[] = [];
  await assert.rejects(
    h.transport.sendBatch('laptop-transport', makeBatch(), async () => { events.push('durable-handoff'); }),
    /simulated network failure/,
  );
  assert.deepEqual(events, ['durable-handoff']);
  h.transport.destroy();
});

test('PeerJS transport blocks sends before handshake and rejects a mismatched workspace hello', async () => {
  const h = createHarness();
  h.transport.start();
  h.peer.emit('open');
  h.transport.connect('laptop-transport');
  h.connection.openConnection();
  await flushAsyncHandlers();
  await assert.rejects(h.transport.sendBatch('laptop-transport', makeBatch()), /مذاکره پروتکل را تکمیل نکرده است/);
  h.connection.receive({ type: 'hesab:hello', hello: createSyncHello({
    workspaceId: 'different-workspace', deviceId: 'laptop-transport', vectorClock: {},
  }) });
  await flushAsyncHandlers();
  assert.ok(h.errors.length > 0);
  await assert.rejects(h.transport.sendBatch('laptop-transport', makeBatch()), /مذاکره پروتکل را تکمیل نکرده است/);
  h.transport.destroy();
});

// Ensure the fake Peer is started so its connection listener is registered.
test('PeerJS transport closes connections with invalid remote identifiers', () => {
  const h = createHarness();
  h.transport.start();
  const invalid = new FakeConnection('bad peer id');
  h.peer.emit('connection', invalid);
  assert.equal(invalid.open, false);
  assert.ok(h.errors.length > 0);
  h.transport.destroy();
});


class LinkedConnection extends EventEmitter {
  open = false;
  remote: LinkedConnection | null = null;
  constructor(readonly peer: string) { super(); }
  send(message: unknown) {
    if (!this.open || !this.remote?.open) throw new Error('linked connection is closed');
    this.remote.emit('data', message);
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
  openConnection() { this.open = true; this.emit('open'); }
}
class NetworkPeer extends EventEmitter {
  destroyed = false;
  open = false;
  constructor(readonly id: string, private readonly peers: Map<string, NetworkPeer>) { super(); }
  connect(remoteId: string) {
    const remote = this.peers.get(remoteId);
    if (!remote) throw new Error('remote peer not found');
    const localConnection = new LinkedConnection(remoteId);
    const remoteConnection = new LinkedConnection(this.id);
    localConnection.remote = remoteConnection;
    remoteConnection.remote = localConnection;
    remote.emit('connection', remoteConnection);
    // PeerJS emits the open event after connect() returns and the caller has
    // attached its listeners. Preserve that ordering in this in-memory network.
    queueMicrotask(() => {
      localConnection.openConnection();
      remoteConnection.openConnection();
    });
    return localConnection;
  }
  destroy() { this.destroyed = true; this.open = false; }
}
async function settleNetwork() {
  for (let index = 0; index < 8; index += 1) await new Promise(resolve => setTimeout(resolve, 0));
}
async function waitForNetworkCondition(predicate: () => boolean): Promise<boolean> {
  for (let index = 0; index < 150; index += 1) {
    if (predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  return predicate();
}

test('two independent PeerJS transports exchange encrypted batch and durable receipt over a simulated network', async () => {
  const peers = new Map<string, NetworkPeer>();
  const peerFactory = (id: string) => {
    const peer = new NetworkPeer(id, peers);
    peers.set(id, peer);
    return peer;
  };
  const receivedAtB: string[] = [];
  const receiptsAtA: string[] = [];
  const errors: string[] = [];
  const aPeer = peerFactory('phone-peer-a');
  const bPeer = peerFactory('laptop-peer-b');
  const transportA = new HesabPeerSyncTransport(
    { workspaceId: 'workspace-two-peer', deviceId: 'phone-peer-a' } as HesabSyncIdentity,
    'shared-two-peer-secret-2026',
    {
      onStatus: () => undefined,
      onBatch: async () => undefined,
      onReceipt: async (receipt) => { receiptsAtA.push(...receipt.operationIds); },
      getVectorClock: async () => ({ 'phone-peer-a': 1 }),
      onError: (message) => { errors.push(message); },
    },
    {},
    (() => aPeer as unknown as Peer) as (id: string, options: PeerOptions) => Peer,
  );
  const transportB = new HesabPeerSyncTransport(
    { workspaceId: 'workspace-two-peer', deviceId: 'laptop-peer-b' } as HesabSyncIdentity,
    'shared-two-peer-secret-2026',
    {
      onStatus: () => undefined,
      onBatch: async (batch) => { receivedAtB.push(...batch.operations.map(operation => operation.operationId)); },
      onReceipt: async () => undefined,
      getVectorClock: async () => ({ 'laptop-peer-b': 2 }),
      onError: (message) => { errors.push(message); },
    },
    {},
    (() => bPeer as unknown as Peer) as (id: string, options: PeerOptions) => Peer,
  );

  transportA.start();
  transportB.start();
  aPeer.open = true;
  bPeer.open = true;
  aPeer.emit('open');
  bPeer.emit('open');
  transportA.connect('laptop-peer-b');
  await settleNetwork();

  assert.deepEqual(transportA.getConnectedPeerIds(), ['laptop-peer-b']);
  assert.deepEqual(transportB.getConnectedPeerIds(), ['phone-peer-a']);
  const handoff: string[] = [];
  const batch = buildSyncBatch({
    workspaceId: 'workspace-two-peer',
    sourceDeviceId: 'phone-peer-a',
    targetDeviceId: 'laptop-peer-b',
    outbox: [{
      operationId: 'two-peer-operation-1',
      entityType: 'invoice',
      entityId: 'two-peer-invoice-1',
      operation: 'create',
      payload: { id: 'two-peer-invoice-1', total: 2500 },
      status: 'pending',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      retryCount: 0,
    }],
  });
  await transportA.sendBatch('laptop-peer-b', batch, async () => { handoff.push('persisted'); });
  const receiptArrived = await waitForNetworkCondition(() => receiptsAtA.length === 1 || errors.length > 0);
  assert.equal(receiptArrived, true, 'the simulated encrypted receipt should arrive or report a transport error');

  assert.deepEqual(handoff, ['persisted']);
  assert.deepEqual(receivedAtB, ['two-peer-operation-1']);
  assert.deepEqual(receiptsAtA, ['two-peer-operation-1']);
  assert.deepEqual(errors, []);
  transportA.destroy();
  transportB.destroy();
});

test('PeerJS transport requires a fresh handshake after disconnect and can resend the durable batch after reconnect', async () => {
  const first = new FakeConnection('laptop-transport');
  const second = new FakeConnection('laptop-transport');
  const connections = [first, second];
  const peer = new class extends EventEmitter {
    destroyed = false;
    open = true;
    connect(_peerId: string) {
      const connection = connections.shift();
      if (!connection) throw new Error('no simulated connection remains');
      return connection;
    }
    destroy() { this.destroyed = true; }
  }();
  const statuses: string[] = [];
  const errors: string[] = [];
  const transport = new HesabPeerSyncTransport(identity, 'shared-pairing-secret-2026', {
    onStatus: status => statuses.push(status),
    onBatch: async () => undefined,
    onReceipt: async () => undefined,
    getVectorClock: async () => ({ 'phone-transport': 3 }),
    onError: message => errors.push(message),
  }, {}, (() => peer as unknown as Peer) as (id: string, options: PeerOptions) => Peer);

  const helloFromLaptop = () => ({
    type: 'hesab:hello',
    hello: createSyncHello({
      workspaceId: 'workspace-transport',
      deviceId: 'laptop-transport',
      vectorClock: { 'laptop-transport': 5 },
    }),
  });

  transport.start();
  peer.emit('open');
  transport.connect('laptop-transport');
  first.openConnection();
  await flushAsyncHandlers();
  first.receive(helloFromLaptop());
  await flushAsyncHandlers();
  assert.ok(statuses.includes('online'));

  transport.disconnect('laptop-transport');
  assert.deepEqual(transport.getConnectedPeerIds(), []);

  transport.connect('laptop-transport');
  second.openConnection();
  await flushAsyncHandlers();
  await assert.rejects(
    transport.sendBatch('laptop-transport', makeBatch()),
    /مذاکره پروتکل را تکمیل نکرده است/,
  );

  second.receive(helloFromLaptop());
  await flushAsyncHandlers();
  const events: string[] = [];
  await transport.sendBatch('laptop-transport', makeBatch(), async () => {
    events.push('durable-handoff-reconfirmed');
  });
  assert.deepEqual(events, ['durable-handoff-reconfirmed']);
  assert.equal((second.sent.at(-1) as { type: string }).type, 'hesab:batch');
  assert.deepEqual(errors, []);
  transport.destroy();
});

