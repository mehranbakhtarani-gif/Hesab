import React, { useState } from 'react';
import {
  formatMillionsLtr,
  formatRial,
  getCostCenterLabel,
  toPersianDigits,
} from '../data/accountingData';
import { AccountInspectPayload, ChartAccount, JournalEntry } from '../types';

interface LedgerWorkspaceProps {
  accounts: ChartAccount[];
  journals: JournalEntry[];
  onOpenNewJournal: () => void;
  onFinalizeJournal: (id: string) => void;
  onInspectAccount: (acct: AccountInspectPayload) => void;
  onPrintJournal: (entry: JournalEntry) => void;
  canApproveJournals: boolean;
  triggerLoad: (cb?: () => void) => void;
  highlightedId?: string;
}

export const LedgerWorkspace: React.FC<LedgerWorkspaceProps> = ({
  accounts,
  journals,
  onOpenNewJournal,
  onFinalizeJournal,
  onInspectAccount,
  onPrintJournal,
  canApproveJournals,
  triggerLoad,
  highlightedId,
}) => {
  const [acctFilter, setAcctFilter] = useState<'all' | 'asset' | 'liability' | 'pnl'>('all');
  const [jvFilter, setJvFilter] = useState<'all' | 'posted' | 'draft'>('all');
  const [selectedJournalId, setSelectedJournalId] = useState<string>(
    highlightedId && journals.some((j) => j.id === highlightedId)
      ? highlightedId
      : journals[0]?.id ?? ''
  );
  const [sheetJournal, setSheetJournal] = useState<JournalEntry | null>(null);

  const visibleAccounts =
    acctFilter === 'all' ? accounts : accounts.filter((a) => a.group === acctFilter);
  const visibleJournals =
    jvFilter === 'all' ? journals : journals.filter((j) => j.status === jvFilter);

  const activeJournal =
    journals.find((j) => j.id === selectedJournalId) ?? visibleJournals[0] ?? journals[0];

  const extraJournals = Math.max(0, journals.length - 4);
  const postedTotal = 516 + extraJournals + journals.filter((j) => j.id === 'JV-1404-0926' && j.status === 'posted').length;
  const draftTotal = 11 + journals.filter((j) => j.status === 'draft').length;
  const totalCount = postedTotal + draftTotal;
  const totalVolume = 1_238_600_000 + journals.slice(4).reduce((acc, j) => acc + j.debit, 0);

  return (
    <>
      <div className="flex flex-col gap-gutter-md flex-1">
        {/* Mobile KPI Summary Card */}
        <article className="lg:hidden bento-reveal bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-gutter-sm glass-bento">
          <div className="flex items-center justify-between">
            <h1 className="font-title text-title-md text-on-surface">دفتر کل و اسناد حسابداری</h1>
            <span className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm bg-success-container text-on-success-container">
              <span className="w-1.5 h-1.5 rounded-full bg-success live-dot-success" aria-hidden="true" />
              <span className="font-label text-label-sm">متوازن</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-gutter-md">
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-on-surface">کل اسناد ثبت‌شده</span>
              <span className="font-headline text-headline-lg text-primary tabular-nums">
                {toPersianDigits(totalCount)} سند
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-on-surface">تراز کل (ریال)</span>
              <span className="font-headline text-headline-lg text-on-surface tabular-nums" dir="ltr">
                {`${(totalVolume / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`}
              </span>
            </div>
          </div>
        </article>

        {/* Desktop Top KPI Strip */}
        <section className="hidden lg:grid grid-cols-3 gap-gutter-md items-stretch">
          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">کل اسناد دفتر روزنامه</span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-primary tabular-nums">
                  {toPersianDigits(totalCount)}
                </span>
                <span className="font-label text-label-sm text-on-surface">سند ثبت‌شده</span>
              </div>
              <span className="font-label text-label-sm text-positive-text">
                {toPersianDigits(postedTotal)} قطعی · {toPersianDigits(draftTotal)} پیش‌نویس
              </span>
            </div>
            <span className="w-11 h-11 rounded-md bg-surface-container-lowest/90 border border-outline-variant flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                receipt_long
              </span>
            </span>
          </article>

          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">
                تراز کل بدهکار و بستانکار
              </span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {toPersianDigits(
                    (totalVolume / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })
                  )}
                  M
                </span>
                <span className="font-label text-label-sm text-on-surface">ریال</span>
              </div>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-success live-dot-success" aria-hidden="true" />
                <span className="font-label text-label-sm text-positive-text">
                  تراز آزمایشی متوازن (اختلاف ۰)
                </span>
              </span>
            </div>
            <span className="w-11 h-11 rounded-md bg-surface-container-lowest/90 border border-outline-variant flex items-center justify-center text-positive-text">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                balance
              </span>
            </span>
          </article>

          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">گردش نقدی اسناد امروز</span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-positive-text tabular-nums">
                  +۲۴.۴M
                </span>
                <span className="font-label text-label-sm text-on-surface">ریال خالص</span>
              </div>
              <span className="font-label text-label-sm text-on-surface">
                ۱۸ سند تطبیق‌یافته با سامانه مودیان
              </span>
            </div>
            <svg className="w-20 h-11 text-positive-text shrink-0" viewBox="0 0 80 44" fill="none" aria-hidden="true">
              <path d="M4 36L20 26L36 30L56 14L75 8V40H4V36Z" fill="currentColor" fillOpacity="0.16" />
              <path
                d="M4 36L20 26L36 30L56 14L75 8"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="75" cy="8" r="3" fill="currentColor" />
            </svg>
          </article>
        </section>

        {/* Main 12-Col Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md flex-1 items-stretch">
          {/* Chart of Accounts Sidebar */}
          <section className="lg:col-span-4 flex flex-col">
            <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm lg:gap-gutter-md glass-bento">
              <header className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-on-surface">شجره حساب‌ها (کدینگ کل)</h2>
                <span className="hidden lg:inline-flex px-gutter-sm py-0.5 rounded-sm bg-surface-container-low text-on-surface">
                  <span className="font-label text-label-sm">۵ گروه اصلی</span>
                </span>
                <span className="lg:hidden material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                  account_tree
                </span>
              </header>

              <div role="tablist" aria-label="فیلتر گروه حساب" className="hidden lg:flex flex-wrap items-center gap-gutter-xs">
                {[
                  { id: 'all', label: 'همه' },
                  { id: 'asset', label: 'دارایی‌ها' },
                  { id: 'liability', label: 'بدهی‌ها' },
                  { id: 'pnl', label: 'درآمد و هزینه' },
                ].map((tab) => {
                  const active = acctFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() =>
                        triggerLoad(() => setAcctFilter(tab.id as typeof acctFilter))
                      }
                      className={`px-gutter-md py-1 rounded-full cursor-pointer transition-colors ${
                        active
                          ? 'bg-primary text-on-primary shadow-sm'
                          : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      <span className="font-label text-label-sm">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-gutter-xs lg:gap-gutter-sm">
                {visibleAccounts.map((acc, idx) => (
                  <button
                    key={acc.code}
                    type="button"
                    onClick={() =>
                      onInspectAccount({
                        code: acc.code,
                        title: acc.title,
                        balanceLabel: acc.balanceLabel,
                        groupLabel: `${toPersianDigits(acc.subCount)} حساب معین`,
                      })
                    }
                    className={`${
                      idx >= 3 ? 'hidden lg:flex' : 'flex'
                    } rounded-md bg-surface-container-lowest/85 border p-gutter-sm lg:p-gutter-md items-center justify-between gap-gutter-sm glass-bento-inner text-right cursor-pointer hover:border-primary/50 transition-colors ${
                      highlightedId === acc.code ? 'border-primary ring-1 ring-primary' : 'border-outline-variant'
                    }`}
                  >
                    <div className="flex items-center gap-gutter-sm">
                      <span
                        className={`hidden lg:flex w-8 h-8 rounded-md bg-surface-container-low items-center justify-center ${acc.accentClass}`}
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          {acc.icon}
                        </span>
                      </span>
                      <div className="flex flex-col">
                        <span className="font-title text-title-sm text-on-surface">{acc.title}</span>
                        <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                          {acc.code} · {toPersianDigits(acc.subCount)} معین
                        </span>
                      </div>
                    </div>
                    <span className="font-title text-title-sm text-on-surface tabular-nums" dir="ltr">
                      {acc.balanceLabel}
                    </span>
                  </button>
                ))}
              </div>
            </article>
          </section>

          {/* Journal Entries Table & Lines */}
          <section className="lg:col-span-8 flex flex-col gap-gutter-md">
            <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm lg:gap-gutter-md glass-bento">
              <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <h2 className="hidden lg:block font-title text-title-md text-on-surface">
                    دفتر روزنامه و اسناد حسابداری
                  </h2>
                  <h2 className="lg:hidden font-title text-title-md text-on-surface">
                    اسناد روزنامه اخیر
                  </h2>
                  <span className="hidden lg:inline-flex px-gutter-sm py-0.5 rounded-sm bg-success-container text-on-success-container">
                    <span className="font-label text-label-sm">دوره آذر ۱۴۰۴</span>
                  </span>
                </div>

                <div className="flex items-center gap-gutter-xs flex-wrap">
                  {[
                    { id: 'all', label: 'همه' },
                    { id: 'posted', label: 'قطعی' },
                    { id: 'draft', label: 'پیش‌نویس' },
                  ].map((tab) => {
                    const active = jvFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => triggerLoad(() => setJvFilter(tab.id as typeof jvFilter))}
                        className={`px-gutter-sm lg:px-gutter-md py-1 rounded-full cursor-pointer transition-colors ${
                          active
                            ? 'bg-primary text-on-primary shadow-sm'
                            : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <span className="font-label text-label-sm">{tab.label}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={onOpenNewJournal}
                    className="hidden lg:inline-flex items-center gap-1 px-gutter-md py-1.5 rounded-md bg-primary text-on-primary shadow-sm cursor-pointer hover:opacity-95 transition-opacity"
                  >
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      add
                    </span>
                    <span className="font-label text-label-md">ثبت سند جدید</span>
                  </button>
                </div>
              </header>

              {/* Desktop Journal Table */}
              <div className="hidden lg:block bg-surface-container-lowest/95 rounded-md border border-outline-variant overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-outline-variant bg-surface-container-low">
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">شماره سند</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">تاریخ</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">شرح سند</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                        <span className="font-label text-label-sm text-on-surface-variant">بدهکار (ریال)</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                        <span className="font-label text-label-sm text-on-surface-variant">بستانکار (ریال)</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                        <span className="font-label text-label-sm text-on-surface-variant">وضعیت</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {visibleJournals.map((jv) => {
                      const isSelected = activeJournal?.id === jv.id;
                      return (
                        <tr
                          key={jv.id}
                          onClick={() => setSelectedJournalId(jv.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-surface-container-low/80' : 'hover:bg-surface-container-low/50'
                          }`}
                        >
                          <td className="px-gutter-md py-gutter-sm">
                            <span
                              className={`font-mono text-mono-sm ${
                                isSelected ? 'text-primary font-semibold' : 'text-on-surface'
                              }`}
                              dir="ltr"
                            >
                              {jv.id}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <span className="font-body text-body-sm text-on-surface tabular-nums">
                              {jv.date}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <div className="flex flex-col">
                              <span className="font-body text-body-sm text-on-surface">{jv.description}</span>
                              {jv.costCenter && (
                                <span className="font-label text-label-sm text-on-surface-variant">
                                  مرکز هزینه: {getCostCenterLabel(jv.costCenter)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            <span className="font-body text-body-sm text-on-surface tabular-nums">
                              {formatRial(jv.debit)}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            <span className="font-body text-body-sm text-on-surface tabular-nums">
                              {formatRial(jv.credit)}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            {jv.status === 'posted' ? (
                              <span className="inline-flex px-gutter-sm py-0.5 rounded-sm bg-success-container text-on-success-container">
                                <span className="font-label text-label-sm">قطعی</span>
                              </span>
                            ) : canApproveJournals ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onFinalizeJournal(jv.id);
                                }}
                                title="کلیک برای تایید قطعی سند"
                                className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm bg-warning-container text-on-warning-container hover:opacity-85 cursor-pointer"
                              >
                                <span className="font-label text-label-sm">پیش‌نویس · تایید</span>
                              </button>
                            ) : (
                              <span
                                title="تایید سند نیازمند نقش حسابدار یا مدیر مالی است"
                                className="inline-flex px-gutter-sm py-0.5 rounded-sm bg-surface-container text-on-surface-variant font-label text-label-sm"
                              >
                                پیش‌نویس (قفل دسترسی)
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Journal Feed */}
              <div className="lg:hidden flex flex-col gap-gutter-xs">
                {visibleJournals.map((jv, idx) => (
                  <button
                    key={jv.id}
                    type="button"
                    onClick={() => setSheetJournal(jv)}
                    className={`${
                      idx >= 3 && jvFilter === 'all' ? 'hidden' : 'flex'
                    } cursor-pointer rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-sm flex-col gap-1 glass-bento-inner text-right`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`font-mono text-mono-sm ${
                          idx === 0 ? 'text-primary' : 'text-on-surface'
                        }`}
                        dir="ltr"
                      >
                        {jv.id}
                      </span>
                      <span
                        className={`inline-flex px-gutter-sm py-0.5 rounded-sm ${
                          jv.status === 'posted'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        <span className="font-label text-label-sm">
                          {jv.status === 'posted' ? 'قطعی' : 'پیش‌نویس'}
                        </span>
                      </span>
                    </div>
                    <span className="font-body text-body-sm text-on-surface">{jv.description}</span>
                    <span className="font-title text-title-sm text-on-surface tabular-nums">
                      {formatRial(jv.debit)} ریال
                    </span>
                  </button>
                ))}
              </div>

              {/* Selected Journal Entry Lines Preview (Desktop) */}
              {activeJournal && (
                <div className="hidden lg:flex rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-md flex-col gap-gutter-sm glass-bento-inner">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-title text-title-sm text-on-surface">
                        آرتیکل‌های سند فعال:{' '}
                        <span className="font-mono text-primary" dir="ltr">
                          {activeJournal.id}
                        </span>
                      </span>
                      <span className="px-2 py-0.5 rounded-sm bg-surface-container text-on-surface-variant font-label text-label-sm">
                        {getCostCenterLabel(activeJournal.costCenter)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeJournal.status === 'draft' && canApproveJournals && (
                        <button
                          type="button"
                          onClick={() => onFinalizeJournal(activeJournal.id)}
                          className="px-gutter-sm py-1 rounded-sm bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                        >
                          تایید قطعی سند
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPrintJournal(activeJournal)}
                        className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-sm bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container font-label text-label-sm cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          print
                        </span>
                        چاپ سند (A4)
                      </button>
                      <span className="font-label text-label-sm text-positive-text">
                        بدهکار = بستانکار (متوازن)
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
                    {activeJournal.lines.map((line, idx) => (
                      <div
                        key={`${activeJournal.id}-line-${idx}`}
                        className="rounded-sm bg-surface-container-low p-gutter-sm flex items-center justify-between gap-2"
                      >
                        <span className="font-body text-body-sm text-on-surface truncate">
                          {line.accountCode} · {line.accountTitle}
                        </span>
                        <span className="font-mono text-mono-sm text-on-surface tabular-nums shrink-0" dir="ltr">
                          {line.amount} {line.side}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          </section>
        </div>
      </div>

      {/* Mobile Journal Detail Bottom Sheet */}
      {sheetJournal && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setSheetJournal(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full rounded-t-lg bg-surface-container-lowest border-t border-outline-variant p-gutter-md flex flex-col gap-gutter-sm shadow-xl">
            <div className="w-10 h-1 rounded-full bg-outline-variant mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-md text-on-surface">
                سند <span dir="ltr">{sheetJournal.id}</span>
              </h3>
              <button
                type="button"
                onClick={() => setSheetJournal(null)}
                aria-label="بستن پنل"
                className="w-7 h-7 rounded-full bg-surface-container-low text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              {sheetJournal.description} · مبلغ {formatMillionsLtr(sheetJournal.debit)} ریال
            </p>
            <div className="flex flex-col gap-1">
              {sheetJournal.lines.map((line, idx) => (
                <div
                  key={`${sheetJournal.id}-sheet-${idx}`}
                  className="rounded-sm bg-surface-container-low p-gutter-xs flex items-center justify-between gap-2"
                >
                  <span className="font-body text-body-sm text-on-surface truncate">
                    {line.accountCode} · {line.accountTitle}
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface tabular-nums shrink-0" dir="ltr">
                    {line.amount} {line.side}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-gutter-xs pt-gutter-xs">
              <button
                type="button"
                onClick={() => {
                  const target = sheetJournal;
                  setSheetJournal(null);
                  onPrintJournal(target);
                }}
                className="inline-flex items-center gap-1 px-gutter-md py-1.5 rounded-md bg-surface-container-low border border-outline-variant text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  print
                </span>
                <span className="font-label text-label-sm">چاپ A4</span>
              </button>

              {sheetJournal.status === 'draft' && canApproveJournals ? (
                <button
                  type="button"
                  onClick={() => {
                    onFinalizeJournal(sheetJournal.id);
                    setSheetJournal(null);
                  }}
                  className="px-gutter-md py-1.5 rounded-md bg-primary text-on-primary cursor-pointer"
                >
                  <span className="font-label text-label-sm">تایید قطعی سند</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSheetJournal(null)}
                  className="px-gutter-md py-1.5 rounded-md bg-success-container text-on-success-container cursor-pointer"
                >
                  <span className="font-label text-label-sm">
                    {sheetJournal.status === 'posted' ? 'سند قطعی شده است' : 'پیش‌نویس'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
