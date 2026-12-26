import { decodeHlc } from './hlc';
import {
  mergeIncomingOperationsIntoRecords,
  mergeOperationLogs,
} from './mergeEngine';
import type {
  BackupImportSummary,
  HlcTimestamp,
  SyncBackupFile,
  SyncDeviceId,
  SyncOperation,
  SyncRecord,
} from './types';
import { isValidSyncDeviceId } from './types';

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

export function supportsFileSystemAccess(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export async function pickLocalBackupDirectory(): Promise<{
  handle: FileSystemDirectoryHandle;
  name: string;
} | null> {
  if (!supportsFileSystemAccess()) return null;
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker!;
  const handle = await picker({ mode: 'readwrite' });
  return { handle, name: handle.name || 'پوشه انتخاب‌شده' };
}

export function buildSyncBackupFile(params: {
  sourceDeviceId: SyncDeviceId;
  hlc: HlcTimestamp;
  records: SyncRecord[];
  operations: SyncOperation[];
}): SyncBackupFile {
  return {
    format: 'billion-hesab-conflict-free-backup',
    schemaVersion: 1,
    exportedAtIso: new Date().toISOString(),
    sourceDeviceId: params.sourceDeviceId,
    hlc: params.hlc,
    recordsCount: params.records.length,
    operationsCount: params.operations.length,
    operations: params.operations,
    records: params.records,
  };
}

export function makeBackupFilename(deviceId: SyncDeviceId, now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `billion-hesab-backup-${deviceId}-${stamp}.json`;
}

export async function writeBackupToDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  backup: SyncBackupFile
): Promise<{ filename: string; method: 'folder' }> {
  const filename = makeBackupFilename(backup.sourceDeviceId);
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(JSON.stringify(backup, null, 2));
  await writable.close();
  return { filename, method: 'folder' };
}

export function downloadBackupFileFallback(backup: SyncBackupFile): {
  filename: string;
  method: 'download';
} {
  const filename = makeBackupFilename(backup.sourceDeviceId);
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { filename, method: 'download' };
}

export function parseSyncBackupJson(rawText: string): SyncBackupFile {
  const parsed = JSON.parse(rawText) as Partial<SyncBackupFile>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('فرمت فایل پشتیبان نامعتبر است.');
  }
  if (parsed.format !== 'billion-hesab-conflict-free-backup' || parsed.schemaVersion !== 1) {
    throw new Error('این فایل متعلق به فرمت همگام‌سازی بدون تعارض بیلیون حساب نیست.');
  }
  if (!isValidSyncDeviceId(parsed.sourceDeviceId)) {
    throw new Error('شناسه دستگاه در فایل پشتیبان معتبر نیست.');
  }
  if (!Array.isArray(parsed.operations) || !Array.isArray(parsed.records)) {
    throw new Error('ساختار عملیات یا رکوردها در فایل پشتیبان ناقص است.');
  }
  const safeHlc =
    parsed.hlc && typeof parsed.hlc === 'object'
      ? parsed.hlc
      : decodeHlc(parsed.operations[0]?.updatedAt ?? '') ?? {
          physical: Date.now(),
          counter: 0,
          deviceId: parsed.sourceDeviceId,
        };

  return {
    format: 'billion-hesab-conflict-free-backup',
    schemaVersion: 1,
    exportedAtIso: typeof parsed.exportedAtIso === 'string' ? parsed.exportedAtIso : new Date().toISOString(),
    sourceDeviceId: parsed.sourceDeviceId,
    hlc: safeHlc,
    recordsCount: parsed.records.length,
    operationsCount: parsed.operations.length,
    operations: parsed.operations,
    records: parsed.records,
  };
}

/**
 * Merges a parsed backup file into current local records & operation log
 * WITHOUT overwriting any newer local changes.
 */
export function mergeBackupIntoLocalState(params: {
  backup: SyncBackupFile;
  localRecords: SyncRecord[];
  localOps: SyncOperation[];
}): {
  mergedOps: SyncOperation[];
  nextRecords: SyncRecord[];
  summary: BackupImportSummary;
} {
  // Include record envelopes synthesized from backup.records only when missing from backup.operations
  const opIds = new Set(params.backup.operations.map((o) => o.opId));
  const synthesizedFromRecords: SyncOperation[] = [];
  for (const rec of params.backup.records) {
    const hasOp = params.backup.operations.some(
      (o) => o.collection === rec.collection && o.recordId === rec.id && o.updatedAt === rec.updatedAt
    );
    if (!hasOp) {
      const syntheticId = `bak-${rec.collection}-${rec.id}-${rec.updatedAt}`;
      if (!opIds.has(syntheticId)) {
        opIds.add(syntheticId);
        synthesizedFromRecords.push({
          opId: syntheticId,
          collection: rec.collection,
          recordId: rec.id,
          deviceId: rec.deviceId,
          hlc: rec.hlc,
          updatedAt: rec.updatedAt,
          version: rec.version,
          type: rec.deleted ? 'delete' : 'upsert',
          patch: rec.payload,
          fieldClocks: rec.fieldClocks,
          createdAtIso: new Date(rec.hlc.physical || Date.now()).toISOString(),
          syncedToSupabase: false,
          syncedPeers: [params.backup.sourceDeviceId],
        });
      }
    }
  }

  const incomingOps = [...params.backup.operations, ...synthesizedFromRecords];
  const logMerge = mergeOperationLogs(params.localOps, incomingOps);
  const recMerge = mergeIncomingOperationsIntoRecords(params.localRecords, incomingOps);

  return {
    mergedOps: logMerge.mergedOps,
    nextRecords: recMerge.nextRecords,
    summary: {
      sourceDeviceId: params.backup.sourceDeviceId,
      addedOperations: logMerge.addedOps.length,
      duplicatesSkipped: logMerge.duplicatesSkipped,
      recordsUpdated: recMerge.recordsUpdated,
      conflictsResolved: recMerge.conflictsResolved,
      newerLocalKept: recMerge.newerLocalKept,
    },
  };
}
