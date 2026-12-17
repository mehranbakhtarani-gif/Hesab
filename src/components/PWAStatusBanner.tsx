import { usePWAInstall, useOnlineStatus } from '../hooks/usePWAInstall';

export function PWAStatusBanner() {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  if (isOnline && (isInstalled || (!isInstallable && !isIOS))) return null;

  return (
    <div className="relative z-20 mx-gutter-md mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-low px-4 py-3 text-sm text-on-surface" dir="rtl">
      <div className="flex flex-col gap-1">
        {!isOnline && <span className="font-semibold text-warning">حساب در حالت آفلاین است؛ تغییرات محلی ذخیره می‌شوند.</span>}
        {isIOS && !isInstalled && <span>برای نصب در iPhone یا iPad، از منوی اشتراک‌گذاری گزینه Add to Home Screen را انتخاب کنید.</span>}
        {isInstallable && !isInstalled && <span>نسخه نصب‌پذیر Hesab آماده است.</span>}
      </div>
      {isInstallable && !isInstalled && (
        <button
          type="button"
          className="rounded-lg bg-primary px-4 py-2 font-semibold text-on-primary"
          onClick={() => { void install(); }}
        >
          نصب Hesab
        </button>
      )}
    </div>
  );
}
