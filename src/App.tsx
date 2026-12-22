import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
const AiAssistantModal = lazy(() => import('./components/AiAssistantModal').then((module) => ({ default: module.AiAssistantModal })));
import { CashShiftCloseModal, CASH_SHIFT_LOG_STORAGE_KEY } from './components/CashShiftCloseModal';
import { PeriodCloseModal } from './components/PeriodCloseModal';

import { BackgroundScene } from './components/BackgroundScene';
import { DesktopSidebar } from './components/DesktopSidebar';


import { HeaderBar } from './components/HeaderBar';





import { FloatingBottomActions } from './components/FloatingBottomActions';


const PrintPreviewModal = lazy(() => import('./components/PrintPreviewModal').then((module) => ({ default: module.PrintPreviewModal })));



import type { SettingsTabKey } from './components/SettingsModal';
const SettingsModal = lazy(() => import('./components/SettingsModal').then((module) => ({ default: module.SettingsModal })));

import { INITIAL_OFFLINE_QUEUE, resolveOfflineConflict } from './data/offlineQueue';
import { isEditableTarget } from './hooks/useAccountingShortcuts';

const AssetsWorkspace = lazy(() => import('./components/AssetsWorkspace').then((module) => ({ default: module.AssetsWorkspace })));
const ExtraModulesWorkspace = lazy(() => import('./components/ExtraModulesWorkspace').then((module) => ({ default: module.ExtraModulesWorkspace })));
const InventoryWorkspace = lazy(() => import('./components/InventoryWorkspace').then((module) => ({ default: module.InventoryWorkspace })));
const InvoicesWorkspace = lazy(() => import('./components/InvoicesWorkspace').then((module) => ({ default: module.InvoicesWorkspace })));
const LedgerWorkspace = lazy(() => import('./components/LedgerWorkspace').then((module) => ({ default: module.LedgerWorkspace })));
const OperationsWorkspaces = lazy(() => import('./components/OperationsWorkspaces').then((module) => ({ default: module.OperationsWorkspaces })));
const OverviewWorkspace = lazy(() => import('./components/OverviewWorkspace').then((module) => ({ default: module.OverviewWorkspace })));
const PartiesWorkspace = lazy(() => import('./components/PartiesWorkspace').then((module) => ({ default: module.PartiesWorkspace })));
const PurchaseOrdersWorkspace = lazy(() => import('./components/PurchaseOrdersWorkspace').then((module) => ({ default: module.PurchaseOrdersWorkspace })));
const ReportsWorkspace = lazy(() => import('./components/ReportsWorkspace').then((module) => ({ default: module.ReportsWorkspace })));
import { applyMeshRecordLifecycleEvents, applyMeshRecordTombstones, attachMeshTombstoneSnapshot, filterMeshRecordsByTombstoneEntries, getMeshRecordIdentityField, hasConflictingMeshRecordOverlap, isSupportedMeshDeltaBatch, isSupportedMeshDeltaPayload } from './data/meshSync';
import { closeAllPeerConnections, subscribeToPeerOperationAcks, subscribeToPeerOperations, subscribeToPeerPackets } from './data/webrtcPeerTransport';
import { acknowledgePeerOperation, clearPeerOperationJournal, getPeerOperationQueueSummary, hasReceivedPeerOperation, listPendingPeerOutbox, recordReceivedPeerOperation, type PeerOperationEnvelope } from './data/peerOperationJournal';
import { flushDurableMeshOutbox } from './data/peerOperationDelivery';
import { clearLocalFirstDatabase, listLocalMetaEntries, readLocalRecord } from './data/localDatabase';
import { parseBackupRootSafely, validateBackupPayload } from './data/backupValidation';
import { exportBankReconciliationBackup, prepareBankReconciliationBackupRestore, prepareBankReconciliationSessionSave } from './data/bankReconciliationStore';
import type { BankReconciliationReport } from './data/bankReconciliation';
import { assertMeshLifecycleMetadataBaseline, getRestoredMeshLifecycleTombstoneKeys, mergeMeshRecordLifecycleEvents, resolveMeshRecordLifecycleEvents, validateMeshRecordLifecycleEvents, type MeshRecordLifecycleEvent } from './data/meshRecordLifecycle';
import { assertMeshLifecycleV2MatchesV1, assertMeshLifecycleV2MetadataBaseline, mergeMeshRecordLifecycleEventsV2, type MeshRecordLifecycleEventV2 } from './data/meshLifecycleCheckpoint';
import { writeWorkspaceFolderSnapshot } from './data/workspaceFolder';
import { isFiscalYearLocked as isFiscalYearLockedInYears, normalizeFiscalYear } from './data/periodClose';
import { hasClosedPeriodMutation as detectClosedPeriodMutation } from './data/closedPeriodMutation';
import { getBulkInvoiceVoidBlockReason, getSingleInvoiceVoidBlockReason } from './data/invoiceVoidGuards';
import { approvePurchaseOrder, buildPurchaseOrder, cancelPurchaseOrder, markPurchaseOrderOrdered, type PurchaseOrderRecord } from './data/purchaseOrders';
import { buildPurchaseOrderFifoReceiptPlan } from './data/purchaseOrderReceiving';
import {
  getPurchaseInvoiceFifoAllocations,
  linkPurchaseInvoiceToOrder,
  validatePurchaseInvoiceValueMatch,
} from './data/purchaseInvoiceReconciliation';
import {
  applyInvoiceInventoryAndFifo,
  applyManualInventoryMovementAndFifo,
  buildAssetDisposalJournal,
  buildChequeLifecycleJournal,
  buildCommissionSettlementJournal,
  buildDepreciationJournal,
  buildDyeLotReworkJournal,
  buildFundTransferJournal,
  buildInstallmentReceiptJournal,
  buildInventoryVarianceJournal,
  buildInvoiceAutoJournal,
  buildInvoiceSettlementJournal,
  buildInvoiceVoidReversalJournal,
  buildLoanInstallmentJournal,
  buildPayrollRunJournal,
  buildPettyCashJournal,
  buildRecurringVoucherJournal,
  buildReversalJournalEntry,
  buildSubcontractFeeJournal,
  clearImportDossierToFifo,
  computeFiscalYearClosing,
  executeBomProductionRun,
  reconcileInventoryValuesFromFifo,
  restoreFifoReturnAllocations,
  seedInitialFifoLayers,
  upgradeLegacySingleLineJournals,
} from './data/accountingCore';
import {
  broadcastMeshPacket,
  clearIndexedDbVault,
  createStorageRecoveryBundle,
  MESH_CHANNEL_NAME,
  MeshDeltaPacket,
  mirrorToIndexedDb,
  recoverMissingKeysFromIndexedDb,
  revokePairedPeerInIdb,
  saveAutoSnapshotToIdb,
  saveDurablePeerConflict,
  type DurablePeerConflict,
} from './data/indexedDbVault';
import {
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_CURRENCY_RATES,
  DEFAULT_INVOICE_FILTER_PRESETS,
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_USER_PREFERENCES,
  generateNextInvoiceNumber,
  getTodayShamsi,
  INITIAL_ASSETS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BANK_TXS,
  INITIAL_CHEQUES,
  INITIAL_INVENTORY,
  INITIAL_INVOICES,
  INITIAL_JOURNAL_ENTRIES,
  INITIAL_MOVEMENTS,
  INITIAL_NOTIFICATIONS,
  normalizeDigitsToAscii,
  normalizeFuzzyText,
  RBAC_ROLE_PRESETS,
  toPersianDigits,
  USER_ROLE_LABELS,
} from './data/accountingData';
import {
  DEFAULT_AI_MODELS,
  INITIAL_ACCOUNTS,
  INITIAL_BANK_LOANS,
  INITIAL_BOM_FORMULAS,
  INITIAL_COST_CENTERS,
  INITIAL_DYE_LOTS,
  INITIAL_EMPLOYEES,
  INITIAL_IMPORT_DOSSIERS,
  INITIAL_INSTALLMENT_PLANS,
  INITIAL_OPERATORS,
  INITIAL_PARTIES,
  INITIAL_PETTY_CASH,
  INITIAL_RECURRING_VOUCHERS,
  INITIAL_SUBCONTRACT_JOBS,
  INITIAL_VOUCHER_TEMPLATES,
  INITIAL_WAREHOUSE_SLIPS,
  isTabAllowedForRole,
  playAudioCue,
  PRIMARY_NAV_ITEMS,
  SECONDARY_NAV_ITEMS,
  UI_ACCENT_PRESETS,
} from './data/enterpriseEngines';
import {
  createFullBackupSnapshot,
  FullBackupSnapshot,
  loadStored,
  resetAllDemoData,
  saveStored,
  setStorageConflictKeys,
  recoverMissingSharedRecordsFromLocalDatabase,
  createLocalFirstStorageRecoveryBundle,
  commitDurableStorageBatch,
  commitBackupRestoreBatch,
  filterP2PTombstonedRecords,
  recoverPendingBackupRestore,
  SHARED_STORAGE_KEY_MAP,
  STORAGE_KEYS,
} from './data/storage';
import { buildUndoRestoreValues, type UndoPayload } from './data/undoStorage';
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
  ForeignCurrencyCode,
  ImportDossier,
  InstallmentPlanRecord,
  InventoryItem,
  InvoicePrintSettings,
  InvoiceRecord,
  InvoiceStatus,
  JournalEntry,
  LocalAiModelConfig,
  LocalSnapshotRecord,
  NavTab,
  NotificationItem,
  OfflineQueueItem,
  PartyFollowupNote,
  PartyRecord,
  PettyCashFund,
  RbacOperatorRecord,
  RecurringVoucherRule,
  SavedInvoiceFilterPreset,
  SubcontractJob,
  ThemeMode,
  UserPreferences,
  UserRole,
  VoucherTemplateRecord,
  WarehouseMovement,
  WarehouseSlipRecord,
} from './types';


/** Load rarely used modal bundles on first use, then keep them mounted to preserve local UI state. */
function lazyAfterFirstOpen<P extends object>(
  loader: () => Promise<{ default: import('react').ComponentType<P> }>,
  shouldOpen: (props: P) => boolean
): import('react').FC<P> {
  const LazyComponent = lazy(loader);
  const DeferredComponent: import('react').FC<P> = (props) => {
    const active = shouldOpen(props);
    const [activated, setActivated] = useState(active);
    useEffect(() => {
      if (active) setActivated(true);
    }, [active]);
    if (!activated) return null;
    return (
      <Suspense fallback={null}>
        <LazyComponent {...props} />
      </Suspense>
    );
  };
  return DeferredComponent;
}

const QuickSearchModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/GlobalModals').QuickSearchModal>>(
  () => import('./components/GlobalModals').then(({ QuickSearchModal }) => ({ default: QuickSearchModal })),
  (props) => props.open
);
const AccountDrawer = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/GlobalModals').AccountDrawer>>(
  () => import('./components/GlobalModals').then(({ AccountDrawer }) => ({ default: AccountDrawer })),
  (props) => Boolean(props.account)
);
const NewJournalModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/GlobalModals').NewJournalModal>>(
  () => import('./components/GlobalModals').then(({ NewJournalModal }) => ({ default: NewJournalModal })),
  (props) => props.open
);
const BankReconciliationModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/BankReconciliationModal').BankReconciliationModal>>(
  () => import('./components/BankReconciliationModal').then(({ BankReconciliationModal }) => ({ default: BankReconciliationModal })),
  (props) => props.open
);
const AuditLogModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/GlobalModals').AuditLogModal>>(
  () => import('./components/GlobalModals').then(({ AuditLogModal }) => ({ default: AuditLogModal })),
  (props) => props.open
);
const CalculatorModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/GlobalModals').CalculatorModal>>(
  () => import('./components/GlobalModals').then(({ CalculatorModal }) => ({ default: CalculatorModal })),
  (props) => props.open
);
const SessionLockModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/GlobalModals').SessionLockModal>>(
  () => import('./components/GlobalModals').then(({ SessionLockModal }) => ({ default: SessionLockModal })),
  (props) => props.locked
);
const AccountingActionPaletteModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/ParityOverlays').AccountingActionPaletteModal>>(
  () => import('./components/ParityOverlays').then(({ AccountingActionPaletteModal }) => ({ default: AccountingActionPaletteModal })),
  (props) => props.open
);
const OfflineSmartGuideDrawer = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/ParityOverlays').OfflineSmartGuideDrawer>>(
  () => import('./components/ParityOverlays').then(({ OfflineSmartGuideDrawer }) => ({ default: OfflineSmartGuideDrawer })),
  (props) => props.open
);
const OfflineQueueMonitorDrawer = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/ParityOverlays').OfflineQueueMonitorDrawer>>(
  () => import('./components/ParityOverlays').then(({ OfflineQueueMonitorDrawer }) => ({ default: OfflineQueueMonitorDrawer })),
  (props) => props.open
);
const SyncConflictResolutionModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/ParityOverlays').SyncConflictResolutionModal>>(
  () => import('./components/ParityOverlays').then(({ SyncConflictResolutionModal }) => ({ default: SyncConflictResolutionModal })),
  (props) => Boolean(props.item)
);
const TimeMachineModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/UtilityModals').TimeMachineModal>>(
  () => import('./components/UtilityModals').then(({ TimeMachineModal }) => ({ default: TimeMachineModal })),
  (props) => props.open
);
const SystemHealthModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/UtilityModals').SystemHealthModal>>(
  () => import('./components/UtilityModals').then(({ SystemHealthModal }) => ({ default: SystemHealthModal })),
  (props) => props.open
);
const ShortcutHelpModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/UtilityModals').ShortcutHelpModal>>(
  () => import('./components/UtilityModals').then(({ ShortcutHelpModal }) => ({ default: ShortcutHelpModal })),
  (props) => props.open
);
const OnboardingTourModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/UtilityModals').OnboardingTourModal>>(
  () => import('./components/UtilityModals').then(({ OnboardingTourModal }) => ({ default: OnboardingTourModal })),
  (props) => props.open
);
const MobileQuickEntryModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/UtilityModals').MobileQuickEntryModal>>(
  () => import('./components/UtilityModals').then(({ MobileQuickEntryModal }) => ({ default: MobileQuickEntryModal })),
  (props) => props.open
);
const SendToCustomerModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/SendToCustomerModal').SendToCustomerModal>>(
  () => import('./components/SendToCustomerModal').then(({ SendToCustomerModal }) => ({ default: SendToCustomerModal })),
  (props) => Boolean(props.invoice)
);

function normalizeAsciiDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

function generateNextDocNumber(journals: JournalEntry[], offset = 0): string {
  let maxSeq = 530;
  for (const j of journals) {
    const normalized = normalizeAsciiDigits(j.docNumber || '');
    const m = normalized.match(/(\d+)\s*$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const nextSeq = maxSeq + 1 + offset;
  return `DOC-1404-${String(nextSeq).padStart(4, '0')}`;
}

function mergeRecordsByKey<T>(local: T[], incoming: T[], getKey: (item: T) => string): T[] {
  if (!Array.isArray(incoming)) return local;
  const merged: T[] = [];
  const seen = new Set<string>();
  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    const key = getKey(item);
    if (!seen.has(key)) {
      merged.push(item);
      seen.add(key);
    }
  }
  for (const item of local) {
    if (!item || typeof item !== 'object') continue;
    const key = getKey(item);
    if (!seen.has(key)) {
      merged.push(item);
      seen.add(key);
    }
  }
  return merged;
}

function HesabApp() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const domainCommitQueue = useRef(new Map<string, Promise<void>>());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const storedMode = loadStored<ThemeMode | null>(STORAGE_KEYS.themeMode, null);
    if (storedMode === 'light' || storedMode === 'dark' || storedMode === 'aura') {
      return storedMode;
    }
    const legacyDark = loadStored<boolean>(STORAGE_KEYS.theme, false);
    return legacyDark ? 'dark' : 'light';
  });
  const [role, setRole] = useState<UserRole>(() =>
    loadStored<UserRole>(STORAGE_KEYS.role, 'chief_accountant')
  );

  // Core ERP State persisted in localStorage
  const [journals, setJournals] = useState<JournalEntry[]>(() =>
    loadStored(STORAGE_KEYS.journals, INITIAL_JOURNAL_ENTRIES)
  );
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(() =>
    loadStored(STORAGE_KEYS.invoices, INITIAL_INVOICES)
  );
  const [cheques, setCheques] = useState<ChequeItem[]>(() =>
    loadStored(STORAGE_KEYS.cheques, INITIAL_CHEQUES)
  );
  const [assets, setAssets] = useState<FixedAsset[]>(() =>
    loadStored(STORAGE_KEYS.assets, INITIAL_ASSETS)
  );
  const [inventory, setInventory] = useState<InventoryItem[]>(() =>
    loadStored(STORAGE_KEYS.inventory, INITIAL_INVENTORY)
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>(() =>
    loadStored(STORAGE_KEYS.purchaseOrders, [])
  );
  const [movements, setMovements] = useState<WarehouseMovement[]>(() =>
    loadStored(STORAGE_KEYS.movements, INITIAL_MOVEMENTS)
  );
  const [bankTxs, setBankTxs] = useState<BankTransaction[]>(() =>
    loadStored(STORAGE_KEYS.bankTxs, INITIAL_BANK_TXS)
  );
  const [currencies, setCurrencies] = useState<CurrencyRate[]>(() =>
    loadStored(STORAGE_KEYS.currencies, DEFAULT_CURRENCY_RATES)
  );
  const [parties, setParties] = useState<PartyRecord[]>(() =>
    loadStored(STORAGE_KEYS.parties, INITIAL_PARTIES)
  );
  const [operators, setOperators] = useState<RbacOperatorRecord[]>(() =>
    loadStored(STORAGE_KEYS.operators, INITIAL_OPERATORS)
  );
  const [snapshots, setSnapshots] = useState<LocalSnapshotRecord[]>(() =>
    loadStored(STORAGE_KEYS.snapshots, [])
  );
  const [aiModels, setAiModels] = useState<LocalAiModelConfig[]>(() =>
    loadStored(STORAGE_KEYS.aiModels, DEFAULT_AI_MODELS)
  );
  const [voucherTemplates, setVoucherTemplates] = useState<VoucherTemplateRecord[]>(() =>
    loadStored(STORAGE_KEYS.voucherTemplates, INITIAL_VOUCHER_TEMPLATES)
  );
  const [pettyCash, setPettyCash] = useState<PettyCashFund[]>(() =>
    loadStored(STORAGE_KEYS.pettyCash, INITIAL_PETTY_CASH)
  );
  const [recurringVouchers, setRecurringVouchers] = useState<RecurringVoucherRule[]>(() =>
    loadStored(STORAGE_KEYS.recurringVouchers, INITIAL_RECURRING_VOUCHERS)
  );
  const [bankLoans, setBankLoans] = useState<BankLoanRecord[]>(() =>
    loadStored(STORAGE_KEYS.bankLoans, INITIAL_BANK_LOANS)
  );
  const [dyeLots, setDyeLots] = useState<DyeLotRecord[]>(() =>
    loadStored(STORAGE_KEYS.dyeLots, INITIAL_DYE_LOTS)
  );
  const [warehouseSlips, setWarehouseSlips] = useState<WarehouseSlipRecord[]>(() =>
    loadStored(STORAGE_KEYS.warehouseSlips, INITIAL_WAREHOUSE_SLIPS)
  );
  const [bomFormulas, setBomFormulas] = useState<BomFormulaRecord[]>(() =>
    loadStored(STORAGE_KEYS.bomFormulas, INITIAL_BOM_FORMULAS)
  );
  const [installments, setInstallments] = useState<InstallmentPlanRecord[]>(() =>
    loadStored(STORAGE_KEYS.installments, INITIAL_INSTALLMENT_PLANS)
  );
  const [pinnedInvoices, setPinnedInvoices] = useState<string[]>(() =>
    loadStored(STORAGE_KEYS.pinnedInvoices, [])
  );

  const [accounts, setAccounts] = useState<AccountNode[]>(() =>
    loadStored(STORAGE_KEYS.accounts, INITIAL_ACCOUNTS)
  );
  const [employees, setEmployees] = useState<EmployeeRecord[]>(() =>
    loadStored(STORAGE_KEYS.employees, INITIAL_EMPLOYEES)
  );
  const [costCenters, setCostCenters] = useState<CostCenterRecord[]>(() =>
    loadStored(STORAGE_KEYS.costCenters, INITIAL_COST_CENTERS)
  );
  const [importDossiers, setImportDossiers] = useState<ImportDossier[]>(() =>
    loadStored(STORAGE_KEYS.importDossiers, INITIAL_IMPORT_DOSSIERS)
  );
  const [subcontractJobs, setSubcontractJobs] = useState<SubcontractJob[]>(() =>
    loadStored(STORAGE_KEYS.subcontractJobs, INITIAL_SUBCONTRACT_JOBS)
  );
  const [fifoLayers, setFifoLayers] = useState<FifoCostLayer[]>(() => {
    const stored = loadStored<FifoCostLayer[]>(STORAGE_KEYS.fifoLayers, []);
    if (stored.length > 0) return stored;
    const inv = loadStored(STORAGE_KEYS.inventory, INITIAL_INVENTORY);
    return seedInitialFifoLayers(inv);
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    loadStored(STORAGE_KEYS.auditLogs, INITIAL_AUDIT_LOGS)
  );
  const auditLogsRef = useRef(auditLogs);
  const auditCommitQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    loadStored(STORAGE_KEYS.notifications, INITIAL_NOTIFICATIONS)
  );
  const [savedFilterPresets, setSavedFilterPresets] = useState<SavedInvoiceFilterPreset[]>(() =>
    loadStored(STORAGE_KEYS.filterPresets, DEFAULT_INVOICE_FILTER_PRESETS)
  );

  // Settings State
  const [company, setCompany] = useState<CompanySettings>(() =>
    loadStored(STORAGE_KEYS.company, DEFAULT_COMPANY_SETTINGS)
  );
  const companyRef = useRef(company);
  useEffect(() => { companyRef.current = company; }, [company]);
  const [lockedFiscalYears, setLockedFiscalYears] = useState<string[]>(() => loadStored(STORAGE_KEYS.lockedFiscalYears, []));
  const [invoiceSettings, setInvoiceSettings] = useState<InvoicePrintSettings>(() =>
    loadStored(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS)
  );
  const invoiceSettingsRef = useRef(invoiceSettings);
  useEffect(() => { invoiceSettingsRef.current = invoiceSettings; }, [invoiceSettings]);
  const [userPrefs, setUserPrefs] = useState<UserPreferences>(() =>
    loadStored(STORAGE_KEYS.userPrefs, DEFAULT_USER_PREFERENCES)
  );
  const [navLayoutMode, setNavLayoutMode] = useState<'topbar' | 'rail'>(() => {
    try {
      return window.localStorage.getItem('bh_nav_layout_mode_v2') === 'topbar' ? 'topbar' : 'rail';
    } catch {
      return 'rail';
    }
  });
  const toggleNavLayoutMode = useCallback(() => {
    setNavLayoutMode((prev) => {
      const next = prev === 'rail' ? 'topbar' : 'rail';
      try {
        window.localStorage.setItem('bh_nav_layout_mode_v2', next);
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);
  const [fullWidthMode, setFullWidthMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bh_full_width_mode') === '1';
    } catch {
      return false;
    }
  });
  const toggleFullWidthMode = useCallback(() => {
    setFullWidthMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bh_full_width_mode', next ? '1' : '0');
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>(() => {
    try {
      const saved = window.localStorage.getItem('bh_font_scale');
      return saved === 'sm' || saved === 'lg' ? saved : 'md';
    } catch {
      return 'md';
    }
  });
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bh_high_contrast') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.dataset.fontScale = fontScale;
    try {
      window.localStorage.setItem('bh_font_scale', fontScale);
    } catch {
      // ignore storage failure
    }
  }, [fontScale]);
  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
    try {
      window.localStorage.setItem('bh_high_contrast', highContrast ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  }, [highContrast]);
  const [recentTabs, setRecentTabs] = useState<NavTab[]>(['overview']);
  const [sidebarPinned, setSidebarPinned] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('bh_sidebar_pinned');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const toggleSidebarPinned = useCallback(() => {
    setSidebarPinned((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bh_sidebar_pinned', next ? '1' : '0');
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);
  const [pinnedModules, setPinnedModules] = useState<NavTab[]>(() => {
    try {
      const saved = window.localStorage.getItem('bh_pinned_modules');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage failure
    }
    return ['overview', 'invoices', 'ledger', 'reports'];
  });
  const togglePinModule = useCallback((tab: NavTab) => {
    setPinnedModules((prev) => {
      const next = prev.includes(tab) ? prev.filter((t) => t !== tab) : [...prev, tab];
      try {
        window.localStorage.setItem('bh_pinned_modules', JSON.stringify(next));
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);

  // Modals & Drawers State
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabKey>('profile');
  const [auditLogOpen, setAuditLogOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [timeMachineOpen, setTimeMachineOpen] = useState(false);
  const [systemHealthOpen, setSystemHealthOpen] = useState(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(() =>
    typeof window !== 'undefined' ? window.location.search.includes('autostart=1') : false
  );
  const [mobileQuickEntryOpen, setMobileQuickEntryOpen] = useState(false);
  const [sessionLocked, setSessionLocked] = useState(false);
  const [newJournalModalOpen, setNewJournalModalOpen] = useState(false);
  const [editingJournal, setEditingJournal] = useState<JournalEntry | null>(null);
  const [invoiceComposerSignal, setInvoiceComposerSignal] = useState(0);
  const [invoiceComposerTypeSignal, setInvoiceComposerTypeSignal] = useState<'sale' | 'purchase'>('sale');
  const [actionPaletteOpen, setActionPaletteOpen] = useState(false);
  const [offlineGuideOpen, setOfflineGuideOpen] = useState(false);
  const [offlineQueueOpen, setOfflineQueueOpen] = useState(false);
  const [peerOutbox, setPeerOutbox] = useState<PeerOperationEnvelope[]>([]);
  const [pendingPeerDeliveries, setPendingPeerDeliveries] = useState(0);
  const [conflictItemTarget, setConflictItemTarget] = useState<OfflineQueueItem | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() =>
    loadStored(STORAGE_KEYS.offlineQueue, INITIAL_OFFLINE_QUEUE)
  );
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [zenTableMode, setZenTableMode] = useState(false);
  const [compactHeaderNav, setCompactHeaderNav] = useState(false);
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [journalPrefill, setJournalPrefill] = useState<Partial<JournalEntry> | null>(null);
  const [selectedAccount, setSelectedAccount] = useState<{ code: string; title: string } | null>(null);
  const [printTarget, setPrintTarget] = useState<{
    invoice?: InvoiceRecord | null;
    journal?: JournalEntry | null;
  } | null>(null);
  const [sendCustomerInvoice, setSendCustomerInvoice] = useState<InvoiceRecord | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [fifoReturnDiagnostic, setFifoReturnDiagnostic] = useState<{
    invoiceNumber: string;
    rows: { sku: string; sold: number; allocated: number; outgoing: number | null }[];
  } | null>(null);

  const [lastUndo, setLastUndo] = useState<UndoPayload | null>(null);
  const [idbReady, setIdbReady] = useState(false);
  const [storageRecoveryConflicts, setStorageRecoveryConflicts] = useState<string[]>([]);
  const [storageRecoveryError, setStorageRecoveryError] = useState<string | null>(null);
  const [backupRestoreRecoveryBlocked, setBackupRestoreRecoveryBlocked] = useState(false);
  const [storagePersistenceEnabled, setStoragePersistenceEnabled] = useState(false);
  const [cashShiftCloseOpen, setCashShiftCloseOpen] = useState(false);
  const [periodCloseOpen, setPeriodCloseOpen] = useState(false);
  const undoTimerRef = useRef<number | null>(null);
  const localTabIdRef = useRef(`tab-${Math.random().toString(36).slice(2, 10)}`);
  const peerOperationApplyQueueRef = useRef<Promise<void>>(Promise.resolve());

  const audioEnabled = userPrefs.audioFeedbackEnabled !== false;

  const showToast = useCallback((msg: string, withUndo?: UndoPayload) => {
    setToastMsg(msg);
    if (withUndo) {
      setLastUndo(withUndo);
    } else {
      setLastUndo(null);
    }
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
      setLastUndo(null);
    }, withUndo ? 5500 : 3400);
  }, []);





  // Commit a business mutation and its audit event in one IndexedDB transaction.
  // The queue prevents concurrent audited actions from building on a stale log list.
  const commitAuditedStorageBatch = (
    values: Record<string, unknown>,
    action: string,
    module: string,
    details: string,
    auditBase?: AuditLogEntry[],
    metaEntries: Array<{ key: string; value?: unknown; deletePrefix?: boolean }> = [],
    options: Parameters<typeof commitDurableStorageBatch>[2] = {},
    localValues: Record<string, unknown> = {},
  ) => {
    const run = auditCommitQueueRef.current.then(async () => {
      const entry: AuditLogEntry = {
        id: `aud-${globalThis.crypto?.randomUUID?.() ?? `aud-${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
        timestamp: getTodayShamsi(),
        user: userPrefs.displayName,
        role,
        action,
        module,
        details,
      };
      const nextAuditLogs = [entry, ...(auditBase ?? auditLogsRef.current)];
      if (Object.keys(localValues).length && metaEntries.length) {
        throw new Error('ثبت هم‌زمان داده محلی با فرادادهٔ تراکنش اضافی پشتیبانی نمی‌شود.');
      }
      const localCommitOptions = {
        ...options,
        queueP2P: options.queueP2P ?? role !== 'supervisor',
        fromName: options.fromName ?? (userPrefs.deviceName || userPrefs.displayName || 'دستگاه مدیریت'),
      };
      const result = Object.keys(localValues).length
        ? await commitBackupRestoreBatch({
            ...values,
            [STORAGE_KEYS.auditLogs]: nextAuditLogs,
          }, localValues, localCommitOptions)
        : await commitDurableStorageBatch({
            ...values,
            [STORAGE_KEYS.auditLogs]: nextAuditLogs,
          }, metaEntries, localCommitOptions);
      auditLogsRef.current = nextAuditLogs;
      setAuditLogs(nextAuditLogs);
      return result;
    });
    auditCommitQueueRef.current = run.then(() => undefined, () => undefined);
    return run;
  };;

  const handlePerformUndo = useCallback(async () => {
    if (!lastUndo) return;
    const restoreValues = buildUndoRestoreValues(lastUndo);
    if (Object.keys(restoreValues).length === 0) return;
    try {
      await commitAuditedStorageBatch(
        restoreValues,
        'بازگردانی عملیات',
        'بازگردانی',
        `بازگردانی عملیات «${lastUndo.label}»`,
      );
    } catch (error) {
      showToast(`بازگردانی پایدار ناموفق بود؛ اطلاعات تغییر نکرد. ${error instanceof Error ? error.message : ''}`);
      return;
    }
    if (lastUndo.journals !== undefined) setJournals(lastUndo.journals);
    if (lastUndo.invoices !== undefined) setInvoices(lastUndo.invoices);
    if (lastUndo.cheques !== undefined) setCheques(lastUndo.cheques);
    if (lastUndo.inventory !== undefined) setInventory(lastUndo.inventory);
    if (lastUndo.movements !== undefined) setMovements(lastUndo.movements);
    if (lastUndo.fifoLayers !== undefined) setFifoLayers(lastUndo.fifoLayers);
    if (lastUndo.pettyCash !== undefined) setPettyCash(lastUndo.pettyCash);
    if (lastUndo.importDossiers !== undefined) setImportDossiers(lastUndo.importDossiers);
    if (lastUndo.dyeLots !== undefined) setDyeLots(lastUndo.dyeLots);
    if (lastUndo.warehouseSlips !== undefined) setWarehouseSlips(lastUndo.warehouseSlips);
    if (lastUndo.installments !== undefined) setInstallments(lastUndo.installments);
    const lbl = lastUndo.label;
    setLastUndo(null);
    playAudioCue('click', audioEnabled);
    showToast(`عملیات «${lbl}» با موفقیت بازگردانی شد.`);
  }, [lastUndo, audioEnabled, showToast, commitAuditedStorageBatch]);

  // Sync themeMode with <html class="dark" / "aura"> and primary accent CSS var
  useEffect(() => {
    const isDarkVisual = themeMode === 'dark' || themeMode === 'aura';
    document.documentElement.classList.toggle('dark', isDarkVisual);
    document.documentElement.classList.toggle('aura', themeMode === 'aura');
    saveStored(STORAGE_KEYS.themeMode, themeMode);
    saveStored(STORAGE_KEYS.theme, isDarkVisual);
  }, [themeMode]);

  useEffect(() => {
    const preset = UI_ACCENT_PRESETS.find((p) => p.id === userPrefs.uiAccentPreset) ?? UI_ACCENT_PRESETS[0];
    const custom = userPrefs.customThemeColors;
    const primaryHex =
      custom?.primaryHex && custom.primaryHex.toLowerCase() !== '#b50c08'
        ? custom.primaryHex
        : themeMode === 'light'
          ? preset.primaryHex
          : preset.darkPrimaryHex;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--accent-primary', primaryHex);
    rootStyle.setProperty('--color-light-primary', custom?.primaryHex || primaryHex);
    if (custom?.accentHex) rootStyle.setProperty('--color-light-tertiary', custom.accentHex);
    if (custom?.warningHex) rootStyle.setProperty('--color-warning', custom.warningHex);
    if (custom?.dangerHex) rootStyle.setProperty('--color-light-error', custom.dangerHex);
  }, [userPrefs.uiAccentPreset, userPrefs.customThemeColors, themeMode]);

  // Track online/offline & PWA install availability
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handlePwaPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPwaPrompt(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handlePwaPrompt);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handlePwaPrompt);
    };
  }, []);

  // Replay an interrupted backup restore before hydrating any localStorage-backed state.
  useEffect(() => {
    let active = true;
    recoverPendingBackupRestore()
      .then(async (backupRestoreRecovery) => {
        const legacyRecovery = await recoverMissingKeysFromIndexedDb(Object.values(STORAGE_KEYS));
        const localFirstRecovery = await recoverMissingSharedRecordsFromLocalDatabase(Object.values(STORAGE_KEYS));
        if (!active) return;
        const conflictingKeys = [...new Set([...legacyRecovery.conflictingKeys, ...localFirstRecovery.conflictingKeys])];
        const recoveredValues = { ...legacyRecovery.recoveredValues, ...localFirstRecovery.recoveredValues, ...backupRestoreRecovery.recoveredValues };
        // If either durable store disagrees with localStorage, do not hydrate
        // a competing copy into React state.
        for (const key of conflictingKeys) delete recoveredValues[key];
        const recoveredKeys = Object.keys(recoveredValues);
        setStorageConflictKeys(conflictingKeys);
        if (conflictingKeys.length > 0) {
          setStorageRecoveryConflicts(conflictingKeys);
          showToast(`${toPersianDigits(conflictingKeys.length)} کلید بین localStorage و IndexedDB اختلاف دارد؛ برای جلوگیری از حذف اطلاعات، نسخه‌ها خودکار جایگزین نمی‌شوند.`);
        }
        if (recoveredKeys.length > 0) {
          if (recoveredValues[STORAGE_KEYS.journals]) setJournals(recoveredValues[STORAGE_KEYS.journals] as JournalEntry[]);
          if (recoveredValues[STORAGE_KEYS.invoices]) setInvoices(recoveredValues[STORAGE_KEYS.invoices] as InvoiceRecord[]);
          if (recoveredValues[STORAGE_KEYS.cheques]) setCheques(recoveredValues[STORAGE_KEYS.cheques] as ChequeItem[]);
          if (recoveredValues[STORAGE_KEYS.assets]) setAssets(recoveredValues[STORAGE_KEYS.assets] as FixedAsset[]);
          if (recoveredValues[STORAGE_KEYS.inventory]) setInventory(recoveredValues[STORAGE_KEYS.inventory] as InventoryItem[]);
          if (recoveredValues[STORAGE_KEYS.purchaseOrders]) setPurchaseOrders(recoveredValues[STORAGE_KEYS.purchaseOrders] as PurchaseOrderRecord[]);
          if (recoveredValues[STORAGE_KEYS.movements]) setMovements(recoveredValues[STORAGE_KEYS.movements] as WarehouseMovement[]);
          if (recoveredValues[STORAGE_KEYS.fifoLayers]) setFifoLayers(recoveredValues[STORAGE_KEYS.fifoLayers] as FifoCostLayer[]);
          if (recoveredValues[STORAGE_KEYS.bankTxs]) setBankTxs(recoveredValues[STORAGE_KEYS.bankTxs] as BankTransaction[]);
          if (recoveredValues[STORAGE_KEYS.currencies]) setCurrencies(recoveredValues[STORAGE_KEYS.currencies] as CurrencyRate[]);
          if (recoveredValues[STORAGE_KEYS.parties]) setParties(recoveredValues[STORAGE_KEYS.parties] as PartyRecord[]);
          if (recoveredValues[STORAGE_KEYS.accounts]) setAccounts(recoveredValues[STORAGE_KEYS.accounts] as AccountNode[]);
          if (recoveredValues[STORAGE_KEYS.employees]) setEmployees(recoveredValues[STORAGE_KEYS.employees] as EmployeeRecord[]);
          if (recoveredValues[STORAGE_KEYS.costCenters]) setCostCenters(recoveredValues[STORAGE_KEYS.costCenters] as CostCenterRecord[]);
          if (recoveredValues[STORAGE_KEYS.importDossiers]) setImportDossiers(recoveredValues[STORAGE_KEYS.importDossiers] as ImportDossier[]);
          if (recoveredValues[STORAGE_KEYS.subcontractJobs]) setSubcontractJobs(recoveredValues[STORAGE_KEYS.subcontractJobs] as SubcontractJob[]);
          if (recoveredValues[STORAGE_KEYS.operators]) setOperators(recoveredValues[STORAGE_KEYS.operators] as RbacOperatorRecord[]);
          if (recoveredValues[STORAGE_KEYS.offlineQueue]) setOfflineQueue(recoveredValues[STORAGE_KEYS.offlineQueue] as OfflineQueueItem[]);
          if (recoveredValues[STORAGE_KEYS.snapshots]) setSnapshots(recoveredValues[STORAGE_KEYS.snapshots] as LocalSnapshotRecord[]);
          if (recoveredValues[STORAGE_KEYS.company]) setCompany(recoveredValues[STORAGE_KEYS.company] as CompanySettings);
          if (recoveredValues[STORAGE_KEYS.lockedFiscalYears]) setLockedFiscalYears(recoveredValues[STORAGE_KEYS.lockedFiscalYears] as string[]);
          if (recoveredValues[STORAGE_KEYS.invoiceSettings]) setInvoiceSettings(recoveredValues[STORAGE_KEYS.invoiceSettings] as InvoicePrintSettings);
          if (recoveredValues[STORAGE_KEYS.userPrefs]) setUserPrefs(recoveredValues[STORAGE_KEYS.userPrefs] as UserPreferences);
          if (recoveredValues[STORAGE_KEYS.role]) setRole(recoveredValues[STORAGE_KEYS.role] as UserRole);
          showToast(
            `${toPersianDigits(recoveredKeys.length)} کلید اطلاعاتی پس از پاک شدن کش مرورگر، به‌صورت خودکار از مخزن پایدار IndexedDB بازیابی شد.`
          );
        }
      })
      .catch((error) => {
        if (!active) return;
        setStorageRecoveryError(error instanceof Error ? error.message : 'بازیابی اطلاعات متوقف شد.');
        setBackupRestoreRecoveryBlocked(true);
      })
      .finally(() => {
        if (active) setIdbReady(true);
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  const isFiscalYearLocked = useCallback(
    (date: string) => {
      // Fiscal locks are monotonic: merge React state with the durable local copy
      // so an early render cannot temporarily permit a locked-year mutation.
      const persistedLocks = loadStored<string[]>(STORAGE_KEYS.lockedFiscalYears, []);
      return isFiscalYearLockedInYears([...new Set([...lockedFiscalYears, ...persistedLocks])], date);
    },
    [lockedFiscalYears],
  );

  const hasClosedPeriodMutation = useCallback((key: string, value: unknown) => {
    if ((key !== STORAGE_KEYS.journals && key !== STORAGE_KEYS.invoices && key !== STORAGE_KEYS.cheques) || !Array.isArray(value)) return false;
    const previous = loadStored<Array<{ id: string; date?: string; dueDate?: string }>>(key, []);
    const next = value as Array<{ id: string; date?: string; dueDate?: string }>;
    return detectClosedPeriodMutation(
      previous,
      next,
      isFiscalYearLocked,
      (row) => key === STORAGE_KEYS.cheques ? (row as { dueDate?: string }).dueDate ?? '' : row.date ?? '',
    );
  }, [isFiscalYearLocked]);

  const handleExportStorageRecoveryBundle = useCallback(async () => {
    try {
      const [legacyBundle, localFirstBundle] = await Promise.all([
        createStorageRecoveryBundle(storageRecoveryConflicts),
        createLocalFirstStorageRecoveryBundle(storageRecoveryConflicts),
      ]);
      const conflictsByKey = new Map<string, { key: string; localStorageRaw: string | null; indexedDbPresent: boolean; indexedDbValue?: unknown; localFirstIndexedDbPresent?: boolean; localFirstIndexedDbValue?: unknown; store?: string }>(legacyBundle.conflicts.map((item) => [item.key, item]));
      for (const item of localFirstBundle.conflicts) {
        const existing = conflictsByKey.get(item.key);
        conflictsByKey.set(item.key, existing ? { ...existing, localFirstIndexedDbPresent: item.indexedDbPresent, localFirstIndexedDbValue: item.indexedDbValue } : item);
      }
      const bundle = { ...legacyBundle, conflicts: [...conflictsByKey.values()] };
      if (bundle.conflicts.length === 0) {
        showToast('اختلاف فعالی برای خروجی گرفتن باقی نمانده است.');
        return;
      }
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `hesab-storage-recovery-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      showToast('بستهٔ بازیابی شامل هر دو نسخه ساخته شد؛ فایل را در محل امن نگه دارید.');
    } catch {
      showToast('ساخت بستهٔ بازیابی ناموفق بود؛ هیچ نسخه‌ای تغییر نکرد.');
    }
  }, [storageRecoveryConflicts, showToast]);

  useEffect(() => {
    if (idbReady && !backupRestoreRecoveryBlocked) setStoragePersistenceEnabled(true);
  }, [idbReady, backupRestoreRecoveryBlocked]);

  // Expose a deterministic readiness boundary for browser automation and diagnostics.
  // The app shell may render before local-first recovery and persistence are ready.
  useEffect(() => {
    if (!storagePersistenceEnabled) return;
    document.documentElement.dataset.hesabStorageReady = 'true';
    return () => { delete document.documentElement.dataset.hesabStorageReady; };
  }, [storagePersistenceEnabled]);

  const persistDomainKey = useCallback(
    <T,>(key: string, value: T) => {
      if (!idbReady || !storagePersistenceEnabled) return;
      if (storageRecoveryConflicts.includes(key)) {
        showToast('این بخش تا بررسی اختلاف نسخه‌های ذخیره‌سازی موقتاً قابل ثبت نیست.');
        return;
      }
      if (hasClosedPeriodMutation(key, value)) {
        showToast('این دوره مالی بسته است؛ تغییر، حذف یا ثبت سند در سال قفل‌شده مجاز نیست.');
        if (key === STORAGE_KEYS.journals) setJournals(loadStored(STORAGE_KEYS.journals, []));
        else if (key === STORAGE_KEYS.invoices) setInvoices(loadStored(STORAGE_KEYS.invoices, []));
        return;
      }
      const recordKey = SHARED_STORAGE_KEY_MAP[key];
      if (recordKey) {
        const serialized = JSON.stringify(value);
        if (serialized === undefined) {
          showToast('مقدار این بخش قابل ذخیره‌سازی امن نیست.');
          return;
        }
        const previous = domainCommitQueue.current.get(key) ?? Promise.resolve();
        const current = previous.catch(() => undefined).then(async () => {
          // Explicit transactional handlers have already committed their value.
          // Direct state-only handlers are committed here, including tombstones.
          const durableValue = await readLocalRecord(recordKey);
          if (JSON.stringify(durableValue) === serialized) return;
          await commitAuditedStorageBatch(
            { [key]: value },
            'ثبت تغییر دامنه',
            key,
            key,
            undefined,
            [],
            {
              queueP2P: role !== 'supervisor',
              fromName: userPrefs.deviceName || userPrefs.displayName || 'دستگاه مدیریت',
            },
          );
        });
        domainCommitQueue.current.set(key, current);
        void current.catch((error) => {
          showToast(error instanceof Error
            ? `ذخیرهٔ پایدار و صف همگام‌سازی ناموفق بود: ${error.message}`
            : 'ذخیرهٔ پایدار و صف همگام‌سازی ناموفق بود.');
        }).finally(() => {
          if (domainCommitQueue.current.get(key) === current) domainCommitQueue.current.delete(key);
        });
        return;
      }
      // Device-local preferences and credentials remain local to this device.
      saveStored(key, value);
      void mirrorToIndexedDb(key, value).catch(() => {
        showToast('ذخیره پشتیبان در IndexedDB تأیید نشد؛ فوراً از اطلاعات نسخه پشتیبان تهیه کنید.');
      });
    },
    [
      idbReady, storagePersistenceEnabled, storageRecoveryConflicts,
      hasClosedPeriodMutation, showToast, role, userPrefs.deviceName,
      userPrefs.displayName, commitAuditedStorageBatch,
    ]
  );

  // Persist domain states cleanly to localStorage + IndexedDB vault
  useEffect(() => persistDomainKey(STORAGE_KEYS.role, role), [role, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.journals, journals), [journals, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.invoices, invoices), [invoices, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.cheques, cheques), [cheques, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.assets, assets), [assets, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.inventory, inventory), [inventory, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.purchaseOrders, purchaseOrders), [purchaseOrders, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.movements, movements), [movements, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.fifoLayers, fifoLayers), [fifoLayers, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.bankTxs, bankTxs), [bankTxs, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.currencies, currencies), [currencies, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.parties, parties), [parties, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.accounts, accounts), [accounts, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.employees, employees), [employees, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.costCenters, costCenters), [costCenters, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.importDossiers, importDossiers), [importDossiers, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.subcontractJobs, subcontractJobs), [subcontractJobs, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.operators, operators), [operators, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.snapshots, snapshots), [snapshots, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.aiModels, aiModels), [aiModels, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.voucherTemplates, voucherTemplates), [voucherTemplates, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.pettyCash, pettyCash), [pettyCash, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.recurringVouchers, recurringVouchers), [recurringVouchers, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.bankLoans, bankLoans), [bankLoans, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.dyeLots, dyeLots), [dyeLots, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.warehouseSlips, warehouseSlips), [warehouseSlips, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.bomFormulas, bomFormulas), [bomFormulas, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.installments, installments), [installments, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.pinnedInvoices, pinnedInvoices), [pinnedInvoices, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.offlineQueue, offlineQueue), [offlineQueue, persistDomainKey]);
  useEffect(() => {
    if (!offlineQueueOpen) return;
    let active = true;
    const refresh = async () => {
      try {
        const rows = await listPendingPeerOutbox();
        if (active) setPeerOutbox(rows);
      } catch (error) {
        console.error('Failed to read durable peer outbox', error);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1500);
    return () => { active = false; window.clearInterval(timer); };
  }, [offlineQueueOpen]);
  // Audit logs are persisted only inside audited/remote atomic commits. Re-persisting
  // them through persistDomainKey can create a second self-referential audit event.
  useEffect(() => { auditLogsRef.current = auditLogs; }, [auditLogs]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.notifications, notifications), [notifications, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.filterPresets, savedFilterPresets), [savedFilterPresets, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.company, company), [company, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.lockedFiscalYears, lockedFiscalYears), [lockedFiscalYears, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.invoiceSettings, invoiceSettings), [invoiceSettings, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.userPrefs, userPrefs), [userPrefs, persistDomainKey]);

  // Debounced rolling IndexedDB snapshots on core accounting mutations
  useEffect(() => {
    if (!idbReady) return;
    const t = window.setTimeout(() => {
      void (async () => {
        const snapObj = { ...createFullBackupSnapshot(), bankReconciliation: await exportBankReconciliationBackup() };
        await saveAutoSnapshotToIdb({
          id: `auto-${Date.now()}`,
          label: `پشتیبان خودکار (${toPersianDigits(journals.length)} سند، ${toPersianDigits(invoices.length)} فاکتور، ${toPersianDigits(inventory.length)} کالا)`,
          createdAt: new Date().toISOString(),
          payloadJson: JSON.stringify(snapObj),
        });
      })().catch((error) => showToast(error instanceof Error ? `پشتیبان خودکار ایجاد نشد: ${error.message}` : 'پشتیبان خودکار ایجاد نشد.'));
    }, 3500);
    return () => window.clearTimeout(t);
  }, [idbReady, journals.length, invoices.length, cheques.length, inventory.length, assets.length]);

  const applyIncomingMeshPacket = useCallback(
    async (pkt: MeshDeltaPacket, receivedOperation?: { id: string; originDeviceId: string }): Promise<boolean> => {
      if (!pkt || pkt.fromDeviceId === localTabIdRef.current) return true;
      if (pkt.type === 'PING') {
        showToast(`پالس همگام‌سازی P2P از «${pkt.fromName || 'تب دیگر'}» دریافت شد.`);
      } else if (pkt.type === 'HEALTH_PING') {
        broadcastMeshPacket({
          type: 'HEALTH_ACK',
          fromDeviceId: localTabIdRef.current,
          fromName: userPrefs.deviceName || userPrefs.displayName,
          sentAt: new Date().toISOString(),
        });
      } else if (pkt.type === 'HEALTH_ACK') {
        showToast(`ایستگاه همتا «${pkt.fromName}» آنلاین و آماده همگام‌سازی است.`);
      } else if (pkt.type === 'REVOKE_PEER') {
        if (!pkt.targetDeviceId) return false;
        await revokePairedPeerInIdb(pkt.targetDeviceId, false);
        showToast('دسترسی دستگاه همتا لغو و همگام شد.');
      } else if (pkt.type === 'STATE_BATCH') {
        if (!isSupportedMeshDeltaBatch(pkt.changes)) return false;
        const incomingBatchLifecycleEvents = pkt.changes.flatMap((change) =>
          (change.lifecycleEvents ?? []) as MeshRecordLifecycleEvent[],
        );
        const incomingBatchLifecycleEventsV2 = pkt.changes.flatMap((change) =>
          (change.lifecycleEventsV2 ?? []) as MeshRecordLifecycleEventV2[],
        );
        const batchStorageKeys = new Set(pkt.changes.map((change) => change.storageKey));
        if (incomingBatchLifecycleEvents.some((event) => !batchStorageKeys.has(event.storageKey)) ||
            incomingBatchLifecycleEventsV2.some((event) => !batchStorageKeys.has(event.storageKey))) return false;
        let batchLifecycleV2BaselineRows: Array<{ key: string; value: unknown }> = [];
        if (incomingBatchLifecycleEventsV2.length) {
          try {
            assertMeshLifecycleV2MatchesV1(incomingBatchLifecycleEvents, incomingBatchLifecycleEventsV2);
            batchLifecycleV2BaselineRows = await listLocalMetaEntries('meshLifecycleV2:event:');
            mergeMeshRecordLifecycleEventsV2(
              batchLifecycleV2BaselineRows.map((entry) => entry.value as MeshRecordLifecycleEventV2),
              incomingBatchLifecycleEventsV2,
            );
          } catch (error) {
            showToast(error instanceof Error
              ? `تاریخچهٔ lifecycle نسخهٔ ۲ در بستهٔ P2P نامعتبر بود: ${error.message}`
              : 'تاریخچهٔ lifecycle نسخهٔ ۲ در بستهٔ P2P نامعتبر بود.');
            return false;
          }
        }
        if (pkt.tombstones !== undefined && (
          !Array.isArray(pkt.tombstones) ||
          pkt.tombstones.some((entry) => !entry || !batchStorageKeys.has(entry.storageKey) ||
            !isSupportedMeshDeltaPayload(entry.storageKey, [entry.record]))
        )) return false;
        const localBankReconciliation = await exportBankReconciliationBackup();
        const packetTombstones = pkt.tombstones ?? [];
        const changes = attachMeshTombstoneSnapshot(pkt.changes, packetTombstones);
        if (!changes.length || changes.length > 32) return false;
        let mergedBatchLifecycleEvents: MeshRecordLifecycleEvent[] = [];
        let batchLifecycleBaselineRows: Array<{ key: string; value: unknown }> = [];
        let batchTombstoneBaselineRows: Array<{ key: string; value: unknown }> = [];
        let batchLifecycleTombstoneRows: Array<{ key: string; value: unknown }> = [];
        const batchLifecycleRestoreKeys = new Set<string>();
        if (incomingBatchLifecycleEvents.length) {
          try {
            validateMeshRecordLifecycleEvents(incomingBatchLifecycleEvents);
            if (incomingBatchLifecycleEvents.some((event) => !getMeshRecordIdentityField(event.storageKey))) return false;
            const localLifecycleRows = await listLocalMetaEntries<MeshRecordLifecycleEvent>('meshLifecycle:');
            batchLifecycleBaselineRows = localLifecycleRows;
            mergedBatchLifecycleEvents = mergeMeshRecordLifecycleEvents(
              localLifecycleRows.map((entry) => entry.value), incomingBatchLifecycleEvents,
            );
            for (const event of mergedBatchLifecycleEvents) {
              if (resolveMeshRecordLifecycleEvents(
                mergedBatchLifecycleEvents, event.storageKey, event.recordId,
              ).state === 'conflict') return false;
            }
            batchTombstoneBaselineRows = await listLocalMetaEntries('peerTombstone:');
            batchLifecycleTombstoneRows = batchTombstoneBaselineRows;
            const snapshotRows = packetTombstones.map((entry) => {
              const identityField = getMeshRecordIdentityField(entry.storageKey);
              const id = identityField && entry.record && typeof entry.record === 'object'
                ? (entry.record as Record<string, unknown>)[identityField] : null;
              if (typeof id !== 'string') throw new Error('Invalid batch tombstone snapshot identity.');
              return { key: `peerTombstone:${entry.storageKey}:${id}`, value: entry };
            });
            batchLifecycleTombstoneRows = [...batchLifecycleTombstoneRows, ...snapshotRows];
            for (const event of incomingBatchLifecycleEvents) {
              if (event.kind !== 'restore') continue;
              for (const key of getRestoredMeshLifecycleTombstoneKeys(
                mergedBatchLifecycleEvents, batchLifecycleTombstoneRows,
                event.storageKey, event.recordId,
              )) batchLifecycleRestoreKeys.add(key);
            }
          } catch (error) {
            showToast(error instanceof Error
              ? `رویداد چرخهٔ عمر بستهٔ P2P نامعتبر بود؛ هیچ بخشی اعمال نشد: ${error.message}`
              : 'رویداد چرخهٔ عمر بستهٔ P2P نامعتبر بود؛ هیچ بخشی اعمال نشد.');
            return false;
          }
        }
        const effectiveBatchDeletes = new Map<string, unknown[]>();
        const localByKey: Record<string, unknown> = {
          [STORAGE_KEYS.journals]: journals,
          [STORAGE_KEYS.invoices]: invoices,
          [STORAGE_KEYS.cheques]: cheques,
          [STORAGE_KEYS.inventory]: inventory,
          [STORAGE_KEYS.purchaseOrders]: purchaseOrders,
          [STORAGE_KEYS.fifoLayers]: fifoLayers,
          [STORAGE_KEYS.parties]: parties,
          [STORAGE_KEYS.followupNotes]: loadStored(STORAGE_KEYS.followupNotes, []),
          [STORAGE_KEYS.pinnedInvoices]: pinnedInvoices,
          [STORAGE_KEYS.movements]: movements,
          [STORAGE_KEYS.bankTxs]: bankTxs,
          [STORAGE_KEYS.assets]: assets,
          [STORAGE_KEYS.accounts]: accounts,
          [STORAGE_KEYS.currencies]: currencies,
          [STORAGE_KEYS.company]: company,
          [STORAGE_KEYS.invoiceSettings]: invoiceSettings,
          [STORAGE_KEYS.lockedFiscalYears]: lockedFiscalYears,
          [STORAGE_KEYS.auditLogs]: auditLogs,
          [STORAGE_KEYS.notifications]: notifications,
          [STORAGE_KEYS.filterPresets]: savedFilterPresets,
          [STORAGE_KEYS.employees]: employees,
          [STORAGE_KEYS.costCenters]: costCenters,
          [STORAGE_KEYS.importDossiers]: importDossiers,
          [STORAGE_KEYS.subcontractJobs]: subcontractJobs,
          [STORAGE_KEYS.voucherTemplates]: voucherTemplates,
          [STORAGE_KEYS.pettyCash]: pettyCash,
          [STORAGE_KEYS.recurringVouchers]: recurringVouchers,
          [STORAGE_KEYS.bankLoans]: bankLoans,
          [STORAGE_KEYS.dyeLots]: dyeLots,
          [STORAGE_KEYS.warehouseSlips]: warehouseSlips,
          [STORAGE_KEYS.bomFormulas]: bomFormulas,
          [STORAGE_KEYS.installments]: installments,
          [STORAGE_KEYS.bankReconciliation]: localBankReconciliation,
        };
        const mergeByKey: Record<string, (incoming: unknown) => unknown> = {
          [STORAGE_KEYS.journals]: (incoming) => mergeRecordsByKey(journals, incoming as JournalEntry[], (row) => row.id),
          [STORAGE_KEYS.invoices]: (incoming) => mergeRecordsByKey(invoices, incoming as InvoiceRecord[], (row) => row.id),
          [STORAGE_KEYS.cheques]: (incoming) => mergeRecordsByKey(cheques, incoming as ChequeItem[], (row) => row.id),
          [STORAGE_KEYS.inventory]: (incoming) => mergeRecordsByKey(inventory, incoming as InventoryItem[], (row) => row.id),
          [STORAGE_KEYS.purchaseOrders]: (incoming) => mergeRecordsByKey(purchaseOrders, incoming as PurchaseOrderRecord[], (row) => row.id),
          [STORAGE_KEYS.fifoLayers]: (incoming) => mergeRecordsByKey(fifoLayers, incoming as FifoCostLayer[], (row) => row.id),
          [STORAGE_KEYS.parties]: (incoming) => mergeRecordsByKey(parties, incoming as PartyRecord[], (row) => row.id),
          [STORAGE_KEYS.followupNotes]: (incoming) => mergeRecordsByKey(loadStored<Array<{ id: string }>>(STORAGE_KEYS.followupNotes, []), incoming as Array<{ id: string }>, (row) => row.id),
          [STORAGE_KEYS.pinnedInvoices]: (incoming) => [...new Set([...pinnedInvoices, ...(incoming as string[])])],
          [STORAGE_KEYS.movements]: (incoming) => mergeRecordsByKey(movements, incoming as WarehouseMovement[], (row) => row.id),
          [STORAGE_KEYS.bankTxs]: (incoming) => mergeRecordsByKey(bankTxs, incoming as BankTransaction[], (row) => row.id),
          [STORAGE_KEYS.assets]: (incoming) => mergeRecordsByKey(assets, incoming as FixedAsset[], (row) => row.id),
          [STORAGE_KEYS.accounts]: (incoming) => mergeRecordsByKey(accounts, incoming as AccountNode[], (row) => row.code),
          [STORAGE_KEYS.currencies]: (incoming) => mergeRecordsByKey(currencies, incoming as CurrencyRate[], (row) => row.code),
          [STORAGE_KEYS.company]: (incoming) => incoming as CompanySettings,
          [STORAGE_KEYS.invoiceSettings]: (incoming) => incoming as InvoicePrintSettings,
          [STORAGE_KEYS.lockedFiscalYears]: (incoming) => [...new Set([...lockedFiscalYears, ...(incoming as string[])])],
          [STORAGE_KEYS.auditLogs]: (incoming) => mergeRecordsByKey(auditLogs, incoming as AuditLogEntry[], (row) => row.id),
          [STORAGE_KEYS.notifications]: (incoming) => mergeRecordsByKey(notifications, incoming as NotificationItem[], (row) => row.id),
          [STORAGE_KEYS.filterPresets]: (incoming) => mergeRecordsByKey(savedFilterPresets, incoming as SavedInvoiceFilterPreset[], (row) => row.id),
          [STORAGE_KEYS.employees]: (incoming) => mergeRecordsByKey(employees, incoming as EmployeeRecord[], (row) => row.id),
          [STORAGE_KEYS.costCenters]: (incoming) => mergeRecordsByKey(costCenters, incoming as CostCenterRecord[], (row) => row.id),
          [STORAGE_KEYS.importDossiers]: (incoming) => mergeRecordsByKey(importDossiers, incoming as ImportDossier[], (row) => row.id),
          [STORAGE_KEYS.subcontractJobs]: (incoming) => mergeRecordsByKey(subcontractJobs, incoming as SubcontractJob[], (row) => row.id),
          [STORAGE_KEYS.voucherTemplates]: (incoming) => mergeRecordsByKey(voucherTemplates, incoming as VoucherTemplateRecord[], (row) => row.id),
          [STORAGE_KEYS.pettyCash]: (incoming) => mergeRecordsByKey(pettyCash, incoming as PettyCashFund[], (row) => row.id),
          [STORAGE_KEYS.recurringVouchers]: (incoming) => mergeRecordsByKey(recurringVouchers, incoming as RecurringVoucherRule[], (row) => row.id),
          [STORAGE_KEYS.bankLoans]: (incoming) => mergeRecordsByKey(bankLoans, incoming as BankLoanRecord[], (row) => row.id),
          [STORAGE_KEYS.dyeLots]: (incoming) => mergeRecordsByKey(dyeLots, incoming as DyeLotRecord[], (row) => row.id),
          [STORAGE_KEYS.warehouseSlips]: (incoming) => mergeRecordsByKey(warehouseSlips, incoming as WarehouseSlipRecord[], (row) => row.id),
          [STORAGE_KEYS.bomFormulas]: (incoming) => mergeRecordsByKey(bomFormulas, incoming as BomFormulaRecord[], (row) => row.id),
          [STORAGE_KEYS.installments]: (incoming) => mergeRecordsByKey(installments, incoming as InstallmentPlanRecord[], (row) => row.id),
          [STORAGE_KEYS.bankReconciliation]: (incoming) => incoming,
        };
        const applyByKey: Record<string, (value: unknown) => void> = {
          [STORAGE_KEYS.journals]: (value) => setJournals(value as JournalEntry[]),
          [STORAGE_KEYS.invoices]: (value) => setInvoices(value as InvoiceRecord[]),
          [STORAGE_KEYS.cheques]: (value) => setCheques(value as ChequeItem[]),
          [STORAGE_KEYS.inventory]: (value) => setInventory(value as InventoryItem[]),
          [STORAGE_KEYS.purchaseOrders]: (value) => setPurchaseOrders(value as PurchaseOrderRecord[]),
          [STORAGE_KEYS.fifoLayers]: (value) => setFifoLayers(value as FifoCostLayer[]),
          [STORAGE_KEYS.parties]: (value) => setParties(value as PartyRecord[]),
          [STORAGE_KEYS.followupNotes]: (value) => { window.localStorage.setItem(STORAGE_KEYS.followupNotes, JSON.stringify(value)); window.dispatchEvent(new CustomEvent('hesab:followup-notes-updated', { detail: value })); },
          [STORAGE_KEYS.pinnedInvoices]: (value) => setPinnedInvoices(value as string[]),
          [STORAGE_KEYS.movements]: (value) => setMovements(value as WarehouseMovement[]),
          [STORAGE_KEYS.bankTxs]: (value) => setBankTxs(value as BankTransaction[]),
          [STORAGE_KEYS.assets]: (value) => setAssets(value as FixedAsset[]),
          [STORAGE_KEYS.accounts]: (value) => setAccounts(value as AccountNode[]),
          [STORAGE_KEYS.currencies]: (value) => setCurrencies(value as CurrencyRate[]),
          [STORAGE_KEYS.company]: (value) => setCompany(value as CompanySettings),
          [STORAGE_KEYS.invoiceSettings]: (value) => setInvoiceSettings(value as InvoicePrintSettings),
          [STORAGE_KEYS.lockedFiscalYears]: (value) => setLockedFiscalYears(value as string[]),
          [STORAGE_KEYS.auditLogs]: (value) => setAuditLogs(value as AuditLogEntry[]),
          [STORAGE_KEYS.notifications]: (value) => setNotifications(value as NotificationItem[]),
          [STORAGE_KEYS.filterPresets]: (value) => setSavedFilterPresets(value as SavedInvoiceFilterPreset[]),
          [STORAGE_KEYS.employees]: (value) => setEmployees(value as EmployeeRecord[]),
          [STORAGE_KEYS.costCenters]: (value) => setCostCenters(value as CostCenterRecord[]),
          [STORAGE_KEYS.importDossiers]: (value) => setImportDossiers(value as ImportDossier[]),
          [STORAGE_KEYS.subcontractJobs]: (value) => setSubcontractJobs(value as SubcontractJob[]),
          [STORAGE_KEYS.voucherTemplates]: (value) => setVoucherTemplates(value as VoucherTemplateRecord[]),
          [STORAGE_KEYS.pettyCash]: (value) => setPettyCash(value as PettyCashFund[]),
          [STORAGE_KEYS.recurringVouchers]: (value) => setRecurringVouchers(value as RecurringVoucherRule[]),
          [STORAGE_KEYS.bankLoans]: (value) => setBankLoans(value as BankLoanRecord[]),
          [STORAGE_KEYS.dyeLots]: (value) => setDyeLots(value as DyeLotRecord[]),
          [STORAGE_KEYS.warehouseSlips]: (value) => setWarehouseSlips(value as WarehouseSlipRecord[]),
          [STORAGE_KEYS.bomFormulas]: (value) => setBomFormulas(value as BomFormulaRecord[]),
          [STORAGE_KEYS.installments]: (value) => setInstallments(value as InstallmentPlanRecord[]),
          [STORAGE_KEYS.bankReconciliation]: () => undefined,
        };
        const seenKeys = new Set<string>();
        const nextValues: Record<string, unknown> = {};
        let hasConflict = false;
        for (const change of changes) {
          if (!change || typeof change.storageKey !== 'string' ||
              seenKeys.has(change.storageKey) || !mergeByKey[change.storageKey] ||
              !isSupportedMeshDeltaPayload(change.storageKey, change.payload)) return false;
          seenKeys.add(change.storageKey);
          const changeLifecycleEvents = incomingBatchLifecycleEvents.filter((event) => event.storageKey === change.storageKey);
          const changeRestoreKeys = new Set([...batchLifecycleRestoreKeys].filter((key) =>
            key.startsWith(`peerTombstone:${change.storageKey}:`),
          ));
          const incomingPayload = changeLifecycleEvents.length
            ? filterMeshRecordsByTombstoneEntries(
                change.storageKey, change.payload, batchLifecycleTombstoneRows, changeRestoreKeys,
              )
            : await filterP2PTombstonedRecords(change.storageKey, change.payload);
          let effectiveDeletedRecords = [...(change.deletedRecords ?? [])];
          const identityField = getMeshRecordIdentityField(change.storageKey);
          if (changeLifecycleEvents.length && identityField) {
            effectiveDeletedRecords = effectiveDeletedRecords.filter((record) => {
              if (!record || typeof record !== 'object' || Array.isArray(record)) return true;
              const recordId = (record as Record<string, unknown>)[identityField];
              if (typeof recordId !== 'string' || !mergedBatchLifecycleEvents.some((event) =>
                event.storageKey === change.storageKey && event.recordId === recordId)) return true;
              const state = resolveMeshRecordLifecycleEvents(
                mergedBatchLifecycleEvents, change.storageKey, recordId,
              ).state;
              if (state === 'conflict') throw new Error('Conflicting batch lifecycle operations cannot be ACKed.');
              return state !== 'present';
            });
          }
          effectiveBatchDeletes.set(change.storageKey, effectiveDeletedRecords);
          if (hasConflictingMeshRecordOverlap(change.storageKey, localByKey[change.storageKey], incomingPayload, effectiveDeletedRecords)) {
            hasConflict = true;
          } else {
            let merged = mergeByKey[change.storageKey](incomingPayload);
            if (changeLifecycleEvents.length) {
              merged = applyMeshRecordLifecycleEvents(change.storageKey, merged, mergedBatchLifecycleEvents);
            }
            nextValues[change.storageKey] = applyMeshRecordTombstones(change.storageKey, merged, effectiveDeletedRecords);
          }
        }
        if (hasConflict && incomingBatchLifecycleEvents.length) {
          // A conflict packet cannot be ACKed until its lifecycle history and
          // canonical records can be committed as one atomic unit.
          return false;
        }
        if (hasConflict) {
          try {
            // Preserve every member of the transaction as one review unit; do
            // not partially apply its otherwise non-conflicting members.
            await saveDurablePeerConflict({
              id: `p2p-${pkt.fromDeviceId || 'unknown'}-batch-${pkt.sentAt}`,
              storageKey: '__batch__',
              fromDeviceId: pkt.fromDeviceId || 'unknown',
              fromName: pkt.fromName || 'دستگاه همتا',
              sentAt: pkt.sentAt,
              localPayload: Object.fromEntries(changes.map((change) => [change.storageKey, localByKey[change.storageKey]])),
              remotePayload: { changes },
            });
          } catch (error) {
            showToast(error instanceof Error
              ? `تعارض بستهٔ چندبخشی شناسایی شد اما ذخیرهٔ امن آن ناموفق بود؛ هیچ بخشی اعمال نشد: ${error.message}`
              : 'تعارض بستهٔ چندبخشی شناسایی شد اما ذخیرهٔ امن آن ناموفق بود؛ هیچ بخشی اعمال نشد.');
            return false;
          }
          showToast('بستهٔ چندبخشی P2P دارای تعارض است؛ تمام بخش‌ها برای بررسی نگه داشته شدند و هیچ بخشی اعمال نشد.');
          return true;
        }
        try {
          const durableValues = Object.fromEntries(
            Object.entries(nextValues).filter(([key]) => key !== STORAGE_KEYS.bankReconciliation),
          );
          const reconciliationMeta = Object.prototype.hasOwnProperty.call(nextValues, STORAGE_KEYS.bankReconciliation)
            ? prepareBankReconciliationBackupRestore(nextValues[STORAGE_KEYS.bankReconciliation])
            : [];
          const receivedBatchTombstones: Array<{ storageKey: string; records: unknown[]; lifecycleEventId?: string }> = [];
          for (const change of changes) {
            const identityField = getMeshRecordIdentityField(change.storageKey);
            const remainingDeleted = [...(effectiveBatchDeletes.get(change.storageKey) ?? [])];
            if (identityField) {
              for (const event of incomingBatchLifecycleEvents.filter((item) =>
                item.storageKey === change.storageKey && item.kind === 'delete')) {
                const index = remainingDeleted.findIndex((record) =>
                  Boolean(record) && typeof record === 'object' &&
                  (record as Record<string, unknown>)[identityField] === event.recordId);
                if (index >= 0) {
                  receivedBatchTombstones.push({
                    storageKey: change.storageKey, records: [remainingDeleted[index]],
                    lifecycleEventId: event.id,
                  });
                  remainingDeleted.splice(index, 1);
                }
              }
            }
            if (remainingDeleted.length) receivedBatchTombstones.push({
              storageKey: change.storageKey, records: remainingDeleted,
            });
          }
          const batchLifecycleMetaDeletes = [...batchLifecycleRestoreKeys].map((key) => ({
            key, deleteExact: true,
          }));
          await commitAuditedStorageBatch(
            durableValues,
            'دریافت تغییرات اتمیک از همتا',
            'همگام‌سازی P2P',
            `بستهٔ چندبخشی از «${pkt.fromName}» · ${changes.length} بخش · ${(receivedOperation?.id ?? pkt.sentAt)}`,
            undefined,
            [...reconciliationMeta, ...batchLifecycleMetaDeletes],
            {
              queueP2P: false,
              receivedOperation,
              receivedTombstones: receivedBatchTombstones,
              receivedLifecycleEvents: incomingBatchLifecycleEvents,
              receivedLifecycleEventsV2: incomingBatchLifecycleEventsV2,
              validateMetaEntries: incomingBatchLifecycleEvents.length || incomingBatchLifecycleEventsV2.length ? (existing) => {
                if (incomingBatchLifecycleEvents.length) {
                  assertMeshLifecycleMetadataBaseline(existing, batchLifecycleBaselineRows, batchTombstoneBaselineRows);
                }
                if (incomingBatchLifecycleEventsV2.length) {
                  assertMeshLifecycleV2MetadataBaseline(existing, batchLifecycleV2BaselineRows);
                }
              } : undefined,
            },
          );
          for (const change of changes) applyByKey[change.storageKey](nextValues[change.storageKey]);
        } catch (error) {
          showToast(error instanceof Error
            ? `بستهٔ چندبخشی P2P ذخیره نشد؛ هیچ بخشی اعمال نشد: ${error.message}`
            : 'بستهٔ چندبخشی P2P ذخیره نشد؛ هیچ بخشی اعمال نشد.');
          return false;
        }
        showToast(`بستهٔ چندبخشی P2P از «${pkt.fromName}» به‌صورت اتمیک ادغام شد.`);
      } else if (pkt.type === 'STATE_DELTA') {
        if (!pkt.storageKey || pkt.payload === undefined || !isSupportedMeshDeltaPayload(pkt.storageKey, pkt.payload) ||
            (pkt.deletedRecords !== undefined &&
              (!Array.isArray(pkt.deletedRecords) || !isSupportedMeshDeltaPayload(pkt.storageKey, pkt.deletedRecords))) ||
            (pkt.lifecycleEvents !== undefined && !Array.isArray(pkt.lifecycleEvents)) ||
            (pkt.lifecycleEventsV2 !== undefined && !Array.isArray(pkt.lifecycleEventsV2)) ||
            (pkt.tombstones !== undefined && (!Array.isArray(pkt.tombstones) ||
              pkt.tombstones.some((entry) => !entry || entry.storageKey !== pkt.storageKey ||
                !isSupportedMeshDeltaPayload(entry.storageKey, [entry.record]))))) {
          showToast('پیام P2P نامعتبر یا پشتیبانی‌نشده بود؛ تأیید دریافت صادر نشد تا فرستنده آن را از صف حذف نکند.');
          return false;
        }
        const incomingLifecycleEvents = (pkt.lifecycleEvents ?? []) as MeshRecordLifecycleEvent[];
        const incomingLifecycleEventsV2 = (pkt.lifecycleEventsV2 ?? []) as MeshRecordLifecycleEventV2[];
        let lifecycleV2BaselineRows: Array<{ key: string; value: unknown }> = [];
        if (incomingLifecycleEventsV2.length) {
          try {
            if (incomingLifecycleEventsV2.some((event) => event.storageKey !== pkt.storageKey)) return false;
            assertMeshLifecycleV2MatchesV1(incomingLifecycleEvents, incomingLifecycleEventsV2);
            lifecycleV2BaselineRows = await listLocalMetaEntries('meshLifecycleV2:event:');
            mergeMeshRecordLifecycleEventsV2(
              lifecycleV2BaselineRows.map((entry) => entry.value as MeshRecordLifecycleEventV2),
              incomingLifecycleEventsV2,
            );
          } catch (error) {
            showToast(error instanceof Error
              ? `تاریخچهٔ lifecycle نسخهٔ ۲ نامعتبر بود؛ بسته رد شد: ${error.message}`
              : 'تاریخچهٔ lifecycle نسخهٔ ۲ نامعتبر بود؛ بسته رد شد.');
            return false;
          }
        }
        let mergedLifecycleEvents: MeshRecordLifecycleEvent[] = [];
        let lifecycleBaselineRows: Array<{ key: string; value: unknown }> = [];
        let tombstoneBaselineRows: Array<{ key: string; value: unknown }> = [];
        let lifecycleTombstoneRows: Array<{ key: string; value: unknown }> = [];
        const lifecycleRestoreKeys = new Set<string>();
        if (incomingLifecycleEvents.length) {
          try {
            validateMeshRecordLifecycleEvents(incomingLifecycleEvents);
            if (!getMeshRecordIdentityField(pkt.storageKey) ||
                incomingLifecycleEvents.some((event) => event.storageKey !== pkt.storageKey)) return false;
            const localLifecycleRows = await listLocalMetaEntries<MeshRecordLifecycleEvent>('meshLifecycle:');
            lifecycleBaselineRows = localLifecycleRows;
            mergedLifecycleEvents = mergeMeshRecordLifecycleEvents(
              localLifecycleRows.map((entry) => entry.value), incomingLifecycleEvents,
            );
            for (const event of mergedLifecycleEvents.filter((item) => item.storageKey === pkt.storageKey)) {
              if (resolveMeshRecordLifecycleEvents(
                mergedLifecycleEvents, pkt.storageKey, event.recordId,
              ).state === 'conflict') return false;
            }
            tombstoneBaselineRows = await listLocalMetaEntries('peerTombstone:');
            lifecycleTombstoneRows = tombstoneBaselineRows;
            const packetTombstones = pkt.tombstones ?? [];
            if (!Array.isArray(packetTombstones) || packetTombstones.some((entry) =>
              !entry || typeof entry.storageKey !== 'string' ||
              !isSupportedMeshDeltaPayload(entry.storageKey, [entry.record]))) return false;
            const snapshotRows = packetTombstones.map((entry) => {
              const identityField = getMeshRecordIdentityField(entry.storageKey);
              const id = identityField && entry.record && typeof entry.record === 'object'
                ? (entry.record as Record<string, unknown>)[identityField] : null;
              if (typeof id !== 'string') throw new Error('Invalid tombstone snapshot identity.');
              return { key: `peerTombstone:${entry.storageKey}:${id}`, value: entry };
            });
            lifecycleTombstoneRows = [...lifecycleTombstoneRows, ...snapshotRows];
            for (const event of incomingLifecycleEvents) {
              if (event.kind !== 'restore') continue;
              for (const key of getRestoredMeshLifecycleTombstoneKeys(
                mergedLifecycleEvents, lifecycleTombstoneRows, pkt.storageKey, event.recordId,
              )) lifecycleRestoreKeys.add(key);
            }
          } catch (error) {
            showToast(error instanceof Error
              ? `رویداد چرخهٔ عمر نامعتبر بود؛ هیچ تغییری اعمال نشد: ${error.message}`
              : 'رویداد چرخهٔ عمر نامعتبر بود؛ هیچ تغییری اعمال نشد.');
            return false;
          }
        }
        const incomingPayload = incomingLifecycleEvents.length
          ? filterMeshRecordsByTombstoneEntries(
              pkt.storageKey, pkt.payload, lifecycleTombstoneRows, lifecycleRestoreKeys,
            )
          : await filterP2PTombstonedRecords(pkt.storageKey, pkt.payload);
        const localBankReconciliation = await exportBankReconciliationBackup();
        const localPayloadByKey: Record<string, unknown> = {
          [STORAGE_KEYS.bankReconciliation]: localBankReconciliation,
          [STORAGE_KEYS.journals]: journals,
          [STORAGE_KEYS.invoices]: invoices,
          [STORAGE_KEYS.cheques]: cheques,
          [STORAGE_KEYS.inventory]: inventory,
          [STORAGE_KEYS.purchaseOrders]: purchaseOrders,
          [STORAGE_KEYS.fifoLayers]: fifoLayers,
          [STORAGE_KEYS.parties]: parties,
          [STORAGE_KEYS.followupNotes]: loadStored(STORAGE_KEYS.followupNotes, []),
          [STORAGE_KEYS.pinnedInvoices]: pinnedInvoices,
          [STORAGE_KEYS.movements]: movements,
          [STORAGE_KEYS.bankTxs]: bankTxs,
          [STORAGE_KEYS.assets]: assets,
          [STORAGE_KEYS.accounts]: accounts,
          [STORAGE_KEYS.currencies]: currencies,
          [STORAGE_KEYS.company]: company,
          [STORAGE_KEYS.invoiceSettings]: invoiceSettings,
          [STORAGE_KEYS.lockedFiscalYears]: lockedFiscalYears,
          [STORAGE_KEYS.auditLogs]: auditLogs,
          [STORAGE_KEYS.notifications]: notifications,
          [STORAGE_KEYS.filterPresets]: savedFilterPresets,
          [STORAGE_KEYS.employees]: employees,
          [STORAGE_KEYS.costCenters]: costCenters,
          [STORAGE_KEYS.importDossiers]: importDossiers,
          [STORAGE_KEYS.subcontractJobs]: subcontractJobs,
          [STORAGE_KEYS.voucherTemplates]: voucherTemplates,
          [STORAGE_KEYS.pettyCash]: pettyCash,
          [STORAGE_KEYS.recurringVouchers]: recurringVouchers,
          [STORAGE_KEYS.bankLoans]: bankLoans,
          [STORAGE_KEYS.dyeLots]: dyeLots,
          [STORAGE_KEYS.warehouseSlips]: warehouseSlips,
          [STORAGE_KEYS.bomFormulas]: bomFormulas,
          [STORAGE_KEYS.installments]: installments,
        };
        if (hasConflictingMeshRecordOverlap(pkt.storageKey, localPayloadByKey[pkt.storageKey], incomingPayload, pkt.deletedRecords ?? [])) {
          if (incomingLifecycleEvents.length) {
            // A lifecycle-bearing delta must not be ACKed after saving only a
            // conflict snapshot: that would retire the sender's sole durable
            // copy while dropping the causal events and inbox marker.
            showToast('تعارض همراه با رویداد چرخهٔ عمر شناسایی شد؛ تا ثبت اتمیک تاریخچه و داده، تأیید دریافت صادر نمی‌شود.');
            return false;
          }
          try {
            await saveDurablePeerConflict({
              id: `p2p-${pkt.fromDeviceId || 'unknown'}-${pkt.storageKey}-${pkt.sentAt}`,
              storageKey: pkt.storageKey,
              fromDeviceId: pkt.fromDeviceId || 'unknown',
              fromName: pkt.fromName || 'دستگاه همتا',
              sentAt: pkt.sentAt,
              localPayload: localPayloadByKey[pkt.storageKey],
              remotePayload: pkt.deletedRecords?.length
                ? { payload: incomingPayload, deletedRecords: pkt.deletedRecords }
                : incomingPayload,
            });
          } catch (error) {
            showToast(error instanceof Error
              ? `تعارض شناسایی شد اما ذخیرهٔ امن آن ناموفق بود؛ تغییر اعمال نشد: ${error.message}`
              : 'تعارض شناسایی شد اما ذخیرهٔ امن آن ناموفق بود؛ تغییر اعمال نشد.');
            return false;
          }
          showToast(`تغییر همزمان روی «${pkt.storageKey}» ذخیره و برای بررسی نگه داشته شد؛ هیچ نسخه‌ای جایگزین نشد.`);
          return true;
        }

        const policy = userPrefs.p2pConflictPolicy ?? 'lww';
        if (policy === 'manual') {
          setOfflineQueue((prev) => [
            {
              id: `oq-conf-${Date.now()}`,
              module: pkt.storageKey === STORAGE_KEYS.invoices ? 'invoices' : 'journals',
              title: `تغییر همزمان از ${pkt.fromName}`,
              timestamp: getTodayShamsi(),
              status: 'conflict',
              retryCount: 0,
              payloadSummary: `تغییر دلتای P2P روی کلید ${pkt.storageKey}`,
              localVersion: 'نسخه محلی فعلی',
              serverVersion: `داده ارسالی ${pkt.fromName}`,
            },
            ...prev,
          ]);
          showToast(`تداخل همگام‌سازی P2P از «${pkt.fromName}» نیازمند بررسی دستی است؛ تا ثبت پایدار تعارض، تأیید دریافت صادر نمی‌شود.`);
          return false;
        }

        let nextValue: unknown;
        let applyState: (() => void) | null = null;
        if (pkt.storageKey === STORAGE_KEYS.journals) {
          nextValue = mergeRecordsByKey(journals, incomingPayload as JournalEntry[], (r) => r.id);
          applyState = () => setJournals(nextValue as JournalEntry[]);
        } else if (pkt.storageKey === STORAGE_KEYS.invoices) {
          nextValue = mergeRecordsByKey(invoices, incomingPayload as InvoiceRecord[], (r) => r.id);
          applyState = () => setInvoices(nextValue as InvoiceRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.cheques) {
          nextValue = mergeRecordsByKey(cheques, incomingPayload as ChequeItem[], (r) => r.id);
          applyState = () => setCheques(nextValue as ChequeItem[]);
        } else if (pkt.storageKey === STORAGE_KEYS.inventory) {
          nextValue = mergeRecordsByKey(inventory, incomingPayload as InventoryItem[], (r) => r.id);
          applyState = () => setInventory(nextValue as InventoryItem[]);
        } else if (pkt.storageKey === STORAGE_KEYS.fifoLayers) {
          nextValue = mergeRecordsByKey(fifoLayers, incomingPayload as FifoCostLayer[], (r) => r.id);
          applyState = () => setFifoLayers(nextValue as FifoCostLayer[]);
        } else if (pkt.storageKey === STORAGE_KEYS.parties) {
          nextValue = mergeRecordsByKey(parties, incomingPayload as PartyRecord[], (r) => r.id);
          applyState = () => setParties(nextValue as PartyRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.pinnedInvoices) {
          nextValue = [...new Set([...pinnedInvoices, ...(incomingPayload as string[])])];
          applyState = () => setPinnedInvoices(nextValue as string[]);
        } else if (pkt.storageKey === STORAGE_KEYS.followupNotes) {
          nextValue = mergeRecordsByKey(loadStored<Array<{ id: string }>>(STORAGE_KEYS.followupNotes, []), incomingPayload as Array<{ id: string }>, (r) => r.id);
          applyState = () => { window.localStorage.setItem(STORAGE_KEYS.followupNotes, JSON.stringify(nextValue)); window.dispatchEvent(new CustomEvent('hesab:followup-notes-updated', { detail: nextValue })); };
        } else if (pkt.storageKey === STORAGE_KEYS.purchaseOrders) {
          nextValue = mergeRecordsByKey(purchaseOrders, incomingPayload as PurchaseOrderRecord[], (r) => r.id);
          applyState = () => setPurchaseOrders(nextValue as PurchaseOrderRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.movements) {
          nextValue = mergeRecordsByKey(movements, incomingPayload as WarehouseMovement[], (r) => r.id);
          applyState = () => setMovements(nextValue as WarehouseMovement[]);
        } else if (pkt.storageKey === STORAGE_KEYS.bankTxs) {
          nextValue = mergeRecordsByKey(bankTxs, incomingPayload as BankTransaction[], (r) => r.id);
          applyState = () => setBankTxs(nextValue as BankTransaction[]);
        } else if (pkt.storageKey === STORAGE_KEYS.assets) {
          nextValue = mergeRecordsByKey(assets, incomingPayload as FixedAsset[], (r) => r.id);
          applyState = () => setAssets(nextValue as FixedAsset[]);
        } else if (pkt.storageKey === STORAGE_KEYS.accounts) {
          nextValue = mergeRecordsByKey(accounts, incomingPayload as AccountNode[], (r) => r.code);
          applyState = () => setAccounts(nextValue as AccountNode[]);
        } else if (pkt.storageKey === STORAGE_KEYS.currencies) {
          nextValue = mergeRecordsByKey(currencies, incomingPayload as CurrencyRate[], (r) => r.code);
          applyState = () => setCurrencies(nextValue as CurrencyRate[]);
        } else if (pkt.storageKey === STORAGE_KEYS.company) {
          nextValue = incomingPayload as CompanySettings;
          applyState = () => setCompany(nextValue as CompanySettings);
        } else if (pkt.storageKey === STORAGE_KEYS.invoiceSettings) {
          nextValue = incomingPayload as InvoicePrintSettings;
          applyState = () => setInvoiceSettings(nextValue as InvoicePrintSettings);
        } else if (pkt.storageKey === STORAGE_KEYS.lockedFiscalYears) {
          nextValue = [...new Set([...lockedFiscalYears, ...(incomingPayload as string[])])];
          applyState = () => setLockedFiscalYears(nextValue as string[]);
        } else if (pkt.storageKey === STORAGE_KEYS.auditLogs) {
          nextValue = mergeRecordsByKey(auditLogs, incomingPayload as AuditLogEntry[], (r) => r.id);
          applyState = () => setAuditLogs(nextValue as AuditLogEntry[]);
        } else if (pkt.storageKey === STORAGE_KEYS.notifications) {
          nextValue = mergeRecordsByKey(notifications, incomingPayload as NotificationItem[], (r) => r.id);
          applyState = () => setNotifications(nextValue as NotificationItem[]);
        } else if (pkt.storageKey === STORAGE_KEYS.filterPresets) {
          nextValue = mergeRecordsByKey(savedFilterPresets, incomingPayload as SavedInvoiceFilterPreset[], (r) => r.id);
          applyState = () => setSavedFilterPresets(nextValue as SavedInvoiceFilterPreset[]);
        } else if (pkt.storageKey === STORAGE_KEYS.employees) {
          nextValue = mergeRecordsByKey(employees, incomingPayload as EmployeeRecord[], (r) => r.id);
          applyState = () => setEmployees(nextValue as EmployeeRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.costCenters) {
          nextValue = mergeRecordsByKey(costCenters, incomingPayload as CostCenterRecord[], (r) => r.id);
          applyState = () => setCostCenters(nextValue as CostCenterRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.importDossiers) {
          nextValue = mergeRecordsByKey(importDossiers, incomingPayload as ImportDossier[], (r) => r.id);
          applyState = () => setImportDossiers(nextValue as ImportDossier[]);
        } else if (pkt.storageKey === STORAGE_KEYS.subcontractJobs) {
          nextValue = mergeRecordsByKey(subcontractJobs, incomingPayload as SubcontractJob[], (r) => r.id);
          applyState = () => setSubcontractJobs(nextValue as SubcontractJob[]);
        } else if (pkt.storageKey === STORAGE_KEYS.voucherTemplates) {
          nextValue = mergeRecordsByKey(voucherTemplates, incomingPayload as VoucherTemplateRecord[], (r) => r.id);
          applyState = () => setVoucherTemplates(nextValue as VoucherTemplateRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.pettyCash) {
          nextValue = mergeRecordsByKey(pettyCash, incomingPayload as PettyCashFund[], (r) => r.id);
          applyState = () => setPettyCash(nextValue as PettyCashFund[]);
        } else if (pkt.storageKey === STORAGE_KEYS.recurringVouchers) {
          nextValue = mergeRecordsByKey(recurringVouchers, incomingPayload as RecurringVoucherRule[], (r) => r.id);
          applyState = () => setRecurringVouchers(nextValue as RecurringVoucherRule[]);
        } else if (pkt.storageKey === STORAGE_KEYS.bankLoans) {
          nextValue = mergeRecordsByKey(bankLoans, incomingPayload as BankLoanRecord[], (r) => r.id);
          applyState = () => setBankLoans(nextValue as BankLoanRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.dyeLots) {
          nextValue = mergeRecordsByKey(dyeLots, incomingPayload as DyeLotRecord[], (r) => r.id);
          applyState = () => setDyeLots(nextValue as DyeLotRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.warehouseSlips) {
          nextValue = mergeRecordsByKey(warehouseSlips, incomingPayload as WarehouseSlipRecord[], (r) => r.id);
          applyState = () => setWarehouseSlips(nextValue as WarehouseSlipRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.bomFormulas) {
          nextValue = mergeRecordsByKey(bomFormulas, incomingPayload as BomFormulaRecord[], (r) => r.id);
          applyState = () => setBomFormulas(nextValue as BomFormulaRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.installments) {
          nextValue = mergeRecordsByKey(installments, incomingPayload as InstallmentPlanRecord[], (r) => r.id);
          applyState = () => setInstallments(nextValue as InstallmentPlanRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.bankReconciliation) {
          nextValue = incomingPayload;
          applyState = () => undefined;
        }

        if (applyState && nextValue !== undefined) {
          try {
            let effectiveDeletedRecords = [...(pkt.deletedRecords ?? [])];
            const lifecycleIdentityField = getMeshRecordIdentityField(pkt.storageKey);
            if (incomingLifecycleEvents.length && lifecycleIdentityField) {
              effectiveDeletedRecords = effectiveDeletedRecords.filter((record) => {
                if (!record || typeof record !== 'object' || Array.isArray(record)) return true;
                const recordId = (record as Record<string, unknown>)[lifecycleIdentityField];
                if (typeof recordId !== 'string' || !mergedLifecycleEvents.some((event) =>
                  event.storageKey === pkt.storageKey && event.recordId === recordId)) return true;
                const lifecycleState = resolveMeshRecordLifecycleEvents(
                  mergedLifecycleEvents, pkt.storageKey!, recordId,
                ).state;
                if (lifecycleState === 'conflict') throw new Error('Conflicting lifecycle operations cannot be ACKed.');
                return lifecycleState !== 'present';
              });
            }
            if (incomingLifecycleEvents.length) {
              nextValue = applyMeshRecordLifecycleEvents(pkt.storageKey, nextValue, mergedLifecycleEvents);
            }
            nextValue = applyMeshRecordTombstones(pkt.storageKey, nextValue, effectiveDeletedRecords);
            const values = pkt.storageKey === STORAGE_KEYS.bankReconciliation ? {} : { [pkt.storageKey]: nextValue };
            const meta = pkt.storageKey === STORAGE_KEYS.bankReconciliation
              ? prepareBankReconciliationBackupRestore(nextValue)
              : [];
            const tombstoneGroups: Array<{ storageKey: string; records: unknown[]; lifecycleEventId?: string }> = [];
            const identityField = getMeshRecordIdentityField(pkt.storageKey);
            const remainingDeleted = [...effectiveDeletedRecords];
            if (identityField) {
              for (const event of incomingLifecycleEvents.filter((item) => item.kind === 'delete')) {
                const index = remainingDeleted.findIndex((record) =>
                  Boolean(record) && typeof record === 'object' &&
                  (record as Record<string, unknown>)[identityField] === event.recordId);
                if (index >= 0) {
                  tombstoneGroups.push({
                    storageKey: pkt.storageKey, records: [remainingDeleted[index]],
                    lifecycleEventId: event.id,
                  });
                  remainingDeleted.splice(index, 1);
                }
              }
            }
            if (remainingDeleted.length) tombstoneGroups.push({ storageKey: pkt.storageKey, records: remainingDeleted });
            if (Array.isArray(pkt.tombstones)) {
              for (const entry of pkt.tombstones) {
                if (entry.storageKey !== pkt.storageKey) continue;
                const snapshotIdentity = identityField && entry.record && typeof entry.record === 'object'
                  ? (entry.record as Record<string, unknown>)[identityField] : null;
                const snapshotKey = typeof snapshotIdentity === 'string'
                  ? `peerTombstone:${pkt.storageKey}:${snapshotIdentity}` : null;
                if (!snapshotKey || !lifecycleRestoreKeys.has(snapshotKey)) {
                  tombstoneGroups.push({ storageKey: entry.storageKey, records: [entry.record] });
                }
              }
            }
            const lifecycleMetaDeletes = [...lifecycleRestoreKeys].map((key) => ({ key, deleteExact: true }));
            await commitAuditedStorageBatch(
              values,
              'دریافت تغییر از همتا',
              'همگام‌سازی P2P',
              `دلتای ${pkt.storageKey} از «${pkt.fromName}» · ${(receivedOperation?.id ?? pkt.sentAt)}`,
              undefined,
              [...meta, ...lifecycleMetaDeletes],
              {
                queueP2P: false,
                receivedOperation,
                receivedTombstones: tombstoneGroups,
                receivedLifecycleEvents: incomingLifecycleEvents,
                receivedLifecycleEventsV2: incomingLifecycleEventsV2,
                validateMetaEntries: incomingLifecycleEvents.length || incomingLifecycleEventsV2.length ? (existing) => {
                  if (incomingLifecycleEvents.length) {
                    assertMeshLifecycleMetadataBaseline(existing, lifecycleBaselineRows, tombstoneBaselineRows);
                  }
                  if (incomingLifecycleEventsV2.length) {
                    assertMeshLifecycleV2MetadataBaseline(existing, lifecycleV2BaselineRows);
                  }
                } : undefined,
              },
            );
            applyState();
          } catch (error) {
            showToast(error instanceof Error
              ? `دلتای همتا ذخیره نشد و اعمال نشد: ${error.message}`
              : 'دلتای همتا ذخیره نشد و اعمال نشد.');
            return false;
          }
        }
        showToast(`دلتای جدید P2P از «${pkt.fromName}» پس از ذخیرهٔ پایدار ادغام شد.`);
      } else {
        return false;
      }
      return true;
    },
    [
      showToast, userPrefs.deviceName, userPrefs.displayName, userPrefs.p2pConflictPolicy,
      journals, invoices, cheques, inventory, fifoLayers, parties, pinnedInvoices, movements, bankTxs,
      assets, accounts, currencies, company, invoiceSettings, lockedFiscalYears, purchaseOrders, auditLogs, notifications, savedFilterPresets,
      employees, costCenters, importDossiers, subcontractJobs, voucherTemplates, pettyCash,
      recurringVouchers, bankLoans, dyeLots, warehouseSlips, bomFormulas, installments,
    ]
  );

  // P2P Mesh BroadcastChannel multi-tab delta sync + conflict tracking
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(MESH_CHANNEL_NAME);
    ch.onmessage = (ev: MessageEvent<MeshDeltaPacket>) => {
      applyIncomingMeshPacket(ev.data);
    };
    return () => ch.close();
  }, [applyIncomingMeshPacket]);

  useEffect(() => {
    return subscribeToPeerPackets((packet) => {
      void applyIncomingMeshPacket(packet);
    });
  }, [applyIncomingMeshPacket]);

  useEffect(() => {
    return subscribeToPeerOperations((operationId, packet, fromDeviceId) =>
      new Promise<boolean>((resolve) => {
        const apply = async () => {
          try {
            if (await hasReceivedPeerOperation(operationId)) {
              resolve(true);
              return;
            }
            const applied = await applyIncomingMeshPacket(packet, { id: operationId, originDeviceId: fromDeviceId });
            if (!applied) {
              resolve(false);
              return;
            }
            await recordReceivedPeerOperation(operationId, fromDeviceId);
            resolve(true);
          } catch {
            resolve(false);
          }
        };
        // Serialize inbound operations so concurrent arrivals cannot merge from
        // the same stale React snapshot and overwrite one another.
        peerOperationApplyQueueRef.current = peerOperationApplyQueueRef.current.then(apply, apply);
      })
    );
  }, [applyIncomingMeshPacket]);

  useEffect(() => {
    return subscribeToPeerOperationAcks((operationId, fromDeviceId) => {
      void acknowledgePeerOperation(operationId, fromDeviceId);
    });
  }, []);

  useEffect(() => {
    let active = true;
    const refreshSummary = async () => {
      try {
        const summary = await getPeerOperationQueueSummary();
        if (active) setPendingPeerDeliveries(summary.pendingDeliveries);
      } catch (error) {
        console.error('Failed to read durable peer delivery count', error);
      }
    };
    void refreshSummary();
    const timer = window.setInterval(() => void refreshSummary(), 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    let active = true;
    const flush = () => {
      if (active) void flushDurableMeshOutbox().catch(() => undefined);
    };
    flush();
    const timer = window.setInterval(flush, 4000);
    window.addEventListener('online', flush);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('online', flush);
    };
  }, []);

  useEffect(() => {
    if (userPrefs.autoBackupOnClose === false) return;
    const onUnload = () => {
      saveStored(STORAGE_KEYS.snapshots, snapshots);
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [userPrefs.autoBackupOnClose, snapshots]);

  const handleGetBackupSnapshot = useCallback(async (): Promise<FullBackupSnapshot> => ({
    ...createFullBackupSnapshot(),
    bankReconciliation: await exportBankReconciliationBackup(),
  }), []);

  const handleBankReconciliationSaved = useCallback(async (
    report: BankReconciliationReport,
    sourceFileName: string,
  ) => {
    const prepared = await prepareBankReconciliationSessionSave(report, sourceFileName);
    await commitAuditedStorageBatch(
      {},
      'ثبت / به‌روزرسانی تطبیق بانکی',
      'تطبیق بانکی',
      `گزارش ${report.sessionId} · ${report.rows.length} ردیف`,
      undefined,
      prepared.metaEntries,
      {
        queueP2P: role !== 'supervisor',
        fromName: userPrefs.deviceName || userPrefs.displayName || 'مدیر',
        extraP2PChanges: [{ storageKey: STORAGE_KEYS.bankReconciliation, payload: prepared.backupPayload }],
        validateMetaEntries: prepared.validateExisting,
      },
    );
    // Optional snapshot mirrors are deliberately outside the authoritative transaction.
    try {
      const snapshot = await handleGetBackupSnapshot();
      await saveAutoSnapshotToIdb({
        id: `auto-${Date.now()}`,
        label: 'پشتیبان خودکار (تطبیق بانکی)',
        createdAt: new Date().toISOString(),
        payloadJson: JSON.stringify(snapshot),
      });
      await writeWorkspaceFolderSnapshot(snapshot);
    } catch {
      // The audited IndexedDB session and P2P outbox are already committed.
    }
  }, [handleGetBackupSnapshot, role, userPrefs.deviceName, userPrefs.displayName, commitAuditedStorageBatch]);

  const handlePeerPaired = useCallback(async (peerDeviceId: string) => {
    const snapshot = await handleGetBackupSnapshot();
    await commitDurableStorageBatch({
      [STORAGE_KEYS.journals]: snapshot.journals,
      [STORAGE_KEYS.invoices]: snapshot.invoices,
      [STORAGE_KEYS.cheques]: snapshot.cheques,
      [STORAGE_KEYS.inventory]: snapshot.inventory,
      [STORAGE_KEYS.purchaseOrders]: snapshot.purchaseOrders,
      [STORAGE_KEYS.fifoLayers]: snapshot.fifoLayers ?? [],
      [STORAGE_KEYS.parties]: snapshot.parties ?? [],
      [STORAGE_KEYS.followupNotes]: snapshot.followupNotes ?? [],
      [STORAGE_KEYS.movements]: snapshot.movements,
      [STORAGE_KEYS.bankTxs]: snapshot.bankTxs,
      [STORAGE_KEYS.assets]: snapshot.assets,
      [STORAGE_KEYS.accounts]: snapshot.accounts ?? [],
      [STORAGE_KEYS.currencies]: snapshot.currencies,
      [STORAGE_KEYS.company]: snapshot.company,
      [STORAGE_KEYS.invoiceSettings]: snapshot.invoiceSettings,
      [STORAGE_KEYS.lockedFiscalYears]: snapshot.lockedFiscalYears ?? [],
      [STORAGE_KEYS.auditLogs]: snapshot.auditLogs ?? [],
      [STORAGE_KEYS.notifications]: snapshot.notifications ?? [],
      [STORAGE_KEYS.filterPresets]: snapshot.filterPresets ?? [],
      [STORAGE_KEYS.employees]: snapshot.employees ?? [],
      [STORAGE_KEYS.costCenters]: snapshot.costCenters ?? [],
      [STORAGE_KEYS.importDossiers]: snapshot.importDossiers ?? [],
      [STORAGE_KEYS.subcontractJobs]: snapshot.subcontractJobs ?? [],
      [STORAGE_KEYS.voucherTemplates]: snapshot.voucherTemplates ?? [],
      [STORAGE_KEYS.pettyCash]: snapshot.pettyCash ?? [],
      [STORAGE_KEYS.recurringVouchers]: snapshot.recurringVouchers ?? [],
      [STORAGE_KEYS.bankLoans]: snapshot.bankLoans ?? [],
      [STORAGE_KEYS.dyeLots]: snapshot.dyeLots ?? [],
      [STORAGE_KEYS.warehouseSlips]: snapshot.warehouseSlips ?? [],
      [STORAGE_KEYS.bomFormulas]: snapshot.bomFormulas ?? [],
      [STORAGE_KEYS.installments]: snapshot.installments ?? [],
      [STORAGE_KEYS.pinnedInvoices]: snapshot.pinnedInvoices ?? [],
    }, [], {
      targetDeviceIds: [peerDeviceId],
      queueP2P: role !== 'supervisor',
      fromName: userPrefs.deviceName || userPrefs.displayName || 'مدیر',
      extraP2PChanges: [{ storageKey: STORAGE_KEYS.bankReconciliation, payload: snapshot.bankReconciliation }],
      includeTombstoneSnapshot: true,
    });
  }, [handleGetBackupSnapshot, role, userPrefs.deviceName, userPrefs.displayName]);

  const handleResolvePeerConflict = useCallback(async (
    conflict: DurablePeerConflict,
    choice: 'local' | 'remote',
  ) => {
    if (conflict.storageKey === '__batch__') {
      const localBankReconciliation = await exportBankReconciliationBackup();
      const localByKey: Record<string, unknown> = {
        [STORAGE_KEYS.journals]: journals, [STORAGE_KEYS.invoices]: invoices,
        [STORAGE_KEYS.cheques]: cheques, [STORAGE_KEYS.inventory]: inventory,
        [STORAGE_KEYS.purchaseOrders]: purchaseOrders, [STORAGE_KEYS.fifoLayers]: fifoLayers,
        [STORAGE_KEYS.parties]: parties,
        [STORAGE_KEYS.followupNotes]: loadStored(STORAGE_KEYS.followupNotes, []),
        [STORAGE_KEYS.pinnedInvoices]: pinnedInvoices,
        [STORAGE_KEYS.movements]: movements,
        [STORAGE_KEYS.bankTxs]: bankTxs, [STORAGE_KEYS.assets]: assets,
        [STORAGE_KEYS.accounts]: accounts, [STORAGE_KEYS.currencies]: currencies,
        [STORAGE_KEYS.company]: company, [STORAGE_KEYS.invoiceSettings]: invoiceSettings,
        [STORAGE_KEYS.lockedFiscalYears]: lockedFiscalYears,
        [STORAGE_KEYS.auditLogs]: auditLogs, [STORAGE_KEYS.notifications]: notifications,
        [STORAGE_KEYS.filterPresets]: savedFilterPresets, [STORAGE_KEYS.employees]: employees,
        [STORAGE_KEYS.costCenters]: costCenters, [STORAGE_KEYS.importDossiers]: importDossiers,
        [STORAGE_KEYS.subcontractJobs]: subcontractJobs, [STORAGE_KEYS.voucherTemplates]: voucherTemplates,
        [STORAGE_KEYS.pettyCash]: pettyCash, [STORAGE_KEYS.recurringVouchers]: recurringVouchers,
        [STORAGE_KEYS.bankLoans]: bankLoans, [STORAGE_KEYS.dyeLots]: dyeLots,
        [STORAGE_KEYS.warehouseSlips]: warehouseSlips, [STORAGE_KEYS.bomFormulas]: bomFormulas,
        [STORAGE_KEYS.installments]: installments, [STORAGE_KEYS.bankReconciliation]: localBankReconciliation,
      };
      const applyByKey: Record<string, (value: unknown) => void> = {
        [STORAGE_KEYS.journals]: (value) => setJournals(value as JournalEntry[]),
        [STORAGE_KEYS.invoices]: (value) => setInvoices(value as InvoiceRecord[]),
        [STORAGE_KEYS.cheques]: (value) => setCheques(value as ChequeItem[]),
        [STORAGE_KEYS.inventory]: (value) => setInventory(value as InventoryItem[]),
        [STORAGE_KEYS.purchaseOrders]: (value) => setPurchaseOrders(value as PurchaseOrderRecord[]),
        [STORAGE_KEYS.fifoLayers]: (value) => setFifoLayers(value as FifoCostLayer[]),
        [STORAGE_KEYS.parties]: (value) => setParties(value as PartyRecord[]),
        [STORAGE_KEYS.followupNotes]: (value) => { window.localStorage.setItem(STORAGE_KEYS.followupNotes, JSON.stringify(value)); window.dispatchEvent(new CustomEvent('hesab:followup-notes-updated', { detail: value })); },
        [STORAGE_KEYS.pinnedInvoices]: (value) => setPinnedInvoices(value as string[]),
        [STORAGE_KEYS.movements]: (value) => setMovements(value as WarehouseMovement[]),
        [STORAGE_KEYS.bankTxs]: (value) => setBankTxs(value as BankTransaction[]),
        [STORAGE_KEYS.assets]: (value) => setAssets(value as FixedAsset[]),
        [STORAGE_KEYS.accounts]: (value) => setAccounts(value as AccountNode[]),
        [STORAGE_KEYS.currencies]: (value) => setCurrencies(value as CurrencyRate[]),
        [STORAGE_KEYS.company]: (value) => setCompany(value as CompanySettings),
        [STORAGE_KEYS.invoiceSettings]: (value) => setInvoiceSettings(value as InvoicePrintSettings),
        [STORAGE_KEYS.lockedFiscalYears]: (value) => setLockedFiscalYears(value as string[]),
        [STORAGE_KEYS.auditLogs]: (value) => setAuditLogs(value as AuditLogEntry[]),
        [STORAGE_KEYS.notifications]: (value) => setNotifications(value as NotificationItem[]),
        [STORAGE_KEYS.filterPresets]: (value) => setSavedFilterPresets(value as SavedInvoiceFilterPreset[]),
        [STORAGE_KEYS.employees]: (value) => setEmployees(value as EmployeeRecord[]),
        [STORAGE_KEYS.costCenters]: (value) => setCostCenters(value as CostCenterRecord[]),
        [STORAGE_KEYS.importDossiers]: (value) => setImportDossiers(value as ImportDossier[]),
        [STORAGE_KEYS.subcontractJobs]: (value) => setSubcontractJobs(value as SubcontractJob[]),
        [STORAGE_KEYS.voucherTemplates]: (value) => setVoucherTemplates(value as VoucherTemplateRecord[]),
        [STORAGE_KEYS.pettyCash]: (value) => setPettyCash(value as PettyCashFund[]),
        [STORAGE_KEYS.recurringVouchers]: (value) => setRecurringVouchers(value as RecurringVoucherRule[]),
        [STORAGE_KEYS.bankLoans]: (value) => setBankLoans(value as BankLoanRecord[]),
        [STORAGE_KEYS.dyeLots]: (value) => setDyeLots(value as DyeLotRecord[]),
        [STORAGE_KEYS.warehouseSlips]: (value) => setWarehouseSlips(value as WarehouseSlipRecord[]),
        [STORAGE_KEYS.bomFormulas]: (value) => setBomFormulas(value as BomFormulaRecord[]),
        [STORAGE_KEYS.installments]: (value) => setInstallments(value as InstallmentPlanRecord[]),
        [STORAGE_KEYS.bankReconciliation]: () => undefined,
      };
      const remoteChanges = (conflict.remotePayload as { changes?: unknown } | null)?.changes;
      if (!isSupportedMeshDeltaBatch(remoteChanges)) throw new Error('بستهٔ دریافتی برای حل تعارض معتبر نیست.');
      if (choice === 'local' && remoteChanges.some((change) => (change.deletedRecords?.length ?? 0) > 0)) {
        throw new Error('حذف همتا قطعی است؛ برای نگه‌داشتن اطلاعات، نسخهٔ محلی را با شناسهٔ جدید بازسازی کنید.');
      }
      const nextValues: Record<string, unknown> = Object.fromEntries(
        remoteChanges.map((change) => [change.storageKey, localByKey[change.storageKey]]),
      );
      if (choice === 'remote') {
        for (const change of remoteChanges) {
          if (!Object.prototype.hasOwnProperty.call(localByKey, change.storageKey)) {
            throw new Error('بستهٔ تعارض شامل کلید ناشناخته است.');
          }
          const incomingPayload = await filterP2PTombstonedRecords(change.storageKey, change.payload);
          if (change.storageKey === STORAGE_KEYS.lockedFiscalYears) {
            nextValues[change.storageKey] = incomingPayload;
            continue;
          }
          const identityField = getMeshRecordIdentityField(change.storageKey);
          if (identityField && Array.isArray(localByKey[change.storageKey]) && Array.isArray(incomingPayload)) {
            const merged = mergeRecordsByKey(
              localByKey[change.storageKey] as unknown[],
              incomingPayload as unknown[],
              (row) => String((row as Record<string, unknown>)[identityField]),
            );
            nextValues[change.storageKey] = applyMeshRecordTombstones(change.storageKey, merged, change.deletedRecords ?? []);
          } else {
            nextValues[change.storageKey] = incomingPayload;
          }
        }
      }
      const durableValues = Object.fromEntries(
        Object.entries(nextValues).filter(([key]) => key !== STORAGE_KEYS.bankReconciliation),
      );
      const hasBankReconciliation = Object.prototype.hasOwnProperty.call(nextValues, STORAGE_KEYS.bankReconciliation);
      const reconciliationMeta = hasBankReconciliation
        ? prepareBankReconciliationBackupRestore(nextValues[STORAGE_KEYS.bankReconciliation])
        : [];
      const extraP2PChanges = hasBankReconciliation
        ? [{ storageKey: STORAGE_KEYS.bankReconciliation, payload: nextValues[STORAGE_KEYS.bankReconciliation] }]
        : [];
      const mergedAuditBase = Array.isArray(nextValues[STORAGE_KEYS.auditLogs])
        ? nextValues[STORAGE_KEYS.auditLogs] as AuditLogEntry[]
        : undefined;
      await commitAuditedStorageBatch(
        durableValues, 'رفع تعارض همگام‌سازی همتا', 'همگام‌سازی',
        `انتخاب نسخهٔ ${choice === 'remote' ? 'دریافتی' : 'محلی'} برای ${Object.keys(nextValues).length} بخش`,
        mergedAuditBase, reconciliationMeta, {
        queueP2P: role !== 'supervisor',
        extraP2PChanges,
        receivedTombstones: choice === 'remote'
          ? remoteChanges
              .filter((change) => (change.deletedRecords?.length ?? 0) > 0)
              .map((change) => ({ storageKey: change.storageKey, records: change.deletedRecords! }))
          : [],
        },
      );
      if (choice === 'remote') {
        for (const [key, apply] of Object.entries(applyByKey)) {
          if (key !== STORAGE_KEYS.auditLogs && Object.prototype.hasOwnProperty.call(nextValues, key)) apply(nextValues[key]);
        }
      }
      return;
    }
    const local = conflict.localPayload;
    if (choice === 'local') {
      if (!isSupportedMeshDeltaPayload(conflict.storageKey, local)) {
        throw new Error('نسخهٔ محلی تعارض ساختار معتبری ندارد.');
      }
      const localChoiceRemote = conflict.remotePayload as { deletedRecords?: unknown[] } | null;
      if ((localChoiceRemote?.deletedRecords?.length ?? 0) > 0) {
        throw new Error('حذف همتا قطعی است؛ برای نگه‌داشتن اطلاعات، نسخهٔ محلی را با شناسهٔ جدید بازسازی کنید.');
      }
      if (conflict.storageKey === STORAGE_KEYS.bankReconciliation) {
        await commitAuditedStorageBatch(
          {},
          'رفع تعارض تطبیق بانکی', 'همگام‌سازی', `انتخاب نسخهٔ محلی برای ${conflict.storageKey}`,
          undefined,
          prepareBankReconciliationBackupRestore(local),
          {
            queueP2P: role !== 'supervisor',
            extraP2PChanges: [{ storageKey: STORAGE_KEYS.bankReconciliation, payload: local }],
          },
        );
      } else {
        await commitAuditedStorageBatch(
          { [conflict.storageKey]: local }, 'رفع تعارض همگام‌سازی همتا', 'همگام‌سازی',
          `انتخاب نسخهٔ محلی برای ${conflict.storageKey}`,
          conflict.storageKey === STORAGE_KEYS.auditLogs && Array.isArray(local) ? local as AuditLogEntry[] : undefined,
          [], { queueP2P: role !== 'supervisor' },
        );
      }
      return;
    }
    const remoteRaw = conflict.remotePayload;
    const remoteBundle = remoteRaw && typeof remoteRaw === 'object' && !Array.isArray(remoteRaw) &&
      Object.prototype.hasOwnProperty.call(remoteRaw, 'payload')
      ? remoteRaw as { payload: unknown; deletedRecords?: unknown[] }
      : null;
    const remote = await filterP2PTombstonedRecords(conflict.storageKey, remoteBundle?.payload ?? remoteRaw);
    const remoteDeletedRecords = remoteBundle?.deletedRecords ?? [];
    if (!isSupportedMeshDeltaPayload(conflict.storageKey, remote) ||
        (remoteDeletedRecords.length > 0 && !isSupportedMeshDeltaPayload(conflict.storageKey, remoteDeletedRecords))) {
      throw new Error('نسخهٔ دریافتی تعارض ساختار معتبری ندارد.');
    }
    let nextValue: unknown;
    let applyState: (() => void) | null = null;
    if (conflict.storageKey === STORAGE_KEYS.journals) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.journals, mergeRecordsByKey(journals, remote as JournalEntry[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setJournals(nextValue as JournalEntry[]);
    } else if (conflict.storageKey === STORAGE_KEYS.invoices) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.invoices, mergeRecordsByKey(invoices, remote as InvoiceRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setInvoices(nextValue as InvoiceRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.cheques) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.cheques, mergeRecordsByKey(cheques, remote as ChequeItem[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setCheques(nextValue as ChequeItem[]);
    } else if (conflict.storageKey === STORAGE_KEYS.inventory) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.inventory, mergeRecordsByKey(inventory, remote as InventoryItem[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setInventory(nextValue as InventoryItem[]);
    } else if (conflict.storageKey === STORAGE_KEYS.purchaseOrders) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.purchaseOrders, mergeRecordsByKey(purchaseOrders, remote as PurchaseOrderRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setPurchaseOrders(nextValue as PurchaseOrderRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.fifoLayers) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.fifoLayers, mergeRecordsByKey(fifoLayers, remote as FifoCostLayer[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setFifoLayers(nextValue as FifoCostLayer[]);
    } else if (conflict.storageKey === STORAGE_KEYS.parties) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.parties, mergeRecordsByKey(parties, remote as PartyRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setParties(nextValue as PartyRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.pinnedInvoices) {
      nextValue = remote as string[];
      applyState = () => setPinnedInvoices(nextValue as string[]);
    } else if (conflict.storageKey === STORAGE_KEYS.followupNotes) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.followupNotes, mergeRecordsByKey(loadStored<Array<{ id: string }>>(STORAGE_KEYS.followupNotes, []), remote as Array<{ id: string }>, (row) => row.id), remoteDeletedRecords);
      applyState = () => { window.localStorage.setItem(STORAGE_KEYS.followupNotes, JSON.stringify(nextValue)); window.dispatchEvent(new CustomEvent('hesab:followup-notes-updated', { detail: nextValue })); };
    } else if (conflict.storageKey === STORAGE_KEYS.movements) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.movements, mergeRecordsByKey(movements, remote as WarehouseMovement[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setMovements(nextValue as WarehouseMovement[]);
    } else if (conflict.storageKey === STORAGE_KEYS.bankTxs) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.bankTxs, mergeRecordsByKey(bankTxs, remote as BankTransaction[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setBankTxs(nextValue as BankTransaction[]);
    } else if (conflict.storageKey === STORAGE_KEYS.assets) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.assets, mergeRecordsByKey(assets, remote as FixedAsset[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setAssets(nextValue as FixedAsset[]);
    } else if (conflict.storageKey === STORAGE_KEYS.accounts) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.accounts, mergeRecordsByKey(accounts, remote as AccountNode[], (row) => row.code), remoteDeletedRecords);
      applyState = () => setAccounts(nextValue as AccountNode[]);
    } else if (conflict.storageKey === STORAGE_KEYS.currencies) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.currencies, mergeRecordsByKey(currencies, remote as CurrencyRate[], (row) => row.code), remoteDeletedRecords);
      applyState = () => setCurrencies(nextValue as CurrencyRate[]);
    } else if (conflict.storageKey === STORAGE_KEYS.company) {
      nextValue = remote as CompanySettings;
      applyState = () => setCompany(nextValue as CompanySettings);
    } else if (conflict.storageKey === STORAGE_KEYS.invoiceSettings) {
      nextValue = remote as InvoicePrintSettings;
      applyState = () => setInvoiceSettings(nextValue as InvoicePrintSettings);
    } else if (conflict.storageKey === STORAGE_KEYS.lockedFiscalYears) {
      nextValue = remote as string[];
      applyState = () => setLockedFiscalYears(nextValue as string[]);
    } else if (conflict.storageKey === STORAGE_KEYS.auditLogs) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.auditLogs, mergeRecordsByKey(auditLogs, remote as AuditLogEntry[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setAuditLogs(nextValue as AuditLogEntry[]);
    } else if (conflict.storageKey === STORAGE_KEYS.notifications) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.notifications, mergeRecordsByKey(notifications, remote as NotificationItem[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setNotifications(nextValue as NotificationItem[]);
    } else if (conflict.storageKey === STORAGE_KEYS.filterPresets) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.filterPresets, mergeRecordsByKey(savedFilterPresets, remote as SavedInvoiceFilterPreset[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setSavedFilterPresets(nextValue as SavedInvoiceFilterPreset[]);
    } else if (conflict.storageKey === STORAGE_KEYS.employees) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.employees, mergeRecordsByKey(employees, remote as EmployeeRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setEmployees(nextValue as EmployeeRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.costCenters) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.costCenters, mergeRecordsByKey(costCenters, remote as CostCenterRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setCostCenters(nextValue as CostCenterRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.importDossiers) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.importDossiers, mergeRecordsByKey(importDossiers, remote as ImportDossier[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setImportDossiers(nextValue as ImportDossier[]);
    } else if (conflict.storageKey === STORAGE_KEYS.subcontractJobs) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.subcontractJobs, mergeRecordsByKey(subcontractJobs, remote as SubcontractJob[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setSubcontractJobs(nextValue as SubcontractJob[]);
    } else if (conflict.storageKey === STORAGE_KEYS.voucherTemplates) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.voucherTemplates, mergeRecordsByKey(voucherTemplates, remote as VoucherTemplateRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setVoucherTemplates(nextValue as VoucherTemplateRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.pettyCash) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.pettyCash, mergeRecordsByKey(pettyCash, remote as PettyCashFund[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setPettyCash(nextValue as PettyCashFund[]);
    } else if (conflict.storageKey === STORAGE_KEYS.recurringVouchers) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.recurringVouchers, mergeRecordsByKey(recurringVouchers, remote as RecurringVoucherRule[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setRecurringVouchers(nextValue as RecurringVoucherRule[]);
    } else if (conflict.storageKey === STORAGE_KEYS.bankLoans) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.bankLoans, mergeRecordsByKey(bankLoans, remote as BankLoanRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setBankLoans(nextValue as BankLoanRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.dyeLots) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.dyeLots, mergeRecordsByKey(dyeLots, remote as DyeLotRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setDyeLots(nextValue as DyeLotRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.warehouseSlips) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.warehouseSlips, mergeRecordsByKey(warehouseSlips, remote as WarehouseSlipRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setWarehouseSlips(nextValue as WarehouseSlipRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.bomFormulas) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.bomFormulas, mergeRecordsByKey(bomFormulas, remote as BomFormulaRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setBomFormulas(nextValue as BomFormulaRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.installments) {
      nextValue = applyMeshRecordTombstones(STORAGE_KEYS.installments, mergeRecordsByKey(installments, remote as InstallmentPlanRecord[], (row) => row.id), remoteDeletedRecords);
      applyState = () => setInstallments(nextValue as InstallmentPlanRecord[]);
    } else if (conflict.storageKey === STORAGE_KEYS.bankReconciliation) {
      nextValue = remote;
      applyState = () => undefined;
    }
    if (!applyState || nextValue === undefined) throw new Error('این نوع تعارض در نسخهٔ فعلی قابل حل نیست.');
    if (conflict.storageKey === STORAGE_KEYS.bankReconciliation) {
      await commitAuditedStorageBatch(
        {}, 'رفع تعارض تطبیق بانکی', 'همگام‌سازی', `انتخاب نسخهٔ دریافتی برای ${conflict.storageKey}`,
        undefined, prepareBankReconciliationBackupRestore(nextValue), {
          queueP2P: role !== 'supervisor',
          extraP2PChanges: [{ storageKey: STORAGE_KEYS.bankReconciliation, payload: nextValue }],
        },
      );
    } else {
      await commitAuditedStorageBatch(
        { [conflict.storageKey]: nextValue }, 'رفع تعارض همگام‌سازی همتا', 'همگام‌سازی',
        `انتخاب نسخهٔ دریافتی برای ${conflict.storageKey}`,
        conflict.storageKey === STORAGE_KEYS.auditLogs && Array.isArray(nextValue) ? nextValue as AuditLogEntry[] : undefined,
        [], {
          queueP2P: role !== 'supervisor',
          receivedTombstones: remoteDeletedRecords.length
            ? [{ storageKey: conflict.storageKey, records: remoteDeletedRecords }]
            : [],
        },
      );
    }
    if (conflict.storageKey !== STORAGE_KEYS.auditLogs) applyState();
  }, [
    journals, invoices, cheques, inventory, purchaseOrders, fifoLayers, parties, pinnedInvoices,
    movements, bankTxs, assets, accounts, currencies, company, invoiceSettings, lockedFiscalYears, role,
    auditLogs, notifications, savedFilterPresets, employees, costCenters,
    importDossiers, subcontractJobs, voucherTemplates, pettyCash, recurringVouchers,
    bankLoans, dyeLots, warehouseSlips, bomFormulas, installments,
  ]);

  const handleRunShortcutAction = useCallback(
    (actionId: string) => {
      switch (actionId) {
        case 'new_sale':
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('sale');
          setInvoiceComposerSignal((v) => v + 1);
          break;
        case 'new_purchase':
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('purchase');
          setInvoiceComposerSignal((v) => v + 1);
          break;
        case 'new_journal':
          setEditingJournal(null);
          setJournalPrefill(null);
          setNewJournalModalOpen(true);
          break;
        case 'nav_overview':
          setActiveTab('overview');
          break;
        case 'nav_invoices':
          setActiveTab('invoices');
          break;
        case 'nav_ledger':
          setActiveTab('ledger');
          break;
        case 'nav_parties':
          setActiveTab('parties');
          break;
        case 'nav_inventory':
          setActiveTab('inventory');
          break;
        case 'nav_assets':
          setActiveTab('assets');
          break;
        case 'nav_corporate':
          setActiveTab('corporate');
          break;
        case 'nav_reports':
          setActiveTab('reports');
          break;
        case 'open_ai':
          setAiAssistantOpen((v) => !v);
          break;
        case 'open_calc':
          setCalculatorOpen((v) => !v);
          break;
        case 'open_search':
          setQuickSearchOpen((v) => !v);
          break;
        case 'open_palette':
          setActionPaletteOpen((v) => !v);
          break;
        case 'open_shortcuts':
          setShortcutHelpOpen((v) => !v);
          break;
        case 'open_offline_guide':
          setOfflineGuideOpen((v) => !v);
          break;
        case 'open_offline_queue':
          setOfflineQueueOpen((v) => !v);
          break;
        case 'open_health':
          setSystemHealthOpen((v) => !v);
          break;
        case 'open_settings':
          setSettingsInitialTab('profile');
          setSettingsModalOpen(true);
          break;
        case 'open_backup':
          setSettingsInitialTab('backup');
          setSettingsModalOpen(true);
          break;
        case 'toggle_zen':
          setZenTableMode((v) => !v);
          break;
        case 'toggle_compact_nav':
          setCompactHeaderNav((v) => !v);
          break;
        case 'toggle_density':
          setUserPrefs((prev) => ({
            ...prev,
            tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
          }));
          break;
        case 'toggle_privacy':
          setUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }));
          break;
        case 'lock_session':
          setSessionLocked(true);
          break;
      }
    },
    []
  );

  // Global keyboard shortcuts (Ctrl/Cmd+K, Ctrl/Cmd+J, Alt+P, Alt+G, Alt+F, F1-F10, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const inInput = isEditableTarget(e.target);
      const lower = e.key.toLowerCase();

      if ((e.metaKey || e.ctrlKey) && lower === 'k' && !e.shiftKey) {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && lower === 'k') {
        e.preventDefault();
        setActionPaletteOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && lower === 'j') {
        e.preventDefault();
        setAiAssistantOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && lower === 'h') {
        e.preventDefault();
        setSystemHealthOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && lower === 'z' && !inInput && lastUndo) {
        e.preventDefault();
        handlePerformUndo();
        return;
      }
      if (e.altKey && lower === 'p') {
        e.preventDefault();
        setActionPaletteOpen((v) => !v);
        return;
      }
      if (e.altKey && lower === 'g') {
        e.preventDefault();
        setOfflineGuideOpen((v) => !v);
        return;
      }
      if (e.altKey && lower === 'f') {
        e.preventDefault();
        setZenTableMode((v) => !v);
        return;
      }
      if (e.altKey && lower === 'c') {
        e.preventDefault();
        setCalculatorOpen((v) => !v);
        return;
      }
      if (e.altKey && lower === 'h') {
        e.preventDefault();
        setUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }));
        return;
      }
      if (e.altKey && lower === 'd') {
        e.preventDefault();
        setUserPrefs((prev) => ({
          ...prev,
          tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
        }));
        return;
      }
      if (e.altKey && lower === 'l') {
        e.preventDefault();
        setSessionLocked(true);
        return;
      }
      if (e.altKey && lower === 'b' && !newJournalModalOpen) {
        e.preventDefault();
        setCompactHeaderNav((v) => !v);
        return;
      }
      if (e.altKey && /^[1-5]$/.test(e.key) && !inInput) {
        const idx = Number(e.key) - 1;
        const targetTab = recentTabs[idx];
        if (targetTab) {
          e.preventDefault();
          setActiveTab(targetTab);
          return;
        }
      }

      if (e.key === 'Escape') {
        const hadModal =
          quickSearchOpen ||
          aiAssistantOpen ||
          settingsModalOpen ||
          auditLogOpen ||
          reconcileOpen ||
          timeMachineOpen ||
          systemHealthOpen ||
          shortcutHelpOpen ||
          onboardingOpen ||
          mobileQuickEntryOpen ||
          newJournalModalOpen ||
          actionPaletteOpen ||
          offlineGuideOpen ||
          offlineQueueOpen ||
          Boolean(conflictItemTarget) ||
          Boolean(sendCustomerInvoice) ||
          Boolean(printTarget) ||
          Boolean(selectedAccount);
        setQuickSearchOpen(false);
        setAiAssistantOpen(false);
        setSettingsModalOpen(false);
        setAuditLogOpen(false);
        setReconcileOpen(false);
        setTimeMachineOpen(false);
        setSystemHealthOpen(false);
        setShortcutHelpOpen(false);
        setOnboardingOpen(false);
        setMobileQuickEntryOpen(false);
        setNewJournalModalOpen(false);
        setEditingJournal(null);
        setActionPaletteOpen(false);
        setOfflineGuideOpen(false);
        setOfflineQueueOpen(false);
        setConflictItemTarget(null);
        setSendCustomerInvoice(null);
        setPrintTarget(null);
        setSelectedAccount(null);
        if (!hadModal && zenTableMode) {
          setZenTableMode(false);
        }
        return;
      }

      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'F1') {
        e.preventDefault();
        setShortcutHelpOpen((v) => !v);
      } else if (e.key === 'F2') {
        e.preventDefault();
        handleRunShortcutAction('new_sale');
      } else if (e.key === 'F3') {
        e.preventDefault();
        handleRunShortcutAction('new_journal');
      } else if (e.key === 'F4') {
        e.preventDefault();
        handleRunShortcutAction('new_purchase');
      } else if (e.key === 'F5') {
        e.preventDefault();
        setActiveTab('parties');
      } else if (e.key === 'F6') {
        e.preventDefault();
        setActiveTab('inventory');
      } else if (e.key === 'F7') {
        e.preventDefault();
        setActiveTab('assets');
      } else if (e.key === 'F8') {
        e.preventDefault();
        setActiveTab('corporate');
      } else if (e.key === 'F9' && activeTab !== 'invoices' && !newJournalModalOpen) {
        e.preventDefault();
        setActiveTab('reports');
      } else if (e.key === 'F10') {
        e.preventDefault();
        setActiveTab('overview');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    lastUndo,
    handlePerformUndo,
    handleRunShortcutAction,
    activeTab,
    recentTabs,
    newJournalModalOpen,
    zenTableMode,
    quickSearchOpen,
    aiAssistantOpen,
    settingsModalOpen,
    auditLogOpen,
    reconcileOpen,
    timeMachineOpen,
    systemHealthOpen,
    shortcutHelpOpen,
    onboardingOpen,
    mobileQuickEntryOpen,
    actionPaletteOpen,
    offlineGuideOpen,
    offlineQueueOpen,
    conflictItemTarget,
    sendCustomerInvoice,
    printTarget,
    selectedAccount,
  ]);

  // Idle auto-lock timer
  useEffect(() => {
    if (!userPrefs.idleLockMinutes) return;
    let timer = window.setTimeout(() => setSessionLocked(true), userPrefs.idleLockMinutes * 60_000);
    const bump = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setSessionLocked(true), userPrefs.idleLockMinutes * 60_000);
    };
    window.addEventListener('mousemove', bump);
    window.addEventListener('keydown', bump);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', bump);
      window.removeEventListener('keydown', bump);
    };
  }, [userPrefs.idleLockMinutes]);

  const handleSelectTab = (tab: NavTab) => {
    if (tab === 'settings') {
      setSettingsInitialTab('profile');
      setSettingsModalOpen(true);
      return;
    }
    setActiveTab(tab);
    setRecentTabs((prev) => [tab, ...prev.filter((t) => t !== tab)].slice(0, 5));
  };

  const sidebarBadges = useMemo<Partial<Record<NavTab, number>>>(() => {
    const draftJournals = journals.filter((j) => j.status === 'پیش‌نویس').length;
    const actionInvoices = invoices.filter(
      (i) => i.status === 'نیازمند اقدام' || i.status === 'در انتظار تایید'
    ).length;
    const lowStock = inventory.filter((it) => it.qtyOnHand <= it.reorderPoint).length;
    const pendingCheques = cheques.filter(
      (c) => c.status === 'سررسید نزدیک' || c.status === 'برگشتی' || c.status === 'در جریان'
    ).length;
    return {
      ledger: draftJournals,
      invoices: actionInvoices,
      inventory: lowStock,
      assets: pendingCheques,
      audit: draftJournals + lowStock,
    };
  }, [journals, invoices, inventory, cheques]);

  const handleCycleThemeMode = () => {
    setThemeMode((prev) => (prev === 'light' ? 'dark' : prev === 'dark' ? 'aura' : 'light'));
    playAudioCue('click', audioEnabled);
  };

  const handleChangeRole = async (nextRole: UserRole) => {
    if (nextRole === role) return;
    const nextPrefs = {
      ...userPrefs,
      permissions: { ...RBAC_ROLE_PRESETS[nextRole] },
    };
    try {
      await commitAuditedStorageBatch(
        {},
        'تغییر نقش فعال',
        'تنظیمات RBAC',
        `نقش فعال به «${USER_ROLE_LABELS[nextRole]}» تغییر یافت.`,
        undefined,
        [],
        {},
        { [STORAGE_KEYS.role]: nextRole, [STORAGE_KEYS.userPrefs]: nextPrefs },
      );
    } catch (error) {
      showToast(error instanceof Error
        ? `تغییر نقش ذخیره نشد: ${error.message}`
        : 'تغییر نقش ذخیره نشد؛ وضعیت قبلی حفظ شد.');
      return;
    }
    setRole(nextRole);
    setUserPrefs(nextPrefs);
    if (!isTabAllowedForRole(activeTab, nextRole, Boolean(nextPrefs.showAllModules))) {
      setActiveTab('overview');
    }
    playAudioCue('success', audioEnabled);
    showToast(`نقش فعال به «${USER_ROLE_LABELS[nextRole]}» تغییر یافت.`);
  };

  const handleSwitchOperator = async (op: RbacOperatorRecord) => {
    const nextPrefs = {
      ...userPrefs,
      displayName: op.fullName,
      email: op.email,
      permissions: { ...op.permissions },
    };
    try {
      await commitAuditedStorageBatch(
        {}, 'تغییر اپراتور فعال', 'تنظیمات RBAC',
        `نشست به ${op.fullName} منتقل شد.`, undefined, [], {},
        { [STORAGE_KEYS.role]: op.role, [STORAGE_KEYS.userPrefs]: nextPrefs },
      );
    } catch (error) {
      showToast(error instanceof Error ? `تغییر اپراتور ثبت نشد: ${error.message}` : 'تغییر اپراتور ثبت نشد.');
      return;
    }
    setRole(op.role);
    setUserPrefs(nextPrefs);
    if (!isTabAllowedForRole(activeTab, op.role, Boolean(userPrefs.showAllModules))) setActiveTab('overview');
    playAudioCue('success', audioEnabled);
    showToast(`اپراتور فعال به «${op.fullName}» تغییر یافت.`);
  };



  // P2P publication is now staged inside commitDurableStorageBatch; this
  // compatibility callback intentionally does not enqueue a second copy.


  const handleUpdateJournal = async (updated: JournalEntry) => {
    if (!userPrefs.permissions.canCreateVoucher) {
      throw new Error('شما مجوز ویرایش اسناد حسابداری را ندارید.');
    }
    const undoSnap: UndoPayload = { label: `ویرایش سند ${updated.docNumber}`, journals };
    const nextJ = journals.map((j) => (j.id === updated.id ? updated : j));
    // Keep the edit form and current UI state intact until IndexedDB confirms
    // the canonical journal array and eligible sync outbox row are committed.
    const durableResult = await commitAuditedStorageBatch(
      { [STORAGE_KEYS.journals]: nextJ },
      'ویرایش سند حسابداری',
      'اسناد',
      `${updated.docNumber}: ${updated.description}`,
    );
    setJournals(nextJ);
    setEditingJournal(null);

    playAudioCue('success', audioEnabled);
    showToast(
      durableResult.mirrorPendingKeys.includes(STORAGE_KEYS.journals)
        ? `سند ${updated.docNumber} با ثبت پایدار ویرایش شد؛ آینهٔ محلی در صف ترمیم قرار گرفت.`
        : `سند ${updated.docNumber} با موفقیت ویرایش و به‌روزرسانی شد.`,
      undoSnap
    );
  };

  const handleReverseJournal = async (original: JournalEntry) => {
    if (!userPrefs.permissions.canCreateVoucher) {
      showToast('شما مجوز صدور سند برگشتی (معکوس) ندارید.');
      return;
    }
    const undoSnap: UndoPayload = { label: `صدور سند برگشتی عطف ${original.docNumber}`, journals };
    const docNum = generateNextDocNumber(journals);
    const reversed = buildReversalJournalEntry({ original, docNumber: docNum });
    const nextJ = [reversed, ...journals];
    try {
      // A reversal is an accounting mutation: do not publish it to React,
      // audit, or peer devices until the durable journal transaction commits.
      const durableResult = await commitAuditedStorageBatch(
        { [STORAGE_KEYS.journals]: nextJ },
        'صدور سند معکوس / برگشتی',
        'اسناد',
        `${reversed.docNumber} عطف به ${original.docNumber}`,
      );
      setJournals(nextJ);

      playAudioCue('success', audioEnabled);
      showToast(
        durableResult.mirrorPendingKeys.includes(STORAGE_KEYS.journals)
          ? `سند معکوس ${reversed.docNumber} پایدار ثبت شد؛ آینهٔ محلی در صف ترمیم قرار گرفت.`
          : `سند معکوس ${reversed.docNumber} عطف به ${original.docNumber} صادر شد.`,
        undoSnap
      );
    } catch {
      showToast('ثبت پایدار سند معکوس ناموفق بود؛ هیچ تغییری اعمال نشد. دوباره تلاش کنید.');
    }
  };

  const issueInvoiceWithAccounting = async (inv: InvoiceRecord, customToast?: string): Promise<boolean> => {
    if (isFiscalYearLocked(inv.date)) {
      showToast('تاریخ فاکتور در دوره مالی قفل‌شده قرار دارد؛ ثبت متوقف شد.');
      return false;
    }
    if (inv.stockPosted) {
      showToast('این فاکتور قبلاً در موجودی ثبت شده و برای جلوگیری از ثبت تکراری، دوباره پردازش نمی‌شود.');
      return false;
    }
    if (!userPrefs.permissions.canIssueInvoice) {
      showToast('شما مجوز صدور فاکتور جدید را ندارید.');
      return false;
    }

    let invoiceToPost = inv;
    let linkedPurchaseOrder: PurchaseOrderRecord | undefined;
    if (inv.invoiceType === 'purchase' && inv.purchaseOrderId) {
      linkedPurchaseOrder = purchaseOrders.find((order) => order.id === inv.purchaseOrderId);
      if (!linkedPurchaseOrder) {
        showToast('سفارش خرید متصل به فاکتور پیدا نشد؛ ثبت متوقف شد.');
        return false;
      }
      const supplierParty = parties.find((party) =>
        (party.code && party.code === inv.partyCode) || party.name.trim() === inv.partyName.trim()
      );
      try {
        invoiceToPost = linkPurchaseInvoiceToOrder({
          order: linkedPurchaseOrder,
          invoice: inv,
          existingInvoices: invoices,
          supplierParty,
        });
        const valueCheck = validatePurchaseInvoiceValueMatch({
          order: linkedPurchaseOrder,
          invoice: invoiceToPost,
          existingInvoices: invoices,
        });
        if (!valueCheck.ok) {
          showToast(valueCheck.message);
          return false;
        }
        try {
          const fifoAllocations = getPurchaseInvoiceFifoAllocations(
            linkedPurchaseOrder,
            invoiceToPost,
            invoices,
          );
          invoiceToPost = { ...invoiceToPost, fifoConsumptions: fifoAllocations };
        } catch {
          // The invoice may still be posted when receipt-to-invoice allocation is ambiguous.
          // In that case, purchase returns from this invoice remain blocked until lineage is explicit.
        }
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'تطبیق فاکتور با سفارش خرید ناموفق بود.');
        return false;
      }
    }

    // A linked PO receipt has already increased stock and FIFO. Do not receive it twice
    // when the supplier invoice is posted; the invoice creates the canonical payable/journal.
    let fifoRes: ReturnType<typeof applyInvoiceInventoryAndFifo>;
    if (invoiceToPost.invoiceType === 'purchase_return' || invoiceToPost.invoiceType === 'sale_return') {
      const sourceInvoice = invoices.find((candidate) => candidate.id === invoiceToPost.sourceInvoiceId);
      if (invoiceToPost.invoiceType === 'sale_return') {
        if (!sourceInvoice || sourceInvoice.invoiceType !== 'sale' || !sourceInvoice.stockPosted ||
            sourceInvoice.partyName.trim() !== invoiceToPost.partyName.trim() ||
            (sourceInvoice.partyCode && invoiceToPost.partyCode && sourceInvoice.partyCode !== invoiceToPost.partyCode)) {
          showToast('ثبت مرجوعی فروش متوقف شد: فاکتور فروش مبدأ معتبر و متعلق به همین مشتری پیدا نشد.');
          return false;
        }
        fifoRes = applyInvoiceInventoryAndFifo({
          invoice: invoiceToPost, inventory, fifoLayers, sourceInvoice, existingInvoices: invoices,
        });
      } else {
      if (!sourceInvoice || sourceInvoice.invoiceType !== 'purchase' || !sourceInvoice.stockPosted ||
          sourceInvoice.partyCode !== invoiceToPost.partyCode ||
          sourceInvoice.partyName.trim() !== invoiceToPost.partyName.trim()) {
        showToast('ثبت مرجوعی خرید متوقف شد: فاکتور مبدأ معتبر و متعلق به همین تأمین‌کننده پیدا نشد.');
        return false;
      }
      const sourceFifoLayerIds = sourceInvoice.purchaseOrderId
        ? (sourceInvoice.fifoConsumptions ?? []).map((consumption) => consumption.layerId)
        : [];
      const sourceFifoDocuments = sourceInvoice.purchaseOrderId
        ? []
        : [sourceInvoice.invoiceNumber];
      if (sourceInvoice.purchaseOrderId && sourceFifoLayerIds.length === 0) {
        showToast('ثبت مرجوعی متوقف شد: تخصیص دقیق رسیدهای FIFO به فاکتور مبدأ ثبت نشده است؛ از انتخاب لایه‌های کل سفارش خودداری شد.');
        return false;
      }
      fifoRes = applyInvoiceInventoryAndFifo({
        invoice: invoiceToPost,
        inventory,
        fifoLayers,
        sourceInvoice,
        sourceFifoDocuments,
        sourceFifoLayerIds,
        existingInvoices: invoices,
      });
      }
    } else {
      fifoRes = linkedPurchaseOrder
        ? { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0 }
        : applyInvoiceInventoryAndFifo({ invoice: invoiceToPost, inventory, fifoLayers });
    }
    if (fifoRes.error) {
      if (invoiceToPost.invoiceType === 'sale_return' && invoiceToPost.sourceInvoiceId &&
          fifoRes.error.startsWith('مجموع مقدار لایه‌های FIFO')) {
        const source = invoices.find((entry) => entry.id === invoiceToPost.sourceInvoiceId);
        if (source) {
          const skus = [...new Set(source.items.map((line) => line.sku))];
          const rows = skus.map((sku) => {
            const lines = source.items.filter((line) => line.sku === sku);
            const lineIds = new Set(lines.map((line) => line.id));
            const linkedMoves = movements.filter((move) =>
              move.referenceDoc === source.invoiceNumber && move.sku === sku && move.type === 'خروج');
            return {
              sku,
              sold: lines.reduce((sum, line) => sum + line.quantity, 0),
              allocated: (source.fifoConsumptions ?? [])
                .filter((entry) => lineIds.has(entry.invoiceLineId) && entry.sku === sku)
                .reduce((sum, entry) => sum + entry.quantity, 0),
              outgoing: linkedMoves.length ? linkedMoves.reduce((sum, move) => sum + move.qty, 0) : null,
            };
          });
          setFifoReturnDiagnostic({ invoiceNumber: source.invoiceNumber, rows });
        }
      }
      showToast(`ثبت مرجوعی متوقف شد: ${fifoRes.error}`);
      return false;
    }
    if (invoiceToPost.invoiceType === 'purchase_return' &&
        Math.round(fifoRes.totalCogsIrr) !== Math.max(0, invoiceToPost.amount - invoiceToPost.vatAmount)) {
      showToast('ثبت مرجوعی خرید متوقف شد: بهای خروج واقعی از لایه‌های فاکتور مبدأ با مبلغ خالص مرجوعی برابر نیست؛ ابتدا اختلاف ارزش‌گذاری باید تعیین تکلیف شود.');
      return false;
    }
    const stockPosted = invoiceToPost.invoiceType !== 'proforma' && invoiceToPost.status !== 'ابطال‌شده';
    invoiceToPost = { ...invoiceToPost, stockPosted, ...(fifoRes.fifoConsumptions ? { fifoConsumptions: fifoRes.fifoConsumptions } : {}) };
    const nextInvoices = [invoiceToPost, ...invoices];
    const docNum = generateNextDocNumber(journals);
    const autoJournal = buildInvoiceAutoJournal({
      invoice: invoiceToPost,
      docNumber: docNum,
      totalCogsIrr: fifoRes.totalCogsIrr,
    });
    const nextMovements = fifoRes.newMovements.length > 0 ? [...fifoRes.newMovements, ...movements] : movements;
    const nextJournals = autoJournal ? [autoJournal, ...journals] : journals;
    const nextInvoiceSettings = {
      ...invoiceSettings,
      nextInvoiceSeq: invoiceSettings.nextInvoiceSeq + 1,
    };

    // Validate every protected accounting slice before committing the linked invoice.
    if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices) ||
        (autoJournal && hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals))) {
      showToast('این دوره مالی بسته است؛ ثبت فاکتور و سند متصل متوقف شد.');
      return false;
    }

    // Persist the canonical invoice, journal and all affected stock slices as one batch.
    try {
      await commitAuditedStorageBatch(
        {
          [STORAGE_KEYS.invoices]: nextInvoices,
          [STORAGE_KEYS.inventory]: fifoRes.nextInventory,
          [STORAGE_KEYS.fifoLayers]: fifoRes.nextFifoLayers,
          [STORAGE_KEYS.movements]: nextMovements,
          [STORAGE_KEYS.journals]: nextJournals,
          [STORAGE_KEYS.invoiceSettings]: nextInvoiceSettings,
        },
        'صدور فاکتور و ثبت FIFO/سند خودکار',
        'فاکتورها',
        `فاکتور ${invoiceToPost.invoiceNumber} (${invoiceToPost.partyName})${autoJournal ? ` · سند ${autoJournal.docNumber}` : ''}`,
      );
    } catch (error) {
      showToast(error instanceof Error
        ? `ذخیره کامل فاکتور ناموفق بود؛ تغییرات اعمال نشد: ${error.message}`
        : 'ذخیره کامل فاکتور ناموفق بود؛ تغییرات اعمال نشد.');
      return false;
    }

    setInvoices(nextInvoices);
    setInventory(fifoRes.nextInventory);
    setFifoLayers(fifoRes.nextFifoLayers);
    if (fifoRes.newMovements.length > 0) setMovements(nextMovements);
    if (autoJournal) setJournals(nextJournals);
    setInvoiceSettings(nextInvoiceSettings);

    // Atomically broadcast linked stock, FIFO, movement, and journal slices to keep peers in trial-balance parity


    if (fifoRes.newMovements.length > 0) {

    }
    if (autoJournal) {

    }
    playAudioCue('success', audioEnabled);
    showToast(
      customToast ||
        (autoJournal
          ? `فاکتور ${invoiceToPost.invoiceNumber} صادر و سند ${autoJournal.docNumber} ثبت شد.`
          : `فاکتور ${invoiceToPost.invoiceNumber} با موفقیت صادر شد.`)
    );
    return true;
  };

  const handleImportBackup = async (jsonText: string): Promise<boolean> => {
    let snap: Partial<FullBackupSnapshot>;
    try {
      const parsed = parseBackupRootSafely(jsonText);
      if (!validateBackupPayload(parsed)) {
        playAudioCue('warning', audioEnabled);
        showToast('ساختار فایل پشتیبان معتبر نیست؛ هیچ داده‌ای بازیابی نشد.');
        return false;
      }
      snap = parsed as Partial<FullBackupSnapshot>;
    } catch {
      playAudioCue('warning', audioEnabled);
      showToast('فایل JSON معتبر نیست یا ساختار ریشهٔ آن پشتیبانی نمی‌شود.');
      return false;
    }

    // Canonical business records are restored in one IndexedDB transaction.
    // Device-local role, credentials, operator configuration, and offline queue stay on this device.
    const durableValues: Record<string, unknown> = {};
    if (snap.journals) durableValues[STORAGE_KEYS.journals] = snap.journals;
    if (snap.invoices) durableValues[STORAGE_KEYS.invoices] = snap.invoices;
    if (snap.cheques) durableValues[STORAGE_KEYS.cheques] = snap.cheques;
    if (snap.assets) durableValues[STORAGE_KEYS.assets] = snap.assets;
    if (snap.inventory) durableValues[STORAGE_KEYS.inventory] = snap.inventory;
    if (snap.purchaseOrders) durableValues[STORAGE_KEYS.purchaseOrders] = snap.purchaseOrders;
    if (snap.movements) durableValues[STORAGE_KEYS.movements] = snap.movements;
    if (snap.fifoLayers) durableValues[STORAGE_KEYS.fifoLayers] = snap.fifoLayers;
    if (snap.bankTxs) durableValues[STORAGE_KEYS.bankTxs] = snap.bankTxs;
    if (snap.currencies) durableValues[STORAGE_KEYS.currencies] = snap.currencies;
    if (snap.parties) durableValues[STORAGE_KEYS.parties] = snap.parties;
    if (snap.followupNotes) durableValues[STORAGE_KEYS.followupNotes] = snap.followupNotes;
    if (snap.accounts) durableValues[STORAGE_KEYS.accounts] = snap.accounts;
    if (snap.employees) durableValues[STORAGE_KEYS.employees] = snap.employees;
    if (snap.costCenters) durableValues[STORAGE_KEYS.costCenters] = snap.costCenters;
    if (snap.subcontractJobs) durableValues[STORAGE_KEYS.subcontractJobs] = snap.subcontractJobs;
    if (snap.importDossiers) durableValues[STORAGE_KEYS.importDossiers] = snap.importDossiers;
    if (snap.voucherTemplates) durableValues[STORAGE_KEYS.voucherTemplates] = snap.voucherTemplates;
    if (snap.pettyCash) durableValues[STORAGE_KEYS.pettyCash] = snap.pettyCash;
    if (snap.recurringVouchers) durableValues[STORAGE_KEYS.recurringVouchers] = snap.recurringVouchers;
    if (snap.bankLoans) durableValues[STORAGE_KEYS.bankLoans] = snap.bankLoans;
    if (snap.dyeLots) durableValues[STORAGE_KEYS.dyeLots] = snap.dyeLots;
    if (snap.warehouseSlips) durableValues[STORAGE_KEYS.warehouseSlips] = snap.warehouseSlips;
    if (snap.bomFormulas) durableValues[STORAGE_KEYS.bomFormulas] = snap.bomFormulas;
    if (snap.installments) durableValues[STORAGE_KEYS.installments] = snap.installments;
    if (snap.pinnedInvoices) durableValues[STORAGE_KEYS.pinnedInvoices] = snap.pinnedInvoices;
    if (snap.auditLogs) durableValues[STORAGE_KEYS.auditLogs] = snap.auditLogs;
    if (snap.notifications) durableValues[STORAGE_KEYS.notifications] = snap.notifications;
    if (snap.company) durableValues[STORAGE_KEYS.company] = snap.company;
    if (snap.lockedFiscalYears) durableValues[STORAGE_KEYS.lockedFiscalYears] = snap.lockedFiscalYears;
    if (snap.invoiceSettings) durableValues[STORAGE_KEYS.invoiceSettings] = snap.invoiceSettings;
    if (snap.filterPresets) durableValues[STORAGE_KEYS.filterPresets] = snap.filterPresets;

    try {
      const reconciliationMetaEntries = snap.bankReconciliation !== undefined
        ? prepareBankReconciliationBackupRestore(snap.bankReconciliation)
        : [];
      for (const [key, value] of Object.entries(durableValues)) {
        durableValues[key] = await filterP2PTombstonedRecords(key, value);
      }
      await commitAuditedStorageBatch(
        durableValues,
        'بازیابی پشتیبان JSON',
        'تنظیمات',
        'داده‌های کامل شامل لایه‌های FIFO از فایل پشتیبان بازیابی شد.',
        snap.auditLogs,
        reconciliationMetaEntries,
        {
          queueP2P: role !== 'supervisor',
          extraP2PChanges: snap.bankReconciliation !== undefined
            ? [{ storageKey: STORAGE_KEYS.bankReconciliation, payload: snap.bankReconciliation }]
            : [],
        },
      );
    } catch (error) {
      playAudioCue('warning', audioEnabled);
      showToast(`بازیابی متوقف شد؛ نسخهٔ فعلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
      return false;
    }


    // Apply the exact tombstone-filtered values that were durably committed.
    // Applying raw snapshot arrays here would let persistDomainKey enqueue deleted
    // records again after the restore transaction had correctly filtered them.
    if (durableValues[STORAGE_KEYS.journals] !== undefined) setJournals(durableValues[STORAGE_KEYS.journals] as JournalEntry[]);
    if (durableValues[STORAGE_KEYS.invoices] !== undefined) setInvoices(durableValues[STORAGE_KEYS.invoices] as InvoiceRecord[]);
    if (durableValues[STORAGE_KEYS.cheques] !== undefined) setCheques(durableValues[STORAGE_KEYS.cheques] as ChequeItem[]);
    if (durableValues[STORAGE_KEYS.assets] !== undefined) setAssets(durableValues[STORAGE_KEYS.assets] as FixedAsset[]);
    if (durableValues[STORAGE_KEYS.inventory] !== undefined) setInventory(durableValues[STORAGE_KEYS.inventory] as InventoryItem[]);
    if (durableValues[STORAGE_KEYS.purchaseOrders] !== undefined) setPurchaseOrders(durableValues[STORAGE_KEYS.purchaseOrders] as PurchaseOrderRecord[]);
    if (durableValues[STORAGE_KEYS.movements] !== undefined) setMovements(durableValues[STORAGE_KEYS.movements] as WarehouseMovement[]);
    if (durableValues[STORAGE_KEYS.fifoLayers] !== undefined) setFifoLayers(durableValues[STORAGE_KEYS.fifoLayers] as FifoCostLayer[]);
    if (durableValues[STORAGE_KEYS.bankTxs] !== undefined) setBankTxs(durableValues[STORAGE_KEYS.bankTxs] as BankTransaction[]);
    if (durableValues[STORAGE_KEYS.currencies] !== undefined) setCurrencies(durableValues[STORAGE_KEYS.currencies] as CurrencyRate[]);
    if (durableValues[STORAGE_KEYS.parties] !== undefined) setParties(durableValues[STORAGE_KEYS.parties] as PartyRecord[]);
    if (durableValues[STORAGE_KEYS.followupNotes] !== undefined) {
      window.dispatchEvent(new CustomEvent('hesab:followup-notes-updated', { detail: durableValues[STORAGE_KEYS.followupNotes] }));
    }
    if (durableValues[STORAGE_KEYS.accounts] !== undefined) setAccounts(durableValues[STORAGE_KEYS.accounts] as AccountNode[]);
    if (durableValues[STORAGE_KEYS.employees] !== undefined) setEmployees(durableValues[STORAGE_KEYS.employees] as EmployeeRecord[]);
    if (durableValues[STORAGE_KEYS.costCenters] !== undefined) setCostCenters(durableValues[STORAGE_KEYS.costCenters] as CostCenterRecord[]);
    if (durableValues[STORAGE_KEYS.subcontractJobs] !== undefined) setSubcontractJobs(durableValues[STORAGE_KEYS.subcontractJobs] as SubcontractJob[]);
    if (durableValues[STORAGE_KEYS.importDossiers] !== undefined) setImportDossiers(durableValues[STORAGE_KEYS.importDossiers] as ImportDossier[]);
    if (durableValues[STORAGE_KEYS.voucherTemplates] !== undefined) setVoucherTemplates(durableValues[STORAGE_KEYS.voucherTemplates] as VoucherTemplateRecord[]);
    if (durableValues[STORAGE_KEYS.pettyCash] !== undefined) setPettyCash(durableValues[STORAGE_KEYS.pettyCash] as PettyCashFund[]);
    if (durableValues[STORAGE_KEYS.recurringVouchers] !== undefined) setRecurringVouchers(durableValues[STORAGE_KEYS.recurringVouchers] as RecurringVoucherRule[]);
    if (durableValues[STORAGE_KEYS.bankLoans] !== undefined) setBankLoans(durableValues[STORAGE_KEYS.bankLoans] as BankLoanRecord[]);
    if (durableValues[STORAGE_KEYS.dyeLots] !== undefined) setDyeLots(durableValues[STORAGE_KEYS.dyeLots] as DyeLotRecord[]);
    if (durableValues[STORAGE_KEYS.warehouseSlips] !== undefined) setWarehouseSlips(durableValues[STORAGE_KEYS.warehouseSlips] as WarehouseSlipRecord[]);
    if (durableValues[STORAGE_KEYS.bomFormulas] !== undefined) setBomFormulas(durableValues[STORAGE_KEYS.bomFormulas] as BomFormulaRecord[]);
    if (durableValues[STORAGE_KEYS.installments] !== undefined) setInstallments(durableValues[STORAGE_KEYS.installments] as InstallmentPlanRecord[]);
    if (durableValues[STORAGE_KEYS.pinnedInvoices] !== undefined) setPinnedInvoices(durableValues[STORAGE_KEYS.pinnedInvoices] as string[]);
    if (durableValues[STORAGE_KEYS.notifications] !== undefined) setNotifications(durableValues[STORAGE_KEYS.notifications] as NotificationItem[]);
    if (durableValues[STORAGE_KEYS.company] !== undefined) setCompany(durableValues[STORAGE_KEYS.company] as CompanySettings);
    if (durableValues[STORAGE_KEYS.lockedFiscalYears] !== undefined) setLockedFiscalYears(durableValues[STORAGE_KEYS.lockedFiscalYears] as string[]);
    if (durableValues[STORAGE_KEYS.invoiceSettings] !== undefined) setInvoiceSettings(durableValues[STORAGE_KEYS.invoiceSettings] as InvoicePrintSettings);
    if (durableValues[STORAGE_KEYS.filterPresets] !== undefined) setSavedFilterPresets(durableValues[STORAGE_KEYS.filterPresets] as SavedInvoiceFilterPreset[]);
    playAudioCue('success', audioEnabled);
    showToast('فایل پشتیبان با تمام لایه‌های FIFO و تنظیمات با موفقیت بازیابی شد.');
    return true;
  };

  const handleCreateSnapshot = async (label: string): Promise<boolean> => {
    try {
      const snapObj = { ...createFullBackupSnapshot(), bankReconciliation: await exportBankReconciliationBackup() };
      const record: LocalSnapshotRecord = {
        id: `snap-${Date.now()}`,
        createdAt: getTodayShamsi(),
        label,
        journalCount: journals.length,
        invoiceCount: invoices.length,
        payloadJson: JSON.stringify(snapObj),
      };
      const nextSnapshots = [record, ...snapshots].slice(0, 12);
      // A fiscal-year close must not proceed until its pre-close recovery point
      // is durably mirrored to IndexedDB, rather than merely queued in React state.
      await commitAuditedStorageBatch(
        {}, 'ثبت اسنپ‌شات محلی', 'تنظیمات', label,
        undefined, [], {}, { [STORAGE_KEYS.snapshots]: nextSnapshots },
      );
      setSnapshots(nextSnapshots);
      playAudioCue('success', audioEnabled);
      showToast(`نقطه بازیابی «${label}» با موفقیت ذخیره شد.`);
      return true;
    } catch (error) {
      showToast(error instanceof Error ? `ساخت اسنپ‌شات ناموفق بود: ${error.message}` : 'ساخت اسنپ‌شات ناموفق بود.');
      return false;
    }
  };

  const handleRestoreSnapshot = async (snap: LocalSnapshotRecord): Promise<boolean> => {
    // handleImportBackup commits the restore audit event atomically with the restored records.
    return handleImportBackup(snap.payloadJson);
  };

  const handleUpdateInvoiceSettings = async (nextSettings: InvoicePrintSettings) => {
    const previousSettings = invoiceSettingsRef.current;
    const changedKeys = (Object.keys(nextSettings) as Array<keyof InvoicePrintSettings>)
      .filter((key) => nextSettings[key] !== invoiceSettings[key]);
    const mergedSettings = { ...previousSettings };
    for (const key of changedKeys) mergedSettings[key] = nextSettings[key] as never;
    if (!changedKeys.length) return;
    invoiceSettingsRef.current = mergedSettings;
    try {
      await commitAuditedStorageBatch(
        { [STORAGE_KEYS.invoiceSettings]: mergedSettings },
        'به‌روزرسانی تنظیمات فاکتور', 'تنظیمات فاکتور', 'تغییر تنظیمات چاپ و قالب فاکتور',
      );
      setInvoiceSettings(mergedSettings);
    } catch (error) {
      if (invoiceSettingsRef.current === mergedSettings) invoiceSettingsRef.current = previousSettings;
      showToast(`تنظیمات فاکتور ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
    }
  };

  const handleUpdateCompany = async (nextCompany: CompanySettings) => {
    const previousCompany = companyRef.current;
    const changedKeys = (Object.keys(nextCompany) as Array<keyof CompanySettings>)
      .filter((key) => nextCompany[key] !== company[key]);
    const mergedCompany = { ...previousCompany };
    for (const key of changedKeys) mergedCompany[key] = nextCompany[key] as never;
    if (!changedKeys.length) return;
    companyRef.current = mergedCompany;
    try {
      await commitAuditedStorageBatch(
        { [STORAGE_KEYS.company]: mergedCompany },
        'به‌روزرسانی تنظیمات شرکت', 'تنظیمات شرکت', 'تغییر اطلاعات و گزینه‌های شرکت',
      );
      setCompany(mergedCompany);
    } catch (error) {
      if (companyRef.current === mergedCompany) companyRef.current = previousCompany;
      showToast(`تنظیمات شرکت ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
    }
  };

  const handleSaveFilterPresets = async (nextPresets: SavedInvoiceFilterPreset[]) => {
    try {
      await commitAuditedStorageBatch(
        { [STORAGE_KEYS.filterPresets]: nextPresets },
        'ذخیرهٔ فیلترهای فاکتور', 'فاکتورها', `${toPersianDigits(nextPresets.length)} فیلتر ذخیره‌شده`,
      );
      setSavedFilterPresets(nextPresets);
    } catch (error) {
      showToast(`فیلترهای فاکتور ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
    }
  };

  const handleDeleteSnapshot = async (id: string) => {
    const target = snapshots.find((snapshot) => snapshot.id === id);
    if (!target) return;
    const nextSnapshots = snapshots.filter((snapshot) => snapshot.id !== id);
    try {
      await commitAuditedStorageBatch(
        {}, 'حذف اسنپ‌شات محلی', 'بازیابی و نسخهٔ پشتیبان', target.label,
        undefined, [], {}, { [STORAGE_KEYS.snapshots]: nextSnapshots },
      );
      setSnapshots(nextSnapshots);
      showToast('اسنپ‌شات حذف شد.');
    } catch (error) {
      showToast(`حذف اسنپ‌شات ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
    }
  };

  const handleSelectiveReset = async (scope: 'invoices' | 'journals' | 'settings') => {
    try {
      if (scope === 'invoices') {
        await commitAuditedStorageBatch(
          { [STORAGE_KEYS.invoices]: INITIAL_INVOICES, [STORAGE_KEYS.pinnedInvoices]: [] },
          'بازنشانی انتخابی فاکتورها', 'تنظیمات بازنشانی', 'فاکتورها و سنجاق‌های فاکتور',
        );
        setInvoices(INITIAL_INVOICES);
        setPinnedInvoices([]);
        showToast('بخش فاکتورها به داده‌های نمونه بازنشانی شد.');
      } else if (scope === 'journals') {
        await commitAuditedStorageBatch(
          { [STORAGE_KEYS.journals]: INITIAL_JOURNAL_ENTRIES, [STORAGE_KEYS.voucherTemplates]: INITIAL_VOUCHER_TEMPLATES },
          'بازنشانی انتخابی اسناد', 'تنظیمات بازنشانی', 'اسناد و قالب‌های سند',
        );
        setJournals(INITIAL_JOURNAL_ENTRIES);
        setVoucherTemplates(INITIAL_VOUCHER_TEMPLATES);
        showToast('بخش اسناد حسابداری بازنشانی شد.');
      } else {
        await commitAuditedStorageBatch(
          { [STORAGE_KEYS.company]: DEFAULT_COMPANY_SETTINGS, [STORAGE_KEYS.invoiceSettings]: DEFAULT_INVOICE_SETTINGS },
          'بازنشانی انتخابی تنظیمات شرکت و فاکتور', 'تنظیمات بازنشانی', 'تنظیمات شرکت و فاکتور',
          undefined, [], {}, { [STORAGE_KEYS.userPrefs]: DEFAULT_USER_PREFERENCES },
        );
        setCompany(DEFAULT_COMPANY_SETTINGS);
        setInvoiceSettings(DEFAULT_INVOICE_SETTINGS);
        setUserPrefs(DEFAULT_USER_PREFERENCES);
        showToast('تنظیمات شرکت، کاربر و فاکتور بازنشانی شد.');
      }
      playAudioCue('click', audioEnabled);
    } catch (error) {
      showToast(`بازنشانی انجام نشد و داده‌ها تغییر نکردند: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
    }
  };

  const handleResetDemo = async () => {
    try {
      await auditCommitQueueRef.current;
      await Promise.all([...domainCommitQueue.current.values()].map((commit) => commit.catch(() => undefined)));
      await peerOperationApplyQueueRef.current;
      closeAllPeerConnections();
      await clearLocalFirstDatabase();
      await clearIndexedDbVault();
      await clearPeerOperationJournal();
      resetAllDemoData();
    } catch (error) {
      showToast(`بازنشانی کامل نشد؛ برنامه برای جلوگیری از نمایش وضعیت نیمه‌پاک‌شده تغییر نکرد: ${error instanceof Error ? error.message : 'خطای پاک‌سازی پایگاه داده'}`);
      return;
    }
    setJournals(INITIAL_JOURNAL_ENTRIES);
    setInvoices(INITIAL_INVOICES);
    setCheques(INITIAL_CHEQUES);
    setAssets(INITIAL_ASSETS);
    setInventory(INITIAL_INVENTORY);
    setPurchaseOrders([]);
    setLockedFiscalYears([]);
    setFifoLayers(seedInitialFifoLayers(INITIAL_INVENTORY));
    setMovements(INITIAL_MOVEMENTS);
    setBankTxs(INITIAL_BANK_TXS);
    setCurrencies(DEFAULT_CURRENCY_RATES);
    setParties(INITIAL_PARTIES);
    setOperators(INITIAL_OPERATORS);
    setSnapshots([]);
    setAiModels(DEFAULT_AI_MODELS);
    setVoucherTemplates(INITIAL_VOUCHER_TEMPLATES);
    setPettyCash(INITIAL_PETTY_CASH);
    setRecurringVouchers(INITIAL_RECURRING_VOUCHERS);
    setBankLoans(INITIAL_BANK_LOANS);
    setDyeLots(INITIAL_DYE_LOTS);
    setWarehouseSlips(INITIAL_WAREHOUSE_SLIPS);
    setBomFormulas(INITIAL_BOM_FORMULAS);
    setInstallments(INITIAL_INSTALLMENT_PLANS);
    setPinnedInvoices([]);
    setAccounts(INITIAL_ACCOUNTS);
    setEmployees(INITIAL_EMPLOYEES);
    setCostCenters(INITIAL_COST_CENTERS);
    setSubcontractJobs(INITIAL_SUBCONTRACT_JOBS);
    setImportDossiers(INITIAL_IMPORT_DOSSIERS);
    setOfflineQueue(INITIAL_OFFLINE_QUEUE);
    setCompany(DEFAULT_COMPANY_SETTINGS);
    setInvoiceSettings(DEFAULT_INVOICE_SETTINGS);
    setUserPrefs(DEFAULT_USER_PREFERENCES);
    setSavedFilterPresets(DEFAULT_INVOICE_FILTER_PRESETS);
    setAuditLogs(INITIAL_AUDIT_LOGS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setThemeMode('light');
    playAudioCue('success', audioEnabled);
    showToast('تمام داده‌های برنامه و حافظه IndexedDB به حالت استاندارد بازنشانی شد.');
  };

  const handleFinalizeAllDrafts = async (): Promise<number> => {
    if (!userPrefs.permissions.canFinalizeVoucher) {
      showToast('شما مجوز قطعی‌سازی دسته‌ای اسناد را ندارید.');
      return 0;
    }
    const eligible = journals.filter((j) => j.status === 'پیش‌نویس' && j.debit === j.credit);
    if (eligible.length === 0) return 0;
    const undoSnap: UndoPayload = { label: 'قطعی‌سازی دسته‌ای اسناد', journals };
    const nextJournals = journals.map((j) =>
      j.status === 'پیش‌نویس' && j.debit === j.credit ? { ...j, status: 'قطعی' as const } : j
    );
    try {
      await commitAuditedStorageBatch(
        { [STORAGE_KEYS.journals]: nextJournals },
        'قطعی‌سازی دسته‌ای اسناد',
        'دستیار هوشمند',
        `${toPersianDigits(eligible.length)} سند تراز قطعی شد.`,
      );
    } catch (error) {
      showToast(`قطعی‌سازی اسناد ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
      return 0;
    }
    setJournals(nextJournals);
    playAudioCue('success', audioEnabled);
    showToast(`${toPersianDigits(eligible.length)} سند تراز قطعی شد.`, undoSnap);
    return eligible.length;
  };

  const handleRenumberJournals = async () => {
    if (!userPrefs.permissions.canFinalizeVoucher && !userPrefs.permissions.canManageSettings) {
      showToast('شما مجوز مرتب‌سازی و شماره‌گذاری مجدد اسناد را ندارید.'); return;
    }
    const sorted = [...journals].sort((a, b) => a.date.localeCompare(b.date));
    const nextJournals = sorted.map((j, idx) => ({ ...j, docNumber: `DOC-1404-${String(501 + idx).padStart(4, '0')}` }));
    try { await commitAuditedStorageBatch(
        { [STORAGE_KEYS.journals]: nextJournals },
        'مرتب‌سازی و شماره‌گذاری اسناد',
        'حسابرسی و کنترل',
        'عطف اسناد بر اساس تاریخ مجدداً شماره‌گذاری شد.',
      ); }
    catch (error) { showToast(`شماره‌گذاری مجدد اسناد انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
    setJournals(nextJournals);
    playAudioCue('success', audioEnabled);
    showToast('تمام اسناد حسابداری به ترتیب تاریخ مرتب و شماره‌گذاری شد.');
  };

  const handleCreatePurchaseOrder = async (input: {
    orderNumber: string;
    supplierPartyId: string;
    lines: Array<{ inventoryItemId: string; quantity: number; estimatedUnitCost: number }>;
    notes: string;
  }) => {
    if (!userPrefs.permissions.canEditInventory) {
      showToast('شما مجوز ایجاد سفارش خرید را ندارید.');
      return false;
    }
    if (purchaseOrders.some((order) => order.orderNumber.trim().toLocaleLowerCase() === input.orderNumber.trim().toLocaleLowerCase())) {
      showToast('شماره سفارش خرید تکراری است.');
      return false;
    }
    const supplier = parties.find((party) => party.id === input.supplierPartyId);
    if (!supplier) {
      showToast('تأمین‌کننده انتخاب‌شده پیدا نشد.');
      return false;
    }
    try {
      const order = buildPurchaseOrder(inventory, input.lines, {
        id: `po-${crypto.randomUUID()}`,
        orderNumber: input.orderNumber,
        supplierName: supplier.name,
        supplierPartyId: supplier.id,
        createdAt: new Date().toISOString(),
        notes: input.notes,
      });
      const nextOrders = [order, ...purchaseOrders];
      await commitAuditedStorageBatch({ [STORAGE_KEYS.purchaseOrders]: nextOrders }, 'ایجاد سفارش خرید', 'تدارکات', `${order.orderNumber} · ${supplier.name} · ${toPersianDigits(order.lines.length)} قلم`);
      setPurchaseOrders(nextOrders);
      
      showToast(`سفارش خرید ${order.orderNumber} به‌صورت پیش‌نویس ثبت شد؛ هنوز موجودی یا بدهی ایجاد نشده است.`);
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'ایجاد سفارش خرید ناموفق بود.');
      return false;
    }
  };

  const handleApprovePurchaseOrder = async (orderId: string) => {
    if (!userPrefs.permissions.canEditInventory) {
      showToast('شما مجوز تأیید سفارش خرید را ندارید.');
      return;
    }
    const order = purchaseOrders.find((candidate) => candidate.id === orderId);
    if (!order) { showToast('سفارش خرید پیدا نشد.'); return; }
    try {
      const updated = approvePurchaseOrder(order, new Date().toISOString());
      const nextOrders = purchaseOrders.map((candidate) => candidate.id === orderId ? updated : candidate);
      await commitAuditedStorageBatch({ [STORAGE_KEYS.purchaseOrders]: nextOrders }, 'تأیید سفارش خرید', 'تدارکات', orderId);
      setPurchaseOrders(nextOrders);
      
      showToast('سفارش خرید تأیید شد؛ هنوز بدهی حسابداری ایجاد نشده است.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تأیید سفارش ناموفق بود.');
    }
  };

  const handleOrderPurchaseOrder = async (orderId: string, expectedDate: string) => {
    if (!userPrefs.permissions.canEditInventory) {
      showToast('شما مجوز سفارش‌گذاری را ندارید.');
      return;
    }
    const order = purchaseOrders.find((candidate) => candidate.id === orderId);
    if (!order) { showToast('سفارش خرید پیدا نشد.'); return; }
    try {
      const updated = markPurchaseOrderOrdered(order, new Date().toISOString(), expectedDate || undefined);
      const nextOrders = purchaseOrders.map((candidate) => candidate.id === orderId ? updated : candidate);
      await commitAuditedStorageBatch({ [STORAGE_KEYS.purchaseOrders]: nextOrders }, 'ارسال سفارش خرید به تأمین‌کننده', 'تدارکات', orderId);
      setPurchaseOrders(nextOrders);
      
      showToast('وضعیت سفارش به سفارش‌گذاری‌شده تغییر کرد.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'سفارش‌گذاری ناموفق بود.');
    }
  };

  const handleCancelPurchaseOrder = async (orderId: string) => {
    if (!userPrefs.permissions.canEditInventory) {
      showToast('شما مجوز لغو سفارش خرید را ندارید.');
      return;
    }
    const order = purchaseOrders.find((candidate) => candidate.id === orderId);
    if (!order) { showToast('سفارش خرید پیدا نشد.'); return; }
    try {
      const updated = cancelPurchaseOrder(order);
      const nextOrders = purchaseOrders.map((candidate) => candidate.id === orderId ? updated : candidate);
      await commitAuditedStorageBatch({ [STORAGE_KEYS.purchaseOrders]: nextOrders }, 'لغو سفارش خرید', 'تدارکات', orderId);
      setPurchaseOrders(nextOrders);
      
      showToast('سفارش خرید لغو شد؛ رسیدهای ثبت‌شده قابل لغو خودکار نیستند.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'لغو سفارش ناموفق بود.');
    }
  };

  const handleReceivePurchaseOrder = async (input: {
    orderId: string;
    inventoryItemId: string;
    quantity: number;
    unitCost: number;
    receivedDate: string;
    referenceDoc: string;
  }) => {
    if (!userPrefs.permissions.canEditInventory) throw new Error('شما مجوز دریافت کالا را ندارید.');
    if (isFiscalYearLocked(input.receivedDate)) {
      throw new Error('تاریخ رسید در دوره مالی قفل‌شده قرار دارد؛ دریافت کالا متوقف شد.');
    }
    const order = purchaseOrders.find((candidate) => candidate.id === input.orderId);
    if (!order) throw new Error('سفارش خرید پیدا نشد.');
    const normalizedReference = input.referenceDoc.trim().toLocaleLowerCase();
    const supplierIdentity = order.supplierPartyId
      ? `party:${order.supplierPartyId.trim()}`
      : `name:${order.supplierName.trim().toLocaleLowerCase()}`;
    const duplicateReference = purchaseOrders.some((candidate) => {
      const candidateSupplierIdentity = candidate.supplierPartyId
        ? `party:${candidate.supplierPartyId.trim()}`
        : `name:${candidate.supplierName.trim().toLocaleLowerCase()}`;
      return candidateSupplierIdentity === supplierIdentity &&
        (candidate.receipts ?? []).some((receipt) =>
          receipt.referenceDoc.trim().toLocaleLowerCase() === normalizedReference
        );
    });
    if (duplicateReference) {
      throw new Error('این شماره رسید قبلاً برای همین تأمین‌کننده ثبت شده است؛ برای جلوگیری از ورود دوباره موجودی، ثبت متوقف شد.');
    }
    const plan = buildPurchaseOrderFifoReceiptPlan({
      order,
      inventory,
      fifoLayers,
      receiptId: `rcpt-${crypto.randomUUID()}`,
      inventoryItemId: input.inventoryItemId,
      quantity: input.quantity,
      unitCost: input.unitCost,
      receivedDate: input.receivedDate,
      referenceDoc: input.referenceDoc,
      isFiscalYearLocked,
    });
    if (!plan.ok) throw new Error(plan.message);
    const nextOrders = purchaseOrders.map((candidate) => candidate.id === order.id ? plan.order : candidate);
    const nextMovements = [plan.movement, ...movements];
    // Commit order, stock, central FIFO layers and warehouse movement together.
    await commitAuditedStorageBatch(
      {
        [STORAGE_KEYS.purchaseOrders]: nextOrders,
        [STORAGE_KEYS.inventory]: plan.inventory,
        [STORAGE_KEYS.fifoLayers]: plan.fifoLayers,
        [STORAGE_KEYS.movements]: nextMovements,
      },
      'دریافت مرحله‌ای سفارش خرید و ثبت FIFO',
      'تدارکات و انبار',
      `${order.orderNumber} · ${input.referenceDoc} · ${toPersianDigits(input.quantity)} واحد`,
    );
    setPurchaseOrders(nextOrders);
    setInventory(plan.inventory);
    setFifoLayers(plan.fifoLayers);
    setMovements(nextMovements);
    showToast(`رسید ${input.referenceDoc} ثبت شد؛ موجودی و FIFO به‌روزرسانی شدند. بدهی فقط با فاکتور خرید تأییدشده ایجاد می‌شود.`);
  };

  const selectedModelId = userPrefs.selectedLocalModelId ?? aiModels[0]?.id ?? 'qwen-2.5-7b-fin';

  // Do not expose editable accounting workspaces until IndexedDB recovery has
  // compared the local copies and registered any unresolved conflicts.
  if (!idbReady) {
    return (
      <div dir="rtl" role="status" aria-live="polite" className="min-h-screen grid place-items-center bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface p-6">
        <div className="text-center">
          <div className="text-sm font-bold">در حال بررسی و بازیابی اطلاعات محلی…</div>
          <p className="mt-2 text-xs opacity-70">تا پایان بررسی نسخه‌های localStorage و IndexedDB، فضای ثبت اطلاعات غیرفعال است.</p>
        </div>
      </div>
    );
  }

  if (backupRestoreRecoveryBlocked) {
    return (
      <div dir="rtl" className="min-h-screen grid place-items-center bg-light-surface dark:bg-dark-surface p-6">
        <section role="alert" aria-live="assertive" className="w-full max-w-xl rounded-xl border border-red-500/50 bg-red-50 dark:bg-red-950/30 p-5 text-red-950 dark:text-red-100">
          <p className="font-bold text-sm">بازیابی خودکار اطلاعات محلی ناموفق بود</p>
          <p className="mt-2 text-sm leading-7">بازیابی اطلاعات متوقف شد. ژورنال بازیابی حفظ شده و هیچ نسخهٔ دیگری به‌صورت خودکار جایگزین نمی‌شود.</p>
          <p className="mt-2 text-xs leading-6">{storageRecoveryError}</p>
          <p className="mt-3 text-xs opacity-80">پس از رفع علت خطا، برنامه را دوباره بارگذاری کنید تا بازیابی امن دوباره تلاش شود.</p>
        </section>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className={`warehouse-app-shell relative isolate min-h-screen w-full overflow-x-clip flex flex-col justify-between text-light-on-surface dark:text-dark-on-surface ${
        userPrefs.privacyBlur ? 'privacy-blur-active' : ''
      } ${userPrefs.tableDensity === 'compact' ? 'density-compact' : ''} ${
        userPrefs.renderQuality === 'max_performance' ? 'render-performance' : ''
      }`}
    >
      <BackgroundScene />

      {!zenTableMode ? (
        <HeaderBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          themeMode={themeMode}
          onCycleThemeMode={handleCycleThemeMode}
          role={role}
          onChangeRole={handleChangeRole}
          operatorName={userPrefs.displayName}
          operatorPhotoUrl={userPrefs.profilePhotoDataUrl}
          fiscalYear={company.fiscalYear}
          companyName={company.companyName}
          currencyUnit={userPrefs.currencyUnit}
          onToggleCurrencyUnit={() =>
            setUserPrefs((prev) => ({
              ...prev,
              currencyUnit: prev.currencyUnit === 'IRR' ? 'IRT' : 'IRR',
            }))
          }
          tableDensity={userPrefs.tableDensity}
          onToggleTableDensity={() =>
            setUserPrefs((prev) => ({
              ...prev,
              tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
            }))
          }
          privacyBlur={userPrefs.privacyBlur}
          onTogglePrivacyBlur={() =>
            setUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }))
          }
          audioEnabled={audioEnabled}
          onToggleAudio={() =>
            setUserPrefs((prev) => ({
              ...prev,
              audioFeedbackEnabled: prev.audioFeedbackEnabled === false,
            }))
          }
          topBarPrefs={userPrefs.topBarPrefs}
          compactHeaderNav={compactHeaderNav}
          showAllModules={Boolean(userPrefs.showAllModules)}
          onToggleShowAllModules={() => {
            const nextShowAll = !Boolean(userPrefs.showAllModules);
            setUserPrefs((prev) => ({ ...prev, showAllModules: nextShowAll }));
            if (!nextShowAll && !isTabAllowedForRole(activeTab, role, false)) {
              setActiveTab('overview');
            }
          }}
          pendingOfflineCount={pendingPeerDeliveries}
          notifications={notifications}
          onMarkAllRead={async () => {
            if (notifications.every((notification) => notification.read)) return;
            const nextNotifications = notifications.map((notification) => ({ ...notification, read: true }));
            try {
              await commitAuditedStorageBatch(
                { [STORAGE_KEYS.notifications]: nextNotifications },
                'خواندن همهٔ اعلان‌ها', 'اعلان‌ها', `${toPersianDigits(nextNotifications.length)} اعلان`,
              );
              setNotifications(nextNotifications);
            } catch (error) {
              showToast(`وضعیت اعلان‌ها ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
            }
          }}
          onOpenQuickSearch={() => setQuickSearchOpen(true)}
          onOpenActionPalette={() => setActionPaletteOpen(true)}
          onOpenOfflineGuide={() => setOfflineGuideOpen(true)}
          onOpenOfflineQueue={() => setOfflineQueueOpen(true)}
          onToggleZenMode={() => setZenTableMode((v) => !v)}
          onOpenSettings={() => {
            setSettingsInitialTab('profile');
            setSettingsModalOpen(true);
          }}
          onOpenAuditLog={() => setAuditLogOpen(true)}
          onOpenCalculator={() => setCalculatorOpen((v) => !v)}
          onOpenTimeMachine={() => setTimeMachineOpen(true)}
          onOpenSystemHealth={() => setSystemHealthOpen(true)}
          onOpenShortcutHelp={() => setShortcutHelpOpen(true)}
          onOpenOnboarding={() => setOnboardingOpen(true)}
          onOpenMobileQuickEntry={() => setMobileQuickEntryOpen(true)}
          onLockSession={() => setSessionLocked(true)}
          onOpenAi={() => setAiAssistantOpen(true)}
          navLayoutMode={navLayoutMode}
          onToggleNavLayoutMode={toggleNavLayoutMode}
          fullWidthMode={fullWidthMode}
          onToggleFullWidthMode={toggleFullWidthMode}
          fontScale={fontScale}
          onChangeFontScale={setFontScale}
          highContrast={highContrast}
          onToggleHighContrast={() => setHighContrast((v) => !v)}
        />
      ) : (
        <div className="sticky top-2 z-40 mx-auto my-2 px-4 py-1.5 rounded-full bg-slate-900/90 dark:bg-slate-100/90 text-white dark:text-slate-900 shadow-xl backdrop-blur-md flex items-center gap-3 text-[11.5px] font-semibold no-print">
          <span className="material-symbols-outlined text-[16px]">fullscreen</span>
          <span>حالت تمرکز روی داده‌ها فعال است</span>
          <button
            type="button"
            onClick={() => setZenTableMode(false)}
            className="px-2.5 py-0.5 rounded-full bg-light-primary text-white text-[11px] font-bold cursor-pointer"
          >
            خروج از حالت تمرکز (Alt+F)
          </button>
        </div>
      )}

      <div className={`relative flex-1 w-full ${fullWidthMode ? 'max-w-none' : 'max-w-[1600px]'} mx-auto ${!zenTableMode && navLayoutMode === 'rail' ? 'lg:flex lg:items-start lg:gap-3 lg:px-4' : ''}`}>
        {!zenTableMode && navLayoutMode === 'rail' && (
          <DesktopSidebar
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onOpenSettings={() => {
              setSettingsInitialTab('profile');
              setSettingsModalOpen(true);
            }}
            role={role}
            showAllModules={Boolean(userPrefs.showAllModules)}
            onToggleShowAllModules={() => {
              const nextShowAll = !Boolean(userPrefs.showAllModules);
              setUserPrefs((prev) => ({ ...prev, showAllModules: nextShowAll }));
              if (!nextShowAll && !isTabAllowedForRole(activeTab, role, false)) {
                setActiveTab('overview');
              }
            }}
            pinned={sidebarPinned}
            onTogglePinned={toggleSidebarPinned}
            onSwitchToTopbar={toggleNavLayoutMode}
            pinnedModules={pinnedModules}
            onTogglePinModule={togglePinModule}
            badges={sidebarBadges}
            onQuickNewInvoice={() => handleRunShortcutAction('new_sale')}
            onQuickNewJournal={() => handleRunShortcutAction('new_journal')}
            onQuickReconcile={() => setReconcileOpen(true)}
          />
        )}
      <main className={`relative flex-1 ${!zenTableMode && navLayoutMode === 'rail' ? 'px-3 sm:px-4 lg:px-0' : 'px-3 sm:px-4'} pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] md:pb-24 pt-1 ${fullWidthMode ? 'max-w-none' : 'max-w-[1600px]'} w-full mx-auto min-w-0 no-print`}>
        {storageRecoveryError && (
          <section role="alert" aria-live="assertive" className="mb-3 rounded-xl border border-red-500/50 bg-red-50 dark:bg-red-950/30 p-3 text-red-950 dark:text-red-100">
            <p className="font-bold text-sm">بررسی مخزن پایدار ناموفق بود</p>
            <p className="text-xs mt-1 leading-6">{storageRecoveryError}</p>
          </section>
        )}
        {storageRecoveryConflicts.length > 0 && (
          <section role="alert" className="mb-3 rounded-xl border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-amber-950 dark:text-amber-100">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-bold text-sm">اختلاف در نسخه‌های ذخیره‌سازی شناسایی شد</p>
                <p className="text-xs mt-1 leading-6">
                  برای {toPersianDigits(storageRecoveryConflicts.length)} بخش، نسخهٔ مرورگر و نسخهٔ پشتیبان متفاوت‌اند.
                  هیچ‌کدام خودکار جایگزین نشده‌اند. تا تهیه و بررسی بستهٔ بازیابی، داده‌های این بخش‌ها را ویرایش نکنید.
                </p>
                <p className="text-[11px] mt-1 opacity-80 break-words">
                  کلیدها: {storageRecoveryConflicts.map((key) => Object.entries(STORAGE_KEYS).find(([, value]) => value === key)?.[0] ?? key).join('، ')}
                </p>
              </div>
              <button type="button" onClick={handleExportStorageRecoveryBundle} className="shrink-0 rounded-lg bg-amber-700 px-3 py-2 text-xs font-bold text-white hover:bg-amber-800">
                دریافت بستهٔ بازیابی
              </button>
            </div>
          </section>
        )}
        {/* Desktop Recent Workspace Tabs Strip (with Alt+1..5 & Pin toggle) */}
        {!zenTableMode && recentTabs.length > 1 && (
          <div className="hidden lg:flex items-center gap-1.5 mb-2.5 text-[11px] no-print flex-wrap">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant font-semibold shrink-0">
              اخیر:
            </span>
            {recentTabs.map((rt, idx) => {
              const meta = [...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS].find((x) => x.id === rt);
              if (!meta) return null;
              const isCurr = activeTab === rt;
              const isPinnedMod = pinnedModules.includes(rt);
              return (
                <div
                  key={rt}
                  className={`inline-flex items-center gap-0.5 rounded-full border transition-colors ${
                    isCurr
                      ? 'bg-light-primary/10 border-light-primary/35 text-light-primary dark:text-dark-primary font-bold'
                      : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <button
                    type="button"
                    title={`میان‌بر Alt+${idx + 1}`}
                    onClick={() => handleSelectTab(rt)}
                    className="inline-flex items-center gap-1 ps-2.5 pe-1 py-1 cursor-pointer whitespace-nowrap"
                  >
                    <kbd dir="ltr" className="text-[9px] font-mono opacity-60 px-1 rounded bg-black/5 dark:bg-white/10">
                      {idx + 1}
                    </kbd>
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">{meta.icon}</span>
                    <span>{meta.label}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={isPinnedMod ? `برداشتن سنجاق ${meta.label}` : `سنجاق کردن ${meta.label}`}
                    title={isPinnedMod ? 'حذف از سنجاق‌شده‌ها' : 'سنجاق در نوار کناری'}
                    onClick={() => togglePinModule(rt)}
                    className={`p-0.5 cursor-pointer transition-colors ${
                      isPinnedMod ? 'text-amber-500' : 'opacity-45 hover:opacity-100'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[12px]">
                      {isPinnedMod ? 'star' : 'star_outline'}
                    </span>
                  </button>
                  {recentTabs.length > 1 && (
                    <button
                      type="button"
                      aria-label={`بستن تب ${meta.label}`}
                      onClick={() => setRecentTabs((prev) => prev.filter((x) => x !== rt))}
                      className="pe-2 py-1 opacity-65 hover:opacity-100 cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
            <span className="text-[10px] text-light-on-surface-variant/65 ms-auto hidden xl:inline" dir="ltr">
              Alt + 1..5
            </span>
          </div>
        )}
        {activeTab === 'overview' && (
          <OverviewWorkspace
            role={role}
            currencyUnit={userPrefs.currencyUnit}
            journals={journals}
            invoices={invoices}
            cheques={cheques}
            bankTxs={bankTxs}
            inventory={inventory}
            assets={assets}
            purchaseOrders={purchaseOrders}
            parties={parties}
            onNavigateTab={handleSelectTab}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onOpenNewJournal={() => {
              if (!userPrefs.permissions.canCreateVoucher) {
                showToast('شما مجوز ثبت سند جدید را ندارید.');
                return;
              }
              setEditingJournal(null);
              setJournalPrefill(null);
              setNewJournalModalOpen(true);
            }}
            onOpenReconcile={() => setReconcileOpen(true)}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerWorkspace
            journals={journals}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            templates={voucherTemplates}
            onAddTemplate={async (tpl) => {
              const nextTemplates = [tpl, ...voucherTemplates];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.voucherTemplates]: nextTemplates }, 'ثبت الگوی سند', 'الگوهای حسابداری', tpl.label); }
              catch (error) { showToast(`ذخیره الگوی سند انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setVoucherTemplates(nextTemplates);
              playAudioCue('success', audioEnabled);
              showToast(`الگوی سند «${tpl.label}» ذخیره شد.`);
            }}
            onDeleteTemplate={async (id) => {
              const target = voucherTemplates.find((template) => template.id === id);
              if (!target) return;
              const nextTemplates = voucherTemplates.filter((t) => t.id !== id);
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.voucherTemplates]: nextTemplates }, 'حذف الگوی سند', 'الگوهای حسابداری', target.label); }
              catch (error) { showToast(`حذف الگوی سند انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setVoucherTemplates(nextTemplates);
              showToast('الگوی سند حذف شد.');
            }}
            onFinalizeJournal={async (id) => {
              const undoSnap: UndoPayload = { label: 'قطعی‌سازی سند', journals };
              const nextJournals = journals.map((j) => j.id === id ? { ...j, status: 'قطعی' as const } : j);
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJournals },
                   'قطعی‌سازی سند',
                   'اسناد',
                   `سند ${id} قطعی شد.`,
                 );
               }
              catch (error) { showToast(`قطعی‌سازی سند انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              playAudioCue('success', audioEnabled);
              showToast('سند حسابداری با موفقیت قطعی شد.', undoSnap);
            }}
            onOpenNewJournal={(tpl) => {
              setEditingJournal(null);
              setJournalPrefill(tpl ?? null);
              setNewJournalModalOpen(true);
            }}
            onEditJournal={(entry) => {
              setJournalPrefill(null);
              setEditingJournal(entry);
              setNewJournalModalOpen(true);
            }}
            onReverseJournal={handleReverseJournal}
            onPrintJournal={(entry) => setPrintTarget({ journal: entry })}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onBulkImportJournals={async (entries) => {
              if (!userPrefs.permissions.canCreateVoucher) { showToast('شما مجوز ورود گروهی اسناد حسابداری را ندارید.'); return false; }
              const undoSnap: UndoPayload = { label: 'ورود گروهی اسناد', journals };
              const nextJ = [...entries, ...journals];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJ },
                   'ورود گروهی اکسل/CSV اسناد',
                   'اسناد',
                   `${toPersianDigits(entries.length)} سند وارد شد.`,
                 );
               }
              catch (error) { showToast(`ورود گروهی اسناد انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return false; }
              setJournals(nextJ);

              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(entries.length)} سند حسابداری با موفقیت وارد شد.`, undoSnap);
              return true;
            }}
          />
        )}

        {activeTab === 'invoices' && (
          <InvoicesWorkspace
            invoices={invoices}
            inventory={inventory}
            purchaseOrders={purchaseOrders}
            parties={parties}
            costCenters={costCenters}
            currencies={currencies}
            company={company}
            currencyUnit={userPrefs.currencyUnit}
            invoiceSettings={invoiceSettings}
            onChangeUnitDisplayMode={(unitDisplayMode) =>
              handleUpdateInvoiceSettings({ ...invoiceSettings, unitDisplayMode })
            }
            permissions={userPrefs.permissions}
            savedPresets={savedFilterPresets}
            onSavePresets={handleSaveFilterPresets}
            pinnedIds={pinnedInvoices}
            onTogglePin={async (id) => {
              const nextPinned = pinnedInvoices.includes(id) ? pinnedInvoices.filter((p) => p !== id) : [...pinnedInvoices, id];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.pinnedInvoices]: nextPinned }, 'تغییر فاکتورهای سنجاق‌شده', 'فاکتورها', id); }
              catch (error) { showToast(`تغییر سنجاق فاکتور ذخیره نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setPinnedInvoices(nextPinned);
            }}
            openComposerSignal={invoiceComposerSignal}
            composerSignalType={invoiceComposerTypeSignal}
            onNotify={showToast}
            onAddInvoice={(inv) => issueInvoiceWithAccounting(inv)}
            onLinkPurchaseInvoiceToOrder={async (invoiceId, orderId) => {
              const invoice = invoices.find((candidate) => candidate.id === invoiceId);
              const order = purchaseOrders.find((candidate) => candidate.id === orderId);
              if (!invoice || !order) { showToast('فاکتور یا سفارش خرید پیدا نشد.'); return false; }
              const supplierParty = parties.find((party) =>
                (party.code && party.code === invoice.partyCode) || party.name.trim() === invoice.partyName.trim()
              );
              try {
                const linked = linkPurchaseInvoiceToOrder({
                  order, invoice, existingInvoices: invoices, supplierParty,
                });
                const nextInvoices = invoices.map((candidate) => candidate.id === invoiceId ? linked : candidate);
                await commitAuditedStorageBatch({ [STORAGE_KEYS.invoices]: nextInvoices }, 'تطبیق فاکتور خرید با سفارش', 'تدارکات و حساب‌های پرداختنی', `${invoice.invoiceNumber} ← ${order.orderNumber}`);
                setInvoices(nextInvoices);
                
                showToast('فاکتور خرید پس از تطبیق تأمین‌کننده و مقدار دریافت‌شده به سفارش متصل شد.');
                return true;
              } catch (error) {
                showToast(error instanceof Error ? error.message : 'تطبیق فاکتور خرید ناموفق بود.');
                return false;
              }
            }}
            onUpdateInvoiceStatus={async (id, status) => {
              const target = invoices.find((inv) => inv.id === id);
              if (status === 'ابطال‌شده' && target) {
                const voidBlockReason = getSingleInvoiceVoidBlockReason(target, isFiscalYearLocked, getTodayShamsi());
                if (voidBlockReason === 'stock-posted') {
                  showToast('ابطال مستقیم این فاکتور مجاز نیست؛ ثبت انبار/FIFO قبلاً انجام شده است. برای برگشت کالا از سند مرجوعی یا اصلاحی استفاده کنید.');
                  return;
                }
                if (voidBlockReason === 'locked-period') {
                  showToast('ابطال فاکتور به دلیل قفل بودن دوره مالی متوقف شد.');
                  return;
                }
                if (target.status !== 'ابطال‌شده') {
                  const nextInvoices = invoices.map((inv) => inv.id === id ? { ...inv, status } : inv);
                  const hasOriginalJournal = journals.some((entry) =>
                    entry.id.startsWith(`j-inv-${target.id}-`)
                  );
                  const hasExistingReversal = journals.some((entry) =>
                    entry.id.startsWith(`j-void-${target.id}-`) ||
                    entry.reference === `VOID-${target.invoiceNumber}`
                  );
                  if (!hasOriginalJournal || hasExistingReversal) {
                    showToast(!hasOriginalJournal
                      ? 'ابطال فاکتور متوقف شد؛ سند اصلی ثبت‌شدهٔ فاکتور پیدا نشد.'
                      : 'ابطال فاکتور متوقف شد؛ سند معکوس قبلی برای این فاکتور وجود دارد.');
                    return;
                  }
                  const reversal = buildInvoiceVoidReversalJournal({
                    invoice: target,
                    docNumber: generateNextDocNumber(journals),
                  });
                  if (hasOriginalJournal && !reversal) {
                    showToast('سند معکوس ساخته نشد؛ ابطال فاکتور متوقف شد تا تراز حسابداری تغییر نکند.');
                    return;
                  }
                  const nextJournals = reversal ? [reversal, ...journals] : journals;
                  if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices) ||
                      (reversal && hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals))) {
                    showToast('ابطال فاکتور به دلیل قفل بودن دوره مالی متوقف شد.');
                    return;
                  }
                  try {
                    await commitAuditedStorageBatch(
                      {
                        [STORAGE_KEYS.invoices]: nextInvoices,
                        [STORAGE_KEYS.journals]: nextJournals,
                      },
                      'ابطال فاکتور و ثبت سند معکوس',
                      'فاکتورها',
                      `فاکتور ${target.invoiceNumber} — سند معکوس ${reversal?.docNumber || 'بدون سند'}`,
                    );
                  } catch (error) {
                    showToast(error instanceof Error
                      ? `ابطال فاکتور ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}`
                      : 'ابطال فاکتور ذخیره نشد؛ هیچ تغییری اعمال نشد.');
                    return;
                  }
                  setInvoices(nextInvoices);
                  if (reversal) setJournals(nextJournals);

                  playAudioCue('success', audioEnabled);
                  showToast(`فاکتور ${target.invoiceNumber} با ثبت اتمی ابطال شد.`);
                  return;
                }
              }
              if (status === 'تسویه شده' && target) {
                const settlementVerb = target.invoiceType === 'purchase' || target.invoiceType === 'sale_return' ? 'پرداخت' : 'دریافت';
                const nextInvoices = invoices.map((inv) => inv.id === id ? { ...inv, status, paidAmount: inv.amount, creditAmount: 0 } : inv);
                const settlement = target.creditAmount > 0 ? buildInvoiceSettlementJournal({
                  invoice: target, cashIrr: 0, bankIrr: target.creditAmount, chequeIrr: 0,
                  docNumber: generateNextDocNumber(journals),
                }) : null;
                if (target.creditAmount > 0 && !settlement) { showToast('تسویه فاکتور متوقف شد؛ سند تسویه ساخته نشد و هیچ تغییری اعمال نشد.'); return; }
                const nextJournals = settlement ? [settlement, ...journals] : journals;
                if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices) ||
                    (settlement && hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals))) {
                  showToast('تسویه فاکتور به دلیل قفل بودن دوره مالی متوقف شد.'); return;
                }
                try {
                  await commitAuditedStorageBatch(
                    { [STORAGE_KEYS.invoices]: nextInvoices, [STORAGE_KEYS.journals]: nextJournals },
                    `تسویه فاکتور و ثبت سند ${settlementVerb}`,
                    'فاکتورها',
                    target.invoiceNumber,
                  );
                } catch (error) {
                  showToast(error instanceof Error ? `تسویه ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}` : 'تسویه ذخیره نشد؛ هیچ تغییری اعمال نشد.'); return;
                }
                setInvoices(nextInvoices); if (settlement) setJournals(nextJournals);

                playAudioCue('success', audioEnabled); showToast(`فاکتور ${target.invoiceNumber} با ثبت اتمی تسویه شد.`); return;
              }
              const nextInvoices = invoices.map((inv) => inv.id === id ? { ...inv, status, paidAmount: inv.paidAmount, creditAmount: inv.creditAmount } : inv);
              let nextJournals = journals;
              if (target) {
                const docNum = generateNextDocNumber(journals);
                if (status === 'تسویه شده' && target.creditAmount > 0) {
                  const stl = buildInvoiceSettlementJournal({ invoice: target, cashIrr: 0, bankIrr: target.creditAmount, chequeIrr: 0, docNumber: docNum });
                  if (stl) nextJournals = [stl, ...journals];
                } else if (status === 'ابطال‌شده' && target.status !== 'ابطال‌شده') {
                  const rev = buildInvoiceVoidReversalJournal({ invoice: target, docNumber: docNum });
                  if (rev) nextJournals = [rev, ...journals];
                }
              }
              const undoSnap: UndoPayload = {
                label: `تغییر وضعیت فاکتور به ${status}`,
                invoices,
                ...(nextJournals !== journals ? { journals } : {}),
              };
              if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices) ||
                  (nextJournals !== journals && hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals))) {
                showToast('تغییر وضعیت فاکتور به دلیل قفل بودن دوره مالی متوقف شد.'); return;
              }
              try { await commitAuditedStorageBatch(
                { [STORAGE_KEYS.invoices]: nextInvoices, ...(nextJournals !== journals ? { [STORAGE_KEYS.journals]: nextJournals } : {}) },
                'تغییر وضعیت فاکتور',
                'فاکتورها',
                `وضعیت فاکتور ${id} به ${status} تغییر یافت.`,
              ); }
              catch (error) { showToast(`تغییر وضعیت فاکتور ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setInvoices(nextInvoices);
              if (nextJournals !== journals) setJournals(nextJournals);

              playAudioCue('click', audioEnabled);
              showToast(`وضعیت فاکتور به «${status}» به‌روزرسانی شد.`, undoSnap);
            }}
            onBulkUpdateStatus={async (ids, status: InvoiceStatus) => {
              const idSet = new Set(ids);
              const targets = invoices.filter((inv) => idSet.has(inv.id));
              if (status === 'ابطال‌شده') {
                const voidBlockReason = getBulkInvoiceVoidBlockReason(targets, isFiscalYearLocked, getTodayShamsi());
                if (voidBlockReason === 'stock-posted') {
                  showToast('ابطال گروهی متوقف شد: حداقل یک فاکتور قبلاً در انبار/FIFO ثبت شده است؛ برای آن از سند مرجوعی یا اصلاحی استفاده کنید.');
                  return;
                }
                if (voidBlockReason === 'locked-period') {
                  showToast('ابطال گروهی به دلیل قفل بودن دوره مالی متوقف شد.');
                  return;
                }
                const pendingTargets = targets.filter((inv) => inv.status !== 'ابطال‌شده');
                const nextInvoices = invoices.map((inv) => idSet.has(inv.id) ? { ...inv, status } : inv);
                let seqOffset = 0;
                const reversals: JournalEntry[] = [];
                for (const inv of pendingTargets) {
                  const hasOriginalJournal = journals.some((entry) =>
                    entry.id.startsWith(`j-inv-${inv.id}-`)
                  );
                  const hasExistingReversal = journals.some((entry) =>
                    entry.id.startsWith(`j-void-${inv.id}-`) ||
                    entry.reference === `VOID-${inv.invoiceNumber}`
                  );
                  if (!hasOriginalJournal || hasExistingReversal) {
                    showToast(!hasOriginalJournal
                      ? `ابطال گروهی متوقف شد: سند اصلی فاکتور ${inv.invoiceNumber} پیدا نشد؛ هیچ تغییری اعمال نشد.`
                      : `ابطال گروهی متوقف شد: سند معکوس فاکتور ${inv.invoiceNumber} قبلاً ثبت شده؛ هیچ تغییری اعمال نشد.`);
                    return;
                  }
                  const reversal = buildInvoiceVoidReversalJournal({
                    invoice: inv,
                    docNumber: generateNextDocNumber(journals, seqOffset),
                  });
                  if (!reversal) {
                    showToast(`ابطال گروهی متوقف شد: سند معکوس فاکتور ${inv.invoiceNumber} ساخته نشد؛ هیچ تغییری اعمال نشد.`);
                    return;
                  }
                  reversals.push(reversal);
                  seqOffset += 1;
                }
                const nextJournals = reversals.length ? [...reversals, ...journals] : journals;
                if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices) ||
                    (reversals.length > 0 && hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals))) {
                  showToast('ابطال گروهی به دلیل قفل بودن دوره مالی متوقف شد.');
                  return;
                }
                try {
                  await commitAuditedStorageBatch(
                    {
                      [STORAGE_KEYS.invoices]: nextInvoices,
                      [STORAGE_KEYS.journals]: nextJournals,
                    },
                    'ابطال گروهی و ثبت اسناد معکوس',
                    'فاکتورها',
                    `${toPersianDigits(pendingTargets.length)} فاکتور — ${toPersianDigits(reversals.length)} سند معکوس`,
                  );
                } catch (error) {
                  showToast(error instanceof Error
                    ? `ابطال گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}`
                    : 'ابطال گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد.');
                  return;
                }
                setInvoices(nextInvoices);
                if (reversals.length) setJournals(nextJournals);

                playAudioCue('success', audioEnabled);
                showToast(`${toPersianDigits(pendingTargets.length)} فاکتور به‌صورت اتمی ابطال شد و ${toPersianDigits(reversals.length)} سند معکوس ثبت شد.`);
                return;
              }
              if (status === 'تسویه شده') {
                const nextInvoices = invoices.map((inv) => idSet.has(inv.id) ? { ...inv, status, paidAmount: inv.amount, creditAmount: 0 } : inv);
                const newEntries: JournalEntry[] = []; let seqOffset = 0;
                for (const inv of targets) {
                  if (inv.creditAmount <= 0) continue;
                  const settlement = buildInvoiceSettlementJournal({
                    invoice: inv, cashIrr: 0, bankIrr: inv.creditAmount, chequeIrr: 0,
                    docNumber: generateNextDocNumber(journals, seqOffset),
                  });
                  if (!settlement) { showToast(`تسویه گروهی متوقف شد: سند تسویه فاکتور ${inv.invoiceNumber} ساخته نشد؛ هیچ تغییری اعمال نشد.`); return; }
                  newEntries.push(settlement); seqOffset += 1;
                }
                const nextJournals = newEntries.length ? [...newEntries, ...journals] : journals;
                if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices) ||
                    (newEntries.length > 0 && hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals))) {
                  showToast('تسویه گروهی به دلیل قفل بودن دوره مالی متوقف شد.'); return;
                }
                try {
                  await commitAuditedStorageBatch(
                    { [STORAGE_KEYS.invoices]: nextInvoices, [STORAGE_KEYS.journals]: nextJournals },
                    'تسویه گروهی و ثبت اسناد تسویه',
                    'فاکتورها',
                    `${toPersianDigits(targets.length)} فاکتور — ${toPersianDigits(newEntries.length)} سند`,
                  );
                } catch (error) {
                  showToast(error instanceof Error ? `تسویه گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}` : 'تسویه گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد.'); return;
                }
                setInvoices(nextInvoices); if (newEntries.length) setJournals(nextJournals);

                playAudioCue('success', audioEnabled); showToast(`${toPersianDigits(targets.length)} فاکتور به‌صورت اتمی تسویه شد.`); return;
              }
              const undoSnap: UndoPayload = { label: `تغییر وضعیت گروهی فاکتورها`, invoices };
              const nextInvoices = invoices.map((inv) =>
                idSet.has(inv.id)
                  ? { ...inv, status, paidAmount: inv.paidAmount, creditAmount: inv.creditAmount }
                  : inv
              );
              try {
                await commitAuditedStorageBatch(
                  { [STORAGE_KEYS.invoices]: nextInvoices },
                  'تغییر وضعیت گروهی فاکتورها',
                  'فاکتورها',
                  `${toPersianDigits(ids.length)} فاکتور به ${status}`,
                );
              } catch (error) {
                showToast(`تغییر گروهی وضعیت فاکتورها ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
                return;
              }
              setInvoices(nextInvoices);
              
              playAudioCue('success', audioEnabled);
              showToast(`وضعیت ${toPersianDigits(ids.length)} فاکتور به «${status}» تغییر یافت.`, undoSnap);
            }}
            onMixedSettleInvoice={async (id, cashIrr, bankIrr, chequeIrr) => {
              const target = invoices.find((inv) => inv.id === id);
              if (!target) { showToast('فاکتور برای تسویه پیدا نشد.'); return; }
              const totalPaidNow = cashIrr + bankIrr + chequeIrr;
              if (!Number.isSafeInteger(totalPaidNow) || totalPaidNow <= 0 ||
                  [cashIrr, bankIrr, chequeIrr].some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
                showToast('مبلغ تسویه معتبر نیست؛ هیچ تغییری اعمال نشد.'); return;
              }
              const isOutgoingSettlement = target.invoiceType === 'purchase' || target.invoiceType === 'sale_return';
              if (totalPaidNow > target.creditAmount) { showToast(`مبلغ ${isOutgoingSettlement ? 'پرداختی' : 'دریافتی'} از مانده فاکتور بیشتر است؛ تسویه متوقف شد.`); return; }
              const newPaid = Math.min(target.amount, target.paidAmount + totalPaidNow);
              const newCredit = Math.max(0, target.amount - newPaid);
              const nextInvoices: InvoiceRecord[] = invoices.map((inv) => inv.id === id ? {
                ...inv, paidAmount: newPaid, creditAmount: newCredit,
                status: newCredit === 0 ? 'تسویه شده' as const : 'تایید شده' as const,
              } : inv);
              const settlement = buildInvoiceSettlementJournal({
                invoice: target, cashIrr, bankIrr, chequeIrr, docNumber: generateNextDocNumber(journals),
              });
              if (!settlement) { showToast('سند تسویه ساخته نشد؛ تسویه اعمال نشد.'); return; }
              const nextJournals = [settlement, ...journals];
              const nextCheques = chequeIrr > 0 ? [{
                id: `chk-mix-${Date.now()}`, chequeNumber: `CHK-${String(Date.now()).slice(-5)}`,
                party: target.partyName || 'مشتری', bank: 'بانک ملت', dueDate: getTodayShamsi(),
                amount: chequeIrr, type: isOutgoingSettlement ? 'پرداختنی' as const : 'دریافتنی' as const, status: 'در جریان' as const,
              }, ...cheques] : cheques;
              if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices) ||
                  hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals) ||
                  (chequeIrr > 0 && hasClosedPeriodMutation(STORAGE_KEYS.cheques, nextCheques))) {
                showToast('تسویه به دلیل قفل بودن دوره مالی متوقف شد.'); return;
              }
              try {
                await commitAuditedStorageBatch(
                  {
                    [STORAGE_KEYS.invoices]: nextInvoices, [STORAGE_KEYS.journals]: nextJournals,
                    ...(chequeIrr > 0 ? { [STORAGE_KEYS.cheques]: nextCheques } : {}),
                  },
                  `تسویه ترکیبی و ثبت سند ${isOutgoingSettlement ? 'پرداخت' : 'دریافت'}`,
                  'فاکتورها',
                  `${target.invoiceNumber} به مبلغ ${totalPaidNow} ریال`,
                );
              } catch (error) {
                showToast(error instanceof Error ? `تسویه ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}` : 'تسویه ذخیره نشد؛ هیچ تغییری اعمال نشد.'); return;
              }
              setInvoices(nextInvoices); setJournals(nextJournals); if (chequeIrr > 0) setCheques(nextCheques);


              playAudioCue('success', audioEnabled); showToast(`تسویه ترکیبی فاکتور ${target.invoiceNumber} به‌صورت اتمی ثبت شد.`);
            }}
            onConvertProformaToSale={(inv) => {
              const nextNum = generateNextInvoiceNumber(
                invoiceSettings.invoicePrefix,
                invoiceSettings.nextInvoiceSeq
              );
              const converted: InvoiceRecord = {
                ...inv,
                id: `inv-conv-${Date.now()}`,
                invoiceNumber: nextNum,
                invoiceType: 'sale',
                date: getTodayShamsi(),
                status: 'تایید شده',
                notes: `تبدیل‌شده از پیش‌فاکتور ${inv.invoiceNumber}`,
              };
              issueInvoiceWithAccounting(
                converted,
                `پیش‌فاکتور ${inv.invoiceNumber} به فاکتور رسمی ${nextNum} تبدیل و سند FIFO صادر شد.`
              );
            }}
            onCreateCorrectiveInvoice={async (inv) => {
              const nextNum = generateNextInvoiceNumber(
                invoiceSettings.invoicePrefix,
                invoiceSettings.nextInvoiceSeq
              );
              const corrective: InvoiceRecord = {
                ...inv,
                id: `inv-corr-${Date.now()}`,
                invoiceNumber: nextNum,
                isCorrective: true,
                referenceTaxId: inv.moadianTaxId || inv.invoiceNumber,
                date: getTodayShamsi(),
                status: 'پیش‌نویس',
                notes: `صورتحساب اصلاحی مودیان عطف به ${inv.invoiceNumber}`,
              };
              const nextInvoices = [corrective, ...invoices];
              const nextSettings = { ...invoiceSettings, nextInvoiceSeq: invoiceSettings.nextInvoiceSeq + 1 };
              try {
                await commitAuditedStorageBatch(
                  { [STORAGE_KEYS.invoices]: nextInvoices, [STORAGE_KEYS.invoiceSettings]: nextSettings },
                  'صدور صورتحساب اصلاحی مودیان',
                  'فاکتورها',
                  `${nextNum} عطف به ${inv.invoiceNumber}`,
                );
              } catch (error) {
                showToast(`صدور صورتحساب اصلاحی ذخیره نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`);
                return;
              }
              setInvoices(nextInvoices);
              setInvoiceSettings(nextSettings);
              
              playAudioCue('success', audioEnabled);
              showToast(`فاکتور اصلاحی ${nextNum} صادر شد.`);
            }}
            onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
            onSendToCustomer={(inv) => setSendCustomerInvoice(inv)}
            onOpenInvoiceSettings={() => {
              setSettingsInitialTab('invoice');
              setSettingsModalOpen(true);
            }}
          />
        )}

        {activeTab === 'inventory' && (
          <PurchaseOrdersWorkspace
            orders={purchaseOrders}
            inventory={inventory}
            parties={parties}
            permissions={userPrefs.permissions}
            onCreate={handleCreatePurchaseOrder}
            onApprove={handleApprovePurchaseOrder}
            onOrder={handleOrderPurchaseOrder}
            onCancel={handleCancelPurchaseOrder}
            onReceive={handleReceivePurchaseOrder}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryWorkspace
            items={inventory}
            movements={movements}
            invoices={invoices}
            fifoLayers={fifoLayers}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            onAddMovement={async ({ itemId, type, qty, cartons, bobbins, targetWarehouse, unitCost, referenceDoc, source }) => {
              const target = inventory.find((i) => i.id === itemId);
              if (!target) return false;
              if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitCost) || unitCost < 0) {
                showToast('مقدار و بهای حرکت انبار معتبر نیست؛ هیچ تغییری ثبت نشد.');
                return false;
              }
              const sourceLayers = fifoLayers.filter((layer) =>
                layer.sku === target.sku && layer.remainingQty > 0
              );
              const sourceLayerQty = sourceLayers.reduce((sum, layer) => sum + layer.remainingQty, 0);
              const layersMatchItemWarehouse = sourceLayers.every((layer) => layer.warehouse === target.warehouse);
              if (type === 'خروج' && (
                qty > target.qtyOnHand ||
                !layersMatchItemWarehouse ||
                Math.abs(sourceLayerQty - target.qtyOnHand) > 1e-8
              )) {
                showToast('موجودی و لایه‌های FIFO این کالا با هم سازگار نیستند؛ خروج متوقف شد تا مغایرت بررسی شود.');
                return false;
              }
              if (type === 'انتقال') {
                if (!targetWarehouse?.trim() || targetWarehouse.trim() === target.warehouse.trim()) {
                  showToast('انبار مقصد باید معتبر و متفاوت از انبار مبدأ باشد.');
                  return false;
                }
                if (Math.abs(qty - target.qtyOnHand) > 1e-8) {
                  showToast('در ساختار فعلی، انتقال فقط برای کل موجودی یک قلم کالا امکان‌پذیر است.');
                  return false;
                }
                if (!sourceLayers.length || !layersMatchItemWarehouse ||
                    Math.abs(sourceLayerQty - target.qtyOnHand) > 1e-8) {
                  showToast('لایه‌های FIFO با موجودی انبار مبدأ سازگار نیستند؛ انتقال متوقف شد.');
                  return false;
                }
              }
              const fifoRes = applyManualInventoryMovementAndFifo({
                item: target,
                type,
                qty,
                cartons,
                bobbins,
                targetWarehouse,
                unitCost,
                referenceDoc,
                fifoLayers,
              });
              const nextInv = inventory.map((i) => (i.id === itemId ? fifoRes.updatedItem : i));
              const nextMovements = [fifoRes.movement, ...movements];

              let varJournal: JournalEntry | null = null;
              if (source === 'stocktake' && fifoRes.totalValueDeltaIrr > 0) {
                const docNum = generateNextDocNumber(journals);
                varJournal = buildInventoryVarianceJournal({
                  item: target,
                  direction: type === 'ورود' ? 'surplus' : 'shortage',
                  qty,
                  totalValueIrr: fifoRes.totalValueDeltaIrr,
                  docNumber: docNum,
                  referenceDoc,
                });
              }
              const nextJournals = varJournal ? [varJournal, ...journals] : journals;
              const undoSnap: UndoPayload = {
                label: source === 'stocktake' ? `ثبت مغایرت انبارگردانی ${target.name}` : `ثبت ${type} انبار`,
                inventory,
                movements,
                fifoLayers,
                ...(varJournal ? { journals } : {}),
              };

              try {
                await commitAuditedStorageBatch(
                  {
                    [STORAGE_KEYS.inventory]: nextInv,
                    [STORAGE_KEYS.fifoLayers]: fifoRes.nextFifoLayers,
                    [STORAGE_KEYS.movements]: nextMovements,
                    ...(varJournal ? { [STORAGE_KEYS.journals]: nextJournals } : {}),
                  },
                  source === 'stocktake' ? 'تعدیل انبارگردانی فیزیکی FIFO' : `ثبت ${type} انبار`,
                  'انبار FIFO',
                  `${toPersianDigits(qty)} ${target.unit} از ${target.name}${varJournal ? ` · سند ${varJournal.docNumber}` : ''}`,
                );
              } catch (error) {
                showToast(`ثبت حرکت انبار انجام نشد؛ وضعیت قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return false;
              }

              setInventory(nextInv);
              setFifoLayers(fifoRes.nextFifoLayers);
              setMovements(nextMovements);
              if (varJournal) setJournals(nextJournals);

              

              playAudioCue('success', audioEnabled);
              showToast(
                varJournal
                  ? `مغایرت انبارگردانی در لایه‌های FIFO اعمال و سند ${varJournal.docNumber} صادر شد.`
                  : `سند ${type} انبار در کاردکس FIFO ثبت شد.`,
                undoSnap
              );
              return true;
            }}
            onUpsertItem={async (item) => {
              const exists = inventory.some((x) => x.id === item.id);
              const nextInventory = exists
                ? inventory.map((x) => (x.id === item.id ? item : x))
                : [item, ...inventory];
              try {
                await commitAuditedStorageBatch({ [STORAGE_KEYS.inventory]: nextInventory }, 'ثبت/ویرایش کالا', 'انبار FIFO', `${item.sku} - ${item.name}`);
              } catch (error) {
                showToast(`ذخیرهٔ کالا ناموفق بود؛ اطلاعات قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return false;
              }
              setInventory(nextInventory);
              
              playAudioCue('success', audioEnabled);
              showToast(`مشخصات کالای «${item.name}» ذخیره شد.`);
              return true;
            }}
            onBulkImportItems={async (newItems) => {
              const nextInventory = [...newItems, ...inventory];
              try {
                await commitAuditedStorageBatch({ [STORAGE_KEYS.inventory]: nextInventory }, 'ورود گروهی CSV انبار', 'انبار FIFO', `${toPersianDigits(newItems.length)} کالا وارد شد.`);
              } catch (error) {
                showToast(`ورود گروهی کالا ناموفق بود؛ اطلاعات قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return false;
              }
              setInventory(nextInventory);
              
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(newItems.length)} کالا از فایل CSV به انبار اضافه شد.`);
              return true;
            }}
            onBulkAdjustPrices={async (pctDelta, category) => {
              const factor = 1 + pctDelta / 100;
              const nextInventory = inventory.map((it) => {
                if (category !== 'همه' && it.category !== category) return it;
                return {
                  ...it,
                  salePriceWholesale: Math.round((it.salePriceWholesale ?? it.fifoUnitCost * 1.2) * factor),
                  salePricePartner: Math.round((it.salePricePartner ?? it.fifoUnitCost * 1.15) * factor),
                  salePriceRetail: Math.round((it.salePriceRetail ?? it.fifoUnitCost * 1.3) * factor),
                  salePriceVip: Math.round((it.salePriceVip ?? it.fifoUnitCost * 1.1) * factor),
                };
              });
              try {
                await commitAuditedStorageBatch({ [STORAGE_KEYS.inventory]: nextInventory }, 'به‌روزرسانی گروهی نرخ فروش', 'انبار FIFO', `${toPersianDigits(pctDelta)}٪ در دسته ${category}`);
              } catch (error) {
                showToast(`به‌روزرسانی قیمت‌ها ناموفق بود؛ اطلاعات قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return;
              }
              setInventory(nextInventory);
              
              playAudioCue('success', audioEnabled);
              showToast(`لیست قیمت ${category} به میزان ${toPersianDigits(pctDelta)}٪ به‌روزرسانی شد.`);
            }}
          />
        )}

        {activeTab === 'assets' && userPrefs.permissions.canCreateVoucher && (
          <div className="mb-3 flex justify-end">
            <button type="button" onClick={() => setCashShiftCloseOpen(true)}
              className="rounded-xl border border-light-outline-variant bg-light-surface-container-low px-4 py-2 text-xs font-bold dark:border-dark-outline-variant dark:bg-dark-surface-container">
              بستن شیفت و گزارش Z صندوق
            </button>
          </div>
        )}

        {(activeTab === 'assets' || activeTab === 'currencies') && (
          <AssetsWorkspace
            key={activeTab}
            initialSubTab={activeTab === 'currencies' ? 'currencies' : 'cheques'}
            cheques={cheques}
            invoices={invoices}
            bankTxs={bankTxs}
            assets={assets}
            journals={journals}
            currencies={currencies}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            onUpdateChequeStatus={async (id, status) => {
              const target = cheques.find((c) => c.id === id);
              const nextCheques = cheques.map((c) => (c.id === id ? { ...c, status } : c));
              const chkJournal = target && target.status !== status ? buildChequeLifecycleJournal({
                cheque: target, nextStatus: status, docNumber: generateNextDocNumber(journals),
              }) : null;
              const nextJournals = chkJournal ? [chkJournal, ...journals] : journals;
              const undoSnap: UndoPayload = { label: `تغییر وضعیت چک به ${status}`, cheques, ...(chkJournal ? { journals } : {}) };
              try {
                await commitAuditedStorageBatch(
                  {
                    [STORAGE_KEYS.cheques]: nextCheques,
                    ...(chkJournal ? { [STORAGE_KEYS.journals]: nextJournals } : {}),
                  },
                  'تغییر وضعیت چک',
                  'خزانه و چک‌ها',
                  `${target?.chequeNumber ?? id} · ${status}`,
                );
              } catch (error) { showToast(`ثبت وضعیت چک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCheques(nextCheques);
              if (chkJournal) setJournals(nextJournals);
              playAudioCue('click', audioEnabled);
              showToast(`وضعیت چک به «${status}» تغییر یافت و سند خزانه ثبت شد.`, undoSnap);
            }}
            onAddCheque={async (chk) => {
              const nextCheques = [chk, ...cheques];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.cheques]: nextCheques },
                   'ثبت چک صیادی',
                   'خزانه و چک‌ها',
                   `${chk.chequeNumber} - ${chk.party}`,
                 );
               }
              catch (error) { showToast(`ثبت چک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCheques(nextCheques);
              playAudioCue('success', audioEnabled);
              showToast(`چک صیادی ${chk.chequeNumber} ثبت شد.`);
            }}
            onUpdateCheque={async (chk) => {
              const nextCheques = cheques.map((c) => (c.id === chk.id ? chk : c));
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.cheques]: nextCheques },
                   'ویرایش مشخصات چک',
                   'خزانه و چک‌ها',
                   `${chk.chequeNumber} - ${chk.party}`,
                 );
               }
              catch (error) { showToast(`ویرایش چک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCheques(nextCheques);
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات چک ${chk.chequeNumber} به‌روزرسانی شد.`);
            }}
            onBatchAddCheques={async (list) => {
              const seenNumbers = new Set(cheques.map((item) => String(item.chequeNumber || '').trim().toLocaleLowerCase()).filter(Boolean));
              const seenSayadiIds = new Set(cheques.map((item) => String(item.sayadiId || '').trim()).filter(Boolean));
              const batchNumbers = new Set<string>();
              const batchSayadiIds = new Set<string>();
              const duplicateFound = list.some((item) => {
                const number = String(item.chequeNumber || '').trim().toLocaleLowerCase();
                const sayadi = String(item.sayadiId || '').trim();
                if (!number || !sayadi || seenNumbers.has(number) || seenSayadiIds.has(sayadi) || batchNumbers.has(number) || batchSayadiIds.has(sayadi)) return true;
                batchNumbers.add(number);
                batchSayadiIds.add(sayadi);
                return false;
              });
              if (duplicateFound) {
                showToast('ورود گروهی متوقف شد: شماره چک یا شناسه صیادی تکراری/نامعتبر است. موارد تکراری را بررسی کنید.');
                return false;
              }
              const nextCheques = [...list, ...cheques];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.cheques]: nextCheques },
                   'ورود دسته‌ای چک',
                   'خزانه و چک‌ها',
                   `${toPersianDigits(list.length)} فقره چک`,
                 );
               }
              catch (error) { showToast(`ورود دسته‌ای چک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return false; }
              setCheques(nextCheques);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(list.length)} فقره چک به خزانه اضافه شد.`);
              return true;
            }}
            onAddBankTx={async (tx) => {
              const nextBankTxs = [tx, ...bankTxs];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.bankTxs]: nextBankTxs },
                   'ثبت گردش بانکی',
                   'خزانه',
                   `${tx.bankName} - ${tx.description}`,
                 );
               }
              catch (error) { showToast(`ثبت گردش بانکی انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setBankTxs(nextBankTxs);
              playAudioCue('success', audioEnabled);
              showToast('تراکنش بانکی در لیست تطبیق ثبت شد.');
            }}
            onFundTransfer={async (fromAcc, toAcc, amountIrr, note) => {
              const undoSnap: UndoPayload = { label: 'انتقال وجه بین‌حسابی', journals };
              const docNum = generateNextDocNumber(journals);
              const trJournal = buildFundTransferJournal({ fromAccountName: fromAcc, toAccountName: toAcc, amountIrr, note, docNumber: docNum });
              const nextJournals = [trJournal, ...journals];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJournals },
                   'انتقال وجه بین‌حسابی',
                   'خزانه',
                   `${fromAcc} ← ${toAcc} · سند ${docNum}`,
                 );
               }
              catch (error) { showToast(`انتقال وجه ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              playAudioCue('success', audioEnabled);
              showToast(`انتقال وجه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
            }}
            onRunMonthlyDepreciation={async () => {
              const depreciationDate = getTodayShamsi();
              if (isFiscalYearLocked(depreciationDate)) {
                showToast(`دوره مالی ${toPersianDigits(normalizeFiscalYear(depreciationDate))} قفل است؛ ثبت استهلاک در این دوره مجاز نیست.`);
                return;
              }
              const normalizePeriod = (value: string) => value
                .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
                .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
                .replace(/-/g, '/').slice(0, 7);
              const currentPeriod = normalizePeriod(depreciationDate);
              const alreadyPosted = journals.some((entry) =>
                entry.status === 'قطعی' &&
                entry.voucherType === 'استهلاک' &&
                normalizePeriod(entry.date) === currentPeriod
              );
              if (alreadyPosted) {
                showToast(`برای دوره ${toPersianDigits(currentPeriod)} قبلاً سند استهلاک قطعی ثبت شده است.`);
                return;
              }
              const { journal, monthlyByAssetId } = buildDepreciationJournal({
                assets,
                docNumber: generateNextDocNumber(journals),
                date: depreciationDate,
              });
              const nextAssets = assets.map((a) => {
                const inc = monthlyByAssetId[a.id] ?? 0;
                return inc > 0 ? { ...a, accumulatedDepreciation: Math.min(a.cost, a.accumulatedDepreciation + inc) } : a;
              });
              const nextJournals = journal ? [journal, ...journals] : journals;
              try {
                await commitAuditedStorageBatch(
                  {
                    [STORAGE_KEYS.assets]: nextAssets,
                    ...(journal ? { [STORAGE_KEYS.journals]: nextJournals } : {}),
                  },
                  'محاسبه استهلاک ماهانه',
                  'دارایی‌های ثابت',
                  journal ? `سند استهلاک ${journal.docNumber} ثبت شد.` : 'دارایی قابل استهلاک باقی نمانده است.',
                );
              } catch (error) { showToast(`ثبت استهلاک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setAssets(nextAssets);
              if (journal) setJournals(nextJournals);
              playAudioCue('success', audioEnabled);
              showToast(
                journal
                  ? `استهلاک ماه جاری محاسبه و سند ${journal.docNumber} در دفتر کل ثبت شد.`
                  : 'دارایی فعال قابل استهلاک یافت نشد.'
              );
            }}
            onUpdateCurrencyRate={async (code: ForeignCurrencyCode, newRate: number) => {
              const nextCurrencies = currencies.map((c) =>
                c.code === code ? { ...c, rateToIrr: newRate, updatedAt: getTodayShamsi() } : c
              );
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.currencies]: nextCurrencies }, 'به‌روزرسانی نرخ ارز', 'ارزها', `${code} · ${newRate.toLocaleString('en-US')}`); }
              catch (error) {
                showToast(`ذخیره نرخ ارز انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
                return;
              }
              setCurrencies(nextCurrencies);
              
              playAudioCue('click', audioEnabled);
            }}
            onOpenReconcile={() => setReconcileOpen(true)}
            companyName={company.companyName}
            onDisposeAsset={async ({ assetId, disposalKind, proceedsIrr }) => {
              const disposalDate = getTodayShamsi();
              if (isFiscalYearLocked(disposalDate)) {
                showToast(`دوره مالی ${toPersianDigits(normalizeFiscalYear(disposalDate))} قفل است؛ واگذاری دارایی در این دوره مجاز نیست.`);
                return;
              }
              const target = assets.find((a) => a.id === assetId);
              if (!target || target.status === 'خارج از رده') return;
              const docNumber = generateNextDocNumber(journals);
              const { journal, gainLossIrr } = buildAssetDisposalJournal({
                asset: target,
                disposalKind,
                proceedsIrr,
                docNumber,
                date: disposalDate,
              });
              const nextJournals = [journal, ...journals];
              const nextAssets = assets.map((a) => a.id === assetId
                ? { ...a, status: 'خارج از رده' as const, accumulatedDepreciation: a.cost } : a);
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJournals, [STORAGE_KEYS.assets]: nextAssets },
                   disposalKind === 'sale' ? 'فروش دارایی ثابت' : 'اسقاط دارایی ثابت',
                   'دارایی‌های ثابت',
                   `${target.code} — ${target.name} · سند ${docNumber}`,
                 );
               }
              catch (error) { showToast(`واگذاری دارایی ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              setAssets(nextAssets);
              playAudioCue('success', audioEnabled);
              showToast(
                `دارایی ${target.code} خارج از رده شد و سند ${docNumber} (${gainLossIrr >= 0 ? 'سود' : 'زیان'} ${Math.abs(gainLossIrr).toLocaleString('en-US')} ریال) ثبت گردید.`
              );
            }}
          />
        )}

        {activeTab === 'parties' && (
          <PartiesWorkspace
            parties={parties}
            invoices={invoices}
            currencyUnit={userPrefs.currencyUnit}
            companyName={company.companyName}
            onNotify={showToast}
            onSaveFollowupNote={async (entry: PartyFollowupNote) => {
              const existing = loadStored<PartyFollowupNote[]>(STORAGE_KEYS.followupNotes, []);
              const next = [entry, ...existing];
              await commitAuditedStorageBatch(
                { [STORAGE_KEYS.followupNotes]: next },
                'ثبت یادداشت پیگیری وصول مطالبه',
                'پیگیری مطالبات',
                `${entry.partyId} · ${entry.channel} · ${entry.note}`,
              );
              window.dispatchEvent(new CustomEvent('hesab:followup-notes-updated', { detail: next }));
            }}
            onAddParty={async (party) => {
              const nextParties = [party, ...parties];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.parties]: nextParties }, 'تعریف طرف‌حساب جدید', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`); }
              catch (error) { showToast(`ثبت طرف‌حساب انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return false; }
              setParties(nextParties);
              
              playAudioCue('success', audioEnabled);
              showToast(`طرف‌حساب «${party.name}» ثبت شد.`);
              return true;
            }}
            onUpdateParty={async (party) => {
              const nextParties = parties.map((p) => p.id === party.id ? party : p);
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.parties]: nextParties }, 'ویرایش طرف‌حساب', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`); }
              catch (error) { showToast(`ویرایش طرف‌حساب انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return false; }
              setParties(nextParties);
              
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات «${party.name}» به‌روزرسانی شد.`);
              return true;
            }}
            onBulkImportParties={async (list) => {
              const nextParties = [...list, ...parties];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.parties]: nextParties }, 'ورود گروهی اکسل/CSV طرف‌حساب‌ها', 'طرف‌حساب‌ها', `${toPersianDigits(list.length)} طرف‌حساب وارد شد.`); }
              catch (error) { showToast(`ورود گروهی طرف‌حساب‌ها انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return false; }
              setParties(nextParties);
              
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(list.length)} طرف‌حساب با موفقیت وارد شد.`);
              return true;
            }}
            onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
            onSettleBroker={async (brokerName, amountIrr) => {
              const docNumber = generateNextDocNumber(journals);
              const j = buildCommissionSettlementJournal({ brokerName, amountIrr, ratePct: 2, docNumber });
              const nextJournals = [j, ...journals];
              try {
                await commitAuditedStorageBatch(
                  { [STORAGE_KEYS.journals]: nextJournals },
                  'تسویه پورسانت واسطه / بازاریاب',
                  'طرف‌حساب‌ها',
                  `${brokerName} · ${docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`,
                );
              } catch (error) {
                showToast(`تسویه پورسانت انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
                return;
              }
              setJournals(nextJournals);
              
              playAudioCue('success', audioEnabled);
              showToast(`سند تسویه پورسانت ${brokerName} (${docNumber}) در دفتر روزنامه ثبت شد.`);
            }}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsWorkspace
            company={company}
            currencyUnit={userPrefs.currencyUnit}
            journals={journals}
            invoices={invoices}
            inventory={inventory}
            assets={assets}
            parties={parties}
            accounts={accounts}
            employees={employees}
            fifoLayers={fifoLayers}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onSettleCommission={async ({ brokerName, amountIrr, ratePct }) => {
              const j = buildCommissionSettlementJournal({ brokerName, amountIrr, ratePct, docNumber: generateNextDocNumber(journals) });
              const nextJournals = [j, ...journals];
              try {
                await commitAuditedStorageBatch(
                  { [STORAGE_KEYS.journals]: nextJournals },
                  'تسویه پورسانت واسطه / بازاریاب',
                  'کمیسیون‌ها',
                  `${brokerName} · ${j.docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`,
                );
              } catch (error) {
                showToast(`تسویه پورسانت ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
                return;
              }
              setJournals(nextJournals);
              
              playAudioCue('success', audioEnabled);
              showToast(`سند تسویه پورسانت ${brokerName} (${j.docNumber}) در دفتر روزنامه ثبت شد.`);
            }}
            onNotify={showToast}
            onOpenPeriodClose={() => setPeriodCloseOpen(true)}
          />
        )}

        {(activeTab === 'accounts' ||
          activeTab === 'audit' ||
          activeTab === 'commercial' ||
          activeTab === 'corporate') && (
          <ExtraModulesWorkspace
            mode={activeTab}
            accounts={accounts}
            onAddAccount={async (node) => {
              const nextAccounts = [...accounts, node];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.accounts]: nextAccounts }, 'تعریف حساب جدید', 'کدینگ حساب‌ها', `${node.code} - ${node.title}`); }
              catch (error) { showToast(`تعریف حساب انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setAccounts(nextAccounts);
              
              playAudioCue('success', audioEnabled);
              showToast(`حساب «${node.title}» به کدینگ اضافه شد.`);
            }}
            journals={journals}
            invoices={invoices}
            inventory={inventory}
            fifoLayers={fifoLayers}
            bankTxs={bankTxs}
            cheques={cheques}
            parties={parties}
            employees={employees}
            onAddEmployee={async (emp) => {
              const nextEmployees = [...employees, emp];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.employees]: nextEmployees }, 'استخدام / تعریف پرسنل', 'حقوق و دستمزد', emp.fullName); }
              catch (error) { showToast(`ثبت پرسنل انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setEmployees(nextEmployees);
              
              playAudioCue('success', audioEnabled);
              showToast(`پرسنل جدید «${emp.fullName}» ثبت شد.`);
            }}
            onPostPayrollRun={async () => {
              const payJournal = buildPayrollRunJournal({ employees, docNumber: generateNextDocNumber(journals) });
              if (!payJournal) { showToast('پرسنل فعالی برای صدور سند حقوق یافت نشد.'); return; }
              const nextJournals = [payJournal, ...journals];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJournals },
                   'صدور سند حقوق و دستمزد',
                   'حقوق و دستمزد',
                   `${payJournal.docNumber} — ${payJournal.debit.toLocaleString('en-US')} ریال`,
                 );
               }
              catch (error) { showToast(`صدور سند حقوق انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              
              playAudioCue('success', audioEnabled);
              showToast(`سند حقوق و بیمه ${payJournal.docNumber} در دفتر روزنامه ثبت شد.`);
            }}
            costCenters={costCenters}
            onAddCostCenter={async (cc) => {
              const nextCostCenters = [...costCenters, cc];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.costCenters]: nextCostCenters }, 'تعریف مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`); }
              catch (error) { showToast(`ثبت مرکز هزینه انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setCostCenters(nextCostCenters);
              
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${cc.name}» ثبت شد.`);
            }}
            onUpdateCostCenter={async (cc) => {
              const nextCostCenters = costCenters.map((item) => item.id === cc.id ? cc : item);
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.costCenters]: nextCostCenters }, 'ویرایش مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`); }
              catch (error) { showToast(`ویرایش مرکز هزینه انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setCostCenters(nextCostCenters);
              
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${cc.name}» به‌روزرسانی شد.`);
            }}
            onDeleteCostCenter={async (id) => {
              const target = costCenters.find((c) => c.id === id);
              if (!target) return;
              const nextCostCenters = costCenters.filter((item) => item.id !== id);
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.costCenters]: nextCostCenters }, 'حذف مرکز هزینه', 'مراکز هزینه و بودجه', `${target.code} — ${target.name}`); }
              catch (error) { showToast(`حذف مرکز هزینه انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setCostCenters(nextCostCenters);
              if (target) {
                
                showToast(`مرکز هزینه «${target.name}» حذف شد.`);
              }
              playAudioCue('click', audioEnabled);
            }}
            importDossiers={importDossiers}
            defaultFxRate={currencies.find((c) => c.code === 'USD')?.rateToIrr ?? 685_000}
            onAddImportDossier={async (dossier) => {
              const nextDossiers = [dossier, ...importDossiers];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.importDossiers]: nextDossiers }, 'ثبت پرونده کوتاژ گمرکی', 'بازرگانی', dossier.cotageNumber); }
              catch (error) { showToast(`ثبت پرونده گمرکی انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setImportDossiers(nextDossiers);
              
              playAudioCue('success', audioEnabled);
              showToast(`پرونده وارداتی ${dossier.cotageNumber} ثبت شد.`);
            }}
            onClearImportDossier={async ({
              dossierId,
              exchangeRateIrr,
              freightIrr,
              targetWarehouse,
              sku,
              productName,
              unit,
              qty,
            }) => {
              const target = importDossiers.find((d) => d.id === dossierId);
              if (!target || target.status === 'ترخیص شده') return;
              const undoSnap: UndoPayload = {
                label: `ترخیص کوتاژ ${target.cotageNumber}`,
                journals,
                importDossiers,
                inventory,
                movements,
                fifoLayers,
              };
              const docNum = generateNextDocNumber(journals);
              const res = clearImportDossierToFifo({
                dossier: target,
                exchangeRateIrr,
                freightIrr,
                targetWarehouse,
                sku,
                productName,
                unit,
                qty,
                inventory,
                fifoLayers,
                docNumber: docNum,
              });
              const nextImportDossiers = importDossiers.map((d) => (d.id === dossierId ? res.updatedDossier : d));
              const nextMovements = [res.movement, ...movements];
              const nextJ = [res.journal, ...journals];
              try {
                await commitAuditedStorageBatch(
                  {
                    [STORAGE_KEYS.importDossiers]: nextImportDossiers,
                    [STORAGE_KEYS.inventory]: res.nextInventory,
                    [STORAGE_KEYS.fifoLayers]: res.nextFifoLayers,
                    [STORAGE_KEYS.movements]: nextMovements,
                    [STORAGE_KEYS.journals]: nextJ,
                  },
                  'ترخیص کوتاژ گمرکی و ورود FIFO',
                  'بازرگانی',
                  `${target.cotageNumber} · سند ${res.journal.docNumber} · ${toPersianDigits(qty)} ${unit}`,
                );
              } catch (error) {
                showToast(`ترخیص کوتاژ ثبت نشد؛ هیچ تغییری اعمال نشد. ${error instanceof Error ? error.message : ''}`);
                return;
              }
              setImportDossiers(nextImportDossiers);
              setInventory(res.nextInventory);
              setFifoLayers(res.nextFifoLayers);
              setMovements(nextMovements);
              setJournals(nextJ);
              

              playAudioCue('success', audioEnabled);
              showToast(
                `کوتاژ ${target.cotageNumber} ترخیص شد؛ لایه FIFO ثبت و سند ${res.journal.docNumber} صادر گردید.`,
                undoSnap
              );
            }}
            companyName={company.companyName}
            subcontractJobs={subcontractJobs}
            onAddSubcontractJob={async (job) => {
              const nextJobs = [job, ...subcontractJobs];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.subcontractJobs]: nextJobs }, 'ثبت سفارش برون‌سپاری کارمزدی', 'بازرگانی', `${job.orderNumber} — ${job.contractorName}`); }
              catch (error) { showToast(`ثبت سفارش برون‌سپاری انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setSubcontractJobs(nextJobs);
              
              playAudioCue('success', audioEnabled);
              showToast(`سفارش کارمزدی ${job.orderNumber} ثبت شد.`);
            }}
            onUpdateSubcontractStatus={async (id, status) => {
              const target = subcontractJobs.find((job) => job.id === id);
              if (!target) return;
              const nextJobs = subcontractJobs.map((j) => j.id === id ? { ...j, status } : j);
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.subcontractJobs]: nextJobs }, 'تغییر وضعیت سفارش برون‌سپاری', 'بازرگانی', `${target.orderNumber} · ${status}`); }
              catch (error) { showToast(`تغییر وضعیت سفارش برون‌سپاری انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setSubcontractJobs(nextJobs);
              showToast(`وضعیت سفارش کارمزدی به «${status}» تغییر یافت.`);
            }}
            onPostSubcontractFee={async (id) => {
              const target = subcontractJobs.find((j) => j.id === id);
              if (!target || target.journalDocNumber) return;
              const docNumber = generateNextDocNumber(journals);
              const j = buildSubcontractFeeJournal({ job: target, docNumber });
              const nextJournals = [j, ...journals];
              const nextJobs = subcontractJobs.map((item) => item.id === id ? { ...item, journalDocNumber: docNumber, status: 'تکمیل‌شده' as const } : item);
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJournals, [STORAGE_KEYS.subcontractJobs]: nextJobs },
                   'صدور سند کارمزد برون‌سپاری',
                   'بازرگانی',
                   `${target.orderNumber} · ${docNumber} · ${j.debit.toLocaleString('en-US')} ریال`,
                 );
               }
              catch (error) { showToast(`صدور کارمزد برون‌سپاری انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals); setSubcontractJobs(nextJobs);
              
              playAudioCue('success', audioEnabled);
              showToast(`سند کارمزد سفارش ${target.orderNumber} با شماره ${docNumber} صادر شد.`);
            }}
            currencyUnit={userPrefs.currencyUnit}
            onRenumberJournals={handleRenumberJournals}
            onUpgradeSingleLineJournals={async () => {
              const undoSnap: UndoPayload = { label: 'دوطرفه کردن اسناد تک‌خطی', journals };
              const { nextJournals, upgradedCount } = upgradeLegacySingleLineJournals(journals);
              if (upgradedCount === 0) {
                showToast('سند تک‌خطی بدون آرتیکل مقابل یافت نشد.');
                return;
              }
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJournals },
                   'اصلاح خودکار اسناد تک‌خطی',
                   'حسابرسی و کنترل داخلی',
                   `${toPersianDigits(upgradedCount)} سند به دوطرفه متوازن ارتقا یافت.`,
                 );
               }
              catch (error) { showToast(`اصلاح اسناد ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(upgradedCount)} سند تک‌خطی به سند دوطرفه متوازن ارتقا یافت.`, undoSnap);
            }}
            onSyncFifoValues={async () => {
              const undoSnap: UndoPayload = { label: 'همگام‌سازی ارزش FIFO', inventory };
              const { nextInventory, repairedCount } = reconcileInventoryValuesFromFifo(inventory, fifoLayers);
              if (repairedCount === 0) {
                showToast('تمام کالاها با لایه‌های FIFO منطبق هستند.');
                return;
              }
              try {
                await commitAuditedStorageBatch(
                  { [STORAGE_KEYS.inventory]: nextInventory },
                  'همگام‌سازی ارزش انبار با لایه‌های FIFO',
                  'حسابرسی و کنترل داخلی',
                  `${toPersianDigits(repairedCount)} کالا تراز شد.`,
                );
              } catch (error) {
                showToast(`همگام‌سازی ارزش FIFO ذخیره نشد؛ وضعیت قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return;
              }
              setInventory(nextInventory);
              
              playAudioCue('success', audioEnabled);
              showToast(`ارزش ${toPersianDigits(repairedCount)} کالا با لایه‌های FIFO همگام‌سازی شد.`, undoSnap);
            }}
            onNavigateTab={handleSelectTab}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
          />
        )}

        {(activeTab === 'finance-ops' ||
          activeTab === 'warehouse-crm' ||
          activeTab === 'studio') && (
          <OperationsWorkspaces
            mode={activeTab}
            currencyUnit={userPrefs.currencyUnit}
            company={company}
            journals={journals}
            invoiceSettings={invoiceSettings}
            onUpdateInvoiceSettings={handleUpdateInvoiceSettings}
            pettyCash={pettyCash}
            onAddPettyCash={async (fund) => {
              const nextPettyCash = [fund, ...pettyCash];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.pettyCash]: nextPettyCash }, 'ایجاد تنخواه', 'خزانه', fund.title); }
              catch (error) { showToast(`ایجاد تنخواه انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setPettyCash(nextPettyCash);
              playAudioCue('success', audioEnabled);
              showToast(`تنخواه «${fund.title}» ایجاد شد.`);
            }}
            onReplenishOrSpendPettyCash={async (id, deltaIrr, reason) => {
              const targetPc = pettyCash.find((pc) => pc.id === id);
              const undoSnap: UndoPayload = { label: 'عملیات تنخواه‌گردان', pettyCash, journals };
              const nextPettyCash = pettyCash.map((pc) => pc.id === id ? {
                ...pc, balanceIrr: Math.max(0, Math.min(pc.ceilingIrr, pc.balanceIrr + deltaIrr)),
                lastReplenished: deltaIrr > 0 ? getTodayShamsi() : pc.lastReplenished,
              } : pc);
              const docNum = generateNextDocNumber(journals);
              const pcJournal = buildPettyCashJournal({ fundTitle: targetPc?.title ?? 'تنخواه مرکزی', deltaIrr, reason, docNumber: docNum });
              const nextJournals = [pcJournal, ...journals];
              try { await commitAuditedStorageBatch(
                { [STORAGE_KEYS.pettyCash]: nextPettyCash, [STORAGE_KEYS.journals]: nextJournals },
                'عملیات تنخواه',
                'خزانه',
                `${targetPc?.title ?? 'تنخواه'} · سند ${docNum}`,
              ); }
              catch (error) { showToast(`عملیات تنخواه ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setPettyCash(nextPettyCash); setJournals(nextJournals);
              playAudioCue('success', audioEnabled);
              showToast(`عملیات تنخواه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
            }}
            recurringVouchers={recurringVouchers}
            onAddRecurringVoucher={async (rule) => {
              const nextRules = [rule, ...recurringVouchers];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.recurringVouchers]: nextRules }, 'ثبت سند تکرارشونده', 'اسناد تکرارشونده', rule.title); }
              catch (error) { showToast(`ذخیره سند تکرارشونده انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setRecurringVouchers(nextRules);
              playAudioCue('success', audioEnabled);
              showToast(`سند تکرارشونده «${rule.title}» ذخیره شد.`);
            }}
            onToggleRecurringActive={async (id) => {
              const target = recurringVouchers.find((rule) => rule.id === id);
              if (!target) return;
              const nextRules = recurringVouchers.map((r) => r.id === id ? { ...r, active: !r.active } : r);
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.recurringVouchers]: nextRules }, 'تغییر وضعیت سند تکرارشونده', 'اسناد تکرارشونده', `${target.title} · ${target.active ? 'غیرفعال' : 'فعال'}`); }
              catch (error) { showToast(`تغییر وضعیت سند تکرارشونده انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setRecurringVouchers(nextRules);
            }}
            onExecuteRecurringVoucher={async (rule) => {
              const undoSnap: UndoPayload = { label: 'اجرای سند تکرارشونده', journals };
              const docNum = generateNextDocNumber(journals);
              const recJournal = buildRecurringVoucherJournal({
                title: rule.title,
                accountCode: rule.accountCode,
                accountName: rule.accountName,
                amountIrr: rule.amountIrr,
                costCenter: rule.costCenter,
                docNumber: docNum,
              });
              const nextJournals = [recJournal, ...journals];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJournals },
                   'اجرای سند تکرارشونده',
                   'اسناد',
                   `${rule.title} · سند ${docNum}`,
                 );
               }
              catch (error) { showToast(`اجرای سند تکرارشونده انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              
              playAudioCue('success', audioEnabled);
              showToast(`سند دوطرفه تکرارشونده ${docNum} در دفتر روزنامه ثبت شد.`, undoSnap);
            }}
            bankLoans={bankLoans}
            onAddBankLoan={async (loan) => {
              const nextLoans = [loan, ...bankLoans];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.bankLoans]: nextLoans }, 'ثبت قرارداد تسهیلات بانکی', 'تسهیلات', loan.bankName); }
              catch (error) { showToast(`ثبت قرارداد تسهیلات انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setBankLoans(nextLoans);
              
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد تسهیلات ${loan.bankName} ثبت شد.`);
            }}
            onPayLoanInstallment={async (id) => {
              const targetLoan = bankLoans.find((l) => l.id === id);
              if (!targetLoan || targetLoan.paidInstallments >= targetLoan.totalInstallments) return;
              const nextLoans = bankLoans.map((l) => l.id === id ? { ...l, paidInstallments: Math.min(l.totalInstallments, l.paidInstallments + 1) } : l);
              const loanJournal = buildLoanInstallmentJournal({ loan: targetLoan, docNumber: generateNextDocNumber(journals) });
              const nextJournals = [loanJournal, ...journals];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.bankLoans]: nextLoans, [STORAGE_KEYS.journals]: nextJournals },
                   'پرداخت قسط تسهیلات بانکی',
                   'تسهیلات',
                   `${targetLoan.bankName} · سند ${loanJournal.docNumber}`,
                 );
               }
              catch (error) { showToast(`پرداخت قسط تسهیلات ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setBankLoans(nextLoans); setJournals(nextJournals);
              playAudioCue('success', audioEnabled);
              showToast('قسط تسهیلات بانکی پرداخت و سند اصل و سود آن ثبت شد.');
            }}
            onCloseFiscalYear={async (nextYear) => {
              const snapshotSaved = await handleCreateSnapshot(`قبل از بستن سال مالی ${company.fiscalYear}`);
              if (!snapshotSaved) {
                showToast('بستن سال مالی متوقف شد؛ ابتدا باید نقطهٔ بازیابی قبل از بستن با موفقیت ذخیره شود.');
                return;
              }
              const closing = computeFiscalYearClosing({
                journals,
                company,
                nextFiscalYear: nextYear,
                closingDocNumber: `CLOSE-${company.fiscalYear}-9999`,
                openingDocNumber: `OPEN-${nextYear}-0001`,
              });
              const nextCompany = { ...company, fiscalYear: nextYear };
              const nextJournals = [closing.openingNextYearVoucher, closing.closingTempVoucher, ...journals];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.company]: nextCompany, [STORAGE_KEYS.journals]: nextJournals },
                   'بستن حساب‌های موقت و افتتاح سال جدید',
                   'عملیات پایان سال',
                   `انتقال از ${company.fiscalYear} به ${nextYear} (${toPersianDigits(closing.summary.tempAccountsClosed)} حساب موقت بسته شد)`,
                 );
               }
              catch (error) { showToast(`بستن سال مالی ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCompany(nextCompany);
              setJournals(nextJournals);
              
              playAudioCue('success', audioEnabled);
              showToast(
                `حساب‌های موقت سال ${toPersianDigits(company.fiscalYear)} بسته شد و سند افتتاحیه سال ${toPersianDigits(nextYear)} صادر گردید.`
              );
            }}
            dyeLots={dyeLots}
            onAddDyeLot={async (lot) => {
              const nextDyeLots = [lot, ...dyeLots];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.dyeLots]: nextDyeLots }, 'ثبت لات رنگرزی', 'تولید و رنگرزی', lot.lotCode); }
              catch (error) { showToast(`ثبت لات رنگرزی انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setDyeLots(nextDyeLots);
              
              playAudioCue('success', audioEnabled);
              showToast(`لات رنگرزی ${lot.lotCode} ثبت شد.`);
            }}
            onCycleDyeLotStatus={async (id, status) => {
              const nextDyeLots = dyeLots.map((d) => (d.id === id ? { ...d, qualityStatus: status } : d));
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.dyeLots]: nextDyeLots }, 'تغییر وضعیت کنترل کیفیت لات رنگ', 'تولید و رنگرزی', `${id} · ${status}`); }
              catch (error) { showToast(`تغییر وضعیت QC ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setDyeLots(nextDyeLots);
              
              showToast(`وضعیت QC لات رنگ به «${status}» تغییر یافت.`);
            }}
            onPostDyeLotRework={async (id, reworkCostIrr) => {
              const targetLot = dyeLots.find((d) => d.id === id);
              if (!targetLot) return;
              const undoSnap: UndoPayload = { label: `سند ضایعات لات ${targetLot.lotCode}`, journals, dyeLots };
              const docNum = generateNextDocNumber(journals);
              const dyeJournal = buildDyeLotReworkJournal({
                lotCode: targetLot.lotCode,
                shadeName: targetLot.shadeName,
                productName: targetLot.productName,
                weightKg: targetLot.weightKg,
                reworkCostIrr,
                docNumber: docNum,
              });
              const nextJournals = [dyeJournal, ...journals];
              const nextDyeLots = dyeLots.map((d) => d.id === id ? { ...d, reworkCostIrr, wasteJournalDocNumber: docNum } : d);
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.journals]: nextJournals, [STORAGE_KEYS.dyeLots]: nextDyeLots },
                   'ثبت هزینه تکرار رنگ',
                   'تولید و رنگرزی',
                   `${targetLot.lotCode} · سند ${docNum}`,
                 );
               }
              catch (error) { showToast(`ثبت هزینه تکرار رنگ انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals); setDyeLots(nextDyeLots);
              
              playAudioCue('success', audioEnabled);
              showToast(`سند هزینه تکرار رنگ ${docNum} ثبت شد.`, undoSnap);
            }}
            warehouseSlips={warehouseSlips}
            onAddWarehouseSlip={async (slip) => {
              let fifoApplied = false;
              let appliedFifoAllocations: { layerId: string; qty: number; unitCost: number; warehouse: string }[] = [];
              let nextInventory = inventory;
              let nextFifoLayers = fifoLayers;
              let nextMovements = movements;
              if (warehouseSlips.some((existing) => existing.id === slip.id || existing.slipNumber.trim().toLowerCase() === slip.slipNumber.trim().toLowerCase())) {
                showToast('شماره یا شناسه این حواله قبلاً ثبت شده است.');
                return false;
              }
              if (slip.slipType === 'برگه مرجوعی') {
                const originalSlip = warehouseSlips.find((candidate) => candidate.id === slip.returnOfSlipId);
                const targetItem = inventory.find((it) => it.sku === slip.linkedSku);
                if (!originalSlip || originalSlip.slipType === 'برگه مرجوعی' ||
                    originalSlip.linkedSku !== slip.linkedSku ||
                    !originalSlip.fifoDeducted || !Array.isArray(originalSlip.fifoAllocations) || !originalSlip.fifoAllocations.length ||
                    !originalSlip.fifoAllocations.every((allocation) => Boolean(allocation) &&
                      typeof allocation.layerId === 'string' && allocation.layerId.trim().length > 0 &&
                      typeof allocation.warehouse === 'string' && allocation.warehouse.trim().length > 0 &&
                      Number.isFinite(allocation.qty) && allocation.qty > 0 &&
                      Number.isFinite(allocation.unitCost) && allocation.unitCost >= 0) ||
                    !targetItem || !Number.isFinite(slip.linkedQty) || (slip.linkedQty ?? 0) <= 0) {
                  showToast('مرجع مرجوعی یا سابقه FIFO حواله اصلی معتبر نیست؛ مرجوعی ثبت نشد.');
                  return false;
                }
                const originalAllocatedQty = originalSlip.fifoAllocations.reduce((sum, allocation) => sum + allocation.qty, 0);
                if (originalSlip.slipType !== 'حواله خروج' ||
                    !Number.isFinite(originalSlip.linkedQty) || (originalSlip.linkedQty ?? 0) <= 0 ||
                    !Number.isFinite(originalAllocatedQty) ||
                    Math.abs(originalAllocatedQty - (originalSlip.linkedQty ?? 0)) > 1e-8) {
                  showToast('حواله مرجع باید خروجی قطعی با مقدار و تخصیص FIFO کاملاً منطبق باشد.');
                  return false;
                }
                const currentSkuLayers = fifoLayers.filter((layer) => layer.sku === targetItem.sku);
                const currentFifoQty = currentSkuLayers.reduce((sum, layer) => sum + layer.remainingQty, 0);
                if (currentSkuLayers.some((layer) => !Number.isFinite(layer.remainingQty) || layer.remainingQty < 0 ||
                    (layer.remainingQty > 0 && layer.warehouse !== targetItem.warehouse)) ||
                    Math.abs(currentFifoQty - targetItem.qtyOnHand) > 1e-8) {
                  showToast('موجودی کالا با مجموع لایه‌های FIFO سازگار نیست؛ ابتدا مغایرت موجودی را بررسی کنید.');
                  return false;
                }
                if (originalSlip.fifoAllocations.some((allocation) => allocation.warehouse !== targetItem.warehouse)) {
                  showToast('انبار فعلی کالا با انبار مبدأ حواله اصلی متفاوت است؛ ابتدا کالا را به انبار اصلی بازگردانید.');
                  return false;
                }
                const priorReturns = warehouseSlips.filter((candidate) =>
                  candidate.slipType === 'برگه مرجوعی' && candidate.returnOfSlipId === originalSlip.id
                );
                const priorReturnsHaveCompleteProvenance = priorReturns.every((prior) => {
                  const recordedQty = prior.fifoAllocations?.reduce((sum, allocation) => sum + allocation.qty, 0) ?? 0;
                  return prior.linkedSku === originalSlip.linkedSku &&
                    Number.isFinite(prior.linkedQty) && (prior.linkedQty ?? 0) > 0 &&
                    Array.isArray(prior.fifoAllocations) && prior.fifoAllocations.length > 0 &&
                    prior.fifoAllocations.every((allocation) => Boolean(allocation) &&
                      typeof allocation.layerId === 'string' && allocation.layerId.trim().length > 0 &&
                      typeof allocation.warehouse === 'string' && allocation.warehouse.trim().length > 0 &&
                      Number.isFinite(allocation.qty) && allocation.qty > 0 &&
                      Number.isFinite(allocation.unitCost) && allocation.unitCost >= 0) &&
                    Math.abs(recordedQty - (prior.linkedQty ?? 0)) <= 1e-8;
                });
                if (!priorReturnsHaveCompleteProvenance) {
                  showToast('سابقه یکی از مرجوعی‌های قبلی ناقص است؛ برای جلوگیری از مرجوعی تکراری، عملیات متوقف شد.');
                  return false;
                }
                let restoredLayers: typeof fifoLayers;
                let returnAllocations: { layerId: string; qty: number; unitCost: number; warehouse: string }[];
                try {
                  const restored = restoreFifoReturnAllocations({
                    fifoLayers,
                    sku: targetItem.sku,
                    warehouse: targetItem.warehouse,
                    originalAllocations: originalSlip.fifoAllocations,
                    priorReturnAllocations: priorReturns.flatMap((prior) => prior.fifoAllocations ?? []),
                    qty: slip.linkedQty ?? 0,
                  });
                  restoredLayers = restored.nextFifoLayers;
                  returnAllocations = restored.returnAllocations;
                } catch (error) {
                  showToast(error instanceof Error ? error.message : 'بازیابی لایه‌های FIFO مرجوعی ناموفق بود.');
                  return false;
                }
                const newQty = targetItem.qtyOnHand + (slip.linkedQty ?? 0);
                const totalValue = restoredLayers.filter((layer) =>
                  layer.sku === targetItem.sku && layer.remainingQty > 0
                ).reduce((sum, layer) => sum + layer.remainingQty * layer.unitCost, 0);
                const restoredValue = returnAllocations.reduce((sum, allocation) => sum + allocation.qty * allocation.unitCost, 0);
                const effectiveCost = Math.round(restoredValue / Math.max(1, slip.linkedQty ?? 0));
                const updatedItem = {
                  ...targetItem,
                  qtyOnHand: newQty,
                  totalValue: Math.round(totalValue),
                  fifoUnitCost: restoredLayers.find((layer) => layer.sku === targetItem.sku && layer.remainingQty > 0)?.unitCost ?? targetItem.fifoUnitCost,
                  lastBatchDate: slip.date,
                };
                const returnMovement = {
                  id: `m-wh-${crypto.randomUUID()}`,
                  date: slip.date,
                  type: 'ورود' as const,
                  sku: targetItem.sku,
                  itemName: targetItem.name,
                  qty: slip.linkedQty ?? 0,
                  unitCost: effectiveCost,
                  referenceDoc: slip.slipNumber,
                  warehouse: targetItem.warehouse,
                };
                nextInventory = inventory.map((item) => item.id === targetItem.id ? updatedItem : item);
                nextFifoLayers = restoredLayers;
                nextMovements = [returnMovement, ...movements];
                appliedFifoAllocations = returnAllocations;
                fifoApplied = true;
              } else if (slip.linkedSku) {
                const targetItem = inventory.find((it) => it.sku === slip.linkedSku);
                if (!targetItem || !Number.isFinite(slip.linkedQty) || (slip.linkedQty ?? 0) <= 0) {
                  showToast('کالای متصل به حواله یا مقدار آن معتبر نیست؛ حواله ثبت نشد.');
                  return false;
                }
                const moveType = 'خروج' as const;
                if (moveType === 'خروج') {
                  const sourceLayers = fifoLayers.filter((layer) =>
                    layer.sku === targetItem.sku && layer.remainingQty > 0
                  );
                  const fifoAvailable = sourceLayers.reduce((sum, layer) => sum + layer.remainingQty, 0);
                  const layersMatchWarehouse = sourceLayers.every((layer) => layer.warehouse === targetItem.warehouse);
                  if ((slip.linkedQty ?? 0) > targetItem.qtyOnHand ||
                      !layersMatchWarehouse ||
                      Math.abs(fifoAvailable - targetItem.qtyOnHand) > 1e-8 ||
                      fifoAvailable + 1e-8 < (slip.linkedQty ?? 0)) {
                    showToast('موجودی یا لایه‌های FIFO برای صدور این حواله کافی و سازگار نیست.');
                    return false;
                  }
                }
                {
                  const res = applyManualInventoryMovementAndFifo({
                    item: targetItem,
                    type: moveType,
                    qty: slip.linkedQty ?? 0,
                    unitCost: targetItem.fifoUnitCost,
                    referenceDoc: slip.slipNumber,
                    date: slip.date,
                    fifoLayers,
                  });
                  nextInventory = inventory.map((it) => (it.id === targetItem.id ? res.updatedItem : it));
                  nextFifoLayers = res.nextFifoLayers;
                  nextMovements = [res.movement, ...movements];
                  appliedFifoAllocations = res.fifoAllocations;
                  fifoApplied = true;
                }
              }
              const nextSlips: WarehouseSlipRecord[] = [{
                ...slip,
                fifoDeducted: fifoApplied,
                ...(fifoApplied ? { fifoAllocations: appliedFifoAllocations } : {}),
              }, ...warehouseSlips];
              const undoSnap: UndoPayload = {
                label: `صدور حواله ${slip.slipNumber}`,
                warehouseSlips,
                ...(fifoApplied ? { inventory, movements, fifoLayers } : {}),
              };
              try {
                await commitAuditedStorageBatch(
                  {
                    [STORAGE_KEYS.warehouseSlips]: nextSlips,
                    ...(fifoApplied ? {
                      [STORAGE_KEYS.inventory]: nextInventory,
                      [STORAGE_KEYS.fifoLayers]: nextFifoLayers,
                      [STORAGE_KEYS.movements]: nextMovements,
                    } : {}),
                  },
                  'صدور حواله انبار',
                  'انبار و لجستیک',
                  `${slip.slipNumber} — ${slip.partyName}${fifoApplied ? ` (FIFO: ${slip.linkedSku})` : ''}`,
                );
              } catch (error) {
                showToast(`صدور حواله ثبت نشد؛ وضعیت قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return false;
              }
              if (fifoApplied) {
                setInventory(nextInventory);
                setFifoLayers(nextFifoLayers);
                setMovements(nextMovements);
              }
              setWarehouseSlips(nextSlips);
              
              playAudioCue('success', audioEnabled);
              showToast(
                fifoApplied
                  ? `حواله ${slip.slipNumber} صادر و موجودی FIFO به‌روزرسانی شد.`
                  : `حواله ${slip.slipNumber} صادر شد.`,
                fifoApplied ? undoSnap : undefined
              );
              return true;
            }}
            onToggleSlipStatus={async (id) => {
              const target = warehouseSlips.find((slip) => slip.id === id);
              if (!target) return;
              const nextSlips: WarehouseSlipRecord[] = warehouseSlips.map((s) =>
                s.id === id
                  ? { ...s, status: s.status === 'صادر شده' ? 'تحویل مشتری' : 'صادر شده' }
                  : s
              );
              try {
                await commitAuditedStorageBatch({ [STORAGE_KEYS.warehouseSlips]: nextSlips }, 'تغییر وضعیت حوالهٔ انبار', 'انبار', `${target.slipNumber} · ${target.status}`);
              } catch (error) {
                showToast(`تغییر وضعیت حواله ذخیره نشد. ${error instanceof Error ? error.message : ''}`);
                return;
              }
              setWarehouseSlips(nextSlips);
            }}
            bomFormulas={bomFormulas}
            inventory={inventory}
            onAddBomFormula={async (bom) => {
              const nextFormulas = [bom, ...bomFormulas];
              try {
                await commitAuditedStorageBatch({ [STORAGE_KEYS.bomFormulas]: nextFormulas }, 'ثبت فرمول ساخت', 'تولید', bom.outputName);
              } catch (error) {
                showToast(`ذخیرهٔ فرمول ساخت ناموفق بود. ${error instanceof Error ? error.message : ''}`);
                return false;
              }
              setBomFormulas(nextFormulas);
              playAudioCue('success', audioEnabled);
              showToast(`فرمول ساخت «${bom.outputName}» ثبت شد.`);
              return true;
            }}
            onExecuteBomProduction={async ({ formula, batches, targetWarehouse }) => {
              const undoSnap: UndoPayload = {
                label: `تولید BOM ${formula.outputName}`,
                journals,
                inventory,
                movements,
                fifoLayers,
              };
              const docNum = generateNextDocNumber(journals);
              for (const component of formula.components) {
                const consumeQty = Number((component.qtyPerBatch * batches).toFixed(3));
                const componentSku = normalizeDigitsToAscii(component.sku).toLowerCase();
                const componentName = normalizeFuzzyText(component.name);
                const componentItem = inventory.find((item) =>
                  normalizeDigitsToAscii(item.sku).toLowerCase() === componentSku ||
                  normalizeFuzzyText(item.name).includes(componentName)
                );
                if (componentItem) {
                  const fifoAvailable = fifoLayers.filter((layer) => layer.sku === componentItem.sku && layer.remainingQty > 0)
                    .reduce((sum, layer) => sum + layer.remainingQty, 0);
                  if (!Number.isFinite(consumeQty) || consumeQty <= 0 || consumeQty > componentItem.qtyOnHand ||
                      fifoAvailable + 1e-8 < consumeQty) {
                    showToast(`موجودی یا لایه‌های FIFO ماده اولیه «${componentItem.name}» کافی نیست؛ تولید متوقف شد.`);
                    return false;
                  }
                }
              }
              const res = executeBomProductionRun({
                formula,
                batches,
                targetWarehouse,
                inventory,
                fifoLayers,
                docNumber: docNum,
              });
              const nextMovements = [...res.movements, ...movements];
              const nextJ = [res.journal, ...journals];
              try {
                await commitAuditedStorageBatch(
                  {
                    [STORAGE_KEYS.inventory]: res.nextInventory,
                    [STORAGE_KEYS.fifoLayers]: res.nextFifoLayers,
                    [STORAGE_KEYS.movements]: nextMovements,
                    [STORAGE_KEYS.journals]: nextJ,
                  },
                  'اجرای دستور تولید BOM',
                  'انبار و تولید',
                  `${formula.outputName} (${toPersianDigits(batches)} بچ) · سند ${res.journal.docNumber}`,
                );
              } catch (error) {
                showToast(`اجرای تولید ثبت نشد؛ موجودی قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return false;
              }
              setInventory(res.nextInventory);
              setFifoLayers(res.nextFifoLayers);
              setMovements(nextMovements);
              setJournals(nextJ);
              
              // Durable commit already stages the eligible P2P outbox entry atomically.
              playAudioCue('success', audioEnabled);
              showToast(
                `دستور تولید اجرا شد: ${toPersianDigits(res.goodOutputQty)} کیلوگرم محصول وارد انبار و سند ${res.journal.docNumber} صادر گردید.`,
                undoSnap
              );
              return true;
            }}
            installments={installments}
            onAddInstallmentPlan={async (plan) => {
              const nextInstallments = [plan, ...installments];
              try { await commitAuditedStorageBatch({ [STORAGE_KEYS.installments]: nextInstallments }, 'ثبت قرارداد اقساط', 'اقساط', plan.contractNumber); }
              catch (error) { showToast(`ثبت قرارداد اقساط انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setInstallments(nextInstallments);
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد اقساط ${plan.contractNumber} ثبت شد.`);
            }}
            onCollectInstallment={async (id) => {
              const targetPlan = installments.find((ins) => ins.id === id);
              if (!targetPlan || targetPlan.paidCount >= targetPlan.installmentsCount) return;
              const undoSnap: UndoPayload = {
                label: `وصول قسط ${targetPlan.contractNumber}`,
                journals,
                installments,
              };
              const nextPaidCount = Math.min(targetPlan.installmentsCount, targetPlan.paidCount + 1);
              const nextInstallments = installments.map((ins) => ins.id === id ? { ...ins, paidCount: nextPaidCount } : ins);
              const instJournal = buildInstallmentReceiptJournal({
                contractNumber: targetPlan.contractNumber,
                customerName: targetPlan.customerName,
                installmentAmountIrr: targetPlan.monthlyAmountIrr,
                installmentIndex: nextPaidCount,
                docNumber: generateNextDocNumber(journals),
              });
              const nextJournals = [instJournal, ...journals];
              try {
                 await commitAuditedStorageBatch(
                   { [STORAGE_KEYS.installments]: nextInstallments, [STORAGE_KEYS.journals]: nextJournals },
                   'وصول قسط فروش مشتری',
                   'اقساط و خزانه',
                   `${targetPlan.contractNumber} — قسط ${toPersianDigits(nextPaidCount)} · سند ${instJournal.docNumber}`,
                 );
               }
              catch (error) { showToast(`وصول قسط ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setInstallments(nextInstallments); setJournals(nextJournals);
              
              playAudioCue('success', audioEnabled);
              showToast(`قسط فروش مشتری وصول و سند دریافت ${instJournal.docNumber} ثبت شد.`, undoSnap);
            }}
            onPrintSampleInvoice={() => {
              if (invoices[0]) setPrintTarget({ invoice: invoices[0] });
            }}
            onNotify={showToast}
          />
        )}
      </main>
      </div>

      <FloatingBottomActions
        onOpenAi={() => setAiAssistantOpen(true)}
        onOpenNewInvoice={() => {
          if (!userPrefs.permissions.canIssueInvoice) {
            showToast('شما مجوز صدور فاکتور جدید را ندارید.');
            return;
          }
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('sale');
          setInvoiceComposerSignal((v) => v + 1);
        }}
        onOpenNewJournal={() => {
          if (!userPrefs.permissions.canCreateVoucher) {
            showToast('شما مجوز ثبت سند جدید را ندارید.');
            return;
          }
          setEditingJournal(null);
          setJournalPrefill(null);
          setNewJournalModalOpen(true);
        }}
        onOpenParties={() => setActiveTab('parties')}
      />

      {/* Modals & Drawers */}
      <Suspense fallback={null}>
      {aiAssistantOpen && <AiAssistantModal
        open={aiAssistantOpen}
        onClose={() => setAiAssistantOpen(false)}
        journals={journals}
        invoices={invoices}
        inventory={inventory}
        cheques={cheques}
        parties={parties}
        currencies={currencies}
        currencyUnit={userPrefs.currencyUnit}
        models={aiModels}
        selectedModelId={selectedModelId}
        ensembleEnabled={Boolean(userPrefs.aiEnsembleEnabled)}
        voiceOutputEnabled={Boolean(userPrefs.aiVoiceOutput)}
        onSelectModel={(id) => {
          setUserPrefs((prev) => ({ ...prev, selectedLocalModelId: id }));
          showToast('مدل بومی فعال هوش مصنوعی تغییر یافت.');
        }}
        onToggleModel={(id) =>
          setAiModels((prev) => prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m)))
        }
        onUpdateModelWeight={(id, weight) =>
          setAiModels((prev) => prev.map((m) => (m.id === id ? { ...m, weight } : m)))
        }
        onInstallModel={(model) => {
          setAiModels((prev) =>
            prev.some((m) => m.id === model.id) ? prev : [...prev, model]
          );
          playAudioCue('success', audioEnabled);
          showToast(`مدل بومی «${model.name}» با موفقیت نصب و اضافه شد.`);
        }}
        onToggleEnsemble={(enabled) =>
          setUserPrefs((prev) => ({ ...prev, aiEnsembleEnabled: enabled }))
        }
        onToggleVoiceOutput={(enabled) =>
          setUserPrefs((prev) => ({ ...prev, aiVoiceOutput: enabled }))
        }
        onOpenTimeMachine={() => {
          setAiAssistantOpen(false);
          setTimeMachineOpen(true);
        }}
        onNavigateTab={handleSelectTab}
        onFinalizeAllDrafts={handleFinalizeAllDrafts}
        onCreateInvoiceFromAi={(inv) => {
          issueInvoiceWithAccounting(
            inv,
            `فاکتور ${inv.invoiceNumber} از طریق دستیار هوشمند ثبت و سند FIFO صادر شد.`
          );
        }}
        onCreateJournalFromAi={async (entry) => {
          if (!userPrefs.permissions.canCreateVoucher) {
            showToast('شما مجوز ثبت سند حسابداری جدید را ندارید.');
            return;
          }
          const nextJ = [entry, ...journals];
          try {
             await commitAuditedStorageBatch(
               { [STORAGE_KEYS.journals]: nextJ },
               'ثبت سند با دستیار هوشمند',
               'دستیار هوشمند',
               `${entry.docNumber} - ${entry.description}`,
             );
           }
          catch (error) { showToast(`ثبت سند هوشمند انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setJournals(nextJ);
          

          playAudioCue('success', audioEnabled);
          showToast(`سند ${entry.docNumber} توسط دستیار هوشمند ثبت شد.`);
        }}
        onNotify={showToast}
      />}
      </Suspense>

      <QuickSearchModal
        open={quickSearchOpen}
        onClose={() => setQuickSearchOpen(false)}
        journals={journals}
        invoices={invoices}
        inventory={inventory}
        currencyUnit={userPrefs.currencyUnit}
        onJumpTab={handleSelectTab}
        onSelectInvoice={(inv) => {
          setActiveTab('invoices');
          setPrintTarget({ invoice: inv });
        }}
      />

      <AccountDrawer
        account={selectedAccount}
        journals={journals}
        currencyUnit={userPrefs.currencyUnit}
        onClose={() => setSelectedAccount(null)}
      />

      <NewJournalModal
        open={newJournalModalOpen}
        prefill={journalPrefill}
        editJournal={editingJournal}
        existingJournals={journals}
        accounts={accounts}
        nextSeq={journals.length + 1}
        onClose={() => {
          setNewJournalModalOpen(false);
          setEditingJournal(null);
        }}
        onCreate={async (entry) => {
          if (!userPrefs.permissions.canCreateVoucher) {
            throw new Error('شما مجوز ثبت سند حسابداری جدید را ندارید.');
          }
          const nextJ = [entry, ...journals];
          // Do not publish success or update React state until the canonical
          // IndexedDB record (and eligible sync outbox row) has committed.
          const durableResult = await commitAuditedStorageBatch(
            { [STORAGE_KEYS.journals]: nextJ },
            'ثبت سند جدید',
            'اسناد',
            `${entry.docNumber}: ${entry.description}`,
          );
          setJournals(nextJ);

          playAudioCue('success', audioEnabled);
          showToast(
            durableResult.mirrorPendingKeys.includes(STORAGE_KEYS.journals)
              ? `سند ${entry.docNumber} به‌صورت پایدار ثبت شد؛ آینهٔ محلی در صف ترمیم قرار گرفت.`
              : `سند ${entry.docNumber} ثبت شد.`
          );
        }}
        onUpdate={handleUpdateJournal}
      />

      <BankReconciliationModal
        open={reconcileOpen}
        journals={journals}
        currencyUnit={userPrefs.currencyUnit}
        onClose={() => setReconcileOpen(false)}
        onSaved={handleBankReconciliationSaved}
      />

      <AuditLogModal open={auditLogOpen} logs={auditLogs} onClose={() => setAuditLogOpen(false)} />

      <CalculatorModal open={calculatorOpen} onClose={() => setCalculatorOpen(false)} />

      <TimeMachineModal
        open={timeMachineOpen}
        snapshots={snapshots}
        currentJournalsCount={journals.length}
        currentInvoicesCount={invoices.length}
        onCreateSnapshot={async (label) => { await handleCreateSnapshot(label); }}
        onRestoreSnapshot={handleRestoreSnapshot}
        onRestoreAutoSnapshot={handleImportBackup}
        onDeleteSnapshot={handleDeleteSnapshot}
        onClose={() => setTimeMachineOpen(false)}
      />

      <SystemHealthModal
        open={systemHealthOpen}
        onClose={() => setSystemHealthOpen(false)}
        onNotify={showToast}
      />

      <ShortcutHelpModal
        open={shortcutHelpOpen}
        onClose={() => setShortcutHelpOpen(false)}
        onRunShortcutAction={handleRunShortcutAction}
      />

      <AccountingActionPaletteModal
        open={actionPaletteOpen}
        onClose={() => setActionPaletteOpen(false)}
        onExecuteAction={(entry) => handleRunShortcutAction(entry.actionId)}
      />

      <OfflineSmartGuideDrawer
        open={offlineGuideOpen}
        isOnline={isOnline}
        offlineVaultProtected={Boolean(userPrefs.offlineVaultProtected)}
        pendingQueueCount={
          offlineQueue.filter((q) => q.status === 'pending' || q.status === 'conflict').length
        }
        onOpenQueueMonitor={() => setOfflineQueueOpen(true)}
        onOpenBackupSettings={() => {
          setSettingsInitialTab('backup');
          setSettingsModalOpen(true);
        }}
        onOpenHealthMonitor={() => setSystemHealthOpen(true)}
        onClose={() => setOfflineGuideOpen(false)}
      />

      <OfflineQueueMonitorDrawer
        open={offlineQueueOpen}
        items={offlineQueue}
        outbox={peerOutbox}
        onRetryAll={async () => {
          try {
            const sentCount = await flushDurableMeshOutbox();
            setPeerOutbox(await listPendingPeerOutbox());
            if (sentCount > 0) {
              playAudioCue('success', audioEnabled);
              showToast(`${sentCount} عملیات معوق برای همتاهای متصل ارسال شد.`);
            } else {
              showToast('عملیات معوقی برای ارسال به همتای متصل پیدا نشد.');
            }
          } catch (error) {
            console.error('Failed to retry durable peer outbox', error);
            showToast('ارسال دوباره عملیات همتا ناموفق بود. اتصال را بررسی کنید.');
          }
        }}
        onResolveConflict={(item) => setConflictItemTarget(item)}
        onClose={() => setOfflineQueueOpen(false)}
      />

      <SyncConflictResolutionModal
        item={conflictItemTarget}
        onResolve={async (id, resolution) => {
          const nextQueue = resolveOfflineConflict(offlineQueue, id, resolution);
          try {
            await commitAuditedStorageBatch(
              {}, 'رفع تداخل همگام‌سازی آفلاین', 'P2P / آفلاین',
              `آیتم ${id} (${resolution})`, undefined, [], {},
              { [STORAGE_KEYS.offlineQueue]: nextQueue },
            );
            setOfflineQueue(nextQueue);
            setConflictItemTarget(null);
            playAudioCue('success', audioEnabled);
            showToast('تداخل نسخه برطرف و وضعیت به همگام‌شده تغییر یافت.');
          } catch (error) {
            showToast(error instanceof Error ? `رفع تداخل ثبت نشد: ${error.message}` : 'رفع تداخل ثبت نشد.');
          }
        }}
        onClose={() => setConflictItemTarget(null)}
      />

      <OnboardingTourModal
        open={onboardingOpen}
        onNavigateTab={handleSelectTab}
        onClose={() => setOnboardingOpen(false)}
      />

      <MobileQuickEntryModal
        open={mobileQuickEntryOpen}
        currencyUnit={userPrefs.currencyUnit}
        inventory={inventory}
        onQuickCreateInvoice={(inv) =>
          issueInvoiceWithAccounting(
            inv,
            `فروش سریع ${inv.invoiceNumber} ثبت، موجودی FIFO کسر و سند صادر شد.`
          )
        }
        onQuickCreateJournal={async (entry) => {
          const nextJournals = [entry, ...journals];
          try {
            await commitAuditedStorageBatch(
              { [STORAGE_KEYS.journals]: nextJournals },
              'ثبت سند از ورود سریع',
              'اسناد',
              `${entry.docNumber} - ${entry.description}`,
            );
          }
          catch (error) { showToast(`ثبت سند سریع انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return false; }
          setJournals(nextJournals);
          playAudioCue('success', audioEnabled);
          showToast(`سند سریع ${entry.docNumber} ثبت شد.`);
          return true;
        }}
        onQuickCreateCheque={async (chk) => {
          const nextCheques = [chk, ...cheques];
          try {
            await commitAuditedStorageBatch(
              { [STORAGE_KEYS.cheques]: nextCheques },
              'ثبت چک از ورود سریع',
              'خزانه و چک‌ها',
              `${chk.chequeNumber} - ${chk.party}`,
            );
          }
          catch (error) { showToast(`ثبت چک سریع انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return false; }
          setCheques(nextCheques);
          playAudioCue('success', audioEnabled);
          showToast(`چک ${chk.chequeNumber} ثبت شد.`);
          return true;
        }}
        onQuickCreateSlip={async ({ sku, qty, partyName, driverName }) => {
          const targetItem = inventory.find((it) => it.sku === sku);
          const fifoAvailable = targetItem
            ? fifoLayers.filter((layer) => layer.sku === targetItem.sku && layer.remainingQty > 0)
                .reduce((sum, layer) => sum + layer.remainingQty, 0)
            : 0;
          if (!targetItem || !Number.isFinite(qty) || qty <= 0 || qty > targetItem.qtyOnHand || fifoAvailable + 1e-8 < qty) {
            showToast(!targetItem
              ? 'کالای انتخاب‌شده در موجودی پیدا نشد؛ حواله ثبت نشد.'
              : `موجودی کافی نیست؛ مقدار حواله باید بیشتر از صفر و حداکثر ${toPersianDigits(targetItem.qtyOnHand)} ${targetItem.unit} باشد.`);
            return false;
          }
          const usedSlipNumbers = new Set(warehouseSlips.map((slip) => slip.slipNumber.trim().toLowerCase()));
          const lastSlipSequence = warehouseSlips.reduce((max, slip) => {
            const match = slip.slipNumber.match(/^SLP-1404-(\d+)$/i);
            return match ? Math.max(max, Number(match[1])) : max;
          }, 300);
          const slipNum = `SLP-1404-${lastSlipSequence + 1}`;
          if (usedSlipNumbers.has(slipNum.toLowerCase())) {
            showToast('شماره حواله سریع تکراری است؛ دوباره تلاش کنید.');
            return false;
          }
          let nextInventory = inventory;
          let nextFifoLayers = fifoLayers;
          let nextMovements = movements;
          let appliedFifoAllocations: { layerId: string; qty: number; unitCost: number; warehouse: string }[] = [];
          if (targetItem) {
            const res = applyManualInventoryMovementAndFifo({
              item: targetItem,
              type: 'خروج',
              qty,
              unitCost: targetItem.fifoUnitCost,
              referenceDoc: slipNum,
              fifoLayers,
            });
            nextInventory = inventory.map((it) => (it.id === targetItem.id ? res.updatedItem : it));
            nextFifoLayers = res.nextFifoLayers;
            nextMovements = [res.movement, ...movements];
            appliedFifoAllocations = res.fifoAllocations;
          }
          const nextSlips = [
            {
              id: `slp-mq-${crypto.randomUUID()}`,
              slipNumber: slipNum,
              date: getTodayShamsi(),
              slipType: 'حواله خروج' as const,
              partyName,
              warehouse: targetItem?.warehouse ?? 'انبار مرکزی FIFO',
              totalWeightKg: qty,
              driverName,
              status: 'صادر شده' as const,
              linkedSku: targetItem?.sku,
              linkedQty: qty,
              unitCostIrr: targetItem?.fifoUnitCost,
              fifoDeducted: Boolean(targetItem),
              ...(targetItem ? { fifoAllocations: appliedFifoAllocations } : {}),
            },
            ...warehouseSlips,
          ];
          try {
            await commitAuditedStorageBatch(
              {
                [STORAGE_KEYS.warehouseSlips]: nextSlips,
                ...(targetItem ? {
                  [STORAGE_KEYS.inventory]: nextInventory,
                  [STORAGE_KEYS.fifoLayers]: nextFifoLayers,
                  [STORAGE_KEYS.movements]: nextMovements,
                } : {}),
              },
              'صدور حواله از ورود سریع',
              'انبار و لجستیک',
              `${slipNum} — ${partyName}${targetItem ? ` (FIFO: ${sku})` : ''}`,
            );
          } catch (error) {
            showToast(`ثبت حواله سریع ناموفق بود؛ موجودی قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
            return false;
          }
          if (targetItem) {
            setInventory(nextInventory);
            setFifoLayers(nextFifoLayers);
            setMovements(nextMovements);
          }
          setWarehouseSlips(nextSlips);
          playAudioCue('success', audioEnabled);
          showToast(`حواله خروج ${slipNum} ثبت و موجودی FIFO کسر شد.`);
          return true;
        }}
        onClose={() => setMobileQuickEntryOpen(false)}
        onNotify={showToast}
      />

      <Suspense fallback={null}>
      {settingsModalOpen && <SettingsModal
        key={settingsInitialTab + String(settingsModalOpen)}
        open={settingsModalOpen}
        initialTab={settingsInitialTab}
        themeMode={themeMode}
        onChangeThemeMode={(mode) => {
          setThemeMode(mode);
          playAudioCue('click', audioEnabled);
        }}
        role={role}
        onChangeRole={handleChangeRole}
        operators={operators}
        onAddOperator={async (op) => {
          const nextOperators = [op, ...operators];
          try {
            await commitAuditedStorageBatch(
              {}, 'تعریف کاربر RBAC جدید', 'تنظیمات', `${op.fullName} (${op.role})`,
              undefined, [], {}, { [STORAGE_KEYS.operators]: nextOperators },
            );
            setOperators(nextOperators);
            playAudioCue('success', audioEnabled);
          } catch (error) {
            showToast(error instanceof Error ? `تعریف اپراتور ثبت نشد: ${error.message}` : 'تعریف اپراتور ثبت نشد.');
          }
        }}
        onSwitchOperator={handleSwitchOperator}
        onToggleOperatorActive={async (id) => {
          const target = operators.find((operator) => operator.id === id);
          if (!target) return;
          const nextOperators = operators.map((operator) =>
            operator.id === id ? { ...operator, active: !operator.active } : operator,
          );
          try {
            await commitAuditedStorageBatch(
              {},
              target.active ? 'غیرفعال‌کردن اپراتور' : 'فعال‌کردن اپراتور',
              'تنظیمات',
              target.fullName,
              undefined,
              [],
              {},
              { [STORAGE_KEYS.operators]: nextOperators },
            );
            setOperators(nextOperators);
            playAudioCue('success', audioEnabled);
          } catch (error) {
            showToast(error instanceof Error ? `تغییر وضعیت اپراتور ثبت نشد: ${error.message}` : 'تغییر وضعیت اپراتور ثبت نشد.');
          }
        }}
        onUpdateOperatorPin={async (id, pinHash) => {
          const nextOperators = operators.map((o) => (o.id === id ? { ...o, pinHash } : o));
          try {
            await commitAuditedStorageBatch(
              {}, 'به‌روزرسانی رمز PIN اپراتور', 'تنظیمات',
              pinHash ? 'تعیین / تغییر رمز PIN اختصاصی' : 'حذف رمز PIN اختصاصی',
              undefined, [], {}, { [STORAGE_KEYS.operators]: nextOperators },
            );
            setOperators(nextOperators);
            playAudioCue('success', audioEnabled);
          } catch (error) {
            showToast(error instanceof Error ? `تغییر PIN ثبت نشد: ${error.message}` : 'تغییر PIN ثبت نشد.');
          }
        }}
        userPrefs={userPrefs}
        onPeerPaired={handlePeerPaired}
        onResolvePeerConflict={handleResolvePeerConflict}
        onGetBackupSnapshot={handleGetBackupSnapshot}
        onUpdateUserPrefs={setUserPrefs}
        company={company}
        onUpdateCompany={handleUpdateCompany}
        invoiceSettings={invoiceSettings}
        onUpdateInvoiceSettings={handleUpdateInvoiceSettings}
        snapshots={snapshots}
        onCreateSnapshot={handleCreateSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
        onDeleteSnapshot={handleDeleteSnapshot}
        onImportBackup={handleImportBackup}
        onSelectiveReset={handleSelectiveReset}
        onResetDemo={handleResetDemo}
        canInstallPwa={Boolean(deferredPwaPrompt)}
        onInstallPwa={async () => {
          if (!deferredPwaPrompt) return;
          await deferredPwaPrompt.prompt();
          setDeferredPwaPrompt(null);
        }}
        compactHeaderNav={compactHeaderNav}
        onToggleCompactHeaderNav={() => setCompactHeaderNav((v) => !v)}
        onClose={() => setSettingsModalOpen(false)}
        onNotify={showToast}
      />}
      </Suspense>

      <Suspense fallback={null}>
      {printTarget && <PrintPreviewModal
        invoice={printTarget.invoice}
        journal={printTarget?.journal}
        company={company}
        invoiceSettings={invoiceSettings}
        currencyUnit={userPrefs.currencyUnit}
        onClose={() => setPrintTarget(null)}
        onOpenSendToCustomer={(inv) => {
          setPrintTarget(null);
          setSendCustomerInvoice(inv);
        }}
        onNotify={showToast}
      />}
      </Suspense>

      <SendToCustomerModal
        invoice={sendCustomerInvoice}
        company={company}
        currencyUnit={userPrefs.currencyUnit}
        onClose={() => setSendCustomerInvoice(null)}
        onMarkSent={async (invoiceId, channelLabel) => {
          const nextInvoices = invoices.map((inv) => inv.id === invoiceId ? {
            ...inv,
            status: inv.status === 'پیش‌نویس' ? 'ارسال شده' : inv.status,
            sentAt: getTodayShamsi(),
            sentVia: channelLabel,
          } : inv);
          try {
            await commitAuditedStorageBatch(
              { [STORAGE_KEYS.invoices]: nextInvoices },
              'ارسال فاکتور به مشتری',
              'فاکتورها',
              `فاکتور از طریق ${channelLabel} ارسال شد.`,
            );
          }
          catch (error) { showToast(`ثبت ارسال فاکتور ناموفق بود: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
          setInvoices(nextInvoices);
          
          playAudioCue('success', audioEnabled);
        }}
        onNotify={showToast}
      />

      <PeriodCloseModal
        open={periodCloseOpen}
        onClose={() => setPeriodCloseOpen(false)}
        onNavigate={(tab) => { setActiveTab(tab); setPeriodCloseOpen(false); }}
        fiscalYear={company.fiscalYear}
        currencyUnit={userPrefs.currencyUnit}
        journals={journals}
        accounts={accounts}
        invoices={invoices}
        inventory={inventory}
        cheques={cheques}
        isPeriodLocked={lockedFiscalYears.some((year) => normalizeFiscalYear(year) === normalizeFiscalYear(company.fiscalYear))}
        onLockPeriod={async () => {
          const year = normalizeFiscalYear(company.fiscalYear);
          const nextLockedYears = lockedFiscalYears.some((item) => normalizeFiscalYear(item) === year) ? lockedFiscalYears : [...lockedFiscalYears, year];
          try {
            await commitAuditedStorageBatch(
              { [STORAGE_KEYS.lockedFiscalYears]: nextLockedYears },
              'قفل دوره مالی',
              'عملیات پایان دوره',
              `سال مالی ${company.fiscalYear}`,
            );
          }
          catch (error) { showToast(`قفل دوره مالی ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setLockedFiscalYears(nextLockedYears);
          
          showToast(`دوره مالی ${toPersianDigits(company.fiscalYear)} قفل شد؛ تغییر یا حذف اسناد این سال مسدود است.`);
        }}
      />

      <CashShiftCloseModal
        open={cashShiftCloseOpen}
        onClose={() => setCashShiftCloseOpen(false)}
        accounts={accounts}
        journals={journals}
        invoices={invoices}
        operatorName={userPrefs.displayName}
        currencyUnit={userPrefs.currencyUnit}
        onCommitCloseShift={async (entry, action, details, shiftLogs) => {
          const nextJournals = entry ? [entry, ...journals] : journals;
          if (entry && hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals)) {
            throw new Error('دوره مالی جاری قفل است؛ سند تعدیل صندوق ثبت نشد.');
          }
          await commitAuditedStorageBatch(
            entry ? { [STORAGE_KEYS.journals]: nextJournals } : {},
            action,
            'خزانه و صندوق',
            details,
            undefined,
            [],
            {},
            { [CASH_SHIFT_LOG_STORAGE_KEY]: shiftLogs },
          );
          if (entry) {
            setJournals(nextJournals);

          }
        }}
        onNotify={showToast}
      />

      <SessionLockModal
        locked={sessionLocked}
        requiredPin={userPrefs.sessionPin}
        userName={userPrefs.displayName}
        operators={operators}
        onSwitchOperator={handleSwitchOperator}
        onUnlock={() => setSessionLocked(false)}
      />


      {fifoReturnDiagnostic && (
        <div className="fixed inset-0 z-[100] bg-black/50 grid place-items-center p-4 no-print" dir="rtl">
          <section role="dialog" aria-modal="true" aria-labelledby="fifo-return-diagnostic-title"
            className="w-full max-w-lg max-h-[85dvh] overflow-auto rounded-2xl bg-white dark:bg-slate-900 p-5 text-slate-900 dark:text-slate-100 shadow-xl space-y-4">
            <h2 id="fifo-return-diagnostic-title" className="font-bold text-lg">بررسی فقط‌خواندنی مرجوعی</h2>
            <p>فاکتور مبدأ <bdi>{fifoReturnDiagnostic.invoiceNumber}</bdi></p>
            {fifoReturnDiagnostic.rows.map((row) => (
              <div key={row.sku} className="rounded-lg border border-slate-300 dark:border-slate-600 p-3 space-y-1">
                <p className="font-bold"><bdi>{row.sku}</bdi></p>
                <p>مقدار فروش {row.sold.toLocaleString('fa-IR')}</p>
                <p>مجموع تخصیص FIFO {row.allocated.toLocaleString('fa-IR')}</p>
                <p>خروج کاردکس با مرجع همین فاکتور {row.outgoing === null ? 'یافت نشد' : row.outgoing.toLocaleString('fa-IR')}</p>
              </div>
            ))}
            <p className="text-sm">این مقادیر از سوابق فعلی خوانده شده‌اند. هیچ سندی اصلاح نشده است. برای رفع اختلاف، اسناد فروش و خروج همان زمان را تطبیق دهید.</p>
            <button type="button" onClick={() => setFifoReturnDiagnostic(null)}
              className="rounded-lg bg-slate-800 text-white px-4 py-2">بستن</button>
          </section>
        </div>
      )}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:bottom-20 end-3 sm:end-5 z-[95] max-w-[calc(100vw-1.5rem)] px-3.5 sm:px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[12px] font-semibold shadow-xl no-print flex items-center gap-3"
        >
          <span>{toastMsg}</span>
          {lastUndo && (
            <button
              type="button"
              onClick={handlePerformUndo}
              className="px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-[11px] cursor-pointer hover:bg-amber-300"
            >
              بازگردانی (Undo)
            </button>
          )}
        </div>
      )}
    </div>
  );
}


/** The workspace opens locally; pairing and backup are managed inside the app. */
export default function App() {
  return (
    <Suspense fallback={<div dir="rtl" className="min-h-screen grid place-items-center text-sm text-slate-600 dark:text-slate-300">در حال بارگذاری فضای کاری…</div>}>
      <HesabApp />
    </Suspense>
  );
}
