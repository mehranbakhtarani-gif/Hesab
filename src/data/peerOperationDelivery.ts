import { ensureLocalMeshIdentity, loadPairedPeersFromIdb } from './indexedDbVault';
import type { MeshDeltaPacket } from './indexedDbVault';
import { deletePeerPublicationIntent, listPendingPeerPublicationIntents } from './localDatabase';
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
  targetDeviceIds?: string[],
): Promise<string | null> {
  const identity = await ensureLocalMeshIdentity();
  const originDeviceId = identity.deviceId;
  const durablePacket = { ...packet, fromDeviceId: originDeviceId };
  const pairedPeers = (await loadPairedPeersFromIdb()).filter((peer) => peer.status === 'paired');
  const peers = targetDeviceIds
    ? pairedPeers.filter((peer) => targetDeviceIds.includes(peer.deviceId))
    : pairedPeers;
  if (targetDeviceIds && (targetDeviceIds.length < 1 || targetDeviceIds.some((id) => !peers.some((peer) => peer.deviceId === id)))) {
    throw new Error('دستگاه مقصد حل تعارض در فهرست همتاهای جفت‌شده موجود نیست؛ نتیجه فقط محلی ذخیره شد و انتشار تکمیل نشد.');
  }
  if (peers.length === 0) return null;
  if (peers.length > 2) {
    throw new Error('بیش از دو دستگاه همتای فعال ثبت شده است؛ سقف کل دستگاه‌های فضای کاری سه دستگاه است.');
  }
  const operationId = stableOperationId?.trim() || crypto.randomUUID();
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


/**
 * Recover publication intents that were committed in the same Dexie transaction
 * as their canonical business records. The stable ID makes the handoff
 * idempotent if the app crashes after enqueueing in the peer journal but before
 * deleting the source intent.
 */
export async function recoverPendingPeerPublicationIntents(limit = 50): Promise<{ recovered: number; retained: number }> {
  const intents = await listPendingPeerPublicationIntents(limit);
  let recovered = 0;
  let retained = 0;
  for (const intent of intents) {
    try {
      const operationId = await queueDurableMeshPacket(intent.packet as MeshDeltaPacket, intent.id);
      if (operationId === intent.id) {
        await deletePeerPublicationIntent(intent.id);
        recovered += 1;
      } else {
        // No paired peers are currently available. Keep the durable intent so a
        // later pairing/reconnect can publish it without losing the local commit.
        retained += 1;
      }
    } catch {
      // A malformed or temporarily inaccessible intent must not block recovery
      // of later rows. Retain it for inspection and retry on the next pass.
      retained += 1;
    }
  }
  return { recovered, retained };
}
