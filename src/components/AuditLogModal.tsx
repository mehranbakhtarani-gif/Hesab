import React, { useMemo, useState } from 'react';
import { toPersianDigits } from '../data/accountingData';
import { AuditCategory, AuditLogEntry } from '../types';

interface AuditLogModalProps {
  open: boolean;
  onClose: () => void;
  logs: AuditLogEntry[];
}

export const AuditLogModal: React.FC<AuditLogModalProps> = ({ open, onClose, logs }) => {
  const [filter, setFilter] = useState<'all' | AuditCategory>('all');

  const visibleLogs = useMemo(
    () => (filter === 'all' ? logs : logs.filter((l) => l.category === filter)),
    [logs, filter]
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="گزارش رویدادها و تاریخچه حسابرسی"
      className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md max-h-[85vh]">
        <header className="flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <h3 className="font-title text-title-md text-on-surface">
              تاریخچه عملیات و گزارش حسابرسی (Audit Log)
            </h3>
            <span className="font-label text-label-sm text-on-surface-variant">
              ثبت خودکار تمامی تغییرات بر اساس نقش کاربری فعال ({toPersianDigits(logs.length)} رویداد)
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
        </header>

        <div className="flex flex-wrap items-center gap-gutter-xs">
          {[
            { id: 'all', label: 'همه' },
            { id: 'journal', label: 'اسناد' },
            { id: 'invoice', label: 'فاکتور و بانک' },
            { id: 'inventory', label: 'انبار FIFO' },
            { id: 'fiscal', label: 'پایان سال' },
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as typeof filter)}
                className={`px-gutter-sm py-1 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                  active
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-gutter-xs overflow-y-auto flex-1 pr-0.5">
          {visibleLogs.length === 0 ? (
            <div className="py-8 text-center font-body text-body-sm text-on-surface-variant">
              رویدادی در این دسته ثبت نشده است.
            </div>
          ) : (
            visibleLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-sm flex items-center justify-between gap-2"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex px-1.5 py-0.5 rounded-sm bg-surface-container-highest text-on-surface font-label text-label-sm">
                      {log.actorLabel}
                    </span>
                    <span className="font-title text-title-sm text-on-surface truncate">
                      {log.action}
                    </span>
                  </div>
                  <span className="font-label text-label-sm text-on-surface-variant">
                    {log.timestamp}
                  </span>
                </div>
                <span className="font-mono text-mono-sm text-primary shrink-0" dir="ltr">
                  {log.entityId}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
