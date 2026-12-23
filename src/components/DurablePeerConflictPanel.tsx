import { useState } from 'react';
import type { DurablePeerConflict, PeerConflictResolutionChoice } from '../data/peerOperationJournal';

interface DurablePeerConflictPanelProps {
  conflicts: DurablePeerConflict[];
  onResolve: (conflictId: string, choice: PeerConflictResolutionChoice) => Promise<void>;
}

function payloadPreview(payload: unknown): string {
  try {
    const value = JSON.stringify(payload);
    if (value === undefined) return 'دادهٔ خالی';
    return value.length > 220 ? `${value.slice(0, 220)}…` : value;
  } catch {
    return 'نمایش این داده ممکن نیست';
  }
}

export function DurablePeerConflictPanel({ conflicts, onResolve }: DurablePeerConflictPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!conflicts.length) return null;

  const resolve = async (conflictId: string, choice: PeerConflictResolutionChoice) => {
    if (busyId) return;
    setBusyId(conflictId);
    try {
      await onResolve(conflictId, choice);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      aria-label="تعارض‌های پایدار همگام‌سازی دستگاه‌ها"
      className="fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))] start-3 z-[88] w-[min(34rem,calc(100vw-1.5rem))] max-h-[55vh] overflow-y-auto rounded-2xl border border-amber-400/40 bg-slate-950/95 p-3 text-white shadow-2xl backdrop-blur-xl no-print"
      dir="rtl"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold">تعارض‌های پایدار P2P</h2>
          <p className="mt-1 text-[11px] text-slate-300">هیچ نسخه‌ای بدون انتخاب صریح شما جایگزین نمی‌شود.</p>
        </div>
        <span className="rounded-full bg-amber-400/15 px-2 py-1 text-xs font-bold text-amber-200">{conflicts.length}</span>
      </div>
      <div className="mt-3 space-y-3">
        {conflicts.map((conflict) => {
          const lockedChoice = conflict.status === 'resolving' ? conflict.resolution?.choice : undefined;
          const isBusy = busyId === conflict.id;
          return (
            <article key={conflict.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-xs">{conflict.recordKey}</strong>
                <span className="text-[10px] text-amber-200">
                  {lockedChoice ? `بازیابی انتخاب ${lockedChoice === 'local' ? 'محلی' : 'دریافتی'}` : 'نیازمند انتخاب'}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-400">دستگاه مبدأ: {conflict.originDeviceId} · {new Date(conflict.detectedAt).toLocaleString('fa-IR')}</p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg bg-black/25 p-2">
                  <p className="mb-1 text-[10px] font-bold text-sky-200">نسخهٔ محلی</p>
                  <p className="break-all text-[10px] leading-5 text-slate-300">{payloadPreview(conflict.localPayload)}</p>
                </div>
                <div className="min-w-0 rounded-lg bg-black/25 p-2">
                  <p className="mb-1 text-[10px] font-bold text-emerald-200">نسخهٔ دریافتی</p>
                  <p className="break-all text-[10px] leading-5 text-slate-300">{payloadPreview(conflict.remotePayload)}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyId) || (lockedChoice !== undefined && lockedChoice !== 'local')}
                  onClick={() => void resolve(conflict.id, 'local')}
                  className="rounded-lg border border-sky-300/30 bg-sky-400/15 px-3 py-2 text-[11px] font-bold text-sky-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isBusy ? 'در حال ثبت…' : lockedChoice === 'local' ? 'ادامهٔ بازیابی محلی' : 'انتخاب نسخهٔ محلی'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyId) || (lockedChoice !== undefined && lockedChoice !== 'remote')}
                  onClick={() => void resolve(conflict.id, 'remote')}
                  className="rounded-lg border border-emerald-300/30 bg-emerald-400/15 px-3 py-2 text-[11px] font-bold text-emerald-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isBusy ? 'در حال ثبت…' : lockedChoice === 'remote' ? 'ادامهٔ بازیابی دریافتی' : 'انتخاب نسخهٔ دریافتی'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
