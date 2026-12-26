import React from 'react';
import type { DiagnosticCheckId } from '../../core/diagnostics';
import { getSyncDeviceInfo } from '../../core/sync/types';
import { useDiagnostics } from '../../hooks/useDiagnostics';
import { useSyncEngine } from '../../hooks/useSyncEngine';
import { Icon } from './Icon';

function formatSyncTimeFa(iso: string | null): string {
  if (!iso) return 'هنوز انجام نشده';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const SettingsStatusBar: React.FC<{ onOpenDiagnostics?: () => void }> = ({
  onOpenDiagnostics,
}) => {
  const { snapshot } = useSyncEngine();
  const deviceLabel = snapshot.deviceId
    ? getSyncDeviceInfo(snapshot.deviceId).labelFa
    : 'انتخاب‌نشده';
  const isSupabaseConnected =
    snapshot.isNavigatorOnline &&
    snapshot.supabase.configured &&
    snapshot.supabase.status === 'online';
  const isDisabledWithCreds =
    snapshot.supabase.configured && !snapshot.modes.supabaseEnabled && !isSupabaseConnected;
  const supaDotClass = isSupabaseConnected
    ? 'bg-emerald-500'
    : isDisabledWithCreds
      ? 'bg-amber-500'
      : 'bg-red-500';
  const supaTextClass = isSupabaseConnected
    ? 'text-emerald-700 dark:text-emerald-300'
    : isDisabledWithCreds
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-red-700 dark:text-red-300';
  const supaLabel = isSupabaseConnected
    ? 'متصل'
    : isDisabledWithCreds
      ? 'غیرفعال'
      : 'قطع';

  return (
    <div
      dir="rtl"
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low/90 dark:bg-dark-surface-container/90 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 text-[10.5px] shrink-0"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
        <div className="flex items-center gap-1 whitespace-nowrap">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${supaDotClass}`} />
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Supabase:
          </span>
          <span className={`font-bold ${supaTextClass}`}>
            {supaLabel}
          </span>
          <span className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            ({formatSyncTimeFa(snapshot.supabase.lastSyncedAt)})
          </span>
        </div>

        <div className="flex items-center gap-1 whitespace-nowrap">
          <Icon
            name="verified_user"
            className="w-[12px] h-[12px] text-light-primary dark:text-dark-primary"
          />
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            دستگاه:
          </span>
          <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
            {deviceLabel}
          </span>
        </div>

        <div className="flex items-center gap-1 whitespace-nowrap">
          <Icon
            name="cloud_upload"
            className="w-[12px] h-[12px] text-amber-600 dark:text-amber-400"
          />
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            صف Outbox:
          </span>
          <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
            {snapshot.pendingSupabaseOps.toLocaleString('fa-IR')} مورد
          </span>
        </div>
      </div>

      {onOpenDiagnostics && (
        <button
          type="button"
          onClick={onOpenDiagnostics}
          className="bh-tab-chip inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-light-primary/10 dark:bg-dark-primary-container/30 text-light-primary dark:text-dark-primary font-semibold text-[10px] cursor-pointer hover:opacity-85 shrink-0"
        >
          <Icon name="monitor_heart" className="w-[12px] h-[12px]" />
          <span>تست سیستم</span>
        </button>
      )}
    </div>
  );
};

interface CheckMeta {
  id: DiagnosticCheckId;
  titleFa: string;
  subtitleFa: string;
  icon: string;
}

const CHECK_CATALOG: readonly CheckMeta[] = [
  {
    id: 'supabase',
    titleFa: 'تست اتصال Supabase',
    subtitleFa: 'بررسی بارگذاری کلیدها، کوئری سبک جدول همگام‌سازی و زمان پاسخ (میلی‌ثانیه)',
    icon: 'cloud_upload',
  },
  {
    id: 'webrtc_p2p',
    titleFa: 'تست آمادگی همگام‌سازی P2P',
    subtitleFa: 'آزمایش حلقه‌بسته WebRTC در حافظه بدون اینترنت و سرور STUN خارجی',
    icon: 'hub',
  },
  {
    id: 'accounting_integrity',
    titleFa: 'تست صحت محاسبات حسابداری',
    subtitleFa: 'بررسی خرید، فروش، دریافت، پرداخت، حذف نرم و ادغام هم‌زمان ۲ دستگاه در حافظه ایزوله',
    icon: 'balance',
  },
  {
    id: 'offline_readiness',
    titleFa: 'تست آفلاین بودن واقعی',
    subtitleFa: 'بررسی فعال بودن Service Worker و قابلیت نوشتن واقعی در IndexedDB',
    icon: 'offline_bolt',
  },
] as const;

interface DiagnosticsPanelProps {
  onNotify?: (msg: string) => void;
}

export const DiagnosticsPanel: React.FC<DiagnosticsPanelProps> = ({ onNotify }) => {
  const { isRunningAll, runningIds, results, report, runAll, runSingle } = useDiagnostics();

  const handleRunAll = async () => {
    const res = await runAll();
    if (onNotify) {
      if (res.overallStatus === 'pass') {
        onNotify('تمامی ۴ تست سلامت سیستم با موفقیت پاس شدند.');
      } else {
        onNotify(`تست سیستم پایان یافت: ${res.passedCount} موفق، ${res.failedCount} دارای خطا.`);
      }
    }
  };

  const formatTimeFa = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="flex flex-col gap-3 text-[12px]" dir="rtl">
      {/* Header & Main Run Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-light-primary/10 dark:bg-dark-primary-container/30 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
            <Icon name="monitor_heart" className="w-[20px] h-[20px]" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
              پنل تست و عیب‌یابی سیستم
            </h3>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              خودآزمایی کاملاً امن و ایزوله؛ هیچ تغییری در اطلاعات واقعی حسابداری شما ایجاد نمی‌شود.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleRunAll()}
          disabled={isRunningAll}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-light-primary dark:bg-dark-primary-container text-white font-bold text-[12px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-opacity shrink-0"
        >
          <Icon
            name={isRunningAll ? 'refresh' : 'task_alt'}
            className={`w-[16px] h-[16px] ${isRunningAll ? 'animate-spin' : ''}`}
          />
          <span>{isRunningAll ? 'در حال اجرای تست‌ها...' : 'اجرای تست کامل سیستم'}</span>
        </button>
      </div>

      {/* Summary Banner after full run */}
      {report && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-[11.5px] ${
            report.overallStatus === 'pass'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="font-bold flex items-center gap-1.5">
            <span>
              {report.overallStatus === 'pass'
                ? 'موفق ✅ — همه ۴ بررسی سیستم سالم هستند.'
                : `نتیجه تست: ${report.passedCount.toLocaleString('fa-IR')} موفق ✅ / ${report.failedCount.toLocaleString('fa-IR')} خطا ❌`}
            </span>
          </div>
          <div className="text-[10.5px] opacity-85">
            زمان کل: {report.totalDurationMs.toLocaleString('fa-IR')} میلی‌ثانیه • ساعت{' '}
            {formatTimeFa(report.completedAtIso)}
          </div>
        </div>
      )}

      {/* 4 Independent Check Cards */}
      <div className="grid grid-cols-1 gap-2.5">
        {CHECK_CATALOG.map((meta) => {
          const result = results[meta.id];
          const isRunning = runningIds[meta.id];
          const borderTone =
            result?.status === 'pass'
              ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
              : result?.status === 'fail'
                ? 'border-red-500/35 bg-red-500/[0.04]'
                : 'border-light-outline-variant dark:border-dark-outline-variant bg-white/70 dark:bg-dark-surface-container-low/60';

          return (
            <div
              key={meta.id}
              className={`p-3 rounded-xl border transition-colors ${borderTone}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-lg bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0 mt-0.5">
                    <Icon name={meta.icon} className="w-[17px] h-[17px]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[12.5px] text-light-on-surface dark:text-dark-on-surface">
                        {meta.titleFa}
                      </span>
                      {isRunning ? (
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300">
                          در حال بررسی...
                        </span>
                      ) : result ? (
                        <span
                          className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md ${
                            result.status === 'pass'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-red-500/15 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {result.status === 'pass' ? 'موفق ✅' : 'خطا ❌'}
                        </span>
                      ) : (
                        <span className="text-[10.5px] px-2 py-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          اجرا نشده
                        </span>
                      )}
                      {result?.latencyMs !== undefined && !isRunning && (
                        <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {result.latencyMs.toLocaleString('fa-IR')} میلی‌ثانیه
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                      {meta.subtitleFa}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void runSingle(meta.id)}
                  disabled={isRunning || isRunningAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface-container text-[11px] font-semibold cursor-pointer hover:border-light-primary disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                  <Icon
                    name="refresh"
                    className={`w-[13px] h-[13px] ${isRunning ? 'animate-spin' : ''}`}
                  />
                  <span>اجرای مجدد</span>
                </button>
              </div>

              {result && !isRunning && (
                <div className="mt-2.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-1.5">
                  <div
                    className={`font-semibold text-[11.5px] ${
                      result.status === 'pass'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-red-700 dark:text-red-300'
                    }`}
                  >
                    {result.summaryFa}
                  </div>
                  {result.explanationFa && (
                    <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/20 text-[11px] leading-relaxed text-red-900 dark:text-red-200">
                      <span className="font-bold">علت و راهکار: </span>
                      {result.explanationFa}
                    </div>
                  )}
                  {result.detailsFa && result.detailsFa.length > 0 && (
                    <ul className="flex flex-col gap-0.5 text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant pr-3 list-disc">
                      {result.detailsFa.map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
