import React, { useEffect, useMemo, useRef, useState } from 'react';
import { computeOverviewMetrics, computeSmartRiskAlerts } from '../data/accountingCore';
import {
  formatCompactRial,
  formatMoney,
  ROLE_OVERVIEW_FOCUS,
  toPersianDigits,
} from '../data/accountingData';
import { findDefaultActiveShamsiMonth, shiftShamsiYearMonth } from '../data/parityEngines';
import { loadStored, saveStored } from '../data/storage';
import {
  BankTransaction,
  ChequeItem,
  CurrencyUnit,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
  UserRole,
} from '../types';
import { ViewportPopover } from './ViewportPopover';
import type { PurchaseOrderRecord } from '../data/purchaseOrders';

interface OverviewWorkspaceProps {
  role: UserRole;
  currencyUnit: CurrencyUnit;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  bankTxs: BankTransaction[];
  inventory: InventoryItem[];
  assets: FixedAsset[];
  purchaseOrders: PurchaseOrderRecord[];
  parties?: PartyRecord[];
  onNavigateTab: (tab: NavTab) => void;
  onSelectAccount: (code: string, title: string) => void;
  onOpenNewJournal: () => void;
  onOpenReconcile: () => void;
}

function useAnimatedNumber(target: number, durationMs = 380): number {
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = target;
    if (startVal === target) {
      setDisplay(target);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setDisplay(target);
      return;
    }
    let rafId = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

export const OverviewWorkspace: React.FC<OverviewWorkspaceProps> = ({
  role,
  currencyUnit,
  journals,
  invoices,
  cheques,
  bankTxs,
  inventory,
  assets,
  purchaseOrders,
  parties = [],
  onNavigateTab,
  onSelectAccount,
  onOpenNewJournal,
  onOpenReconcile,
}) => {
  const [cashflowId, setCashflowId] = useState<'inflow' | 'outflow' | 'net'>('net');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'active' | 'full'>('all');
  const [selectedDayIdx, setSelectedDayIdx] = useState(4);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [heatmapYearMonth, setHeatmapYearMonth] = useState<string>(() =>
    findDefaultActiveShamsiMonth(cheques, invoices)
  );
  const [heatmapDirection, setHeatmapDirection] = useState<'all' | 'receivable' | 'payable'>('all');
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<number | null>(null);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const layoutMenuRef = useRef<HTMLDivElement>(null);
  const hotspotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [executiveMode, setExecutiveMode] = useState<boolean>(() =>
    loadStored<boolean>('bh_overview_exec_mode', false)
  );
  const toggleExecutiveMode = () => {
    setExecutiveMode((prev) => {
      const next = !prev;
      saveStored('bh_overview_exec_mode', next);
      return next;
    });
  };
  const DEFAULT_CARD_VISIBILITY = {
    riskAlerts: true,
    kpis: true,
    ledgers: true,
    hubMap: true,
    liquidity: true,
    calendar: true,
  };
  const [cardVisibility, setCardVisibility] = useState<typeof DEFAULT_CARD_VISIBILITY>(() => ({
    ...DEFAULT_CARD_VISIBILITY,
    ...loadStored<Partial<typeof DEFAULT_CARD_VISIBILITY>>('bh_overview_cards', {}),
  }));
  const toggleCard = (key: keyof typeof DEFAULT_CARD_VISIBILITY) => {
    setCardVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveStored('bh_overview_cards', next);
      return next;
    });
  };

  const metrics = useMemo(
    () =>
      computeOverviewMetrics({
        journals,
        invoices,
        cheques,
        bankTxs,
        inventory,
        assets,
        currencyUnit,
        targetHeatmapYearMonth: heatmapYearMonth,
      }),
    [journals, invoices, cheques, bankTxs, inventory, assets, currencyUnit, heatmapYearMonth]
  );

  const operationalMetrics = useMemo(() => {
    const openOrders = purchaseOrders.filter((order) => order.status !== 'دریافت کامل' && order.status !== 'لغوشده');
    let unreceivedQuantity = 0;
    let unreceivedEstimatedValue = 0;
    for (const order of openOrders) {
      for (const line of order.lines) {
        const remaining = Math.max(0, line.quantity - line.receivedQuantity);
        unreceivedQuantity += remaining;
        unreceivedEstimatedValue += remaining * Math.max(0, line.estimatedUnitCost);
      }
    }
    const reorderItems = inventory.filter((item) => item.reorderPoint > 0 && item.qtyOnHand <= item.reorderPoint);
    return {
      openOrderCount: openOrders.length,
      unreceivedQuantity,
      unreceivedEstimatedValue,
      reorderSkuCount: reorderItems.length,
    };
  }, [purchaseOrders, inventory]);

  const animatedJournalsCount = useAnimatedNumber(metrics.totalJournalsCount);
  const animatedReconcilePct = useAnimatedNumber(metrics.bankReconcilePct);

  const kpiDeltas = useMemo(() => {
    // Active sales month-over-month delta
    const byMonth = new Map<string, number>();
    for (const inv of invoices) {
      if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
      const ym = inv.date.slice(0, 7);
      if (ym.length === 7) byMonth.set(ym, (byMonth.get(ym) ?? 0) + inv.amount);
    }
    const months = Array.from(byMonth.keys()).sort();
    let salesDeltaPct: number | null = null;
    if (months.length >= 2) {
      const curr = byMonth.get(months[months.length - 1]) ?? 0;
      const prev = byMonth.get(months[months.length - 2]) ?? 0;
      if (prev > 0) salesDeltaPct = Math.round(((curr - prev) / prev) * 100);
    }
    const postedPct =
      metrics.totalJournalsCount > 0
        ? Math.round(
            ((metrics.totalJournalsCount - metrics.draftJournalsCount) /
              metrics.totalJournalsCount) *
              100
          )
        : 100;
    const unreconciledCount = bankTxs.filter((b) => !b.reconciled).length;
    return { salesDeltaPct, postedPct, unreconciledCount };
  }, [invoices, bankTxs, metrics.totalJournalsCount, metrics.draftJournalsCount]);

  const riskAlerts = useMemo(
    () =>
      computeSmartRiskAlerts({
        cheques,
        inventory,
        invoices,
        parties,
        bankTxs,
      }),
    [cheques, inventory, invoices, parties, bankTxs]
  );

  const baseRoleFocus = ROLE_OVERVIEW_FOCUS[role];
  const liveRoleMetricValue =
    role === 'cfo'
      ? formatCompactRial(metrics.openReceivablesIrr, currencyUnit)
      : role === 'warehouse'
      ? `${toPersianDigits(metrics.hotspots.fifoQty.toLocaleString('en-US'))} واحد`
      : role === 'auditor'
      ? metrics.isTrialBalanced
        ? 'متوازن (۰ مغایرت)'
        : 'نیازمند بررسی'
      : `${toPersianDigits(metrics.draftJournalsCount)} سند پیش‌نویس`;

  const activeCashflow =
    metrics.cashflowModes.find((c) => c.id === cashflowId) ?? metrics.cashflowModes[2];
  const filteredLedgers = metrics.ledgerCards.filter(
    (card) => ledgerFilter === 'all' || card.status === ledgerFilter
  );
  const activeLiquidityDay = metrics.liquidity7Days[selectedDayIdx] ?? metrics.liquidity7Days[0];
  const maxTurnoverM = Math.max(
    1,
    ...metrics.sixMonthTurnover.flatMap((pt) => [pt.debitM, pt.creditM])
  );

  const hotspots: {
    id: string;
    label: string;
    badge: string;
    detail: string;
    positionClass: string;
    targetTab: NavTab;
    icon: string;
  }[] = [
    {
      id: 'fifo',
      label: 'انبار مرکزی FIFO',
      badge:
        metrics.hotspots.lowStockCount > 0
          ? `${toPersianDigits(metrics.hotspots.lowStockCount)} قلم کمبود`
          : `${toPersianDigits(metrics.hotspots.fifoQty.toLocaleString('en-US'))} واحد`,
      detail: `ارزش موجودی لایه‌ای FIFO: ${formatMoney(metrics.hotspots.fifoValueIrr, currencyUnit)} · ${toPersianDigits(inventory.length)} قلم کالا`,
      positionClass: 'top-[14%] start-[6%]',
      targetTab: 'inventory',
      icon: 'inventory_2',
    },
    {
      id: 'customs',
      label: 'ارزی و ترخیص گمرک',
      badge: `${toPersianDigits(metrics.hotspots.fxCustomsCount)} پرونده فعال`,
      detail: `${toPersianDigits(metrics.hotspots.customsQty.toLocaleString('en-US'))} واحد موجودی در انبار گمرکی و اسناد ارزی آماده تسعیر`,
      positionClass: 'top-[22%] lg:top-[32%] end-[3%]',
      targetTab: 'invoices',
      icon: 'directions_boat',
    },
    {
      id: 'fleet',
      label: 'خزانه، چک و دارایی ثابت',
      badge: `${toPersianDigits(metrics.hotspots.nearDueChequesCount)} چک سررسید`,
      detail: `${toPersianDigits(metrics.hotspots.activeAssetsCount)} دارایی ثابت فعال آماده استهلاک و ${toPersianDigits(cheques.length)} فقره چک ثبت‌شده`,
      positionClass: 'bottom-[14%] end-[22%]',
      targetTab: 'assets',
      icon: 'local_shipping',
    },
  ];

  const defaultSelectedDayObj =
    metrics.dueDateHeatmap.days.find((d) => d.day === selectedHeatmapDay) ??
    metrics.dueDateHeatmap.days.find((d) => d.items.length > 0) ??
    null;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* RIGHT COLUMN: Priority Focus + KPIs + Ledgers */}
        <section className={`${executiveMode ? 'lg:col-span-5' : 'lg:col-span-4'} min-w-0 order-2 lg:order-1 flex flex-col gap-3`}>
        {/* Role-Adaptive Priority Focus Card */}
        <article className="relative bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-light-primary dark:text-dark-primary">
              {baseRoleFocus.badge}
              <span className="mx-1.5 text-light-outline dark:text-dark-outline">·</span>
              <span className="text-on-success-container dark:text-emerald-300 tabular-nums sensitive-money">
                {baseRoleFocus.metricLabel}: {liveRoleMetricValue}
              </span>
            </span>

            {/* Integrated Compact View Mode & Layout Customizer */}
            <div ref={layoutMenuRef} className="flex items-center gap-1 relative shrink-0">
              <button
                type="button"
                onClick={toggleExecutiveMode}
                title={executiveMode ? 'بازگشت به نمای کامل داشبورد' : 'نمایش خلاصه مدیریتی (بدون شلوغی)'}
                className={`inline-flex items-center gap-1 px-2.5 md:px-2 min-h-[36px] md:min-h-0 md:py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer border transition-colors whitespace-nowrap ${
                  executiveMode
                    ? 'bg-light-primary/12 border-light-primary/40 text-light-primary dark:text-dark-primary'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[14px] md:text-[13px]" aria-hidden="true">
                  {executiveMode ? 'visibility' : 'filter_center_focus'}
                </span>
                <span>{executiveMode ? 'نمای خلاصه' : 'خلاصه'}</span>
              </button>
              <button
                type="button"
                onClick={() => setLayoutMenuOpen((v) => !v)}
                aria-expanded={layoutMenuOpen}
                aria-label="تنظیم چیدمان داشبورد"
                title="نمایش یا پنهان‌کردن کارت‌های داشبورد"
                className="inline-flex items-center justify-center w-9 h-9 md:w-7 md:h-7 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:border-light-primary cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px] md:text-[15px]" aria-hidden="true">dashboard_customize</span>
              </button>
              {layoutMenuOpen && (
                <ViewportPopover
                  preferredAlign="end"
                  closeOutsideRef={layoutMenuRef}
                  onClose={() => setLayoutMenuOpen(false)}
                  ariaLabel="تنظیم نمایش کارت‌های نمای کلی"
                  className="top-full end-0 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-3 z-50 space-y-1.5 text-[11.5px]"
                >
                  <div className="font-bold pb-1.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
                    <span>نمایش کارت‌های نمای کلی</span>
                    <button
                      type="button"
                      onClick={() => setLayoutMenuOpen(false)}
                      className="text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                      aria-label="بستن"
                    >
                      <span className="material-symbols-outlined text-[15px]">close</span>
                    </button>
                  </div>
                  {(
                    [
                      ['riskAlerts', 'هشدارهای هوشمند ریسک'],
                      ['kpis', 'شاخص‌های کلیدی حسابداری'],
                      ['ledgers', 'گزارش دفاتر کل و معین'],
                      ['hubMap', 'نمای سه‌بعدی عملیات'],
                      ['liquidity', 'نمای کلی مالی، ماتریس و گردش'],
                      ['calendar', 'تقویم گرمایی سررسیدها'],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2 py-1 px-1.5 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cardVisibility[k]}
                        onChange={() => toggleCard(k)}
                        className="w-3.5 h-3.5 rounded"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </ViewportPopover>
              )}
            </div>
          </div>
          <h2 className="font-title text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface leading-snug">
            {baseRoleFocus.title}
          </h2>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            {baseRoleFocus.summary}
          </p>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onNavigateTab(baseRoleFocus.targetTab)}
              className="px-3.5 py-2 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
            >
              {baseRoleFocus.ctaLabel}
            </button>
            <button
              type="button"
              onClick={onOpenNewJournal}
              className="px-3.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container cursor-pointer whitespace-nowrap"
            >
              + سند سریع
            </button>
          </div>
        </article>

        {/* Live procurement and replenishment pulse */}
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3 glass-bento flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-title text-[12.5px] font-bold">نبض عملیات خرید و تأمین</span>
            <button type="button" onClick={() => onNavigateTab('inventory')} className="text-[10.5px] font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer">مدیریت خرید و انبار</button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-2.5">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">سفارش‌های باز خرید</div>
              <div className="text-[19px] font-bold tabular-nums">{toPersianDigits(operationalMetrics.openOrderCount)}</div>
            </div>
            <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-2.5">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">اقلام در انتظار دریافت</div>
              <div className="text-[19px] font-bold tabular-nums">{toPersianDigits(operationalMetrics.unreceivedQuantity.toLocaleString('en-US'))}</div>
            </div>
            <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-2.5">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">ارزش برآوردی دریافت‌نشده</div>
              <div className="text-[13px] font-bold tabular-nums sensitive-money">{formatCompactRial(operationalMetrics.unreceivedEstimatedValue, currencyUnit)}</div>
            </div>
            <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-2.5">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">کالاهای زیر نقطه سفارش</div>
              <div className="text-[19px] font-bold tabular-nums">{toPersianDigits(operationalMetrics.reorderSkuCount)}</div>
            </div>
          </div>
        </article>

        {/* Smart Risk & Alert Center */}
        {cardVisibility.riskAlerts && riskAlerts.length > 0 && (
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3 glass-bento flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-title text-[12.5px] font-bold flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-amber-600 dark:text-amber-400">
                  notifications_active
                </span>
                هشدارهای هوشمند ریسک مالی
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('audit')}
                className="text-[10.5px] font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                مرکز کنترل داخلی
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              {(showAllAlerts ? riskAlerts.slice(0, 6) : riskAlerts.slice(0, 2)).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => onNavigateTab(al.targetTab)}
                  className={`w-full text-right px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    al.tone === 'danger'
                      ? 'bg-rose-500/10 border-rose-500/25 hover:bg-rose-500/15'
                      : al.tone === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/15'
                      : 'bg-sky-500/10 border-sky-500/25 hover:bg-sky-500/15'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`material-symbols-outlined text-[16px] shrink-0 ${
                        al.tone === 'danger'
                          ? 'text-rose-600 dark:text-rose-300'
                          : al.tone === 'warning'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {al.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-bold truncate">{al.title}</div>
                      <div className="text-[10.5px] text-light-on-surface-variant truncate">{al.detail}</div>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-[15px] text-light-on-surface-variant shrink-0">
                    chevron_left
                  </span>
                </button>
              ))}
              {riskAlerts.length > 2 && (
                <button
                  type="button"
                  onClick={() => setShowAllAlerts((v) => !v)}
                  className="self-start text-[11px] font-semibold text-light-on-surface-variant hover:text-light-primary px-1 py-0.5 cursor-pointer"
                >
                  {showAllAlerts
                    ? 'نمایش کمتر'
                    : `مشاهده ${toPersianDigits(Math.min(riskAlerts.length, 6) - 2)} هشدار دیگر`}
                </button>
              )}
            </div>
          </article>
        )}

        {/* Card 1: Core Accounting & Journal Entries KPIs */}
        {cardVisibility.kpis && (
        <article className={`bg-light-surface-container-lowest/65 dark:bg-dark-surface-container-lowest/70 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5 ${executiveMode ? 'flex-1 justify-between' : ''}`}>
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
              شاخص‌های حسابداری و اسناد روزنامه
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onNavigateTab('ledger')}
                aria-label="فیلتر اسناد"
                className="w-9 h-9 md:w-7 md:h-7 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center hover:text-light-primary cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px] md:text-[15px]" aria-hidden="true">
                  tune
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                aria-label="بازه تقویم شمسی"
                className="w-9 h-9 md:w-7 md:h-7 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center hover:text-light-primary cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px] md:text-[15px]" aria-hidden="true">
                  calendar_today
                </span>
              </button>
            </div>
          </header>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                اسناد روزنامه ثبت‌شده
              </span>
              <div className="flex items-baseline flex-wrap gap-1.5">
                <span className="font-headline text-[24px] font-bold text-light-primary dark:text-dark-primary tabular-nums">
                  {toPersianDigits(animatedJournalsCount)}
                </span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {toPersianDigits(kpiDeltas.postedPct)}٪ قطعی
                </span>
                <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  ({toPersianDigits(metrics.draftJournalsCount)} پیش‌نویس)
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                نرخ تطبیق بانکی
              </span>
              <div className="flex items-baseline flex-wrap gap-1.5">
                <span className="font-headline text-[24px] font-bold text-on-success-container dark:text-emerald-300 tabular-nums">
                  {toPersianDigits(animatedReconcilePct)}٪
                </span>
                {kpiDeltas.unreconciledCount > 0 ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 tabular-nums">
                    {toPersianDigits(kpiDeltas.unreconciledCount)} باز
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                    کامل
                  </span>
                )}
                {kpiDeltas.salesDeltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums ${
                      kpiDeltas.salesDeltaPct >= 0
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                    }`}
                    title="تغییر فروش نسبت به ماه فعال قبلی"
                  >
                    {kpiDeltas.salesDeltaPct >= 0 ? '↑' : '↓'}
                    {toPersianDigits(Math.abs(kpiDeltas.salesDeltaPct))}٪ فروش
                  </span>
                )}
                <button
                  type="button"
                  onClick={onOpenReconcile}
                  className="text-[11px] text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
                >
                  تطبیق فوری
                </button>
              </div>
            </div>
          </div>

          {/* 3 Interactive Cashflow Mini-Sparklines */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
            {metrics.cashflowModes.map((mode) => {
              const selected = cashflowId === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCashflowId(mode.id)}
                  onMouseEnter={() => setCashflowId(mode.id)}
                  className={`text-right rounded-lg p-1.5 transition-all cursor-pointer flex flex-col gap-1 border ${
                    selected
                      ? 'bg-light-surface-container-lowest/85 dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant shadow-sm'
                      : 'bg-light-surface-container-low/45 dark:bg-dark-surface-container-low/45 border-transparent hover:bg-light-surface-container-lowest/70'
                  }`}
                >
                  <span className="text-[11px] font-medium text-light-on-surface dark:text-dark-on-surface">
                    {mode.label}
                  </span>
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className={`text-[11.5px] font-bold tabular-nums sensitive-money ${mode.tone}`} dir="ltr">
                      {formatCompactRial(mode.valueIrr, currencyUnit)}
                    </span>
                    <svg className={`w-10 h-5 shrink-0 ${mode.tone}`} viewBox="0 0 44 24" fill="none" aria-hidden="true">
                      <path d={mode.area} fill="currentColor" fillOpacity="0.16" />
                      <path d={mode.path} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      <circle cx={mode.cx} cy={mode.cy} r="2.2" fill="currentColor" />
                    </svg>
                  </div>
                </button>
              );
            })}
          </div>

          <div
            key={cashflowId}
            className="animate-kpi-swap flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-light-surface-container-low/65 dark:bg-dark-surface-container-low/70 border border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1.5"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] text-light-on-surface dark:text-dark-on-surface font-medium">
              <span className="w-2 h-2 rounded-full bg-success live-dot-success" aria-hidden="true" />
              <span className="sensitive-money">
                {activeCashflow.label}: {formatCompactRial(activeCashflow.valueIrr, currencyUnit)}
              </span>
            </span>
            <span className="text-[11px] font-medium text-on-success-container dark:text-emerald-300">
              {activeCashflow.delta}
            </span>
          </div>
        </article>
        )}

        {/* Card 2: Ledgers & General Accounts Status */}
        {!executiveMode && cardVisibility.ledgers && (
        <article className="flex-1 bg-light-surface-container-lowest/65 dark:bg-dark-surface-container-lowest/70 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
              گزارش دفاتر کل و معین
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('ledger')}
              className="text-[11px] font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              مشاهده همه دفاتر
            </button>
          </header>

          {/* Filter Pills */}
          <div role="tablist" aria-label="فیلتر وضعیت دفاتر" className="flex items-center gap-1.5">
            <button
              role="tab"
              type="button"
              aria-selected={ledgerFilter === 'all'}
              onClick={() => setLedgerFilter('all')}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                ledgerFilter === 'all'
                  ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface shadow-sm'
                  : 'bg-light-surface-container-low/70 dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              همه
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={ledgerFilter === 'active'}
              onClick={() => setLedgerFilter('active')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                ledgerFilter === 'active'
                  ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface shadow-sm'
                  : 'bg-light-surface-container-low/70 dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
              متوازن
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={ledgerFilter === 'full'}
              onClick={() => setLedgerFilter('full')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                ledgerFilter === 'full'
                  ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface shadow-sm'
                  : 'bg-light-surface-container-low/70 dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-light-primary" aria-hidden="true" />
              نیازمند بررسی
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {filteredLedgers.map((item) => (
              <div
                key={item.id}
                className="bg-light-surface-container-low/55 dark:bg-dark-surface-container-low/65 border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-2.5 glass-bento-inner flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectAccount(item.codeRange, item.title)}
                    className="flex items-center gap-2 text-right cursor-pointer group"
                  >
                    <span className="w-8 h-8 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant group-hover:text-light-primary">
                      <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                        {item.icon}
                      </span>
                    </span>
                    <div className="flex flex-col">
                      <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface group-hover:text-light-primary">
                        {item.title}
                      </span>
                      <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant" dir="ltr">
                        {item.codeRange}
                      </span>
                    </div>
                  </button>
                  <span className="text-[11px] font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {toPersianDigits(item.percent)}٪
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                  <div
                    className="h-full rounded-full bg-light-primary/85 dark:bg-dark-primary-container transition-all duration-300"
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
                {item.subRows && (
                  <div className="bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/80 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto">
                    <table className="w-full text-right text-[11px]">
                      <tbody>
                        {item.subRows.map((sub) => (
                          <tr
                            key={sub.code}
                            className="border-b last:border-b-0 border-light-outline-variant dark:border-dark-outline-variant"
                          >
                            <td className="px-2 py-1 font-medium text-light-on-surface dark:text-dark-on-surface">
                              <button
                                type="button"
                                onClick={() => onSelectAccount(sub.code, sub.title)}
                                className="hover:text-light-primary cursor-pointer"
                              >
                                {sub.title}
                              </button>
                            </td>
                            <td className="px-2 py-1 font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {sub.code}
                            </td>
                            <td className="px-2 py-1 font-mono text-end tabular-nums sensitive-money" dir="ltr">
                              {sub.balance}
                            </td>
                            <td className="px-2 py-1 text-end">
                              <span
                                className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  sub.statusTone === 'success'
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-light-error-container text-light-on-error-container'
                                }`}
                              >
                                {sub.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        </article>
        )}
      </section>

      {/* CENTER & LEFT AREA: Spatial 3D Isometric Stage + Bottom 3-Card Row + Jalali Due-Date Heatmap */}
      <section className={`${executiveMode ? 'lg:col-span-7' : 'lg:col-span-8'} min-w-0 order-1 lg:order-2 flex flex-col justify-between gap-3`}>
        {/* Open Isometric Stage: own card Day/Night background on mobile/tablet, transparent open stage over app BackgroundScene on desktop */}
        {!executiveMode && cardVisibility.hubMap && (
        <div className="flex-1 min-h-[240px] sm:min-h-[300px] lg:min-h-[280px] relative flex items-center justify-center p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant glass-bento shadow-sm lg:border-0 lg:outline-none lg:shadow-none lg:bg-transparent lg:dark:bg-transparent lg:backdrop-blur-none lg:rounded-none">
          {/* Card's Own Day / Night / Aura Background (Mobile Only) */}
          <div
            className="lg:hidden absolute inset-0 z-0 rounded-2xl overflow-hidden pointer-events-none select-none"
            aria-hidden="true"
          >
            <img
              src="/assets/aistudio/1797466795619_6cc6a7fd.jpg"
              alt="نمای سه‌بعدی ایزومتریک زنجیره تامین و انبار در روز"
              className="w-full h-full object-cover object-center warehouse-day-img"
            />
            <img
              src="/assets/aistudio/1797466797718_e0211563.jpg"
              alt="نمای سه‌بعدی ایزومتریک زنجیره تامین و انبار در شب"
              className="w-full h-full object-cover object-center warehouse-night-img"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-light-surface/20 via-transparent to-light-surface/30 dark:from-dark-surface/35 dark:via-transparent dark:to-dark-surface/45 warehouse-bg-scrim" />
          </div>

          {/* Top-Right Callout */}
          <button
            type="button"
            onClick={() => onNavigateTab('ledger')}
            className="hidden md:flex items-center gap-2.5 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant rounded-xl px-3 py-2 glass-bento-callout absolute top-2.5 end-2.5 z-10 cursor-pointer hover:border-light-primary"
          >
            <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
              receipt_long
            </span>
            <div className="flex flex-col text-right">
              <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                اسناد حسابداری در جریان
              </span>
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {toPersianDigits(metrics.draftJournalsCount)} سند پیش‌نویس · {toPersianDigits(metrics.postedJournalsCount)} قطعی
              </span>
            </div>
          </button>

          {/* Bottom-Left Callout */}
          <button
            type="button"
            onClick={onOpenReconcile}
            className="hidden md:flex items-center gap-2.5 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant rounded-xl px-3 py-2 glass-bento-callout absolute bottom-3 start-3 z-10 cursor-pointer hover:border-success"
          >
            <span className="material-symbols-outlined text-[18px] text-on-success-container dark:text-emerald-300" aria-hidden="true">
              account_balance_wallet
            </span>
            <div className="flex flex-col text-right">
              <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                تطبیق حساب‌های بانکی
              </span>
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {toPersianDigits(metrics.bankReconcilePct)}٪ تطبیق · {toPersianDigits(metrics.activeBankAccountsCount)} حساب فعال
              </span>
            </div>
          </button>

          {/* 3 Interactive Spatial Hotspots */}
          {hotspots.map((spot) => {
            const isOpen = activeHotspotId === spot.id;
            return (
              <div
                key={spot.id}
                ref={(node) => {
                  hotspotRefs.current[spot.id] = node;
                }}
                className={`hidden sm:block absolute ${isOpen ? 'z-40' : 'z-20'} ${spot.positionClass}`}
              >
                <button
                  type="button"
                  onClick={() => setActiveHotspotId(isOpen ? null : spot.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-lowest/90 border border-light-outline-variant dark:border-dark-outline-variant shadow-md glass-bento-callout text-[11px] font-semibold text-light-on-surface dark:text-dark-on-surface hover:border-light-primary cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-light-primary live-dot-primary" />
                  <span className="material-symbols-outlined text-[15px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                    {spot.icon}
                  </span>
                  <span>{spot.label}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {spot.badge}
                  </span>
                </button>
                {isOpen && (
                  <ViewportPopover
                    preferredAlign={spot.id === 'fifo' ? 'start' : 'end'}
                    gap={8}
                    closeOutsideRef={{ current: hotspotRefs.current[spot.id] }}
                    onClose={() => setActiveHotspotId(null)}
                    ariaLabel={spot.label}
                    className="top-full w-64 max-w-[calc(100vw-1.5rem)] rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-3 text-right z-50"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                        {spot.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveHotspotId(null)}
                        className="text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                        aria-label="بستن جزئیات"
                      >
                        <span className="material-symbols-outlined text-[15px]">close</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mb-2">
                      {spot.detail}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigateTab(spot.targetTab)}
                      className="w-full py-1.5 rounded-lg bg-light-primary/90 dark:bg-dark-primary-container text-white text-[11px] font-semibold cursor-pointer"
                    >
                      ورود به بخش {spot.label}
                    </button>
                  </ViewportPopover>
                )}
              </div>
            );
          })}
        </div>
        )}

        {/* Bottom 3-Card Core Accounting Row */}
        {cardVisibility.liquidity && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {/* Card 3: Financial Summary & Trial Balance */}
          <article className="bg-light-surface-container-lowest/65 dark:bg-dark-surface-container-lowest/70 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
            <header className="flex items-center justify-between">
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                نمای کلی مالی و تراز
              </h2>
              <span className="material-symbols-outlined text-[17px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">
                balance
              </span>
            </header>

            <dl className="flex flex-col gap-1.5 text-[12px]">
              <div className="flex items-center justify-between">
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">اسناد روزنامه معوق</dt>
                <dd className="font-bold tabular-nums">{toPersianDigits(metrics.draftJournalsCount)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">فاکتورهای ثبت‌شده</dt>
                <dd className="font-bold tabular-nums">{toPersianDigits(metrics.invoicesCount)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">تراز آزمایشی</dt>
                <dd>
                  <span
                    className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold ${
                      metrics.isTrialBalanced
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-light-error-container text-light-on-error-container'
                    }`}
                  >
                    {metrics.isTrialBalanced ? 'متوازن' : 'دارای مغایرت'}
                  </span>
                </dd>
              </div>
            </dl>

            {/* 7-Day Interactive Liquidity Bars */}
            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-light-on-surface dark:text-dark-on-surface font-medium">
                  نوسان نقدینگی ۷ روزه
                </span>
                <span className="font-bold text-on-success-container dark:text-emerald-300 tabular-nums sensitive-money">
                  {activeLiquidityDay.day}: {formatCompactRial(activeLiquidityDay.amountIrr, currencyUnit)}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1 items-end h-9">
                {metrics.liquidity7Days.map((d, idx) => {
                  const active = idx === selectedDayIdx;
                  return (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => setSelectedDayIdx(idx)}
                      onMouseEnter={() => setSelectedDayIdx(idx)}
                      className="flex flex-col items-center justify-end h-full gap-0.5 cursor-pointer"
                    >
                      <span
                        className={`w-full rounded-sm transition-colors ${d.heightClass} ${
                          active ? 'bg-light-primary dark:bg-dark-primary' : d.tone
                        }`}
                      />
                      <span className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {d.short}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2 flex flex-col gap-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">جمع بدهکار کل</span>
                <span className="font-bold tabular-nums sensitive-money">
                  {formatMoney(metrics.totalTrialDebitIrr, currencyUnit)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">جمع بستانکار کل</span>
                <span className="font-bold tabular-nums sensitive-money">
                  {formatMoney(metrics.totalTrialCreditIrr, currencyUnit)}
                </span>
              </div>
            </div>
          </article>

          {/* Card 4: Chart of Accounts Matrix */}
          <article className="bg-light-surface-container-lowest/65 dark:bg-dark-surface-container-lowest/70 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
            <header className="flex items-center justify-between gap-2">
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                ماتریس کدینگ حساب‌ها
              </h2>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-0.5 bg-warning inline-block" />
                  پرتراکنش
                </span>
                <span className="inline-flex items-center gap-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="w-2 h-0.5 bg-light-surface-container-highest dark:bg-dark-surface-container-highest inline-block" />
                  کم‌گردش
                </span>
              </div>
            </header>

            <div className="grid grid-cols-4 gap-1.5 flex-1 items-center">
              {metrics.matrixGroups.map((grp) => (
                <button
                  key={grp.code}
                  type="button"
                  onClick={() => onSelectAccount(grp.code, grp.title)}
                  title={`${grp.code} — ${grp.title}`}
                  className="flex flex-col gap-1 text-center cursor-pointer group"
                >
                  <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant group-hover:text-light-primary">
                    {grp.code}
                  </span>
                  <div className="grid grid-cols-3 gap-0.5">
                    {grp.cells.map((val, idx) => (
                      <span
                        key={idx}
                        className={`py-0.5 rounded-sm text-[10px] font-semibold tabular-nums ${
                          val >= 12
                            ? 'bg-warning text-white'
                            : val >= 3
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {toPersianDigits(val)}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </article>

          {/* Card 5: Journal & Ledger Debit/Credit Chart */}
          <article className="md:col-span-2 xl:col-span-1 bg-light-surface-container-lowest/65 dark:bg-dark-surface-container-lowest/70 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
            <header className="flex items-center justify-between gap-2">
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                گردش اسناد و دفاتر (۶ ماهه)
              </h2>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-light-tertiary dark:bg-dark-tertiary inline-block" />
                  بدهکار
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-warning inline-block" />
                  بستانکار
                </span>
              </div>
            </header>

            <div className="grid grid-cols-6 gap-1.5 items-end h-24 pt-1 flex-1">
              {metrics.sixMonthTurnover.map((pt) => {
                const debPct = Math.max(8, Math.round((pt.debitM / maxTurnoverM) * 100));
                const credPct = Math.max(8, Math.round((pt.creditM / maxTurnoverM) * 100));
                return (
                  <div key={pt.month} className="flex flex-col items-center justify-end gap-1 h-full">
                    <div className="flex items-end gap-0.5 flex-1 w-full justify-center min-h-0">
                      <span
                        className="w-2 rounded-t-sm bg-light-tertiary dark:bg-dark-tertiary"
                        style={{ height: `${debPct}%` }}
                        title={`بدهکار: ${toPersianDigits(pt.debitM)}M`}
                      />
                      <span
                        className="w-2 rounded-t-sm bg-warning"
                        style={{ height: `${credPct}%` }}
                        title={`بستانکار: ${toPersianDigits(pt.creditM)}M`}
                      />
                    </div>
                    <span className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                      {pt.month}
                    </span>
                  </div>
                );
              })}
            </div>
          </article>
        </div>
        )}

        {/* Interactive Jalali Receivable / Payable Due-Date Heatmap */}
        {!executiveMode && cardVisibility.calendar && (
        <article className="bg-light-surface-container-lowest/70 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                تقویم گرمایی سررسیدهای جلالی — {metrics.dueDateHeatmap.monthTitle}
              </h2>
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                ورودی دریافتنی ماه: <strong className="text-emerald-700 dark:text-emerald-300 tabular-nums sensitive-money">{formatMoney(metrics.dueDateHeatmap.totalReceivableIrr, currencyUnit)}</strong> · خروجی پرداختنی ماه: <strong className="text-rose-700 dark:text-rose-300 tabular-nums sensitive-money">{formatMoney(metrics.dueDateHeatmap.totalPayableIrr, currencyUnit)}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <div className="inline-flex rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant p-0.5">
                {(['all', 'receivable', 'payable'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setHeatmapDirection(dir)}
                    className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                      heatmapDirection === dir
                        ? 'bg-light-primary text-white'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {dir === 'all' ? 'همه' : dir === 'receivable' ? 'دریافتنی' : 'پرداختنی'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setHeatmapYearMonth((prev) => shiftShamsiYearMonth(prev, -1));
                  setSelectedHeatmapDay(null);
                }}
                className="px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-semibold cursor-pointer hover:border-light-primary"
              >
                ماه قبل
              </button>
              <button
                type="button"
                onClick={() => {
                  setHeatmapYearMonth((prev) => shiftShamsiYearMonth(prev, 1));
                  setSelectedHeatmapDay(null);
                }}
                className="px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-semibold cursor-pointer hover:border-light-primary"
              >
                ماه بعد
              </button>
            </div>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-7 grid grid-cols-7 sm:grid-cols-10 gap-1">
              {metrics.dueDateHeatmap.days.map((d) => {
                const relevantAmt =
                  heatmapDirection === 'receivable'
                    ? d.receivableIrr
                    : heatmapDirection === 'payable'
                    ? d.payableIrr
                    : d.receivableIrr + d.payableIrr;
                const filteredItems = d.items.filter(
                  (it) => heatmapDirection === 'all' || it.direction === heatmapDirection
                );
                const isSelected = defaultSelectedDayObj?.day === d.day;
                const hasReceivable = d.receivableIrr > 0;
                const hasPayable = d.payableIrr > 0;

                return (
                  <button
                    key={d.day}
                    type="button"
                    onClick={() => setSelectedHeatmapDay(d.day)}
                    title={`${d.dateStr}: ${toPersianDigits(filteredItems.length)} سررسید`}
                    className={`p-1.5 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                      isSelected
                        ? 'ring-2 ring-light-primary border-light-primary bg-light-primary/10 dark:bg-dark-primary-container/25'
                        : relevantAmt === 0
                        ? 'border-light-outline-variant/50 dark:border-dark-outline-variant/50 bg-light-surface-container-low/40 dark:bg-dark-surface-container-low/40 text-light-on-surface-variant'
                        : heatmapDirection === 'payable' || (!hasReceivable && hasPayable)
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-200 font-bold'
                        : hasReceivable && hasPayable
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-900 dark:text-amber-200 font-bold'
                        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-bold'
                    }`}
                  >
                    <span className="text-[11px] tabular-nums">{toPersianDigits(d.day)}</span>
                    <span className="text-[9px] leading-none">
                      {filteredItems.length > 0 ? `${toPersianDigits(filteredItems.length)} مورد` : '·'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-5 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/75 border border-light-outline-variant p-2.5 flex flex-col gap-2 text-[11px]">
              <div className="flex items-center justify-between border-b border-light-outline-variant/60 pb-1.5">
                <span className="font-bold">
                  {defaultSelectedDayObj
                    ? `جزئیات سررسید ${defaultSelectedDayObj.dateStr}`
                    : 'سررسیدی در این ماه ثبت نشده است'}
                </span>
                {defaultSelectedDayObj && (
                  <span className="text-[10px] font-mono tabular-nums sensitive-money">
                    خالص: {defaultSelectedDayObj.netIrr >= 0 ? '+' : ''}
                    {formatCompactRial(defaultSelectedDayObj.netIrr, currencyUnit)}
                  </span>
                )}
              </div>

              {!defaultSelectedDayObj ||
              defaultSelectedDayObj.items.filter(
                (it) => heatmapDirection === 'all' || it.direction === heatmapDirection
              ).length === 0 ? (
                <div className="py-4 text-center text-light-on-surface-variant">
                  در این روز چک یا فاکتور سررسیدداری وجود ندارد. روی روزهای رنگی تقویم کلیک کنید.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {defaultSelectedDayObj.items
                    .filter((it) => heatmapDirection === 'all' || it.direction === heatmapDirection)
                    .map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => onNavigateTab(it.targetTab)}
                        className="w-full text-right p-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 hover:border-light-primary cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{it.partyName}</div>
                          <div className="text-[10px] text-light-on-surface-variant truncate">
                            {it.title} · {it.status}
                          </div>
                        </div>
                        <span
                          className={`font-bold tabular-nums sensitive-money shrink-0 ${
                            it.direction === 'receivable'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {it.direction === 'receivable' ? '+' : '-'}
                          {formatCompactRial(it.amountIrr, currencyUnit)}
                        </span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </article>
        )}
      </section>
      </div>
    </div>
  );
};
