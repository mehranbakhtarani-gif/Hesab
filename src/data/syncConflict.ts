import type { JournalEntry } from '../types';
import type { SyncTombstoneRecord } from './db';

export type SyncConflictEntityType = SyncTombstoneRecord['entityType'];
export type SyncConflictKind = 'identical' | 'local_only' | 'remote_only' | 'modified' | 'deleted' | 'deleted_vs_modified';
export type SyncConflictChoice = 'keep_local' | 'accept_remote';

export interface SyncConflictInput {
  entityType: SyncConflictEntityType;
  entityId: string;
  localRecord: unknown | null;
  remoteRecord: unknown | null;
  localTombstone?: SyncTombstoneRecord | null;
  remoteTombstone?: SyncTombstoneRecord | null;
}

export interface SyncConflictAnalysis {
  kind: SyncConflictKind;
  requiresUserChoice: boolean;
  localDeleted: boolean;
  remoteDeleted: boolean;
  financialConflict: boolean;
}

export interface SyncConflictResolution {
  ok: boolean;
  reason?: string;
  record: unknown | null;
  tombstone: SyncTombstoneRecord | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (!isRecord(value)) return JSON.stringify(value) ?? String(value);
  const ignored = new Set(['updatedAt', 'deviceId', 'syncRevision', 'lastSyncedAt']);
  return `{${Object.keys(value).filter((key) => !ignored.has(key)).sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
}

function hasPostedJournal(value: unknown): boolean {
  return isRecord(value) && value.status === 'posted';
}

function hasSettledInvoice(value: unknown): boolean {
  return isRecord(value) && value.status === 'settled';
}

function hasSettledCheck(value: unknown): boolean {
  return isRecord(value) && value.settled === true;
}

function hasConsumedInventory(value: unknown): boolean {
  return isRecord(value) && typeof value.qtyRemaining === 'number' &&
    typeof value.qtyReceived === 'number' && value.qtyRemaining < value.qtyReceived;
}

function hasRemainingInventory(value: unknown): boolean {
  return isRecord(value) && typeof value.qtyRemaining === 'number' && value.qtyRemaining > 0;
}

export function analyzeSyncConflict(input: SyncConflictInput): SyncConflictAnalysis {
  const localDeleted = Boolean(input.localTombstone);
  const remoteDeleted = Boolean(input.remoteTombstone);
  const hasLocal = input.localRecord !== null && input.localRecord !== undefined;
  const hasRemote = input.remoteRecord !== null && input.remoteRecord !== undefined;

  let kind: SyncConflictKind;
  if (localDeleted && remoteDeleted) {
    kind = 'deleted';
  } else if ((localDeleted && hasRemote) || (remoteDeleted && hasLocal)) {
    kind = 'deleted_vs_modified';
  } else if (hasLocal && hasRemote) {
    kind = canonicalize(input.localRecord) === canonicalize(input.remoteRecord) ? 'identical' : 'modified';
  } else if (hasLocal) {
    kind = 'local_only';
  } else if (hasRemote) {
    kind = 'remote_only';
  } else {
    kind = 'identical';
  }

  const requiresUserChoice = kind === 'modified' || kind === 'deleted_vs_modified';
  return {
    kind,
    requiresUserChoice,
    localDeleted,
    remoteDeleted,
    financialConflict: requiresUserChoice && (
      input.entityType === 'journal' || input.entityType === 'invoice' ||
      input.entityType === 'check' || input.entityType === 'inventory'
    ),
  };
}

/**
 * Resolves one record explicitly. No timestamp-based last-write-wins is used.
 * A posted journal conflict is blocked because replacing it would rewrite accounting history.
 */
export function resolveSyncConflict(
  input: SyncConflictInput,
  choice: SyncConflictChoice,
): SyncConflictResolution {
  const analysis = analyzeSyncConflict(input);
  if (input.entityType === 'invoice' && analysis.requiresUserChoice &&
      (hasSettledInvoice(input.localRecord) || hasSettledInvoice(input.remoteRecord))) {
    return { ok: false, reason: 'فاکتور تسویه‌شده در همگام‌سازی قابل جایگزینی نیست؛ ابتدا عملیات اصلاحی مستقل ثبت شود.', record: null, tombstone: null };
  }
  if (input.entityType === 'check' && analysis.requiresUserChoice &&
      (hasSettledCheck(input.localRecord) || hasSettledCheck(input.remoteRecord))) {
    return { ok: false, reason: 'چک تعیین‌تکلیف‌شده در همگام‌سازی قابل جایگزینی نیست.', record: null, tombstone: null };
  }
  if (input.entityType === 'asset' && analysis.requiresUserChoice &&
      (input.localRecord !== null && input.localRecord !== undefined || input.remoteTombstone)) {
    return { ok: false, reason: 'دارایی ثابت از مسیر همگام‌سازی حذف نمی‌شود؛ واگذاری و سند خروج باید ثبت شود.', record: null, tombstone: null };
  }
  if (input.entityType === 'inventory' && analysis.requiresUserChoice && input.remoteTombstone &&
      hasRemainingInventory(input.localRecord)) {
    return { ok: false, reason: 'لایه انبار دارای موجودی باقی‌مانده قابل حذف از مسیر همگام‌سازی نیست.', record: null, tombstone: null };
  }
  if (input.entityType === 'inventory' && analysis.requiresUserChoice &&
      (hasConsumedInventory(input.localRecord) || hasConsumedInventory(input.remoteRecord))) {
    return { ok: false, reason: 'لایه انبار دارای گردش مصرف‌شده باید با عملیات انبار تطبیق داده شود و قابل جایگزینی مستقیم نیست.', record: null, tombstone: null };
  }

  if (input.entityType === 'journal' && analysis.requiresUserChoice &&
      (hasPostedJournal(input.localRecord) || hasPostedJournal(input.remoteRecord))) {
    return {
      ok: false,
      reason: 'تعارض سند قطعی با انتخاب نسخه جایگزین حل نمی‌شود؛ باید سند اصلاحی یا برگشت ثبت شود.',
      record: null,
      tombstone: null,
    };
  }

  if (choice === 'keep_local') {
    if (input.localTombstone) {
      return { ok: true, record: null, tombstone: input.localTombstone };
    }
    if (input.localRecord === null || input.localRecord === undefined) {
      return { ok: false, reason: 'نسخه محلی برای حفظ وجود ندارد.', record: null, tombstone: null };
    }
    return { ok: true, record: input.localRecord, tombstone: null };
  }

  if (input.remoteTombstone) {
    return { ok: true, record: null, tombstone: input.remoteTombstone };
  }
  if (input.remoteRecord === null || input.remoteRecord === undefined) {
    return { ok: false, reason: 'نسخه همتا برای بازیابی وجود ندارد.', record: null, tombstone: null };
  }
  if (input.entityType === 'journal') {
    const remote = input.remoteRecord as JournalEntry;
    if (remote.status !== 'draft' && remote.status !== 'posted') {
      return { ok: false, reason: 'وضعیت سند همتا معتبر نیست.', record: null, tombstone: null };
    }
  }
  return { ok: true, record: input.remoteRecord, tombstone: null };
}
