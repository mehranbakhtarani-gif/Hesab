import { useState } from 'react';
import type { LocalSyncConflict } from '../data/localDatabase';

interface SyncConflictPanelProps {
  conflicts: LocalSyncConflict[];
  onResolve: (conflictId: string, choice: 'local' | 'remote') => Promise<void>;
}

const DEVICE_LABELS: Record<string, string> = {
  mehran_mobile: 'موبایل مهران',
  ehsan_mobile: 'موبایل احسان',
  shop_laptop: 'لپ‌تاپ مغازه',
};

function preview(value: unknown): string {
  if (value === null || value === undefined) return 'خالی';
  try {
    const serialized = JSON.stringify(value) ?? String(value);
    return serialized.length > 240 ? `${serialized.slice(0, 240)}…` : serialized;
  } catch {
    return 'قابل نمایش نیست';
  }
}

export function SyncConflictPanel({ conflicts, onResolve }: SyncConflictPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  if (!conflicts.length) return null;

  const resolve = async (conflict: LocalSyncConflict, choice: 'local' | 'remote') => {
    if (busyId) return;
    setBusyId(conflict.id);
    try {
      await onResolve(conflict.id, choice);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      dir="rtl"
      className="fixed inset-x-3 top-20 z-[120] mx-auto max-h-[72vh] max-w-2xl overflow-y-auto rounded-2xl border border-amber-400/40 bg-slate-950/95 p-4 text-white shadow-2xl backdrop-blur-xl"
      aria-label="تعارض‌های همگام‌سازی"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">تعارض اطلاعات بین دستگاه‌ها</h2>
          <p className="mt-1 text-xs text-slate-300">
            {conflicts.length} مورد نیازمند انتخاب است. تا زمان انتخاب، هر دو نسخه حفظ می‌شوند.
          </p>
        </div>
        <span className="rounded-full bg-amber-400/15 px-3 py-1 text-sm text-amber-200">
          {conflicts.length}
        </span>
      </div>
      <div className="space-y-3">
        {conflicts.map((conflict) => (
          <article key={conflict.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{conflict.recordKey}</strong>
              <span className="text-xs text-slate-300">
                نسخه مشترک {conflict.remoteVersion} · {DEVICE_LABELS[conflict.remoteDevice] ?? 'دستگاه دیگر'}
              </span>
            </div>
            <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
              <div className="rounded-lg bg-sky-400/10 p-2">
                <div className="mb-1 font-semibold text-sky-200">نسخه این دستگاه</div>
                <p className="break-all text-slate-200">{conflict.localDeleted ? 'این رکورد در نسخه این دستگاه حذف شده است.' : preview(conflict.localData)}</p>
              </div>
              <div className="rounded-lg bg-emerald-400/10 p-2">
                <div className="mb-1 font-semibold text-emerald-200">نسخه مشترک</div>
                <p className="break-all text-slate-200">
                  {conflict.remoteDeleted ? 'این رکورد در نسخه مشترک حذف شده است.' : preview(conflict.remoteData)}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void resolve(conflict, 'local')}
                className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                نگه‌داشتن نسخه این دستگاه
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void resolve(conflict, 'remote')}
                className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                استفاده از نسخه مشترک
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
