import React, { useMemo, useState } from 'react';
import { formatRial, toPersianDigits } from '../data/accountingData';
import { getTodayJalali } from '../data/invoiceMaturity';
import {
  aggregateCheckCashflow,
  getCheckDirection,
  getCheckMonthLength,
  getCheckMonthWeekdayOffset,
  normalizeCheckDate,
} from '../data/checkCashflow';
import type { CheckScheduleItem } from '../types';

interface Props {
  checks: CheckScheduleItem[];
  onToggleCheck: (id: string) => void;
}

const MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];
const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

function currentJalaliMonth(): { year: number; month: number; day: number } {
  const today = normalizeCheckDate(getTodayJalali() ?? '') ?? '1405/01/01';
  const [year, month, day] = today.split('/').map(Number);
  return { year, month, day };
}

export const ChequeCashflowCalendar: React.FC<Props> = ({ checks, onToggleCheck }) => {
  const today = useMemo(currentJalaliMonth, []);
  const [year, setYear] = useState(today.year);
  const [month, setMonth] = useState(today.month);
  const [selectedDay, setSelectedDay] = useState<number | null>(today.day);
  const [showSettled, setShowSettled] = useState(false);
  const monthLength = getCheckMonthLength(year, month);
  const offset = getCheckMonthWeekdayOffset(year, month);
  const grouped = useMemo(() => aggregateCheckCashflow(checks, year, month), [checks, year, month]);
  const monthRows = Object.values(grouped);
  const receivable = monthRows.reduce((sum, item) => sum + item.receivable, 0);
  const payable = monthRows.reduce((sum, item) => sum + item.payable, 0);
  const selected = selectedDay ? grouped[selectedDay] : undefined;
  const visibleChecks = (selected?.checks ?? []).filter(check => showSettled || !check.settled);

  const moveMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
    setSelectedDay(null);
  };

  return (
    <section className="flex flex-col gap-gutter-sm" aria-label="تقویم جریان نقدی چک‌ها">
      <div className="grid grid-cols-3 gap-gutter-xs">
        <div className="rounded-md border border-outline-variant bg-surface-container-low p-gutter-sm">
          <span className="block font-label text-label-sm text-on-surface-variant">دریافتنی باز</span>
          <strong className="font-title text-title-sm text-positive-text tabular-nums">{formatRial(receivable)}</strong>
        </div>
        <div className="rounded-md border border-outline-variant bg-surface-container-low p-gutter-sm">
          <span className="block font-label text-label-sm text-on-surface-variant">پرداختنی باز</span>
          <strong className="font-title text-title-sm text-primary tabular-nums">{formatRial(payable)}</strong>
        </div>
        <div className="rounded-md border border-outline-variant bg-surface-container-low p-gutter-sm">
          <span className="block font-label text-label-sm text-on-surface-variant">خالص جریان</span>
          <strong className={`font-title text-title-sm tabular-nums ${receivable - payable >= 0 ? 'text-positive-text' : 'text-error'}`}>
            {receivable - payable > 0 ? '+' : ''}{formatRial(receivable - payable)}
          </strong>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => moveMonth(-1)} aria-label="ماه قبل"
          className="min-h-11 min-w-11 rounded-md border border-outline-variant text-on-surface hover:bg-surface-container">‹</button>
        <div className="text-center">
          <h3 className="font-title text-title-sm text-on-surface">{MONTHS[month - 1]} {toPersianDigits(year)}</h3>
          <p className="font-label text-label-sm text-on-surface-variant">فقط چک‌های تسویه‌نشده در محاسبه جریان نقدی لحاظ می‌شوند.</p>
        </div>
        <button type="button" onClick={() => moveMonth(1)} aria-label="ماه بعد"
          className="min-h-11 min-w-11 rounded-md border border-outline-variant text-on-surface hover:bg-surface-container">›</button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map(day => <span key={day} className="py-1 font-label text-label-sm text-on-surface-variant">{day}</span>)}
        {Array.from({ length: offset }, (_, index) => <span key={`pad-${index}`} aria-hidden="true" />)}
        {Array.from({ length: monthLength }, (_, index) => {
          const day = index + 1;
          const item = grouped[day];
          const isSelected = selectedDay === day;
          const isToday = year === today.year && month === today.month && day === today.day;
          return (
            <button key={day} type="button" onClick={() => setSelectedDay(isSelected ? null : day)}
              aria-pressed={isSelected}
              title={item ? `${item.checks.length} چک · دریافت ${formatRial(item.receivable)} · پرداخت ${formatRial(item.payable)}` : `روز ${day}`}
              className={`relative min-h-10 rounded-md border text-label-sm tabular-nums transition-colors ${isSelected ? 'border-primary bg-primary-container text-on-primary-container' : item?.net && item.net < 0 ? 'border-error/50 bg-error-container/70 text-on-error-container' : item ? 'border-positive/50 bg-positive-container/60 text-on-surface' : isToday ? 'border-primary/60 bg-primary/5 text-on-surface' : 'border-outline-variant/60 bg-surface-container-low text-on-surface'}`}>
              {toPersianDigits(day)}
              {item && <span className={`absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${item.net < 0 ? 'bg-error' : 'bg-positive'}`} />}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-gutter-sm">
        <label className="inline-flex items-center gap-2 font-label text-label-sm text-on-surface">
          <input type="checkbox" checked={showSettled} onChange={event => setShowSettled(event.target.checked)} />
          نمایش چک‌های تسویه‌شده در جزئیات
        </label>
        <span className="font-label text-label-sm text-on-surface-variant">مقادیر از مبلغ ثبت‌شده در فهرست چک‌ها استخراج می‌شوند.</span>
      </div>

      {selectedDay !== null && (
        <div className="flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-sm">
          <h4 className="font-title text-title-sm text-on-surface">
            جزئیات {toPersianDigits(year)}/{toPersianDigits(String(month).padStart(2, '0'))}/{toPersianDigits(String(selectedDay).padStart(2, '0'))}
          </h4>
          {visibleChecks.length === 0 ? (
            <p className="font-label text-label-sm text-on-surface-variant">برای این روز چک باز ثبت نشده است.</p>
          ) : visibleChecks.map(check => (
            <div key={check.id} className="flex items-center justify-between gap-2 border-t border-outline-variant/60 pt-2">
              <div className="min-w-0">
                <p className="font-title text-label-md text-on-surface truncate">{check.title}</p>
                <p className="font-label text-label-sm text-on-surface-variant">{getCheckDirection(check) === 'receivable' ? 'دریافتنی' : 'پرداختنی'} · {check.ref}</p>
              </div>
              <button type="button" onClick={() => onToggleCheck(check.id)}
                className="min-h-11 rounded-md px-2 font-title text-label-md text-primary hover:bg-surface-container">
                {check.settled ? 'بازگردانی' : 'تسویه'} · {check.amountLabel}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
