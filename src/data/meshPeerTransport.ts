import { MeshHttpTransport, type MeshQueuedMessage, type MeshEnvelope, type MeshTransportEnvelope } from './meshHttpTransport';
import type { MeshRequestSigner } from './meshDeviceIdentity';

export type MeshNodeEndpoint = { baseUrl: string; token: string };

/**
 * Direct peer transport with one explicitly configured relay hop for three-node paths.
 * A relay packet remains end-to-end encrypted and is forwarded unchanged by the middle node.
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
    private readonly relayRoutes: Record<string, string> = {},
  ) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(localDeviceId)) throw new Error('شناسه دستگاه محلی معتبر نیست.');
    this.local = new MeshHttpTransport(localEndpoint.baseUrl, localEndpoint.token, fetcher);
    this.peers = new Map();
    for (const [deviceId, endpoint] of Object.entries(peerEndpoints)) {
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(deviceId) || deviceId === localDeviceId || this.peers.has(deviceId)) {
        throw new Error('فهرست endpoint دستگاه‌های همتا معتبر نیست.');
      }
      this.peers.set(deviceId, new MeshHttpTransport(endpoint.baseUrl, endpoint.token, fetcher, localDeviceId, signer));
    }
    for (const [targetId, viaId] of Object.entries(relayRoutes)) {
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(targetId) || !/^[a-zA-Z0-9_-]{1,80}$/.test(viaId) ||
          targetId === localDeviceId || viaId === localDeviceId || targetId === viaId || !this.peers.has(viaId) || !this.peers.has(targetId)) {
        throw new Error('مسیر واسط باید یک دستگاه همتای مستقل و قابل دسترس باشد.');
      }
    }
  }

  async checkConnections(): Promise<Record<string, {ok: boolean; detail: string}>> {
    const endpoints = new Map<string, MeshHttpTransport>([[this.localDeviceId, this.local], ...this.peers.entries()]);
    const checks = await Promise.all(Array.from(endpoints, async ([deviceId, transport]) => {
      try {
        await transport.health();
        return [deviceId, {ok: true, detail: 'سرور در دسترس است.'}] as const;
      } catch (error) {
        return [deviceId, {ok: false, detail: error instanceof Error ? error.message : String(error)}] as const;
      }
    }));
    return Object.fromEntries(checks);
  }

  async enqueue(to: string, id: string, envelope: MeshTransportEnvelope): Promise<void> {
    if (envelope.format === 'hesab-mesh-relay-v1') {
      const relayPeer = this.peers.get(to);
      if (!relayPeer) throw new Error('دستگاه واسط در فهرست همتاها تعریف نشده است.');
      await relayPeer.enqueue(to, id, envelope);
      return;
    }
    const viaId = this.relayRoutes[to];
    if (viaId) {
      const relayPeer = this.peers.get(viaId);
      if (!relayPeer) throw new Error('مسیر واسط برای مقصد پیکربندی نشده است.');
      const relayEnvelope = {
        format: 'hesab-mesh-relay-v1' as const,
        originDeviceId: this.localDeviceId,
        targetDeviceId: to,
        viaDeviceId: viaId,
        hopCount: 1 as const,
        maxHops: 2 as const,
        payload: envelope as MeshEnvelope,
      };
      await relayPeer.enqueue(viaId, id, relayEnvelope);
      return;
    }
    const peer = this.peers.get(to);
    if (!peer) throw new Error('برای مقصد نه endpoint مستقیم و نه مسیر واسط تعریف شده است.');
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
