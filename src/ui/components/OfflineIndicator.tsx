import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 start-4 z-[80] inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-600/95 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg backdrop-blur-sm no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>حالت آفلاین — تمام محاسبات و داده‌ها محلی ذخیره می‌شوند</span>
    </div>
  );
};
