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
  DyeLotRecord,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  ImportDossier,
  InstallmentPlanRecord,
  InventoryItem,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
  NotificationItem,
  PairedPeerRecord,
  PartyRecord,
  PettyCashFund,
  RbacOperatorRecord,
  RecurringVoucherRule,
  SavedInvoiceFilterPreset,
  SubcontractJob,
  UserPreferences,
  UserRole,
  VoucherTemplateRecord,
  WarehouseMovement,
  WarehouseSlipRecord,
} from '../domain/types';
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
} from '../domain/accountingData';

export const STORAGE_KEYS = {
  journals: 'billion_hesab_journals_v2',
  invoices: 'billion_hesab_invoices_v2',
  cheques: 'billion_hesab_cheques_v2',
  assets: 'billion_hesab_assets_v2',
  inventory: 'billion_hesab_inventory_v2',
  movements: 'billion_hesab_movements_v2',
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
  subcontractJobs: 'billion_hesab_subcontract_jobs_v2',
  importDossiers: 'billion_hesab_import_dossiers_v2',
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

export function saveStored<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors; IndexedDB mirror handles durable persistence
  }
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
  subcontractJobs?: SubcontractJob[];
  importDossiers?: ImportDossier[];
  pairedPeers?: PairedPeerRecord[];
  operators?: RbacOperatorRecord[];
  voucherTemplates?: VoucherTemplateRecord[];
  pettyCash?: PettyCashFund[];
  recurringVouchers?: RecurringVoucherRule[];
  bankLoans?: BankLoanRecord[];
  dyeLots?: DyeLotRecord[];
  warehouseSlips?: WarehouseSlipRecord[];
  bomFormulas?: BomFormulaRecord[];
  installments?: InstallmentPlanRecord[];
  pinnedInvoices?: string[];
}

export function createFullBackupSnapshot(): FullBackupSnapshot {
  return {
    version: 4,
    exportedAt: new Date().toISOString(),
    role: loadStored<UserRole>(STORAGE_KEYS.role, 'chief_accountant'),
    company: loadStored(STORAGE_KEYS.company, DEFAULT_COMPANY_SETTINGS),
    invoiceSettings: loadStored(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS),
    userPrefs: loadStored(STORAGE_KEYS.userPrefs, DEFAULT_USER_PREFERENCES),
    currencies: loadStored(STORAGE_KEYS.currencies, DEFAULT_CURRENCY_RATES),
    journals: loadStored(STORAGE_KEYS.journals, INITIAL_JOURNAL_ENTRIES),
    invoices: loadStored(STORAGE_KEYS.invoices, INITIAL_INVOICES),
    cheques: loadStored(STORAGE_KEYS.cheques, INITIAL_CHEQUES),
    assets: loadStored(STORAGE_KEYS.assets, INITIAL_ASSETS),
    inventory: loadStored(STORAGE_KEYS.inventory, INITIAL_INVENTORY),
    movements: loadStored(STORAGE_KEYS.movements, INITIAL_MOVEMENTS),
    fifoLayers: loadStored<FifoCostLayer[]>(STORAGE_KEYS.fifoLayers, []),
    bankTxs: loadStored(STORAGE_KEYS.bankTxs, INITIAL_BANK_TXS),
    auditLogs: loadStored(STORAGE_KEYS.auditLogs, INITIAL_AUDIT_LOGS),
    notifications: loadStored(STORAGE_KEYS.notifications, INITIAL_NOTIFICATIONS),
    filterPresets: loadStored(STORAGE_KEYS.filterPresets, DEFAULT_INVOICE_FILTER_PRESETS),
    accounts: loadStored<AccountNode[]>(STORAGE_KEYS.accounts, []),
    parties: loadStored<PartyRecord[]>(STORAGE_KEYS.parties, []),
    employees: loadStored<EmployeeRecord[]>(STORAGE_KEYS.employees, []),
    costCenters: loadStored<CostCenterRecord[]>(STORAGE_KEYS.costCenters, []),
    subcontractJobs: loadStored<SubcontractJob[]>(STORAGE_KEYS.subcontractJobs, []),
    importDossiers: loadStored<ImportDossier[]>(STORAGE_KEYS.importDossiers, []),
    pairedPeers: loadStored<PairedPeerRecord[]>(STORAGE_KEYS.pairedPeers, []),
    operators: loadStored<RbacOperatorRecord[]>(STORAGE_KEYS.operators, []),
    voucherTemplates: loadStored<VoucherTemplateRecord[]>(STORAGE_KEYS.voucherTemplates, []),
    pettyCash: loadStored<PettyCashFund[]>(STORAGE_KEYS.pettyCash, []),
    recurringVouchers: loadStored<RecurringVoucherRule[]>(STORAGE_KEYS.recurringVouchers, []),
    bankLoans: loadStored<BankLoanRecord[]>(STORAGE_KEYS.bankLoans, []),
    dyeLots: loadStored<DyeLotRecord[]>(STORAGE_KEYS.dyeLots, []),
    warehouseSlips: loadStored<WarehouseSlipRecord[]>(STORAGE_KEYS.warehouseSlips, []),
    bomFormulas: loadStored<BomFormulaRecord[]>(STORAGE_KEYS.bomFormulas, []),
    installments: loadStored<InstallmentPlanRecord[]>(STORAGE_KEYS.installments, []),
    pinnedInvoices: loadStored<string[]>(STORAGE_KEYS.pinnedInvoices, []),
  };
}

export function resetAllDemoData(): void {
  if (typeof window === 'undefined') return;
  Object.values(STORAGE_KEYS).forEach((k) => window.localStorage.removeItem(k));
}
