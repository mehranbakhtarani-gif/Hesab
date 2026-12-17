import React, { useMemo, useState } from 'react';
import {
  CASHFLOW_SPARKLINES,
  STITCH_IMAGES,
  computeRoleOverviewInsights,
  formatMillionsLtr,
  formatRial,
  toPersianDigits,
} from '../data/accountingData';
import {
  AccountInspectPayload,
  FifoBatch,
  InvoiceItem,
  JournalEntry,
  ModuleId,
  UserRoleId,
} from '../types';
import { IsometricWarehouseSvg } from './BackgroundScene';
import { computeOverviewMetrics, computeTopAccountBalances } from '../data/overviewMetrics';
import type { PurchaseOrderDraft } from '../data/purchaseOrders';
import type { SupplierInvoicePayment, SupplierInvoiceRecord } from '../data/supplierInvoices';
import { computeOperationalOverview } from '../data/operationalOverview';
import { FinancialHeatmapCalendar } from './FinancialHeatmapCalendar';

interface OverviewWorkspaceProps {
  journals: JournalEntry[];
  invoices: InvoiceItem[];
  fiscalYear: string;
  currencyUnit: 'IRR' | 'IRT';
  batches: FifoBatch[];
  purchaseOrders: PurchaseOrderDraft[];
  supplierInvoices: SupplierInvoiceRecord[];
  supplierInvoicePayments: SupplierInvoicePayment[];
  currentRole: UserRoleId;
  fiscalClosed: boolean;
  onNavigate: (module: ModuleId) => void;
  onNavigateZone: (module: ModuleId, zoneFilter?: string) => void;
  onOpenNewJournal: () => void;
  onOpenBankReconcile: () => void;
  onInspectAccount: (acct: AccountInspectPayload) => void;
  triggerLoad: (cb?: () => void) => void;
}

export const OverviewWorkspace: React.FC<OverviewWorkspaceProps> = ({
  journals,
  invoices,
  fiscalYear,
  currencyUnit,
  batches,
  purchaseOrders,
  supplierInvoices,
  supplierInvoicePayments,
  currentRole,
  fiscalClosed,
  onNavigate,
  onNavigateZone,
  onOpenNewJournal,
  onOpenBankReconcile,
  onInspectAccount,
  triggerLoad,
}) => {
  const [activeSparkId, setActiveSparkId] = useState<string>('net');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'active' | 'full'>('all');
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(4);
  const [selectedMatrixInfo, setSelectedMatrixInfo] = useState<string>('');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(5);
  const [periodMode, setPeriodMode] = useState<'month' | 'year'>('month');
  const [onlyPostedFilter, setOnlyPostedFilter] = useState(false);
  const [highlightSummary, setHighlightSummary] = useState(false);
  const [mobileHeroDayErr, setMobileHeroDayErr] = useState(false);
  const [mobileHeroNightErr, setMobileHeroNightErr] = useState(false);
  const [hoveredCallout, setHoveredCallout] = useState<'journals' | 'moadian' | 'bank' | null>(null);
  const [hoveredHotspot, setHoveredHotspot] = useState<'customs' | 'warehouse' | 'fleet' | null>(null);

  const invoiceCount = invoices.length;
  const metrics = useMemo(() => computeOverviewMetrics(journals, invoices, batches), [journals, invoices, batches]);
  const topAccountBalances = useMemo(() => computeTopAccountBalances(journals, 5), [journals]);
  const operationalOverview = useMemo(
    () => computeOperationalOverview(batches, purchaseOrders, supplierInvoices, supplierInvoicePayments, journals),
    [batches, purchaseOrders, supplierInvoices, supplierInvoicePayments, journals],
  );
  const roleInsights = useMemo(
    () => computeRoleOverviewInsights(currentRole, journals, invoices, batches, fiscalClosed),
    [currentRole, journals, invoices, batches, fiscalClosed]
  );

  const totalFifoValue = useMemo(
    () => batches.reduce((sum, b) => sum + b.qtyRemaining * b.unitCost, 0),
    [batches]
  );
  const customsBatchCount = useMemo(
    () => batches.filter((b) => b.status === 'in_customs').length,
    [batches]
  );

  const totalJournals = onlyPostedFilter ? metrics.postedJournals : metrics.totalJournals;
  const pendingDrafts = metrics.pendingDrafts;
  const totalDebitSum = metrics.totalDebit;
  const totalCreditSum = metrics.totalCredit;

  const sparkMetrics = {
    inflow: { label: 'گردش بدهکار', value: totalDebitSum },
    outflow: { label: 'گردش بستانکار', value: totalCreditSum },
    net: { label: 'خالص گردش', value: totalDebitSum - totalCreditSum },
  } as const;
  const activeSparkMetric = sparkMetrics[activeSparkId as keyof typeof sparkMetrics] ?? sparkMetrics.net;
  const recentJournalActivity = useMemo(() => {
    const rows = journals.filter((journal) => journal.status === 'posted')
      .slice().sort((left, right) => left.date.localeCompare(right.date)).slice(-7);
    const maximum = Math.max(1, ...rows.map((journal) => Math.abs(journal.debit)));
    return rows.map((journal, index) => {
      const normalizedDate = journal.date.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
      const day = normalizedDate.split('/')[2] || String(index + 1);
      return {
        id: journal.id,
        short: toPersianDigits(day),
        readout: `${journal.date} · ${formatMillionsLtr(journal.debit)} ریال`,
        height: Math.max(12, Math.round(Math.abs(journal.debit) / maximum * 100)),
      };
    });
  }, [journals]);
  const activeRecentIndex = Math.min(selectedDayIdx, Math.max(0, recentJournalActivity.length - 1));
  const monthlyJournalActivity = useMemo(() => {
    const monthNames = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
    const totals = new Map<string, { debit: number; credit: number }>();
    for (const journal of journals) {
      if (journal.status !== 'posted') continue;
      const date = journal.date.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
      const [year, month] = date.split('/');
      const monthIndex = Number(month) - 1;
      if (!/^\d{4}$/.test(year ?? '') || monthIndex < 0 || monthIndex > 11) continue;
      const key = `${year}/${String(monthIndex + 1).padStart(2, '0')}`;
      const current = totals.get(key) ?? { debit: 0, credit: 0 };
      current.debit += journal.debit;
      current.credit += journal.credit;
      totals.set(key, current);
    }
    const rows = Array.from(totals.entries()).sort(([left], [right]) => left.localeCompare(right)).slice(-6);
    const max = Math.max(1, ...rows.flatMap(([, value]) => [value.debit, value.credit]));
    return rows.map(([key, value]) => {
      const monthIndex = Number(key.split('/')[1]) - 1;
      const month = monthNames[monthIndex];
      return {
        id: key, label: month, short: month.slice(0, 3), debit: value.debit, credit: value.credit,
        debitHeight: Math.max(8, Math.round(value.debit / max * 100)),
        creditHeight: Math.max(8, Math.round(value.credit / max * 100)),
        readout: `${month}: بدهکار ${formatMillionsLtr(value.debit)} · بستانکار ${formatMillionsLtr(value.credit)} ریال`,
      };
    });
  }, [journals]);
  const activeMonthlyIndex = Math.min(selectedMonthIdx, Math.max(0, monthlyJournalActivity.length - 1));
  const accountMatrixColumns = useMemo(() => {
    const accounts = new Map<string, { title: string; count: number }>();
    for (const journal of journals) {
      if (journal.status !== 'posted') continue;
      for (const line of journal.lines ?? []) {
        const code = line.accountCode.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[^0-9]/g, '');
        if (!code) continue;
        const current = accounts.get(code) ?? { title: line.accountTitle, count: 0 };
        current.count += 1;
        accounts.set(code, current);
      }
    }
    const groups = new Map<string, Array<{ code: string; title: string; count: number }>>();
    for (const [code, value] of accounts) {
      const prefix = code.slice(0, 2);
      const group = groups.get(prefix) ?? [];
      group.push({ code, ...value });
      groups.set(prefix, group);
    }
    return Array.from(groups.entries()).map(([code, cells]) => ({
      code,
      total: cells.reduce((sum, cell) => sum + cell.count, 0),
      cells: cells.sort((left, right) => right.count - left.count).slice(0, 3).map((cell) => ({
        val: cell.count,
        tone: cell.count >= 5 ? 'active' as const : cell.count > 0 ? 'low' as const : 'closed' as const,
        info: `کد ${toPersianDigits(cell.code)} · ${cell.title}: ${toPersianDigits(cell.count)} سند (فعال)`,
      })),
    })).sort((left, right) => right.total - left.total).slice(0, 4);
  }, [journals]);

  const handleHeroCalloutMobile = (e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById('financial-summary');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightSummary(true);
      setTimeout(() => setHighlightSummary(false), 1200);
    }
  };

  return (
    <>
      <div className="flex flex-col lg:grid lg:grid-cols-12 gap-gutter-md flex-1 items-stretch">
        {/* Mobile Hero Isometric Supply Chain Stage */}
        <section className="lg:hidden relative rounded-lg overflow-hidden border border-outline-variant shadow-sm min-h-56 flex flex-col justify-between p-gutter-md">
          <div className="absolute inset-0 pointer-events-none select-none">
            {(mobileHeroDayErr || mobileHeroNightErr) && <IsometricWarehouseSvg />}
            {!mobileHeroDayErr && (
              <img
                src={STITCH_IMAGES.warehouseDay}
                alt="نمای سه‌بعدی ایزومتریک زنجیره تامین و انبار مرکزی"
                onError={() => setMobileHeroDayErr(true)}
                className="absolute inset-0 w-full h-full object-cover object-center warehouse-day-img"
              />
            )}
            {!mobileHeroNightErr && (
              <img
                src={STITCH_IMAGES.warehouseNightMobile}
                alt="نمای سه‌بعدی ایزومتریک زنجیره تامین و انبار مرکزی در شب"
                onError={() => setMobileHeroNightErr(true)}
                className="absolute inset-0 w-full h-full object-cover object-center warehouse-night-img"
              />
            )}
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-surface/65 via-transparent to-surface/20 warehouse-stage-scrim" />

          <div className="relative z-10 flex items-center justify-between gap-gutter-xs">
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="inline-flex items-center gap-1 bg-surface-container-lowest/85 border border-outline-variant rounded-md px-gutter-sm py-1 glass-bento-inner cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
                receipt_long
              </span>
              <span className="font-label text-label-sm text-on-surface">
                {toPersianDigits(metrics.totalJournals)} سند روزنامه
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="inline-flex items-center gap-1 bg-surface-container-lowest/85 border border-outline-variant rounded-md px-gutter-sm py-1 glass-bento-inner cursor-pointer"
            >
              <span
                className="material-symbols-outlined text-title-sm text-positive-text"
                aria-hidden="true"
              >
                account_balance_wallet
              </span>
              <span className="font-label text-label-sm text-on-surface">{toPersianDigits(metrics.openInvoiceCount)} فاکتور باز</span>
            </button>
          </div>

            <div className="relative z-10 flex items-center gap-1.5 justify-between">
              <button
                type="button"
                onClick={() => onNavigateZone('inventory', 'customs')}
                className="flex-1 inline-flex items-center justify-center gap-1 bg-surface-container-lowest/85 border border-outline-variant rounded-md px-1.5 py-1 glass-bento-inner cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm text-tertiary" aria-hidden="true">
                  anchor
                </span>
                <span className="font-label text-label-sm text-on-surface truncate">اسکله و گمرک</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateZone('inventory', 'all')}
                className="flex-1 inline-flex items-center justify-center gap-1 bg-surface-container-lowest/85 border border-outline-variant rounded-md px-1.5 py-1 glass-bento-inner cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm text-positive-text" aria-hidden="true">
                  warehouse
                </span>
                <span className="font-label text-label-sm text-on-surface truncate">انبار FIFO</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateZone('assets', 'fleet')}
                className="flex-1 inline-flex items-center justify-center gap-1 bg-surface-container-lowest/85 border border-outline-variant rounded-md px-1.5 py-1 glass-bento-inner cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
                  local_shipping
                </span>
                <span className="font-label text-label-sm text-on-surface truncate">ناوگان حمل</span>
              </button>
            </div>

          <a
            href="#financial-summary"
            onClick={handleHeroCalloutMobile}
            className="relative z-10 w-full bg-surface-container-lowest/45 border border-outline-variant rounded-lg p-gutter-md flex items-center justify-between gap-gutter-sm glass-bento-callout live-callout-glow group"
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="w-9 h-9 rounded-md bg-primary/90 text-on-primary flex items-center justify-center transition-transform duration-150 group-active:scale-95">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  account_balance
                </span>
              </span>
              <div className="flex flex-col">
                <h2 className="font-title text-title-sm text-on-surface">همگام‌سازی مودیان و تراز کل</h2>
                <p className="font-label text-label-sm text-on-surface-variant">
                  {metrics.isTrialBalanced ? 'تراز آزمایشی متوازن' : 'تراز آزمایشی نیازمند بررسی'}
                </p>
              </div>
            </div>
            <span
              className="material-symbols-outlined text-title-sm text-on-surface-variant transition-transform duration-150 group-active:-translate-x-0.5"
              aria-hidden="true"
            >
              north_west
            </span>
          </a>
        </section>

        {/* RIGHT (START) COLUMN: میزکار هوشمند نقش + شاخص‌های حسابداری + گزارش دفاتر کل و معین */}
        <section className="lg:col-span-4 flex flex-col gap-gutter-md">
          {/* Role-Adaptive Priority Focus Card */}
          <article className="bento-reveal bg-surface-container-lowest/45 border border-outline-variant rounded-lg px-gutter-md py-gutter-sm shadow-sm flex flex-col gap-1.5 glass-bento">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col min-w-0">
                <h2 className="font-title text-title-sm text-on-surface truncate">
                  {roleInsights.headline}
                </h2>
                <p className="font-label text-label-sm text-on-surface-variant truncate">
                  {roleInsights.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  roleInsights.secondaryAction === 'reconcile'
                    ? onOpenBankReconcile()
                    : roleInsights.secondaryAction === 'inventory_customs'
                    ? onNavigateZone('inventory', 'customs')
                    : onNavigate(roleInsights.primaryModule)
                }
                className="px-gutter-sm py-1 rounded-md bg-primary/90 text-on-primary font-label text-label-sm shrink-0 cursor-pointer hover:opacity-95 transition-opacity"
              >
                {roleInsights.primaryCtaLabel}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-gutter-xs pt-1 border-t border-outline-variant">
              {roleInsights.focusKpis.map((kpi) => (
                <div key={kpi.label} className="flex flex-col">
                  <span className="font-label text-label-sm text-on-surface-variant truncate">
                    {kpi.label}
                  </span>
                  <span className={`font-title text-title-sm tabular-nums ${kpi.toneClass}`} dir="ltr">
                    {kpi.value}
                  </span>
                </div>
              ))}
            </div>
          </article>

          {/* Card 1: Core Accounting & Journal Entries KPIs */}
          <article className={`bento-reveal live-card-glow bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento ${currentRole === 'warehouse' ? 'order-3' : 'order-1'}`}>
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-on-surface">
                شاخص‌های حسابداری و اسناد روزنامه
              </h2>
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  aria-pressed={onlyPostedFilter}
                  aria-label="فیلتر اسناد قطعی"
                  title="نمایش اسناد قطعی"
                  onClick={() => setOnlyPostedFilter((v) => !v)}
                  className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                    onlyPostedFilter
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    tune
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={periodMode === 'year'}
                  aria-label="بازه تقویم شمسی"
                  title={periodMode === 'month' ? 'دوره آذر ۱۴۰۴' : 'کل سال مالی ۱۴۰۴'}
                  onClick={() => setPeriodMode((m) => (m === 'month' ? 'year' : 'month'))}
                  className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                    periodMode === 'year'
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    calendar_today
                  </span>
                </button>
              </div>
            </header>

            <div className="grid grid-cols-2 gap-gutter-md items-end">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-on-surface-variant">
                  اسناد روزنامه ثبت‌شده
                </span>
                <div className="flex items-center gap-gutter-xs">
                  <span className="font-headline text-headline-lg text-primary tabular-nums">
                    {toPersianDigits(totalJournals)}
                  </span>
                  <span className="font-label text-label-sm text-on-surface-variant">سند</span>
                </div>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-on-surface-variant">
                  نرخ تطبیق بانکی
                </span>
                <div className="flex items-center gap-gutter-xs">
                  <span className="font-headline text-headline-lg text-positive-text tabular-nums">
                    ثبت نشده
                  </span>
                  <span className="font-label text-label-sm text-on-surface-variant">تطبیق</span>
                </div>
              </div>
            </div>

            {/* 3 Interactive Cash Flow Mini-Graphs */}
            <div className="grid grid-cols-3 gap-gutter-xs lg:gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
              {CASHFLOW_SPARKLINES.map((spark) => {
                const active = activeSparkId === spark.id;
                return (
                  <button
                    key={spark.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveSparkId(spark.id)}
                    onMouseEnter={() => setActiveSparkId(spark.id)}
                    className={`text-right rounded-md p-1.5 transition-colors cursor-pointer flex flex-col gap-1 border ${
                      active
                        ? 'bg-surface-container-lowest/75 border-outline-variant shadow-sm'
                        : 'bg-surface-container-low/40 hover:bg-surface-container-lowest/70 border-transparent'
                    }`}
                  >
                    <span className="font-label text-label-sm text-on-surface truncate">
                      {sparkMetrics[spark.id as keyof typeof sparkMetrics].label}
                    </span>
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-1 w-full">
                      <span
                        className={`font-title text-title-sm tabular-nums ${spark.textToneClass}`}
                        dir="ltr"
                      >
                        {formatMillionsLtr(sparkMetrics[spark.id as keyof typeof sparkMetrics].value)}
                      </span>
                      <span className="font-label text-label-xs text-on-surface-variant">اسناد قطعی</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-gutter-xs rounded-md bg-surface-container-low/45 border border-outline-variant px-gutter-sm py-1.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-success live-dot-success" aria-hidden="true" />
                <span className="font-label text-label-sm text-on-surface">
                  {activeSparkMetric.label}: {formatRial(activeSparkMetric.value)} ریال
                </span>
              </span>
              <span className="font-label text-label-sm text-positive-text">
                مجموع اسناد قطعی ثبت‌شده
              </span>
            </div>
          </article>

          {/* Operational procurement, inventory and AP pulse */}
          <article className="bento-reveal live-card-glow bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento lg:col-span-2">
            <header className="flex items-center justify-between gap-gutter-sm">
              <div className="flex flex-col">
                <h2 className="font-title text-title-md text-on-surface">نمای عملیاتی زنجیره تأمین</h2>
                <span className="font-label text-label-sm text-on-surface-variant">محاسبه‌شده از سفارش‌ها، رسیدهای FIFO و فاکتورهای تأمین‌کننده</span>
              </div>
              <span className="material-symbols-outlined text-primary" aria-hidden="true">inventory_2</span>
            </header>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <button type="button" onClick={() => onNavigate('inventory')} className="rounded-md border border-outline-variant bg-surface-container-low/40 p-gutter-md text-right hover:border-primary/50 cursor-pointer">
                <span className="font-label text-label-sm text-on-surface-variant">سفارش‌های باز خرید</span>
                <span className="block font-title text-title-lg text-on-surface tabular-nums">{toPersianDigits(operationalOverview.openPurchaseOrders)}</span>
                <span className="font-label text-label-sm text-on-surface-variant">{toPersianDigits(operationalOverview.unreceivedPurchaseQuantity)} واحد در انتظار دریافت</span>
                <span className="block font-body text-body-sm text-on-surface mt-1">{formatMillionsLtr(operationalOverview.unreceivedPurchaseValue)} ریال ارزش برآوردی مانده</span>
              </button>
              <button type="button" onClick={() => onNavigate('inventory')} className="rounded-md border border-outline-variant bg-surface-container-low/40 p-gutter-md text-right hover:border-primary/50 cursor-pointer">
                <span className="font-label text-label-sm text-on-surface-variant">اقلام نیازمند تأمین</span>
                <span className="block font-title text-title-lg text-on-surface tabular-nums">{toPersianDigits(operationalOverview.reorderSkuCount)}</span>
                <span className="font-label text-label-sm text-on-surface-variant">{toPersianDigits(operationalOverview.availableInventoryUnits)} واحد موجودی قابل استفاده</span>
                <span className="block font-body text-body-sm text-on-surface mt-1">{toPersianDigits(operationalOverview.customsBatchCount)} لایه در گمرک</span>
              </button>
              <button type="button" onClick={() => onNavigate('invoices')} className="rounded-md border border-outline-variant bg-surface-container-low/40 p-gutter-md text-right hover:border-primary/50 cursor-pointer">
                <span className="font-label text-label-sm text-on-surface-variant">مانده فاکتورهای تأمین‌کننده</span>
                <span className="block font-title text-title-lg text-on-surface tabular-nums">{formatMillionsLtr(operationalOverview.supplierPayableOutstanding)}</span>
                <span className="font-label text-label-sm text-on-surface-variant">ریال · {toPersianDigits(operationalOverview.supplierInvoiceCount)} فاکتور</span>
                <span className="block font-body text-body-sm text-on-surface mt-1">{toPersianDigits(operationalOverview.priceVarianceInvoiceCount)} فاکتور دارای مغایرت قیمت</span>
              </button>
            </div>
            <p className="font-label text-label-sm text-on-surface-variant">ماندهٔ پرداختنی با کسر پرداخت‌های قطعی و بدون احتساب پرداخت‌های برگشت‌خورده محاسبه می‌شود؛ ارزش سفارش‌های باز برآوردی است و جایگزین فاکتور قطعی نیست.</p>
          </article>

          {/* Data-derived general ledger balances */}
          <article className={`bento-reveal live-card-glow flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento ${currentRole === 'warehouse' ? 'order-2' : 'order-2'}`}>
            <header className="flex items-center justify-between gap-gutter-sm">
              <div className="flex flex-col">
                <h2 className="font-title text-title-md text-on-surface">مانده حساب‌های دفتر کل</h2>
                <span className="font-label text-label-sm text-on-surface-variant">محاسبه‌شده از ردیف اسناد قطعی</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                aria-label="مشاهده گزارش دفاتر"
                className="w-8 h-8 rounded-md bg-surface-container-low text-on-surface-variant hover:bg-surface-container flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">fact_check</span>
              </button>
            </header>
            {topAccountBalances.length === 0 ? (
              <div className="rounded-md border border-dashed border-outline-variant p-gutter-md text-center">
                <p className="font-body text-body-sm text-on-surface-variant">برای نمایش مانده حساب‌ها هنوز سند قطعی ثبت نشده است.</p>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-outline-variant">
                {topAccountBalances.map((account) => (
                  <button
                    key={account.code}
                    type="button"
                    onClick={() => onInspectAccount({
                      code: account.code,
                      title: account.title,
                      balanceLabel: formatMillionsLtr(Math.abs(account.balance)),
                      groupLabel: account.balance >= 0 ? 'مانده بدهکار' : 'مانده بستانکار',
                    })}
                    className="py-gutter-sm flex items-center justify-between gap-gutter-sm text-right hover:bg-surface-container-low/50 rounded-sm cursor-pointer"
                  >
                    <span className="min-w-0 flex flex-col">
                      <span className="font-title text-title-sm text-on-surface truncate">{account.title}</span>
                      <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">{account.code}</span>
                    </span>
                    <span className="shrink-0 flex flex-col items-end">
                      <span className="font-title text-title-sm tabular-nums text-on-surface" dir="ltr">{formatMillionsLtr(Math.abs(account.balance))}</span>
                      <span className="font-label text-label-sm text-on-surface-variant">{account.balance >= 0 ? 'بدهکار' : 'بستانکار'}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            <button type="button" onClick={() => onNavigate('ledger')} className="mt-auto rounded-md bg-surface-container-low px-gutter-md py-gutter-sm text-center font-label text-label-sm text-on-surface hover:bg-surface-container cursor-pointer">
              ورود به دفتر کل
            </button>
          </article>
        </section>

        {/* CENTER & END (LEFT) AREA: Floating Accounting Callouts + Bottom 3-Card Row */}
        <section className="lg:col-span-8 flex flex-col justify-between gap-gutter-md">
          {/* Open Isometric Stage with Floating Frosted Accounting Callouts (Desktop) */}
          <div className="hidden lg:flex flex-1 min-h-64 relative items-center justify-center py-gutter-xl">
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
              viewBox="0 0 800 320"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M180 65 L350 135 M400 160 L615 245 M650 65 L470 130"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeDasharray="4 4"
                className="text-primary/60"
              />
            </svg>

            <div className="relative z-10 flex items-center justify-center w-full h-full">
              <div className="absolute top-6 end-6 flex flex-col items-end gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate('ledger')}
                  onMouseEnter={() => setHoveredCallout('journals')}
                  onMouseLeave={() => setHoveredCallout(null)}
                  onFocus={() => setHoveredCallout('journals')}
                  onBlur={() => setHoveredCallout(null)}
                  className="flex items-center gap-gutter-sm bg-surface-container-lowest/45 border border-outline-variant rounded-md px-gutter-md py-gutter-sm glass-bento-callout hover:border-primary/50 transition-colors cursor-pointer text-right"
                >
                  <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                    receipt_long
                  </span>
                  <div className="flex flex-col">
                    <span className="font-label text-label-md text-on-surface">
                      اسناد حسابداری در جریان
                    </span>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {toPersianDigits(journals.length)} سند فعال · {toPersianDigits(pendingDrafts)} پیش‌نویس
                    </span>
                  </div>
                </button>
                {hoveredCallout === 'journals' && (
                  <div className="w-64 rounded-md bg-surface-container-lowest/95 border border-outline-variant shadow-lg p-gutter-sm glass-bento-inner text-right">
                    <span className="font-label text-label-sm text-primary block">
                      آخرین سند: {journals[0]?.id}
                    </span>
                    <span className="font-body text-body-sm text-on-surface line-clamp-1">
                      {journals[0]?.description}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  onMouseEnter={() => setHoveredCallout('moadian')}
                  onMouseLeave={() => setHoveredCallout(null)}
                  onFocus={() => setHoveredCallout('moadian')}
                  onBlur={() => setHoveredCallout(null)}
                  className="w-72 bg-surface-container-lowest/45 border border-outline-variant rounded-lg p-gutter-md flex items-center justify-between gap-gutter-sm glass-bento-callout hover:border-primary transition-colors cursor-pointer text-right"
                >
                  <div className="flex items-center gap-gutter-sm">
                    <span className="w-9 h-9 rounded-md bg-primary/90 text-on-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        account_balance
                      </span>
                    </span>
                    <div className="flex flex-col">
                      <h3 className="font-title text-title-sm text-on-surface">
                        همگام‌سازی مودیان و تراز کل
                      </h3>
                      <p className="font-label text-label-sm text-on-surface-variant">
                        {toPersianDigits(metrics.postedJournals)} سند قطعی · {metrics.isTrialBalanced ? 'تراز متوازن' : 'نیازمند بررسی'}
                      </p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-title-sm text-on-surface-variant" aria-hidden="true">
                    north_west
                  </span>
                </button>
                {hoveredCallout === 'moadian' && (
                  <div className="w-72 rounded-md bg-surface-container-lowest/95 border border-outline-variant shadow-lg px-gutter-md py-gutter-xs glass-bento-inner flex items-center justify-between">
                    <span className="font-label text-label-sm text-on-surface">جمع گردش کل:</span>
                    <span className="font-title text-title-sm text-positive-text tabular-nums">
                      {formatRial(totalDebitSum)} ریال
                    </span>
                  </div>
                )}
              </div>

              <div className="absolute bottom-6 start-6 flex flex-col items-start gap-1.5">
                {hoveredCallout === 'bank' && (
                  <div className="w-64 rounded-md bg-surface-container-lowest/95 border border-outline-variant shadow-lg p-gutter-sm glass-bento-inner text-right">
                    <span className="font-label text-label-sm text-positive-text block">
                      آماده تطبیق خودکار CSV
                    </span>
                    <span className="font-body text-body-sm text-on-surface">
                      {toPersianDigits(invoiceCount)} فاکتور ثبت‌شده در جریان وصول
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('invoices')}
                  onMouseEnter={() => setHoveredCallout('bank')}
                  onMouseLeave={() => setHoveredCallout(null)}
                  onFocus={() => setHoveredCallout('bank')}
                  onBlur={() => setHoveredCallout(null)}
                  className="flex items-center gap-gutter-sm bg-surface-container-lowest/45 border border-outline-variant rounded-md px-gutter-md py-gutter-sm glass-bento-callout hover:border-success/50 transition-colors cursor-pointer text-right"
                >
                  <span
                    className="material-symbols-outlined text-title-md text-positive-text"
                    aria-hidden="true"
                  >
                    account_balance_wallet
                  </span>
                  <div className="flex flex-col">
                    <span className="font-label text-label-md text-on-surface">
                      تطبیق حساب‌های بانکی
                    </span>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      مشاهده و ثبت وضعیت تطبیق بانکی
                    </span>
                  </div>
                </button>
              </div>

              {/* Interactive Spatial Map Hotspots over Warehouse, Port/Customs & Fleet Bays */}
              <div className="absolute top-6 start-6 flex flex-col items-start gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigateZone('inventory', 'all')}
                  onMouseEnter={() => setHoveredHotspot('warehouse')}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onFocus={() => setHoveredHotspot('warehouse')}
                  onBlur={() => setHoveredHotspot(null)}
                  aria-label="نقطه تعاملی سوله انبار مرکزی FIFO"
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-lowest/80 border border-outline-variant px-2.5 py-1 shadow-md glass-bento-callout hover:border-primary/60 cursor-pointer transition-transform hover:scale-105"
                >
                  <span className="w-2 h-2 rounded-full bg-success live-dot-success" aria-hidden="true" />
                  <span className="material-symbols-outlined text-title-sm text-positive-text" aria-hidden="true">
                    warehouse
                  </span>
                  <span className="font-label text-label-sm text-on-surface">انبار مرکزی FIFO</span>
                </button>
                {hoveredHotspot === 'warehouse' && (
                  <div className="w-60 rounded-md bg-surface-container-lowest/95 border border-outline-variant shadow-lg p-gutter-sm glass-bento-inner text-right">
                    <span className="font-label text-label-sm text-positive-text block">
                      ارزش موجودی: {formatMillionsLtr(totalFifoValue)} ریال
                    </span>
                    <span className="font-body text-body-sm text-on-surface">
                      {toPersianDigits(batches.length)} لایه فعال · کلیک برای کاردکس انبار
                    </span>
                  </div>
                )}
              </div>

              <div className="absolute bottom-6 end-6 flex flex-col items-end gap-1.5">
                {hoveredHotspot === 'customs' && (
                  <div className="w-60 rounded-md bg-surface-container-lowest/95 border border-outline-variant shadow-lg p-gutter-sm glass-bento-inner text-right">
                    <span className="font-label text-label-sm text-tertiary block">
                      مرکز هزینه گمرک (CC-103)
                    </span>
                    <span className="font-body text-body-sm text-on-surface">
                      {toPersianDigits(customsBatchCount)} محموله در حال ترخیص · کلیک برای مشاهده
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateZone('inventory', 'customs')}
                  onMouseEnter={() => setHoveredHotspot('customs')}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onFocus={() => setHoveredHotspot('customs')}
                  onBlur={() => setHoveredHotspot(null)}
                  aria-label="نقطه تعاملی اسکله و گمرک"
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-lowest/80 border border-outline-variant px-2.5 py-1 shadow-md glass-bento-callout hover:border-tertiary/60 cursor-pointer transition-transform hover:scale-105"
                >
                  <span className="w-2 h-2 rounded-full bg-tertiary" aria-hidden="true" />
                  <span className="material-symbols-outlined text-title-sm text-tertiary" aria-hidden="true">
                    anchor
                  </span>
                  <span className="font-label text-label-sm text-on-surface">اسکله و ترخیص گمرک</span>
                </button>
              </div>

              <div className="absolute top-1/2 start-6 -translate-y-1/2 flex flex-col items-start gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigateZone('assets', 'fleet')}
                  onMouseEnter={() => setHoveredHotspot('fleet')}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onFocus={() => setHoveredHotspot('fleet')}
                  onBlur={() => setHoveredHotspot(null)}
                  aria-label="نقطه تعاملی ناوگان بارگیری و حمل"
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-lowest/80 border border-outline-variant px-2.5 py-1 shadow-md glass-bento-callout hover:border-primary/60 cursor-pointer transition-transform hover:scale-105"
                >
                  <span className="w-2 h-2 rounded-full bg-primary live-dot-primary" aria-hidden="true" />
                  <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
                    local_shipping
                  </span>
                  <span className="font-label text-label-sm text-on-surface">ناوگان حمل و بارگیری</span>
                </button>
                {hoveredHotspot === 'fleet' && (
                  <div className="w-60 rounded-md bg-surface-container-lowest/95 border border-outline-variant shadow-lg p-gutter-sm glass-bento-inner text-right">
                    <span className="font-label text-label-sm text-primary block">
                      مرکز هزینه ناوگان (CC-102)
                    </span>
                    <span className="font-body text-body-sm text-on-surface">
                      دارایی‌های حمل‌ونقل و استهلاک · کلیک برای دفتر اموال ناوگان
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom 3-Card Core Accounting Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            {/* Card 3: Financial Summary & Trial Balance */}
            <article
              id="financial-summary"
              className={`bento-reveal live-card-glow bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento ${
                highlightSummary ? 'is-active-glow' : ''
              }`}
            >
              <header className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-on-surface">نمای کلی مالی و تراز</h2>
                <span className="material-symbols-outlined text-title-sm text-on-surface-variant" aria-hidden="true">
                  balance
                </span>
              </header>

              <dl className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <dt className="font-body text-body-sm text-on-surface">اسناد روزنامه معوق</dt>
                  <dd className="font-title text-title-sm text-on-surface tabular-nums">
                    {toPersianDigits(pendingDrafts)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="font-body text-body-sm text-on-surface">فاکتورهای ثبت‌شده</dt>
                  <dd className="font-title text-title-sm text-on-surface tabular-nums">
                    {toPersianDigits(metrics.invoiceCount)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="font-body text-body-sm text-on-surface">مغایرت‌های بانکی</dt>
                  <dd className="font-title text-title-sm text-on-surface tabular-nums">—</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="font-body text-body-sm text-on-surface">تراز آزمایشی</dt>
                  <dd>
                    <span className={`inline-flex px-gutter-sm py-0.5 rounded-sm ${metrics.isTrialBalanced ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'}`}>
                      <span className="font-label text-label-sm">{metrics.isTrialBalanced ? 'متوازن' : 'نیازمند بررسی'}</span>
                    </span>
                  </dd>
                </div>
              </dl>

              {/* 7-Day Interactive Liquidity Mini-Graph */}
              <div className="border-t border-outline-variant pt-gutter-sm flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-on-surface">
                    نوسان نقدینگی ۷ روزه
                  </span>
                  <span className="font-label text-label-sm text-positive-text tabular-nums">
                    {recentJournalActivity.length ? recentJournalActivity[activeRecentIndex].readout : 'سند قطعی برای نمایش وجود ندارد'}
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1 items-end h-9">
                  {recentJournalActivity.map((day, idx) => {
                    const active = activeRecentIndex === idx;
                    return (
                      <button
                        key={day.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedDayIdx(idx)}
                        onMouseEnter={() => setSelectedDayIdx(idx)}
                        title={day.readout}
                        className="flex flex-col items-center justify-end h-full gap-0.5 cursor-pointer group"
                      >
                        <span
                          className={`bar-col w-full rounded-sm transition-colors ${active ? 'bg-primary live-bar-glow' : 'bg-tertiary/70 group-hover:bg-tertiary'}`}
                          style={{ height: `${day.height}%` }}
                        />
                        <span className="font-label text-label-sm text-on-surface">{day.short}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-outline-variant pt-gutter-sm flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface">جمع بدهکار کل (ریال)</span>
                  <span className="font-title text-title-sm text-on-surface tabular-nums">
                    {formatRial(totalDebitSum)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface">جمع بستانکار کل (ریال)</span>
                  <span className="font-title text-title-sm text-on-surface tabular-nums">
                    {formatRial(totalCreditSum)}
                  </span>
                </div>
              </div>
            </article>

            {/* Card 4: Chart of Accounts Matrix */}
            <article className="bento-reveal live-card-glow bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento">
              <header className="flex items-center justify-between gap-gutter-xs">
                <h2 className="font-title text-title-md text-on-surface">ماتریس کدینگ حساب‌ها</h2>
                <div className="flex items-center gap-gutter-sm">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-0.5 bg-warning inline-block" aria-hidden="true" />
                    <span className="font-label text-label-sm text-on-surface-variant">فعال</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      className="w-2 h-0.5 bg-surface-container-highest inline-block"
                      aria-hidden="true"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">بسته</span>
                  </span>
                </div>
              </header>

              <div className="grid grid-cols-4 gap-gutter-xs flex-1 items-center">
                {accountMatrixColumns.map((col) => (
                  <div key={col.code} className="flex flex-col gap-1">
                    <span className="font-mono text-mono-sm text-on-surface-variant text-center">
                      {col.code}
                    </span>
                    <div className="grid grid-cols-3 gap-0.5 text-center">
                      {col.cells.map((cell, cIdx) => {
                        const isSelected = selectedMatrixInfo === cell.info;
                        return (
                          <button
                            key={`${col.code}-${cIdx}`}
                            type="button"
                            title={cell.info}
                            aria-label={cell.info}
                            onClick={() =>
                              setSelectedMatrixInfo((prev) => (prev === cell.info ? '' : cell.info))
                            }
                            className={`matrix-cell py-0.5 rounded-sm text-label-sm tabular-nums ${
                              isSelected ? 'is-selected' : ''
                            } ${
                              cell.tone === 'closed'
                                ? 'bg-surface-container text-on-surface-variant'
                                : cell.tone === 'low'
                                ? 'bg-warning-container text-on-warning-container'
                                : 'bg-warning text-on-warning'
                            }`}
                          >
                            {cell.val}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex lg:hidden items-center justify-between gap-gutter-xs rounded-md bg-surface-container-low/45 border border-outline-variant px-gutter-sm py-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-warning" aria-hidden="true" />
                  <span className="font-label text-label-sm text-on-surface">
                    {selectedMatrixInfo || (accountMatrixColumns.length ? 'برای مشاهده جزئیات، یکی از کدهای فعال را انتخاب کنید.' : 'هنوز سند قطعی برای ساخت ماتریس ثبت نشده است.')}
                  </span>
                </span>
                <span className="font-label text-label-sm text-on-surface-variant">لمس برای جزئیات</span>
              </div>
            </article>

            {/* Card 5: Journal & Ledger Debit/Credit Chart */}
            <article className="bento-reveal live-card-glow bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento">
              <header className="flex items-center justify-between gap-gutter-xs">
                <h2 className="font-title text-title-md text-on-surface">گردش اسناد و دفاتر</h2>
                <div className="flex items-center gap-gutter-sm">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-tertiary inline-block" aria-hidden="true" />
                    <span className="font-label text-label-sm text-on-surface">بدهکار</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-warning inline-block" aria-hidden="true" />
                    <span className="font-label text-label-sm text-on-surface">بستانکار</span>
                  </span>
                </div>
              </header>

              <div className="grid grid-cols-6 gap-gutter-xs items-end h-28 lg:h-32 pt-gutter-sm flex-1">
                {monthlyJournalActivity.map((m, idx) => {
                  const active = activeMonthlyIndex === idx;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.readout}
                      aria-label={m.readout}
                      aria-pressed={active}
                      onClick={() => setSelectedMonthIdx(idx)}
                      onMouseEnter={() => setSelectedMonthIdx(idx)}
                      className={`flex flex-col items-center gap-1 h-full justify-end cursor-pointer rounded-sm transition-colors ${
                        active ? 'bg-surface-container-low/45' : 'hover:bg-surface-container-low/30'
                      }`}
                    >
                      <div className="flex items-end gap-0.5 flex-1 min-h-0">
                        <span className="bar-col w-2 rounded-t-sm bg-tertiary" style={{ height: `${m.debitHeight}%` }} />
                        <span className="bar-col w-2 rounded-t-sm bg-warning" style={{ height: `${m.creditHeight}%` }} />
                      </div>
                      <span className="hidden lg:inline font-label text-label-sm text-on-surface">{m.label}</span>
                      <span className="lg:hidden font-label text-label-sm text-on-surface">{m.short}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex lg:hidden items-center justify-between gap-gutter-xs rounded-md bg-surface-container-low/45 border border-outline-variant px-gutter-sm py-1">
                <span className="font-label text-label-sm text-on-surface">
                  {monthlyJournalActivity.length ? monthlyJournalActivity[activeMonthlyIndex].readout : 'سند قطعی برای نمایش گردش ماهانه ثبت نشده است.'}
                </span>
                <span className="font-label text-label-sm text-positive-text">بر اساس دفتر کل</span>
              </div>
            </article>
          </div>
        </section>
      </div>

      <FinancialHeatmapCalendar invoices={invoices} fiscalYear={fiscalYear} currencyUnit={currencyUnit} />

      {/* Mobile One-Handed Quick Action FAB */}
      <button
        type="button"
        onClick={onOpenNewJournal}
        aria-label="ثبت سریع سند روزنامه"
        className="lg:hidden fixed bottom-5 start-4 z-30 inline-flex items-center gap-1.5 px-gutter-md py-2.5 rounded-full bg-primary text-on-primary shadow-xl ring-4 ring-surface/75 cursor-pointer active:scale-95 transition-transform no-print"
      >
        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
          add
        </span>
        <span className="font-label text-label-sm">ثبت سند</span>
      </button>
    </>
  );
};
