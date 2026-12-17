import React, { useMemo } from 'react';
import { formatRial, toPersianDigits } from '../data/accountingData';
import type { InvoiceItem } from '../types';
import { getTodayJalali, summarizeInvoiceMaturity, type InvoiceMaturityBucket } from '../data/invoiceMaturity';

interface Props {
  invoices: InvoiceItem[];
  activeBucket: InvoiceMaturityBucket;
  onSelectBucket: (bucket: InvoiceMaturityBucket) => void;
}

const BUCKETS: Array<{ key: Exclude<InvoiceMaturityBucket, 'all'>; label: string }> = [
  { key: 'overdue', label: 'سررسیدگذشته' },
  { key: 'today', label: 'امروز' },
  { key: 'week', label: '۷ روز آینده' },
  { key: 'month', label: '۸ تا ۳۰ روز' },
  { key: 'later', label: 'بیش از ۳۰ روز' },
];

export const InvoiceMaturityTimeline: React.FC<Props> = ({ invoices, activeBucket, onSelectBucket }) => {
  const today = getTodayJalali();
  const summary = useMemo(() => today ? summarizeInvoiceMaturity(invoices, today) : null, [invoices, today]);
  if (!summary) return null;
  const totalCount = BUCKETS.reduce((sum, bucket) => sum + summary[bucket.key].count, 0);
  if (!totalCount) return null;
  const maxAmount = Math.max(1, ...BUCKETS.map(bucket => summary[bucket.key].receivable + summary[bucket.key].payable));

  return (
    <section className="rounded-lg border border-outline-variant bg-surface-container-lowest/40 p-gutter-md glass-bento flex flex-col gap-gutter-sm" aria-label="محور زمانی سررسید فاکتورها">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-title text-title-sm text-on-surface">محور زمانی سررسید فاکتورها</h2>
          <p className="font-label text-label-sm text-on-surface-variant">انتخاب هر بازه، فهرست فاکتورها را فیلتر می‌کند.</p>
        </div>
        {activeBucket !== 'all' && (
          <button type="button" onClick={() => onSelectBucket('all')} className="text-label-sm text-primary underline">
            نمایش همه فاکتورها
          </button>
        )}
      </header>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-gutter-sm">
        {BUCKETS.map(bucket => {
          const item = summary[bucket.key];
          const amount = item.receivable + item.payable;
          const active = activeBucket === bucket.key;
          const recWidth = amount > 0 ? item.receivable / amount * 100 : 0;
          return (
            <button key={bucket.key} type="button" onClick={() => onSelectBucket(active ? 'all' : bucket.key)}
              aria-pressed={active}
              className={`rounded-md border p-gutter-sm text-right transition-colors ${active ? 'border-primary bg-primary-container/50' : 'border-outline-variant bg-surface-container-low hover:bg-surface-container'}`}>
              <div className="flex justify-between gap-1">
                <span className="font-title text-label-md text-on-surface">{bucket.label}</span>
                <span className="font-label text-label-sm text-on-surface-variant">{toPersianDigits(item.count)} فقره</span>
              </div>
              <div className="mt-1 font-title text-title-sm text-on-surface tabular-nums">{formatRial(amount)} <span className="text-label-sm">ریال</span></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-container flex" aria-label={`دریافتنی ${item.receivable} و پرداختنی ${item.payable}`}>
                <span className="h-full bg-positive" style={{ width: `${amount ? recWidth : 0}%` }} />
                <span className="h-full bg-tertiary" style={{ width: `${amount ? 100 - recWidth : 0}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-label-sm tabular-nums">
                <span className="text-positive-text">+{formatRial(item.receivable)}</span>
                <span className="text-tertiary">−{formatRial(item.payable)}</span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
