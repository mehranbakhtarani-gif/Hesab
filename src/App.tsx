import { useCallback, useEffect, useRef, useState } from 'react';
import { AiAssistantModal } from './components/AiAssistantModal';
import { CashShiftCloseModal } from './components/CashShiftCloseModal';
import { PeriodCloseModal } from './components/PeriodCloseModal';
import { AssetsWorkspace } from './components/AssetsWorkspace';
import { BackgroundScene } from './components/BackgroundScene';
import { SyncConflictPanel } from './components/SyncConflictPanel';
import { SharedSyncConnect } from './components/SharedSyncConnect';
import { LoginScreen } from './components/LoginScreen';
import { ExtraModulesWorkspace } from './components/ExtraModulesWorkspace';
import {
  AccountDrawer,
  AuditLogModal,
  BankReconcileModal,
  CalculatorModal,
  NewJournalModal,
  QuickSearchModal,
  SessionLockModal,
} from './components/GlobalModals';
import { HeaderBar } from './components/HeaderBar';
import { InventoryWorkspace } from './components/InventoryWorkspace';
import { InvoicesWorkspace } from './components/InvoicesWorkspace';
import { LedgerWorkspace } from './components/LedgerWorkspace';
import { OperationsWorkspaces } from './components/OperationsWorkspaces';
import { OverviewWorkspace } from './components/OverviewWorkspace';
import { FloatingBottomActions } from './components/FloatingBottomActions';
import {
  AccountingActionPaletteModal,
  OfflineQueueMonitorDrawer,
  OfflineSmartGuideDrawer,
  SyncConflictResolutionModal,
} from './components/ParityOverlays';
import { PartiesWorkspace } from './components/PartiesWorkspace';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { ReportsWorkspace } from './components/ReportsWorkspace';
import { SendToCustomerModal } from './components/SendToCustomerModal';
import { SettingsModal, SettingsTabKey } from './components/SettingsModal';
import {
  MobileQuickEntryModal,
  OnboardingTourModal,
  ShortcutHelpModal,
  SystemHealthModal,
  TimeMachineModal,
} from './components/UtilityModals';
import { INITIAL_OFFLINE_QUEUE, resolveOfflineConflict } from './data/parityEngines';
import { hasRbacPermission, RbacPermissionKey } from './data/authorization';
import { getRoleNavigationItems } from './data/enterpriseEngines';
import { buildFundTransferLines } from './data/journalPosting';
import { hashSessionPin, isHashedSessionPin } from './data/sessionPin';
import { getSavedSharedDevice, getSavedSharedSession, isDeviceActivatedLocally, SharedDeviceId } from './data/sharedSync';
import { resolveSharedSyncConflict, runSharedSyncCycle } from './data/sharedSyncEngine';
import { listLocalSyncConflicts, type LocalSyncConflict } from './data/localDatabase';
import { parseBackupRootSafely } from './data/backupValidation';
import { buildInvoiceFifoPostingPlan, consumeFifoStock, planFifoWarehouseTransfer, receiveFifoStock } from './data/fifoInventory';
import { buildInventoryAvailability, validateSaleInvoiceAvailability } from './data/inventoryAvailability';
import { approvePurchaseOrder, buildPurchaseOrder, cancelPurchaseOrder, markPurchaseOrderOrdered, type PurchaseOrderRecord } from './data/purchaseOrders';
import { buildPurchaseOrderFifoReceiptPlan } from './data/purchaseOrderReceiving';
import { getPurchaseInvoiceReceiptValue, validatePurchaseInvoiceMatch } from './data/purchaseInvoiceReconciliation';
import { isEditableTarget } from './hooks/useAccountingShortcuts';
import {
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_CURRENCY_RATES,
  DEFAULT_INVOICE_FILTER_PRESETS,
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_USER_PREFERENCES,
  generateNextInvoiceNumber,
  getJournalMutationPermissions,
  getInvoiceMutationPermissions,
  formatMoney,
  getTodayShamsi,
  normalizeDigitsToAscii,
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
  playAudioCue,
  UI_ACCENT_PRESETS,
} from './data/enterpriseEngines';
import {
  createFullBackupSnapshot,
  FullBackupSnapshot,
  loadStored,
  migrateLegacyStorageToIndexedDB,
  resetAllDemoData,
  saveStored,
  saveStoredBatch,
  STORAGE_KEYS,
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

interface UndoPayload {
  label: string;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  inventory?: InventoryItem[];
  movements?: WarehouseMovement[];
}

function changesLockedPeriodRows<T extends { id: string; date: string }>(before: T[], after: T[], lockedYears: string[]): boolean {
  const locked = new Set(lockedYears);
  const scope = (rows: T[]) => rows
    .filter((row) => locked.has(normalizeDigitsToAscii(row.date || '').replace(/-/g, '/').slice(0, 4)))
    .sort((left, right) => left.id.localeCompare(right.id));
  return JSON.stringify(scope(before)) !== JSON.stringify(scope(after));
}

export default function App() {
  useEffect(() => {
    void migrateLegacyStorageToIndexedDB().catch(() => {
      // The legacy localStorage copy remains authoritative if IndexedDB is unavailable.
    });
  }, []);

  const [hasSharedSession, setHasSharedSession] = useState(() => Boolean(getSavedSharedSession()));
  // Prevent initial React defaults from being persisted over the shared snapshot.
  const [sharedDataReady, setSharedDataReady] = useState(() => !getSavedSharedSession());
  const initializedPersistenceKeys = useRef(new Set<string>());
  const [activeDevice, setActiveDevice] = useState<SharedDeviceId | null>(() => {
    const savedDevice = getSavedSharedDevice();
    return savedDevice && isDeviceActivatedLocally(savedDevice) ? savedDevice : null;
  });
  const [activeTab, setActiveTabRaw] = useState<NavTab>('overview');
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const storedMode = loadStored<ThemeMode | null>(STORAGE_KEYS.themeMode, null);
    if (storedMode === 'light' || storedMode === 'dark' || storedMode === 'aura') {
      return storedMode;
    }
    const legacyDark = loadStored<boolean | null>(STORAGE_KEYS.theme, null);
    return legacyDark === false ? 'light' : 'dark';
  });
  const [role] = useState<UserRole>('cfo');
  const [lockedFiscalYears, setLockedFiscalYears] = useState<string[]>(() =>
    loadStored<string[]>('hesab_locked_fiscal_years', [])
  );

  // Core ERP State persisted in localStorage
  const [journals, setJournalsRaw] = useState<JournalEntry[]>(() =>
    loadStored(STORAGE_KEYS.journals, INITIAL_JOURNAL_ENTRIES)
  );
  const [invoices, setInvoicesRaw] = useState<InvoiceRecord[]>(() =>
    loadStored(STORAGE_KEYS.invoices, INITIAL_INVOICES)
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>(() =>
    loadStored(STORAGE_KEYS.purchaseOrders, [])
  );
  const [cheques, setChequesRaw] = useState<ChequeItem[]>(() =>
    loadStored(STORAGE_KEYS.cheques, INITIAL_CHEQUES)
  );
  const [assets, setAssetsRaw] = useState<FixedAsset[]>(() =>
    loadStored(STORAGE_KEYS.assets, INITIAL_ASSETS)
  );
  const [inventory, setInventoryRaw] = useState<InventoryItem[]>(() =>
    loadStored(STORAGE_KEYS.inventory, INITIAL_INVENTORY)
  );
  const [movements, setMovementsRaw] = useState<WarehouseMovement[]>(() =>
    loadStored(STORAGE_KEYS.movements, INITIAL_MOVEMENTS)
  );
  const [bankTxs, setBankTxsRaw] = useState<BankTransaction[]>(() =>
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

  const [accounts, setAccounts] = useState<AccountNode[]>(() => loadStored(STORAGE_KEYS.accounts, INITIAL_ACCOUNTS));
  const [employees, setEmployees] = useState<EmployeeRecord[]>(() => loadStored(STORAGE_KEYS.employees, INITIAL_EMPLOYEES));
  const [costCenters, setCostCenters] = useState<CostCenterRecord[]>(() => loadStored(STORAGE_KEYS.costCenters, INITIAL_COST_CENTERS));
  const [importDossiers, setImportDossiers] = useState<ImportDossier[]>(() => loadStored(STORAGE_KEYS.importDossiers, INITIAL_IMPORT_DOSSIERS));
  const [subcontractJobs] = useState<SubcontractJob[]>(INITIAL_SUBCONTRACT_JOBS);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    loadStored(STORAGE_KEYS.auditLogs, INITIAL_AUDIT_LOGS)
  );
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
  const [invoiceSettings, setInvoiceSettings] = useState<InvoicePrintSettings>(() =>
    loadStored(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS)
  );
  const [userPrefs, setUserPrefs] = useState<UserPreferences>(() => ({
    ...loadStored(STORAGE_KEYS.userPrefs, DEFAULT_USER_PREFERENCES),
    permissions: { ...RBAC_ROLE_PRESETS.cfo },
  }));

  // Modals & Drawers State
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabKey>('profile');
  const [auditLogOpen, setAuditLogOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [cashShiftCloseOpen, setCashShiftCloseOpen] = useState(false);
  const [periodCloseOpen, setPeriodCloseOpen] = useState(false);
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

  useEffect(() => {
    // A previously authenticated device must still open locally when the network is down.
    // Re-enter the reconciliation gate only when connectivity returns.
    setSharedDataReady(!hasSharedSession || !isOnline);
  }, [hasSharedSession, isOnline]);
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
  const [sharedSyncConflicts, setSharedSyncConflicts] = useState<LocalSyncConflict[]>([]);
  const [lastUndo, setLastUndo] = useState<UndoPayload | null>(null);
  const undoTimerRef = useRef<number | null>(null);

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

  const handleResolveSharedConflict = useCallback(async (
    conflictId: string,
    choice: 'local' | 'remote',
  ) => {
    await resolveSharedSyncConflict(conflictId, choice);
    setSharedSyncConflicts(await listLocalSyncConflicts());
    if (choice === 'remote') {
      window.location.reload();
    } else {
      showToast('نسخه این دستگاه انتخاب شد و برای همگام‌سازی در صف قرار گرفت.');
    }
  }, [showToast]);

  useEffect(() => {
    if (!activeDevice) return;
    let cancelled = false;
    void listLocalSyncConflicts().then((items) => {
      if (!cancelled) setSharedSyncConflicts(items);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [activeDevice]);


  // A valid online session triggers snapshot-first synchronization. Offline-only
  // sessions keep using local storage and do not attempt remote access.
  useEffect(() => {
    if (!activeDevice || !isOnline || !hasSharedSession) return;
    let cancelled = false;
    let syncing = false;
    const sync = async () => {
      if (syncing || cancelled) return;
      syncing = true;
      try {
        const result = await runSharedSyncCycle();
        if (cancelled) return;
        if (result.status === 'no_session') {
          setHasSharedSession(false);
          setSharedDataReady(true);
          return;
        }
        setSharedSyncConflicts(await listLocalSyncConflicts());
        if (result.appliedRemote > 0) {
          // App state is initialized from localStorage; reload once so newly
          // reconciled remote records are reflected without partial state writes.
          window.location.reload();
          return;
        }
        if (result.conflicts > 0) {
          showToast(`${result.conflicts} تعارض همگام‌سازی شناسایی شد؛ هیچ نسخه‌ای حذف نشد.`);
        }
        setSharedDataReady(true);
      } catch {
        // A network outage must never block local-first use; local writes remain enabled.
        if (!cancelled) setSharedDataReady(true);
      } finally {
        syncing = false;
      }
    };
    void sync();
    const interval = window.setInterval(() => { void sync(); }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [activeDevice, isOnline, hasSharedSession, showToast]);


  useEffect(() => persistAppState('hesab_locked_fiscal_years', lockedFiscalYears), [lockedFiscalYears, activeDevice, hasSharedSession, sharedDataReady]);

  const setJournals: typeof setJournalsRaw = (action) => {
    const next = typeof action === 'function' ? action(journals) : action;
    const requiredPermissions = getJournalMutationPermissions(journals, next);
    if (requiredPermissions.some((permission) => !requirePermission(permission, 'تغییر اسناد حسابداری'))) return;
    if (changesLockedPeriodRows(journals, next, lockedFiscalYears)) {
      showToast('این سند متعلق به دوره مالی قفل‌شده است؛ تغییر آن مجاز نیست.');
      return;
    }
    setJournalsRaw(next);
  };
  const setInvoices: typeof setInvoicesRaw = (action) => {
    const next = typeof action === 'function' ? action(invoices) : action;
    const requiredPermissions = getInvoiceMutationPermissions(invoices, next);
    if (requiredPermissions.some((permission) => !requirePermission(permission, 'تغییر فاکتورها'))) return;
    if (changesLockedPeriodRows(invoices, next, lockedFiscalYears)) {
      showToast('این فاکتور متعلق به دوره مالی قفل‌شده است؛ تغییر آن مجاز نیست.');
      return;
    }
    setInvoicesRaw(next);
  };
  const isCurrentFiscalYearLocked = () => lockedFiscalYears.includes(normalizeDigitsToAscii(company.fiscalYear));
  const setCheques: typeof setChequesRaw = (action) => {
    if (!requirePermission('canManageTreasury', 'تغییر یا ثبت چک')) return;
    if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ تغییر وضعیت چک‌ها مجاز نیست.'); return; }
    setChequesRaw(typeof action === 'function' ? action(cheques) : action);
  };
  const setAssets: typeof setAssetsRaw = (action) => {
    if (!requirePermission('canManageSettings', 'تغییر دارایی‌های ثابت')) return;
    if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ تغییر دارایی‌های ثابت مجاز نیست.'); return; }
    setAssetsRaw(typeof action === 'function' ? action(assets) : action);
  };
  const setInventory: typeof setInventoryRaw = (action) => {
    if (!requirePermission('canEditInventory', 'ثبت گردش یا اصلاح موجودی انبار')) return;
    if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ ثبت گردش یا اصلاح موجودی انبار مجاز نیست.'); return; }
    setInventoryRaw(typeof action === 'function' ? action(inventory) : action);
  };
  const setMovements: typeof setMovementsRaw = (action) => {
    if (!requirePermission('canEditInventory', 'ثبت گردش انبار')) return;
    if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ ثبت گردش انبار مجاز نیست.'); return; }
    setMovementsRaw(typeof action === 'function' ? action(movements) : action);
  };
  const setBankTxs: typeof setBankTxsRaw = (action) => {
    if (!requirePermission('canManageTreasury', 'ثبت یا تطبیق تراکنش بانکی')) return;
    if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ تغییر تطبیق بانکی مجاز نیست.'); return; }
    setBankTxsRaw(typeof action === 'function' ? action(bankTxs) : action);
  };
  const isFiscalYearLocked = (date: string) => {
    const year = normalizeDigitsToAscii(date || '').replace(/-/g, '/').slice(0, 4);
    return lockedFiscalYears.includes(year);
  };
  const lockCurrentFiscalYear = () => {
    if (!requirePermission('canManageSettings', 'قفل دوره مالی')) return;
    const year = normalizeDigitsToAscii(company.fiscalYear);
    if (lockedFiscalYears.includes(year)) return;
    setLockedFiscalYears((prev) => [...prev, year]);
    appendAudit('قفل دوره مالی', 'حسابرسی و کنترل', `سال مالی ${year} قفل شد.`);
    showToast(`دوره مالی ${toPersianDigits(year)} قفل شد. تغییر اسناد و فاکتورهای این سال مسدود است.`);
  };

  const handlePerformUndo = useCallback(() => {
    if (!lastUndo) return;
    setJournals(lastUndo.journals);
    setInvoices(lastUndo.invoices);
    setCheques(lastUndo.cheques);
    if (lastUndo.inventory) setInventory(lastUndo.inventory);
    if (lastUndo.movements) setMovements(lastUndo.movements);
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

  // Re-check permissions in mutation handlers; hiding a UI control is not sufficient.
  function requirePermission(permission: RbacPermissionKey, action: string): boolean {
    if (hasRbacPermission(userPrefs.permissions, permission)) return true;
    appendAudit('تلاش ناموفق به دلیل نبود مجوز', 'کنترل دسترسی', action);
    showToast('مجوز کافی برای انجام این عملیات را ندارید.');
    playAudioCue('warning', audioEnabled);
    return false;
  }

  const setActiveTab = (tab: NavTab): void => {
    const allowed = tab === 'settings'
      ? userPrefs.permissions.canManageSettings
      : (() => {
          const navigation = getRoleNavigationItems(role);
          return navigation.primary.some((item) => item.id === tab) ||
            navigation.secondary.some((item) => item.id === tab);
        })();
    if (!allowed) {
      appendAudit('تلاش ناموفق برای دسترسی به ماژول', 'کنترل دسترسی', String(tab));
      showToast('دسترسی به این بخش برای نقش فعال مجاز نیست.');
      return;
    }
    setActiveTabRaw(tab);
  };

  function requestSessionLock(promptForPinSetup = true): void {
    if (!userPrefs.sessionPin.trim()) {
      if (promptForPinSetup) {
        showToast('برای قفل‌کردن امن نشست، ابتدا PIN را در تنظیمات کاربر تعریف کنید.');
        setSettingsInitialTab('profile');
        setSettingsModalOpen(true);
      }
      return;
    }
    setSessionLocked(true);
  }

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

  // Persist domain states cleanly
  useEffect(() => saveStored(STORAGE_KEYS.role, role), [role]);
  const persistAppState = (key: string, value: unknown) => {
    if (!activeDevice || (hasSharedSession && !sharedDataReady)) return;
    // React runs persistence effects once on mount; those initial values are
    // defaults or already-loaded data, not a new business mutation.
    if (!initializedPersistenceKeys.current.has(key)) {
      initializedPersistenceKeys.current.add(key);
      return;
    }
    saveStored(key, value);
  };

  useEffect(() => persistAppState(STORAGE_KEYS.journals, journals), [journals, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.invoices, invoices), [invoices, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.purchaseOrders, purchaseOrders), [purchaseOrders, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.cheques, cheques), [cheques, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.assets, assets), [assets, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.inventory, inventory), [inventory, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.movements, movements), [movements, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.bankTxs, bankTxs), [bankTxs, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.currencies, currencies), [currencies, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.parties, parties), [parties, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.costCenters, costCenters), [costCenters, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.accounts, accounts), [accounts, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.employees, employees), [employees, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.importDossiers, importDossiers), [importDossiers, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.operators, operators), [operators, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.snapshots, snapshots), [snapshots, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.aiModels, aiModels), [aiModels, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.voucherTemplates, voucherTemplates), [voucherTemplates, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.pettyCash, pettyCash), [pettyCash, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.recurringVouchers, recurringVouchers), [recurringVouchers, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.bankLoans, bankLoans), [bankLoans, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.dyeLots, dyeLots), [dyeLots, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.warehouseSlips, warehouseSlips), [warehouseSlips, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.bomFormulas, bomFormulas), [bomFormulas, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.installments, installments), [installments, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.pinnedInvoices, pinnedInvoices), [pinnedInvoices, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.offlineQueue, offlineQueue), [offlineQueue, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.auditLogs, auditLogs), [auditLogs, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.notifications, notifications), [notifications, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.filterPresets, savedFilterPresets), [savedFilterPresets, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.company, company), [company, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.invoiceSettings, invoiceSettings), [invoiceSettings, activeDevice, hasSharedSession, sharedDataReady]);
  useEffect(() => persistAppState(STORAGE_KEYS.userPrefs, userPrefs), [userPrefs, activeDevice, hasSharedSession, sharedDataReady]);

  // P2P Mesh BroadcastChannel multi-tab sync + auto backup on close
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('billion_hesab_mesh');
    ch.onmessage = (ev) => {
      if (ev.data?.type === 'PING') {
        showToast(`پالس همگام‌سازی P2P از «${ev.data.from || 'تب دیگر'}» دریافت شد.`);
      }
    };
    return () => ch.close();
  }, [showToast]);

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
          if (!requirePermission('canIssueInvoice', 'صدور فاکتور فروش از میانبر')) break;
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('sale');
          setInvoiceComposerSignal((v) => v + 1);
          break;
        case 'new_purchase':
          if (!requirePermission('canIssueInvoice', 'ثبت فاکتور خرید از میانبر')) break;
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('purchase');
          setInvoiceComposerSignal((v) => v + 1);
          break;
        case 'new_journal':
          if (!requirePermission('canCreateVoucher', 'ایجاد سند از میانبر')) break;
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
          requestSessionLock();
          break;
      }
    },
    []
  );

  // Resolve manifest shortcuts into existing application actions, then remove the one-shot query.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shortcut = params.get('shortcut');
    if (!shortcut) return;
    handleRunShortcutAction(shortcut);
    params.delete('shortcut');
    const query = params.toString();
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );
  }, [handleRunShortcutAction]);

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
        requestSessionLock();
        return;
      }
      if (e.altKey && lower === 'b' && !newJournalModalOpen) {
        e.preventDefault();
        setCompactHeaderNav((v) => !v);
        return;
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
    let timer = window.setTimeout(() => requestSessionLock(false), userPrefs.idleLockMinutes * 60_000);
    const bump = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => requestSessionLock(false), userPrefs.idleLockMinutes * 60_000);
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
      if (!requirePermission('canManageSettings', 'بازکردن تنظیمات سیستم')) return;
      setSettingsInitialTab('profile');
      setSettingsModalOpen(true);
      return;
    }
    setActiveTab(tab);
  };

  const handleCycleThemeMode = () => {
    setThemeMode((prev) => (prev === 'light' ? 'dark' : prev === 'dark' ? 'aura' : 'light'));
    playAudioCue('click', audioEnabled);
  };

  const handleChangeRole = (_nextRole: UserRole) => {
    showToast('هر سه دستگاه با دسترسی کامل مدیر فعالیت می‌کنند؛ تغییر نقش غیرفعال است.');
  };

  const handleSwitchOperator = (_op: RbacOperatorRecord) => {
    showToast('این نسخه فقط سه دستگاه ثابت با دسترسی مدیر دارد؛ تغییر اپراتور غیرفعال است.');
  };

  const handleImportBackup = (jsonText: string) => {
    try {
      const raw = parseBackupRootSafely(jsonText);
      if (raw.version !== undefined && raw.version !== 1 && raw.version !== 2 && raw.version !== 3 && raw.version !== 4) {
        throw new Error('نسخه فایل پشتیبان پشتیبانی نمی‌شود.');
      }
      const collectionKeys = [
        'journals', 'invoices', 'cheques', 'assets', 'inventory', 'movements',
        'bankTxs', 'currencies', 'parties', 'costCenters', 'accounts', 'employees', 'importDossiers', 'filterPresets',
        'auditLogs', 'notifications', 'operators', 'aiModels', 'voucherTemplates',
        'pettyCash', 'recurringVouchers', 'bankLoans', 'dyeLots', 'warehouseSlips',
        'bomFormulas', 'installments', 'offlineQueue',
      ];
      const stringArrayKeys = ['pinnedInvoices', 'lockedFiscalYears'];
      for (const key of collectionKeys) {
        if (raw[key] !== undefined && (!Array.isArray(raw[key]) || (raw[key] as unknown[]).some((row) => !row || typeof row !== 'object' || Array.isArray(row)))) {
          throw new Error(`ساختار مجموعه «${key}» در فایل پشتیبان نامعتبر است؛ هیچ داده‌ای بازیابی نشد.`);
        }
      }
      for (const key of ['company', 'invoiceSettings', 'userPrefs']) {
        if (raw[key] !== undefined && (!raw[key] || typeof raw[key] !== 'object' || Array.isArray(raw[key]))) {
          throw new Error(`ساختار تنظیمات «${key}» در فایل پشتیبان نامعتبر است؛ هیچ داده‌ای بازیابی نشد.`);
        }
      }
      for (const key of stringArrayKeys) {
        if (raw[key] !== undefined && (!Array.isArray(raw[key]) || (raw[key] as unknown[]).some((item) => typeof item !== 'string'))) {
          throw new Error(`ساختار فهرست «${key}» در فایل پشتیبان نامعتبر است؛ هیچ داده‌ای بازیابی نشد.`);
        }
      }
      if (raw.themeMode !== undefined && !['light', 'dark', 'aura'].includes(String(raw.themeMode))) {
        throw new Error('حالت نمایش ذخیره‌شده در فایل پشتیبان نامعتبر است.');
      }
      if (raw.role !== undefined && !['chief_accountant', 'cfo', 'warehouse', 'auditor'].includes(String(raw.role))) {
        throw new Error('نقش کاربری در فایل پشتیبان نامعتبر است.');
      }
      if (raw.userPrefs && (raw.userPrefs as Record<string, unknown>).permissions !== undefined) {
        const permissions = (raw.userPrefs as Record<string, unknown>).permissions;
        if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions) ||
            Object.values(permissions as Record<string, unknown>).some((value) => typeof value !== 'boolean')) {
          throw new Error('ساختار مجوزهای کاربر در فایل پشتیبان نامعتبر است.');
        }
      }
      const snap = raw as Partial<FullBackupSnapshot> & { parties?: PartyRecord[] };
      if (!collectionKeys.some((key) => Array.isArray(raw[key]))) {
        throw new Error('فایل پشتیبان هیچ مجموعه داده قابل بازیابی ندارد.');
      }

      // Persist a verified pre-restore recovery point before changing any live collection.
      const beforeRestore = createFullBackupSnapshot();
      const recoveryRecord: LocalSnapshotRecord = {
        id: `pre-restore-${Date.now()}`,
        createdAt: new Date().toISOString(),
        label: 'پشتیبان خودکار پیش از بازیابی',
        journalCount: beforeRestore.journals.length,
        invoiceCount: beforeRestore.invoices.length,
        payloadJson: JSON.stringify(beforeRestore),
      };
      const nextSnapshots = [recoveryRecord, ...snapshots.filter((item) => item.id !== recoveryRecord.id)].slice(0, 10);
      saveStored(STORAGE_KEYS.snapshots, nextSnapshots);
      const persistedSnapshots = loadStored<LocalSnapshotRecord[]>(STORAGE_KEYS.snapshots, []);
      if (!persistedSnapshots.some((item) => item.id === recoveryRecord.id)) {
        throw new Error('ذخیره نقطه بازیابی پیش از عملیات ناموفق بود؛ هیچ داده‌ای بازیابی نشد.');
      }
      setSnapshots(nextSnapshots);

      if (snap.journals) setJournals(snap.journals);
      if (snap.invoices) setInvoices(snap.invoices);
      if (snap.purchaseOrders) setPurchaseOrders(snap.purchaseOrders);
      if (snap.cheques) setCheques(snap.cheques);
      if (snap.assets) setAssets(snap.assets);
      if (snap.inventory) setInventory(snap.inventory);
      if (snap.movements) setMovements(snap.movements);
      if (snap.bankTxs) setBankTxs(snap.bankTxs);
      if (snap.currencies) setCurrencies(snap.currencies);
      if (snap.parties) setParties(snap.parties);
      if (snap.costCenters) setCostCenters(snap.costCenters);
      if (snap.accounts) setAccounts(snap.accounts);
      if (snap.employees) setEmployees(snap.employees);
      if (snap.importDossiers) setImportDossiers(snap.importDossiers);
      if (snap.operators) setOperators(snap.operators);
      if (snap.aiModels) setAiModels(snap.aiModels);
      if (snap.voucherTemplates) setVoucherTemplates(snap.voucherTemplates);
      if (snap.pettyCash) setPettyCash(snap.pettyCash);
      if (snap.recurringVouchers) setRecurringVouchers(snap.recurringVouchers);
      if (snap.bankLoans) setBankLoans(snap.bankLoans);
      if (snap.dyeLots) setDyeLots(snap.dyeLots);
      if (snap.warehouseSlips) setWarehouseSlips(snap.warehouseSlips);
      if (snap.bomFormulas) setBomFormulas(snap.bomFormulas);
      if (snap.installments) setInstallments(snap.installments);
      if (snap.pinnedInvoices) setPinnedInvoices(snap.pinnedInvoices);
      if (snap.offlineQueue) setOfflineQueue(snap.offlineQueue);
      if (snap.lockedFiscalYears) setLockedFiscalYears(snap.lockedFiscalYears);
      // Preserve the destination session role; backup data must not elevate privileges.
      if (snap.themeMode) setThemeMode(snap.themeMode);
      if (snap.company) setCompany({ ...company, ...snap.company });
      if (snap.invoiceSettings) setInvoiceSettings({ ...invoiceSettings, ...snap.invoiceSettings });
      // Keep the destination device's PIN; authentication credentials are not portable in backups.
      // Restore profile preferences only. Keep destination PIN and authorization grants local.
      if (snap.userPrefs) setUserPrefs({ ...userPrefs, ...snap.userPrefs, sessionPin: userPrefs.sessionPin, permissions: userPrefs.permissions });
      if (snap.filterPresets) setSavedFilterPresets(snap.filterPresets);
      appendAudit('بازیابی پشتیبان JSON', 'تنظیمات', 'داده‌های کامل از فایل پشتیبان بارگذاری شد.');
      playAudioCue('success', audioEnabled);
      showToast('فایل پشتیبان با موفقیت بازیابی شد.');
    } catch (error) {
      playAudioCue('warning', audioEnabled);
      showToast(error instanceof Error ? error.message : 'بازیابی فایل پشتیبان انجام نشد.');
    }
  };

  const handleCreateSnapshot = (label: string) => {
    const snapObj = createFullBackupSnapshot();
    const record: LocalSnapshotRecord = {
      id: `snap-${Date.now()}`,
      createdAt: getTodayShamsi(),
      label,
      journalCount: journals.length,
      invoiceCount: invoices.length,
      payloadJson: JSON.stringify(snapObj),
    };
    setSnapshots((prev) => [record, ...prev].slice(0, 10));
    appendAudit('ثبت اسنپ‌شات محلی', 'تنظیمات', label);
    playAudioCue('success', audioEnabled);
    showToast(`نقطه بازیابی «${label}» با موفقیت ذخیره شد.`);
  };

  const handleRestoreSnapshot = (snap: LocalSnapshotRecord) => {
    handleImportBackup(snap.payloadJson);
    appendAudit('بازیابی اسنپ‌شات محلی', 'تنظیمات', `بازگشت به نسخه ${snap.label}`);
  };

  const handleDeleteSnapshot = (id: string) => {
    setSnapshots((prev) => prev.filter((s) => s.id !== id));
    showToast('اسنپ‌شات حذف شد.');
  };

  const handleSelectiveReset = (scope: 'invoices' | 'journals' | 'settings') => {
    if (scope === 'invoices' && !requirePermission('canIssueInvoice', 'بازنشانی فاکتورها')) return;
    if (scope === 'journals' && !requirePermission('canDeleteRecords', 'بازنشانی اسناد حسابداری')) return;
    if (scope === 'settings' && !requirePermission('canManageSettings', 'بازنشانی تنظیمات')) return;
    if (scope === 'invoices') {
      setInvoices(INITIAL_INVOICES);
      setPinnedInvoices([]);
      showToast('بخش فاکتورها به داده‌های نمونه بازنشانی شد.');
    } else if (scope === 'journals') {
      setJournals(INITIAL_JOURNAL_ENTRIES);
      setVoucherTemplates(INITIAL_VOUCHER_TEMPLATES);
      showToast('بخش اسناد حسابداری بازنشانی شد.');
    } else {
      setCompany(DEFAULT_COMPANY_SETTINGS);
      setInvoiceSettings(DEFAULT_INVOICE_SETTINGS);
      setUserPrefs(DEFAULT_USER_PREFERENCES);
      showToast('تنظیمات شرکت، کاربر و فاکتور بازنشانی شد.');
    }
    playAudioCue('click', audioEnabled);
  };

  const handleResetDemo = () => {
    if (!requirePermission('canManageSettings', 'بازنشانی کامل اطلاعات')) return;
    if (!requirePermission('canDeleteRecords', 'حذف و بازنشانی داده‌های نمونه')) return;
    const beforeReset = createFullBackupSnapshot();
    const recoveryRecord: LocalSnapshotRecord = {
      id: `pre-reset-${Date.now()}`,
      createdAt: new Date().toISOString(),
      label: 'پشتیبان خودکار پیش از بازنشانی کامل',
      journalCount: beforeReset.journals.length,
      invoiceCount: beforeReset.invoices.length,
      payloadJson: JSON.stringify(beforeReset),
    };
    saveStored(STORAGE_KEYS.snapshots, [recoveryRecord, ...snapshots.filter((item) => item.id !== recoveryRecord.id)].slice(0, 10));
    const persistedRecovery = loadStored<LocalSnapshotRecord[]>(STORAGE_KEYS.snapshots, []);
    if (!persistedRecovery.some((item) => item.id === recoveryRecord.id)) {
      showToast('ذخیره نقطه بازیابی ناموفق بود؛ بازنشانی انجام نشد.');
      playAudioCue('warning', audioEnabled);
      return;
    }
    resetAllDemoData();
    setJournals(INITIAL_JOURNAL_ENTRIES);
    setInvoices(INITIAL_INVOICES);
    setPurchaseOrders([]);
    setCheques(INITIAL_CHEQUES);
    setAssets(INITIAL_ASSETS);
    setInventory(INITIAL_INVENTORY);
    setMovements(INITIAL_MOVEMENTS);
    setBankTxs(INITIAL_BANK_TXS);
    setCurrencies(DEFAULT_CURRENCY_RATES);
    setParties(INITIAL_PARTIES);
    setCostCenters(INITIAL_COST_CENTERS);
    setOperators(INITIAL_OPERATORS);
    setSnapshots((prev) => [recoveryRecord, ...prev.filter((item) => item.id !== recoveryRecord.id)].slice(0, 10));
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
    setImportDossiers(INITIAL_IMPORT_DOSSIERS);
    setCompany(DEFAULT_COMPANY_SETTINGS);
    setInvoiceSettings(DEFAULT_INVOICE_SETTINGS);
    setUserPrefs(DEFAULT_USER_PREFERENCES);
    setSavedFilterPresets(DEFAULT_INVOICE_FILTER_PRESETS);
    setAuditLogs(INITIAL_AUDIT_LOGS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setThemeMode('light');
    playAudioCue('success', audioEnabled);
    showToast('تمام داده‌های برنامه به حالت استاندارد بازنشانی شد.');
  };

  const handleFinalizeAllDrafts = (): number => {
    if (!requirePermission('canFinalizeVoucher', 'قطعی‌سازی دسته‌ای اسناد')) return 0;
    let finalizedCount = 0;
    const undoSnap: UndoPayload = { label: 'قطعی‌سازی دسته‌ای اسناد', journals, invoices, cheques };
    setJournals((prev) =>
      prev.map((j) => {
        if (j.status === 'پیش‌نویس' && j.debit === j.credit) {
          finalizedCount += 1;
          return { ...j, status: 'قطعی' };
        }
        return j;
      })
    );
    if (finalizedCount > 0) {
      appendAudit('قطعی‌سازی دسته‌ای اسناد', 'دستیار هوشمند', `${toPersianDigits(finalizedCount)} سند تراز قطعی شد.`);
      playAudioCue('success', audioEnabled);
      showToast(`${toPersianDigits(finalizedCount)} سند تراز قطعی شد.`, undoSnap);
    }
    return finalizedCount;
  };

  const handleRenumberJournals = () => {
    if (!requirePermission('canFinalizeVoucher', 'شماره‌گذاری مجدد اسناد')) return;
    setJournals((prev) => {
      const sorted = [...prev].sort((a, b) => a.date.localeCompare(b.date));
      return sorted.map((j, idx) => ({
        ...j,
        docNumber: `DOC-1404-${String(501 + idx).padStart(4, '0')}`,
      }));
    });
    appendAudit('مرتب‌سازی و شماره‌گذاری اسناد', 'حسابرسی و کنترل', 'عطف اسناد بر اساس تاریخ مجدداً شماره‌گذاری شد.');
    playAudioCue('success', audioEnabled);
    showToast('تمام اسناد حسابداری به ترتیب تاریخ مرتب و شماره‌گذاری شد.');
  };

  const postInvoiceStock = (invoice: InvoiceRecord) => {
    if (invoice.stockPosted) {
      return { ok: false as const, message: 'گردش انبار این فاکتور قبلاً ثبت شده است.' };
    }
    return buildInvoiceFifoPostingPlan(inventory, invoice, invoices);
  };

  const selectedModelId = userPrefs.selectedLocalModelId ?? aiModels[0]?.id ?? 'qwen-2.5-7b-fin';

  if (!activeDevice) {
    return (
      <LoginScreen
        isOnline={isOnline}
        onLoginSuccess={(deviceId) => { setSharedDataReady(false); setActiveDevice(deviceId); setHasSharedSession(true); }}
        onContinueOffline={(deviceId) => { setSharedDataReady(true); setActiveDevice(deviceId); setHasSharedSession(false); }}
      />
    );
  }

  if (hasSharedSession && !sharedDataReady) {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-950 text-cyan-100">
        <div className="rounded-2xl border border-cyan-300/20 bg-slate-900/80 px-6 py-5 text-center shadow-2xl">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-cyan-300/25 border-t-cyan-300" />
          <p className="text-sm font-semibold">در حال دریافت و تطبیق اطلاعات مشترک…</p>
          <p className="mt-2 text-xs text-slate-400">تا پایان بررسی، تغییری در اطلاعات ثبت نمی‌شود.</p>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className={`relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface ${
        userPrefs.privacyBlur ? 'privacy-blur-active' : ''
      } ${userPrefs.tableDensity === 'compact' ? 'density-compact' : ''} ${
        userPrefs.renderQuality === 'max_performance' ? 'render-performance' : ''
      }`}
    >
      <BackgroundScene />
      <SyncConflictPanel conflicts={sharedSyncConflicts} onResolve={handleResolveSharedConflict} />
      {activeDevice && !hasSharedSession && (
        <SharedSyncConnect
          deviceId={activeDevice}
          isOnline={isOnline}
          onConnected={() => { setSharedDataReady(false); setHasSharedSession(true); }}
        />
      )}

      {!zenTableMode ? (
        <HeaderBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          themeMode={themeMode}
          onCycleThemeMode={handleCycleThemeMode}
          role={role}
          permissions={userPrefs.permissions}
          onChangeRole={handleChangeRole}
          allowRoleSwitch={false}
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
            if (!requirePermission('canManageSettings', 'بازکردن تنظیمات از داشبورد')) return;
            setSettingsInitialTab('profile');
            setSettingsModalOpen(true);
          }}
          onOpenAuditLog={() => setAuditLogOpen(true)}
          onOpenCalculator={() => setCalculatorOpen((v) => !v)}
          onOpenTimeMachine={() => setTimeMachineOpen(true)}
          onOpenSystemHealth={() => setSystemHealthOpen(true)}
          onOpenShortcutHelp={() => setShortcutHelpOpen(true)}
          onOpenOnboarding={() => setOnboardingOpen(true)}
          onOpenMobileQuickEntry={() => {
            if (!userPrefs.permissions.canCreateVoucher && !userPrefs.permissions.canManageTreasury) {
              requirePermission('canCreateVoucher', 'بازکردن ورود سریع عملیات');
              return;
            }
            setMobileQuickEntryOpen(true);
          }}
          onOpenCashShift={() => {
            if (!requirePermission('canManageTreasury', 'بازکردن مدیریت شیفت صندوق')) return;
            setCashShiftCloseOpen(true);
          }}
          onOpenPeriodClose={() => setPeriodCloseOpen(true)}
          onLockSession={() => requestSessionLock()}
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

      <main className="relative z-10 flex-1 px-4 pb-24 md:pb-6 pt-1 max-w-[1600px] w-full mx-auto no-print">
        {activeTab === 'overview' && (
          <OverviewWorkspace
            role={role}
            canCreateVoucher={userPrefs.permissions.canCreateVoucher}
            currencyUnit={userPrefs.currencyUnit}
            journals={journals}
            invoices={invoices}
            accounts={accounts}
            onNavigateTab={handleSelectTab}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onOpenNewJournal={() => {
              if (!requirePermission('canCreateVoucher', 'ایجاد سند از داشبورد')) return;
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
            onAddTemplate={(tpl) => {
              if (!requirePermission('canCreateVoucher', 'ذخیره الگوی سند')) return;
              setVoucherTemplates((prev) => [tpl, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`الگوی سند «${tpl.label}» ذخیره شد.`);
            }}
            onDeleteTemplate={(id) => {
              if (!requirePermission('canDeleteRecords', 'حذف الگوی سند')) return;
              setVoucherTemplates((prev) => prev.filter((t) => t.id !== id));
              showToast('الگوی سند حذف شد.');
            }}
            onFinalizeJournal={(id) => {
              if (!requirePermission('canFinalizeVoucher', 'قطعی‌سازی سند حسابداری')) return;
              const undoSnap: UndoPayload = { label: 'قطعی‌سازی سند', journals, invoices, cheques };
              setJournals((prev) =>
                prev.map((j) => (j.id === id ? { ...j, status: 'قطعی' } : j))
              );
              appendAudit('قطعی‌سازی سند', 'اسناد', `سند ${id} قطعی شد.`);
              playAudioCue('success', audioEnabled);
              showToast('سند حسابداری با موفقیت قطعی شد.', undoSnap);
            }}
            onOpenNewJournal={(tpl) => {
              if (!requirePermission('canCreateVoucher', 'ایجاد سند حسابداری')) return;
              setJournalPrefill(tpl ?? null);
              setNewJournalModalOpen(true);
            }}
            onPrintJournal={(entry) => setPrintTarget({ journal: entry })}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
          />
        )}

        {activeTab === 'invoices' && (
          <InvoicesWorkspace
            invoices={invoices}
            purchaseOrders={purchaseOrders}
            inventory={inventory}
            accounts={accounts}
            parties={parties}
            costCenters={costCenters}
            currencies={currencies}
            currencyUnit={userPrefs.currencyUnit}
            invoiceSettings={invoiceSettings}
            onChangeUnitDisplayMode={(unitDisplayMode) =>
              setInvoiceSettings((prev) => ({ ...prev, unitDisplayMode }))
            }
            permissions={userPrefs.permissions}
            savedPresets={savedFilterPresets}
            onSavePresets={setSavedFilterPresets}
            pinnedIds={pinnedInvoices}
            onTogglePin={(id) => {
              setPinnedInvoices((prev) =>
                prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
              );
            }}
            openComposerSignal={invoiceComposerSignal}
            composerSignalType={invoiceComposerTypeSignal}
            onAddInvoice={(inv) => {
              if (!requirePermission('canIssueInvoice', 'صدور فاکتور')) return;
              if (isFiscalYearLocked(inv.date)) { showToast('دوره مالی این فاکتور قفل شده است؛ صدور یا تغییر فاکتور در این سال مجاز نیست.'); return; }
              setInvoices((prev) => [inv, ...prev]);
              setInvoiceSettings((prev) => ({
                ...prev,
                nextInvoiceSeq: prev.nextInvoiceSeq + 1,
              }));
              appendAudit('صدور فاکتور جدید', 'فاکتورها', `فاکتور ${inv.invoiceNumber} برای ${inv.partyName} صادر شد.`);
              playAudioCue('success', audioEnabled);
              showToast(`فاکتور ${inv.invoiceNumber} با موفقیت صادر شد.`);
            }}
            onUpdateInvoiceStatus={(id, status) => {
              if (!requirePermission('canIssueInvoice', 'تغییر وضعیت فاکتور')) return;
              const targetInvoice = invoices.find((inv) => inv.id === id);
              if (!targetInvoice) return;
              if (isFiscalYearLocked(targetInvoice.date)) { showToast('دوره مالی این فاکتور قفل شده است؛ تغییر وضعیت یا ثبت گردش آن مجاز نیست.'); return; }
              if (status === 'تسویه شده') {
                showToast('تسویه فاکتور باید از مسیر «تسویه ترکیبی (F9)» و با ثبت روش واقعی پرداخت انجام شود.');
                return;
              }
              const shouldPostAccounting = status === 'تایید شده' && !targetInvoice.stockPosted &&
                ['sale', 'purchase', 'sale_return', 'purchase_return', 'waste'].includes(targetInvoice.invoiceType);
              const shouldPostStock = shouldPostAccounting && !targetInvoice.purchaseOrderId;
              if (shouldPostAccounting && journals.some((entry) => entry.id === `j-inv-${targetInvoice.id}`)) {
                showToast('برای این فاکتور سندی با همین شناسه وجود دارد؛ ابتدا مغایرت سند و کاردکس را بررسی کنید.');
                return;
              }
              if (shouldPostStock && targetInvoice.invoiceType === 'sale') {
                const availabilityError = validateSaleInvoiceAvailability(inventory, invoices, targetInvoice);
                if (availabilityError) {
                  showToast(availabilityError);
                  return;
                }
              }
              let purchaseOrderReceiptValue = 0;
              if (shouldPostAccounting && targetInvoice.purchaseOrderId) {
                const linkedOrder = purchaseOrders.find((order) => order.id === targetInvoice.purchaseOrderId);
                const supplierParty = linkedOrder?.supplierPartyId
                  ? parties.find((party) => party.id === linkedOrder.supplierPartyId)
                  : undefined;
                if (!linkedOrder) {
                  showToast('سفارش متصل به فاکتور پیدا نشد؛ تأیید فاکتور متوقف شد.');
                  return;
                }
                const match = validatePurchaseInvoiceMatch({
                  order: linkedOrder,
                  invoice: targetInvoice,
                  existingInvoices: invoices,
                  supplierParty,
                });
                if (!match.ok) {
                  showToast(match.message);
                  return;
                }
                try {
                  purchaseOrderReceiptValue = getPurchaseInvoiceReceiptValue(linkedOrder, targetInvoice, invoices);
                } catch (error) {
                  showToast(error instanceof Error ? error.message : 'محاسبه ارزش دریافت سفارش ناموفق بود.');
                  return;
                }
                const invoiceNetAmount = targetInvoice.amount - targetInvoice.vatAmount;
                if (!Number.isSafeInteger(invoiceNetAmount) || Math.abs(invoiceNetAmount - purchaseOrderReceiptValue) > 1) {
                  showToast('بهای خالص فاکتور با ارزش FIFO دریافت‌شده برابر نیست؛ اختلاف بها باید پیش از تأیید تعیین تکلیف شود.');
                  return;
                }
              }
              const stockPlan = shouldPostStock ? postInvoiceStock(targetInvoice) : null;
              if (stockPlan && !stockPlan.ok) {
                showToast(stockPlan.message ?? 'برنامه ثبت FIFO معتبر نیست؛ هیچ تغییری اعمال نشد.');
                return;
              }
              let invoiceJournal: JournalEntry | null = null;
              if (shouldPostAccounting && !journals.some((entry) => entry.id === `j-inv-${targetInvoice.id}`)) {
                const netAmount = Math.max(0, targetInvoice.amount - targetInvoice.vatAmount);
                const inventoryCost = stockPlan?.ok ? stockPlan.inventoryCost : 0;
                const inventoryReceiptValue = targetInvoice.purchaseOrderId
                  ? purchaseOrderReceiptValue
                  : stockPlan?.ok ? stockPlan.inventoryValueAdded : 0;
                const partyName = targetInvoice.partyName;
                const line = (accountCode: string, accountName: string, description: string, debit: number, credit: number) => ({
                  accountCode, accountName, description, partyName, debit, credit,
                });
                let lines: NonNullable<JournalEntry['lineItems']> = [];
                if (targetInvoice.invoiceType === 'sale') {
                  lines = [
                    line('10401', 'حساب‌های دریافتنی تجاری', `بدهکار بابت فاکتور ${targetInvoice.invoiceNumber}`, targetInvoice.amount, 0),
                    line('60101', 'درآمد فروش داخلی و صادراتی', `درآمد فاکتور ${targetInvoice.invoiceNumber}`, 0, netAmount),
                    ...(targetInvoice.vatAmount > 0 ? [line('30401', 'مالیات بر ارزش افزوده فروش (۱۰٪)', 'مالیات خروجی فروش', 0, targetInvoice.vatAmount)] : []),
                    ...(inventoryCost > 0 ? [line('70101', 'بهای تمام‌شده کالای فروش‌رفته (FIFO)', 'بهای تمام‌شده فروش', inventoryCost, 0), line('10501', 'موجودی کالا (انبار مرکزی FIFO)', 'خروج موجودی بابت فروش', 0, inventoryCost)] : []),
                  ];
                } else if (targetInvoice.invoiceType === 'sale_return') {
                  lines = [
                    line('60101', 'درآمد فروش داخلی و صادراتی', `برگشت از فروش ${targetInvoice.invoiceNumber}`, netAmount, 0),
                    ...(targetInvoice.vatAmount > 0 ? [line('30401', 'مالیات بر ارزش افزوده فروش (۱۰٪)', 'برگشت مالیات فروش', targetInvoice.vatAmount, 0)] : []),
                    line('10401', 'حساب‌های دریافتنی تجاری', 'کاهش مطالبات بابت برگشت از فروش', 0, targetInvoice.amount),
                    ...(inventoryCost > 0 ? [line('10501', 'موجودی کالا (انبار مرکزی FIFO)', 'بازگشت کالا به انبار', inventoryCost, 0), line('70101', 'بهای تمام‌شده کالای فروش‌رفته (FIFO)', 'برگشت بهای تمام‌شده فروش', 0, inventoryCost)] : []),
                  ];
                } else if (targetInvoice.invoiceType === 'purchase') {
                  lines = [
                    line('10501', 'موجودی کالا (انبار مرکزی FIFO)', `ورود خرید ${targetInvoice.invoiceNumber}`, inventoryReceiptValue, 0),
                    ...(targetInvoice.vatAmount > 0 ? [line('10601', 'اعتبار مالیاتی ارزش افزوده خرید', 'مالیات ورودی خرید', targetInvoice.vatAmount, 0)] : []),
                    line('30101', 'حساب‌های پرداختنی تجاری', `بستانکار بابت خرید ${targetInvoice.invoiceNumber}`, 0, targetInvoice.amount),
                  ];
                } else if (targetInvoice.invoiceType === 'purchase_return') {
                  lines = [
                    line('30101', 'حساب‌های پرداختنی تجاری', `کاهش بدهی بابت برگشت خرید ${targetInvoice.invoiceNumber}`, targetInvoice.amount, 0),
                    line('10501', 'موجودی کالا (انبار مرکزی FIFO)', 'خروج کالا بابت برگشت خرید با بهای لایه مبدأ', 0, inventoryCost),
                    ...(targetInvoice.vatAmount > 0 ? [line('10601', 'اعتبار مالیاتی ارزش افزوده خرید', 'برگشت مالیات ورودی خرید', 0, targetInvoice.vatAmount)] : []),
                  ];
                } else if (targetInvoice.invoiceType === 'waste') {
                  lines = [
                    line('70101', 'بهای تمام‌شده کالای فروش‌رفته (FIFO)', `ضایعات کالا ${targetInvoice.invoiceNumber}`, inventoryCost, 0),
                    line('10501', 'موجودی کالا (انبار مرکزی FIFO)', 'خروج موجودی بابت ضایعات', 0, inventoryCost),
                  ];
                }
                const debit = lines.reduce((sum, entry) => sum + entry.debit, 0);
                const credit = lines.reduce((sum, entry) => sum + entry.credit, 0);
                if (!lines.length || Math.abs(debit - credit) > 1) {
                  showToast('سند خودکار فاکتور تراز نیست؛ وضعیت فاکتور تغییر نکرد.');
                  return;
                }
                const firstLine = lines[0];
                invoiceJournal = {
                  id: `j-inv-${targetInvoice.id}`,
                  docNumber: `DOC-INV-${targetInvoice.invoiceNumber}`,
                  date: targetInvoice.date || getTodayShamsi(),
                  description: `سند خودکار ${targetInvoice.invoiceType === 'sale' ? 'فروش' : targetInvoice.invoiceType === 'purchase' ? 'خرید' : targetInvoice.invoiceType === 'sale_return' ? 'برگشت از فروش' : targetInvoice.invoiceType === 'purchase_return' ? 'برگشت از خرید' : 'ضایعات'} | ${targetInvoice.invoiceNumber}`,
                  accountCode: firstLine.accountCode,
                  accountName: firstLine.accountName,
                  partyName,
                  costCenter: targetInvoice.costCenter,
                  voucherType: targetInvoice.invoiceType === 'sale' || targetInvoice.invoiceType === 'sale_return' ? 'فروش' : targetInvoice.invoiceType === 'purchase' || targetInvoice.invoiceType === 'purchase_return' ? 'خرید' : 'عمومی',
                  debit,
                  credit,
                  status: 'قطعی',
                  reference: targetInvoice.invoiceNumber,
                  lineItems: lines,
                };
              }
              if (shouldPostStock && stockPlan?.ok) {
                // Commit stock only for invoices whose goods have not already entered through a PO receipt.
                setInventory(stockPlan.inventory);
                setMovements((prev) => [...stockPlan.movements, ...prev]);
              }
              if (invoiceJournal) {
                setJournals((prev) => [invoiceJournal!, ...prev]);
                appendAudit('صدور سند خودکار فاکتور', 'اسناد حسابداری', `${invoiceJournal.docNumber} | ${targetInvoice.invoiceNumber} | بدهکار و بستانکار: ${invoiceJournal.debit}`);
              }
              const undoSnap: UndoPayload = { label: `تغییر وضعیت فاکتور به ${status}`, journals, invoices, cheques, ...(shouldPostStock ? { inventory, movements } : {}) };
              setInvoices((prev) =>
                prev.map((inv) =>
                  inv.id === id
                    ? {
                        ...inv,
                        status,
                        stockPosted: shouldPostStock || (shouldPostAccounting && !!targetInvoice.purchaseOrderId) ? true : inv.stockPosted,
                        ...(shouldPostStock && stockPlan?.ok ? { fifoConsumptions: stockPlan.consumptions } : {}),
                      }
                    : inv
                )
              );
              appendAudit('تغییر وضعیت فاکتور', 'فاکتورها', `وضعیت فاکتور ${id} به ${status}${shouldPostStock ? ' | گردش انبار ثبت شد' : targetInvoice.purchaseOrderId && shouldPostAccounting ? ' | موجودی قبلاً با رسید سفارش ثبت شده بود' : ''}.`);
              playAudioCue('click', audioEnabled);
              showToast(`وضعیت فاکتور به «${status}» به‌روزرسانی شد.`, undoSnap);
            }}
            onBulkUpdateStatus={(ids, status: InvoiceStatus) => {
              if (!requirePermission('canIssueInvoice', 'تغییر گروهی وضعیت فاکتورها')) return;
              if (status === 'تسویه شده') {
                showToast('تسویه گروهی از تغییر وضعیت جداست؛ برای هر فاکتور باید روش پرداخت واقعی ثبت شود.');
                return;
              }
              const idSet = new Set(ids);
              if (status === 'تایید شده' && invoices.some((inv) => idSet.has(inv.id) && !inv.stockPosted && ['sale', 'purchase', 'sale_return', 'purchase_return', 'waste'].includes(inv.invoiceType))) {
                showToast('برای جلوگیری از ثبت ناقص موجودی، فاکتورهای دارای گردش انبار را جداگانه تایید کنید.');
                return;
              }
              const undoSnap: UndoPayload = { label: 'تغییر وضعیت گروهی فاکتورها', journals, invoices, cheques };
              setInvoices((prev) => prev.map((inv) => idSet.has(inv.id) ? { ...inv, status } : inv));
              playAudioCue('success', audioEnabled);
              showToast(`وضعیت ${toPersianDigits(ids.length)} فاکتور به «${status}» تغییر یافت.`, undoSnap);
            }}
            onMixedSettleInvoice={(id, cashIrr, bankIrr, chequeIrr, chequeDetails, bankAccountCode) => {
              if (!requirePermission('canManageTreasury', 'تسویه ترکیبی فاکتور')) return false;
              const targetInvoice = invoices.find((inv) => inv.id === id);
              const totalPaidNow = cashIrr + bankIrr + chequeIrr;
              const normalizedChequeDate = (chequeDetails?.dueDate ?? '').replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
              const chequeDetailsValid = chequeIrr === 0 || (!!chequeDetails?.chequeNumber.trim() && !!chequeDetails?.bank.trim() && /^\d{4}\/\d{2}\/\d{2}$/.test(normalizedChequeDate));
              const normalizedChequeNumber = (chequeDetails?.chequeNumber ?? '').replace(/\s/g, '').replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
              const duplicateChequeNumber = chequeIrr > 0 && cheques.some((item) => item.chequeNumber.replace(/\s/g, '').replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)) === normalizedChequeNumber);
              if (!targetInvoice || targetInvoice.invoiceType !== 'sale' || ['پیش‌نویس', 'ابطال‌شده'].includes(targetInvoice.status) || ![cashIrr, bankIrr, chequeIrr, totalPaidNow].every(Number.isFinite) || cashIrr < 0 || bankIrr < 0 || chequeIrr < 0 || totalPaidNow <= 0 || totalPaidNow > targetInvoice.creditAmount || !chequeDetailsValid || duplicateChequeNumber) {
                showToast(duplicateChequeNumber ? 'شماره چک قبلاً در خزانه ثبت شده است.' : 'فاکتور فروش تاییدشده و مبلغ تسویه یا مشخصات چک معتبر نیست.');
                return false;
              }
              const paymentId = Date.now();
              const undoSnap: UndoPayload = { label: 'تسویه ترکیبی فاکتور', journals, invoices, cheques };
              const partyName = targetInvoice.partyName;
              const resolvePaymentAccount = (code: string) => accounts.find((account) => account.code === code && account.level === 'moein');
              const cashAccount = cashIrr > 0 ? resolvePaymentAccount('10101') : undefined;
              const bankAccount = bankIrr > 0 ? resolvePaymentAccount(bankAccountCode ?? '') : undefined;
              const chequeAccount = chequeIrr > 0 ? resolvePaymentAccount('10301') : undefined;
              const receivableAccount = resolvePaymentAccount('10401');
              if ((cashIrr > 0 && !cashAccount) || (bankIrr > 0 && !bankAccount) || (chequeIrr > 0 && !chequeAccount) || !receivableAccount) {
                showToast('حساب معین صندوق، بانک، چک دریافتنی یا دریافتنی تجاری در کدینگ فعال پیدا نشد؛ تسویه ثبت نشد.');
                return false;
              }
              const lines: NonNullable<JournalEntry['lineItems']> = [];
              const addPaymentLine = (accountCode: string, accountName: string, description: string, debit: number, credit: number) => {
                lines.push({ accountCode, accountName, description, partyName, debit, credit });
              };
              if (cashIrr > 0) addPaymentLine(cashAccount!.code, cashAccount!.title, `دریافت نقدی فاکتور ${targetInvoice.invoiceNumber}`, cashIrr, 0);
              if (bankIrr > 0) addPaymentLine(bankAccount!.code, bankAccount!.title, `واریز بانک/POS فاکتور ${targetInvoice.invoiceNumber}`, bankIrr, 0);
              if (chequeIrr > 0) addPaymentLine(chequeAccount!.code, chequeAccount!.title, `دریافت چک ${chequeDetails!.chequeNumber.trim()} بابت فاکتور ${targetInvoice.invoiceNumber}`, chequeIrr, 0);
              addPaymentLine(receivableAccount!.code, receivableAccount!.title, `تسویه مطالبات فاکتور ${targetInvoice.invoiceNumber}`, 0, totalPaidNow);
              const debit = lines.reduce((sum, line) => sum + line.debit, 0);
              const credit = lines.reduce((sum, line) => sum + line.credit, 0);
              if (Math.abs(debit - credit) > 1) {
                showToast('سند تسویه تراز نیست؛ هیچ تغییری ثبت نشد.');
                return false;
              }
              const paymentJournal: JournalEntry = {
                id: `j-settle-${id}-${paymentId}`,
                docNumber: `DOC-PAY-${targetInvoice.invoiceNumber}-${paymentId}`,
                date: getTodayShamsi(),
                description: `سند دریافت وجه فاکتور ${targetInvoice.invoiceNumber} | نقد ${cashIrr} | بانک/POS ${bankIrr} | چک ${chequeIrr}`,
                accountCode: lines[0].accountCode,
                accountName: lines[0].accountName,
                partyName,
                voucherType: 'خزانه‌داری',
                debit,
                credit,
                status: 'قطعی',
                reference: targetInvoice.invoiceNumber,
                lineItems: lines,
              };
              setJournals((prev) => [paymentJournal, ...prev]);
              setInvoices((prev) => prev.map((inv) => {
                if (inv.id !== id) return inv;
                const newCredit = Math.max(0, Math.min(inv.amount, inv.creditAmount - totalPaidNow));
                const newPaid = inv.amount - newCredit;
                return { ...inv, paidAmount: newPaid, creditAmount: newCredit, status: newCredit === 0 ? 'تسویه شده' : 'تایید شده' };
              }));
              if (chequeIrr > 0) {
                setCheques((prev) => [{
                  id: `chk-mix-${paymentId}`,
                  chequeNumber: chequeDetails!.chequeNumber.trim(),
                  party: partyName,
                  bank: chequeDetails!.bank.trim(),
                  dueDate: toPersianDigits(normalizedChequeDate),
                  amount: chequeIrr,
                  type: 'دریافتنی',
                  status: 'در جریان',
                }, ...prev]);
              }
              appendAudit('تسویه ترکیبی (F9)', 'فاکتورها و خزانه', `${targetInvoice.invoiceNumber} | نقد: ${cashIrr} | بانک/POS: ${bankIrr} | چک: ${chequeIrr}${chequeIrr > 0 ? ` (${chequeDetails!.chequeNumber}، ${chequeDetails!.bank}، سررسید ${toPersianDigits(normalizedChequeDate)})` : ''} | سند ${paymentJournal.docNumber} | جمع: ${totalPaidNow} ریال`);
              playAudioCue('success', audioEnabled);
              showToast(`تسویه ترکیبی برای ${targetInvoice.invoiceNumber} ثبت شد؛ سند دریافت وجه نیز صادر شد.`, undoSnap);
              return true;
            }}
            onConvertProformaToSale={(inv) => {
              if (!requirePermission('canIssueInvoice', 'تبدیل پیش‌فاکتور به فاکتور فروش')) return;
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
              setInvoices((prev) => [converted, ...prev]);
              setInvoiceSettings((prev) => ({
                ...prev,
                nextInvoiceSeq: prev.nextInvoiceSeq + 1,
              }));
              appendAudit('تبدیل پیش‌فاکتور به فروش', 'فاکتورها', `${inv.invoiceNumber} ← ${nextNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`پیش‌فاکتور ${inv.invoiceNumber} به فاکتور رسمی ${nextNum} تبدیل شد.`);
            }}
            onCreateCorrectiveInvoice={(inv) => {
              if (!requirePermission('canIssueInvoice', 'ایجاد فاکتور اصلاحی')) return;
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
              setInvoices((prev) => [corrective, ...prev]);
              setInvoiceSettings((prev) => ({
                ...prev,
                nextInvoiceSeq: prev.nextInvoiceSeq + 1,
              }));
              appendAudit('صدور صورتحساب اصلاحی مودیان', 'فاکتورها', `${nextNum} عطف به ${inv.invoiceNumber}`);
              playAudioCue('success', audioEnabled);
              showToast(`فاکتور اصلاحی ${nextNum} صادر شد.`);
            }}
            onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
            onSendToCustomer={(inv) => setSendCustomerInvoice(inv)}
            onOpenInvoiceSettings={() => {
              if (!requirePermission('canManageSettings', 'بازکردن تنظیمات فاکتور')) return;
              setSettingsInitialTab('invoice');
              setSettingsModalOpen(true);
            }}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryWorkspace
            items={inventory}
            movements={movements}
            invoices={invoices}
            purchaseOrders={purchaseOrders}
            parties={parties}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            onCreatePurchaseOrder={(input) => {
              if (!requirePermission('canEditInventory', 'ایجاد سفارش خرید')) return;
              if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ ایجاد سفارش خرید مجاز نیست.'); return; }
              const supplier = parties.find((party) => party.id === input.supplierPartyId);
              if (!supplier) { showToast('تأمین‌کننده انتخاب‌شده پیدا نشد.'); return; }
              const effectiveOrderNumber = input.orderNumber.trim() || `PO-${Date.now()}-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : 'local'}`;
              if (purchaseOrders.some((order) => order.orderNumber.trim().toLocaleLowerCase() === effectiveOrderNumber.toLocaleLowerCase())) {
                showToast('شماره سفارش خرید تکراری است.');
                return;
              }
              try {
                const order = buildPurchaseOrder(inventory, input.lines, {
                  id: `po-${Date.now()}`,
                  orderNumber: effectiveOrderNumber,
                  supplierName: supplier.name,
                  supplierPartyId: supplier.id,
                  createdAt: new Date().toISOString(),
                  notes: input.notes,
                });
                setPurchaseOrders((prev) => [order, ...prev]);
                appendAudit('ایجاد سفارش خرید', 'خرید و تدارکات', `${order.orderNumber} برای ${order.supplierName}`);
                showToast(`پیش‌نویس سفارش ${order.orderNumber} ایجاد شد.`);
              } catch (error) {
                showToast(error instanceof Error ? error.message : 'ایجاد سفارش خرید ناموفق بود.');
              }
            }}
            onApprovePurchaseOrder={(orderId) => {
              if (!requirePermission('canEditInventory', 'تأیید سفارش خرید')) return;
              if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ تأیید سفارش خرید مجاز نیست.'); return; }
              const target = purchaseOrders.find((order) => order.id === orderId);
              if (!target) return;
              try {
                const approved = approvePurchaseOrder(target, new Date().toISOString());
                setPurchaseOrders((prev) => prev.map((order) => order.id === orderId ? approved : order));
                appendAudit('تأیید سفارش خرید', 'خرید و تدارکات', approved.orderNumber);
                showToast('سفارش خرید تأیید شد؛ هنوز بدهی یا سند حسابداری ایجاد نشده است.');
              } catch (error) {
                showToast(error instanceof Error ? error.message : 'تأیید سفارش ناموفق بود.');
              }
            }}
            onCancelPurchaseOrder={(orderId) => {
              if (!requirePermission('canEditInventory', 'لغو سفارش خرید')) return;
              if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ لغو سفارش خرید مجاز نیست.'); return; }
              const target = purchaseOrders.find((order) => order.id === orderId);
              if (!target) return;
              try {
                const cancelled = cancelPurchaseOrder(target);
                setPurchaseOrders((prev) => prev.map((order) => order.id === orderId ? cancelled : order));
                appendAudit('لغو سفارش خرید', 'خرید و تدارکات', cancelled.orderNumber);
                showToast('سفارش خرید لغو شد؛ هیچ سند حسابداری یا گردش انباری ایجاد نشد.');
              } catch (error) {
                showToast(error instanceof Error ? error.message : 'لغو سفارش ناموفق بود.');
              }
            }}
            onOrderPurchaseOrder={(orderId, expectedDate) => {
              if (!requirePermission('canEditInventory', 'ثبت سفارش نزد تأمین‌کننده')) return;
              if (isCurrentFiscalYearLocked()) { showToast('دوره مالی قفل‌شده است؛ سفارش‌گذاری مجاز نیست.'); return; }
              const target = purchaseOrders.find((order) => order.id === orderId);
              if (!target) return;
              try {
                const ordered = markPurchaseOrderOrdered(target, new Date().toISOString(), expectedDate || undefined);
                setPurchaseOrders((prev) => prev.map((order) => order.id === orderId ? ordered : order));
                appendAudit('سفارش‌گذاری نزد تأمین‌کننده', 'خرید و تدارکات', ordered.orderNumber);
                showToast('سفارش نزد تأمین‌کننده ثبت شد.');
              } catch (error) {
                showToast(error instanceof Error ? error.message : 'سفارش‌گذاری ناموفق بود.');
              }
            }}
            onReceivePurchaseOrder={async (input) => {
              if (!requirePermission('canEditInventory', 'ثبت دریافت سفارش خرید')) throw new Error('مجوز ثبت دریافت سفارش خرید فعال نیست.');
              if (isCurrentFiscalYearLocked()) throw new Error('دوره مالی قفل‌شده است؛ ثبت دریافت سفارش خرید مجاز نیست.');
              const order = purchaseOrders.find((candidate) => candidate.id === input.orderId);
              if (!order) throw new Error('سفارش خرید پیدا نشد.');
              const receiptId = `po-receipt-${Date.now()}-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : 'local'}`;
              const plan = buildPurchaseOrderFifoReceiptPlan({
                order,
                inventory,
                receiptId,
                inventoryItemId: input.inventoryItemId,
                quantity: input.quantity,
                unitCost: input.unitCost,
                receivedDate: input.receivedDate,
                referenceDoc: input.referenceDoc,
              });
              if (!plan.ok) throw new Error(plan.message);
              const nextOrders = purchaseOrders.map((candidate) => candidate.id === order.id ? plan.order : candidate);
              const nextMovements = [plan.movement, ...movements];
              await saveStoredBatch({
                [STORAGE_KEYS.purchaseOrders]: nextOrders,
                [STORAGE_KEYS.inventory]: plan.inventory,
                [STORAGE_KEYS.movements]: nextMovements,
              });
              setPurchaseOrders(nextOrders);
              setInventoryRaw(plan.inventory);
              setMovementsRaw(nextMovements);
              appendAudit('ثبت دریافت سفارش خرید و ورود FIFO', 'انبار و خرید', `${order.orderNumber} | ${input.referenceDoc} | مقدار ${input.quantity}`);
              showToast('دریافت سفارش، لایه FIFO و گردش انبار با ذخیره‌سازی محلی هماهنگ ثبت شد.');
            }}
            onAddMovement={({ itemId, type, qty, cartons, bobbins, unitCost, referenceDoc, allowReservedReduction }) => {
              if (!userPrefs.permissions.canEditInventory) {
                showToast('مجوز ثبت گردش انبار برای این کاربر فعال نیست.');
                return;
              }
              if (type === 'انتقال') {
                showToast('برای انتقال بین انبارها از عملیات انتقال FIFO استفاده کنید.');
                return;
              }
              const target = inventory.find((item) => item.id === itemId);
              if (!target || !Number.isFinite(qty) || qty <= 0) {
                showToast('کالا یا مقدار گردش انبار معتبر نیست.');
                return;
              }
              if (type === 'خروج' && !allowReservedReduction) {
                const available = buildInventoryAvailability(inventory, invoices)[itemId]?.available ?? target.qtyOnHand;
                if (qty > available) {
                  showToast(`موجودی قابل فروش پس از کسر رزروها کافی نیست؛ قابل فروش: ${toPersianDigits(available)} ${target.unit}.`);
                  return;
                }
              }
              const stockPlan = type === 'ورود'
                ? receiveFifoStock(target, {
                    layerId: `manual-${Date.now()}-${referenceDoc}`,
                    lotNumber: target.lotNumber || target.sku,
                    receivedDate: getTodayShamsi(),
                    referenceDoc,
                    quantity: qty,
                    unitCost,
                  })
                : consumeFifoStock(target, qty);
              if (!stockPlan.ok) {
                showToast(stockPlan.message);
                return;
              }
              const actualUnitCost = type === 'ورود' ? unitCost : stockPlan.totalCost / qty;
              const nextItem = {
                ...stockPlan.item,
                cartonCount: cartons !== undefined
                  ? type === 'ورود' ? target.cartonCount + cartons : Math.max(0, target.cartonCount - cartons)
                  : target.cartonCount,
                bobbinCount: bobbins !== undefined
                  ? type === 'ورود' ? (target.bobbinCount ?? 0) + bobbins : Math.max(0, (target.bobbinCount ?? 0) - bobbins)
                  : target.bobbinCount,
              };
              setInventory((prev) => prev.map((item) => item.id === itemId ? nextItem : item));
              setMovements((prev) => [
                {
                  id: `m-${Date.now()}`,
                  date: getTodayShamsi(),
                  type,
                  sku: target.sku,
                  itemName: target.name,
                  qty,
                  unitCost: actualUnitCost,
                  referenceDoc,
                  warehouse: target.warehouse,
                },
                ...prev,
              ]);
              appendAudit(`ثبت ${type} انبار با حفظ FIFO`, 'انبار FIFO', `${toPersianDigits(qty)} ${target.unit} از ${target.name} | بهای واحد: ${formatMoney(actualUnitCost, userPrefs.currencyUnit)}`);
              playAudioCue('success', audioEnabled);
              showToast(`سند ${type} انبار با حفظ لایه‌های FIFO ثبت شد.`);
            }}
            onTransferFifo={({ itemId, targetWarehouse, qty, cartons, bobbins, referenceDoc }) => {
              if (!userPrefs.permissions.canEditInventory) {
                showToast('مجوز انتقال موجودی انبار برای این کاربر فعال نیست.');
                return;
              }
              const source = inventory.find((item) => item.id === itemId);
              if (!source) return;
              const available = buildInventoryAvailability(inventory, invoices)[itemId]?.available ?? source.qtyOnHand;
              if (qty > available) {
                showToast(`انتقال بیش از موجودی آزاد مجاز نیست؛ پس از کسر رزروها ${toPersianDigits(available)} ${source.unit} قابل انتقال است.`);
                return;
              }
              const existingDestination = inventory.find((item) => item.sku === source.sku && item.warehouse === targetWarehouse);
              const destination: InventoryItem = existingDestination ?? {
                ...source,
                id: `inv-transfer-${source.sku}-${Date.now()}`,
                warehouse: targetWarehouse,
                qtyOnHand: 0,
                totalValue: 0,
                fifoUnitCost: 0,
                fifoLayers: [],
                cartonCount: 0,
                bobbinCount: 0,
              };
              const plan = planFifoWarehouseTransfer({
                source, destination, quantity: qty, date: getTodayShamsi(), referenceDoc,
              });
              if (!plan.ok) {
                showToast(plan.message);
                return;
              }
              const sourceCartons = cartons;
              const sourceBobbins = bobbins;
              const nextSource = {
                ...plan.sourceItem,
                cartonCount: Math.max(0, source.cartonCount - sourceCartons),
                bobbinCount: Math.max(0, (source.bobbinCount ?? 0) - sourceBobbins),
              };
              const nextDestination = {
                ...plan.destinationItem,
                cartonCount: destination.cartonCount + sourceCartons,
                bobbinCount: (destination.bobbinCount ?? 0) + sourceBobbins,
              };
              setInventory((prev) => {
                const hasDestination = prev.some((item) => item.id === destination.id);
                return prev
                  .map((item) => item.id === source.id ? nextSource : item.id === destination.id ? nextDestination : item)
                  .concat(hasDestination ? [] : [nextDestination]);
              });
              setMovements((prev) => [...plan.movements, ...prev]);
              appendAudit('انتقال بین انبارها با حفظ FIFO', 'انبار FIFO', `${source.sku} | ${source.warehouse} ← ${targetWarehouse} | مقدار: ${toPersianDigits(qty)} | بهای منتقل‌شده: ${formatMoney(plan.totalCost, userPrefs.currencyUnit)}`);
              playAudioCue('success', audioEnabled);
              showToast(`انتقال ${source.name} با حفظ لایه‌های FIFO از «${source.warehouse}» به «${targetWarehouse}» ثبت شد.`);
            }}
            onUpsertItem={(item) => {
              if (!requirePermission('canEditInventory', 'ثبت یا ویرایش کالا')) return;
              setInventory((prev) => {
                const exists = prev.some((x) => x.id === item.id);
                return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
              });
              appendAudit('ثبت/ویرایش کالا', 'انبار FIFO', `${item.sku} - ${item.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مشخصات کالای «${item.name}» ذخیره شد.`);
            }}
            onBulkImportItems={(newItems) => {
              if (!requirePermission('canEditInventory', 'ورود گروهی کالا')) return;
              setInventory((prev) => [...newItems, ...prev]);
              appendAudit('ورود گروهی CSV انبار', 'انبار FIFO', `${toPersianDigits(newItems.length)} کالا وارد شد.`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(newItems.length)} کالا از فایل CSV به انبار اضافه شد.`);
            }}
            onBulkAdjustPrices={(pctDelta, category) => {
              if (!requirePermission('canEditInventory', 'تغییر گروهی قیمت کالا')) return;
              const factor = 1 + pctDelta / 100;
              setInventory((prev) =>
                prev.map((it) => {
                  if (category !== 'همه' && it.category !== category) return it;
                  return {
                    ...it,
                    salePriceWholesale: Math.round((it.salePriceWholesale ?? it.fifoUnitCost * 1.2) * factor),
                    salePricePartner: Math.round((it.salePricePartner ?? it.fifoUnitCost * 1.15) * factor),
                    salePriceRetail: Math.round((it.salePriceRetail ?? it.fifoUnitCost * 1.3) * factor),
                    salePriceVip: Math.round((it.salePriceVip ?? it.fifoUnitCost * 1.1) * factor),
                  };
                })
              );
              appendAudit('به‌روزرسانی گروهی نرخ فروش', 'انبار FIFO', `${toPersianDigits(pctDelta)}٪ در دسته ${category}`);
              playAudioCue('success', audioEnabled);
              showToast(`لیست قیمت ${category} به میزان ${toPersianDigits(pctDelta)}٪ به‌روزرسانی شد.`);
            }}
          />
        )}

        {(activeTab === 'assets' || activeTab === 'currencies') && (
          <AssetsWorkspace
            key={activeTab}
            initialSubTab={activeTab === 'currencies' ? 'currencies' : 'cheques'}
            cheques={cheques}
            bankTxs={bankTxs}
            assets={assets}
            currencies={currencies}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            onUpdateChequeStatus={(id, status) => {
              if (!requirePermission('canManageTreasury', 'تغییر وضعیت چک')) return;
              const currentCheque = cheques.find((c) => c.id === id);
              const undoSnap: UndoPayload = { label: `تغییر وضعیت چک به ${status}`, journals, invoices, cheques };
              setCheques((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
              appendAudit('تغییر وضعیت چک', 'خزانه و چک‌ها', `${currentCheque?.chequeNumber ?? id}: ${currentCheque?.status ?? 'نامشخص'} ← ${status} | بانک صادرکننده: ${currentCheque?.bank ?? 'نامشخص'} | حساب وصول/پرداخت: ${currentCheque?.settlementAccount ?? 'تعیین‌نشده'}`);
              playAudioCue('click', audioEnabled);
              showToast(`وضعیت چک به «${status}» تغییر یافت.`, undoSnap);
            }}
            onAddCheque={(chk) => {
              if (!requirePermission('canManageTreasury', 'ثبت چک')) return;
              setCheques((prev) => [chk, ...prev]);
              appendAudit('ثبت چک صیادی', 'خزانه و چک‌ها', `${chk.chequeNumber} - ${chk.party}`);
              playAudioCue('success', audioEnabled);
              showToast(`چک صیادی ${chk.chequeNumber} ثبت شد.`);
            }}
            onBatchAddCheques={(list) => {
              if (!requirePermission('canManageTreasury', 'ورود دسته‌ای چک')) return;
              setCheques((prev) => [...list, ...prev]);
              appendAudit('ورود دسته‌ای چک', 'خزانه و چک‌ها', `${toPersianDigits(list.length)} فقره چک`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(list.length)} فقره چک به خزانه اضافه شد.`);
            }}
            onAddBankTx={(tx) => {
              if (!requirePermission('canManageTreasury', 'ثبت گردش بانکی')) return;
              setBankTxs((prev) => [tx, ...prev]);
              appendAudit('ثبت گردش بانکی', 'خزانه', `${tx.bankName} - ${tx.description}`);
              playAudioCue('success', audioEnabled);
              showToast('تراکنش بانکی در لیست تطبیق ثبت شد.');
            }}
            onFundTransfer={(fromAcc, toAcc, amountIrr, note) => {
              if (!requirePermission('canManageTreasury', 'انتقال وجه بین‌حسابی')) return;
              const posting = buildFundTransferLines(fromAcc, toAcc, amountIrr, note);
              if (!posting.ok) {
                showToast(posting.message);
                playAudioCue('warning', audioEnabled);
                return;
              }
              const docNum = `DOC-1404-${String(530 + journals.length)}`;
              setJournals((prev) => [
                {
                  id: `j-tr-${Date.now()}`,
                  docNumber: docNum,
                  date: getTodayShamsi(),
                  description: `انتقال وجه: ${fromAcc} ← ${toAcc} (${note})`,
                  accountCode: posting.lines[0].accountCode,
                  accountName: posting.lines[0].accountName,
                  voucherType: 'خزانه‌داری',
                  costCenter: 'خزانه‌داری',
                  debit: amountIrr,
                  credit: amountIrr,
                  status: 'قطعی',
                  lineItems: posting.lines,
                },
                ...prev,
              ]);
              appendAudit('انتقال وجه بین‌حسابی', 'خزانه', `${fromAcc} ← ${toAcc}`);
              playAudioCue('success', audioEnabled);
              showToast(`انتقال وجه ثبت و سند خزانه ${docNum} صادر شد.`);
            }}
            onRunMonthlyDepreciation={() => {
              if (!requirePermission('canManageSettings', 'محاسبه استهلاک ماهانه')) return;
              setAssets((prev) =>
                prev.map((a) => {
                  const monthly = Math.round(a.cost / (a.usefulLifeYears * 12));
                  return {
                    ...a,
                    accumulatedDepreciation: Math.min(a.cost, a.accumulatedDepreciation + monthly),
                  };
                })
              );
              appendAudit('محاسبه استهلاک ماهانه', 'دارایی‌های ثابت', 'استهلاک ماه جاری تمام دارایی‌ها محاسبه شد.');
              playAudioCue('success', audioEnabled);
              showToast('استهلاک ماه جاری دارایی‌های ثابت محاسبه و ثبت شد.');
            }}
            onUpdateCurrencyRate={(code: ForeignCurrencyCode, newRate: number) => {
              if (!requirePermission('canManageCurrencies', 'به‌روزرسانی نرخ ارز')) return;
              setCurrencies((prev) =>
                prev.map((c) =>
                  c.code === code ? { ...c, rateToIrr: newRate, updatedAt: getTodayShamsi() } : c
                )
              );
              playAudioCue('click', audioEnabled);
            }}
            onOpenReconcile={() => setReconcileOpen(true)}
          />
        )}

        {activeTab === 'parties' && (
          <PartiesWorkspace
            parties={parties}
            invoices={invoices}
            currencyUnit={userPrefs.currencyUnit}
            companyName={company.companyName}
            onNotify={showToast}
            onAddParty={(party) => {
              if (!requirePermission('canIssueInvoice', 'تعریف طرف‌حساب')) return;
              setParties((prev) => [party, ...prev]);
              appendAudit('تعریف طرف‌حساب جدید', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`طرف‌حساب «${party.name}» ثبت شد.`);
            }}
            onUpdateParty={(party) => {
              if (!requirePermission('canIssueInvoice', 'ویرایش طرف‌حساب')) return;
              setParties((prev) => prev.map((p) => (p.id === party.id ? party : p)));
              appendAudit('ویرایش طرف‌حساب', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات «${party.name}» به‌روزرسانی شد.`);
            }}
            onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsWorkspace
            company={company}
            currencyUnit={userPrefs.currencyUnit}
            journals={journals}
            invoices={invoices}
            inventory={inventory}
            parties={parties}
            accounts={accounts}
            employees={employees}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onOpenPeriodClose={() => setPeriodCloseOpen(true)}
            onNotify={showToast}
          />
        )}

        {(activeTab === 'accounts' ||
          activeTab === 'audit' ||
          activeTab === 'commercial' ||
          activeTab === 'corporate') && (
          <ExtraModulesWorkspace
            mode={activeTab}
            accounts={accounts}
            onAddAccount={(node) => {
              if (!requirePermission('canManageSettings', 'تعریف حساب جدید')) return;
              setAccounts((prev) => [...prev, node]);
              appendAudit('تعریف حساب جدید', 'کدینگ حساب‌ها', `${node.code} - ${node.title}`);
              playAudioCue('success', audioEnabled);
              showToast(`حساب «${node.title}» به کدینگ اضافه شد.`);
            }}
            onImportJournals={(entries) => {
              setJournals((prev) => [...entries, ...prev]);
              appendAudit('ورود گروهی اسناد حسابداری', 'دفتر روزنامه', `${toPersianDigits(entries.length)} سند پیش‌نویس وارد شد.`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(entries.length)} سند تراز به‌صورت پیش‌نویس وارد شد.`);
            }}
            journals={journals}
            invoices={invoices}
            inventory={inventory}
            cheques={cheques}
            parties={parties}
            employees={employees}
            onAddEmployee={(emp) => {
              if (!requirePermission('canManageSettings', 'تعریف پرسنل')) return;
              setEmployees((prev) => [...prev, emp]);
              appendAudit('استخدام / تعریف پرسنل', 'حقوق و دستمزد', emp.fullName);
              playAudioCue('success', audioEnabled);
              showToast(`پرسنل جدید «${emp.fullName}» ثبت شد.`);
            }}
            costCenters={costCenters}
            onAddCostCenter={(center) => {
              if (!requirePermission('canManageSettings', 'ثبت مرکز هزینه')) return;
              setCostCenters((prev) => [center, ...prev]);
              appendAudit('ثبت مرکز هزینه', 'بودجه و مراکز هزینه', `${center.code} - ${center.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${center.name}» ثبت شد.`);
            }}
            importDossiers={importDossiers}
            onAddImportDossier={(dossier) => {
              if (!requirePermission('canManageSettings', 'ثبت پرونده وارداتی')) return;
              setImportDossiers((prev) => [dossier, ...prev]);
              appendAudit('ثبت پرونده کوتاژ گمرکی', 'بازرگانی', dossier.cotageNumber);
              playAudioCue('success', audioEnabled);
              showToast(`پرونده وارداتی ${dossier.cotageNumber} ثبت شد.`);
            }}
            subcontractJobs={subcontractJobs}
            currencyUnit={userPrefs.currencyUnit}
            onRenumberJournals={handleRenumberJournals}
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
            invoiceSettings={invoiceSettings}
            onUpdateInvoiceSettings={(next) => {
              if (requirePermission('canManageSettings', 'تغییر قالب فاکتور')) setInvoiceSettings(next);
            }}
            pettyCash={pettyCash}
            onAddPettyCash={(fund) => {
              if (!requirePermission('canManageTreasury', 'ایجاد تنخواه')) return;
              setPettyCash((prev) => [fund, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`تنخواه «${fund.title}» ایجاد شد.`);
            }}
            onReplenishOrSpendPettyCash={(id, deltaIrr, reason) => {
              if (!requirePermission('canManageTreasury', 'شارژ یا برداشت تنخواه')) return;
              setPettyCash((prev) =>
                prev.map((pc) =>
                  pc.id === id
                    ? {
                        ...pc,
                        balanceIrr: Math.max(0, Math.min(pc.ceilingIrr, pc.balanceIrr + deltaIrr)),
                        lastReplenished: deltaIrr > 0 ? getTodayShamsi() : pc.lastReplenished,
                      }
                    : pc
                )
              );
              const absAmt = Math.abs(deltaIrr);
              setJournals((prev) => [
                {
                  id: `j-pc-${Date.now()}`,
                  docNumber: `DOC-1404-${String(540 + prev.length)}`,
                  date: getTodayShamsi(),
                  description: `تنخواه: ${reason}`,
                  accountCode: '10102',
                  accountName: 'تنخواه‌گردان',
                  voucherType: 'خزانه‌داری',
                  costCenter: 'تنخواه‌گردان',
                  debit: absAmt,
                  credit: absAmt,
                  status: 'قطعی',
                },
                ...prev,
              ]);
              playAudioCue('success', audioEnabled);
              showToast(`عملیات تنخواه ثبت و سند حسابداری صادر شد.`);
            }}
            recurringVouchers={recurringVouchers}
            onAddRecurringVoucher={(rule) => {
              if (!requirePermission('canCreateVoucher', 'تعریف سند تکرارشونده')) return;
              setRecurringVouchers((prev) => [rule, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`سند تکرارشونده «${rule.title}» ذخیره شد.`);
            }}
            onToggleRecurringActive={(id) => {
              if (!requirePermission('canManageSettings', 'تغییر وضعیت سند تکرارشونده')) return;
              setRecurringVouchers((prev) =>
                prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r))
              );
            }}
            onExecuteRecurringVoucher={(rule) => {
              if (!requirePermission('canCreateVoucher', 'اجرای سند تکرارشونده')) return;
              const docNum = `DOC-1404-${String(540 + journals.length)}`;
              setJournals((prev) => [
                {
                  id: `j-rec-${Date.now()}`,
                  docNumber: docNum,
                  date: getTodayShamsi(),
                  description: `اجرای خودکار: ${rule.title}`,
                  accountCode: rule.accountCode,
                  accountName: rule.accountName,
                  voucherType: 'عمومی',
                  costCenter: rule.costCenter,
                  debit: rule.amountIrr,
                  credit: rule.amountIrr,
                  status: 'پیش‌نویس',
                },
                ...prev,
              ]);
              playAudioCue('success', audioEnabled);
              showToast(`سند تکرارشونده ${docNum} در دفتر روزنامه ثبت شد.`);
            }}
            bankLoans={bankLoans}
            onAddBankLoan={(loan) => {
              if (!requirePermission('canManageTreasury', 'ثبت تسهیلات بانکی')) return;
              setBankLoans((prev) => [loan, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد تسهیلات ${loan.bankName} ثبت شد.`);
            }}
            onPayLoanInstallment={(id) => {
              if (!requirePermission('canManageTreasury', 'ثبت پرداخت قسط تسهیلات')) return;
              setBankLoans((prev) =>
                prev.map((l) =>
                  l.id === id
                    ? { ...l, paidInstallments: Math.min(l.totalInstallments, l.paidInstallments + 1) }
                    : l
                )
              );
              playAudioCue('success', audioEnabled);
              showToast('قسط تسهیلات بانکی پرداخت و ثبت شد.');
            }}
            onCloseFiscalYear={(nextYear) => {
              if (!requirePermission('canManageSettings', 'بستن سال مالی')) return;
              if (!requirePermission('canFinalizeVoucher', 'صدور سند اختتامیه')) return;
              handleCreateSnapshot(`قبل از بستن سال مالی ${company.fiscalYear}`);
              setCompany((prev) => ({ ...prev, fiscalYear: nextYear }));
              setJournals((prev) => [
                {
                  id: `j-close-${Date.now()}`,
                  docNumber: `DOC-${nextYear}-0001`,
                  date: getTodayShamsi(),
                  description: `سند اختتامیه ${company.fiscalYear} و افتتاحیه سال مالی ${nextYear}`,
                  accountCode: '50101',
                  accountName: 'سود و زیان انباشته',
                  voucherType: 'عمومی',
                  costCenter: 'ستاد مرکزی',
                  debit: 100_000_000,
                  credit: 100_000_000,
                  status: 'قطعی',
                },
                ...prev,
              ]);
              playAudioCue('success', audioEnabled);
              showToast(`سال مالی به ${toPersianDigits(nextYear)} منتقل و سند افتتاحیه صادر شد.`);
            }}
            dyeLots={dyeLots}
            onAddDyeLot={(lot) => {
              if (!requirePermission('canEditInventory', 'ثبت لات رنگرزی')) return;
              setDyeLots((prev) => [lot, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`لات رنگرزی ${lot.lotCode} ثبت شد.`);
            }}
            onCycleDyeLotStatus={(id, status) => {
              if (!requirePermission('canEditInventory', 'تغییر وضعیت کنترل کیفیت لات')) return;
              setDyeLots((prev) =>
                prev.map((d) => (d.id === id ? { ...d, qualityStatus: status } : d))
              );
              showToast(`وضعیت QC لات رنگ به «${status}» تغییر یافت.`);
            }}
            warehouseSlips={warehouseSlips}
            onAddWarehouseSlip={(slip) => {
              if (!requirePermission('canEditInventory', 'صدور حواله انبار')) return;
              setWarehouseSlips((prev) => [slip, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`حواله ${slip.slipNumber} صادر شد.`);
            }}
            onToggleSlipStatus={(id) => {
              if (!requirePermission('canEditInventory', 'تغییر وضعیت حواله انبار')) return;
              setWarehouseSlips((prev) =>
                prev.map((s) =>
                  s.id === id
                    ? { ...s, status: s.status === 'صادر شده' ? 'تحویل مشتری' : 'صادر شده' }
                    : s
                )
              );
            }}
            bomFormulas={bomFormulas}
            onAddBomFormula={(bom) => {
              if (!requirePermission('canEditInventory', 'ثبت فرمول ساخت')) return;
              setBomFormulas((prev) => [bom, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`فرمول ساخت «${bom.outputName}» ثبت شد.`);
            }}
            installments={installments}
            onAddInstallmentPlan={(plan) => {
              if (!requirePermission('canManageTreasury', 'ثبت قرارداد اقساط')) return;
              setInstallments((prev) => [plan, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد اقساط ${plan.contractNumber} ثبت شد.`);
            }}
            onCollectInstallment={(id) => {
              if (!requirePermission('canManageTreasury', 'وصول قسط قرارداد')) return;
              setInstallments((prev) =>
                prev.map((ins) =>
                  ins.id === id
                    ? { ...ins, paidCount: Math.min(ins.installmentsCount, ins.paidCount + 1) }
                    : ins
                )
              );
              playAudioCue('success', audioEnabled);
              showToast('قسط فروش مشتری وصول و در قرارداد ثبت شد.');
            }}
            onPrintSampleInvoice={() => {
              if (invoices[0]) setPrintTarget({ invoice: invoices[0] });
            }}
            onNotify={showToast}
          />
        )}
      </main>

      <FloatingBottomActions
        onOpenAi={() => setAiAssistantOpen(true)}
        canCreateInvoice={userPrefs.permissions.canIssueInvoice}
        canCreateJournal={userPrefs.permissions.canCreateVoucher}
        canCreateParty={userPrefs.permissions.canIssueInvoice}
        onOpenNewInvoice={() => {
          if (!requirePermission('canIssueInvoice', 'صدور فاکتور جدید')) return;
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('sale');
          setInvoiceComposerSignal((v) => v + 1);
        }}
        onOpenNewJournal={() => {
          if (!requirePermission('canCreateVoucher', 'ایجاد سند حسابداری')) return;
          setJournalPrefill(null);
          setNewJournalModalOpen(true);
        }}
        onOpenParties={() => {
          if (!requirePermission('canIssueInvoice', 'ایجاد طرف‌حساب')) return;
          setActiveTab('parties');
        }}
      />

      {/* Modals & Drawers */}
      <AiAssistantModal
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
          setInvoices((prev) => [inv, ...prev]);
          appendAudit('صدور فاکتور با دستیار هوشمند', 'دستیار هوشمند', `${inv.invoiceNumber} - ${inv.partyName}`);
          playAudioCue('success', audioEnabled);
          showToast(`فاکتور ${inv.invoiceNumber} از طریق دستیار هوشمند ثبت شد.`);
        }}
        onCreateJournalFromAi={(entry) => {
          setJournals((prev) => [entry, ...prev]);
          appendAudit('ثبت سند با دستیار هوشمند', 'دستیار هوشمند', `${entry.docNumber} - ${entry.description}`);
          playAudioCue('success', audioEnabled);
          showToast(`سند ${entry.docNumber} توسط دستیار هوشمند ثبت شد.`);
        }}
        onNotify={showToast}
      />

      <PeriodCloseModal
        open={periodCloseOpen}
        onClose={() => setPeriodCloseOpen(false)}
        onNavigate={(tab) => handleSelectTab(tab)}
        fiscalYear={company.fiscalYear}
        currencyUnit={userPrefs.currencyUnit}
        journals={journals}
        accounts={accounts}
        invoices={invoices}
        inventory={inventory}
        cheques={cheques}
        isPeriodLocked={lockedFiscalYears.includes(normalizeDigitsToAscii(company.fiscalYear))}
        onLockPeriod={lockCurrentFiscalYear}
      />

      <CashShiftCloseModal
        open={cashShiftCloseOpen}
        onClose={() => setCashShiftCloseOpen(false)}
        accounts={accounts}
        journals={journals}
        invoices={invoices}
        operatorName={userPrefs.displayName}
        currencyUnit={userPrefs.currencyUnit}
        onCreateJournal={(entry) => {
          setJournals((prev) => [entry, ...prev]);
          appendAudit('ثبت سند تعدیل بستن شیفت صندوق', 'خزانه و صندوق', `${entry.docNumber}: ${entry.description}`);
          playAudioCue('success', audioEnabled);
        }}
        onAudit={(action, details) => appendAudit(action, 'خزانه و صندوق', details)}
        onNotify={showToast}
      />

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
        existingJournals={journals}
        nextSeq={journals.length + 1}
        onClose={() => setNewJournalModalOpen(false)}
        onCreate={(entry) => {
          if (!requirePermission('canCreateVoucher', 'ثبت سند حسابداری')) return;
          setJournals((prev) => [entry, ...prev]);
          appendAudit('ثبت سند جدید', 'اسناد', `${entry.docNumber}: ${entry.description}`);
          playAudioCue('success', audioEnabled);
          showToast(`سند ${entry.docNumber} ثبت شد.`);
        }}
      />

      <BankReconcileModal
        open={reconcileOpen}
        transactions={bankTxs}
        currencyUnit={userPrefs.currencyUnit}
        onReconcile={(id) => {
          if (!requirePermission('canManageTreasury', 'تطبیق تراکنش بانکی')) return;
          setBankTxs((prev) =>
            prev.map((bt) =>
              bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: 'DOC-1404-0529' } : bt
            )
          );
          playAudioCue('success', audioEnabled);
          showToast('تراکنش بانکی با دفتر کل تطبیق داده شد.');
        }}
        onAddBankTx={(tx) => {
          if (!requirePermission('canManageTreasury', 'ثبت تراکنش بانکی')) return;
          setBankTxs((prev) => [tx, ...prev]);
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
        onRestoreSnapshot={(snap) => {
          if (requirePermission('canManageSettings', 'بازیابی نسخه در ماشین زمان')) handleRestoreSnapshot(snap);
        }}
        onDeleteSnapshot={(id) => {
          if (requirePermission('canDeleteRecords', 'حذف نسخه در ماشین زمان')) handleDeleteSnapshot(id);
        }}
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
        isOnline={isOnline}
        onRetryAll={() => {
          if (!isOnline) {
            showToast('دستگاه آفلاین است؛ موارد در صف باقی می‌مانند و هیچ موردی همگام‌شده علامت نمی‌خورد.');
            return;
          }
          setOfflineQueue((prev) =>
            prev.map((q) =>
              q.status === 'pending' ? { ...q, lastCheckedAt: new Date().toISOString() } : q
            )
          );
          showToast('اتصال اینترنت بررسی شد؛ سرویس انتقال بین دستگاه‌ها هنوز پیکربندی نشده است. موارد در صف باقی ماندند.');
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
        onResolve={(id, resolution) => {
          setOfflineQueue((prev) => resolveOfflineConflict(prev, id, resolution));
          setConflictItemTarget(null);
          appendAudit('رفع تداخل همگام‌سازی آفلاین', 'P2P / آفلاین', `آیتم ${id} (${resolution})`);
          playAudioCue('success', audioEnabled);
          showToast('تصمیم رفع تداخل ثبت شد؛ تا دریافت تأیید از سرویس همگام‌سازی، مورد در صف باقی می‌ماند.');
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
        onQuickCreateJournal={(entry) => {
          if (!requirePermission('canCreateVoucher', 'ثبت سند سریع')) return;
          setJournals((prev) => [entry, ...prev]);
          playAudioCue('success', audioEnabled);
          showToast(`سند سریع ${entry.docNumber} ثبت شد.`);
        }}
        onQuickCreateCheque={(chk) => {
          if (!requirePermission('canManageTreasury', 'ثبت چک سریع')) return;
          setCheques((prev) => [chk, ...prev]);
          playAudioCue('success', audioEnabled);
          showToast(`چک ${chk.chequeNumber} ثبت شد.`);
        }}
        onClose={() => setMobileQuickEntryOpen(false)}
        onNotify={showToast}
      />

      <SettingsModal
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
        allowRoleManagement={false}
        operators={operators}
        onAddOperator={(_op) => showToast('ثبت کاربر جدید غیرفعال است؛ فقط سه دستگاه ثابت مجاز هستند.')}
        onSwitchOperator={handleSwitchOperator}
        onToggleOperatorActive={(_id) => showToast('مدیریت اپراتورها در حالت سه‌دستگاهی غیرفعال است.')}
        userPrefs={userPrefs}
        onUpdateUserPrefs={(next) => {
          if (JSON.stringify(next.permissions) !== JSON.stringify(userPrefs.permissions) &&
              !requirePermission('canManageSettings', 'تغییر مجوزهای کاربر')) return;
          setUserPrefs({ ...next, permissions: { ...RBAC_ROLE_PRESETS.cfo } });
        }}
        company={company}
        onUpdateCompany={(next) => {
          if (requirePermission('canManageSettings', 'تغییر تنظیمات شرکت')) setCompany(next);
        }}
        invoiceSettings={invoiceSettings}
        onUpdateInvoiceSettings={(next) => {
          if (requirePermission('canManageSettings', 'تغییر تنظیمات فاکتور')) setInvoiceSettings(next);
        }}
        snapshots={snapshots}
        onCreateSnapshot={handleCreateSnapshot}
        onRestoreSnapshot={(snap) => {
          if (requirePermission('canManageSettings', 'بازیابی نسخه پشتیبان')) handleRestoreSnapshot(snap);
        }}
        onDeleteSnapshot={(id) => {
          if (requirePermission('canDeleteRecords', 'حذف نقطه بازیابی')) handleDeleteSnapshot(id);
        }}
        onImportBackup={(json) => {
          if (requirePermission('canManageSettings', 'بازیابی فایل پشتیبان')) handleImportBackup(json);
        }}
        onSelectiveReset={(scope) => {
          if (requirePermission('canManageSettings', 'بازنشانی انتخابی داده‌ها')) handleSelectiveReset(scope);
        }}
        onResetDemo={() => {
          if (requirePermission('canDeleteRecords', 'بازنشانی کامل داده‌های برنامه')) handleResetDemo();
        }}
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
      />

      <PrintPreviewModal
        invoice={printTarget?.invoice}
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
      />

      <SendToCustomerModal
        invoice={sendCustomerInvoice}
        company={company}
        currencyUnit={userPrefs.currencyUnit}
        onClose={() => setSendCustomerInvoice(null)}
        onMarkSent={(invoiceId, channelLabel) => {
          setInvoices((prev) =>
            prev.map((inv) =>
              inv.id === invoiceId
                ? {
                    ...inv,
                    status: inv.status === 'پیش‌نویس' ? 'ارسال شده' : inv.status,
                    sentAt: getTodayShamsi(),
                    sentVia: channelLabel,
                  }
                : inv
            )
          );
          appendAudit('ارسال فاکتور به مشتری', 'فاکتورها', `فاکتور از طریق ${channelLabel} ارسال شد.`);
          playAudioCue('success', audioEnabled);
        }}
        onNotify={showToast}
      />

      <SessionLockModal
        locked={sessionLocked}
        requiredPin={userPrefs.sessionPin}
        userName={userPrefs.displayName}
        onUnlock={() => {
          const legacyPin = userPrefs.sessionPin;
          setSessionLocked(false);
          if (legacyPin && !isHashedSessionPin(legacyPin)) {
            void hashSessionPin(legacyPin)
              .then((hashedPin) => setUserPrefs((prev) => (
                prev.sessionPin === legacyPin ? { ...prev, sessionPin: hashedPin } : prev
              )))
              .catch(() => showToast('مهاجرت امن PIN قدیمی انجام نشد؛ آن را از تنظیمات دوباره ثبت کنید.'));
          }
        }}
      />

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 end-4 z-[90] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[12px] font-semibold shadow-xl no-print flex items-center gap-3"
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
