import React, { useState } from 'react';
import { REPORTS_6MONTH_ANALYTICS, REPORT_DATASETS } from '../data/accountingData';

interface ReportsWorkspaceProps {
  triggerLoad: (cb?: () => void) => void;
}

export const ReportsWorkspace: React.FC<ReportsWorkspaceProps> = ({ triggerLoad }) => {
  const [reportTab, setReportTab] = useState<'trial' | 'pnl' | 'bs'>('trial');
  const [mobileView, setMobileView] = useState<'all' | 'summary' | 'table'>('all');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(5);

  const activeDataset = REPORT_DATASETS[reportTab];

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
    link.download = `billion-hesab-${reportTab}-1404.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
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
          <h2 className="font-title text-title-md text-on-surface">نسبت‌های کلیدی</h2>
          <div className="grid grid-cols-2 gap-gutter-sm">
            <div className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-0.5 glass-bento-inner">
              <span className="font-label text-label-sm text-on-surface">درآمد عملیاتی</span>
              <span className="font-title text-title-md text-positive-text tabular-nums" dir="ltr">
                942.0M
              </span>
            </div>
            <div className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-0.5 glass-bento-inner">
              <span className="font-label text-label-sm text-on-surface">سود خالص</span>
              <span className="font-title text-title-md text-tertiary tabular-nums" dir="ltr">
                355.5M
              </span>
            </div>
            <div className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-0.5 glass-bento-inner">
              <span className="font-label text-label-sm text-on-surface">جمع دارایی‌ها</span>
              <span className="font-title text-title-md text-on-surface tabular-nums" dir="ltr">
                3,707.1M
              </span>
            </div>
            <div className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-0.5 glass-bento-inner">
              <span className="font-label text-label-sm text-on-surface">نسبت جاری</span>
              <span className="font-title text-title-md text-primary tabular-nums" dir="ltr">
                2.45x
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
            942.0M
          </span>
          <span className="font-label text-label-sm text-on-surface">رشد +۱۸.۴٪ نسبت به پارسال</span>
        </article>
        <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-1 glass-bento">
          <span className="font-label text-label-sm text-on-surface">سود خالص عملیاتی</span>
          <span className="font-headline text-headline-lg text-tertiary tabular-nums" dir="ltr">
            355.5M
          </span>
          <span className="font-label text-label-sm text-on-surface">حاشیه سود: ۳۷.۷٪</span>
        </article>
        <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-1 glass-bento">
          <span className="font-label text-label-sm text-on-surface">جمع دارایی‌های جاری و ثابت</span>
          <span className="font-headline text-headline-lg text-on-surface tabular-nums" dir="ltr">
            3,707.1M
          </span>
          <span className="font-label text-label-sm text-on-surface">ترازنامه متوازن</span>
        </article>
        <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-1 glass-bento">
          <span className="font-label text-label-sm text-on-surface">نسبت جاری نقدینگی</span>
          <span className="font-headline text-headline-lg text-primary tabular-nums" dir="ltr">
            2.45x
          </span>
          <span className="font-label text-label-sm text-positive-text">وضعیت نقدینگی مطلوب</span>
        </article>
      </section>

      {/* Main 12-Col Bento Grid */}
      {(mobileView === 'all' || mobileView === 'table') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md flex-1 items-stretch">
          {/* Six-Column Trial Balance & Financial Statements (8 cols) */}
          <section className="lg:col-span-8 flex flex-col">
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
                      <tr key={row[0]} className="hover:bg-surface-container-low/50 transition-colors">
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

              {/* Mobile Trial Balance Summary Cards */}
              <div className="lg:hidden flex flex-col gap-gutter-xs">
                {[
                  { code: '۱۰۰۱۰', label: 'وجوه نقد و بانک‌ها', amount: '384.2M BD', tone: 'positive' },
                  { code: '۱۰۴۰۰', label: 'حساب‌های دریافتنی', amount: '482.9M BD', tone: 'neutral' },
                  { code: '۳۰۱۰۰', label: 'حساب‌های پرداختنی', amount: '315.4M BS', tone: 'primary' },
                  { code: '۶۰۱۰۰', label: 'درآمد فروش و خدمات', amount: '942.0M BS', tone: 'positive' },
                ].map((row) => (
                  <div
                    key={row.code}
                    className="rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-sm flex items-center justify-between gap-2 glass-bento-inner"
                  >
                    <span className="font-body text-body-sm text-on-surface truncate">
                      {row.code} · {row.label}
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
                  </div>
                ))}
              </div>
            </article>
          </section>

          {/* Profitability & Liquidity Analytics (4 cols desktop) */}
          <section className="hidden lg:flex lg:col-span-4 flex-col gap-gutter-md">
            <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md glass-bento">
              <header className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">روند سودآوری و نقدینگی</h2>
                <span className="material-symbols-outlined text-title-md text-tertiary" aria-hidden="true">
                  analytics
                </span>
              </header>

              <div className="flex flex-col gap-gutter-sm">
                <div className="grid grid-cols-6 gap-gutter-xs items-end h-36">
                  {REPORTS_6MONTH_ANALYTICS.map((item, idx) => {
                    const active = selectedMonthIdx === idx;
                    return (
                      <button
                        key={item.month}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedMonthIdx(idx)}
                        onMouseEnter={() => setSelectedMonthIdx(idx)}
                        className={`flex flex-col items-center gap-1 h-full justify-end rounded-md p-1 cursor-pointer transition-colors ${
                          active ? 'bg-surface-container-low/70' : 'hover:bg-surface-container-low/50'
                        }`}
                      >
                        <div className="flex items-end gap-0.5 h-full">
                          <span className={`w-2.5 ${item.revH} rounded-t-sm bg-tertiary bar-col`} />
                          <span className={`w-2.5 ${item.expH} rounded-t-sm bg-warning bar-col`} />
                        </div>
                        <span className="font-label text-label-sm text-on-surface">{item.month}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-md bg-surface-container-low/60 border border-outline-variant px-gutter-sm py-1.5">
                  <span className="font-label text-label-sm text-on-surface">
                    {REPORTS_6MONTH_ANALYTICS[selectedMonthIdx].info}
                  </span>
                </div>
              </div>

              <div className="border-t border-outline-variant pt-gutter-sm flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface">نسبت آنی (Quick Ratio)</span>
                  <span className="font-title text-title-sm text-positive-text tabular-nums" dir="ltr">
                    1.82
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-on-surface">گردش نقدی عملیاتی</span>
                  <span className="font-title text-title-sm text-on-surface tabular-nums" dir="ltr">
                    +412.6M
                  </span>
                </div>
              </div>
            </article>
          </section>
        </div>
      )}
    </div>
  );
};
