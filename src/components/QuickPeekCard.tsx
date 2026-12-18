import React, { useEffect } from 'react';

interface QuickPeekField {
  label: string;
  value: string;
  mono?: boolean;
  tone?: 'default' | 'success' | 'danger' | 'accent';
}

interface QuickPeekCardProps {
  open: boolean;
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'default' | 'success' | 'warning' | 'danger';
  fields: QuickPeekField[];
  onClose: () => void;
  onOpenFull?: () => void;
  fullLabel?: string;
}

export const QuickPeekCard: React.FC<QuickPeekCardProps> = ({
  open,
  title,
  subtitle,
  badge,
  badgeTone = 'default',
  fields,
  onClose,
  onOpenFull,
  fullLabel = 'مشاهده پرونده کامل',
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const badgeCls =
    badgeTone === 'success'
      ? 'bg-success-container text-on-success-container'
      : badgeTone === 'danger'
      ? 'bg-light-error-container text-light-on-error-container'
      : badgeTone === 'warning'
      ? 'bg-warning-container text-on-warning-container'
      : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant';

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-slate-950/35 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`پیش‌نمایش سریع ${title}`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-report-pane w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 flex flex-col gap-3 text-[12px] text-start"
      >
        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant/70 dark:border-dark-outline-variant/70 pb-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[9.5px] font-bold">
                <span className="material-symbols-outlined text-[12px]" aria-hidden="true">visibility</span>
                پیش‌نمایش سریع
              </span>
              {badge && (
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeCls}`}>
                  {badge}
                </span>
              )}
            </div>
            <h3 className="font-title text-[15px] font-bold mt-1 truncate">{title}</h3>
            {subtitle && (
              <p className="text-[11px] text-light-on-surface-variant truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پیش‌نمایش"
            className="p-1 rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {fields.map((f, i) => (
            <div
              key={i}
              className="rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 px-2.5 py-2"
            >
              <div className="text-[10px] text-light-on-surface-variant">{f.label}</div>
              <div
                className={`text-[12px] font-bold mt-0.5 truncate tabular-nums ${
                  f.mono ? 'font-mono' : ''
                } ${
                  f.tone === 'success'
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : f.tone === 'danger'
                    ? 'text-rose-600 dark:text-rose-400'
                    : f.tone === 'accent'
                    ? 'text-light-primary dark:text-dark-primary'
                    : ''
                }`}
              >
                {f.value}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          <span className="text-[10px] text-light-on-surface-variant">
            بستن سریع: <kbd dir="ltr" className="font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">Space</kbd> / <kbd dir="ltr" className="font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">Esc</kbd>
          </span>
          {onOpenFull && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFull();
              }}
              className="px-3 py-1.5 rounded-xl bg-light-primary text-white text-[11.5px] font-bold cursor-pointer"
            >
              {fullLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
