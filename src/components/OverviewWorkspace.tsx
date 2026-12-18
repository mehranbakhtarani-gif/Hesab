import React, { useState } from 'react';
import {
  formatCompactRial,
  formatMoney,
  computeJournalOverviewMetrics,
  LEDGER_STATUS_CARDS,
  REPORTS_12MONTH_ANALYTICS,
  ROLE_OVERVIEW_FOCUS,
  toPersianDigits,
} from '../data/accountingData';
import { CurrencyUnit, InvoiceRecord, JournalEntry, NavTab, UserRole } from '../types';

interface OverviewWorkspaceProps {
  role: UserRole;
  canCreateVoucher?: boolean;
  currencyUnit: CurrencyUnit;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  onNavigateTab: (tab: NavTab) => void;
  onSelectAccount: (code: string, title: string) => void;
  onOpenNewJournal: () => void;
  onOpenReconcile: () => void;
}

const LIQUIDITY_7DAYS = [
  { day: 'شنبه', short: 'ش', val: '۹.۲M', h: 'h-4', tone: 'bg-light-tertiary/75 dark:bg-dark-tertiary/75' },
  { day: 'یکشنبه', short: 'ی', val: '۱۲.۴M', h: 'h-5', tone: 'bg-light-tertiary/75 dark:bg-dark-tertiary/75' },
  { day: 'دوشنبه', short: 'د', val: '۷.۸M', h: 'h-3', tone: 'bg-warning/80' },
  { day: 'سه‌شنبه', short: 'س', val: '۱۵.۱M', h: 'h-6', tone: 'bg-light-tertiary/75 dark:bg-dark-tertiary/75' },
  { day: 'چهارشنبه', short: 'چ', val: '۱۸.۵M', h: 'h-7', tone: 'bg-light-primary dark:bg-dark-primary' },
  { day: 'پنج‌شنبه', short: 'پ', val: '۱۴.۰M', h: 'h-5', tone: 'bg-light-tertiary/75 dark:bg-dark-tertiary/75' },
  { day: 'جمعه', short: 'ج', val: '۱۱.۲M', h: 'h-4', tone: 'bg-light-tertiary/75 dark:bg-dark-tertiary/75' },
];

const MATRIX_GROUPS = [
  { code: '10100', title: 'صندوق و تنخواه', cells: [1, 9, 21, 14, 19, 6, 11, 28, 34] },
  { code: '10200', title: 'حساب‌های بانکی', cells: [8, 16, 24, 20, 3, 12, 30, 22, 35] },
  { code: '30100', title: 'حساب‌های پرداختنی', cells: [2, 15, 27, 24, 32, 18, 37, 14, 33] },
  { code: '60100', title: 'درآمد فروش و خدمات', cells: [21, 34, 11, 29, 38, 4, 30, 26, 34] },
];

const SPATIAL_HOTSPOTS: {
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
    badge: '۹۴٪ ظرفیت',
    detail: '۴۲۰ کیلوگرم پنل آلومینیوم + ۹۵ کیلوگرم نخ POY · لایه‌بندی خودکار بهای تمام‌شده',
    positionClass: 'top-[14%] start-[6%]',
    targetTab: 'inventory',
    icon: 'inventory_2',
  },
  {
    id: 'customs',
    label: 'اسکله و ترخیص گمرک',
    badge: '۲ کانتینر فعال',
    detail: 'انبار شهید رجایی · ۶۰۰ کیلوگرم گرانول وارداتی آماده تسعیر ارز',
    positionClass: 'top-[22%] lg:top-[32%] end-[3%]',
    targetTab: 'invoices',
    icon: 'directions_boat',
  },
  {
    id: 'fleet',
    label: 'ناوگان حمل و بارگیری',
    badge: '۴ خودرو در مسیر',
    detail: 'تحویل بارنامه شادآباد و استهلاک ماهانه ناوگان لجستیک',
    positionClass: 'bottom-[14%] end-[22%]',
    targetTab: 'assets',
    icon: 'local_shipping',
  },
];

export const OverviewWorkspace: React.FC<OverviewWorkspaceProps> = ({
  role,
  canCreateVoucher = true,
  currencyUnit,
  journals,
  invoices,
  onNavigateTab,
  onSelectAccount,
  onOpenNewJournal,
  onOpenReconcile,
}) => {
  const [cashflowId, setCashflowId] = useState('net');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'active' | 'full'>('all');
  const [selectedDayIdx, setSelectedDayIdx] = useState(4);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);

  const roleFocus = ROLE_OVERVIEW_FOCUS[role];
  const journalMetrics = computeJournalOverviewMetrics(journals);
  const CASHFLOW_MODES = [
    { id: 'debit', label: 'گردش بدهکار', valueIrr: journalMetrics.debitTurnover, delta: 'جمع اسناد قطعی', tone: 'text-on-success-container dark:text-emerald-300', path: 'M2 20L11 15L20 17L30 8L41 5', area: 'M2 20L11 15L20 17L30 8L41 5V22H2V20Z', cx: 41, cy: 5 },
    { id: 'credit', label: 'گردش بستانکار', valueIrr: journalMetrics.creditTurnover, delta: 'جمع اسناد قطعی', tone: 'text-light-primary dark:text-dark-primary', path: 'M2 8L12 12L21 10L31 16L41 18', area: 'M2 8L12 12L21 10L31 16L41 18V22H2V8Z', cx: 41, cy: 18 },
    { id: 'net', label: 'اختلاف گردش', valueIrr: Math.abs(journalMetrics.imbalance), delta: journalMetrics.imbalance === 0 ? 'بدون اختلاف کل گردش' : journalMetrics.imbalance > 0 ? 'مانده بدهکار کل گردش' : 'مانده بستانکار کل گردش', tone: 'text-light-tertiary dark:text-dark-tertiary', path: 'M2 18L12 13L22 15L32 7L41 6', area: 'M2 18L12 13L22 15L32 7L41 6V22H2V18Z', cx: 41, cy: 6 },
  ];
  const activeCashflow = CASHFLOW_MODES.find((c) => c.id === cashflowId) ?? CASHFLOW_MODES[2];
  const filteredLedgers = LEDGER_STATUS_CARDS.filter(
    (card) => ledgerFilter === 'all' || card.status === ledgerFilter
  );
  const draftJournalsCount = journalMetrics.draftCount;
  const activeLiquidityDay = LIQUIDITY_7DAYS[selectedDayIdx];
  const sixMonthData = REPORTS_12MONTH_ANALYTICS.slice(0, 6);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
      {/* RIGHT COLUMN: Priority Focus + KPIs + Ledgers */}
      <section className="lg:col-span-4 order-2 lg:order-1 flex flex-col gap-3">
        {/* Role-Adaptive Priority Focus Card */}
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-primary/10 dark:bg-dark-primary-container/25 text-light-primary dark:text-dark-primary text-[11px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-light-primary live-dot-primary" />
              {roleFocus.badge}
            </span>
            <span className="text-[11px] font-semibold text-on-success-container dark:text-emerald-300 bg-success-container/70 dark:bg-emerald-950/60 px-2 py-0.5 rounded">
              {roleFocus.metricLabel}: {roleFocus.metricValue}
            </span>
          </div>
          <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
            {roleFocus.title}
          </h2>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            {roleFocus.summary}
          </p>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onNavigateTab(roleFocus.targetTab)}
              className="px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold hover:opacity-95 cursor-pointer"
            >
              {roleFocus.ctaLabel}
            </button>
            {canCreateVoucher && (
              <button
                type="button"
                onClick={onOpenNewJournal}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container cursor-pointer"
              >
                + سند سریع
              </button>
            )}
          </div>
        </article>

        {/* Card 1: Core Accounting & Journal Entries KPIs */}
        <article className="bg-light-surface-container-lowest/65 dark:bg-dark-surface-container-lowest/70 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
              شاخص‌های حسابداری و اسناد روزنامه
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onNavigateTab('ledger')}
                aria-label="فیلتر اسناد"
                className="w-7 h-7 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center hover:text-light-primary cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  tune
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                aria-label="بازه تقویم شمسی"
                className="w-7 h-7 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center hover:text-light-primary cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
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
              <div className="flex items-baseline gap-1.5">
                <span className="font-headline text-[24px] font-bold text-light-primary dark:text-dark-primary tabular-nums">
                  {toPersianDigits(journalMetrics.postedCount)}
                </span>
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  سند ({toPersianDigits(draftJournalsCount)} پیش‌نویس)
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                اختلاف گردش کل
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="font-headline text-[24px] font-bold text-on-success-container dark:text-emerald-300 tabular-nums">
                  {toPersianDigits(Math.abs(journalMetrics.imbalance))}
                </span>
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
            {CASHFLOW_MODES.map((mode) => {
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
                    <span className={`text-[12px] font-bold tabular-nums sensitive-money ${mode.tone}`} dir="ltr">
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

          <div className="flex items-center justify-between gap-2 rounded-lg bg-light-surface-container-low/65 dark:bg-dark-surface-container-low/70 border border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1.5">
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

        {/* Card 2: Ledgers & General Accounts Status */}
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
                  <div className="bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/80 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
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
      </section>

      {/* CENTER & LEFT AREA: Spatial 3D Isometric Stage + Bottom 3-Card Row */}
      <section className="lg:col-span-8 order-1 lg:order-2 flex flex-col justify-between gap-3">
        {/* Open Isometric Stage: own card Day/Night background on mobile, transparent open stage over app BackgroundScene on desktop */}
        <div className="flex-1 min-h-[260px] sm:min-h-[330px] lg:min-h-[300px] relative flex items-center justify-center p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant glass-bento shadow-sm lg:border-0 lg:outline-none lg:shadow-none lg:bg-transparent lg:dark:bg-transparent lg:backdrop-blur-none lg:backdrop-filter-none">
          {/* Card's Own Day / Night / Aura Background (Mobile Only) */}
          <div
            className="lg:hidden absolute inset-0 z-0 rounded-2xl overflow-hidden pointer-events-none select-none"
            aria-hidden="true"
          >
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/1797466795619_6cc6a7fd.jpg`}
              alt="نمای سه‌بعدی ایزومتریک زنجیره تامین و انبار در روز"
              className="w-full h-full object-cover object-center warehouse-day-img"
            />
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/1797466797718_e0211563.jpg`}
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
                {toPersianDigits(draftJournalsCount)} سند پیش‌نویس · آماده تایید
              </span>
            </div>
          </button>

          {/* Center Primary Callout */}
          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="relative z-10 w-72 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3 flex items-center justify-between gap-2 glass-bento-callout hover:border-light-primary cursor-pointer"
          >
            <div className="flex items-center gap-2.5 text-right">
              <span className="w-9 h-9 rounded-xl bg-light-primary/90 dark:bg-dark-primary-container text-white flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  account_balance
                </span>
              </span>
              <div className="flex flex-col">
                <h3 className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  همگام‌سازی مودیان و تراز کل
                </h3>
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  ID: 14040928-TX · تراز آزمایشی: متوازن
                </p>
              </div>
            </div>
            <span className="material-symbols-outlined text-[17px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">
              north_west
            </span>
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
                نرخ تطبیق بانکی در داده‌های فعلی موجود نیست
              </span>
            </div>
          </button>

          {/* 3 Interactive Spatial Hotspots */}
          {SPATIAL_HOTSPOTS.map((spot) => {
            const isOpen = activeHotspotId === spot.id;
            return (
              <div key={spot.id} className={`hidden sm:block absolute z-20 ${spot.positionClass}`}>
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
                  <div className="mt-2 w-64 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-3 text-right z-30">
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
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom 3-Card Core Accounting Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
                <dd className="font-bold tabular-nums">{toPersianDigits(draftJournalsCount)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">فاکتورهای ثبت‌شده</dt>
                <dd className="font-bold tabular-nums">{toPersianDigits(invoices.length)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">تراز آزمایشی</dt>
                <dd>
                  <span className="inline-flex px-2 py-0.5 rounded bg-success-container text-on-success-container text-[11px] font-semibold">
                    متوازن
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
                  {activeLiquidityDay.day}: +{activeLiquidityDay.val}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1 items-end h-9">
                {LIQUIDITY_7DAYS.map((d, idx) => {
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
                        className={`w-full rounded-sm transition-colors ${d.h} ${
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
                <span className="font-bold tabular-nums sensitive-money">{formatMoney(1_238_610_202, currencyUnit)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">جمع بستانکار کل</span>
                <span className="font-bold tabular-nums sensitive-money">{formatMoney(1_238_610_202, currencyUnit)}</span>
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
                  فعال
                </span>
                <span className="inline-flex items-center gap-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="w-2 h-0.5 bg-light-surface-container-highest dark:bg-dark-surface-container-highest inline-block" />
                  بسته
                </span>
              </div>
            </header>

            <div className="grid grid-cols-4 gap-1.5 flex-1 items-center">
              {MATRIX_GROUPS.map((grp) => (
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
                          val >= 18
                            ? 'bg-warning text-white'
                            : val >= 8
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {val}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </article>

          {/* Card 5: Journal & Ledger Debit/Credit Chart */}
          <article className="bg-light-surface-container-lowest/65 dark:bg-dark-surface-container-lowest/70 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
            <header className="flex items-center justify-between gap-2">
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                گردش اسناد و دفاتر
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
              {sixMonthData.map((pt) => {
                const debPct = Math.round((pt.debit / 260) * 100);
                const credPct = Math.round((pt.credit / 260) * 100);
                return (
                  <div key={pt.month} className="flex flex-col items-center justify-end gap-1 h-full">
                    <div className="flex items-end gap-0.5 flex-1 w-full justify-center min-h-0">
                      <span
                        className="w-2 rounded-t-sm bg-light-tertiary dark:bg-dark-tertiary"
                        style={{ height: `${debPct}%` }}
                        title={`بدهکار: ${toPersianDigits(pt.debit)}M`}
                      />
                      <span
                        className="w-2 rounded-t-sm bg-warning"
                        style={{ height: `${credPct}%` }}
                        title={`بستانکار: ${toPersianDigits(pt.credit)}M`}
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
      </section>
    </div>
  );
};
