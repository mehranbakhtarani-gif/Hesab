import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchesPeerConflictOriginSnapshot,
  validatePeerConflictResolutionPacket,
} from './peerConflictResolutionProtocol';
import { createPeerConflictResolutionOperationId } from './peerConflictRecovery';

const origin = [{ id: 'invoice-1', amount: 120 }];
const resolver = [{ id: 'invoice-1', amount: 100 }];
const packet = {
  type: 'CONFLICT_RESOLUTION' as const,
  fromDeviceId: 'device-resolver',
  fromName: 'Resolver',
  sentAt: '2026-12-23T12:00:00.000Z',
  targetDeviceId: 'device-origin',
  conflictId: 'p2p-operation-original-operation-1',
  resolutionOperationId: createPeerConflictResolutionOperationId('p2p-operation-original-operation-1'),
  originalOperationId: 'original-operation-1',
  originalOriginDeviceId: 'device-origin',
  storageKey: 'invoices',
  originSnapshot: origin,
  resolverSnapshot: resolver,
  choice: 'local' as const,
  chosenPayload: resolver,
};

const validPayload = (key: string, value: unknown) =>
  key === 'invoices' && Array.isArray(value);

test('accepts a conflict resolution addressed to the authenticated original sender', () => {
  const validated = validatePeerConflictResolutionPacket(packet, 'device-resolver', 'device-origin', validPayload);
  assert.deepEqual(validated, packet);
  assert.equal(matchesPeerConflictOriginSnapshot(origin, packet), true);
});

test('rejects spoofed sender, wrong recipient, and wrong original origin', () => {
  assert.equal(validatePeerConflictResolutionPacket(packet, 'attacker', 'device-origin', validPayload), null);
  assert.equal(validatePeerConflictResolutionPacket(packet, 'device-resolver', 'other-device', validPayload), null);
  assert.equal(validatePeerConflictResolutionPacket({
    ...packet, originalOriginDeviceId: 'other-device',
  }, 'device-resolver', 'device-origin', validPayload), null);
});

test('rejects an operation ID that is not deterministic for the conflict', () => {
  assert.equal(validatePeerConflictResolutionPacket({
    ...packet, resolutionOperationId: 'random-operation',
  }, 'device-resolver', 'device-origin', validPayload), null);
});

test('rejects a chosen payload that does not match the explicit choice', () => {
  assert.equal(validatePeerConflictResolutionPacket({
    ...packet, chosenPayload: origin,
  }, 'device-resolver', 'device-origin', validPayload), null);
  assert.equal(validatePeerConflictResolutionPacket({
    ...packet, choice: 'remote', chosenPayload: resolver,
  }, 'device-resolver', 'device-origin', validPayload), null);
});

test('rejects invalid domain payloads and stale origin snapshots', () => {
  assert.equal(validatePeerConflictResolutionPacket({
    ...packet, storageKey: 'unsupported',
  }, 'device-resolver', 'device-origin', validPayload), null);
  assert.equal(matchesPeerConflictOriginSnapshot([{ id: 'invoice-1', amount: 125 }], packet), false);
});


test('rejects a packet whose stable resolution ID differs from the transport envelope', () => {
  assert.equal(validatePeerConflictResolutionPacket(
    packet,
    'device-resolver',
    'device-origin',
    validPayload,
    'different-transport-operation',
  ), null);
});
