import React, { useEffect, useMemo, useRef, useState } from 'react';
import { applyReconciliationDecision, buildBookBankLines, parseBankStatementInput, reconcileBankStatement, type BankReconciliationReport, type BankReviewStatus, type ReconciliationDecision } from '../data/bankReconciliation';
import { formatMoney, toPersianDigits } from '../data/accountingData';
import { drainBankReconciliationCloudOutbox, pullBankReconciliationCloudChanges } from '../data/bankReconciliationCloudSync';
import type { JournalEntry } from '../types';
import {
  getBankReconciliationReviewConflicts,
  loadLastBankReconciliationSession,
  saveBankReconciliationSession,
} from '../data/bankReconciliationStore';

interface Props { open: boolean; journals: JournalEntry[]; currencyUnit: 'IRR' | 'IRT'; onClose: () => void; }
const money = (value: number | null, unit: 'IRR' | 'IRT') => value === null ? '—' : formatMoney(value, unit);

export const BankReconciliationModal: React.FC<Props> = ({ open, journals, currencyUnit, onClose }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [accountCode, setAccountCode] = useState('');
  const [report, setReport] = useState<BankReconciliationReport | null>(null);
  const [message, setMessage] = useState('');
  const [reviewer, setReviewer] = useState('مدیر مالی');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [sourceFileName, setSourceFileName] = useState('');
  const [saving, setSaving] = useState(false);
  const [reviewConflictRowIds, setReviewConflictRowIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const refresh = async () => {
      try {
        const saved = await loadLastBankReconciliationSession();
        if (!active) return;
        if (saved) {
          setReport(saved.report);
          setAccountCode(saved.report.bankAccountCode);
          setSourceFileName(saved.sourceFileName);
          setReviewConflictRowIds(getBankReconciliationReviewConflicts(saved));
          setChoices(Object.fromEntries(saved.report.rows.filter(row => row.linkedVoucherId).map(row => [row.statementLine.id, row.linkedVoucherId as string])));
          setNotes(Object.fromEntries(saved.report.rows.filter(row => row.reviewNote).map(row => [row.statementLine.id, row.reviewNote as string])));
          setMessage('آخرین تطبیق و رویدادهای بازبین از IndexedDB بازیابی شدند.');
        } else {
          setReport(null);
          setReviewConflictRowIds([]);
          setMessage('هنوز گزارشی ذخیره نشده است.');
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : 'بازیابی تطبیق ذخیره‌شده ناموفق بود.');
      }
    };
    setMessage('در حال بازیابی آخرین تطبیق ذخیره‌شده…');
    void refresh();
    window.addEventListener('hesab:bank-reconciliation-updated', refresh);
    const retryCloud = () => {
      void drainBankReconciliationCloudOutbox()
        .then((outbox) => {
          if (outbox.blocked > 0) setMessage('برخی تغییرات ابری به‌دلیل تعارض نسخه یا شناسه متوقف شده‌اند؛ دادهٔ محلی حفظ شده و بررسی دستی لازم است.');
          return pullBankReconciliationCloudChanges();
        })
        .then((result) => {
          if (active && result.applied > 0) window.dispatchEvent(new Event('hesab:bank-reconciliation-updated'));
        })
        .catch(() => {
          // Local IndexedDB remains authoritative; the durable cloud outbox retries later.
        });
    };
    window.addEventListener('online', retryCloud);
    void drainBankReconciliationCloudOutbox()
      .then(() => pullBankReconciliationCloudChanges())
      .then((result) => {
        if (active && result.applied > 0) window.dispatchEvent(new Event('hesab:bank-reconciliation-updated'));
      })
      .catch(() => {
        // No session/network is not a local-read or local-write failure.
      });
    return () => {
      active = false;
      window.removeEventListener('hesab:bank-reconciliation-updated', refresh);
      window.removeEventListener('online', retryCloud);
    };
  }, [open]);
  const bankAccounts = useMemo(() => {
    const byCode = new Map<string, string>();
    journals.filter(j => j.accountCode && (j.accountCode.startsWith('102') || /بانک/i.test(j.accountName))).forEach(j => byCode.set(j.accountCode, j.accountName));
    return Array.from(byCode, ([code, title]) => ({ code, title }));
  }, [journals]);
  if (!open) return null;

  const importFile = async (file?: File) => {
    if (!file) return;
    setSaving(true);
    try {
      const text = await file.text();
      const lines = parseBankStatementInput(text);
      if (!lines.length) { setMessage('ردیف معتبری پیدا نشد. فایل باید CSV، TSV یا JSON با تاریخ شمسی و ستون‌های واریز/برداشت باشد.'); return; }
      const code = accountCode || bankAccounts[0]?.code || '';
      if (!code) { setMessage('ابتدا یک حساب بانکی دارای گردش در دفتر روزنامه انتخاب کنید.'); return; }
      const next = reconcileBankStatement({ statementLines: lines, bookLines: buildBookBankLines(journals, code), bankAccountCode: code });
      const saved = await saveBankReconciliationSession(next, file.name, undefined, true);
      setAccountCode(code);
      setReport(saved.report);
      setReviewConflictRowIds(getBankReconciliationReviewConflicts(saved));
      setSourceFileName(file.name);
      setChoices({}); setNotes({});
      setMessage(toPersianDigits(lines.length) + ' ردیف وارد شد؛ گزارش محلی و صف‌های پایدار P2P و Supabase ثبت شدند؛ انتشار ابری در پس‌زمینه انجام می‌شود.');
      void drainBankReconciliationCloudOutbox()
        .then((outbox) => {
          if (outbox.blocked > 0) setMessage('برخی تغییرات ابری به‌دلیل تعارض نسخه یا شناسه متوقف شده‌اند؛ دادهٔ محلی حفظ شده و بررسی دستی لازم است.');
          return pullBankReconciliationCloudChanges();
        })
        .then((result) => {
          if (result.applied > 0) window.dispatchEvent(new Event('hesab:bank-reconciliation-updated'));
        })
        .catch(() => {
          // Keep the durable local queue for the next online/open retry.
        });
    } catch (error) {
      setMessage(error instanceof Error ? 'ذخیره گزارش ناموفق بود: ' + error.message : 'خواندن یا ذخیره فایل ناموفق بود.');
    } finally { setSaving(false); }
  };

  const decide = async (rowId: string, status: BankReviewStatus) => {
    if (!report || saving) return;
    const row = report.rows.find(x => x.statementLine.id === rowId);
    if (!row) return;
    const linkedVoucherId = choices[rowId] || row.suggestedMatch?.voucherId;
    setSaving(true);
    try {
      const decision: ReconciliationDecision = { statementRowId: rowId, reviewStatus: status, linkedVoucherId: status === 'confirmed' ? linkedVoucherId : undefined, reviewedBy: reviewer, reviewedAt: new Date().toISOString(), reviewNote: notes[rowId] };
      const next = applyReconciliationDecision(report, decision);
      const saved = await saveBankReconciliationSession(next, sourceFileName, decision, true);
      setReport(saved.report);
      setReviewConflictRowIds(getBankReconciliationReviewConflicts(saved));
      setMessage(status === 'confirmed' ? 'تطبیق تأیید شد؛ رویداد ممیزی و صف‌های پایدار P2P و Supabase ثبت شدند؛ انتشار ابری در پس‌زمینه انجام می‌شود.' : 'تصمیم بازبین و صف‌های پایدار P2P و Supabase ثبت شدند؛ انتشار ابری در پس‌زمینه انجام می‌شود.');
      void drainBankReconciliationCloudOutbox()
        .then((outbox) => {
          if (outbox.blocked > 0) setMessage('برخی تغییرات ابری به‌دلیل تعارض نسخه یا شناسه متوقف شده‌اند؛ دادهٔ محلی حفظ شده و بررسی دستی لازم است.');
          return pullBankReconciliationCloudChanges();
        })
        .then((result) => {
          if (result.applied > 0) window.dispatchEvent(new Event('hesab:bank-reconciliation-updated'));
        })
        .catch(() => {
          // Keep the durable local queue for the next online/open retry.
        });
    } catch (error) { setMessage(error instanceof Error ? error.message : 'ذخیره تصمیم ناموفق بود.'); }
    finally { setSaving(false); }
  };

  const summary = report?.summary;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print" role="dialog" aria-modal="true" aria-label="تطبیق صورت‌حساب بانکی" onClick={onClose}>
      <section dir="rtl" className="w-full max-w-6xl max-h-[94dvh] overflow-hidden rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}>
        <header className="p-3 sm:p-4 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-bold text-base">تطبیق صورت‌حساب بانکی</h2><p className="text-xs text-light-on-surface-variant mt-1">پیشنهاد تطبیق خودکار است؛ ثبت نهایی فقط با تأیید بازبین انجام می‌شود.</p></div>
          <div className="flex items-center gap-2">
            <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.json,text/*,application/json" className="hidden" onChange={e => { const f=e.target.files?.[0]; e.target.value=''; void importFile(f); }} />
            <button type="button" disabled={saving} onClick={() => fileRef.current?.click()} className="px-3 py-2 rounded-lg bg-light-primary text-white text-xs font-bold disabled:opacity-50">{saving ? 'در حال ذخیره…' : 'بارگذاری صورت‌حساب'}</button>
            <button type="button" onClick={onClose} aria-label="بستن" className="p-2 rounded-lg hover:bg-light-surface-container"><span className="material-symbols-outlined">close</span></button>
          </div>
        </header>
        <div className="p-3 sm:p-4 overflow-y-auto flex-1 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-xs font-semibold space-y-1"><span>حساب بانکی دفتر</span><select value={accountCode} onChange={e=>{setAccountCode(e.target.value);setReport(null);}} className="w-full rounded-lg border border-light-outline-variant bg-transparent p-2"><option value="">انتخاب حساب</option>{bankAccounts.map(a=><option key={a.code} value={a.code}>{a.code} · {a.title}</option>)}</select></label>
            <label className="text-xs font-semibold space-y-1"><span>نام بازبین</span><input value={reviewer} onChange={e=>setReviewer(e.target.value)} className="w-full rounded-lg border border-light-outline-variant bg-transparent p-2"/></label>
          </div>
          <div role="note" className="rounded-lg border border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 p-2 text-xs text-amber-900 dark:text-amber-100">گزارش و تصمیم‌های بازبین ابتدا در IndexedDB محلی و همراه با صف پایدار انتشار ثبت می‌شوند؛ سپس از طریق P2P و Supabase احراز هویت‌شده همگام می‌شوند. در نبود اینترنت، همتا یا نشست معتبر، دادهٔ محلی حفظ می‌شود و انتشار ابری در صف باقی می‌ماند. فایل خام صورت‌حساب فقط روی دستگاه مبدأ می‌ماند.</div>
          {message && <div role="status" aria-live="polite" className="rounded-lg border border-light-outline-variant p-2 text-xs">{message}</div>}
          {reviewConflictRowIds.length > 0 && <div role="alert" className="rounded-lg border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 p-2 text-xs text-amber-900 dark:text-amber-100">{toPersianDigits(reviewConflictRowIds.length)} ردیف در چند دستگاه تصمیم‌های متفاوت دارند. همهٔ رویدادها حفظ شده‌اند و این ردیف‌ها تا ثبت تصمیم نهایی جدید در وضعیت «در انتظار بررسی» می‌مانند.</div>}
          {summary && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {[
              ['ردیف صورت‌حساب',summary.statementLineCount],['تطبیق پیشنهادی',summary.matchedAutoCount],['مبهم',summary.ambiguousCount],['بدون تطبیق',summary.unmatchedBankCount],
              ['تکراری',summary.duplicateStatementCount],['سندهای دفترِ باز',summary.unmatchedBookCount],['تأییدشده',summary.confirmedCount],['در انتظار بررسی',summary.pendingReviewCount],
            ].map(([label,value])=><div key={String(label)} className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-2"><div className="text-light-on-surface-variant">{label}</div><div className="font-bold text-base tabular-nums mt-1">{toPersianDigits(Number(value))}</div></div>)}
          </div>}
          {summary && <div className="rounded-xl border border-light-outline-variant p-3 text-xs grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>مانده پایان بانک: <b>{money(summary.statementEndingBalanceIrr,currencyUnit)}</b></div><div>مانده پایان دفاتر: <b>{money(summary.bookEndingBalanceIrr,currencyUnit)}</b></div><div>اختلاف: <b>{money(summary.bankVsBookDifferenceIrr,currencyUnit)}</b></div>
            <p className="sm:col-span-3 text-light-on-surface-variant">اگر مانده پایان از فایل بانک یا تراز آزمایشی قابل استخراج نباشد، به‌جای حدس‌زدن نمایش داده نمی‌شود.</p>
          </div>}
          {!report && <div className="rounded-xl border border-dashed border-light-outline-variant p-8 text-center text-sm text-light-on-surface-variant">حساب بانکی را انتخاب کنید و فایل گردش حساب را بارگذاری کنید.</div>}
          {report?.rows.map(row=>{
            const line=row.statementLine;
            const candidateList=[...(row.suggestedMatch?[row.suggestedMatch]:[]),...row.alternativeCandidates];
            const selected=choices[line.id] || row.suggestedMatch?.voucherId || '';
            const confidenceLabel = row.isDuplicateInStatement ? 'ردیف تکراری' : row.confidence==='unmatched' ? 'بدون تطبیق' : row.confidence==='ambiguous' ? 'تطبیق مبهم' : row.confidence==='exact_ref_amount' ? 'مرجع و مبلغ دقیق' : row.confidence==='exact_date_amount' ? 'تاریخ و مبلغ دقیق' : 'تاریخ نزدیک';
            return <article key={line.id} className="rounded-xl border border-light-outline-variant p-3 space-y-2">
              <div className="flex flex-wrap justify-between gap-2 text-xs"><div><b>{line.date}</b> · {line.description}{line.referenceNumber ? ' · مرجع ' + line.referenceNumber : ''}</div><span className={row.isDuplicateInStatement?'text-amber-600':'text-light-on-surface-variant'}>{confidenceLabel}</span></div>
              <div className="flex flex-wrap gap-4 text-xs"><span>واریز: <b>{money(line.depositIrr,currencyUnit)}</b></span><span>برداشت: <b>{money(line.withdrawalIrr,currencyUnit)}</b></span>{line.reportedBalanceIrr!==undefined&&<span>مانده اعلامی: <b>{money(line.reportedBalanceIrr,currencyUnit)}</b></span>}</div>
              {candidateList.length>0&&<label className="block text-xs space-y-1"><span>سند پیشنهادی / گزینه‌های جایگزین</span><select value={selected} onChange={e=>setChoices(prev=>({...prev,[line.id]:e.target.value}))} className="w-full rounded-lg border border-light-outline-variant bg-transparent p-2">{candidateList.map(c=><option key={c.voucherId} value={c.voucherId}>{c.voucherNumber} · {c.date} · {c.description} · {money(c.amountIrr,currencyUnit)} · امتیاز {c.score}</option>)}</select></label>}
              <input value={notes[line.id]??row.reviewNote??''} onChange={e=>setNotes(prev=>({...prev,[line.id]:e.target.value}))} placeholder="یادداشت بازبین (اختیاری)" className="w-full rounded-lg border border-light-outline-variant bg-transparent p-2 text-xs"/>
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-light-on-surface-variant">وضعیت: {row.reviewStatus==='pending_review'?'در انتظار بررسی':row.reviewStatus==='confirmed'?'تأییدشده':row.reviewStatus==='rejected'?'ردشده':'اصلاح‌شده'}</span>
                <div className="flex gap-2"><button type="button" disabled={saving||!candidateList.length||row.isDuplicateInStatement||row.reviewStatus==='confirmed'} onClick={()=>{void decide(line.id,'confirmed');}} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs disabled:opacity-40">تأیید تطبیق</button><button type="button" disabled={saving||row.reviewStatus!=='pending_review'} onClick={()=>{void decide(line.id,'rejected');}} className="px-3 py-1.5 rounded-lg border border-light-outline-variant text-xs disabled:opacity-40">رد تطبیق</button></div>
              </div>
            </article>;
          })}
          {report?.unmatchedBookLines.length ? <section className="rounded-xl border border-light-outline-variant p-3"><h3 className="font-bold text-sm mb-2">گردش‌های دفتر بدون ردیف بانکی</h3><div className="space-y-1 text-xs">{report.unmatchedBookLines.map(x=><div key={x.lineKey} className="flex justify-between gap-2 border-b border-light-outline-variant/60 py-1"><span>{x.voucherNumber} · {x.date} · {x.description}</span><b>{money(x.debitIrr-x.creditIrr,currencyUnit)}</b></div>)}</div></section>:null}
        </div>
      </section>
    </div>
  );
};
