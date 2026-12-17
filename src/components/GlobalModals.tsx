import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StorageHealthPanel } from './StorageHealthPanel';
import { matchesSearchQuery, toPersianDigits } from '../data/accountingData';
import {
  AccountInspectPayload,
  ChartAccount,
  CheckScheduleItem,
  FifoBatch,
  FiscalSettings,
  FixedAsset,
  InvoiceItem,
  JournalEntry,
  ModuleId,
} from '../types';

type QuickActionKind = 'new_journal' | 'bank_reconcile' | 'toggle_theme' | 'audit_log' | 'shortcuts';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  accounts: ChartAccount[];
  journals: JournalEntry[];
  invoices: InvoiceItem[];
  checks: CheckScheduleItem[];
  assets: FixedAsset[];
  batches: FifoBatch[];
  onNavigate: (module: ModuleId, highlightId?: string) => void;
  onInspectAccount: (acct: AccountInspectPayload) => void;
  onRunAction: (action: QuickActionKind) => void;
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  open,
  onClose,
  accounts,
  journals,
  invoices,
  checks,
  assets,
  batches,
  onNavigate,
  onInspectAccount,
  onRunAction,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    type CommandItem =
      | {
          key: string;
          kind: 'action';
          title: string;
          code: string;
          group: string;
          action: QuickActionKind;
        }
      | {
          key: string;
          kind: 'account';
          title: string;
          code: string;
          group: string;
          account: ChartAccount;
        }
      | {
          key: string;
          kind: 'nav';
          id: string;
          title: string;
          code: string;
          module: ModuleId;
          group: string;
        };

    const actions: CommandItem[] = [
      {
        key: 'act-new-jv',
        kind: 'action',
        title: 'ثبت سند روزنامه جدید',
        code: 'N',
        group: 'اقدام سریع',
        action: 'new_journal',
      },
      {
        key: 'act-reconcile',
        kind: 'action',
        title: 'باز کردن تطبیق خودکار بانکی (CSV)',
        code: 'CSV',
        group: 'اقدام سریع',
        action: 'bank_reconcile',
      },
      {
        key: 'act-theme',
        kind: 'action',
        title: 'تغییر حالت روشنایی (روز / شب)',
        code: 'D',
        group: 'اقدام سریع',
        action: 'toggle_theme',
      },
      {
        key: 'act-audit',
        kind: 'action',
        title: 'مشاهده گزارش رویدادها و حسابرسی',
        code: 'LOG',
        group: 'اقدام سریع',
        action: 'audit_log',
      },
      {
        key: 'act-shortcuts',
        kind: 'action',
        title: 'راهنمای میانبرهای صفحه‌کلید',
        code: '?',
        group: 'اقدام سریع',
        action: 'shortcuts',
      },
    ];

    const records: CommandItem[] = [
      ...accounts.map((a) => ({
        key: `acct-${a.code}`,
        kind: 'account' as const,
        title: a.title,
        code: a.code,
        group: 'سرفصل کل',
        account: a,
      })),
      ...journals.map((j) => ({
        key: `jv-${j.id}`,
        kind: 'nav' as const,
        id: j.id,
        title: j.description,
        code: j.id,
        module: 'ledger' as ModuleId,
        group: 'سند روزنامه',
      })),
      ...checks.map((c) => ({
        key: `chk-${c.id}`,
        kind: 'nav' as const,
        id: c.id,
        title: `${c.title} (${c.amountLabel})`,
        code: c.ref.split('·')[0].trim(),
        module: 'invoices' as ModuleId,
        group: 'چک صیادی',
      })),
      ...invoices.map((inv) => ({
        key: `inv-${inv.id}`,
        kind: 'nav' as const,
        id: inv.id,
        title: inv.counterparty,
        code: inv.docNumber,
        module: 'invoices' as ModuleId,
        group: inv.type === 'ar' ? 'دریافتنی' : 'پرداختنی',
      })),
      ...assets.map((as) => ({
        key: `ast-${as.id}`,
        kind: 'nav' as const,
        id: as.id,
        title: as.name,
        code: as.tag,
        module: 'assets' as ModuleId,
        group: 'دارایی ثابت',
      })),
      ...batches.map((b) => ({
        key: `bat-${b.id}`,
        kind: 'nav' as const,
        id: b.id,
        title: b.name,
        code: b.sku,
        module: 'inventory' as ModuleId,
        group: 'انبار FIFO',
      })),
    ];

    if (!query.trim()) {
      return [...actions.slice(0, 3), ...records.slice(0, 5)];
    }

    return [...actions, ...records].filter(
      (item) =>
        matchesSearchQuery(item.title, query) ||
        matchesSearchQuery(item.code, query) ||
        matchesSearchQuery(item.group, query)
    );
  }, [query, accounts, journals, checks, invoices, assets, batches]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const executeItem = (idx: number) => {
    const item = results[idx];
    if (!item) return;
    if (item.kind === 'action') {
      onClose();
      onRunAction(item.action);
    } else if (item.kind === 'account') {
      onClose();
      onInspectAccount({
        code: item.account.code,
        title: item.account.title,
        balanceLabel: item.account.balanceLabel,
        groupLabel: 'سرفصل کل حسابداری',
      });
    } else {
      onNavigate(item.module, item.id);
      onClose();
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="جستجوی سریع حساب‌ها و اسناد"
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 lg:pt-24 px-gutter-md bg-on-surface/35 backdrop-blur-sm no-print"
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
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(Math.max(0, results.length - 1), i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && results.length > 0) {
                e.preventDefault();
                executeItem(activeIdx);
              }
            }}
            placeholder="جستجوی سند، چک صیادی، طرف‌حساب، کالا یا اقدام سریع..."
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

        <div className="flex flex-col gap-1 max-h-72 overflow-y-auto">
          {results.length === 0 ? (
            <div className="py-6 text-center text-body-sm text-on-surface-variant">
              موردی با عبارت «{query}» یافت نشد.
            </div>
          ) : (
            results.map((item, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => executeItem(idx)}
                  className={`flex items-center justify-between px-gutter-sm py-2 rounded-md text-right cursor-pointer transition-colors ${
                    selected
                      ? 'bg-primary/10 border border-primary/30'
                      : 'hover:bg-surface-container-low border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`font-label text-label-sm shrink-0 ${
                        item.kind === 'action' ? 'text-primary' : 'text-on-surface-variant'
                      }`}
                    >
                      {item.group} ·
                    </span>
                    <span className="font-body text-body-sm text-on-surface truncate">{item.title}</span>
                  </div>
                  <kbd
                    className="font-mono text-mono-sm text-primary shrink-0 ms-2 px-1.5 py-0.5 rounded bg-surface-container-low"
                    dir="ltr"
                  >
                    {item.code}
                  </kbd>
                </button>
              );
            })
          )}
        </div>

        <div className="border-t border-outline-variant pt-1.5 flex items-center justify-between text-label-sm text-on-surface-variant">
          <span>جابه‌جایی با ↑ ↓ · اجرا با Enter</span>
          <span dir="ltr" className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
};

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  const shortcutList = [
    { keys: 'Ctrl + K', label: 'باز کردن جستجوی سریع و فرمان‌ها (Command Palette)' },
    { keys: 'N', label: 'ثبت سند روزنامه جدید از هر صفحه' },
    { keys: 'D', label: 'تغییر حالت روز و شب (Day / Night)' },
    { keys: '1 تا 6', label: 'جابه‌جایی مستقیم بین بخش‌های اصلی برنامه' },
    { keys: '?', label: 'نمایش پنجره راهنمای میانبرهای صفحه‌کلید' },
    { keys: 'Esc', label: 'بستن پنجره‌ها و منوهای باز' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="راهنمای میانبرهای صفحه‌کلید"
      className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h3 className="font-title text-title-md text-on-surface">میانبرهای سریع صفحه‌کلید</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن راهنمای میانبرها"
            className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-gutter-xs">
          {shortcutList.map((item) => (
            <div
              key={item.keys}
              className="flex items-center justify-between gap-2 rounded-md bg-surface-container-low border border-outline-variant px-gutter-sm py-2"
            >
              <span className="font-body text-body-sm text-on-surface">{item.label}</span>
              <kbd
                dir="ltr"
                className="font-mono text-mono-sm px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant text-primary shrink-0"
              >
                {item.keys}
              </kbd>
            </div>
          ))}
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
  onResetDemoData: () => void;
  onCreateBackup: (passphrase: string) => void;
  onRestoreBackup: (file: File, passphrase: string) => void;
  activeRoleLabel: string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  onSave,
  onResetDemoData,
  onCreateBackup,
  onRestoreBackup,
  activeRoleLabel,
}) => {
  const [draft, setDraft] = useState<FiscalSettings>(settings);
  const [confirmReset, setConfirmReset] = useState(false);
  const [backupPassphrase, setBackupPassphrase] = useState('');

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setConfirmReset(false);
      setBackupPassphrase('');
    }
  }, [open, settings]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تنظیمات قانونی و سال مالی"
      className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <h3 className="font-title text-title-md text-on-surface">تنظیمات قانونی و هسته ERP</h3>
            <span className="font-label text-label-sm text-on-surface-variant">
              نقش فعال: {activeRoleLabel} · ذخیره پایدار در فضای محلی Hesab
            </span>
          </div>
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

        <div className="border-t border-outline-variant pt-gutter-sm flex flex-col gap-gutter-sm">
          <StorageHealthPanel />
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-on-surface">پشتیبان‌گیری و بازیابی</span>
              <span className="font-label text-label-xs text-on-surface-variant">رمزگذاری AES-256-GCM؛ رمز حداقل ۱۲ نویسه و فقط در همین فرم نگهداری می‌شود.</span>
            </div>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant">رمز فایل پشتیبان</span>
            <input
              type="password"
              value={backupPassphrase}
              minLength={12}
              autoComplete="new-password"
              onChange={(event) => setBackupPassphrase(event.target.value)}
              placeholder="حداقل ۱۲ نویسه"
              className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
            />
          </label>
          <button
            type="button"
            disabled={backupPassphrase.trim().length < 12}
            onClick={() => onCreateBackup(backupPassphrase)}
            className="w-full px-gutter-sm py-2 rounded-md bg-primary text-on-primary font-label text-label-sm disabled:opacity-40"
          >
            دریافت پشتیبان رمزگذاری‌شده
          </button>
          <label className="flex items-center justify-center px-gutter-sm py-2 rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm cursor-pointer">
            بازیابی از فایل پشتیبان
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onRestoreBackup(file, backupPassphrase);
                event.currentTarget.value = '';
              }}
            />
          </label>
        </div>

        <div className="border-t border-outline-variant pt-gutter-sm flex items-center justify-between gap-2">
          <span className="font-label text-label-sm text-on-surface-variant">
            مدیریت داده‌های ذخیره شده
          </span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-gutter-sm py-1 rounded-md bg-surface-container-low border border-outline-variant text-error font-label text-label-sm cursor-pointer hover:bg-error-container/40"
            >
              بازنشانی داده‌های نمونه
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onResetDemoData();
                setConfirmReset(false);
                onClose();
              }}
              className="px-gutter-sm py-1 rounded-md bg-error text-on-error font-label text-label-sm cursor-pointer"
            >
              تایید بازنشانی کامل
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
