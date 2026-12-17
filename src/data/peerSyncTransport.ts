import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import { persistPeerHandoffBeforeSend } from './syncDelivery';
import type { HesabSyncIdentity } from './workspaceRepository';
import {
  createSyncAcknowledgement,
  createSyncHello,
  validateSyncBatch,
  validateSyncHello,
  type SyncAcknowledgement,
  type SyncBatch,
} from './syncProtocol';
import {
  decryptSyncAcknowledgement,
  decryptSyncBatch,
  encryptSyncAcknowledgement,
  encryptSyncBatch,
} from './syncCrypto';

export type PeerSyncStatus = 'offline' | 'ready' | 'connecting' | 'online' | 'error';

export interface PeerSyncCallbacks {
  onStatus(status: PeerSyncStatus, peerId?: string, detail?: string): void;
  /** Resolve only after the inbound batch has been durably staged in the local inbox. */
  onBatch(batch: SyncBatch, peerId: string): Promise<void>;
  onReceipt(receipt: SyncAcknowledgement, peerId: string): Promise<void>;
  getVectorClock(): Promise<Record<string, number>>;
  onError(error: string, peerId?: string): void;
}

function isMessage(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validPeerId(value: string): boolean {
  return value.trim().length >= 4 && value.length <= 100 &&
    /^[a-zA-Z0-9_-]+$/.test(value);
}

/**
 * Direct WebRTC data transport for Hesab sync packets.
 * Pairing is explicit: peers must exchange their device IDs and the same passphrase out of band.
 */
export class HesabPeerSyncTransport {
  private peer: Peer | null = null;
  private readonly connections = new Map<string, DataConnection>();
  private readonly handshakenPeers = new Set<string>();
  private readonly identity: HesabSyncIdentity;
  private readonly passphrase: string;
  private readonly callbacks: PeerSyncCallbacks;
  private readonly peerOptions: PeerOptions;
  private readonly peerFactory: (id: string, options: PeerOptions) => Peer;
  private destroyed = false;

  constructor(
    identity: HesabSyncIdentity,
    passphrase: string,
    callbacks: PeerSyncCallbacks,
    peerOptions: PeerOptions = {},
    peerFactory: (id: string, options: PeerOptions) => Peer = (id, options) => new Peer(id, options),
  ) {
    if (!validPeerId(identity.deviceId)) throw new Error('شناسه دستگاه برای PeerJS معتبر نیست.');
    if (!identity.workspaceId.trim()) throw new Error('شناسه فضای کاری برای همگام‌سازی الزامی است.');
    if (passphrase.trim().length < 12) throw new Error('عبارت مشترک همگام‌سازی باید حداقل ۱۲ نویسه باشد.');
    this.identity = identity;
    this.passphrase = passphrase.trim();
    this.callbacks = callbacks;
    this.peerOptions = peerOptions;
    this.peerFactory = peerFactory;
  }

  start(): void {
    if (this.destroyed) throw new Error('سرویس همگام‌سازی بسته شده است.');
    if (this.peer && !this.peer.destroyed) return;
    this.callbacks.onStatus('connecting');
    const peer = this.peerFactory(this.identity.deviceId, {
      debug: 0,
      ...this.peerOptions,
    });
    this.peer = peer;
    peer.on('open', () => {
      if (this.destroyed) return;
      this.callbacks.onStatus('ready', this.identity.deviceId, 'سرویس سیگنالینگ آماده است؛ هنوز به دستگاهی متصل نشده‌اید.');
    });
    peer.on('connection', (connection) => {
      if (this.destroyed) {
        connection.close();
        return;
      }
      this.attachConnection(connection);
    });
    peer.on('disconnected', () => {
      if (!this.destroyed) this.callbacks.onStatus('offline', this.identity.deviceId, 'اتصال به سرور سیگنالینگ قطع شد.');
    });
    peer.on('error', (error) => {
      if (!this.destroyed) {
        const detail = error instanceof Error ? error.message : String(error);
        this.callbacks.onStatus('error', this.identity.deviceId, detail);
        this.callbacks.onError(detail, this.identity.deviceId);
      }
    });
  }

  connect(remoteDeviceId: string): void {
    if (!this.peer || this.peer.destroyed || !this.peer.open) {
      throw new Error('ابتدا سرویس همگام‌سازی را راه‌اندازی کنید.');
    }
    if (!validPeerId(remoteDeviceId) || remoteDeviceId === this.identity.deviceId) {
      throw new Error('شناسه دستگاه مقصد معتبر نیست.');
    }
    const existing = this.connections.get(remoteDeviceId);
    if (existing?.open) return;
    this.callbacks.onStatus('connecting', remoteDeviceId);
    const connection = this.peer.connect(remoteDeviceId, {
      reliable: true,
      serialization: 'json',
    });
    this.attachConnection(connection);
  }

  async sendBatch(remoteDeviceId: string, batch: SyncBatch, beforeSend?: () => Promise<void>): Promise<void> {
    const connection = this.connections.get(remoteDeviceId);
    if (!connection?.open || !this.handshakenPeers.has(remoteDeviceId)) throw new Error('ارتباط همتا هنوز مذاکره پروتکل را تکمیل نکرده است.');
    const validated = validateSyncBatch(batch, {
      workspaceId: this.identity.workspaceId,
      targetDeviceId: remoteDeviceId,
    });
    if (validated.sourceDeviceId !== this.identity.deviceId) {
      throw new Error('مبدأ بسته با شناسه این دستگاه مطابقت ندارد.');
    }
    const envelope = await encryptSyncBatch(validated, this.passphrase);
    // Persist the expected peer and send attempt before the remote can reply with an ACK.
    // Otherwise a fast receiver can acknowledge before sentToPeers is durable locally.
    await persistPeerHandoffBeforeSend(
      async () => {
        await beforeSend?.();
        if (!connection.open || !this.handshakenPeers.has(remoteDeviceId)) {
          throw new Error('ارتباط همتا پیش از ارسال بسته قطع شد؛ عملیات برای تلاش مجدد نگه داشته شد.');
        }
      },
      () => { connection.send({ type: 'hesab:batch', envelope }); },
    );
  }

  disconnect(remoteDeviceId: string): void {
    const connection = this.connections.get(remoteDeviceId);
    if (!connection) return;
    connection.close();
    this.connections.delete(remoteDeviceId);
    this.handshakenPeers.delete(remoteDeviceId);
    this.callbacks.onStatus('offline', remoteDeviceId);
  }

  getConnectedPeerIds(): string[] {
    return Array.from(this.connections.entries())
      .filter(([, connection]) => connection.open)
      .map(([peerId]) => peerId);
  }

  destroy(): void {
    this.destroyed = true;
    for (const connection of this.connections.values()) connection.close();
    this.connections.clear();
    this.handshakenPeers.clear();
    this.peer?.destroy();
    this.peer = null;
    this.callbacks.onStatus('offline', this.identity.deviceId);
  }

  private attachConnection(connection: DataConnection): void {
    const remoteId = connection.peer;
    if (!validPeerId(remoteId) || remoteId === this.identity.deviceId) {
      connection.close();
      this.callbacks.onError('اتصال از شناسه دستگاه نامعتبر رد شد.', remoteId);
      return;
    }
    const previous = this.connections.get(remoteId);
    if (previous && previous !== connection && previous.open) {
      // Keep one deterministic channel per peer to avoid duplicate message delivery.
      if (this.identity.deviceId.localeCompare(remoteId) < 0) {
        connection.close();
        return;
      }
      previous.close();
    }
    this.connections.set(remoteId, connection);
    connection.on('open', () => {
      if (this.destroyed) return;
      void (async () => {
        try {
          const vectorClock = await this.callbacks.getVectorClock();
          if (this.destroyed || !connection.open) return;
          const hello = createSyncHello({
            workspaceId: this.identity.workspaceId,
            deviceId: this.identity.deviceId,
            vectorClock,
          });
          connection.send({ type: 'hesab:hello', hello });
          this.callbacks.onStatus('connecting', remoteId, 'در حال مذاکره نسخه و قابلیت‌های پروتکل…');
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          this.callbacks.onError(detail, remoteId);
          connection.close();
        }
      })();
    });
    connection.on('data', (message) => {
      void this.handleMessage(connection, message);
    });
    connection.on('close', () => {
      if (this.connections.get(remoteId) === connection) this.connections.delete(remoteId);
      this.handshakenPeers.delete(remoteId);
      if (!this.destroyed) this.callbacks.onStatus('offline', remoteId);
    });
    connection.on('error', (error) => {
      const detail = error instanceof Error ? error.message : String(error);
      this.callbacks.onStatus('error', remoteId, detail);
      this.callbacks.onError(detail, remoteId);
    });
  }

  private async handleMessage(connection: DataConnection, raw: unknown): Promise<void> {
    const remoteId = connection.peer;
    if (!isMessage(raw) || typeof raw.type !== 'string') {
      this.callbacks.onError('پیام دریافتی ساختار معتبر ندارد.', remoteId);
      return;
    }
    try {
      if (raw.type === 'hesab:hello') {
        const hello = validateSyncHello(raw.hello, {
          workspaceId: this.identity.workspaceId,
          deviceId: remoteId,
        });
        if (hello.deviceId !== remoteId) throw new Error('شناسه معرفی‌شده با شناسه اتصال PeerJS مطابقت ندارد.');
        this.handshakenPeers.add(remoteId);
        this.callbacks.onStatus('online', remoteId, 'نسخه پروتکل و قابلیت‌های همتا تأیید شد.');
        return;
      }
      if (!this.handshakenPeers.has(remoteId)) {
        throw new Error('پیش از دریافت معرفی معتبر دستگاه، پیام همگام‌سازی پذیرفته نمی‌شود.');
      }
      if (raw.type === 'hesab:batch') {
        const batch = await decryptSyncBatch(raw.envelope, this.passphrase, {
          workspaceId: this.identity.workspaceId,
          targetDeviceId: this.identity.deviceId,
        });
        if (batch.sourceDeviceId !== remoteId) throw new Error('شناسه فرستنده بسته با اتصال PeerJS مطابقت ندارد.');
        await this.callbacks.onBatch(batch, remoteId);
        const receipt = createSyncAcknowledgement(batch, this.identity.deviceId);
        const envelope = await encryptSyncAcknowledgement(receipt, this.passphrase);
        connection.send({ type: 'hesab:ack', envelope });
        return;
      }
      if (raw.type === 'hesab:ack') {
        const receipt = await decryptSyncAcknowledgement(raw.envelope, this.passphrase, {
          workspaceId: this.identity.workspaceId,
          sourceDeviceId: this.identity.deviceId,
          targetDeviceId: remoteId,
        });
        await this.callbacks.onReceipt(receipt, remoteId);
        return;
      }
      throw new Error('نوع پیام همگام‌سازی پشتیبانی نمی‌شود.');
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.callbacks.onError(detail, remoteId);
    }
  }
}
