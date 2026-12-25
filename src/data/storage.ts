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
  persistLocalRecords,
  reconcileLegacyLocalRecord,
  replaceLocalRecordWithRemote,
  seedLocalRecordIfMissing,
  writeRemoteLocalRecord,
  writeRemoteTombstone,
  markLocalStorageMirrorPending,
  clearLocalStorageMirrorPending,
  type LocalPeerPublicationIntentRow,
  listLocalStorageMirrorPending,
  readLocalRecord,
  readLocalRecordState,
  listLocalRecords,
  readLocalMetaValue,
  deleteLocalMetaValue,
} from './localDatabase';
import type { SharedRecord, SharedRecordKey } from './sharedSync';
import type { PurchaseOrderRecord } from './purchaseOrders';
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
  [STORAGE_KEYS.purchaseOrders]: 'purchaseOrders',
  [STORAGE_KEYS.lockedFiscalYears]: 'lockedFiscalYears',
};

/**
 * Process-wide guard for legacy direct writers. A conflicted key must not be
 * overwritten by saveStored, batch writes, or remote hydration until reviewed.
 */
let unresolvedStorageConflicts = new Set<string>();

/** Folder archives are explicit encrypted restore points, never live plaintext workspace mirrors. */
function mirrorWorkspaceFolderAfterCommit(): void {
  // Intentionally disabled: only user-requested encrypted backup files belong in the selected folder.
}

export function readLocalStorageSafely(key: string): string | null | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Storage can be unavailable in private browsing, sandboxed contexts or after browser policy changes.
    // `undefined` means inaccessible; `null` means accessible but absent.
    return undefined;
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

/** Resolve the UI fallback for a remotely deleted shared record. */
function getDeletedSharedRecordFallback(storageKey: string): unknown {
  if (storageKey === STORAGE_KEYS.company) return DEFAULT_COMPANY_SETTINGS;
  if (storageKey === STORAGE_KEYS.invoiceSettings) return DEFAULT_INVOICE_SETTINGS;
  return [];
}

/**
 * Compare legacy mirrors with canonical IndexedDB rows, then hydrate React from
 * IndexedDB for every matching shared key. Divergent copies remain blocked for
 * manual recovery. Legacy-only values are copied once into IndexedDB first.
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
    const raw = readLocalStorageSafely(storageKey);
    let durableRow = await readLocalRecordState(recordKey);
    if (!durableRow) {
      if (raw === null) continue;
      if (raw === undefined) {
        // An unreadable mirror is not the same as a missing key. Without a
        // canonical row we cannot prove that the device has no legacy data.
        conflictingKeys.push(storageKey);
        continue;
      }
      let legacyValue: unknown;
      try {
        legacyValue = JSON.parse(raw);
      } catch {
        // Preserve malformed legacy bytes as a recovery conflict. Treating
        // them as "missing" would let the default React projection overwrite
        // the only remaining copy after startup.
        conflictingKeys.push(storageKey);
        continue;
      }
      if (await seedLocalRecordIfMissing(recordKey, legacyValue)) seededKeys.push(storageKey);
      durableRow = await readLocalRecordState(recordKey);
      if (!durableRow) continue;
    }
    const canonicalValue = durableRow.deleted
      ? getDeletedSharedRecordFallback(storageKey)
      : durableRow.data;
    if (raw !== null && raw !== undefined) {
      try {
        if (stableLocalRecordJson(JSON.parse(raw)) !== stableLocalRecordJson(canonicalValue)) {
          conflictingKeys.push(storageKey);
          continue;
        }
      } catch {
        conflictingKeys.push(storageKey);
        continue;
      }
    }
    if (raw === null) recoveredKeys.push(storageKey);
    // Hydrate React from the canonical IndexedDB row even when the compatibility
    // mirror is present and equal. The mirror is only a migration/compatibility
    // surface; it must never be the source of truth for the post-recovery UI.
    // Divergent copies remain fail-closed above, so this cannot silently choose
    // a winner when the user has two different local versions.
    recoveredValues[storageKey] = canonicalValue;
  }
  return { recoveredKeys, recoveredValues, conflictingKeys, seededKeys };
}

/** Export both localStorage and the newer local-first IndexedDB copy for unresolved conflicts. */
export async function createLocalFirstStorageRecoveryBundle(expectedKeys: string[]): Promise<{
  format: 'hesab-storage-recovery-v1';
  exportedAt: string;
  conflicts: Array<{ key: string; localStorageRaw: string | null; indexedDbPresent: boolean; indexedDbValue?: unknown; indexedDbDeleted?: boolean; localStorageAccessible?: boolean; store: 'hesab-local-first-v1' }>;
}> {
  if (typeof window === 'undefined') throw new Error('بازیابی فقط در محیط مرورگر قابل اجرا است.');
  const rows = await listLocalRecords();
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const conflicts: Array<{
    key: string;
    localStorageRaw: string | null;
    indexedDbPresent: boolean;
    indexedDbValue?: unknown;
    indexedDbDeleted?: boolean;
    localStorageAccessible?: boolean;
    store: 'hesab-local-first-v1';
  }> = [];
  for (const storageKey of expectedKeys) {
    const recordKey = SHARED_STORAGE_KEY_MAP[storageKey];
    if (!recordKey) continue;
    const raw = readLocalStorageSafely(storageKey);
    if (raw === null) continue;
    const durableRow = byKey.get(recordKey);
    if (!durableRow) {
      // An inaccessible mirror or malformed legacy value can be the only
      // surviving copy. Export the uncertainty even without a canonical row.
      if (raw === undefined) {
        conflicts.push({ key: storageKey, localStorageRaw: null, indexedDbPresent: false, localStorageAccessible: false, store: 'hesab-local-first-v1' });
        continue;
      }
      try { JSON.parse(raw); } catch {
        conflicts.push({ key: storageKey, localStorageRaw: raw, indexedDbPresent: false, localStorageAccessible: true, store: 'hesab-local-first-v1' });
      }
      continue;
    }
    // With a canonical row, an unreadable compatibility mirror cannot replace
    // or invalidate the durable value; hydrate from IndexedDB without trying
    // to compare bytes that the browser refused to expose.
    if (raw === undefined) continue;
    const canonicalValue = durableRow.deleted ? getDeletedSharedRecordFallback(storageKey) : durableRow.data;
    try {
      if (stableLocalRecordJson(JSON.parse(raw)) !== stableLocalRecordJson(canonicalValue)) {
        conflicts.push({
          key: storageKey,
          localStorageRaw: raw,
          indexedDbPresent: true,
          indexedDbValue: canonicalValue,
          ...(durableRow.deleted ? { indexedDbDeleted: true } : {}),
          store: 'hesab-local-first-v1',
        });
      }
    } catch {
      conflicts.push({
        key: storageKey,
        localStorageRaw: raw,
        indexedDbPresent: true,
        indexedDbValue: canonicalValue,
        ...(durableRow.deleted ? { indexedDbDeleted: true } : {}),
        store: 'hesab-local-first-v1',
      });
    }
  }
  return { format: 'hesab-storage-recovery-v1', exportedAt: new Date().toISOString(), conflicts };
}

/** Update the legacy UI mirror only after the remote value is durable in IndexedDB. */
async function mirrorRemoteRecordAfterCommit(storageKey: string, value: unknown): Promise<void> {
  if (typeof window === 'undefined') return;
  let expectedLocalStorageRaw: string | null | undefined;
  try {
    expectedLocalStorageRaw = window.localStorage.getItem(storageKey);
  } catch {
    // An unreadable baseline is unsafe for automatic repair; preserve the durable record.
    expectedLocalStorageRaw = undefined;
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
    if (serialized === undefined) throw new Error('مقدار remote قابل تبدیل به JSON نیست.');
    window.localStorage.setItem(storageKey, serialized);
  } catch (mirrorError) {
    try {
      await markLocalStorageMirrorPending([{ key: storageKey, expectedLocalStorageRaw }]);
    } catch (markerError) {
      // The remote record is already durable. Make the missing recovery marker explicit.
      throw new Error(
        `رکورد در IndexedDB ثبت شد، اما mirror و نشانگر بازیابی هر دو ناموفق بودند: ${String(markerError)}`,
        { cause: mirrorError },
      );
    }
    return;
  }
  await clearLocalStorageMirrorPending([storageKey]);
}

export async function applyRemoteSharedRecord(record: SharedRecord): Promise<void> {
  const storageKey = Object.entries(SHARED_STORAGE_KEY_MAP).find(([, key]) => key === record.record_key)?.[0];
  if (!storageKey) throw new Error(`کلید ذخیره‌سازی ${record.record_key} شناخته‌شده نیست.`);
  if (isStorageKeyWriteBlocked(storageKey)) {
    throw new Error(`ذخیره‌سازی ${record.record_key} به‌دلیل اختلاف نسخه‌های محلی متوقف شده است.`);
  }
  if (record.deleted_at) {
    await writeRemoteTombstone(record.record_key, record.version);
    const fallback = record.record_key === 'company' ? DEFAULT_COMPANY_SETTINGS
      : record.record_key === 'invoiceSettings' ? DEFAULT_INVOICE_SETTINGS : [];
    await mirrorRemoteRecordAfterCommit(storageKey, fallback);
    mirrorWorkspaceFolderAfterCommit();
    return;
  }
  await writeRemoteLocalRecord(record.record_key, record.record_data, record.version);
  await mirrorRemoteRecordAfterCommit(storageKey, record.record_data);
  mirrorWorkspaceFolderAfterCommit();
}

export async function applyResolvedSharedRecord(
  recordKey: SharedRecordKey, data: unknown, version: number, deleted: boolean,
): Promise<void> {
  const storageKey = Object.entries(SHARED_STORAGE_KEY_MAP).find(([, key]) => key === recordKey)?.[0];
  if (!storageKey) throw new Error(`کلید ذخیره‌سازی ${recordKey} شناخته‌شده نیست.`);
  await replaceLocalRecordWithRemote(recordKey, data, version, deleted);
  const fallback = recordKey === 'company' ? DEFAULT_COMPANY_SETTINGS
    : recordKey === 'invoiceSettings' ? DEFAULT_INVOICE_SETTINGS : [];
  await mirrorRemoteRecordAfterCommit(storageKey, deleted ? fallback : data);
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

export async function saveStored<T>(key: string, value: T): Promise<void> {
  if (typeof window === 'undefined' || isStorageKeyWriteBlocked(key)) return;
  const storedValue = key === STORAGE_KEYS.snapshots && Array.isArray(value)
    ? value.slice(0, MAX_BACKUP_SNAPSHOTS) : value;
  const recordKey = SHARED_STORAGE_KEY_MAP[key];

  // Shared business data is committed to canonical IndexedDB before touching
  // the legacy localStorage compatibility mirror. If quota is exhausted, the
  // durable record and its repair marker still survive.
  if (recordKey) {
    await commitDurableStorageBatch({ [key]: storedValue });
    return;
  }

  // Device-local preferences that are not part of the shared record model
  // remain localStorage-only.
  try {
    const serialized = JSON.stringify(storedValue);
    if (serialized !== undefined) window.localStorage.setItem(key, serialized);
  } catch {
    // Preserve the existing best-effort behavior for non-business preferences.
  }
}

/** Atomically mirror a group of related UI writes to IndexedDB/outbox. */
export async function saveStoredBatch(values: Record<string, unknown>): Promise<void> {
  if (typeof window === 'undefined') return;
  const blockedKeys = Object.keys(values).filter(isStorageKeyWriteBlocked);
  if (blockedKeys.length > 0) {
    throw new Error(`ثبت گروهی متوقف شد؛ ابتدا اختلاف نسخه‌های ذخیره‌سازی این کلیدها را بررسی کنید: ${blockedKeys.join(', ')}`);
  }

  const sharedValues: Record<string, unknown> = {};
  const deviceLocalEntries: Array<[string, unknown]> = [];
  for (const [key, value] of Object.entries(values)) {
    const storedValue = key === STORAGE_KEYS.snapshots && Array.isArray(value)
      ? value.slice(0, MAX_BACKUP_SNAPSHOTS) : value;
    if (SHARED_STORAGE_KEY_MAP[key]) sharedValues[key] = storedValue;
    else deviceLocalEntries.push([key, storedValue]);
  }

  // Commit every shared record and its eligible outbox row in one canonical
  // IndexedDB transaction. The durable helper updates compatibility mirrors
  // only after that transaction and records failed mirror writes for repair.
  if (Object.keys(sharedValues).length) await commitDurableStorageBatch(sharedValues);

  // Device-only preferences are deliberately outside the shared-record model.
  // Their legacy localStorage persistence remains best-effort and cannot undo
  // or make a committed business batch appear to have failed.
  for (const [key, value] of deviceLocalEntries) {
    try {
      const serialized = JSON.stringify(value);
      if (serialized !== undefined) window.localStorage.setItem(key, serialized);
    } catch {
      // Device-local preferences have no canonical shared IndexedDB record.
    }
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
  STORAGE_KEYS.operators, STORAGE_KEYS.userPrefs, STORAGE_KEYS.role, STORAGE_KEYS.offlineQueue,
  STORAGE_KEYS.snapshots, STORAGE_KEYS.aiModels, STORAGE_KEYS.themeMode, STORAGE_KEYS.theme,
  STORAGE_KEYS.pinnedInvoices,
]);

interface PendingBackupRestoreJournal {
  version: 1;
  createdAt: string;
  values: Record<string, unknown>;
}

/**
 * Commit canonical records and a replayable local-settings journal in the same
 * IndexedDB transaction. localStorage is then updated as a compatibility
 * mirror; a crash at any point leaves the journal available for startup replay.
 */
export async function commitBackupRestoreBatch(
  sharedValues: Record<string, unknown>,
  localValues: Record<string, unknown>,
  additionalMetaEntries: Array<{ key: string; value?: unknown; deletePrefix?: boolean }> = [],
  peerPublicationIntents: Array<Pick<LocalPeerPublicationIntentRow, 'id' | 'packet'>> = [],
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
  const result = await commitDurableStorageBatch(sharedValues, [
    ...additionalMetaEntries,
    ...(localEntries.length ? [{ key: PENDING_BACKUP_RESTORE_META_KEY, value: journal }] : []),
  ], peerPublicationIntents);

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
export async function recoverPendingBackupRestore(): Promise<{
  recoveredKeys: string[];
  recoveredValues: Record<string, unknown>;
  mirrorPendingKeys: string[];
}> {
  if (typeof window === 'undefined') return { recoveredKeys: [], recoveredValues: {}, mirrorPendingKeys: [] };
  const journal = await readLocalMetaValue<PendingBackupRestoreJournal>(PENDING_BACKUP_RESTORE_META_KEY);
  if (journal === undefined) return { recoveredKeys: [], recoveredValues: {}, mirrorPendingKeys: [] };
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

  // The restore journal itself is durable in IndexedDB. If localStorage is
  // unavailable or quota-limited, keep that journal and hydrate this session
  // from its values, but do not disable canonical business writes: those use
  // the independent local-first records store. The next startup retries the
  // compatibility/device-settings mirror replay.
  try {
    for (const { key, serialized } of serializedEntries) {
      window.localStorage.setItem(key, serialized);
    }
  } catch {
    return {
      recoveredKeys: [],
      recoveredValues: journal.values,
      mirrorPendingKeys: entries.map(([key]) => key),
    };
  }

  await deleteLocalMetaValue(PENDING_BACKUP_RESTORE_META_KEY);
  return {
    recoveredKeys: entries.map(([key]) => key),
    recoveredValues: journal.values,
    mirrorPendingKeys: [],
  };
}

export async function commitDurableStorageBatch(
  values: Record<string, unknown>,
  metaEntries: Array<{ key: string; value?: unknown; deletePrefix?: boolean }> = [],
  peerPublicationIntents: Array<Pick<LocalPeerPublicationIntentRow, 'id' | 'packet'>> | Pick<LocalPeerPublicationIntentRow, 'id' | 'packet'> = [],
): Promise<{ durableKeys: string[]; mirrorPendingKeys: string[]; repairMarkerSaved: boolean }> {
  if (typeof window === 'undefined') throw new Error('ذخیره‌سازی فقط در محیط مرورگر امکان‌پذیر است.');
  const entries = Object.entries(values);
  const normalizedPeerPublicationIntents = Array.isArray(peerPublicationIntents) ? peerPublicationIntents : [peerPublicationIntents];
  if (!entries.length && !metaEntries.length && !normalizedPeerPublicationIntents.length) return { durableKeys: [], mirrorPendingKeys: [], repairMarkerSaved: true };

  const blockedKeys = entries.map(([key]) => key).filter(isStorageKeyWriteBlocked);
  if (blockedKeys.length) {
    throw new Error(`ثبت پایدار متوقف شد؛ ابتدا اختلاف نسخه‌های این کلیدها را بررسی کنید: ${blockedKeys.join(', ')}`);
  }

  const prepared = entries.map(([key, value]) => {
    const recordKey = SHARED_STORAGE_KEY_MAP[key];
    if (!recordKey) throw new Error(`کلید ${key} هنوز در مسیر ذخیره‌سازی پایدار دسته‌بندی نشده است.`);
    const storedValue = key === STORAGE_KEYS.snapshots && Array.isArray(value)
      ? value.slice(0, MAX_BACKUP_SNAPSHOTS) : value;
    const serialized = JSON.stringify(storedValue);
    if (serialized === undefined) throw new Error(`مقدار کلید ${key} قابل تبدیل به JSON نیست.`);
    let previousLocalStorageRaw: string | null | undefined;
    try { previousLocalStorageRaw = window.localStorage.getItem(key); } catch { previousLocalStorageRaw = undefined; }
    return { key, recordKey, storedValue, serialized, previousLocalStorageRaw };
  });

  // One Dexie transaction commits all canonical records and any eligible outbox rows.
  await persistLocalRecords(prepared.map(({ recordKey, storedValue }) => ({
    recordKey, data: storedValue, options: { enqueueForSync: true as const, skipIfUnchanged: true as const },
  })), metaEntries, normalizedPeerPublicationIntents);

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

export function createFullBackupSnapshot(options: { cleanSlate?: boolean } = {}): FullBackupSnapshot {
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
    journals: loadStored(STORAGE_KEYS.journals, (options.cleanSlate ? [] : INITIAL_JOURNAL_ENTRIES)),
    invoices: loadStored(STORAGE_KEYS.invoices, (options.cleanSlate ? [] : INITIAL_INVOICES)),
    purchaseOrders: loadStored(STORAGE_KEYS.purchaseOrders, []),
    cheques: loadStored(STORAGE_KEYS.cheques, (options.cleanSlate ? [] : INITIAL_CHEQUES)),
    assets: loadStored(STORAGE_KEYS.assets, (options.cleanSlate ? [] : INITIAL_ASSETS)),
    inventory: loadStored(STORAGE_KEYS.inventory, (options.cleanSlate ? [] : INITIAL_INVENTORY)),
    movements: loadStored(STORAGE_KEYS.movements, (options.cleanSlate ? [] : INITIAL_MOVEMENTS)),
    fifoLayers: loadStored<FifoCostLayer[]>(STORAGE_KEYS.fifoLayers, []),
    bankTxs: loadStored(STORAGE_KEYS.bankTxs, (options.cleanSlate ? [] : INITIAL_BANK_TXS)),
    auditLogs: loadStored(STORAGE_KEYS.auditLogs, (options.cleanSlate ? [] : INITIAL_AUDIT_LOGS)),
    notifications: loadStored(STORAGE_KEYS.notifications, (options.cleanSlate ? [] : INITIAL_NOTIFICATIONS)),
    filterPresets: loadStored(STORAGE_KEYS.filterPresets, DEFAULT_INVOICE_FILTER_PRESETS),
    accounts: loadStored<AccountNode[]>(STORAGE_KEYS.accounts, INITIAL_ACCOUNTS),
    parties: loadStored<PartyRecord[]>(STORAGE_KEYS.parties, []),
    employees: loadStored<EmployeeRecord[]>(STORAGE_KEYS.employees, (options.cleanSlate ? [] : INITIAL_EMPLOYEES)),
    costCenters: loadStored<CostCenterRecord[]>(STORAGE_KEYS.costCenters, []),
    importDossiers: loadStored<ImportDossier[]>(STORAGE_KEYS.importDossiers, (options.cleanSlate ? [] : INITIAL_IMPORT_DOSSIERS)),
    subcontractJobs: loadStored<SubcontractJob[]>(STORAGE_KEYS.subcontractJobs, (options.cleanSlate ? [] : INITIAL_SUBCONTRACT_JOBS)),
    operators: loadStored(STORAGE_KEYS.operators, (options.cleanSlate ? [] : INITIAL_OPERATORS)),
    bankLoans: loadStored(STORAGE_KEYS.bankLoans, (options.cleanSlate ? [] : INITIAL_BANK_LOANS)),
    dyeLots: loadStored(STORAGE_KEYS.dyeLots, (options.cleanSlate ? [] : INITIAL_DYE_LOTS)),
    warehouseSlips: loadStored(STORAGE_KEYS.warehouseSlips, (options.cleanSlate ? [] : INITIAL_WAREHOUSE_SLIPS)),
    voucherTemplates: loadStored(STORAGE_KEYS.voucherTemplates, (options.cleanSlate ? [] : INITIAL_VOUCHER_TEMPLATES)),
    pettyCash: loadStored(STORAGE_KEYS.pettyCash, (options.cleanSlate ? [] : INITIAL_PETTY_CASH)),
    recurringVouchers: loadStored(STORAGE_KEYS.recurringVouchers, (options.cleanSlate ? [] : INITIAL_RECURRING_VOUCHERS)),
    installments: loadStored(STORAGE_KEYS.installments, (options.cleanSlate ? [] : INITIAL_INSTALLMENT_PLANS)),
    bomFormulas: loadStored<BomFormulaRecord[]>(STORAGE_KEYS.bomFormulas, []),
    pinnedInvoices: loadStored<string[]>(STORAGE_KEYS.pinnedInvoices, []),
    offlineQueue: loadStored<OfflineQueueItem[]>(STORAGE_KEYS.offlineQueue, []),
    lockedFiscalYears: loadStored<string[]>(STORAGE_KEYS.lockedFiscalYears, []),
  };
}

/** Clear shared demo mirrors while retaining device-local mirrors already journaled durably. */
export function resetAllDemoData(preserveKeys: readonly string[] = []): void {
  if (typeof window === 'undefined') return;
  const preserved = new Set(preserveKeys);
  Object.values(STORAGE_KEYS).forEach((key) => {
    if (!preserved.has(key)) window.localStorage.removeItem(key);
  });
}
