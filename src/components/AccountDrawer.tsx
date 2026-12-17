import React from 'react';
import {
  filterAccountActivity,
  formatRial,
  getCostCenterLabel,
  toPersianDigits,
} from '../data/accountingData';
import { AccountInspectPayload, JournalEntry, ModuleId } from '../types';

interface AccountDrawerProps {
  account: AccountInspectPayload | null;
  journals: JournalEntry[];
  onClose: () => void;
  onJumpToJournal: (module: ModuleId, journalId: string) => void;
}

export const AccountDrawer: React.FC<AccountDrawerProps> = ({
  account,
  journals,
  onClose,
  onJumpToJournal,
}) => {
  if (!account) return null;

  const activity = filterAccountActivity(journals, account.code);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`گردش حساب ${account.title}`}
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="w-full max-w-md h-full bg-surface-container-lowest border-s border-outline-variant shadow-2xl p-gutter-lg flex flex-col gap-gutter-md overflow-y-auto">
        <header className="flex items-start justify-between gap-gutter-sm border-b border-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-mono-sm px-2 py-0.5 rounded bg-surface-container-low text-primary" dir="ltr">
                {account.code}
              </span>
              {account.groupLabel && (
                <span className="font-label text-label-sm text-on-surface-variant">
                  {account.groupLabel}
                </span>
              )}
            </div>
            <h3 className="font-title text-headline-md text-on-surface">{account.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنل حساب"
            className="w-8 h-8 rounded-full bg-surface-container-low text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {account.balanceLabel && (
          <div className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-md flex items-center justify-between">
            <span className="font-label text-label-md text-on-surface-variant">مانده فعلی حساب</span>
            <span className="font-headline text-headline-md text-primary tabular-nums" dir="ltr">
              {account.balanceLabel}
            </span>
          </div>
        )}

        <div className="flex flex-col gap-gutter-xs flex-1">
          <div className="flex items-center justify-between">
            <span className="font-title text-title-sm text-on-surface">
              گردش آرتیکل‌های مرتبط ({toPersianDigits(activity.length)} ردیف)
            </span>
            <span className="font-label text-label-sm text-on-surface-variant">کلیک برای مشاهده سند</span>
          </div>

          {activity.length === 0 ? (
            <div className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-md text-center">
              <p className="font-body text-body-sm text-on-surface-variant">
                در اسناد اخیر ردیفی با کد مستقیم {account.code} ثبت نشده است.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-xs">
              {activity.map(({ journal, line }, idx) => (
                <button
                  key={`${journal.id}-${line.accountCode}-${idx}`}
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToJournal('ledger', journal.id);
                  }}
                  className="rounded-md bg-surface-container-low/80 hover:bg-surface-container border border-outline-variant p-gutter-sm flex flex-col gap-1 text-right transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-mono-sm text-primary" dir="ltr">
                      {journal.id}
                    </span>
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      {journal.date}
                    </span>
                  </div>
                  <span className="font-body text-body-sm text-on-surface">{journal.description}</span>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-outline-variant/60">
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {line.accountCode} · {getCostCenterLabel(line.costCenter ?? journal.costCenter)}
                    </span>
                    <span
                      className={`font-mono text-mono-sm tabular-nums ${
                        line.side === 'BD' ? 'text-primary' : 'text-positive-text'
                      }`}
                      dir="ltr"
                    >
                      {line.amount} {line.side} ({formatRial(journal.debit)} ریال)
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <footer className="pt-gutter-sm border-t border-outline-variant flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onJumpToJournal('ledger', account.code);
            }}
            className="flex-1 py-2 rounded-md bg-primary text-on-primary font-label text-label-sm cursor-pointer"
          >
            مشاهده در دفتر کل
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm cursor-pointer"
          >
            بستن
          </button>
        </footer>
      </aside>
    </div>
  );
};
