import { ensureLocalMeshIdentity, loadPairedPeersFromIdb } from './indexedDbVault';
import type { MeshDeltaPacket } from './indexedDbVault';
import {
  enqueuePeerOperation,
  listPendingPeerOperations,
  markPeerOperationAttempted,
  shouldRetryPeerOperation,
} from './peerOperationJournal';
import {
  getConnectedPeerDeviceIds,
  sendPeerOperationToDevice,
} from './webrtcPeerTransport';

/** Persist the packet before any network send; offline paired peers remain targets. */
export async function queueDurableMeshPacket(
  packet: MeshDeltaPacket,
  stableOperationId?: string,
): Promise<string | null> {
  const identity = await ensureLocalMeshIdentity();
  const originDeviceId = identity.deviceId;
  const durablePacket = { ...packet, fromDeviceId: originDeviceId };
  const peers = (await loadPairedPeersFromIdb()).filter((peer) => peer.status === 'paired');
  if (peers.length === 0) return null;
  if (peers.length > 2) {
    throw new Error('بیش از دو دستگاه همتای فعال ثبت شده است؛ سقف کل دستگاه‌های فضای کاری سه دستگاه است.');
  }
  const operationId = stableOperationId?.trim() || (globalThis.crypto?.randomUUID
    ? crypto.randomUUID()
    : '');
  if (!operationId) throw new Error('ساخت شناسه یکتای عملیات ممکن نشد.');
  await enqueuePeerOperation({
    id: operationId,
    originDeviceId,
    packet: durablePacket,
    targetDeviceIds: peers.map((peer) => peer.deviceId),
  });
  await flushDurableMeshOutbox();
  return operationId;
}

/** Send pending immutable operations to currently connected peers; ACK is handled separately. */
export async function flushDurableMeshOutbox(): Promise<number> {
  const connected = getConnectedPeerDeviceIds();
  let sent = 0;
  for (const peerDeviceId of connected) {
    const pending = await listPendingPeerOperations(peerDeviceId, 50);
    for (const operation of pending) {
      if (!shouldRetryPeerOperation(operation, peerDeviceId)) continue;
      await markPeerOperationAttempted(operation.id, peerDeviceId);
      if (sendPeerOperationToDevice(peerDeviceId, operation.id, operation.packet as MeshDeltaPacket)) sent += 1;
    }
  }
  return sent;
}
