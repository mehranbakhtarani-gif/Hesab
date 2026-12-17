import {
  acknowledgeSyncReceipt,
  getOrCreateSyncIdentity,
  getLocalSyncVectorClock,
  markSyncBatchSent,
  markSyncBatchFailed,
  prepareSyncBatch,
  receiveSyncBatch,
  type HesabSyncIdentity,
} from './workspaceRepository';
import {
  HesabPeerSyncTransport,
  type PeerSyncCallbacks,
  type PeerSyncStatus,
} from './peerSyncTransport';
import type { SyncAcknowledgement, SyncBatch } from './syncProtocol';

export interface HesabSyncCoordinatorCallbacks {
  onStatus(status: PeerSyncStatus, peerId?: string, detail?: string): void;
  onBatchReceived?(summary: { accepted: number; duplicates: number; conflicts: number; ready: number }, peerId: string): void;
  onReceiptReceived?(summary: { acknowledged: number; completed: number }, peerId: string): void;
  onError?(message: string, peerId?: string): void;
}

export interface HesabSyncCoordinator {
  identity: HesabSyncIdentity;
  start(): void;
  connect(peerDeviceId: string): void;
  syncNow(peerDeviceId: string, requiredPeerIds?: string[]): Promise<number>;
  getConnectedPeerIds(): string[];
  disconnect(peerDeviceId: string): void;
  destroy(): void;
}

/** Wires encrypted PeerJS transport to the durable IndexedDB outbox and inbox. */
export async function createHesabSyncCoordinator(
  passphrase: string,
  callbacks: HesabSyncCoordinatorCallbacks,
): Promise<HesabSyncCoordinator> {
  const identity = await getOrCreateSyncIdentity();
  const transportCallbacks: PeerSyncCallbacks = {
    onStatus: callbacks.onStatus,
    onError: (message, peerId) => callbacks.onError?.(message, peerId),
    onBatch: async (batch: SyncBatch, peerId: string) => {
      const summary = await receiveSyncBatch(batch);
      callbacks.onBatchReceived?.(summary, peerId);
    },
    onReceipt: async (receipt: SyncAcknowledgement, peerId: string) => {
      const summary = await acknowledgeSyncReceipt(receipt);
      callbacks.onReceiptReceived?.(summary, peerId);
    },
    getVectorClock: getLocalSyncVectorClock,
  };
  const transport = new HesabPeerSyncTransport(identity, passphrase, transportCallbacks);
  return {
    identity,
    start: () => transport.start(),
    connect: (peerDeviceId) => transport.connect(peerDeviceId),
    syncNow: async (peerDeviceId, requiredPeerIds = [peerDeviceId]) => {
      const batch = await prepareSyncBatch(peerDeviceId, 50, requiredPeerIds);
      if (batch.operations.length === 0) return 0;
      const operationIds = batch.operations.map((item) => item.operationId);
      try {
        await transport.sendBatch(peerDeviceId, batch, async () => {
          await markSyncBatchSent(peerDeviceId, operationIds);
        });
        return batch.operations.length;
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        await markSyncBatchFailed(operationIds, detail);
        throw error;
      }
    },
    getConnectedPeerIds: () => transport.getConnectedPeerIds(),
    disconnect: (peerDeviceId) => transport.disconnect(peerDeviceId),
    destroy: () => transport.destroy(),
  };
}
