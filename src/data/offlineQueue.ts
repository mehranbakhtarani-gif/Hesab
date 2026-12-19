import type { OfflineQueueItem } from '../types';

export const INITIAL_OFFLINE_QUEUE: OfflineQueueItem[] = [
  {
    id: 'oq-1',
    module: 'invoices',
    title: 'همگام‌سازی فاکتور INV-1404-0412 با سامانه مودیان',
    timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۲',
    status: 'synced',
    retryCount: 0,
    payloadSummary: 'فاکتور فروش رسمی · ۸۵,۰۰۰,۰۰۰ ریال',
  },
  {
    id: 'oq-2',
    module: 'journals',
    title: 'سند پیش‌نویس ترخیص گمرکی DOC-1404-0525',
    timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۴:۳۱',
    status: 'pending',
    retryCount: 1,
    payloadSummary: 'در انتظار تایید اتصال P2P با همکار شعبه ۲',
  },
  {
    id: 'oq-3',
    module: 'cheques',
    title: 'تغییر وضعیت چک صیادی ۴۸۲۹۱۰/۸۸',
    timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۴:۳۵',
    status: 'conflict',
    retryCount: 2,
    payloadSummary: 'اختلاف نسخه بین دستگاه مدیر مالی و حسابدار ارشد',
    localVersion: 'سررسید نزدیک · پیگیری واریز ۸۵M',
    serverVersion: 'واگذار شده به بانک ملت — شعبه مرکزی',
  },
];

export function resolveOfflineConflict(
  queue: OfflineQueueItem[],
  itemId: string,
  resolution: 'keep_local' | 'keep_server'
): OfflineQueueItem[] {
  if (!queue.some((item) => item.id === itemId)) return queue;
  return queue.map((item) => {
    if (item.id !== itemId) return item;
    return {
      ...item,
      status: 'synced',
      payloadSummary:
        resolution === 'keep_local'
          ? `اعمال نسخه محلی: ${item.localVersion ?? item.payloadSummary}`
          : `اعمال نسخه سرور/همکار: ${item.serverVersion ?? item.payloadSummary}`,
    };
  });
}
