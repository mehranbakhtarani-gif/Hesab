import React, { useState } from 'react';
import { formatMillionsLtr, formatRial, parseNumericInput, toPersianDigits } from '../data/accountingData';
import { CheckScheduleItem, InvoiceItem, JournalEntry } from '../types';
import { InvoiceMaturityBucket, classifyInvoiceMaturity } from '../data/invoiceMaturity';
import { InvoiceMaturityTimeline } from './InvoiceMaturityTimeline';
import { calculateSupplierInvoiceOutstanding, type SupplierInvoicePayment, type SupplierInvoicePaymentInput, type SupplierInvoiceRecord } from '../data/supplierInvoices';

interface InvoicesWorkspaceProps {
  invoices: InvoiceItem[];
  checks: CheckScheduleItem[];
  journals: JournalEntry[];
  supplierInvoices: SupplierInvoiceRecord[];
  supplierInvoicePayments: SupplierInvoicePayment[];
  onRecordSupplierPayment: (input: SupplierInvoicePaymentInput) => void;
  onReverseSupplierPayment: (paymentId: string) => void;
  onConfirmSupplierPaymentReversal: (paymentId: string) => void;
  onSettleInvoice: (id: string) => void;
  onAddInvoice: (inv: Omit<InvoiceItem, 'id'>) => void;
  onToggleCheck: (id: string) => void;
  onOpenBankReconcile: () => void;
  onPrintInvoice: (inv: InvoiceItem) => void;
  canReconcileBank: boolean;
  canManageInvoices: boolean;
  triggerLoad: (cb?: () => void) => void;
}

export const InvoicesWorkspace: React.FC<InvoicesWorkspaceProps> = ({
  invoices,
  checks,
  journals,
  supplierInvoices,
  supplierInvoicePayments,
  onRecordSupplierPayment,
  onReverseSupplierPayment,
  onConfirmSupplierPaymentReversal,
  onSettleInvoice,
  onAddInvoice,
  onToggleCheck,
  onOpenBankReconcile,
  onPrintInvoice,
  canReconcileBank,
  canManageInvoices,
  triggerLoad,
}) => {
  const [filter, setFilter] = useState<'all' | 'ar' | 'ap'>('all');
  const [checkViewMode, setCheckViewMode] = useState<'list' | 'calendar'>('list');
  const [activeMaturityBucket, setActiveMaturityBucket] = useState<InvoiceMaturityBucket>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [counterparty, setCounterparty] = useState('');
  const [docType, setDocType] = useState<'ar' | 'ap'>('ar');
  const [amountInput, setAmountInput] = useState('۶۵,۰۰۰,۰۰۰');
  const [activeAging, setActiveAging] = useState<string>('۰-۳۰ روز: ۶۴٪ وصول جاری');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentReference, setPaymentReference] = useState('');

  const visibleInvoices = (filter === 'all' ? invoices : invoices.filter((inv) => inv.type === filter))
    .filter((invoice) => activeMaturityBucket === 'all' || classifyInvoiceMaturity(invoice) === activeMaturityBucket);

  // Base balances aligned with Stitch designs, adjusting as invoices are settled/added
  const settledArReduction = invoices
    .filter((i) => i.type === 'ar' && i.status === 'settled')
    .reduce((sum, i) => sum + i.amount, 0);
  const addedAr = invoices
    .slice(4)
    .filter((i) => i.type === 'ar')
    .reduce((sum, i) => sum + i.amount, 0);
  const arTotal = Math.max(0, 482_900_000 + addedAr - settledArReduction);

  const settledApReduction = invoices
    .filter((i) => i.type === 'ap' && i.status === 'settled' && i.id !== 'inv-4')
    .reduce((sum, i) => sum + i.amount, 0);
  const addedAp = invoices
    .slice(4)
    .filter((i) => i.type === 'ap')
    .reduce((sum, i) => sum + i.amount, 0);
  const apTotal = Math.max(0, 315_400_000 + addedAp - settledApReduction);

  const netPosition = arTotal - apTotal;

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseNumericInput(amountInput) || 50_000_000;
    const prefix = docType === 'ar' ? 'INV' : 'BILL';
    const num = Math.floor(4415 + invoices.length * 3);
    onAddInvoice({
      counterparty: counterparty.trim() || 'شرکت بازرگانی اطلس',
      docNumber: `${prefix}-${num}`,
      dueDate: '۱۴۰۴/۱۰/۱۸',
      amount,
      type: docType,
      status: docType === 'ar' ? 'current' : 'pending',
      statusLabel: docType === 'ar' ? 'وصول جاری' : 'در انتظار پرداخت',
    });
    setCounterparty('');
    setNewModalOpen(false);
  };

  return (
    <>
      <div className="flex flex-col gap-gutter-md flex-1">
        {/* Mobile AR/AP Summary Card */}
        <article className="lg:hidden bento-reveal bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-gutter-sm glass-bento">
          <h1 className="font-title text-title-md text-on-surface">حساب‌های دریافتنی و پرداختنی</h1>
          <div className="grid grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">دریافتنی (AR)</span>
              <span className="font-headline text-headline-lg text-positive-text tabular-nums" dir="ltr">
                {formatMillionsLtr(arTotal)}
              </span>
              <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                <div className="progress-fill h-full w-4/5 rounded-full bg-success" />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">پرداختنی (AP)</span>
              <span className="font-headline text-headline-lg text-primary tabular-nums" dir="ltr">
                {formatMillionsLtr(apTotal)}
              </span>
              <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                <div className="progress-fill h-full w-3/5 rounded-full bg-primary" />
              </div>
            </div>
          </div>
        </article>

        {/* Mobile Aging Breakdown */}
        <article className="lg:hidden bento-reveal bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-gutter-sm glass-bento">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-on-surface">تحلیل سنی مطالبات</h2>
            <span className="font-label text-label-sm text-tertiary tabular-nums">
              خالص: +{toPersianDigits((netPosition / 1_000_000).toFixed(1))}M
            </span>
          </div>
          <div className="grid grid-cols-4 gap-gutter-xs items-end h-14">
            {[
              { label: '۰-۳۰', h: 'h-9', color: 'bg-success/85', detail: '۰-۳۰ روز: ۶۴٪ وصول جاری' },
              { label: '۳۱-۶۰', h: 'h-6', color: 'bg-tertiary/85', detail: '۳۱-۶۰ روز: ۲۱٪ در جریان' },
              { label: '۶۱-۹۰', h: 'h-4', color: 'bg-warning/85', detail: '۶۱-۹۰ روز: ۱۰٪ پیگیری' },
              { label: '+۹۰', h: 'h-2', color: 'bg-primary/85', detail: 'بیش از ۹۰ روز: ۵٪ معوق' },
            ].map((bar) => (
              <button
                key={bar.label}
                type="button"
                onClick={() => setActiveAging(bar.detail)}
                className="flex flex-col items-center gap-0.5 h-full justify-end cursor-pointer"
              >
                <span className={`bar-col w-full ${bar.h} rounded-sm ${bar.color}`} />
                <span className="font-label text-label-sm text-on-surface">{bar.label}</span>
              </button>
            ))}
          </div>
        </article>

        {/* Desktop Top Summary Cards */}
        <section className="hidden lg:grid grid-cols-3 gap-gutter-md items-stretch">
          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm glass-bento">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface">
                حساب‌های دریافتنی (بدهکاران · ۱۰۴۰۱)
              </span>
              <span className="material-symbols-outlined text-title-md text-positive-text" aria-hidden="true">
                south_west
              </span>
            </div>
            <div className="flex items-baseline gap-gutter-xs">
              <span className="font-headline text-headline-lg text-positive-text tabular-nums">
                {formatRial(arTotal)}
              </span>
              <span className="font-label text-label-sm text-on-surface">ریال</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
              <div className="h-full w-4/5 rounded-full bg-success progress-fill" />
            </div>
          </article>

          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm glass-bento">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface">
                حساب‌های پرداختنی (بستانکاران · ۳۰۱۰۱)
              </span>
              <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                north_east
              </span>
            </div>
            <div className="flex items-baseline gap-gutter-xs">
              <span className="font-headline text-headline-lg text-primary tabular-nums">
                {formatRial(apTotal)}
              </span>
              <span className="font-label text-label-sm text-on-surface">ریال</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
              <div className="h-full w-3/5 rounded-full bg-primary progress-fill" />
            </div>
          </article>

          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm glass-bento">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface" title={activeAging}>
                تحلیل سنی مطالبات (Aging)
              </span>
              <span className="font-label text-label-sm text-tertiary tabular-nums" title={activeAging}>
                خالص: +{toPersianDigits((netPosition / 1_000_000).toFixed(1))}M
              </span>
            </div>
            <div className="grid grid-cols-4 gap-gutter-xs items-end h-12">
              {[
                { label: '۰-۳۰', h: 'h-9', color: 'bg-success/85', detail: '۰-۳۰ روز: ۶۴٪ وصول جاری' },
                { label: '۳۱-۶۰', h: 'h-6', color: 'bg-tertiary/85', detail: '۳۱-۶۰ روز: ۲۱٪ در جریان' },
                { label: '۶۱-۹۰', h: 'h-4', color: 'bg-warning/85', detail: '۶۱-۹۰ روز: ۱۰٪ پیگیری' },
                { label: '+۹۰', h: 'h-2', color: 'bg-primary/85', detail: 'بیش از ۹۰ روز: ۵٪ معوق' },
              ].map((bar) => (
                <button
                  key={bar.label}
                  type="button"
                  title={bar.detail}
                  onClick={() => setActiveAging(bar.detail)}
                  onMouseEnter={() => setActiveAging(bar.detail)}
                  className="flex flex-col items-center gap-0.5 h-full justify-end cursor-pointer"
                >
                  <span className={`w-full ${bar.h} rounded-sm ${bar.color} bar-col`} />
                  <span className="font-label text-label-sm text-on-surface">{bar.label}</span>
                </button>
              ))}
            </div>
            <span className="font-label text-label-sm text-on-surface-variant truncate">{activeAging}</span>
          </article>
        </section>

        <InvoiceMaturityTimeline
          invoices={invoices}
          activeBucket={activeMaturityBucket}
          onSelectBucket={setActiveMaturityBucket}
        />

        {/* Main 12-Col Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md flex-1 items-stretch">
          {/* Invoices & Counterparties Table (8 cols) */}
          <section className="lg:col-span-8 flex flex-col">
            <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm lg:gap-gutter-md glass-bento">
              <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="hidden lg:block font-title text-title-md text-on-surface">
                  مدیریت فاکتورها و تعهدات طرف‌حساب
                </h2>
                <h2 className="lg:hidden font-title text-title-md text-on-surface">
                  فاکتورها و سررسیدها
                </h2>
                <div className="flex items-center gap-gutter-xs flex-wrap">
                  {[
                    { id: 'all', desktopLabel: 'همه', mobileLabel: 'همه' },
                    { id: 'ar', desktopLabel: 'دریافتنی (AR)', mobileLabel: 'دریافتنی' },
                    { id: 'ap', desktopLabel: 'پرداختنی (AP)', mobileLabel: 'پرداختنی' },
                  ].map((tab) => {
                    const active = filter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => triggerLoad(() => setFilter(tab.id as typeof filter))}
                        className={`px-gutter-sm lg:px-gutter-md py-1 rounded-full cursor-pointer transition-colors ${
                          active
                            ? 'bg-primary text-on-primary shadow-sm'
                            : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <span className="hidden lg:inline font-label text-label-sm">{tab.desktopLabel}</span>
                        <span className="lg:hidden font-label text-label-sm">{tab.mobileLabel}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={!canReconcileBank}
                    onClick={onOpenBankReconcile}
                    title={canReconcileBank ? 'تطبیق خودکار صورتحساب بانکی' : 'نیازمند دسترسی حسابدار یا مدیر مالی'}
                    className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <span className="material-symbols-outlined text-title-sm text-positive-text" aria-hidden="true">
                      account_balance
                    </span>
                    <span className="font-label text-label-sm">تطبیق بانکی (CSV)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewModalOpen(true)}
                    className="hidden lg:inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
                      add
                    </span>
                    <span className="font-label text-label-sm">ثبت فاکتور</span>
                  </button>
                </div>
              </header>

              {/* Desktop Table */}
              <div className="hidden lg:block bg-surface-container-lowest/95 rounded-md border border-outline-variant overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-outline-variant bg-surface-container-low">
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">طرف‌حساب</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">شماره فاکتور</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">سررسید</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                        <span className="font-label text-label-sm text-on-surface-variant">مبلغ (ریال)</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                        <span className="font-label text-label-sm text-on-surface-variant">وضعیت</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {visibleInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedInvoice(inv)}
                        className="hover:bg-surface-container-low cursor-pointer transition-colors"
                      >
                        <td className="px-gutter-md py-gutter-sm">
                          <span className="font-body text-body-sm text-on-surface">
                            {inv.counterparty}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                            {inv.docNumber}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <span className="font-body text-body-sm text-on-surface tabular-nums">
                            {inv.dueDate}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-end">
                          <span
                            className={`font-body text-body-sm tabular-nums ${
                              inv.type === 'ar' ? 'text-positive-text' : 'text-primary'
                            }`}
                          >
                            {formatRial(inv.amount)}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-end">
                          <span
                            className={`inline-flex px-gutter-sm py-0.5 rounded-sm ${
                              inv.status === 'current' || inv.status === 'settled'
                                ? 'bg-success-container text-on-success-container'
                                : inv.status === 'due_soon'
                                ? 'bg-error-container text-on-error-container'
                                : 'bg-warning-container text-on-warning-container'
                            }`}
                          >
                            <span className="font-label text-label-sm">{inv.statusLabel}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Counterparty Cards */}
              <div className="lg:hidden flex flex-col gap-gutter-xs">
                {visibleInvoices.map((inv, idx) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => setSelectedInvoice(inv)}
                    className={`${
                      idx >= 2 && filter === 'all' ? 'hidden' : 'flex'
                    } cursor-pointer rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-sm items-center justify-between glass-bento-inner text-right`}
                  >
                    <div className="flex flex-col">
                      <span className="font-title text-title-sm text-on-surface">{inv.counterparty}</span>
                      <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                        {inv.docNumber} · {inv.dueDate}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-0.5">
                      <span
                        className={`font-title text-title-sm tabular-nums ${
                          inv.type === 'ar' ? 'text-positive-text' : 'text-primary'
                        }`}
                        dir="ltr"
                      >
                        {inv.type === 'ar' ? '+' : '-'}
                        {formatMillionsLtr(inv.amount)}
                      </span>
                      <span
                        className={`inline-flex px-gutter-sm py-0.5 rounded-sm ${
                          inv.status === 'current' || inv.status === 'settled'
                            ? 'bg-success-container text-on-success-container'
                            : inv.status === 'due_soon'
                            ? 'bg-error-container text-on-error-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        <span className="font-label text-label-sm">{inv.statusLabel}</span>
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </article>
          </section>

          {/* Check & Due Schedule Sidebar (4 cols desktop) */}
          <section className="hidden lg:flex lg:col-span-4 flex-col gap-gutter-md">
            <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento">
              <header className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-on-surface">سررسید چک‌ها و صیاد</h2>
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-surface-container-low border border-outline-variant">
                  <button
                    type="button"
                    onClick={() => setCheckViewMode('list')}
                    className={`px-2 py-0.5 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                      checkViewMode === 'list' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
                    }`}
                  >
                    لیست
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckViewMode('calendar')}
                    className={`px-2 py-0.5 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                      checkViewMode === 'calendar' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
                    }`}
                  >
                    تقویم صیاد
                  </button>
                </div>
              </header>

              {checkViewMode === 'list' ? (
                <div className="flex flex-col gap-gutter-sm">
                  {checks.map((chk) => (
                    <button
                      key={chk.id}
                      type="button"
                      onClick={() => onToggleCheck(chk.id)}
                      className={`rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-md flex items-center justify-between glass-bento-inner text-right cursor-pointer hover:border-primary/40 transition-colors ${
                        chk.settled ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="font-title text-title-sm text-on-surface">
                          {chk.title} {chk.settled ? '· پاس شد' : ''}
                        </span>
                        <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                          {chk.ref}
                        </span>
                      </div>
                      <span
                        className={`font-title text-title-sm tabular-nums ${
                          chk.settled
                            ? 'text-positive-text line-through'
                            : chk.tone === 'primary'
                            ? 'text-primary'
                            : chk.tone === 'success'
                            ? 'text-positive-text'
                            : 'text-on-surface'
                        }`}
                        dir="ltr"
                      >
                        {chk.amountLabel}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-sm">
                  {checks.map((chk) => (
                    <div
                      key={`${chk.id}-cal`}
                      className="rounded-md bg-surface-container-lowest/85 border border-outline-variant p-gutter-sm flex flex-col gap-1.5 glass-bento-inner"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-container text-on-surface font-mono text-mono-sm">
                          <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                            calendar_month
                          </span>
                          {chk.dueDateJalali ?? '۱۴۰۴/۱۰/۰۵'}
                        </span>
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded-sm font-label text-label-sm ${
                            chk.settled
                              ? 'bg-success-container text-on-success-container'
                              : chk.sayadStatus === 'registered'
                              ? 'bg-tertiary-container text-on-tertiary-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {chk.settled
                            ? 'پاس شده'
                            : chk.sayadStatus === 'registered'
                            ? 'ثبت‌شده در صیاد'
                            : 'در انتظار تایید صیاد'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-title text-title-sm text-on-surface">{chk.title}</span>
                        <button
                          type="button"
                          onClick={() => onToggleCheck(chk.id)}
                          className="font-title text-title-sm text-primary tabular-nums cursor-pointer hover:underline"
                          dir="ltr"
                        >
                          {chk.amountLabel}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </section>
        </div>
      </div>

      {/* Invoice Detail / Settle Sheet / Modal */}
      {selectedInvoice && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end lg:items-center lg:justify-center px-0 lg:px-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-label="جزئیات فاکتور"
        >
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setSelectedInvoice(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full lg:max-w-md rounded-t-lg lg:rounded-lg bg-surface-container-lowest border border-outline-variant p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm shadow-xl">
            <div className="lg:hidden w-10 h-1 rounded-full bg-outline-variant mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-md text-on-surface">
                {selectedInvoice.counterparty}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                aria-label="بستن پنل"
                className="w-7 h-7 rounded-full bg-surface-container-low text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              شناسه و سررسید: <span dir="ltr">{selectedInvoice.docNumber} · {selectedInvoice.dueDate}</span>
            </p>
            <div className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-sm flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface">مبلغ فاکتور</span>
                <span className="font-title text-title-sm text-on-surface tabular-nums">{formatRial(selectedInvoice.amount)} ریال</span>
              </div>
              {(() => {
                const linkedSupplierInvoice = supplierInvoices.find((invoice) => `AP-${invoice.id}` === selectedInvoice.id);
                if (!linkedSupplierInvoice) return null;
                const balance = calculateSupplierInvoiceOutstanding(linkedSupplierInvoice, supplierInvoicePayments);
                return (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-on-surface-variant">پرداخت‌شده</span>
                      <span className="tabular-nums">{formatRial(balance.paidAmount)} ریال</span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-on-surface-variant">مانده بدهی</span>
                      <span className="tabular-nums">{formatRial(balance.outstandingAmount)} ریال</span>
                    </div>
                    {supplierInvoicePayments.filter((payment) => payment.supplierInvoiceId === linkedSupplierInvoice.id).map((payment) => {
                      const originalPaymentJournal = journals.find((entry) => entry.id === `AP-PAY-${payment.id}`);
                      const reversalJournal = payment.reversalJournalId ? journals.find((entry) => entry.id === payment.reversalJournalId) : undefined;
                      return (
                        <div key={payment.id} className="border-t border-outline-variant pt-2 flex flex-col gap-1">
                          <div className="flex items-center justify-between text-xs">
                            <span>پرداخت · {payment.bankReference}</span>
                            <span className="tabular-nums">{formatRial(payment.amount)} ریال</span>
                          </div>
                          {payment.reversedAt ? (
                            <span className="text-xs text-warning">برگشت پرداخت ثبت شده</span>
                          ) : payment.reversalJournalId ? (
                            reversalJournal?.status === 'posted' ? (
                              <button type="button" onClick={() => onConfirmSupplierPaymentReversal(payment.id)} className="self-start text-xs text-primary underline">اعمال برگشت در حساب پرداختنی</button>
                            ) : <span className="text-xs text-on-surface-variant">سند برگشت در انتظار تأیید و ثبت قطعی است.</span>
                          ) : originalPaymentJournal?.status === 'posted' ? (
                            <button type="button" onClick={() => onReverseSupplierPayment(payment.id)} className="self-start text-xs text-error underline">ایجاد سند پیش‌نویس برگشت پرداخت</button>
                          ) : <span className="text-xs text-on-surface-variant">سند پرداخت هنوز قطعی نشده است.</span>}
                        </div>
                      );
                    })}
                  </>
                );
              })()}
            </div>
            <div className="flex items-center justify-between gap-gutter-xs pt-gutter-xs">
              <button
                type="button"
                onClick={() => {
                  const inv = selectedInvoice;
                  setSelectedInvoice(null);
                  onPrintInvoice(inv);
                }}
                className="inline-flex items-center gap-1 px-gutter-md py-1.5 rounded-md bg-surface-container-low border border-outline-variant text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  print
                </span>
                <span className="font-label text-label-sm">چاپ فاکتور رسمی</span>
              </button>

              {selectedInvoice.type === 'ap' && supplierInvoices.some((invoice) => `AP-${invoice.id}` === selectedInvoice.id) ? (
                (() => {
                  const linked = supplierInvoices.find((invoice) => `AP-${invoice.id}` === selectedInvoice.id)!;
                  const balance = calculateSupplierInvoiceOutstanding(linked, supplierInvoicePayments);
                  const liabilityJournal = journals.find((entry) => entry.id === `AP-INV-${linked.id}`);
                  return !canManageInvoices ? (
                    <span className="text-xs text-error">نقش فعلی مجوز ثبت پرداخت تأمین‌کننده را ندارد.</span>
                  ) : !liabilityJournal || liabilityJournal.status !== 'posted' ? (
                    <span className="text-xs text-warning">برای ثبت پرداخت، ابتدا سند شناسایی بدهی تأمین‌کننده باید در دفتر کل تأیید و قطعی شود.</span>
                  ) : balance.outstandingAmount > 0 ? (
                    <form className="w-full flex flex-col gap-2" onSubmit={(event) => {
                      event.preventDefault();
                      const amount = parseNumericInput(paymentAmount);
                      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > balance.outstandingAmount || !paymentReference.trim() || !paymentDate) return;
                      const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `PAY-${Date.now()}`;
                      onRecordSupplierPayment({
                        id, supplierInvoiceId: linked.id, amount, paymentDate, bankReference: paymentReference.trim(),
                      });
                      setPaymentAmount('');
                      setPaymentReference('');
                      setSelectedInvoice(null);
                    }}>
                      <label className="flex flex-col gap-1 text-xs text-on-surface-variant">مبلغ پرداخت (ریال)
                        <input required type="number" min="1" max={balance.outstandingAmount} step="1" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-on-surface-variant">تاریخ پرداخت
                        <input required type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-on-surface-variant">شماره مرجع بانکی
                        <input required value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" />
                      </label>
                      <button type="submit" className="px-gutter-md py-1.5 rounded-md bg-primary text-on-primary cursor-pointer">
                        <span className="font-label text-label-sm">ثبت پرداخت و ایجاد سند پیش‌نویس</span>
                      </button>
                    </form>
                  ) : <span className="font-label text-label-sm text-success">بدهی تسویه شده است</span>;
                })()
              ) : selectedInvoice.type === 'ap' ? (
                <span className="text-xs text-on-surface-variant">برای جلوگیری از تسویه بدون سند بانکی، پرداخت این فاکتور باید از مسیر سفارش خرید و فاکتور تأمین‌کننده ثبت شود.</span>
              ) : selectedInvoice.status !== 'settled' ? (
                <button type="button" onClick={() => { onSettleInvoice(selectedInvoice.id); setSelectedInvoice(null); }} className="px-gutter-md py-1.5 rounded-md bg-primary text-on-primary cursor-pointer">
                  <span className="font-label text-label-sm">ثبت وصول</span>
                </button>
              ) : (
                <button type="button" onClick={() => setSelectedInvoice(null)} className="px-gutter-md py-1.5 rounded-md bg-success-container text-on-success-container cursor-pointer">
                  <span className="font-label text-label-sm">وصول شده</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Invoice Modal */}
      {newModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ثبت فاکتور جدید"
          className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNewModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-md text-on-surface">ثبت فاکتور / تعهد جدید</h3>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                aria-label="بستن"
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <form onSubmit={handleCreateInvoice} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">نام طرف‌حساب</span>
                <input
                  type="text"
                  required
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  placeholder="مثلاً: شرکت صنایع فولاد البرز"
                  className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
                />
              </label>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">نوع تعهد</span>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as 'ar' | 'ap')}
                    className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
                  >
                    <option value="ar">دریافتنی (AR)</option>
                    <option value="ap">پرداختنی (AP)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">مبلغ (ریال)</span>
                  <input
                    type="text"
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface tabular-nums"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="mt-gutter-xs w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm cursor-pointer"
              >
                ثبت فاکتور در سیستم
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
