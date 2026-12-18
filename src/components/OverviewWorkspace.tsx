import React, { useState } from 'react';
import {
  formatCompactRial,
  formatMoney,
  computeJournalOverviewMetrics,
  LEDGER_STATUS_CARDS,
  ROLE_OVERVIEW_FOCUS,
  toPersianDigits,
} from '../data/accountingData';
import { AccountNode, CurrencyUnit, InvoiceRecord, JournalEntry, NavTab, UserRole } from '../types';

interface OverviewWorkspaceProps {
  role: UserRole;
  canCreateVoucher?: boolean;
  currencyUnit: CurrencyUnit;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  accounts: AccountNode[];
  onNavigateTab: (tab: NavTab) => void;
  onSelectAccount: (code: string, title: string) => void;
  onOpenNewJournal: () => void;
  onOpenReconcile: () => void;
}


export const OverviewWorkspace: React.FC<OverviewWorkspaceProps> = ({
  role,
  canCreateVoucher = true,
  currencyUnit,
  journals,
  invoices,
  accounts,
  onNavigateTab,
  onSelectAccount,
  onOpenNewJournal,
  onOpenReconcile,
}) => {
  const [cashflowId, setCashflowId] = useState('net');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'active' | 'full'>('all');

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
                  ID: 14040928-TX · تراز آزمایشی: نیازمند محاسبه گزارش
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

          <div className="hidden sm:flex absolute top-3 start-3 z-10 max-w-64 rounded-xl bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 text-[11px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
            نمای مکانی عملیاتی پس از اتصال داده‌های واقعی انبار، سفارش‌ها و دارایی‌ها فعال می‌شود.
          </div>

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
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">وضعیت تراز آزمایشی</dt>
                <dd>
                  <span className="inline-flex px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant text-[11px] font-semibold">
                    نیازمند محاسبه
                  </span>
                </dd>
              </div>
            </dl>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2.5 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              نقدینگی روزانه از گردش خزانه و بانک محاسبه می‌شود؛ داده گردش روزانه در این نمایه موجود نیست.
            </div>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2 flex flex-col gap-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">جمع بدهکار کل</span>
                <span className="font-bold tabular-nums sensitive-money">{formatMoney(journalMetrics.debitTurnover, currencyUnit)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">جمع بستانکار کل</span>
                <span className="font-bold tabular-nums sensitive-money">{formatMoney(journalMetrics.creditTurnover, currencyUnit)}</span>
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

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {accounts.filter((account) => account.level === 'group').map((account) => {
                const childCount = accounts.filter((candidate) => candidate.parentCode === account.code).length;
                return (
                  <button
                    key={account.code}
                    type="button"
                    onClick={() => onSelectAccount(account.code, account.title)}
                    className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container-low/60 p-2 text-right hover:border-light-primary cursor-pointer"
                  >
                    <span className="block font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant" dir="ltr">{account.code}</span>
                    <span className="block text-[12px] font-semibold text-light-on-surface dark:text-dark-on-surface mt-1">{account.title}</span>
                    <span className="block text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">{toPersianDigits(childCount)} حساب زیرمجموعه</span>
                  </button>
                );
              })}
              {accounts.filter((account) => account.level === 'group').length === 0 && (
                <p className="col-span-full text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  سرفصل گروهی برای نمایش وجود ندارد.
                </p>
              )}
            </div>
          </article>

          {/* Monthly history is intentionally not charted until dated source data is wired. */}
          <article className="bg-light-surface-container-lowest/65 dark:bg-dark-surface-container-lowest/70 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
            <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
              گردش ماهانه اسناد
            </h2>
            <p className="text-[12px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              نمودار ماهانه پس از اتصال گزارش به گردش اسناد قطعی بر اساس تاریخ شمسی نمایش داده می‌شود. داده نمونه در گزارش مالی استفاده نمی‌شود.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
};
