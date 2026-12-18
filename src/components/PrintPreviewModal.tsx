import React, { useRef, useState } from 'react';
import {
  formatMoney,
  INVOICE_TYPE_LABELS,
  numberToPersianWords,
  toPersianDigits,
} from '../data/accountingData';
import { exportElementToPdf } from '../data/exportUtils';
import {
  CompanySettings,
  CurrencyUnit,
  InvoiceColumnKey,
  InvoicePaperSize,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
} from '../types';

interface PrintPreviewModalProps {
  invoice?: InvoiceRecord | null;
  journal?: JournalEntry | null;
  company: CompanySettings;
  invoiceSettings: InvoicePrintSettings;
  currencyUnit: CurrencyUnit;
  onClose: () => void;
  onOpenSendToCustomer?: (inv: InvoiceRecord) => void;
  onNotify: (msg: string) => void;
}

const ACCENT_CLASSES: Record<
  InvoicePrintSettings['accentColor'],
  { headerBg: string; border: string; badge: string }
> = {
  rose: { headerBg: 'bg-[#B50C08] text-white', border: 'border-[#B50C08]', badge: 'bg-rose-50 text-rose-900' },
  teal: { headerBg: 'bg-teal-800 text-white', border: 'border-teal-700', badge: 'bg-teal-50 text-teal-900' },
  navy: { headerBg: 'bg-blue-950 text-white', border: 'border-blue-900', badge: 'bg-blue-50 text-blue-950' },
  emerald: { headerBg: 'bg-emerald-800 text-white', border: 'border-emerald-700', badge: 'bg-emerald-50 text-emerald-900' },
  slate: { headerBg: 'bg-slate-900 text-white', border: 'border-slate-900', badge: 'bg-slate-100 text-slate-900' },
};

const WATERMARK_PRESETS = ['', 'پیش‌نویس', 'محرمانه', 'کپی برابر اصل', 'ابطال‌شده', 'تسویه‌شده'];

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  invoice,
  journal,
  company,
  invoiceSettings,
  currencyUnit,
  onClose,
  onOpenSendToCustomer,
  onNotify,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [paperSize, setPaperSize] = useState<InvoicePaperSize>(invoiceSettings.paperSize);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [watermarkText, setWatermarkText] = useState('');
  const [watermarkOpacity, setWatermarkOpacity] = useState(14);
  const [showStampSvg, setShowStampSvg] = useState(true);
  const [stampDataUrl, setStampDataUrl] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);

  if (!invoice && !journal) return null;

  const accent = ACCENT_CLASSES[invoiceSettings.accentColor] ?? ACCENT_CLASSES.rose;
  const visibleColumns = invoiceSettings.columnOrder.filter((col) => {
    if (!col.visible) return false;
    if (col.key === 'carton' && invoiceSettings.unitDisplayMode === '1_unit') return false;
    if (col.key === 'bobbin' && invoiceSettings.unitDisplayMode !== '3_units') return false;
    return true;
  });

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadPdf = async () => {
    if (!sheetRef.current) return;
    setPdfBusy(true);
    try {
      const name = invoice ? `${invoice.invoiceNumber}.pdf` : `${journal?.docNumber ?? 'voucher'}.pdf`;
      await exportElementToPdf(sheetRef.current, name, orientation);
      onNotify(`فایل PDF (${name}) با موفقیت ایجاد و دانلود شد.`);
    } catch {
      onNotify('خطا در تولید فایل PDF؛ از دکمه چاپ مرورگر استفاده کنید.');
    } finally {
      setPdfBusy(false);
    }
  };

  const sheetWidthClass =
    paperSize === 'thermal_58mm'
      ? 'max-w-[280px]'
      : paperSize === 'thermal_80mm'
      ? 'max-w-[360px]'
      : paperSize === 'A5'
      ? 'max-w-[580px]'
      : orientation === 'landscape'
      ? 'max-w-[1060px]'
      : 'max-w-[820px]';

  const renderCell = (colKey: InvoiceColumnKey, idx: number) => {
    if (!invoice) return null;
    const item = invoice.items[idx];
    if (!item) return null;
    switch (colKey) {
      case 'rowNum':
        return toPersianDigits(idx + 1);
      case 'sku':
        return <span className="font-mono text-[11px]">{item.sku}</span>;
      case 'productName':
        return item.productName;
      case 'lot':
        return <span className="font-mono text-[11px]">{item.lotNumber ?? '-'}</span>;
      case 'carton':
        return item.cartonCount ? `${toPersianDigits(item.cartonCount)} کارتن` : '—';
      case 'bobbin':
        return item.bobbinCount ? `${toPersianDigits(item.bobbinCount)} بوبین` : '—';
      case 'quantity':
        return `${toPersianDigits(item.quantity)} ${item.unit}`;
      case 'unitPrice':
        return formatMoney(item.unitPrice, currencyUnit, false);
      case 'discount':
        return item.discountPct > 0 ? `${toPersianDigits(item.discountPct)}٪` : '—';
      case 'vat':
        return item.vatPct > 0 ? `${toPersianDigits(item.vatPct)}٪` : '۰٪';
      case 'lineTotal':
        return <span className="font-bold">{formatMoney(item.lineTotal, currencyUnit, false)}</span>;
      default:
        return '';
    }
  };

  const fontFamilyStyle =
    invoiceSettings.fontFamily === 'tahoma'
      ? 'Tahoma, Vazirmatn, sans-serif'
      : invoiceSettings.fontFamily === 'naskh'
      ? '"B Nazanin", Vazirmatn, serif'
      : invoiceSettings.fontFamily === 'shabnam'
      ? 'Shabnam, Vazirmatn, sans-serif'
      : invoiceSettings.fontFamily === 'iransans'
      ? 'IRANSans, Vazirmatn, sans-serif'
      : 'Vazirmatn, sans-serif';

  const fontSizeStyle =
    invoiceSettings.fontSizeScale === 'sm'
      ? '11px'
      : invoiceSettings.fontSizeScale === 'lg'
      ? '14px'
      : '12.5px';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 backdrop-blur-sm overflow-y-auto print-only-container"
      role="dialog"
      aria-modal="true"
      aria-label="پیش‌نمایش چاپ و خروجی PDF"
    >
      {/* Top Toolbar (Hidden when printing) */}
      <div className="sticky top-0 z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-light-primary dark:text-dark-primary">
            print
          </span>
          <h2 className="font-title text-[14px] font-bold">
            پیش‌نمایش چاپ رسمی و خروجی PDF ({invoice ? invoice.invoiceNumber : journal?.docNumber})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Paper size selector */}
          <select
            aria-label="اندازه کاغذ چاپ"
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value as InvoicePaperSize)}
            className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
          >
            <option value="A4">برگه رسمی A4</option>
            <option value="A5">نیم‌برگ A5</option>
            <option value="thermal_80mm">فیش پرینتر ۸۰ میلی‌متری</option>
            <option value="thermal_58mm">فیش پرینتر ۵۸ میلی‌متری</option>
          </select>

          <select
            aria-label="جهت چاپ"
            value={orientation}
            onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
            className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
          >
            <option value="portrait">عمودی (Portrait)</option>
            <option value="landscape">افقی (Landscape)</option>
          </select>

          {invoice && onOpenSendToCustomer && (
            <button
              type="button"
              onClick={() => onOpenSendToCustomer(invoice)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">send</span>
              ارسال به مشتری
            </button>
          )}

          <button
            type="button"
            disabled={pdfBusy}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-tertiary dark:bg-dark-tertiary-container text-white text-[12px] font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
            {pdfBusy ? 'در حال ساخت PDF...' : 'دانلود PDF'}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold hover:opacity-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">print</span>
            چاپ مستقیم
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[12px] font-semibold cursor-pointer"
          >
            بستن
          </button>
        </div>
      </div>

      {/* Controls Strip: Watermark + Stamp + Signature */}
      <div className="bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant px-3 sm:px-4 py-2 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 text-[11px] no-print">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <span className="font-semibold">واترمارک:</span>
          {WATERMARK_PRESETS.map((wm) => (
            <button
              key={wm || 'none'}
              type="button"
              onClick={() => setWatermarkText(wm)}
              className={`px-2 py-0.5 rounded border cursor-pointer ${
                watermarkText === wm
                  ? 'bg-light-primary text-white border-light-primary'
                  : 'bg-white dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              {wm || 'بدون واترمارک'}
            </button>
          ))}
          <input
            type="text"
            value={watermarkText}
            onChange={(e) => setWatermarkText(e.target.value)}
            placeholder="متن دلخواه..."
            className="w-28 px-2 py-0.5 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
          />
          {watermarkText && (
            <label className="inline-flex items-center gap-1">
              <span>شفافیت {toPersianDigits(watermarkOpacity)}٪</span>
              <input
                type="range"
                min={5}
                max={35}
                value={watermarkOpacity}
                onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
              />
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={showStampSvg}
              onChange={(e) => setShowStampSvg(e.target.checked)}
            />
            <span>مهر سیستمی</span>
          </label>
          <label className="px-2 py-0.5 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer">
            آپلود تصویر مهر
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleImageUpload(e, setStampDataUrl)}
            />
          </label>
          <label className="px-2 py-0.5 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer">
            آپلود امضا
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleImageUpload(e, setSignatureDataUrl)}
            />
          </label>
        </div>
      </div>

      {/* Printable Sheet Stage */}
      <div className="flex-1 p-3 sm:p-8 flex justify-center items-start overflow-x-auto">
        <div
          ref={sheetRef}
          style={{ fontFamily: fontFamilyStyle, fontSize: fontSizeStyle }}
          className={`print-sheet relative w-full ${sheetWidthClass} bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 p-4 sm:p-8 overflow-hidden`}
          dir="rtl"
        >
          {/* Watermark overlay */}
          {watermarkText.trim() && (
            <div
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-10"
              style={{ opacity: watermarkOpacity / 100 }}
            >
              <span className="text-[36px] sm:text-[68px] font-black text-slate-800 -rotate-24 tracking-wider border-4 border-slate-800 px-5 sm:px-6 py-2 rounded-2xl text-center">
                {watermarkText}
              </span>
            </div>
          )}

          {/* Sheet Header */}
          <div className={`rounded-lg p-4 mb-4 flex flex-wrap items-center justify-between gap-3 ${accent.headerBg}`}>
            <div className="flex items-center gap-3">
              {invoiceSettings.logoDataUrl && (
                <img
                  src={invoiceSettings.logoDataUrl}
                  alt="لوگوی شرکت"
                  style={{ height: `${invoiceSettings.logoSizePx}px` }}
                  className="rounded bg-white/95 p-1 object-contain"
                />
              )}
              <div>
                <h1 className="text-[16px] font-extrabold">{company.companyName}</h1>
                <p className="text-[11px] opacity-90">
                  شناسه ملی: {company.nationalId} · کد اقتصادی: {company.economicCode}
                </p>
              </div>
            </div>
            <div className="text-left text-[11px] space-y-0.5">
              <div className="font-bold text-[13px]">
                {invoice ? invoiceSettings.customTitle || INVOICE_TYPE_LABELS[invoice.invoiceType] : 'سند حسابداری روزنامه'}
              </div>
              <div>
                شماره: <span className="font-mono font-bold">{invoice ? invoice.invoiceNumber : journal?.docNumber}</span>
              </div>
              <div>تاریخ صدور: {invoice ? invoice.date : journal?.date}</div>
            </div>
          </div>

          {invoice ? (
            <>
              {/* Seller & Buyer Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-[11.5px]">
                <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-slate-800 mb-1">مشخصات فروشنده:</div>
                  <div>{company.companyName}</div>
                  <div>تلفن: {invoiceSettings.sellerPhone || company.phone}</div>
                  <div className="text-slate-600">{invoiceSettings.sellerAddress || company.address}</div>
                </div>
                <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-slate-800 mb-1">مشخصات خریدار / طرف‌حساب:</div>
                  <div className="font-bold">{invoice.partyName}</div>
                  <div>
                    کد مشتری: {invoice.partyCode ?? '-'} · شناسه ملی: {invoice.partyNationalId ?? 'ثبت‌نشده'}
                  </div>
                  <div>
                    تلفن: {invoice.partyPhone ?? '-'} · سررسید: {invoice.dueDate}
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="overflow-x-auto mb-4">
                <table className="w-full text-right border-collapse border border-slate-300 text-[11.5px]">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300">
                      {visibleColumns.map((col) => (
                        <th key={col.key} className="p-2 border-e border-slate-300 last:border-e-0 font-bold">
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((item, idx) => (
                      <tr key={item.id} className="border-b border-slate-200 break-inside-avoid">
                        {visibleColumns.map((col) => (
                          <td key={col.key} className="p-2 border-e border-slate-200 last:border-e-0 tabular-nums">
                            {renderCell(col.key, idx)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {invoice.items.length > 1 && (
                    <tfoot>
                      <tr className="bg-slate-100/90 border-t border-slate-300 font-bold text-[11px]">
                        <td colSpan={visibleColumns.length} className="p-2">
                          خلاصه {toPersianDigits(invoice.items.length)} ردیف کالا · جمع کل مقدار:{' '}
                          <span className="tabular-nums">
                            {toPersianDigits(
                              invoice.items.reduce((s, it) => s + it.quantity, 0).toLocaleString('en-US')
                            )}
                          </span>{' '}
                          · جمع کارتن/عدل:{' '}
                          <span className="tabular-nums">
                            {toPersianDigits(
                              invoice.items.reduce((s, it) => s + (it.cartonCount ?? 0), 0)
                            )}
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Totals & Amount in Words & QR */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-4 items-start break-inside-avoid">
                <div className="sm:col-span-7 border border-slate-300 rounded-lg p-3 text-[11.5px] space-y-1.5 bg-slate-50/60">
                  {invoiceSettings.showAmountInWords && (
                    <div>
                      <span className="font-bold">مبلغ به حروف: </span>
                      <span>{numberToPersianWords(invoice.amount, currencyUnit)}</span>
                    </div>
                  )}
                  <div>
                    <span className="font-bold">شرایط پرداخت: </span>
                    <span>{invoice.paymentTerms}</span>
                  </div>
                  <div>
                    <span className="font-bold">حساب بانکی: </span>
                    <span>{invoiceSettings.bankInfo || company.bankInfo}</span>
                  </div>
                  {invoiceSettings.footerTerms && (
                    <div className="text-[10.5px] text-slate-600 pt-1 border-t border-slate-200">
                      {invoiceSettings.footerTerms}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-5 border border-slate-300 rounded-lg p-3 text-[11.5px] space-y-1.5">
                  <div className="flex justify-between">
                    <span>جمع قبل از تخفیف:</span>
                    <span className="tabular-nums">{formatMoney(invoice.subtotal, currencyUnit)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>تخفیف:</span>
                    <span className="tabular-nums">{formatMoney(invoice.discountAmount, currencyUnit)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>مالیات بر ارزش افزوده:</span>
                    <span className="tabular-nums">{formatMoney(invoice.vatAmount, currencyUnit)}</span>
                  </div>
                  <div className={`flex justify-between pt-1.5 border-t font-extrabold text-[13px] ${accent.border}`}>
                    <span>مبلغ قابل پرداخت:</span>
                    <span className="tabular-nums">{formatMoney(invoice.amount, currencyUnit)}</span>
                  </div>
                  {invoiceSettings.showPartyBalance && (
                    <div className="flex justify-between text-[11px] text-slate-600">
                      <span>مانده تسویه‌نشده فاکتور:</span>
                      <span className="tabular-nums">{formatMoney(invoice.creditAmount, currencyUnit)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Tax QR & Signatures */}
              <div className="flex flex-wrap items-end justify-between gap-4 pt-3 border-t border-slate-200 break-inside-avoid">
                {invoiceSettings.showTaxQrBox && (
                  <div className="flex items-center gap-2 border border-slate-300 rounded-lg p-2 bg-slate-50">
                    {/* Deterministic Moadian Tax QR SVG */}
                    <svg className="w-14 h-14 text-slate-900 shrink-0" viewBox="0 0 36 36" aria-label="کد QR سامانه مودیان">
                      <rect x="2" y="2" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" />
                      <rect x="5" y="5" width="4" height="4" fill="currentColor" />
                      <rect x="24" y="2" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" />
                      <rect x="27" y="5" width="4" height="4" fill="currentColor" />
                      <rect x="2" y="24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" />
                      <rect x="5" y="27" width="4" height="4" fill="currentColor" />
                      <path d="M16 4h4v4h-4zm0 8h4v4h-4zm-4 4h4v4h-4zm8 0h4v4h-4zm-4 8h8v4h-8zm10-4h4v8h-4z" fill="currentColor" />
                    </svg>
                    <div className="text-[10px] space-y-0.5">
                      <div className="font-bold">شناسه یکتای مالیاتی (مودیان)</div>
                      <div className="font-mono">{invoice.moadianTaxId ?? company.moadianMemoryId}</div>
                      <div className="text-slate-500">تایید اصالت صورتحساب الکترونیکی</div>
                    </div>
                  </div>
                )}

                {invoiceSettings.showSignatures && (
                  <div className="flex flex-wrap items-center justify-center sm:justify-end gap-4 sm:gap-6 text-[11px]">
                    <div className="text-center">
                      <div className="font-bold mb-1">مهر و امضای فروشنده</div>
                      <div className="h-14 flex items-center justify-center gap-2">
                        {stampDataUrl ? (
                          <img src={stampDataUrl} alt="مهر شرکت" className="h-12 object-contain" />
                        ) : showStampSvg ? (
                          <div className={`px-3 py-1 rounded-full border-2 text-[10px] font-extrabold -rotate-6 ${accent.border}`}>
                            {company.companyName.slice(0, 18)} · تایید شد
                          </div>
                        ) : null}
                        {signatureDataUrl && (
                          <img src={signatureDataUrl} alt="امضا" className="h-10 object-contain" />
                        )}
                      </div>
                    </div>
                    <div className="text-center">
                      <div className="font-bold mb-1">امضای خریدار / تحویل‌گیرنده</div>
                      <div className="h-14 w-32 border-b border-dashed border-slate-400" />
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : journal ? (
            /* Printable Journal Voucher */
            <div className="space-y-4 text-[12px]">
              <div className="border border-slate-300 rounded-lg p-3 bg-slate-50 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-bold">شرح سند: </span>
                  {journal.description}
                </div>
                <div>
                  <span className="font-bold">وضعیت: </span>
                  {journal.status}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-right border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300">
                      <th className="p-2 border-e border-slate-300">کد حساب</th>
                      <th className="p-2 border-e border-slate-300">نام حساب</th>
                      <th className="p-2 border-e border-slate-300">شرح آرتیکل</th>
                      <th className="p-2 border-e border-slate-300 text-end">بدهکار</th>
                      <th className="p-2 text-end">بستانکار</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(journal.lineItems ?? [
                      {
                        accountCode: journal.accountCode,
                        accountName: journal.accountName,
                        description: journal.description,
                        debit: journal.debit,
                        credit: journal.credit,
                      },
                    ]).map((line, i) => (
                      <tr key={i} className="border-b border-slate-200 break-inside-avoid">
                        <td className="p-2 border-e border-slate-200 font-mono">{line.accountCode}</td>
                        <td className="p-2 border-e border-slate-200">{line.accountName}</td>
                        <td className="p-2 border-e border-slate-200">{line.description}</td>
                        <td className="p-2 border-e border-slate-200 text-end tabular-nums">
                          {line.debit > 0 ? formatMoney(line.debit, currencyUnit, false) : '—'}
                        </td>
                        <td className="p-2 text-end tabular-nums">
                          {line.credit > 0 ? formatMoney(line.credit, currencyUnit, false) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-400 font-extrabold">
                      <td colSpan={3} className="p-2 border-e border-slate-300">
                        جمع کل سند متوازن ({toPersianDigits((journal.lineItems?.length ?? 1))} آرتیکل)
                      </td>
                      <td className="p-2 border-e border-slate-300 text-end tabular-nums">
                        {formatMoney(journal.debit, currencyUnit, false)}
                      </td>
                      <td className="p-2 text-end tabular-nums">
                        {formatMoney(journal.credit, currencyUnit, false)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
