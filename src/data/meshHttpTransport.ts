import type { EncryptedSyncEnvelope, EncryptedSyncAcknowledgement } from './syncCrypto';
import type { MeshRequestSigner } from './meshDeviceIdentity';

export type MeshEnvelope = EncryptedSyncEnvelope | EncryptedSyncAcknowledgement;
export type MeshRelayEnvelope = {
  format: 'hesab-mesh-relay-v1';
  originDeviceId: string;
  targetDeviceId: string;
  viaDeviceId: string;
  hopCount: 1;
  maxHops: 2;
  payload: MeshEnvelope;
};
export type MeshTransportEnvelope = MeshEnvelope | MeshRelayEnvelope;
export type MeshQueuedMessage = { id: string; to: string; ciphertext: string; senderDeviceId: string };
const ID = /^[a-zA-Z0-9_-]{1,80}$/;

export class MeshHttpTransport {
  private base: string;
  constructor(base: string, private token: string, private fetcher: typeof fetch = fetch, private senderDeviceId?: string, private signer?: MeshRequestSigner) {
    const url = new URL(base);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      throw new Error('Mesh endpoint must be a clean HTTPS URL');
    if (token.length < 32) throw new Error('Mesh token is too short');
    if (senderDeviceId !== undefined && !ID.test(senderDeviceId)) throw new Error('Invalid sender device ID');
    this.base = url.href.replace(/\/$/, '');
  }
  private async request(path: string, body?: unknown): Promise<unknown> {
    const serialized = body === undefined ? undefined : JSON.stringify(body);
    const signedHeaders = serialized !== undefined && this.signer ? await this.signer('POST', path, serialized) : {};
    const response = await this.fetcher(this.base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json', ...(this.senderDeviceId ? { 'X-Mesh-Device': this.senderDeviceId } : {}), ...signedHeaders },
      body: serialized,
      redirect: 'error', cache: 'no-store',
    });
    if (!response.ok) throw new Error('Mesh HTTP ' + response.status);
    return response.json();
  }
  async health(): Promise<void> {
    const result = await this.request('/health') as {ok?: unknown};
    if (!result || result.ok !== true) throw new Error('پاسخ سلامت سرور معتبر نیست.');
  }
  async enqueue(to: string, id: string, envelope: MeshTransportEnvelope): Promise<void> {
    if (!ID.test(to) || !ID.test(id)) throw new Error('Invalid mesh ID');
    if (envelope.format === 'hesab-mesh-relay-v1') {
      if ((envelope.viaDeviceId !== to && envelope.targetDeviceId !== to) || envelope.originDeviceId === to ||
          envelope.targetDeviceId === to || envelope.targetDeviceId === envelope.originDeviceId ||
          envelope.hopCount !== 1 || envelope.maxHops !== 2 ||
          (envelope.payload.format !== 'hesab-sync-encrypted' && envelope.payload.format !== 'hesab-sync-ack-encrypted')) {
        throw new Error('Invalid bounded relay envelope');
      }
    } else if (envelope.format !== 'hesab-sync-encrypted' && envelope.format !== 'hesab-sync-ack-encrypted') {
      throw new Error('Only encrypted sync or bounded relay envelopes are accepted');
    }
    const ciphertext = JSON.stringify(envelope);
    if (ciphertext.length > 60000) throw new Error('Encrypted envelope exceeds prototype limit');
    await this.request('/enqueue', {to, id, ciphertext});
  }
  async inbox(device: string): Promise<MeshQueuedMessage[]> {
    if (!ID.test(device)) throw new Error('Invalid mesh ID');
    const result = await this.request('/inbox?device=' + encodeURIComponent(device)) as {messages?: unknown};
    if (!Array.isArray(result.messages)) throw new Error('Invalid mesh response');
    return result.messages.filter((m): m is MeshQueuedMessage =>
      !!m && typeof m === 'object' && m.to === device && typeof m.id === 'string' &&
      ID.test(m.id) && typeof m.senderDeviceId === 'string' && ID.test(m.senderDeviceId) &&
      typeof m.ciphertext === 'string' && m.ciphertext.length <= 60000);
  }
  /** Call only after decrypting, validating and durably applying the message. */
  async removeAfterApply(to: string, id: string): Promise<void> {
    if (!ID.test(to) || !ID.test(id)) throw new Error('Invalid mesh ID');
    await this.request('/ack', {to, id});
  }
}
