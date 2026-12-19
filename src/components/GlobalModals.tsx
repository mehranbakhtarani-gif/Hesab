import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  matchesSearchQuery,
  toPersianDigits,
} from '../data/accountingData';
import {
  hashOperatorPin,
  matchBankTransactionsToLedger,
  parseBankStatementRows,
} from '../data/accountingCore';
import { downloadCsvFile, parseSpreadsheetOrCsvRows } from '../data/exportUtils';
import { detectDuplicateJournal } from '../data/enterpriseEngines';
import {
  AccountNode,
  AuditLogEntry,
  BankTransaction,
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  RbacOperatorRecord,
  VoucherType,
} from '../types';

/* 1. Quick Search Modal (Ctrl/Cmd + K) */
const QUICK_MODULE_SHORTCUTS: { tab: NavTab; label: string; keywords: string; icon: string }[] = [
  { tab: 'overview', label: 'نمای کلی و داشبورد', keywords: 'داشبورد خانه اصلی نقدینگی ریسک', icon: 'dashboard' },
  { tab: 'ledger', label: 'دفتر روزنامه و اسناد', keywords: 'سند حسابداری معین تراز کل', icon: 'receipt_long' },
  { tab: 'invoices', label: 'فاکتورهای فروش و خرید', keywords: 'فاکتور فروش خرید پیش‌فاکتور مودیان گمرک', icon: 'description' },
  { tab: 'inventory', label: 'انبار و موجودی FIFO', keywords: 'کالا موجودی کاردکس لات بارکد انبار', icon: 'inventory_2' },
  { tab: 'assets', label: 'چک، خزانه و دارایی ثابت', keywords: 'چک صیادی بانک استهلاک اموال صندوق', icon: 'account_balance' },
  { tab: 'parties', label: 'طرف‌حساب‌ها و مشتریان', keywords: 'مشتری تامین‌کننده واسطه کمیسیون بدهکار بستانکار', icon: 'groups' },
  { tab: 'reports', label: 'گزارش‌های مالی و ترازنامه', keywords: 'گزارش سود زیان تراز آزمایشی مالیات فصلی', icon: 'bar_chart' },
  { tab: 'audit', label: 'ممیزی و کنترل داخلی', keywords: 'کنترل داخلی مغایرت حسابرسی سلامت تراز', icon: 'fact_check' },
  { tab: 'accounts', label: 'کدینگ سرفصل حساب‌ها', keywords: 'کدینگ گروه کل معین تفصیلی', icon: 'account_tree' },
];

function highlightSearchMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bh-highlight">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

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
  const [activeIndex, setActiveIndex] = useState(0);

  const results = useMemo(() => {
    const q = query.trim();
    const matchedModules = QUICK_MODULE_SHORTCUTS.filter(
      (m) => !q || matchesSearchQuery(`${m.label} ${m.keywords}`, q)
    ).slice(0, q ? 4 : 5);
    const matchedInvoices = invoices
      .filter((i) => !q || matchesSearchQuery(`${i.invoiceNumber} ${i.partyName} ${i.warehouse}`, q))
      .slice(0, 4);
    const matchedJournals = journals
      .filter((j) => !q || matchesSearchQuery(`${j.docNumber} ${j.description} ${j.accountName}`, q))
      .slice(0, 4);
    const matchedItems = inventory
      .filter((k) => !q || matchesSearchQuery(`${k.sku} ${k.name} ${k.lotNumber}`, q))
      .slice(0, 3);
    return { matchedModules, matchedInvoices, matchedJournals, matchedItems };
  }, [query, invoices, journals, inventory]);

  const flatActions = useMemo(() => {
    const list: { key: string; run: () => void }[] = [];
    results.matchedModules.forEach((m) =>
      list.push({ key: `mod-${m.tab}`, run: () => { onJumpTab(m.tab); onClose(); } })
    );
    results.matchedInvoices.forEach((inv) =>
      list.push({ key: `inv-${inv.id}`, run: () => { onSelectInvoice(inv); onClose(); } })
    );
    results.matchedJournals.forEach((j) =>
      list.push({ key: `jr-${j.id}`, run: () => { onJumpTab('ledger'); onClose(); } })
    );
    results.matchedItems.forEach((it) =>
      list.push({ key: `it-${it.id}`, run: () => { onJumpTab('inventory'); onClose(); } })
    );
    return list;
  }, [results, onJumpTab, onSelectInvoice, onClose]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  if (!open) return null;

  const modOffset = 0;
  const invOffset = modOffset + results.matchedModules.length;
  const jrOffset = invOffset + results.matchedInvoices.length;
  const itOffset = jrOffset + results.matchedJournals.length;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatActions.length > 0) setActiveIndex((i) => (i + 1) % flatActions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatActions.length > 0) setActiveIndex((i) => (i - 1 + flatActions.length) % flatActions.length);
    } else if (e.key === 'Enter' && flatActions[activeIndex]) {
      e.preventDefault();
      flatActions[activeIndex].run();
    }
  };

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
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
          <span className="material-symbols-outlined text-light-primary shrink-0" aria-hidden="true">search</span>
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجو در ماژول‌ها، فاکتورها، اسناد و کالاهای انبار..."
            className="flex-1 min-w-0 bg-transparent outline-none text-[13px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/75"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="پاک کردن عبارت جستجو"
              className="p-1 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">close</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant shrink-0 cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[55dvh] sm:max-h-80 overflow-y-auto space-y-3 text-[12px]">
          {flatActions.length === 0 ? (
            <div className="py-8 px-4 text-center flex flex-col items-center gap-2.5">
              <span className="material-symbols-outlined text-[32px] text-light-on-surface-variant/60" aria-hidden="true">
                search_off
              </span>
              <p className="text-[12.5px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                موردی برای «{query}» پیدا نشد
              </p>
              <p className="text-[11px] text-light-on-surface-variant">
                عبارت دیگری امتحان کنید یا جستجو را پاک کنید.
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[11.5px] font-semibold cursor-pointer"
              >
                پاک کردن جستجو
              </button>
            </div>
          ) : (
            <>
              {results.matchedModules.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">پرش سریع به ماژول‌ها</div>
                  <div className="space-y-0.5">
                    {results.matchedModules.map((m, i) => {
                      const idx = modOffset + i;
                      const isSel = activeIndex === idx;
                      return (
                        <button
                          key={m.tab}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onJumpTab(m.tab);
                            onClose();
                          }}
                          className={`w-full text-right p-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-light-primary/12 dark:bg-dark-primary-container/30 text-light-primary dark:text-dark-primary font-semibold'
                              : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0 truncate">
                            <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">{m.icon}</span>
                            <span>{highlightSearchMatch(m.label, query)}</span>
                          </span>
                          <span className="text-[10.5px] text-light-on-surface-variant shrink-0">رفتن به بخش</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.matchedInvoices.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">فاکتورها</div>
                  <div className="space-y-0.5">
                    {results.matchedInvoices.map((inv, i) => {
                      const idx = invOffset + i;
                      const isSel = activeIndex === idx;
                      return (
                        <button
                          key={inv.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onSelectInvoice(inv);
                            onClose();
                          }}
                          className={`w-full text-right p-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-light-primary/12 dark:bg-dark-primary-container/30'
                              : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-mono font-bold me-2">{highlightSearchMatch(inv.invoiceNumber, query)}</span>
                            {highlightSearchMatch(inv.partyName, query)}
                          </span>
                          <span className="font-bold sensitive-money shrink-0 tabular-nums">{formatMoney(inv.amount, currencyUnit)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.matchedJournals.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">اسناد حسابداری</div>
                  <div className="space-y-0.5">
                    {results.matchedJournals.map((j, i) => {
                      const idx = jrOffset + i;
                      const isSel = activeIndex === idx;
                      return (
                        <button
                          key={j.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onJumpTab('ledger');
                            onClose();
                          }}
                          className={`w-full text-right p-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-light-primary/12 dark:bg-dark-primary-container/30'
                              : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-mono font-bold me-2">{highlightSearchMatch(j.docNumber, query)}</span>
                            {highlightSearchMatch(j.description, query)}
                          </span>
                          <span className="text-[11px] text-light-on-surface-variant shrink-0 tabular-nums">{j.date}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.matchedItems.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">کالاهای انبار FIFO</div>
                  <div className="space-y-0.5">
                    {results.matchedItems.map((it, i) => {
                      const idx = itOffset + i;
                      const isSel = activeIndex === idx;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onJumpTab('inventory');
                            onClose();
                          }}
                          className={`w-full text-right p-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-light-primary/12 dark:bg-dark-primary-container/30'
                              : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-mono me-2">{highlightSearchMatch(it.sku, query)}</span>
                            {highlightSearchMatch(it.name, query)}
                          </span>
                          <span className="tabular-nums shrink-0">{toPersianDigits(it.qtyOnHand)} {it.unit}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="hidden sm:flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-[10.5px] text-light-on-surface-variant">
          <div className="flex items-center gap-3">
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">↑↓</kbd> حرکت</span>
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Enter</kbd> باز کردن</span>
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Esc</kbd> بستن</span>
          </div>
          <span className="tabular-nums">{toPersianDigits(flatActions.length)} نتیجه</span>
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
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={`گردش حساب ${account.title}`}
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
  onCreate: (entry: JournalEntry) => void | Promise<void>;
  onUpdate?: (entry: JournalEntry) => void | Promise<void>;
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
  const [initialSnap, setInitialSnap] = useState('');
  const firstCodeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const src = editJournal ?? prefill ?? null;
    const initDate = src?.date || getTodayShamsi();
    const initType = src?.voucherType ?? 'عمومی';
    const initCC = src?.costCenter ?? 'ستاد مرکزی';
    const initDesc = src?.description ?? '';
    const initStatus = editJournal ? editJournal.status : 'پیش‌نویس';
    const initLines = buildLinesFromSource(src);
    setDate(initDate);
    setVoucherType(initType);
    setCostCenter(initCC);
    setDescription(initDesc);
    setStatus(initStatus);
    setLines(initLines);
    setActiveLineIdx(1);
    setError('');
    setConfirmDiscard(false);
    setBalanceNotice('');
    setInitialSnap(
      JSON.stringify({
        date: initDate,
        voucherType: initType,
        costCenter: initCC,
        description: initDesc,
        status: initStatus,
        lines: initLines.map((l) => [l.accountCode, l.partyName, l.description, l.debit, l.credit]),
      })
    );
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

  const currentSnap = JSON.stringify({
    date,
    voucherType,
    costCenter,
    description,
    status,
    lines: lines.map((l) => [l.accountCode, l.partyName, l.description, l.debit, l.credit]),
  });
  const isDirty = initialSnap !== '' && currentSnap !== initialSnap;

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

  const submitCore = async (keepOpen = false) => {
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
      try {
        await onUpdate({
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
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : 'ذخیره پایدار ویرایش سند انجام نشد؛ اطلاعات فرم حفظ شد.');
        return;
      }
      setError('');
      setConfirmDiscard(false);
      onClose();
      return;
    }

    const maxExistingSeq = existingJournals.reduce((max, j) => {
      const ascii = (j.docNumber || '')
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
      const m = ascii.match(/(\d+)\s*$/);
      const n = m ? Number(m[1]) : 0;
      return Number.isFinite(n) && n > max ? n : max;
    }, Math.max(530, 528 + nextSeq - 1));
    const docNum = `DOC-1404-${String(maxExistingSeq + 1).padStart(4, '0')}`;
    try {
      await onCreate({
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
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'ذخیره پایدار سند انجام نشد؛ اطلاعات فرم حفظ شد.');
      return;
    }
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
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-title text-[15px] font-bold">
                {editJournal
                  ? `ویرایش سند مرکب ${editJournal.docNumber}`
                  : 'ثبت سند حسابداری مرکب (N آرتیکل متوازن)'}
              </h2>
              {isDirty && (
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                  تغییرات ذخیره‌نشده
                </span>
              )}
            </div>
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

        {confirmDiscard && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-200 text-[11.5px] font-semibold">
            <span>تغییرات ذخیره‌نشده دارید. مطمئن هستید که می‌خواهید بدون ذخیره خارج شوید؟</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-800 border border-amber-500/30 text-[11px] font-bold cursor-pointer"
              >
                ادامه ویرایش
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
              >
                بستن بدون ذخیره
              </button>
            </div>
          </div>
        )}

        <datalist id="journal-accounts-list">
          {accounts.map((acc) => (
            <option key={acc.code} value={acc.code}>
              {acc.title} ({acc.group})
            </option>
          ))}
        </datalist>

        {!editJournal && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-light-on-surface-variant font-semibold">الگوی سریع متوازن:</span>
            {[
              {
                label: 'اجاره دفتر',
                type: 'عمومی' as VoucherType,
                desc: 'پرداخت اجاره ماهیانه دفتر مرکزی',
                dr: ['70401', 'هزینه‌های عمومی و اداری'],
                cr: ['10201', 'بانک و خزانه'],
              },
              {
                label: 'کارمزد بانکی',
                type: 'خزانه‌داری' as VoucherType,
                desc: 'کسر کارمزد خدمات و انتقال بانکی',
                dr: ['70405', 'هزینه کارمزد و سود بانکی'],
                cr: ['10201', 'بانک و خزانه'],
              },
              {
                label: 'شارژ تنخواه',
                type: 'خزانه‌داری' as VoucherType,
                desc: 'واریز شارژ تنخواه‌گردان دفتر',
                dr: ['10102', 'تنخواه‌گردان'],
                cr: ['10201', 'بانک و خزانه'],
              },
              {
                label: 'تسویه تامین‌کننده',
                type: 'خزانه‌داری' as VoucherType,
                desc: 'پرداخت علی‌الحساب یا تسویه تامین‌کننده',
                dr: ['30101', 'حساب‌های پرداختنی تجاری'],
                cr: ['10201', 'بانک و خزانه'],
              },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setVoucherType(p.type);
                  setDescription(p.desc);
                  setLines([
                    {
                      id: `dl-p-dr-${Date.now()}`,
                      accountCode: p.dr[0],
                      accountName: p.dr[1],
                      partyName: '',
                      description: p.desc,
                      debit: '10000000',
                      credit: '0',
                    },
                    {
                      id: `dl-p-cr-${Date.now() + 1}`,
                      accountCode: p.cr[0],
                      accountName: p.cr[1],
                      partyName: '',
                      description: p.desc,
                      debit: '0',
                      credit: '10000000',
                    },
                  ]);
                  setBalanceNotice(`الگوی متوازن «${p.label}» اعمال شد؛ مبلغ دلخواه را ویرایش کنید.`);
                }}
                className="px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant hover:border-light-primary font-medium cursor-pointer whitespace-nowrap"
              >
                + {p.label}
              </button>
            ))}
          </div>
        )}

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

        {error && <div className="animate-shake p-2.5 rounded-lg bg-light-error-container text-light-on-error-container font-semibold">{error}</div>}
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
  journals?: JournalEntry[];
  cheques?: ChequeItem[];
  currencyUnit: CurrencyUnit;
  onReconcile: (
    id: string,
    matchedDocNumber?: string,
    autoAdjustmentKind?: 'bank_fee' | 'unmatched_clearing'
  ) => void;
  onBatchReconcile?: (pairs: { id: string; matchedDocNumber: string }[]) => void;
  onAddBankTx?: (tx: BankTransaction) => void;
  onImportBankTxs?: (txs: BankTransaction[]) => void;
  onClose: () => void;
}> = ({
  open,
  transactions,
  journals = [],
  cheques = [],
  currencyUnit,
  onReconcile,
  onBatchReconcile,
  onAddBankTx,
  onImportBankTxs,
  onClose,
}) => {
  const [txBank, setTxBank] = useState('بانک ملت');
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('25000000');
  const [txType, setTxType] = useState<'واریز' | 'برداشت'>('واریز');
  const [selectedRefByTx, setSelectedRefByTx] = useState<Record<string, string>>({});
  const [importMsg, setImportMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const matchMap = useMemo(
    () => matchBankTransactionsToLedger({ bankTxs: transactions, journals, cheques }),
    [transactions, journals, cheques]
  );

  const highConfidenceMatches = useMemo(() => {
    const pairs: { id: string; matchedDocNumber: string }[] = [];
    for (const bt of transactions) {
      if (bt.reconciled) continue;
      const best = matchMap[bt.id]?.bestMatch;
      if (best && best.score >= 65) {
        pairs.push({ id: bt.id, matchedDocNumber: best.refCode });
      }
    }
    return pairs;
  }, [transactions, matchMap]);

  if (!open) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBankTxs) return;
    try {
      const rows = await parseSpreadsheetOrCsvRows(file);
      const parsed = parseBankStatementRows(rows);
      if (parsed.length === 0) {
        setImportMsg('ردیف معتبری در فایل صورتحساب پیدا نشد. قالب: تاریخ، بانک، شرح، نوع، مبلغ.');
        return;
      }
      onImportBankTxs(parsed);
      setImportMsg(`${toPersianDigits(parsed.length)} تراکنش از فایل «${file.name}» بارگذاری شد.`);
    } catch {
      setImportMsg('خطا در خواندن فایل CSV/Excel. لطفاً فایل استاندارد UTF-8 یا XLSX انتخاب کنید.');
    }
  };

  const unmatchedCount = transactions.filter((t) => !t.reconciled).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
          <div>
            <h2 className="font-title text-[15px] font-bold">تطبیق هوشمند صورتحساب بانکی و خزانه</h2>
            <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              {toPersianDigits(unmatchedCount)} تراکنش باز از {toPersianDigits(transactions.length)} مورد ·{' '}
              {toPersianDigits(highConfidenceMatches.length)} تطبیق با اطمینان بالا آماده ثبت
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onImportBankTxs && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,.tsv,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[11px] font-semibold hover:border-light-primary cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">upload_file</span>
                  بارگذاری CSV/Excel
                </button>
              </>
            )}
            {highConfidenceMatches.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (onBatchReconcile) {
                    onBatchReconcile(highConfidenceMatches);
                  } else {
                    for (const pair of highConfidenceMatches) {
                      onReconcile(pair.id, pair.matchedDocNumber);
                    }
                  }
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer hover:opacity-95 whitespace-nowrap shrink-0"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">done_all</span>
                تطبیق هوشمند گروهی ({toPersianDigits(highConfidenceMatches.length)})
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="بستن پنجره تطبیق" className="p-1 rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>

        {importMsg && (
          <div className="px-3 py-2 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11.5px] font-semibold">
            {importMsg}
          </div>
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
            className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap gap-2 text-[11px]"
          >
            <input type="text" value={txBank} onChange={(e) => setTxBank(e.target.value)} placeholder="نام بانک" className="w-full sm:w-28 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant" />
            <input type="text" value={txDesc} onChange={(e) => setTxDesc(e.target.value)} placeholder="شرح گردش بانکی..." className="flex-1 min-w-[140px] px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant" />
            <input type="number" dir="ltr" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} className="w-full sm:w-28 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono" />
            <select value={txType} onChange={(e) => setTxType(e.target.value as 'واریز' | 'برداشت')} className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
              <option value="واریز">واریز</option>
              <option value="برداشت">برداشت</option>
            </select>
            <button type="submit" className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer whitespace-nowrap shrink-0">
              + افزودن گردش بانکی
            </button>
          </form>
        )}

        <div className="space-y-2 text-[12px]">
          {transactions.map((bt) => {
            const matchInfo = matchMap[bt.id];
            const best = matchInfo?.bestMatch;
            const chosenRef = selectedRefByTx[bt.id] ?? best?.refCode ?? '';
            return (
              <div
                key={bt.id}
                className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold flex flex-wrap items-center gap-1.5">
                      <span>{bt.description}</span>
                      {!bt.reconciled && best && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums">
                          پیشنهاد: {best.refCode} ({toPersianDigits(best.score)}٪)
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {bt.bankName} · {bt.date} · {bt.type}
                      {!bt.reconciled && best ? ` · ${best.reason}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                    <span className="font-bold tabular-nums sensitive-money">{formatMoney(bt.amount, currencyUnit)}</span>
                    {bt.reconciled && (
                      <span className="px-2 py-1 rounded bg-success-container text-on-success-container text-[11px] font-semibold whitespace-nowrap">
                        تطبیق‌شده ({bt.matchedDocNumber || 'ثبت‌شده'})
                      </span>
                    )}
                  </div>
                </div>

                {!bt.reconciled && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <select
                      aria-label={`انتخاب سند یا چک متناظر برای ${bt.description}`}
                      value={chosenRef}
                      onChange={(e) =>
                        setSelectedRefByTx((prev) => ({ ...prev, [bt.id]: e.target.value }))
                      }
                      className="flex-1 min-w-[200px] px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[11px]"
                    >
                      <option value="">انتخاب دستی سند یا چک متناظر...</option>
                      {(matchInfo?.candidates ?? []).map((c) => (
                        <option key={`${c.sourceKind}-${c.refCode}`} value={c.refCode}>
                          [{toPersianDigits(c.score)}٪] {c.title} ({c.date})
                        </option>
                      ))}
                      {journals.slice(0, 8).map((j) => (
                        <option key={`j-${j.id}`} value={j.docNumber}>
                          سند {j.docNumber} — {j.description.slice(0, 40)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onReconcile(bt.id, chosenRef || undefined)}
                      className="px-2.5 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      تایید تطبیق
                    </button>
                    {bt.type === 'برداشت' && (
                      <button
                        type="button"
                        onClick={() => onReconcile(bt.id, undefined, 'bank_fee')}
                        className="px-2.5 py-1 rounded-lg bg-amber-600/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        ثبت سند کارمزد
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onReconcile(bt.id, undefined, 'unmatched_clearing')}
                      className="px-2.5 py-1 rounded-lg bg-light-tertiary/15 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      سند تسویه مغایرت
                    </button>
                  </div>
                )}
              </div>
            );
          })}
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
  operators?: RbacOperatorRecord[];
  onSwitchOperator?: (op: RbacOperatorRecord) => void;
  onUnlock: () => void;
}> = ({ locked, requiredPin, userName, operators = [], onSwitchOperator, onUnlock }) => {
  const [pinInput, setPinInput] = useState('');
  const [selectedOpId, setSelectedOpId] = useState('');
  const [err, setErr] = useState('');

  if (!locked) return null;

  const activeOps = operators.filter((o) => o.active);
  const targetOp = activeOps.find((o) => o.id === selectedOpId) ?? null;
  const needsPin = Boolean(targetOp?.pinHash || requiredPin);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetOp?.pinHash) {
      const h = await hashOperatorPin(pinInput);
      if (h !== targetOp.pinHash) {
        setErr('رمز PIN اپراتور انتخاب‌شده نادرست است.');
        return;
      }
      if (onSwitchOperator) onSwitchOperator(targetOp);
    } else if (requiredPin && pinInput !== requiredPin) {
      setErr('رمز PIN اشتباه است.');
      return;
    } else if (targetOp && onSwitchOperator) {
      onSwitchOperator(targetOp);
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
          کاربر فعال: {targetOp ? targetOp.fullName : userName}
        </p>
        {activeOps.length > 1 && (
          <select
            value={selectedOpId}
            onChange={(e) => {
              setSelectedOpId(e.target.value);
              setErr('');
            }}
            className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
          >
            <option value="">ادامه با کاربر فعلی ({userName})</option>
            {activeOps.map((op) => (
              <option key={op.id} value={op.id}>
                تغییر به: {op.fullName} ({op.role})
              </option>
            ))}
          </select>
        )}
        {needsPin && (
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
