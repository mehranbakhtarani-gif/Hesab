import type { MeshDeltaPacket } from './indexedDbVault';
import { deleteLocalMetaValue, listLocalMetaEntries } from './localDatabase';
import {
  enqueuePeerOperation,
  listPendingPeerOperations,
  markPeerOperationAttempted,
} from './peerOperationJournal';
import {
  getConnectedPeerDeviceIds,
  sendPeerOperationToDevice,
} from './webrtcPeerTransport';

/** Recover envelopes committed atomically with business records into the transport journal.
 * If the app crashes during this copy, the source marker remains and replay is idempotent.
 */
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
      await markPeerOperationAttempted(operation.id, peerDeviceId);
      if (sendPeerOperationToDevice(peerDeviceId, operation.id, operation.packet as MeshDeltaPacket)) sent += 1;
    }
  }
  return sent;
}
