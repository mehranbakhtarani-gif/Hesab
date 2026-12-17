/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AccountDrawer } from './components/AccountDrawer';
import { encryptHesabBackup, decryptHesabBackup, HESAB_ENCRYPTED_BACKUP_FORMAT } from './data/backupCrypto';
const AssetsWorkspace = lazy(() => import('./components/AssetsWorkspace').then((module) => ({ default: module.AssetsWorkspace })));
import { AuditLogModal } from './components/AuditLogModal';
import { BackgroundScene } from './components/BackgroundScene';
import { BankReconcileModal } from './components/BankReconcileModal';
import { QuickSearchModal, SettingsModal, ShortcutsModal } from './components/GlobalModals';
import { HeaderBar } from './components/HeaderBar';
const InventoryWorkspace = lazy(() => import('./components/InventoryWorkspace').then((module) => ({ default: module.InventoryWorkspace })));
const InvoicesWorkspace = lazy(() => import('./components/InvoicesWorkspace').then((module) => ({ default: module.InvoicesWorkspace })));
const LedgerWorkspace = lazy(() => import('./components/LedgerWorkspace').then((module) => ({ default: module.LedgerWorkspace })));
import { NewJournalModal } from './components/NewJournalModal';
const OverviewWorkspace = lazy(() => import('./components/OverviewWorkspace').then((module) => ({ default: module.OverviewWorkspace })));
import { PrintDocumentModal } from './components/PrintDocumentModal';
const ReportsWorkspace = lazy(() => import('./components/ReportsWorkspace').then((module) => ({ default: module.ReportsWorkspace })));
const SyncWorkspace = lazy(() => import('./components/SyncWorkspace').then((module) => ({ default: module.SyncWorkspace })));
import type { PurchaseOrderDraft } from './data/purchaseOrders';
import type { SupplierInvoiceAccountMapping, SupplierInvoiceInput, SupplierInvoicePayment, SupplierInvoicePaymentInput, SupplierInvoiceRecord } from './data/supplierInvoices';
import { PWAStatusBanner } from './components/PWAStatusBanner';
import {
  INITIAL_ACCOUNTS,
  INITIAL_ASSETS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CHECKS,
  INITIAL_FIFO_BATCHES,
  INITIAL_INVOICES,
  INITIAL_JOURNALS,
  INITIAL_NOTIFICATIONS,
  INITIAL_SETTINGS,
  REPORT_DATASETS,
  USER_ROLES,
  buildClosingJournalEntry,
  formatMillionsLtr,
  toPersianDigits,
} from './data/accountingData';
import { acquireFixedAssetAtomically, addInventoryBatchAtomically, closeFiscalYearAtomically, createHesabBackup, createInvoiceAtomically, createJournalAtomically, dispatchFifoAtomically, disposeFixedAssetAtomically, finalizeJournalAtomically, initializeHesabWorkspace, markAllNotificationsReadAtomically, markNotificationReadAtomically, postAssetDepreciationPeriodAtomically, reverseLatestAssetDepreciationAtomically, readAuditEvents, resetHesabWorkspace, restoreHesabBackup, settleInvoiceAtomically, settleInvoicesAtomically, toggleCheckAtomically, updateAssetDepreciationTermsAtomically, updateFixedAssetAccountMappingAtomically, updateFiscalSettingsAtomically, updateWorkspacePreferencesAtomically, createPurchaseOrderDraftAtomically, approvePurchaseOrderAtomically, markPurchaseOrderOrderedAtomically, receivePurchaseOrderLineAtomically, readPurchaseOrders, type HesabBackupExport, type FixedAssetAccountMapping, DEFAULT_FIXED_ASSET_ACCOUNT_MAPPING, createSupplierInvoiceAtomically, readSupplierInvoices, readSupplierInvoicePayments, readSupplierInvoiceAccountMapping, recordSupplierInvoicePaymentAtomically, createSupplierInvoicePaymentReversalAtomically, confirmSupplierInvoicePaymentReversalAtomically, DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING } from './data/workspaceRepository';
import {
  AccountInspectPayload,
  AuditCategory,
  AuditLogEntry,
  CheckScheduleItem,
  FifoBatch,
  FiscalSettings,
  FixedAsset,
  InvoiceItem,
  JournalEntry,
  ModuleId,
  NotificationItem,
  PrintDocPayload,
  UserRoleId,
} from './types';

function formatAuditTimestamp(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return toPersianDigits(`۱۴۰۴/۰۹/۲۹ · ${hh}:${mm}`);
}

export default function App() {
  const [isWorkspaceReady, setIsWorkspaceReady] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceMessage, setWorkspaceMessage] = useState<string | null>(null);

  const [activeModule, setActiveModule] = useState<ModuleId>('overview');
  const [isDark, setIsDark] = useState<boolean>(false);
  const [currentRole, setCurrentRole] = useState<UserRoleId>(
    () => 'accountant'
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [highlightedId, setHighlightedId] = useState<string | undefined>(undefined);

  const [journals, setJournals] = useState<JournalEntry[]>(
    () => INITIAL_JOURNALS
  );
  const [invoices, setInvoices] = useState<InvoiceItem[]>(
    () => INITIAL_INVOICES
  );
  const [checks, setChecks] = useState<CheckScheduleItem[]>(
    () => INITIAL_CHECKS
  );
  const [assets, setAssets] = useState<FixedAsset[]>(INITIAL_ASSETS);
  const [fixedAssetAccountMapping, setFixedAssetAccountMapping] = useState<FixedAssetAccountMapping>(DEFAULT_FIXED_ASSET_ACCOUNT_MAPPING);
  const [batches, setBatches] = useState<FifoBatch[]>(
    () => INITIAL_FIFO_BATCHES
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderDraft[]>([]);
  const [supplierInvoices, setSupplierInvoices] = useState<SupplierInvoiceRecord[]>([]);
  const [supplierInvoicePayments, setSupplierInvoicePayments] = useState<SupplierInvoicePayment[]>([]);
  const [supplierInvoiceAccountMapping, setSupplierInvoiceAccountMapping] = useState<SupplierInvoiceAccountMapping>(DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING);
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    () => INITIAL_NOTIFICATIONS
  );
  const [settings, setSettings] = useState<FiscalSettings>(
    () => INITIAL_SETTINGS
  );
  const [depreciationPosted, setDepreciationPosted] = useState<boolean>(
    () => false
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(
    () => INITIAL_AUDIT_LOGS
  );

  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [newJournalOpen, setNewJournalOpen] = useState<boolean>(false);
  const [bankReconcileOpen, setBankReconcileOpen] = useState<boolean>(false);
  const [auditLogOpen, setAuditLogOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [inventoryCategory, setInventoryCategory] = useState<'all' | 'raw' | 'finished' | 'customs'>('all');
  const [assetFilter, setAssetFilter] = useState<'all' | 'machinery' | 'fleet' | 'it'>('all');
  const [inspectAccount, setInspectAccount] = useState<AccountInspectPayload | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocPayload | null>(null);

  const loadTimerRef = useRef<number | null>(null);
  const activeRoleMeta = USER_ROLES[currentRole];

  const appendAuditLog = useCallback(
    (action: string, entityId: string, category: AuditCategory, roleOverride?: UserRoleId) => {
      const role = roleOverride ?? currentRole;
      const entry: AuditLogEntry = {
        id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        timestamp: formatAuditTimestamp(),
        actorRole: role,
        actorLabel: USER_ROLES[role].label,
        action,
        entityId,
        category,
      };
      setAuditLogs((prev) => [entry, ...prev].slice(0, 60));
    },
    [currentRole]
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    let cancelled = false;
    initializeHesabWorkspace()
      .then((workspace) => {
        if (cancelled) return;
        setJournals(workspace.journals);
        setInvoices(workspace.invoices);
        setChecks(workspace.checks);
        setAssets(workspace.assets);
        setFixedAssetAccountMapping(workspace.fixedAssetAccountMapping);
        setBatches(workspace.batches);
        void readPurchaseOrders().then(setPurchaseOrders).catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'خواندن پیش‌نویس‌های سفارش خرید ناموفق بود.');
        });
        void readSupplierInvoices().then(setSupplierInvoices).catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'خواندن فاکتورهای تأمین‌کننده ناموفق بود.');
        });
        void readSupplierInvoicePayments().then(setSupplierInvoicePayments).catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'خواندن پرداخت‌های تأمین‌کننده ناموفق بود.');
        });
        void readSupplierInvoiceAccountMapping().then(setSupplierInvoiceAccountMapping).catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'خواندن کدینگ فاکتور تأمین‌کننده ناموفق بود.');
        });
        setNotifications(workspace.notifications);
        setSettings(workspace.settings);
        setDepreciationPosted(workspace.depreciationPosted);
        setAuditLogs(workspace.auditLogs);
        setIsDark(workspace.isDark);
        setCurrentRole(workspace.currentRole);
        setIsWorkspaceReady(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setWorkspaceError(error instanceof Error ? error.message : 'راه‌اندازی فضای کاری ناموفق بود.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const triggerLoad = useCallback((cb?: () => void) => {
    if (loadTimerRef.current) {
      window.clearTimeout(loadTimerRef.current);
    }
    setIsLoading(true);
    loadTimerRef.current = window.setTimeout(() => {
      cb?.();
      setIsLoading(false);
    }, 170);
  }, []);

  const handleNavigate = useCallback(
    (mod: ModuleId, highlight?: string) => {
      triggerLoad(() => {
        setActiveModule(mod);
        setHighlightedId(highlight);
      });
    },
    [triggerLoad]
  );

  const handleNavigateZone = useCallback(
    (mod: ModuleId, zoneFilter?: string) => {
      triggerLoad(() => {
        if (mod === 'inventory') {
          setInventoryCategory((zoneFilter as 'all' | 'raw' | 'finished' | 'customs') || 'all');
        } else if (mod === 'assets') {
          setAssetFilter((zoneFilter as 'all' | 'machinery' | 'fleet' | 'it') || 'all');
        }
        setActiveModule(mod);
        setHighlightedId(undefined);
      });
    },
    [triggerLoad]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        setSearchOpen(false);
        setSettingsOpen(false);
        setNewJournalOpen(false);
        setBankReconcileOpen(false);
        setAuditLogOpen(false);
        setShortcutsOpen(false);
        setInspectAccount(null);
        setPrintDoc(null);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      const lower = e.key.toLowerCase();
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (lower === 'n') {
        e.preventDefault();
        setNewJournalOpen(true);
      } else if (lower === 'd') {
        e.preventDefault();
        const nextTheme = !isDark;
        void updateWorkspacePreferencesAtomically({ isDark: nextTheme }, currentRole)
          .then(() => setIsDark(nextTheme))
          .catch((error: unknown) => {
            setWorkspaceError(error instanceof Error ? error.message : 'ذخیره پوسته ناموفق بود.');
          });
      } else if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
        const modMap: ModuleId[] = ['overview', 'ledger', 'invoices', 'inventory', 'assets', 'reports'];
        const targetMod = modMap[Number(e.key) - 1];
        if (targetMod) {
          e.preventDefault();
          handleNavigate(targetMod);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentRole, handleNavigate, isDark]);

  useEffect(() => {
    return () => {
      if (loadTimerRef.current) {
        window.clearTimeout(loadTimerRef.current);
      }
    };
  }, []);

  const handleChangeRole = useCallback(
    (nextRole: UserRoleId) => {
      void updateWorkspacePreferencesAtomically({ currentRole: nextRole }, currentRole)
        .then(() => {
          setCurrentRole(nextRole);
          void readAuditEvents().then(setAuditLogs);
        })
        .catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'ذخیره نقش فعال ناموفق بود.');
        });
    },
    [currentRole]
  );

  const handleAddJournal = useCallback(
    (entry: Omit<JournalEntry, 'id'>) => {
      const nextSeq = 929 + journals.length - 4;
      const finalStatus =
        entry.status === 'posted' && !activeRoleMeta.canApproveJournals ? 'draft' : entry.status;
      const newEntry: JournalEntry = {
        ...entry,
        status: finalStatus,
        id: `JV-1404-${String(nextSeq).padStart(4, '0')}`,
      };
      triggerLoad(() => {
        void createJournalAtomically(newEntry, currentRole)
          .then((committed) => {
            setJournals((prev) => [committed, ...prev.filter((item) => item.id !== committed.id)]);
            void readAuditEvents().then(setAuditLogs);
            setActiveModule('ledger');
            setHighlightedId(committed.id);
          })
          .catch((error: unknown) => {
            setWorkspaceError(error instanceof Error ? error.message : 'ثبت سند در حافظه پایدار ناموفق بود.');
          });
      });
    },
    [activeRoleMeta.canApproveJournals, currentRole, journals.length, triggerLoad]
  );

  const handleFinalizeJournal = useCallback(
    (id: string) => {
      if (!activeRoleMeta.canApproveJournals) return;
      triggerLoad(() => {
        void finalizeJournalAtomically(id, currentRole)
          .then((committed) => {
            setJournals((prev) => prev.map((journal) => journal.id === id ? committed : journal));
            void readAuditEvents().then(setAuditLogs);
          })
          .catch((error: unknown) => {
            setWorkspaceError(error instanceof Error ? error.message : 'تأیید سند در حافظه پایدار ناموفق بود.');
          });
      });
    },
    [activeRoleMeta.canApproveJournals, currentRole, triggerLoad]
  );

  const handleSettleInvoice = useCallback(
    (id: string) => {
      triggerLoad(() => {
        void settleInvoiceAtomically(id, currentRole)
          .then((updated) => {
            setInvoices((prev) => prev.map((invoice) => invoice.id === id ? updated : invoice));
            void readAuditEvents().then(setAuditLogs);
          })
          .catch((error: unknown) => {
            setWorkspaceError(error instanceof Error ? error.message : 'تسویه فاکتور در حافظه پایدار ناموفق بود.');
          });
      });
    },
    [currentRole, triggerLoad]
  );

  const handleBatchReconcile = useCallback(
    (invoiceIds: string[]) => {
      if (invoiceIds.length === 0) return;
      triggerLoad(() => {
        void settleInvoicesAtomically(invoiceIds, currentRole)
          .then((updated) => {
            const byId = new Map(updated.map((invoice) => [invoice.id, invoice]));
            setInvoices((prev) => prev.map((invoice) => byId.get(invoice.id) ?? invoice));
            void readAuditEvents().then(setAuditLogs);
          })
          .catch((error: unknown) => {
            setWorkspaceError(error instanceof Error ? error.message : 'تطبیق بانکی در حافظه پایدار ناموفق بود.');
          });
      });
    },
    [currentRole, triggerLoad]
  );

  const handleAddInvoice = useCallback(
    (inv: Omit<InvoiceItem, 'id'>) => {
      const created: InvoiceItem = { ...inv, id: `inv-${Date.now()}` };
      triggerLoad(() => {
        void createInvoiceAtomically(created, currentRole)
          .then((committed) => {
            setInvoices((prev) => [committed, ...prev.filter((item) => item.id !== committed.id)]);
            void readAuditEvents().then(setAuditLogs);
          })
          .catch((error: unknown) => {
            setWorkspaceError(error instanceof Error ? error.message : 'ثبت فاکتور در حافظه پایدار ناموفق بود.');
          });
      });
    },
    [currentRole, triggerLoad]
  );

  const handleToggleCheck = useCallback(
    (id: string) => {
      void toggleCheckAtomically(id, currentRole)
        .then((updated) => {
          setChecks((prev) => prev.map((check) => check.id === id ? updated : check));
          void readAuditEvents().then(setAuditLogs);
        })
        .catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'به‌روزرسانی چک در حافظه پایدار ناموفق بود.');
        });
    },
    [currentRole]
  );

  const handleDispatchFifo = useCallback(
    (sku: string, qty: number) => {
      triggerLoad(() => {
        void dispatchFifoAtomically(sku, qty, currentRole)
          .then((result) => {
            setBatches(result.batches);
            setJournals((prev) => [result.journal, ...prev.filter((entry) => entry.id !== result.journal.id)]);
            void readAuditEvents().then(setAuditLogs);
          })
          .catch((error: unknown) => {
            setWorkspaceError(error instanceof Error ? error.message : 'حواله FIFO در حافظه پایدار ناموفق بود.');
          });
      });
    },
    [currentRole, triggerLoad]
  );

  const handleAddBatch = useCallback(
    (batch: Omit<FifoBatch, 'id'>) => {
      const created: FifoBatch = { ...batch, id: `fifo-${Date.now()}` };
      void addInventoryBatchAtomically(created, currentRole)
        .then((committed) => {
          setBatches((prev) => [committed, ...prev.filter((item) => item.id !== committed.id)]);
          void readAuditEvents().then(setAuditLogs);
        })
        .catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'ثبت رسید انبار در حافظه پایدار ناموفق بود.');
        });
    },
    [currentRole]
  );

  const handleCreatePurchaseOrder = useCallback((draft: PurchaseOrderDraft) => {
    void createPurchaseOrderDraftAtomically(draft, currentRole)
      .then((created) => {
        setPurchaseOrders((previous) => [created, ...previous.filter((order) => order.id !== created.id)]);
        setWorkspaceMessage(`پیش‌نویس سفارش خرید ${created.id} ذخیره شد؛ هنوز تأیید یا برای تأمین‌کننده ارسال نشده است.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ذخیره پیش‌نویس سفارش خرید ناموفق بود.');
      });
  }, [currentRole]);

  const handleApprovePurchaseOrder = useCallback((purchaseOrderId: string) => {
    void approvePurchaseOrderAtomically(purchaseOrderId, currentRole)
      .then((approved) => {
        setPurchaseOrders((previous) => previous.map((order) => order.id === approved.id ? approved : order));
        setWorkspaceMessage(`سفارش ${approved.id} با تأیید مدیر مالی تصویب شد؛ هنوز برای تأمین‌کننده ارسال نشده است.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'تأیید سفارش خرید ناموفق بود.');
      });
  }, [currentRole]);

  const handleMarkPurchaseOrderOrdered = useCallback((input: {
    purchaseOrderId: string;
    supplierName: string;
    supplierOrderReference: string;
    expectedDeliveryDate?: string;
  }) => {
    void markPurchaseOrderOrderedAtomically(
      input.purchaseOrderId,
      input.supplierName,
      input.supplierOrderReference,
      currentRole,
      input.expectedDeliveryDate,
    )
      .then((ordered) => {
        setPurchaseOrders((previous) => previous.map((order) => order.id === ordered.id ? ordered : order));
        setWorkspaceMessage(`سفارش ${ordered.id} با اطلاعات تأمین‌کننده ثبت شد؛ هیچ پیام یا درخواست خارجی ارسال نشده است.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ثبت اطلاعات سفارش نزد تأمین‌کننده ناموفق بود.');
      });
  }, [currentRole]);

  const handleReceivePurchaseOrderLine = useCallback((input: {
    purchaseOrderId: string;
    sku: string;
    quantity: number;
    actualUnitCost: number;
  }) => {
    void receivePurchaseOrderLineAtomically(
      input.purchaseOrderId,
      input.sku,
      input.quantity,
      input.actualUnitCost,
      currentRole,
    )
      .then(({ order, batch }) => {
        setPurchaseOrders((previous) => previous.map((item) => item.id === order.id ? order : item));
        setBatches((previous) => [batch, ...previous.filter((item) => item.id !== batch.id)]);
        setWorkspaceMessage(`رسید ${input.quantity} واحد از ${input.sku} در لایه FIFO ${batch.id} ثبت شد.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ثبت رسید سفارش خرید ناموفق بود.');
      });
  }, [currentRole]);

  const handleRecordSupplierPayment = useCallback((input: SupplierInvoicePaymentInput) => {
    triggerLoad(() => {
      void recordSupplierInvoicePaymentAtomically(input, currentRole)
        .then(({ payment, payable, journal }) => {
          setSupplierInvoicePayments((previous) => [payment, ...previous.filter((item) => item.id !== payment.id)]);
          setInvoices((previous) => previous.map((item) => item.id === payable.id ? payable : item));
          setJournals((previous) => [journal, ...previous.filter((item) => item.id !== journal.id)]);
          setWorkspaceMessage(`پرداخت فاکتور ثبت شد؛ سند ${journal.id} به‌صورت پیش‌نویس ایجاد شد.`);
          void readAuditEvents().then(setAuditLogs);
        })
        .catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'ثبت پرداخت تأمین‌کننده ناموفق بود.');
        });
    });
  }, [currentRole, triggerLoad]);

  const handleReverseSupplierPayment = useCallback((paymentId: string) => {
    triggerLoad(() => {
      void createSupplierInvoicePaymentReversalAtomically(paymentId, currentRole)
        .then(({ payment, journal }) => {
          setSupplierInvoicePayments((previous) => previous.map((item) => item.id === payment.id ? payment : item));
          setJournals((previous) => [journal, ...previous.filter((item) => item.id !== journal.id)]);
          setWorkspaceMessage(`سند پیش‌نویس برگشت پرداخت ${journal.id} ایجاد شد؛ پس از تأیید و ثبت قطعی، برگشت را اعمال کنید.`);
          void readAuditEvents().then(setAuditLogs);
        })
        .catch((error: unknown) => setWorkspaceError(error instanceof Error ? error.message : 'ایجاد سند برگشت پرداخت ناموفق بود.'));
    });
  }, [currentRole, triggerLoad]);

  const handleConfirmSupplierPaymentReversal = useCallback((paymentId: string) => {
    triggerLoad(() => {
      void confirmSupplierInvoicePaymentReversalAtomically(paymentId, currentRole)
        .then(({ payment, payable }) => {
          setSupplierInvoicePayments((previous) => previous.map((item) => item.id === payment.id ? payment : item));
          setInvoices((previous) => previous.map((item) => item.id === payable.id ? payable : item));
          setWorkspaceMessage('برگشت پرداخت پس از ثبت قطعی سند، در مانده حساب پرداختنی اعمال شد.');
          void readAuditEvents().then(setAuditLogs);
        })
        .catch((error: unknown) => setWorkspaceError(error instanceof Error ? error.message : 'اعمال برگشت پرداخت ناموفق بود.'));
    });
  }, [currentRole, triggerLoad]);

  const handleCreateSupplierInvoice = useCallback((input: SupplierInvoiceInput, mapping: SupplierInvoiceAccountMapping) => {
    void createSupplierInvoiceAtomically(input, mapping, currentRole)
      .then(({ supplierInvoice, payable, journal }) => {
        setSupplierInvoiceAccountMapping(mapping);
        setSupplierInvoices((previous) => [supplierInvoice, ...previous.filter((item) => item.id !== supplierInvoice.id)]);
        setInvoices((previous) => [payable, ...previous.filter((item) => item.id !== payable.id)]);
        setJournals((previous) => [journal, ...previous.filter((item) => item.id !== journal.id)]);
        setWorkspaceMessage(`فاکتور ${supplierInvoice.supplierInvoiceReference} ذخیره شد؛ بدهی تأمین‌کننده و سند حسابداری در وضعیت پیش‌نویس قرار گرفتند.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ثبت فاکتور تأمین‌کننده ناموفق بود.');
      });
  }, [currentRole]);

  const handlePostAssetDepreciationPeriod = useCallback((period: string) => {
    void postAssetDepreciationPeriodAtomically(period, currentRole)
      .then((result) => {
        setAssets((prev) => prev.map((asset) => result.assets.find((updated) => updated.id === asset.id) ?? asset));
        setJournals((prev) => [result.journal, ...prev.filter((entry) => entry.id !== result.journal.id)]);
        setDepreciationPosted(true);
        setWorkspaceMessage(`استهلاک دوره ${period} ثبت شد. ${result.skippedAssetIds.length} دارایی فاقد اطلاعات برنامه استهلاک بود.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ثبت استهلاک دارایی‌ها ناموفق بود.');
      });
  }, [currentRole]);

  const handleAcquireFixedAsset = useCallback((input: {
    asset: FixedAsset;
    date: string;
    creditAccountCode: string;
    creditAccountTitle: string;
  }) => {
    void acquireFixedAssetAtomically(input, currentRole)
      .then((result) => {
        setAssets((prev) => [result.asset, ...prev]);
        setJournals((prev) => [result.journal, ...prev]);
        setWorkspaceMessage(`دارایی «${result.asset.name}» تحصیل و سند ${result.journal.id} ثبت شد.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ثبت تحصیل دارایی ناموفق بود.');
      });
  }, [currentRole]);

  const handleDisposeFixedAsset = useCallback((input: {
    assetId: string;
    date: string;
    proceeds: number;
    debitAccountCode: string;
    debitAccountTitle: string;
  }) => {
    void disposeFixedAssetAtomically(input, currentRole)
      .then((result) => {
        setAssets((prev) => prev.map((asset) => asset.id === result.asset.id ? result.asset : asset));
        setJournals((prev) => [result.journal, ...prev]);
        const outcome = result.gainOrLoss >= 0 ? `سود واگذاری: ${formatMillionsLtr(result.gainOrLoss)} ریال` : `زیان واگذاری: ${formatMillionsLtr(Math.abs(result.gainOrLoss))} ریال`;
        setWorkspaceMessage(`واگذاری دارایی «${result.asset.name}» ثبت شد. ${outcome}`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ثبت واگذاری دارایی ناموفق بود.');
      });
  }, [currentRole]);

  const handleUpdateFixedAssetAccountMapping = useCallback((mapping: FixedAssetAccountMapping) => {
    void updateFixedAssetAccountMappingAtomically(mapping, currentRole)
      .then((saved) => {
        setFixedAssetAccountMapping(saved);
        setWorkspaceMessage('کدینگ حساب‌های دفتر اموال ذخیره شد و از این پس در تحصیل، استهلاک و واگذاری استفاده می‌شود.');
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ذخیره کدینگ حساب‌های دفتر اموال ناموفق بود.');
      });
  }, [currentRole]);

  const handleUpdateAssetDepreciationTerms = useCallback((input: { assetId: string; acquisitionDate: string; usefulLifeMonths: number; salvageValue: number }) => {
    void updateAssetDepreciationTermsAtomically(input, currentRole)
      .then((updated) => {
        setAssets((prev) => prev.map((asset) => asset.id === updated.id ? updated : asset));
        setWorkspaceMessage(`برنامه استهلاک دارایی ${updated.name} ذخیره شد.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ذخیره برنامه استهلاک دارایی ناموفق بود.');
      });
  }, [currentRole]);

  const handleReverseAssetDepreciation = useCallback(() => {
    void reverseLatestAssetDepreciationAtomically(currentRole)
      .then((result) => {
        setAssets((prev) => prev.map((asset) => result.assets.find((updated) => updated.id === asset.id) ?? asset));
        setJournals((prev) => [result.journal, ...prev]);
        setDepreciationPosted(false);
        setWorkspaceMessage(`دوره ${result.period} با سند معکوس برگشت داده شد.`);
        void readAuditEvents().then(setAuditLogs);
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'برگشت استهلاک ناموفق بود.');
      });
  }, [currentRole]);

  const handleCloseFiscalYear = useCallback(() => {
    if (settings.fiscalClosed || !activeRoleMeta.canCloseFiscalYear) return;
    const closingEntry = buildClosingJournalEntry(settings.fiscalYear);
    triggerLoad(() => {
      void closeFiscalYearAtomically(settings, closingEntry, currentRole)
        .then((result) => {
          setSettings(result.settings);
          setJournals((prev) => [result.journal, ...prev.filter((entry) => entry.id !== result.journal.id)]);
          void readAuditEvents().then(setAuditLogs);
        })
        .catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'بستن سال مالی در حافظه پایدار ناموفق بود.');
        });
    });
  }, [activeRoleMeta.canCloseFiscalYear, currentRole, settings, triggerLoad]);

  const handleCreateBackup = useCallback((passphrase: string) => {
    if (passphrase.trim().length < 12) {
      setWorkspaceError('رمز پشتیبان باید حداقل ۱۲ نویسه داشته باشد.');
      return;
    }
    void createHesabBackup('manual')
      .then((backup) => encryptHesabBackup(backup, passphrase))
      .then((encrypted) => {
        const blob = new Blob([JSON.stringify(encrypted, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `hesab-encrypted-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setWorkspaceError(null);
        setWorkspaceMessage('پشتیبان با AES-256-GCM و کنترل SHA-256 رمزگذاری شد؛ رمز در Hesab ذخیره نمی‌شود.');
      })
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ساخت فایل پشتیبان رمزگذاری‌شده ناموفق بود.');
      });
  }, []);

  const handleRestoreBackup = useCallback(async (file: File, passphrase: string) => {
    try {
      const raw: unknown = JSON.parse(await file.text());
      const parsed = raw && typeof raw === 'object' &&
        (raw as { format?: string }).format === HESAB_ENCRYPTED_BACKUP_FORMAT
        ? await decryptHesabBackup(raw, passphrase)
        : raw as HesabBackupExport;
      const workspace = await restoreHesabBackup(parsed, currentRole);
      setJournals(workspace.journals);
      setInvoices(workspace.invoices);
      setChecks(workspace.checks);
      setAssets(workspace.assets);
      setFixedAssetAccountMapping(workspace.fixedAssetAccountMapping);
      setBatches(workspace.batches);
      setNotifications(workspace.notifications);
      setSettings(workspace.settings);
      setDepreciationPosted(workspace.depreciationPosted);
      setAuditLogs(workspace.auditLogs);
      setIsDark(workspace.isDark);
      setCurrentRole(workspace.currentRole);
      setWorkspaceError(null);
      setWorkspaceMessage('بازیابی انجام شد؛ پیش از جایگزینی، یک نسخه پشتیبان از فضای قبلی نگهداری شد.');
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : 'بازیابی فایل پشتیبان ناموفق بود.');
    }
  }, [currentRole]);

  const handleResetDemoData = useCallback(() => {
    triggerLoad(() => {
      void resetHesabWorkspace(currentRole)
        .then((workspace) => {
          setIsDark(workspace.isDark);
          setCurrentRole(workspace.currentRole);
          setJournals(workspace.journals);
          setInvoices(workspace.invoices);
          setChecks(workspace.checks);
          setAssets(workspace.assets);
      setFixedAssetAccountMapping(workspace.fixedAssetAccountMapping);
          setBatches(workspace.batches);
          setNotifications(workspace.notifications);
          setSettings(workspace.settings);
          setDepreciationPosted(workspace.depreciationPosted);
          setAuditLogs(workspace.auditLogs);
          setHighlightedId(undefined);
          setWorkspaceError(null);
        })
        .catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'بازنشانی فضای کاری ناموفق بود.');
        });
    });
  }, [triggerLoad]);

  const handleNotificationClick = useCallback(
    (notif: NotificationItem) => {
      void markNotificationReadAtomically(notif.id, currentRole)
        .then((updated) => {
          setNotifications((prev) => prev.map((item) => item.id === notif.id ? updated : item));
          void readAuditEvents().then(setAuditLogs);
        })
        .catch((error: unknown) => {
          setWorkspaceError(error instanceof Error ? error.message : 'ذخیره وضعیت اعلان ناموفق بود.');
        });
      handleNavigate(notif.targetModule);
    },
    [currentRole, handleNavigate]
  );

  const handleMarkAllRead = useCallback(() => {
    void markAllNotificationsReadAtomically(currentRole)
      .then(setNotifications)
      .then(() => readAuditEvents().then(setAuditLogs))
      .catch((error: unknown) => {
        setWorkspaceError(error instanceof Error ? error.message : 'ذخیره وضعیت اعلان‌ها ناموفق بود.');
      });
  }, [currentRole]);

  const handlePrintTrialReport = useCallback(
    (tab: 'trial' | 'pnl' | 'bs') => {
      const ds = REPORT_DATASETS[tab];
      const titleMap = {
        trial: 'تراز آزمایشی شش‌ستونی کل حساب‌ها',
        pnl: 'صورت سود و زیان عملیاتی دوره',
        bs: 'ترازنامه وضعیت مالی',
      };
      setPrintDoc({
        kind: 'trial',
        reportTitle: titleMap[tab],
        fiscalYear: settings.fiscalYear,
        rows: ds.rows,
        totalLabel: ds.totalLabel,
        totalDr: ds.totalDr,
        totalCr: ds.totalCr,
        badge: ds.badge,
      });
    },
    [settings.fiscalYear]
  );

  if (!isWorkspaceReady) {
    return (
      <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6" dir="rtl">
        <div className="max-w-md text-center space-y-3">
          <div className="text-lg font-semibold">{workspaceError ? 'راه‌اندازی فضای کاری ناموفق بود' : 'در حال آماده‌سازی فضای کاری Hesab…'}</div>
          {workspaceError && <p className="text-sm text-error">{workspaceError}</p>}
          {workspaceError && <button className="rounded-lg px-4 py-2 bg-primary text-on-primary" onClick={() => { setWorkspaceError(null); window.location.reload(); }}>تلاش مجدد</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-surface text-on-surface font-body antialiased min-h-screen">
      <div className="relative min-h-screen lg:min-h-[1024px] w-full overflow-x-hidden flex flex-col justify-between bg-surface">
        <BackgroundScene activeModule={activeModule} />
        {workspaceError && (
          <div role="alert" className="relative z-30 mx-gutter-md mt-3 rounded-lg border border-error/30 bg-error-container px-4 py-3 text-sm text-on-error-container" dir="rtl">
            {workspaceError}
            <button className="ms-3 underline" onClick={() => setWorkspaceError(null)}>بستن</button>
          </div>
        )}
        {workspaceMessage && (
          <div role="status" className="relative z-30 mx-gutter-md mt-3 rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-sm text-on-surface" dir="rtl">
            {workspaceMessage}
            <button className="ms-3 underline" onClick={() => setWorkspaceMessage(null)}>بستن</button>
          </div>
        )}

        <HeaderBar
          activeModule={activeModule}
          onSelectModule={(mod) => handleNavigate(mod)}
          isDark={isDark}
          onToggleTheme={() => {
            const nextTheme = !isDark;
            void updateWorkspacePreferencesAtomically({ isDark: nextTheme }, currentRole)
              .then(() => setIsDark(nextTheme))
              .catch((error: unknown) => {
                setWorkspaceError(error instanceof Error ? error.message : 'ذخیره پوسته ناموفق بود.');
              });
          }}
          notifications={notifications}
          onNotificationClick={handleNotificationClick}
          onMarkAllRead={handleMarkAllRead}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAuditLog={() => setAuditLogOpen(true)}
          fiscalYear={settings.fiscalYear}
          currentRole={currentRole}
          onChangeRole={handleChangeRole}
        />

        <PWAStatusBanner />

        <div
          className={`loading-shimmer mx-gutter-md lg:mx-gutter-lg mb-1 relative z-20 bg-surface-container-low/40 no-print ${
            isLoading ? 'is-active' : ''
          }`}
          aria-hidden="true"
        />

        <main
          className={`data-stage relative z-10 flex-1 flex flex-col px-gutter-md lg:px-gutter-lg pb-24 lg:pb-gutter-lg no-print ${
            isLoading ? 'is-loading' : ''
          }`}
        >
          <Suspense fallback={<div role="status" aria-live="polite" className="flex min-h-48 items-center justify-center text-sm text-on-surface-variant" dir="rtl">در حال بارگذاری بخش…</div>}>
          {activeModule === 'overview' && (
            <OverviewWorkspace
              journals={journals}
              invoices={invoices}
              fiscalYear={settings.fiscalYear}
              currencyUnit={settings.currencyUnit}
              batches={batches}
              purchaseOrders={purchaseOrders}
              supplierInvoices={supplierInvoices}
              supplierInvoicePayments={supplierInvoicePayments}
              currentRole={currentRole}
              fiscalClosed={Boolean(settings.fiscalClosed)}
              onNavigate={(mod) => handleNavigate(mod)}
              onNavigateZone={handleNavigateZone}
              onOpenNewJournal={() => setNewJournalOpen(true)}
              onOpenBankReconcile={() => setBankReconcileOpen(true)}
              onInspectAccount={(acct) => setInspectAccount(acct)}
              triggerLoad={triggerLoad}
            />
          )}

          {activeModule === 'ledger' && (
            <LedgerWorkspace
              accounts={INITIAL_ACCOUNTS}
              journals={journals}
              onOpenNewJournal={() => setNewJournalOpen(true)}
              onFinalizeJournal={handleFinalizeJournal}
              onInspectAccount={(acct) => setInspectAccount(acct)}
              onPrintJournal={(entry) =>
                setPrintDoc({ kind: 'journal', entry, fiscalYear: settings.fiscalYear })
              }
              canApproveJournals={activeRoleMeta.canApproveJournals}
              triggerLoad={triggerLoad}
              highlightedId={highlightedId}
            />
          )}

          {activeModule === 'invoices' && (
            <InvoicesWorkspace
              invoices={invoices}
              checks={checks}
              journals={journals}
              supplierInvoices={supplierInvoices}
              supplierInvoicePayments={supplierInvoicePayments}
              onRecordSupplierPayment={handleRecordSupplierPayment}
              onReverseSupplierPayment={handleReverseSupplierPayment}
              onConfirmSupplierPaymentReversal={handleConfirmSupplierPaymentReversal}
              onSettleInvoice={handleSettleInvoice}
              onAddInvoice={handleAddInvoice}
              onToggleCheck={handleToggleCheck}
              onOpenBankReconcile={() => setBankReconcileOpen(true)}
              onPrintInvoice={(invoice) =>
                setPrintDoc({
                  kind: 'invoice',
                  invoice,
                  fiscalYear: settings.fiscalYear,
                  vatRate: settings.vatRate,
                })
              }
              canReconcileBank={activeRoleMeta.canReconcileBank}
              canManageInvoices={activeRoleMeta.canManageInvoices}
              triggerLoad={triggerLoad}
            />
          )}

          {activeModule === 'inventory' && (
            <InventoryWorkspace
              batches={batches}
              onDispatchFifo={handleDispatchFifo}
              onAddBatch={handleAddBatch}
              purchaseOrders={purchaseOrders}
              onCreatePurchaseOrder={handleCreatePurchaseOrder}
              canApprovePurchaseOrders={currentRole === 'manager'}
              onApprovePurchaseOrder={handleApprovePurchaseOrder}
              onMarkPurchaseOrderOrdered={handleMarkPurchaseOrderOrdered}
              onReceivePurchaseOrderLine={handleReceivePurchaseOrderLine}
              onCreateSupplierInvoice={handleCreateSupplierInvoice}
              supplierInvoices={supplierInvoices}
              supplierInvoiceAccountMapping={supplierInvoiceAccountMapping}
              canCreateSupplierInvoice={activeRoleMeta.canManageInvoices}
              triggerLoad={triggerLoad}
              highlightedId={highlightedId}
              initialCategory={inventoryCategory}
            />
          )}

          {activeModule === 'assets' && (
            <AssetsWorkspace
              assets={assets}
              journals={journals}
              depreciationPosted={depreciationPosted}
              onPostAssetDepreciationPeriod={handlePostAssetDepreciationPeriod}
              onReverseAssetDepreciation={handleReverseAssetDepreciation}
              onUpdateAssetDepreciationTerms={handleUpdateAssetDepreciationTerms}
              onAcquireFixedAsset={handleAcquireFixedAsset}
              onDisposeFixedAsset={handleDisposeFixedAsset}
              fixedAssetAccountMapping={fixedAssetAccountMapping}
              onUpdateFixedAssetAccountMapping={handleUpdateFixedAssetAccountMapping}
              triggerLoad={triggerLoad}
              highlightedId={highlightedId}
              initialAssetFilter={assetFilter}
            />
          )}

          {activeModule === 'sync' && (
            <SyncWorkspace currentRole={currentRole} />
          )}

          {activeModule === 'reports' && (
            <ReportsWorkspace
              journals={journals}
              invoices={invoices}
              fiscalYear={settings.fiscalYear}
              fiscalClosed={Boolean(settings.fiscalClosed)}
              canCloseFiscalYear={activeRoleMeta.canCloseFiscalYear}
              onCloseFiscalYear={handleCloseFiscalYear}
              onInspectAccount={(acct) => setInspectAccount(acct)}
              onPrintTrialReport={handlePrintTrialReport}
              triggerLoad={triggerLoad}
            />
          )}
          </Suspense>
        </main>
      </div>

      <QuickSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        accounts={INITIAL_ACCOUNTS}
        journals={journals}
        invoices={invoices}
        checks={checks}
        assets={assets}
        batches={batches}
        onNavigate={handleNavigate}
        onInspectAccount={(acct) => setInspectAccount(acct)}
        onRunAction={(act) => {
          if (act === 'new_journal') setNewJournalOpen(true);
          else if (act === 'bank_reconcile') setBankReconcileOpen(true);
          else if (act === 'toggle_theme') {
            const nextTheme = !isDark;
            void updateWorkspacePreferencesAtomically({ isDark: nextTheme }, currentRole)
              .then(() => setIsDark(nextTheme))
              .catch((error: unknown) => {
                setWorkspaceError(error instanceof Error ? error.message : 'ذخیره پوسته ناموفق بود.');
              });
          }
          else if (act === 'audit_log') setAuditLogOpen(true);
          else if (act === 'shortcuts') setShortcutsOpen(true);
        }}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSave={(next) => {
          void updateFiscalSettingsAtomically(next, currentRole)
            .then((committed) => {
              setSettings(committed);
              void readAuditEvents().then(setAuditLogs);
            })
            .catch((error: unknown) => {
              setWorkspaceError(error instanceof Error ? error.message : 'ذخیره تنظیمات در حافظه پایدار ناموفق بود.');
            });
        }}
        onResetDemoData={handleResetDemoData}
        onCreateBackup={handleCreateBackup}
        onRestoreBackup={handleRestoreBackup}
        activeRoleLabel={activeRoleMeta.label}
      />

      <NewJournalModal
        open={newJournalOpen}
        onClose={() => setNewJournalOpen(false)}
        onSave={handleAddJournal}
        nextSequenceNumber={929 + Math.max(0, journals.length - 4)}
      />

      <AccountDrawer
        account={inspectAccount}
        journals={journals}
        onClose={() => setInspectAccount(null)}
        onJumpToJournal={(mod, jvId) => handleNavigate(mod, jvId)}
      />

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />

      <BankReconcileModal
        open={bankReconcileOpen}
        onClose={() => setBankReconcileOpen(false)}
        invoices={invoices}
        onApplyMatches={handleBatchReconcile}
      />

      <AuditLogModal
        open={auditLogOpen}
        onClose={() => setAuditLogOpen(false)}
        logs={auditLogs}
      />
    </div>
  );
}
