import { useEffect, useRef } from 'react';

export interface ShortcutDefinition {
  id: string;
  keys: string;
  category: 'ناوبری سریع' | 'عملیات و اسناد' | 'نمایش و سیستم';
  title: string;
  description: string;
  actionId?: string;
}

export const APP_SHORTCUT_CATALOG: ShortcutDefinition[] = [
  { id: 'sc-f1', keys: 'F1', category: 'نمایش و سیستم', title: 'راهنمای میانبرهای کیبورد', description: 'باز/بسته کردن پنجره راهنما و اجرای سریع', actionId: 'open_shortcuts' },
  { id: 'sc-f2', keys: 'F2', category: 'عملیات و اسناد', title: 'فاکتور فروش سریع', description: 'رفتن به بخش فاکتورها و باز کردن فرم فروش جدید', actionId: 'new_sale' },
  { id: 'sc-f3', keys: 'F3', category: 'عملیات و اسناد', title: 'ثبت سند روزنامه جدید', description: 'رفتن به دفتر روزنامه و باز کردن فرم ثبت سند', actionId: 'new_journal' },
  { id: 'sc-f4', keys: 'F4', category: 'عملیات و اسناد', title: 'فاکتور خرید / واردات جدید', description: 'رفتن به بخش فاکتورها و باز کردن فرم خرید', actionId: 'new_purchase' },
  { id: 'sc-f5', keys: 'F5', category: 'ناوبری سریع', title: 'طرف‌حساب‌ها و مطالبات', description: 'باز کردن دفتر معین مشتریان و بازاریابان', actionId: 'nav_parties' },
  { id: 'sc-f6', keys: 'F6', category: 'ناوبری سریع', title: 'انبارداری و کاردکس FIFO', description: 'باز کردن موجودی کالا، بارکد و حواله‌ها', actionId: 'nav_inventory' },
  { id: 'sc-f7', keys: 'F7', category: 'ناوبری سریع', title: 'خزانه و چک‌های صیادی', description: 'باز کردن مدیریت چک‌ها، تقویم و تطبیق بانک', actionId: 'nav_assets' },
  { id: 'sc-f8', keys: 'F8', category: 'ناوبری سریع', title: 'حقوق، پرسنل و تسهیلات', description: 'باز کردن پنل سازمانی و حقوق و دستمزد', actionId: 'nav_corporate' },
  { id: 'sc-f9-global', keys: 'F9', category: 'ناوبری سریع', title: 'گزارش‌های مالی / توازن سند', description: 'در سطح کل: گزارش‌ها | در فرم سند: توازن خودکار | در فاکتور: تسویه ترکیبی', actionId: 'nav_reports' },
  { id: 'sc-f10', keys: 'F10', category: 'ناوبری سریع', title: 'داشبورد و نمای کلی', description: 'بازگشت به صفحه اصلی مدیریت', actionId: 'nav_overview' },
  { id: 'sc-alt-p', keys: 'Alt + P', category: 'عملیات و اسناد', title: 'پالت دستورات حسابداری (Action Palette)', description: 'جستجو و اجرای آنی تمامی دستورات و تب‌ها (یا Ctrl+Shift+K)', actionId: 'open_palette' },
  { id: 'sc-ctrl-k', keys: 'Ctrl + K', category: 'ناوبری سریع', title: 'جستجوی سراسری سریع', description: 'جستجو در بین فاکتورها، اسناد، چک‌ها و کالاها', actionId: 'open_search' },
  { id: 'sc-ctrl-j', keys: 'Ctrl + J', category: 'عملیات و اسناد', title: 'دستیار هوشمند حسابدار (AI)', description: 'تحلیل اسناد و پرسش هوشمند مالی', actionId: 'open_ai' },
  { id: 'sc-alt-c', keys: 'Alt + C', category: 'عملیات و اسناد', title: 'ماشین‌حساب مالی و مالیاتی', description: 'محاسبه سریع مبالغ و افزودن مالیات ۱۰٪', actionId: 'open_calc' },
  { id: 'sc-alt-g', keys: 'Alt + G', category: 'نمایش و سیستم', title: 'راهنمای هوشمند آفلاین', description: 'بررسی وضعیت ذخیره آفلاین، P2P و کلیدهای امنیتی', actionId: 'open_offline_guide' },
  { id: 'sc-alt-f', keys: 'Alt + F', category: 'نمایش و سیستم', title: 'نمای تمام‌صفحه جدول (Zen Table)', description: 'مخفی کردن نوار بالایی برای تمرکز کامل روی داده‌ها', actionId: 'toggle_zen' },
  { id: 'sc-alt-d', keys: 'Alt + D', category: 'نمایش و سیستم', title: 'تراکم ردیف‌های جدول (فشرده/عادی)', description: 'جابه‌جایی سریع بین چیدمان فشرده و استاندارد', actionId: 'toggle_density' },
  { id: 'sc-alt-b', keys: 'Alt + B', category: 'نمایش و سیستم', title: 'جمع‌کردن نوار ناوبری / توازن سند', description: 'در داشبورد: جمع‌کردن برچسب تب‌ها | در فرم سند: توازن دو طرف', actionId: 'toggle_compact_nav' },
  { id: 'sc-alt-h', keys: 'Alt + H', category: 'نمایش و سیستم', title: 'حالت حریم خصوصی (محو مبالغ)', description: 'تار کردن مبالغ ریالی روی صفحه نمایش', actionId: 'toggle_privacy' },
  { id: 'sc-alt-l', keys: 'Alt + L', category: 'نمایش و سیستم', title: 'قفل فوری جلسه کاری', description: 'نمایش صفحه قفل امنیتی بیلیون حساب', actionId: 'lock_session' },
  { id: 'sc-ctrl-shift-h', keys: 'Ctrl + Shift + H', category: 'نمایش و سیستم', title: 'مانیتور سلامت سیستم و حافظه', description: 'بازرسی توازن دفاتر و فضای اشغال‌شده مرورگر', actionId: 'open_health' },
  { id: 'sc-slash', keys: '/', category: 'عملیات و اسناد', title: 'فوکوس مستقیم بر فیلد جستجوی جدول', description: 'در تب‌های فاکتور و دفتر روزنامه فوکوس را روی جستجو می‌گذارد', actionId: undefined },
  { id: 'sc-alt-n', keys: 'Alt + N', category: 'عملیات و اسناد', title: 'ایجاد آیتم جدید در بخش فعال', description: 'باز کردن فرم ثبت جدید در فاکتورها یا اسناد حسابداری', actionId: undefined },
  { id: 'sc-alt-s', keys: 'Alt + S / Insert', category: 'عملیات و اسناد', title: 'ذخیره فرم فعال / افزودن سطر', description: 'ثبت نهایی در مودال فاکتور یا سند (Insert برای سطر جدید)', actionId: undefined },
];

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

/**
 * Detects rapid USB/Bluetooth hardware barcode scanner input (< 55ms per character)
 * terminating with Enter. Only fires when enabled and user is not typing normally into an input.
 */
export function useHardwareBarcodeScanner(
  enabled: boolean,
  onBarcodeDetected: (code: string) => void
) {
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);
  const cbRef = useRef(onBarcodeDetected);
  cbRef.current = onBarcodeDetected;

  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (isEditableTarget(e.target)) return;

      const now = Date.now();
      if (e.key === 'Enter') {
        const captured = bufferRef.current.trim();
        bufferRef.current = '';
        if (captured.length >= 4 && now - lastTimeRef.current < 120) {
          e.preventDefault();
          cbRef.current(captured);
        }
        return;
      }

      if (e.key.length === 1) {
        if (now - lastTimeRef.current > 65) {
          bufferRef.current = e.key;
        } else {
          bufferRef.current += e.key;
        }
        lastTimeRef.current = now;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}
