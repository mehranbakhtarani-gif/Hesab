export type SyncDeviceId = 'shop-laptop' | 'ehsan-mobile' | 'mehran-mobile';

export interface SyncDeviceInfo {
  id: SyncDeviceId;
  labelFa: string;
  shortLabelFa: string;
  /** Collision-free document numbering prefix used offline across all 3 devices */
  shortCode: 'LP' | 'EH' | 'MH';
  roleHintFa: string;
  tieBreakRank: number;
}

export const SYNC_DEVICES: readonly SyncDeviceInfo[] = [
  {
    id: 'shop-laptop',
    labelFa: 'لپ‌تاپ مغازه',
    shortLabelFa: 'لپ‌تاپ مغازه',
    shortCode: 'LP',
    roleHintFa: 'دستگاه اصلی فروشگاه و پشتیبان‌گیری دوره‌ای',
    tieBreakRank: 1,
  },
  {
    id: 'ehsan-mobile',
    labelFa: 'موبایل احسان',
    shortLabelFa: 'احسان',
    shortCode: 'EH',
    roleHintFa: 'ثبت فاکتور و پیگیری سیار احسان',
    tieBreakRank: 2,
  },
  {
    id: 'mehran-mobile',
    labelFa: 'موبایل مهران',
    shortLabelFa: 'مهران',
    shortCode: 'MH',
    roleHintFa: 'مدیریت، کنترل حساب‌ها و گزارش مهران',
    tieBreakRank: 3,
  },
] as const;

export const SYNC_DEVICE_IDS: readonly SyncDeviceId[] = [
  'shop-laptop',
  'ehsan-mobile',
  'mehran-mobile',
] as const;

export function isValidSyncDeviceId(value: unknown): value is SyncDeviceId {
  return value === 'shop-laptop' || value === 'ehsan-mobile' || value === 'mehran-mobile';
}

export function getSyncDeviceInfo(id: SyncDeviceId): SyncDeviceInfo {
  return SYNC_DEVICES.find((d) => d.id === id) ?? SYNC_DEVICES[0];
}

export function getSyncDeviceShortCode(id?: SyncDeviceId | null): 'LP' | 'EH' | 'MH' | undefined {
  if (!id || !isValidSyncDeviceId(id)) return undefined;
  return getSyncDeviceInfo(id).shortCode;
}

export function getActiveDeviceShortCode(): 'LP' | 'EH' | 'MH' | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem('bh_sync_device_id_v1');
    return isValidSyncDeviceId(raw) ? getSyncDeviceInfo(raw).shortCode : undefined;
  } catch {
    return undefined;
  }
}

export interface HlcTimestamp {
  /** Wall-clock milliseconds (UTC) */
  physical: number;
  /** Logical monotonic counter for events sharing the same millisecond */
  counter: number;
  /** Deterministic tie-breaker device identifier */
  deviceId: SyncDeviceId;
}

export type SyncCollectionName =
  | 'journals'
  | 'invoices'
  | 'cheques'
  | 'inventory'
  | 'parties'
  | 'accounts'
  | 'assets'
  | 'bankTxs'
  | 'movements'
  | 'settings';

export type SyncFieldClocks = Record<string, HlcTimestamp>;

export interface SyncRecord<T extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  collection: SyncCollectionName;
  deviceId: SyncDeviceId;
  /** Compact sortable HLC string: "<ms15>-<counter6>-<deviceId>" */
  updatedAt: string;
  hlc: HlcTimestamp;
  version: number;
  deleted: boolean;
  payload: T;
  fieldClocks?: SyncFieldClocks;
}

export type SyncOperationType = 'upsert' | 'delete';

export interface SyncOperation<T extends Record<string, unknown> = Record<string, unknown>> {
  opId: string;
  collection: SyncCollectionName;
  recordId: string;
  deviceId: SyncDeviceId;
  hlc: HlcTimestamp;
  updatedAt: string;
  version: number;
  type: SyncOperationType;
  patch: Partial<T>;
  fieldClocks?: SyncFieldClocks;
  createdAtIso: string;
  syncedToSupabase: boolean;
  syncedPeers: SyncDeviceId[];
}

export interface MergeResult<T extends Record<string, unknown> = Record<string, unknown>> {
  record: SyncRecord<T>;
  changed: boolean;
  conflictsResolved: number;
}

export interface SyncLogMergeSummary {
  mergedOps: SyncOperation[];
  addedOps: SyncOperation[];
  duplicatesSkipped: number;
}

export type SyncBadgeStatus = 'online' | 'offline' | 'syncing' | 'idle' | 'error';

export interface SyncModeToggles {
  localFolderEnabled: boolean;
  supabaseEnabled: boolean;
  p2pEnabled: boolean;
}

export interface SupabaseSyncConfig {
  url: string;
  anonKey: string;
  tableName: string;
  autoSync: boolean;
}

export interface LocalBackupConfig {
  folderName: string | null;
  intervalMinutes: number;
  autoBackupEnabled: boolean;
}

export interface SyncBackupFile {
  format: 'billion-hesab-conflict-free-backup';
  schemaVersion: 1;
  exportedAtIso: string;
  sourceDeviceId: SyncDeviceId;
  hlc: HlcTimestamp;
  recordsCount: number;
  operationsCount: number;
  operations: SyncOperation[];
  records: SyncRecord[];
}

export interface BackupImportSummary {
  sourceDeviceId: SyncDeviceId;
  addedOperations: number;
  duplicatesSkipped: number;
  recordsUpdated: number;
  conflictsResolved: number;
  newerLocalKept: number;
}

export type P2pSessionPhase =
  | 'idle'
  | 'creating_offer'
  | 'awaiting_answer'
  | 'creating_answer'
  | 'connecting'
  | 'connected'
  | 'syncing'
  | 'completed'
  | 'error';

export interface P2pHandshakePacket {
  v: 1;
  kind: 'offer' | 'answer';
  deviceId: SyncDeviceId;
  createdAtIso: string;
  sdp: string;
}

export interface P2pSyncResult {
  remoteDeviceId: SyncDeviceId;
  sentOpsCount: number;
  receivedOpsCount: number;
  addedOpsCount: number;
  duplicatesSkipped: number;
  recordsUpdated: number;
  conflictsResolved: number;
  completedAtIso: string;
}

export interface SyncManagerSnapshot {
  initialized: boolean;
  deviceId: SyncDeviceId | null;
  deviceSelected: boolean;
  hlc: HlcTimestamp | null;
  totalRecords: number;
  totalOperations: number;
  pendingSupabaseOps: number;
  modes: SyncModeToggles;
  isNavigatorOnline: boolean;
  localBackup: {
    status: SyncBadgeStatus;
    supportsDirectoryPicker: boolean;
    folderName: string | null;
    autoBackupEnabled: boolean;
    intervalMinutes: number;
    lastBackupAt: string | null;
    lastMessage: string | null;
  };
  supabase: {
    status: SyncBadgeStatus;
    configured: boolean;
    url: string;
    tableName: string;
    autoSync: boolean;
    lastSyncedAt: string | null;
    lastError: string | null;
    retryCount: number;
  };
  p2p: {
    status: SyncBadgeStatus;
    phase: P2pSessionPhase;
    lastSyncedAt: string | null;
    lastPeerDeviceId: SyncDeviceId | null;
    lastResult: P2pSyncResult | null;
    lastError: string | null;
  };
}
