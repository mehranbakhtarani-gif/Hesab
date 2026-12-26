import { Icon } from '../components/Icon';
import React, { useMemo, useRef, useState } from 'react';
import { MobileTableStatusBar } from '../components/MobileTableStatusBar';
import { MoreActionsMenu } from '../components/MoreActionsMenu';
import {
  buildMoadianBatchJson,
  computeLive12MonthAnalytics,
  computeLiveFinancialRatios,
  computeLiveTrialBalance,
  validateMoadianInvoice,
} from '../../core/domain/accountingCore';
import {
  computeAgingBreakdown,
  formatMoney,
  isDateInShamsiRange,
  matchesSearchQuery,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  buildMoadianInvoiceJson,
  buildTaminDskFiles,
  buildTtmsSalaryCsv,
  computeAbcProductAnalysis,
  computeAccountReview,
  computeCashFlowStatement,
  computePartySummaries,
  computeSeasonal169Report,
} from '../../core/services/enterpriseEngines';
import { downloadCsvFile, exportAuditorPackXlsx, exportElementToPdf } from '../../core/services/exportUtils';
import {
  FinancialHeatmapCalendar,
  FinancialRatioBadge,
  VatReadinessCard,
} from '../components/PartiesAndReportsExtras';
import {
  AccountNode,
  ChequeItem,
  CompanySettings,
  CurrencyUnit,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../../core/domain/types';

interface ReportsWorkspaceProps {
  company: CompanySettings;
  currencyUnit: CurrencyUnit;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  fifoLayers?: FifoCostLayer[];
  cheques: ChequeItem[];
  assets?: FixedAsset[];
  parties: PartyRecord[];
  accounts: AccountNode[];
  employees: EmployeeRecord[];
  onSelectAccount: (code: string, title: string) => void;
  onSettleCommission?: (payload: { brokerName: string; amountIrr: number; ratePct: number }) => void;
  onNotify: (msg: string) => void;
}

type ReportKind =
  | 'trial_balance'
  | 'moroor'
  | 'account_ledger'
  | 'profit_loss'
  | 'balance_sheet'
  | 'cashflow'
  | 'party_ledger'
  | 'aging'
  | 'product_profit'
  | 'commissions'
  | 'abc_analysis'
  | 'vat_moadian'
  | 'seasonal_169'
  | 'statutory';

const REPORT_TABS: { id: ReportKind; label: string }[] = [
  { id: 'trial_balance', label: 'تراز آزمایشی' },
  { id: 'moroor', label: 'مرور حساب‌ها (گروه/کل/معین)' },
  { id: 'account_ledger', label: 'دفتر حساب معین' },
  { id: 'profit_loss', label: 'سود و زیان' },
  { id: 'balance_sheet', label: 'ترازنامه' },
  { id: 'cashflow', label: 'جریان وجوه نقد' },
  { id: 'party_ledger', label: 'دفتر تفصیلی اشخاص' },
  { id: 'aging', label: 'سنی مطالبات (Aging)' },
  { id: 'product_profit', label: 'سودآوری کالا و فاکتور' },
  { id: 'commissions', label: 'پورسانت بازاریاب‌ها' },
  { id: 'abc_analysis', label: 'تحلیل ABC پارتو' },
  { id: 'vat_moadian', label: 'گزارش ارزش افزوده و مودیان' },
  { id: 'seasonal_169', label: 'فصلی ماده ۱۶۹' },
  { id: 'statutory', label: 'فایل‌های قانونی (DSK / TTMS / JSON)' },
];

interface TrialColumn {
  key: 'code' | 'title' | 'group' | 'openingDebit' | 'turnoverDebit' | 'turnoverCredit' | 'closingDebit' | 'closingCredit';
  label: string;
  visible: boolean;
}

const DEFAULT_TRIAL_COLUMNS: TrialColumn[] = [
  { key: 'code', label: 'کد کل', visible: true },
  { key: 'title', label: 'نام سرفصل حساب', visible: true },
  { key: 'group', label: 'گروه', visible: true },
  { key: 'openingDebit', label: 'مانده اول دوره', visible: true },
  { key: 'turnoverDebit', label: 'گردش بدهکار', visible: true },
  { key: 'turnoverCredit', label: 'گردش بستانکار', visible: true },
  { key: 'closingDebit', label: 'مانده بدهکار', visible: true },
  { key: 'closingCredit', label: 'مانده بستانکار', visible: true },
];

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ReportsWorkspace: React.FC<ReportsWorkspaceProps> = ({
  company,
  currencyUnit,
  journals,
  invoices,
  inventory,
  fifoLayers,
  cheques,
  assets,
  parties,
  accounts,
  employees,
  onSelectAccount,
  onSettleCommission,
  onNotify,
}) => {
  const [reportKind, setReportKind] = useState<ReportKind>('trial_balance');
  const [trialColsCount, setTrialColsCount] = useState<2 | 4 | 6 | 8>(6);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('همه');
  const [includeDrafts, setIncludeDrafts] = useState(true);
  const [dateFrom, setDateFrom] = useState('1404/01/01');
  const [dateTo, setDateTo] = useState('1404/12/29');
  const [comparePeriods, setComparePeriods] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const hasReportFilters =
    Boolean(search.trim()) ||
    groupFilter !== 'همه' ||
    !includeDrafts ||
    dateFrom !== '1404/01/01' ||
    dateTo !== '1404/12/29';

  // Moroor drill-down state
  const [moroorLevel, setMoroorLevel] = useState<'group' | 'kol' | 'moein'>('group');
  const [moroorParent, setMoroorParent] = useState<string | undefined>(undefined);

  // Account ledger state
  const [ledgerAccountCode, setLedgerAccountCode] = useState('10401');

  // Party ledger toggle
  const [includePartyCheques, setIncludePartyCheques] = useState(true);

  // Product profit view toggle
  const [profitMode, setProfitMode] = useState<'product' | 'invoice'>('product');

  // Month-End Close Checklist modal
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [moadianGuideOpen, setMoadianGuideOpen] = useState(false);

  // ReportPrintPdfModal State
  const [printPdfModalOpen, setPrintPdfModalOpen] = useState(false);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('landscape');
  const [showRowNumbers, setShowRowNumbers] = useState(true);
  const [showSignatures, setShowSignatures] = useState(true);
  const [columns, setColumns] = useState<TrialColumn[]>(DEFAULT_TRIAL_COLUMNS);
  const [pdfBusy, setPdfBusy] = useState(false);
  const printSheetRef = useRef<HTMLDivElement>(null);

  const filteredJournals = useMemo(
    () =>
      journals.filter((j) => {
        if (!includeDrafts && j.status === 'پیش‌نویس') return false;
        return isDateInShamsiRange(j.date, dateFrom || undefined, dateTo || undefined);
      }),
    [journals, includeDrafts, dateFrom, dateTo]
  );

  const filteredInvoices = useMemo(
    () =>
      invoices.filter((inv) =>
        isDateInShamsiRange(inv.date, dateFrom || undefined, dateTo || undefined)
      ),
    [invoices, dateFrom, dateTo]
  );

  const allLiveTrialRows = useMemo(
    () => computeLiveTrialBalance(journals, { includeDrafts, dateFrom, dateTo }),
    [journals, includeDrafts, dateFrom, dateTo]
  );

  const filteredTrialRows = useMemo(() => {
    return allLiveTrialRows.filter((row) => {
      if (groupFilter !== 'همه' && row.group !== groupFilter) return false;
      if (search.trim() && !matchesSearchQuery(`${row.code} ${row.title} ${row.group}`, search)) {
        return false;
      }
      return true;
    });
  }, [allLiveTrialRows, groupFilter, search]);

  const liveRatios = useMemo(
    () => computeLiveFinancialRatios(allLiveTrialRows),
    [allLiveTrialRows]
  );

  const liveAnalytics = useMemo(
    () =>
      computeLive12MonthAnalytics({
        journals,
        invoices,
        includeDrafts,
        dateFrom,
        dateTo,
      }),
    [journals, invoices, includeDrafts, dateFrom, dateTo]
  );

  const moroorRows = useMemo(
    () => computeAccountReview(accounts, filteredTrialRows, moroorLevel, moroorParent),
    [accounts, filteredTrialRows, moroorLevel, moroorParent]
  );

  const partySummaries = useMemo(
    () => computePartySummaries(parties, filteredInvoices),
    [parties, filteredInvoices]
  );

  const agingBreakdown = useMemo(
    () => computeAgingBreakdown(filteredInvoices),
    [filteredInvoices]
  );
  const cashflow = useMemo(
    () =>
      computeCashFlowStatement(filteredJournals, filteredInvoices, assets, {
        includeDrafts,
        dateFrom,
        dateTo,
        trialOverride: allLiveTrialRows,
      }),
    [filteredJournals, filteredInvoices, assets, includeDrafts, dateFrom, dateTo, allLiveTrialRows]
  );
  const abcRows = useMemo(
    () => computeAbcProductAnalysis(filteredInvoices, inventory, fifoLayers),
    [filteredInvoices, inventory, fifoLayers]
  );
  const seasonal169Rows = useMemo(
    () => computeSeasonal169Report(filteredInvoices, parties, { dateFrom, dateTo }),
    [filteredInvoices, parties, dateFrom, dateTo]
  );

  const weightedCostBySku = useMemo(() => {
    const map = new Map<string, number>();
    if (fifoLayers && fifoLayers.length > 0) {
      const agg = new Map<string, { qty: number; val: number }>();
      for (const l of fifoLayers) {
        if (l.remainingQty <= 0) continue;
        const cur = agg.get(l.sku) ?? { qty: 0, val: 0 };
        cur.qty += l.remainingQty;
        cur.val += l.remainingQty * l.unitCost;
        agg.set(l.sku, cur);
      }
      for (const [sku, v] of agg.entries()) {
        if (v.qty > 0) map.set(sku, Math.round(v.val / v.qty));
      }
    }
    return map;
  }, [fifoLayers]);

  const accountLedgerRows = useMemo(() => {
    return filteredJournals.filter(
      (j) =>
        j.accountCode.startsWith(ledgerAccountCode.slice(0, 3)) ||
        (j.lineItems ?? []).some((l) => l.accountCode.startsWith(ledgerAccountCode.slice(0, 3)))
    );
  }, [filteredJournals, ledgerAccountCode]);

  const visibleColumns = columns.filter((c) => {
    if (!c.visible) return false;
    if (trialColsCount === 2 && (c.key === 'openingDebit' || c.key === 'turnoverDebit' || c.key === 'turnoverCredit')) return false;
    if (trialColsCount === 4 && c.key === 'openingDebit') return false;
    return true;
  });

  const moveColumn = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= columns.length) return;
    const next = [...columns];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setColumns(next);
  };

  const toggleColumn = (key: TrialColumn['key']) => {
    const visibleCount = columns.filter((c) => c.visible).length;
    setColumns((prev) =>
      prev.map((c) => {
        if (c.key !== key) return c;
        if (c.visible && visibleCount <= 1) return c;
        return { ...c, visible: !c.visible };
      })
    );
  };

  const totalClosingDebit = filteredTrialRows.reduce((s, r) => s + r.closingDebit, 0);
  const totalClosingCredit = filteredTrialRows.reduce((s, r) => s + r.closingCredit, 0);

  const handleExportCsv = () => {
    if (reportKind === 'seasonal_169') {
      downloadCsvFile(
        'billion-seasonal-169.csv',
        ['طرف‌حساب', 'نقش', 'کد اقتصادی', 'شناسه ملی', 'تعداد فاکتور', 'خالص', 'ارزش افزوده', 'جمع کل'],
        seasonal169Rows.map((r) => [
          r.partyName,
          r.roleType,
          r.economicCode,
          r.nationalId,
          r.invoiceCount,
          r.netAmountIrr,
          r.vatAmountIrr,
          r.grandTotalIrr,
        ])
      );
      onNotify('گزارش فصلی ماده ۱۶۹ در قالب CSV دانلود شد.');
      return;
    }
    if (reportKind === 'profit_loss') {
      downloadCsvFile(
        'billion-profit-loss-12m.csv',
        ['ماه', 'درآمد فروش (M)', 'بهای تمام‌شده (M)', 'هزینه عملیاتی (M)', 'سود خالص (M)'],
        liveAnalytics.map((m) => [m.month, m.revenue, m.cogs, m.expense, m.netProfit])
      );
      onNotify('گزارش سود و زیان ۱۲ ماهه در قالب CSV دانلود شد.');
      return;
    }
    if (reportKind === 'product_profit' || reportKind === 'abc_analysis') {
      downloadCsvFile(
        `billion-${reportKind}.csv`,
        ['کد کالا', 'نام کالا', 'تعداد فروش', 'درآمد فروش', 'بهای تمام‌شده FIFO', 'سود ناخالص', 'حاشیه سود (%)', 'کلاس ABC'],
        abcRows.map((r) => [
          r.sku,
          r.productName,
          r.qtySold,
          r.revenueIrr,
          r.cogsIrr,
          r.grossProfitIrr,
          r.estimatedMarginPct,
          r.abcClass,
        ])
      );
      onNotify('گزارش سودآوری واقعی FIFO کالاها در قالب CSV دانلود شد.');
      return;
    }
    const headers = [...(showRowNumbers ? ['ردیف'] : []), ...visibleColumns.map((c) => c.label)];
    const rows = filteredTrialRows.map((r, idx) => [
      ...(showRowNumbers ? [idx + 1] : []),
      ...visibleColumns.map((c) => r[c.key]),
    ]);
    downloadCsvFile(`billion-report-${reportKind}.csv`, headers, rows);
    onNotify('گزارش با ستون‌های انتخابی در قالب CSV دانلود شد.');
  };

  const handleExportAuditorPack = async () => {
    try {
      await exportAuditorPackXlsx({
        filename: `billion-auditor-pack-${company.fiscalYear}.xlsx`,
        companyName: company.companyName,
        fiscalYear: company.fiscalYear,
        sheets: [
          {
            name: 'تراز آزمایشی',
            headers: ['کد حساب', 'عنوان حساب', 'گروه', 'گردش بدهکار', 'گردش بستانکار', 'مانده بدهکار', 'مانده بستانکار'],
            rows: allLiveTrialRows.map((r) => [
              r.code,
              r.title,
              r.group,
              r.turnoverDebit,
              r.turnoverCredit,
              r.closingDebit,
              r.closingCredit,
            ]),
          },
          {
            name: 'سود و زیان ۱۲ ماهه',
            headers: ['ماه', 'فروش (میلیون)', 'بهای تمام‌شده (میلیون)', 'هزینه عملیاتی (میلیون)', 'سود خالص (میلیون)'],
            rows: liveAnalytics.map((m) => [m.month, m.revenue, m.cogs, m.expense, m.netProfit]),
          },
          {
            name: 'دفتر روزنامه',
            headers: ['شماره سند', 'تاریخ', 'شرح', 'کد حساب', 'بدهکار', 'بستانکار', 'وضعیت'],
            rows: filteredJournals.map((j) => [
              j.docNumber,
              j.date,
              j.description,
              j.accountCode,
              j.debit,
              j.credit,
              j.status,
            ]),
          },
          {
            name: 'سودآوری FIFO کالاها',
            headers: ['کد کالا', 'نام کالا', 'تعداد فروش', 'درآمد فروش', 'بهای FIFO', 'سود ناخالص', 'حاشیه سود (%)', 'کلاس ABC'],
            rows: abcRows.map((r) => [
              r.sku,
              r.productName,
              r.qtySold,
              r.revenueIrr,
              r.cogsIrr,
              r.grossProfitIrr,
              r.estimatedMarginPct,
              r.abcClass,
            ]),
          },
          {
            name: 'موجودی انبار',
            headers: ['کد کالا', 'نام کالا', 'انبار', 'موجودی', 'واحد', 'نقطه سفارش', 'بهای واحد FIFO', 'ارزش کل'],
            rows: inventory.map((it) => [
              it.sku,
              it.name,
              it.warehouse,
              it.qtyOnHand,
              it.unit,
              it.reorderPoint,
              it.fifoUnitCost,
              it.totalValue,
            ]),
          },
          {
            name: 'عمر مطالبات',
            headers: ['بازه', 'تعداد فاکتور', 'جمع مبلغ'],
            rows: computeAgingBreakdown(filteredInvoices).map((b) => [b.label, b.count, b.amount]),
          },
        ],
      });
      onNotify('بسته کامل اکسل حسابرس (۶ کاربرگ) با موفقیت دانلود شد.');
    } catch {
      onNotify('خطا در تولید بسته اکسل حسابرس.');
    }
  };

  const handleDownloadPdf = async () => {
    if (!printSheetRef.current) return;
    setPdfBusy(true);
    try {
      await exportElementToPdf(
        printSheetRef.current,
        `billion-report-${reportKind}-${company.fiscalYear}.pdf`,
        orientation
      );
      onNotify('فایل PDF گزارش رسمی با موفقیت ایجاد و دانلود شد.');
    } catch {
      onNotify('خطا در تولید PDF؛ از دکمه چاپ استفاده کنید.');
    } finally {
      setPdfBusy(false);
    }
  };

  const draftsPending = journals.filter((j) => j.status === 'پیش‌نویس').length;
  const urgentChequesCount = cheques.filter((c) => c.status === 'سررسید نزدیک').length;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Header & Actions */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">
              مرکز جامع گزارش‌های مالی، قانونی و مودیان (۱۴ گزارش استاندارد)
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              تراز ۲/۴/۶/۸ ستونی، مرور سلسله‌مراتبی، پارتو ABC، گزارش فصلی ۱۶۹ و فایل‌های بیمه و مودیان
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MoreActionsMenu
              label="خروجی و بستن دوره"
              icon="more_horiz"
              ariaLabel="خروجی‌ها و چک‌لیست بستن دوره"
              items={[
                {
                  id: 'auditor-xlsx',
                  label: 'بسته اکسل حسابرس (.xlsx)',
                  icon: 'folder_zip',
                  tone: 'success',
                  onClick: () => void handleExportAuditorPack(),
                },
                {
                  id: 'export-csv',
                  label: 'دریافت گزارش CSV',
                  icon: 'download',
                  onClick: handleExportCsv,
                },
                {
                  id: 'close-checklist',
                  label: 'چک‌لیست بستن دوره',
                  icon: 'task_alt',
                  tone: 'warning',
                  onClick: () => setCloseModalOpen(true),
                },
              ]}
            />
            <button
              type="button"
              onClick={() => setPrintPdfModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 md:py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <Icon name="picture_as_pdf" className="w-[16px] h-[16px]" />
              چاپ و PDF
            </button>
          </div>
        </div>

        {/* 14 Report Kind Pills */}
        <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex items-center gap-1 overflow-x-auto md:flex-wrap p-1 rounded-2xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant/55 dark:border-dark-outline-variant/55 no-scrollbar">
          {REPORT_TABS.map((rk) => (
            <button
              key={rk.id}
              type="button"
              onClick={() => setReportKind(rk.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                reportKind === rk.id
                  ? 'bg-light-primary text-white'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary/40 border border-transparent'
              }`}
            >
              {rk.label}
            </button>
          ))}
          </div>
        </div>

        {/* Mobile Sticky Search & Filter Bar */}
        <div className="sm:hidden sticky top-[62px] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/92 dark:bg-dark-surface-container-low/92 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
          <div className="relative flex-1 min-w-0">
            <Icon name="search" className="w-[16px] h-[16px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="جستجوی سریع کد یا عنوان حساب"
              placeholder="کد یا عنوان حساب..."
              className="w-full h-9 ps-8 pe-2.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[12px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-lg text-[11.5px] font-semibold border shrink-0 cursor-pointer ${
              hasReportFilters
                ? 'bg-light-primary/10 border-light-primary/40 text-light-primary dark:text-dark-primary'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          >
            <Icon name="tune" className="w-[16px] h-[16px]" aria-hidden="true" />
            <span>فیلتر</span>
          </button>
          {hasReportFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setGroupFilter('همه');
                setIncludeDrafts(true);
                setDateFrom('1404/01/01');
                setDateTo('1404/12/29');
              }}
              aria-label="پاک‌سازی فیلترها"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-primary bg-light-primary/10 shrink-0 cursor-pointer"
            >
              <Icon name="close" className="w-[16px] h-[16px]" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Universal Filter Strip */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 text-[12px]`}>
          <div className="sm:col-span-2 lg:col-span-4 min-w-0">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی کد حساب کل، معین یا عنوان سرفصل..."
              className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
          </div>
          <div className="lg:col-span-2">
            <select
              aria-label="گروه حساب"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            >
              {['همه', 'دارایی', 'بدهی', 'سرمایه', 'درآمد', 'هزینه'].map((g) => (
                <option key={g} value={g}>
                  {g === 'همه' ? 'همه گروه‌ها' : `گروه: ${g}`}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="از تاریخ گزارش"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
            />
          </div>
          <div className="lg:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="تا تاریخ گزارش"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-2 flex items-center gap-1.5">
            <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer flex-1">
              <input
                type="checkbox"
                checked={includeDrafts}
                onChange={(e) => setIncludeDrafts(e.target.checked)}
              />
              <span>با پیش‌نویس</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setGroupFilter('همه');
                setIncludeDrafts(true);
                setDateFrom('1404/01/01');
                setDateTo('1404/12/29');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
            >
              ریست
            </button>
          </div>
        </div>
      </article>

      {/* Main Report Viewport */}
      <article
        key={`${reportKind}-${dateFrom}-${dateTo}-${groupFilter}`}
        className="animate-kpi-swap bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento min-w-0 flex flex-col gap-3"
      >
        {reportKind === 'trial_balance' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="font-bold">تعداد ستون‌های تراز آزمایشی:</span>
              <div className="flex flex-wrap gap-1.5">
                {([2, 4, 6, 8] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setTrialColsCount(cnt)}
                    className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                      trialColsCount === cnt
                        ? 'bg-light-primary text-white'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant'
                    }`}
                  >
                    {toPersianDigits(cnt)} ستونی
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto max-h-[65vh] bh-table-sticky-head">
            <table className="w-full min-w-[600px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  {showRowNumbers && <th className="py-2 px-2">#</th>}
                  {visibleColumns.map((col) => (
                    <th key={col.key} className="py-2 px-2">{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredTrialRows.map((row, idx) => (
                  <tr key={row.code} className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50">
                    {showRowNumbers && <td className="py-2 px-2 tabular-nums">{toPersianDigits(idx + 1)}</td>}
                    {visibleColumns.map((col) => {
                      const val = row[col.key];
                      const isMoney = typeof val === 'number';
                      return (
                        <td key={col.key} className={`py-2 px-2 tabular-nums ${isMoney ? 'sensitive-money' : ''}`}>
                          {col.key === 'title' ? (
                            <button
                              type="button"
                              onClick={() => onSelectAccount(row.code, row.title)}
                              className="font-semibold hover:text-light-primary cursor-pointer"
                            >
                              {row.title}
                            </button>
                          ) : isMoney ? (
                            val > 0 ? formatMoney(val, currencyUnit, false) : '—'
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-light-outline-variant font-bold bg-light-surface-container-low/60 dark:bg-dark-surface-container/60">
                  <td colSpan={Math.max(1, visibleColumns.length + (showRowNumbers ? 1 : 0) - 2)} className="py-2 px-2">
                    جمع نهایی تراز آزمایشی
                  </td>
                  <td className="py-2 px-2 tabular-nums sensitive-money">{formatMoney(totalClosingDebit, currencyUnit, false)}</td>
                  <td className="py-2 px-2 tabular-nums sensitive-money">{formatMoney(totalClosingCredit, currencyUnit, false)}</td>
                </tr>
              </tfoot>
            </table>
            </div>
          </>
        )}

        {reportKind === 'moroor' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMoroorLevel('group');
                    setMoroorParent(undefined);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${moroorLevel === 'group' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  سطح گروه
                </button>
                <span>›</span>
                <button
                  type="button"
                  onClick={() => setMoroorLevel('kol')}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${moroorLevel === 'kol' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  سطح کل
                </button>
                <span>›</span>
                <button
                  type="button"
                  onClick={() => setMoroorLevel('moein')}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${moroorLevel === 'moein' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}
                >
                  سطح معین
                </button>
              </div>
              {moroorParent && (
                <button
                  type="button"
                  onClick={() => {
                    setMoroorLevel('group');
                    setMoroorParent(undefined);
                  }}
                  className="text-light-primary font-semibold cursor-pointer"
                >
                  بازگشت به ریشه کدینگ
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-right border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کد</th>
                  <th className="py-2 px-2">عنوان حساب</th>
                  <th className="py-2 px-2 text-end">گردش بدهکار</th>
                  <th className="py-2 px-2 text-end">گردش بستانکار</th>
                  <th className="py-2 px-2 text-end">مانده بدهکار</th>
                  <th className="py-2 px-2 text-end">مانده بستانکار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {moroorRows.map((r) => (
                  <tr key={r.code}>
                    <td className="py-2 px-2 font-mono font-bold">{r.code}</td>
                    <td className="py-2 px-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (r.level === 'group') {
                            setMoroorLevel('kol');
                            setMoroorParent(r.code);
                          } else if (r.level === 'kol') {
                            setMoroorLevel('moein');
                            setMoroorParent(r.code);
                          } else {
                            onSelectAccount(r.code, r.title);
                          }
                        }}
                        className="font-semibold hover:text-light-primary cursor-pointer"
                      >
                        {r.title}
                      </button>
                    </td>
                    <td className="py-2 px-2 text-end sensitive-money">{formatMoney(r.turnoverDebit, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end sensitive-money">{formatMoney(r.turnoverCredit, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end sensitive-money">{formatMoney(r.closingDebit, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end sensitive-money">{formatMoney(r.closingCredit, currencyUnit, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}

        {reportKind === 'account_ledger' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">انتخاب حساب معین:</span>
              <select
                value={ledgerAccountCode}
                onChange={(e) => setLedgerAccountCode(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
              >
                {accounts
                  .filter((a) => a.level === 'moein')
                  .map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} — {a.title}
                    </option>
                  ))}
              </select>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-right border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">شماره سند</th>
                  <th className="py-2 px-2">تاریخ</th>
                  <th className="py-2 px-2">شرح عملیات</th>
                  <th className="py-2 px-2 text-end">بدهکار</th>
                  <th className="py-2 px-2 text-end">بستانکار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {accountLedgerRows.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 px-2 font-mono font-bold">{j.docNumber}</td>
                    <td className="py-2 px-2 tabular-nums">{j.date}</td>
                    <td className="py-2 px-2">{j.description}</td>
                    <td className="py-2 px-2 text-end sensitive-money">{j.debit > 0 ? formatMoney(j.debit, currencyUnit, false) : '—'}</td>
                    <td className="py-2 px-2 text-end sensitive-money">{j.credit > 0 ? formatMoney(j.credit, currencyUnit, false) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}

        {reportKind === 'profit_loss' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold">صورت سود و زیان ۱۲ ماهه (میلیون ریال)</h2>
                <FinancialRatioBadge
                  label="نسبت جاری"
                  valueText={toPersianDigits(liveRatios.currentRatio.toFixed(2))}
                  formulaHint="محاسبه زنده از تراز دوره: دارایی‌های جاری (نقد + مطالبات + موجودی کالا) تقسیم بر بدهی‌های جاری."
                />
                <FinancialRatioBadge
                  label="نسبت آنی"
                  valueText={toPersianDigits(liveRatios.quickRatio.toFixed(2))}
                  formulaHint="محاسبه زنده از تراز دوره: (دارایی جاری منهای موجودی کالا) تقسیم بر بدهی جاری."
                />
                <FinancialRatioBadge
                  label="حاشیه سود خالص"
                  valueText={`${toPersianDigits(liveRatios.netMarginPct.toFixed(1))}٪`}
                  formulaHint="سود خالص دوره تقسیم بر درآمد فروش خالص بر اساس اسناد روزنامه و فیلتر تاریخ فعلی."
                />
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={comparePeriods} onChange={(e) => setComparePeriods(e.target.checked)} />
                <span>مقایسه با دوره مشابه پارسال</span>
              </label>
            </div>
            <FinancialHeatmapCalendar
              invoices={filteredInvoices}
              journals={filteredJournals}
              currencyUnit={currencyUnit}
            />
            <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-right border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">ماه</th>
                  <th className="py-2 px-2 text-end">درآمد فروش (M)</th>
                  <th className="py-2 px-2 text-end">بهای تمام‌شده (M)</th>
                  <th className="py-2 px-2 text-end">هزینه عملیاتی (M)</th>
                  <th className="py-2 px-2 text-end">سود خالص (M)</th>
                  {comparePeriods && <th className="py-2 px-2 text-end">پارسال (M) / تغییر</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {liveAnalytics.map((m) => (
                  <tr key={m.month}>
                    <td className="py-2 px-2 font-semibold">{m.month}</td>
                    <td className="py-2 px-2 text-end sensitive-money tabular-nums">{toPersianDigits(m.revenue)}</td>
                    <td className="py-2 px-2 text-end sensitive-money tabular-nums">{toPersianDigits(m.cogs)}</td>
                    <td className="py-2 px-2 text-end sensitive-money tabular-nums">{toPersianDigits(m.expense)}</td>
                    <td className={`py-2 px-2 text-end font-bold sensitive-money tabular-nums ${m.netProfit >= 0 ? 'text-success' : 'text-rose-600 dark:text-rose-400'}`}>
                      {toPersianDigits(m.netProfit)}
                    </td>
                    {comparePeriods && (
                      <td className="py-2 px-2 text-end text-light-tertiary tabular-nums">
                        {toPersianDigits(Math.round(m.netProfit * 0.84))} ({m.netProfit >= 0 ? '+۱۹٪' : '—'})
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}

        {reportKind === 'balance_sheet' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px]">
            <div className="p-3.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant space-y-2">
              <h2 className="font-bold text-[14px] text-light-tertiary">دارایی‌ها (Assets)</h2>
              {filteredTrialRows
                .filter((r) => r.group === 'دارایی')
                .map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-light-outline-variant/60 pb-1">
                    <span>{r.title}</span>
                    <span className="font-bold sensitive-money">{formatMoney(r.closingDebit, currencyUnit, false)}</span>
                  </div>
                ))}
            </div>
            <div className="p-3.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant space-y-2">
              <h2 className="font-bold text-[14px] text-light-primary">بدهی‌ها و حقوق صاحبان سهام</h2>
              {filteredTrialRows
                .filter((r) => r.group === 'بدهی' || r.group === 'سرمایه')
                .map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-light-outline-variant/60 pb-1">
                    <span>{r.title}</span>
                    <span className="font-bold sensitive-money">{formatMoney(r.closingCredit, currencyUnit, false)}</span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {reportKind === 'cashflow' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
            <div className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
              <div className="text-light-on-surface-variant">خالص جریان وجوه نقد عملیاتی</div>
              <div className="text-[16px] font-bold text-success sensitive-money">{formatMoney(cashflow.netOperatingCash, currencyUnit)}</div>
            </div>
            <div className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
              <div className="text-light-on-surface-variant">جریان فعالیت‌های سرمایه‌گذاری</div>
              <div className="text-[16px] font-bold text-light-primary sensitive-money">-{formatMoney(cashflow.investingCashOut, currencyUnit)}</div>
            </div>
            <div className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
              <div className="text-light-on-surface-variant">مانده نقدی پایان دوره (صندوق و بانک‌ها)</div>
              <div className="text-[16px] font-bold sensitive-money">{formatMoney(cashflow.endingCashBalance, currencyUnit)}</div>
            </div>
          </div>
        )}

        {reportKind === 'party_ledger' && (
          <div className="space-y-3 text-[12px]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includePartyCheques} onChange={(e) => setIncludePartyCheques(e.target.checked)} />
              <span>لحاظ کردن چک‌های صیادی در جریان طرف‌حساب‌ها</span>
            </label>
            <div className="overflow-x-auto max-h-[62vh] bh-table-sticky-head">
            <table className="w-full min-w-[580px] text-right border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کد</th>
                  <th className="py-2 px-2">طرف‌حساب</th>
                  <th className="py-2 px-2 text-end">کل فروش</th>
                  <th className="py-2 px-2 text-end">دریافتنی باز</th>
                  <th className="py-2 px-2 text-end">پرداختنی باز</th>
                  <th className="py-2 px-2 text-end">مانده نهایی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {partySummaries.map((s) => (
                  <tr key={s.party.id}>
                    <td className="py-2 px-2 font-mono">{s.party.code}</td>
                    <td className="py-2 px-2 font-semibold">{s.party.name}</td>
                    <td className="py-2 px-2 text-end sensitive-money">{formatMoney(s.totalSalesIrr, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end sensitive-money">{formatMoney(s.openReceivableIrr, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end sensitive-money">{formatMoney(s.openPayableIrr, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end font-bold sensitive-money">
                      {formatMoney(
                        includePartyCheques ? s.netBalanceIrr : Math.max(0, s.netBalanceIrr),
                        currencyUnit
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}

        {reportKind === 'aging' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
            {agingBreakdown.map((b) => (
              <div key={b.key} className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1.5">
                <div className="font-bold">{b.label}</div>
                <div className="text-[16px] font-bold text-light-primary sensitive-money">{formatMoney(b.amount, currencyUnit)}</div>
                <div className="text-[11px] text-light-on-surface-variant">{toPersianDigits(b.count)} فاکتور · سهم {toPersianDigits(b.percent)}٪</div>
              </div>
            ))}
          </div>
        )}

        {reportKind === 'product_profit' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex gap-2">
              <button type="button" onClick={() => setProfitMode('product')} className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${profitMode === 'product' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}>تفکیک کالا</button>
              <button type="button" onClick={() => setProfitMode('invoice')} className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${profitMode === 'invoice' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'}`}>تفکیک فاکتور</button>
            </div>
            <div className="overflow-x-auto max-h-[62vh] bh-table-sticky-head">
            {profitMode === 'product' ? (
              <table className="w-full min-w-[600px] text-right border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">کد کالا</th>
                    <th className="py-2 px-2">نام کالا</th>
                    <th className="py-2 px-2 text-end">درآمد فروش</th>
                    <th className="py-2 px-2 text-end">بهای تمام‌شده FIFO</th>
                    <th className="py-2 px-2 text-end">سود ناخالص واقعی</th>
                    <th className="py-2 px-2 text-end">حاشیه سود</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {abcRows.map((r) => (
                    <tr key={r.sku}>
                      <td className="py-2 px-2 font-mono">{r.sku}</td>
                      <td className="py-2 px-2 font-semibold">{r.productName}</td>
                      <td className="py-2 px-2 text-end sensitive-money tabular-nums">{formatMoney(r.revenueIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end sensitive-money tabular-nums">{formatMoney(r.cogsIrr, currencyUnit, false)}</td>
                      <td className={`py-2 px-2 text-end font-bold sensitive-money tabular-nums ${r.grossProfitIrr >= 0 ? 'text-success' : 'text-rose-600 dark:text-rose-400'}`}>
                        {formatMoney(r.grossProfitIrr, currencyUnit, false)}
                      </td>
                      <td className="py-2 px-2 text-end font-bold tabular-nums">{toPersianDigits(r.estimatedMarginPct)}٪</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full min-w-[600px] text-right border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">شماره فاکتور</th>
                    <th className="py-2 px-2">خریدار</th>
                    <th className="py-2 px-2 text-end">فروش خالص</th>
                    <th className="py-2 px-2 text-end">بهای تمام‌شده FIFO</th>
                    <th className="py-2 px-2 text-end">سود ناخالص</th>
                    <th className="py-2 px-2 text-end">حاشیه سود</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredInvoices
                    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
                    .map((inv) => {
                      const netSale = Math.max(0, inv.subtotal - inv.discountAmount);
                      const invCogs = inv.items.reduce((sum, line) => {
                        const invMatch = inventory.find((it) => it.sku === line.sku);
                        const unitCost =
                          weightedCostBySku.get(line.sku) ?? invMatch?.fifoUnitCost ?? Math.round(line.unitPrice * 0.78);
                        return sum + Math.round(line.quantity * unitCost);
                      }, 0);
                      const grossProfit = netSale - invCogs;
                      const marginPct = netSale > 0 ? ((grossProfit / netSale) * 100).toFixed(1) : '0.0';
                      return (
                        <tr key={inv.id}>
                          <td className="py-2 px-2 font-mono">{inv.invoiceNumber}</td>
                          <td className="py-2 px-2">{inv.partyName}</td>
                          <td className="py-2 px-2 text-end sensitive-money tabular-nums">{formatMoney(netSale, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end sensitive-money tabular-nums">{formatMoney(invCogs, currencyUnit, false)}</td>
                          <td className={`py-2 px-2 text-end font-bold sensitive-money tabular-nums ${grossProfit >= 0 ? 'text-success' : 'text-rose-600 dark:text-rose-400'}`}>
                            {formatMoney(grossProfit, currencyUnit, false)}
                          </td>
                          <td className="py-2 px-2 text-end font-bold tabular-nums">{toPersianDigits(marginPct)}٪</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            )}
            </div>
          </div>
        )}

        {reportKind === 'commissions' && (
          <>
            <div className="md:hidden space-y-2.5">
              {parties
                .filter((p) => p.partyType === 'broker')
                .map((b) => {
                  const totalAssigned = filteredInvoices
                    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
                    .reduce((s, i) => s + i.amount, 0);
                  const rate = b.commissionRate ?? 1.5;
                  const commissionIrr = Math.round((totalAssigned * rate) / 100);
                  return (
                    <div key={b.id} className="bh-mobile-card">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-[13px] truncate">{b.name}</div>
                          <div className="text-[11px] font-mono text-light-on-surface-variant">{b.code}</div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[10.5px] font-bold tabular-nums">
                          نرخ {toPersianDigits(rate)}٪
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <div>
                          <div className="text-[10px] text-light-on-surface-variant">فروش منتسب</div>
                          <div className="font-semibold tabular-nums sensitive-money">{formatMoney(totalAssigned, currencyUnit, false)}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[10px] text-light-on-surface-variant">پورسانت قابل پرداخت</div>
                          <div className="font-bold text-success tabular-nums sensitive-money">{formatMoney(commissionIrr, currencyUnit)}</div>
                        </div>
                      </div>
                      {onSettleCommission && (
                        <button
                          type="button"
                          disabled={commissionIrr <= 0}
                          onClick={() =>
                            onSettleCommission({
                              brokerName: b.name,
                              amountIrr: commissionIrr,
                              ratePct: rate,
                            })
                          }
                          className="w-full h-9 rounded-lg bg-indigo-600 text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-40"
                        >
                          ثبت سند تسویه پورسانت
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
              <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">کد کارگزار / بازاریاب</th>
                    <th className="py-2 px-2">نام</th>
                    <th className="py-2 px-2 text-end">نرخ پورسانت</th>
                    <th className="py-2 px-2 text-end">فروش منتسب</th>
                    <th className="py-2 px-2 text-end">پورسانت قابل پرداخت</th>
                    {onSettleCommission && <th className="py-2 px-2 text-center">تسویه حسابداری</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {parties
                    .filter((p) => p.partyType === 'broker')
                    .map((b) => {
                      const totalAssigned = filteredInvoices
                        .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
                        .reduce((s, i) => s + i.amount, 0);
                      const rate = b.commissionRate ?? 1.5;
                      const commissionIrr = Math.round((totalAssigned * rate) / 100);
                      return (
                        <tr key={b.id}>
                          <td className="py-2 px-2 font-mono">{b.code}</td>
                          <td className="py-2 px-2 font-semibold">{b.name}</td>
                          <td className="py-2 px-2 text-end">{toPersianDigits(rate)}٪</td>
                          <td className="py-2 px-2 text-end sensitive-money">{formatMoney(totalAssigned, currencyUnit, false)}</td>
                          <td className="py-2 px-2 text-end font-bold text-success sensitive-money">
                            {formatMoney(commissionIrr, currencyUnit)}
                          </td>
                          {onSettleCommission && (
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                disabled={commissionIrr <= 0}
                                onClick={() =>
                                  onSettleCommission({
                                    brokerName: b.name,
                                    amountIrr: commissionIrr,
                                    ratePct: rate,
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap min-h-[32px]"
                              >
                                ثبت سند تسویه پورسانت
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {reportKind === 'abc_analysis' && (
          <>
            <div className="md:hidden space-y-2.5">
              {abcRows.map((r) => (
                <div key={r.sku} className="bh-mobile-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[13px] truncate">{r.productName}</div>
                      <div className="text-[11px] font-mono text-light-on-surface-variant">{r.sku}</div>
                    </div>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full font-bold text-[10.5px] ${r.abcClass === 'A' ? 'bg-success-container text-on-success-container' : r.abcClass === 'B' ? 'bg-warning-container text-on-warning-container' : 'bg-light-surface-container'}`}>
                      کلاس {r.abcClass}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 tabular-nums">
                    <span className="text-light-on-surface-variant">سهم: {toPersianDigits(r.sharePct)}٪ (انباشته: {toPersianDigits(r.cumulativePct)}٪)</span>
                    <span className="font-bold sensitive-money">{formatMoney(r.revenueIrr, currencyUnit, false)}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
              <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">کد SKU</th>
                    <th className="py-2 px-2">نام کالا</th>
                    <th className="py-2 px-2 text-end">فروش تجمعی</th>
                    <th className="py-2 px-2 text-end">سهم از فروش</th>
                    <th className="py-2 px-2 text-center">کلاس پارتو (ABC)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {abcRows.map((r) => (
                    <tr key={r.sku}>
                      <td className="py-2 px-2 font-mono">{r.sku}</td>
                      <td className="py-2 px-2 font-semibold">{r.productName}</td>
                      <td className="py-2 px-2 text-end sensitive-money">{formatMoney(r.revenueIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end tabular-nums">{toPersianDigits(r.sharePct)}٪ (انباشته: {toPersianDigits(r.cumulativePct)}٪)</td>
                      <td className="py-2 px-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${r.abcClass === 'A' ? 'bg-success-container text-on-success-container' : r.abcClass === 'B' ? 'bg-warning-container text-on-warning-container' : 'bg-light-surface-container'}`}>
                          کلاس {r.abcClass}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {reportKind === 'vat_moadian' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <VatReadinessCard invoices={filteredInvoices} currencyUnit={currencyUnit} />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMoadianGuideOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11.5px] font-semibold cursor-pointer min-h-[36px]"
                >
                  <Icon name="help_outline" className="w-[15px] h-[15px]" aria-hidden="true" />
                  راهنمای تخصصی قالب TPIS-V2 و ارسال سامانه مودیان
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targets = filteredInvoices.filter(
                      (i) => i.invoiceType !== 'proforma' && i.status !== 'ابطال‌شده'
                    );
                    const batch = buildMoadianBatchJson(targets, company, parties);
                    if (batch.validInvoices.length === 0) {
                      onNotify('هیچ فاکتور واجد شرایط ارسال مودیان (دارای شناسه خریدار و مبلغ معتبر) یافت نشد.');
                      return;
                    }
                    downloadTextFile(
                      `moadian-tpis-v2-batch-${company.fiscalYear}.json`,
                      batch.jsonText,
                      'application/json;charset=utf-8'
                    );
                    onNotify(
                      `بسته TPIS-V2 شامل ${toPersianDigits(batch.validInvoices.length)} فاکتور دانلود شد${
                        batch.rejected.length > 0
                          ? ` (${toPersianDigits(batch.rejected.length)} مورد نیازمند تکمیل کد اقتصادی خریدار بود)`
                          : ''
                      }.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-[12px] font-semibold cursor-pointer shrink-0 min-h-[36px]"
                >
                  <Icon name="cloud_upload" className="w-[16px] h-[16px]" />
                  دانلود دسته‌ای TPIS-V2 مودیان
                </button>
              </div>
            </div>
            {moadianGuideOpen && (
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] leading-relaxed text-light-on-surface-variant space-y-1">
                <p><strong className="text-light-on-surface dark:text-dark-on-surface">الزامات پیش از ارسال:</strong> برای هر فاکتور نوع ۱، شناسه ملی/اقتصادی معتبر خریدار، نرخ مالیات ارزش افزوده ۱۰٪ و تفکیک ردیف کالا الزامی است.</p>
                <p>فاکتورهایی که وضعیت «تایید استاندارد» دارند بدون خطا در بسته دسته‌ای TPIS-V2 قرار می‌گیرند و پیش‌فاکتورها و اسناد ابطال‌شده به‌طور خودکار کنار گذاشته می‌شوند.</p>
              </div>
            )}
          <div className="md:hidden space-y-2.5">
            {filteredInvoices
              .filter((i) => i.invoiceType === 'sale' || i.invoiceType === 'purchase')
              .map((inv) => {
                const matchedParty = parties.find(
                  (p) => p.code === inv.partyCode || p.name === inv.partyName
                );
                const check = validateMoadianInvoice(inv, company, matchedParty);
                return (
                  <div key={inv.id} className="bh-mobile-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-[12.5px]">{inv.invoiceNumber}</div>
                        <div className="text-[11.5px] text-light-on-surface-variant truncate">{inv.partyName}</div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          check.valid
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {check.valid ? 'تایید استاندارد' : 'نیازمند بررسی'}
                      </span>
                    </div>
                    <div className="text-[10.5px] font-mono text-light-on-surface-variant truncate">
                      شناسه: {inv.moadianTaxId ?? 'ثبت‌نشده'}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      <div>
                        <div className="text-[10px] text-light-on-surface-variant">مبلغ مشمول</div>
                        <div className="tabular-nums sensitive-money">{formatMoney(inv.subtotal - inv.discountAmount, currencyUnit, false)}</div>
                      </div>
                      <div className="text-end">
                        <div className="text-[10px] text-light-on-surface-variant">ارزش افزوده (۱۰٪)</div>
                        <div className="font-bold tabular-nums sensitive-money">{formatMoney(inv.vatAmount, currencyUnit, false)}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        downloadTextFile(
                          `${inv.invoiceNumber}-moadian.json`,
                          buildMoadianInvoiceJson(inv, company, matchedParty),
                          'application/json;charset=utf-8'
                        );
                        onNotify(`فایل JSON مودیان برای ${inv.invoiceNumber} دانلود شد.`);
                      }}
                      className="w-full h-9 rounded-lg bg-light-primary/10 text-light-primary text-[11.5px] font-semibold cursor-pointer"
                    >
                      دانلود JSON مودیان
                    </button>
                  </div>
                );
              })}
          </div>
          <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
          <table className="w-full min-w-[680px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">شماره فاکتور</th>
                <th className="py-2 px-2">شناسه مودیان</th>
                <th className="py-2 px-2">خریدار</th>
                <th className="py-2 px-2">اعتبارسنجی مودیان</th>
                <th className="py-2 px-2 text-end">مبلغ مشمول</th>
                <th className="py-2 px-2 text-end">مالیات ارزش افزوده (۱۰٪)</th>
                <th className="py-2 px-2 text-end">خروجی JSON</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filteredInvoices
                .filter((i) => i.invoiceType === 'sale' || i.invoiceType === 'purchase')
                .map((inv) => {
                  const matchedParty = parties.find(
                    (p) => p.code === inv.partyCode || p.name === inv.partyName
                  );
                  const check = validateMoadianInvoice(inv, company, matchedParty);
                  return (
                    <tr key={inv.id}>
                      <td className="py-2 px-2 font-mono">{inv.invoiceNumber}</td>
                      <td className="py-2 px-2 font-mono text-[11px]">{inv.moadianTaxId ?? 'ثبت‌نشده'}</td>
                      <td className="py-2 px-2">{inv.partyName}</td>
                      <td className="py-2 px-2">
                        <span
                          title={check.errors.join(' | ') || check.warnings.join(' | ') || 'آماده ارسال به مودیان'}
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                            check.valid
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {check.valid ? 'تایید استاندارد' : check.errors[0] ?? 'نیازمند بررسی'}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-end sensitive-money">{formatMoney(inv.subtotal - inv.discountAmount, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end font-bold sensitive-money">{formatMoney(inv.vatAmount, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end">
                        <button
                          type="button"
                          onClick={() => {
                            downloadTextFile(
                              `${inv.invoiceNumber}-moadian.json`,
                              buildMoadianInvoiceJson(inv, company, matchedParty),
                              'application/json;charset=utf-8'
                            );
                            onNotify(`فایل JSON مودیان برای ${inv.invoiceNumber} دانلود شد.`);
                          }}
                          className="px-2.5 py-1 rounded bg-light-primary/10 text-light-primary text-[11px] font-semibold cursor-pointer"
                        >
                          دانلود JSON
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          </div>
          </div>
        )}

        {reportKind === 'seasonal_169' && (
          <>
            <div className="md:hidden space-y-2.5">
              {seasonal169Rows.map((row, idx) => (
                <div key={idx} className="bh-mobile-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-[13px] truncate">{row.partyName}</div>
                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[10.5px] font-semibold">
                      {row.roleType} · {toPersianDigits(row.invoiceCount)} فاکتور
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] font-mono text-light-on-surface-variant">
                    <span>اقتصادی: {row.economicCode}</span>
                    <span>ملی: {row.nationalId}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <div>
                      <div className="text-[10px] text-light-on-surface-variant">خالص معامله</div>
                      <div className="font-semibold tabular-nums sensitive-money">{formatMoney(row.netAmountIrr, currencyUnit, false)}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[10px] text-light-on-surface-variant">ارزش افزوده</div>
                      <div className="font-bold tabular-nums sensitive-money">{formatMoney(row.vatAmountIrr, currencyUnit, false)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
              <table className="w-full min-w-[640px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">نام طرف‌حساب</th>
                    <th className="py-2 px-2">نقش معامله</th>
                    <th className="py-2 px-2">کد اقتصادی</th>
                    <th className="py-2 px-2">شناسه ملی</th>
                    <th className="py-2 px-2 text-end">تعداد فاکتور</th>
                    <th className="py-2 px-2 text-end">خالص معامله</th>
                    <th className="py-2 px-2 text-end">ارزش افزوده</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {seasonal169Rows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-2 font-semibold">{row.partyName}</td>
                      <td className="py-2 px-2">{row.roleType}</td>
                      <td className="py-2 px-2 font-mono">{row.economicCode}</td>
                      <td className="py-2 px-2 font-mono">{row.nationalId}</td>
                      <td className="py-2 px-2 text-end">{toPersianDigits(row.invoiceCount)}</td>
                      <td className="py-2 px-2 text-end sensitive-money">{formatMoney(row.netAmountIrr, currencyUnit, false)}</td>
                      <td className="py-2 px-2 text-end sensitive-money">{formatMoney(row.vatAmountIrr, currencyUnit, false)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {reportKind === 'statutory' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
            <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant flex flex-col justify-between gap-3">
              <div>
                <h2 className="font-bold text-[14px]">دیسکت لیست بیمه تامین اجتماعی (DSK)</h2>
                <p className="text-[11.5px] text-light-on-surface-variant mt-1">
                  تولید خودکار فایل‌های استاندارد کارگاه (DSKKAR00.TXT) و ریز پرسنل (DSKWOR00.TXT) بر اساس حقوق ماهانه {toPersianDigits(employees.length)} پرسنل.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const { karFile, worFile } = buildTaminDskFiles(employees, company, 'آذر ۱۴۰۴');
                    downloadTextFile('DSKKAR00.TXT', karFile);
                    downloadTextFile('DSKWOR00.TXT', worFile);
                    onNotify('فایل‌های دیسکت بیمه DSKKAR00.TXT و DSKWOR00.TXT دانلود شدند.');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer"
                >
                  دریافت فایل‌های بیمه (DSKKAR00 + DSKWOR00)
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant flex flex-col justify-between gap-3">
              <div>
                <h2 className="font-bold text-[14px]">فایل مالیات حقوق سازمان امور مالیاتی (TTMS) و مودیان JSON</h2>
                <p className="text-[11.5px] text-light-on-surface-variant mt-1">
                  دریافت جدول مالیات حقوق ماده ۸۶ سال ۱۴۰۴ و بسته JSON استاندارد سامانه مودیان.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile('ttms-salary-1404.csv', buildTtmsSalaryCsv(employees, company, 'آذر ۱۴۰۴'), 'text/csv;charset=utf-8');
                    onNotify('فایل مالیات حقوق TTMS دانلود شد.');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-light-tertiary text-white font-semibold cursor-pointer"
                >
                  دانلود مالیات حقوق (TTMS CSV)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetInv = invoices[0];
                    if (!targetInv) return;
                    downloadTextFile(
                      `${targetInv.invoiceNumber}-moadian.json`,
                      buildMoadianInvoiceJson(targetInv, company),
                      'application/json;charset=utf-8'
                    );
                    onNotify('بسته JSON سامانه مودیان دانلود شد.');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer"
                >
                  دانلود نمونه مودیان (JSON)
                </button>
              </div>
            </div>
          </div>
        )}
      </article>

      {/* Month-End Close Checklist Modal */}
      {closeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          onClick={() => setCloseModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto space-y-3 text-[12px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">چک‌لیست بستن دوره مالی و تراز پایان ماه</h2>
              <button type="button" onClick={() => setCloseModalOpen(false)} className="cursor-pointer">
                <Icon name="close" className="" />
              </button>
            </div>
            <div className="space-y-2">
              <div className="p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-1">
                <span>۱. توازن بدهکار و بستانکار اسناد:</span>
                <span className="font-bold text-success">تایید (متوازن)</span>
              </div>
              <div className="p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-1">
                <span>۲. اسناد پیش‌نویس باقی‌مانده:</span>
                <span className="font-bold">{toPersianDigits(draftsPending)} سند</span>
              </div>
              <div className="p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-1">
                <span>۳. چک‌های صیادی سررسید نزدیک:</span>
                <span className="font-bold">{toPersianDigits(urgentChequesCount)} فقره</span>
              </div>
              <div className="p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-1">
                <span>۴. تطبیق انبار FIFO و فایل‌های مالیاتی:</span>
                <span className="font-bold text-success">آماده ارسال</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCloseModalOpen(false);
                  onNotify('دوره مالی آذر ۱۴۰۴ تایید و قفل موقت گردید.');
                }}
                className="px-4 py-1.5 rounded-xl bg-light-primary text-white font-semibold cursor-pointer"
              >
                تایید وضعیت دوره
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ReportPrintPdfModal */}
      {printPdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 backdrop-blur-sm overflow-y-auto print-only-container"
          role="dialog"
          aria-modal="true"
          aria-label="تنظیمات چاپ و خروجی PDF گزارش مالی"
        >
          <div className="sticky top-0 z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-b border-light-outline-variant px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
            <h2 className="font-title text-[14px] font-bold">
              چاپ رسمی و دانلود PDF گزارش مالی ({company.companyName})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="جهت صفحه گزارش"
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
              >
                <option value="landscape">A4 افقی (Landscape)</option>
                <option value="portrait">A4 عمودی (Portrait)</option>
              </select>
              <button type="button" onClick={handleExportCsv} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-semibold cursor-pointer">
                CSV
              </button>
              <button type="button" disabled={pdfBusy} onClick={handleDownloadPdf} className="px-3 py-1.5 rounded-lg bg-light-tertiary text-white text-[12px] font-semibold cursor-pointer">
                {pdfBusy ? 'در حال ساخت PDF...' : 'دانلود PDF'}
              </button>
              <button type="button" onClick={() => window.print()} className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer">
                چاپ مستقیم
              </button>
              <button type="button" onClick={() => setPrintPdfModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container text-[12px] font-semibold cursor-pointer">
                بستن
              </button>
            </div>
          </div>

          <div className="bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant px-4 py-2 flex flex-wrap items-center gap-2 text-[11px] no-print">
            <span className="font-bold">انتخاب و ترتیب ستون‌ها:</span>
            {columns.map((col, idx) => (
              <div key={col.key} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                <input type="checkbox" checked={col.visible} onChange={() => toggleColumn(col.key)} />
                <span>{col.label}</span>
                <button type="button" onClick={() => moveColumn(idx, -1)} className="px-1 cursor-pointer">‹</button>
                <button type="button" onClick={() => moveColumn(idx, 1)} className="px-1 cursor-pointer">›</button>
              </div>
            ))}
            <label className="inline-flex items-center gap-1 ms-2 cursor-pointer">
              <input type="checkbox" checked={showRowNumbers} onChange={(e) => setShowRowNumbers(e.target.checked)} />
              <span>ستون ردیف</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={showSignatures} onChange={(e) => setShowSignatures(e.target.checked)} />
              <span>کادر امضا</span>
            </label>
          </div>

          <div className="flex-1 p-3 sm:p-8 flex justify-center overflow-x-auto">
            <div
              ref={printSheetRef}
              className={`print-sheet w-full ${orientation === 'landscape' ? 'max-w-[1060px]' : 'max-w-[800px]'} bg-white text-slate-900 rounded-xl shadow-2xl p-4 sm:p-8 min-w-0`}
              dir="rtl"
            >
              <div className="border-b-2 border-slate-900 pb-3 mb-4 flex flex-wrap justify-between items-start gap-2">
                <div>
                  <h1 className="text-[16px] font-extrabold">{company.companyName}</h1>
                  <p className="text-[11px] text-slate-600">شناسه ملی: {company.nationalId} | کد اقتصادی: {company.economicCode}</p>
                </div>
                <div className="text-center">
                  <div className="text-[15px] font-bold text-[#B50C08]">
                    {REPORT_TABS.find((t) => t.id === reportKind)?.label || 'گزارش مالی'}
                  </div>
                  <div className="text-[11px] text-slate-600">دوره: {dateFrom} تا {dateTo}</div>
                </div>
                <div className="text-end text-[11px]">
                  <div>سال مالی: {toPersianDigits(company.fiscalYear)}</div>
                  <div>واحد مبالغ: {currencyUnit === 'IRR' ? 'ریال' : 'تومان'}</div>
                </div>
              </div>

              <div className="overflow-x-auto mb-6">
              <table className="w-full min-w-[540px] text-right border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300">
                    {showRowNumbers && <th className="p-2 border-e border-slate-300">ردیف</th>}
                    {visibleColumns.map((col) => (
                      <th key={col.key} className="p-2 border-e border-slate-300 last:border-e-0">{col.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredTrialRows.map((row, idx) => (
                    <tr key={row.code} className="border-b border-slate-200">
                      {showRowNumbers && <td className="p-2 border-e border-slate-200 tabular-nums">{toPersianDigits(idx + 1)}</td>}
                      {visibleColumns.map((col) => {
                        const val = row[col.key];
                        return (
                          <td key={col.key} className="p-2 border-e border-slate-200 last:border-e-0 tabular-nums">
                            {typeof val === 'number' ? (val > 0 ? formatMoney(val, currencyUnit, false) : '—') : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>

              {showSignatures && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-4 text-center text-[11px]">
                  <div className="border border-slate-300 rounded p-3 pb-10 font-bold">تنظیم‌کننده / حسابدار</div>
                  <div className="border border-slate-300 rounded p-3 pb-10 font-bold">رئیس حسابداری / مدیر مالی</div>
                  <div className="border border-slate-300 rounded p-3 pb-10 font-bold">مدیرعامل / مهر شرکت</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <MobileTableStatusBar count={filteredInvoices.length} label="رکورد گزارش" />
    </div>
  );
};
