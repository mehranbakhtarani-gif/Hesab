import React, { useMemo, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  matchesSearchQuery,
  toPersianDigits,
} from '../data/accountingData';
import { downloadCsvFile } from '../data/exportUtils';
import { verifySessionPin } from '../data/sessionPin';
import { detectDuplicateJournal, parseBankSmsText } from '../data/enterpriseEngines';
import {
  AuditLogEntry,
  BankTransaction,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  VoucherType,
} from '../types';

/* 1. Quick Search Modal (Ctrl/Cmd + K) */
export const QuickSearchModal: React.FC<{
  open: boolean;
  onClose: () => void;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  currencyUnit: CurrencyUnit;
  onJumpTab: (tab: NavTab) => void;
  onSelectInvoice: (inv: InvoiceRecord) => void;
}> = ({
  open,
  onClose,
  journals,
  invoices,
  inventory,
  currencyUnit,
  onJumpTab,
  onSelectInvoice,
}) => {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim();
    const matchedInvoices = invoices
      .filter((i) => !q || matchesSearchQuery(`${i.invoiceNumber} ${i.partyName} ${i.warehouse}`, q))
      .slice(0, 4);
    const matchedJournals = journals
      .filter((j) => !q || matchesSearchQuery(`${j.docNumber} ${j.description} ${j.accountName}`, q))
      .slice(0, 4);
    const matchedItems = inventory
      .filter((k) => !q || matchesSearchQuery(`${k.sku} ${k.name} ${k.lotNumber}`, q))
      .slice(0, 3);
    return { matchedInvoices, matchedJournals, matchedItems };
  }, [query, invoices, journals, inventory]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="جستجوی سریع هوشمند"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 flex flex-col gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
          <span className="material-symbols-outlined text-light-primary">search</span>
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجوی سریع در فاکتورها، اسناد، کالاهای انبار..."
            className="flex-1 bg-transparent outline-none text-[13px]"
          />
          <button type="button" onClick={onClose} className="text-[11px] px-2 py-0.5 rounded bg-light-surface-container cursor-pointer">
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto space-y-3 text-[12px]">
          {results.matchedInvoices.length > 0 && (
            <div>
              <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">فاکتورها</div>
              <div className="space-y-1">
                {results.matchedInvoices.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => {
                      onSelectInvoice(inv);
                      onClose();
                    }}
                    className="w-full text-right p-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between cursor-pointer"
                  >
                    <span>
                      <span className="font-mono font-bold me-2">{inv.invoiceNumber}</span>
                      {inv.partyName}
                    </span>
                    <span className="font-bold sensitive-money">{formatMoney(inv.amount, currencyUnit)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.matchedJournals.length > 0 && (
            <div>
              <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">اسناد حسابداری</div>
              <div className="space-y-1">
                {results.matchedJournals.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => {
                      onJumpTab('ledger');
                      onClose();
                    }}
                    className="w-full text-right p-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between cursor-pointer"
                  >
                    <span className="truncate">
                      <span className="font-mono font-bold me-2">{j.docNumber}</span>
                      {j.description}
                    </span>
                    <span className="text-[11px] text-light-on-surface-variant shrink-0">{j.date}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.matchedItems.length > 0 && (
            <div>
              <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">کالاهای انبار FIFO</div>
              <div className="space-y-1">
                {results.matchedItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      onJumpTab('inventory');
                      onClose();
                    }}
                    className="w-full text-right p-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between cursor-pointer"
                  >
                    <span>
                      <span className="font-mono me-2">{it.sku}</span>
                      {it.name}
                    </span>
                    <span className="tabular-nums">{toPersianDigits(it.qtyOnHand)} {it.unit}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* 2. Account Ledger Drawer */
export const AccountDrawer: React.FC<{
  account: { code: string; title: string } | null;
  journals: JournalEntry[];
  currencyUnit: CurrencyUnit;
  onClose: () => void;
}> = ({ account, journals, currencyUnit, onClose }) => {
  if (!account) return null;
  const related = journals.filter(
    (j) =>
      j.accountCode.includes(account.code.slice(0, 3)) ||
      (j.lineItems ?? []).some((l) => l.accountCode.includes(account.code.slice(0, 3)))
  );
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-xs no-print"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low h-full p-5 shadow-2xl border-s border-light-outline-variant overflow-y-auto flex flex-col gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-3">
          <div>
            <h2 className="font-title text-[15px] font-bold">{account.title}</h2>
            <span className="font-mono text-[11px] text-light-on-surface-variant">{account.code}</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <div className="space-y-2 text-[12px]">
          {related.length === 0 ? (
            <p className="text-light-on-surface-variant">گردشی در این سرفصل یافت نشد.</p>
          ) : (
            related.map((j) => (
              <div key={j.id} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <div className="flex justify-between font-mono text-[11px] mb-1">
                  <span className="font-bold">{j.docNumber}</span>
                  <span>{j.date}</span>
                </div>
                <div className="text-[11.5px] mb-1">{j.description}</div>
                <div className="font-bold tabular-nums sensitive-money">
                  {j.debit > 0
                    ? `بدهکار: ${formatMoney(j.debit, currencyUnit)}`
                    : `بستانکار: ${formatMoney(j.credit, currencyUnit)}`}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};

/* 3. New Journal Entry Modal */
export const NewJournalModal: React.FC<{
  open: boolean;
  prefill?: Partial<JournalEntry> | null;
  existingJournals?: JournalEntry[];
  onClose: () => void;
  onCreate: (entry: JournalEntry) => void;
  nextSeq: number;
}> = ({ open, prefill, existingJournals = [], onClose, onCreate, nextSeq }) => {
  const [date, setDate] = useState(() => prefill?.date || getTodayShamsi());
  const [voucherType, setVoucherType] = useState<VoucherType>(prefill?.voucherType ?? 'عمومی');
  const [costCenter, setCostCenter] = useState(prefill?.costCenter ?? 'ستاد مرکزی');
  const [debitCode, setDebitCode] = useState(prefill?.accountCode ?? '10401');
  const [debitName, setDebitName] = useState(prefill?.accountName ?? 'حساب‌های دریافتنی تجاری');
  const [creditCode, setCreditCode] = useState('60101');
  const [creditName, setCreditName] = useState('درآمد فروش کالا و خدمات');
  const [description, setDescription] = useState(prefill?.description ?? '');
  const [amount, setAmount] = useState(String(prefill?.debit || 25_000_000));
  const [status, setStatus] = useState<'قطعی' | 'پیش‌نویس'>('پیش‌نویس');
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [balanceNotice, setBalanceNotice] = useState('');

  const dupMatch = useMemo(
    () =>
      detectDuplicateJournal(
        {
          date,
          accountCode: debitCode,
          debit: Number(amount) || 0,
          credit: 0,
          description,
        },
        existingJournals
      ),
    [date, debitCode, amount, description, existingJournals]
  );

  if (!open) return null;

  const isDirty = Boolean(description.trim());

  const requestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  const triggerAutoBalance = () => {
    const cleanAmt = Math.max(1000, Math.round(Number(amount) || 25_000_000));
    setAmount(String(cleanAmt));
    setBalanceNotice(`توازن دوبل به مبلغ ${toPersianDigits(cleanAmt.toLocaleString('en-US'))} ریال در دو طرف بدهکار و بستانکار برقرار شد (F9 / Alt+B).`);
  };

  const submitCore = () => {
    const numAmt = Number(amount);
    if (!description.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
      setError('شرح سند و مبلغ معتبر (بزرگتر از صفر) الزامی است.');
      return;
    }
    const docNum = `DOC-1404-0${528 + nextSeq}`;
    onCreate({
      id: `j-${Date.now()}`,
      docNumber: docNum,
      date: date.trim() || getTodayShamsi(),
      description: description.trim(),
      accountCode: debitCode,
      accountName: debitName,
      costCenter,
      voucherType,
      debit: numAmt,
      credit: 0,
      status,
      reference: `REF-${nextSeq}`,
      lineItems: [
        { accountCode: debitCode, accountName: debitName, description: description.trim(), debit: numAmt, credit: 0 },
        { accountCode: creditCode, accountName: creditName, description: description.trim(), debit: 0, credit: numAmt },
      ],
    });
    setDescription('');
    setError('');
    setConfirmDiscard(false);
    setBalanceNotice('');
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitCore();
  };

  const handleModalKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'F9' || (e.altKey && e.key.toLowerCase() === 'b')) {
      e.preventDefault();
      e.stopPropagation();
      triggerAutoBalance();
    } else if (e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      submitCore();
    } else if (
      e.key === 'Enter' &&
      !(e.target instanceof HTMLTextAreaElement) &&
      !(e.target instanceof HTMLButtonElement)
    ) {
      e.preventDefault();
      const focusables = Array.from(
        e.currentTarget.querySelectorAll<HTMLElement>('input, select, textarea, button[type="submit"]')
      ).filter((el) => !el.hasAttribute('disabled'));
      const idx = focusables.indexOf(e.target as HTMLElement);
      if (idx >= 0 && idx < focusables.length - 1) {
        focusables[idx + 1].focus();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      onClick={requestClose}
    >
      <form
        onSubmit={handleSubmit}
        onKeyDown={handleModalKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]"
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <div>
            <h2 className="font-title text-[15px] font-bold">ثبت سند حسابداری متوازن (دوبل)</h2>
            <span className="text-[10.5px] text-light-on-surface-variant">
              توازن سریع: <kbd dir="ltr" className="font-mono">F9</kbd> / <kbd dir="ltr" className="font-mono">Alt+B</kbd> · ذخیره: <kbd dir="ltr" className="font-mono">Alt+S</kbd>
            </span>
          </div>
          <button type="button" onClick={requestClose} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {confirmDiscard && (
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2 text-[11.5px]">
            <span className="font-bold">تغییرات سند ذخیره نشده است. آیا مطمئن به بستن فرم هستید؟</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setConfirmDiscard(false)} className="px-2.5 py-1 rounded bg-light-surface-container cursor-pointer">
                ادامه ویرایش
              </button>
              <button type="button" onClick={() => { setConfirmDiscard(false); onClose(); }} className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer">
                بستن بدون ذخیره
              </button>
            </div>
          </div>
        )}

        {error && <div className="p-2 rounded bg-light-error-container text-light-on-error-container">{error}</div>}
        {balanceNotice && <div className="p-2 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold">{balanceNotice}</div>}
        {dupMatch && (
          <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px]">
            ⚠️ هشدار ثبت تکراری: سندی با همین تاریخ، حساب ({dupMatch.accountCode}) و مبلغ مشابه در شماره{' '}
            <strong className="font-mono">{dupMatch.docNumber}</strong> ثبت شده است.
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">تاریخ سند</span>
            <input type="text" value={date} onChange={(e) => setDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">نوع سند</span>
            <select value={voucherType} onChange={(e) => setVoucherType(e.target.value as VoucherType)} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              {['عمومی', 'فروش', 'خرید', 'خزانه‌داری', 'حقوق', 'استهلاک'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">مرکز هزینه</span>
            <input type="text" value={costCenter} onChange={(e) => setCostCenter(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">حساب بدهکار (کد و نام)</span>
            <input type="text" value={debitCode} onChange={(e) => setDebitCode(e.target.value)} className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono mb-1" />
            <input type="text" value={debitName} onChange={(e) => setDebitName(e.target.value)} className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">حساب بستانکار (کد و نام)</span>
            <input type="text" value={creditCode} onChange={(e) => setCreditCode(e.target.value)} className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono mb-1" />
            <input type="text" value={creditName} onChange={(e) => setCreditName(e.target.value)} className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">مبلغ متوازن (ریال)</span>
            <input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">وضعیت ثبت</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as 'قطعی' | 'پیش‌نویس')} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <option value="پیش‌نویس">پیش‌نویس (نیازمند بررسی)</option>
              <option value="قطعی">سند قطعی</option>
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">شرح سند روزنامه *</span>
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="شرح کامل رویداد مالی..." className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <button type="button" onClick={triggerAutoBalance} className="px-3 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-semibold cursor-pointer">
            توازن خودکار (F9)
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={requestClose} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
            <button type="submit" className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">ثبت سند دوبل</button>
          </div>
        </div>
      </form>
    </div>
  );
};

/* 4. Bank Reconciliation Modal */
export const BankReconcileModal: React.FC<{
  open: boolean;
  transactions: BankTransaction[];
  currencyUnit: CurrencyUnit;
  onReconcile: (id: string) => void;
  onAddBankTx?: (tx: BankTransaction) => void;
  onClose: () => void;
}> = ({ open, transactions, currencyUnit, onReconcile, onAddBankTx, onClose }) => {
  const [txBank, setTxBank] = useState('بانک ملت');
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('25000000');
  const [txType, setTxType] = useState<'واریز' | 'برداشت'>('واریز');
  const [bankSmsText, setBankSmsText] = useState('');
  const parsedBankSms = useMemo(() => (bankSmsText.trim() ? parseBankSmsText(bankSmsText) : null), [bankSmsText]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <h2 className="font-title text-[15px] font-bold">تطبیق صورتحساب بانکی و خزانه</h2>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        {onAddBankTx && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!parsedBankSms || parsedBankSms.amountIrr <= 0) return;
              onAddBankTx({
                id: `btx-sms-${Date.now()}`,
                date: parsedBankSms.date,
                bankName: parsedBankSms.bankName,
                description: parsedBankSms.description,
                amount: parsedBankSms.amountIrr,
                type: parsedBankSms.kind,
                reconciled: false,
              });
              setBankSmsText('');
            }}
            className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-2"
            aria-label="تبدیل هوشمند پیامک بانکی به سند خزانه‌داری"
          >
            <div className="font-title text-[12px] font-bold">تبدیل هوشمند پیامک بانکی به سند خزانه‌داری</div>
            <textarea
              value={bankSmsText}
              onChange={(e) => setBankSmsText(e.target.value)}
              rows={3}
              placeholder="متن کامل پیامک واریز یا برداشت بانکی را اینجا جای‌گذاری کنید..."
              className="w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container-low px-3 py-2 text-[12px] outline-none focus:ring-2 focus:ring-primary/30"
              aria-label="متن پیامک بانکی"
            />
            {bankSmsText.trim() && (
              <div className="rounded-lg border border-light-outline-variant bg-white/70 dark:bg-dark-surface-container-low p-2 text-[11px]">
                {parsedBankSms ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>{parsedBankSms.bankName}</span>
                    <span>{parsedBankSms.kind}</span>
                    <span className="font-semibold tabular-nums">{formatMoney(parsedBankSms.amountIrr, currencyUnit)}</span>
                    <span>{toPersianDigits(parsedBankSms.date)}</span>
                    <span>پیگیری: {toPersianDigits(parsedBankSms.refCode)}</span>
                  </div>
                ) : (
                  <span className="text-amber-700 dark:text-amber-300">اطلاعات قابل استخراج از پیامک پیدا نشد.</span>
                )}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!parsedBankSms || parsedBankSms.amountIrr <= 0}
                className="px-3 py-2 rounded-lg bg-primary text-white text-[11px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ثبت تراکنش استخراج‌شده
              </button>
            </div>
          </form>
        )}
        {onAddBankTx && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const amt = Number(txAmount) || 0;
              if (!txDesc.trim() || amt <= 0) return;
              onAddBankTx({
                id: `btx-${Date.now()}`,
                date: getTodayShamsi(),
                bankName: txBank,
                description: txDesc.trim(),
                amount: amt,
                type: txType,
                reconciled: false,
              });
              setTxDesc('');
            }}
            className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-wrap gap-2 text-[11px]"
          >
            <input type="text" value={txBank} onChange={(e) => setTxBank(e.target.value)} placeholder="نام بانک" className="w-full sm:w-28 min-w-0 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
            <input type="text" value={txDesc} onChange={(e) => setTxDesc(e.target.value)} placeholder="شرح گردش بانکی..." className="flex-1 min-w-0 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
            <input type="number" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} className="w-full sm:w-28 min-w-0 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
            <select value={txType} onChange={(e) => setTxType(e.target.value as 'واریز' | 'برداشت')} className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
              <option value="واریز">واریز</option>
              <option value="برداشت">برداشت</option>
            </select>
            <button type="submit" className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer">
              + افزودن گردش بانکی
            </button>
          </form>
        )}
        <div className="space-y-2 text-[12px]">
          {transactions.map((bt) => (
            <div key={bt.id} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex items-center justify-between gap-2">
              <div>
                <div className="font-bold">{bt.description}</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  {bt.bankName} · {bt.date} · {bt.type}
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-bold tabular-nums sensitive-money">{formatMoney(bt.amount, currencyUnit)}</span>
                {bt.reconciled ? (
                  <span className="px-2 py-1 rounded bg-success-container text-on-success-container text-[11px] font-semibold">
                    تطبیق‌شده ({bt.matchedDocNumber})
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onReconcile(bt.id)}
                    className="px-2.5 py-1 rounded bg-light-primary text-white text-[11px] font-semibold cursor-pointer"
                  >
                    تطبیق خودکار
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 5. Audit Log Modal */
export const AuditLogModal: React.FC<{
  open: boolean;
  logs: AuditLogEntry[];
  onClose: () => void;
}> = ({ open, logs, onClose }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <h2 className="font-title text-[15px] font-bold">تاریخچه تغییرات و لاگ ممیزی (Audit Trail)</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  'billion-audit-log.csv',
                  ['زمان', 'کاربر', 'نقش', 'بخش', 'عملیات', 'جزئیات'],
                  logs.map((l) => [l.timestamp, l.user, l.role, l.module, l.action, l.details])
                )
              }
              className="px-2.5 py-1 rounded-lg bg-light-surface-container text-[11px] font-semibold cursor-pointer"
            >
              خروجی CSV
            </button>
            <button type="button" onClick={onClose} className="cursor-pointer">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>
        <div className="space-y-2 text-[12px]">
          {logs.map((l) => (
            <div key={l.id} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <div className="flex justify-between text-[11px] text-light-on-surface-variant mb-1">
                <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
                  {l.user} ({l.role}) · {l.action}
                </span>
                <span dir="ltr">{l.timestamp}</span>
              </div>
              <div className="text-[11.5px]">{l.details}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 6. Floating Quick Accounting Calculator (Alt+C) */
export const CalculatorModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const [expr, setExpr] = useState('');
  const [history, setHistory] = useState<string[]>([]);

  if (!open) return null;

  const evaluate = () => {
    const cleaned = expr.replace(/[^0-9+\-*/().\s]/g, '');
    if (!cleaned) return;
    try {
      const fn = new Function(`return (${cleaned})`);
      const res = Number(fn());
      if (Number.isFinite(res)) {
        const formatted = toPersianDigits(res.toLocaleString('en-US'));
        setHistory((prev) => [`${expr} = ${formatted}`, ...prev.slice(0, 5)]);
        setExpr(String(res));
      }
    } catch {
      // ignore syntax error
    }
  };

  return (
    <div
      className="fixed bottom-4 start-4 z-50 w-72 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 flex flex-col gap-2.5 no-print"
      role="dialog"
      aria-label="ماشین حساب حسابداری"
    >
      <div className="flex items-center justify-between">
        <span className="font-title text-[13px] font-bold">ماشین‌حساب سریع حسابداری</span>
        <button type="button" onClick={onClose} className="cursor-pointer">
          <span className="material-symbols-outlined text-[17px]">close</span>
        </button>
      </div>
      <input
        type="text"
        dir="ltr"
        value={expr}
        onChange={(e) => setExpr(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') evaluate();
        }}
        placeholder="e.g. 85000000 * 1.1"
        className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[13px]"
      />
      <div className="grid grid-cols-4 gap-1 text-[12px] font-mono">
        {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', 'C', '+'].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => (k === 'C' ? setExpr('') : setExpr((prev) => prev + k))}
            className="py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-primary/15 cursor-pointer"
          >
            {k}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={evaluate}
        className="w-full py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
      >
        محاسبه (=)
      </button>
      {history.length > 0 && (
        <div className="border-t border-light-outline-variant pt-1.5 text-[11px] font-mono space-y-0.5 text-light-on-surface-variant" dir="ltr">
          {history.map((h, i) => (
            <div key={i} className="truncate">{h}</div>
          ))}
        </div>
      )}
    </div>
  );
};

/* 7. Session Lock Modal */
export const SessionLockModal: React.FC<{
  locked: boolean;
  requiredPin: string;
  userName: string;
  onUnlock: () => void;
}> = ({ locked, requiredPin, userName, onUnlock }) => {
  const [pinInput, setPinInput] = useState('');
  const [err, setErr] = useState('');

  if (!locked) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requiredPin && !(await verifySessionPin(pinInput, requiredPin))) {
      setErr('رمز PIN اشتباه است.');
      return;
    }
    setPinInput('');
    setErr('');
    onUnlock();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md no-print">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-6 text-center flex flex-col gap-3 shadow-2xl"
      >
        <span className="material-symbols-outlined text-[40px] text-light-primary mx-auto">lock</span>
        <h2 className="font-title text-[16px] font-bold">جلسه کاری قفل شده است</h2>
        <p className="text-[12px] text-light-on-surface-variant">
          کاربر فعال: {userName}
        </p>
        {requiredPin && (
          <input
            type="password"
            dir="ltr"
            autoFocus
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="رمز PIN را وارد کنید..."
            className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-center"
          />
        )}
        {err && <div className="text-[11px] text-light-primary font-semibold">{err}</div>}
        <button type="submit" className="py-2 rounded-xl bg-light-primary text-white text-[13px] font-semibold cursor-pointer">
          بازگشایی جلسه
        </button>
      </form>
    </div>
  );
};
