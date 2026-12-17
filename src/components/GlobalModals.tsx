import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPersianDigits } from '../data/accountingData';
import {
  ChartAccount,
  FifoBatch,
  FiscalSettings,
  FixedAsset,
  InvoiceItem,
  JournalEntry,
  ModuleId,
} from '../types';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  accounts: ChartAccount[];
  journals: JournalEntry[];
  invoices: InvoiceItem[];
  assets: FixedAsset[];
  batches: FifoBatch[];
  onNavigate: (module: ModuleId, highlightId?: string) => void;
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  open,
  onClose,
  accounts,
  journals,
  invoices,
  assets,
  batches,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items: { id: string; title: string; code: string; module: ModuleId; group: string }[] = [
      ...accounts.map((a) => ({
        id: a.code,
        title: a.title,
        code: a.code,
        module: 'ledger' as ModuleId,
        group: 'سرفصل کل',
      })),
      ...journals.map((j) => ({
        id: j.id,
        title: j.description,
        code: j.id,
        module: 'ledger' as ModuleId,
        group: 'سند روزنامه',
      })),
      ...invoices.map((inv) => ({
        id: inv.id,
        title: inv.counterparty,
        code: inv.docNumber,
        module: 'invoices' as ModuleId,
        group: inv.type === 'ar' ? 'دریافتنی' : 'پرداختنی',
      })),
      ...assets.map((as) => ({
        id: as.id,
        title: as.name,
        code: as.tag,
        module: 'assets' as ModuleId,
        group: 'دارایی ثابت',
      })),
      ...batches.map((b) => ({
        id: b.id,
        title: b.name,
        code: b.sku,
        module: 'inventory' as ModuleId,
        group: 'انبار FIFO',
      })),
    ];

    if (!q) return items.slice(0, 7);
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [query, accounts, journals, invoices, assets, batches]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="جستجوی سریع حساب‌ها و اسناد"
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 lg:pt-24 px-gutter-md bg-on-surface/35 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm border-b border-outline-variant pb-gutter-sm">
          <span className="material-symbols-outlined text-title-md text-on-surface-variant" aria-hidden="true">
            search
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجوی کد معین، شماره سند، فاکتور یا کالا..."
            className="flex-1 bg-transparent text-body-md text-on-surface rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary px-1"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن جستجو"
            className="px-2 py-0.5 rounded bg-surface-container-low text-label-sm text-on-surface-variant cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="flex flex-col gap-1 max-h-64 overflow-y-auto">
          {results.length === 0 ? (
            <div className="py-6 text-center text-body-sm text-on-surface-variant">
              موردی با عبارت «{query}» یافت نشد.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={`${item.module}-${item.id}`}
                type="button"
                onClick={() => {
                  onNavigate(item.module, item.id);
                  onClose();
                }}
                className="flex items-center justify-between px-gutter-sm py-2 rounded-md hover:bg-surface-container-low text-right cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-label text-label-sm text-on-surface-variant shrink-0">
                    {item.group} ·
                  </span>
                  <span className="font-body text-body-sm text-on-surface truncate">{item.title}</span>
                </div>
                <span className="font-mono text-mono-sm text-primary shrink-0 ms-2" dir="ltr">
                  {item.code}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: FiscalSettings;
  onSave: (next: FiscalSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  onSave,
}) => {
  const [draft, setDraft] = useState<FiscalSettings>(settings);

  useEffect(() => {
    if (open) setDraft(settings);
  }, [open, settings]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تنظیمات قانونی و سال مالی"
      className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h3 className="font-title text-title-md text-on-surface">تنظیمات قانونی و هسته ERP</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(draft);
            onClose();
          }}
          className="flex flex-col gap-gutter-sm"
        >
          <div className="grid grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">دوره سال مالی</span>
              <select
                value={draft.fiscalYear}
                onChange={(e) => setDraft({ ...draft, fiscalYear: e.target.value })}
                className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
              >
                <option value="۱۴۰۴">۱۴۰۴ (جاری)</option>
                <option value="۱۴۰۳">۱۴۰۳ (بسته)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">نرخ مالیات ارزش افزوده</span>
              <select
                value={draft.vatRate}
                onChange={(e) => setDraft({ ...draft, vatRate: Number(e.target.value) })}
                className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
              >
                <option value={10}>{toPersianDigits(10)}٪ (قانون بودجه ۱۴۰۴)</option>
                <option value={9}>{toPersianDigits(9)}٪</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant">روش ارزش‌گذاری انبار</span>
            <select
              value={draft.costingMethod}
              onChange={(e) =>
                setDraft({ ...draft, costingMethod: e.target.value as 'FIFO' | 'WeightedAverage' })
              }
              className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
            >
              <option value="FIFO">FIFO (اولین صادره از اولین وارده)</option>
              <option value="WeightedAverage">میانگین موزون دوره‌ای</option>
            </select>
          </label>

          <label className="flex items-center justify-between rounded-md bg-surface-container-low border border-outline-variant px-gutter-md py-2.5 cursor-pointer">
            <div className="flex flex-col">
              <span className="font-title text-title-sm text-on-surface">ارسال خودکار به سامانه مودیان</span>
              <span className="font-label text-label-sm text-on-surface-variant">
                صدور شناسه یکتا همزمان با قطعی‌سازی فاکتور
              </span>
            </div>
            <input
              type="checkbox"
              checked={draft.moadianAutoSync}
              onChange={(e) => setDraft({ ...draft, moadianAutoSync: e.target.checked })}
              className="w-4 h-4 accent-primary rounded"
            />
          </label>

          <button
            type="submit"
            className="mt-gutter-xs w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm cursor-pointer hover:opacity-95 transition-opacity"
          >
            ذخیره تنظیمات قانونی
          </button>
        </form>
      </div>
    </div>
  );
};
