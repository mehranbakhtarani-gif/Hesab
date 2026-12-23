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
  originDeviceId?: string;
  operationId?: string | null;
  localPayload?: unknown;
  remotePayload?: unknown;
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
  publishResolution?: (conflict: RecoveringPeerConflict, choice: 'local' | 'remote', chosenPayload: unknown) => Promise<unknown>;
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
    if (conflict.originDeviceId && conflict.originDeviceId !== 'unknown') {
      if (!dependencies.publishResolution) throw new Error(`انتشار نتیجهٔ تعارض «${conflict.id}» برای دستگاه مبدأ پیکربندی نشده است.`);
      await dependencies.publishResolution(conflict, resolution.choice, resolution.chosenPayload);
    }
    await dependencies.finalizeConflict(conflict.id);

    recoveredValues[conflict.recordKey] = resolution.chosenPayload;
    replayedConflictIds.push(conflict.id);
  }

  return { replayedConflictIds, recoveredValues };
}

export interface DurablePeerConflictResolutionRequest {
  conflictId: string;
  recordKey: string;
  localPayload: unknown;
  remotePayload: unknown;
  choice: 'local' | 'remote';
  originDeviceId?: string;
  operationId?: string | null;
  fromName?: string;
}

export interface DurablePeerConflictResolutionDependencies {
  isPayloadValid: (recordKey: string, payload: unknown) => boolean;
  beginResolution: (
    conflictId: string,
    choice: 'local' | 'remote',
  ) => Promise<RecoveringPeerConflict>;
  commitPayload: (recordKey: string, payload: unknown) => Promise<unknown>;
  finalizeConflict: (conflictId: string) => Promise<unknown>;
  publishResolution?: (request: DurablePeerConflictResolutionRequest & { chosenPayload: unknown }) => Promise<unknown>;
}

/**
 * Resolve a conflict as a durable saga: validate, persist the chosen intent,
 * commit the canonical record, then finalize the journal. If either durable
 * write fails, the resolving intent remains available for retry/restart.
 */
export async function resolveDurablePeerConflict(
  request: DurablePeerConflictResolutionRequest,
  dependencies: DurablePeerConflictResolutionDependencies,
): Promise<{ conflictId: string; recordKey: string; choice: 'local' | 'remote'; chosenPayload: unknown }> {
  const requestedPayload = request.choice === 'local' ? request.localPayload : request.remotePayload;
  if (!dependencies.isPayloadValid(request.recordKey, requestedPayload)) {
    throw new Error('نسخهٔ انتخاب‌شده با قرارداد دادهٔ این بخش سازگار نیست.');
  }

  const intent = await dependencies.beginResolution(request.conflictId, request.choice);
  const chosenPayload = intent.resolution?.chosenPayload;
  if (intent.id !== request.conflictId || intent.recordKey !== request.recordKey ||
      intent.status !== 'resolving' || !intent.resolution ||
      intent.resolution.choice !== request.choice ||
      !dependencies.isPayloadValid(request.recordKey, chosenPayload)) {
    throw new Error('قصد بازیابی پایدار معتبر نیست؛ هیچ داده‌ای اعمال نشد.');
  }

  await dependencies.commitPayload(request.recordKey, chosenPayload);
  if (request.originDeviceId && request.originDeviceId !== 'unknown') {
    if (!dependencies.publishResolution) throw new Error('انتشار نتیجهٔ حل تعارض برای دستگاه مبدأ پیکربندی نشده است.');
    await dependencies.publishResolution({ ...request, chosenPayload });
  }
  await dependencies.finalizeConflict(request.conflictId);
  return {
    conflictId: request.conflictId,
    recordKey: request.recordKey,
    choice: request.choice,
    chosenPayload,
  };
}


/** Stable outbound identity for retries of one user-approved conflict resolution. */
export function createPeerConflictResolutionOperationId(conflictId: string): string {
  const normalized = conflictId.trim();
  if (!normalized) throw new Error('شناسهٔ تعارض برای انتشار نتیجهٔ حل الزامی است.');
  return `p2p-conflict-resolution-${encodeURIComponent(normalized)}`;
}
