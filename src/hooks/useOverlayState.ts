import { useState } from 'react';
import type { InvoiceRecord, JournalEntry, OfflineQueueItem } from '../core/domain/types';
import type { SettingsTabKey } from '../ui/components/SettingsModal';

export interface PrintTargetState {
  invoice?: InvoiceRecord | null;
  journal?: JournalEntry | null;
}

export function useOverlayState() {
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
  const [conflictItemTarget, setConflictItemTarget] = useState<OfflineQueueItem | null>(null);
  const [journalPrefill, setJournalPrefill] = useState<Partial<JournalEntry> | null>(null);
  const [selectedAccount, setSelectedAccount] = useState<{ code: string; title: string } | null>(null);
  const [printTarget, setPrintTarget] = useState<PrintTargetState | null>(null);
  const [sendCustomerInvoice, setSendCustomerInvoice] = useState<InvoiceRecord | null>(null);

  return {
    quickSearchOpen,
    setQuickSearchOpen,
    aiAssistantOpen,
    setAiAssistantOpen,
    settingsModalOpen,
    setSettingsModalOpen,
    settingsInitialTab,
    setSettingsInitialTab,
    auditLogOpen,
    setAuditLogOpen,
    reconcileOpen,
    setReconcileOpen,
    calculatorOpen,
    setCalculatorOpen,
    timeMachineOpen,
    setTimeMachineOpen,
    systemHealthOpen,
    setSystemHealthOpen,
    shortcutHelpOpen,
    setShortcutHelpOpen,
    onboardingOpen,
    setOnboardingOpen,
    mobileQuickEntryOpen,
    setMobileQuickEntryOpen,
    sessionLocked,
    setSessionLocked,
    newJournalModalOpen,
    setNewJournalModalOpen,
    editingJournal,
    setEditingJournal,
    invoiceComposerSignal,
    setInvoiceComposerSignal,
    invoiceComposerTypeSignal,
    setInvoiceComposerTypeSignal,
    actionPaletteOpen,
    setActionPaletteOpen,
    offlineGuideOpen,
    setOfflineGuideOpen,
    offlineQueueOpen,
    setOfflineQueueOpen,
    conflictItemTarget,
    setConflictItemTarget,
    journalPrefill,
    setJournalPrefill,
    selectedAccount,
    setSelectedAccount,
    printTarget,
    setPrintTarget,
    sendCustomerInvoice,
    setSendCustomerInvoice,
  };
}
