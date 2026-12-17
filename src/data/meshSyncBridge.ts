import { MeshInboxPump } from './meshInboxPump';
import type { MeshHttpTransport, MeshQueuedMessage, MeshRelayEnvelope } from './meshHttpTransport';
import {
  decryptSyncAcknowledgement,
  decryptSyncBatch,
  encryptSyncAcknowledgement,
  encryptSyncBatch,
  type EncryptedSyncAcknowledgement,
  type EncryptedSyncEnvelope,
} from './syncCrypto';
import { createSyncAcknowledgement } from './syncProtocol';
import {
  acknowledgeSyncReceipt,
  markSyncBatchFailed,
  markSyncBatchSent,
  prepareSyncBatch,
  getOrCreateSyncIdentity,
  receiveSyncBatch,
} from './workspaceRepository';

type Identity = Awaited<ReturnType<typeof getOrCreateSyncIdentity>>;
type Dependencies = {
  identity: () => Promise<Identity>;
  receiveBatch: (batch: Awaited<ReturnType<typeof decryptSyncBatch>>) => Promise<unknown>;
  acknowledgeReceipt: (receipt: unknown) => Promise<unknown>;
  decryptBatch: typeof decryptSyncBatch;
  decryptAcknowledgement: typeof decryptSyncAcknowledgement;
  encryptAcknowledgement: typeof encryptSyncAcknowledgement;
  encryptBatch: typeof encryptSyncBatch;
  prepareBatch: typeof prepareSyncBatch;
  markSent: typeof markSyncBatchSent;
  markFailed: typeof markSyncBatchFailed;
  createAcknowledgement: typeof createSyncAcknowledgement;
  makeId: () => string;
};

/**
 * Bridges the encrypted HTTP mailbox to Hesab's durable local sync inbox/outbox.
 * Batch ACK means "durably staged", not "financially applied"; conflicts remain
 * subject to the existing explicit resolution workflow.
 */
export class MeshSyncBridge {
  private readonly pump: MeshInboxPump;
  private running = false;

  constructor(
    private readonly transport: Pick<MeshHttpTransport, 'inbox' | 'removeAfterApply' | 'enqueue'>,
    private readonly passphrase: string,
    private readonly deviceId: string,
    dependencies: Partial<Dependencies> = {},
  ) {
    if (passphrase.trim().length < 12) throw new Error('عبارت مشترک همگام‌سازی باید حداقل ۱۲ نویسه باشد.');
    this.dependencies = {
      identity: getOrCreateSyncIdentity,
      receiveBatch: receiveSyncBatch,
      acknowledgeReceipt: acknowledgeSyncReceipt,
      decryptBatch: decryptSyncBatch,
      decryptAcknowledgement: decryptSyncAcknowledgement,
      encryptAcknowledgement: encryptSyncAcknowledgement,
      encryptBatch: encryptSyncBatch,
      prepareBatch: prepareSyncBatch,
      markSent: markSyncBatchSent,
      markFailed: markSyncBatchFailed,
      createAcknowledgement: createSyncAcknowledgement,
      makeId: () => globalThis.crypto.randomUUID().replace(/-/g, ''),
      ...dependencies,
    };
    this.pump = new MeshInboxPump(transport, deviceId, (message) => this.process(message));
  }

  private readonly dependencies: Dependencies;

  /** Encrypts and queues one durable outbox batch for a peer; ACK remains the delivery authority. */
  async sendPending(targetDeviceId: string, requiredPeerIds: string[] = [targetDeviceId]): Promise<number> {
    if (!targetDeviceId.trim() || targetDeviceId === this.deviceId) throw new Error('دستگاه مقصد همگام‌سازی معتبر نیست.');
    const identity = await this.dependencies.identity();
    if (identity.deviceId !== this.deviceId) throw new Error('شناسه دستگاه محلی با فرستنده مش مطابقت ندارد.');
    const batch = await this.dependencies.prepareBatch(targetDeviceId, 50, requiredPeerIds);
    if (batch.operations.length === 0) return 0;
    if (batch.sourceDeviceId !== identity.deviceId || batch.targetDeviceId !== targetDeviceId || batch.workspaceId !== identity.workspaceId) {
      throw new Error('هویت بسته خروجی با دستگاه یا فضای کاری محلی مطابقت ندارد.');
    }
    const operationIds = batch.operations.map((item) => item.operationId);
    try {
      const encrypted = await this.dependencies.encryptBatch(batch, this.passphrase);
      await this.transport.enqueue(targetDeviceId, this.dependencies.makeId(), encrypted);
      await this.dependencies.markSent(targetDeviceId, operationIds);
      return operationIds.length;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      await this.dependencies.markFailed(operationIds, detail);
      throw error;
    }
  }
  /** Runs one symmetric sync round: receive first, then fan out pending operations to every peer. */
  async syncRound(peerDeviceIds: string[]): Promise<{ received: { applied: number; failed: number }; sent: Record<string, number>; errors: Record<string, string> }> {
    const identity = await this.dependencies.identity();
    if (identity.deviceId !== this.deviceId) throw new Error('شناسه دستگاه محلی با فرستنده مش مطابقت ندارد.');
    const peers = Array.from(new Set(peerDeviceIds.map((id) => id.trim()).filter(Boolean)));
    if (peers.length === 0 || peers.length > 20 || peers.some((id) => id.length > 80 || id === this.deviceId)) {
      throw new Error('فهرست دستگاه‌های همتا معتبر نیست.');
    }
    const sent: Record<string, number> = {};
    const errors: Record<string, string> = {};
    let received = { applied: 0, failed: 0 };
    try { received = await this.poll(); }
    catch (error) { errors.inbox = error instanceof Error ? error.message : String(error); }
    for (const peerId of peers) {
      try { sent[peerId] = await this.sendPending(peerId, peers); }
      catch (error) { errors[peerId] = error instanceof Error ? error.message : String(error); }
    }
    return { received, sent, errors };
  }
  poll(): Promise<{ applied: number; failed: number }> {
    if (this.running) return this.pump.poll();
    this.running = true;
    return this.pump.poll().finally(() => { this.running = false; });
  }

  private async process(message: MeshQueuedMessage): Promise<void> {
    const identity = await this.dependencies.identity();
    if (identity.deviceId !== this.deviceId) throw new Error('شناسه دستگاه محلی با صندوق پیام مطابقت ندارد.');
    let envelope: unknown;
    try {
      envelope = JSON.parse(message.ciphertext);
    } catch {
      throw new Error('محتوای پیام صف‌شده JSON معتبر نیست.');
    }
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
      throw new Error('پاکت رمزگذاری‌شده دریافتی معتبر نیست.');
    }

    let expectedSourceDeviceId = message.senderDeviceId;
    const candidate = envelope as {format?: string};
    if (candidate.format === 'hesab-mesh-relay-v1') {
      const relay = envelope as MeshRelayEnvelope;
      const ids = [relay.originDeviceId, relay.targetDeviceId, relay.viaDeviceId];
      if (ids.some((id) => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) ||
          new Set(ids).size !== 3 || relay.hopCount !== 1 || relay.maxHops !== 2 ||
          !relay.payload || (relay.payload.format !== 'hesab-sync-encrypted' && relay.payload.format !== 'hesab-sync-ack-encrypted')) {
        throw new Error('پاکت مسیریابی واسط معتبر نیست.');
      }
      if (relay.viaDeviceId === this.deviceId && relay.targetDeviceId !== this.deviceId) {
        if (message.senderDeviceId !== relay.originDeviceId) throw new Error('هویت مبدأ با امضای فرستنده واسط مطابقت ندارد.');
        await this.transport.enqueue(relay.targetDeviceId, message.id, relay);
        return;
      }
      if (relay.targetDeviceId === this.deviceId && relay.viaDeviceId === message.senderDeviceId) {
        expectedSourceDeviceId = relay.originDeviceId;
        envelope = relay.payload;
      } else {
        throw new Error('مسیر پیام با دستگاه واسط یا مقصد محلی مطابقت ندارد.');
      }
    }

    const header = envelope as Partial<EncryptedSyncEnvelope> | Partial<EncryptedSyncAcknowledgement>;
    if (header.format === 'hesab-sync-encrypted') {
      const batch = await this.dependencies.decryptBatch(envelope, this.passphrase, {
        workspaceId: identity.workspaceId,
        targetDeviceId: identity.deviceId,
      });
      if (batch.sourceDeviceId !== expectedSourceDeviceId || batch.sourceDeviceId === identity.deviceId) {
        throw new Error('هویت رمزنگاری‌شده مبدأ با فرستنده انتقال مطابقت ندارد.');
      }
      await this.dependencies.receiveBatch(batch);
      const receipt = this.dependencies.createAcknowledgement(batch, identity.deviceId);
      const encrypted = await this.dependencies.encryptAcknowledgement(receipt, this.passphrase);
      await this.transport.enqueue(batch.sourceDeviceId, this.dependencies.makeId(), encrypted);
      return;
    }
    if (header.format === 'hesab-sync-ack-encrypted') {
      if (typeof header.sourceDeviceId !== 'string' || header.sourceDeviceId !== identity.deviceId ||
          typeof header.targetDeviceId !== 'string' || header.targetDeviceId !== expectedSourceDeviceId) {
        throw new Error('مقصد ACK با هویت رمزنگاری‌شده فرستنده مطابقت ندارد.');
      }
      const receipt = await this.dependencies.decryptAcknowledgement(envelope, this.passphrase, {
        workspaceId: identity.workspaceId,
        sourceDeviceId: identity.deviceId,
        targetDeviceId: header.targetDeviceId,
      });
      await this.dependencies.acknowledgeReceipt(receipt);
      return;
    }
    throw new Error('نوع پاکت رمزگذاری‌شده در شبکه مش پشتیبانی نمی‌شود.');
  }
}
