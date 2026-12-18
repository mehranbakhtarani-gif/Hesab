import {
  applySharedChanges,
  normalizeRemoteDeviceId,
  fetchSharedSnapshot,
  getSavedSharedSession,
  pullSharedChanges,
  type SharedDeviceId,
  type SharedRecord,
  type SharedRecordKey,
} from './sharedSync';
import {
  isLocalSyncBootstrapped,
  listLocalRecords,
  listLocalSyncConflicts,
  listPendingLocalChanges,
  markLocalChangeConflict,
  markLocalChangesSynced,
  acknowledgeLocalChanges,
  markLocalSyncBootstrapped,
  saveLocalSyncConflict,
  setLocalSyncCursor,
  getLocalSyncCursor,
  updateLocalRemoteVersion,
  writeRemoteTombstone,
  enqueueLocalRecordForSync,
  persistLocalRecord,
  toSharedChange,
  type LocalSyncConflict,
} from './localDatabase';
import { applyRemoteSharedRecord, applyResolvedSharedRecord, migrateLegacyStorageToIndexedDB } from './storage';
import { areSharedValuesEqual, planSnapshotReconciliation } from './sharedSyncPlanner';

export interface SharedSyncResult {
  status: 'synced' | 'offline' | 'no_session';
  appliedRemote: number;
  pushedLocal: number;
  conflicts: number;
  cursor: number;
}

function operationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  throw new Error('ساخت شناسه یکتای عملیات همگام‌سازی ممکن نشد.');
}

async function saveConflict(
  recordKey: SharedRecordKey,
  localData: unknown,
  remote: SharedRecord | null,
  localDeleted = false,
): Promise<void> {
  const id = `${recordKey}:${remote?.version ?? 0}:${Date.now()}`;
  const pendingForRecord = (await listPendingLocalChanges(100))
    .filter((row) => row.recordKey === recordKey);
  for (const row of pendingForRecord) {
    await markLocalChangeConflict(row.id, {
      reason: 'remote_version_changed',
      remoteVersion: remote?.version ?? 0,
    });
  }
  await saveLocalSyncConflict({
    id,
    recordKey,
    localData,
    localDeleted,
    remoteData: remote?.record_data ?? null,
    remoteVersion: remote?.version ?? 0,
    remoteDeleted: Boolean(remote?.deleted_at),
    remoteDevice: normalizeRemoteDeviceId(remote?.updated_by_device),
    createdAt: new Date().toISOString(),
    status: 'open',
  });
}

async function pushPending(): Promise<{ pushed: number; conflicts: number }> {
  const pending = await listPendingLocalChanges(100);
  if (!pending.length) return { pushed: 0, conflicts: 0 };
  try {
    const result = await applySharedChanges(pending.map(toSharedChange), undefined, operationId());
    if (result.status !== 'applied') return { pushed: 0, conflicts: 0 };
    const remoteVersions = Object.fromEntries(
      (result.records ?? []).map((record) => [record.record_key, Number(record.version)]),
    );
    await acknowledgeLocalChanges(pending, remoteVersions);
    for (const record of result.records ?? []) {
      await updateLocalRemoteVersion(record.record_key, Number(record.version));
    }
    return { pushed: pending.length, conflicts: 0 };
  } catch (error) {
    const failure = error as Error & { status?: number; details?: unknown };
    if (failure.status !== 409) throw error;
    const detail = (failure.details ?? {}) as { record_key?: SharedRecordKey };
    const conflictKey = detail.record_key;
    const snapshot = await fetchSharedSnapshot();
    const remote = conflictKey
      ? snapshot.records.find((row) => row.record_key === conflictKey) ?? null
      : null;
    const affected = conflictKey ? pending.filter((row) => row.recordKey === conflictKey) : pending.slice(0, 1);
    for (const row of affected) {
      await markLocalChangeConflict(row.id, failure.details ?? { message: failure.message });
      await saveConflict(row.recordKey, row.data, remote, row.deleted);
    }
    return { pushed: 0, conflicts: affected.length };
  }
}

/**
 * Online sync cycle. First sync reconciles a full snapshot before publishing any
 * local-only keys. Later cycles pull remote events before pushing local outbox rows.
 */
async function runSharedSyncCycleInternal(): Promise<SharedSyncResult> {
  const session = getSavedSharedSession();
  if (!session) return { status: 'no_session', appliedRemote: 0, pushedLocal: 0, conflicts: 0, cursor: 0 };

  await migrateLegacyStorageToIndexedDB();
  let appliedRemote = 0;
  let conflicts = 0;
  let cursor = await getLocalSyncCursor();

  if (!(await isLocalSyncBootstrapped())) {
    const snapshot = await fetchSharedSnapshot(session);
    const localRows = await listLocalRecords();
    const remoteKeys = new Set(snapshot.records.map((row) => row.record_key));
    const decisions = planSnapshotReconciliation(localRows, snapshot.records);

    for (const decision of decisions) {
      if (decision.kind === 'already_in_sync') {
        await updateLocalRemoteVersion(decision.remote.record_key, decision.remote.version);
      } else if (decision.kind === 'apply_remote') {
        await applyRemoteSharedRecord(decision.remote);
        appliedRemote += 1;
      } else {
        await saveConflict(decision.local.key, decision.local.data, decision.remote, decision.local.deleted);
        conflicts += 1;
      }
    }

    // Only keys absent from the remote snapshot are eligible for initial upload.
    // Differing keys are held as explicit conflicts and are never overwritten.
    for (const row of localRows) {
      if (!remoteKeys.has(row.key) && !row.deleted) {
        await enqueueLocalRecordForSync(row.key, row.data, 0, false);
      }
    }
    cursor = snapshot.latestEventId;
    await setLocalSyncCursor(cursor);
    await markLocalSyncBootstrapped();
  } else {
    let keepPulling = true;
    let pages = 0;
    while (keepPulling && pages < 20) {
      const page = await pullSharedChanges(cursor, session);
      if (page.resetRequired) {
        // Retention-window recovery follows the same non-destructive snapshot planner.
        const localRows = await listLocalRecords();
        const remoteKeys = new Set(page.records.map((row) => row.record_key));
        const decisions = planSnapshotReconciliation(localRows, page.records);
        for (const decision of decisions) {
          if (decision.kind === 'already_in_sync') {
            await updateLocalRemoteVersion(decision.remote.record_key, decision.remote.version);
          } else if (decision.kind === 'apply_remote') {
            await applyRemoteSharedRecord(decision.remote);
            appliedRemote += 1;
          } else {
            await saveConflict(decision.local.key, decision.local.data, decision.remote, decision.local.deleted);
            conflicts += 1;
          }
        }
        // Local-only values remain untouched; they can be uploaded only after the
        // server snapshot has been fully reconciled on this device.
        for (const row of localRows) {
          if (!remoteKeys.has(row.key) && !row.deleted) {
            await enqueueLocalRecordForSync(row.key, row.data, 0, false);
          }
        }
      } else {
        for (const item of page.changes) {
          const event = item as {
            event_id: number; record_key: SharedRecordKey; record_version: number;
            device_id: unknown; event_type: 'upsert' | 'delete';
            record_data: unknown; created_at: string;
          };
          const local = (await listLocalRecords()).find((row) => row.key === event.record_key);
          const remote: SharedRecord = {
            record_key: event.record_key,
            record_data: event.record_data,
            version: Number(event.record_version),
            updated_by_device: normalizeRemoteDeviceId(event.device_id),
            updated_at: event.created_at,
            deleted_at: event.event_type === 'delete' ? event.created_at : null,
          };
          if (!local) {
            if (remote.deleted_at) await writeRemoteTombstone(remote.record_key, remote.version);
            else await applyRemoteSharedRecord(remote);
            appliedRemote += 1;
          } else if (
            (remote.deleted_at && local.deleted) ||
            (!remote.deleted_at && !local.deleted && areSharedValuesEqual(local.data, remote.record_data))
          ) {
            await updateLocalRemoteVersion(remote.record_key, remote.version);
            // If another device has already written the exact same value, the
            // local pending edit is satisfied and must not be retried against
            // the now-advanced server version.
            const matchingPending = (await listPendingLocalChanges(100))
              .filter((row) => row.recordKey === remote.record_key &&
                ((remote.deleted_at && row.deleted) ||
                 (!remote.deleted_at && !row.deleted && areSharedValuesEqual(row.data, remote.record_data))));
            if (matchingPending.length) {
              await markLocalChangesSynced(matchingPending.map((row) => row.id));
            }
          } else {
            await saveConflict(remote.record_key, local.data, remote, local.deleted);
            conflicts += 1;
          }
        }
      }
      cursor = page.cursor;
      await setLocalSyncCursor(cursor);
      keepPulling = page.hasMore;
      pages += 1;
    }
  }

  const pushed = await pushPending();
  return {
    status: 'synced',
    appliedRemote,
    pushedLocal: pushed.pushed,
    conflicts: conflicts + pushed.conflicts,
    cursor,
  };
}

let activeSyncCycle: Promise<SharedSyncResult> | null = null;

/**
 * Coalesce concurrent sync triggers in this JavaScript runtime. Focus, online,
 * timer and post-save events share one in-flight cycle instead of racing cursors
 * or sending the same outbox batch concurrently.
 */
export function runSharedSyncCycle(): Promise<SharedSyncResult> {
  if (activeSyncCycle) return activeSyncCycle;
  const cycle = typeof navigator !== 'undefined' && 'locks' in navigator
    ? navigator.locks.request('hesab-shared-sync-cycle', { mode: 'exclusive' }, () => runSharedSyncCycleInternal())
    : runSharedSyncCycleInternal();
  activeSyncCycle = cycle;
  void cycle.finally(() => {
    if (activeSyncCycle === cycle) activeSyncCycle = null;
  }).catch(() => {
    // The original caller receives the rejection; this handler prevents an
    // unhandled rejection from the cleanup promise.
  });
  return cycle;
}


export async function resolveSharedSyncConflict(
  conflictId: string,
  choice: 'local' | 'remote',
): Promise<void> {
  const conflict = (await listLocalSyncConflicts()).find((item) => item.id === conflictId);
  if (!conflict) throw new Error('تعارض موردنظر دیگر وجود ندارد.');
  if (choice === 'local') {
    await persistLocalRecord(conflict.recordKey, conflict.localData, {
      expectedVersion: conflict.remoteVersion,
      enqueueForSync: true,
      deleted: Boolean(conflict.localDeleted),
      allowConflictQueue: true,
    });
  } else {
    await applyResolvedSharedRecord(
      conflict.recordKey,
      conflict.remoteData,
      conflict.remoteVersion,
      conflict.remoteDeleted,
    );
  }
  const resolved: LocalSyncConflict = { ...conflict, status: 'resolved' };
  await saveLocalSyncConflict(resolved);
}
