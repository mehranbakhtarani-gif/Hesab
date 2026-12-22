import {
  AccountNode,
  AuditLogEntry,
  BankLoanRecord,
  BankTransaction,
  BomFormulaRecord,
  ChequeItem,
  CompanySettings,
  CostCenterRecord,
  CurrencyRate,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  ImportDossier,
  InventoryItem,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
  NotificationItem,
  OfflineQueueItem,
  PartyRecord,
  PartyFollowupNote,
  PettyCashFund,
  RbacOperatorRecord,
  RecurringVoucherRule,
  SavedInvoiceFilterPreset,
  SubcontractJob,
  UserPreferences,
  UserRole,
  WarehouseMovement,
  WarehouseSlipRecord,
  VoucherTemplateRecord,
  DyeLotRecord,
  InstallmentPlanRecord,
} from '../types';
import {
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_CURRENCY_RATES,
  DEFAULT_INVOICE_FILTER_PRESETS,
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_USER_PREFERENCES,
  INITIAL_ASSETS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BANK_TXS,
  INITIAL_CHEQUES,
  INITIAL_INVENTORY,
  INITIAL_INVOICES,
  INITIAL_JOURNAL_ENTRIES,
  INITIAL_MOVEMENTS,
  INITIAL_NOTIFICATIONS,
} from './accountingData';
import {
  persistLocalRecord,
  persistLocalRecords,
  reconcileLegacyLocalRecord,
  replaceLocalRecordWithRemote,
  seedLocalRecordIfMissing,
  writeRemoteLocalRecord,
  writeRemoteTombstone,
  markLocalStorageMirrorPending,
  clearLocalStorageMirrorPending,
  listLocalStorageMirrorPending,
  listLocalMetaEntries,
  readLocalRecord,
  listLocalRecords,
  readLocalMetaValue,
  deleteLocalMetaValue,
} from './localDatabase';
import type { SharedRecord, SharedRecordKey } from './sharedSync';
import type { PurchaseOrderRecord } from './purchaseOrders';
import { writeWorkspaceFolderSnapshot } from './workspaceFolder';
import { exportBankReconciliationBackup, isBankReconciliationBackupPayload } from './bankReconciliationStore';
import { ensureLocalMeshIdentity, loadPairedPeersFromIdb } from './indexedDbVault';
import {
  createMeshRecordLifecycleEventsForCollection,
  validateMeshRecordLifecycleEvents,
} from './meshRecordLifecycle';
import type { MeshRecordLifecycleEvent } from './meshRecordLifecycle';
import { planMeshRecordLifecycleRetention } from './meshRecordLifecycleRetention';
import { allocateMeshLifecycleV2EventBatch, mergeMeshRecordLifecycleEventsV2 } from './meshLifecycleCheckpoint';
import type { MeshRecordLifecycleEventV2 } from './meshLifecycleCheckpoint';
import {
  INITIAL_ACCOUNTS,
  INITIAL_BANK_LOANS,
  INITIAL_EMPLOYEES,
  INITIAL_IMPORT_DOSSIERS,
  INITIAL_SUBCONTRACT_JOBS,
  INITIAL_DYE_LOTS,
  INITIAL_INSTALLMENT_PLANS,
  INITIAL_OPERATORS,
  INITIAL_PETTY_CASH,
  INITIAL_RECURRING_VOUCHERS,
  INITIAL_VOUCHER_TEMPLATES,
  INITIAL_WAREHOUSE_SLIPS,
} from './enterpriseEngines';

export const STORAGE_KEYS = {
  journals: 'billion_hesab_journals_v2',
  invoices: 'billion_hesab_invoices_v2',
  cheques: 'billion_hesab_cheques_v2',
  assets: 'billion_hesab_assets_v2',
  inventory: 'billion_hesab_inventory_v2',
  movements: 'billion_hesab_movements_v2',
  purchaseOrders: 'billion_hesab_purchase_orders_v1',
  fifoLayers: 'billion_hesab_fifo_layers_v2',
  bankTxs: 'billion_hesab_bank_txs_v2',
  auditLogs: 'billion_hesab_audit_logs_v2',
  notifications: 'billion_hesab_notifications_v2',
  company: 'billion_hesab_company_v2',
  invoiceSettings: 'billion_hesab_invoice_settings_v2',
  userPrefs: 'billion_hesab_user_prefs_v2',
  currencies: 'billion_hesab_currencies_v2',
  filterPresets: 'billion_hesab_filter_presets_v2',
  parties: 'billion_hesab_parties_v2',
  accounts: 'billion_hesab_accounts_v2',
  employees: 'billion_hesab_employees_v2',
  costCenters: 'billion_hesab_cost_centers_v2',
  importDossiers: 'billion_hesab_import_dossiers_v2',
  subcontractJobs: 'billion_hesab_subcontract_jobs_v2',
  pairedPeers: 'billion_hesab_paired_peers_v2',
  operators: 'billion_hesab_operators_v2',
  snapshots: 'billion_hesab_snapshots_v2',
  aiModels: 'billion_hesab_ai_models_v2',
  voucherTemplates: 'billion_hesab_voucher_tpls_v2',
  pettyCash: 'billion_hesab_petty_cash_v2',
  recurringVouchers: 'billion_hesab_recurring_v2',
  bankLoans: 'billion_hesab_loans_v2',
  dyeLots: 'billion_hesab_dyelots_v2',
  warehouseSlips: 'billion_hesab_slips_v2',
  bomFormulas: 'billion_hesab_bom_v2',
  installments: 'billion_hesab_installments_v2',
  pinnedInvoices: 'billion_hesab_pinned_inv_v2',
  lockedFiscalYears: 'hesab_locked_fiscal_years',
  bankReconciliation: 'billion_hesab_bank_reconciliation_v1',
  columnPrefs: 'billion_hesab_column_prefs_v2',
  offlineQueue: 'billion_hesab_offline_queue_v2',
  followupNotes: 'billion_hesab_followup_notes_v2',
  chequeCalibration: 'billion_hesab_cheque_cal_v2',
  role: 'billion_hesab_role_v2',
  theme: 'billion_hesab_theme_v2',
  themeMode: 'billion_hesab_theme_mode_v2',
} as const;


/** Only canonical business records are shared; device preferences and credentials remain local. */
export const SHARED_STORAGE_KEY_MAP: Readonly<Record<string, SharedRecordKey>> = {
  [STORAGE_KEYS.journals]: 'journals',
  [STORAGE_KEYS.invoices]: 'invoices',
  [STORAGE_KEYS.cheques]: 'cheques',
  [STORAGE_KEYS.assets]: 'assets',
  [STORAGE_KEYS.inventory]: 'inventory',
  [STORAGE_KEYS.fifoLayers]: 'fifoLayers',
  [STORAGE_KEYS.movements]: 'movements',
  [STORAGE_KEYS.bankTxs]: 'bankTxs',
  [STORAGE_KEYS.auditLogs]: 'auditLogs',
  [STORAGE_KEYS.notifications]: 'notifications',
  [STORAGE_KEYS.company]: 'company',
  [STORAGE_KEYS.invoiceSettings]: 'invoiceSettings',
  [STORAGE_KEYS.currencies]: 'currencies',
  [STORAGE_KEYS.filterPresets]: 'filterPresets',
  [STORAGE_KEYS.parties]: 'parties',
  [STORAGE_KEYS.followupNotes]: 'followupNotes',
  [STORAGE_KEYS.costCenters]: 'costCenters',
  [STORAGE_KEYS.accounts]: 'accounts',
  [STORAGE_KEYS.employees]: 'employees',
  [STORAGE_KEYS.importDossiers]: 'importDossiers',
  [STORAGE_KEYS.voucherTemplates]: 'voucherTemplates',
  [STORAGE_KEYS.pettyCash]: 'pettyCash',
  [STORAGE_KEYS.recurringVouchers]: 'recurringVouchers',
  [STORAGE_KEYS.bankLoans]: 'bankLoans',
  [STORAGE_KEYS.dyeLots]: 'dyeLots',
  [STORAGE_KEYS.warehouseSlips]: 'warehouseSlips',
  [STORAGE_KEYS.bomFormulas]: 'bomFormulas',
  [STORAGE_KEYS.subcontractJobs]: 'subcontractJobs',
  [STORAGE_KEYS.installments]: 'installments',
  [STORAGE_KEYS.pinnedInvoices]: 'pinnedInvoices',
  [STORAGE_KEYS.purchaseOrders]: 'purchaseOrders',
  [STORAGE_KEYS.lockedFiscalYears]: 'lockedFiscalYears',
};

/**
 * Process-wide guard for legacy direct writers. A conflicted key must not be
 * overwritten by saveStored, batch writes, or remote hydration until reviewed.
 */
let unresolvedStorageConflicts = new Set<string>();

/** Mirror a committed local workspace snapshot into this device's selected folder, when supported. */
function mirrorWorkspaceFolderAfterCommit(): void {
  try {
    void exportBankReconciliationBackup()
      .then((bankReconciliation) => writeWorkspaceFolderSnapshot({
        ...createFullBackupSnapshot(),
        bankReconciliation,
      }))
      .catch(() => undefined);
  } catch {
    // Folder access is optional and must never roll back an already committed local transaction.
  }
}

export function setStorageConflictKeys(keys: string[]): void {
  unresolvedStorageConflicts = new Set(keys);
}

export function isStorageKeyWriteBlocked(key: string): boolean {
  return unresolvedStorageConflicts.has(key);
}

function stableLocalRecordJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableLocalRecordJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableLocalRecordJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? String(value);
}

/** Compare canonical local-first records with the legacy localStorage UI copy.
 * Missing legacy copies are returned for React hydration; divergent copies are
 * never overwritten automatically. Existing legacy data seeds an empty local
 * first record once, preserving the original migration path.
 */
export async function recoverMissingSharedRecordsFromLocalDatabase(
  expectedKeys: string[],
): Promise<{ recoveredKeys: string[]; recoveredValues: Record<string, unknown>; conflictingKeys: string[]; seededKeys: string[] }> {
  if (typeof window === 'undefined') {
    return { recoveredKeys: [], recoveredValues: {}, conflictingKeys: [], seededKeys: [] };
  }
  const recoveredKeys: string[] = [];
  const recoveredValues: Record<string, unknown> = {};
  const conflictingKeys: string[] = [];
  const seededKeys: string[] = [];
  for (const storageKey of expectedKeys) {
    const recordKey = SHARED_STORAGE_KEY_MAP[storageKey];
    if (!recordKey) continue;
    const raw = window.localStorage.getItem(storageKey);
    const durableValue = await readLocalRecord(recordKey);
    if (durableValue === undefined) {
      if (raw === null) continue;
      let legacyValue: unknown;
      try { legacyValue = JSON.parse(raw); } catch { continue; }
      if (await seedLocalRecordIfMissing(recordKey, legacyValue)) seededKeys.push(storageKey);
      continue;
    }
    if (raw === null) {
      recoveredKeys.push(storageKey);
      recoveredValues[storageKey] = durableValue;
      continue;
    }
    try {
      if (stableLocalRecordJson(JSON.parse(raw)) !== stableLocalRecordJson(durableValue)) conflictingKeys.push(storageKey);
    } catch {
      conflictingKeys.push(storageKey);
    }
  }
  return { recoveredKeys, recoveredValues, conflictingKeys, seededKeys };
}

/** Export both localStorage and the newer local-first IndexedDB copy for unresolved conflicts. */
export async function createLocalFirstStorageRecoveryBundle(expectedKeys: string[]): Promise<{
  format: 'hesab-storage-recovery-v1';
  exportedAt: string;
  conflicts: Array<{ key: string; localStorageRaw: string | null; indexedDbPresent: boolean; indexedDbValue?: unknown; store: 'hesab-local-first-v1' }>;
}> {
  if (typeof window === 'undefined') throw new Error('بازیابی فقط در محیط مرورگر قابل اجرا است.');
  const rows = await listLocalRecords();
  const byKey = new Map(rows.map((row) => [row.key, row.data]));
  const conflicts: Array<{ key: string; localStorageRaw: string | null; indexedDbPresent: boolean; indexedDbValue?: unknown; store: 'hesab-local-first-v1' }> = [];
  for (const storageKey of expectedKeys) {
    const recordKey = SHARED_STORAGE_KEY_MAP[storageKey];
    if (!recordKey || !byKey.has(recordKey)) continue;
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) continue;
    try {
      if (stableLocalRecordJson(JSON.parse(raw)) !== stableLocalRecordJson(byKey.get(recordKey))) {
        conflicts.push({ key: storageKey, localStorageRaw: raw, indexedDbPresent: true, indexedDbValue: byKey.get(recordKey), store: 'hesab-local-first-v1' });
      }
    } catch {
      conflicts.push({ key: storageKey, localStorageRaw: raw, indexedDbPresent: true, indexedDbValue: byKey.get(recordKey), store: 'hesab-local-first-v1' });
    }
  }
  return { format: 'hesab-storage-recovery-v1', exportedAt: new Date().toISOString(), conflicts };
}

export async function applyRemoteSharedRecord(record: SharedRecord): Promise<void> {
  const storageKey = Object.entries(SHARED_STORAGE_KEY_MAP).find(([, key]) => key === record.record_key)?.[0];
  if (!storageKey) throw new Error(`کلید ذخیره‌سازی ${record.record_key} شناخته‌شده نیست.`);
  if (isStorageKeyWriteBlocked(storageKey)) {
    throw new Error(`ذخیره‌سازی ${record.record_key} به‌دلیل اختلاف نسخه‌های محلی متوقف شده است.`);
  }
  if (record.deleted_at) {
    await writeRemoteTombstone(record.record_key, record.version);
    if (typeof window !== 'undefined') {
      const fallback = record.record_key === 'company' ? DEFAULT_COMPANY_SETTINGS
        : record.record_key === 'invoiceSettings' ? DEFAULT_INVOICE_SETTINGS : [];
      window.localStorage.setItem(storageKey, JSON.stringify(fallback));
    }
    mirrorWorkspaceFolderAfterCommit();
    return;
  }
  await writeRemoteLocalRecord(record.record_key, record.record_data, record.version);
  if (typeof window !== 'undefined') window.localStorage.setItem(storageKey, JSON.stringify(record.record_data));
  mirrorWorkspaceFolderAfterCommit();
}

export async function applyResolvedSharedRecord(
  recordKey: SharedRecordKey, data: unknown, version: number, deleted: boolean,
): Promise<void> {
  const storageKey = Object.entries(SHARED_STORAGE_KEY_MAP).find(([, key]) => key === recordKey)?.[0];
  if (!storageKey) throw new Error(`کلید ذخیره‌سازی ${recordKey} شناخته‌شده نیست.`);
  await replaceLocalRecordWithRemote(recordKey, data, version, deleted);
  if (typeof window !== 'undefined') {
    const fallback = recordKey === 'company' ? DEFAULT_COMPANY_SETTINGS
      : recordKey === 'invoiceSettings' ? DEFAULT_INVOICE_SETTINGS : [];
    window.localStorage.setItem(storageKey, JSON.stringify(deleted ? fallback : data));
  }
  mirrorWorkspaceFolderAfterCommit();
}

export const MAX_BACKUP_SNAPSHOTS = 10;

export function loadStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      return (Array.isArray(parsed) ? parsed : fallback) as T;
    }
    if (typeof fallback === 'object' && fallback !== null) {
      return { ...fallback, ...(parsed ?? {}) } as T;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function saveStored<T>(key: string, value: T): void {
  if (typeof window === 'undefined' || isStorageKeyWriteBlocked(key)) return;
  const storedValue = key === STORAGE_KEYS.snapshots && Array.isArray(value)
    ? value.slice(0, MAX_BACKUP_SNAPSHOTS) : value;
  const serialized = JSON.stringify(storedValue);
  const previous = window.localStorage.getItem(key);
  let saved = false;
  try { window.localStorage.setItem(key, serialized); saved = true; } catch { /* local copy is authoritative for the UI */ }
  const recordKey = SHARED_STORAGE_KEY_MAP[key];
  // Persist every changed canonical key locally. Core shared collections use
  // the atomic P2P path after their first local seed has been established.
  if (saved && recordKey && previous !== serialized) {
    const isP2PBusinessValue = Array.isArray(storedValue) ||
      ((key === STORAGE_KEYS.company || key === STORAGE_KEYS.invoiceSettings) &&
        Boolean(storedValue) && typeof storedValue === 'object' && !Array.isArray(storedValue));
    if (P2P_SYNC_STORAGE_KEYS.has(key) && isP2PBusinessValue && previous !== null) {
      // State-only UI mutations, including object-valued company and invoice
      // settings, use the same atomic P2P commit path as explicit workflows.
      // First-run defaults are local seed data, not user-authored operations.
      // Explicit commits have already mirrored localStorage, so they do not
      // enqueue a duplicate operation when their React effects run.
      void commitDurableStorageBatch({ [key]: storedValue }).catch(() => {
        // Preserve the local-first write even if P2P identity or queue setup
        // is temporarily unavailable; retry local durability without transport.
        void commitDurableStorageBatch({ [key]: storedValue }, [], { queueP2P: false })
          .catch(() => persistLocalRecord(recordKey, storedValue, { enqueueForSync: false }).catch(() => undefined));
      });
    } else {
      void persistLocalRecord(recordKey, storedValue, { enqueueForSync: false })
        .then(() => mirrorWorkspaceFolderAfterCommit()).catch(() => undefined);
    }
  }
}

/** Atomically mirror a group of related UI writes to IndexedDB/outbox. */
export async function saveStoredBatch(values: Record<string, unknown>): Promise<void> {
  if (typeof window === 'undefined') return;
  const blockedKeys = Object.keys(values).filter(isStorageKeyWriteBlocked);
  if (blockedKeys.length > 0) {
    throw new Error(`ثبت گروهی متوقف شد؛ ابتدا اختلاف نسخه‌های ذخیره‌سازی این کلیدها را بررسی کنید: ${blockedKeys.join(', ')}`);
  }
  const previous = new Map<string, string | null>();
  const serialized = new Map<string, string>();
  const shared: Array<{ recordKey: SharedRecordKey; data: unknown; options: { enqueueForSync: false } }> = [];
  for (const [key, value] of Object.entries(values)) {
    const stored = key === STORAGE_KEYS.snapshots && Array.isArray(value) ? value.slice(0, MAX_BACKUP_SNAPSHOTS) : value;
    previous.set(key, window.localStorage.getItem(key));
    serialized.set(key, JSON.stringify(stored) ?? 'null');
    const recordKey = SHARED_STORAGE_KEY_MAP[key];
    // The local database suppresses outbox writes until bootstrap is complete.
    // Include first inserts so newly created business records are not missed.
    if (recordKey && previous.get(key) !== serialized.get(key)) shared.push({ recordKey, data: stored, options: { enqueueForSync: false } });
  }
  const written: string[] = [];
  try {
    for (const [key, value] of serialized) { window.localStorage.setItem(key, value); written.push(key); }
    if (shared.length) await persistLocalRecords(shared);
    if (shared.length) mirrorWorkspaceFolderAfterCommit();
  } catch (error) {
    for (const key of written.reverse()) {
      try {
        if (window.localStorage.getItem(key) !== serialized.get(key)) continue;
        const old = previous.get(key);
        if (old === null || old === undefined) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, old);
      } catch { /* preserve original failure */ }
    }
    throw error;
  }
}

/**
 * IndexedDB-first commit boundary for canonical shared business records.
 *
 * The IndexedDB records and outbox are committed atomically before the
 * compatibility localStorage mirror is touched. A mirror quota/error does
 * not invalidate the durable commit; the failed keys are recorded in
 * IndexedDB for a later repair pass. Callers must await this function before
 * reporting success or publishing the corresponding React state.
 */
/**
 * Restore shared business records and device-local backup settings as one
 * recoverable operation. Shared records and a replayable local-settings journal
 * are committed together in IndexedDB before the localStorage compatibility
 * mirror is updated. A failed mirror write leaves the journal for startup replay.
 *
 * IndexedDB and localStorage cannot participate in one browser transaction;
 * the durable journal makes a process crash between the stores recoverable.
 */
const PENDING_BACKUP_RESTORE_META_KEY = 'pendingBackupRestoreV1';
const BACKUP_RESTORE_LOCAL_KEYS = new Set<string>([
  STORAGE_KEYS.operators, STORAGE_KEYS.userPrefs, STORAGE_KEYS.role,
  STORAGE_KEYS.offlineQueue, STORAGE_KEYS.snapshots, 'hesab_cash_shift_z_reports_v1',
]);

interface PendingBackupRestoreJournal {
  version: 1;
  createdAt: string;
  values: Record<string, unknown>;
}

/**
 * Commit canonical shared records (including audit history) and replayable device-local
 * state in one IndexedDB transaction. Local values are journaled in IndexedDB and
 * mirrored to localStorage only after the durable commit; startup replays an
 * interrupted mirror. Local values are never added to the P2P outbox.
 */
export async function commitBackupRestoreBatch(
  sharedValues: Record<string, unknown>,
  localValues: Record<string, unknown>,
  options: Parameters<typeof commitDurableStorageBatch>[2] = {},
): Promise<{ durableKeys: string[]; mirrorPendingKeys: string[]; repairMarkerSaved: boolean; localKeys: string[]; localPendingKeys: string[] }> {
  if (typeof window === 'undefined') throw new Error('ذخیره‌سازی فقط در محیط مرورگر امکان‌پذیر است.');
  const localEntries = Object.entries(localValues);
  const unsupportedKeys = localEntries.map(([key]) => key).filter((key) => !BACKUP_RESTORE_LOCAL_KEYS.has(key));
  if (unsupportedKeys.length) throw new Error(`کلیدهای محلی بازیابی پشتیبانی نمی‌شوند: ${unsupportedKeys.join(', ')}`);
  const blockedLocalKeys = localEntries.map(([key]) => key).filter(isStorageKeyWriteBlocked);
  if (blockedLocalKeys.length) {
    throw new Error(`بازیابی تنظیمات محلی متوقف شد؛ ابتدا اختلاف نسخه‌های این کلیدها را بررسی کنید: ${blockedLocalKeys.join(', ')}`);
  }

  const values = Object.fromEntries(localEntries);
  const journal: PendingBackupRestoreJournal = {
    version: 1,
    createdAt: new Date().toISOString(),
    values,
  };
  // The journal and shared records are committed atomically in IndexedDB.
  const result = await commitDurableStorageBatch(sharedValues, localEntries.length
    ? [{ key: PENDING_BACKUP_RESTORE_META_KEY, value: journal }]
    : [], options);

  const localPendingKeys: string[] = [];
  for (const [key, value] of localEntries) {
    try {
      const serialized = JSON.stringify(value);
      if (serialized === undefined) throw new Error('مقدار قابل تبدیل به JSON نیست.');
      window.localStorage.setItem(key, serialized);
    } catch {
      localPendingKeys.push(key);
    }
  }

  if (localEntries.length && localPendingKeys.length === 0) {
    try {
      await deleteLocalMetaValue(PENDING_BACKUP_RESTORE_META_KEY);
    } catch {
      // Replaying the same values on next startup is safe and idempotent.
      localPendingKeys.push(...localEntries.map(([key]) => key));
    }
  }

  return {
    ...result,
    localKeys: localEntries.map(([key]) => key),
    localPendingKeys: [...new Set(localPendingKeys)],
  };
}

/**
 * Replay a backup-restore journal before React hydrates localStorage-backed
 * state. The journal is cleared only after every local key is written.
 */
export async function recoverPendingBackupRestore(): Promise<{ recoveredKeys: string[]; recoveredValues: Record<string, unknown> }> {
  if (typeof window === 'undefined') return { recoveredKeys: [], recoveredValues: {} };
  const journal = await readLocalMetaValue<PendingBackupRestoreJournal>(PENDING_BACKUP_RESTORE_META_KEY);
  if (journal === undefined) return { recoveredKeys: [], recoveredValues: {} };
  if (!journal || journal.version !== 1 || !journal.values ||
      typeof journal.values !== 'object' || Array.isArray(journal.values)) {
    throw new Error('نشانگر بازیابی پشتیبان معتبر نیست؛ برای جلوگیری از بازنویسی داده‌ها حفظ شد.');
  }

  const entries = Object.entries(journal.values);
  if (entries.some(([key]) => !BACKUP_RESTORE_LOCAL_KEYS.has(key))) {
    throw new Error('نشانگر بازیابی شامل کلید محلی پشتیبانی‌نشده است؛ هیچ داده‌ای بازنویسی نشد.');
  }
  // Validate every value before writing any mirror key. A malformed later
  // entry must not leave an earlier localStorage key partially restored.
  const serializedEntries = entries.map(([key, value]) => {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) throw new Error(`مقدار بازیابی کلید ${key} معتبر نیست.`);
    return { key, serialized };
  });
  for (const { key, serialized } of serializedEntries) {
    window.localStorage.setItem(key, serialized);
  }
  await deleteLocalMetaValue(PENDING_BACKUP_RESTORE_META_KEY);
  return { recoveredKeys: entries.map(([key]) => key), recoveredValues: journal.values };
}

const P2P_RECORD_IDENTITY_FIELD: Record<string, string> = {
  [STORAGE_KEYS.journals]: 'id',
  [STORAGE_KEYS.invoices]: 'id',
  [STORAGE_KEYS.cheques]: 'id',
  [STORAGE_KEYS.assets]: 'id',
  [STORAGE_KEYS.inventory]: 'id',
  [STORAGE_KEYS.purchaseOrders]: 'id',
  [STORAGE_KEYS.fifoLayers]: 'id',
  [STORAGE_KEYS.parties]: 'id',
  [STORAGE_KEYS.followupNotes]: 'id',
  [STORAGE_KEYS.movements]: 'id',
  [STORAGE_KEYS.bankTxs]: 'id',
  [STORAGE_KEYS.auditLogs]: 'id',
  [STORAGE_KEYS.notifications]: 'id',
  [STORAGE_KEYS.filterPresets]: 'id',
  [STORAGE_KEYS.employees]: 'id',
  [STORAGE_KEYS.costCenters]: 'id',
  [STORAGE_KEYS.importDossiers]: 'id',
  [STORAGE_KEYS.subcontractJobs]: 'id',
  [STORAGE_KEYS.voucherTemplates]: 'id',
  [STORAGE_KEYS.pettyCash]: 'id',
  [STORAGE_KEYS.recurringVouchers]: 'id',
  [STORAGE_KEYS.bankLoans]: 'id',
  [STORAGE_KEYS.dyeLots]: 'id',
  [STORAGE_KEYS.warehouseSlips]: 'id',
  [STORAGE_KEYS.bomFormulas]: 'id',
  [STORAGE_KEYS.installments]: 'id',
  [STORAGE_KEYS.accounts]: 'code',
  [STORAGE_KEYS.currencies]: 'code',
};

function getDeletedP2PRecords(item: { key: string; storedValue: unknown; previousDurableValue?: unknown }): unknown[] {
  const identityField = P2P_RECORD_IDENTITY_FIELD[item.key];
  const previous = item.previousDurableValue;
  if (!identityField || !Array.isArray(item.storedValue) || !Array.isArray(previous)) return [];
  try {
    const currentIds = new Set(
      item.storedValue.map((row) => row && typeof row === 'object' ? (row as Record<string, unknown>)[identityField] : null)
        .filter((id): id is string => typeof id === 'string'),
    );
    return previous.filter((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
      const id = (row as Record<string, unknown>)[identityField];
      return typeof id === 'string' && !currentIds.has(id);
    });
  } catch {
    return [];
  }
}

export const P2P_SYNC_STORAGE_KEYS: ReadonlySet<string> = new Set<string>([
  STORAGE_KEYS.journals, STORAGE_KEYS.invoices, STORAGE_KEYS.cheques,
  STORAGE_KEYS.inventory, STORAGE_KEYS.purchaseOrders, STORAGE_KEYS.fifoLayers,
  STORAGE_KEYS.parties, STORAGE_KEYS.followupNotes, STORAGE_KEYS.movements, STORAGE_KEYS.bankTxs,
  STORAGE_KEYS.assets, STORAGE_KEYS.accounts, STORAGE_KEYS.currencies,
  STORAGE_KEYS.auditLogs, STORAGE_KEYS.notifications, STORAGE_KEYS.filterPresets,
  STORAGE_KEYS.employees, STORAGE_KEYS.costCenters, STORAGE_KEYS.importDossiers,
  STORAGE_KEYS.subcontractJobs, STORAGE_KEYS.voucherTemplates, STORAGE_KEYS.pettyCash,
  STORAGE_KEYS.recurringVouchers, STORAGE_KEYS.bankLoans, STORAGE_KEYS.dyeLots,
  STORAGE_KEYS.warehouseSlips, STORAGE_KEYS.bomFormulas, STORAGE_KEYS.installments,
  STORAGE_KEYS.company, STORAGE_KEYS.invoiceSettings, STORAGE_KEYS.lockedFiscalYears,
  STORAGE_KEYS.pinnedInvoices,
]);

export function filterRecordsByTombstoneIds(
  storageKey: string,
  payload: unknown,
  tombstonedIds: ReadonlySet<string>,
): unknown {
  const identityField = P2P_RECORD_IDENTITY_FIELD[storageKey];
  if (!identityField || !Array.isArray(payload) || !tombstonedIds.size) return payload;
  return payload.filter((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return true;
    const id = (row as Record<string, unknown>)[identityField];
    return typeof id !== 'string' || !tombstonedIds.has(id);
  });
}

export async function filterP2PTombstonedRecords(storageKey: string, payload: unknown): Promise<unknown> {
  const identityField = P2P_RECORD_IDENTITY_FIELD[storageKey];
  if (!identityField || !Array.isArray(payload)) return payload;
  const prefix = `peerTombstone:${storageKey}:`;
  const entries = await listLocalMetaEntries(prefix);
  const tombstonedIds = new Set(entries.map((entry) => entry.key.slice(prefix.length)));
  return filterRecordsByTombstoneIds(storageKey, payload, tombstonedIds);
}

function stableStorageJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStorageJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStorageJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

export async function commitDurableStorageBatch(
  values: Record<string, unknown>,
  metaEntries: Array<{ key: string; value?: unknown; deletePrefix?: boolean; deleteExact?: boolean }> = [],
  options: {
    queueP2P?: boolean;
    fromName?: string;
    targetDeviceIds?: string[];
    receivedOperation?: { id: string; originDeviceId: string };
    extraP2PChanges?: Array<{ storageKey: string; payload: unknown }>;
    receivedTombstones?: Array<{ storageKey: string; records: unknown[]; lifecycleEventId?: string }>;
    receivedLifecycleEvents?: MeshRecordLifecycleEvent[];
    receivedLifecycleEventsV2?: MeshRecordLifecycleEventV2[];
    includeTombstoneSnapshot?: boolean;
    validateMetaEntries?: (existing: Array<{ key: string; value: unknown }>) => void;
  } = {},
): Promise<{ durableKeys: string[]; mirrorPendingKeys: string[]; repairMarkerSaved: boolean }> {
  if (typeof window === 'undefined') throw new Error('ذخیره‌سازی فقط در محیط مرورگر امکان‌پذیر است.');
  const entries = Object.entries(values);
  if (!entries.length && !metaEntries.length && !options.extraP2PChanges?.length) {
    return { durableKeys: [], mirrorPendingKeys: [], repairMarkerSaved: true };
  }

  const blockedKeys = entries.map(([key]) => key).filter(isStorageKeyWriteBlocked);
  if (blockedKeys.length) {
    throw new Error(`ثبت پایدار متوقف شد؛ ابتدا اختلاف نسخه‌های این کلیدها را بررسی کنید: ${blockedKeys.join(', ')}`);
  }

  const prepared = await Promise.all(entries.map(async ([key, value]) => {
    const recordKey = SHARED_STORAGE_KEY_MAP[key];
    if (!recordKey) throw new Error(`کلید ${key} هنوز در مسیر ذخیره‌سازی پایدار دسته‌بندی نشده است.`);
    const storedValue = key === STORAGE_KEYS.snapshots && Array.isArray(value)
      ? value.slice(0, MAX_BACKUP_SNAPSHOTS) : value;
    const serialized = JSON.stringify(storedValue);
    if (serialized === undefined) throw new Error(`مقدار کلید ${key} قابل تبدیل به JSON نیست.`);
    let previousLocalStorageRaw: string | null | undefined;
    try { previousLocalStorageRaw = window.localStorage.getItem(key); } catch { previousLocalStorageRaw = undefined; }
    const previousDurableValue = await readLocalRecord(recordKey);
    return { key, recordKey, storedValue, serialized, previousLocalStorageRaw, previousDurableValue };
  }));

  // Prepare immutable P2P envelopes before the Dexie transaction. Their durable
  // outbox markers are inserted in the SAME transaction as canonical records,
  // closing the crash window between a business commit and a later queue call.
  const p2pMetaEntries: Array<{ key: string; value: unknown }> = [];
  const p2pEligible = prepared.filter((item) => P2P_SYNC_STORAGE_KEYS.has(item.key) &&
    (Array.isArray(item.storedValue) ||
      ((item.key === STORAGE_KEYS.company || item.key === STORAGE_KEYS.invoiceSettings) &&
        Boolean(item.storedValue) && typeof item.storedValue === 'object') ||
      (item.key === STORAGE_KEYS.lockedFiscalYears && Array.isArray(item.storedValue))));

  // Lifecycle history is durable even when no peer is currently connected:
  // a later pairing/bootstrap must still carry the causal delete/restore chain.
  const lifecycleMetaEntries: Array<{ key: string; value: unknown }> = [];
  const generatedLifecycleEvents: MeshRecordLifecycleEvent[] = [];
  let lifecycleOriginDeviceId: string | null = null;
  let lifecycleOriginEpochCandidate: string | null = null;
  let lifecycleSnapshot: MeshRecordLifecycleEvent[] = [];
  let awaitedLifecycleBaseline: Array<{ key: string; value: unknown }> = [];
  const lifecycleTrackingEnabled = options.queueP2P !== false &&
    p2pEligible.some((item) => Array.isArray(item.storedValue) && Boolean(P2P_RECORD_IDENTITY_FIELD[item.key]));
  const lifecyclePersistenceEnabled = lifecycleTrackingEnabled || Boolean(options.receivedLifecycleEvents?.length) || Boolean(options.receivedLifecycleEventsV2?.length);
  if (lifecyclePersistenceEnabled) {
    const storedLifecycleRows = await listLocalMetaEntries<MeshRecordLifecycleEvent>('meshLifecycle:');
    awaitedLifecycleBaseline = storedLifecycleRows.map((row) => ({ key: row.key, value: row.value }));
    const storedLifecycleEvents = storedLifecycleRows.map((row) => row.value);
    validateMeshRecordLifecycleEvents(storedLifecycleEvents);
    const inboundRetentionPlan = planMeshRecordLifecycleRetention(
      storedLifecycleEvents, options.receivedLifecycleEvents ?? [],
    );
    if (!inboundRetentionPlan.accepted) {
      throw new Error('ظرفیت تاریخچهٔ چرخهٔ عمر به سقف امن رسیده است؛ تا دریافت تأیید checkpoint از همهٔ دستگاه‌های جفت‌شده، تغییر جدید پذیرفته نمی‌شود.');
    }
    const existingLifecycleEvents = inboundRetentionPlan.events;
    const storedEventIds = new Set(storedLifecycleEvents.map((event) => event.id));
    for (const event of options.receivedLifecycleEvents ?? []) {
      if (!storedEventIds.has(event.id)) {
        lifecycleMetaEntries.push({ key: `meshLifecycle:${event.id}`, value: event });
      }
    }
    if (lifecycleTrackingEnabled) {
      const lifecycleIdentity = await ensureLocalMeshIdentity();
      lifecycleOriginDeviceId = lifecycleIdentity.deviceId;
      if (!globalThis.crypto?.randomUUID) throw new Error('ساخت epoch نصب برای lifecycle ممکن نشد.');
      lifecycleOriginEpochCandidate = crypto.randomUUID();
      for (const item of p2pEligible) {
      const identityField = P2P_RECORD_IDENTITY_FIELD[item.key];
      if (!identityField || !Array.isArray(item.storedValue)) continue;
      const previousRecords = Array.isArray(item.previousDurableValue)
        ? item.previousDurableValue
        : item.storedValue;
      const generated = createMeshRecordLifecycleEventsForCollection({
        storageKey: item.key,
        originDeviceId: lifecycleIdentity.deviceId,
        identityField,
        previousRecords,
        nextRecords: item.storedValue,
        existingEvents: [...existingLifecycleEvents, ...generatedLifecycleEvents],
        createEventId: () => {
          if (!globalThis.crypto?.randomUUID) throw new Error('ساخت شناسهٔ یکتای رویداد چرخهٔ عمر ممکن نشد.');
          return `${lifecycleIdentity.deviceId}:${crypto.randomUUID()}`;
        },
      });
      generatedLifecycleEvents.push(...generated);
      }
    }
    const localRetentionPlan = planMeshRecordLifecycleRetention(
      existingLifecycleEvents, generatedLifecycleEvents,
    );
    if (!localRetentionPlan.accepted) {
      throw new Error('ظرفیت تاریخچهٔ چرخهٔ عمر به سقف امن رسیده است؛ برای جلوگیری از حذف تاریخچهٔ لازم برای دستگاه‌های آفلاین، تغییر جدید متوقف شد.');
    }
    lifecycleSnapshot = localRetentionPlan.events;
    for (const event of generatedLifecycleEvents) {
      lifecycleMetaEntries.push({ key: `meshLifecycle:${event.id}`, value: event });
    }
  }
  let outboundPacket: Record<string, unknown> | null = null;
  const extraP2PChanges = options.extraP2PChanges ?? [];
  if (extraP2PChanges.some((change) => change.storageKey !== STORAGE_KEYS.bankReconciliation ||
      !isBankReconciliationBackupPayload(change.payload))) {
    throw new Error('بستهٔ اضافی P2P ساختار پشتیبانی‌شده‌ای ندارد.');
  }
  if (options.queueP2P !== false && (p2pEligible.length || extraP2PChanges.length)) {
    const peers = (await loadPairedPeersFromIdb()).filter((peer) => peer.status === 'paired');
    if (peers.length > 2) throw new Error('سقف فضای کاری سه دستگاه است؛ ابتدا دستگاه اضافی را لغو کنید.');
    const availableTargets = peers.map((peer) => peer.deviceId);
    const targets = options.targetDeviceIds ? [...options.targetDeviceIds] : availableTargets;
    if (options.targetDeviceIds && (
      targets.length < 1 || targets.length > 2 ||
      new Set(targets).size !== targets.length ||
      targets.some((id) => !availableTargets.includes(id))
    )) {
      throw new Error('دستگاه مقصد برای ارسال snapshot جفت‌شده یا معتبر نیست.');
    }
    if (targets.length) {
      const identity = await ensureLocalMeshIdentity();
      if (!globalThis.crypto?.randomUUID) throw new Error('ساخت شناسه یکتای عملیات P2P ممکن نشد.');
      if (targets.includes(identity.deviceId) || new Set(targets).size !== targets.length) {
        throw new Error('فهرست دستگاه‌های همتا معتبر نیست؛ ثبت تغییر متوقف شد.');
      }
      const fromName = options.fromName || 'دستگاه مدیریت';
      const id = crypto.randomUUID();
      const sentAt = new Date().toISOString();
      const changes = [
        ...p2pEligible.map((item) => {
          const deletedRecords = getDeletedP2PRecords(item);
          const lifecycleEvents = lifecycleSnapshot.filter((event) => event.storageKey === item.key);
          return {
            storageKey: item.key,
            payload: item.storedValue,
            ...(deletedRecords.length ? { deletedRecords } : {}),
            ...(lifecycleEvents.length ? { lifecycleEvents } : {}),
          };
        }),
        ...extraP2PChanges,
      ];
      if (!changes.length) throw new Error('بستهٔ P2P خالی است؛ صف همگام‌سازی ساخته نشد.');
      const tombstoneSnapshot = options.includeTombstoneSnapshot
        ? (await listLocalMetaEntries('peerTombstone:'))
            .map((entry) => entry.value as { storageKey?: unknown; record?: unknown })
            .filter((entry): entry is { storageKey: string; record: unknown } =>
              typeof entry.storageKey === 'string' && entry.record !== undefined)
        : [];
      const packet: Record<string, unknown> = changes.length === 1
        ? { type: 'STATE_DELTA', fromDeviceId: identity.deviceId, fromName,
            storageKey: changes[0].storageKey, payload: changes[0].payload,
            ...('deletedRecords' in changes[0] ? { deletedRecords: changes[0].deletedRecords } : {}),
            ...('lifecycleEvents' in changes[0] ? { lifecycleEvents: changes[0].lifecycleEvents } : {}),
            ...(tombstoneSnapshot.length ? { tombstones: tombstoneSnapshot } : {}),
            sentAt }
        : { type: 'STATE_BATCH', fromDeviceId: identity.deviceId, fromName, changes,
            ...(tombstoneSnapshot.length ? { tombstones: tombstoneSnapshot } : {}), sentAt };
      outboundPacket = packet;
      p2pMetaEntries.push({
        key: `peerOutbox:${id}`,
        value: {
          id, originDeviceId: identity.deviceId, createdAt: sentAt,
          schemaVersion: 1, packet,
          targetDeviceIds: targets, acknowledgedDeviceIds: [], attemptsByDevice: {}, lastAttemptAtByDevice: {},
        },
      });
    }
  }
  // Persist deletion tombstones in the same Dexie transaction as the
  // canonical records. They prevent a stale peer outbox from resurrecting a delete.
  const tombstoneMetaEntries: Array<{ key: string; value: unknown }> = [];
  for (const item of prepared) {
    for (const record of getDeletedP2PRecords(item)) {
      const identityField = P2P_RECORD_IDENTITY_FIELD[item.key];
      const id = record && typeof record === 'object' ? (record as Record<string, unknown>)[identityField] : null;
      if (typeof id === 'string') {
        const lifecycleDelete = generatedLifecycleEvents.find((event) =>
          event.storageKey === item.key && event.recordId === id && event.kind === 'delete');
        tombstoneMetaEntries.push({
          key: `peerTombstone:${item.key}:${id}`,
          value: {
            storageKey: item.key, record, deletedAt: new Date().toISOString(),
            ...(lifecycleDelete ? { lifecycleEventId: lifecycleDelete.id } : {}),
          },
        });
      }
    }
  }
  for (const group of options.receivedTombstones ?? []) {
    const identityField = P2P_RECORD_IDENTITY_FIELD[group.storageKey];
    if (!identityField) throw new Error('کلید حذف P2P معتبر نیست.');
    for (const record of group.records) {
      if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('رکورد حذف‌شدهٔ P2P معتبر نیست.');
      const id = (record as Record<string, unknown>)[identityField];
      if (typeof id !== 'string' || !id.trim()) throw new Error('شناسهٔ tombstone معتبر نیست.');
      if (group.lifecycleEventId) {
        const linkedDelete = lifecycleSnapshot.find((event) =>
          event.id === group.lifecycleEventId && event.kind === 'delete' &&
          event.storageKey === group.storageKey && event.recordId === id);
        if (!linkedDelete) throw new Error('شناسهٔ lifecycle tombstone به رویداد حذف معتبر و متناظر متصل نیست.');
      }
      tombstoneMetaEntries.push({
        key: `peerTombstone:${group.storageKey}:${id}`,
        value: {
          storageKey: group.storageKey, record, deletedAt: new Date().toISOString(),
          ...(group.lifecycleEventId ? { lifecycleEventId: group.lifecycleEventId } : {}),
        },
      });
    }
  }
  // The receive marker shares the same Dexie transaction as the canonical business
  // records. A crash after this commit but before the transport ACK is replay-safe.
  const receivedMetaEntries = options.receivedOperation
    ? [{
        key: `peerInbox:${options.receivedOperation.id}`,
        value: { originDeviceId: options.receivedOperation.originDeviceId, committedAt: new Date().toISOString() },
      }]
    : [];
  // One Dexie transaction commits canonical records, sync rows, P2P envelopes,
  // and the receive-side idempotency marker.
  const atomicMetaEntries = [
    ...metaEntries, ...p2pMetaEntries, ...tombstoneMetaEntries,
    ...receivedMetaEntries, ...lifecycleMetaEntries,
  ];
  const validateAtomicMetaEntries = (existing: Array<{ key: string; value: unknown }>) => {
    if (lifecyclePersistenceEnabled) {
      const currentLifecycle = existing
        .filter((entry) => entry.key.startsWith('meshLifecycle:'))
        .sort((left, right) => left.key.localeCompare(right.key));
      const expectedLifecycle = (awaitedLifecycleBaseline)
        .slice()
        .sort((left, right) => left.key.localeCompare(right.key));
      if (currentLifecycle.length !== expectedLifecycle.length ||
          currentLifecycle.some((entry, index) =>
            entry.key !== expectedLifecycle[index]?.key ||
            JSON.stringify(entry.value) !== JSON.stringify(expectedLifecycle[index]?.value))) {
        throw new Error('تاریخچهٔ lifecycle هم‌زمان تغییر کرده است؛ عملیات برای جلوگیری از حذف رابطهٔ علّی متوقف شد. دوباره تلاش کنید.');
      }
    }
    if (options.receivedLifecycleEventsV2?.length) {
      const existingV2Events = existing
        .filter((entry) => entry.key.startsWith('meshLifecycleV2:event:'))
        .map((entry) => entry.value as MeshRecordLifecycleEventV2);
      const mergedV2Events = mergeMeshRecordLifecycleEventsV2(
        existingV2Events, options.receivedLifecycleEventsV2,
      );
      const existingV2Ids = new Set(existingV2Events.map((event) => event.id));
      for (const event of mergedV2Events) {
        if (!existingV2Ids.has(event.id)) {
          atomicMetaEntries.push({ key: `meshLifecycleV2:event:${event.id}`, value: event });
        }
      }
    }
    if (generatedLifecycleEvents.length) {
      if (!lifecycleOriginDeviceId || !lifecycleOriginEpochCandidate) {
        throw new Error('هویت مبدأ lifecycle برای تخصیص sequence پایدار نیست.');
      }
      const originKey = 'meshLifecycleV2:origin';
      const originRow = existing.find((entry) => entry.key === originKey)?.value as
        { deviceId?: unknown; originEpoch?: unknown } | undefined;
      const originEpoch = originRow?.deviceId === lifecycleOriginDeviceId &&
        typeof originRow.originEpoch === 'string' && originRow.originEpoch.trim()
        ? originRow.originEpoch : lifecycleOriginEpochCandidate;
      const counterKey = `meshLifecycleV2:sequence:${lifecycleOriginDeviceId}:${originEpoch}`;
      const currentSequence = existing.find((entry) => entry.key === counterKey)?.value;
      const existingV2Events = existing
        .filter((entry) => entry.key.startsWith('meshLifecycleV2:event:'))
        .map((entry) => entry.value as MeshRecordLifecycleEventV2);
      const allocation = allocateMeshLifecycleV2EventBatch({
        originDeviceId: lifecycleOriginDeviceId,
        originEpoch,
        currentSequence,
        sourceEvents: generatedLifecycleEvents,
        existingEvents: existingV2Events,
      });
      // Attach the exact v2 events allocated in this same durable transaction
      // to the already-prepared outbox envelope. The v1 snapshot remains
      // authoritative; receivers can validate each shadow event against it.
      if (outboundPacket && allocation.events.length) {
        const eventsByStorageKey = new Map<string, MeshRecordLifecycleEventV2[]>();
        for (const event of allocation.events) {
          const group = eventsByStorageKey.get(event.storageKey) ?? [];
          group.push(event);
          eventsByStorageKey.set(event.storageKey, group);
        }
        if (outboundPacket.type === 'STATE_DELTA') {
          const storageKey = outboundPacket.storageKey;
          const events = typeof storageKey === 'string' ? eventsByStorageKey.get(storageKey) : undefined;
          if (events?.length) outboundPacket.lifecycleEventsV2 = events;
        } else if (outboundPacket.type === 'STATE_BATCH' && Array.isArray(outboundPacket.changes)) {
          for (const change of outboundPacket.changes) {
            if (!change || typeof change !== 'object' || Array.isArray(change)) continue;
            const candidate = change as Record<string, unknown>;
            const events = typeof candidate.storageKey === 'string'
              ? eventsByStorageKey.get(candidate.storageKey) : undefined;
            if (events?.length) candidate.lifecycleEventsV2 = events;
          }
        }
      }
      atomicMetaEntries.push(
        { key: originKey, value: { deviceId: lifecycleOriginDeviceId, originEpoch } },
        { key: counterKey, value: allocation.nextSequence },
        ...allocation.events.map((event) => ({
          key: `meshLifecycleV2:event:${event.id}`, value: event,
        })),
      );
    }
    options.validateMetaEntries?.(existing);
  };
  await persistLocalRecords(prepared.map(({ recordKey, storedValue }) => ({
    recordKey, data: storedValue, options: { enqueueForSync: false as const },
  })), atomicMetaEntries, validateAtomicMetaEntries, (currentRecords) => {
    for (const current of currentRecords) {
      const snapshot = prepared.find((item) => item.recordKey === current.key);
      if (!snapshot || current.exists !== (snapshot.previousDurableValue !== undefined) ||
          stableStorageJson(current.data) !== stableStorageJson(snapshot.previousDurableValue)) {
        throw new Error(`رکورد «${current.key}» هم‌زمان تغییر کرده است؛ برای جلوگیری از بازنویسی دادهٔ جدید، عملیات متوقف شد. دوباره تلاش کنید.`);
      }
    }
  });

  const mirrorPendingKeys: string[] = [];
  for (const item of prepared) {
    try {
      window.localStorage.setItem(item.key, item.serialized);
    } catch {
      mirrorPendingKeys.push(item.key);
    }
  }
  mirrorWorkspaceFolderAfterCommit();

  // Repair metadata lives in IndexedDB so a full localStorage quota cannot erase it.
  let repairMarkerSaved = true;
  try {
    await markLocalStorageMirrorPending(prepared
      .filter((item) => mirrorPendingKeys.includes(item.key))
      .map((item) => ({ key: item.key, expectedLocalStorageRaw: item.previousLocalStorageRaw })));
    await clearLocalStorageMirrorPending(prepared
      .map((item) => item.key)
      .filter((key) => !mirrorPendingKeys.includes(key)));
  } catch {
    // The business records are already durable. Report marker trouble without
    // turning a committed mutation into an apparent failed mutation.
    repairMarkerSaved = false;
  }

  return { durableKeys: prepared.map((item) => item.key), mirrorPendingKeys, repairMarkerSaved };
}

/**
 * Retry compatibility-mirror writes from the durable IndexedDB records.
 * Missing durable rows are left pending; this routine never guesses a winner
 * from localStorage and never deletes either copy.
 */
export async function repairPendingLocalStorageMirrors(): Promise<{ repairedKeys: string[]; pendingKeys: string[] }> {
  if (typeof window === 'undefined') return { repairedKeys: [], pendingKeys: [] };
  const pending = await listLocalStorageMirrorPending();
  const repairedKeys: string[] = [];
  for (const marker of pending) {
    const { key } = marker;
    const recordKey = SHARED_STORAGE_KEY_MAP[key];
    if (!recordKey || isStorageKeyWriteBlocked(key) || marker.expectedLocalStorageRaw === undefined) continue;
    try {
      // Only repair if the legacy side is byte-for-byte unchanged since the
      // failed mirror write. A later local edit becomes a manual conflict.
      if (window.localStorage.getItem(key) !== marker.expectedLocalStorageRaw) continue;
      const durableValue = await readLocalRecord(recordKey);
      if (durableValue === undefined) continue;
      const serialized = JSON.stringify(durableValue);
      if (serialized === undefined) continue;
      window.localStorage.setItem(key, serialized);
      repairedKeys.push(key);
    } catch {
      // Keep the durable repair marker for the next startup/retry.
    }
  }
  await clearLocalStorageMirrorPending(repairedKeys);
  return {
    repairedKeys,
    pendingKeys: pending.map((marker) => marker.key).filter((key) => !repairedKeys.includes(key)),
  };
}

/** Non-destructive one-time copy of existing localStorage records into IndexedDB. */
export async function migrateLegacyStorageToIndexedDB(): Promise<{ copied: number; skipped: number }> {
  if (typeof window === 'undefined') return { copied: 0, skipped: 0 };
  let copied = 0, skipped = 0;
  for (const [legacyKey, recordKey] of Object.entries(SHARED_STORAGE_KEY_MAP)) {
    const raw = window.localStorage.getItem(legacyKey);
    if (raw === null) continue;
    try {
      const value: unknown = JSON.parse(raw);
      if (await seedLocalRecordIfMissing(recordKey, value)) copied += 1;
      else if (await reconcileLegacyLocalRecord(recordKey, value)) copied += 1;
      else skipped += 1;
    } catch { skipped += 1; }
  }
  return { copied, skipped };
}

export interface FullBackupSnapshot {
  version: number;
  exportedAt: string;
  role: UserRole;
  company: CompanySettings;
  invoiceSettings: InvoicePrintSettings;
  userPrefs: UserPreferences;
  currencies: CurrencyRate[];
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  cheques: ChequeItem[];
  assets: FixedAsset[];
  inventory: InventoryItem[];
  movements: WarehouseMovement[];
  fifoLayers?: FifoCostLayer[];
  bankTxs: BankTransaction[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  filterPresets: SavedInvoiceFilterPreset[];
  accounts?: AccountNode[];
  parties?: PartyRecord[];
  followupNotes?: PartyFollowupNote[];
  employees?: EmployeeRecord[];
  costCenters?: CostCenterRecord[];
  importDossiers?: ImportDossier[];
  bomFormulas?: BomFormulaRecord[];
  pinnedInvoices?: string[];
  subcontractJobs?: SubcontractJob[];
  operators: RbacOperatorRecord[];
  bankLoans: BankLoanRecord[];
  dyeLots: DyeLotRecord[];
  warehouseSlips: WarehouseSlipRecord[];
  voucherTemplates: VoucherTemplateRecord[];
  pettyCash: PettyCashFund[];
  recurringVouchers: RecurringVoucherRule[];
  installments: InstallmentPlanRecord[];
  offlineQueue: OfflineQueueItem[];
  lockedFiscalYears: string[];
  bankReconciliation?: unknown;
}

export function createFullBackupSnapshot(): FullBackupSnapshot {
  return {
    version: 5,
    exportedAt: new Date().toISOString(),
    role: loadStored<UserRole>(STORAGE_KEYS.role, 'chief_accountant'),
    company: loadStored(STORAGE_KEYS.company, DEFAULT_COMPANY_SETTINGS),
    invoiceSettings: loadStored(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS),
    userPrefs: {
      ...loadStored(STORAGE_KEYS.userPrefs, DEFAULT_USER_PREFERENCES),
      // Device credentials must never leave the device in an exported backup.
      sessionPin: '',
      offlineVaultPasswordHint: '',
    },
    currencies: loadStored(STORAGE_KEYS.currencies, DEFAULT_CURRENCY_RATES),
    journals: loadStored(STORAGE_KEYS.journals, INITIAL_JOURNAL_ENTRIES),
    invoices: loadStored(STORAGE_KEYS.invoices, INITIAL_INVOICES),
    purchaseOrders: loadStored(STORAGE_KEYS.purchaseOrders, []),
    cheques: loadStored(STORAGE_KEYS.cheques, INITIAL_CHEQUES),
    assets: loadStored(STORAGE_KEYS.assets, INITIAL_ASSETS),
    inventory: loadStored(STORAGE_KEYS.inventory, INITIAL_INVENTORY),
    movements: loadStored(STORAGE_KEYS.movements, INITIAL_MOVEMENTS),
    fifoLayers: loadStored<FifoCostLayer[]>(STORAGE_KEYS.fifoLayers, []),
    bankTxs: loadStored(STORAGE_KEYS.bankTxs, INITIAL_BANK_TXS),
    auditLogs: loadStored(STORAGE_KEYS.auditLogs, INITIAL_AUDIT_LOGS),
    notifications: loadStored(STORAGE_KEYS.notifications, INITIAL_NOTIFICATIONS),
    filterPresets: loadStored(STORAGE_KEYS.filterPresets, DEFAULT_INVOICE_FILTER_PRESETS),
    accounts: loadStored<AccountNode[]>(STORAGE_KEYS.accounts, INITIAL_ACCOUNTS),
    parties: loadStored<PartyRecord[]>(STORAGE_KEYS.parties, []),
    followupNotes: loadStored<PartyFollowupNote[]>(STORAGE_KEYS.followupNotes, []),
    employees: loadStored<EmployeeRecord[]>(STORAGE_KEYS.employees, INITIAL_EMPLOYEES),
    costCenters: loadStored<CostCenterRecord[]>(STORAGE_KEYS.costCenters, []),
    importDossiers: loadStored<ImportDossier[]>(STORAGE_KEYS.importDossiers, INITIAL_IMPORT_DOSSIERS),
    subcontractJobs: loadStored<SubcontractJob[]>(STORAGE_KEYS.subcontractJobs, INITIAL_SUBCONTRACT_JOBS),
    operators: loadStored(STORAGE_KEYS.operators, INITIAL_OPERATORS),
    bankLoans: loadStored(STORAGE_KEYS.bankLoans, INITIAL_BANK_LOANS),
    dyeLots: loadStored(STORAGE_KEYS.dyeLots, INITIAL_DYE_LOTS),
    warehouseSlips: loadStored(STORAGE_KEYS.warehouseSlips, INITIAL_WAREHOUSE_SLIPS),
    voucherTemplates: loadStored(STORAGE_KEYS.voucherTemplates, INITIAL_VOUCHER_TEMPLATES),
    pettyCash: loadStored(STORAGE_KEYS.pettyCash, INITIAL_PETTY_CASH),
    recurringVouchers: loadStored(STORAGE_KEYS.recurringVouchers, INITIAL_RECURRING_VOUCHERS),
    installments: loadStored(STORAGE_KEYS.installments, INITIAL_INSTALLMENT_PLANS),
    bomFormulas: loadStored<BomFormulaRecord[]>(STORAGE_KEYS.bomFormulas, []),
    pinnedInvoices: loadStored<string[]>(STORAGE_KEYS.pinnedInvoices, []),
    offlineQueue: loadStored<OfflineQueueItem[]>(STORAGE_KEYS.offlineQueue, []),
    lockedFiscalYears: loadStored<string[]>(STORAGE_KEYS.lockedFiscalYears, []),
  };
}

export function resetAllDemoData(): void {
  if (typeof window === 'undefined') return;
  Object.values(STORAGE_KEYS).forEach((k) => window.localStorage.removeItem(k));
}
