import { Icon } from './Icon';
import React, { useMemo, useState } from 'react';
import { formatCompactRial, formatMoney, toPersianDigits } from '../../core/domain/accountingData';
import {
  buildChequeMaturityTimeline,
  buildMonthlyJalaliCalendarGrid,
  computeSayadiChequeLayout,
  findDefaultActiveShamsiMonth,
  SayadiPrintCalibration,
  shiftShamsiYearMonth,
} from '../../core/services/parityEngines';
import { loadStored, saveStored, STORAGE_KEYS } from '../../core/storage/localStorage';
import { ChequeItem, CurrencyUnit, InvoiceRecord } from '../../core/domain/types';

const PERSIAN_WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];

/* ============================================================================
 * 1. INTERACTIVE MONTHLY JALALI CHEQUE & DUE-DATE CASHFLOW CALENDAR
 * ============================================================================ */
export const ChequeCashflowCalendar: React.FC<{
  cheques: ChequeItem[];
  invoices?: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
  onCalibratePrint: (cheque: ChequeItem) => void;
  onUpdateStatus?: (id: string, status: ChequeItem['status']) => void;
  canManageTreasury?: boolean;
}> = ({
  cheques,
  invoices = [],
  currencyUnit,
  onCalibratePrint,
  onUpdateStatus,
  canManageTreasury = false,
}) => {
  const [activeYm, setActiveYm] = useState<string>(() =>
    findDefaultActiveShamsiMonth(cheques, invoices)
  );
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const grid = useMemo(
    () => buildMonthlyJalaliCalendarGrid(activeYm, cheques, invoices),
    [activeYm, cheques, invoices]
  );

  const activeCell =
    grid.cells.find((c) => c.day === selectedDay) ??
    grid.cells.find((c) => c.cheques.length > 0 || c.dueInvoices.length > 0) ??
    grid.cells[0];

  const leadingBlanks = new Array<null>(grid.startWeekdayOffset).fill(null);

  return (
    <div className="flex flex-col gap-3 text-[12px]">
      {/* Month Controls & Summary Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveYm((prev) => shiftShamsiYearMonth(prev, -1));
              setSelectedDay(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold hover:border-light-primary cursor-pointer"
          >
            ماه قبل
          </button>
          <span className="font-title font-bold text-[14px] px-2">{grid.monthTitle}</span>
          <button
            type="button"
            onClick={() => {
              setActiveYm((prev) => shiftShamsiYearMonth(prev, 1));
              setSelectedDay(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold hover:border-light-primary cursor-pointer"
          >
            ماه بعد
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums sensitive-money">
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
            ورودی ماه: +{formatMoney(grid.totalInflowIrr, currencyUnit)}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold">
            خروجی ماه: -{formatMoney(grid.totalOutflowIrr, currencyUnit)}
          </span>
          <span
            className={`px-2.5 py-1 rounded-lg font-bold ${
              grid.netIrr >= 0
                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
            }`}
          >
            تراز ماه: {grid.netIrr >= 0 ? '+' : ''}
            {formatMoney(grid.netIrr, currencyUnit)}
          </span>
        </div>
      </div>

      {/* 7-Column Jalali Calendar Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        <div className="xl:col-span-8 overflow-x-auto">
          <div className="min-w-[540px] grid grid-cols-7 gap-1.5">
            {PERSIAN_WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center py-1 text-[10.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 rounded-lg"
              >
                {wd}
              </div>
            ))}
            {leadingBlanks.map((_, i) => (
              <div key={`blank-${i}`} className="min-h-[68px] rounded-xl bg-transparent" />
            ))}
            {grid.cells.map((cell) => {
              const totalCount = cell.cheques.length + cell.dueInvoices.length;
              const isSelected = activeCell?.day === cell.day;
              const hasBounceOrNear = cell.cheques.some(
                (c) => c.status === 'برگشتی' || c.status === 'سررسید نزدیک'
              );
              return (
                <button
                  key={cell.day}
                  type="button"
                  onClick={() => setSelectedDay(cell.day)}
                  className={`min-h-[68px] p-1.5 rounded-xl border text-right flex flex-col justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'ring-2 ring-light-primary border-light-primary bg-light-primary/10 dark:bg-dark-primary-container/25'
                      : hasBounceOrNear
                      ? 'border-amber-500/50 bg-amber-500/10 dark:bg-amber-950/30'
                      : totalCount > 0
                      ? 'border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low hover:border-light-primary'
                      : 'border-light-outline-variant/45 dark:border-dark-outline-variant/40 bg-light-surface-container-low/35 dark:bg-dark-surface-container-low/35 opacity-75 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-bold text-[11px] tabular-nums">
                      {toPersianDigits(cell.day)}
                    </span>
                    {totalCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-light-primary/15 text-light-primary dark:text-dark-primary text-[9.5px] font-bold">
                        {toPersianDigits(totalCount)}
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5 text-[9.5px] font-mono tabular-nums sensitive-money">
                    {cell.inflowIrr > 0 && (
                      <div className="text-emerald-700 dark:text-emerald-300 truncate" dir="ltr">
                        +{formatCompactRial(cell.inflowIrr, currencyUnit)}
                      </div>
                    )}
                    {cell.outflowIrr > 0 && (
                      <div className="text-rose-700 dark:text-rose-300 truncate" dir="ltr">
                        -{formatCompactRial(cell.outflowIrr, currencyUnit)}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Details Panel */}
        <div className="xl:col-span-4 p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/75 border border-light-outline-variant flex flex-col gap-2">
          <div className="flex items-center justify-between border-b border-light-outline-variant/60 pb-1.5">
            <span className="font-bold font-mono">سررسیدهای {activeCell?.dateStr ?? ''}</span>
            {activeCell && (
              <span
                className={`text-[11px] font-bold tabular-nums sensitive-money ${
                  activeCell.netIrr >= 0
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                تراز روز: {activeCell.netIrr >= 0 ? '+' : ''}
                {formatMoney(activeCell.netIrr, currencyUnit)}
              </span>
            )}
          </div>

          {!activeCell || (activeCell.cheques.length === 0 && activeCell.dueInvoices.length === 0) ? (
            <div className="py-6 text-center text-light-on-surface-variant text-[11.5px]">
              در این تاریخ چک یا فاکتور سررسیدداری ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {activeCell.cheques.map((ch) => (
                <div
                  key={ch.id}
                  className="p-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/70 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{ch.party}</div>
                      <div className="text-[10.5px] text-light-on-surface-variant">
                        چک {ch.chequeNumber} · {ch.bank} · {ch.status}
                      </div>
                    </div>
                    <span
                      className={`font-bold tabular-nums text-[11px] sensitive-money shrink-0 ${
                        ch.type === 'دریافتنی'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {ch.type === 'دریافتنی' ? '+' : '-'}
                      {formatMoney(ch.amount, currencyUnit, false)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-light-outline-variant/40">
                    <button
                      type="button"
                      onClick={() => onCalibratePrint(ch)}
                      className="px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[10px] font-semibold cursor-pointer"
                    >
                      چاپ صیادی
                    </button>
                    {canManageTreasury && onUpdateStatus && ch.status !== 'پاس شده' && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(ch.id, 'پاس شده')}
                        className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        ثبت پاس
                      </button>
                    )}
                    {canManageTreasury && onUpdateStatus && ch.status !== 'برگشتی' && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(ch.id, 'برگشتی')}
                        className="px-2 py-0.5 rounded bg-rose-600/15 text-rose-700 dark:text-rose-300 text-[10px] font-semibold cursor-pointer"
                      >
                        برگشت
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {activeCell.dueInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="p-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/70 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{inv.partyName}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant">
                      سررسید فاکتور {inv.invoiceNumber} · {inv.status}
                    </div>
                  </div>
                  <span
                    className={`font-bold tabular-nums text-[11px] sensitive-money shrink-0 ${
                      inv.invoiceType === 'purchase' || inv.invoiceType === 'sale_return'
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {inv.invoiceType === 'purchase' || inv.invoiceType === 'sale_return' ? '-' : '+'}
                    {formatMoney(inv.creditAmount, currencyUnit, false)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. CHEQUE MATURITY TIMELINE
 * ============================================================================ */
export const ChequeMaturityTimeline: React.FC<{
  cheques: ChequeItem[];
  currencyUnit: CurrencyUnit;
  onUpdateStatus: (id: string, status: ChequeItem['status']) => void;
  canManageTreasury: boolean;
}> = ({ cheques, currencyUnit, onUpdateStatus, canManageTreasury }) => {
  const buckets = useMemo(() => buildChequeMaturityTimeline(cheques), [cheques]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5 text-[12px]">
      {buckets.map((b) => (
        <div
          key={b.key}
          className="p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant flex flex-col gap-2"
        >
          <div className="flex items-center justify-between border-b border-light-outline-variant/60 pb-1.5">
            <span className="font-bold text-[11.5px]">{b.label}</span>
            <span className="px-2 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high text-[10.5px] font-bold">
              {toPersianDigits(b.count)} برگ
            </span>
          </div>
          <div className="text-[11px] font-bold tabular-nums sensitive-money text-light-primary dark:text-dark-primary">
            جمع: {formatMoney(b.totalIrr, currencyUnit)}
          </div>
          <div className="space-y-1.5 max-h-52 overflow-y-auto">
            {b.items.length === 0 ? (
              <div className="text-[11px] text-light-on-surface-variant py-3 text-center">موردی نیست</div>
            ) : (
              b.items.map((ch) => (
                <div
                  key={ch.id}
                  className="p-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold min-w-0 flex-1 truncate">{ch.party}</span>
                    <span className="font-mono text-[10.5px] shrink-0">{ch.dueDate}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold tabular-nums text-[11px] sensitive-money">
                      {formatMoney(ch.amount, currencyUnit)}
                    </span>
                    {canManageTreasury && ch.status !== 'پاس شده' && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(ch.id, 'پاس شده')}
                        className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        ثبت پاس
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

/* ============================================================================
 * 3. CALIBRATED PHYSICAL SAYADI CHEQUE PRINTER MODAL
 * ============================================================================ */
export const CalibratedChequePrintModal: React.FC<{
  cheque: ChequeItem | null;
  currencyUnit: CurrencyUnit;
  onClose: () => void;
}> = ({ cheque, currencyUnit, onClose }) => {
  const [cal, setCal] = useState<SayadiPrintCalibration>(() =>
    loadStored(STORAGE_KEYS.chequeCalibration, {
      offsetXMm: 0,
      offsetYMm: 0,
      recipientNationalId: '',
      sayadiId: '',
      unit: 'IRR',
    })
  );

  if (!cheque) return null;

  const activeCal: SayadiPrintCalibration = {
    ...cal,
    sayadiId: cal.sayadiId || cheque.sayadiId || cheque.chequeNumber,
    unit: currencyUnit,
  };
  const layout = computeSayadiChequeLayout(cheque, activeCal);

  const updateCal = (patch: Partial<SayadiPrintCalibration>) => {
    setCal((prev) => {
      const next = { ...prev, ...patch };
      saveStored(STORAGE_KEYS.chequeCalibration, next);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="چاپ کالیبره برگه چک صیادی"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2 no-print">
          <div className="min-w-0">
            <h2 className="font-title text-[15px] font-bold">چاپ کالیبره چک صیادی ({cheque.bank})</h2>
            <p className="text-[11px] text-light-on-surface-variant">
              تنظیم دقیق حاشیه افقی و عمودی بر حسب میلی‌متر متناسب با چاپگر لیزری یا سوزنی
            </p>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer shrink-0">
            <Icon name="close" className="" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 no-print">
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11px]">آفست افقی X (mm)</span>
            <input
              type="number"
              step="0.5"
              value={cal.offsetXMm}
              onChange={(e) => updateCal({ offsetXMm: Number(e.target.value) || 0 })}
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11px]">آفست عمودی Y (mm)</span>
            <input
              type="number"
              step="0.5"
              value={cal.offsetYMm}
              onChange={(e) => updateCal({ offsetYMm: Number(e.target.value) || 0 })}
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11px]">کد/شناسه ملی ذینفع</span>
            <input
              type="text"
              value={cal.recipientNationalId}
              onChange={(e) => updateCal({ recipientNationalId: e.target.value })}
              placeholder="۱۰۱۰۲۹۴۸۵۷۱"
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11px]">شناسه ۱۶ رقمی صیاد</span>
            <input
              type="text"
              value={cal.sayadiId}
              onChange={(e) => updateCal({ sayadiId: e.target.value })}
              placeholder={cheque.sayadiId || cheque.chequeNumber}
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
          </label>
        </div>

        {/* Millimeter Visual Preview Sheet */}
        <div className="print-only-container overflow-x-auto py-2">
          <div
            className="print-sheet relative mx-auto bg-gradient-to-br from-rose-50 to-slate-100 text-slate-900 border-2 border-dashed border-slate-400 rounded-xl shadow-inner overflow-hidden"
            style={{ width: '175mm', height: '85mm', minWidth: '175mm' }}
          >
            <div
              className="absolute text-[10px] font-mono text-slate-600"
              style={{ top: `${layout.sayadiMm.top}mm`, right: `${layout.sayadiMm.right}mm` }}
            >
              صیاد: {layout.sayadiMm.text}
            </div>
            <div
              className="absolute text-[13px] font-bold font-mono"
              style={{ top: `${layout.dateMm.top}mm`, right: `${layout.dateMm.right}mm` }}
            >
              {layout.dateMm.text}
            </div>
            <div
              className="absolute text-[12px] font-bold max-w-[125mm]"
              style={{ top: `${layout.amountWordsMm.top}mm`, right: `${layout.amountWordsMm.right}mm` }}
            >
              {layout.amountWordsMm.text}
            </div>
            <div
              className="absolute text-[12px] font-semibold"
              style={{ top: `${layout.payeeMm.top}mm`, right: `${layout.payeeMm.right}mm` }}
            >
              در وجه: {layout.payeeMm.text}
            </div>
            <div
              className="absolute text-[13px] font-bold font-mono border border-slate-500/40 px-2 py-0.5 rounded bg-white/70"
              style={{ top: `${layout.amountDigitsMm.top}mm`, left: `${layout.amountDigitsMm.left}mm` }}
            >
              {layout.amountDigitsMm.text}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant no-print">
          <button
            type="button"
            onClick={() => updateCal({ offsetXMm: 0, offsetYMm: 0 })}
            className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[11.5px] font-semibold cursor-pointer"
          >
            بازنشانی مختصات
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-1.5 rounded-xl bg-light-primary text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
          >
            <Icon name="print" className="w-[16px] h-[16px]" />
            <span>چاپ روی برگه چک</span>
          </button>
        </div>
      </div>
    </div>
  );
};
