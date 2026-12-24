import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MoreActionsMenu } from './MoreActionsMenu';
import { buildMoadianBatchJson, validateMoadianInvoice } from '../data/accountingCore';
import {
  calculateInvoiceTotals,
  computeAgingBreakdown,
  CURRENCY_META,
  DEFAULT_COMPANY_SETTINGS,
  filterAndSortInvoices,
  formatMoney,
  generateNextInvoiceNumber,
  getTodayShamsi,
  INVOICE_TYPE_LABELS,
  numberToPersianWords,
  toPersianDigits,
} from '../data/accountingData';
import { downloadCsvFile } from '../data/exportUtils';
import type { PurchaseOrderRecord } from '../data/purchaseOrders';
import { MOADIAN_PATTERN_LABELS, PRICE_TIER_LABELS } from '../data/enterpriseEngines';
import { loadStored, saveStored, STORAGE_KEYS } from '../data/storage';
import { isEditableTarget, useHardwareBarcodeScanner } from '../hooks/useAccountingShortcuts';
import { MobileTableStatusBar } from './MobileTableStatusBar';
import { LiveTableTotalsBar, TableColumnCustomizer } from './ParityOverlays';
import { QuickPeekCard } from './QuickPeekCard';
import {
  AgingBucketKey,
  ColumnPreferenceMap,
  CompanySettings,
  CostCenterRecord,
  CurrencyRate,
  CurrencyUnit,
  ForeignCurrencyCode,
  InventoryItem,
  InvoicePrintSettings,
  InvoiceRecord,
  InvoiceSortField,
  InvoiceStatus,
  InvoiceType,
  InvoiceUnitMode,
  MoadianInvoiceType,
  MoadianPatternKey,
  PartyRecord,
  PriceTierKey,
  RbacPermissions,
  SavedInvoiceFilterPreset,
} from '../types';

interface InvoicesWorkspaceProps {
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  purchaseOrders: PurchaseOrderRecord[];
  parties: PartyRecord[];
  costCenters: CostCenterRecord[];
  currencies: CurrencyRate[];
  company?: CompanySettings;
  currencyUnit: CurrencyUnit;
  invoiceSettings: InvoicePrintSettings;
  onChangeUnitDisplayMode: (mode: InvoiceUnitMode) => void;
  permissions: RbacPermissions;
  savedPresets: SavedInvoiceFilterPreset[];
  onSavePresets: (next: SavedInvoiceFilterPreset[]) => void;
  pinnedIds: string[];
  onTogglePin: (id: string) => void;
  onAddInvoice: (invoice: InvoiceRecord) => boolean | Promise<boolean>;
  onLinkPurchaseInvoiceToOrder: (invoiceId: string, orderId: string) => boolean | Promise<boolean>;
  onUpdateInvoiceStatus: (id: string, status: InvoiceStatus) => void;
  onBulkUpdateStatus: (ids: string[], status: InvoiceStatus) => Promise<void>;
  onMixedSettleInvoice: (id: string, cashIrr: number, bankIrr: number, chequeIrr: number) => void;
  onConvertProformaToSale: (inv: InvoiceRecord) => void;
  onCreateCorrectiveInvoice: (inv: InvoiceRecord) => void | Promise<void>;
  onPrintInvoice: (invoice: InvoiceRecord) => void;
  onSendToCustomer: (invoice: InvoiceRecord) => void;
  onOpenInvoiceSettings: () => void;
  onNotify?: (msg: string) => void;
  openComposerSignal?: number;
  composerSignalType?: 'sale' | 'purchase';
}

const INVOICE_TYPES: ('all' | InvoiceType)[] = [
  'all',
  'sale',
  'purchase',
  'proforma',
  'sale_return',
  'purchase_return',
  'waste',
];

const INVOICE_STATUS_OPTIONS: ('همه' | InvoiceStatus)[] = [
  'همه',
  'تایید شده',
  'ارسال شده',
  'در انتظار تایید',
  'نیازمند اقدام',
  'تسویه شده',
  'پیش‌نویس',
  'ابطال‌شده',
];

export const InvoicesWorkspace: React.FC<InvoicesWorkspaceProps> = ({
  invoices,
  inventory,
  purchaseOrders,
  parties,
  costCenters,
  currencies,
  company = DEFAULT_COMPANY_SETTINGS,
  currencyUnit,
  invoiceSettings,
  onChangeUnitDisplayMode,
  permissions,
  savedPresets,
  onSavePresets,
  pinnedIds,
  onTogglePin,
  onAddInvoice,
  onLinkPurchaseInvoiceToOrder,
  onUpdateInvoiceStatus,
  onBulkUpdateStatus,
  onMixedSettleInvoice,
  onConvertProformaToSale,
  onCreateCorrectiveInvoice,
  onPrintInvoice,
  onSendToCustomer,
  onOpenInvoiceSettings,
  onNotify,
  openComposerSignal = 0,
  composerSignalType = 'sale',
}) => {
  const [filterType, setFilterType] = useState<'all' | InvoiceType>('all');
  const [statusFilter, setStatusFilter] = useState<string>('همه');
  const [searchScope, setSearchScope] = useState<'all' | 'partyName' | 'invoiceNumber'>('all');
  const [tableQuickFilter, setTableQuickFilter] = useState('');
  const [onlyNeedsAction, setOnlyNeedsAction] = useState(false);
  const [onlyCreditOpen, setOnlyCreditOpen] = useState(false);
  const [onlyFx, setOnlyFx] = useState(false);
  const [onlyReserved, setOnlyReserved] = useState(false);
  const [agingBucket, setAgingBucket] = useState<AgingBucketKey>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortField, setSortField] = useState<InvoiceSortField | null>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inspectedInvoice, setInspectedInvoice] = useState<InvoiceRecord | null>(null);
  const [purchaseOrderToLink, setPurchaseOrderToLink] = useState('');
  const [focusedRowIdx, setFocusedRowIdx] = useState<number>(-1);
  const [quickPeekInv, setQuickPeekInv] = useState<InvoiceRecord | null>(null);
  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [showPresetCreator, setShowPresetCreator] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  useEffect(() => setPurchaseOrderToLink(inspectedInvoice?.purchaseOrderId ?? ''), [inspectedInvoice?.id, inspectedInvoice?.purchaseOrderId]);

  // Advanced Parity Modals (Mixed Settle F9, Consolidated Statement, Split Compare, Inline OCR)
  const [mixedSettleTarget, setMixedSettleTarget] = useState<InvoiceRecord | null>(null);
  const [mixCash, setMixCash] = useState('0');
  const [mixBank, setMixBank] = useState('0');
  const [mixCheque, setMixCheque] = useState('0');
  const [consolidatedOpen, setConsolidatedOpen] = useState(false);
  const [consolidatedParty, setConsolidatedParty] = useState(parties[0]?.name ?? '');
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState(invoices[0]?.id ?? '');
  const [compareRightId, setCompareRightId] = useState(invoices[1]?.id ?? invoices[0]?.id ?? '');
  const [ocrInlineLoading, setOcrInlineLoading] = useState(false);
  const [ocrInlineStatus, setOcrInlineStatus] = useState('');

  // New Invoice Composer Modal State
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerZenMode, setComposerZenMode] = useState(false);
  const [confirmDiscardComposer, setConfirmDiscardComposer] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const partyInputRef = useRef<HTMLInputElement>(null);
  const [colPrefs, setColPrefs] = useState<Record<string, boolean>>(() => {
    const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
    return all.invoices ?? { date: true, creditAmount: true, status: true };
  });

  const toggleCol = (key: string) => {
    setColPrefs((prev) => {
      const next = { ...prev, [key]: prev[key] === false };
      const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
      saveStored(STORAGE_KEYS.columnPrefs, { ...all, invoices: next });
      return next;
    });
  };

  const [lastSignal, setLastSignal] = useState(openComposerSignal);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [newType, setNewType] = useState<InvoiceType>('sale');
  const [newSourceInvoiceId, setNewSourceInvoiceId] = useState('');
  if (openComposerSignal !== lastSignal) {
    setLastSignal(openComposerSignal);
    if (openComposerSignal > 0) {
      setNewType(composerSignalType);
      setComposerOpen(true);
    }
  }
  const [newPriceTier, setNewPriceTier] = useState<PriceTierKey>('wholesale');
  const [newMoadianType, setNewMoadianType] = useState<MoadianInvoiceType>('type1');
  const [newMoadianPattern, setNewMoadianPattern] = useState<MoadianPatternKey>('1_sale');
  const [newCostCenter, setNewCostCenter] = useState(costCenters[0]?.name ?? 'فروش تهران');
  const [newBrokerName, setNewBrokerName] = useState('');
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyEmail, setNewPartyEmail] = useState('');
  const [newWarehouse, setNewWarehouse] = useState('انبار مرکزی FIFO');
  const [newPurchaseOrderId, setNewPurchaseOrderId] = useState('');
  const [newDate, setNewDate] = useState(() => getTodayShamsi());
  const [newDueDate, setNewDueDate] = useState('۱۴۰۴/۱۰/۲۸');
  const [newCurrency, setNewCurrency] = useState<ForeignCurrencyCode>(invoiceSettings.defaultCurrency);

  interface DraftInvoiceLine {
    id: string;
    sku: string;
    productName: string;
    lotNumber: string;
    unit: string;
    qty: string;
    cartons: string;
    bobbins: string;
    unitPrice: string;
    discountPct: string;
    vatPct: string;
  }

  const createEmptyDraftLine = (discountDefault?: string, vatDefault?: string): DraftInvoiceLine => ({
    id: `dl-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    sku: '',
    productName: '',
    lotNumber: '',
    unit: 'کیلوگرم',
    qty: '100',
    cartons: '4',
    bobbins: '48',
    unitPrice: '250000',
    discountPct: discountDefault ?? String(invoiceSettings.defaultDiscountPct),
    vatPct: vatDefault ?? String(invoiceSettings.defaultVatRate),
  });

  const [draftLines, setDraftLines] = useState<DraftInvoiceLine[]>(() => [
    createEmptyDraftLine(
      String(invoiceSettings.defaultDiscountPct),
      String(invoiceSettings.defaultVatRate)
    ),
  ]);
  const [activeLineId, setActiveLineId] = useState<string>('');
  const [newPaymentTerms, setNewPaymentTerms] = useState(invoiceSettings.defaultPaymentTerms);
  const [instantCashSettle, setInstantCashSettle] = useState(false);
  const [formError, setFormError] = useState('');

  const resolveTierPrice = (item: InventoryItem, tier: PriceTierKey): number => {
    if (tier === 'vip') return item.salePriceVip ?? Math.round(item.fifoUnitCost * 1.18);
    if (tier === 'retail') return item.salePriceRetail ?? Math.round(item.fifoUnitCost * 1.32);
    if (tier === 'partner') return item.salePricePartner ?? Math.round(item.fifoUnitCost * 1.12);
    return item.salePriceWholesale ?? Math.round(item.fifoUnitCost * 1.25);
  };

  const agingBreakdown = useMemo(() => computeAgingBreakdown(invoices), [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = tableQuickFilter.trim().toLowerCase();
    const base = filterAndSortInvoices(invoices, {
      search: searchScope === 'all' ? tableQuickFilter : '',
      filterType,
      statusFilter,
      onlyNeedsAction,
      onlyCreditOpen,
      onlyFx,
      agingBucket,
      dateFrom,
      dateTo,
      sortField,
      sortDir,
    });
    const scoped = base.filter((inv) => {
      if (onlyReserved && !inv.isReserved) return false;
      if (q && searchScope === 'partyName') {
        return inv.partyName.toLowerCase().includes(q);
      }
      if (q && searchScope === 'invoiceNumber') {
        return inv.invoiceNumber.toLowerCase().includes(q);
      }
      return true;
    });
    const pinSet = new Set(pinnedIds);
    return [...scoped].sort((a, b) => Number(pinSet.has(b.id)) - Number(pinSet.has(a.id)));
  }, [
    invoices,
    tableQuickFilter,
    searchScope,
    filterType,
    statusFilter,
    onlyNeedsAction,
    onlyCreditOpen,
    onlyFx,
    onlyReserved,
    agingBucket,
    dateFrom,
    dateTo,
    sortField,
    sortDir,
    pinnedIds,
  ]);

  const hasActiveFilters =
    filterType !== 'all' ||
    statusFilter !== 'همه' ||
    Boolean(tableQuickFilter.trim()) ||
    onlyNeedsAction ||
    onlyCreditOpen ||
    onlyFx ||
    onlyReserved ||
    agingBucket !== 'all' ||
    Boolean(dateFrom.trim()) ||
    Boolean(dateTo.trim());

  const resetAllTableFilters = () => {
    setFilterType('all');
    setStatusFilter('همه');
    setTableQuickFilter('');
    setOnlyNeedsAction(false);
    setOnlyCreditOpen(false);
    setOnlyFx(false);
    setOnlyReserved(false);
    setAgingBucket('all');
    setDateFrom('');
    setDateTo('');
    setSortField('date');
    setSortDir('desc');
  };

  const applySavedPreset = (preset: SavedInvoiceFilterPreset) => {
    setFilterType(preset.filterType);
    setTableQuickFilter(preset.quickFilter);
    setOnlyNeedsAction(preset.onlyNeedsAction);
    setOnlyCreditOpen(preset.onlyCreditOpen);
    setOnlyFx(preset.onlyFx);
    setAgingBucket(preset.agingBucket);
  };

  const handleSaveCurrentPreset = () => {
    const label = newPresetLabel.trim();
    if (!label) return;
    const next: SavedInvoiceFilterPreset = {
      id: `preset-${Date.now()}`,
      label,
      filterType,
      quickFilter: tableQuickFilter,
      onlyNeedsAction,
      onlyCreditOpen,
      onlyFx,
      agingBucket,
    };
    onSavePresets([...savedPresets, next]);
    setNewPresetLabel('');
    setShowPresetCreator(false);
  };

  const toggleSortField = (field: InvoiceSortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDir(field === 'partyName' || field === 'invoiceNumber' ? 'asc' : 'desc');
    } else {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredInvoices.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredInvoices.map((i) => i.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const totalOpenAmount = filteredInvoices
    .filter((i) => i.status !== 'تسویه شده' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.creditAmount, 0);

  const selectedCurrencyRate =
    newCurrency === 'IRR'
      ? 1
      : currencies.find((c) => c.code === newCurrency)?.rateToIrr ?? 685_000;

  const computedDraftLines = useMemo(() => {
    return draftLines.map((line) => {
      const qty = Math.max(0, Number(line.qty) || 0);
      const unitPrice = Math.max(0, Number(line.unitPrice) || 0);
      const discountPct = Math.min(100, Math.max(0, Number(line.discountPct) || 0));
      const vatPct = Math.min(30, Math.max(0, Number(line.vatPct) || 0));
      const rawSub = Math.round(qty * unitPrice);
      const discAmt = Math.round((rawSub * discountPct) / 100);
      const net = Math.max(0, rawSub - discAmt);
      const vatAmt = Math.round((net * vatPct) / 100);
      const lineTotal = net + vatAmt;
      return {
        ...line,
        numQty: qty,
        numUnitPrice: unitPrice,
        numDiscountPct: discountPct,
        numVatPct: vatPct,
        rawSub,
        discAmt,
        vatAmt,
        lineTotal,
      };
    });
  }, [draftLines]);

  const composerTotals = useMemo(() => {
    const base = calculateInvoiceTotals({
      items: computedDraftLines.map((l) => ({
        quantity: l.numQty,
        unitPrice: l.numUnitPrice,
        discountPct: l.numDiscountPct,
        vatPct: l.numVatPct,
      })),
      vatRateOverridePct: computedDraftLines[0]?.numVatPct ?? invoiceSettings.defaultVatRate,
      exchangeRate: selectedCurrencyRate,
    });
    const perLineVatSum = computedDraftLines.reduce((s, l) => s + l.vatAmt, 0);
    const hasMixedVat =
      computedDraftLines.length > 1 &&
      computedDraftLines.some((l) => l.numVatPct !== computedDraftLines[0].numVatPct);
    const vatAmount = hasMixedVat ? perLineVatSum : base.vatAmount;
    const grandTotal = Math.max(0, base.subtotal - base.discountAmount) + vatAmount;
    const rate = selectedCurrencyRate > 1 ? selectedCurrencyRate : undefined;
    return {
      subtotal: base.subtotal,
      discountAmount: base.discountAmount,
      vatAmount,
      grandTotal,
      foreignAmount: rate ? Number((grandTotal / rate).toFixed(2)) : undefined,
    };
  }, [computedDraftLines, invoiceSettings.defaultVatRate, selectedCurrencyRate]);

  const composerMoadianPreview = useMemo(() => {
    const matchedParty = parties.find((p) => p.name === newPartyName.trim());
    const validDraftItems = computedDraftLines
      .filter((l) => l.productName.trim().length > 0)
      .map((l, idx) => ({
        id: l.id || `draft-it-${idx}`,
        sku: l.sku || `SKU-${idx + 1}`,
        productName: l.productName.trim(),
        lotNumber: l.lotNumber || 'LOT-1404',
        cartonCount: Math.max(1, Number(l.cartons) || Math.round(l.numQty / 20)),
        bobbinCount: Math.max(0, Number(l.bobbins) || 0),
        quantity: Math.max(1, l.numQty || 1),
        unit: l.unit || 'کیلوگرم',
        unitPrice: Math.max(1, l.numUnitPrice || 1),
        discountPct: l.numDiscountPct,
        vatPct: l.numVatPct,
        lineTotal: l.lineTotal,
      }));
    const draftInv: InvoiceRecord = {
      id: 'draft-preview',
      invoiceNumber: 'DRAFT',
      moadianType: newMoadianType,
      moadianPattern: newMoadianPattern,
      invoiceType: newType,
      partyName: newPartyName.trim() || 'مشتری',
      partyNationalId: matchedParty?.nationalId || matchedParty?.economicCode,
      warehouse: newWarehouse,
      date: newDate,
      dueDate: newDueDate,
      subtotal: composerTotals.subtotal,
      discountAmount: composerTotals.discountAmount,
      vatAmount: composerTotals.vatAmount,
      amount: composerTotals.grandTotal,
      paidAmount: instantCashSettle ? composerTotals.grandTotal : 0,
      creditAmount: instantCashSettle ? 0 : composerTotals.grandTotal,
      currencyCode: newCurrency,
      exchangeRate: selectedCurrencyRate,
      daysOverdue: 0,
      status: 'در انتظار تایید',
      paymentTerms: newPaymentTerms,
      items: validDraftItems,
    };
    return validateMoadianInvoice(draftInv, company, matchedParty);
  }, [
    parties,
    newPartyName,
    newMoadianType,
    newMoadianPattern,
    newType,
    newWarehouse,
    newDate,
    newDueDate,
    composerTotals,
    instantCashSettle,
    newCurrency,
    selectedCurrencyRate,
    newPaymentTerms,
    computedDraftLines,
    company,
  ]);

  const updateDraftLine = (lineId: string, patch: Partial<DraftInvoiceLine>) => {
    setDraftLines((prev) => prev.map((l) => (l.id === lineId ? { ...l, ...patch } : l)));
  };

  const applyPriceTierToDraftLines = (tier: PriceTierKey) => {
    setNewPriceTier(tier);
    setDraftLines((prev) =>
      prev.map((l) => {
        const match = inventory.find(
          (it) => (l.sku && it.sku === l.sku) || (l.productName && it.name === l.productName)
        );
        if (!match) return l;
        return { ...l, unitPrice: String(resolveTierPrice(match, tier)) };
      })
    );
  };

  const applyBarcodeOrProduct = (codeQuery: string) => {
    const q = codeQuery.trim().toLowerCase();
    if (!q) return;
    const match = inventory.find(
      (it) =>
        it.sku.toLowerCase() === q ||
        (it.barcode ?? '').toLowerCase() === q ||
        it.name.toLowerCase().includes(q)
    );
    if (!match) return;
    const tierPrice = resolveTierPrice(match, newPriceTier);
    setDraftLines((prev) => {
      const existingSameSku = prev.find((l) => l.sku === match.sku && l.productName === match.name);
      if (existingSameSku) {
        return prev.map((l) =>
          l.id === existingSameSku.id
            ? {
                ...l,
                qty: String((Number(l.qty) || 0) + 25),
                cartons: String((Number(l.cartons) || 0) + 1),
              }
            : l
        );
      }
      const targetEmpty =
        prev.find((l) => l.id === activeLineId && !l.productName.trim()) ??
        prev.find((l) => !l.productName.trim());
      if (targetEmpty) {
        return prev.map((l) =>
          l.id === targetEmpty.id
            ? {
                ...l,
                sku: match.sku,
                productName: match.name,
                lotNumber: match.lotNumber || 'LOT-1404',
                unit: match.unit || 'کیلوگرم',
                unitPrice: String(tierPrice),
              }
            : l
        );
      }
      const appended: DraftInvoiceLine = {
        ...createEmptyDraftLine(prev[0]?.discountPct, prev[0]?.vatPct),
        sku: match.sku,
        productName: match.name,
        lotNumber: match.lotNumber || 'LOT-1404',
        unit: match.unit || 'کیلوگرم',
        unitPrice: String(tierPrice),
      };
      setActiveLineId(appended.id);
      return [...prev, appended];
    });
    setBarcodeInput('');
  };

  useHardwareBarcodeScanner(composerOpen, (code) => {
    applyBarcodeOrProduct(code);
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (composerOpen) {
        if (e.altKey && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          setComposerZenMode((v) => !v);
        }
        return;
      }
      if (isEditableTarget(e.target)) return;
      if (e.key === '/' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'n' && permissions.canIssueInvoice) {
        e.preventDefault();
        setComposerOpen(true);
      } else if (e.key === 'F9' && permissions.canIssueInvoice) {
        const candidate =
          filteredInvoices.find((i) => selectedIds.includes(i.id) && i.status !== 'تسویه شده') ??
          filteredInvoices.find((i) => i.status !== 'تسویه شده');
        if (candidate) {
          e.preventDefault();
          e.stopPropagation();
          setMixedSettleTarget(candidate);
          setMixCash(String(candidate.creditAmount));
          setMixBank('0');
          setMixCheque('0');
        }
      } else if (
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        e.key.toLowerCase() === 'j' &&
        filteredInvoices.length > 0
      ) {
        e.preventDefault();
        setFocusedRowIdx((prev) => {
          const next = Math.min(filteredInvoices.length - 1, prev + 1);
          const el = document.querySelector(`[data-inv-row="${next}"]`);
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        e.key.toLowerCase() === 'k' &&
        filteredInvoices.length > 0
      ) {
        e.preventDefault();
        setFocusedRowIdx((prev) => {
          const next = prev <= 0 ? 0 : prev - 1;
          const el = document.querySelector(`[data-inv-row="${next}"]`);
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (
        e.key === 'Enter' &&
        focusedRowIdx >= 0 &&
        focusedRowIdx < filteredInvoices.length &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === 'BUTTON' || target?.tagName === 'A') return;
        e.preventDefault();
        setInspectedInvoice(filteredInvoices[focusedRowIdx]);
      } else if (
        e.key === ' ' &&
        focusedRowIdx >= 0 &&
        focusedRowIdx < filteredInvoices.length &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey
      ) {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === 'BUTTON' || target?.tagName === 'A') return;
        e.preventDefault();
        const item = filteredInvoices[focusedRowIdx];
        setQuickPeekInv((cur) => (cur?.id === item.id ? null : item));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [composerOpen, permissions.canIssueInvoice, filteredInvoices, selectedIds, focusedRowIdx]);

  const submitInvoiceRecord = async (asReserve: boolean, keepOpen = false) => {
    const sourceInvoice = invoices.find((item) => item.id === newSourceInvoiceId);
    if ((newType === 'purchase_return' && (!sourceInvoice || sourceInvoice.invoiceType !== 'purchase' || !sourceInvoice.stockPosted)) ||
        (newType === 'sale_return' && (!sourceInvoice || sourceInvoice.invoiceType !== 'sale' || !sourceInvoice.stockPosted))) {
      setFormError(newType === 'sale_return'
        ? 'برای مرجوعی فروش، انتخاب فاکتور فروش ثبت‌شده الزامی است.'
        : 'برای مرجوعی خرید، انتخاب یک فاکتور خرید ثبت‌شده الزامی است.');
      return;
    }
    if (!newPartyName.trim()) {
      setFormError('نام طرف‌حساب الزامی است.');
      return;
    }
    const populated = computedDraftLines.filter((l) => l.productName.trim().length > 0);
    if (populated.length === 0) {
      setFormError('حداقل یک ردیف کالا یا خدمات وارد کنید.');
      return;
    }
    const invalidLine = populated.find(
      (l) => !Number.isFinite(l.numQty) || l.numQty <= 0 || !Number.isFinite(l.numUnitPrice) || l.numUnitPrice <= 0
    );
    if (invalidLine) {
      setFormError(`مقدار و قیمت واحد در ردیف «${invalidLine.productName}» باید بزرگ‌تر از صفر باشند.`);
      return;
    }
    if (newType === 'sale_return' && sourceInvoice) {
      const mappedSourceIds = populated.map((line) => {
        const matchedItem = inventory.find((item) =>
          (line.sku && item.sku === line.sku) || item.name.trim() === line.productName.trim());
        const sku = line.sku || matchedItem?.sku;
        return sourceInvoice.items.find((sourceLine) => sourceLine.sku === sku)?.id;
      });
      const duplicateSourceLine = mappedSourceIds.some((id, index) => !!id && mappedSourceIds.indexOf(id) !== index);
      const unmatched = populated.find((line) => {
        const matchedItem = inventory.find((item) =>
          (line.sku && item.sku === line.sku) || item.name.trim() === line.productName.trim());
        const sku = line.sku || matchedItem?.sku;
        return !sku || sourceInvoice.items.filter((sourceLine) => sourceLine.sku === sku).length !== 1;
      });
      if (unmatched || duplicateSourceLine) {
        setFormError(unmatched
          ? `ردیف کالا «${unmatched.productName}» باید دقیقاً با یک ردیف یکتای فاکتور فروش مبدأ تطبیق داشته باشد.`
          : 'یک ردیف فاکتور فروش مبدأ را نمی‌توان دوبار در یک سند مرجوعی انتخاب کرد.');
        return;
      }
    }

    const prefix =
      newType === 'proforma'
        ? 'PRF-1404-'
        : newType === 'sale_return' || newType === 'purchase_return'
        ? 'RET-1404-'
        : invoiceSettings.invoicePrefix;
    const nextNumber = generateNextInvoiceNumber(prefix, invoiceSettings.nextInvoiceSeq + invoices.length);

    const matchedParty = parties.find((p) => p.name === newPartyName.trim());
    const isInstantPaid = !asReserve && newType !== 'proforma' && instantCashSettle;

    const invoiceItems = populated.map((line, idx) => {
      const matchedInvItem = inventory.find(
        (it) => (line.sku && it.sku === line.sku) || it.name.trim() === line.productName.trim()
      );
      const resolvedSku =
        line.sku || matchedInvItem?.sku || `SKU-${Math.floor(1000 + Math.random() * 8999)}`;
      const resolvedLot = line.lotNumber || matchedInvItem?.lotNumber || 'LOT-1404';
      const sourceMatches = newType === 'sale_return'
        ? sourceInvoice?.items.filter((sourceLine) => sourceLine.sku === resolvedSku) ?? []
        : [];
      return {
        id: `it-${Date.now()}-${idx}`,
        ...(newType === 'sale_return' ? { sourceLineId: sourceMatches[0].id } : {}),
        sku: resolvedSku,
        productName: line.productName.trim(),
        lotNumber: resolvedLot,
        cartonCount: Math.max(1, Number(line.cartons) || Math.round(line.numQty / 20)),
        bobbinCount: Math.max(0, Number(line.bobbins) || 0),
        quantity: line.numQty,
        unit: line.unit || matchedInvItem?.unit || 'کیلوگرم',
        unitPrice: line.numUnitPrice,
        discountPct: line.numDiscountPct,
        vatPct: line.numVatPct,
        lineTotal: line.lineTotal,
      };
    });

    const created: InvoiceRecord = {
      id: `inv-${Date.now()}`,
      invoiceNumber: nextNumber,
      moadianTaxId: `A14040928${1000 + invoices.length}`,
      moadianType: newMoadianType,
      moadianPattern: newMoadianPattern,
      priceTier: newPriceTier,
      costCenter: newCostCenter,
      brokerName: newBrokerName.trim() || undefined,
      isReserved: asReserve,
      invoiceType: newType,
      partyName: newPartyName.trim(),
      partyCode: matchedParty?.code,
      partyPhone: newPartyPhone.trim() || undefined,
      partyEmail: newPartyEmail.trim() || undefined,
      partyNationalId: matchedParty?.nationalId || matchedParty?.economicCode,
      warehouse: newWarehouse,
      ...(newType === 'purchase' && newPurchaseOrderId ? { purchaseOrderId: newPurchaseOrderId } : {}),
      ...((newType === 'purchase_return' || newType === 'sale_return') && newSourceInvoiceId ? { sourceInvoiceId: newSourceInvoiceId } : {}),
      date: newDate.trim() || getTodayShamsi(),
      dueDate: newDueDate.trim() || '۱۴۰۴/۱۰/۲۸',
      subtotal: composerTotals.subtotal,
      discountAmount: composerTotals.discountAmount,
      vatAmount: composerTotals.vatAmount,
      amount: composerTotals.grandTotal,
      paidAmount: isInstantPaid ? composerTotals.grandTotal : 0,
      creditAmount: isInstantPaid ? 0 : composerTotals.grandTotal,
      currencyCode: newCurrency,
      exchangeRate: selectedCurrencyRate,
      foreignAmount: composerTotals.foreignAmount,
      daysOverdue: 0,
      status:
        asReserve || newType === 'proforma'
          ? 'پیش‌نویس'
          : isInstantPaid
          ? 'تسویه شده'
          : 'در انتظار تایید',
      paymentTerms: newPaymentTerms,
      items: invoiceItems,
    };

    if (!(await onAddInvoice(created))) return;
    setFormError('');
    setNewPurchaseOrderId('');
    setNewSourceInvoiceId('');
    setNewPartyName('');
    setNewPartyPhone('');
    setNewPartyEmail('');
    setDraftLines([
      createEmptyDraftLine(
        String(invoiceSettings.defaultDiscountPct),
        String(invoiceSettings.defaultVatRate)
      ),
    ]);
    setBarcodeInput('');
    setInstantCashSettle(false);
    setConfirmDiscardComposer(false);
    if (keepOpen) {
      window.setTimeout(() => partyInputRef.current?.focus(), 40);
    } else {
      setComposerOpen(false);
    }
  };

  const handleDownloadMoadianBatch = () => {
    const { jsonText, validInvoices, rejected } = buildMoadianBatchJson(
      filteredInvoices,
      company,
      parties
    );
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tpis-v2-batch-${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.(
      `فایل دسته‌ای سامانه مودیان TPIS-V2 برای ${toPersianDigits(validInvoices.length)} فاکتور معتبر آماده شد (${toPersianDigits(rejected.length)} مورد رد یا پیش‌فاکتور).`
    );
  };

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    submitInvoiceRecord(false, false);
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Header + AR Aging Summary */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
              مدیریت فاکتورها، پیش‌فاکتورها و تعهدات طرف‌حساب
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              نمایش {toPersianDigits(filteredInvoices.length)} فاکتور از {toPersianDigits(invoices.length)} · مانده اعتباری باز:{' '}
              <span className="font-bold sensitive-money">{formatMoney(totalOpenAmount, currencyUnit)}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TableColumnCustomizer
              columns={[
                { key: 'date', label: 'تاریخ / سررسید' },
                { key: 'creditAmount', label: 'مانده باز' },
                { key: 'status', label: 'وضعیت' },
              ]}
              visibleMap={colPrefs}
              onToggleColumn={toggleCol}
              onResetDefaults={() => {
                const def = { date: true, creditAmount: true, status: true };
                setColPrefs(def);
                const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
                saveStored(STORAGE_KEYS.columnPrefs, { ...all, invoices: def });
              }}
            />
            <MoreActionsMenu
              label="ابزارها"
              icon="more_horiz"
              ariaLabel="ابزارها و خروجی فاکتورها"
              items={[
                {
                  id: 'consolidated',
                  label: 'صورتحساب تجمیعی',
                  icon: 'summarize',
                  onClick: () => setConsolidatedOpen(true),
                },
                {
                  id: 'compare',
                  label: 'مقایسه ۲ فاکتور',
                  icon: 'compare',
                  onClick: () => setCompareModalOpen(true),
                },
                {
                  id: 'template',
                  label: 'تنظیمات قالب و شماره‌گذاری',
                  icon: 'tune',
                  onClick: onOpenInvoiceSettings,
                },
                {
                  id: 'moadian',
                  label: 'خروجی دسته‌ای مودیان TPIS-V2',
                  icon: 'cloud_upload',
                  tone: 'primary',
                  onClick: handleDownloadMoadianBatch,
                },
                {
                  id: 'csv',
                  label: 'خروجی CSV فاکتورها',
                  icon: 'download',
                  onClick: () =>
                    downloadCsvFile(
                      'billion-hesab-invoices.csv',
                      ['شماره فاکتور', 'نوع', 'طرف‌حساب', 'تاریخ', 'سررسید', 'ارز', 'مبلغ کل', 'مانده باز', 'وضعیت'],
                      filteredInvoices.map((inv) => [
                        inv.invoiceNumber,
                        INVOICE_TYPE_LABELS[inv.invoiceType],
                        inv.partyName,
                        inv.date,
                        inv.dueDate,
                        inv.currencyCode,
                        inv.amount,
                        inv.creditAmount,
                        inv.status,
                      ])
                    ),
                },
              ]}
              footer={
                <label className="flex flex-col gap-1 text-[10.5px] font-semibold text-light-on-surface-variant">
                  <span>حالت نمایش واحدهای کالا</span>
                  <select
                    aria-label="تغییر حالت ۱/۲/۳ واحدی فاکتور"
                    value={invoiceSettings.unitDisplayMode}
                    onChange={(e) => onChangeUnitDisplayMode(e.target.value as InvoiceUnitMode)}
                    className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-medium text-light-on-surface dark:text-dark-on-surface"
                  >
                    <option value="1_unit">۱ واحدی (وزن)</option>
                    <option value="2_units">۲ واحدی (وزن + کارتن)</option>
                    <option value="3_units">۳ واحدی (وزن + کارتن + بوبین)</option>
                  </select>
                </label>
              }
            />
            <button
              type="button"
              disabled={!permissions.canIssueInvoice}
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 md:py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add
              </span>
              صدور فاکتور جدید
            </button>
          </div>
        </div>

        {/* Interactive AR Aging Breakdown Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          {agingBreakdown.map((b) => {
            const active = agingBucket === b.key;
            return (
              <button
                key={b.key}
                type="button"
                onClick={() => setAgingBucket(active ? 'all' : b.key)}
                className={`text-right rounded-xl p-2.5 border transition-all cursor-pointer ${
                  active
                    ? 'bg-light-primary/10 dark:bg-dark-primary-container/25 border-light-primary'
                    : 'bg-light-surface-container-low/55 dark:bg-dark-surface-container-low/65 border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/40'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-semibold">{b.label}</span>
                  <span className="font-bold tabular-nums">{toPersianDigits(b.count)} سند</span>
                </div>
                <div className="text-[12px] font-bold tabular-nums sensitive-money">
                  {formatMoney(b.amount, currencyUnit)}
                </div>
              </button>
            );
          })}
        </div>

        {/* Invoice Type Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 pb-1 no-scrollbar border-t border-light-outline-variant dark:border-dark-outline-variant">
          {INVOICE_TYPES.map((tp) => {
            const active = filterType === tp;
            return (
              <button
                key={tp}
                type="button"
                onClick={() => setFilterType(tp)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-light-primary dark:bg-dark-primary-container text-white'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {tp === 'all' ? 'همه فاکتورها' : INVOICE_TYPE_LABELS[tp]}
              </button>
            );
          })}
        </div>

        {/* Mobile Sticky Search & Filter Bar */}
        <div className="sm:hidden sticky top-[62px] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/92 dark:bg-dark-surface-container-low/92 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
          <div className="relative flex-1 min-w-0">
            <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true">
              search
            </span>
            <input
              type="text"
              value={tableQuickFilter}
              onChange={(e) => setTableQuickFilter(e.target.value)}
              aria-label="جستجوی سریع فاکتور"
              placeholder="جستجوی فاکتور یا مشتری..."
              className="w-full h-9 ps-8 pe-2.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[12px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-lg text-[11.5px] font-semibold border shrink-0 cursor-pointer ${
              hasActiveFilters
                ? 'bg-light-primary/10 border-light-primary/40 text-light-primary dark:text-dark-primary'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">tune</span>
            <span>فیلتر</span>
          </button>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllTableFilters}
              aria-label="پاک‌سازی فیلترها"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-primary bg-light-primary/10 shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
            </button>
          )}
        </div>

        {/* Search, Scope, Status, Date Range, Sort & Saved Presets */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2`}>
          <div className="sm:col-span-2 lg:col-span-4 flex gap-1.5 min-w-0">
            <select
              aria-label="دامنه جستجو"
              value={searchScope}
              onChange={(e) => setSearchScope(e.target.value as 'all' | 'partyName' | 'invoiceNumber')}
              className="px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold shrink-0"
            >
              <option value="all">همه فیلدها</option>
              <option value="partyName">طرف‌حساب</option>
              <option value="invoiceNumber">شماره فاکتور</option>
            </select>
            <div className="relative flex-1 min-w-0">
              <span className="material-symbols-outlined text-[17px] text-light-on-surface-variant absolute top-2 start-2.5" aria-hidden="true">
                search
              </span>
              <input
                ref={searchInputRef}
                type="text"
                value={tableQuickFilter}
                onChange={(e) => setTableQuickFilter(e.target.value)}
                aria-label="جستجو در فاکتورها"
                placeholder="جستجو (کلید /) شماره فاکتور، مشتری، کد کالا..."
                className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="وضعیت فاکتور"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              {INVOICE_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st === 'همه' ? 'همه وضعیت‌ها' : st}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="از تاریخ شمسی"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              placeholder="از تاریخ: 1404/06/01"
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
            />
          </div>

          <div className="lg:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="تا تاریخ شمسی"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              placeholder="تا تاریخ: 1404/09/30"
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <select
              aria-label="مرتب‌سازی فاکتورها"
              value={`${sortField ?? 'date'}:${sortDir}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split(':') as [InvoiceSortField, 'asc' | 'desc'];
                setSortField(f);
                setSortDir(d);
              }}
              className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              <option value="date:desc">جدیدترین تاریخ</option>
              <option value="date:asc">قدیمی‌ترین تاریخ</option>
              <option value="grandTotal:desc">بیشترین مبلغ کل</option>
              <option value="creditAmount:desc">بیشترین مانده باز</option>
              <option value="partyName:asc">نام طرف‌حساب (الف-ی)</option>
              <option value="invoiceNumber:asc">شماره فاکتور</option>
            </select>
          </div>
        </div>

        {/* Scope Toggles + Saved Filter Presets + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyNeedsAction((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyNeedsAction
                  ? 'bg-light-error-container text-light-on-error-container border-light-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              نیازمند اقدام / معوق
            </button>
            <button
              type="button"
              onClick={() => setOnlyCreditOpen((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyCreditOpen
                  ? 'bg-warning-container text-on-warning-container border-warning'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              اعتباری / سررسید باز
            </button>
            <button
              type="button"
              onClick={() => setOnlyFx((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyFx
                  ? 'bg-light-tertiary-container text-light-on-tertiary-container border-light-tertiary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              فاکتورهای ارزی (FX)
            </button>
            <button
              type="button"
              onClick={() => setOnlyReserved((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyReserved
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              صف رزرو موقت
            </button>

            <span className="text-light-outline mx-1">|</span>
            {savedPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applySavedPreset(preset)}
                className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary cursor-pointer"
              >
                ★ {preset.label}
              </button>
            ))}
            {showPresetCreator ? (
              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={newPresetLabel}
                  onChange={(e) => setNewPresetLabel(e.target.value)}
                  placeholder="نام پیش‌تنظیم..."
                  className="px-2 py-0.5 rounded border border-light-outline-variant bg-white dark:bg-dark-surface-container text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentPreset}
                  className="px-2 py-0.5 rounded bg-light-primary text-white font-semibold cursor-pointer"
                >
                  ذخیره
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowPresetCreator(true)}
                className="px-2 py-1 rounded-full text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
              >
                + ذخیره فیلتر فعلی
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllTableFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">filter_alt_off</span>
              پاک کردن فیلترها
            </button>
          )}
        </div>

        {/* Multi-select Sticky Bulk Actions & Selected Live Total */}
        {selectedIds.length > 0 && (
          <div className="sticky top-[72px] z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-light-surface-container-lowest/95 dark:bg-dark-surface-container/95 backdrop-blur-md border border-light-primary/40 shadow-lg px-3 py-2 text-[12px] animate-dropdown">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-light-primary dark:text-dark-primary">
                {toPersianDigits(selectedIds.length)} فاکتور انتخاب شده
              </span>
              <span className="text-light-outline dark:text-dark-outline">·</span>
              <span className="text-[11.5px] font-semibold tabular-nums sensitive-money">
                جمع: {formatMoney(
                  filteredInvoices
                    .filter((i) => selectedIds.includes(i.id))
                    .reduce((s, i) => s + i.amount, 0),
                  currencyUnit
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  await onBulkUpdateStatus(selectedIds, 'ارسال شده');
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
              >
                ارسال گروهی به سامانه مودیان
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onBulkUpdateStatus(selectedIds, 'تسویه شده');
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1 rounded-lg bg-success text-white text-[11px] font-semibold cursor-pointer"
              >
                ثبت تسویه گروهی
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onBulkUpdateStatus(selectedIds, 'ابطال‌شده');
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1 rounded-lg bg-light-error-container text-light-on-error-container text-[11px] font-semibold cursor-pointer"
              >
                ابطال گروهی
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2 py-1 text-[11px] underline cursor-pointer"
              >
                لغو انتخاب
              </button>
            </div>
          </div>
        )}
      </article>

      {/* Invoices Table + Optional Side Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        <article
          className={`${
            inspectedInvoice ? 'xl:col-span-8' : 'xl:col-span-12'
          } bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento min-w-0`}
        >
          {filteredInvoices.length === 0 ? (
            <div className="py-10 text-center flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-[32px] text-light-on-surface-variant">
                receipt_long
              </span>
              <p className="text-[13px] font-semibold">فاکتوری با این فیلترها یافت نشد.</p>
              <button
                type="button"
                onClick={resetAllTableFilters}
                className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
              >
                پاک کردن فیلترها
              </button>
            </div>
          ) : (
            <>
            {/* Mobile Card View (<md) */}
            <div className="md:hidden space-y-2.5">
              {filteredInvoices.map((inv) => {
                const isSelected = selectedIds.includes(inv.id);
                const isPinned = pinnedIds.includes(inv.id);
                return (
                  <div
                    key={inv.id}
                    className={`bh-mobile-card ${
                      inspectedInvoice?.id === inv.id ? 'border-light-primary/60 bg-light-primary/5 dark:bg-dark-primary-container/15' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          className="mt-1 w-4 h-4 shrink-0"
                          aria-label={`انتخاب فاکتور ${inv.invoiceNumber}`}
                          checked={isSelected}
                          onChange={() => toggleSelectOne(inv.id)}
                        />
                        <button
                          type="button"
                          onClick={() => setInspectedInvoice(inv)}
                          className="text-right min-w-0 cursor-pointer"
                        >
                          <div className="font-mono text-[12.5px] font-bold text-light-tertiary dark:text-dark-tertiary truncate" dir="ltr">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            {INVOICE_TYPE_LABELS[inv.invoiceType]} · {inv.date}
                          </div>
                        </button>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                          inv.status === 'تسویه شده' || inv.status === 'تایید شده'
                            ? 'bg-success-container text-on-success-container'
                            : inv.status === 'نیازمند اقدام' || inv.status === 'ابطال‌شده'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="min-w-0">
                        <div className="font-bold truncate">{inv.partyName}</div>
                        <div className="text-[11px] text-light-on-surface-variant truncate">
                          سررسید: {inv.dueDate}
                        </div>
                      </div>
                      <div className="text-end shrink-0 tabular-nums sensitive-money">
                        <div className="font-bold text-[13px]">{formatMoney(inv.amount, currencyUnit)}</div>
                        <div className="text-[10.5px] text-light-on-surface-variant">
                          {inv.creditAmount > 0 ? `مانده: ${formatMoney(inv.creditAmount, currencyUnit)}` : 'تسویه کامل'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      <button
                        type="button"
                        onClick={() => onTogglePin(inv.id)}
                        aria-label={`سنجاق فاکتور ${inv.invoiceNumber}`}
                        className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border cursor-pointer ${
                          isPinned
                            ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300'
                            : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px]">push_pin</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintInvoice(inv)}
                        aria-label={`چاپ و PDF فاکتور ${inv.invoiceNumber}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[17px]">print</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendToCustomer(inv)}
                        className="inline-flex items-center gap-1 px-3 h-9 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11.5px] font-semibold cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">send</span>
                        <span>ارسال</span>
                      </button>
                      {inv.status !== 'تسویه شده' && permissions.canIssueInvoice && ['sale', 'purchase', 'sale_return', 'purchase_return'].includes(inv.invoiceType) && (
                        <button
                          type="button"
                          onClick={() => {
                            setMixedSettleTarget(inv);
                            setMixCash(String(inv.creditAmount));
                            setMixBank('0');
                            setMixCheque('0');
                          }}
                          className="px-3 h-9 rounded-lg bg-light-primary text-white text-[11.5px] font-bold cursor-pointer"
                        >
                          تسویه
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Tablet & Desktop Table View (md+) */}
            <div className="hidden md:block overflow-x-auto max-h-[68vh] bh-table-sticky-head">
            <table className="w-full min-w-[640px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <th className="py-2 px-2">
                    <input
                      type="checkbox"
                      aria-label="انتخاب همه فاکتورها"
                      checked={selectedIds.length === filteredInvoices.length && filteredInvoices.length > 0}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className="py-2 px-2">
                    <button type="button" onClick={() => toggleSortField('invoiceNumber')} className="hover:text-light-primary cursor-pointer font-bold">
                      شماره / نوع
                    </button>
                  </th>
                  <th className="py-2 px-2">
                    <button type="button" onClick={() => toggleSortField('partyName')} className="hover:text-light-primary cursor-pointer font-bold">
                      طرف‌حساب
                    </button>
                  </th>
                  {colPrefs.date !== false && (
                    <th className="hidden lg:table-cell py-2 px-2">
                      <button type="button" onClick={() => toggleSortField('date')} className="hover:text-light-primary cursor-pointer font-bold">
                        تاریخ / سررسید
                      </button>
                    </th>
                  )}
                  <th className="py-2 px-2 text-end">
                    <button type="button" onClick={() => toggleSortField('grandTotal')} className="hover:text-light-primary cursor-pointer font-bold">
                      مبلغ کل
                    </button>
                  </th>
                  {colPrefs.creditAmount !== false && (
                    <th className="py-2 px-2 text-end">
                      <button type="button" onClick={() => toggleSortField('creditAmount')} className="hover:text-light-primary cursor-pointer font-bold">
                        مانده باز
                      </button>
                    </th>
                  )}
                  {colPrefs.status !== false && <th className="py-2 px-2 text-center">وضعیت</th>}
                  <th className="py-2 px-2 text-end bh-sticky-col-end">چاپ · PDF · ارسال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredInvoices.map((inv, idx) => (
                  <tr
                    key={inv.id}
                    data-inv-row={idx}
                    onClick={() => setFocusedRowIdx(idx)}
                    className={`hover:bg-light-surface-container-low/65 dark:hover:bg-dark-surface-container/55 transition-colors ${
                      inspectedInvoice?.id === inv.id
                        ? 'bg-light-primary/5 dark:bg-dark-primary-container/15'
                        : ''
                    } ${
                      focusedRowIdx === idx
                        ? 'ring-2 ring-inset ring-light-primary/55 bg-light-primary/[0.04] dark:bg-dark-primary-container/20'
                        : ''
                    }`}
                  >
                    <td className="py-2.5 px-2">
                      <input
                        type="checkbox"
                        aria-label={`انتخاب فاکتور ${inv.invoiceNumber}`}
                        checked={selectedIds.includes(inv.id)}
                        onChange={() => toggleSelectOne(inv.id)}
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <button
                        type="button"
                        onClick={() => setInspectedInvoice(inv)}
                        className="text-right cursor-pointer group"
                      >
                        <div className="font-mono font-bold text-light-tertiary dark:text-dark-tertiary group-hover:underline" dir="ltr">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {INVOICE_TYPE_LABELS[inv.invoiceType]}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold">{inv.partyName}</div>
                      <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {inv.warehouse}
                      </div>
                    </td>
                    {colPrefs.date !== false && (
                      <td className="hidden lg:table-cell py-2.5 px-2 tabular-nums">
                        <div>{inv.date}</div>
                        <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          سررسید: {inv.dueDate}
                        </div>
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      <div className="font-bold">{formatMoney(inv.amount, currencyUnit)}</div>
                      {inv.currencyCode !== 'IRR' && (
                        <div className="text-[10.5px] font-mono text-light-tertiary dark:text-dark-tertiary" dir="ltr">
                          {inv.foreignAmount} {inv.currencyCode}
                        </div>
                      )}
                    </td>
                    {colPrefs.creditAmount !== false && (
                      <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                        {inv.creditAmount > 0 ? formatMoney(inv.creditAmount, currencyUnit) : 'تسویه'}
                      </td>
                    )}
                    {colPrefs.status !== false && (
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            inv.status === 'تسویه شده' || inv.status === 'تایید شده'
                              ? 'bg-success-container text-on-success-container'
                              : inv.status === 'نیازمند اقدام' || inv.status === 'ابطال‌شده'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-end bh-sticky-col-end">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onTogglePin(inv.id)}
                          title="سنجاق به بالای فهرست"
                          aria-label={`سنجاق فاکتور ${inv.invoiceNumber}`}
                          className={`p-1.5 rounded-lg border cursor-pointer ${
                            pinnedIds.includes(inv.id)
                              ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300'
                              : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[15px]">push_pin</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintInvoice(inv)}
                          title="پیش‌نمایش چاپ و دانلود PDF"
                          aria-label={`چاپ و PDF فاکتور ${inv.invoiceNumber}`}
                          className="p-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">print</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendToCustomer(inv)}
                          title="ارسال به مشتری (واتساپ، تلگرام، بله، روبیکا، ایمیل، لینک)"
                          aria-label={`ارسال به مشتری ${inv.invoiceNumber}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">send</span>
                          <span>ارسال</span>
                        </button>
                        {inv.invoiceType === 'proforma' && permissions.canIssueInvoice && (
                          <button
                            type="button"
                            onClick={() => onConvertProformaToSale(inv)}
                            className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            تبدیل به فروش
                          </button>
                        )}
                        {inv.status !== 'تسویه شده' && permissions.canIssueInvoice && ['sale', 'purchase', 'sale_return', 'purchase_return'].includes(inv.invoiceType) && (
                          <button
                            type="button"
                            onClick={() => {
                              setMixedSettleTarget(inv);
                              setMixCash(String(inv.creditAmount));
                              setMixBank('0');
                              setMixCheque('0');
                            }}
                            title="تسویه ترکیبی نقد، بانک/POS و چک (F9)"
                            className="px-2 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11px] font-semibold hover:bg-light-primary hover:text-white cursor-pointer"
                          >
                            تسویه (F9)
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            </>
          )}
          <LiveTableTotalsBar
            count={filteredInvoices.length}
            selectedCount={selectedIds.length}
            currencyUnit={currencyUnit}
            metrics={[
              {
                label: 'جمع کل مبلغ',
                valueIrr: filteredInvoices.reduce((s, i) => s + i.amount, 0),
              },
              {
                label: 'جمع مانده باز',
                valueIrr: totalOpenAmount,
                tone: 'danger',
              },
            ]}
          />
        </article>

        {/* Inspector Drawer Card */}
        {inspectedInvoice && (
          <aside className="xl:col-span-4 xl:sticky xl:top-[80px] self-start bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
              <div>
                <h2 className="font-title text-[14px] font-bold">
                  جزئیات فاکتور {inspectedInvoice.invoiceNumber}
                </h2>
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {inspectedInvoice.partyName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectedInvoice(null)}
                aria-label="بستن جزئیات فاکتور"
                className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="text-[12px] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">شناسه مودیان:</span>
                <span className="font-mono">{inspectedInvoice.moadianTaxId ?? 'ثبت‌نشده'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">شرایط پرداخت:</span>
                <span>{inspectedInvoice.paymentTerms}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">مالیات و تخفیف:</span>
                <span className="tabular-nums sensitive-money">
                  مالیات {formatMoney(inspectedInvoice.vatAmount, currencyUnit)} · تخفیف{' '}
                  {formatMoney(inspectedInvoice.discountAmount, currencyUnit)}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-[11px]">
                <strong>به حروف:</strong> {numberToPersianWords(inspectedInvoice.amount, currencyUnit)}
              </div>
            </div>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2">
              <div className="text-[11px] font-bold mb-1.5">اقلام کالا ({toPersianDigits(inspectedInvoice.items.length)} ردیف):</div>
              <div className="space-y-1.5">
                {inspectedInvoice.items.map((it) => (
                  <div
                    key={it.id}
                    className="p-2 rounded-lg bg-light-surface-container-low/75 dark:bg-dark-surface-container/65 border border-light-outline-variant dark:border-dark-outline-variant text-[11px]"
                  >
                    <div className="font-semibold">{it.productName}</div>
                    <div className="flex justify-between text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 tabular-nums">
                      <span>
                        {toPersianDigits(it.quantity)} {it.unit} · {it.lotNumber ?? '-'}
                      </span>
                      <span className="font-bold text-light-on-surface dark:text-dark-on-surface sensitive-money">
                        {formatMoney(it.lineTotal, currencyUnit)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {inspectedInvoice.invoiceType === 'purchase' && (
              <div className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-3 space-y-2">
                <div className="text-[11px] font-bold">تطبیق فاکتور خرید با سفارش</div>
                <select
                  value={purchaseOrderToLink}
                  onChange={(event) => setPurchaseOrderToLink(event.target.value)}
                  className="w-full rounded-lg border border-light-outline-variant bg-transparent px-2 py-2 text-[11px]"
                  disabled={!permissions.canEditInventory || Boolean(inspectedInvoice.purchaseOrderId)}
                >
                  <option value="">انتخاب سفارش خرید دارای دریافت</option>
                  {purchaseOrders.filter((order) => order.lines.some((line) => line.receivedQuantity > 0) &&
                    order.status !== 'لغوشده').map((order) => (
                    <option key={order.id} value={order.id}>{order.orderNumber} · {order.supplierName}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!purchaseOrderToLink || !permissions.canEditInventory || Boolean(inspectedInvoice.purchaseOrderId)}
                  onClick={async () => {
                    if (await onLinkPurchaseInvoiceToOrder(inspectedInvoice.id, purchaseOrderToLink)) {
                      setInspectedInvoice({ ...inspectedInvoice, purchaseOrderId: purchaseOrderToLink });
                    }
                  }}
                  className="w-full rounded-lg bg-light-primary dark:bg-dark-primary-container px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-40"
                >
                  بررسی و اتصال به سفارش
                </button>
                <p className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  اتصال فقط پس از تطبیق تأمین‌کننده و مقدار دریافت‌شده انجام می‌شود؛ سفارش به‌تنهایی بدهی ایجاد نمی‌کند.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => onPrintInvoice(inspectedInvoice)}
                className="py-2 rounded-xl bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold cursor-pointer"
              >
                چاپ و دانلود PDF
              </button>
              <button
                type="button"
                onClick={() => onSendToCustomer(inspectedInvoice)}
                className="py-2 rounded-xl bg-emerald-600 text-white text-[12px] font-semibold cursor-pointer"
              >
                ارسال به مشتری
              </button>
              {inspectedInvoice.invoiceType === 'sale' && permissions.canIssueInvoice && (
                <button
                  type="button"
                  onClick={async () => await onCreateCorrectiveInvoice(inspectedInvoice)}
                  className="col-span-2 py-1.5 rounded-xl bg-amber-600/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11.5px] font-semibold cursor-pointer"
                >
                  صدور صورتحساب اصلاحی سامانه مودیان
                </button>
              )}
              {inspectedInvoice.status !== 'ابطال‌شده' && permissions.canIssueInvoice && (
                <button
                  type="button"
                  onClick={() => onUpdateInvoiceStatus(inspectedInvoice.id, 'ابطال‌شده')}
                  className="col-span-2 py-1.5 rounded-xl bg-light-error-container text-light-on-error-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
                >
                  ابطال فاکتور
                </button>
              )}
              {inspectedInvoice.status !== 'تسویه شده' && permissions.canIssueInvoice && (
                <button
                  type="button"
                  onClick={() => onUpdateInvoiceStatus(inspectedInvoice.id, 'تسویه شده')}
                  className="col-span-2 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
                >
                  تسویه یکجا نقدی
                </button>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* New Invoice Composer Modal */}
      {composerOpen && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center ${composerZenMode ? 'p-0' : 'p-4'} bg-slate-950/55 backdrop-blur-sm`}
          role="dialog"
          aria-modal="true"
          aria-label="صدور فاکتور جدید"
          onClick={() => {
            const hasDraftItems = draftLines.some((l) => l.productName.trim().length > 0);
            if ((newPartyName.trim() || hasDraftItems) && !confirmDiscardComposer) {
              setConfirmDiscardComposer(true);
            } else {
              setConfirmDiscardComposer(false);
              setComposerOpen(false);
            }
          }}
        >
          <form
            onSubmit={handleCreateInvoice}
            onKeyDown={(e) => {
              if (e.altKey && e.key === 'Enter') {
                e.preventDefault();
                submitInvoiceRecord(false, true);
              } else if (e.altKey && e.key.toLowerCase() === 's') {
                e.preventDefault();
                submitInvoiceRecord(false, false);
              } else if (
                e.key === 'Enter' &&
                !(e.target instanceof HTMLTextAreaElement) &&
                !(e.target instanceof HTMLButtonElement) &&
                (e.target as HTMLElement).getAttribute('placeholder')?.includes('بارکد') !== true
              ) {
                e.preventDefault();
                const focusables = Array.from(
                  e.currentTarget.querySelectorAll<HTMLElement>('input, select, textarea, button[type="submit"]')
                ).filter((el) => !el.hasAttribute('disabled'));
                const idx = focusables.indexOf(e.target as HTMLElement);
                if (idx >= 0 && idx < focusables.length - 1) focusables[idx + 1].focus();
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${composerZenMode ? 'max-w-6xl h-[96dvh] rounded-xl' : 'max-w-4xl max-h-[92dvh] rounded-2xl'} bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-3 overflow-y-auto`}
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
              <div>
                <h2 className="font-title text-[16px] font-bold">صدور فاکتور چندسطری / پیش‌فاکتور</h2>
                <span className="text-[10.5px] text-light-on-surface-variant">
                  بزرگنمایی: <kbd dir="ltr" className="font-mono">Alt+Z</kbd> · ذخیره: <kbd dir="ltr" className="font-mono">Alt+S</kbd> · ثبت و بعدی: <kbd dir="ltr" className="font-mono">Alt+Enter</kbd>
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setComposerZenMode((v) => !v)}
                  title="حالت تمام‌صفحه فرم (Alt+Z)"
                  className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {composerZenMode ? 'fullscreen_exit' : 'fullscreen'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const hasDraftItems = draftLines.some((l) => l.productName.trim().length > 0);
                    if ((newPartyName.trim() || hasDraftItems) && !confirmDiscardComposer) {
                      setConfirmDiscardComposer(true);
                    } else {
                      setConfirmDiscardComposer(false);
                      setComposerOpen(false);
                    }
                  }}
                  className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>

            {confirmDiscardComposer && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2 text-[11.5px]">
                <span className="font-bold">اطلاعات فاکتور هنوز ثبت نشده است. بستن فرم؟</span>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setConfirmDiscardComposer(false)} className="px-2.5 py-1 rounded bg-light-surface-container cursor-pointer">
                    ادامه ویرایش
                  </button>
                  <button type="button" onClick={() => { setConfirmDiscardComposer(false); setComposerOpen(false); }} className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer">
                    بستن فرم
                  </button>
                </div>
              </div>
            )}

            {formError && (
              <div className="animate-shake p-2.5 rounded-lg bg-light-error-container text-light-on-error-container text-[12px] font-semibold">
                {formError}
              </div>
            )}

            {/* Quick Barcode / SKU Lookup Bar + Inline Gemini Vision OCR */}
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]">
              <span className="material-symbols-outlined text-[18px] text-light-tertiary">qr_code_scanner</span>
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyBarcodeOrProduct(barcodeInput);
                  }
                }}
                placeholder="اسکن بارکد یا تایپ کد SKU کالا (مثلاً YRN-402) و Enter..."
                className="flex-1 min-w-[180px] bg-transparent outline-none"
              />
              <button
                type="button"
                onClick={() => applyBarcodeOrProduct(barcodeInput)}
                className="px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
              >
                انتخاب کالا
              </button>
              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer">
                <span className="material-symbols-outlined text-[14px]">document_scanner</span>
                <span>{ocrInlineLoading ? 'در حال OCR...' : 'اسکن تصویر فاکتور (OCR)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setOcrInlineLoading(true);
                    setOcrInlineStatus('در حال استخراج اطلاعات با Gemini Vision...');
                    const reader = new FileReader();
                    reader.onload = async () => {
                      try {
                        const resp = await fetch('/api/ai/vision-scan', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            imageBase64: reader.result,
                            mimeType: file.type || 'image/jpeg',
                            note: 'فاکتور فروش یا خرید',
                          }),
                        });
                        const data = await resp.json();
                        if (data.ok && data.extracted) {
                          if (data.extracted.partyName) setNewPartyName(data.extracted.partyName);
                          setDraftLines((prev) =>
                            prev.map((l, idx) =>
                              idx === 0
                                ? {
                                    ...l,
                                    productName: data.extracted.productOrDescription || l.productName,
                                    qty: data.extracted.quantity ? String(data.extracted.quantity) : l.qty,
                                    unitPrice: data.extracted.unitPriceIrr ? String(data.extracted.unitPriceIrr) : l.unitPrice,
                                  }
                                : l
                            )
                          );
                          setOcrInlineStatus('اطلاعات فاکتور از تصویر با موفقیت پر شد.');
                        } else {
                          setOcrInlineStatus(data.error || 'خطا در تحلیل تصویر OCR');
                        }
                      } catch {
                        setOcrInlineStatus('سرویس OCR در دسترس نیست.');
                      } finally {
                        setOcrInlineLoading(false);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            </div>
            {ocrInlineStatus && (
              <div className="px-3 py-1.5 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold">
                {ocrInlineStatus}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع سند</span>
                <select
                  value={newType}
                  onChange={(e) => {
                    const nextType = e.target.value as InvoiceType;
                    setNewType(nextType);
                    if (nextType !== 'purchase_return' && nextType !== 'sale_return') setNewSourceInvoiceId('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(INVOICE_TYPE_LABELS) as InvoiceType[]).map((k) => (
                    <option key={k} value={k}>
                      {INVOICE_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              {(newType === 'purchase_return' || newType === 'sale_return') && (
                <label className="flex flex-col gap-1 sm:col-span-3">
                  <span className="font-semibold">{newType === 'sale_return' ? 'فاکتور فروش مبدأ (الزامی)' : 'فاکتور خرید مبدأ (الزامی)'}</span>
                  <select
                    aria-label={newType === 'sale_return' ? 'فاکتور فروش مبدأ' : 'فاکتور خرید مبدأ (الزامی)'}
                    value={newSourceInvoiceId}
                    onChange={(e) => {
                      const source = invoices.find((item) => item.id === e.target.value);
                      setNewSourceInvoiceId(e.target.value);
                      if (source) {
                        setNewPartyName(source.partyName);
                        setNewPartyPhone(source.partyPhone ?? '');
                        setNewPartyEmail(source.partyEmail ?? '');
                        setNewWarehouse(source.warehouse);
                      }
                    }}
                    required
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="">انتخاب فاکتور {newType === 'sale_return' ? 'فروش' : 'خرید'} ثبت‌شده</option>
                    {invoices.filter((item) => item.invoiceType === (newType === 'sale_return' ? 'sale' : 'purchase') && item.stockPosted).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.invoiceNumber} — {item.partyName} — {item.date}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {newType === 'sale_return'
                      ? 'هر ردیف باید با کالای فاکتور فروش مبدأ تطبیق یکتا داشته باشد؛ مقدار برگشتی بیش از فروش پذیرفته نمی‌شود.'
                      : 'مقدار مرجوعی فقط از موجودی باقی‌ماندهٔ لایه‌های FIFO همین فاکتور قابل ثبت است.'}
                  </span>
                </label>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-semibold">سطح قیمت فروش</span>
                <select
                  value={newPriceTier}
                  onChange={(e) => applyPriceTierToDraftLines(e.target.value as PriceTierKey)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(PRICE_TIER_LABELS) as PriceTierKey[]).map((pt) => (
                    <option key={pt} value={pt}>{PRICE_TIER_LABELS[pt]}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">ارز فاکتور</span>
                <select
                  value={newCurrency}
                  onChange={(e) => setNewCurrency(e.target.value as ForeignCurrencyCode)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(CURRENCY_META) as ForeignCurrencyCode[]).map((code) => (
                    <option key={code} value={code}>
                      {code} — {CURRENCY_META[code].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع صورتحساب مودیان</span>
                <select
                  value={newMoadianType}
                  onChange={(e) => setNewMoadianType(e.target.value as MoadianInvoiceType)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="type1">نوع اول (به‌همراه مشخصات خریدار)</option>
                  <option value="type2">نوع دوم (بدون نیاز به مشخصات خریدار)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">الگوی مودیان (۱ تا ۷)</span>
                <select
                  value={newMoadianPattern}
                  onChange={(e) => setNewMoadianPattern(e.target.value as MoadianPatternKey)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(MOADIAN_PATTERN_LABELS) as MoadianPatternKey[]).map((pk) => (
                    <option key={pk} value={pk}>{MOADIAN_PATTERN_LABELS[pk].label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">انبار تحویل</span>
                <select
                  value={newWarehouse}
                  onChange={(e) => setNewWarehouse(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="انبار مرکزی FIFO">انبار مرکزی FIFO</option>
                  <option value="انبار گمرک شهید رجایی">انبار گمرک شهید رجایی</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              {newType === 'purchase' && (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">سفارش خرید مرتبط (اختیاری)</span>
                  <select
                    value={newPurchaseOrderId}
                    onChange={(event) => setNewPurchaseOrderId(event.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="">بدون اتصال به سفارش</option>
                    {purchaseOrders.filter((order) => order.lines.some((line) => line.receivedQuantity > 0) &&
                      order.status !== 'لغوشده').map((order) => (
                      <option key={order.id} value={order.id}>{order.orderNumber} · {order.supplierName}</option>
                    ))}
                  </select>
                  <span className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    اتصال فقط با تطبیق مقدار دریافت‌شده و ارزش خالص فاکتور پذیرفته می‌شود.
                  </span>
                </label>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-semibold">نام مشتری / طرف‌حساب *</span>
                <input
                  ref={partyInputRef}
                  type="text"
                  list="party-suggestions"
                  required
                  value={newPartyName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewPartyName(val);
                    const matched = parties.find((p) => p.name === val);
                    if (matched) {
                      if (matched.phone) setNewPartyPhone(matched.phone);
                      if (matched.email) setNewPartyEmail(matched.email);
                      applyPriceTierToDraftLines(matched.priceTier);
                      if (matched.discountPct > 0) {
                        setDraftLines((prev) =>
                          prev.map((l) => ({ ...l, discountPct: String(matched.discountPct) }))
                        );
                      }
                    }
                  }}
                  placeholder="مثلاً: نساجی کویر یزد"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <datalist id="party-suggestions">
                  {parties.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">موبایل مشتری</span>
                <input
                  type="text"
                  dir="ltr"
                  value={newPartyPhone}
                  onChange={(e) => setNewPartyPhone(e.target.value)}
                  placeholder="09123456789"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ایمیل مشتری</span>
                <input
                  type="email"
                  dir="ltr"
                  value={newPartyEmail}
                  onChange={(e) => setNewPartyEmail(e.target.value)}
                  placeholder="ap@company.ir"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">مرکز هزینه</span>
                <select
                  value={newCostCenter}
                  onChange={(e) => setNewCostCenter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {costCenters.map((cc) => (
                    <option key={cc.id} value={cc.name}>{cc.code} — {cc.name}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">بازاریاب / واسطه (پورسانت)</span>
                <input
                  type="text"
                  value={newBrokerName}
                  onChange={(e) => setNewBrokerName(e.target.value)}
                  placeholder="اختیاری..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
            </div>

            <datalist id="inventory-product-suggestions">
              {inventory.map((it) => (
                <option key={it.id} value={it.name}>
                  {it.sku} — موجودی: {toPersianDigits(it.qtyOnHand)} {it.unit}
                </option>
              ))}
            </datalist>

            {/* Multi-line Items Editor */}
            <div className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 p-3 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[12.5px] font-bold">اقلام کالا و خدمات فاکتور</span>
                  <span className="px-2 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-[10.5px] font-bold">
                    {toPersianDigits(draftLines.length)} ردیف
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const last = draftLines[draftLines.length - 1];
                    const nextLine = createEmptyDraftLine(
                      last?.discountPct ?? String(invoiceSettings.defaultDiscountPct),
                      last?.vatPct ?? String(invoiceSettings.defaultVatRate)
                    );
                    setDraftLines((prev) => [...prev, nextLine]);
                    setActiveLineId(nextLine.id);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                  افزودن ردیف کالا
                </button>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                {computedDraftLines.map((line, idx) => (
                  <div
                    key={line.id}
                    onFocus={() => setActiveLineId(line.id)}
                    className="rounded-xl border border-light-outline-variant/80 dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-2.5 flex flex-col gap-2 text-[11.5px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                        <span className="w-5 h-5 rounded-md bg-light-surface-container dark:bg-dark-surface-container text-[10.5px] font-bold flex items-center justify-center shrink-0">
                          {toPersianDigits(idx + 1)}
                        </span>
                        <input
                          type="text"
                          list="inventory-product-suggestions"
                          value={line.productName}
                          onChange={(e) => {
                            const val = e.target.value;
                            const match = inventory.find((it) => it.name === val);
                            if (match) {
                              updateDraftLine(line.id, {
                                productName: val,
                                sku: match.sku,
                                lotNumber: match.lotNumber || 'LOT-1404',
                                unit: match.unit || 'کیلوگرم',
                                unitPrice: String(resolveTierPrice(match, newPriceTier)),
                              });
                            } else {
                              updateDraftLine(line.id, { productName: val });
                            }
                          }}
                          placeholder="شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)..."
                          className="flex-1 px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                        />
                        {line.sku && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                            {line.sku}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold tabular-nums sensitive-money text-light-primary dark:text-dark-primary">
                          جمع سطر: {formatMoney(line.lineTotal, currencyUnit)}
                        </span>
                        <button
                          type="button"
                          disabled={draftLines.length <= 1}
                          onClick={() => setDraftLines((prev) => prev.filter((l) => l.id !== line.id))}
                          title="حذف ردیف"
                          className="p-1 rounded hover:bg-rose-500/15 text-rose-600 disabled:opacity-30 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-7 gap-1.5 text-[11px]">
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-light-on-surface-variant">لات / بچ</span>
                        <input
                          type="text"
                          value={line.lotNumber}
                          onChange={(e) => updateDraftLine(line.id, { lotNumber: e.target.value })}
                          placeholder="LOT-1404"
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-light-on-surface-variant">مقدار ({line.unit})</span>
                        <input
                          type="number"
                          min={1}
                          value={line.qty}
                          onChange={(e) => updateDraftLine(line.id, { qty: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-light-on-surface-variant">کارتن / عدل</span>
                        <input
                          type="number"
                          min={0}
                          value={line.cartons}
                          onChange={(e) => updateDraftLine(line.id, { cartons: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-light-on-surface-variant">بوبین / رول</span>
                        <input
                          type="number"
                          min={0}
                          value={line.bobbins}
                          onChange={(e) => updateDraftLine(line.id, { bobbins: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-light-on-surface-variant">فی واحد (ریال)</span>
                        <input
                          type="number"
                          min={1}
                          value={line.unitPrice}
                          onChange={(e) => updateDraftLine(line.id, { unitPrice: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-light-on-surface-variant">تخفیف (٪)</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={line.discountPct}
                          onChange={(e) => updateDraftLine(line.id, { discountPct: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-light-on-surface-variant">مالیات (٪)</span>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={line.vatPct}
                          onChange={(e) => updateDraftLine(line.id, { vatPct: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شرایط پرداخت</span>
                <input
                  type="text"
                  value={newPaymentTerms}
                  onChange={(e) => setNewPaymentTerms(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ صدور</span>
                <input
                  type="text"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ سررسید</span>
                <input
                  type="text"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>

            <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3 flex flex-col gap-2 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[11px] text-light-on-surface-variant">
                      مبلغ ناخالص: <strong className="tabular-nums">{formatMoney(composerTotals.subtotal, currencyUnit)}</strong>
                    </span>
                    <span className="text-[11px] text-light-on-surface-variant">
                      تخفیف: <strong className="tabular-nums">{formatMoney(composerTotals.discountAmount, currencyUnit)}</strong>
                    </span>
                    <span className="text-[11px] text-light-on-surface-variant">
                      ارزش افزوده: <strong className="tabular-nums">{formatMoney(composerTotals.vatAmount, currencyUnit)}</strong>
                    </span>
                    <span className="font-bold text-light-primary dark:text-dark-primary">
                      قابل پرداخت: <span className="tabular-nums">{formatMoney(composerTotals.grandTotal, currencyUnit)}</span>
                    </span>
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant mt-0.5">
                    به حروف: {numberToPersianWords(composerTotals.grandTotal, currencyUnit)}
                  </div>
                </div>
                {composerTotals.foreignAmount && (
                  <div className="font-mono font-bold text-light-tertiary">
                    معادل ارزی: {composerTotals.foreignAmount} {newCurrency}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-light-outline-variant/60 text-[11px]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={instantCashSettle}
                    onChange={(e) => setInstantCashSettle(e.target.checked)}
                    disabled={newType === 'proforma'}
                  />
                  <span>تسویه نقدی/بانکی آنی هنگام صدور (ثبت همزمان سند خزانه)</span>
                </label>
                <span
                  className={`px-2 py-0.5 rounded-full font-semibold ${
                    composerMoadianPreview.valid
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {composerMoadianPreview.valid
                    ? 'مودیان: آماده ارسال TPIS-V2'
                    : composerMoadianPreview.errors[0] || composerMoadianPreview.warnings[0] || 'نیازمند تکمیل مودیان'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-4 py-2 rounded-xl bg-light-surface-container dark:bg-dark-surface-container text-[12px] font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => submitInvoiceRecord(true, false)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-[12px] font-semibold cursor-pointer"
              >
                ذخیره در صف رزرو موقت
              </button>
              <button
                type="button"
                onClick={() => submitInvoiceRecord(false, true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-[12px] font-semibold cursor-pointer"
              >
                ثبت و فاکتور بعدی (Alt+Enter)
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold cursor-pointer"
              >
                ثبت و صدور فاکتور
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mixed Settlement (F9) Modal */}
      {mixedSettleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="تسویه ترکیبی فاکتور"
          onClick={() => setMixedSettleTarget(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onMixedSettleInvoice(
                mixedSettleTarget.id,
                Math.max(0, Number(mixCash) || 0),
                Math.max(0, Number(mixBank) || 0),
                Math.max(0, Number(mixCheque) || 0)
              );
              setMixedSettleTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
            <h2 className="font-title text-[15px] font-bold">
              تسویه ترکیبی (F9) — {mixedSettleTarget.invoiceNumber}
            </h2>
            <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container flex justify-between">
              <span>مانده قابل تسویه:</span>
              <strong className="sensitive-money">{formatMoney(mixedSettleTarget.creditAmount, currencyUnit)}</strong>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">{mixedSettleTarget.invoiceType === 'purchase' ? 'پرداخت نقدی صندوق (ریال)' : mixedSettleTarget.invoiceType === 'sale_return' ? 'استرداد نقدی به مشتری (ریال)' : mixedSettleTarget.invoiceType === 'purchase_return' ? 'دریافت نقدی از تامین‌کننده (ریال)' : 'دریافت نقدی صندوق (ریال)'}</span>
              <input type="number" min={0} value={mixCash} onChange={(e) => setMixCash(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">{mixedSettleTarget.invoiceType === 'purchase' ? 'پرداخت بانکی به تامین‌کننده (ریال)' : mixedSettleTarget.invoiceType === 'sale_return' ? 'استرداد بانکی به مشتری (ریال)' : mixedSettleTarget.invoiceType === 'purchase_return' ? 'دریافت بانکی از تامین‌کننده (ریال)' : 'دریافت کارتخوان POS / حواله بانکی (ریال)'}</span>
              <input type="number" min={0} value={mixBank} onChange={(e) => setMixBank(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">{mixedSettleTarget.invoiceType === 'purchase' || mixedSettleTarget.invoiceType === 'sale_return' ? 'چک پرداختنی (ریال)' : 'چک صیادی دریافتی (ریال)'}</span>
              <input type="number" min={0} value={mixCheque} onChange={(e) => setMixCheque(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMixedSettleTarget(null)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">
                انصراف
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer">
                ثبت تسویه ترکیبی
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Consolidated Statement Modal */}
      {consolidatedOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="صورتحساب تجمیعی طرف‌حساب"
          onClick={() => setConsolidatedOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">صورتحساب تجمیعی مشتری / تامین‌کننده</h2>
              <button type="button" onClick={() => setConsolidatedOpen(false)} className="p-1 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <select
              value={consolidatedParty}
              onChange={(e) => setConsolidatedParty(e.target.value)}
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            >
              {parties.map((p) => (
                <option key={p.id} value={p.name}>{p.name} ({p.code})</option>
              ))}
            </select>
            {(() => {
              const rows = invoices.filter((i) => i.partyName === consolidatedParty && i.status !== 'ابطال‌شده');
              const sumAmount = rows.reduce((s, r) => s + r.amount, 0);
              const sumOpen = rows.reduce((s, r) => s + r.creditAmount, 0);
              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                      <div className="text-[11px] text-light-on-surface-variant">تعداد فاکتورها</div>
                      <div className="font-bold text-[14px]">{toPersianDigits(rows.length)} فقره</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                      <div className="text-[11px] text-light-on-surface-variant">جمع کل گردش</div>
                      <div className="font-bold text-[14px] sensitive-money">{formatMoney(sumAmount, currencyUnit)}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25">
                      <div className="text-[11px] text-light-on-surface-variant">مانده بدهی باز</div>
                      <div className="font-bold text-[14px] sensitive-money">{formatMoney(sumOpen, currencyUnit)}</div>
                    </div>
                  </div>
                  <div className="divide-y divide-light-outline-variant">
                    {rows.map((r) => (
                      <div key={r.id} className="py-2 flex flex-wrap items-center justify-between gap-1">
                        <div>
                          <span className="font-mono font-bold me-2">{r.invoiceNumber}</span>
                          <span className="text-[11px] text-light-on-surface-variant">{r.date}</span>
                        </div>
                        <div className="font-bold tabular-nums sensitive-money">{formatMoney(r.amount, currencyUnit)}</div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Split Compare Two Invoices Modal */}
      {compareModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="مقایسه دو فاکتور کنار هم"
          onClick={() => setCompareModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">مقایسه تطبیقی ۲ فاکتور در نمای Split</h2>
              <button type="button" onClick={() => setCompareModalOpen(false)} className="p-1 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { id: compareLeftId, setId: setCompareLeftId, title: 'فاکتور اول' },
                { id: compareRightId, setId: setCompareRightId, title: 'فاکتور دوم' },
              ].map((col, idx) => {
                const inv = invoices.find((i) => i.id === col.id) ?? invoices[0];
                return (
                  <div key={idx} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-2">
                    <select
                      value={col.id}
                      onChange={(e) => col.setId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-bold"
                    >
                      {invoices.map((i) => (
                        <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.partyName}</option>
                      ))}
                    </select>
                    {inv && (
                      <div className="space-y-1 text-[11.5px]">
                        <div>طرف‌حساب: <strong>{inv.partyName}</strong></div>
                        <div>تاریخ: {inv.date} · سررسید: {inv.dueDate}</div>
                        <div>مبلغ کل: <strong className="sensitive-money">{formatMoney(inv.amount, currencyUnit)}</strong></div>
                        <div>مانده باز: <strong className="sensitive-money">{formatMoney(inv.creditAmount, currencyUnit)}</strong></div>
                        <div>وضعیت: <span className="font-bold">{inv.status}</span></div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <QuickPeekCard
        open={Boolean(quickPeekInv)}
        title={quickPeekInv ? `فاکتور ${quickPeekInv.invoiceNumber}` : ''}
        subtitle={quickPeekInv?.partyName}
        badge={quickPeekInv?.status}
        badgeTone={
          quickPeekInv?.status === 'تسویه شده'
            ? 'success'
            : quickPeekInv?.status === 'ابطال‌شده' || quickPeekInv?.status === 'نیازمند اقدام'
            ? 'danger'
            : 'warning'
        }
        fields={
          quickPeekInv
            ? [
                { label: 'تاریخ صدور', value: toPersianDigits(quickPeekInv.date), mono: true },
                { label: 'سررسید', value: toPersianDigits(quickPeekInv.dueDate), mono: true },
                { label: 'مبلغ کل', value: formatMoney(quickPeekInv.amount, currencyUnit), tone: 'accent' },
                {
                  label: 'مانده باز',
                  value: formatMoney(quickPeekInv.creditAmount, currencyUnit),
                  tone: quickPeekInv.creditAmount > 0 ? 'danger' : 'success',
                },
                { label: 'نوع فاکتور', value: INVOICE_TYPE_LABELS[quickPeekInv.invoiceType] },
                { label: 'تعداد اقلام', value: `${toPersianDigits(quickPeekInv.items.length)} ردیف` },
              ]
            : []
        }
        onClose={() => setQuickPeekInv(null)}
        onOpenFull={quickPeekInv ? () => setInspectedInvoice(quickPeekInv) : undefined}
        fullLabel="مشاهده جزئیات کامل فاکتور"
      />
      <MobileTableStatusBar count={filteredInvoices.length} label="فاکتور" />
    </div>
  );
};
