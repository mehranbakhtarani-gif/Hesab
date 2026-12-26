import { compareHlc, encodeHlc, generateUuidV4 } from './hlc';
import type {
  MergeResult,
  SyncCollectionName,
  SyncDeviceId,
  SyncFieldClocks,
  SyncLogMergeSummary,
  SyncOperation,
  SyncRecord,
  HlcTimestamp,
} from './types';

export function makeRecordCompositeKey(collection: SyncCollectionName, id: string): string {
  return `${collection}:${id}`;
}

export function createUpsertOperation<T extends Record<string, unknown>>(params: {
  collection: SyncCollectionName;
  recordId: string;
  deviceId: SyncDeviceId;
  hlc: HlcTimestamp;
  version: number;
  patch: Partial<T>;
  changedFields?: string[];
}): SyncOperation<T> {
  const fields = params.changedFields ?? Object.keys(params.patch);
  const fieldClocks: SyncFieldClocks = {};
  for (const field of fields) {
    fieldClocks[field] = params.hlc;
  }
  return {
    opId: generateUuidV4(),
    collection: params.collection,
    recordId: params.recordId,
    deviceId: params.deviceId,
    hlc: params.hlc,
    updatedAt: encodeHlc(params.hlc),
    version: params.version,
    type: 'upsert',
    patch: { ...params.patch },
    fieldClocks,
    createdAtIso: new Date().toISOString(),
    syncedToSupabase: false,
    syncedPeers: [],
  };
}

export function createSoftDeleteOperation<T extends Record<string, unknown> = Record<string, unknown>>(params: {
  collection: SyncCollectionName;
  recordId: string;
  deviceId: SyncDeviceId;
  hlc: HlcTimestamp;
  version: number;
}): SyncOperation<T> {
  return {
    opId: generateUuidV4(),
    collection: params.collection,
    recordId: params.recordId,
    deviceId: params.deviceId,
    hlc: params.hlc,
    updatedAt: encodeHlc(params.hlc),
    version: params.version,
    type: 'delete',
    patch: {},
    fieldClocks: { __deleted: params.hlc },
    createdAtIso: new Date().toISOString(),
    syncedToSupabase: false,
    syncedPeers: [],
  };
}

/**
 * Deterministic, commutative, associative, and idempotent merge of a single
 * operation onto an existing record using per-field HLC Last-Write-Wins +
 * deterministic deviceId tie-breaking. Never hard-deletes.
 */
export function applyOperationToRecord<T extends Record<string, unknown>>(
  existing: SyncRecord<T> | undefined,
  op: SyncOperation<T>
): MergeResult<T> {
  if (!existing) {
    const fieldClocks: SyncFieldClocks = { ...(op.fieldClocks ?? {}) };
    if (op.type === 'upsert') {
      for (const k of Object.keys(op.patch)) {
        if (!fieldClocks[k]) fieldClocks[k] = op.hlc;
      }
    } else if (!fieldClocks.__deleted) {
      fieldClocks.__deleted = op.hlc;
    }

    const created: SyncRecord<T> = {
      id: op.recordId,
      collection: op.collection,
      deviceId: op.deviceId,
      hlc: op.hlc,
      updatedAt: encodeHlc(op.hlc),
      version: Math.max(1, op.version),
      deleted: op.type === 'delete',
      payload: op.type === 'upsert' ? ({ ...op.patch } as T) : ({} as T),
      fieldClocks,
    };
    return { record: created, changed: true, conflictsResolved: 0 };
  }

  let changed = false;
  let conflictsResolved = 0;

  const existingClocks: SyncFieldClocks = { ...(existing.fieldClocks ?? {}) };
  const nextPayload: Record<string, unknown> = { ...existing.payload };

  const recordClockCmp = compareHlc(op.hlc, existing.hlc);

  if (op.type === 'delete') {
    const currentDeleteClock = existingClocks.__deleted ?? existing.hlc;
    const cmp = compareHlc(op.hlc, currentDeleteClock);
    if (cmp > 0) {
      existingClocks.__deleted = op.hlc;
      const nextHlc = recordClockCmp > 0 ? op.hlc : existing.hlc;
      return {
        record: {
          ...existing,
          deviceId: recordClockCmp > 0 ? op.deviceId : existing.deviceId,
          hlc: nextHlc,
          updatedAt: encodeHlc(nextHlc),
          version: Math.max(existing.version, op.version) + 1,
          deleted: true,
          payload: nextPayload as T,
          fieldClocks: existingClocks,
        },
        changed: !existing.deleted || recordClockCmp > 0,
        conflictsResolved: existing.deleted ? 0 : 1,
      };
    }
    return { record: existing, changed: false, conflictsResolved: 1 };
  }

  // Upsert: per-field LWW merge using HLC + deterministic deviceId tie-breaker
  for (const [field, incomingVal] of Object.entries(op.patch)) {
    const incomingClock = op.fieldClocks?.[field] ?? op.hlc;
    const currentClock = existingClocks[field];

    if (!currentClock) {
      nextPayload[field] = incomingVal;
      existingClocks[field] = incomingClock;
      changed = true;
      continue;
    }

    const cmp = compareHlc(incomingClock, currentClock);
    if (cmp > 0) {
      if (nextPayload[field] !== incomingVal) {
        conflictsResolved += 1;
      }
      nextPayload[field] = incomingVal;
      existingClocks[field] = incomingClock;
      changed = true;
    } else if (cmp < 0 && nextPayload[field] !== incomingVal) {
      conflictsResolved += 1;
    }
  }

  // If incoming upsert is strictly newer than the last delete clock, revive the record safely
  const deleteClock = existingClocks.__deleted;
  let nextDeleted = existing.deleted;
  if (deleteClock && compareHlc(op.hlc, deleteClock) > 0 && existing.deleted) {
    nextDeleted = false;
    changed = true;
    conflictsResolved += 1;
  }

  if (!changed && recordClockCmp <= 0) {
    return { record: existing, changed: false, conflictsResolved };
  }

  const nextHlc = recordClockCmp > 0 ? op.hlc : existing.hlc;
  const nextDeviceId = recordClockCmp > 0 ? op.deviceId : existing.deviceId;
  const nextVersion = changed ? Math.max(existing.version, op.version) + 1 : Math.max(existing.version, op.version);

  return {
    record: {
      ...existing,
      deviceId: nextDeviceId,
      hlc: nextHlc,
      updatedAt: encodeHlc(nextHlc),
      version: nextVersion,
      deleted: nextDeleted,
      payload: nextPayload as T,
      fieldClocks: existingClocks,
    },
    changed,
    conflictsResolved,
  };
}

/**
 * Append-only operation log merger (deduplicates by opId and sorts deterministically by HLC + opId).
 */
export function mergeOperationLogs(
  localOps: SyncOperation[],
  incomingOps: SyncOperation[]
): SyncLogMergeSummary {
  const byId = new Map<string, SyncOperation>();
  for (const op of localOps) {
    byId.set(op.opId, op);
  }

  const addedOps: SyncOperation[] = [];
  let duplicatesSkipped = 0;

  for (const op of incomingOps) {
    if (!op || !op.opId) continue;
    const existing = byId.get(op.opId);
    if (existing) {
      duplicatesSkipped += 1;
      const mergedPeers = Array.from(new Set([...(existing.syncedPeers ?? []), ...(op.syncedPeers ?? [])]));
      byId.set(op.opId, {
        ...existing,
        syncedToSupabase: Boolean(existing.syncedToSupabase || op.syncedToSupabase),
        syncedPeers: mergedPeers,
      });
      continue;
    }
    byId.set(op.opId, op);
    addedOps.push(op);
  }

  const mergedOps = Array.from(byId.values()).sort((a, b) => {
    const cmp = compareHlc(a.hlc, b.hlc);
    if (cmp !== 0) return cmp;
    return a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0;
  });

  return { mergedOps, addedOps, duplicatesSkipped };
}

/**
 * Deterministically materializes a record map from any permutation of operations.
 */
export function materializeRecordsFromOps(
  ops: SyncOperation[],
  seedRecords: SyncRecord[] = []
): { records: Map<string, SyncRecord>; conflictsResolved: number; recordsUpdated: number } {
  const records = new Map<string, SyncRecord>();
  for (const rec of seedRecords) {
    records.set(makeRecordCompositeKey(rec.collection, rec.id), rec);
  }

  const sortedOps = [...ops].sort((a, b) => {
    const cmp = compareHlc(a.hlc, b.hlc);
    if (cmp !== 0) return cmp;
    return a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0;
  });

  let conflictsResolved = 0;
  let recordsUpdated = 0;

  for (const op of sortedOps) {
    const key = makeRecordCompositeKey(op.collection, op.recordId);
    const prev = records.get(key);
    const res = applyOperationToRecord(prev, op);
    if (res.changed) {
      recordsUpdated += 1;
    }
    conflictsResolved += res.conflictsResolved;
    records.set(key, res.record);
  }

  return { records, conflictsResolved, recordsUpdated };
}

/**
 * Computes delta operations after a given encoded HLC string (or ISO timestamp fallback).
 */
export function computeDeltaOperations(
  allOps: SyncOperation[],
  sinceCursor: string | null | undefined,
  options?: { excludePeer?: SyncDeviceId }
): SyncOperation[] {
  return allOps.filter((op) => {
    if (options?.excludePeer && (op.syncedPeers ?? []).includes(options.excludePeer)) {
      return false;
    }
    if (!sinceCursor) return true;
    return op.updatedAt > sinceCursor || op.createdAtIso > sinceCursor;
  });
}

/**
 * Computes exact record-level delta comparing two states to verify newer local data is never overwritten.
 */
export function mergeIncomingOperationsIntoRecords(
  currentRecords: SyncRecord[],
  incomingOps: SyncOperation[]
): { nextRecords: SyncRecord[]; recordsUpdated: number; conflictsResolved: number; newerLocalKept: number } {
  const map = new Map<string, SyncRecord>();
  for (const r of currentRecords) {
    map.set(makeRecordCompositeKey(r.collection, r.id), r);
  }

  const sorted = [...incomingOps].sort((a, b) => {
    const cmp = compareHlc(a.hlc, b.hlc);
    if (cmp !== 0) return cmp;
    return a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0;
  });

  let recordsUpdated = 0;
  let conflictsResolved = 0;
  let newerLocalKept = 0;

  for (const op of sorted) {
    const key = makeRecordCompositeKey(op.collection, op.recordId);
    const prev = map.get(key);
    if (prev && compareHlc(op.hlc, prev.hlc) < 0) {
      newerLocalKept += 1;
    }
    const res = applyOperationToRecord(prev, op);
    map.set(key, res.record);
    if (res.changed) recordsUpdated += 1;
    conflictsResolved += res.conflictsResolved;
  }

  return {
    nextRecords: Array.from(map.values()),
    recordsUpdated,
    conflictsResolved,
    newerLocalKept,
  };
}
