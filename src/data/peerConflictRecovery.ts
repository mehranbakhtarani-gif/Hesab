/**
 * Replay P2P conflict-resolution intents after a browser restart.
 *
 * The peer journal and canonical business database are separate IndexedDB
 * databases, so this is an idempotent two-phase recovery saga, not a
 * cross-database atomic transaction. A resolving row is finalized only after
 * its selected payload has been validated and durably committed.
 */

export interface RecoveringPeerConflict {
  id: string;
  recordKey: string;
  status: 'open' | 'resolving' | 'resolved';
  resolution?: {
    choice: 'local' | 'remote';
    chosenPayload: unknown;
    startedAt: string;
    completedAt?: string;
  };
}

export interface PeerConflictRecoveryDependencies {
  conflicts: RecoveringPeerConflict[];
  isPayloadValid: (recordKey: string, payload: unknown) => boolean;
  commitPayload: (recordKey: string, payload: unknown) => Promise<unknown>;
  finalizeConflict: (conflictId: string) => Promise<unknown>;
}

export interface PeerConflictRecoveryResult {
  replayedConflictIds: string[];
  recoveredValues: Record<string, unknown>;
}

/**
 * Replay only persisted 'resolving' intents, in journal order.
 * If commit or finalization fails, throw and leave the intent recoverable.
 * Repeating a commit is required to be idempotent by the caller.
 */
export async function recoverResolvingPeerConflicts(
  dependencies: PeerConflictRecoveryDependencies,
): Promise<PeerConflictRecoveryResult> {
  const replayedConflictIds: string[] = [];
  const recoveredValues: Record<string, unknown> = {};

  for (const conflict of dependencies.conflicts) {
    if (conflict.status !== 'resolving') continue;
    const resolution = conflict.resolution;
    if (!resolution || !dependencies.isPayloadValid(conflict.recordKey, resolution.chosenPayload)) {
      throw new Error(`بازیابی تعارض P2P «${conflict.id}» متوقف شد؛ قصد حل یا دادهٔ انتخاب‌شده معتبر نیست.`);
    }

    await dependencies.commitPayload(conflict.recordKey, resolution.chosenPayload);
    await dependencies.finalizeConflict(conflict.id);

    recoveredValues[conflict.recordKey] = resolution.chosenPayload;
    replayedConflictIds.push(conflict.id);
  }

  return { replayedConflictIds, recoveredValues };
}
