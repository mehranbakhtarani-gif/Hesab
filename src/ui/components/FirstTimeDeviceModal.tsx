import React from 'react';
import { Laptop, Smartphone } from 'lucide-react';
import { SYNC_DEVICES, type SyncDeviceId } from '../../core/sync/types';
import { useSyncEngine } from '../../hooks/useSyncEngine';

interface FirstTimeDeviceModalProps {
  onSelected?: (deviceId: SyncDeviceId) => void;
}

export const FirstTimeDeviceModal: React.FC<FirstTimeDeviceModalProps> = ({ onSelected }) => {
  const { snapshot, selectDevice } = useSyncEngine();

  if (!snapshot.initialized || snapshot.deviceSelected) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="انتخاب هویت دستگاه برای همگام‌سازی"
      className="fixed inset-0 z-[98] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
    >
      <div
        dir="rtl"
        className="w-full max-w-md rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-5 shadow-2xl space-y-4"
      >
        <div className="space-y-1">
          <h2 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface">
            این برنامه روی کدام دستگاه نصب شده است؟
          </h2>
          <p className="text-xs text-light-on-surface-variant leading-6">
            برای جلوگیری از تداخل اطلاعات هنگام همگام‌سازی محلی، پوشه‌ای یا ابری، هویت این دستگاه را مشخص کنید.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          {SYNC_DEVICES.map((dev) => {
            const DeviceIcon = dev.id === 'shop-laptop' ? Laptop : Smartphone;
            return (
              <button
                key={dev.id}
                type="button"
                onClick={async () => {
                  await selectDevice(dev.id);
                  onSelected?.(dev.id);
                }}
                className="flex items-center gap-3 w-full p-3.5 rounded-xl border border-light-outline-variant bg-white dark:bg-dark-surface-container hover:border-light-primary hover:bg-light-primary/5 transition text-start cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-light-primary/10 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                  <DeviceIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-light-on-surface dark:text-dark-on-surface">
                    {dev.labelFa}
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    {dev.roleHintFa}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
