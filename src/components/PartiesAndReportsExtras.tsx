import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ViewportPopover } from './ViewportPopover';
import { formatMoney, getTodayShamsi, toPersianDigits } from '../data/accountingData';
import type { PartySummary } from '../data/enterpriseEngines';
import {
  buildCollectionReminderMessage,
  buildFinancialHeatmapCells,
  computeBrokerCommissionSettlements,
  computeVatReadinessMetrics,
} from '../data/parityEngines';
import { commitDurableStorageBatch, loadStored, STORAGE_KEYS } from '../data/storage';
import {
  CurrencyUnit,
  InvoiceRecord,
  JournalEntry,
  PartyFollowupNote,
  PartyRecord,
} from '../types';

/* ============================================================================
 * 1. RECEIVABLES FOLLOWUP DRAWER
 * ============================================================================ */
export const ReceivablesFollowupDrawer: React.FC<{
  open: boolean;
  summaries: PartySummary[];
  invoices: InvoiceRecord[];
  companyName: string;
  currencyUnit: CurrencyUnit;
  onNotify: (msg: string) => void;
  onClose: () => void;
}> = ({ open, summaries, invoices, companyName, currencyUnit, onNotify, onClose }) => {
  const [notes, setNotes] = useState<PartyFollowupNote[]>(() =>
    loadStored<PartyFollowupNote[]>(STORAGE_KEYS.followupNotes, [])
  );
  useEffect(() => {
    const refreshNotes = (event: Event) => {
      const next = (event as CustomEvent<PartyFollowupNote[]>).detail;
      if (Array.isArray(next)) setNotes(next);
    };
    window.addEventListener('hesab:followup-notes-updated', refreshNotes);
    return () => window.removeEventListener('hesab:followup-notes-updated', refreshNotes);
  }, []);
  const [activePartyId, setActivePartyId] = useState<string | null>(null);
  const [channel, setChannel] = useState<PartyFollowupNote['channel']>('تماس');
  const [noteText, setNoteText] = useState('');

  if (!open) return null;

  const debtors = summaries.filter((s) => s.openReceivableIrr > 0 || s.netBalanceIrr > 0);

  const saveFollowupNote = async (partyId: string) => {
    if (!noteText.trim()) return;
    const entry: PartyFollowupNote = {
      id: `fn-${Date.now()}`,
      partyId,
      date: getTodayShamsi(),
      channel,
      note: noteText.trim(),
    };
    const next = [entry, ...notes];
    try {
      await commitDurableStorageBatch({ [STORAGE_KEYS.followupNotes]: next });
      setNotes(next);
      setNoteText('');
      onNotify('یادداشت پیگیری وصول مطالبه ثبت شد.');
    } catch (error) {
      onNotify(error instanceof Error ? `یادداشت ذخیره نشد: ${error.message}` : 'یادداشت ذخیره نشد.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="پیگیری مطالبات معوق"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 border-s border-light-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-3 overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2.5">
          <div>
            <h2 className="font-title text-[15px] font-bold">میز پیگیری مطالبات و وصول اقساط</h2>
            <p className="text-[11px] text-light-on-surface-variant">
              {toPersianDigits(debtors.length)} طرف‌حساب دارای مانده بدهی باز
            </p>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="space-y-2.5">
          {debtors.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant">
              مطالبه معوقی وجود ندارد.
            </div>
          ) : (
            debtors.map((d) => {
              const partyNotes = notes.filter((n) => n.partyId === d.party.id);
              const isExpanded = activePartyId === d.party.id;
              return (
                <div
                  key={d.party.id}
                  className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold">{d.party.name}</div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        تلفن: <span className="font-mono">{d.party.phone || 'ثبت‌نشده'}</span>
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="font-bold text-light-primary sensitive-money">
                        {formatMoney(Math.max(d.openReceivableIrr, d.netBalanceIrr), currencyUnit)}
                      </div>
                      {d.overCreditLimit && (
                        <span className="text-[10px] font-bold text-rose-600">عبور از سقف اعتبار</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const msg = buildCollectionReminderMessage(d, companyName, invoices, currencyUnit);
                        navigator.clipboard?.writeText(msg);
                        onNotify(`متن یادآوری وصول برای ${d.party.name} کپی شد.`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      کپی متن یادآوری پیامکی/واتساپ
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePartyId(isExpanded ? null : d.party.id)}
                      className="px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                    >
                      ثبت پیگیری ({toPersianDigits(partyNotes.length)})
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="pt-2 border-t border-light-outline-variant/60 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        <select
                          value={channel}
                          onChange={(e) => setChannel(e.target.value as PartyFollowupNote['channel'])}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                        >
                          <option value="تماس">تماس تلفنی</option>
                          <option value="پیامک">پیامک</option>
                          <option value="واتساپ">واتساپ</option>
                          <option value="حضوری">مراجعه حضوری</option>
                        </select>
                        <input
                          type="text"
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          placeholder="نتیجه مذاکره (مثلاً قول واریز تا شنبه)..."
                          className="flex-1 min-w-[160px] px-2.5 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => saveFollowupNote(d.party.id)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          ثبت
                        </button>
                      </div>
                      {partyNotes.map((n) => (
                        <div key={n.id} className="text-[10.5px] p-1.5 rounded bg-white/70 dark:bg-dark-surface-container-low">
                          <span className="font-bold">{n.date} ({n.channel}): </span>
                          <span>{n.note}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. BROKER COMMISSION SETTLEMENT PANEL
 * ============================================================================ */
export const BrokerCommissionSettlementPanel: React.FC<{
  open: boolean;
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
  onSettleBroker: (brokerName: string, amountIrr: number) => void;
  onClose: () => void;
}> = ({ open, parties, invoices, currencyUnit, onSettleBroker, onClose }) => {
  const [settledMap, setSettledMap] = useState<Record<string, number>>({});

  const rows = useMemo(
    () => computeBrokerCommissionSettlements(parties, invoices, settledMap),
    [parties, invoices, settledMap]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="محاسبه و تسویه پورسانت بازاریاب"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <div>
            <h2 className="font-title text-[15px] font-bold">تسویه پورسانت بازاریاب‌ها و کارگزاران فروش</h2>
            <p className="text-[11px] text-light-on-surface-variant">
              محاسبه خودکار سهم پورسانت از فاکتورهای فروش قطعی و ثبت پرداخت تسویه
            </p>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {rows.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant">
            هیچ طرف‌حسابی با نقش «بازاریاب / واسطه» تعریف نشده است.
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-right border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">نام بازاریاب</th>
                <th className="py-2 px-2 text-center">نرخ</th>
                <th className="py-2 px-2 text-end">فروش مبنا</th>
                <th className="py-2 px-2 text-end">پورسانت کل</th>
                <th className="py-2 px-2 text-end">قابل پرداخت</th>
                <th className="py-2 px-2 text-end">تسویه</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {rows.map((r) => (
                <tr key={r.brokerId}>
                  <td className="py-2.5 px-2 font-bold">{r.brokerName}</td>
                  <td className="py-2.5 px-2 text-center font-mono">{toPersianDigits(r.commissionRatePct)}٪</td>
                  <td className="py-2.5 px-2 text-end sensitive-money">{formatMoney(r.totalSalesIrr, currencyUnit, false)}</td>
                  <td className="py-2.5 px-2 text-end sensitive-money">{formatMoney(r.earnedCommissionIrr, currencyUnit, false)}</td>
                  <td className="py-2.5 px-2 text-end font-bold text-light-primary sensitive-money">
                    {formatMoney(r.payableCommissionIrr, currencyUnit)}
                  </td>
                  <td className="py-2.5 px-2 text-end">
                    <button
                      type="button"
                      disabled={r.payableCommissionIrr <= 0}
                      onClick={() => {
                        setSettledMap((prev) => ({
                          ...prev,
                          [r.brokerId]: r.earnedCommissionIrr,
                        }));
                        onSettleBroker(r.brokerName, r.payableCommissionIrr);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      {r.payableCommissionIrr > 0 ? 'تسویه پورسانت' : 'تسویه‌شده'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. VAT READINESS TRACKER CARD & FINANCIAL HEATMAP & RATIO INFO BADGE
 * ============================================================================ */
export const VatReadinessCard: React.FC<{
  invoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
}> = ({ invoices, currencyUnit }) => {
  const m = useMemo(() => computeVatReadinessMetrics(invoices), [invoices]);

  return (
    <div className="p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2.5 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-[13px]">پایش آمادگی ارسال اظهارنامه ارزش افزوده و سامانه مودیان</h3>
          <p className="text-[11px] text-light-on-surface-variant">
            {toPersianDigits(m.moadianSubmittedCount)} از {toPersianDigits(m.totalTaxableCount)} فاکتور مشمول دارای شناسه یکتای مودیان ({toPersianDigits(m.pendingMoadianCount)} مورد منتظر ارسال)
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold font-mono">
          آمادگی: {toPersianDigits(m.readinessPct)}٪
        </span>
      </div>
      <div className="h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high overflow-hidden">
        <div
          className="h-full bg-gradient-to-l from-emerald-500 to-cyan-500 rounded-full transition-all"
          style={{ width: `${Math.max(5, m.readinessPct)}%` }}
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11.5px]">
        <div className="p-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex justify-between">
          <span>مالیات فروش (خروجی):</span>
          <strong className="sensitive-money">{formatMoney(m.outputVatIrr, currencyUnit)}</strong>
        </div>
        <div className="p-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex justify-between">
          <span>مالیات خرید قابل کسر (ورودی):</span>
          <strong className="sensitive-money">{formatMoney(m.inputVatIrr, currencyUnit)}</strong>
        </div>
        <div className="p-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex justify-between">
          <span>خالص مالیات پرداختنی دوره:</span>
          <strong className={`sensitive-money ${m.netPayableVatIrr >= 0 ? 'text-light-primary' : 'text-emerald-600'}`}>
            {formatMoney(m.netPayableVatIrr, currencyUnit)}
          </strong>
        </div>
      </div>
    </div>
  );
};

export const FinancialHeatmapCalendar: React.FC<{
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  currencyUnit: CurrencyUnit;
}> = ({ invoices, journals, currencyUnit }) => {
  const cells = useMemo(() => buildFinancialHeatmapCells(invoices, journals), [invoices, journals]);

  const toneClasses: Record<0 | 1 | 2 | 3 | 4, string> = {
    0: 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant/50',
    1: 'bg-emerald-500/20 border-emerald-500/30',
    2: 'bg-emerald-500/40 border-emerald-500/50',
    3: 'bg-emerald-500/65 border-emerald-500/75 text-white',
    4: 'bg-emerald-600 border-emerald-700 text-white',
  };

  return (
    <div className="p-3.5 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2 text-[11.5px]">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-bold">نقشه حرارتی تراکم اسناد و فاکتورهای ماه جاری (آذر ۱۴۰۴)</span>
        <span className="text-[10.5px] text-light-on-surface-variant">شدت رنگ متناسب با حجم ریالی روزانه</span>
      </div>
      <div className="grid grid-cols-5 sm:grid-cols-10 xl:grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5">
        {cells.map((c) => (
          <div
            key={c.dayOfMonth}
            title={`${c.dateLabel}: ${toPersianDigits(c.txCount)} سند · ${formatMoney(c.volumeIrr, currencyUnit)}`}
            className={`p-1.5 rounded-lg border text-center cursor-default transition-transform hover:scale-105 ${toneClasses[c.intensity]}`}
          >
            <div className="font-mono font-bold text-[11px]">{toPersianDigits(c.dayOfMonth)}</div>
            <div className="text-[9.5px] opacity-80">{c.txCount > 0 ? `${toPersianDigits(c.txCount)} سند` : '—'}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const FinancialRatioBadge: React.FC<{
  label: string;
  valueText: string;
  formulaHint: string;
}> = ({ label, valueText, formulaHint }) => {
  const [open, setOpen] = useState(false);
  const badgeRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={badgeRef} className="relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]">
      <span className="text-light-on-surface-variant">{label}:</span>
      <strong className="font-mono">{valueText}</strong>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`توضیح ${label}`}
        aria-expanded={open}
        className="w-4 h-4 rounded-full bg-light-tertiary/15 text-light-tertiary dark:text-dark-tertiary font-bold text-[10px] flex items-center justify-center cursor-pointer"
      >
        ؟
      </button>
      {open && (
        <ViewportPopover
          preferredAlign="start"
          closeOutsideRef={badgeRef}
          onClose={() => setOpen(false)}
          ariaLabel={`توضیح ${label}`}
          className="top-full start-0 w-60 max-w-[calc(100vw-1.5rem)] p-2.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-xl z-50 text-[11px] leading-5"
        >
          {formulaHint}
        </ViewportPopover>
      )}
    </div>
  );
};
