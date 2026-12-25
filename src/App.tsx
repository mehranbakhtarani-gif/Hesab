import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
const AiAssistantModal = lazy(() => import('./components/AiAssistantModal').then((module) => ({ default: module.AiAssistantModal })));
import { LoginScreen } from './components/LoginScreen';
import { CashShiftCloseModal } from './components/CashShiftCloseModal';
import { PeriodCloseModal } from './components/PeriodCloseModal';
import { SyncConflictPanel } from './components/SyncConflictPanel';
import { DurablePeerConflictPanel } from './components/DurablePeerConflictPanel';

import { BackgroundScene } from './components/BackgroundScene';
import { DesktopSidebar } from './components/DesktopSidebar';


import { HeaderBar } from './components/HeaderBar';





import { FloatingBottomActions } from './components/FloatingBottomActions';


const PrintPreviewModal = lazy(() => import('./components/PrintPreviewModal').then((module) => ({ default: module.PrintPreviewModal })));



import type { SettingsTabKey } from './components/SettingsModal';
const SettingsModal = lazy(() => import('./components/SettingsModal').then((module) => ({ default: module.SettingsModal })));

import { INITIAL_OFFLINE_QUEUE, resolveOfflineConflict } from './data/offlineQueue';
import { isEditableTarget } from './hooks/useAccountingShortcuts';
import { getSavedSharedDevice, getSavedSharedSession, isDeviceActivatedLocally } from './data/sharedSync';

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
import { getMeshRecordIdentityField, hasConflictingMeshRecordOverlap, isSupportedMeshDeltaPayload, mergeInvoiceSettings } from './data/meshSync';
import { ensureLocalMeshIdentity, loadPairedPeersFromIdb, savePairedPeerToIdb } from './data/indexedDbVault';
import { matchesPeerConflictOriginSnapshot, validatePeerConflictResolutionPacket } from './data/peerConflictResolutionProtocol';
import { acceptPeerAnswer, acceptPeerOffer, closePeerConnection, createPeerOffer, getConnectedPeerDeviceIds, sendPeerOperationToDevice, subscribeToPeerOperationAcks, subscribeToPeerOperations, subscribeToPeerPackets } from './data/webrtcPeerTransport';
import { acknowledgePeerOperation, createDurablePeerConflictId, finishDurablePeerConflictResolution, hasReceivedPeerOperation, hasReceivedPeerOperationForDiagnostics, listDurablePeerConflicts, listPendingPeerOperations, recordDurablePeerConflict, recordReceivedPeerOperation, startDurablePeerConflictResolution, type DurablePeerConflict } from './data/peerOperationJournal';
import { createPeerConflictResolutionOperationId, recoverResolvingPeerConflicts, resolveDurablePeerConflict } from './data/peerConflictRecovery';
import { flushDurableMeshOutbox, queueDurableMeshPacket, recoverPendingPeerPublicationIntents } from './data/peerOperationDelivery';
import { parseBackupRootSafely, validateBackupPayload } from './data/backupValidation';
import {
  exportBankReconciliationBackup,
  loadLastBankReconciliationSession,
  mergeIncomingBankReconciliationSession,
  prepareBankReconciliationBackupRestore,
  saveBankReconciliationSession,
} from './data/bankReconciliationStore';

async function publishPeerConflictResolution(
  conflict: {
    id: string;
    recordKey: string;
    originDeviceId?: string;
    operationId?: string | null;
    localPayload?: unknown;
    remotePayload?: unknown;
    detectedAt?: string;
  },
  choice: 'local' | 'remote',
  chosenPayload: unknown,
): Promise<void> {
  const originDeviceId = conflict.originDeviceId;
  if (!originDeviceId || originDeviceId === 'unknown') return;
  if (!isSupportedMeshDeltaPayload(conflict.recordKey, conflict.localPayload) ||
      !isSupportedMeshDeltaPayload(conflict.recordKey, conflict.remotePayload) ||
      !isSupportedMeshDeltaPayload(conflict.recordKey, chosenPayload)) {
    throw new Error('نسخه‌های تعارض برای انتشار P2P معتبر نیستند.');
  }
  const operationId = createPeerConflictResolutionOperationId(conflict.id);
  const packet = {
    type: 'CONFLICT_RESOLUTION' as const,
    // These envelope fields must remain byte-for-byte stable when startup recovery
    // republishes the same operation id after a crash.
    fromName: 'Hesab device',
    targetDeviceId: originDeviceId,
    conflictId: conflict.id,
    resolutionOperationId: operationId,
    originalOperationId: conflict.operationId ?? null,
    originalOriginDeviceId: originDeviceId,
    storageKey: conflict.recordKey,
    originSnapshot: conflict.remotePayload,
    resolverSnapshot: conflict.localPayload,
    choice,
    chosenPayload,
    sentAt: conflict.detectedAt || '1970-01-01T00:00:00.000Z',
  };
  const queuedOperationId = await queueDurableMeshPacket(packet, operationId, [originDeviceId]);
  if (queuedOperationId !== operationId) {
    throw new Error('پیام حل تعارض در صف پایدار دستگاه مقصد ثبت نشد.');
  }
}


import { resolveSharedSyncConflict, runSharedSyncCycle } from './data/sharedSyncEngine';
import { listLocalSyncConflicts, readLocalRecord, type LocalSyncConflict } from './data/localDatabase';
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
  buildBankReconciliationAdjustmentJournal,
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
  seedInitialFifoLayers,
  upgradeLegacySingleLineJournals,
} from './data/accountingCore';
import {
  broadcastMeshPacket,
  broadcastMeshPacketToLocalTabs,
  clearIndexedDbVault,
  createStorageRecoveryBundle,
  MESH_CHANNEL_NAME,
  MeshDeltaPacket,
  mirrorToIndexedDb,
  recoverMissingKeysFromIndexedDb,
  revokePairedPeerInIdb,
  saveAutoSnapshotToIdb,
  saveDurablePeerConflict,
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
  commitBackupRestoreBatch,
  setStorageConflictKeys,
  recoverMissingSharedRecordsFromLocalDatabase,
  createLocalFirstStorageRecoveryBundle,
  commitDurableStorageBatch,
  recoverPendingBackupRestore,
  repairPendingLocalStorageMirrors,
  STORAGE_KEYS,
  SHARED_STORAGE_KEY_MAP,
} from './data/storage';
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
const BankReconcileModal = lazyAfterFirstOpen<import('react').ComponentProps<typeof import('./components/GlobalModals').BankReconcileModal>>(
  () => import('./components/GlobalModals').then(({ BankReconcileModal }) => ({ default: BankReconcileModal })),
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

interface UndoPayload {
  label: string;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  inventory?: InventoryItem[];
  movements?: WarehouseMovement[];
  fifoLayers?: FifoCostLayer[];
}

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

function mergeRecordsByKey<T>(
  local: T[],
  incoming: T[],
  getKey: (item: T) => string,
  deletedRecordIds: string[] = [],
): T[] {
  if (!Array.isArray(incoming)) return local;
  const deleted = new Set(deletedRecordIds);
  const merged: T[] = [];
  const seen = new Set<string>();
  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    const key = getKey(item);
    if (!deleted.has(key) && !seen.has(key)) {
      merged.push(item);
      seen.add(key);
    }
  }
  for (const item of local) {
    if (!item || typeof item !== 'object') continue;
    const key = getKey(item);
    if (!deleted.has(key) && !seen.has(key)) {
      merged.push(item);
      seen.add(key);
    }
  }
  return merged;
}

/** Shared business state is hydrated from canonical IndexedDB behind the startup barrier. */
function loadInitialSharedState<T>(storageKey: string, fallback: T): T {
  return Object.prototype.hasOwnProperty.call(SHARED_STORAGE_KEY_MAP, storageKey)
    ? fallback
    : loadStored(storageKey, fallback);
}

function HesabApp() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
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
    loadInitialSharedState(STORAGE_KEYS.journals, INITIAL_JOURNAL_ENTRIES)
  );
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.invoices, INITIAL_INVOICES)
  );
  const [cheques, setCheques] = useState<ChequeItem[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.cheques, INITIAL_CHEQUES)
  );
  const [assets, setAssets] = useState<FixedAsset[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.assets, INITIAL_ASSETS)
  );
  const [inventory, setInventory] = useState<InventoryItem[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.inventory, INITIAL_INVENTORY)
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.purchaseOrders, [])
  );
  const [movements, setMovements] = useState<WarehouseMovement[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.movements, INITIAL_MOVEMENTS)
  );
  const [bankTxs, setBankTxs] = useState<BankTransaction[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.bankTxs, INITIAL_BANK_TXS)
  );
  const [currencies, setCurrencies] = useState<CurrencyRate[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.currencies, DEFAULT_CURRENCY_RATES)
  );
  const [parties, setParties] = useState<PartyRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.parties, INITIAL_PARTIES)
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
    loadInitialSharedState(STORAGE_KEYS.voucherTemplates, INITIAL_VOUCHER_TEMPLATES)
  );
  const [pettyCash, setPettyCash] = useState<PettyCashFund[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.pettyCash, INITIAL_PETTY_CASH)
  );
  const [recurringVouchers, setRecurringVouchers] = useState<RecurringVoucherRule[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.recurringVouchers, INITIAL_RECURRING_VOUCHERS)
  );
  const [bankLoans, setBankLoans] = useState<BankLoanRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.bankLoans, INITIAL_BANK_LOANS)
  );
  const [dyeLots, setDyeLots] = useState<DyeLotRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.dyeLots, INITIAL_DYE_LOTS)
  );
  const [warehouseSlips, setWarehouseSlips] = useState<WarehouseSlipRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.warehouseSlips, INITIAL_WAREHOUSE_SLIPS)
  );
  const [bomFormulas, setBomFormulas] = useState<BomFormulaRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.bomFormulas, INITIAL_BOM_FORMULAS)
  );
  const [installments, setInstallments] = useState<InstallmentPlanRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.installments, INITIAL_INSTALLMENT_PLANS)
  );
  const [pinnedInvoices, setPinnedInvoices] = useState<string[]>(() =>
    loadStored(STORAGE_KEYS.pinnedInvoices, [])
  );

  const [accounts, setAccounts] = useState<AccountNode[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.accounts, INITIAL_ACCOUNTS)
  );
  const [employees, setEmployees] = useState<EmployeeRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.employees, INITIAL_EMPLOYEES)
  );
  const [costCenters, setCostCenters] = useState<CostCenterRecord[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.costCenters, INITIAL_COST_CENTERS)
  );
  const [importDossiers, setImportDossiers] = useState<ImportDossier[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.importDossiers, INITIAL_IMPORT_DOSSIERS)
  );
  const [subcontractJobs, setSubcontractJobs] = useState<SubcontractJob[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.subcontractJobs, INITIAL_SUBCONTRACT_JOBS)
  );
  const [fifoLayers, setFifoLayers] = useState<FifoCostLayer[]>(() => {
    const stored = loadInitialSharedState<FifoCostLayer[]>(STORAGE_KEYS.fifoLayers, []);
    if (stored.length > 0) return stored;
    const inv = loadInitialSharedState(STORAGE_KEYS.inventory, INITIAL_INVENTORY);
    return seedInitialFifoLayers(inv);
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.auditLogs, INITIAL_AUDIT_LOGS)
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.notifications, INITIAL_NOTIFICATIONS)
  );
  const [savedFilterPresets, setSavedFilterPresets] = useState<SavedInvoiceFilterPreset[]>(() =>
    loadInitialSharedState(STORAGE_KEYS.filterPresets, DEFAULT_INVOICE_FILTER_PRESETS)
  );

  // Settings State
  const [company, setCompany] = useState<CompanySettings>(() =>
    loadInitialSharedState(STORAGE_KEYS.company, DEFAULT_COMPANY_SETTINGS)
  );
  const [userPrefs, setUserPrefs] = useState<UserPreferences>(() =>
    loadStored(STORAGE_KEYS.userPrefs, DEFAULT_USER_PREFERENCES)
  );
  // Serialize durable preference writes so rapid toggles build on the latest
  // committed snapshot instead of racing from the same render closure.
  const userPrefsRef = useRef(userPrefs);
  const pendingUserPrefsCommitsRef = useRef(0);
  const userPrefsCommitQueueRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (pendingUserPrefsCommitsRef.current === 0) userPrefsRef.current = userPrefs;
  }, [userPrefs]);
  const [lockedFiscalYears, setLockedFiscalYears] = useState<string[]>(() => loadInitialSharedState(STORAGE_KEYS.lockedFiscalYears, []));
  const [invoiceSettings, setInvoiceSettings] = useState<InvoicePrintSettings>(() =>
    loadInitialSharedState(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS)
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
  const [bankReconciliationOpen, setBankReconciliationOpen] = useState(false);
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
  const [lastUndo, setLastUndo] = useState<UndoPayload | null>(null);
  const [idbReady, setIdbReady] = useState(false);
  const [storageRecoveryConflicts, setStorageRecoveryConflicts] = useState<string[]>([]);
  const [storageRecoveryError, setStorageRecoveryError] = useState<string | null>(null);
  const [backupRestoreRecoveryBlocked, setBackupRestoreRecoveryBlocked] = useState(false);
  const [storagePersistenceEnabled, setStoragePersistenceEnabled] = useState(false);
  const [sharedSyncConflicts, setSharedSyncConflicts] = useState<LocalSyncConflict[]>([]);
  const [durablePeerConflicts, setDurablePeerConflicts] = useState<DurablePeerConflict[]>([]);
  const [sharedSyncError, setSharedSyncError] = useState<string | null>(null);
  const [cashShiftCloseOpen, setCashShiftCloseOpen] = useState(false);
  const [periodCloseOpen, setPeriodCloseOpen] = useState(false);
  const undoTimerRef = useRef<number | null>(null);
  const localTabIdRef = useRef(`tab-${Math.random().toString(36).slice(2, 10)}`);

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

  const handleResolveDurablePeerConflict = useCallback(async (conflictId: string, choice: 'local' | 'remote') => {
    try {
      const conflicts = await listDurablePeerConflicts(['open', 'resolving']);
      const conflict = conflicts.find((item) => item.id === conflictId);
      if (!conflict) throw new Error('تعارض پایدار موردنظر پیدا نشد.');
      await resolveDurablePeerConflict({
        conflictId,
        recordKey: conflict.recordKey,
        localPayload: conflict.localPayload,
        remotePayload: conflict.remotePayload,
        choice,
        originDeviceId: conflict.originDeviceId,
        operationId: conflict.operationId,
        fromName: userPrefs.deviceName || userPrefs.displayName || 'Hesab device',
      }, {
        isPayloadValid: isSupportedMeshDeltaPayload,
        beginResolution: (id, selectedChoice) => startDurablePeerConflictResolution(id, selectedChoice),
        commitPayload: commitPeerConflictPayload,
        finalizeConflict: (id) => finishDurablePeerConflictResolution(id),
        publishResolution: (request) => publishPeerConflictResolution({
          id: request.conflictId,
          recordKey: request.recordKey,
          originDeviceId: request.originDeviceId,
          operationId: request.operationId,
          localPayload: request.localPayload,
          remotePayload: request.remotePayload,
          detectedAt: conflict.detectedAt,
        }, request.choice, request.chosenPayload),
      });

      setDurablePeerConflicts(await listDurablePeerConflicts(['open', 'resolving']));
      showToast('نسخهٔ انتخاب‌شده پایدار ذخیره شد؛ برنامه برای بارگذاری دادهٔ نهایی بازآوری می‌شود.');
      window.setTimeout(() => window.location.reload(), 700);
    } catch (error) {
      showToast(error instanceof Error ? `حل تعارض P2P انجام نشد: ${error.message}` : 'حل تعارض P2P انجام نشد؛ انتخاب و دادهٔ محلی حفظ شدند.');
      setDurablePeerConflicts(await listDurablePeerConflicts(['open', 'resolving']).catch(() => []));
    }
  }, [showToast]);

  const handlePerformUndo = useCallback(async () => {
    if (!lastUndo) return;
    const undoPeerIntents = [
      createPeerPublicationIntent(STORAGE_KEYS.journals, lastUndo.journals),
      createPeerPublicationIntent(STORAGE_KEYS.invoices, lastUndo.invoices),
      createPeerPublicationIntent(STORAGE_KEYS.cheques, lastUndo.cheques),
      ...(lastUndo.inventory ? [createPeerPublicationIntent(STORAGE_KEYS.inventory, lastUndo.inventory)] : []),
      ...(lastUndo.movements ? [createPeerPublicationIntent(STORAGE_KEYS.movements, lastUndo.movements)] : []),
      ...(lastUndo.fifoLayers ? [createPeerPublicationIntent(STORAGE_KEYS.fifoLayers, lastUndo.fifoLayers)] : []),
    ];
    try {
      await commitDurableStorageBatch({
        [STORAGE_KEYS.journals]: lastUndo.journals,
        [STORAGE_KEYS.invoices]: lastUndo.invoices,
        [STORAGE_KEYS.cheques]: lastUndo.cheques,
        ...(lastUndo.inventory ? { [STORAGE_KEYS.inventory]: lastUndo.inventory } : {}),
        ...(lastUndo.movements ? { [STORAGE_KEYS.movements]: lastUndo.movements } : {}),
        ...(lastUndo.fifoLayers ? { [STORAGE_KEYS.fifoLayers]: lastUndo.fifoLayers } : {}),
      }, [], undoPeerIntents);
    } catch (error) {
      showToast(`بازگردانی پایدار ناموفق بود؛ اطلاعات تغییر نکرد. ${error instanceof Error ? error.message : ''}`);
      return;
    }
    setJournals(lastUndo.journals);
    setInvoices(lastUndo.invoices);
    setCheques(lastUndo.cheques);
    if (lastUndo.inventory) setInventory(lastUndo.inventory);
    if (lastUndo.movements) setMovements(lastUndo.movements);
    if (lastUndo.fifoLayers) setFifoLayers(lastUndo.fifoLayers);
    const lbl = lastUndo.label;
    setLastUndo(null);
    playAudioCue('click', audioEnabled);
    showToast(`عملیات «${lbl}» با موفقیت بازگردانی شد.`);
  }, [lastUndo, audioEnabled, showToast]);

  const appendAudit = (action: string, module: string, details: string) => {
    const entry: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      timestamp: getTodayShamsi(),
      user: userPrefs.displayName,
      role,
      action,
      module,
      details,
    };
    setAuditLogs((prev) => [entry, ...prev]);
  };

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

  // Replay interrupted restores, reconcile mirrors, then hydrate shared React state from canonical IndexedDB.
  useEffect(() => {
    let active = true;
    recoverPendingBackupRestore()
      .then(async (backupRestoreRecovery) => {
        if (backupRestoreRecovery.mirrorPendingKeys.length > 0) {
          setStorageRecoveryError(
            `بازیابی تنظیمات دستگاه در localStorage معلق ماند (${backupRestoreRecovery.mirrorPendingKeys.join(', ')}). داده‌های تجاری در IndexedDB مستقل و قابل ثبت باقی می‌مانند؛ بازیابی تنظیمات در بارگذاری بعدی دوباره تلاش می‌شود.`,
          );
        }
        // Retry only mirror writes whose legacy baseline is unchanged. The repair
        // helper preserves divergent copies for the conflict gate below.
        await repairPendingLocalStorageMirrors();

        // A crash may leave a peer conflict in 'resolving' after its selected
        // payload was recorded but before the journal was finalized. Replay the
        // same validated durable commit before any React state is hydrated.
        const resolvingPeerConflicts = await listDurablePeerConflicts(['resolving']);
        const peerConflictRecovery = await recoverResolvingPeerConflicts({
          conflicts: resolvingPeerConflicts,
          isPayloadValid: isSupportedMeshDeltaPayload,
          commitPayload: commitPeerConflictPayload,
          publishResolution: (conflict, choice, chosenPayload) => publishPeerConflictResolution(conflict, choice, chosenPayload),
          finalizeConflict: (conflictId) => finishDurablePeerConflictResolution(conflictId),
        });
        if (!active) return;
        setDurablePeerConflicts(await listDurablePeerConflicts(['open', 'resolving']));

        const legacyRecovery = await recoverMissingKeysFromIndexedDb(Object.values(STORAGE_KEYS));
        const localFirstRecovery = await recoverMissingSharedRecordsFromLocalDatabase(Object.values(STORAGE_KEYS));
        if (!active) return;
        const conflictingKeys = [...new Set([...legacyRecovery.conflictingKeys, ...localFirstRecovery.conflictingKeys])];
        const recoveredValues = { ...legacyRecovery.recoveredValues, ...localFirstRecovery.recoveredValues, ...backupRestoreRecovery.recoveredValues };
        // A replayed resolution is the persisted user choice. It takes precedence
        // over compatibility-vault projections during startup hydration.
        Object.assign(recoveredValues, peerConflictRecovery.recoveredValues);
        // If either durable store disagrees with localStorage, do not hydrate
        // a competing copy into React state.
        for (const key of conflictingKeys) delete recoveredValues[key];

        // FIFO layers are a derived opening projection when the stored collection
        // is empty. Rebuild that projection from the canonical inventory before
        // exposing React state; otherwise hydrating an empty legacy mirror would
        // erase the layers that the synchronous initializer derived from stock.
        const fifoLayersKey = STORAGE_KEYS.fifoLayers;
        const inventoryKey = STORAGE_KEYS.inventory;
        const explicitFifoRestore = Object.prototype.hasOwnProperty.call(backupRestoreRecovery.recoveredValues, fifoLayersKey)
          || Object.prototype.hasOwnProperty.call(peerConflictRecovery.recoveredValues, fifoLayersKey);
        if (
          !explicitFifoRestore
          && !conflictingKeys.includes(fifoLayersKey)
          && !conflictingKeys.includes(inventoryKey)
          && (!Array.isArray(recoveredValues[fifoLayersKey]) || (recoveredValues[fifoLayersKey] as FifoCostLayer[]).length === 0)
        ) {
          const canonicalInventory = (recoveredValues[inventoryKey] as InventoryItem[] | undefined) ?? inventory;
          const rebuiltFifoLayers = seedInitialFifoLayers(canonicalInventory);
          if (rebuiltFifoLayers.length > 0) {
            await commitDurableStorageBatch({ [fifoLayersKey]: rebuiltFifoLayers });
            recoveredValues[fifoLayersKey] = rebuiltFifoLayers;
          }
        }
        const hydratedKeys = Object.keys(recoveredValues);
        const recoveryCount = new Set([
          ...Object.keys(legacyRecovery.recoveredValues),
          ...localFirstRecovery.recoveredKeys,
          ...localFirstRecovery.seededKeys,
          ...Object.keys(backupRestoreRecovery.recoveredValues),
        ]).size;
        setStorageConflictKeys(conflictingKeys);
        if (conflictingKeys.length > 0) {
          setStorageRecoveryConflicts(conflictingKeys);
          showToast(`${toPersianDigits(conflictingKeys.length)} کلید بین localStorage و IndexedDB اختلاف دارد؛ برای جلوگیری از حذف اطلاعات، نسخه‌ها خودکار جایگزین نمی‌شوند.`);
        }
        if (hydratedKeys.length > 0) {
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
          if (recoveredValues[STORAGE_KEYS.auditLogs]) setAuditLogs(recoveredValues[STORAGE_KEYS.auditLogs] as AuditLogEntry[]);
          if (recoveredValues[STORAGE_KEYS.notifications]) setNotifications(recoveredValues[STORAGE_KEYS.notifications] as NotificationItem[]);
          if (recoveredValues[STORAGE_KEYS.filterPresets]) setSavedFilterPresets(recoveredValues[STORAGE_KEYS.filterPresets] as SavedInvoiceFilterPreset[]);
          if (recoveredValues[STORAGE_KEYS.voucherTemplates]) setVoucherTemplates(recoveredValues[STORAGE_KEYS.voucherTemplates] as VoucherTemplateRecord[]);
          if (recoveredValues[STORAGE_KEYS.pettyCash]) setPettyCash(recoveredValues[STORAGE_KEYS.pettyCash] as PettyCashFund[]);
          if (recoveredValues[STORAGE_KEYS.recurringVouchers]) setRecurringVouchers(recoveredValues[STORAGE_KEYS.recurringVouchers] as RecurringVoucherRule[]);
          if (recoveredValues[STORAGE_KEYS.bankLoans]) setBankLoans(recoveredValues[STORAGE_KEYS.bankLoans] as BankLoanRecord[]);
          if (recoveredValues[STORAGE_KEYS.dyeLots]) setDyeLots(recoveredValues[STORAGE_KEYS.dyeLots] as DyeLotRecord[]);
          if (recoveredValues[STORAGE_KEYS.warehouseSlips]) setWarehouseSlips(recoveredValues[STORAGE_KEYS.warehouseSlips] as WarehouseSlipRecord[]);
          if (recoveredValues[STORAGE_KEYS.bomFormulas]) setBomFormulas(recoveredValues[STORAGE_KEYS.bomFormulas] as BomFormulaRecord[]);
          if (recoveredValues[STORAGE_KEYS.installments]) setInstallments(recoveredValues[STORAGE_KEYS.installments] as InstallmentPlanRecord[]);
          if (recoveredValues[STORAGE_KEYS.pinnedInvoices]) setPinnedInvoices(recoveredValues[STORAGE_KEYS.pinnedInvoices] as string[]);
          if (recoveredValues[STORAGE_KEYS.operators]) setOperators(recoveredValues[STORAGE_KEYS.operators] as RbacOperatorRecord[]);
          if (recoveredValues[STORAGE_KEYS.offlineQueue]) setOfflineQueue(recoveredValues[STORAGE_KEYS.offlineQueue] as OfflineQueueItem[]);
          if (recoveredValues[STORAGE_KEYS.snapshots]) setSnapshots(recoveredValues[STORAGE_KEYS.snapshots] as LocalSnapshotRecord[]);
          if (recoveredValues[STORAGE_KEYS.company]) setCompany(recoveredValues[STORAGE_KEYS.company] as CompanySettings);
          if (recoveredValues[STORAGE_KEYS.lockedFiscalYears]) setLockedFiscalYears(recoveredValues[STORAGE_KEYS.lockedFiscalYears] as string[]);
          if (recoveredValues[STORAGE_KEYS.invoiceSettings]) setInvoiceSettings(recoveredValues[STORAGE_KEYS.invoiceSettings] as InvoicePrintSettings);
          if (recoveredValues[STORAGE_KEYS.userPrefs]) {
            const restoredPrefs = recoveredValues[STORAGE_KEYS.userPrefs] as Partial<UserPreferences>;
            setUserPrefs((current) => ({
              ...DEFAULT_USER_PREFERENCES,
              ...current,
              ...restoredPrefs,
              customThemeColors: {
                ...DEFAULT_USER_PREFERENCES.customThemeColors!,
                ...current.customThemeColors,
                ...(restoredPrefs.customThemeColors && typeof restoredPrefs.customThemeColors === 'object'
                  ? restoredPrefs.customThemeColors
                  : {}),
              },
              topBarPrefs: {
                ...DEFAULT_USER_PREFERENCES.topBarPrefs!,
                ...current.topBarPrefs,
                ...(restoredPrefs.topBarPrefs && typeof restoredPrefs.topBarPrefs === 'object'
                  ? restoredPrefs.topBarPrefs
                  : {}),
              },
              permissions: {
                ...DEFAULT_USER_PREFERENCES.permissions,
                ...current.permissions,
                ...(restoredPrefs.permissions && typeof restoredPrefs.permissions === 'object'
                  ? restoredPrefs.permissions
                  : {}),
              },
            }));
          }
          if (recoveredValues[STORAGE_KEYS.role]) setRole(recoveredValues[STORAGE_KEYS.role] as UserRole);
        }
        if (recoveryCount > 0) {
          showToast(
            `${toPersianDigits(recoveryCount)} کلید اطلاعاتی از نسخهٔ پایدار محلی بازیابی یا به مخزن اصلی منتقل شد.`
          );
        }
      })
      .catch((error) => {
        if (!active) return;
        setStorageRecoveryError(error instanceof Error ? error.message : 'بازیابی اطلاعات متوقف شد.');
        setBackupRestoreRecoveryBlocked(true);
      })
      .finally(() => {
        if (active) {
          setIdbReady(true);
          if (import.meta.env.VITE_E2E_STORAGE_TESTS === 'true') {
            (window as Window & { __hesabStorageReady?: boolean }).__hesabStorageReady = true;
          }
        }
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  const isFiscalYearLocked = useCallback(
    (date: string) => isFiscalYearLockedInYears(lockedFiscalYears, date),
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
      const conflictsByKey = new Map<string, { key: string; localStorageRaw: string | null; indexedDbPresent: boolean; indexedDbValue?: unknown; localFirstIndexedDbPresent?: boolean; localFirstIndexedDbValue?: unknown; localFirstIndexedDbDeleted?: boolean; localStorageAccessible?: boolean; store?: string }>(legacyBundle.conflicts.map((item) => [item.key, item]));
      for (const item of localFirstBundle.conflicts) {
        const existing = conflictsByKey.get(item.key);
        conflictsByKey.set(item.key, existing
          ? { ...existing, localFirstIndexedDbPresent: item.indexedDbPresent, localFirstIndexedDbValue: item.indexedDbValue, ...(item.indexedDbDeleted ? { localFirstIndexedDbDeleted: true } : {}), ...(item.localStorageAccessible === false ? { localStorageAccessible: false } : {}) }
          : { ...item, localFirstIndexedDbPresent: item.indexedDbPresent, localFirstIndexedDbValue: item.indexedDbValue, ...(item.indexedDbDeleted ? { localFirstIndexedDbDeleted: true } : {}), ...(item.localStorageAccessible === false ? { localStorageAccessible: false } : {}) });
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

  const persistDomainKey = useCallback(
    <T,>(key: string, value: T) => {
      // Do not let mount-time React effects write their localStorage snapshot
      // back into IndexedDB before the async recovery comparison has inspected
      // both copies. The callback identity changes when idbReady flips, so the
      // latest state is persisted after recovery has registered conflict keys.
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
      void saveStored(key, value)
        .then(() => {
          if (!idbReady) return;
          // The canonical local-first IndexedDB record and its localStorage
          // compatibility mirror are already committed by saveStored. The
          // older vault is an additional recovery mirror, not the commit
          // boundary; its failure must not be reported as a failed business save.
          return mirrorToIndexedDb(key, value).catch(() => {
            showToast('داده در مخزن اصلی محلی ثبت شد؛ به‌روزرسانی نسخهٔ پشتیبان قدیمی ناموفق بود.');
          });
        })
        .catch(() => {
          showToast('ذخیرهٔ پایدار در مخزن اصلی محلی تأیید نشد؛ تغییر را موفق تلقی نکنید و بستهٔ بازیابی تهیه کنید.');
        });
    },
    [idbReady, storagePersistenceEnabled, storageRecoveryConflicts, hasClosedPeriodMutation, showToast]
  );

  // Shared sync starts only after the legacy IndexedDB vault has recovered.
  // Local-first operation remains available when no valid shared session exists.
  useEffect(() => {
    if (!idbReady) return;
    let active = true;
    const refreshConflicts = async () => {
      try {
        const conflicts = await listLocalSyncConflicts();
        if (active) setSharedSyncConflicts(conflicts.filter((item) => item.status === 'open'));
      } catch { /* local conflict view is best-effort */ }
    };
    void refreshConflicts();
    if (!isOnline || !getSavedSharedSession()) return () => { active = false; };
    const sync = async () => {
      try {
        const result = await runSharedSyncCycle();
        if (active) setSharedSyncError(null);
        await refreshConflicts();
        if (active && result.appliedRemote > 0) {
          // Remote records are committed to localStorage before this reload;
          // App state is initialized from those canonical local values.
          window.location.reload();
        }
      } catch (error) {
        // Terminal idempotency failures must be visible. The immutable batch remains
        // in IndexedDB and is deliberately not discarded or silently regenerated.
        const failure = error as Error & { code?: string };
        if (active && (
          failure.code === 'LEGACY_RECEIPT_UNVERIFIABLE' ||
          failure.code === 'IDEMPOTENCY_KEY_REUSED' ||
          failure.code === 'OPERATION_DEVICE_MISMATCH'
        )) {
          setSharedSyncError(failure.message);
        }
      }
    };
    void sync();
    const interval = window.setInterval(() => { void sync(); }, 30_000);
    const handleOnline = () => { void sync(); };
    window.addEventListener('online', handleOnline);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('online', handleOnline);
    };
  }, [idbReady, isOnline]);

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
  useEffect(() => persistDomainKey(STORAGE_KEYS.auditLogs, auditLogs), [auditLogs, persistDomainKey]);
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
    async (pkt: MeshDeltaPacket, operationId?: string, authenticatedSenderId?: string): Promise<boolean> => {
      if (!pkt || pkt.fromDeviceId === localTabIdRef.current) return true;
      if (pkt.type === 'CONFLICT_RESOLUTION') {
        if (!operationId || !authenticatedSenderId) return false;
        const localMeshIdentity = await ensureLocalMeshIdentity();
        const resolution = validatePeerConflictResolutionPacket(
          pkt,
          authenticatedSenderId,
          localMeshIdentity.deviceId,
          isSupportedMeshDeltaPayload,
          operationId,
        );
        if (!resolution) {
          showToast('پیام حل تعارض P2P معتبر یا متعلق به این دستگاه نیست؛ ACK صادر نمی‌شود.');
          return false;
        }
        const canonicalRecordKey = SHARED_STORAGE_KEY_MAP[resolution.storageKey];
        if (!canonicalRecordKey) return false;
        const currentCanonicalPayload = await readLocalRecord(canonicalRecordKey);
        if (!matchesPeerConflictOriginSnapshot(currentCanonicalPayload, resolution)) {
          try {
            const conflictId = createDurablePeerConflictId({
              operationId: resolution.resolutionOperationId,
              originDeviceId: authenticatedSenderId,
              recordKey: resolution.storageKey,
              detectedAt: resolution.sentAt,
            });
            const durableConflict = await recordDurablePeerConflict({
              id: conflictId,
              operationId: resolution.resolutionOperationId,
              originDeviceId: authenticatedSenderId,
              recordKey: resolution.storageKey,
              localPayload: currentCanonicalPayload ?? [],
              remotePayload: resolution.chosenPayload,
              detectedAt: resolution.sentAt,
            });
            setDurablePeerConflicts((current) => [...current.filter((item) => item.id !== durableConflict.id), durableConflict]);
          } catch {
            return false;
          }
          showToast('نسخهٔ مبدأ از زمان تعارض تغییر کرده است؛ پیام بدون اعمال، به‌عنوان تعارض پایدار ثبت شد و دریافت آن تأیید شد.');
          return true;
        }

        const resolvedPayload = resolution.storageKey === STORAGE_KEYS.lockedFiscalYears
          ? Array.from(new Set([...lockedFiscalYears, ...(resolution.chosenPayload as string[])]))
          : resolution.chosenPayload;
        await commitDurableStorageBatch({ [resolution.storageKey]: resolvedPayload });
        switch (resolution.storageKey) {
          case STORAGE_KEYS.journals: setJournals(resolution.chosenPayload as JournalEntry[]); break;
          case STORAGE_KEYS.invoices: setInvoices(resolution.chosenPayload as InvoiceRecord[]); break;
          case STORAGE_KEYS.cheques: setCheques(resolution.chosenPayload as ChequeItem[]); break;
          case STORAGE_KEYS.inventory: setInventory(resolution.chosenPayload as InventoryItem[]); break;
          case STORAGE_KEYS.purchaseOrders: setPurchaseOrders(resolution.chosenPayload as PurchaseOrderRecord[]); break;
          case STORAGE_KEYS.fifoLayers: setFifoLayers(resolution.chosenPayload as FifoCostLayer[]); break;
          case STORAGE_KEYS.parties: setParties(resolution.chosenPayload as PartyRecord[]); break;
          case STORAGE_KEYS.movements: setMovements(resolution.chosenPayload as WarehouseMovement[]); break;
          case STORAGE_KEYS.bankTxs: setBankTxs(resolution.chosenPayload as BankTransaction[]); break;
          case STORAGE_KEYS.assets: setAssets(resolution.chosenPayload as FixedAsset[]); break;
          case STORAGE_KEYS.accounts: setAccounts(resolution.chosenPayload as AccountNode[]); break;
          case STORAGE_KEYS.currencies: setCurrencies(resolution.chosenPayload as CurrencyRate[]); break;
          case STORAGE_KEYS.employees: setEmployees(resolution.chosenPayload as typeof employees); break;
          case STORAGE_KEYS.costCenters: setCostCenters(resolution.chosenPayload as typeof costCenters); break;
          case STORAGE_KEYS.importDossiers: setImportDossiers(resolution.chosenPayload as typeof importDossiers); break;
          case STORAGE_KEYS.voucherTemplates: setVoucherTemplates(resolution.chosenPayload as typeof voucherTemplates); break;
          case STORAGE_KEYS.pettyCash: setPettyCash(resolution.chosenPayload as typeof pettyCash); break;
          case STORAGE_KEYS.recurringVouchers: setRecurringVouchers(resolution.chosenPayload as typeof recurringVouchers); break;
          case STORAGE_KEYS.bankLoans: setBankLoans(resolution.chosenPayload as typeof bankLoans); break;
          case STORAGE_KEYS.lockedFiscalYears: setLockedFiscalYears(resolvedPayload as typeof lockedFiscalYears); break;
          case STORAGE_KEYS.company: setCompany(resolution.chosenPayload as CompanySettings); break;
      case STORAGE_KEYS.invoiceSettings: setInvoiceSettings(resolution.chosenPayload as InvoicePrintSettings); break;
          default: return false;
        }
        showToast('نتیجهٔ حل تعارض از دستگاه همتا پس از تطبیق نسخهٔ مبدأ به‌صورت پایدار اعمال شد.');
        return true;
      }
      if (pkt.type === 'BANK_RECONCILIATION_SESSION') {
        if (!operationId || !authenticatedSenderId || pkt.fromDeviceId !== authenticatedSenderId) return false;
        try {
          const result = await mergeIncomingBankReconciliationSession(pkt.payload);
          window.dispatchEvent(new CustomEvent('hesab:bank-reconciliation-updated'));
          showToast(result.conflictRowIds.length
            ? `گزارش تطبیق بانکی دریافت شد؛ ${result.conflictRowIds.length} ردیف دارای تصمیم هم‌زمان است و برای بازبینی نگه داشته شد.`
            : 'گزارش و سابقهٔ تصمیم‌های تطبیق بانکی پس از ذخیرهٔ پایدار از دستگاه همتا دریافت شد.');
          return true;
        } catch (error) {
          showToast(error instanceof Error
            ? `گزارش تطبیق بانکی همتا ذخیره نشد و ACK صادر نمی‌شود: ${error.message}`
            : 'گزارش تطبیق بانکی همتا ذخیره نشد و ACK صادر نمی‌شود.');
          return false;
        }
      }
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
      } else if (pkt.type === 'REVOKE_PEER' && pkt.targetDeviceId) {
        await revokePairedPeerInIdb(pkt.targetDeviceId, false);
        showToast('دسترسی دستگاه همتا لغو و همگام شد.');
      } else if (pkt.type === 'STATE_DELTA' && pkt.storageKey && pkt.payload !== undefined) {
        if (!isSupportedMeshDeltaPayload(pkt.storageKey, pkt.payload) ||
            (pkt.deletedRecordIds !== undefined &&
              (!Array.isArray(pkt.deletedRecordIds) ||
                pkt.deletedRecordIds.some((id) => typeof id !== 'string' || id.trim().length === 0) ||
                new Set(pkt.deletedRecordIds).size !== pkt.deletedRecordIds.length ||
                pkt.deletedRecordIds.some((id) => (pkt.payload as unknown[]).some((row) =>
                  row && typeof row === 'object' && !Array.isArray(row) &&
                  (row as { id?: unknown }).id === id))))) {
          showToast('پیام P2P نامعتبر یا پشتیبانی‌نشده بود؛ تأیید دریافت صادر نمی‌شود.');
          return false;
        }
        const localPayloadByKey: Record<string, unknown> = {
          [STORAGE_KEYS.journals]: journals,
          [STORAGE_KEYS.invoices]: invoices,
          [STORAGE_KEYS.cheques]: cheques,
          [STORAGE_KEYS.inventory]: inventory,
          [STORAGE_KEYS.purchaseOrders]: purchaseOrders,
          [STORAGE_KEYS.fifoLayers]: fifoLayers,
          [STORAGE_KEYS.parties]: parties,
          [STORAGE_KEYS.movements]: movements,
          [STORAGE_KEYS.bankTxs]: bankTxs,
          [STORAGE_KEYS.assets]: assets,
          [STORAGE_KEYS.accounts]: accounts,
          [STORAGE_KEYS.currencies]: currencies,
          [STORAGE_KEYS.dyeLots]: dyeLots,
          [STORAGE_KEYS.installments]: installments,
          [STORAGE_KEYS.warehouseSlips]: warehouseSlips,
          [STORAGE_KEYS.bomFormulas]: bomFormulas,
          [STORAGE_KEYS.subcontractJobs]: subcontractJobs,
          [STORAGE_KEYS.employees]: employees,
          [STORAGE_KEYS.costCenters]: costCenters,
          [STORAGE_KEYS.importDossiers]: importDossiers,
          [STORAGE_KEYS.voucherTemplates]: voucherTemplates,
          [STORAGE_KEYS.pettyCash]: pettyCash,
          [STORAGE_KEYS.recurringVouchers]: recurringVouchers,
          [STORAGE_KEYS.bankLoans]: bankLoans,
          [STORAGE_KEYS.lockedFiscalYears]: lockedFiscalYears,
          [STORAGE_KEYS.company]: company,
          [STORAGE_KEYS.invoiceSettings]: invoiceSettings,
        };
        if (hasConflictingMeshRecordOverlap(pkt.storageKey, localPayloadByKey[pkt.storageKey], pkt.payload, pkt.deletedRecordIds ?? [])) {
          try {
            const conflictId = createDurablePeerConflictId({
              operationId,
              originDeviceId: pkt.fromDeviceId || 'unknown',
              recordKey: pkt.storageKey,
              detectedAt: pkt.sentAt,
            });
            const durableConflict = await recordDurablePeerConflict({
              id: conflictId,
              operationId: operationId ?? null,
              originDeviceId: pkt.fromDeviceId || 'unknown',
              recordKey: pkt.storageKey,
              localPayload: localPayloadByKey[pkt.storageKey],
              remotePayload: pkt.payload,
            });
            setDurablePeerConflicts((current) => [...current.filter((item) => item.id !== durableConflict.id), durableConflict]);
            // Keep the legacy settings projection during migration; the canonical journal
            // write above must succeed first so conflict recovery is not tied to that vault.
            await saveDurablePeerConflict({
              id: conflictId,
              storageKey: pkt.storageKey,
              fromDeviceId: pkt.fromDeviceId || 'unknown',
              fromName: pkt.fromName || 'دستگاه همتا',
              sentAt: pkt.sentAt,
              localPayload: localPayloadByKey[pkt.storageKey],
              remotePayload: pkt.payload,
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
          try {
            const conflictId = createDurablePeerConflictId({
              operationId,
              originDeviceId: pkt.fromDeviceId || 'unknown',
              recordKey: pkt.storageKey,
              detectedAt: pkt.sentAt,
            });
            const durableConflict = await recordDurablePeerConflict({
              id: conflictId,
              operationId: operationId ?? null,
              originDeviceId: pkt.fromDeviceId || 'unknown',
              recordKey: pkt.storageKey,
              localPayload: localPayloadByKey[pkt.storageKey],
              remotePayload: pkt.payload,
              detectedAt: pkt.sentAt,
            });
            setDurablePeerConflicts((current) => [...current.filter((item) => item.id !== durableConflict.id), durableConflict]);
          } catch (error) {
            showToast(error instanceof Error
              ? `تعارض دستی در ژورنال پایدار ثبت نشد؛ ACK صادر نمی‌شود: ${error.message}`
              : 'تعارض دستی در ژورنال پایدار ثبت نشد؛ ACK صادر نمی‌شود.');
            return false;
          }
          showToast(`تعارض P2P از «${pkt.fromName}» در ژورنال پایدار ثبت شد؛ هیچ نسخه‌ای جایگزین نشد.`);
          return true;
        }

        let nextValue: unknown;
        let applyState: (() => void) | null = null;
        if (pkt.storageKey === STORAGE_KEYS.journals) {
          nextValue = mergeRecordsByKey(journals, pkt.payload as JournalEntry[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setJournals(nextValue as JournalEntry[]);
        } else if (pkt.storageKey === STORAGE_KEYS.invoices) {
          nextValue = mergeRecordsByKey(invoices, pkt.payload as InvoiceRecord[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setInvoices(nextValue as InvoiceRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.cheques) {
          nextValue = mergeRecordsByKey(cheques, pkt.payload as ChequeItem[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setCheques(nextValue as ChequeItem[]);
        } else if (pkt.storageKey === STORAGE_KEYS.inventory) {
          nextValue = mergeRecordsByKey(inventory, pkt.payload as InventoryItem[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setInventory(nextValue as InventoryItem[]);
        } else if (pkt.storageKey === STORAGE_KEYS.purchaseOrders) {
          nextValue = mergeRecordsByKey(purchaseOrders, pkt.payload as PurchaseOrderRecord[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setPurchaseOrders(nextValue as PurchaseOrderRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.fifoLayers) {
          nextValue = mergeRecordsByKey(fifoLayers, pkt.payload as FifoCostLayer[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setFifoLayers(nextValue as FifoCostLayer[]);
        } else if (pkt.storageKey === STORAGE_KEYS.parties) {
          nextValue = mergeRecordsByKey(parties, pkt.payload as PartyRecord[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setParties(nextValue as PartyRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.movements) {
          nextValue = mergeRecordsByKey(movements, pkt.payload as WarehouseMovement[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setMovements(nextValue as WarehouseMovement[]);
        } else if (pkt.storageKey === STORAGE_KEYS.bankTxs) {
          nextValue = mergeRecordsByKey(bankTxs, pkt.payload as BankTransaction[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setBankTxs(nextValue as BankTransaction[]);
        } else if (pkt.storageKey === STORAGE_KEYS.assets) {
          nextValue = mergeRecordsByKey(assets, pkt.payload as FixedAsset[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setAssets(nextValue as FixedAsset[]);
        } else if (pkt.storageKey === STORAGE_KEYS.accounts) {
          nextValue = mergeRecordsByKey(accounts, pkt.payload as AccountNode[], (r) => r.code, pkt.deletedRecordIds ?? []);
          applyState = () => setAccounts(nextValue as AccountNode[]);
        } else if (pkt.storageKey === STORAGE_KEYS.currencies) {
          nextValue = mergeRecordsByKey(currencies, pkt.payload as CurrencyRate[], (r) => r.code, pkt.deletedRecordIds ?? []);
          applyState = () => setCurrencies(nextValue as CurrencyRate[]);
        } else if (pkt.storageKey === STORAGE_KEYS.dyeLots) {
          nextValue = mergeRecordsByKey(dyeLots, pkt.payload as DyeLotRecord[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setDyeLots(nextValue as DyeLotRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.installments) {
          nextValue = mergeRecordsByKey(installments, pkt.payload as InstallmentPlanRecord[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setInstallments(nextValue as InstallmentPlanRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.warehouseSlips) {
          nextValue = mergeRecordsByKey(warehouseSlips, pkt.payload as WarehouseSlipRecord[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setWarehouseSlips(nextValue as WarehouseSlipRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.bomFormulas) {
          nextValue = mergeRecordsByKey(bomFormulas, pkt.payload as BomFormulaRecord[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setBomFormulas(nextValue as BomFormulaRecord[]);
        } else if (pkt.storageKey === STORAGE_KEYS.subcontractJobs) {
          nextValue = mergeRecordsByKey(subcontractJobs, pkt.payload as SubcontractJob[], (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setSubcontractJobs(nextValue as SubcontractJob[]);
        } else if (pkt.storageKey === STORAGE_KEYS.employees) {
          nextValue = mergeRecordsByKey(employees, pkt.payload as typeof employees, (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setEmployees(nextValue as typeof employees);
        } else if (pkt.storageKey === STORAGE_KEYS.costCenters) {
          nextValue = mergeRecordsByKey(costCenters, pkt.payload as typeof costCenters, (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setCostCenters(nextValue as typeof costCenters);
        } else if (pkt.storageKey === STORAGE_KEYS.importDossiers) {
          nextValue = mergeRecordsByKey(importDossiers, pkt.payload as typeof importDossiers, (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setImportDossiers(nextValue as typeof importDossiers);
        } else if (pkt.storageKey === STORAGE_KEYS.voucherTemplates) {
          nextValue = mergeRecordsByKey(voucherTemplates, pkt.payload as typeof voucherTemplates, (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setVoucherTemplates(nextValue as typeof voucherTemplates);
        } else if (pkt.storageKey === STORAGE_KEYS.pettyCash) {
          nextValue = mergeRecordsByKey(pettyCash, pkt.payload as typeof pettyCash, (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setPettyCash(nextValue as typeof pettyCash);
        } else if (pkt.storageKey === STORAGE_KEYS.recurringVouchers) {
          nextValue = mergeRecordsByKey(recurringVouchers, pkt.payload as typeof recurringVouchers, (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setRecurringVouchers(nextValue as typeof recurringVouchers);
        } else if (pkt.storageKey === STORAGE_KEYS.bankLoans) {
          nextValue = mergeRecordsByKey(bankLoans, pkt.payload as typeof bankLoans, (r) => r.id, pkt.deletedRecordIds ?? []);
          applyState = () => setBankLoans(nextValue as typeof bankLoans);
        } else if (pkt.storageKey === STORAGE_KEYS.company) {
          nextValue = pkt.payload;
          applyState = () => setCompany(nextValue as CompanySettings);
        } else if (pkt.storageKey === STORAGE_KEYS.invoiceSettings) {
          nextValue = mergeInvoiceSettings(invoiceSettings, pkt.payload);
          applyState = () => setInvoiceSettings(nextValue as InvoicePrintSettings);
        } else if (pkt.storageKey === STORAGE_KEYS.lockedFiscalYears) {
          nextValue = Array.from(new Set([...lockedFiscalYears, ...(pkt.payload as string[])]));
          applyState = () => setLockedFiscalYears(nextValue as typeof lockedFiscalYears);
        }

        if (applyState && nextValue !== undefined) {
          try {
            await commitDurableStorageBatch({ [pkt.storageKey]: nextValue });
            applyState();
          } catch (error) {
            showToast(error instanceof Error
              ? `دلتای همتا ذخیره نشد و اعمال نشد: ${error.message}`
              : 'دلتای همتا ذخیره نشد و اعمال نشد.');
            return false;
          }
        }
        showToast(`دلتای جدید P2P از «${pkt.fromName}» پس از ذخیرهٔ پایدار ادغام شد.`);
      }
      return true;
    },
    [
      showToast, userPrefs.deviceName, userPrefs.displayName, userPrefs.p2pConflictPolicy,
      journals, invoices, cheques, inventory, fifoLayers, parties, movements, bankTxs,
      assets, accounts, currencies, purchaseOrders, dyeLots, installments, warehouseSlips, bomFormulas, subcontractJobs,
      employees, costCenters, importDossiers, voucherTemplates, pettyCash, recurringVouchers, bankLoans, lockedFiscalYears, invoiceSettings, company,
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
    return subscribeToPeerOperations(async (operationId, packet, fromDeviceId) => {
      try {
        if (await hasReceivedPeerOperation(operationId, fromDeviceId)) return true;
        if (import.meta.env.VITE_E2E_STORAGE_TESTS === 'true') {
          const testWindow = window as Window & { __hesabP2pAppliedOperationCount?: number };
          testWindow.__hesabP2pAppliedOperationCount = (testWindow.__hesabP2pAppliedOperationCount ?? 0) + 1;
        }
        const applied = await applyIncomingMeshPacket(packet, operationId, fromDeviceId);
        if (!applied) return false;
        await recordReceivedPeerOperation(operationId, fromDeviceId);
        // Test-only barrier proves the receiver's business record and inbox are
        // durable before the transport is allowed to emit OPERATION_ACK.
        if (import.meta.env.VITE_E2E_STORAGE_TESTS === 'true') {
          const beforeAck = (window as Window & { __hesabP2pBeforeAck?: () => Promise<void> }).__hesabP2pBeforeAck;
          if (beforeAck) await beforeAck();
        }
        return true;
      } catch {
        return false;
      }
    });
  }, [applyIncomingMeshPacket]);

  useEffect(() => {
    return subscribeToPeerOperationAcks((operationId, fromDeviceId) => {
      if (import.meta.env.VITE_E2E_STORAGE_TESTS === 'true') {
        const testWindow = window as Window & { __hesabP2pAckCount?: number };
        testWindow.__hesabP2pAckCount = (testWindow.__hesabP2pAckCount ?? 0) + 1;
      }
      void acknowledgePeerOperation(operationId, fromDeviceId);
    });
  }, []);

  useEffect(() => {
    if (import.meta.env.VITE_E2E_STORAGE_TESTS !== 'true') return;
    const testWindow = window as Window & {
      __hesabP2pTest?: {
        ensureIdentity: typeof ensureLocalMeshIdentity;
        pairWith: (deviceId: string, deviceName: string, sharedToken: string) => Promise<void>;
        createOffer: typeof createPeerOffer;
        acceptOffer: typeof acceptPeerOffer;
        acceptAnswer: typeof acceptPeerAnswer;
        connectedPeers: typeof getConnectedPeerDeviceIds;
        queuePacket: typeof queueDurableMeshPacket;
        flushOutbox: typeof flushDurableMeshOutbox;
        sendOperation: typeof sendPeerOperationToDevice;
        pendingFor: typeof listPendingPeerOperations;
        appliedOperationCount: () => number;
        ackCount: () => number;
        hasReceived: typeof hasReceivedPeerOperationForDiagnostics;
        hasReceivedFrom: typeof hasReceivedPeerOperation;
        readLocalRecord: typeof readLocalRecord;
        commitLocalRecord: typeof commitPeerConflictPayload;
        seedCompanySettings: (payload: unknown) => Promise<void>;
        commitWithPeerIntent: (storageKey: string, payload: unknown, operationId: string) => Promise<void>;
        commitWithPeerIntents: (values: Record<string, unknown>, intents: Array<{ storageKey: string; payload: unknown; operationId: string; deletedRecordIds?: string[] }>) => Promise<void>;
        listConflicts: typeof listDurablePeerConflicts;
        validateConflictPacket: (packet: MeshDeltaPacket, senderId: string, operationId: string) => Promise<boolean>;
        closePeer: typeof closePeerConnection;
        saveBankReconciliationSession: typeof saveBankReconciliationSession;
        loadLastBankReconciliationSession: typeof loadLastBankReconciliationSession;
        seedConflictSagaStage: (input: { conflictId: string; originDeviceId: string; recordKey: string; localPayload: unknown; remotePayload: unknown; choice: 'local' | 'remote'; stage: 'intent' | 'committed' | 'published' }) => Promise<string>;
      };
    };
    testWindow.__hesabP2pTest = {
      ensureIdentity: ensureLocalMeshIdentity,
      pairWith: async (deviceId, deviceName, sharedToken) => {
        await savePairedPeerToIdb({
          deviceId, deviceName, publicKeyB64: '', fingerprint: '', outboundToken: sharedToken,
          inboundToken: sharedToken, pairedAt: new Date().toISOString(), status: 'paired',
          lastHealthCheckAt: new Date().toISOString(),
        });
        const peers = await loadPairedPeersFromIdb();
        if (!peers.some((peer) => peer.deviceId === deviceId && peer.status === 'paired')) {
          throw new Error('Playwright peer fixture was not durably stored.');
        }
      },
      createOffer: createPeerOffer,
      acceptOffer: acceptPeerOffer,
      acceptAnswer: acceptPeerAnswer,
      connectedPeers: getConnectedPeerDeviceIds,
      queuePacket: queueDurableMeshPacket,
      flushOutbox: flushDurableMeshOutbox,
      sendOperation: sendPeerOperationToDevice,
      pendingFor: listPendingPeerOperations,
      appliedOperationCount: () => (window as Window & { __hesabP2pAppliedOperationCount?: number }).__hesabP2pAppliedOperationCount ?? 0,
      ackCount: () => (window as Window & { __hesabP2pAckCount?: number }).__hesabP2pAckCount ?? 0,
      hasReceived: hasReceivedPeerOperationForDiagnostics,
      hasReceivedFrom: hasReceivedPeerOperation,
      readLocalRecord,
      commitLocalRecord: commitPeerConflictPayload,
      seedCompanySettings: async (payload) => {
        await commitDurableStorageBatch({ [STORAGE_KEYS.company]: payload });
        setCompany(payload as typeof company);
      },
      commitWithPeerIntent: async (storageKey, payload, operationId) => {
        const identity = await ensureLocalMeshIdentity();
        const packet: MeshDeltaPacket = {
          type: 'STATE_DELTA',
          fromDeviceId: identity.deviceId,
          fromName: 'Hesab P2P test device',
          storageKey,
          payload,
          sentAt: new Date().toISOString(),
        };
        await commitDurableStorageBatch({ [storageKey]: payload }, [], [{ id: operationId, packet }]);
      },
      commitWithPeerIntents: async (values, intents) => {
        const identity = await ensureLocalMeshIdentity();
        const peerPublicationIntents = intents.map(({ storageKey, payload, operationId, deletedRecordIds }) => ({
          id: operationId,
          packet: {
            type: 'STATE_DELTA' as const,
            fromDeviceId: identity.deviceId,
            fromName: 'Hesab P2P batch test device',
            storageKey,
            payload,
            ...(deletedRecordIds?.length ? { deletedRecordIds } : {}),
            sentAt: new Date().toISOString(),
          },
        }));
        await commitDurableStorageBatch(values, [], peerPublicationIntents);
      },
      listConflicts: () => listDurablePeerConflicts(['open', 'resolving', 'resolved']),
      validateConflictPacket: async (packet, senderId, operationId) => {
        const identity = await ensureLocalMeshIdentity();
        return Boolean(validatePeerConflictResolutionPacket(
          packet, senderId, identity.deviceId, isSupportedMeshDeltaPayload, operationId,
        ));
      },
      closePeer: closePeerConnection,
      saveBankReconciliationSession,
      loadLastBankReconciliationSession,
      seedConflictSagaStage: async (input) => {
        await recordDurablePeerConflict({
          id: input.conflictId,
          operationId: `e2e-original-${input.conflictId}`,
          originDeviceId: input.originDeviceId,
          recordKey: input.recordKey,
          localPayload: input.localPayload,
          remotePayload: input.remotePayload,
          detectedAt: '2026-12-23T00:00:00.000Z',
        });
        const intent = await startDurablePeerConflictResolution(input.conflictId, input.choice);
        const chosenPayload = intent.resolution?.chosenPayload;
        if (!intent.resolution || chosenPayload === undefined) throw new Error('E2E conflict intent was not persisted.');
        const resolutionOperationId = createPeerConflictResolutionOperationId(input.conflictId);
        if (input.stage === 'committed' || input.stage === 'published') {
          await commitPeerConflictPayload(input.recordKey, chosenPayload);
        }
        if (input.stage === 'published') {
          const packet = {
            type: 'CONFLICT_RESOLUTION' as const,
            fromName: 'Hesab device',
            targetDeviceId: input.originDeviceId,
            conflictId: input.conflictId,
            resolutionOperationId,
            originalOperationId: intent.operationId ?? null,
            originalOriginDeviceId: input.originDeviceId,
            storageKey: input.recordKey,
            originSnapshot: input.remotePayload,
            resolverSnapshot: input.localPayload,
            choice: input.choice,
            chosenPayload,
            sentAt: intent.detectedAt,
          };
          const queuedId = await queueDurableMeshPacket(packet, resolutionOperationId, [input.originDeviceId]);
          if (queuedId !== resolutionOperationId) throw new Error('E2E conflict resolution was not durably queued.');
        }
        return resolutionOperationId;
      },
    };
    return () => { delete testWindow.__hesabP2pTest; };
  }, []);

  const updateUserPrefsDurably = useCallback((
    update: (current: UserPreferences) => UserPreferences,
  ): Promise<boolean> => {
    pendingUserPrefsCommitsRef.current += 1;
    const commit = userPrefsCommitQueueRef.current.then(async () => {
      const nextPrefs = update(userPrefsRef.current);
      await commitBackupRestoreBatch({}, { [STORAGE_KEYS.userPrefs]: nextPrefs });
      userPrefsRef.current = nextPrefs;
      setUserPrefs(nextPrefs);
      return true;
    }).catch((error: unknown) => {
      showToast(`تنظیمات ذخیره نشد؛ مقدار قبلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
      return false;
    }).finally(() => {
      pendingUserPrefsCommitsRef.current = Math.max(0, pendingUserPrefsCommitsRef.current - 1);
    });
    userPrefsCommitQueueRef.current = commit.then(() => undefined);
    return commit;
  }, [showToast]);

  const updateRoleAndPrefsDurably = useCallback((
    nextRole: UserRole,
    update: (current: UserPreferences) => UserPreferences,
  ): Promise<boolean> => {
    pendingUserPrefsCommitsRef.current += 1;
    const commit = userPrefsCommitQueueRef.current.then(async () => {
      const nextPrefs = update(userPrefsRef.current);
      await commitBackupRestoreBatch({}, {
        [STORAGE_KEYS.role]: nextRole,
        [STORAGE_KEYS.userPrefs]: nextPrefs,
      });
      userPrefsRef.current = nextPrefs;
      setRole(nextRole);
      setUserPrefs(nextPrefs);
      return true;
    }).catch((error: unknown) => {
      showToast(`تغییر نشست ثبت نشد؛ مقادیر قبلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
      return false;
    }).finally(() => {
      pendingUserPrefsCommitsRef.current = Math.max(0, pendingUserPrefsCommitsRef.current - 1);
    });
    userPrefsCommitQueueRef.current = commit.then(() => undefined);
    return commit;
  }, [showToast]);

  useEffect(() => {
    let active = true;
    let flushing = false;
    const flush = () => {
      if (!active || flushing) return;
      flushing = true;
      void recoverPendingPeerPublicationIntents()
        .then(() => flushDurableMeshOutbox())
        .catch(() => undefined)
        .finally(() => { flushing = false; });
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
          void updateUserPrefsDurably((prev) => ({
            ...prev,
            tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
          }));
          break;
        case 'toggle_privacy':
          void updateUserPrefsDurably((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }));
          break;
        case 'lock_session':
          setSessionLocked(true);
          break;
      }
    },
    [updateUserPrefsDurably]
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
        void updateUserPrefsDurably((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }));
        return;
      }
      if (e.altKey && lower === 'd') {
        e.preventDefault();
        void updateUserPrefsDurably((prev) => ({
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
    updateUserPrefsDurably,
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

  const handleCycleThemeMode = async (): Promise<boolean> => {
    const nextMode: ThemeMode = themeMode === 'light' ? 'dark' : themeMode === 'dark' ? 'aura' : 'light';
    try {
      await commitBackupRestoreBatch({}, {
        [STORAGE_KEYS.themeMode]: nextMode,
        [STORAGE_KEYS.theme]: nextMode !== 'light',
      });
    } catch (error) {
      showToast(`تغییر پوسته ثبت نشد؛ پوستهٔ فعلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
      return false;
    }
    setThemeMode(nextMode);
    playAudioCue('click', audioEnabled);
    return true;
  };

  const handleChangeRole = async (nextRole: UserRole): Promise<boolean> => {
    const saved = await updateRoleAndPrefsDurably(nextRole, (current) => ({
      ...current,
      permissions: { ...RBAC_ROLE_PRESETS[nextRole] },
    }));
    if (!saved) return false;
    if (!isTabAllowedForRole(activeTab, nextRole, Boolean(userPrefsRef.current.showAllModules))) {
      setActiveTab('overview');
    }
    playAudioCue('click', audioEnabled);
    showToast(`نقش فعال پس از ثبت پایدار محلی به «${USER_ROLE_LABELS[nextRole]}» تغییر یافت.`);
    return true;
  };

  const handleSwitchOperator = async (op: RbacOperatorRecord): Promise<boolean> => {
    const saved = await updateRoleAndPrefsDurably(op.role, (current) => ({
      ...current,
      displayName: op.fullName,
      email: op.email,
      permissions: { ...op.permissions },
    }));
    if (!saved) return false;
    if (!isTabAllowedForRole(activeTab, op.role, Boolean(userPrefsRef.current.showAllModules))) {
      setActiveTab('overview');
    }
    appendAudit('تغییر اپراتور فعال', 'تنظیمات RBAC', `نشست به ${op.fullName} منتقل شد.`);
    playAudioCue('success', audioEnabled);
    showToast(`اپراتور فعال پس از ثبت پایدار محلی به «${op.fullName}» تغییر یافت.`);
    return true;
  };

  const createPeerPublicationIntent = (storageKey: string, payload: unknown, previousPayload?: unknown) => {
    const identityField = getMeshRecordIdentityField(storageKey);
    const getIdentity = (row: unknown): string | null => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
      const identity = (row as Record<string, unknown>)[identityField];
      return typeof identity === 'string' && identity.trim().length > 0 ? identity : null;
    };
    const nextIds = new Set(Array.isArray(payload)
      ? payload.flatMap((row) => {
        const identity = getIdentity(row);
        return identity ? [identity] : [];
      })
      : []);
    const deletedRecordIds = Array.isArray(previousPayload)
      ? previousPayload.flatMap((row) => {
        const identity = getIdentity(row);
        return identity && !nextIds.has(identity) ? [identity] : [];
      })
      : [];
    return {
      id: crypto.randomUUID(),
      packet: {
        type: 'STATE_DELTA' as const,
        fromDeviceId: localTabIdRef.current,
        fromName: userPrefs.deviceName || userPrefs.displayName,
        storageKey,
        payload,
        ...(deletedRecordIds.length ? { deletedRecordIds } : {}),
        sentAt: new Date().toISOString(),
      },
    };
  };

  const recordOfflineMutationAndBroadcast = (
    module: OfflineQueueItem['module'],
    title: string,
    payloadSummary: string,
    storageKey?: string,
    payload?: unknown,
    peerIntentPersisted = false
  ) => {
    if (storageKey && hasClosedPeriodMutation(storageKey, payload)) {
      showToast('این دوره مالی بسته است؛ تغییرات سند یا فاکتور در سال قفل‌شده منتشر نمی‌شود.');
      return;
    }
    const item: OfflineQueueItem = {
      id: `oq-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      module,
      title,
      timestamp: getTodayShamsi(),
      status: 'pending',
      retryCount: 0,
      payloadSummary,
    };
    setOfflineQueue((prev) => [item, ...prev].slice(0, 60));
    if (storageKey) {
      const fromName = userPrefs.deviceName || userPrefs.displayName;
      const packet: MeshDeltaPacket = {
        type: 'STATE_DELTA', fromDeviceId: localTabIdRef.current, fromName,
        storageKey, payload, sentAt: new Date().toISOString(),
      };
      broadcastMeshPacketToLocalTabs(packet);
      if (!peerIntentPersisted) {
        void queueDurableMeshPacket(packet).catch((error) => {
          showToast(error instanceof Error ? 'ثبت تغییر در صف P2P ناموفق بود: ' + error.message : 'ثبت تغییر در صف P2P ناموفق بود.');
        });
      }
    }
  };

  const broadcastDeltaSilently = (storageKey: string, payload: unknown, peerIntentPersisted = false) => {
    const fromName = userPrefs.deviceName || userPrefs.displayName;
    const packet: MeshDeltaPacket = {
      type: 'STATE_DELTA', fromDeviceId: localTabIdRef.current, fromName,
      storageKey, payload, sentAt: new Date().toISOString(),
    };
    broadcastMeshPacketToLocalTabs(packet);
    if (!peerIntentPersisted) {
      void queueDurableMeshPacket(packet).catch((error) => {
        showToast(error instanceof Error ? 'ثبت تغییر در صف P2P ناموفق بود: ' + error.message : 'ثبت تغییر در صف P2P ناموفق بود.');
      });
    }
  };

  const handleUpdateJournal = async (updated: JournalEntry) => {
    if (!userPrefs.permissions.canCreateVoucher) {
      throw new Error('شما مجوز ویرایش اسناد حسابداری را ندارید.');
    }
    const undoSnap: UndoPayload = { label: `ویرایش سند ${updated.docNumber}`, journals, invoices, cheques };
    const nextJ = journals.map((j) => (j.id === updated.id ? updated : j));
    // Keep the edit form and current UI state intact until IndexedDB confirms
    // the canonical journal array and eligible sync outbox row are committed.
    const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJ);
    const durableResult = await commitDurableStorageBatch({
      [STORAGE_KEYS.journals]: nextJ,
    }, [], peerIntent);
    setJournals(nextJ);
    setEditingJournal(null);
    appendAudit('ویرایش سند حسابداری', 'اسناد', `${updated.docNumber}: ${updated.description}`);
    recordOfflineMutationAndBroadcast(
      'journals',
      `ویرایش سند ${updated.docNumber}`,
      updated.description,
      STORAGE_KEYS.journals,
      nextJ,
      true
    );
    playAudioCue('success', audioEnabled);
    showToast(
      durableResult.mirrorPendingKeys.includes(STORAGE_KEYS.journals)
        ? `سند ${updated.docNumber} به‌صورت پایدار ویرایش شد؛ آینهٔ محلی در صف ترمیم قرار گرفت.`
        : `سند ${updated.docNumber} با موفقیت ویرایش و به‌روزرسانی شد.`,
      undoSnap
    );
  };

  const handleReverseJournal = async (original: JournalEntry) => {
    if (!userPrefs.permissions.canCreateVoucher) {
      showToast('شما مجوز صدور سند برگشتی (معکوس) ندارید.');
      return;
    }
    const undoSnap: UndoPayload = { label: `صدور سند برگشتی عطف ${original.docNumber}`, journals, invoices, cheques };
    const docNum = generateNextDocNumber(journals);
    const reversed = buildReversalJournalEntry({ original, docNumber: docNum });
    const nextJ = [reversed, ...journals];
    try {
      // A reversal is an accounting mutation: do not publish it to React,
      // audit, or peer devices until the durable journal transaction commits.
      const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJ);
      const durableResult = await commitDurableStorageBatch({
        [STORAGE_KEYS.journals]: nextJ,
      }, [], peerIntent);
      setJournals(nextJ);
      appendAudit(
        'صدور سند معکوس / برگشتی',
        'اسناد',
        `${reversed.docNumber} عطف به ${original.docNumber}`
      );
      recordOfflineMutationAndBroadcast(
        'journals',
        `سند برگشتی ${reversed.docNumber}`,
        reversed.description,
        STORAGE_KEYS.journals,
        nextJ,
        true
      );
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

    // Persist all canonical accounting slices and their P2P publication intents
    // in the same IndexedDB transaction. Recovery can hand each immutable packet
    // to the peer journal after a crash without losing any linked slice.
    const invoicePeerIntents = [
      createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices),
      createPeerPublicationIntent(STORAGE_KEYS.inventory, fifoRes.nextInventory),
      createPeerPublicationIntent(STORAGE_KEYS.fifoLayers, fifoRes.nextFifoLayers),
      ...(fifoRes.newMovements.length > 0 ? [createPeerPublicationIntent(STORAGE_KEYS.movements, nextMovements)] : []),
      ...(autoJournal ? [createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals)] : []),
      createPeerPublicationIntent(STORAGE_KEYS.invoiceSettings, nextInvoiceSettings),
    ];
    try {
      await commitDurableStorageBatch({
        [STORAGE_KEYS.invoices]: nextInvoices,
        [STORAGE_KEYS.inventory]: fifoRes.nextInventory,
        [STORAGE_KEYS.fifoLayers]: fifoRes.nextFifoLayers,
        [STORAGE_KEYS.movements]: nextMovements,
        [STORAGE_KEYS.journals]: nextJournals,
        [STORAGE_KEYS.invoiceSettings]: nextInvoiceSettings,
      }, [], invoicePeerIntents);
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
    appendAudit(
      'صدور فاکتور و ثبت FIFO/سند خودکار',
      'فاکتورها',
      `فاکتور ${invoiceToPost.invoiceNumber} (${invoiceToPost.partyName})${autoJournal ? ` · سند ${autoJournal.docNumber}` : ''}`
    );
    recordOfflineMutationAndBroadcast(
      'invoices',
      `صدور فاکتور ${invoiceToPost.invoiceNumber}`,
      `${invoiceToPost.partyName} — ${invoiceToPost.amount.toLocaleString('en-US')} ریال`,
      STORAGE_KEYS.invoices,
      nextInvoices,
      true
    );
    // Local tabs receive the same committed snapshots; durable P2P publication
    // is recovered exclusively from the intents persisted with the batch above.
    broadcastDeltaSilently(STORAGE_KEYS.inventory, fifoRes.nextInventory, true);
    broadcastDeltaSilently(STORAGE_KEYS.fifoLayers, fifoRes.nextFifoLayers, true);
    if (fifoRes.newMovements.length > 0) {
      broadcastDeltaSilently(STORAGE_KEYS.movements, nextMovements, true);
    }
    if (autoJournal) {
      broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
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

  const handleImportBackup = async (jsonText: string): Promise<boolean | 'partial'> => {
    const localRestoreValues: Record<string, unknown> = {};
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
    // Device-local preferences and operator configuration remain local-only.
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
    if (snap.pinnedInvoices) localRestoreValues[STORAGE_KEYS.pinnedInvoices] = snap.pinnedInvoices;
    if (snap.auditLogs) durableValues[STORAGE_KEYS.auditLogs] = snap.auditLogs;
    if (snap.notifications) durableValues[STORAGE_KEYS.notifications] = snap.notifications;
    if (snap.company) durableValues[STORAGE_KEYS.company] = snap.company;
    if (snap.lockedFiscalYears) durableValues[STORAGE_KEYS.lockedFiscalYears] = snap.lockedFiscalYears;
    if (snap.invoiceSettings) durableValues[STORAGE_KEYS.invoiceSettings] = snap.invoiceSettings;
    if (snap.filterPresets) durableValues[STORAGE_KEYS.filterPresets] = snap.filterPresets;

    if (snap.operators) localRestoreValues[STORAGE_KEYS.operators] = snap.operators;
    if (snap.userPrefs) localRestoreValues[STORAGE_KEYS.userPrefs] = snap.userPrefs;
    if (snap.role) localRestoreValues[STORAGE_KEYS.role] = snap.role;
    if (snap.offlineQueue) localRestoreValues[STORAGE_KEYS.offlineQueue] = snap.offlineQueue;

    let backupRestoreCommit: Awaited<ReturnType<typeof commitBackupRestoreBatch>>;
    try {
      // The local-only settings journal and all shared business records commit
      // in one canonical IndexedDB transaction. localStorage is only a mirror.
      const reconciliationMetaEntries = snap.bankReconciliation !== undefined
        ? prepareBankReconciliationBackupRestore(snap.bankReconciliation)
        : [];
      // Backup restore is a business-state replacement. Persist eligible P2P
      // publication intents in the same IndexedDB transaction as restored
      // records, so a crash/offline peer cannot lose the restore announcement.
      const restorePeerIntents = Object.entries(durableValues)
        .filter(([storageKey, payload]) => isSupportedMeshDeltaPayload(storageKey, payload))
        .map(([storageKey, payload]) => createPeerPublicationIntent(storageKey, payload));
      backupRestoreCommit = await commitBackupRestoreBatch(
        durableValues,
        localRestoreValues,
        reconciliationMetaEntries,
        restorePeerIntents,
      );
    } catch (error) {
      playAudioCue('warning', audioEnabled);
      showToast(`بازیابی متوقف شد؛ نسخهٔ فعلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`);
      return false;
    }

    // A user-approved folder/JSON restore is also offered to currently connected
    // peers for the record families supported by the live WebRTC delta protocol.
    for (const [storageKey, payload] of Object.entries(durableValues)) {
      if (isSupportedMeshDeltaPayload(storageKey, payload)) broadcastDeltaSilently(storageKey, payload, true);
    }

    if (snap.journals) setJournals(snap.journals);
    if (snap.invoices) setInvoices(snap.invoices);
    if (snap.cheques) setCheques(snap.cheques);
    if (snap.assets) setAssets(snap.assets);
    if (snap.inventory) setInventory(snap.inventory);
    if (snap.purchaseOrders) setPurchaseOrders(snap.purchaseOrders);
    if (snap.movements) setMovements(snap.movements);
    if (snap.fifoLayers) setFifoLayers(snap.fifoLayers);
    if (snap.bankTxs) setBankTxs(snap.bankTxs);
    if (snap.currencies) setCurrencies(snap.currencies);
    if (snap.parties) setParties(snap.parties);
    if (snap.accounts) setAccounts(snap.accounts);
    if (snap.employees) setEmployees(snap.employees);
    if (snap.costCenters) setCostCenters(snap.costCenters);
    if (snap.subcontractJobs) setSubcontractJobs(snap.subcontractJobs);
    if (snap.importDossiers) setImportDossiers(snap.importDossiers);
    if (snap.operators) setOperators(snap.operators);
    if (snap.voucherTemplates) setVoucherTemplates(snap.voucherTemplates);
    if (snap.pettyCash) setPettyCash(snap.pettyCash);
    if (snap.recurringVouchers) setRecurringVouchers(snap.recurringVouchers);
    if (snap.bankLoans) setBankLoans(snap.bankLoans);
    if (snap.dyeLots) setDyeLots(snap.dyeLots);
    if (snap.warehouseSlips) setWarehouseSlips(snap.warehouseSlips);
    if (snap.bomFormulas) setBomFormulas(snap.bomFormulas);
    if (snap.installments) setInstallments(snap.installments);
    if (snap.pinnedInvoices) setPinnedInvoices(snap.pinnedInvoices);
    if (snap.auditLogs) setAuditLogs(snap.auditLogs);
    if (snap.notifications) setNotifications(snap.notifications);
    if (snap.company) setCompany(snap.company);
    if (snap.lockedFiscalYears) setLockedFiscalYears(snap.lockedFiscalYears);
    if (snap.invoiceSettings) setInvoiceSettings(snap.invoiceSettings);
    if (snap.userPrefs) setUserPrefs(snap.userPrefs);
    if (snap.role) setRole(snap.role);
    if (snap.filterPresets) setSavedFilterPresets(snap.filterPresets);
    if (snap.offlineQueue) setOfflineQueue(snap.offlineQueue);
    appendAudit('بازیابی پشتیبان JSON', 'تنظیمات', 'داده‌های کامل شامل لایه‌های FIFO از فایل پشتیبان بازیابی شد.');
    playAudioCue('success', audioEnabled);
    showToast(backupRestoreCommit.localPendingKeys.length > 0
      ? `داده‌ها به‌صورت پایدار بازیابی شدند؛ همگام‌سازی نسخه‌های محلی ${toPersianDigits(backupRestoreCommit.localPendingKeys.length)} کلید برای راه‌اندازی بعدی ثبت شد.`
      : 'فایل پشتیبان با تمام لایه‌های FIFO و تنظیمات با موفقیت بازیابی شد.');
    return backupRestoreCommit.localPendingKeys.length > 0 ? 'partial' : true;
  };

  const handleCreateSnapshot = async (label: string) => {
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
      setSnapshots((prev) => [record, ...prev].slice(0, 12));
      appendAudit('ثبت اسنپ‌شات محلی', 'تنظیمات', label);
      playAudioCue('success', audioEnabled);
      showToast(`نقطه بازیابی «${label}» با موفقیت ذخیره شد.`);
    } catch (error) {
      showToast(`اسنپ‌شات ایجاد نشد: ${error instanceof Error ? error.message : 'خطای پشتیبان‌گیری'}`);
    }
  };

  const handleRestoreSnapshot = async (snap: LocalSnapshotRecord) => {
    const restored = await handleImportBackup(snap.payloadJson);
    if (restored) appendAudit('بازیابی اسنپ‌شات محلی', 'تنظیمات', `بازگشت به نسخه ${snap.label}`);
  };

  const handleDeleteSnapshot = (id: string) => {
    setSnapshots((prev) => prev.filter((s) => s.id !== id));
    showToast('اسنپ‌شات حذف شد.');
  };

  const handleSelectiveReset = async (scope: 'invoices' | 'journals' | 'settings') => {
    const values: Record<string, unknown> = {};
    if (scope === 'invoices') {
      values[STORAGE_KEYS.invoices] = INITIAL_INVOICES;
      values[STORAGE_KEYS.pinnedInvoices] = [];
    } else if (scope === 'journals') {
      values[STORAGE_KEYS.journals] = INITIAL_JOURNAL_ENTRIES;
      values[STORAGE_KEYS.voucherTemplates] = INITIAL_VOUCHER_TEMPLATES;
    } else {
      values[STORAGE_KEYS.company] = DEFAULT_COMPANY_SETTINGS;
      values[STORAGE_KEYS.invoiceSettings] = DEFAULT_INVOICE_SETTINGS;
      values[STORAGE_KEYS.userPrefs] = DEFAULT_USER_PREFERENCES;
    }
    try {
      if (scope === 'settings') {
        // Device-local preferences must have a replayable IndexedDB journal;
        // shared settings and their P2P intents commit in the same transaction.
        const { [STORAGE_KEYS.userPrefs]: localUserPrefs, ...sharedValues } = values;
        const peerIntents = Object.entries(sharedValues)
          .filter(([key, payload]) => isSupportedMeshDeltaPayload(key, payload))
          .map(([key, payload]) => createPeerPublicationIntent(key, payload, key === STORAGE_KEYS.company ? company : invoiceSettings));
        await commitBackupRestoreBatch(
          sharedValues,
          { [STORAGE_KEYS.userPrefs]: localUserPrefs },
          [],
          peerIntents,
        );
        for (const [key, payload] of Object.entries(sharedValues)) {
          if (peerIntents.some((intent) => (intent.packet as { storageKey?: string }).storageKey === key)) {
            broadcastDeltaSilently(key, payload, true);
          }
        }
      } else {
        const sharedValues = Object.fromEntries(Object.entries(values)
          .filter(([key]) => Boolean(SHARED_STORAGE_KEY_MAP[key])));
        const localValues = Object.fromEntries(Object.entries(values)
          .filter(([key]) => !SHARED_STORAGE_KEY_MAP[key]));
        const peerIntents = Object.entries(sharedValues)
          .filter(([key, payload]) => isSupportedMeshDeltaPayload(key, payload))
          .map(([key, payload]) => createPeerPublicationIntent(
            key,
            payload,
            key === STORAGE_KEYS.invoices ? invoices
              : key === STORAGE_KEYS.journals ? journals
                : key === STORAGE_KEYS.voucherTemplates ? voucherTemplates : undefined,
          ));
        await commitBackupRestoreBatch(sharedValues, localValues, [], peerIntents);
        for (const [key, payload] of Object.entries(sharedValues)) {
          if (peerIntents.some((intent) => (intent.packet as { storageKey?: string }).storageKey === key)) {
            broadcastDeltaSilently(key, payload, true);
          }
        }
      }
    } catch (error) {
      showToast(`بازنشانی انجام نشد؛ داده‌های فعلی حفظ شدند: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
      return;
    }
    if (scope === 'invoices') {
      setInvoices(INITIAL_INVOICES);
      setPinnedInvoices([]);
      showToast('بخش فاکتورها پس از ثبت پایدار محلی بازنشانی شد.');
    } else if (scope === 'journals') {
      setJournals(INITIAL_JOURNAL_ENTRIES);
      setVoucherTemplates(INITIAL_VOUCHER_TEMPLATES);
      showToast('بخش اسناد حسابداری پس از ثبت پایدار محلی بازنشانی شد.');
    } else {
      setCompany(DEFAULT_COMPANY_SETTINGS);
      setInvoiceSettings(DEFAULT_INVOICE_SETTINGS);
      setUserPrefs(DEFAULT_USER_PREFERENCES);
      showToast('تنظیمات شرکت، کاربر و فاکتور پس از ثبت محلی بازنشانی شد.');
    }
    playAudioCue('click', audioEnabled);
  };

  const handleResetDemo = async () => {
    const nextFifoLayers = seedInitialFifoLayers(INITIAL_INVENTORY);
    const resetValues: Record<string, unknown> = {
      [STORAGE_KEYS.journals]: INITIAL_JOURNAL_ENTRIES,
      [STORAGE_KEYS.invoices]: INITIAL_INVOICES,
      [STORAGE_KEYS.cheques]: INITIAL_CHEQUES,
      [STORAGE_KEYS.assets]: INITIAL_ASSETS,
      [STORAGE_KEYS.inventory]: INITIAL_INVENTORY,
      [STORAGE_KEYS.purchaseOrders]: [],
      [STORAGE_KEYS.fifoLayers]: nextFifoLayers,
      [STORAGE_KEYS.movements]: INITIAL_MOVEMENTS,
      [STORAGE_KEYS.bankTxs]: INITIAL_BANK_TXS,
      [STORAGE_KEYS.currencies]: DEFAULT_CURRENCY_RATES,
      [STORAGE_KEYS.parties]: INITIAL_PARTIES,
      [STORAGE_KEYS.operators]: INITIAL_OPERATORS,
      [STORAGE_KEYS.snapshots]: [],
      [STORAGE_KEYS.aiModels]: DEFAULT_AI_MODELS,
      [STORAGE_KEYS.voucherTemplates]: INITIAL_VOUCHER_TEMPLATES,
      [STORAGE_KEYS.pettyCash]: INITIAL_PETTY_CASH,
      [STORAGE_KEYS.recurringVouchers]: INITIAL_RECURRING_VOUCHERS,
      [STORAGE_KEYS.bankLoans]: INITIAL_BANK_LOANS,
      [STORAGE_KEYS.dyeLots]: INITIAL_DYE_LOTS,
      [STORAGE_KEYS.warehouseSlips]: INITIAL_WAREHOUSE_SLIPS,
      [STORAGE_KEYS.bomFormulas]: INITIAL_BOM_FORMULAS,
      [STORAGE_KEYS.installments]: INITIAL_INSTALLMENT_PLANS,
      [STORAGE_KEYS.pinnedInvoices]: [],
      [STORAGE_KEYS.accounts]: INITIAL_ACCOUNTS,
      [STORAGE_KEYS.employees]: INITIAL_EMPLOYEES,
      [STORAGE_KEYS.costCenters]: INITIAL_COST_CENTERS,
      [STORAGE_KEYS.subcontractJobs]: INITIAL_SUBCONTRACT_JOBS,
      [STORAGE_KEYS.importDossiers]: INITIAL_IMPORT_DOSSIERS,
      [STORAGE_KEYS.offlineQueue]: INITIAL_OFFLINE_QUEUE,
      [STORAGE_KEYS.company]: DEFAULT_COMPANY_SETTINGS,
      [STORAGE_KEYS.invoiceSettings]: DEFAULT_INVOICE_SETTINGS,
      [STORAGE_KEYS.userPrefs]: DEFAULT_USER_PREFERENCES,
      [STORAGE_KEYS.filterPresets]: DEFAULT_INVOICE_FILTER_PRESETS,
      [STORAGE_KEYS.auditLogs]: INITIAL_AUDIT_LOGS,
      [STORAGE_KEYS.notifications]: INITIAL_NOTIFICATIONS,
      [STORAGE_KEYS.themeMode]: 'light',
      [STORAGE_KEYS.theme]: false,
      [STORAGE_KEYS.role]: role,
    };
    const localResetKeys = new Set<string>([
      STORAGE_KEYS.role,
      STORAGE_KEYS.theme,
      STORAGE_KEYS.operators,
      STORAGE_KEYS.snapshots,
      STORAGE_KEYS.aiModels,
      STORAGE_KEYS.offlineQueue,
      STORAGE_KEYS.userPrefs,
      STORAGE_KEYS.themeMode,
      STORAGE_KEYS.pinnedInvoices,
    ]);
    const localResetValues: Record<string, unknown> = {};
    const sharedResetValues: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(resetValues)) {
      if (localResetKeys.has(key)) localResetValues[key] = value;
      else sharedResetValues[key] = value;
    }
    try {
      // Publish every reset domain with a validated receiver schema. The local
      // transaction, recovery journal and durable peer intents commit atomically.
      // Fiscal-year locks are deliberately preserved: peer lock sets are monotonic
      // and this reset must not silently unlock a period on only one device.
      const previousSharedValues: Record<string, unknown> = {
        [STORAGE_KEYS.journals]: journals,
        [STORAGE_KEYS.invoices]: invoices,
        [STORAGE_KEYS.cheques]: cheques,
        [STORAGE_KEYS.assets]: assets,
        [STORAGE_KEYS.inventory]: inventory,
        [STORAGE_KEYS.purchaseOrders]: purchaseOrders,
        [STORAGE_KEYS.fifoLayers]: fifoLayers,
        [STORAGE_KEYS.movements]: movements,
        [STORAGE_KEYS.bankTxs]: bankTxs,
        [STORAGE_KEYS.currencies]: currencies,
        [STORAGE_KEYS.parties]: parties,
        [STORAGE_KEYS.voucherTemplates]: voucherTemplates,
        [STORAGE_KEYS.pettyCash]: pettyCash,
        [STORAGE_KEYS.recurringVouchers]: recurringVouchers,
        [STORAGE_KEYS.bankLoans]: bankLoans,
        [STORAGE_KEYS.dyeLots]: dyeLots,
        [STORAGE_KEYS.warehouseSlips]: warehouseSlips,
        [STORAGE_KEYS.bomFormulas]: bomFormulas,
        [STORAGE_KEYS.installments]: installments,
        [STORAGE_KEYS.accounts]: accounts,
        [STORAGE_KEYS.employees]: employees,
        [STORAGE_KEYS.costCenters]: costCenters,
        [STORAGE_KEYS.subcontractJobs]: subcontractJobs,
        [STORAGE_KEYS.importDossiers]: importDossiers,
        [STORAGE_KEYS.company]: company,
        [STORAGE_KEYS.invoiceSettings]: invoiceSettings,
      };
      // React state can lag behind canonical IndexedDB after legacy mirror hydration.
      // Resolve each legacy storage key to its canonical SharedRecordKey before reading.
      // This keeps tombstone calculation anchored to the durable pre-reset records.
      for (const storageKey of Object.keys(previousSharedValues)) {
        const recordKey = SHARED_STORAGE_KEY_MAP[storageKey];
        if (recordKey) previousSharedValues[storageKey] = await readLocalRecord(recordKey);
      }
      const peerResetEntries = Object.entries(sharedResetValues)
        .filter(([key]) => Object.prototype.hasOwnProperty.call(previousSharedValues, key));
      const invalidPeerResetKeys = peerResetEntries
        .filter(([key, payload]) => !isSupportedMeshDeltaPayload(key, payload))
        .map(([key]) => key);
      if (invalidPeerResetKeys.length > 0) {
        throw new Error(`بازنشانی همگام‌شده برای داده‌های نامعتبر متوقف شد: ${invalidPeerResetKeys.join(', ')}`);
      }
      const peerIntents = peerResetEntries.map(([key, payload]) =>
        createPeerPublicationIntent(key, payload, previousSharedValues[key]));
      await commitBackupRestoreBatch(sharedResetValues, localResetValues, [], peerIntents);
      for (const [key, payload] of Object.entries(sharedResetValues)) {
        if (peerIntents.some((intent) => (intent.packet as { storageKey?: string }).storageKey === key)) {
          broadcastDeltaSilently(key, payload, true);
        }
      }
    } catch (error) {
      showToast(`بازنشانی کامل انجام نشد؛ وضعیت فعلی برنامه حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
      return;
    }
    try {
      // Remove stale compatibility/device mirrors only after canonical IndexedDB
      // has committed the reset. Startup recovery can rehydrate shared mirrors.
      resetAllDemoData([...localResetKeys]);
    } catch {
      showToast('داده‌های اصلی محلی بازنشانی شدند؛ پاک‌سازی برخی نسخه‌های سازگاری کامل نشد.');
    }
    try {
      await clearIndexedDbVault();
    } catch {
      showToast('داده‌های اصلی محلی بازنشانی شدند؛ پاک‌سازی مخزن سازگاری قدیمی کامل نشد.');
    }
    setJournals(INITIAL_JOURNAL_ENTRIES);
    setInvoices(INITIAL_INVOICES);
    setCheques(INITIAL_CHEQUES);
    setAssets(INITIAL_ASSETS);
    setInventory(INITIAL_INVENTORY);
    setPurchaseOrders([]);
    setFifoLayers(nextFifoLayers);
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
    showToast('تمام داده‌ها پس از ثبت پایدار محلی به حالت استاندارد بازنشانی شدند.');
  };

  const handleFinalizeAllDrafts = async (): Promise<number> => {
    if (!userPrefs.permissions.canFinalizeVoucher) {
      showToast('شما مجوز قطعی‌سازی دسته‌ای اسناد را ندارید.');
      return 0;
    }
    const nextJournals = journals.map((journal) =>
      journal.status === 'پیش‌نویس' && journal.debit === journal.credit
        ? { ...journal, status: 'قطعی' as const }
        : journal
    );
    const finalizedCount = nextJournals.filter((journal, index) =>
      journal !== journals[index]
    ).length;
    if (finalizedCount === 0) return 0;
    const undoSnap: UndoPayload = { label: 'قطعی‌سازی دسته‌ای اسناد', journals, invoices, cheques };
    const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
    try {
      await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent);
    } catch (error) {
      showToast(`قطعی‌سازی انجام نشد؛ اسناد در وضعیت پیشین باقی ماندند: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
      return 0;
    }
    setJournals(nextJournals);
    appendAudit('قطعی‌سازی دسته‌ای اسناد', 'دستیار هوشمند', `${toPersianDigits(finalizedCount)} سند تراز قطعی شد.`);
    playAudioCue('success', audioEnabled);
    showToast(`${toPersianDigits(finalizedCount)} سند تراز پس از ثبت پایدار محلی قطعی شد.`, undoSnap);
    return finalizedCount;
  };

  const handleRenumberJournals = async () => {
    if (!userPrefs.permissions.canFinalizeVoucher && !userPrefs.permissions.canManageSettings) {
      showToast('شما مجوز مرتب‌سازی و شماره‌گذاری مجدد اسناد را ندارید.'); return;
    }
    const sorted = [...journals].sort((a, b) => a.date.localeCompare(b.date));
    const nextJournals = sorted.map((j, idx) => ({ ...j, docNumber: `DOC-1404-${String(501 + idx).padStart(4, '0')}` }));
    const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
    try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
    catch (error) { showToast(`شماره‌گذاری مجدد اسناد انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
    setJournals(nextJournals);
    appendAudit('مرتب‌سازی و شماره‌گذاری اسناد', 'حسابرسی و کنترل', 'عطف اسناد بر اساس تاریخ مجدداً شماره‌گذاری شد.');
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
      const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.purchaseOrders, nextOrders);
      await commitDurableStorageBatch({ [STORAGE_KEYS.purchaseOrders]: nextOrders }, [], peerIntent);
      setPurchaseOrders(nextOrders);
      appendAudit('ایجاد سفارش خرید', 'تدارکات', `${order.orderNumber} · ${supplier.name} · ${toPersianDigits(order.lines.length)} قلم`);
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
      const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.purchaseOrders, nextOrders);
      await commitDurableStorageBatch({ [STORAGE_KEYS.purchaseOrders]: nextOrders }, [], peerIntent);
      setPurchaseOrders(nextOrders);
      appendAudit('تأیید سفارش خرید', 'تدارکات', orderId);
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
      const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.purchaseOrders, nextOrders);
      await commitDurableStorageBatch({ [STORAGE_KEYS.purchaseOrders]: nextOrders }, [], peerIntent);
      setPurchaseOrders(nextOrders);
      appendAudit('ارسال سفارش خرید به تأمین‌کننده', 'تدارکات', orderId);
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
      const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.purchaseOrders, nextOrders);
      await commitDurableStorageBatch({ [STORAGE_KEYS.purchaseOrders]: nextOrders }, [], peerIntent);
      setPurchaseOrders(nextOrders);
      appendAudit('لغو سفارش خرید', 'تدارکات', orderId);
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
    // Commit all canonical receipt slices and immutable P2P publication intents
    // in the same IndexedDB transaction. If the app closes before peer-journal
    // handoff, startup recovery can still publish every part of this receipt.
    const receiptPeerIntents = [
      createPeerPublicationIntent(STORAGE_KEYS.purchaseOrders, nextOrders),
      createPeerPublicationIntent(STORAGE_KEYS.inventory, plan.inventory),
      createPeerPublicationIntent(STORAGE_KEYS.fifoLayers, plan.fifoLayers),
      createPeerPublicationIntent(STORAGE_KEYS.movements, nextMovements),
    ];
    await commitDurableStorageBatch({
      [STORAGE_KEYS.purchaseOrders]: nextOrders,
      [STORAGE_KEYS.inventory]: plan.inventory,
      [STORAGE_KEYS.fifoLayers]: plan.fifoLayers,
      [STORAGE_KEYS.movements]: nextMovements,
    }, [], receiptPeerIntents);
    setPurchaseOrders(nextOrders);
    setInventory(plan.inventory);
    setFifoLayers(plan.fifoLayers);
    setMovements(nextMovements);
    appendAudit('دریافت مرحله‌ای سفارش خرید و ثبت FIFO', 'تدارکات و انبار', `${order.orderNumber} · ${input.referenceDoc} · ${toPersianDigits(input.quantity)} واحد`);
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

  const handleCommitCompanySettings = async (nextCompany: CompanySettings): Promise<boolean> => {
    const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.company, nextCompany);
    try {
      await commitDurableStorageBatch({ [STORAGE_KEYS.company]: nextCompany }, [], peerIntent);
      setCompany(nextCompany);
      broadcastDeltaSilently(STORAGE_KEYS.company, nextCompany, true);
      return true;
    } catch (error) {
      showToast(`ذخیره تنظیمات شرکت انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
      return false;
    }
  };

  const handleCommitInvoiceSettings = async (nextSettings: InvoicePrintSettings): Promise<boolean> => {
    const currentSequence = Number.isFinite(invoiceSettings.nextInvoiceSeq) ? Math.floor(invoiceSettings.nextInvoiceSeq) : 1;
    const requestedSequence = Number.isFinite(nextSettings.nextInvoiceSeq) ? Math.floor(nextSettings.nextInvoiceSeq) : 1;
    const durableSettings = {
      ...nextSettings,
      nextInvoiceSeq: Math.max(1, currentSequence, requestedSequence),
    };
    const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.invoiceSettings, durableSettings);
    try {
      await commitDurableStorageBatch({ [STORAGE_KEYS.invoiceSettings]: durableSettings }, [], peerIntent);
      setInvoiceSettings(durableSettings);
      broadcastDeltaSilently(STORAGE_KEYS.invoiceSettings, durableSettings, true);
      return true;
    } catch (error) {
      showToast(`ذخیره تنظیمات فاکتور انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
      return false;
    }
  };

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
          onToggleCurrencyUnit={() => {
            void updateUserPrefsDurably((prev) => ({
              ...prev,
              currencyUnit: prev.currencyUnit === 'IRR' ? 'IRT' : 'IRR',
            }));
          }}
          tableDensity={userPrefs.tableDensity}
          onToggleTableDensity={() => {
            void updateUserPrefsDurably((prev) => ({
              ...prev,
              tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
            }));
          }}
          privacyBlur={userPrefs.privacyBlur}
          onTogglePrivacyBlur={() => {
            void updateUserPrefsDurably((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }));
          }}
          audioEnabled={audioEnabled}
          onToggleAudio={() => {
            void updateUserPrefsDurably((prev) => ({
              ...prev,
              audioFeedbackEnabled: prev.audioFeedbackEnabled === false,
            }));
          }}
          topBarPrefs={userPrefs.topBarPrefs}
          compactHeaderNav={compactHeaderNav}
          showAllModules={Boolean(userPrefs.showAllModules)}
          onToggleShowAllModules={() => {
            const nextShowAll = !Boolean(userPrefs.showAllModules);
            void updateUserPrefsDurably((prev) => ({ ...prev, showAllModules: nextShowAll })).then((saved) => {
              if (saved && !nextShowAll && !isTabAllowedForRole(activeTab, role, false)) {
                setActiveTab('overview');
              }
            });
          }}
          pendingOfflineCount={
            offlineQueue.filter((q) => q.status === 'pending' || q.status === 'conflict').length
          }
          notifications={notifications}
          onMarkAllRead={() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))}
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
              void updateUserPrefsDurably((prev) => ({ ...prev, showAllModules: nextShowAll })).then((saved) => {
                if (saved && !nextShowAll && !isTabAllowedForRole(activeTab, role, false)) {
                  setActiveTab('overview');
                }
              });
            }}
            pinned={sidebarPinned}
            onTogglePinned={toggleSidebarPinned}
            onSwitchToTopbar={toggleNavLayoutMode}
            pinnedModules={pinnedModules}
            onTogglePinModule={togglePinModule}
            badges={sidebarBadges}
            onQuickNewInvoice={() => handleRunShortcutAction('new_sale')}
            onQuickNewJournal={() => handleRunShortcutAction('new_journal')}
            onQuickReconcile={() => setBankReconciliationOpen(true)}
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
            onOpenReconcile={() => setBankReconciliationOpen(true)}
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.voucherTemplates, nextTemplates);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.voucherTemplates]: nextTemplates }, [], peerIntent); }
              catch (error) { showToast(`ذخیره الگوی سند انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setVoucherTemplates(nextTemplates);
              playAudioCue('success', audioEnabled);
              showToast(`الگوی سند «${tpl.label}» ذخیره شد.`);
            }}
            onDeleteTemplate={async (id) => {
              const nextTemplates = voucherTemplates.filter((t) => t.id !== id);
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.voucherTemplates, nextTemplates, voucherTemplates);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.voucherTemplates]: nextTemplates }, [], peerIntent); }
              catch (error) { showToast(`حذف الگوی سند انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setVoucherTemplates(nextTemplates);
              showToast('الگوی سند حذف شد.');
            }}
            onFinalizeJournal={async (id) => {
              const undoSnap: UndoPayload = { label: 'قطعی‌سازی سند', journals, invoices, cheques };
              const nextJournals = journals.map((j) => j.id === id ? { ...j, status: 'قطعی' as const } : j);
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
              catch (error) { showToast(`قطعی‌سازی سند انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              appendAudit('قطعی‌سازی سند', 'اسناد', `سند ${id} قطعی شد.`);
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
              if (!userPrefs.permissions.canCreateVoucher) { showToast('شما مجوز ورود گروهی اسناد حسابداری را ندارید.'); return; }
              const undoSnap: UndoPayload = { label: 'ورود گروهی اسناد', journals, invoices, cheques };
              const nextJ = [...entries, ...journals];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJ);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJ }, [], peerIntent); }
              catch (error) { showToast(`ورود گروهی اسناد انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJ);
              appendAudit('ورود گروهی اکسل/CSV اسناد', 'اسناد', `${toPersianDigits(entries.length)} سند وارد شد.`);
              recordOfflineMutationAndBroadcast('journals', 'ورود گروهی اسناد حسابداری', `${toPersianDigits(entries.length)} سند`, STORAGE_KEYS.journals, nextJ, true);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(entries.length)} سند حسابداری با موفقیت وارد شد.`, undoSnap);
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
            onChangeUnitDisplayMode={async (unitDisplayMode) => {
              const nextSettings = { ...invoiceSettings, unitDisplayMode };
              try {
                const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.invoiceSettings, nextSettings);
                await commitDurableStorageBatch({ [STORAGE_KEYS.invoiceSettings]: nextSettings }, [], peerIntent);
              } catch (error) {
                showToast(`ذخیره حالت نمایش واحد فاکتور ناموفق بود؛ نسخه قبلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
                return;
              }
              setInvoiceSettings(nextSettings);
            }}
            permissions={userPrefs.permissions}
            savedPresets={savedFilterPresets}
            onSavePresets={setSavedFilterPresets}
            pinnedIds={pinnedInvoices}
            onTogglePin={async (id) => {
              const nextPinned = pinnedInvoices.includes(id) ? pinnedInvoices.filter((p) => p !== id) : [...pinnedInvoices, id];
              await saveStored(STORAGE_KEYS.pinnedInvoices, nextPinned);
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
                const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices);
                await commitDurableStorageBatch({ [STORAGE_KEYS.invoices]: nextInvoices }, [], peerIntent);
                setInvoices(nextInvoices);
                appendAudit('تطبیق فاکتور خرید با سفارش', 'تدارکات و حساب‌های پرداختنی', `${invoice.invoiceNumber} ← ${order.orderNumber}`);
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
                  const voidPeerIntents = [
                    createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices),
                    ...(reversal ? [createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals)] : []),
                  ];
                  try {
                    await commitDurableStorageBatch({
                      [STORAGE_KEYS.invoices]: nextInvoices,
                      [STORAGE_KEYS.journals]: nextJournals,
                    }, [], voidPeerIntents);
                  } catch (error) {
                    showToast(error instanceof Error
                      ? `ابطال فاکتور ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}`
                      : 'ابطال فاکتور ذخیره نشد؛ هیچ تغییری اعمال نشد.');
                    return;
                  }
                  setInvoices(nextInvoices);
                  if (reversal) setJournals(nextJournals);
                  recordOfflineMutationAndBroadcast(
                    'invoices',
                    `ابطال فاکتور ${target.invoiceNumber}`,
                    target.partyName,
                    STORAGE_KEYS.invoices,
                    nextInvoices,
                    true
                  );
                  if (reversal) broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
                  appendAudit('ابطال فاکتور و ثبت سند معکوس', 'فاکتورها', `فاکتور ${target.invoiceNumber} — سند معکوس ${reversal?.docNumber || 'بدون سند'}`);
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
                const settlementPeerIntents = [
                  createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices),
                  ...(settlement ? [createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals)] : []),
                ];
                try {
                  await commitDurableStorageBatch({ [STORAGE_KEYS.invoices]: nextInvoices, [STORAGE_KEYS.journals]: nextJournals }, [], settlementPeerIntents);
                } catch (error) {
                  showToast(error instanceof Error ? `تسویه ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}` : 'تسویه ذخیره نشد؛ هیچ تغییری اعمال نشد.'); return;
                }
                setInvoices(nextInvoices); if (settlement) setJournals(nextJournals);
                recordOfflineMutationAndBroadcast('invoices', `تسویه فاکتور ${target.invoiceNumber}`, target.partyName, STORAGE_KEYS.invoices, nextInvoices, true);
                if (settlement) broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
                appendAudit(`تسویه فاکتور و ثبت سند ${settlementVerb}`, 'فاکتورها', target.invoiceNumber);
                playAudioCue('success', audioEnabled); showToast(`فاکتور ${target.invoiceNumber} با ثبت اتمی تسویه شد.`); return;
              }
              const undoSnap: UndoPayload = { label: `تغییر وضعیت فاکتور به ${status}`, journals, invoices, cheques, inventory, movements, fifoLayers };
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
              if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices) ||
                  (nextJournals !== journals && hasClosedPeriodMutation(STORAGE_KEYS.journals, nextJournals))) {
                showToast('تغییر وضعیت فاکتور به دلیل قفل بودن دوره مالی متوقف شد.'); return;
              }
              const statusPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices),
                ...(nextJournals !== journals ? [createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals)] : []),
              ];
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.invoices]: nextInvoices, ...(nextJournals !== journals ? { [STORAGE_KEYS.journals]: nextJournals } : {}) }, [], statusPeerIntents); }
              catch (error) { showToast(`تغییر وضعیت فاکتور ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setInvoices(nextInvoices);
              if (nextJournals !== journals) setJournals(nextJournals);
              recordOfflineMutationAndBroadcast('invoices', `تغییر وضعیت فاکتور ${id}`, status, STORAGE_KEYS.invoices, nextInvoices, true);
              if (nextJournals !== journals) broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
              appendAudit('تغییر وضعیت فاکتور', 'فاکتورها', `وضعیت فاکتور ${id} به ${status} تغییر یافت.`);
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
                const bulkVoidPeerIntents = [
                  createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices),
                  ...(reversals.length ? [createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals)] : []),
                ];
                try {
                  await commitDurableStorageBatch({
                    [STORAGE_KEYS.invoices]: nextInvoices,
                    [STORAGE_KEYS.journals]: nextJournals,
                  }, [], bulkVoidPeerIntents);
                } catch (error) {
                  showToast(error instanceof Error
                    ? `ابطال گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}`
                    : 'ابطال گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد.');
                  return;
                }
                setInvoices(nextInvoices);
                if (reversals.length) setJournals(nextJournals);
                recordOfflineMutationAndBroadcast(
                  'invoices',
                  'ابطال گروهی فاکتورها',
                  `${pendingTargets.length} فاکتور`,
                  STORAGE_KEYS.invoices,
                  nextInvoices,
                  true
                );
                if (reversals.length) broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
                appendAudit(
                  'ابطال گروهی و ثبت اسناد معکوس',
                  'فاکتورها',
                  `${toPersianDigits(pendingTargets.length)} فاکتور — ${toPersianDigits(reversals.length)} سند معکوس`
                );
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
                const bulkSettlementPeerIntents = [
                  createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices),
                  ...(newEntries.length ? [createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals)] : []),
                ];
                try {
                  await commitDurableStorageBatch({ [STORAGE_KEYS.invoices]: nextInvoices, [STORAGE_KEYS.journals]: nextJournals }, [], bulkSettlementPeerIntents);
                } catch (error) {
                  showToast(error instanceof Error ? `تسویه گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}` : 'تسویه گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد.'); return;
                }
                setInvoices(nextInvoices); if (newEntries.length) setJournals(nextJournals);
                recordOfflineMutationAndBroadcast('invoices', 'تسویه گروهی فاکتورها', `${targets.length} فاکتور`, STORAGE_KEYS.invoices, nextInvoices, true);
                if (newEntries.length) broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
                appendAudit('تسویه گروهی و ثبت اسناد تسویه', 'فاکتورها', `${toPersianDigits(targets.length)} فاکتور — ${toPersianDigits(newEntries.length)} سند`);
                playAudioCue('success', audioEnabled); showToast(`${toPersianDigits(targets.length)} فاکتور به‌صورت اتمی تسویه شد.`); return;
              }
              const undoSnap: UndoPayload = { label: `تغییر وضعیت گروهی فاکتورها`, journals, invoices, cheques };
              const nextInvoices = invoices.map((inv) =>
                idSet.has(inv.id)
                  ? {
                      ...inv,
                      status,
                      paidAmount: inv.paidAmount,
                      creditAmount: inv.creditAmount,
                    }
                  : inv
              );
              if (hasClosedPeriodMutation(STORAGE_KEYS.invoices, nextInvoices)) {
                showToast('تغییر وضعیت گروهی به دلیل قفل بودن دوره مالی انجام نشد.');
                return;
              }
              try {
                await commitDurableStorageBatch(
                  { [STORAGE_KEYS.invoices]: nextInvoices },
                  [],
                  createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices)
                );
              } catch (error) {
                showToast(error instanceof Error
                  ? `تغییر وضعیت گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}`
                  : 'تغییر وضعیت گروهی ذخیره نشد؛ هیچ تغییری اعمال نشد.');
                return;
              }
              setInvoices(nextInvoices);
              appendAudit(
                'تغییر وضعیت گروهی فاکتورها',
                'فاکتورها',
                `${toPersianDigits(ids.length)} فاکتور به ${status}`
              );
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
              const mixedSettlementPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices),
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
                ...(chequeIrr > 0 ? [createPeerPublicationIntent(STORAGE_KEYS.cheques, nextCheques)] : []),
              ];
              try {
                await commitDurableStorageBatch({
                  [STORAGE_KEYS.invoices]: nextInvoices, [STORAGE_KEYS.journals]: nextJournals,
                  ...(chequeIrr > 0 ? { [STORAGE_KEYS.cheques]: nextCheques } : {}),
                }, [], mixedSettlementPeerIntents);
              } catch (error) {
                showToast(error instanceof Error ? `تسویه ذخیره نشد؛ هیچ تغییری اعمال نشد: ${error.message}` : 'تسویه ذخیره نشد؛ هیچ تغییری اعمال نشد.'); return;
              }
              setInvoices(nextInvoices); setJournals(nextJournals); if (chequeIrr > 0) setCheques(nextCheques);
              recordOfflineMutationAndBroadcast('invoices', `تسویه فاکتور ${target.invoiceNumber}`, target.partyName, STORAGE_KEYS.invoices, nextInvoices, true);
              broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
              if (chequeIrr > 0) broadcastDeltaSilently(STORAGE_KEYS.cheques, nextCheques, true);
              appendAudit(`تسویه ترکیبی و ثبت سند ${isOutgoingSettlement ? 'پرداخت' : 'دریافت'}`, 'فاکتورها', `${target.invoiceNumber} به مبلغ ${totalPaidNow} ریال`);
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
                const peerIntents = [
                  createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices),
                  createPeerPublicationIntent(STORAGE_KEYS.invoiceSettings, nextSettings),
                ];
                await commitDurableStorageBatch(
                  { [STORAGE_KEYS.invoices]: nextInvoices, [STORAGE_KEYS.invoiceSettings]: nextSettings },
                  [],
                  peerIntents,
                );
              } catch (error) {
                showToast(`صدور صورتحساب اصلاحی ذخیره نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`);
                return;
              }
              setInvoices(nextInvoices);
              setInvoiceSettings(nextSettings);
              appendAudit('صدور صورتحساب اصلاحی مودیان', 'فاکتورها', `${nextNum} عطف به ${inv.invoiceNumber}`);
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
              const undoSnap: UndoPayload = {
                label: source === 'stocktake' ? `ثبت مغایرت انبارگردانی ${target.name}` : `ثبت ${type} انبار`,
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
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

              const inventoryPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.inventory, nextInv),
                createPeerPublicationIntent(STORAGE_KEYS.fifoLayers, fifoRes.nextFifoLayers),
                createPeerPublicationIntent(STORAGE_KEYS.movements, nextMovements),
                ...(varJournal ? [createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals)] : []),
              ];
              try {
                await commitDurableStorageBatch({
                  [STORAGE_KEYS.inventory]: nextInv,
                  [STORAGE_KEYS.fifoLayers]: fifoRes.nextFifoLayers,
                  [STORAGE_KEYS.movements]: nextMovements,
                  ...(varJournal ? { [STORAGE_KEYS.journals]: nextJournals } : {}),
                }, [], inventoryPeerIntents);
              } catch (error) {
                showToast(`ثبت حرکت انبار انجام نشد؛ وضعیت قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return false;
              }

              setInventory(nextInv);
              setFifoLayers(fifoRes.nextFifoLayers);
              setMovements(nextMovements);
              if (varJournal) setJournals(nextJournals);

              appendAudit(
                source === 'stocktake' ? 'تعدیل انبارگردانی فیزیکی FIFO' : `ثبت ${type} انبار`,
                'انبار FIFO',
                `${toPersianDigits(qty)} ${target.unit} از ${target.name}${varJournal ? ` · سند ${varJournal.docNumber}` : ''}`
              );
              recordOfflineMutationAndBroadcast(
                'inventory',
                source === 'stocktake' ? `انبارگردانی ${target.name}` : `${type} انبار ${target.name}`,
                `${toPersianDigits(qty)} ${target.unit}`,
                STORAGE_KEYS.inventory,
                nextInv,
                true
              );
              broadcastDeltaSilently(STORAGE_KEYS.fifoLayers, fifoRes.nextFifoLayers, true);
              broadcastDeltaSilently(STORAGE_KEYS.movements, nextMovements, true);
              if (varJournal) broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.inventory, nextInventory);
              try {
                await commitDurableStorageBatch({ [STORAGE_KEYS.inventory]: nextInventory }, [], peerIntent);
              } catch (error) {
                showToast(`ذخیرهٔ کالا ناموفق بود؛ اطلاعات قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return false;
              }
              setInventory(nextInventory);
              broadcastDeltaSilently(STORAGE_KEYS.inventory, nextInventory, true);
              appendAudit('ثبت/ویرایش کالا', 'انبار FIFO', `${item.sku} - ${item.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مشخصات کالای «${item.name}» ذخیره شد.`);
              return true;
            }}
            onBulkImportItems={async (newItems) => {
              const nextInventory = [...newItems, ...inventory];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.inventory, nextInventory);
              try {
                await commitDurableStorageBatch({ [STORAGE_KEYS.inventory]: nextInventory }, [], peerIntent);
              } catch (error) {
                showToast(`ورود گروهی کالا ناموفق بود؛ اطلاعات قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return;
              }
              setInventory(nextInventory);
              broadcastDeltaSilently(STORAGE_KEYS.inventory, nextInventory, true);
              appendAudit('ورود گروهی CSV انبار', 'انبار FIFO', `${toPersianDigits(newItems.length)} کالا وارد شد.`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(newItems.length)} کالا از فایل CSV به انبار اضافه شد.`);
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.inventory, nextInventory);
              try {
                await commitDurableStorageBatch({ [STORAGE_KEYS.inventory]: nextInventory }, [], peerIntent);
              } catch (error) {
                showToast(`به‌روزرسانی قیمت‌ها ناموفق بود؛ اطلاعات قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return;
              }
              setInventory(nextInventory);
              broadcastDeltaSilently(STORAGE_KEYS.inventory, nextInventory, true);
              appendAudit('به‌روزرسانی گروهی نرخ فروش', 'انبار FIFO', `${toPersianDigits(pctDelta)}٪ در دسته ${category}`);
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
              const undoSnap: UndoPayload = { label: `تغییر وضعیت چک به ${status}`, journals, invoices, cheques };
              const nextCheques = cheques.map((c) => (c.id === id ? { ...c, status } : c));
              const chkJournal = target && target.status !== status ? buildChequeLifecycleJournal({
                cheque: target, nextStatus: status, docNumber: generateNextDocNumber(journals),
              }) : null;
              const nextJournals = chkJournal ? [chkJournal, ...journals] : journals;
              const chequePeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.cheques, nextCheques),
                ...(chkJournal ? [createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals)] : []),
              ];
              try {
                await commitDurableStorageBatch({
                  [STORAGE_KEYS.cheques]: nextCheques,
                  ...(chkJournal ? { [STORAGE_KEYS.journals]: nextJournals } : {}),
                }, [], chequePeerIntents);
              } catch (error) { showToast(`ثبت وضعیت چک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCheques(nextCheques);
              if (chkJournal) setJournals(nextJournals);
              appendAudit('تغییر وضعیت چک', 'خزانه و چک‌ها', `${target?.chequeNumber ?? id} · ${status}`);
              playAudioCue('click', audioEnabled);
              showToast(`وضعیت چک به «${status}» تغییر یافت و سند خزانه ثبت شد.`, undoSnap);
            }}
            onAddCheque={async (chk) => {
              const nextCheques = [chk, ...cheques];
              try { const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.cheques, nextCheques);
              await commitDurableStorageBatch({ [STORAGE_KEYS.cheques]: nextCheques }, [], peerIntent); }
              catch (error) { showToast(`ثبت چک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCheques(nextCheques);
              appendAudit('ثبت چک صیادی', 'خزانه و چک‌ها', `${chk.chequeNumber} - ${chk.party}`);
              playAudioCue('success', audioEnabled);
              showToast(`چک صیادی ${chk.chequeNumber} ثبت شد.`);
            }}
            onUpdateCheque={async (chk) => {
              const nextCheques = cheques.map((c) => (c.id === chk.id ? chk : c));
              try { const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.cheques, nextCheques);
              await commitDurableStorageBatch({ [STORAGE_KEYS.cheques]: nextCheques }, [], peerIntent); }
              catch (error) { showToast(`ویرایش چک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCheques(nextCheques);
              appendAudit('ویرایش مشخصات چک', 'خزانه و چک‌ها', `${chk.chequeNumber} - ${chk.party}`);
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات چک ${chk.chequeNumber} به‌روزرسانی شد.`);
            }}
            onBatchAddCheques={async (list) => {
              const nextCheques = [...list, ...cheques];
              try { const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.cheques, nextCheques);
              await commitDurableStorageBatch({ [STORAGE_KEYS.cheques]: nextCheques }, [], peerIntent); }
              catch (error) { showToast(`ورود دسته‌ای چک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCheques(nextCheques);
              appendAudit('ورود دسته‌ای چک', 'خزانه و چک‌ها', `${toPersianDigits(list.length)} فقره چک`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(list.length)} فقره چک به خزانه اضافه شد.`);
            }}
            onAddBankTx={async (tx) => {
              const nextBankTxs = [tx, ...bankTxs];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.bankTxs, nextBankTxs);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.bankTxs]: nextBankTxs }, [], peerIntent); }
              catch (error) { showToast(`ثبت گردش بانکی انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setBankTxs(nextBankTxs);
              broadcastDeltaSilently(STORAGE_KEYS.bankTxs, nextBankTxs, true);
              appendAudit('ثبت گردش بانکی', 'خزانه', `${tx.bankName} - ${tx.description}`);
              playAudioCue('success', audioEnabled);
              showToast('تراکنش بانکی در لیست تطبیق ثبت شد.');
            }}
            onFundTransfer={async (fromAcc, toAcc, amountIrr, note) => {
              const undoSnap: UndoPayload = { label: 'انتقال وجه بین‌حسابی', journals, invoices, cheques };
              const docNum = generateNextDocNumber(journals);
              const trJournal = buildFundTransferJournal({ fromAccountName: fromAcc, toAccountName: toAcc, amountIrr, note, docNumber: docNum });
              const nextJournals = [trJournal, ...journals];
              const transferPeerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], transferPeerIntent); }
              catch (error) { showToast(`انتقال وجه ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              appendAudit('انتقال وجه بین‌حسابی', 'خزانه', `${fromAcc} ← ${toAcc} · سند ${docNum}`);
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
              const depreciationPeerIntents = journal ? [
                createPeerPublicationIntent(STORAGE_KEYS.assets, nextAssets),
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
              ] : [];
              try {
                await commitDurableStorageBatch({
                  [STORAGE_KEYS.assets]: nextAssets,
                  ...(journal ? { [STORAGE_KEYS.journals]: nextJournals } : {}),
                }, [], depreciationPeerIntents);
              } catch (error) { showToast(`ثبت استهلاک انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setAssets(nextAssets);
              if (journal) setJournals(nextJournals);
              appendAudit('محاسبه استهلاک ماهانه', 'دارایی‌های ثابت', journal ? `سند استهلاک ${journal.docNumber} ثبت شد.` : 'دارایی قابل استهلاک باقی نمانده است.');
              playAudioCue('success', audioEnabled);
              showToast(
                journal
                  ? `استهلاک ماه جاری محاسبه و سند ${journal.docNumber} در دفتر کل ثبت شد.`
                  : 'دارایی فعال قابل استهلاک یافت نشد.'
              );
            }}
            onUpdateCurrencyRate={async (code: ForeignCurrencyCode, newRate: number): Promise<boolean> => {
              const nextCurrencies = currencies.map((currency) =>
                currency.code === code
                  ? { ...currency, rateToIrr: newRate, updatedAt: getTodayShamsi() }
                  : currency
              );
              try {
                const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.currencies, nextCurrencies);
                await commitDurableStorageBatch({ [STORAGE_KEYS.currencies]: nextCurrencies }, [], peerIntent);
              } catch (error) {
                showToast(`به‌روزرسانی نرخ ارز ثبت نشد؛ نرخ قبلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
                return false;
              }
              setCurrencies(nextCurrencies);
              playAudioCue('click', audioEnabled);
              return true;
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
              const disposalPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
                createPeerPublicationIntent(STORAGE_KEYS.assets, nextAssets),
              ];
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals, [STORAGE_KEYS.assets]: nextAssets }, [], disposalPeerIntents); }
              catch (error) { showToast(`واگذاری دارایی ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              setAssets(nextAssets);
              appendAudit(
                disposalKind === 'sale' ? 'فروش دارایی ثابت' : 'اسقاط دارایی ثابت',
                'دارایی‌های ثابت',
                `${target.code} — ${target.name} · سند ${docNumber}`
              );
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
            onAddParty={async (party) => {
              const nextParties = [party, ...parties];
              try { const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.parties, nextParties);
              await commitDurableStorageBatch({ [STORAGE_KEYS.parties]: nextParties }, [], peerIntent); }
              catch (error) { showToast(`ثبت طرف‌حساب انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return false; }
              setParties(nextParties);
              appendAudit('تعریف طرف‌حساب جدید', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`طرف‌حساب «${party.name}» ثبت شد.`);
              return true;
            }}
            onUpdateParty={async (party) => {
              const nextParties = parties.map((p) => p.id === party.id ? party : p);
              try { const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.parties, nextParties);
              await commitDurableStorageBatch({ [STORAGE_KEYS.parties]: nextParties }, [], peerIntent); }
              catch (error) { showToast(`ویرایش طرف‌حساب انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return false; }
              setParties(nextParties);
              appendAudit('ویرایش طرف‌حساب', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات «${party.name}» به‌روزرسانی شد.`);
              return true;
            }}
            onBulkImportParties={async (list) => {
              const nextParties = [...list, ...parties];
              try { const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.parties, nextParties);
              await commitDurableStorageBatch({ [STORAGE_KEYS.parties]: nextParties }, [], peerIntent); }
              catch (error) { showToast(`ورود گروهی طرف‌حساب‌ها انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return false; }
              setParties(nextParties);
              appendAudit('ورود گروهی اکسل/CSV طرف‌حساب‌ها', 'طرف‌حساب‌ها', `${toPersianDigits(list.length)} طرف‌حساب وارد شد.`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(list.length)} طرف‌حساب با موفقیت وارد شد.`);
              return true;
            }}
            onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
            onSettleBroker={async (brokerName, amountIrr) => {
              const docNumber = generateNextDocNumber(journals);
              const j = buildCommissionSettlementJournal({ brokerName, amountIrr, ratePct: 2, docNumber });
              const nextJournals = [j, ...journals];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
              catch (error) { showToast(`تسویه پورسانت انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              appendAudit('تسویه پورسانت واسطه / بازاریاب', 'طرف‌حساب‌ها', `${brokerName} · ${docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`);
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
              catch (error) { showToast(`تسویه پورسانت ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              appendAudit('تسویه پورسانت واسطه / بازاریاب', 'کمیسیون‌ها', `${brokerName} · ${j.docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`);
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.accounts, nextAccounts);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.accounts]: nextAccounts }, [], peerIntent); }
              catch (error) { showToast(`تعریف حساب انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setAccounts(nextAccounts);
              appendAudit('تعریف حساب جدید', 'کدینگ حساب‌ها', `${node.code} - ${node.title}`);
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.employees, nextEmployees);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.employees]: nextEmployees }, [], peerIntent); }
              catch (error) { showToast(`ثبت پرسنل انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setEmployees(nextEmployees);
              appendAudit('استخدام / تعریف پرسنل', 'حقوق و دستمزد', emp.fullName);
              playAudioCue('success', audioEnabled);
              showToast(`پرسنل جدید «${emp.fullName}» ثبت شد.`);
            }}
            onPostPayrollRun={async () => {
              const payJournal = buildPayrollRunJournal({ employees, docNumber: generateNextDocNumber(journals) });
              if (!payJournal) { showToast('پرسنل فعالی برای صدور سند حقوق یافت نشد.'); return; }
              const nextJournals = [payJournal, ...journals];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
              catch (error) { showToast(`صدور سند حقوق انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              appendAudit('صدور سند حقوق و دستمزد', 'حقوق و دستمزد', `${payJournal.docNumber} — ${payJournal.debit.toLocaleString('en-US')} ریال`);
              playAudioCue('success', audioEnabled);
              showToast(`سند حقوق و بیمه ${payJournal.docNumber} در دفتر روزنامه ثبت شد.`);
            }}
            costCenters={costCenters}
            onAddCostCenter={async (cc) => {
              const nextCostCenters = [...costCenters, cc];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.costCenters, nextCostCenters);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.costCenters]: nextCostCenters }, [], peerIntent); }
              catch (error) { showToast(`ثبت مرکز هزینه انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setCostCenters(nextCostCenters);
              appendAudit('تعریف مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${cc.name}» ثبت شد.`);
            }}
            onUpdateCostCenter={async (cc) => {
              const nextCostCenters = costCenters.map((item) => item.id === cc.id ? cc : item);
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.costCenters, nextCostCenters);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.costCenters]: nextCostCenters }, [], peerIntent); }
              catch (error) { showToast(`ویرایش مرکز هزینه انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setCostCenters(nextCostCenters);
              appendAudit('ویرایش مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${cc.name}» به‌روزرسانی شد.`);
            }}
            onDeleteCostCenter={async (id) => {
              const target = costCenters.find((c) => c.id === id);
              const nextCostCenters = costCenters.filter((item) => item.id !== id);
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.costCenters, nextCostCenters, costCenters);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.costCenters]: nextCostCenters }, [], peerIntent); }
              catch (error) { showToast(`حذف مرکز هزینه انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setCostCenters(nextCostCenters);
              if (target) {
                appendAudit('حذف مرکز هزینه', 'مراکز هزینه و بودجه', `${target.code} — ${target.name}`);
                showToast(`مرکز هزینه «${target.name}» حذف شد.`);
              }
              playAudioCue('click', audioEnabled);
            }}
            importDossiers={importDossiers}
            defaultFxRate={currencies.find((c) => c.code === 'USD')?.rateToIrr ?? 685_000}
            onAddImportDossier={async (dossier) => {
              const nextDossiers = [dossier, ...importDossiers];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.importDossiers, nextDossiers);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.importDossiers]: nextDossiers }, [], peerIntent); }
              catch (error) { showToast(`ثبت پرونده گمرکی انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setImportDossiers(nextDossiers);
              appendAudit('ثبت پرونده کوتاژ گمرکی', 'بازرگانی', dossier.cotageNumber);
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
                invoices,
                cheques,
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
              const customsPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.importDossiers, nextImportDossiers),
                createPeerPublicationIntent(STORAGE_KEYS.inventory, res.nextInventory),
                createPeerPublicationIntent(STORAGE_KEYS.fifoLayers, res.nextFifoLayers),
                createPeerPublicationIntent(STORAGE_KEYS.movements, nextMovements),
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJ),
              ];
              try {
                // Commit the customs dossier, stock, FIFO layer, movement and
                // compound journal together with all P2P publication intents.
                // Startup recovery can hand these immutable packets to the peer
                // journal after a crash without losing any slice of clearance.
                await commitDurableStorageBatch({
                  [STORAGE_KEYS.importDossiers]: nextImportDossiers,
                  [STORAGE_KEYS.inventory]: res.nextInventory,
                  [STORAGE_KEYS.fifoLayers]: res.nextFifoLayers,
                  [STORAGE_KEYS.movements]: nextMovements,
                  [STORAGE_KEYS.journals]: nextJ,
                }, [], customsPeerIntents);
              } catch (error) {
                showToast(`ترخیص کوتاژ ثبت نشد؛ هیچ تغییری اعمال نشد. ${error instanceof Error ? error.message : ''}`);
                return;
              }
              setImportDossiers(nextImportDossiers);
              setInventory(res.nextInventory);
              setFifoLayers(res.nextFifoLayers);
              setMovements(nextMovements);
              setJournals(nextJ);
              appendAudit(
                'ترخیص کوتاژ گمرکی و ورود FIFO',
                'بازرگانی',
                `${target.cotageNumber} · سند ${res.journal.docNumber} · ${toPersianDigits(qty)} ${unit}`
              );
              recordOfflineMutationAndBroadcast(
                'inventory',
                `ترخیص کوتاژ ${target.cotageNumber}`,
                `${toPersianDigits(qty)} ${unit} — ${productName}`,
                STORAGE_KEYS.inventory,
                res.nextInventory,
                true
              );
              broadcastDeltaSilently(STORAGE_KEYS.importDossiers, nextImportDossiers, true);
              broadcastDeltaSilently(STORAGE_KEYS.fifoLayers, res.nextFifoLayers, true);
              broadcastDeltaSilently(STORAGE_KEYS.movements, nextMovements, true);
              broadcastDeltaSilently(STORAGE_KEYS.journals, nextJ, true);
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.subcontractJobs, nextJobs);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.subcontractJobs]: nextJobs }, [], peerIntent); }
              catch (error) { showToast(`ثبت سفارش برون‌سپاری انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setSubcontractJobs(nextJobs);
              broadcastDeltaSilently(STORAGE_KEYS.subcontractJobs, nextJobs, true);
              appendAudit('ثبت سفارش برون‌سپاری کارمزدی', 'بازرگانی', `${job.orderNumber} — ${job.contractorName}`);
              playAudioCue('success', audioEnabled);
              showToast(`سفارش کارمزدی ${job.orderNumber} ثبت شد.`);
            }}
            onUpdateSubcontractStatus={async (id, status) => {
              const nextJobs = subcontractJobs.map((j) => j.id === id ? { ...j, status } : j);
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.subcontractJobs, nextJobs);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.subcontractJobs]: nextJobs }, [], peerIntent); }
              catch (error) { showToast(`تغییر وضعیت سفارش برون‌سپاری انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setSubcontractJobs(nextJobs);
              broadcastDeltaSilently(STORAGE_KEYS.subcontractJobs, nextJobs, true);
              showToast(`وضعیت سفارش کارمزدی به «${status}» تغییر یافت.`);
            }}
            onPostSubcontractFee={async (id) => {
              const target = subcontractJobs.find((j) => j.id === id);
              if (!target || target.journalDocNumber) return;
              const docNumber = generateNextDocNumber(journals);
              const j = buildSubcontractFeeJournal({ job: target, docNumber });
              const nextJournals = [j, ...journals];
              const nextJobs = subcontractJobs.map((item) => item.id === id ? { ...item, journalDocNumber: docNumber, status: 'تکمیل‌شده' as const } : item);
              const feePeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
                createPeerPublicationIntent(STORAGE_KEYS.subcontractJobs, nextJobs),
              ];
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals, [STORAGE_KEYS.subcontractJobs]: nextJobs }, [], feePeerIntents); }
              catch (error) { showToast(`صدور کارمزد برون‌سپاری انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals); setSubcontractJobs(nextJobs);
              broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
              broadcastDeltaSilently(STORAGE_KEYS.subcontractJobs, nextJobs, true);
              appendAudit('صدور سند کارمزد برون‌سپاری', 'بازرگانی', `${target.orderNumber} · ${docNumber} · ${j.debit.toLocaleString('en-US')} ریال`);
              playAudioCue('success', audioEnabled);
              showToast(`سند کارمزد سفارش ${target.orderNumber} با شماره ${docNumber} صادر شد.`);
            }}
            currencyUnit={userPrefs.currencyUnit}
            onRenumberJournals={handleRenumberJournals}
            onUpgradeSingleLineJournals={async () => {
              const undoSnap: UndoPayload = { label: 'دوطرفه کردن اسناد تک‌خطی', journals, invoices, cheques };
              const { nextJournals, upgradedCount } = upgradeLegacySingleLineJournals(journals);
              if (upgradedCount === 0) {
                showToast('سند تک‌خطی بدون آرتیکل مقابل یافت نشد.');
                return;
              }
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
              catch (error) { showToast(`اصلاح اسناد ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              appendAudit(
                'اصلاح خودکار اسناد تک‌خطی',
                'حسابرسی و کنترل داخلی',
                `${toPersianDigits(upgradedCount)} سند به دوطرفه متوازن ارتقا یافت.`
              );
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(upgradedCount)} سند تک‌خطی به سند دوطرفه متوازن ارتقا یافت.`, undoSnap);
            }}
            onSyncFifoValues={async () => {
              const undoSnap: UndoPayload = {
                label: 'همگام‌سازی ارزش FIFO',
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              const { nextInventory, repairedCount } = reconcileInventoryValuesFromFifo(inventory, fifoLayers);
              if (repairedCount === 0) {
                showToast('تمام کالاها با لایه‌های FIFO منطبق هستند.');
                return;
              }
              try {
                const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.inventory, nextInventory);
                await commitDurableStorageBatch({ [STORAGE_KEYS.inventory]: nextInventory }, [], peerIntent);
              } catch (error) {
                showToast(`همگام‌سازی ارزش FIFO ذخیره نشد؛ وضعیت قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return;
              }
              setInventory(nextInventory);
              appendAudit(
                'همگام‌سازی ارزش انبار با لایه‌های FIFO',
                'حسابرسی و کنترل داخلی',
                `${toPersianDigits(repairedCount)} کالا تراز شد.`
              );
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
            onUpdateInvoiceSettings={async (nextSettings) => {
              try {
                const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.invoiceSettings, nextSettings);
                await commitDurableStorageBatch({ [STORAGE_KEYS.invoiceSettings]: nextSettings }, [], peerIntent);
              } catch (error) {
                showToast(`ذخیره تنظیمات چاپ فاکتور ناموفق بود؛ نسخه قبلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
                return false;
              }
              setInvoiceSettings(nextSettings);
              showToast('تنظیمات چاپ فاکتور پس از ثبت پایدار محلی اعمال شد.');
              return true;
            }}
            pettyCash={pettyCash}
            onAddPettyCash={async (fund) => {
              const nextPettyCash = [fund, ...pettyCash];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.pettyCash, nextPettyCash);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.pettyCash]: nextPettyCash }, [], peerIntent); }
              catch (error) { showToast(`ایجاد تنخواه انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setPettyCash(nextPettyCash);
              playAudioCue('success', audioEnabled);
              showToast(`تنخواه «${fund.title}» ایجاد شد.`);
            }}
            onReplenishOrSpendPettyCash={async (id, deltaIrr, reason) => {
              const targetPc = pettyCash.find((pc) => pc.id === id);
              const undoSnap: UndoPayload = { label: 'عملیات تنخواه‌گردان', journals, invoices, cheques };
              const nextPettyCash = pettyCash.map((pc) => pc.id === id ? {
                ...pc, balanceIrr: Math.max(0, Math.min(pc.ceilingIrr, pc.balanceIrr + deltaIrr)),
                lastReplenished: deltaIrr > 0 ? getTodayShamsi() : pc.lastReplenished,
              } : pc);
              const docNum = generateNextDocNumber(journals);
              const pcJournal = buildPettyCashJournal({ fundTitle: targetPc?.title ?? 'تنخواه مرکزی', deltaIrr, reason, docNumber: docNum });
              const nextJournals = [pcJournal, ...journals];
              const pettyCashPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.pettyCash, nextPettyCash),
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
              ];
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.pettyCash]: nextPettyCash, [STORAGE_KEYS.journals]: nextJournals }, [], pettyCashPeerIntents); }
              catch (error) { showToast(`عملیات تنخواه ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setPettyCash(nextPettyCash); setJournals(nextJournals);
              appendAudit('عملیات تنخواه', 'خزانه', `${targetPc?.title ?? 'تنخواه'} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`عملیات تنخواه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
            }}
            recurringVouchers={recurringVouchers}
            onAddRecurringVoucher={async (rule) => {
              const nextRules = [rule, ...recurringVouchers];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.recurringVouchers, nextRules);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.recurringVouchers]: nextRules }, [], peerIntent); }
              catch (error) { showToast(`ذخیره سند تکرارشونده انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setRecurringVouchers(nextRules);
              playAudioCue('success', audioEnabled);
              showToast(`سند تکرارشونده «${rule.title}» ذخیره شد.`);
            }}
            onToggleRecurringActive={async (id) => {
              const nextRules = recurringVouchers.map((r) => r.id === id ? { ...r, active: !r.active } : r);
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.recurringVouchers, nextRules);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.recurringVouchers]: nextRules }, [], peerIntent); }
              catch (error) { showToast(`تغییر وضعیت سند تکرارشونده انجام نشد: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
              setRecurringVouchers(nextRules);
            }}
            onExecuteRecurringVoucher={async (rule) => {
              const undoSnap: UndoPayload = { label: 'اجرای سند تکرارشونده', journals, invoices, cheques };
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
              catch (error) { showToast(`اجرای سند تکرارشونده انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals);
              appendAudit('اجرای سند تکرارشونده', 'اسناد', `${rule.title} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`سند دوطرفه تکرارشونده ${docNum} در دفتر روزنامه ثبت شد.`, undoSnap);
            }}
            bankLoans={bankLoans}
            onAddBankLoan={async (loan): Promise<boolean> => {
              const nextLoans = [loan, ...bankLoans];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.bankLoans, nextLoans);
              try {
                await commitDurableStorageBatch({ [STORAGE_KEYS.bankLoans]: nextLoans }, [], peerIntent);
              } catch (error) {
                showToast(`ثبت قرارداد تسهیلات انجام نشد؛ اطلاعات قبلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
                return false;
              }
              setBankLoans(nextLoans);
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد تسهیلات ${loan.bankName} پس از ثبت پایدار محلی ذخیره شد.`);
              return true;
            }}
            onPayLoanInstallment={async (id) => {
              const targetLoan = bankLoans.find((l) => l.id === id);
              if (!targetLoan || targetLoan.paidInstallments >= targetLoan.totalInstallments) return;
              const nextLoans = bankLoans.map((l) => l.id === id ? { ...l, paidInstallments: Math.min(l.totalInstallments, l.paidInstallments + 1) } : l);
              const loanJournal = buildLoanInstallmentJournal({ loan: targetLoan, docNumber: generateNextDocNumber(journals) });
              const nextJournals = [loanJournal, ...journals];
              const loanPaymentPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.bankLoans, nextLoans),
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
              ];
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.bankLoans]: nextLoans, [STORAGE_KEYS.journals]: nextJournals }, [], loanPaymentPeerIntents); }
              catch (error) { showToast(`پرداخت قسط تسهیلات ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setBankLoans(nextLoans); setJournals(nextJournals);
              playAudioCue('success', audioEnabled);
              showToast('قسط تسهیلات بانکی پرداخت و سند اصل و سود آن ثبت شد.');
            }}
            onCloseFiscalYear={async (nextYear) => {
              handleCreateSnapshot(`قبل از بستن سال مالی ${company.fiscalYear}`);
              const closing = computeFiscalYearClosing({
                journals,
                company,
                nextFiscalYear: nextYear,
                closingDocNumber: `CLOSE-${company.fiscalYear}-9999`,
                openingDocNumber: `OPEN-${nextYear}-0001`,
              });
              const nextCompany = { ...company, fiscalYear: nextYear };
              const nextJournals = [closing.openingNextYearVoucher, closing.closingTempVoucher, ...journals];
              // Company settings are a singleton object and are not part of the
              // current P2P delta contract. Keep them in the durable local/cloud
              // batch, but publish only the supported journal collection here.
              const fiscalClosePeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
              ];
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.company]: nextCompany, [STORAGE_KEYS.journals]: nextJournals }, [], fiscalClosePeerIntents); }
              catch (error) { showToast(`بستن سال مالی ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setCompany(nextCompany);
              setJournals(nextJournals);
              appendAudit(
                'بستن حساب‌های موقت و افتتاح سال جدید',
                'عملیات پایان سال',
                `انتقال از ${company.fiscalYear} به ${nextYear} (${toPersianDigits(closing.summary.tempAccountsClosed)} حساب موقت بسته شد)`
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `حساب‌های موقت سال ${toPersianDigits(company.fiscalYear)} بسته شد و سند افتتاحیه سال ${toPersianDigits(nextYear)} صادر گردید.`
              );
            }}
            dyeLots={dyeLots}
            onAddDyeLot={async (lot): Promise<boolean> => {
              const nextDyeLots = [lot, ...dyeLots];
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.dyeLots, nextDyeLots);
              try {
                await commitDurableStorageBatch({ [STORAGE_KEYS.dyeLots]: nextDyeLots }, [], peerIntent);
              } catch (error) {
                showToast(`ثبت لات رنگرزی انجام نشد؛ اطلاعات قبلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
                return false;
              }
              setDyeLots(nextDyeLots);
              playAudioCue('success', audioEnabled);
              showToast(`لات رنگرزی ${lot.lotCode} پس از ثبت پایدار محلی ذخیره شد.`);
              return true;
            }}
            onCycleDyeLotStatus={async (id, status): Promise<boolean> => {
              const nextDyeLots = dyeLots.map((lot) =>
                lot.id === id ? { ...lot, qualityStatus: status } : lot
              );
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.dyeLots, nextDyeLots);
              try {
                await commitDurableStorageBatch({ [STORAGE_KEYS.dyeLots]: nextDyeLots }, [], peerIntent);
              } catch (error) {
                showToast(`تغییر وضعیت QC ذخیره نشد؛ وضعیت قبلی حفظ شد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی محلی'}`);
                return false;
              }
              setDyeLots(nextDyeLots);
              showToast(`وضعیت QC لات رنگ پس از ثبت پایدار به «${status}» تغییر یافت.`);
              return true;
            }}
            onPostDyeLotRework={async (id, reworkCostIrr) => {
              const targetLot = dyeLots.find((d) => d.id === id);
              if (!targetLot) return;
              const undoSnap: UndoPayload = { label: `سند ضایعات لات ${targetLot.lotCode}`, journals, invoices, cheques };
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
              const dyeReworkPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
                createPeerPublicationIntent(STORAGE_KEYS.dyeLots, nextDyeLots),
              ];
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals, [STORAGE_KEYS.dyeLots]: nextDyeLots }, [], dyeReworkPeerIntents); }
              catch (error) { showToast(`ثبت هزینه تکرار رنگ انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setJournals(nextJournals); setDyeLots(nextDyeLots);
              appendAudit('ثبت هزینه تکرار رنگ', 'تولید و رنگرزی', `${targetLot.lotCode} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`سند هزینه تکرار رنگ ${docNum} ثبت شد.`, undoSnap);
            }}
            warehouseSlips={warehouseSlips}
            onAddWarehouseSlip={async (slip) => {
              let fifoApplied = false;
              let nextInventory = inventory;
              let nextFifoLayers = fifoLayers;
              let nextMovements = movements;
              const undoSnap: UndoPayload = {
                label: `صدور حواله ${slip.slipNumber}`,
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              if (slip.linkedSku && slip.linkedQty && slip.linkedQty > 0) {
                const targetItem = inventory.find((it) => it.sku === slip.linkedSku);
                if (targetItem) {
                  const moveType = slip.slipType === 'برگه مرجوعی' ? 'ورود' : 'خروج';
                  const res = applyManualInventoryMovementAndFifo({
                    item: targetItem,
                    type: moveType,
                    qty: slip.linkedQty,
                    unitCost: targetItem.fifoUnitCost,
                    referenceDoc: slip.slipNumber,
                    date: slip.date,
                    fifoLayers,
                  });
                  nextInventory = inventory.map((it) => (it.id === targetItem.id ? res.updatedItem : it));
                  nextFifoLayers = res.nextFifoLayers;
                  nextMovements = [res.movement, ...movements];
                  fifoApplied = true;
                }
              }
              const nextSlips: WarehouseSlipRecord[] = [{ ...slip, fifoDeducted: fifoApplied }, ...warehouseSlips];
              const slipPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.warehouseSlips, nextSlips),
                ...(fifoApplied ? [
                  createPeerPublicationIntent(STORAGE_KEYS.inventory, nextInventory),
                  createPeerPublicationIntent(STORAGE_KEYS.fifoLayers, nextFifoLayers),
                  createPeerPublicationIntent(STORAGE_KEYS.movements, nextMovements),
                ] : []),
              ];
              try {
                await commitDurableStorageBatch({
                  [STORAGE_KEYS.warehouseSlips]: nextSlips,
                  ...(fifoApplied ? {
                    [STORAGE_KEYS.inventory]: nextInventory,
                    [STORAGE_KEYS.fifoLayers]: nextFifoLayers,
                    [STORAGE_KEYS.movements]: nextMovements,
                  } : {}),
                }, [], slipPeerIntents);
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
              broadcastDeltaSilently(STORAGE_KEYS.warehouseSlips, nextSlips, true);
              if (fifoApplied) {
                broadcastDeltaSilently(STORAGE_KEYS.inventory, nextInventory, true);
                broadcastDeltaSilently(STORAGE_KEYS.fifoLayers, nextFifoLayers, true);
                broadcastDeltaSilently(STORAGE_KEYS.movements, nextMovements, true);
              }
              appendAudit(
                'صدور حواله انبار',
                'انبار و لجستیک',
                `${slip.slipNumber} — ${slip.partyName}${fifoApplied ? ` (FIFO: ${slip.linkedSku})` : ''}`
              );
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
              const nextSlips: WarehouseSlipRecord[] = warehouseSlips.map((s) =>
                s.id === id
                  ? { ...s, status: s.status === 'صادر شده' ? 'تحویل مشتری' : 'صادر شده' }
                  : s
              );
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.warehouseSlips, nextSlips);
              try {
                await commitDurableStorageBatch({ [STORAGE_KEYS.warehouseSlips]: nextSlips }, [], peerIntent);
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.bomFormulas, nextFormulas);
              try {
                await commitDurableStorageBatch({ [STORAGE_KEYS.bomFormulas]: nextFormulas }, [], peerIntent);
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
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              const docNum = generateNextDocNumber(journals);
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
              // Commit every canonical BOM output slice with its immutable P2P
              // publication intent in one local IndexedDB transaction. Startup
              // recovery can hand these packets to the peer journal after a crash.
              const bomPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.inventory, res.nextInventory),
                createPeerPublicationIntent(STORAGE_KEYS.fifoLayers, res.nextFifoLayers),
                createPeerPublicationIntent(STORAGE_KEYS.movements, nextMovements),
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJ),
              ];
              try {
                await commitDurableStorageBatch({
                  [STORAGE_KEYS.inventory]: res.nextInventory,
                  [STORAGE_KEYS.fifoLayers]: res.nextFifoLayers,
                  [STORAGE_KEYS.movements]: nextMovements,
                  [STORAGE_KEYS.journals]: nextJ,
                }, [], bomPeerIntents);
              } catch (error) {
                showToast(`اجرای تولید ثبت نشد؛ موجودی قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
                return false;
              }
              setInventory(res.nextInventory);
              setFifoLayers(res.nextFifoLayers);
              setMovements(nextMovements);
              setJournals(nextJ);
              appendAudit(
                'اجرای دستور تولید BOM',
                'انبار و تولید',
                `${formula.outputName} (${toPersianDigits(batches)} بچ) · سند ${res.journal.docNumber}`
              );
              recordOfflineMutationAndBroadcast(
                'inventory',
                `تولید BOM ${formula.outputName}`,
                `${toPersianDigits(res.goodOutputQty)} کیلوگرم`,
                STORAGE_KEYS.inventory,
                res.nextInventory,
                true
              );
              broadcastDeltaSilently(STORAGE_KEYS.fifoLayers, res.nextFifoLayers, true);
              broadcastDeltaSilently(STORAGE_KEYS.movements, nextMovements, true);
              broadcastDeltaSilently(STORAGE_KEYS.journals, nextJ, true);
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
              const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.installments, nextInstallments);
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.installments]: nextInstallments }, [], peerIntent); }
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
                invoices,
                cheques,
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
              const installmentPeerIntents = [
                createPeerPublicationIntent(STORAGE_KEYS.installments, nextInstallments),
                createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
              ];
              try { await commitDurableStorageBatch({ [STORAGE_KEYS.installments]: nextInstallments, [STORAGE_KEYS.journals]: nextJournals }, [], installmentPeerIntents); }
              catch (error) { showToast(`وصول قسط ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
              setInstallments(nextInstallments); setJournals(nextJournals);
              appendAudit(
                'وصول قسط فروش مشتری',
                'اقساط و خزانه',
                `${targetPlan.contractNumber} — قسط ${toPersianDigits(nextPaidCount)} · سند ${instJournal.docNumber}`
              );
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
          void updateUserPrefsDurably((prev) => ({ ...prev, selectedLocalModelId: id })).then((saved) => {
            if (saved) showToast('مدل بومی فعال هوش مصنوعی تغییر یافت.');
          });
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
        onToggleEnsemble={(enabled) => {
          void updateUserPrefsDurably((prev) => ({ ...prev, aiEnsembleEnabled: enabled }));
        }}
        onToggleVoiceOutput={(enabled) => {
          void updateUserPrefsDurably((prev) => ({ ...prev, aiVoiceOutput: enabled }));
        }}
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
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJ);
          try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJ }, [], peerIntent); }
          catch (error) { showToast(`ثبت سند هوشمند انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setJournals(nextJ);
          appendAudit('ثبت سند با دستیار هوشمند', 'دستیار هوشمند', `${entry.docNumber} - ${entry.description}`);
          recordOfflineMutationAndBroadcast(
            'journals',
            `ثبت سند ${entry.docNumber}`,
            entry.description,
            STORAGE_KEYS.journals,
            nextJ,
            true
          );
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
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJ);
          const durableResult = await commitDurableStorageBatch({
            [STORAGE_KEYS.journals]: nextJ,
          }, [], peerIntent);
          setJournals(nextJ);
          appendAudit('ثبت سند جدید', 'اسناد', `${entry.docNumber}: ${entry.description}`);
          recordOfflineMutationAndBroadcast(
            'journals',
            `ثبت سند ${entry.docNumber}`,
            entry.description,
            STORAGE_KEYS.journals,
            nextJ,
            true
          );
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
        open={bankReconciliationOpen}
        journals={journals}
        currencyUnit={userPrefs.currencyUnit}
        onClose={() => setBankReconciliationOpen(false)}
      />

      <BankReconcileModal
        open={reconcileOpen}
        transactions={bankTxs}
        journals={journals}
        cheques={cheques}
        currencyUnit={userPrefs.currencyUnit}
        onReconcile={async (id, matchedDocNumber, autoAdjustmentKind) => {
          const tx = bankTxs.find((b) => b.id === id);
          if (!tx) return;
          const undoSnap: UndoPayload = { label: 'تطبیق تراکنش بانکی', journals, invoices, cheques };
          if (autoAdjustmentKind === 'bank_fee' || autoAdjustmentKind === 'unmatched_clearing') {
            const adj = buildBankReconciliationAdjustmentJournal({
              tx,
              adjustmentKind: autoAdjustmentKind,
              docNumber: generateNextDocNumber(journals),
            });
            const nextJournals = [adj, ...journals];
            const nextBankTxs = bankTxs.map((bt) => bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: adj.docNumber } : bt);
            const peerIntents = [
              createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals),
              createPeerPublicationIntent(STORAGE_KEYS.bankTxs, nextBankTxs),
            ];
            try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals, [STORAGE_KEYS.bankTxs]: nextBankTxs }, [], peerIntents); }
            catch (error) { showToast(`تطبیق بانکی ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
            setJournals(nextJournals);
            setBankTxs(nextBankTxs);
            broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals, true);
            broadcastDeltaSilently(STORAGE_KEYS.bankTxs, nextBankTxs, true);
            appendAudit(
              autoAdjustmentKind === 'bank_fee' ? 'ثبت سند کارمزد بانکی' : 'تسویه مغایرت بانکی',
              'خزانه و تطبیق',
              `${tx.bankName} · سند ${adj.docNumber}`
            );
            playAudioCue('success', audioEnabled);
            showToast(`سند تعدیل ${adj.docNumber} صادر و تراکنش بانکی تطبیق داده شد.`, undoSnap);
            return;
          }
          const resolvedRef = matchedDocNumber || `MATCH-${id.slice(-4).toUpperCase()}`;
          const nextBankTxs = bankTxs.map((bt) => bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: resolvedRef } : bt);
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.bankTxs, nextBankTxs);
          try { await commitDurableStorageBatch({ [STORAGE_KEYS.bankTxs]: nextBankTxs }, [], peerIntent); }
          catch (error) { showToast(`تطبیق بانکی ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setBankTxs(nextBankTxs);
          broadcastDeltaSilently(STORAGE_KEYS.bankTxs, nextBankTxs, true);
          appendAudit('تطبیق تراکنش بانکی', 'خزانه و تطبیق', `${tx.bankName} ← ${resolvedRef}`);
          playAudioCue('success', audioEnabled);
          showToast(`تراکنش بانکی با مرجع ${resolvedRef} تطبیق داده شد.`);
        }}
        onBatchReconcile={async (pairs) => {
          if (pairs.length === 0) return;
          const refById = new Map(pairs.map((p) => [p.id, p.matchedDocNumber]));
          const nextBankTxs = bankTxs.map((bt) => refById.has(bt.id)
            ? { ...bt, reconciled: true, matchedDocNumber: refById.get(bt.id) } : bt);
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.bankTxs, nextBankTxs);
          try { await commitDurableStorageBatch({ [STORAGE_KEYS.bankTxs]: nextBankTxs }, [], peerIntent); }
          catch (error) { showToast(`تطبیق گروهی بانکی ثبت نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setBankTxs(nextBankTxs);
          broadcastDeltaSilently(STORAGE_KEYS.bankTxs, nextBankTxs, true);
          appendAudit(
            'تطبیق هوشمند گروهی بانک',
            'خزانه و تطبیق',
            `${toPersianDigits(pairs.length)} تراکنش به‌صورت خودکار تطبیق داده شد.`
          );
          playAudioCue('success', audioEnabled);
          showToast(`${toPersianDigits(pairs.length)} تراکنش بانکی با موفقیت تطبیق گروهی شد.`);
        }}
        onImportBankTxs={async (txs) => {
          if (txs.length === 0) return;
          const nextBankTxs = [...txs, ...bankTxs];
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.bankTxs, nextBankTxs);
          try { await commitDurableStorageBatch({ [STORAGE_KEYS.bankTxs]: nextBankTxs }, [], peerIntent); }
          catch (error) { showToast(`ورود صورت‌حساب بانکی انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setBankTxs(nextBankTxs);
          broadcastDeltaSilently(STORAGE_KEYS.bankTxs, nextBankTxs, true);
          appendAudit(
            'ورود صورتحساب بانکی CSV/Excel',
            'خزانه و تطبیق',
            `${toPersianDigits(txs.length)} ردیف تراکنش وارد شد.`
          );
          playAudioCue('success', audioEnabled);
          showToast(`${toPersianDigits(txs.length)} تراکنش بانکی از فایل وارد شد.`);
        }}
        onAddBankTx={async (tx) => {
          const nextBankTxs = [tx, ...bankTxs];
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.bankTxs, nextBankTxs);
          try { await commitDurableStorageBatch({ [STORAGE_KEYS.bankTxs]: nextBankTxs }, [], peerIntent); }
          catch (error) { showToast(`ثبت تراکنش بانکی انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setBankTxs(nextBankTxs);
          broadcastDeltaSilently(STORAGE_KEYS.bankTxs, nextBankTxs, true);
          playAudioCue('success', audioEnabled);
          showToast('تراکنش بانکی دستی به جدول تطبیق اضافه شد.');
        }}
        onClose={() => setReconcileOpen(false)}
      />

      <AuditLogModal open={auditLogOpen} logs={auditLogs} onClose={() => setAuditLogOpen(false)} />

      <CalculatorModal open={calculatorOpen} onClose={() => setCalculatorOpen(false)} />

      <TimeMachineModal
        open={timeMachineOpen}
        snapshots={snapshots}
        currentJournalsCount={journals.length}
        currentInvoicesCount={invoices.length}
        onCreateSnapshot={handleCreateSnapshot}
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
        onRetryAll={async () => {
          try {
            const sent = await flushDurableMeshOutbox();
            if (sent > 0) {
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(sent)} عملیات برای دستگاه‌های متصل ارسال شد؛ تحویل فقط پس از دریافت ACK پایدار نهایی می‌شود.`);
            } else {
              showToast('عملیات معوقی برای ارسال به دستگاه متصل پیدا نشد؛ موارد بدون ACK در صف پایدار باقی می‌مانند.');
            }
          } catch (error) {
            showToast(error instanceof Error ? `تلاش مجدد P2P ناموفق بود: ${error.message}` : 'تلاش مجدد P2P ناموفق بود.');
          }
        }}
        onClearSynced={() => {
          setOfflineQueue((prev) => prev.filter((q) => q.status !== 'synced'));
          showToast('موارد همگام‌شده از صف پاکسازی شد.');
        }}
        onResolveConflict={(item) => setConflictItemTarget(item)}
        onClose={() => setOfflineQueueOpen(false)}
      />

      <SyncConflictResolutionModal
        item={conflictItemTarget}
        onResolve={(id, _resolution) => {
          // The legacy activity row is not a durable P2P conflict. Keep it open
          // until a canonical domain mutation and peer-journal reconciliation exist.
          setOfflineQueue((prev) => resolveOfflineConflict(prev, id, _resolution));
          showToast('این تداخل هنوز به فرایند حل تعارض پایدار متصل نیست؛ هیچ نسخه‌ای اعمال یا همگام‌شده علامت‌گذاری نشد.');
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
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
          try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
          catch (error) { showToast(`ثبت سند سریع انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setJournals(nextJournals);
          playAudioCue('success', audioEnabled);
          showToast(`سند سریع ${entry.docNumber} ثبت شد.`);
        }}
        onQuickCreateCheque={async (chk) => {
          const nextCheques = [chk, ...cheques];
          try { const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.cheques, nextCheques);
              await commitDurableStorageBatch({ [STORAGE_KEYS.cheques]: nextCheques }, [], peerIntent); }
          catch (error) { showToast(`ثبت چک سریع انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setCheques(nextCheques);
          playAudioCue('success', audioEnabled);
          showToast(`چک ${chk.chequeNumber} ثبت شد.`);
        }}
        onQuickCreateSlip={async ({ sku, qty, partyName, driverName }) => {
          const targetItem = inventory.find((it) => it.sku === sku);
          const slipNum = `SLP-1404-${301 + warehouseSlips.length}`;
          let nextInventory = inventory;
          let nextFifoLayers = fifoLayers;
          let nextMovements = movements;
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
          }
          const nextSlips = [
            {
              id: `slp-mq-${Date.now()}`,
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
            },
            ...warehouseSlips,
          ];
          const quickSlipPeerIntents = [
            createPeerPublicationIntent(STORAGE_KEYS.warehouseSlips, nextSlips),
            ...(targetItem ? [
              createPeerPublicationIntent(STORAGE_KEYS.inventory, nextInventory),
              createPeerPublicationIntent(STORAGE_KEYS.fifoLayers, nextFifoLayers),
              createPeerPublicationIntent(STORAGE_KEYS.movements, nextMovements),
            ] : []),
          ];
          try {
            await commitDurableStorageBatch({
              [STORAGE_KEYS.warehouseSlips]: nextSlips,
              ...(targetItem ? {
                [STORAGE_KEYS.inventory]: nextInventory,
                [STORAGE_KEYS.fifoLayers]: nextFifoLayers,
                [STORAGE_KEYS.movements]: nextMovements,
              } : {}),
            }, [], quickSlipPeerIntents);
          } catch (error) {
            showToast(`ثبت حواله سریع ناموفق بود؛ موجودی قبلی حفظ شد. ${error instanceof Error ? error.message : ''}`);
            return;
          }
          if (targetItem) {
            setInventory(nextInventory);
            setFifoLayers(nextFifoLayers);
            setMovements(nextMovements);
          }
          setWarehouseSlips(nextSlips);
          broadcastDeltaSilently(STORAGE_KEYS.warehouseSlips, nextSlips, true);
          if (targetItem) {
            broadcastDeltaSilently(STORAGE_KEYS.inventory, nextInventory, true);
            broadcastDeltaSilently(STORAGE_KEYS.fifoLayers, nextFifoLayers, true);
            broadcastDeltaSilently(STORAGE_KEYS.movements, nextMovements, true);
          }
          playAudioCue('success', audioEnabled);
          showToast(`حواله خروج ${slipNum} ثبت و موجودی FIFO کسر شد.`);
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
        onAddOperator={(op) => {
          setOperators((prev) => [op, ...prev]);
          appendAudit('تعریف کاربر RBAC جدید', 'تنظیمات', `${op.fullName} (${op.role})`);
          playAudioCue('success', audioEnabled);
        }}
        onSwitchOperator={handleSwitchOperator}
        onToggleOperatorActive={(id) =>
          setOperators((prev) => prev.map((o) => (o.id === id ? { ...o, active: !o.active } : o)))
        }
        onUpdateOperatorPin={(id, pinHash) => {
          setOperators((prev) => prev.map((o) => (o.id === id ? { ...o, pinHash } : o)));
          appendAudit('به‌روزرسانی رمز PIN اپراتور', 'تنظیمات', pinHash ? 'تعیین / تغییر رمز PIN اختصاصی' : 'حذف رمز PIN اختصاصی');
          playAudioCue('success', audioEnabled);
        }}
        userPrefs={userPrefs}
        onUpdateUserPrefs={setUserPrefs}
        company={company}
        onUpdateCompany={handleCommitCompanySettings}
        invoiceSettings={invoiceSettings}
        onUpdateInvoiceSettings={handleCommitInvoiceSettings}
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
            const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.invoices, nextInvoices);
            await commitDurableStorageBatch({ [STORAGE_KEYS.invoices]: nextInvoices }, [], peerIntent);
          }
          catch (error) { showToast(`ثبت ارسال فاکتور ناموفق بود: ${error instanceof Error ? error.message : "خطای ذخیره‌سازی"}`); return; }
          setInvoices(nextInvoices);
          appendAudit('ارسال فاکتور به مشتری', 'فاکتورها', `فاکتور از طریق ${channelLabel} ارسال شد.`);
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
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.lockedFiscalYears, nextLockedYears);
          try { await commitDurableStorageBatch({ [STORAGE_KEYS.lockedFiscalYears]: nextLockedYears }, [], peerIntent); }
          catch (error) { showToast(`قفل دوره مالی ذخیره نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); return; }
          setLockedFiscalYears(nextLockedYears);
          appendAudit('قفل دوره مالی', 'عملیات پایان دوره', `سال مالی ${company.fiscalYear}`);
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
        onCreateJournal={async (entry) => {
          const nextJournals = [entry, ...journals];
          const peerIntent = createPeerPublicationIntent(STORAGE_KEYS.journals, nextJournals);
          try { await commitDurableStorageBatch({ [STORAGE_KEYS.journals]: nextJournals }, [], peerIntent); }
          catch (error) { showToast(`ثبت سند بستن شیفت صندوق انجام نشد: ${error instanceof Error ? error.message : 'خطای ذخیره‌سازی'}`); throw error; }
          setJournals(nextJournals);
          recordOfflineMutationAndBroadcast('journals', 'ثبت سند تعدیل بستن شیفت صندوق', entry.description, STORAGE_KEYS.journals, nextJournals, true);
        }}
        onAudit={(action, details) => appendAudit(action, 'خزانه و صندوق', details)}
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

      {sharedSyncError && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed top-[calc(1rem+env(safe-area-inset-top,0px))] inset-x-3 sm:inset-x-auto sm:end-5 z-[96] sm:max-w-lg rounded-xl border border-amber-500/40 bg-amber-950 text-amber-50 p-4 shadow-2xl no-print"
        >
          <div className="flex items-start gap-3">
            <span className="text-lg" aria-hidden="true">⚠️</span>
            <div className="min-w-0 flex-1">
              <strong className="block text-sm mb-1">همگام‌سازی متوقف شده است</strong>
              <p className="text-xs leading-6">{sharedSyncError}</p>
              <p className="text-[11px] leading-5 mt-2 text-amber-200/80">اطلاعات محلی حذف نشده است. برای جلوگیری از ارسال دوبارهٔ ناامن، بستهٔ معلق حفظ شده است.</p>
            </div>
            <button type="button" aria-label="بستن پیام خطای همگام‌سازی" onClick={() => setSharedSyncError(null)} className="shrink-0 rounded-lg px-2 py-1 text-amber-100 hover:bg-white/10">×</button>
          </div>
        </div>
      )}
      <DurablePeerConflictPanel
        conflicts={durablePeerConflicts}
        onResolve={handleResolveDurablePeerConflict}
      />
      <SyncConflictPanel
        conflicts={sharedSyncConflicts}
        onResolve={async (conflictId, choice) => {
          await resolveSharedSyncConflict(conflictId, choice);
          const conflicts = await listLocalSyncConflicts();
          setSharedSyncConflicts(conflicts.filter((item) => item.status === 'open'));
          if (choice === 'remote') window.location.reload();
        }}
      />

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


// Expose the storage entry point only in the dedicated Playwright build.
// This keeps the production PWA surface free of test-only mutation hooks.
if (import.meta.env.VITE_E2E_STORAGE_TESTS === 'true' && typeof window !== 'undefined') {
  (window as Window & { __hesabTestSaveStored?: typeof saveStored }).__hesabTestSaveStored = saveStored;
}

/** Login gate for shared sessions; offline-first users can still enter locally. */
async function commitPeerConflictPayload(recordKey: string, payload: unknown) {
  // Conflict packets identify canonical local-database records (for example
  // "journals"), while the storage commit API accepts legacy storage keys.
  // Translate explicitly at this boundary so restart replay and interactive
  // resolution both commit to the same canonical IndexedDB record.
  const storageKey = Object.entries(SHARED_STORAGE_KEY_MAP)
    .find(([, canonicalRecordKey]) => canonicalRecordKey === recordKey)?.[0];
  if (!storageKey) {
    throw new Error(`کلید رکورد P2P «${recordKey}» به کلید ذخیره‌سازی محلی نگاشت نشده است.`);
  }
  const committed = await commitDurableStorageBatch({ [storageKey]: payload });
  // Keep the older IndexedDB recovery vault aligned with the canonical
  // local-first record. Startup compares both compatibility mirrors; leaving
  // this copy stale would make the next reload classify the selected payload
  // as a storage conflict and block subsequent durable writes.
  await mirrorToIndexedDb(storageKey, payload);
  return committed;
}

export default function App() {
  const [unlocked, setUnlocked] = useState(() => {
    const device = getSavedSharedDevice();
    return Boolean(getSavedSharedSession() || (device && isDeviceActivatedLocally(device)));
  });

  if (!unlocked) {
    return (
      <LoginScreen
        isOnline={typeof navigator !== 'undefined' ? navigator.onLine : true}
        onLoginSuccess={() => setUnlocked(true)}
        onContinueOffline={() => setUnlocked(true)}
      />
    );
  }

  const session = getSavedSharedSession();
  return (
    <>
      <div className="fixed top-2 inset-x-2 z-[120] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/90 px-3 py-2 text-[11px] text-slate-700 shadow-lg backdrop-blur dark:border-white/10 dark:bg-slate-950/90 dark:text-slate-200">
        <span>{session ? 'نشست فضای کاری مشترک ثبت شده؛ همگام‌سازی پس از بازیابی اطلاعات محلی انجام می‌شود.' : 'حالت محلی فعال است؛ داده‌ها روی همین دستگاه نگهداری می‌شوند.'}</span>
        <button type="button" onClick={() => setUnlocked(false)} className="shrink-0 rounded-lg border border-current/20 px-2 py-1 font-semibold">ورود / اتصال</button>
      </div>
      <Suspense fallback={<div dir="rtl" className="min-h-screen grid place-items-center text-sm text-slate-600 dark:text-slate-300">در حال بارگذاری فضای کاری…</div>}>
        <HesabApp />
      </Suspense>
    </>
  );
}
