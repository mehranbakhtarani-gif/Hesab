import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatMoney, toPersianDigits } from '../data/accountingData';
import {
  ActionPaletteEntry,
  filterPaletteItems,
  STATIC_ACTION_PALETTE_ENTRIES,
} from '../data/parityEngines';
import { CurrencyUnit, OfflineQueueItem } from '../types';
import { ViewportPopover } from './ViewportPopover';

/* ============================================================================
 * 1. ACCOUNTING ACTION PALETTE MODAL (Alt+P / Ctrl+Shift+K)
 * ============================================================================ */
export const AccountingActionPaletteModal: React.FC<{
  open: boolean;
  onExecuteAction: (entry: ActionPaletteEntry) => void;
  onClose: () => void;
}> = ({ open, onExecuteAction, onClose }) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(
    () => filterPaletteItems(STATIC_ACTION_PALETTE_ENTRIES, query),
    [query]
  );

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[8dvh] sm:pt-[10vh] p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="پالت دستورات حسابداری"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl glass-bento overflow-hidden flex flex-col text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <span className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary">
            terminal
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[activeIdx]) {
                e.preventDefault();
                onExecuteAction(items[activeIdx]);
                onClose();
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="دستور، بخش یا کلید میانبر را تایپ کنید (مثلاً: فاکتور، چک، Zen، F2)..."
            className="flex-1 bg-transparent outline-none text-[13px] font-medium"
          />
          <kbd dir="ltr" className="px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono text-[10px]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <div className="py-8 text-center text-light-on-surface-variant">
              دستوری مطابق جستجوی شما یافت نشد.
            </div>
          ) : (
            items.map((item, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onExecuteAction(item);
                    onClose();
                  }}
                  className={`w-full text-right px-3 py-2.5 rounded-xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 cursor-pointer transition-colors ${
                    selected
                      ? 'bg-light-primary/12 dark:bg-dark-primary-container/25 border border-light-primary/30'
                      : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container border border-transparent'
                  }`}
                >
                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant font-semibold shrink-0">
                        {item.category}
                      </span>
                      <span className="font-bold text-[12.5px]">{item.title}</span>
                    </div>
                    <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {item.subtitle}
                    </span>
                  </div>
                  {item.shortcut && (
                    <kbd
                      dir="ltr"
                      className="px-2 py-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[10.5px] font-bold shrink-0"
                    >
                      {item.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. OFFLINE SMART GUIDE DRAWER (Alt+G)
 * ============================================================================ */
export const OfflineSmartGuideDrawer: React.FC<{
  open: boolean;
  isOnline: boolean;
  offlineVaultProtected: boolean;
  pendingQueueCount: number;
  onOpenQueueMonitor: () => void;
  onOpenBackupSettings: () => void;
  onOpenHealthMonitor: () => void;
  onClose: () => void;
}> = ({
  open,
  isOnline,
  offlineVaultProtected,
  pendingQueueCount,
  onOpenQueueMonitor,
  onOpenBackupSettings,
  onOpenHealthMonitor,
  onClose,
}) => {
  if (!open) return null;

  const layers = [
    {
      title: '۱. ذخیره‌سازی فوری مرورگر (LocalStorage + IndexedDB)',
      desc: 'تمامی اسناد، فاکتورها و چک‌ها بلافاصله روی حافظه امن دستگاه ثبت می‌شوند و در قطع اینترنت از بین نمی‌روند.',
      icon: 'hard_drive',
      status: 'فعال و همگام',
    },
    {
      title: '۲. گاوصندوق و فایل پشتیبان رمزنگاری‌شده AES-256-GCM',
      desc: 'امکان خروجی گرفتن از کل دیتای مالی با رمز عبور شخصی (فرمت .bhesab.enc.json) برای انتقال ایمن آفلاین.',
      icon: 'enhanced_encryption',
      status: offlineVaultProtected ? 'محافظت با رمز فعال' : 'آماده رمزنگاری',
    },
    {
      title: '۳. شبکه همگام‌سازی همتا‌به‌همتا (P2P Mesh)',
      desc: 'ارسال مستقیم اسناد بین سیستم‌های شعبه یا حسابدار و مدیر مالی بدون نیاز به سرور مرکزی واسط.',
      icon: 'hub',
      status: 'WebRTC / همکار آماده',
    },
    {
      title: '۴. صف آفلاین و حل تداخل هوشمند (Offline Queue)',
      desc: 'عملیات ثبت‌شده در زمان قطعی شبکه در صف قرار گرفته و پس از اتصال، تداخل‌های احتمالی قابل بررسی هستند.',
      icon: 'sync_problem',
      status: `${toPersianDigits(pendingQueueCount)} مورد در صف`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="راهنمای هوشمند آفلاین"
      onClick={onClose}
    >
      <div
        className="w-[calc(100vw-1.5rem)] sm:w-full max-w-md h-full bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 border-s border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-3">
          <div className="min-w-0">
            <h2 className="font-title text-[15px] font-bold">راهنمای هوشمند حالت آفلاین و امنیت</h2>
            <p className="text-[11px] text-light-on-surface-variant">
              معماری ۴ لایه پایداری داده بیلیون حساب (Alt+G)
            </p>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer shrink-0">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div
          className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
            isOnline
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-500/15 border-amber-500/30 text-amber-800 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            <span className="material-symbols-outlined text-[18px]">
              {isOnline ? 'cloud_done' : 'cloud_off'}
            </span>
            <span>{isOnline ? 'اتصال شبکه برقرار است' : 'حالت کار تمام‌آفلاین فعال است'}</span>
          </div>
          <span className="text-[10.5px] font-mono">PWA Ready</span>
        </div>

        <div className="space-y-2.5">
          {layers.map((layer) => (
            <div
              key={layer.title}
              className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 font-bold min-w-0">
                  <span className="material-symbols-outlined text-[17px] text-light-tertiary dark:text-dark-tertiary shrink-0">
                    {layer.icon}
                  </span>
                  <span>{layer.title}</span>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container-high text-[10px] font-semibold shrink-0">
                  {layer.status}
                </span>
              </div>
              <p className="text-[11px] text-light-on-surface-variant leading-5">{layer.desc}</p>
            </div>
          ))}
        </div>

        <div className="mt-auto grid grid-cols-1 gap-2 pt-3 border-t border-light-outline-variant">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenQueueMonitor();
            }}
            className="py-2 rounded-xl bg-indigo-600 text-white font-semibold cursor-pointer flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">sync_alt</span>
            <span>مدیریت صف آفلاین و تداخل‌ها</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBackupSettings();
              }}
              className="py-2 rounded-xl bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer"
            >
              پشتیبان رمزنگاری‌شده
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenHealthMonitor();
              }}
              className="py-2 rounded-xl bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer"
            >
              سلامت حافظه دستگاه
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. OFFLINE QUEUE MONITOR & SYNC CONFLICT RESOLUTION MODAL
 * ============================================================================ */
export const OfflineQueueMonitorDrawer: React.FC<{
  open: boolean;
  items: OfflineQueueItem[];
  onRetryAll: () => void;
  onClearSynced: () => void;
  onResolveConflict: (item: OfflineQueueItem) => void;
  onClose: () => void;
}> = ({ open, items, onRetryAll, onClearSynced, onResolveConflict, onClose }) => {
  if (!open) return null;

  const conflictCount = items.filter((i) => i.status === 'conflict').length;
  const pendingCount = items.filter((i) => i.status === 'pending').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="مانیتور صف آفلاین و همگام‌سازی"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <div>
            <h2 className="font-title text-[15px] font-bold">وضعیت فعالیت‌های آفلاین و تداخل نسخه‌ها</h2>
            <p className="text-[11px] text-light-on-surface-variant">
              {toPersianDigits(pendingCount)} مورد در انتظار ارسال · {toPersianDigits(conflictCount)} مورد دارای تداخل نسخه
            </p>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onRetryAll}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[15px]">sync</span>
            <span>تلاش مجدد برای ارسال P2P</span>
          </button>
          <button
            type="button"
            onClick={onClearSynced}
            className="px-3 py-1.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer"
          >
            پاکسازی موارد همگام‌شده
          </button>
        </div>

        <div className="space-y-2">
          {items.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant">
              فعالیت معوقی در این فهرست نیست؛ وضعیت تحویل واقعی در صف پایدار P2P نگهداری می‌شود.
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.status === 'conflict'
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : item.status === 'pending'
                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {item.status === 'conflict'
                        ? 'تداخل نسخه'
                        : item.status === 'pending'
                          ? 'در صف ارسال'
                          : 'همگام‌شده'}
                    </span>
                    <span className="font-bold">{item.title}</span>
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    {item.payloadSummary} · <span className="font-mono">{item.timestamp}</span>
                  </div>
                </div>
                {item.status === 'conflict' && (
                  <button
                    type="button"
                    onClick={() => onResolveConflict(item)}
                    className="px-3 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer"
                  >
                    بررسی و رفع تداخل
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const SyncConflictResolutionModal: React.FC<{
  item: OfflineQueueItem | null;
  onResolve: (id: string, resolution: 'keep_local' | 'keep_server') => void;
  onClose: () => void;
}> = ({ item, onResolve, onClose }) => {
  if (!item) return null;
  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="رفع تداخل همگام‌سازی"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <h3 className="font-title text-[14px] font-bold">انتخاب نسخه معتبر برای رفع تداخل</h3>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[12.5px]">{item.title}</span>
            <span className="px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container-high font-mono text-[10px]">
              {item.module}
            </span>
          </div>
          <div className="text-[11px] text-light-on-surface-variant">
            زمان ثبت در صف: <span className="font-mono">{item.timestamp}</span> · خلاصه داده: {item.payloadSummary}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-indigo-800 dark:text-indigo-300">نسخه دستگاه فعلی (Local)</span>
                <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-indigo-500/20 font-semibold">پیشنهادی</span>
              </div>
              <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-indigo-500/20 text-[11px] leading-relaxed font-mono break-words">
                {item.localVersion || item.payloadSummary}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onResolve(item.id, 'keep_local');
                onClose();
              }}
              className="w-full py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
            >
              تایید و حفظ نسخه محلی
            </button>
          </div>
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-amber-800 dark:text-amber-300">نسخه همکار / شبکه (Remote)</span>
                <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-amber-500/20 font-semibold">همتا</span>
              </div>
              <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-amber-500/20 text-[11px] leading-relaxed font-mono break-words">
                {item.serverVersion || 'نسخه دریافت‌شده از گره همتا'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onResolve(item.id, 'keep_server');
                onClose();
              }}
              className="w-full py-1.5 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
            >
              جایگزینی با نسخه همکار
            </button>
          </div>
        </div>
        <p className="text-[10.5px] text-light-on-surface-variant text-center">
          پس از انتخاب نسخه نهایی، رخداد رفع تداخل به‌صورت خودکار در گزارش ممیزی (Audit Log) ثبت می‌شود.
        </p>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. REUSABLE TABLE COLUMN CUSTOMIZER & LIVE TABLE TOTALS BAR
 * ============================================================================ */
export interface ColumnToggleDef {
  key: string;
  label: string;
}

export const TableColumnCustomizer: React.FC<{
  columns: ColumnToggleDef[];
  visibleMap: Record<string, boolean>;
  onToggleColumn: (key: string) => void;
  onResetDefaults: () => void;
}> = ({ columns, visibleMap, onToggleColumn, onResetDefaults }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer hover:bg-light-surface-container"
      >
        <span className="material-symbols-outlined text-[15px]">view_column</span>
        <span>ستون‌ها</span>
      </button>
      {open && (
        <ViewportPopover
          preferredAlign="end"
          onClose={() => setOpen(false)}
          ariaLabel="شخصی‌سازی ستون‌ها"
          className="top-full end-0 w-52 max-w-[calc(100vw-1.5rem)] rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-xl p-2 z-50 text-[11.5px] space-y-1"
        >
          <div className="flex items-center justify-between border-b border-light-outline-variant pb-1 mb-1">
            <span className="font-bold">شخصی‌سازی ستون‌ها</span>
            <button
              type="button"
              onClick={onResetDefaults}
              className="text-[10px] text-light-tertiary hover:underline cursor-pointer"
            >
              پیش‌فرض
            </button>
          </div>
          {columns.map((c) => {
            const checked = visibleMap[c.key] !== false;
            return (
              <label key={c.key} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleColumn(c.key)}
                />
                <span>{c.label}</span>
              </label>
            );
          })}
        </ViewportPopover>
      )}
    </div>
  );
};

export const LiveTableTotalsBar: React.FC<{
  count: number;
  selectedCount?: number;
  metrics: { label: string; valueIrr?: number; rawText?: string; tone?: 'default' | 'success' | 'danger' }[];
  currencyUnit: CurrencyUnit;
}> = ({ count, selectedCount = 0, metrics, currencyUnit }) => {
  return (
    <div className="mt-2 px-3 py-2 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-[11px]">
      <div className="flex items-center gap-2 font-semibold">
        <span>جمع ردیف‌های فیلترشده: {toPersianDigits(count)} مورد</span>
        {selectedCount > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-light-primary/15 text-light-primary dark:text-dark-primary font-bold">
            {toPersianDigits(selectedCount)} ردیف انتخاب‌شده
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {metrics.map((m) => (
          <div key={m.label} className="flex items-center gap-1">
            <span className="text-light-on-surface-variant">{m.label}:</span>
            <strong
              className={`font-mono tabular-nums sensitive-money ${
                m.tone === 'success'
                  ? 'text-success dark:text-emerald-300'
                  : m.tone === 'danger'
                    ? 'text-light-primary dark:text-dark-primary'
                    : ''
              }`}
            >
              {m.rawText ?? formatMoney(m.valueIrr ?? 0, currencyUnit)}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
};
