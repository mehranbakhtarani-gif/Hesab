import React, { useEffect, useState } from 'react';
import {
  buildInvoiceShareLink,
  buildMessengerShareUrls,
  formatInvoiceShareMessage,
  formatMoney,
} from '../data/accountingData';
import { CompanySettings, CurrencyUnit, InvoiceRecord } from '../types';

interface SendToCustomerModalProps {
  invoice: InvoiceRecord | null;
  company: CompanySettings;
  currencyUnit: CurrencyUnit;
  onClose: () => void;
  onMarkSent: (invoiceId: string, channelLabel: string) => void;
  onNotify: (msg: string) => void;
}

export const SendToCustomerModal: React.FC<SendToCustomerModalProps> = ({
  invoice,
  company,
  currencyUnit,
  onClose,
  onMarkSent,
  onNotify,
}) => {
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [messageText, setMessageText] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!invoice) return;
    setPhone(invoice.partyPhone ?? '');
    setEmail(invoice.partyEmail ?? '');
    setMessageText(formatInvoiceShareMessage(invoice, company, currencyUnit));
    setCopiedLink(false);
  }, [invoice, company, currencyUnit]);

  if (!invoice) return null;

  const shareLink = buildInvoiceShareLink(invoice);
  const messengerUrls = buildMessengerShareUrls(messageText, phone);
  const emailSubject = encodeURIComponent(
    `${company.companyName} — فاکتور ${invoice.invoiceNumber} (${invoice.partyName})`
  );
  const emailBody = encodeURIComponent(messageText);
  const mailtoHref = `mailto:${encodeURIComponent(email)}?subject=${emailSubject}&body=${emailBody}`;

  const handleCopyShareLink = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareLink);
      }
      setCopiedLink(true);
      onMarkSent(invoice.id, 'لینک اشتراک‌گذاری');
      onNotify(`لینک اشتراک‌گذاری فاکتور ${invoice.invoiceNumber} کپی شد.`);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onNotify('امکان دسترسی خودکار به کلیپ‌بورد نبود؛ لینک را به صورت دستی کپی کنید.');
    }
  };

  const handleCopyFullMessage = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(messageText);
      }
      onNotify('متن کامل صورتحساب کپی شد.');
    } catch {
      onNotify('متن برای کپی آماده نشد.');
    }
  };

  const handlePlatformClick = (platformLabel: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(messageText).catch(() => {});
      }
    } catch {
      // ignore clipboard restrictions
    }
    onMarkSent(invoice.id, platformLabel);
    onNotify(`صورتحساب ${invoice.invoiceNumber} برای ارسال در ${platformLabel} آماده شد.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="ارسال فاکتور به مشتری"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-4 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
          <div>
            <h2 className="font-title text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
              ارسال فاکتور به مشتری و اشتراک‌گذاری
            </h2>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              فاکتور <span className="font-mono font-bold">{invoice.invoiceNumber}</span> ·{' '}
              {invoice.partyName} · مبلغ:{' '}
              <span className="font-bold sensitive-money">{formatMoney(invoice.amount, currencyUnit)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container flex items-center justify-center hover:text-light-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Shareable Link Copy */}
        <div className="rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/60 border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
              لینک اختصاصی مشاهده فاکتور (Shareable Link)
            </span>
            {invoice.sentAt && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-success-container text-on-success-container font-semibold">
                آخرین ارسال: {invoice.sentVia} ({invoice.sentAt})
              </span>
            )}
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={shareLink}
              aria-label="لینک اشتراک‌گذاری فاکتور"
              className="w-full sm:flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold hover:opacity-95 cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                {copiedLink ? 'check' : 'content_copy'}
              </span>
              <span>{copiedLink ? 'کپی شد' : 'کپی لینک'}</span>
            </button>
          </div>
        </div>

        {/* Recipient Phone & Email */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-[12px]">
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              شماره موبایل مشتری (واتساپ / پیام‌رسان)
            </span>
            <input
              type="text"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09123456789"
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[12px]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px]">
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              ایمیل مشتری (ارسال مستقیم ایمیل)
            </span>
            <input
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="finance@customer.ir"
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[12px]"
            />
          </label>
        </div>

        {/* Editable Share Message Body */}
        <label className="flex flex-col gap-1 text-[12px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              متن خلاصه صورتحساب و لینک جهت ارسال
            </span>
            <button
              type="button"
              onClick={handleCopyFullMessage}
              className="text-[11px] text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
            >
              کپی متن کامل
            </button>
          </div>
          <textarea
            rows={6}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            className="w-full p-2.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] leading-relaxed"
          />
        </label>

        {/* MessengerShareActions + Email Dispatch */}
        <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
            انتخاب کانال ارسال به مشتری:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={messengerUrls.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handlePlatformClick('واتساپ')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">chat</span>
              <span>ارسال در واتساپ</span>
            </a>
            <a
              href={messengerUrls.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handlePlatformClick('تلگرام')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[12px] font-semibold"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">send</span>
              <span>ارسال در تلگرام</span>
            </a>
            <a
              href={messengerUrls.baleUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handlePlatformClick('بله')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[12px] font-semibold"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">forum</span>
              <span>پیام‌رسان بله</span>
            </a>
            <a
              href={messengerUrls.rubikaUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handlePlatformClick('روبیکا')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[12px] font-semibold"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">share</span>
              <span>پیام‌رسان روبیکا</span>
            </a>
            <a
              href={mailtoHref}
              onClick={() => handlePlatformClick('ایمیل')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-[12px] font-semibold"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">mail</span>
              <span>ارسال ایمیل</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
