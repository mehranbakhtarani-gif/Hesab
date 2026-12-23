import type { MeshDeltaPacket } from './indexedDbVault';
import { createPeerConflictResolutionOperationId } from './peerConflictRecovery';

export interface PeerConflictResolutionPacket extends MeshDeltaPacket {
  type: 'CONFLICT_RESOLUTION';
  fromDeviceId: string;
  targetDeviceId: string;
  conflictId: string;
  resolutionOperationId: string;
  originalOperationId: string | null;
  originalOriginDeviceId: string;
  storageKey: string;
  /** Snapshot originally sent by the device whose record is being updated. */
  originSnapshot: unknown;
  /** Snapshot held by the device where the conflict was reviewed. */
  resolverSnapshot: unknown;
  choice: 'local' | 'remote';
  chosenPayload: unknown;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? String(value);
}

/**
 * Validate the protocol envelope against the authenticated WebRTC peer and
 * the receiving device. Payload-schema validation remains domain-owned.
 */
export function validatePeerConflictResolutionPacket(
  value: unknown,
  authenticatedSenderId: string,
  localDeviceId: string,
  isPayloadValid: (storageKey: string, payload: unknown) => boolean,
  transportOperationId?: string,
): PeerConflictResolutionPacket | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const packet = value as Partial<PeerConflictResolutionPacket>;
  if (packet.type !== 'CONFLICT_RESOLUTION' ||
      typeof packet.fromDeviceId !== 'string' ||
      packet.fromDeviceId !== authenticatedSenderId ||
      packet.fromDeviceId === localDeviceId ||
      packet.targetDeviceId !== localDeviceId ||
      packet.originalOriginDeviceId !== localDeviceId ||
      typeof packet.conflictId !== 'string' || !packet.conflictId.trim() ||
      packet.resolutionOperationId !== createPeerConflictResolutionOperationId(packet.conflictId) ||
      (transportOperationId !== undefined && packet.resolutionOperationId !== transportOperationId) ||
      !(packet.originalOperationId === null || (typeof packet.originalOperationId === 'string' && packet.originalOperationId.length > 0)) ||
      (typeof packet.originalOperationId === 'string' && packet.conflictId !== `p2p-operation-${packet.originalOperationId}`) ||
      typeof packet.storageKey !== 'string' || !packet.storageKey ||
      (packet.choice !== 'local' && packet.choice !== 'remote') ||
      !isPayloadValid(packet.storageKey, packet.originSnapshot) ||
      !isPayloadValid(packet.storageKey, packet.resolverSnapshot) ||
      !isPayloadValid(packet.storageKey, packet.chosenPayload)) {
    return null;
  }

  const expectedChosen = packet.choice === 'local' ? packet.resolverSnapshot : packet.originSnapshot;
  if (stableJson(packet.chosenPayload) !== stableJson(expectedChosen)) return null;
  return packet as PeerConflictResolutionPacket;
}

/** The original sender may apply a resolution only if its source snapshot is unchanged. */
export function matchesPeerConflictOriginSnapshot(
  currentPayload: unknown,
  packet: PeerConflictResolutionPacket,
): boolean {
  return stableJson(currentPayload) === stableJson(packet.originSnapshot);
}
