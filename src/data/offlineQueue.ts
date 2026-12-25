import type { OfflineQueueItem } from '../types';

// The legacy display queue is an activity projection, not the durable P2P outbox.
// Start empty; real delivery obligations live in peerOperationJournal.
export const INITIAL_OFFLINE_QUEUE: OfflineQueueItem[] = [];

/**
 * The legacy activity projection has no durable conflict-resolution contract.
 * Keep the item conflicted until a domain-aware operation is committed to the
 * canonical local database and the peer journal. Never infer delivery/resolution
 * from a UI selection.
 */
export function resolveOfflineConflict(
  queue: OfflineQueueItem[],
  itemId: string,
  _resolution: 'keep_local' | 'keep_server'
): OfflineQueueItem[] {
  return queue.some((item) => item.id === itemId) ? queue : queue;
}
