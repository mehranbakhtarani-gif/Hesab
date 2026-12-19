import type { LocalRecordRow } from './localDatabase';
import type { SharedRecord } from './sharedSync';

export type SnapshotDecision =
  | { kind: 'apply_remote'; remote: SharedRecord }
  | { kind: 'already_in_sync'; remote: SharedRecord }
  | { kind: 'preserve_local_conflict'; local: LocalRecordRow; remote: SharedRecord };

/** Stable comparison avoids false conflicts caused only by object key ordering. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

export function areSharedValuesEqual(left: unknown, right: unknown): boolean {
  return canonical(left) === canonical(right);
}

/**
 * Reconcile a remote snapshot without ever overwriting an existing local value.
 * Local-only records are intentionally not included: publishing them requires a
 * separate explicit bootstrap decision after the remote snapshot is inspected.
 */
export function planSnapshotReconciliation(
  localRows: readonly LocalRecordRow[],
  remoteRecords: readonly SharedRecord[],
): SnapshotDecision[] {
  const localByKey = new Map(localRows.map((row) => [row.key, row]));
  return remoteRecords.map((remote) => {
    const local = localByKey.get(remote.record_key);
    if (!local) return { kind: 'apply_remote', remote };
    if (remote.deleted_at && local.deleted) return { kind: 'already_in_sync', remote };
    if (!remote.deleted_at && !local.deleted && areSharedValuesEqual(local.data, remote.record_data)) {
      return { kind: 'already_in_sync', remote };
    }
    return { kind: 'preserve_local_conflict', local, remote };
  });
}


/** Prefer the current durable local row over an older outbox payload when opening a conflict. */
export function selectConflictLocalValue(
  fallback: { data: unknown; deleted?: boolean },
  latest?: Pick<LocalRecordRow, 'data' | 'deleted'>,
): { data: unknown; deleted: boolean } {
  const selected = latest ?? fallback;
  return { data: selected.data, deleted: selected.deleted === true };
}
