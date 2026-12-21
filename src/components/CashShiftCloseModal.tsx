import React, { useMemo, useState } from 'react';
import { AccountNode, CurrencyUnit, InvoiceRecord, JournalEntry } from '../types';
import { formatMoney, getTodayShamsi, normalizeDigitsToAscii, toPersianDigits } from '../data/accountingData';

interface CashShiftCloseModalProps {
  open: boolean;
  onClose: () => void;
  accounts: AccountNode[];
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  operatorName: string;
  currencyUnit: CurrencyUnit;
  onCommitCloseShift: (entry: JournalEntry | null, action: string, details: string, shiftLogs: unknown[]) => Promise<void>;
  onNotify: (message: string) => void;
}

interface ShiftCloseRecord {
  id: string;
  date: string;
  closedAt: string;
  cashier: string;
  expectedCashIrr: number;
  countedCashIrr: number;
  expectedPosIrr: number;
  countedPosIrr: number;
  varianceIrr: number;
  voucherPosted: boolean;
}

export const CASH_SHIFT_LOG_STORAGE_KEY = 'hesab_cash_shift_z_reports_v1';
const SHIFT_LOG_KEY = CASH_SHIFT_LOG_STORAGE_KEY;
const DENOMINATIONS = [
  { label: 'چک‌پول ۱,۰۰۰,۰۰۰ ریالی', valueIrr: 1_000_000 },
  { label: 'چک‌پول ۵۰۰,۰۰۰ ریالی', valueIrr: 500_000 },
  { label: 'اسکناس ۲۰۰,۰۰۰ ریالی', valueIrr: 200_000 },
  { label: 'اسکناس ۱۰۰,۰۰۰ ریالی', valueIrr: 100_000 },
  { label: 'اسکناس ۵۰,۰۰۰ ریالی', valueIrr: 50_000 },
];

function loadHistory(): ShiftCloseRecord[] {
  try {
    const raw = window.localStorage.getItem(SHIFT_LOG_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ShiftCloseRecord[]) : [];
  } catch {
    return [];
  }
}

export const CashShiftCloseModal: React.FC<CashShiftCloseModalProps> = ({
  open, onClose, accounts, journals, invoices, operatorName, currencyUnit,
  onCommitCloseShift, onNotify,
}) => {
  const today = getTodayShamsi();
  const cashAccount = useMemo(
    () => accounts.find((a) => a.code === '10101') ?? accounts.find((a) => a.code.startsWith('101') && a.level === 'moein'),
    [accounts]
  );
  const expectedCashIrr = useMemo(() => {
    if (!cashAccount) return 0;
    return journals.reduce((sum, entry) => {
      if (entry.status !== 'قطعی') return sum;
      const lines = entry.lineItems?.filter((line) => line.accountCode === cashAccount.code);
      if (lines?.length) return sum + lines.reduce((n, line) => n + line.debit - line.credit, 0);
      return entry.accountCode === cashAccount.code ? sum + entry.debit - entry.credit : sum;
    }, 0);
  }, [cashAccount, journals]);

  const [counts, setCounts] = useState<Record<number, number>>({});
  const [looseCashIrr, setLooseCashIrr] = useState(0);
  const [expectedPosIrr, setExpectedPosIrr] = useState(0);
  const [countedPosIrr, setCountedPosIrr] = useState(0);
  const [note, setNote] = useState('');
  const [postAdjustmentVoucher, setPostAdjustmentVoucher] = useState(true);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<ShiftCloseRecord[]>(loadHistory);

  const countedCashIrr = useMemo(
    () => DENOMINATIONS.reduce((sum, d) => sum + (counts[d.valueIrr] || 0) * d.valueIrr, 0) + looseCashIrr,
    [counts, looseCashIrr]
  );
  const cashVarianceIrr = countedCashIrr - expectedCashIrr;
  const posVarianceIrr = countedPosIrr - expectedPosIrr;
  const totalVarianceIrr = cashVarianceIrr + posVarianceIrr;

  const money = (value: number) => formatMoney(value, currencyUnit);

  const handleCloseShift = async () => {
    if (saving) return;
    setSaving(true);
    try {
      let journalEntry: JournalEntry | null = null;
      let adjustmentAccountMissing = false;
      if (postAdjustmentVoucher && cashVarianceIrr !== 0 && cashAccount) {
        const varianceAccount = accounts.find((a) => a.code === '80401') ?? accounts.find((a) => a.group === 'هزینه' && a.level === 'moein');
        const surplusAccount = accounts.find((a) => a.code === '40201') ?? accounts.find((a) => a.group === 'درآمد' && a.level === 'moein');
        const offsetAccount = cashVarianceIrr < 0 ? varianceAccount : surplusAccount;
        if (!offsetAccount) {
          adjustmentAccountMissing = true;
        } else {
          const amount = Math.abs(cashVarianceIrr);
          const lines = cashVarianceIrr < 0
            ? [
                { accountCode: offsetAccount.code, accountName: offsetAccount.title, description: 'کسری صندوق پایان شیفت', debit: amount, credit: 0 },
                { accountCode: cashAccount.code, accountName: cashAccount.title, description: 'تعدیل کسری نقدی صندوق گزارش Z', debit: 0, credit: amount },
              ]
            : [
                { accountCode: cashAccount.code, accountName: cashAccount.title, description: 'اضافی نقدی صندوق گزارش Z', debit: amount, credit: 0 },
                { accountCode: offsetAccount.code, accountName: offsetAccount.title, description: 'اضافی صندوق پایان شیفت', debit: 0, credit: amount },
              ];
          const sequence = journals.length + 1;
          const docNumber = `Z-${today.replace(/[^0-9]/g, '')}-${String(sequence).padStart(3, '0')}`;
          journalEntry = {
            id: `j-cash-z-${Date.now()}`,
            docNumber,
            date: today,
            description: note.trim() || `سند تعدیل بستن شیفت صندوق — ${operatorName}`,
            accountCode: lines[0].accountCode,
            accountName: lines[0].accountName,
            voucherType: 'خزانه‌داری',
            debit: amount,
            credit: 0,
            status: 'قطعی',
            reference: docNumber,
            lineItems: lines,
          };
        }
      }

      const record: ShiftCloseRecord = {
        id: `z-${Date.now()}`, date: today,
        closedAt: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
        cashier: operatorName, expectedCashIrr, countedCashIrr,
        expectedPosIrr, countedPosIrr, varianceIrr: totalVarianceIrr, voucherPosted: journalEntry !== null,
      };
      const next = [record, ...history].slice(0, 30);
      await onCommitCloseShift(journalEntry, 'بستن شیفت و ثبت گزارش Z', `صندوقدار: ${operatorName}؛ مغایرت کل: ${totalVarianceIrr}`, next);
      setHistory(next);
      onNotify(adjustmentAccountMissing
        ? 'گزارش Z ثبت شد؛ حساب معین تعدیل پیدا نشد و سندی صادر نشد.'
        : journalEntry !== null ? 'شیفت صندوق بسته شد و سند تعدیل ثبت گردید.' : 'گزارش Z پایان شیفت صندوق ثبت شد.');
      setCounts({});
      setLooseCashIrr(0);
      setExpectedPosIrr(0);
      setCountedPosIrr(0);
      setNote('');
    } catch {
      onNotify('ثبت گزارش شیفت ناموفق بود؛ اطلاعات را بررسی و دوباره تلاش کنید.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 bg-slate-950/60 backdrop-blur-sm no-print" role="dialog" aria-modal="true" aria-label="بستن شیفت و گزارش Z صندوق روزانه">
      <section className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 shadow-2xl" dir="rtl">
        <header className="flex items-center justify-between gap-3 border-b border-light-outline-variant pb-3 mb-4">
          <div>
            <h2 className="font-title text-base font-bold">بستن شیفت و گزارش Z صندوق</h2>
            <p className="text-[11px] text-light-on-surface-variant mt-1">{toPersianDigits(today)} · {operatorName}</p>
          </div>
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg bg-light-surface-container text-xs">بستن</button>
        </header>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
          <div className="rounded-xl bg-light-surface-container-low p-3"><div className="text-[11px]">مانده سیستمی صندوق</div><strong className="block mt-1">{money(expectedCashIrr)}</strong></div>
          <div className="rounded-xl bg-light-surface-container-low p-3"><div className="text-[11px]">شمارش فیزیکی نقد + پوز</div><strong className="block mt-1">{money(countedCashIrr + countedPosIrr)}</strong></div>
          <div className="rounded-xl bg-light-surface-container-low p-3"><div className="text-[11px]">مغایرت کل شیفت</div><strong className={`block mt-1 ${totalVarianceIrr < 0 ? 'text-rose-600' : totalVarianceIrr > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{money(totalVarianceIrr)}</strong></div>
        </div>
        <div className="space-y-2 mb-4">
          <h3 className="font-bold text-sm">شمارش فیزیکی اسکناس و چک‌پول‌های صندوق</h3>
          <div className="rounded-xl border border-light-outline-variant overflow-hidden">
            {DENOMINATIONS.map((d) => (
              <label key={d.valueIrr} className="grid grid-cols-[1fr_90px_110px] gap-2 items-center p-2 border-b last:border-b-0 border-light-outline-variant text-xs">
                <span>{d.label}</span>
                <input type="text" inputMode="numeric" dir="ltr" value={counts[d.valueIrr] || ''} placeholder="0" onChange={(e) => setCounts((prev) => ({ ...prev, [d.valueIrr]: Math.max(0, Math.floor(Number(normalizeDigitsToAscii(e.target.value)) || 0)) }))} className="w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container px-2 py-1.5 text-center" />
                <span className="text-left tabular-nums">{money((counts[d.valueIrr] || 0) * d.valueIrr)}</span>
              </label>
            ))}
          </div>
          <label className="block text-xs">سایر وجوه نقد / پول خرد (ریال)
            <input type="number" min="0" value={looseCashIrr} onChange={(e) => setLooseCashIrr(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container px-3 py-2" />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <label className="text-xs">جمع سیستمی تسویه کارت‌خوان (ریال)
            <input type="number" min="0" value={expectedPosIrr} onChange={(e) => setExpectedPosIrr(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container px-3 py-2" />
          </label>
          <label className="text-xs">جمع رسید پوز پایان روز (ریال)
            <input type="number" min="0" value={countedPosIrr} onChange={(e) => setCountedPosIrr(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container px-3 py-2" />
          </label>
        </div>
        <label className="block text-xs mb-3">توضیحات تحویل شیفت یا علت مغایرت
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container px-3 py-2" />
        </label>
        {cashVarianceIrr !== 0 && cashAccount && (
          <label className="flex items-center gap-2 text-xs mb-4">
            <input type="checkbox" checked={postAdjustmentVoucher} onChange={(e) => setPostAdjustmentVoucher(e.target.checked)} />
            صدور خودکار سند حسابداری تعدیل کسری / اضافی نقد صندوق
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-light-outline-variant pt-3">
          <button type="button" onClick={() => window.print()} className="px-3 py-2 rounded-lg bg-light-surface-container text-xs">چاپ گزارش Z</button>
          <button type="button" disabled={saving} onClick={handleCloseShift} className="px-4 py-2 rounded-lg bg-light-primary text-white text-xs font-bold disabled:opacity-50">{saving ? 'در حال ثبت...' : 'تأیید و بستن شیفت صندوق'}</button>
        </div>
        {history.length > 0 && (
          <div className="mt-4 border-t border-light-outline-variant pt-3">
            <h3 className="font-bold text-xs mb-2">گزارش‌های Z قبلی</h3>
            <div className="space-y-1.5">{history.slice(0, 5).map((item) => <div key={item.id} className="flex justify-between gap-2 text-[11px] bg-light-surface-container-low rounded-lg p-2"><span>{item.date} · {item.cashier}</span><strong>{money(item.varianceIrr)}</strong></div>)}</div>
          </div>
        )}
        {!cashAccount && <p className="text-xs text-amber-600 mt-3">حساب صندوق با کد ۱۰۱۰۱ یا حساب معین گروه ۱۰۱ پیدا نشد؛ مانده سیستمی صفر است و سند تعدیل صادر نخواهد شد.</p>}
        {invoices.length === 0 && <p className="text-[10px] text-light-on-surface-variant mt-2">هنوز فاکتوری برای روز جاری ثبت نشده است.</p>}
      </section>
    </div>
  );
};
