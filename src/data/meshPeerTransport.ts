import { MeshHttpTransport, type MeshQueuedMessage } from './meshHttpTransport';
import type { MeshEnvelope } from './meshHttpTransport';
import type { MeshRequestSigner } from './meshDeviceIdentity';

export type MeshNodeEndpoint = { baseUrl: string; token: string };

/**
 * Direct peer transport for a symmetric mesh: outgoing messages go to the
 * recipient's own node endpoint; inbox polling and ACK deletion stay local.
 * Every peer endpoint must be independently reachable over trusted HTTPS.
 */
export class MeshPeerTransport {
  private readonly local: MeshHttpTransport;
  private readonly peers: Map<string, MeshHttpTransport>;

  constructor(
    private readonly localDeviceId: string,
    localEndpoint: MeshNodeEndpoint,
    peerEndpoints: Record<string, MeshNodeEndpoint>,
    fetcher: typeof fetch = fetch,
    signer?: MeshRequestSigner,
  ) {
    if (!localDeviceId.trim()) throw new Error('شناسه دستگاه محلی الزامی است.');
    this.local = new MeshHttpTransport(localEndpoint.baseUrl, localEndpoint.token, fetcher);
    this.peers = new Map();
    for (const [deviceId, endpoint] of Object.entries(peerEndpoints)) {
      if (!deviceId.trim() || deviceId === localDeviceId || this.peers.has(deviceId)) {
        throw new Error('فهرست endpoint دستگاه‌های همتا معتبر نیست.');
      }
      this.peers.set(deviceId, new MeshHttpTransport(endpoint.baseUrl, endpoint.token, fetcher, localDeviceId, signer));
    }
  }

  async enqueue(to: string, id: string, envelope: MeshEnvelope): Promise<void> {
    const peer = this.peers.get(to);
    if (!peer) throw new Error('برای دستگاه مقصد endpoint مستقیم و تأییدشده تعریف نشده است.');
    await peer.enqueue(to, id, envelope);
  }

  async inbox(deviceId: string): Promise<MeshQueuedMessage[]> {
    if (deviceId !== this.localDeviceId) throw new Error('خواندن صندوق فقط برای دستگاه محلی مجاز است.');
    return this.local.inbox(deviceId);
  }

  async removeAfterApply(deviceId: string, id: string): Promise<void> {
    if (deviceId !== this.localDeviceId) throw new Error('حذف پیام فقط از صندوق محلی مجاز است.');
    await this.local.removeAfterApply(deviceId, id);
  }
}
