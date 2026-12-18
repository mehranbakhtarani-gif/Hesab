import React, { useMemo, useState } from 'react';
import { formatMoney, toPersianDigits } from '../data/accountingData';
import {
  buildChequeCashflowCalendar,
  buildChequeMaturityTimeline,
  computeSayadiChequeLayout,
  SayadiPrintCalibration,
} from '../data/parityEngines';
import { loadStored, saveStored, STORAGE_KEYS } from '../data/storage';
import { ChequeItem, CurrencyUnit } from '../types';

/* ============================================================================
 * 1. CHEQUE CASHFLOW CALENDAR
 * ============================================================================ */
export const ChequeCashflowCalendar: React.FC<{
  cheques: ChequeItem[];
  currencyUnit: CurrencyUnit;
  onCalibratePrint: (cheque: ChequeItem) => void;
}> = ({ cheques, currencyUnit, onCalibratePrint }) => {
  const groups = useMemo(() => buildChequeCashflowCalendar(cheques), [cheques]);

  if (groups.length === 0) {
    return (
      <div className="p-6 text-center rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 text-light-on-surface-variant text-[12px]">
        چکی برای نمایش در تقویم سررسید یافت نشد.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[12px]">
      {groups.map((g) => {
        const net = g.inflowIrr - g.outflowIrr;
        return (
          <div
            key={g.date}
            className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/75 border border-light-outline-variant flex flex-col gap-2"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant/60 pb-1.5">
              <span className="font-bold font-mono">{g.date}</span>
              <span
                className={`text-[11px] font-bold tabular-nums sensitive-money ${
                  net >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                تراز روز: {net >= 0 ? '+' : ''}
                {formatMoney(net, currencyUnit)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container px-2.5 py-2">
              <span className="text-[10.5px] text-light-on-surface-variant">خالص تجمعی چک‌های باز تا این تاریخ</span>
              <span className={`text-[11px] font-bold tabular-nums sensitive-money ${g.cumulativeNetIrr >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                {g.cumulativeNetIrr >= 0 ? '+' : ''}{formatMoney(g.cumulativeNetIrr, currencyUnit)}
              </span>
            </div>
            <div className="space-y-1.5">
              {g.cheques.map((ch) => (
                <div
                  key={ch.id}
                  className="p-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold">{ch.party}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant">
                      {ch.bank} · {ch.chequeNumber} · {ch.status}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={`font-bold tabular-nums text-[11px] sensitive-money ${
                        ch.type === 'دریافتنی'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {ch.type === 'دریافتنی' ? '+' : '-'}
                      {formatMoney(ch.amount, currencyUnit, false)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCalibratePrint(ch)}
                      className="text-[10px] text-light-tertiary hover:underline cursor-pointer"
                    >
                      چاپ صیادی
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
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
                  <div className="flex justify-between">
                    <span className="font-semibold truncate max-w-[140px]">{ch.party}</span>
                    <span className="font-mono text-[10.5px]">{ch.dueDate}</span>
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
        className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-5 flex flex-col gap-3 max-h-[92vh] overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2 no-print">
          <div>
            <h2 className="font-title text-[15px] font-bold">چاپ کالیبره چک صیادی ({cheque.bank})</h2>
            <p className="text-[11px] text-light-on-surface-variant">
              تنظیم دقیق حاشیه افقی و عمودی بر حسب میلی‌متر متناسب با چاپگر لیزری یا سوزنی
            </p>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 no-print">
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

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant no-print">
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
            <span className="material-symbols-outlined text-[16px]">print</span>
            <span>چاپ روی برگه چک</span>
          </button>
        </div>
      </div>
    </div>
  );
};
