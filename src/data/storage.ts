import {
  AuditLogEntry,
  BankTransaction,
  ChequeItem,
  CompanySettings,
  CostCenterRecord,
  CurrencyRate,
  FixedAsset,
  InventoryItem,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
  NotificationItem,
  SavedInvoiceFilterPreset,
  UserPreferences,
  UserRole,
  WarehouseMovement,
  BankLoanRecord,
  BomFormulaRecord,
  DyeLotRecord,
  InstallmentPlanRecord,
  LocalAiModelConfig,
  OfflineQueueItem,
  PettyCashFund,
  RbacOperatorRecord,
  RecurringVoucherRule,
  ThemeMode,
  VoucherTemplateRecord,
  WarehouseSlipRecord,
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
  INITIAL_COST_CENTERS,
  INITIAL_INVENTORY,
  INITIAL_INVOICES,
  INITIAL_JOURNAL_ENTRIES,
  INITIAL_MOVEMENTS,
  INITIAL_NOTIFICATIONS,
} from './accountingData';
import { INITIAL_ACCOUNTS, INITIAL_EMPLOYEES, INITIAL_IMPORT_DOSSIERS } from './enterpriseEngines';
import { persistLocalRecord, persistLocalRecords, reconcileLegacyLocalRecord, replaceLocalRecordWithRemote, seedLocalRecordIfMissing, writeRemoteLocalRecord, writeRemoteTombstone } from './localDatabase';
import type { SharedRecord, SharedRecordKey } from './sharedSync';
import type { PurchaseOrderRecord } from './purchaseOrders';

export const STORAGE_KEYS = {
  journals: 'billion_hesab_journals_v2',
  invoices: 'billion_hesab_invoices_v2',
  cheques: 'billion_hesab_cheques_v2',
  assets: 'billion_hesab_assets_v2',
  inventory: 'billion_hesab_inventory_v2',
  movements: 'billion_hesab_movements_v2',
  bankTxs: 'billion_hesab_bank_txs_v2',
  auditLogs: 'billion_hesab_audit_logs_v2',
  notifications: 'billion_hesab_notifications_v2',
  company: 'billion_hesab_company_v2',
  invoiceSettings: 'billion_hesab_invoice_settings_v2',
  userPrefs: 'billion_hesab_user_prefs_v2',
  currencies: 'billion_hesab_currencies_v2',
  filterPresets: 'billion_hesab_filter_presets_v2',
  parties: 'billion_hesab_parties_v2',
  costCenters: 'billion_hesab_cost_centers_v1',
  accounts: 'billion_hesab_accounts_v1',
  employees: 'billion_hesab_employees_v1',
  importDossiers: 'billion_hesab_import_dossiers_v1',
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
  purchaseOrders: 'billion_hesab_purchase_orders_v1',
  columnPrefs: 'billion_hesab_column_prefs_v2',
  offlineQueue: 'billion_hesab_offline_queue_v2',
  followupNotes: 'billion_hesab_followup_notes_v2',
  chequeCalibration: 'billion_hesab_cheque_cal_v2',
  role: 'billion_hesab_role_v2',
  theme: 'billion_hesab_theme_v2',
  themeMode: 'billion_hesab_theme_mode_v2',
} as const;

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

export const SHARED_STORAGE_KEY_MAP: Readonly<Record<string, SharedRecordKey>> = {
  [STORAGE_KEYS.journals]: 'journals',
  [STORAGE_KEYS.invoices]: 'invoices',
  [STORAGE_KEYS.cheques]: 'cheques',
  [STORAGE_KEYS.assets]: 'assets',
  [STORAGE_KEYS.inventory]: 'inventory',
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
  [STORAGE_KEYS.installments]: 'installments',
  [STORAGE_KEYS.pinnedInvoices]: 'pinnedInvoices',
  [STORAGE_KEYS.purchaseOrders]: 'purchaseOrders',
  'hesab_locked_fiscal_years': 'lockedFiscalYears',
};


export async function applyRemoteSharedRecord(record: SharedRecord): Promise<void> {
  const storageKey = Object.entries(SHARED_STORAGE_KEY_MAP)
    .find(([, sharedKey]) => sharedKey === record.record_key)?.[0];
  if (!storageKey) throw new Error(`کلید ذخیره‌سازی ${record.record_key} شناخته‌شده نیست.`);
  if (record.deleted_at) {
    await writeRemoteTombstone(record.record_key, record.version);
    if (typeof window !== 'undefined') {
      const tombstoneValue = record.record_key === 'company'
        ? DEFAULT_COMPANY_SETTINGS
        : record.record_key === 'invoiceSettings' ? DEFAULT_INVOICE_SETTINGS : [];
      window.localStorage.setItem(storageKey, JSON.stringify(tombstoneValue));
    }
    return;
  }
  // Commit to IndexedDB first; its transaction rejects if a local row appeared
  // after reconciliation. Only then mirror the accepted remote value to UI storage.
  await writeRemoteLocalRecord(record.record_key, record.record_data, record.version);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(storageKey, JSON.stringify(record.record_data));
  }
}


export async function applyResolvedSharedRecord(
  recordKey: SharedRecordKey,
  data: unknown,
  version: number,
  deleted: boolean,
): Promise<void> {
  const storageKey = Object.entries(SHARED_STORAGE_KEY_MAP)
    .find(([, sharedKey]) => sharedKey === recordKey)?.[0];
  if (!storageKey) throw new Error(`کلید ذخیره‌سازی ${recordKey} شناخته‌شده نیست.`);
  await replaceLocalRecordWithRemote(recordKey, data, version, deleted);
  if (typeof window !== 'undefined') {
    if (deleted) {
      const tombstoneValue = recordKey === 'company'
        ? DEFAULT_COMPANY_SETTINGS
        : recordKey === 'invoiceSettings' ? DEFAULT_INVOICE_SETTINGS : [];
      window.localStorage.setItem(storageKey, JSON.stringify(tombstoneValue));
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(data));
    }
  }
}

export const MAX_BACKUP_SNAPSHOTS = 10;

export function saveStored<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  // Recovery snapshots are intentionally bounded to the ten newest entries.
  const storedValue = key === STORAGE_KEYS.snapshots && Array.isArray(value)
    ? value.slice(0, MAX_BACKUP_SNAPSHOTS)
    : value;
  const serialized = JSON.stringify(storedValue);
  const previous = window.localStorage.getItem(key);
  let localStorageSaved = false;
  try {
    window.localStorage.setItem(key, serialized);
    localStorageSaved = true;
  } catch {
    // Do not publish a value the UI's authoritative localStorage copy failed to save.
  }

  const sharedKey = SHARED_STORAGE_KEY_MAP[key];
  if (localStorageSaved && sharedKey && previous !== serialized) {
    // Only actual local changes enter the outbox. This also preserves remote tombstones:
    // re-saving the same UI fallback value after a reload cannot resurrect a deleted row.
    void persistLocalRecord(sharedKey, storedValue, { enqueueForSync: true }).catch(() => undefined);
  }
}


/**
 * Save related UI records as one recoverable local transaction. localStorage is
 * rolled back if any write or the matching IndexedDB/outbox transaction fails.
 */
export async function saveStoredBatch(values: Record<string, unknown>): Promise<void> {
  if (typeof window === 'undefined') return;
  const previous = new Map<string, string | null>();
  const serialized = new Map<string, string>();
  const shared: Array<{ recordKey: SharedRecordKey; data: unknown; options: { enqueueForSync: true } }> = [];
  for (const [key, value] of Object.entries(values)) {
    const storedValue = key === STORAGE_KEYS.snapshots && Array.isArray(value)
      ? value.slice(0, MAX_BACKUP_SNAPSHOTS)
      : value;
    previous.set(key, window.localStorage.getItem(key));
    serialized.set(key, JSON.stringify(storedValue) ?? 'null');
    const recordKey = SHARED_STORAGE_KEY_MAP[key];
    if (recordKey && previous.get(key) !== serialized.get(key)) {
      shared.push({ recordKey, data: storedValue, options: { enqueueForSync: true } });
    }
  }

  const written: string[] = [];
  try {
    for (const [key, value] of serialized) {
      window.localStorage.setItem(key, value);
      written.push(key);
    }
    if (shared.length) await persistLocalRecords(shared);
  } catch (error) {
    for (const key of written.reverse()) {
      try {
        if (window.localStorage.getItem(key) !== serialized.get(key)) continue;
        const oldValue = previous.get(key);
        if (oldValue === null || oldValue === undefined) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, oldValue);
      } catch {
        // Preserve the original storage error; the legacy/IDB reconciliation path can recover.
      }
    }
    throw error;
  }
}

/**
 * One-time, non-destructive migration of existing localStorage records.
 * Only keys already present are copied; missing keys/defaults are never seeded.
 * Existing IndexedDB rows always win, so this cannot overwrite newer local data.
 */
export async function migrateLegacyStorageToIndexedDB(): Promise<{ copied: number; skipped: number }> {
  if (typeof window === 'undefined') return { copied: 0, skipped: 0 };
  let copied = 0;
  let skipped = 0;
  for (const [legacyKey, sharedKey] of Object.entries(SHARED_STORAGE_KEY_MAP)) {
    const raw = window.localStorage.getItem(legacyKey);
    if (raw === null) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      const inserted = await seedLocalRecordIfMissing(sharedKey, parsed);
      if (inserted) copied += 1;
      else if (await reconcileLegacyLocalRecord(sharedKey, parsed)) copied += 1;
      else skipped += 1;
    } catch {
      // Preserve malformed legacy values untouched; report them as skipped.
      skipped += 1;
    }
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
  bankTxs: BankTransaction[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  filterPresets: SavedInvoiceFilterPreset[];
  costCenters: CostCenterRecord[];
  accounts: import('../types').AccountNode[];
  employees: import('../types').EmployeeRecord[];
  importDossiers: import('../types').ImportDossier[];
  parties: import('../types').PartyRecord[];
  operators: RbacOperatorRecord[];
  aiModels: LocalAiModelConfig[];
  voucherTemplates: VoucherTemplateRecord[];
  pettyCash: PettyCashFund[];
  recurringVouchers: RecurringVoucherRule[];
  bankLoans: BankLoanRecord[];
  dyeLots: DyeLotRecord[];
  warehouseSlips: WarehouseSlipRecord[];
  bomFormulas: BomFormulaRecord[];
  installments: InstallmentPlanRecord[];
  pinnedInvoices: string[];
  offlineQueue: OfflineQueueItem[];
  lockedFiscalYears: string[];
  themeMode: ThemeMode;
}

export function createFullBackupSnapshot(): FullBackupSnapshot {
  return {
    version: 5,
    exportedAt: new Date().toISOString(),
    role: loadStored<UserRole>(STORAGE_KEYS.role, 'chief_accountant'),
    company: loadStored(STORAGE_KEYS.company, DEFAULT_COMPANY_SETTINGS),
    invoiceSettings: loadStored(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS),
    // Session PIN is device-local authentication material and must never be exported.
    userPrefs: { ...loadStored(STORAGE_KEYS.userPrefs, DEFAULT_USER_PREFERENCES), sessionPin: '' },
    currencies: loadStored(STORAGE_KEYS.currencies, DEFAULT_CURRENCY_RATES),
    journals: loadStored(STORAGE_KEYS.journals, INITIAL_JOURNAL_ENTRIES),
    invoices: loadStored(STORAGE_KEYS.invoices, INITIAL_INVOICES),
    purchaseOrders: loadStored(STORAGE_KEYS.purchaseOrders, []),
    cheques: loadStored(STORAGE_KEYS.cheques, INITIAL_CHEQUES),
    assets: loadStored(STORAGE_KEYS.assets, INITIAL_ASSETS),
    inventory: loadStored(STORAGE_KEYS.inventory, INITIAL_INVENTORY),
    movements: loadStored(STORAGE_KEYS.movements, INITIAL_MOVEMENTS),
    bankTxs: loadStored(STORAGE_KEYS.bankTxs, INITIAL_BANK_TXS),
    auditLogs: loadStored(STORAGE_KEYS.auditLogs, INITIAL_AUDIT_LOGS),
    notifications: loadStored(STORAGE_KEYS.notifications, INITIAL_NOTIFICATIONS),
    filterPresets: loadStored(STORAGE_KEYS.filterPresets, DEFAULT_INVOICE_FILTER_PRESETS),
    costCenters: loadStored(STORAGE_KEYS.costCenters, INITIAL_COST_CENTERS),
    accounts: loadStored(STORAGE_KEYS.accounts, INITIAL_ACCOUNTS),
    employees: loadStored(STORAGE_KEYS.employees, INITIAL_EMPLOYEES),
    importDossiers: loadStored(STORAGE_KEYS.importDossiers, INITIAL_IMPORT_DOSSIERS),
    parties: loadStored(STORAGE_KEYS.parties, []),
    operators: loadStored(STORAGE_KEYS.operators, []),
    aiModels: loadStored(STORAGE_KEYS.aiModels, []),
    voucherTemplates: loadStored(STORAGE_KEYS.voucherTemplates, []),
    pettyCash: loadStored(STORAGE_KEYS.pettyCash, []),
    recurringVouchers: loadStored(STORAGE_KEYS.recurringVouchers, []),
    bankLoans: loadStored(STORAGE_KEYS.bankLoans, []),
    dyeLots: loadStored(STORAGE_KEYS.dyeLots, []),
    warehouseSlips: loadStored(STORAGE_KEYS.warehouseSlips, []),
    bomFormulas: loadStored(STORAGE_KEYS.bomFormulas, []),
    installments: loadStored(STORAGE_KEYS.installments, []),
    pinnedInvoices: loadStored(STORAGE_KEYS.pinnedInvoices, []),
    offlineQueue: loadStored(STORAGE_KEYS.offlineQueue, []),
    lockedFiscalYears: loadStored('hesab_locked_fiscal_years', []),
    themeMode: loadStored(STORAGE_KEYS.themeMode, 'light'),
  };
}

export function resetAllDemoData(): void {
  if (typeof window === 'undefined') return;
  // Keep recovery points across a demo-data reset so the user can still roll back.
  Object.values(STORAGE_KEYS).forEach((k) => {
    if (k !== STORAGE_KEYS.snapshots) window.localStorage.removeItem(k);
  });
}
