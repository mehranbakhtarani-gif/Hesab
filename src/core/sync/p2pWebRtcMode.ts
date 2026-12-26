import { isValidSyncDeviceId } from './types';
import type {
  P2pHandshakePacket,
  P2pSessionPhase,
  P2pSyncResult,
  SyncDeviceId,
  SyncOperation,
} from './types';

function utf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(binary, 'binary').toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(encoded: string): string {
  const normalized = encoded.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeP2pHandshakePacket(packet: P2pHandshakePacket): string {
  return `BH1.${utf8ToBase64Url(JSON.stringify(packet))}`;
}

export function decodeP2pHandshakePacket(raw: string): P2pHandshakePacket {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    throw new Error('کد اتصال خالی است.');
  }
  const payload = trimmed.startsWith('BH1.') ? trimmed.slice(4) : trimmed;
  let parsed: Partial<P2pHandshakePacket>;
  try {
    parsed = JSON.parse(base64UrlToUtf8(payload));
  } catch {
    throw new Error('کد اتصال یا QR اسکن‌شده نامعتبر است.');
  }
  if (
    parsed.v !== 1 ||
    (parsed.kind !== 'offer' && parsed.kind !== 'answer') ||
    !isValidSyncDeviceId(parsed.deviceId) ||
    typeof parsed.sdp !== 'string' ||
    !parsed.sdp.trim()
  ) {
    throw new Error('ساختار بسته اتصال P2P نامعتبر یا ناقص است.');
  }
  return {
    v: 1,
    kind: parsed.kind,
    deviceId: parsed.deviceId,
    createdAtIso: typeof parsed.createdAtIso === 'string' ? parsed.createdAtIso : new Date().toISOString(),
    sdp: parsed.sdp,
  };
}

interface WireMessage {
  type: 'hello' | 'delta_chunk' | 'delta_end' | 'ack' | 'error';
  deviceId: SyncDeviceId;
  chunkIndex?: number;
  totalChunks?: number;
  ops?: SyncOperation[];
  receivedCount?: number;
  addedCount?: number;
  message?: string;
}

const CHUNK_SIZE = 25;

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 2800): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onChange);
      window.clearTimeout(timer);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    pc.addEventListener('icegatheringstatechange', onChange);
    const timer = window.setTimeout(done, timeoutMs);
  });
}

export interface P2pSessionCallbacks {
  onPhaseChange: (phase: P2pSessionPhase, detail?: string) => void;
  getLocalOpsForPeer: (peerDeviceId: SyncDeviceId) => Promise<SyncOperation[]>;
  onIncomingPeerOps: (
    peerDeviceId: SyncDeviceId,
    ops: SyncOperation[]
  ) => Promise<{ addedOpsCount: number; duplicatesSkipped: number; recordsUpdated: number; conflictsResolved: number }>;
  onComplete: (result: P2pSyncResult) => void;
  onError: (errMessage: string) => void;
}

/**
 * Mode C: Serverless WebRTC DataChannel P2P Sync
 * Uses `iceServers: []` (zero external STUN/TURN, zero signaling server).
 * Works strictly over local Wi-Fi / LAN / national intranet using QR or Copy-Paste SDP handshake.
 */
export class P2pOfflineSession {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private readonly localDeviceId: SyncDeviceId;
  private readonly callbacks: P2pSessionCallbacks;
  private remoteDeviceId: SyncDeviceId | null = null;
  private receivedOpsBuffer: SyncOperation[] = [];
  private sentOpsCount = 0;
  private sentAll = false;
  private receivedAll = false;
  private mergedStats = {
    addedOpsCount: 0,
    duplicatesSkipped: 0,
    recordsUpdated: 0,
    conflictsResolved: 0,
  };
  private finalized = false;

  constructor(localDeviceId: SyncDeviceId, callbacks: P2pSessionCallbacks) {
    this.localDeviceId = localDeviceId;
    this.callbacks = callbacks;
  }

  private assertWebRtcSupported(): void {
    if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
      throw new Error('این مرورگر از WebRTC برای همگام‌سازی محلی P2P پشتیبانی نمی‌کند.');
    }
  }

  private createPeerConnection(): RTCPeerConnection {
    this.assertWebRtcSupported();
    // Strictly ZERO external STUN/TURN servers — uses local host ICE candidates for LAN / intranet
    const pc = new RTCPeerConnection({ iceServers: [] });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        this.callbacks.onPhaseChange('connected');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        if (!this.finalized) {
          this.callbacks.onError('اتصال مستقیم P2P قطع شد. مطمئن شوید هر دو دستگاه به یک شبکه وای‌فای/LAN متصل هستند.');
        }
      }
    };
    return pc;
  }

  private wireDataChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.onopen = () => {
      this.callbacks.onPhaseChange('syncing');
      this.sendMessage({ type: 'hello', deviceId: this.localDeviceId });
    };
    channel.onmessage = (event) => {
      void this.handleMessage(String(event.data));
    };
    channel.onerror = () => {
      if (!this.finalized) {
        this.callbacks.onError('خطا در کانال انتقال داده WebRTC.');
      }
    };
  }

  private sendMessage(msg: WireMessage): void {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(msg));
    }
  }

  private async sendLocalDelta(peerDeviceId: SyncDeviceId): Promise<void> {
    if (this.sentAll) return;
    const ops = await this.callbacks.getLocalOpsForPeer(peerDeviceId);
    this.sentOpsCount = ops.length;
    const totalChunks = Math.max(1, Math.ceil(ops.length / CHUNK_SIZE));
    for (let i = 0; i < totalChunks; i += 1) {
      const slice = ops.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      this.sendMessage({
        type: 'delta_chunk',
        deviceId: this.localDeviceId,
        chunkIndex: i,
        totalChunks,
        ops: slice,
      });
    }
    this.sendMessage({
      type: 'delta_end',
      deviceId: this.localDeviceId,
    });
    this.sentAll = true;
  }

  private async handleMessage(raw: string): Promise<void> {
    try {
      const msg = JSON.parse(raw) as WireMessage;
      if (!msg || !isValidSyncDeviceId(msg.deviceId)) return;

      if (msg.type === 'hello') {
        this.remoteDeviceId = msg.deviceId;
        await this.sendLocalDelta(msg.deviceId);
        return;
      }

      if (msg.type === 'delta_chunk' && Array.isArray(msg.ops)) {
        this.receivedOpsBuffer.push(...msg.ops);
        return;
      }

      if (msg.type === 'delta_end') {
        const peerId = msg.deviceId;
        this.remoteDeviceId = peerId;
        const stats = await this.callbacks.onIncomingPeerOps(peerId, this.receivedOpsBuffer);
        this.mergedStats = stats;
        this.receivedAll = true;
        this.sendMessage({
          type: 'ack',
          deviceId: this.localDeviceId,
          receivedCount: this.receivedOpsBuffer.length,
          addedCount: stats.addedOpsCount,
        });
        this.maybeComplete();
        return;
      }

      if (msg.type === 'ack') {
        this.maybeComplete();
        return;
      }

      if (msg.type === 'error') {
        this.callbacks.onError(msg.message || 'خطای همگام‌سازی در دستگاه مقابل');
      }
    } catch (err) {
      this.callbacks.onError(err instanceof Error ? err.message : 'خطا در پردازش پیام P2P');
    }
  }

  private maybeComplete(): void {
    if (this.finalized || !this.receivedAll || !this.sentAll || !this.remoteDeviceId) return;
    this.finalized = true;
    const result: P2pSyncResult = {
      remoteDeviceId: this.remoteDeviceId,
      sentOpsCount: this.sentOpsCount,
      receivedOpsCount: this.receivedOpsBuffer.length,
      addedOpsCount: this.mergedStats.addedOpsCount,
      duplicatesSkipped: this.mergedStats.duplicatesSkipped,
      recordsUpdated: this.mergedStats.recordsUpdated,
      conflictsResolved: this.mergedStats.conflictsResolved,
      completedAtIso: new Date().toISOString(),
    };
    this.callbacks.onPhaseChange('completed');
    this.callbacks.onComplete(result);
    // Allow ACK to flush before closing
    if (typeof window !== 'undefined') {
      window.setTimeout(() => this.close(), 600);
    }
  }

  /** Step 1 (Device A): Generate Offer code / QR */
  async createOfferCode(): Promise<string> {
    this.close();
    this.finalized = false;
    this.callbacks.onPhaseChange('creating_offer');
    const pc = this.createPeerConnection();
    this.pc = pc;
    const channel = pc.createDataChannel('billion-hesab-sync', { ordered: true });
    this.wireDataChannel(channel);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);
    const sdp = pc.localDescription?.sdp ?? offer.sdp ?? '';
    this.callbacks.onPhaseChange('awaiting_answer');
    return encodeP2pHandshakePacket({
      v: 1,
      kind: 'offer',
      deviceId: this.localDeviceId,
      createdAtIso: new Date().toISOString(),
      sdp,
    });
  }

  /** Step 2 (Device B): Accept Offer code and generate Answer code / QR */
  async acceptOfferAndCreateAnswerCode(offerCode: string): Promise<string> {
    this.close();
    this.finalized = false;
    this.callbacks.onPhaseChange('creating_answer');
    const packet = decodeP2pHandshakePacket(offerCode);
    if (packet.kind !== 'offer') {
      throw new Error('کد وارد شده باید از نوع «پیشنهاد اتصال (Offer)» باشد.');
    }
    this.remoteDeviceId = packet.deviceId;
    const pc = this.createPeerConnection();
    this.pc = pc;
    pc.ondatachannel = (ev) => {
      this.wireDataChannel(ev.channel);
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: packet.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);
    const sdp = pc.localDescription?.sdp ?? answer.sdp ?? '';
    this.callbacks.onPhaseChange('connecting');
    return encodeP2pHandshakePacket({
      v: 1,
      kind: 'answer',
      deviceId: this.localDeviceId,
      createdAtIso: new Date().toISOString(),
      sdp,
    });
  }

  /** Step 3 (Device A): Apply Answer code to open LAN DataChannel and sync deltas */
  async acceptAnswerCode(answerCode: string): Promise<void> {
    if (!this.pc) {
      throw new Error('ابتدا باید کد پیشنهاد اتصال (Offer) ساخته شود.');
    }
    const packet = decodeP2pHandshakePacket(answerCode);
    if (packet.kind !== 'answer') {
      throw new Error('کد وارد شده باید از نوع «پاسخ اتصال (Answer)» باشد.');
    }
    this.remoteDeviceId = packet.deviceId;
    this.callbacks.onPhaseChange('connecting');
    await this.pc.setRemoteDescription({ type: 'answer', sdp: packet.sdp });
  }

  close(): void {
    try {
      this.dc?.close();
    } catch {
      // ignore
    }
    try {
      this.pc?.close();
    } catch {
      // ignore
    }
    this.dc = null;
    this.pc = null;
    this.receivedOpsBuffer = [];
    this.sentAll = false;
    this.receivedAll = false;
  }
}
