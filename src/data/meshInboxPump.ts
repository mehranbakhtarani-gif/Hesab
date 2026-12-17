import type { MeshHttpTransport, MeshQueuedMessage } from './meshHttpTransport';

/** Handler must authenticate, decrypt and durably apply (or deduplicate) before resolving.
 * A failed message remains queued. The caller schedules retries and handles ACK envelopes.
 */
export class MeshInboxPump {
  private running: Promise<{ applied: number; failed: number }> | null = null;
  constructor(private transport: Pick<MeshHttpTransport, 'inbox' | 'removeAfterApply'>,
    private deviceId: string, private apply: (message: MeshQueuedMessage) => Promise<void>) {}
  poll(): Promise<{ applied: number; failed: number }> {
    if (this.running) return this.running;
    const run = async () => {
      const messages = await this.transport.inbox(this.deviceId);
      let applied = 0, failed = 0;
      for (const message of messages) {
        try {
          await this.apply(message);
          await this.transport.removeAfterApply(this.deviceId, message.id);
          applied++;
        } catch { failed++; }
      }
      return { applied, failed };
    };
    this.running = run().finally(() => { this.running = null; });
    return this.running;
  }
}
