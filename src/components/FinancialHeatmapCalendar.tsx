import React, { useMemo, useState } from 'react';
import { CalendarDays, TrendingDown, TrendingUp } from 'lucide-react';
import type { InvoiceItem } from '../types';
import { formatRial, toPersianDigits } from '../data/accountingData';
import { aggregateInvoiceDueDates, type InvoiceDueMode } from '../data/invoiceDueHeatmap';

interface FinancialHeatmapCalendarProps {
  invoices: InvoiceItem[];
  fiscalYear: string;
  currencyUnit: 'IRR' | 'IRT';
}

const MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];

export const FinancialHeatmapCalendar: React.FC<FinancialHeatmapCalendarProps> = ({
  invoices, fiscalYear, currencyUnit,
}) => {
  const [mode, setMode] = useState<InvoiceDueMode>('receivable');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const year = /^\d{4}$/.test(fiscalYear) ? fiscalYear : '1405';
  const dayMap = useMemo(() => aggregateInvoiceDueDates(invoices, year, mode), [invoices, year, mode]);
  const days = Object.values(dayMap);
  const maxAmount = Math.max(0, ...days.map(day => day.amount));
  const totalAmount = days.reduce((sum, day) => sum + day.amount, 0);
  const activeDays = days.length;
  const peakDay = days.reduce<null | (typeof days)[number]>((peak, day) => !peak || day.amount > peak.amount ? day : peak, null);
  const selected = selectedDate ? dayMap[selectedDate] : undefined;
  const unitLabel = currencyUnit === 'IRR' ? 'ریال' : 'تومان';

  const intensityClass = (amount: number) => {
    if (amount <= 0 || maxAmount <= 0) return 'bg-surface-container border-outline-variant';
    const ratio = amount / maxAmount;
    if (mode === 'receivable') {
      if (ratio >= 0.75) return 'bg-emerald-600 border-emerald-700';
      if (ratio >= 0.45) return 'bg-emerald-500 border-emerald-600';
      if (ratio >= 0.2) return 'bg-emerald-300 border-emerald-400';
      return 'bg-emerald-100 border-emerald-200';
    }
    if (ratio >= 0.75) return 'bg-rose-600 border-rose-700';
    if (ratio >= 0.45) return 'bg-rose-500 border-rose-600';
    if (ratio >= 0.2) return 'bg-rose-300 border-rose-400';
    return 'bg-rose-100 border-rose-200';
  };

  return (
    <section className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 sm:p-5 space-y-4" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-on-surface">تقویم حرارتی سررسیدها</h2>
          <p className="mt-1 text-xs text-on-surface-variant">
            {toPersianDigits(activeDays)} روز دارای سررسید · مجموع {formatRial(totalAmount)} {unitLabel}
            {peakDay ? ` · بیشترین در ${toPersianDigits(peakDay.dateKey)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl bg-surface-container p-1">
          <button type="button" aria-pressed={mode === 'receivable'} onClick={() => { setMode('receivable'); setSelectedDate(null); }}
            className={`rounded-lg px-3 py-2 text-xs ${mode === 'receivable' ? 'bg-surface-container-lowest text-positive-text shadow-sm' : 'text-on-surface-variant'}`}>
            <TrendingUp className="inline h-3.5 w-3.5 ms-1" />دریافتنی
          </button>
          <button type="button" aria-pressed={mode === 'payable'} onClick={() => { setMode('payable'); setSelectedDate(null); }}
            className={`rounded-lg px-3 py-2 text-xs ${mode === 'payable' ? 'bg-surface-container-lowest text-error shadow-sm' : 'text-on-surface-variant'}`}>
            <TrendingDown className="inline h-3.5 w-3.5 ms-1" />پرداختنی
          </button>
        </div>
      </header>

      <div className="overflow-x-auto pb-1">
        <div className="min-w-[620px] space-y-2">
          {MONTHS.map((month, monthIndex) => {
            const monthNumber = String(monthIndex + 1).padStart(2, '0');
            const daysInMonth = monthIndex < 6 ? 31 : monthIndex < 11 ? 30 : 30;
            return (
              <div key={month} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-on-surface-variant">{month}</span>
                <div className="grid flex-1 grid-cols-[repeat(31,minmax(0,1fr))] gap-1">
                  {Array.from({ length: 31 }, (_, index) => {
                    const day = index + 1;
                    if (day > daysInMonth) return <span key={day} className="h-4" />;
                    const dateKey = `${year}/${monthNumber}/${String(day).padStart(2, '0')}`;
                    const stat = dayMap[dateKey];
                    const active = selectedDate === dateKey;
                    return <button key={dateKey} type="button" disabled={!stat}
                      onClick={() => setSelectedDate(active ? null : dateKey)}
                      aria-label={toPersianDigits(dateKey)}
                      title={stat ? `${toPersianDigits(dateKey)} · ${toPersianDigits(stat.count)} مورد · ${formatRial(stat.amount)} ${unitLabel}` : toPersianDigits(dateKey)}
                      className={`h-4 rounded-[3px] border ${intensityClass(stat?.amount ?? 0)} ${stat ? 'cursor-pointer hover:ring-1 hover:ring-primary' : 'cursor-default'} ${active ? 'ring-2 ring-primary ring-offset-1' : ''}`} />;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-3 text-xs text-on-surface-variant">
        <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />انتخاب خانه‌های رنگی برای مشاهده اسناد همان روز</span>
        <span>سال مالی {toPersianDigits(year)}</span>
      </div>

      {selected && <div className="rounded-xl border border-outline-variant bg-surface-container-low p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
          <span>{toPersianDigits(selected.dateKey)} · {toPersianDigits(selected.count)} سند</span>
          <span>{formatRial(selected.amount)} {unitLabel}</span>
        </div>
        {selected.items.map(item => <div key={item.id} className="flex flex-wrap justify-between gap-2 border-t border-outline-variant/60 pt-2 text-xs">
          <span className="text-on-surface">{item.counterparty} · {item.docNumber}</span>
          <span className="font-medium tabular-nums">{formatRial(item.amount)} {unitLabel}</span>
        </div>)}
      </div>}
      {activeDays === 0 && <p className="text-xs text-on-surface-variant">برای این سال و این نوع سررسید، مورد باز ثبت نشده است.</p>}
    </section>
  );
};
