import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildInventoryAvailability } from '../data/inventoryAvailability';
import { getTodayShamsi, normalizeDigitsToAscii, toPersianDigits } from '../data/accountingData';
import { AccountNode, ChequeItem, CurrencyUnit, InventoryItem, InvoiceRecord, JournalEntry } from '../types';
import { calculateBalanceSheetEquation } from '../data/periodClose';
import { exportElementToPdf } from '../data/exportUtils';

interface PeriodCloseModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate?: (tab: 'ledger' | 'assets' | 'inventory' | 'invoices' | 'reports') => void;
  fiscalYear: string;
  currencyUnit: CurrencyUnit;
  journals: JournalEntry[];
  accounts: AccountNode[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  isPeriodLocked: boolean;
  onLockPeriod: () => void;
}

const MANUAL_STEPS = [
  { id: 'bank-reconcile', title: 'تطبیق صورتحساب بانکی', hint: 'گردش و مانده بانک با صورت‌حساب واقعی کنترل شده است.' },
  { id: 'accruals', title: 'ثبت هزینه‌های معوق و استهلاک', hint: 'حقوق، بیمه، اجاره و استهلاک دوره بررسی و ثبت شده‌اند.' },
  { id: 'backup', title: 'تهیه نسخه پشتیبان پایان دوره', hint: 'نسخه پشتیبان مستقل و قابل بازیابی تهیه شده است.' },
  { id: 'moadian', title: 'تطبیق وضعیت ارسال فاکتورها در سامانه مودیان', hint: 'وضعیت نهایی، شناسه مالیاتی و پاسخ پذیرش/رد هر فاکتور را در کارپوشه رسمی کنترل کنید؛ وضعیت ارسال در داده فعلی Hesab به‌صورت قابل اتکا از API تأیید نمی‌شود.' },
];

export const PeriodCloseModal: React.FC<PeriodCloseModalProps> = ({
  open, onClose, onNavigate, fiscalYear, currencyUnit, journals, accounts, invoices, inventory, cheques, isPeriodLocked, onLockPeriod,
}) => {
  const storageKey = `hesab_period_close_signoff_${fiscalYear}`;
  const [manualChecked, setManualChecked] = useState<Record<string, boolean>>({});
  const auditPackRef = useRef<HTMLDivElement>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      setManualChecked(raw ? JSON.parse(raw) as Record<string, boolean> : {});
    } catch {
      setManualChecked({});
    }
  }, [open, storageKey]);

  const availability = useMemo(() => buildInventoryAvailability(inventory, invoices), [inventory, invoices]);
  const checkpoints = useMemo(() => {
    const fiscalYearPrefix = `${normalizeDigitsToAscii(fiscalYear)}/`;
    const inFiscalYear = (date: string) => {
      const normalized = normalizeDigitsToAscii(date || '').replace(/-/g, '/');
      return /^\d{4}\/\d{2}\/\d{2}$/.test(normalized) && normalized.startsWith(fiscalYearPrefix);
    };
    const periodJournals = journals.filter((row) => inFiscalYear(row.date));
    const periodInvoices = invoices.filter((invoice) => inFiscalYear(invoice.date));
    const undatedRecords = journals.filter((row) => !/^\d{4}[/-]\d{2}[/-]\d{2}$/.test(normalizeDigitsToAscii(row.date || ''))).length
      + invoices.filter((invoice) => !/^\d{4}[/-]\d{2}[/-]\d{2}$/.test(normalizeDigitsToAscii(invoice.date || ''))).length;
    const byDoc = new Map<string, { debit: number; credit: number; rows: number }>();
    for (const row of periodJournals) {
      const key = row.docNumber || row.id;
      const item = byDoc.get(key) ?? { debit: 0, credit: 0, rows: 0 };
      if (row.lineItems?.length) {
        for (const line of row.lineItems) {
          item.debit += Number(line.debit) || 0;
          item.credit += Number(line.credit) || 0;
          item.rows += 1;
        }
      } else {
        item.debit += Number(row.debit) || 0;
        item.credit += Number(row.credit) || 0;
        item.rows += 1;
      }
      byDoc.set(key, item);
    }
    const unbalanced = [...byDoc.values()].filter((v) =>
      v.rows < 2 || v.debit <= 0 || Math.abs(v.debit - v.credit) > 0.0001
    ).length;
    const drafts = periodJournals.filter((j) => j.status === 'پیش‌نویس').length;
    const balanceEquation = calculateBalanceSheetEquation(accounts, periodJournals);
    const balanceSheetMismatch = balanceEquation.classifiedLines === 0 || balanceEquation.unclassifiedLines > 0 || Math.abs(balanceEquation.difference) > 0.01 ? 1 : 0;
    const today = getTodayShamsi();
    const dueCheques = cheques.filter((c) => {
      if (c.status === 'پاس شده' || c.status === 'خرج شده') return false;
      const date = normalizeDigitsToAscii(c.dueDate).replace(/-/g, '/');
      const normalizedToday = normalizeDigitsToAscii(today);
      return c.status === 'برگشتی' || (date.length === 10 && date <= normalizedToday);
    }).length;
    const negativeStock = inventory.filter((item) => item.qtyOnHand < 0).length;
    const overReserved = Object.values(availability).filter((item) => item.overReserved > 0).length;
    const pendingInvoices = periodInvoices.filter((inv) =>
      inv.invoiceType === 'sale' && inv.status !== 'ابطال‌شده' &&
      (inv.status === 'پیش‌نویس' || inv.status === 'در انتظار تایید' || inv.status === 'نیازمند اقدام')
    ).length;
    const overdueBalances = periodInvoices.filter((inv) =>
      (inv.invoiceType === 'sale' || inv.invoiceType === 'purchase') &&
      inv.status !== 'ابطال‌شده' && inv.creditAmount > 0 && inv.daysOverdue > 0
    ).length;

    return [
      { id: 'undated-records', title: 'تعیین تاریخ اسناد و فاکتورهای بدون تاریخ', description: 'رکوردهای فاقد تاریخ معتبر خارج از محاسبات سال مالی قرار می‌گیرند و باید تعیین تکلیف شوند.', count: undatedRecords, action: 'بررسی اسناد و فاکتورها', targetTab: 'ledger' as const },
      { id: 'balanced-journals', title: 'کنترل توازن اسناد حسابداری', description: 'اسناد هر شماره باید حداقل دو ردیف و جمع بدهکار و بستانکار برابر داشته باشند.', count: unbalanced, action: 'بررسی اسناد نامتوازن', targetTab: 'ledger' as const },
      { id: 'draft-journals', title: 'تعیین تکلیف اسناد پیش‌نویس', description: 'پیش از بستن دوره، اسناد موقت باید بررسی و قطعی یا اصلاح شوند.', count: drafts, action: 'بررسی اسناد پیش‌نویس', targetTab: 'ledger' as const },
      { id: 'balance-equation', title: 'کنترل معادله ترازنامه', description: balanceEquation.classifiedLines === 0 || balanceEquation.unclassifiedLines > 0 ? `تعداد ردیف‌های طبقه‌بندی‌نشده: ${balanceEquation.unclassifiedLines} · کدینگ حساب‌ها را تکمیل کنید.` : `دارایی‌ها: ${Math.round(balanceEquation.assets)} · بدهی و سرمایه با نتیجه دوره: ${Math.round(balanceEquation.liabilitiesAndEquity)} · اختلاف: ${Math.round(balanceEquation.difference)}`, count: balanceSheetMismatch, action: 'بررسی ترازنامه و طبقه‌بندی حساب‌ها', targetTab: 'reports' as const },
      { id: 'due-cheques', title: 'تعیین تکلیف چک‌های سررسید و برگشتی', description: 'چک‌های سررسیدشده و برگشتی نباید بدون بررسی باقی بمانند.', count: dueCheques, action: 'بررسی چک‌ها', targetTab: 'assets' as const },
      { id: 'negative-stock', title: 'رفع موجودی منفی انبار', description: 'موجودی فیزیکی منفی باید پیش از بستن دوره بررسی و اصلاح شود.', count: negativeStock, action: 'بررسی انبار', targetTab: 'inventory' as const },
      { id: 'over-reserved-stock', title: 'رفع رزرو بیش از موجودی فیزیکی', description: 'رزروهای فعال نباید از موجودی واقعی کالا بیشتر باشند.', count: overReserved, action: 'بررسی رزروهای انبار', targetTab: 'inventory' as const },
      { id: 'pending-sales', title: 'تعیین تکلیف فاکتورهای فروش باز', description: 'فاکتورهای پیش‌نویس، در انتظار تأیید و نیازمند اقدام باید بررسی شوند.', count: pendingInvoices, action: 'بررسی فاکتورها', targetTab: 'invoices' as const },
      { id: 'overdue-balances', title: 'بررسی مطالبات و بدهی‌های سررسید گذشته', description: 'فاکتورهای فروش و خرید با مانده باز و تاریخ سررسید گذشته باید پیگیری شوند.', count: overdueBalances, action: 'بررسی مانده‌های باز و گزارش سنی', targetTab: 'invoices' as const },
    ];
  }, [journals, accounts, invoices, inventory, cheques, availability, fiscalYear]);

  const completedAuto = checkpoints.filter((c) => c.count === 0).length;
  const completedManual = MANUAL_STEPS.filter((s) => Boolean(manualChecked[s.id])).length;
  const total = checkpoints.length + MANUAL_STEPS.length;
  const progress = Math.round(((completedAuto + completedManual) / total) * 100);

  const handlePrintAuditPack = async () => {
    if (!auditPackRef.current || pdfBusy) return;
    setPdfBusy(true);
    try {
      await exportElementToPdf(auditPackRef.current, `hesab-period-close-${fiscalYear}.pdf`, 'portrait');
    } catch {
      window.print();
    } finally {
      setPdfBusy(false);
    }
  };

  const toggleManual = (id: string) => {
    const next = { ...manualChecked, [id]: !manualChecked[id] };
    setManualChecked(next);
    try { window.localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* local sign-off is optional */ }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 backdrop-blur-sm p-3" role="dialog" aria-modal="true" aria-labelledby="period-close-title">
      <div dir="rtl" className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 p-4 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface">
          <div>
            <h2 id="period-close-title" className="font-bold text-base">چک‌لیست بستن ماه و پایان دوره مالی</h2>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">سال مالی {toPersianDigits(fiscalYear)} · کنترل آمادگی پیش از بستن دوره</p>
          </div>
          <button type="button" onClick={onClose} className="w-9 h-9 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container" aria-label="بستن">×</button>
        </div>

        <div ref={auditPackRef} className="p-4 space-y-4 bg-light-surface dark:bg-dark-surface">\n          <div className="text-center border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">\n            <h3 className="font-bold text-base">بسته حسابرسی پایان دوره</h3>\n            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">سال مالی {toPersianDigits(fiscalYear)} · تاریخ تهیه {toPersianDigits(getTodayShamsi())}</p>\n          </div>
          <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-3">
            <div className="flex items-center justify-between text-sm font-bold">
              <span>آمادگی بستن دوره مالی</span><span className="font-mono">{toPersianDigits(progress)}٪</span>
            </div>
            <div className="h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container mt-2 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-2">{toPersianDigits(completedAuto + completedManual)} از {toPersianDigits(total)} کنترل تکمیل شده است.</p>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">کنترل‌های سیستمی زنده</h3>
            {checkpoints.map((item) => (
              <div key={item.id} className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-3 flex items-start gap-3">
                <span className={`mt-0.5 text-lg ${item.count === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>{item.count === 0 ? '✓' : '!'}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{item.title}</p>
                    <span className={`text-xs font-bold whitespace-nowrap ${item.count === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>{item.count === 0 ? 'بدون مورد' : `${toPersianDigits(item.count)} مورد`}</span>
                  </div>
                  <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">{item.description}</p>
                  {onNavigate && <button type="button" onClick={() => { onClose(); onNavigate(item.targetTab); }} className="text-[11px] mt-1 font-semibold text-light-primary dark:text-dark-primary hover:underline">{item.action} ←</button>}
                </div>
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">تأییدهای دستی مسئول دوره</h3>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">این تیک‌ها فقط در همین مرورگر ذخیره می‌شوند؛ با دستگاه دیگر همگام‌سازی نمی‌شوند و جزئیات آن‌ها در رویداد Audit ثبت نمی‌شود. رویداد مستقل «قفل دوره مالی» پس از قفل‌کردن ثبت خواهد شد.</p>
            {MANUAL_STEPS.map((step) => (
              <label key={step.id} className="flex items-start gap-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-3 cursor-pointer">
                <input type="checkbox" checked={Boolean(manualChecked[step.id])} onChange={() => toggleManual(step.id)} className="mt-1 accent-emerald-600" />
                <span><span className="block text-sm font-semibold">{step.title}</span><span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">{step.hint}</span></span>
              </label>
            ))}
          </section>
          <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">{isPeriodLocked ? 'این دوره در همین مرورگر قفل شده است. برای اصلاحات قانونی، نسخه پشتیبان و فرآیند بازگشایی کنترل‌شده لازم است.' : 'قفل دوره فقط پس از تکمیل تمام کنترل‌های سیستمی و تأییدهای دستی فعال می‌شود. این قفل در ذخیره‌سازی محلی همین مرورگر اعمال می‌شود و جایگزین کنترل دسترسی سمت سرور یا نسخه پشتیبان مستقل نیست.'} مقادیر پولی با واحد {currencyUnit === 'IRR' ? 'ریال' : 'تومان'} نمایش داده می‌شوند.</p>
        </div>

        <div className="sticky bottom-0 flex justify-between gap-2 p-3 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface">
          <button type="button" onClick={handlePrintAuditPack} disabled={pdfBusy} className="px-4 py-2 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold disabled:opacity-50">{pdfBusy ? 'در حال تهیه PDF…' : 'چاپ بسته حسابرسی'}</button>
          <div className="flex items-center gap-2">
            {isPeriodLocked ? <span className="px-3 py-2 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold">دوره قفل است</span> : <button type="button" onClick={onLockPeriod} disabled={progress !== 100 || checkpoints.some((item) => item.count > 0)} className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed">قفل دوره مالی</button>}
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-light-primary text-white text-sm font-semibold">بستن پنجره</button>
          </div>
        </div>
      </div>
    </div>
  );
};
