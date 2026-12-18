import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  isDateInShamsiRange,
  matchesSearchQuery,
  normalizeDigitsToAscii,
  toPersianDigits,
} from '../data/accountingData';
import { downloadCsvFile, parseDelimitedTextRows, parseSpreadsheetOrCsvRows } from '../data/exportUtils';
import { parseBatchJournalsRows } from '../data/enterpriseEngines';
import { loadStored, saveStored, STORAGE_KEYS } from '../data/storage';
import { isEditableTarget } from '../hooks/useAccountingShortcuts';
import { ColumnPreferenceMap, CurrencyUnit, JournalEntry, RbacPermissions, VoucherTemplateRecord, VoucherType } from '../types';
import { MobileTableStatusBar } from './MobileTableStatusBar';
import { LiveTableTotalsBar, TableColumnCustomizer } from './ParityOverlays';
import { QuickPeekCard } from './QuickPeekCard';

interface LedgerWorkspaceProps {
  journals: JournalEntry[];
  currencyUnit: CurrencyUnit;
  permissions: RbacPermissions;
  templates: VoucherTemplateRecord[];
  onAddTemplate: (tpl: VoucherTemplateRecord) => void;
  onDeleteTemplate: (id: string) => void;
  onFinalizeJournal: (id: string) => void;
  onOpenNewJournal: (template?: Partial<JournalEntry>) => void;
  onBulkImportJournals?: (entries: JournalEntry[]) => void;
  onEditJournal?: (entry: JournalEntry) => void;
  onReverseJournal?: (entry: JournalEntry) => void;
  onPrintJournal: (entry: JournalEntry) => void;
  onSelectAccount: (code: string, title: string) => void;
}

const VOUCHER_TYPES: ('همه' | VoucherType)[] = [
  'همه',
  'فروش',
  'خرید',
  'خزانه‌داری',
  'حقوق',
  'استهلاک',
  'عمومی',
];

export const LedgerWorkspace: React.FC<LedgerWorkspaceProps> = ({
  journals,
  currencyUnit,
  permissions,
  templates,
  onAddTemplate,
  onDeleteTemplate,
  onFinalizeJournal,
  onOpenNewJournal,
  onBulkImportJournals,
  onEditJournal,
  onReverseJournal,
  onPrintJournal,
  onSelectAccount,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'همه' | 'قطعی' | 'پیش‌نویس'>('همه');
  const [typeFilter, setTypeFilter] = useState<'همه' | VoucherType>('همه');
  const [costCenterFilter, setCostCenterFilter] = useState('همه');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'docNumber' | 'amount'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedId, setExpandedId] = useState<string | null>(journals[0]?.id ?? null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [inspectedJournalId, setInspectedJournalId] = useState<string | null>(null);
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const [quickPeekJournal, setQuickPeekJournal] = useState<JournalEntry | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchJournalText, setBatchJournalText] = useState(
    '1404/10/01,70401,هزینه اجاره و شارژ,اجاره انبار مرکزی دی‌ماه,45000000,10201,مالک انبار'
  );
  const journalFileRef = useRef<HTMLInputElement>(null);

  const [compareOpen, setCompareOpen] = useState(false);
  const [leftDocId, setLeftDocId] = useState(journals[0]?.id ?? '');
  const [rightDocId, setRightDocId] = useState(journals[1]?.id ?? journals[0]?.id ?? '');
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplLabel, setTplLabel] = useState('');
  const [tplAccCode, setTplAccCode] = useState('10201');
  const [tplAccName, setTplAccName] = useState('بانک ملت — جاری ۲۴۸۹');
  const [tplAmount, setTplAmount] = useState('25000000');
  const [tplDesc, setTplDesc] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [presetName, setPresetName] = useState('');
  const [savedPresets, setSavedPresets] = useState<
    Array<{
      id: string;
      label: string;
      search: string;
      statusFilter: 'همه' | 'قطعی' | 'پیش‌نویس';
      typeFilter: 'همه' | VoucherType;
      costCenterFilter: string;
      dateFrom: string;
      dateTo: string;
    }>
  >(() => loadStored('bh_saved_filters_ledger', []));
  const [colPrefs, setColPrefs] = useState<Record<string, boolean>>(() => {
    const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
    return all.ledger ?? { date: true, voucherType: true, account: true, status: true };
  });

  const toggleCol = (key: string) => {
    setColPrefs((prev) => {
      const next = { ...prev, [key]: prev[key] === false };
      const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
      saveStored(STORAGE_KEYS.columnPrefs, { ...all, ledger: next });
      return next;
    });
  };

  const duplicatePairs = useMemo(() => {
    const seen = new Map<string, JournalEntry>();
    const dups: JournalEntry[] = [];
    for (const j of journals) {
      const key = `${normalizeDigitsToAscii(j.date)}::${j.accountCode}::${Math.max(j.debit, j.credit)}`;
      if (seen.has(key)) dups.push(j);
      else seen.set(key, j);
    }
    return dups;
  }, [journals]);

  const costCenters = useMemo(() => {
    const set = new Set<string>();
    journals.forEach((j) => {
      if (j.costCenter) set.add(j.costCenter);
    });
    return ['همه', ...Array.from(set)];
  }, [journals]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'همه' ||
    typeFilter !== 'همه' ||
    costCenterFilter !== 'همه' ||
    Boolean(dateFrom.trim()) ||
    Boolean(dateTo.trim());

  const resetAllLedgerFilters = () => {
    setSearch('');
    setStatusFilter('همه');
    setTypeFilter('همه');
    setCostCenterFilter('همه');
    setDateFrom('');
    setDateTo('');
    setSortBy('date');
    setSortDir('desc');
  };

  const filtered = useMemo(() => {
    const list = journals.filter((j) => {
      if (statusFilter !== 'همه' && j.status !== statusFilter) return false;
      if (typeFilter !== 'همه' && (j.voucherType ?? 'عمومی') !== typeFilter) return false;
      if (costCenterFilter !== 'همه' && j.costCenter !== costCenterFilter) return false;
      if (!isDateInShamsiRange(j.date, dateFrom, dateTo)) return false;
      if (search.trim()) {
        const blob = `${j.docNumber} ${j.description} ${j.accountCode} ${j.accountName} ${j.reference ?? ''} ${j.costCenter ?? ''}`;
        if (!matchesSearchQuery(blob, search)) return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortBy === 'docNumber') return a.docNumber.localeCompare(b.docNumber, 'en') * dir;
      if (sortBy === 'amount') {
        const valA = Math.max(a.debit, a.credit);
        const valB = Math.max(b.debit, b.credit);
        return (valA - valB) * dir;
      }
      return normalizeDigitsToAscii(a.date).localeCompare(normalizeDigitsToAscii(b.date), 'en') * dir;
    });
  }, [journals, statusFilter, typeFilter, costCenterFilter, dateFrom, dateTo, search, sortBy, sortDir]);

  const totalDebit = filtered.reduce((s, j) => s + j.debit, 0);
  const totalCredit = filtered.reduce((s, j) => s + j.credit, 0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.key === '/' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && !tplModalOpen && !compareOpen && !batchModalOpen && !inspectedJournalId) {
        resetAllLedgerFilters();
      } else if (e.altKey && e.key.toLowerCase() === 'n' && permissions.canCreateVoucher) {
        e.preventDefault();
        onOpenNewJournal();
      } else if (e.key === 'ArrowDown' && filtered.length > 0) {
        e.preventDefault();
        const curIdx = filtered.findIndex((j) => j.id === expandedId);
        const nextIdx = Math.min(filtered.length - 1, curIdx + 1);
        setExpandedId(filtered[nextIdx].id);
      } else if (e.key === 'ArrowUp' && filtered.length > 0) {
        e.preventDefault();
        const curIdx = filtered.findIndex((j) => j.id === expandedId);
        const prevIdx = Math.max(0, curIdx <= 0 ? 0 : curIdx - 1);
        setExpandedId(filtered[prevIdx].id);
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j' && filtered.length > 0) {
        e.preventDefault();
        setFocusedIdx((prev) => {
          const next = Math.min(filtered.length - 1, prev + 1);
          document.querySelector(`[data-ledger-row="${next}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'k' && filtered.length > 0) {
        e.preventDefault();
        setFocusedIdx((prev) => {
          const next = prev <= 0 ? 0 : prev - 1;
          document.querySelector(`[data-ledger-row="${next}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (e.key === 'Enter' && focusedIdx >= 0 && focusedIdx < filtered.length && !e.ctrlKey && !e.altKey) {
        const tgt = e.target as HTMLElement | null;
        if (tgt?.tagName === 'BUTTON' || tgt?.tagName === 'A') return;
        e.preventDefault();
        setInspectedJournalId(filtered[focusedIdx].id);
      } else if (e.key === ' ' && focusedIdx >= 0 && focusedIdx < filtered.length && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const tgt = e.target as HTMLElement | null;
        if (tgt?.tagName === 'BUTTON' || tgt?.tagName === 'A') return;
        e.preventDefault();
        const item = filtered[focusedIdx];
        setQuickPeekJournal((cur) => (cur?.id === item.id ? null : item));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filtered, expandedId, focusedIdx, permissions.canCreateVoucher, onOpenNewJournal]);

  const handleExportCsv = () => {
    downloadCsvFile(
      'billion-hesab-journals.csv',
      ['شماره سند', 'تاریخ', 'نوع سند', 'مرکز هزینه', 'کد حساب', 'نام حساب', 'شرح', 'بدهکار', 'بستانکار', 'وضعیت'],
      filtered.map((j) => [
        j.docNumber,
        j.date,
        j.voucherType ?? 'عمومی',
        j.costCenter ?? '-',
        j.accountCode,
        j.accountName,
        j.description,
        j.debit,
        j.credit,
        j.status,
      ])
    );
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Header & Quick Voucher Templates */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
              دفتر روزنامه، کل و اسناد حسابداری
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              نمایش {toPersianDigits(filtered.length)} سند از {toPersianDigits(journals.length)} سند ثبت‌شده · کنترل توازن دوبل و قالب‌های آماده
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <TableColumnCustomizer
              columns={[
                { key: 'date', label: 'تاریخ سند' },
                { key: 'voucherType', label: 'نوع / مرکز هزینه' },
                { key: 'account', label: 'حساب کل / معین' },
                { key: 'status', label: 'وضعیت قطعی' },
              ]}
              visibleMap={colPrefs}
              onToggleColumn={toggleCol}
              onResetDefaults={() => {
                const def = { date: true, voucherType: true, account: true, status: true };
                setColPrefs(def);
                const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
                saveStored(STORAGE_KEYS.columnPrefs, { ...all, ledger: def });
              }}
            />
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium hover:border-light-primary cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">compare</span>
              مقایسه ۲ سند
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-medium hover:bg-light-surface-container cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                download
              </span>
              خروجی CSV
            </button>
            {onBulkImportJournals && permissions.canCreateVoucher && (
              <button
                type="button"
                onClick={() => setBatchModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-medium hover:border-light-primary cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">upload_file</span>
                ورود گروهی Excel/CSV
              </button>
            )}
            <button
              type="button"
              disabled={!permissions.canCreateVoucher}
              onClick={() => onOpenNewJournal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add
              </span>
              ثبت سند حسابداری جدید
            </button>
          </div>
        </div>

        {duplicatePairs.length > 0 && (
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-200 text-[11.5px] flex items-center gap-2">
            <span className="material-symbols-outlined text-[17px]">warning</span>
            <span>
              هشدار کنترل تکراری: {toPersianDigits(duplicatePairs.length)} سند با تاریخ، کد حساب و مبلغ مشابه شناسایی شد ({duplicatePairs.map((d) => d.docNumber).join('، ')}).
            </span>
          </div>
        )}

        {/* One-Click Custom Voucher Templates Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            قالب آماده سند (۱ کلیک):
          </span>
          {templates.map((tpl) => (
            <div key={tpl.id} className="inline-flex items-center rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <button
                type="button"
                disabled={!permissions.canCreateVoucher}
                onClick={() =>
                  onOpenNewJournal({
                    date: getTodayShamsi(),
                    accountCode: tpl.accountCode,
                    accountName: tpl.accountName,
                    voucherType: tpl.voucherType,
                    costCenter: tpl.costCenter,
                    description: tpl.description,
                    debit: tpl.amount,
                    credit: 0,
                  })
                }
                className="px-2.5 py-1 text-[11px] font-medium hover:text-light-primary disabled:opacity-50 cursor-pointer"
              >
                + {tpl.label}
              </button>
              <button
                type="button"
                onClick={() => onDeleteTemplate(tpl.id)}
                title="حذف قالب"
                aria-label={`حذف قالب ${tpl.label}`}
                className="pe-2 text-[11px] text-light-on-surface-variant hover:text-rose-600 cursor-pointer"
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setTplModalOpen(true)}
            className="px-2.5 py-1 rounded-full bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold cursor-pointer"
          >
            + افزودن قالب سفارشی
          </button>
        </div>

        {/* Mobile Sticky Search & Filter Bar */}
        <div className="sm:hidden sticky top-[62px] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/92 dark:bg-dark-surface-container-low/92 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
          <div className="relative flex-1 min-w-0">
            <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="جستجوی سریع سند"
              placeholder="جستجوی شماره سند یا شرح..."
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
              onClick={resetAllLedgerFilters}
              aria-label="پاک‌سازی فیلترها"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-primary bg-light-primary/10 shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
            </button>
          )}
        </div>

        {/* Complete Input Filters Bar */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant`}>
          <div className="sm:col-span-2 lg:col-span-4 relative">
            <span className="material-symbols-outlined text-[17px] text-light-on-surface-variant absolute top-2.5 start-2.5" aria-hidden="true">
              search
            </span>
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="جستجو در شماره سند، شرح یا کد حساب"
              placeholder="جستجو (کلید /) در شماره سند، شرح، کد حساب..."
              className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="وضعیت سند"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'همه' | 'قطعی' | 'پیش‌نویس')}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              <option value="همه">همه وضعیت‌ها</option>
              <option value="قطعی">اسناد قطعی</option>
              <option value="پیش‌نویس">اسناد پیش‌نویس</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="نوع سند"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'همه' | VoucherType)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              {VOUCHER_TYPES.map((vt) => (
                <option key={vt} value={vt}>
                  {vt === 'همه' ? 'همه انواع سند' : `نوع: ${vt}`}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="مرکز هزینه"
              value={costCenterFilter}
              onChange={(e) => setCostCenterFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              {costCenters.map((cc) => (
                <option key={cc} value={cc}>
                  {cc === 'همه' ? 'همه مراکز هزینه' : cc}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex items-center gap-1">
            <select
              aria-label="مرتب‌سازی اسناد"
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [field, dir] = e.target.value.split(':') as ['date' | 'docNumber' | 'amount', 'asc' | 'desc'];
                setSortBy(field);
                setSortDir(dir);
              }}
              className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              <option value="date:desc">جدیدترین تاریخ</option>
              <option value="date:asc">قدیمی‌ترین تاریخ</option>
              <option value="amount:desc">بیشترین مبلغ</option>
              <option value="docNumber:asc">شماره سند</option>
            </select>
          </div>
        </div>

        {/* Date Range + Reset Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">از تاریخ:</span>
              <input
                type="text"
                dir="ltr"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                placeholder="1404/09/01"
                className="w-28 px-2 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
              />
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">تا تاریخ:</span>
              <input
                type="text"
                dir="ltr"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                placeholder="1404/09/30"
                className="w-28 px-2 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
              />
            </label>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllLedgerFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container font-semibold cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  filter_alt_off
                </span>
                بازنشانی فیلترها
              </button>
            )}
          </div>
          <div className="flex items-center gap-3 font-semibold tabular-nums sensitive-money">
            <span>جمع بدهکار فیلترشده: {formatMoney(totalDebit, currencyUnit)}</span>
            <span>جمع بستانکار فیلترشده: {formatMoney(totalCredit, currencyUnit)}</span>
          </div>
        </div>

        {/* Saved Filter Presets + Keyboard Hints */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/60 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-light-on-surface-variant">فیلترهای ذخیره‌شده:</span>
            {savedPresets.map((pr) => (
              <span
                key={pr.id}
                className="inline-flex items-center gap-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant px-2 py-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSearch(pr.search);
                    setStatusFilter(pr.statusFilter);
                    setTypeFilter(pr.typeFilter);
                    setCostCenterFilter(pr.costCenterFilter);
                    setDateFrom(pr.dateFrom);
                    setDateTo(pr.dateTo);
                  }}
                  className="font-semibold hover:text-light-primary cursor-pointer"
                >
                  {pr.label}
                </button>
                <button
                  type="button"
                  aria-label={`حذف فیلتر ${pr.label}`}
                  onClick={() => {
                    const next = savedPresets.filter((x) => x.id !== pr.id);
                    setSavedPresets(next);
                    saveStored('bh_saved_filters_ledger', next);
                  }}
                  className="text-light-on-surface-variant hover:text-rose-600 cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="نام فیلتر..."
              className="w-28 px-2 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
            />
            <button
              type="button"
              onClick={() => {
                const label = presetName.trim();
                if (!label) return;
                const next = [
                  ...savedPresets,
                  {
                    id: `lf-${Date.now()}`,
                    label,
                    search,
                    statusFilter,
                    typeFilter,
                    costCenterFilter,
                    dateFrom,
                    dateTo,
                  },
                ];
                setSavedPresets(next);
                saveStored('bh_saved_filters_ledger', next);
                setPresetName('');
              }}
              className="px-2.5 py-1 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 font-semibold cursor-pointer"
            >
              ذخیره فیلتر
            </button>
          </div>
          <div className="hidden md:flex items-center gap-2 text-[10.5px] text-light-on-surface-variant">
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">/</kbd> جستجو</span>
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Esc</kbd> پاک‌سازی فیلتر</span>
          </div>
        </div>
      </article>

      {/* Journals Table */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento">
        {filtered.length === 0 ? (
          <div className="py-10 text-center flex flex-col items-center gap-2">
            <span className="material-symbols-outlined text-[32px] text-light-on-surface-variant">
              search_off
            </span>
            <p className="text-[13px] font-semibold">هیچ سندی با فیلترهای انتخاب‌شده یافت نشد.</p>
            <button
              type="button"
              onClick={resetAllLedgerFilters}
              className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
            >
              نمایش همه اسناد
            </button>
          </div>
        ) : (
          <>
          {/* Mobile Card View (<md) */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((j) => {
              const isExpanded = expandedId === j.id;
              return (
                <div key={j.id} className="bh-mobile-card">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : j.id)}
                      className="text-right min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 font-mono text-[12.5px] font-bold text-light-tertiary dark:text-dark-tertiary" dir="ltr">
                        <span>{j.docNumber}</span>
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          {isExpanded ? 'expand_less' : 'expand_more'}
                        </span>
                      </div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {j.date} · {j.voucherType ?? 'عمومی'}{j.costCenter ? ` · ${j.costCenter}` : ''}
                      </div>
                    </button>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                        j.status === 'قطعی'
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-warning-container text-on-warning-container'
                      }`}
                    >
                      {j.status}
                    </span>
                  </div>
                  <div className="text-[12px] font-semibold text-light-on-surface dark:text-dark-on-surface line-clamp-2">
                    {j.description}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px] bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 rounded-lg px-2.5 py-1.5 tabular-nums sensitive-money">
                    <span>بدهکار: <strong>{j.debit > 0 ? formatMoney(j.debit, currencyUnit, false) : '—'}</strong></span>
                    <span>بستانکار: <strong>{j.credit > 0 ? formatMoney(j.credit, currencyUnit, false) : '—'}</strong></span>
                  </div>
                  {isExpanded && j.lineItems && (
                    <div className="animate-accordion space-y-1.5 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      {j.lineItems.map((line, idx) => (
                        <div key={idx} className="text-[11px] flex items-center justify-between gap-2 px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container">
                          <span className="truncate">{line.accountCode} · {line.accountName}</span>
                          <span className="font-mono tabular-nums sensitive-money shrink-0">
                            {line.debit > 0 ? `${formatMoney(line.debit, currencyUnit, false)} بد` : `${formatMoney(line.credit, currencyUnit, false)} بس`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setInspectedJournalId(j.id)}
                      className="px-3 h-9 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11.5px] font-semibold cursor-pointer"
                    >
                      جزئیات
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrintJournal(j)}
                      aria-label={`چاپ سند ${j.docNumber}`}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">print</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[68vh] bh-table-sticky-head">
          <table className="w-full min-w-[680px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <th className="py-2 px-2 bh-sticky-col-start">شماره سند</th>
                {colPrefs.date !== false && <th className="py-2 px-2">تاریخ</th>}
                {colPrefs.voucherType !== false && <th className="py-2 px-2">نوع / مرکز هزینه</th>}
                {colPrefs.account !== false && <th className="py-2 px-2">حساب کل / معین</th>}
                <th className="py-2 px-2">شرح عملیات</th>
                <th className="py-2 px-2 text-end">بدهکار</th>
                <th className="py-2 px-2 text-end">بستانکار</th>
                {colPrefs.status !== false && <th className="py-2 px-2 text-center">وضعیت</th>}
                <th className="py-2 px-2 text-end bh-sticky-col-end">اقدامات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {filtered.map((j, idx) => {
                const isExpanded = expandedId === j.id;
                return (
                  <React.Fragment key={j.id}>
                    <tr
                      data-ledger-row={idx}
                      onClick={() => setFocusedIdx(idx)}
                      className={`hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50 transition-colors ${
                        focusedIdx === idx
                          ? 'ring-2 ring-inset ring-light-primary/55 bg-light-primary/[0.04] dark:bg-dark-primary-container/20'
                          : ''
                      }`}
                    >
                      <td className="py-2.5 px-2 font-mono font-semibold bh-sticky-col-start" dir="ltr">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : j.id)}
                          className="inline-flex items-center gap-1 text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            {isExpanded ? 'expand_less' : 'expand_more'}
                          </span>
                          {j.docNumber}
                          {j.lineItems && j.lineItems.length > 2 && (
                            <span className="ms-1 px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[9.5px] font-bold">
                              {toPersianDigits(j.lineItems.length)} آرتیکل
                            </span>
                          )}
                        </button>
                      </td>
                      {colPrefs.date !== false && <td className="py-2.5 px-2 tabular-nums">{j.date}</td>}
                      {colPrefs.voucherType !== false && (
                      <td className="py-2.5 px-2">
                        <div className="flex flex-col">
                          <span className="font-semibold">{j.voucherType ?? 'عمومی'}</span>
                          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {j.costCenter ?? '-'}
                          </span>
                        </div>
                      </td>
                      )}
                      {colPrefs.account !== false && (
                      <td className="py-2.5 px-2">
                        <button
                          type="button"
                          onClick={() => onSelectAccount(j.accountCode, j.accountName)}
                          className="text-right hover:text-light-primary cursor-pointer"
                        >
                          <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant me-1">
                            {j.accountCode}
                          </span>
                          <span className="font-medium">{j.accountName}</span>
                        </button>
                      </td>
                      )}
                      <td className="py-2.5 px-2 max-w-xs truncate" title={j.description}>
                        {j.description}
                      </td>
                      <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                        {j.debit > 0 ? formatMoney(j.debit, currencyUnit, false) : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                        {j.credit > 0 ? formatMoney(j.credit, currencyUnit, false) : '—'}
                      </td>
                      {colPrefs.status !== false && (
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            j.status === 'قطعی'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {j.status}
                        </span>
                      </td>
                      )}
                      <td className="py-2.5 px-2 text-end bh-sticky-col-end">
                        <div className="inline-flex items-center gap-1">
                          {j.status === 'پیش‌نویس' && permissions.canFinalizeVoucher && (
                            <button
                              type="button"
                              onClick={() => onFinalizeJournal(j.id)}
                              className="px-2 py-1 rounded bg-success text-white text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                            >
                              قطعی‌سازی
                            </button>
                          )}
                          {onEditJournal && permissions.canCreateVoucher && (
                            <button
                              type="button"
                              onClick={() => onEditJournal(j)}
                              aria-label={`ویرایش سند ${j.docNumber}`}
                              title="ویرایش آرتیکل‌های سند"
                              className="p-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                edit
                              </span>
                            </button>
                          )}
                          {onReverseJournal && permissions.canCreateVoucher && (
                            <button
                              type="button"
                              onClick={() => onReverseJournal(j)}
                              aria-label={`سند معکوس ${j.docNumber}`}
                              title="صدور سند معکوس / برگشتی"
                              className="p-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-amber-500 text-amber-700 dark:text-amber-300 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                swap_horiz
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectedJournalId(j.id)}
                            aria-label={`جزئیات سند ${j.docNumber}`}
                            title="نمایش جزئیات سند در پنل کناری"
                            className="p-1.5 rounded bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              visibility
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrintJournal(j)}
                            aria-label={`چاپ سند ${j.docNumber}`}
                            title="چاپ و PDF سند"
                            className="p-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              print
                            </span>
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isExpanded && j.lineItems && (
                      <tr className="bg-light-surface-container-low/70 dark:bg-dark-surface-container/60">
                        <td
                          colSpan={
                            5 +
                            (colPrefs.date !== false ? 1 : 0) +
                            (colPrefs.voucherType !== false ? 1 : 0) +
                            (colPrefs.account !== false ? 1 : 0) +
                            (colPrefs.status !== false ? 1 : 0)
                          }
                          className="p-3"
                        >
                          <div className="text-[11px] font-bold mb-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            ریز آرتیکل‌های سند دوبل ({j.docNumber}):
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {j.lineItems.map((line, idx) => (
                              <div
                                key={idx}
                                className="rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-2 flex items-center justify-between gap-2 text-[11px]"
                              >
                                <div>
                                  <div className="font-semibold">
                                    {line.accountCode} · {line.accountName}
                                  </div>
                                  <div className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                    {line.description}
                                  </div>
                                </div>
                                <div className="text-end font-mono tabular-nums sensitive-money shrink-0">
                                  {line.debit > 0
                                    ? `بد: ${formatMoney(line.debit, currencyUnit, false)}`
                                    : `بس: ${formatMoney(line.credit, currencyUnit, false)}`}
                                </div>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
          </div>
          <LiveTableTotalsBar
            count={filtered.length}
            currencyUnit={currencyUnit}
            metrics={[
              { label: 'جمع بدهکار', valueIrr: totalDebit, tone: 'default' },
              { label: 'جمع بستانکار', valueIrr: totalCredit, tone: 'success' },
              {
                label: 'وضعیت تراز',
                rawText: totalDebit === totalCredit ? 'تراز کامل' : 'نیاز به تراز',
                tone: totalDebit === totalCredit ? 'success' : 'danger',
              },
            ]}
          />
          </>
        )}
      </article>

      {/* Custom Template Creator Modal */}
      {tplModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setTplModalOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!tplLabel.trim()) return;
              onAddTemplate({
                id: `tpl-${Date.now()}`,
                label: tplLabel.trim(),
                accountCode: tplAccCode.trim() || '10201',
                accountName: tplAccName.trim() || 'حساب بانکی',
                voucherType: 'عمومی',
                costCenter: 'فروش تهران',
                description: tplDesc.trim() || tplLabel.trim(),
                amount: Math.max(0, Number(tplAmount) || 0),
              });
              setTplLabel('');
              setTplDesc('');
              setTplModalOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 text-[12px] max-h-[92dvh] overflow-y-auto"
          >
            <h2 className="font-title text-[15px] font-bold">ذخیره قالب آماده سند حسابداری</h2>
            <input type="text" required value={tplLabel} onChange={(e) => setTplLabel(e.target.value)} placeholder="عنوان قالب (مثلاً پرداخت حمل بار)..." className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" value={tplAccCode} onChange={(e) => setTplAccCode(e.target.value)} placeholder="کد معین (10201)" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" value={tplAccName} onChange={(e) => setTplAccName(e.target.value)} placeholder="نام حساب" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </div>
            <input type="number" value={tplAmount} onChange={(e) => setTplAmount(e.target.value)} placeholder="مبلغ پیش‌فرض (ریال)" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            <input type="text" value={tplDesc} onChange={(e) => setTplDesc(e.target.value)} placeholder="شرح پیش‌فرض سند..." className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTplModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">ذخیره قالب</button>
            </div>
          </form>
        </div>
      )}

      {/* Split Compare Two Vouchers Modal */}
      {compareOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setCompareOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 text-[12px] max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">مقایسه تطبیقی ۲ سند حسابداری</h2>
              <button type="button" onClick={() => setCompareOpen(false)} className="p-1 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { id: leftDocId, setId: setLeftDocId },
                { id: rightDocId, setId: setRightDocId },
              ].map((col, idx) => {
                const doc = journals.find((j) => j.id === col.id) ?? journals[0];
                return (
                  <div key={idx} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-2">
                    <select value={col.id} onChange={(e) => col.setId(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-bold">
                      {journals.map((j) => (
                        <option key={j.id} value={j.id}>{j.docNumber} — {j.accountName}</option>
                      ))}
                    </select>
                    {doc && (
                      <div className="space-y-1 text-[11.5px]">
                        <div>تاریخ: {doc.date} · وضعیت: <strong>{doc.status}</strong></div>
                        <div>حساب: {doc.accountCode} — {doc.accountName}</div>
                        <div>شرح: {doc.description}</div>
                        <div>بدهکار: <strong className="sensitive-money">{formatMoney(doc.debit, currencyUnit)}</strong></div>
                        <div>بستانکار: <strong className="sensitive-money">{formatMoney(doc.credit, currencyUnit)}</strong></div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Batch Journal Excel/CSV Import Modal */}
      {batchModalOpen && onBulkImportJournals && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          onClick={() => setBatchModalOpen(false)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-title text-[15px] font-bold">ورود گروهی اسناد روزنامه از اکسل / CSV</h2>
              <div>
                <input
                  ref={journalFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const rows = await parseSpreadsheetOrCsvRows(file);
                      if (rows.length > 0) setBatchJournalText(rows.map((r) => r.join(',')).join('\n'));
                    } catch {
                      // ignore malformed file
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => journalFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary/15 text-light-tertiary dark:text-dark-tertiary text-[11px] font-bold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">upload_file</span>
                  بارگذاری فایل Excel/CSV
                </button>
              </div>
            </div>
            <p className="text-[11px] text-light-on-surface-variant">
              ستون‌ها: تاریخ، کد حساب بدهکار، نام حساب، شرح، مبلغ ریال، کد حساب متقابل بستانکار، طرف‌حساب (اختیاری)
            </p>
            <textarea rows={5} dir="ltr" value={batchJournalText} onChange={(e) => setBatchJournalText(e.target.value)} className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBatchModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button
                type="button"
                onClick={() => {
                  const parsed = parseBatchJournalsRows(
                    parseDelimitedTextRows(batchJournalText),
                    530 + journals.length
                  );
                  if (parsed.length > 0) onBulkImportJournals(parsed);
                  setBatchModalOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
              >
                ثبت {toPersianDigits(parseBatchJournalsRows(parseDelimitedTextRows(batchJournalText), 530 + journals.length).length)} سند پیش‌نویس
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Journal Voucher Slide-Over Detail Drawer */}
      {inspectedJournalId && (() => {
        const doc = journals.find((x) => x.id === inspectedJournalId);
        if (!doc) return null;
        return (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm no-print"
            role="dialog"
            aria-modal="true"
            onClick={() => setInspectedJournalId(null)}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-s border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 overflow-y-auto flex flex-col gap-3.5 text-[12px]"
            >
              <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
                <div>
                  <h2 className="font-title text-[15px] font-bold font-mono">{doc.docNumber}</h2>
                  <div className="text-[11px] text-light-on-surface-variant">{doc.date} · {doc.voucherType ?? 'عمومی'} · {doc.status}</div>
                </div>
                <button type="button" onClick={() => setInspectedJournalId(null)} aria-label="بستن جزئیات سند" className="p-1 cursor-pointer">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
                <div className="text-[11px] text-light-on-surface-variant">شرح کامل سند</div>
                <div className="font-semibold">{doc.description}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <div className="text-[10.5px] text-light-on-surface-variant">جمع بدهکار</div>
                  <div className="font-bold tabular-nums sensitive-money">{formatMoney(doc.debit, currencyUnit)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <div className="text-[10.5px] text-light-on-surface-variant">جمع بستانکار</div>
                  <div className="font-bold tabular-nums sensitive-money">{formatMoney(doc.credit, currencyUnit)}</div>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="font-bold text-[12px]">ریز آرتیکل‌ها</div>
                {(doc.lineItems && doc.lineItems.length > 0
                  ? doc.lineItems
                  : [{ accountCode: doc.accountCode, accountName: doc.accountName, description: doc.description, debit: doc.debit, credit: doc.credit }]
                ).map((line, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setInspectedJournalId(null);
                        onSelectAccount(line.accountCode, line.accountName);
                      }}
                      className="text-right hover:text-light-primary cursor-pointer"
                    >
                      <div className="font-bold">{line.accountCode} · {line.accountName}</div>
                      <div className="text-light-on-surface-variant">{line.description}</div>
                    </button>
                    <div className="font-mono tabular-nums sensitive-money shrink-0">
                      {line.debit > 0 ? `بد: ${formatMoney(line.debit, currencyUnit, false)}` : `بس: ${formatMoney(line.credit, currencyUnit, false)}`}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-auto flex flex-wrap gap-2 pt-2 border-t border-light-outline-variant">
                {doc.status === 'پیش‌نویس' && permissions.canFinalizeVoucher && (
                  <button
                    type="button"
                    onClick={() => onFinalizeJournal(doc.id)}
                    className="flex-1 py-2 rounded-xl bg-success text-white font-bold cursor-pointer"
                  >
                    قطعی‌سازی سند
                  </button>
                )}
                {onEditJournal && permissions.canCreateVoucher && (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedJournalId(null);
                      onEditJournal(doc);
                    }}
                    className="flex-1 py-2 rounded-xl bg-light-primary/10 text-light-primary font-bold cursor-pointer"
                  >
                    ویرایش
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onPrintJournal(doc)}
                  className="flex-1 py-2 rounded-xl bg-light-tertiary text-white font-bold cursor-pointer"
                >
                  چاپ / PDF
                </button>
              </div>
            </aside>
          </div>
        );
      })()}
      <QuickPeekCard
        open={Boolean(quickPeekJournal)}
        title={quickPeekJournal ? `سند ${quickPeekJournal.docNumber}` : ''}
        subtitle={quickPeekJournal?.description}
        badge={quickPeekJournal?.status}
        badgeTone={quickPeekJournal?.status === 'قطعی' ? 'success' : 'warning'}
        fields={
          quickPeekJournal
            ? [
                { label: 'تاریخ سند', value: toPersianDigits(quickPeekJournal.date), mono: true },
                { label: 'نوع سند', value: quickPeekJournal.voucherType ?? 'عمومی' },
                { label: 'کد حساب', value: toPersianDigits(quickPeekJournal.accountCode), mono: true },
                { label: 'عنوان حساب', value: quickPeekJournal.accountName },
                { label: 'بدهکار', value: formatMoney(quickPeekJournal.debit, currencyUnit), tone: quickPeekJournal.debit > 0 ? 'accent' : 'default' },
                { label: 'بستانکار', value: formatMoney(quickPeekJournal.credit, currencyUnit), tone: quickPeekJournal.credit > 0 ? 'success' : 'default' },
              ]
            : []
        }
        onClose={() => setQuickPeekJournal(null)}
        onOpenFull={quickPeekJournal ? () => setInspectedJournalId(quickPeekJournal.id) : undefined}
        fullLabel="باز کردن پرونده سند"
      />
      <MobileTableStatusBar count={filtered.length} label="سند" />
    </div>
  );
};
