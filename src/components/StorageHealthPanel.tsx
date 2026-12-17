import { useStorageHealth, formatStorageBytes } from '../hooks/useStorageHealth';

export function StorageHealthPanel() {
  const {
    supported, usage, quota, persisted, loading, error, usagePercent, refresh, requestPersistence,
  } = useStorageHealth();

  return (
    <section className="rounded-lg border border-outline-variant bg-surface-container-low p-gutter-sm flex flex-col gap-2" aria-label="سلامت فضای ذخیره‌سازی">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-sm text-on-surface">سلامت ذخیره‌سازی محلی</span>
        <button type="button" onClick={() => { void refresh(); }} className="text-primary text-label-sm underline">به‌روزرسانی</button>
      </div>
      {!supported ? (
        <p className="font-label text-label-sm text-on-surface-variant">این مرورگر اطلاعات سهمیه ذخیره‌سازی را ارائه نمی‌کند.</p>
      ) : (
        <>
          <div className="flex items-center justify-between text-label-sm">
            <span className="text-on-surface-variant">مصرف‌شده / سهمیه</span>
            <span className="font-title tabular-nums" dir="ltr">{formatStorageBytes(usage)} / {formatStorageBytes(quota)}</span>
          </div>
          <div className="h-2 rounded-full bg-surface-container-high overflow-hidden" role="progressbar" aria-valuenow={usagePercent ?? 0} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full ${(usagePercent ?? 0) >= 85 ? 'bg-error' : (usagePercent ?? 0) >= 70 ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${usagePercent ?? 0}%` }} />
          </div>
          <div className="flex items-center justify-between gap-2 text-label-sm">
            <span className="text-on-surface-variant">{usagePercent === null ? 'درصد مصرف نامشخص' : `${usagePercent}٪ مصرف`}</span>
            <span className={persisted ? 'text-positive-text' : 'text-on-surface-variant'}>
              {persisted === null ? 'ماندگاری نامشخص' : persisted ? 'ذخیره‌سازی پایدار فعال' : 'ماندگاری هنوز تضمین نشده'}
            </span>
          </div>
          {usagePercent !== null && usagePercent >= 85 && (
            <p className="text-error text-label-sm">فضای ذخیره‌سازی به محدوده هشدار رسیده است؛ پیش از ادامه، پشتیبان مستقل بگیرید.</p>
          )}
          {persisted === false && (
            <button type="button" onClick={() => { void requestPersistence(); }} className="self-start rounded-md border border-outline-variant px-3 py-1.5 text-label-sm text-on-surface">
              درخواست ماندگاری داده از مرورگر
            </button>
          )}
        </>
      )}
      {loading && <p className="text-label-xs text-on-surface-variant">در حال بررسی…</p>}
      {error && <p role="alert" className="text-label-sm text-error">{error}</p>}
    </section>
  );
}
