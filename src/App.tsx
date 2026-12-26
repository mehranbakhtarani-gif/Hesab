import { Icon } from './ui/components/Icon';
import { OfflineIndicator } from './ui/components/OfflineIndicator';
import { FirstTimeDeviceModal } from './ui/components/FirstTimeDeviceModal';
import { AiAssistantModal } from './ui/components/AiAssistantModal';
import { AssetsWorkspace } from './ui/pages/AssetsWorkspace';
import { BackgroundScene } from './ui/components/BackgroundScene';
import { DesktopSidebar } from './ui/components/DesktopSidebar';
import { ExtraModulesWorkspace } from './ui/pages/ExtraModulesWorkspace';
import {
  AccountDrawer,
  AuditLogModal,
  BankReconcileModal,
  CalculatorModal,
  NewJournalModal,
  QuickSearchModal,
  SessionLockModal,
} from './ui/components/GlobalModals';
import { HeaderBar } from './ui/components/HeaderBar';
import { InventoryWorkspace } from './ui/pages/InventoryWorkspace';
import { InvoicesWorkspace } from './ui/pages/InvoicesWorkspace';
import { LedgerWorkspace } from './ui/pages/LedgerWorkspace';
import { OperationsWorkspaces } from './ui/pages/OperationsWorkspaces';
import { OverviewWorkspace } from './ui/pages/OverviewWorkspace';
import { FloatingBottomActions } from './ui/components/FloatingBottomActions';
import {
  AccountingActionPaletteModal,
  OfflineQueueMonitorDrawer,
  OfflineSmartGuideDrawer,
  SyncConflictResolutionModal,
} from './ui/components/ParityOverlays';
import { PartiesWorkspace } from './ui/pages/PartiesWorkspace';
import { PrintPreviewModal } from './ui/components/PrintPreviewModal';
import { ReportsWorkspace } from './ui/pages/ReportsWorkspace';
import { SendToCustomerModal } from './ui/components/SendToCustomerModal';
import { SettingsModal } from './ui/components/SettingsModal';
import {
  MobileQuickEntryModal,
  OnboardingTourModal,
  ShortcutHelpModal,
  SystemHealthModal,
  TimeMachineModal,
} from './ui/components/UtilityModals';
import { useAccountingApp } from './hooks/useAccountingApp';
import {
  generateNextInvoiceNumber,
  getTodayShamsi,
  toPersianDigits,
} from './core/domain/accountingData';
import {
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
  buildInvoiceSettlementJournal,
  buildInvoiceVoidReversalJournal,
  buildLoanInstallmentJournal,
  buildPayrollRunJournal,
  buildPettyCashJournal,
  buildRecurringVoucherJournal,
  buildSubcontractFeeJournal,
  clearImportDossierToFifo,
  computeFiscalYearClosing,
  executeBomProductionRun,
  reconcileInventoryValuesFromFifo,
  upgradeLegacySingleLineJournals,
} from './core/domain/accountingCore';
import {
  generateNextDocNumber,
  type UndoPayload,
} from './core/services/appHelpers';
import {
  isTabAllowedForRole,
  playAudioCue,
  PRIMARY_NAV_ITEMS,
  SECONDARY_NAV_ITEMS,
} from './core/services/enterpriseEngines';
import { resolveOfflineConflict } from './core/services/parityEngines';
import {
  STORAGE_KEYS,
} from './core/storage/localStorage';
import type {
  ForeignCurrencyCode,
  InvoiceRecord,
  InvoiceStatus,
  JournalEntry,
} from './core/domain/types';

export default function App() {
  const {
    accounts,
    actionPaletteOpen,
    activeTab,
    aiAssistantOpen,
    aiModels,
    appendAudit,
    assets,
    audioEnabled,
    auditLogOpen,
    auditLogs,
    bankLoans,
    bankTxs,
    bomFormulas,
    calculatorOpen,
    cheques,
    compactHeaderNav,
    company,
    conflictItemTarget,
    costCenters,
    currencies,
    deferredPwaPrompt,
    dyeLots,
    editingJournal,
    employees,
    fifoLayers,
    fontScale,
    fullWidthMode,
    handleChangeRole,
    handleCreateSnapshot,
    handleCycleThemeMode,
    handleDeleteSnapshot,
    handleFinalizeAllDrafts,
    handleImportBackup,
    handlePerformUndo,
    handleRenumberJournals,
    handleResetDemo,
    handleRestoreSnapshot,
    handleReverseJournal,
    handleRunShortcutAction,
    handleSelectTab,
    handleSelectiveReset,
    handleSwitchOperator,
    handleUpdateJournal,
    highContrast,
    importDossiers,
    installments,
    inventory,
    invoiceComposerSignal,
    invoiceComposerTypeSignal,
    invoiceSettings,
    invoices,
    isOnline,
    issueInvoiceWithAccounting,
    journalPrefill,
    journals,
    lastUndo,
    mobileQuickEntryOpen,
    movements,
    navLayoutMode,
    newJournalModalOpen,
    notifications,
    offlineGuideOpen,
    offlineQueue,
    offlineQueueOpen,
    onboardingOpen,
    operators,
    parties,
    pettyCash,
    pinnedInvoices,
    pinnedModules,
    printTarget,
    quickSearchOpen,
    recentTabs,
    reconcileOpen,
    recordOfflineMutationAndBroadcast,
    recurringVouchers,
    role,
    runMeshRelaySyncRound,
    savedFilterPresets,
    selectedAccount,
    selectedModelId,
    sendCustomerInvoice,
    sessionLocked,
    setAccounts,
    setActionPaletteOpen,
    setActiveTab,
    setAiAssistantOpen,
    setAiModels,
    setAssets,
    setAuditLogOpen,
    setBankLoans,
    setBankTxs,
    setBomFormulas,
    setCalculatorOpen,
    setCheques,
    setCompactHeaderNav,
    setCompany,
    setConflictItemTarget,
    setCostCenters,
    setCurrencies,
    setDeferredPwaPrompt,
    setDyeLots,
    setEditingJournal,
    setEmployees,
    setFifoLayers,
    setFontScale,
    setHighContrast,
    setImportDossiers,
    setInstallments,
    setInventory,
    setInvoiceComposerSignal,
    setInvoiceComposerTypeSignal,
    setInvoiceSettings,
    setInvoices,
    setJournalPrefill,
    setJournals,
    setMobileQuickEntryOpen,
    setMovements,
    setNewJournalModalOpen,
    setNotifications,
    setOfflineGuideOpen,
    setOfflineQueue,
    setOfflineQueueOpen,
    setOnboardingOpen,
    setOperators,
    setParties,
    setPettyCash,
    setPinnedInvoices,
    setPrintTarget,
    setQuickSearchOpen,
    setRecentTabs,
    setReconcileOpen,
    setRecurringVouchers,
    setSavedFilterPresets,
    setSelectedAccount,
    setSendCustomerInvoice,
    setSessionLocked,
    setSettingsInitialTab,
    setSettingsModalOpen,
    setShortcutHelpOpen,
    setSubcontractJobs,
    setSystemHealthOpen,
    setThemeMode,
    setTimeMachineOpen,
    setUserPrefs,
    setVoucherTemplates,
    setWarehouseSlips,
    setZenTableMode,
    settingsInitialTab,
    settingsModalOpen,
    shortcutHelpOpen,
    showToast,
    sidebarBadges,
    sidebarPinned,
    snapshots,
    subcontractJobs,
    systemHealthOpen,
    themeMode,
    timeMachineOpen,
    toastMsg,
    toggleFullWidthMode,
    toggleNavLayoutMode,
    togglePinModule,
    toggleSidebarPinned,
    userPrefs,
    voucherTemplates,
    warehouseSlips,
    zenTableMode,
  } = useAccountingApp();

  return (
    <div
      dir="rtl"
      className={`relative min-h-screen w-full overflow-x-clip flex flex-col justify-between bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface ${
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
          <Icon name="fullscreen" className="w-[16px] h-[16px]" />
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
                    <Icon name={meta.icon} className="w-[13px] h-[13px]" aria-hidden="true" />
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
                    <Icon name={isPinnedMod ? 'star' : 'star_outline'} className="w-[12px] h-[12px]" />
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
            onAddTemplate={(tpl) => {
              setVoucherTemplates((prev) => [tpl, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`الگوی سند «${tpl.label}» ذخیره شد.`);
            }}
            onDeleteTemplate={(id) => {
              setVoucherTemplates((prev) => prev.filter((t) => t.id !== id));
              showToast('الگوی سند حذف شد.');
            }}
            onFinalizeJournal={(id) => {
              const undoSnap: UndoPayload = { label: 'قطعی‌سازی سند', journals, invoices, cheques };
              setJournals((prev) =>
                prev.map((j) => (j.id === id ? { ...j, status: 'قطعی' } : j))
              );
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
            onBulkImportJournals={(entries) => {
              if (!userPrefs.permissions.canCreateVoucher) {
                showToast('شما مجوز ورود گروهی اسناد حسابداری را ندارید.');
                return;
              }
              const undoSnap: UndoPayload = { label: 'ورود گروهی اسناد', journals, invoices, cheques };
              const nextJ = [...entries, ...journals];
              setJournals(nextJ);
              appendAudit('ورود گروهی اکسل/CSV اسناد', 'اسناد', `${toPersianDigits(entries.length)} سند وارد شد.`);
              recordOfflineMutationAndBroadcast(
                'journals',
                'ورود گروهی اسناد حسابداری',
                `${toPersianDigits(entries.length)} سند`,
                STORAGE_KEYS.journals,
                nextJ
              );
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(entries.length)} سند حسابداری با موفقیت وارد شد.`, undoSnap);
            }}
          />
        )}

        {activeTab === 'invoices' && (
          <InvoicesWorkspace
            invoices={invoices}
            inventory={inventory}
            parties={parties}
            costCenters={costCenters}
            currencies={currencies}
            company={company}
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
            onNotify={showToast}
            onAddInvoice={(inv) => issueInvoiceWithAccounting(inv)}
            onUpdateInvoiceStatus={(id, status) => {
              const target = invoices.find((inv) => inv.id === id);
              const undoSnap: UndoPayload = {
                label: `تغییر وضعیت فاکتور به ${status}`,
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              setInvoices((prev) =>
                prev.map((inv) =>
                  inv.id === id
                    ? {
                        ...inv,
                        status,
                        paidAmount: status === 'تسویه شده' ? inv.amount : inv.paidAmount,
                        creditAmount: status === 'تسویه شده' ? 0 : inv.creditAmount,
                      }
                    : inv
                )
              );
              if (target) {
                const docNum = generateNextDocNumber(journals);
                if (status === 'تسویه شده' && target.creditAmount > 0) {
                  const stl = buildInvoiceSettlementJournal({
                    invoice: target,
                    cashIrr: 0,
                    bankIrr: target.creditAmount,
                    chequeIrr: 0,
                    docNumber: docNum,
                  });
                  if (stl) setJournals((prev) => [stl, ...prev]);
                } else if (status === 'ابطال‌شده' && target.status !== 'ابطال‌شده') {
                  const rev = buildInvoiceVoidReversalJournal({
                    invoice: target,
                    docNumber: docNum,
                  });
                  if (rev) setJournals((prev) => [rev, ...prev]);
                }
              }
              appendAudit('تغییر وضعیت فاکتور', 'فاکتورها', `وضعیت فاکتور ${id} به ${status} تغییر یافت.`);
              playAudioCue('click', audioEnabled);
              showToast(`وضعیت فاکتور به «${status}» به‌روزرسانی شد.`, undoSnap);
            }}
            onBulkUpdateStatus={(ids, status: InvoiceStatus) => {
              const undoSnap: UndoPayload = { label: `تغییر وضعیت گروهی فاکتورها`, journals, invoices, cheques };
              const idSet = new Set(ids);
              const targets = invoices.filter((inv) => idSet.has(inv.id));
              setInvoices((prev) =>
                prev.map((inv) =>
                  idSet.has(inv.id)
                    ? {
                        ...inv,
                        status,
                        paidAmount: status === 'تسویه شده' ? inv.amount : inv.paidAmount,
                        creditAmount: status === 'تسویه شده' ? 0 : inv.creditAmount,
                      }
                    : inv
                )
              );
              const newEntries: JournalEntry[] = [];
              let seqOffset = 0;
              if (status === 'تسویه شده' || status === 'ابطال‌شده') {
                for (const inv of targets) {
                  const docNum = generateNextDocNumber(journals, seqOffset);
                  if (status === 'تسویه شده' && inv.creditAmount > 0) {
                    const stl = buildInvoiceSettlementJournal({
                      invoice: inv,
                      cashIrr: 0,
                      bankIrr: inv.creditAmount,
                      chequeIrr: 0,
                      docNumber: docNum,
                    });
                    if (stl) {
                      newEntries.push(stl);
                      seqOffset += 1;
                    }
                  } else if (status === 'ابطال‌شده' && inv.status !== 'ابطال‌شده') {
                    const rev = buildInvoiceVoidReversalJournal({
                      invoice: inv,
                      docNumber: docNum,
                    });
                    if (rev) {
                      newEntries.push(rev);
                      seqOffset += 1;
                    }
                  }
                }
                if (newEntries.length > 0) {
                  setJournals((prev) => [...newEntries, ...prev]);
                }
              }
              appendAudit(
                'تغییر وضعیت گروهی فاکتورها',
                'فاکتورها',
                `${toPersianDigits(ids.length)} فاکتور به ${status}${newEntries.length > 0 ? ` (${toPersianDigits(newEntries.length)} سند خودکار)` : ''}`
              );
              playAudioCue('success', audioEnabled);
              showToast(
                newEntries.length > 0
                  ? `وضعیت ${toPersianDigits(ids.length)} فاکتور تغییر یافت و ${toPersianDigits(newEntries.length)} سند خودکار صادر شد.`
                  : `وضعیت ${toPersianDigits(ids.length)} فاکتور به «${status}» تغییر یافت.`,
                undoSnap
              );
            }}
            onMixedSettleInvoice={(id, cashIrr, bankIrr, chequeIrr) => {
              const target = invoices.find((inv) => inv.id === id);
              const undoSnap: UndoPayload = { label: 'تسویه ترکیبی فاکتور', journals, invoices, cheques };
              const totalPaidNow = cashIrr + bankIrr + chequeIrr;
              const settledNum = target?.invoiceNumber || '';
              const settledParty = target?.partyName || '';
              setInvoices((prev) =>
                prev.map((inv) => {
                  if (inv.id !== id) return inv;
                  const newPaid = Math.min(inv.amount, inv.paidAmount + totalPaidNow);
                  const newCredit = Math.max(0, inv.amount - newPaid);
                  return {
                    ...inv,
                    paidAmount: newPaid,
                    creditAmount: newCredit,
                    status: newCredit === 0 ? 'تسویه شده' : 'تایید شده',
                  };
                })
              );
              if (target && totalPaidNow > 0) {
                const stl = buildInvoiceSettlementJournal({
                  invoice: target,
                  cashIrr,
                  bankIrr,
                  chequeIrr,
                  docNumber: generateNextDocNumber(journals),
                });
                if (stl) setJournals((prev) => [stl, ...prev]);
              }
              if (chequeIrr > 0) {
                setCheques((prev) => [
                  {
                    id: `chk-mix-${Date.now()}`,
                    chequeNumber: `CHK-${String(Date.now()).slice(-5)}`,
                    party: settledParty || 'مشتری',
                    bank: 'بانک ملت',
                    dueDate: getTodayShamsi(),
                    amount: chequeIrr,
                    type: 'دریافتنی',
                    status: 'در جریان',
                  },
                  ...prev,
                ]);
              }
              appendAudit('تسویه ترکیبی (F9)', 'فاکتورها', `${settledNum} به مبلغ ${totalPaidNow} ریال`);
              playAudioCue('success', audioEnabled);
              showToast(`تسویه ترکیبی و سند خزانه برای ${settledNum || 'فاکتور'} ثبت شد.`, undoSnap);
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
            onCreateCorrectiveInvoice={(inv) => {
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
              setSettingsInitialTab('invoice');
              setSettingsModalOpen(true);
            }}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryWorkspace
            items={inventory}
            movements={movements}
            fifoLayers={fifoLayers}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            onAddMovement={({ itemId, type, qty, cartons, bobbins, targetWarehouse, unitCost, referenceDoc, source }) => {
              const target = inventory.find((i) => i.id === itemId);
              if (!target) return;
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
              setInventory(nextInv);
              setFifoLayers(fifoRes.nextFifoLayers);
              setMovements((prev) => [fifoRes.movement, ...prev]);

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
                if (varJournal) {
                  setJournals((prev) => [varJournal!, ...prev]);
                }
              }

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
                nextInv
              );
              playAudioCue('success', audioEnabled);
              showToast(
                varJournal
                  ? `مغایرت انبارگردانی در لایه‌های FIFO اعمال و سند ${varJournal.docNumber} صادر شد.`
                  : `سند ${type} انبار در کاردکس FIFO ثبت شد.`,
                undoSnap
              );
            }}
            onUpsertItem={(item) => {
              setInventory((prev) => {
                const exists = prev.some((x) => x.id === item.id);
                return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
              });
              appendAudit('ثبت/ویرایش کالا', 'انبار FIFO', `${item.sku} - ${item.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مشخصات کالای «${item.name}» ذخیره شد.`);
            }}
            onBulkImportItems={(newItems) => {
              setInventory((prev) => [...newItems, ...prev]);
              appendAudit('ورود گروهی CSV انبار', 'انبار FIFO', `${toPersianDigits(newItems.length)} کالا وارد شد.`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(newItems.length)} کالا از فایل CSV به انبار اضافه شد.`);
            }}
            onBulkAdjustPrices={(pctDelta, category) => {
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
            invoices={invoices}
            bankTxs={bankTxs}
            assets={assets}
            currencies={currencies}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            onUpdateChequeStatus={(id, status) => {
              const target = cheques.find((c) => c.id === id);
              const undoSnap: UndoPayload = { label: `تغییر وضعیت چک به ${status}`, journals, invoices, cheques };
              setCheques((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
              if (target && target.status !== status) {
                const chkJournal = buildChequeLifecycleJournal({
                  cheque: target,
                  nextStatus: status,
                  docNumber: generateNextDocNumber(journals),
                });
                if (chkJournal) setJournals((prev) => [chkJournal, ...prev]);
              }
              playAudioCue('click', audioEnabled);
              showToast(`وضعیت چک به «${status}» تغییر یافت و سند خزانه ثبت شد.`, undoSnap);
            }}
            onAddCheque={(chk) => {
              setCheques((prev) => [chk, ...prev]);
              appendAudit('ثبت چک صیادی', 'خزانه و چک‌ها', `${chk.chequeNumber} - ${chk.party}`);
              playAudioCue('success', audioEnabled);
              showToast(`چک صیادی ${chk.chequeNumber} ثبت شد.`);
            }}
            onUpdateCheque={(chk) => {
              setCheques((prev) => prev.map((c) => (c.id === chk.id ? chk : c)));
              appendAudit('ویرایش مشخصات چک', 'خزانه و چک‌ها', `${chk.chequeNumber} - ${chk.party}`);
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات چک ${chk.chequeNumber} به‌روزرسانی شد.`);
            }}
            onBatchAddCheques={(list) => {
              setCheques((prev) => [...list, ...prev]);
              appendAudit('ورود دسته‌ای چک', 'خزانه و چک‌ها', `${toPersianDigits(list.length)} فقره چک`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(list.length)} فقره چک به خزانه اضافه شد.`);
            }}
            onAddBankTx={(tx) => {
              setBankTxs((prev) => [tx, ...prev]);
              appendAudit('ثبت گردش بانکی', 'خزانه', `${tx.bankName} - ${tx.description}`);
              playAudioCue('success', audioEnabled);
              showToast('تراکنش بانکی در لیست تطبیق ثبت شد.');
            }}
            onFundTransfer={(fromAcc, toAcc, amountIrr, note) => {
              const undoSnap: UndoPayload = { label: 'انتقال وجه بین‌حسابی', journals, invoices, cheques };
              const docNum = generateNextDocNumber(journals);
              const trJournal = buildFundTransferJournal({
                fromAccountName: fromAcc,
                toAccountName: toAcc,
                amountIrr,
                note,
                docNumber: docNum,
              });
              setJournals((prev) => [trJournal, ...prev]);
              appendAudit('انتقال وجه بین‌حسابی', 'خزانه', `${fromAcc} ← ${toAcc} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`انتقال وجه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
            }}
            onRunMonthlyDepreciation={() => {
              const { journal, monthlyByAssetId } = buildDepreciationJournal({
                assets,
                docNumber: generateNextDocNumber(journals),
              });
              setAssets((prev) =>
                prev.map((a) => {
                  const inc = monthlyByAssetId[a.id] ?? 0;
                  return inc > 0
                    ? { ...a, accumulatedDepreciation: Math.min(a.cost, a.accumulatedDepreciation + inc) }
                    : a;
                })
              );
              if (journal) setJournals((prev) => [journal, ...prev]);
              appendAudit('محاسبه استهلاک ماهانه', 'دارایی‌های ثابت', journal ? `سند استهلاک ${journal.docNumber} ثبت شد.` : 'دارایی قابل استهلاک باقی نمانده است.');
              playAudioCue('success', audioEnabled);
              showToast(
                journal
                  ? `استهلاک ماه جاری محاسبه و سند ${journal.docNumber} در دفتر کل ثبت شد.`
                  : 'دارایی فعال قابل استهلاک یافت نشد.'
              );
            }}
            onUpdateCurrencyRate={(code: ForeignCurrencyCode, newRate: number) => {
              setCurrencies((prev) =>
                prev.map((c) =>
                  c.code === code ? { ...c, rateToIrr: newRate, updatedAt: getTodayShamsi() } : c
                )
              );
              playAudioCue('click', audioEnabled);
            }}
            onOpenReconcile={() => setReconcileOpen(true)}
            companyName={company.companyName}
            onDisposeAsset={({ assetId, disposalKind, proceedsIrr }) => {
              const target = assets.find((a) => a.id === assetId);
              if (!target || target.status === 'خارج از رده') return;
              const docNumber = generateNextDocNumber(journals);
              const { journal, gainLossIrr } = buildAssetDisposalJournal({
                asset: target,
                disposalKind,
                proceedsIrr,
                docNumber,
              });
              setJournals((prev) => [journal, ...prev]);
              setAssets((prev) =>
                prev.map((a) =>
                  a.id === assetId
                    ? { ...a, status: 'خارج از رده', accumulatedDepreciation: a.cost }
                    : a
                )
              );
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
            onAddParty={(party) => {
              setParties((prev) => [party, ...prev]);
              appendAudit('تعریف طرف‌حساب جدید', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`طرف‌حساب «${party.name}» ثبت شد.`);
            }}
            onUpdateParty={(party) => {
              setParties((prev) => prev.map((p) => (p.id === party.id ? party : p)));
              appendAudit('ویرایش طرف‌حساب', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات «${party.name}» به‌روزرسانی شد.`);
            }}
            onBulkImportParties={(list) => {
              setParties((prev) => [...list, ...prev]);
              appendAudit('ورود گروهی اکسل/CSV طرف‌حساب‌ها', 'طرف‌حساب‌ها', `${toPersianDigits(list.length)} طرف‌حساب وارد شد.`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(list.length)} طرف‌حساب با موفقیت وارد شد.`);
            }}
            onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
            onSettleBroker={(brokerName, amountIrr) => {
              const docNumber = generateNextDocNumber(journals);
              const j = buildCommissionSettlementJournal({
                brokerName,
                amountIrr,
                ratePct: 2,
                docNumber,
              });
              setJournals((prev) => [j, ...prev]);
              appendAudit(
                'تسویه پورسانت واسطه / بازاریاب',
                'طرف‌حساب‌ها',
                `${brokerName} · ${docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`
              );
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
            cheques={cheques}
            assets={assets}
            parties={parties}
            accounts={accounts}
            employees={employees}
            fifoLayers={fifoLayers}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onSettleCommission={({ brokerName, amountIrr, ratePct }) => {
              const j = buildCommissionSettlementJournal({
                brokerName,
                amountIrr,
                ratePct,
                docNumber: generateNextDocNumber(journals),
              });
              setJournals((prev) => [j, ...prev]);
              appendAudit(
                'تسویه پورسانت واسطه / بازاریاب',
                'کمیسیون‌ها',
                `${brokerName} · ${j.docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`
              );
              playAudioCue('success', audioEnabled);
              showToast(`سند تسویه پورسانت ${brokerName} (${j.docNumber}) در دفتر روزنامه ثبت شد.`);
            }}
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
              setAccounts((prev) => [...prev, node]);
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
            onAddEmployee={(emp) => {
              setEmployees((prev) => [...prev, emp]);
              appendAudit('استخدام / تعریف پرسنل', 'حقوق و دستمزد', emp.fullName);
              playAudioCue('success', audioEnabled);
              showToast(`پرسنل جدید «${emp.fullName}» ثبت شد.`);
            }}
            onPostPayrollRun={() => {
              const payJournal = buildPayrollRunJournal({
                employees,
                docNumber: generateNextDocNumber(journals),
              });
              if (!payJournal) {
                showToast('پرسنل فعالی برای صدور سند حقوق یافت نشد.');
                return;
              }
              setJournals((prev) => [payJournal, ...prev]);
              appendAudit('صدور سند حقوق و دستمزد', 'حقوق و دستمزد', `${payJournal.docNumber} — ${payJournal.debit.toLocaleString('en-US')} ریال`);
              playAudioCue('success', audioEnabled);
              showToast(`سند حقوق و بیمه ${payJournal.docNumber} در دفتر روزنامه ثبت شد.`);
            }}
            costCenters={costCenters}
            onAddCostCenter={(cc) => {
              setCostCenters((prev) => [...prev, cc]);
              appendAudit('تعریف مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${cc.name}» ثبت شد.`);
            }}
            onUpdateCostCenter={(cc) => {
              setCostCenters((prev) => prev.map((item) => (item.id === cc.id ? cc : item)));
              appendAudit('ویرایش مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${cc.name}» به‌روزرسانی شد.`);
            }}
            onDeleteCostCenter={(id) => {
              const target = costCenters.find((c) => c.id === id);
              setCostCenters((prev) => prev.filter((item) => item.id !== id));
              if (target) {
                appendAudit('حذف مرکز هزینه', 'مراکز هزینه و بودجه', `${target.code} — ${target.name}`);
                showToast(`مرکز هزینه «${target.name}» حذف شد.`);
              }
              playAudioCue('click', audioEnabled);
            }}
            importDossiers={importDossiers}
            defaultFxRate={currencies.find((c) => c.code === 'USD')?.rateToIrr ?? 685_000}
            onAddImportDossier={(dossier) => {
              setImportDossiers((prev) => [dossier, ...prev]);
              appendAudit('ثبت پرونده کوتاژ گمرکی', 'بازرگانی', dossier.cotageNumber);
              playAudioCue('success', audioEnabled);
              showToast(`پرونده وارداتی ${dossier.cotageNumber} ثبت شد.`);
            }}
            onClearImportDossier={({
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
              setImportDossiers((prev) =>
                prev.map((d) => (d.id === dossierId ? res.updatedDossier : d))
              );
              setInventory(res.nextInventory);
              setFifoLayers(res.nextFifoLayers);
              setMovements((prev) => [res.movement, ...prev]);
              const nextJ = [res.journal, ...journals];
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
                res.nextInventory
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `کوتاژ ${target.cotageNumber} ترخیص شد؛ لایه FIFO ثبت و سند ${res.journal.docNumber} صادر گردید.`,
                undoSnap
              );
            }}
            companyName={company.companyName}
            subcontractJobs={subcontractJobs}
            onAddSubcontractJob={(job) => {
              setSubcontractJobs((prev) => [job, ...prev]);
              appendAudit('ثبت سفارش برون‌سپاری کارمزدی', 'بازرگانی', `${job.orderNumber} — ${job.contractorName}`);
              playAudioCue('success', audioEnabled);
              showToast(`سفارش کارمزدی ${job.orderNumber} ثبت شد.`);
            }}
            onUpdateSubcontractStatus={(id, status) => {
              setSubcontractJobs((prev) => prev.map((j) => (j.id === id ? { ...j, status } : j)));
              showToast(`وضعیت سفارش کارمزدی به «${status}» تغییر یافت.`);
            }}
            onPostSubcontractFee={(id) => {
              const target = subcontractJobs.find((j) => j.id === id);
              if (!target || target.journalDocNumber) return;
              const docNumber = generateNextDocNumber(journals);
              const j = buildSubcontractFeeJournal({ job: target, docNumber });
              setJournals((prev) => [j, ...prev]);
              setSubcontractJobs((prev) =>
                prev.map((item) =>
                  item.id === id ? { ...item, journalDocNumber: docNumber, status: 'تکمیل‌شده' } : item
                )
              );
              appendAudit(
                'صدور سند کارمزد برون‌سپاری',
                'بازرگانی',
                `${target.orderNumber} · ${docNumber} · ${j.debit.toLocaleString('en-US')} ریال`
              );
              playAudioCue('success', audioEnabled);
              showToast(`سند کارمزد سفارش ${target.orderNumber} با شماره ${docNumber} صادر شد.`);
            }}
            currencyUnit={userPrefs.currencyUnit}
            onRenumberJournals={handleRenumberJournals}
            onUpgradeSingleLineJournals={() => {
              const undoSnap: UndoPayload = { label: 'دوطرفه کردن اسناد تک‌خطی', journals, invoices, cheques };
              const { nextJournals, upgradedCount } = upgradeLegacySingleLineJournals(journals);
              if (upgradedCount === 0) {
                showToast('سند تک‌خطی بدون آرتیکل مقابل یافت نشد.');
                return;
              }
              setJournals(nextJournals);
              appendAudit(
                'اصلاح خودکار اسناد تک‌خطی',
                'حسابرسی و کنترل داخلی',
                `${toPersianDigits(upgradedCount)} سند به دوطرفه متوازن ارتقا یافت.`
              );
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(upgradedCount)} سند تک‌خطی به سند دوطرفه متوازن ارتقا یافت.`, undoSnap);
            }}
            onSyncFifoValues={() => {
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
            onUpdateInvoiceSettings={setInvoiceSettings}
            pettyCash={pettyCash}
            onAddPettyCash={(fund) => {
              setPettyCash((prev) => [fund, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`تنخواه «${fund.title}» ایجاد شد.`);
            }}
            onReplenishOrSpendPettyCash={(id, deltaIrr, reason) => {
              const targetPc = pettyCash.find((pc) => pc.id === id);
              const undoSnap: UndoPayload = { label: 'عملیات تنخواه‌گردان', journals, invoices, cheques };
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
              const docNum = generateNextDocNumber(journals);
              const pcJournal = buildPettyCashJournal({
                fundTitle: targetPc?.title ?? 'تنخواه مرکزی',
                deltaIrr,
                reason,
                docNumber: docNum,
              });
              setJournals((prev) => [pcJournal, ...prev]);
              appendAudit('عملیات تنخواه', 'خزانه', `${targetPc?.title ?? 'تنخواه'} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`عملیات تنخواه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
            }}
            recurringVouchers={recurringVouchers}
            onAddRecurringVoucher={(rule) => {
              setRecurringVouchers((prev) => [rule, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`سند تکرارشونده «${rule.title}» ذخیره شد.`);
            }}
            onToggleRecurringActive={(id) =>
              setRecurringVouchers((prev) =>
                prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r))
              )
            }
            onExecuteRecurringVoucher={(rule) => {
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
              setJournals((prev) => [recJournal, ...prev]);
              appendAudit('اجرای سند تکرارشونده', 'اسناد', `${rule.title} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`سند دوطرفه تکرارشونده ${docNum} در دفتر روزنامه ثبت شد.`, undoSnap);
            }}
            bankLoans={bankLoans}
            onAddBankLoan={(loan) => {
              setBankLoans((prev) => [loan, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد تسهیلات ${loan.bankName} ثبت شد.`);
            }}
            onPayLoanInstallment={(id) => {
              const targetLoan = bankLoans.find((l) => l.id === id);
              setBankLoans((prev) =>
                prev.map((l) =>
                  l.id === id
                    ? { ...l, paidInstallments: Math.min(l.totalInstallments, l.paidInstallments + 1) }
                    : l
                )
              );
              if (targetLoan && targetLoan.paidInstallments < targetLoan.totalInstallments) {
                const loanJournal = buildLoanInstallmentJournal({
                  loan: targetLoan,
                  docNumber: generateNextDocNumber(journals),
                });
                setJournals((prev) => [loanJournal, ...prev]);
              }
              playAudioCue('success', audioEnabled);
              showToast('قسط تسهیلات بانکی پرداخت و سند اصل و سود آن ثبت شد.');
            }}
            onCloseFiscalYear={(nextYear) => {
              handleCreateSnapshot(`قبل از بستن سال مالی ${company.fiscalYear}`);
              const closing = computeFiscalYearClosing({
                journals,
                company,
                nextFiscalYear: nextYear,
                closingDocNumber: `CLOSE-${company.fiscalYear}-9999`,
                openingDocNumber: `OPEN-${nextYear}-0001`,
              });
              setCompany((prev) => ({ ...prev, fiscalYear: nextYear }));
              setJournals((prev) => [closing.openingNextYearVoucher, closing.closingTempVoucher, ...prev]);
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
            onAddDyeLot={(lot) => {
              setDyeLots((prev) => [lot, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`لات رنگرزی ${lot.lotCode} ثبت شد.`);
            }}
            onCycleDyeLotStatus={(id, status) => {
              setDyeLots((prev) =>
                prev.map((d) => (d.id === id ? { ...d, qualityStatus: status } : d))
              );
              showToast(`وضعیت QC لات رنگ به «${status}» تغییر یافت.`);
            }}
            onPostDyeLotRework={(id, reworkCostIrr) => {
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
              setJournals((prev) => [dyeJournal, ...prev]);
              setDyeLots((prev) =>
                prev.map((d) =>
                  d.id === id ? { ...d, reworkCostIrr, wasteJournalDocNumber: docNum } : d
                )
              );
              appendAudit('ثبت هزینه تکرار رنگ', 'تولید و رنگرزی', `${targetLot.lotCode} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`سند هزینه تکرار رنگ ${docNum} ثبت شد.`, undoSnap);
            }}
            warehouseSlips={warehouseSlips}
            onAddWarehouseSlip={(slip) => {
              let fifoApplied = false;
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
                  setInventory((prev) =>
                    prev.map((it) => (it.id === targetItem.id ? res.updatedItem : it))
                  );
                  setFifoLayers(res.nextFifoLayers);
                  setMovements((prev) => [res.movement, ...prev]);
                  fifoApplied = true;
                }
              }
              setWarehouseSlips((prev) => [{ ...slip, fifoDeducted: fifoApplied }, ...prev]);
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
            }}
            onToggleSlipStatus={(id) =>
              setWarehouseSlips((prev) =>
                prev.map((s) =>
                  s.id === id
                    ? { ...s, status: s.status === 'صادر شده' ? 'تحویل مشتری' : 'صادر شده' }
                    : s
                )
              )
            }
            bomFormulas={bomFormulas}
            inventory={inventory}
            onAddBomFormula={(bom) => {
              setBomFormulas((prev) => [bom, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`فرمول ساخت «${bom.outputName}» ثبت شد.`);
            }}
            onExecuteBomProduction={({ formula, batches, targetWarehouse }) => {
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
              setInventory(res.nextInventory);
              setFifoLayers(res.nextFifoLayers);
              setMovements((prev) => [...res.movements, ...prev]);
              const nextJ = [res.journal, ...journals];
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
                res.nextInventory
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `دستور تولید اجرا شد: ${toPersianDigits(res.goodOutputQty)} کیلوگرم محصول وارد انبار و سند ${res.journal.docNumber} صادر گردید.`,
                undoSnap
              );
            }}
            installments={installments}
            onAddInstallmentPlan={(plan) => {
              setInstallments((prev) => [plan, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد اقساط ${plan.contractNumber} ثبت شد.`);
            }}
            onCollectInstallment={(id) => {
              const targetPlan = installments.find((ins) => ins.id === id);
              if (!targetPlan || targetPlan.paidCount >= targetPlan.installmentsCount) return;
              const undoSnap: UndoPayload = {
                label: `وصول قسط ${targetPlan.contractNumber}`,
                journals,
                invoices,
                cheques,
              };
              const nextPaidCount = Math.min(targetPlan.installmentsCount, targetPlan.paidCount + 1);
              setInstallments((prev) =>
                prev.map((ins) =>
                  ins.id === id ? { ...ins, paidCount: nextPaidCount } : ins
                )
              );
              const instJournal = buildInstallmentReceiptJournal({
                contractNumber: targetPlan.contractNumber,
                customerName: targetPlan.customerName,
                installmentAmountIrr: targetPlan.monthlyAmountIrr,
                installmentIndex: nextPaidCount,
                docNumber: generateNextDocNumber(journals),
              });
              setJournals((prev) => [instJournal, ...prev]);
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
          issueInvoiceWithAccounting(
            inv,
            `فاکتور ${inv.invoiceNumber} از طریق دستیار هوشمند ثبت و سند FIFO صادر شد.`
          );
        }}
        onCreateJournalFromAi={(entry) => {
          if (!userPrefs.permissions.canCreateVoucher) {
            showToast('شما مجوز ثبت سند حسابداری جدید را ندارید.');
            return;
          }
          const nextJ = [entry, ...journals];
          setJournals(nextJ);
          appendAudit('ثبت سند با دستیار هوشمند', 'دستیار هوشمند', `${entry.docNumber} - ${entry.description}`);
          recordOfflineMutationAndBroadcast(
            'journals',
            `ثبت سند ${entry.docNumber}`,
            entry.description,
            STORAGE_KEYS.journals,
            nextJ
          );
          playAudioCue('success', audioEnabled);
          showToast(`سند ${entry.docNumber} توسط دستیار هوشمند ثبت شد.`);
        }}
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
        editJournal={editingJournal}
        existingJournals={journals}
        accounts={accounts}
        nextSeq={journals.length + 1}
        onClose={() => {
          setNewJournalModalOpen(false);
          setEditingJournal(null);
        }}
        onCreate={(entry) => {
          if (!userPrefs.permissions.canCreateVoucher) {
            showToast('شما مجوز ثبت سند حسابداری جدید را ندارید.');
            return;
          }
          const nextJ = [entry, ...journals];
          setJournals(nextJ);
          appendAudit('ثبت سند جدید', 'اسناد', `${entry.docNumber}: ${entry.description}`);
          recordOfflineMutationAndBroadcast(
            'journals',
            `ثبت سند ${entry.docNumber}`,
            entry.description,
            STORAGE_KEYS.journals,
            nextJ
          );
          playAudioCue('success', audioEnabled);
          showToast(`سند ${entry.docNumber} ثبت شد.`);
        }}
        onUpdate={handleUpdateJournal}
      />

      <BankReconcileModal
        open={reconcileOpen}
        transactions={bankTxs}
        journals={journals}
        cheques={cheques}
        currencyUnit={userPrefs.currencyUnit}
        onReconcile={(id, matchedDocNumber, autoAdjustmentKind) => {
          const tx = bankTxs.find((b) => b.id === id);
          if (!tx) return;
          const undoSnap: UndoPayload = { label: 'تطبیق تراکنش بانکی', journals, invoices, cheques };
          if (autoAdjustmentKind === 'bank_fee' || autoAdjustmentKind === 'unmatched_clearing') {
            const adj = buildBankReconciliationAdjustmentJournal({
              tx,
              adjustmentKind: autoAdjustmentKind,
              docNumber: generateNextDocNumber(journals),
            });
            setJournals((prev) => [adj, ...prev]);
            setBankTxs((prev) =>
              prev.map((bt) =>
                bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: adj.docNumber } : bt
              )
            );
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
          setBankTxs((prev) =>
            prev.map((bt) =>
              bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: resolvedRef } : bt
            )
          );
          appendAudit('تطبیق تراکنش بانکی', 'خزانه و تطبیق', `${tx.bankName} ← ${resolvedRef}`);
          playAudioCue('success', audioEnabled);
          showToast(`تراکنش بانکی با مرجع ${resolvedRef} تطبیق داده شد.`);
        }}
        onBatchReconcile={(pairs) => {
          if (pairs.length === 0) return;
          const refById = new Map(pairs.map((p) => [p.id, p.matchedDocNumber]));
          setBankTxs((prev) =>
            prev.map((bt) =>
              refById.has(bt.id)
                ? { ...bt, reconciled: true, matchedDocNumber: refById.get(bt.id) }
                : bt
            )
          );
          appendAudit(
            'تطبیق هوشمند گروهی بانک',
            'خزانه و تطبیق',
            `${toPersianDigits(pairs.length)} تراکنش به‌صورت خودکار تطبیق داده شد.`
          );
          playAudioCue('success', audioEnabled);
          showToast(`${toPersianDigits(pairs.length)} تراکنش بانکی با موفقیت تطبیق گروهی شد.`);
        }}
        onImportBankTxs={(txs) => {
          if (txs.length === 0) return;
          setBankTxs((prev) => [...txs, ...prev]);
          appendAudit(
            'ورود صورتحساب بانکی CSV/Excel',
            'خزانه و تطبیق',
            `${toPersianDigits(txs.length)} ردیف تراکنش وارد شد.`
          );
          playAudioCue('success', audioEnabled);
          showToast(`${toPersianDigits(txs.length)} تراکنش بانکی از فایل وارد شد.`);
        }}
        onAddBankTx={(tx) => {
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
        onRetryAll={() => {
          setOfflineQueue((prev) =>
            prev.map((q) => (q.status === 'pending' ? { ...q, status: 'synced' } : q))
          );
          playAudioCue('success', audioEnabled);
          showToast('تمامی اقلام در صف آفلاین همگام‌سازی شدند.');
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
          showToast('تداخل نسخه برطرف و وضعیت به همگام‌شده تغییر یافت.');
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
        onQuickCreateJournal={(entry) => {
          setJournals((prev) => [entry, ...prev]);
          playAudioCue('success', audioEnabled);
          showToast(`سند سریع ${entry.docNumber} ثبت شد.`);
        }}
        onQuickCreateCheque={(chk) => {
          setCheques((prev) => [chk, ...prev]);
          playAudioCue('success', audioEnabled);
          showToast(`چک ${chk.chequeNumber} ثبت شد.`);
        }}
        onQuickCreateSlip={({ sku, qty, partyName, driverName }) => {
          const targetItem = inventory.find((it) => it.sku === sku);
          const slipNum = `SLP-1404-${301 + warehouseSlips.length}`;
          if (targetItem) {
            const res = applyManualInventoryMovementAndFifo({
              item: targetItem,
              type: 'خروج',
              qty,
              unitCost: targetItem.fifoUnitCost,
              referenceDoc: slipNum,
              fifoLayers,
            });
            setInventory((prev) =>
              prev.map((it) => (it.id === targetItem.id ? res.updatedItem : it))
            );
            setFifoLayers(res.nextFifoLayers);
            setMovements((prev) => [res.movement, ...prev]);
          }
          setWarehouseSlips((prev) => [
            {
              id: `slp-mq-${Date.now()}`,
              slipNumber: slipNum,
              date: getTodayShamsi(),
              slipType: 'حواله خروج',
              partyName,
              warehouse: targetItem?.warehouse ?? 'انبار مرکزی FIFO',
              totalWeightKg: qty,
              driverName,
              status: 'صادر شده',
              linkedSku: targetItem?.sku,
              linkedQty: qty,
              unitCostIrr: targetItem?.fifoUnitCost,
              fifoDeducted: Boolean(targetItem),
            },
            ...prev,
          ]);
          playAudioCue('success', audioEnabled);
          showToast(`حواله خروج ${slipNum} ثبت و موجودی FIFO کسر شد.`);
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
        onUpdateCompany={setCompany}
        invoiceSettings={invoiceSettings}
        onUpdateInvoiceSettings={setInvoiceSettings}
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
        onSyncRelayNow={runMeshRelaySyncRound}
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
        operators={operators}
        onSwitchOperator={handleSwitchOperator}
        onUnlock={() => setSessionLocked(false)}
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
      <OfflineIndicator />
      <FirstTimeDeviceModal
        onSelected={(id) => {
          const labels = {
            'shop-laptop': 'لپ‌تاپ مغازه',
            'ehsan-mobile': 'موبایل احسان',
            'mehran-mobile': 'موبایل مهران',
          } as const;
          showToast(`هویت این دستگاه روی «${labels[id]}» تنظیم شد.`);
        }}
      />
    </div>
  );
}

