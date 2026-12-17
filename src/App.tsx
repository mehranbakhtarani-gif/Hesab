/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AssetsWorkspace } from './components/AssetsWorkspace';
import { BackgroundScene } from './components/BackgroundScene';
import { QuickSearchModal, SettingsModal } from './components/GlobalModals';
import { HeaderBar } from './components/HeaderBar';
import { InventoryWorkspace } from './components/InventoryWorkspace';
import { InvoicesWorkspace } from './components/InvoicesWorkspace';
import { LedgerWorkspace } from './components/LedgerWorkspace';
import { NewJournalModal } from './components/NewJournalModal';
import { OverviewWorkspace } from './components/OverviewWorkspace';
import { ReportsWorkspace } from './components/ReportsWorkspace';
import {
  INITIAL_ACCOUNTS,
  INITIAL_ASSETS,
  INITIAL_CHECKS,
  INITIAL_FIFO_BATCHES,
  INITIAL_INVOICES,
  INITIAL_JOURNALS,
  INITIAL_NOTIFICATIONS,
  INITIAL_SETTINGS,
  formatMillionsLtr,
} from './data/accountingData';
import {
  CheckScheduleItem,
  FifoBatch,
  FiscalSettings,
  FixedAsset,
  InvoiceItem,
  JournalEntry,
  ModuleId,
  NotificationItem,
} from './types';

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('overview');
  const [isDark, setIsDark] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [highlightedId, setHighlightedId] = useState<string | undefined>(undefined);

  const [journals, setJournals] = useState<JournalEntry[]>(INITIAL_JOURNALS);
  const [invoices, setInvoices] = useState<InvoiceItem[]>(INITIAL_INVOICES);
  const [checks, setChecks] = useState<CheckScheduleItem[]>(INITIAL_CHECKS);
  const [assets] = useState<FixedAsset[]>(INITIAL_ASSETS);
  const [batches, setBatches] = useState<FifoBatch[]>(INITIAL_FIFO_BATCHES);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [settings, setSettings] = useState<FiscalSettings>(INITIAL_SETTINGS);
  const [depreciationPosted, setDepreciationPosted] = useState<boolean>(false);

  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [newJournalOpen, setNewJournalOpen] = useState<boolean>(false);

  const loadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setSettingsOpen(false);
        setNewJournalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (loadTimerRef.current) {
        window.clearTimeout(loadTimerRef.current);
      }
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

  const handleAddJournal = useCallback(
    (entry: Omit<JournalEntry, 'id'>) => {
      const nextSeq = 929 + journals.length - 4;
      const newEntry: JournalEntry = {
        ...entry,
        id: `JV-1404-${String(nextSeq).padStart(4, '0')}`,
      };
      triggerLoad(() => {
        setJournals((prev) => [newEntry, ...prev]);
        setActiveModule('ledger');
        setHighlightedId(newEntry.id);
      });
    },
    [journals.length, triggerLoad]
  );

  const handleFinalizeJournal = useCallback(
    (id: string) => {
      triggerLoad(() => {
        setJournals((prev) =>
          prev.map((jv) => (jv.id === id ? { ...jv, status: 'posted' } : jv))
        );
      });
    },
    [triggerLoad]
  );

  const handleSettleInvoice = useCallback(
    (id: string) => {
      triggerLoad(() => {
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.id === id
              ? { ...inv, status: 'settled', statusLabel: 'تسویه شده' }
              : inv
          )
        );
      });
    },
    [triggerLoad]
  );

  const handleAddInvoice = useCallback(
    (inv: Omit<InvoiceItem, 'id'>) => {
      const created: InvoiceItem = {
        ...inv,
        id: `inv-${Date.now()}`,
      };
      triggerLoad(() => {
        setInvoices((prev) => [created, ...prev]);
      });
    },
    [triggerLoad]
  );

  const handleToggleCheck = useCallback((id: string) => {
    setChecks((prev) =>
      prev.map((c) => (c.id === id ? { ...c, settled: !c.settled } : c))
    );
  }, []);

  const handleDispatchFifo = useCallback((sku: string, qty: number) => {
    let remaining = qty;
    let totalCost = 0;

    setBatches((prev) =>
      prev.map((batch) => {
        if (batch.sku !== sku || batch.qtyRemaining <= 0 || remaining <= 0) {
          return batch;
        }
        const take = Math.min(batch.qtyRemaining, remaining);
        remaining -= take;
        totalCost += take * batch.unitCost;
        const nextQty = batch.qtyRemaining - take;
        return {
          ...batch,
          qtyRemaining: nextQty,
          status: nextQty > 0 && nextQty < 100 ? 'reorder' : batch.status,
        };
      })
    );

    if (totalCost > 0) {
      const mLabel = formatMillionsLtr(totalCost);
      const cogsJournal: JournalEntry = {
        id: `JV-1404-FIFO-${String(Math.floor(100 + Math.random() * 899))}`,
        date: '۱۴۰۴/۰۹/۲۹',
        description: `بهای تمام‌شده حواله خروج FIFO (${sku})`,
        debit: totalCost,
        credit: totalCost,
        status: 'posted',
        lines: [
          { accountCode: '۷۰۱۰۱', accountTitle: 'بهای تمام‌شده کالای فروش‌رفته', amount: `+${mLabel}`, side: 'BD' },
          { accountCode: '۱۰۸۰۱', accountTitle: 'موجودی مواد و کالا (FIFO)', amount: `-${mLabel}`, side: 'BS' },
        ],
      };
      setJournals((prev) => [cogsJournal, ...prev]);
    }
  }, []);

  const handleAddBatch = useCallback((batch: Omit<FifoBatch, 'id'>) => {
    setBatches((prev) => [{ ...batch, id: `fifo-${Date.now()}` }, ...prev]);
  }, []);

  const handlePostDepreciation = useCallback(() => {
    if (depreciationPosted) return;
    setDepreciationPosted(true);
    const depEntry: JournalEntry = {
      id: 'JV-1404-0930',
      date: '۱۴۰۴/۰۹/۳۰',
      description: 'سند استهلاک ماهیانه دارایی‌های ثابت آذر ۱۴۰۴',
      debit: 18_900_000,
      credit: 18_900_000,
      status: 'posted',
      lines: [
        { accountCode: '۸۰۲۰۱', accountTitle: 'هزینه استهلاک دارایی‌ها', amount: '+18.9M', side: 'BD' },
        { accountCode: '۱۵۹۰۰', accountTitle: 'استهلاک انباشته', amount: '-18.9M', side: 'BS' },
      ],
    };
    setJournals((prev) => [depEntry, ...prev]);
  }, [depreciationPosted]);

  const handleNotificationClick = useCallback(
    (notif: NotificationItem) => {
      setNotifications((prev) =>
        prev.map((item) => (item.id === notif.id ? { ...item, read: true } : item))
      );
      handleNavigate(notif.targetModule);
    },
    [handleNavigate]
  );

  const handleMarkAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  return (
    <div className="bg-surface text-on-surface font-body antialiased min-h-screen">
      <div className="relative min-h-screen lg:min-h-[1024px] w-full overflow-x-hidden flex flex-col justify-between bg-surface">
        <BackgroundScene activeModule={activeModule} />

        <HeaderBar
          activeModule={activeModule}
          onSelectModule={(mod) => handleNavigate(mod)}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          notifications={notifications}
          onNotificationClick={handleNotificationClick}
          onMarkAllRead={handleMarkAllRead}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          fiscalYear={settings.fiscalYear}
        />

        <div
          className={`loading-shimmer mx-gutter-md lg:mx-gutter-lg mb-1 relative z-20 bg-surface-container-low/40 ${
            isLoading ? 'is-active' : ''
          }`}
          aria-hidden="true"
        />

        <main
          className={`data-stage relative z-10 flex-1 flex flex-col px-gutter-md lg:px-gutter-lg pb-gutter-xl lg:pb-gutter-lg ${
            isLoading ? 'is-loading' : ''
          }`}
        >

          {activeModule === 'overview' && (
            <OverviewWorkspace
              journals={journals}
              invoiceCount={invoices.length}
              onNavigate={(mod) => handleNavigate(mod)}
              onOpenNewJournal={() => setNewJournalOpen(true)}
              triggerLoad={triggerLoad}
            />
          )}

          {activeModule === 'ledger' && (
            <LedgerWorkspace
              accounts={INITIAL_ACCOUNTS}
              journals={journals}
              onOpenNewJournal={() => setNewJournalOpen(true)}
              onFinalizeJournal={handleFinalizeJournal}
              triggerLoad={triggerLoad}
              highlightedId={highlightedId}
            />
          )}

          {activeModule === 'invoices' && (
            <InvoicesWorkspace
              invoices={invoices}
              checks={checks}
              onSettleInvoice={handleSettleInvoice}
              onAddInvoice={handleAddInvoice}
              onToggleCheck={handleToggleCheck}
              triggerLoad={triggerLoad}
            />
          )}

          {activeModule === 'inventory' && (
            <InventoryWorkspace
              batches={batches}
              onDispatchFifo={handleDispatchFifo}
              onAddBatch={handleAddBatch}
              triggerLoad={triggerLoad}
              highlightedId={highlightedId}
            />
          )}

          {activeModule === 'assets' && (
            <AssetsWorkspace
              assets={assets}
              depreciationPosted={depreciationPosted}
              onPostDepreciation={handlePostDepreciation}
              triggerLoad={triggerLoad}
              highlightedId={highlightedId}
            />
          )}

          {activeModule === 'reports' && <ReportsWorkspace triggerLoad={triggerLoad} />}
        </main>
      </div>

      <QuickSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        accounts={INITIAL_ACCOUNTS}
        journals={journals}
        invoices={invoices}
        assets={assets}
        batches={batches}
        onNavigate={handleNavigate}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSave={(next) => triggerLoad(() => setSettings(next))}
      />

      <NewJournalModal
        open={newJournalOpen}
        onClose={() => setNewJournalOpen(false)}
        onSave={handleAddJournal}
        nextSequenceNumber={929 + Math.max(0, journals.length - 4)}
      />
    </div>
  );
}
