import { ensureLocalMeshIdentity, loadPairedPeersFromIdb } from './indexedDbVault';
import type { MeshDeltaPacket } from './indexedDbVault';
import { deleteLocalMetaValue, listLocalMetaEntries } from './localDatabase';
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
): Promise<string | null> {
  const identity = await ensureLocalMeshIdentity();
  const originDeviceId = identity.deviceId;
  const durablePacket = { ...packet, fromDeviceId: originDeviceId };
  const peers = (await loadPairedPeersFromIdb()).filter((peer) => peer.status === 'paired');
  if (peers.length === 0) return null;
  if (peers.length > 2) {
    throw new Error('بیش از دو دستگاه همتای فعال ثبت شده است؛ سقف کل دستگاه‌های فضای کاری سه دستگاه است.');
  }
  if (!globalThis.crypto?.randomUUID) throw new Error('ساخت شناسه یکتای عملیات ممکن نشد.');
  const operationId = crypto.randomUUID();
  await enqueuePeerOperation({
    id: operationId,
    originDeviceId,
    packet: durablePacket,
    targetDeviceIds: peers.map((peer) => peer.deviceId),
  });
  await flushDurableMeshOutbox();
  return operationId;
}

/** Recover envelopes committed atomically with business records into the transport journal. */
async function recoverAtomicallyCommittedPeerOutbox(): Promise<void> {
  const committed = await listLocalMetaEntries<{
    id: string; originDeviceId: string; packet: unknown; targetDeviceIds: string[];
  }>('peerOutbox:');
  for (const entry of committed) {
    const envelope = entry.value;
    if (!envelope || !envelope.id || !envelope.originDeviceId || !Array.isArray(envelope.targetDeviceIds)) {
      throw new Error('رکورد صف P2P اتمیک مخدوش است؛ برای جلوگیری از حذف تغییر حفظ شد.');
    }
    await enqueuePeerOperation({
      id: envelope.id, originDeviceId: envelope.originDeviceId,
      packet: envelope.packet, targetDeviceIds: envelope.targetDeviceIds,
    });
    await deleteLocalMetaValue(entry.key);
  }
}

/** Send pending immutable operations to currently connected peers; ACK is handled separately. */
export async function flushDurableMeshOutbox(): Promise<number> {
  await recoverAtomicallyCommittedPeerOutbox();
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
