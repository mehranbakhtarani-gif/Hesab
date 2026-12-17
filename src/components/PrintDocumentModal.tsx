import React from 'react';
import { formatRial, getCostCenterLabel, toPersianDigits } from '../data/accountingData';
import { PrintDocPayload } from '../types';

interface PrintDocumentModalProps {
  doc: PrintDocPayload | null;
  onClose: () => void;
}

export const PrintDocumentModal: React.FC<PrintDocumentModalProps> = ({ doc, onClose }) => {
  if (!doc) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="پیش‌نمایش چاپ رسمی A4"
      className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md py-gutter-lg bg-black/55 backdrop-blur-sm overflow-y-auto print-modal-root"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl rounded-lg bg-white text-slate-900 border border-slate-300 shadow-2xl p-6 lg:p-8 flex flex-col gap-5 print-a4-sheet">
        {/* Non-print Action Toolbar */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 no-print">
          <span className="font-title text-title-md text-slate-900">
            پیش‌نمایش نسخه رسمی چاپ / خروجی PDF (A4)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-red-700 text-white font-label text-label-sm cursor-pointer hover:bg-red-800"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                print
              </span>
              چاپ / ذخیره PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پیش‌نمایش چاپ"
              className="px-3 py-1.5 rounded-md bg-slate-100 text-slate-700 font-label text-label-sm cursor-pointer hover:bg-slate-200"
            >
              بستن
            </button>
          </div>
        </div>

        {/* Official Persian Letterhead */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-slate-800 pb-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-headline-md text-slate-900">
              شرکت بازرگانی و لجستیک بیلیون حساب
            </h2>
            <span className="font-body text-body-sm text-slate-600">
              شناسه ملی: ۱۰۱۰۳۸۴۷۲۱۹ · سال مالی {doc.fiscalYear}
            </span>
          </div>
          <div className="flex flex-col items-end gap-0.5 text-left" dir="ltr">
            <span className="font-mono text-title-sm font-bold text-slate-900">
              {doc.kind === 'journal'
                ? doc.entry.id
                : doc.kind === 'invoice'
                ? doc.invoice.docNumber
                : 'FIN-TRIAL-1404'}
            </span>
            <span className="font-body text-body-sm text-slate-600">
              {doc.kind === 'journal'
                ? doc.entry.date
                : doc.kind === 'invoice'
                ? doc.invoice.dueDate
                : '۱۴۰۴/۰۹/۲۹'}
            </span>
          </div>
        </header>

        {/* Body Content by Document Kind */}
        {doc.kind === 'journal' && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded p-3">
              <span className="font-title text-title-sm text-slate-900">
                سند حسابداری روزنامه: {doc.entry.description}
              </span>
              <span className="font-label text-label-sm text-slate-700">
                مرکز هزینه: {getCostCenterLabel(doc.entry.costCenter)}
              </span>
            </div>

            <table className="w-full text-right border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm">کد معین</th>
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm">شرح حساب</th>
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm">مرکز هزینه</th>
                  <th className="p-2 font-label text-label-sm text-end">مبلغ / ماهیت</th>
                </tr>
              </thead>
              <tbody>
                {doc.entry.lines.map((line, idx) => (
                  <tr key={idx} className="border-b border-slate-200">
                    <td className="p-2 border-e border-slate-200 font-mono text-mono-sm" dir="ltr">
                      {line.accountCode}
                    </td>
                    <td className="p-2 border-e border-slate-200 font-body text-body-sm">
                      {line.accountTitle}
                    </td>
                    <td className="p-2 border-e border-slate-200 font-body text-body-sm">
                      {getCostCenterLabel(line.costCenter ?? doc.entry.costCenter)}
                    </td>
                    <td className="p-2 font-mono text-mono-sm text-end tabular-nums" dir="ltr">
                      {line.amount} {line.side}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-title text-title-sm">
                  <td colSpan={3} className="p-2 border-e border-slate-300">
                    جمع کل بدهکار و بستانکار (متوازن)
                  </td>
                  <td className="p-2 text-end tabular-nums">
                    {formatRial(doc.entry.debit)} ریال
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {doc.kind === 'invoice' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded p-3">
              <div>
                <span className="font-label text-label-sm text-slate-600 block">طرف حساب:</span>
                <span className="font-title text-title-sm text-slate-900">{doc.invoice.counterparty}</span>
              </div>
              <div>
                <span className="font-label text-label-sm text-slate-600 block">نوع صورتحساب:</span>
                <span className="font-title text-title-sm text-slate-900">
                  {doc.invoice.type === 'ar' ? 'صورتحساب فروش رسمی (مودیان)' : 'صورتحساب خرید و تعهد پرداخت'}
                </span>
              </div>
            </div>

            <table className="w-full text-right border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm">شرح کالا / خدمات</th>
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm text-end">مبلغ پایه (ریال)</th>
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm text-end">
                    ارزش افزوده ({toPersianDigits(doc.vatRate)}٪)
                  </th>
                  <th className="p-2 font-label text-label-sm text-end">جمع کل (ریال)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className="p-2 border-e border-slate-200 font-body text-body-sm">
                    اقلام فاکتور شماره {doc.invoice.docNumber}
                  </td>
                  <td className="p-2 border-e border-slate-200 font-body text-body-sm text-end tabular-nums">
                    {formatRial(Math.round(doc.invoice.amount / (1 + doc.vatRate / 100)))}
                  </td>
                  <td className="p-2 border-e border-slate-200 font-body text-body-sm text-end tabular-nums">
                    {formatRial(
                      doc.invoice.amount - Math.round(doc.invoice.amount / (1 + doc.vatRate / 100))
                    )}
                  </td>
                  <td className="p-2 font-title text-title-sm text-end tabular-nums">
                    {formatRial(doc.invoice.amount)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {doc.kind === 'trial' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded p-3">
              <span className="font-title text-title-sm text-slate-900">{doc.reportTitle}</span>
              <span className="font-label text-label-sm text-emerald-800">{doc.badge}</span>
            </div>
            <table className="w-full text-right border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm">کد کل</th>
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm">سرفصل حساب</th>
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm text-end">گردش بدهکار</th>
                  <th className="p-2 border-e border-slate-300 font-label text-label-sm text-end">گردش بستانکار</th>
                  <th className="p-2 font-label text-label-sm text-end">مانده نهایی</th>
                </tr>
              </thead>
              <tbody>
                {doc.rows.map((r) => (
                  <tr key={r[0]} className="border-b border-slate-200">
                    <td className="p-2 border-e border-slate-200 font-mono text-mono-sm">{r[0]}</td>
                    <td className="p-2 border-e border-slate-200 font-body text-body-sm">{r[1]}</td>
                    <td className="p-2 border-e border-slate-200 font-body text-body-sm text-end tabular-nums">
                      {r[2]}
                    </td>
                    <td className="p-2 border-e border-slate-200 font-body text-body-sm text-end tabular-nums">
                      {r[3]}
                    </td>
                    <td className="p-2 font-title text-title-sm text-end tabular-nums">{r[4]}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-title text-title-sm">
                  <td colSpan={2} className="p-2 border-e border-slate-300">
                    {doc.totalLabel}
                  </td>
                  <td className="p-2 border-e border-slate-300 text-end tabular-nums">{doc.totalDr}</td>
                  <td className="p-2 border-e border-slate-300 text-end tabular-nums">{doc.totalCr}</td>
                  <td className="p-2 text-end">{doc.badge}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Official Signatures Footer */}
        <footer className="grid grid-cols-3 gap-4 pt-6 mt-2 border-t border-slate-300 text-center">
          <div className="flex flex-col gap-6">
            <span className="font-label text-label-sm text-slate-600">تنظیم‌کننده / حسابدار</span>
            <span className="border-b border-dashed border-slate-400 mx-4" />
          </div>
          <div className="flex flex-col gap-6">
            <span className="font-label text-label-sm text-slate-600">تایید مدیر مالی</span>
            <span className="border-b border-dashed border-slate-400 mx-4" />
          </div>
          <div className="flex flex-col gap-6">
            <span className="font-label text-label-sm text-slate-600">مهر و امضا مدیریت عامل</span>
            <span className="border-b border-dashed border-slate-400 mx-4" />
          </div>
        </footer>
      </div>
    </div>
  );
};
