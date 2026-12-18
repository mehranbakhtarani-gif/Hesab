import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  matchesSearchQuery,
  toPersianDigits,
} from '../data/accountingData';
import { downloadCsvFile } from '../data/exportUtils';
import { detectDuplicateJournal } from '../data/enterpriseEngines';
import {
  AccountNode,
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
      className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-16 p-3 sm:p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="جستجوی سریع هوشمند"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-3.5 sm:p-4 flex flex-col gap-3 max-h-[82dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
          <span className="material-symbols-outlined text-light-primary shrink-0">search</span>
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجوی سریع در فاکتورها، اسناد، کالاهای انبار..."
            className="flex-1 min-w-0 bg-transparent outline-none text-[13px]"
          />
          <button type="button" onClick={onClose} className="text-[11px] px-2 py-0.5 rounded bg-light-surface-container shrink-0 cursor-pointer">
            ESC
          </button>
        </div>

        <div className="max-h-[55dvh] sm:max-h-80 overflow-y-auto space-y-3 text-[12px]">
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
                    className="w-full text-right p-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-mono font-bold me-2">{inv.invoiceNumber}</span>
                      {inv.partyName}
                    </span>
                    <span className="font-bold sensitive-money shrink-0">{formatMoney(inv.amount, currencyUnit)}</span>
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
                    className="w-full text-right p-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="min-w-0 truncate">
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
                    className="w-full text-right p-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-mono me-2">{it.sku}</span>
                      {it.name}
                    </span>
                    <span className="tabular-nums shrink-0">{toPersianDigits(it.qtyOnHand)} {it.unit}</span>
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
        className="w-[calc(100vw-1.5rem)] sm:w-full max-w-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low h-full p-4 sm:p-5 shadow-2xl border-s border-light-outline-variant overflow-y-auto flex flex-col gap-3"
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

interface DraftJournalLine {
  id: string;
  accountCode: string;
  accountName: string;
  partyName: string;
  description: string;
  debit: string;
  credit: string;
}

/* 3. New / Edit Compound Journal Entry Modal */
export const NewJournalModal: React.FC<{
  open: boolean;
  prefill?: Partial<JournalEntry> | null;
  editJournal?: JournalEntry | null;
  existingJournals?: JournalEntry[];
  accounts?: AccountNode[];
  onClose: () => void;
  onCreate: (entry: JournalEntry) => void;
  onUpdate?: (entry: JournalEntry) => void;
  nextSeq: number;
}> = ({
  open,
  prefill,
  editJournal = null,
  existingJournals = [],
  accounts = [],
  onClose,
  onCreate,
  onUpdate,
  nextSeq,
}) => {
  const buildLinesFromSource = (src?: Partial<JournalEntry> | null): DraftJournalLine[] => {
    if (src?.lineItems && src.lineItems.length >= 2) {
      return src.lineItems.map((l, idx) => ({
        id: `jl-${idx}-${Date.now()}`,
        accountCode: l.accountCode,
        accountName: l.accountName,
        partyName: l.partyName ?? '',
        description: l.description ?? src.description ?? '',
        debit: String(Math.round(l.debit || 0)),
        credit: String(Math.round(l.credit || 0)),
      }));
    }
    const baseAmt = Math.round(src?.debit || src?.credit || 25_000_000);
    return [
      {
        id: `jl-0-${Date.now()}`,
        accountCode: src?.accountCode ?? '10401',
        accountName: src?.accountName ?? 'حساب‌های دریافتنی تجاری',
        partyName: src?.partyName ?? '',
        description: src?.description ?? '',
        debit: String(baseAmt),
        credit: '0',
      },
      {
        id: `jl-1-${Date.now()}`,
        accountCode: '60101',
        accountName: 'درآمد فروش کالا و خدمات',
        partyName: src?.partyName ?? '',
        description: src?.description ?? '',
        debit: '0',
        credit: String(baseAmt),
      },
    ];
  };

  const [date, setDate] = useState(() => getTodayShamsi());
  const [voucherType, setVoucherType] = useState<VoucherType>('عمومی');
  const [costCenter, setCostCenter] = useState('ستاد مرکزی');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'قطعی' | 'پیش‌نویس'>('پیش‌نویس');
  const [lines, setLines] = useState<DraftJournalLine[]>(() => buildLinesFromSource(null));
  const [activeLineIdx, setActiveLineIdx] = useState(1);
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [balanceNotice, setBalanceNotice] = useState('');
  const firstCodeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const src = editJournal ?? prefill ?? null;
    setDate(src?.date || getTodayShamsi());
    setVoucherType(src?.voucherType ?? 'عمومی');
    setCostCenter(src?.costCenter ?? 'ستاد مرکزی');
    setDescription(src?.description ?? '');
    setStatus(editJournal ? editJournal.status : 'پیش‌نویس');
    setLines(buildLinesFromSource(src));
    setActiveLineIdx(1);
    setError('');
    setConfirmDiscard(false);
    setBalanceNotice('');
  }, [open, editJournal, prefill]);

  const totalDebit = useMemo(
    () => lines.reduce((s, l) => s + Math.max(0, Math.round(Number(l.debit) || 0)), 0),
    [lines]
  );
  const totalCredit = useMemo(
    () => lines.reduce((s, l) => s + Math.max(0, Math.round(Number(l.credit) || 0)), 0),
    [lines]
  );
  const imbalanceDiff = totalDebit - totalCredit;
  const isBalanced = totalDebit > 0 && imbalanceDiff === 0;

  const firstAccCode = lines[0]?.accountCode ?? '10101';
  const dupMatch = useMemo(() => {
    if (editJournal) return null;
    return detectDuplicateJournal(
      {
        date,
        accountCode: firstAccCode,
        debit: totalDebit,
        credit: 0,
        description,
      },
      existingJournals
    );
  }, [editJournal, date, firstAccCode, totalDebit, description, existingJournals]);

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

  const updateLine = (idx: number, patch: Partial<DraftJournalLine>) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const triggerAutoBalance = () => {
    const targetIdx = Math.min(lines.length - 1, Math.max(0, activeLineIdx));
    if (totalDebit === 0 && totalCredit === 0) {
      setLines((prev) =>
        prev.map((l, i) =>
          i === 0 ? { ...l, debit: '25000000', credit: '0' } : i === 1 ? { ...l, debit: '0', credit: '25000000' } : l
        )
      );
      setBalanceNotice('مبلغ پایه ۲۵,۰۰۰,۰۰۰ ریال برای توازن دوطرفه درج شد.');
      return;
    }
    if (imbalanceDiff === 0) {
      setBalanceNotice(
        `سند هم‌اکنون متوازن است (جمع دو طرف: ${toPersianDigits(totalDebit.toLocaleString('en-US'))} ریال).`
      );
      return;
    }
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== targetIdx) return l;
        const curDr = Math.max(0, Math.round(Number(l.debit) || 0));
        const curCr = Math.max(0, Math.round(Number(l.credit) || 0));
        if (imbalanceDiff > 0) {
          // Need more credit
          return { ...l, debit: '0', credit: String(curCr + imbalanceDiff) };
        }
        // Need more debit
        return { ...l, debit: String(curDr + Math.abs(imbalanceDiff)), credit: '0' };
      })
    );
    setBalanceNotice(
      `اختلاف ${toPersianDigits(Math.abs(imbalanceDiff).toLocaleString('en-US'))} ریال در ردیف ${toPersianDigits(targetIdx + 1)} تراز شد (F9 / Alt+B).`
    );
  };

  const submitCore = (keepOpen = false) => {
    if (!description.trim()) {
      setError('شرح کلی سند روزنامه الزامی است.');
      return;
    }
    const cleanLines = lines
      .map((l) => ({
        accountCode: l.accountCode.trim(),
        accountName: l.accountName.trim() || `حساب ${l.accountCode.trim()}`,
        partyName: l.partyName.trim() || undefined,
        description: l.description.trim() || description.trim(),
        debit: Math.max(0, Math.round(Number(l.debit) || 0)),
        credit: Math.max(0, Math.round(Number(l.credit) || 0)),
      }))
      .filter((l) => l.accountCode.length > 0 && (l.debit > 0 || l.credit > 0));

    if (cleanLines.length < 2) {
      setError('سند حسابداری باید حداقل ۲ آرتیکل معتبر (بدهکار و بستانکار) داشته باشد.');
      return;
    }
    const sumDr = cleanLines.reduce((s, l) => s + l.debit, 0);
    const sumCr = cleanLines.reduce((s, l) => s + l.credit, 0);
    if (sumDr <= 0 || sumDr !== sumCr) {
      setError(
        `سند نامتوازن است! اختلاف بدهکار و بستانکار: ${toPersianDigits(Math.abs(sumDr - sumCr).toLocaleString('en-US'))} ریال (از کلید F9 برای تراز خودکار استفاده کنید).`
      );
      return;
    }

    if (editJournal && onUpdate) {
      onUpdate({
        ...editJournal,
        date: date.trim() || editJournal.date,
        description: description.trim(),
        accountCode: cleanLines[0].accountCode,
        accountName: cleanLines[0].accountName,
        partyName: cleanLines[0].partyName ?? editJournal.partyName,
        costCenter,
        voucherType,
        debit: sumDr,
        credit: sumCr,
        status,
        lineItems: cleanLines,
      });
      setError('');
      setConfirmDiscard(false);
      onClose();
      return;
    }

    const docNum = `DOC-1404-0${528 + nextSeq}`;
    onCreate({
      id: `j-${Date.now()}`,
      docNumber: docNum,
      date: date.trim() || getTodayShamsi(),
      description: description.trim(),
      accountCode: cleanLines[0].accountCode,
      accountName: cleanLines[0].accountName,
      partyName: cleanLines[0].partyName,
      costCenter,
      voucherType,
      debit: sumDr,
      credit: sumCr,
      status,
      reference: `REF-${nextSeq}`,
      lineItems: cleanLines,
    });
    setDescription('');
    setLines(buildLinesFromSource(null));
    setError('');
    setConfirmDiscard(false);
    setBalanceNotice(keepOpen ? `سند ${docNum} ثبت شد — آماده ورود سند بعدی.` : '');
    if (keepOpen) {
      window.setTimeout(() => firstCodeInputRef.current?.focus(), 30);
    } else {
      onClose();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitCore(false);
  };

  const handleModalKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'F9' || (e.altKey && e.key.toLowerCase() === 'b')) {
      e.preventDefault();
      e.stopPropagation();
      triggerAutoBalance();
    } else if (e.altKey && e.key === 'Enter' && !editJournal) {
      e.preventDefault();
      e.stopPropagation();
      submitCore(true);
    } else if (e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      submitCore(false);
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
        className="w-full max-w-4xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 text-[12px] max-h-[92dvh] overflow-y-auto shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
          <div className="min-w-0">
            <h2 className="font-title text-[15px] font-bold">
              {editJournal
                ? `ویرایش سند مرکب ${editJournal.docNumber}`
                : 'ثبت سند حسابداری مرکب (N آرتیکل متوازن)'}
            </h2>
            <span className="text-[10.5px] text-light-on-surface-variant">
              توازن هوشمند: <kbd dir="ltr" className="font-mono">F9</kbd> · ذخیره: <kbd dir="ltr" className="font-mono">Alt+S</kbd>
              {!editJournal ? (
                <>
                  {' '}· ثبت و بعدی: <kbd dir="ltr" className="font-mono">Alt+Enter</kbd>
                </>
              ) : null}
            </span>
          </div>
          <button type="button" onClick={requestClose} className="cursor-pointer shrink-0">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <datalist id="journal-accounts-list">
          {accounts.map((acc) => (
            <option key={acc.code} value={acc.code}>
              {acc.title} ({acc.group})
            </option>
          ))}
        </datalist>

        {confirmDiscard && (
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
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

        {error && <div className="p-2.5 rounded-lg bg-light-error-container text-light-on-error-container font-semibold">{error}</div>}
        {balanceNotice && <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold">{balanceNotice}</div>}
        {dupMatch && (
          <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px]">
            ⚠️ هشدار ثبت تکراری: سندی با همین تاریخ، حساب ({dupMatch.accountCode}) و مبلغ مشابه در شماره{' '}
            <strong className="font-mono">{dupMatch.docNumber}</strong> ثبت شده است.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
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
          <label className="flex flex-col gap-1">
            <span className="font-semibold">وضعیت ثبت</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as 'قطعی' | 'پیش‌نویس')} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <option value="پیش‌نویس">پیش‌نویس (نیازمند بررسی)</option>
              <option value="قطعی">سند قطعی</option>
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-semibold">شرح کلی سند روزنامه *</span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="شرح کامل رویداد مالی (مثلاً: ثبت هزینه اجاره و کرایه حمل با مالیات ارزش افزوده)..."
            className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
          />
        </label>

        {/* Compound Lines Table */}
        <div className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 p-2.5 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[12px]">ردیف‌های آرتیکل سند ({toPersianDigits(lines.length)} سطر)</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                  isBalanced
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                }`}
              >
                {isBalanced
                  ? 'تراز دوبل برقرار است'
                  : `اختلاف تراز: ${toPersianDigits(Math.abs(imbalanceDiff).toLocaleString('en-US'))} ریال`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setLines((prev) => [
                  ...prev,
                  {
                    id: `jl-${Date.now()}-${prev.length}`,
                    accountCode: '',
                    accountName: '',
                    partyName: '',
                    description: description.trim(),
                    debit: '0',
                    credit: '0',
                  },
                ]);
                setActiveLineIdx(lines.length);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">add</span>
              افزودن آرتیکل
            </button>
          </div>

          <div className="overflow-x-auto max-h-64">
            <table className="w-full min-w-[680px] text-right border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-1.5 px-1.5 w-8">#</th>
                  <th className="py-1.5 px-1.5 w-24">کد حساب</th>
                  <th className="py-1.5 px-1.5">عنوان حساب کل / معین</th>
                  <th className="py-1.5 px-1.5">شرح سطر</th>
                  <th className="py-1.5 px-1.5 w-32">بدهکار (ریال)</th>
                  <th className="py-1.5 px-1.5 w-32">بستانکار (ریال)</th>
                  <th className="py-1.5 px-1 w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60">
                {lines.map((line, idx) => (
                  <tr
                    key={line.id}
                    onFocus={() => setActiveLineIdx(idx)}
                    className={activeLineIdx === idx ? 'bg-light-surface-container-low/60 dark:bg-dark-surface-container/60' : ''}
                  >
                    <td className="py-1.5 px-1.5 font-mono text-center">{toPersianDigits(idx + 1)}</td>
                    <td className="py-1.5 px-1.5">
                      <input
                        ref={idx === 0 ? firstCodeInputRef : undefined}
                        type="text"
                        list="journal-accounts-list"
                        value={line.accountCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          const found = accounts.find((a) => a.code === code.trim());
                          updateLine(idx, {
                            accountCode: code,
                            accountName: found ? found.title : line.accountName,
                          });
                        }}
                        placeholder="۱۰۱۰۱"
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        value={line.accountName}
                        onChange={(e) => updateLine(idx, { accountName: e.target.value })}
                        placeholder="عنوان حساب..."
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        value={line.description}
                        onChange={(e) => updateLine(idx, { description: e.target.value })}
                        placeholder="شرح ردیف..."
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="number"
                        min={0}
                        value={line.debit}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateLine(idx, {
                            debit: val,
                            credit: Number(val) > 0 ? '0' : line.credit,
                          });
                        }}
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-end"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="number"
                        min={0}
                        value={line.credit}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateLine(idx, {
                            credit: val,
                            debit: Number(val) > 0 ? '0' : line.debit,
                          });
                        }}
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-end"
                      />
                    </td>
                    <td className="py-1.5 px-1 text-center">
                      <button
                        type="button"
                        disabled={lines.length <= 2}
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 rounded text-rose-600 hover:bg-rose-500/15 disabled:opacity-30 cursor-pointer"
                        title="حذف سطر"
                      >
                        <span className="material-symbols-outlined text-[15px]">delete</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-light-outline-variant font-bold bg-light-surface-container/60 dark:bg-dark-surface-container/70">
                  <td colSpan={4} className="py-1.5 px-2">
                    جمع کل بدهکار و بستانکار سند
                  </td>
                  <td className="py-1.5 px-2 text-end font-mono tabular-nums">
                    {toPersianDigits(totalDebit.toLocaleString('en-US'))}
                  </td>
                  <td className="py-1.5 px-2 text-end font-mono tabular-nums">
                    {toPersianDigits(totalCredit.toLocaleString('en-US'))}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <button
            type="button"
            onClick={triggerAutoBalance}
            className="px-3 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-semibold cursor-pointer"
          >
            توازن خودکار روی ردیف فعال (F9)
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={requestClose} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">
              انصراف
            </button>
            {!editJournal && (
              <button
                type="button"
                disabled={!isBalanced}
                onClick={() => submitCore(true)}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
              >
                ثبت و سند بعدی (Alt+Enter)
              </button>
            )}
            <button
              type="submit"
              disabled={!isBalanced}
              className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-50 cursor-pointer"
            >
              {editJournal ? 'ذخیره تغییرات سند' : 'ثبت سند مرکب'}
            </button>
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

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto"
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
            <input type="text" value={txBank} onChange={(e) => setTxBank(e.target.value)} placeholder="نام بانک" className="w-full sm:w-28 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
            <input type="text" value={txDesc} onChange={(e) => setTxDesc(e.target.value)} placeholder="شرح گردش بانکی..." className="flex-1 min-w-[140px] px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
            <input type="number" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} className="w-full sm:w-28 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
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
            <div key={bt.id} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold">{bt.description}</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  {bt.bankName} · {bt.date} · {bt.type}
                </div>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-2 sm:gap-3 shrink-0">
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
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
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
              <div className="flex flex-wrap justify-between gap-1 text-[11px] text-light-on-surface-variant mb-1">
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
      className="fixed bottom-36 md:bottom-20 start-3 sm:start-5 z-[60] w-[calc(100vw-1.5rem)] max-w-72 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 flex flex-col gap-2.5 no-print"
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (requiredPin && pinInput !== requiredPin) {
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
