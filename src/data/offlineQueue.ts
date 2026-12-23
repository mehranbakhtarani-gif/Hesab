import type { OfflineQueueItem } from '../types';

// The legacy display queue is an activity projection, not the durable P2P outbox.
// Start empty; real delivery obligations live in peerOperationJournal.
export const INITIAL_OFFLINE_QUEUE: OfflineQueueItem[] = [];

export function resolveOfflineConflict(
  queue: OfflineQueueItem[],
  itemId: string,
  resolution: 'keep_local' | 'keep_server'
): OfflineQueueItem[] {
  if (!queue.some((item) => item.id === itemId)) return queue;
  return queue.map((item) => {
    if (item.id !== itemId) return item;
    return {
      ...item,
      status: 'synced',
      payloadSummary:
        resolution === 'keep_local'
          ? `اعمال نسخه محلی: ${item.localVersion ?? item.payloadSummary}`
          : `اعمال نسخه سرور/همکار: ${item.serverVersion ?? item.payloadSummary}`,
    };
  });
}
