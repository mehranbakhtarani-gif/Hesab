import React, { useMemo, useState } from 'react';
import {
  buildClosingJournalEntry,
  computeAgingBreakdown,
  computeCostCenterSummary,
  formatMillionsLtr,
  formatRial,
  toPersianDigits,
} from '../data/accountingData';
import { computeFinancialReportMetrics, computeMonthlyFinancialTrend, computeLedgerReport } from '../data/financialReports';
import { AccountInspectPayload, InvoiceItem, JournalEntry } from '../types';

interface ReportsWorkspaceProps {
  journals: JournalEntry[];
  invoices: InvoiceItem[];
  fiscalYear: string;
  fiscalClosed: boolean;
  canCloseFiscalYear: boolean;
  onCloseFiscalYear: () => void;
  onInspectAccount: (acct: AccountInspectPayload) => void;
  onPrintTrialReport: (tab: 'trial' | 'pnl' | 'bs') => void;
  triggerLoad: (cb?: () => void) => void;
}

export const ReportsWorkspace: React.FC<ReportsWorkspaceProps> = ({
  journals,
  invoices,
  fiscalYear,
  fiscalClosed,
  canCloseFiscalYear,
  onCloseFiscalYear,
  onInspectAccount,
  onPrintTrialReport,
  triggerLoad,
}) => {
  const [reportTab, setReportTab] = useState<'trial' | 'pnl' | 'bs'>('trial');
  const [mobileView, setMobileView] = useState<'all' | 'summary' | 'table'>('all');
  const [trendSpan, setTrendSpan] = useState<'6m' | '12m'>('12m');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(8);
  const [selectedAgingIdx, setSelectedAgingIdx] = useState<number>(0);
  const [closingModalOpen, setClosingModalOpen] = useState<boolean>(false);

  const financialMetrics = useMemo(() => computeFinancialReportMetrics(journals), [journals]);
  const ledgerReport = useMemo(() => computeLedgerReport(journals, reportTab), [journals, reportTab]);
  const activeDataset = useMemo(() => ({
    rows: ledgerReport.rows.map((row) => [
      row.code, row.title, formatRial(row.debit), formatRial(row.credit),
      `${formatRial(Math.abs(row.balance))} ${row.balance >= 0 ? 'بد' : 'بس'}`, row.tone,
    ] as [string, string, string, string, string, 'positive' | 'neutral' | 'primary']),
    totalLabel: reportTab === 'trial' ? 'جمع گردش اسناد قطعی' : reportTab === 'pnl' ? 'خلاصه عملکرد ثبت‌شده' : 'جمع مانده حساب‌های ترازنامه‌ای',
    totalDr: formatRial(ledgerReport.totalDebit),
    totalCr: formatRial(ledgerReport.totalCredit),
    badge: ledgerReport.rows.length === 0 ? 'بدون داده' : reportTab === 'pnl'
      ? `سود خالص ${formatMillionsLtr(financialMetrics.netProfit)}`
      : ledgerReport.isBalanced ? 'متوازن' : 'نیازمند بررسی',
  }), [ledgerReport, reportTab, financialMetrics.netProfit]);
  const costCenters = useMemo(() => computeCostCenterSummary(journals), [journals]);
  const closingPreview = useMemo(() => buildClosingJournalEntry(fiscalYear), [fiscalYear]);
  const agingSummary = useMemo(() => computeAgingBreakdown(invoices), [invoices]);

  const allTrendPoints = useMemo(() => computeMonthlyFinancialTrend(journals), [journals]);
  const trendPoints = useMemo(
    () => allTrendPoints.slice(trendSpan === '6m' ? -6 : -12),
    [allTrendPoints, trendSpan],
  );
  const safeMonthIdx = Math.min(selectedMonthIdx, Math.max(0, trendPoints.length - 1));
  const activeTrendPoint = trendPoints[safeMonthIdx] ?? {
    year: fiscalYear, month: '—', short: '—', revenueM: 0, expenseM: 0, netM: 0,
    info: 'برای این دوره سند قطعی درآمد یا هزینه ثبت نشده است.',
  };
  const trendScaleMax = Math.max(1, ...trendPoints.flatMap((point) => [point.revenueM, point.expenseM]));

  const netLinePath = useMemo(() => {
    const maxNet = Math.max(1, ...trendPoints.map((point) => Math.abs(point.netM)));
    const width = 280;
    const height = 44;
    const step = trendPoints.length > 1 ? width / (trendPoints.length - 1) : width;
    return trendPoints
      .map((pt, i) => {
        const x = Math.round(i * step);
        const y = Math.round(height - ((pt.netM + maxNet) / (2 * maxNet)) * (height - 8) - 4);
        return `${i === 0 ? 'M' : 'L'}${x} ${y}`;
      })
      .join(' ');
  }, [trendPoints]);

  const handleExportCsv = () => {
    const header = ['کد کل', 'سرفصل حساب', 'گردش بدهکار', 'گردش بستانکار', 'مانده نهایی'];
    const lines = [
      header.join(','),
      ...activeDataset.rows.map((r) => [r[0], `"${r[1]}"`, `"${r[2]}"`, `"${r[3]}"`, `"${r[4]}"`].join(',')),
      [`"${activeDataset.totalLabel}"`, '', `"${activeDataset.totalDr}"`, `"${activeDataset.totalCr}"`, `"${activeDataset.badge}"`].join(','),
    ];
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hesab-${reportTab}-${fiscalYear}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="flex flex-col gap-gutter-md flex-1">
        {/* Mobile Compact View-Mode Switcher */}
        <div className="flex lg:hidden items-center justify-between gap-gutter-xs">
          <h1 className="font-title text-title-md text-on-surface">گزارش‌های مالی</h1>
          <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-surface-container-low border border-outline-variant">
            {[
              { id: 'all', label: 'همه' },
              { id: 'summary', label: 'خلاصه' },
              { id: 'table', label: 'جدول تراز' },
            ].map((v) => {
              const active = mobileView === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => triggerLoad(() => setMobileView(v.id as typeof mobileView))}
                  className={`px-gutter-sm py-1 rounded-full cursor-pointer transition-colors ${
                    active ? 'bg-primary text-on-primary' : 'text-on-surface'
                  }`}
                >
                  <span className="font-label text-label-sm">{v.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mobile Key Ratios Card */}
        {(mobileView === 'all' || mobileView === 'summary') && (
          <article className="lg:hidden bento-reveal bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-gutter-sm glass-bento">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-title text-title-md text-on-surface">نسبت‌های کلیدی</h2>
              <button
                type="button"
                onClick={() => onPrintTrialReport(reportTab)}
                className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  print
                </span>
                چاپ A4
              </button>
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-0.5 glass-bento-inner">
                <span className="font-label text-label-sm text-on-surface">درآمد عملیاتی</span>
                <span className="font-title text-title-md text-positive-text tabular-nums" dir="ltr">
                  {financialMetrics.revenue > 0 ? formatMillionsLtr(financialMetrics.revenue) : '—'}
                </span>
              </div>
              <div className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-0.5 glass-bento-inner">
                <span className="font-label text-label-sm text-on-surface">سود خالص</span>
                <span className="font-title text-title-md text-tertiary tabular-nums" dir="ltr">
                  {financialMetrics.revenue > 0 ? formatMillionsLtr(financialMetrics.netProfit) : '—'}
                </span>
              </div>
              <div className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-0.5 glass-bento-inner">
                <span className="font-label text-label-sm text-on-surface">جمع دارایی‌ها</span>
                <span className="font-title text-title-md text-on-surface tabular-nums" dir="ltr">
                  {financialMetrics.totalAssets > 0 ? formatMillionsLtr(financialMetrics.totalAssets) : '—'}
                </span>
              </div>
              <div className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-0.5 glass-bento-inner">
                <span className="font-label text-label-sm text-on-surface">نسبت جاری</span>
                <span className="font-title text-title-md text-primary tabular-nums" dir="ltr">
                  {financialMetrics.currentRatio === null ? '—' : `${financialMetrics.currentRatio.toFixed(2)}x`}
                </span>
              </div>
            </div>
          </article>
        )}

        {/* Desktop Executive Ratio Cards */}
        <section className="hidden lg:grid grid-cols-4 gap-gutter-md items-stretch">
          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-1 glass-bento">
            <span className="font-label text-label-sm text-on-surface">درآمد عملیاتی دوره</span>
            <span className="font-headline text-headline-lg text-positive-text tabular-nums" dir="ltr">
              {financialMetrics.revenue > 0 ? formatMillionsLtr(financialMetrics.revenue) : '—'}
            </span>
            <span className="font-label text-label-sm text-on-surface">بر اساس اسناد قطعی ثبت‌شده</span>
          </article>
          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-1 glass-bento">
            <span className="font-label text-label-sm text-on-surface">سود خالص عملیاتی</span>
            <span className="font-headline text-headline-lg text-tertiary tabular-nums" dir="ltr">
              {financialMetrics.revenue > 0 ? formatMillionsLtr(financialMetrics.netProfit) : '—'}
            </span>
            <span className="font-label text-label-sm text-on-surface">حاشیه سود: {financialMetrics.revenue > 0 ? `${(financialMetrics.netProfit / financialMetrics.revenue * 100).toFixed(1)}٪` : '—'}</span>
          </article>
          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-1 glass-bento">
            <span className="font-label text-label-sm text-on-surface">جمع دارایی‌های جاری و ثابت</span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums" dir="ltr">
              {financialMetrics.totalAssets > 0 ? formatMillionsLtr(financialMetrics.totalAssets) : '—'}
            </span>
            <span className="font-label text-label-sm text-on-surface">{financialMetrics.isTrialBalanced ? 'تراز اسناد متوازن' : 'اختلاف در گردش اسناد'}</span>
          </article>
          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-1 glass-bento">
            <span className="font-label text-label-sm text-on-surface">نسبت جاری نقدینگی</span>
            <span className="font-headline text-headline-lg text-primary tabular-nums" dir="ltr">
              {financialMetrics.currentRatio === null ? '—' : `${financialMetrics.currentRatio.toFixed(2)}x`}
            </span>
            <span className="font-label text-label-sm text-positive-text">وضعیت نقدینگی مطلوب</span>
          </article>
        </section>

        {/* Main 12-Col Bento Grid */}
        {(mobileView === 'all' || mobileView === 'table') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md flex-1 items-stretch">
            {/* Six-Column Trial Balance & Financial Statements (8 cols) */}
            <section className="lg:col-span-8 flex flex-col gap-gutter-md">
              <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm lg:gap-gutter-md glass-bento">
                <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <h2 className="hidden lg:block font-title text-title-md text-on-surface">
                    گزارش‌های مالی و تراز آزمایشی شش‌ستونی
                  </h2>
                  <h2 className="lg:hidden font-title text-title-md text-on-surface">
                    تراز آزمایشی کل
                  </h2>
                  <span className="lg:hidden inline-flex px-gutter-sm py-0.5 rounded-sm bg-success-container text-on-success-container">
                    <span className="font-label text-label-sm">متوازن</span>
                  </span>
                  <div className="hidden lg:flex items-center gap-gutter-xs flex-wrap">
                    {[
                      { id: 'trial', label: 'تراز آزمایشی' },
                      { id: 'pnl', label: 'سود و زیان' },
                      { id: 'bs', label: 'ترازنامه' },
                    ].map((tab) => {
                      const active = reportTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => triggerLoad(() => setReportTab(tab.id as typeof reportTab))}
                          className={`px-gutter-sm lg:px-gutter-md py-1 rounded-full cursor-pointer transition-colors ${
                            active
                              ? 'bg-primary text-on-primary shadow-sm'
                              : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                          }`}
                        >
                          <span className="font-label text-label-sm">{tab.label}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => onPrintTrialReport(reportTab)}
                      title="پیش‌نمایش چاپ رسمی A4"
                      className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container cursor-pointer transition-colors"
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        print
                      </span>
                      <span className="font-label text-label-sm">چاپ تراز</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      title="دریافت خروجی CSV"
                      className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container cursor-pointer transition-colors"
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        download
                      </span>
                      <span className="font-label text-label-sm">CSV</span>
                    </button>
                  </div>
                </header>

                {/* Desktop Statements Table */}
                <div className="hidden lg:block bg-surface-container-lowest/95 rounded-md border border-outline-variant overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant bg-surface-container-low">
                        <th scope="col" className="px-gutter-md py-gutter-sm">
                          <span className="font-label text-label-sm text-on-surface-variant">کد کل</span>
                        </th>
                        <th scope="col" className="px-gutter-md py-gutter-sm">
                          <span className="font-label text-label-sm text-on-surface-variant">سرفصل حساب</span>
                        </th>
                        <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-label text-label-sm text-on-surface-variant">گردش بدهکار</span>
                        </th>
                        <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-label text-label-sm text-on-surface-variant">گردش بستانکار</span>
                        </th>
                        <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-label text-label-sm text-on-surface-variant">مانده نهایی</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {activeDataset.rows.map((row) => (
                        <tr
                          key={row[0]}
                          onClick={() =>
                            onInspectAccount({
                              code: row[0],
                              title: row[1],
                              balanceLabel: row[4],
                              groupLabel: 'تراز آزمایشی و صورت مالی',
                            })
                          }
                          className="hover:bg-surface-container-low/60 cursor-pointer transition-colors"
                        >
                          <td className="px-gutter-md py-gutter-sm">
                            <span className="font-mono text-mono-sm text-on-surface-variant">{row[0]}</span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <span className="font-body text-body-sm text-on-surface">{row[1]}</span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            <span className="font-body text-body-sm text-on-surface tabular-nums">
                              {row[2]}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            <span className="font-body text-body-sm text-on-surface tabular-nums">
                              {row[3]}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            <span
                              className={`font-title text-title-sm tabular-nums ${
                                row[5] === 'positive'
                                  ? 'text-positive-text'
                                  : row[5] === 'primary'
                                  ? 'text-primary'
                                  : 'text-on-surface'
                              }`}
                            >
                              {row[4]}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-outline-variant bg-surface-container-low">
                        <td colSpan={2} className="px-gutter-md py-gutter-sm">
                          <span className="font-title text-title-sm text-on-surface">
                            {activeDataset.totalLabel}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-title text-title-sm text-on-surface tabular-nums">
                            {activeDataset.totalDr}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-title text-title-sm text-on-surface tabular-nums">
                            {activeDataset.totalCr}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-end">
                          <span className="inline-flex px-gutter-sm py-0.5 rounded-sm bg-success-container text-on-success-container">
                            <span className="font-label text-label-sm">{activeDataset.badge}</span>
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Year-End Fiscal Closing Action Bar (Desktop) */}
                <div className="hidden lg:flex items-center justify-between gap-2 rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-md glass-bento-inner">
                  <div className="flex flex-col">
                    <span className="font-title text-title-sm text-on-surface">
                      عملیات بستن حساب‌های موقت پایان سال مالی ({fiscalYear})
                    </span>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {fiscalClosed
                        ? 'حساب‌های موقت بسته شد و سند انتقال سود انباشته صادر گردید.'
                        : canCloseFiscalYear
                        ? 'انتقال مانده فروش و هزینه‌ها به سود انباشته در پایان سال مالی'
                        : 'برای بستن سال مالی، نقش کاربری را در هدر به «مدیر مالی» تغییر دهید.'}
                    </span>
                  </div>
                  {fiscalClosed ? (
                    <span className="inline-flex items-center gap-1 px-gutter-md py-1.5 rounded-md bg-success-container text-on-success-container font-label text-label-sm shrink-0">
                      سال مالی بسته شد
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canCloseFiscalYear}
                      onClick={() => setClosingModalOpen(true)}
                      className="px-gutter-md py-1.5 rounded-md bg-primary text-on-primary font-label text-label-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                    >
                      بستن حساب‌های پایان سال
                    </button>
                  )}
                </div>

                {/* Mobile Trial Balance Summary Cards */}
                <div className="lg:hidden flex flex-col gap-gutter-xs">
                  {[
                    { code: '10100', label: 'وجوه نقد و بانک‌ها', amount: '384.2M BD', tone: 'positive' },
                    { code: '10400', label: 'حساب‌های دریافتنی', amount: '482.9M BD', tone: 'neutral' },
                    { code: '30100', label: 'حساب‌های پرداختنی', amount: '315.4M BS', tone: 'primary' },
                    { code: '60100', label: 'درآمد فروش و خدمات', amount: '942.0M BS', tone: 'positive' },
                  ].map((row) => (
                    <button
                      key={row.code}
                      type="button"
                      onClick={() =>
                        onInspectAccount({
                          code: row.code,
                          title: row.label,
                          balanceLabel: row.amount,
                          groupLabel: 'تراز آزمایشی',
                        })
                      }
                      className="rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-sm flex items-center justify-between gap-2 glass-bento-inner text-right cursor-pointer"
                    >
                      <span className="font-body text-body-sm text-on-surface truncate">
                        {toPersianDigits(row.code)} · {row.label}
                      </span>
                      <span
                        dir="ltr"
                        className={`font-title text-title-sm tabular-nums shrink-0 ${
                          row.tone === 'positive'
                            ? 'text-positive-text'
                            : row.tone === 'primary'
                            ? 'text-primary'
                            : 'text-on-surface'
                        }`}
                      >
                        {row.amount}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Interactive Accounts Receivable Aging Breakdown (Desktop) */}
                <div className="hidden lg:flex flex-col gap-gutter-sm rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-md glass-bento-inner">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="font-title text-title-sm text-on-surface">
                        تحلیل سنی بدهکاران و مطالبات تجاری (Aging)
                      </h3>
                      <span className="font-label text-label-sm text-on-surface-variant">
                        جمع باز: {formatRial(agingSummary.totalOpenAr)} ریال
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-positive-text">
                      {toPersianDigits(100 - agingSummary.overduePct)}٪ در دوره عادی وصول
                    </span>
                  </div>

                  {/* Proportional Stacked Aging Progress Bar */}
                  <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden flex gap-0.5">
                    {agingSummary.buckets.map((b, idx) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedAgingIdx(idx)}
                        aria-label={`${b.label}: ${toPersianDigits(b.pct)} درصد`}
                        style={{ width: `${b.pct}%` }}
                        className={`h-full ${b.bgClass} cursor-pointer transition-opacity ${
                          selectedAgingIdx === idx ? 'opacity-100' : 'opacity-75 hover:opacity-95'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-4 gap-gutter-xs">
                    {agingSummary.buckets.map((b, idx) => {
                      const active = selectedAgingIdx === idx;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedAgingIdx(idx)}
                          onMouseEnter={() => setSelectedAgingIdx(idx)}
                          className={`rounded-md p-gutter-xs text-right border transition-colors cursor-pointer flex flex-col gap-0.5 ${
                            active
                              ? 'bg-surface-container-low border-primary/50 shadow-xs'
                              : 'bg-surface-container-low/40 border-outline-variant hover:border-outline'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-label text-label-sm text-on-surface">{b.label}</span>
                            <span className={`font-title text-title-sm tabular-nums ${b.toneClass}`}>
                              {toPersianDigits(b.pct)}٪
                            </span>
                          </div>
                          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums" dir="ltr">
                            {formatMillionsLtr(b.amount)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-label-sm text-on-surface-variant pt-0.5">
                    <span>
                      {agingSummary.buckets[selectedAgingIdx]?.rangeLabel} ·{' '}
                      {agingSummary.buckets[selectedAgingIdx]?.note}
                    </span>
                    <span className="font-title text-title-sm text-on-surface tabular-nums" dir="ltr">
                      {formatRial(agingSummary.buckets[selectedAgingIdx]?.amount ?? 0)} IRR
                    </span>
                  </div>
                </div>
              </article>
            </section>

            {/* Profitability, Liquidity & Cost Centers (4 cols desktop) */}
            <section className="hidden lg:flex lg:col-span-4 flex-col gap-gutter-md">
              <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm glass-bento">
                <header className="flex items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <h2 className="font-title text-title-md text-on-surface">روند سودآوری و نقدینگی</h2>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      درآمد · هزینه · خط سود خالص
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-surface-container-low border border-outline-variant">
                    <button
                      type="button"
                      onClick={() => {
                        setTrendSpan('6m');
                        setSelectedMonthIdx(5);
                      }}
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                        trendSpan === '6m' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
                      }`}
                    >
                      ۶ ماهه
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTrendSpan('12m');
                        setSelectedMonthIdx(8);
                      }}
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                        trendSpan === '12m' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
                      }`}
                    >
                      ۱۲ ماهه
                    </button>
                  </div>
                </header>

                {/* Net Profit SVG Trend Sparkline Overlay */}
                <div className="rounded-md bg-surface-container-low/55 border border-outline-variant px-gutter-sm py-1.5 flex flex-col gap-1">
                  <div className="flex items-center justify-between text-label-sm">
                    <span className="text-on-surface-variant">روند سود خالص بر اساس اسناد قطعی ({trendSpan === '12m' ? '۱۲ ماه اخیر ثبت‌شده' : '۶ ماه اخیر ثبت‌شده'})</span>
                    <span className="text-positive-text font-title tabular-nums" dir="ltr">
                      {activeTrendPoint.netM >= 0 ? '+' : ''}{toPersianDigits(activeTrendPoint.netM.toFixed(1))}M
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 280 44"
                    preserveAspectRatio="none"
                    className="w-full h-10 overflow-visible"
                    aria-hidden="true"
                  >
                    <path
                      d={netLinePath}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="text-positive-text"
                    />
                    {trendPoints.map((pt, idx) => {
                      const step = trendPoints.length > 1 ? 280 / (trendPoints.length - 1) : 280;
                      const x = Math.round(idx * step);
                      const y = Math.round(44 - (pt.netM / 100) * 36 - 4);
                      const active = idx === safeMonthIdx;
                      return (
                        <circle
                          key={pt.month}
                          cx={x}
                          cy={y}
                          r={active ? 3.5 : 2}
                          className={active ? 'fill-primary' : 'fill-positive-text'}
                        />
                      );
                    })}
                  </svg>
                </div>

                <div className="flex flex-col gap-gutter-sm">
                  <div
                    className={`grid gap-1 items-end h-32 ${
                      trendSpan === '12m' ? 'grid-cols-12' : 'grid-cols-6 gap-gutter-xs'
                    }`}
                  >
                    {trendPoints.map((item, idx) => {
                      const active = safeMonthIdx === idx;
                      const revPct = Math.min(100, Math.max(8, Math.round((item.revenueM / trendScaleMax) * 100)));
                      const expPct = Math.min(100, Math.max(8, Math.round((item.expenseM / trendScaleMax) * 100)));
                      return (
                        <button
                          key={item.month}
                          type="button"
                          aria-pressed={active}
                          aria-label={item.info}
                          onClick={() => setSelectedMonthIdx(idx)}
                          onMouseEnter={() => setSelectedMonthIdx(idx)}
                          className={`flex flex-col items-center gap-1 h-full justify-end rounded-md p-0.5 cursor-pointer transition-colors ${
                            active ? 'bg-surface-container-low/75' : 'hover:bg-surface-container-low/50'
                          }`}
                        >
                          <div className="flex items-end gap-0.5 w-full justify-center flex-1 min-h-0">
                            <span
                              style={{ height: `${revPct}%` }}
                              className={`${trendSpan === '12m' ? 'w-1.5' : 'w-2.5'} rounded-t-sm bg-tertiary bar-col`}
                            />
                            <span
                              style={{ height: `${expPct}%` }}
                              className={`${trendSpan === '12m' ? 'w-1.5' : 'w-2.5'} rounded-t-sm bg-warning bar-col`}
                            />
                          </div>
                          <span className="font-label text-label-sm text-on-surface truncate max-w-full shrink-0">
                            {trendSpan === '12m' ? item.short : item.month}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="rounded-md bg-surface-container-low/60 border border-outline-variant px-gutter-sm py-1.5 flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm text-on-surface truncate">
                      {activeTrendPoint.info}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 text-label-sm">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-xs bg-tertiary" aria-hidden="true" />
                        درآمد
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-xs bg-warning" aria-hidden="true" />
                        هزینه
                      </span>
                    </div>
                  </div>
                </div>
              </article>

              {/* Cost Centers Profitability Breakdown */}
              <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm glass-bento">
                <header className="flex items-center justify-between">
                  <h2 className="font-title text-title-md text-on-surface">تحلیل سودآوری مراکز هزینه</h2>
                  <span className="font-label text-label-sm text-on-surface-variant">۴ مرکز فعال</span>
                </header>
                <div className="flex flex-col gap-gutter-sm flex-1 justify-center">
                  {costCenters.map((cc) => (
                    <div
                      key={cc.id}
                      className="rounded-md bg-surface-container-lowest/85 border border-outline-variant px-gutter-sm py-2 flex flex-col gap-1.5 glass-bento-inner"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-col">
                          <span className="font-title text-title-sm text-on-surface">{cc.label}</span>
                          <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                            {cc.code} · {toPersianDigits(cc.journalCount)} سند
                          </span>
                        </div>
                        <div className="flex flex-col items-end">
                          <span className="font-title text-title-sm text-positive-text tabular-nums" dir="ltr">
                            {formatMillionsLtr(cc.revenue)}
                          </span>
                          <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                            حاشیه {toPersianDigits(cc.marginPct)}٪
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1 rounded-full bg-surface-container overflow-hidden">
                        <div
                          className="h-full rounded-full bg-tertiary progress-fill"
                          style={{ width: `${Math.min(100, Math.max(15, cc.marginPct * 2))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            </section>
          </div>
        )}
      </div>

      {/* Year-End Closing Preview Confirmation Modal */}
      {closingModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="پیش‌نمایش سند بستن سال مالی"
          className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/40 backdrop-blur-sm no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setClosingModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-md text-on-surface">
                پیش‌نمایش سند اختتامیه پایان سال ({fiscalYear})
              </h3>
              <button
                type="button"
                onClick={() => setClosingModalOpen(false)}
                aria-label="بستن"
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              سند <span className="font-mono text-primary">{closingPreview.id}</span> برای صفر کردن حساب‌های موقت و انتقال سود خالص به انباشته صادر می‌شود:
            </p>
            <div className="flex flex-col gap-1.5 rounded-md bg-surface-container-low border border-outline-variant p-gutter-sm">
              {closingPreview.lines.map((line, i) => (
                <div key={i} className="flex items-center justify-between text-body-sm">
                  <span className="text-on-surface">
                    {line.accountCode} · {line.accountTitle}
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface tabular-nums" dir="ltr">
                    {line.amount} {line.side}
                  </span>
                </div>
              ))}
              <div className="border-t border-outline-variant pt-1.5 flex items-center justify-between">
                <span className="font-title text-title-sm text-on-surface">جمع تراز سند بستن</span>
                <span className="font-title text-title-sm text-positive-text tabular-nums">
                  {formatRial(closingPreview.debit)} ریال
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setClosingModalOpen(false);
                onCloseFiscalYear();
              }}
              className="w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm cursor-pointer"
            >
              تایید و بستن حساب‌های پایان سال
            </button>
          </div>
        </div>
      )}
    </>
  );
};
