import {
  ChartAccount,
  CheckScheduleItem,
  FifoBatch,
  FiscalSettings,
  FixedAsset,
  InvoiceItem,
  JournalEntry,
  ModuleId,
  NotificationItem,
} from '../types';

export const STITCH_IMAGES = {
  warehouseDay: '/assets/aistudio/1797466795619_6cc6a7fd.jpg',
  warehouseNightDesktop: '/assets/aistudio/1797466797718_e0211563.jpg',
  warehouseNightMobile: '/assets/aistudio/1797466797718_e0211563.jpg',
  accountantAvatar:
    'https://lh3.googleusercontent.com/aida/ALJJyrA_7MErB4MxlON5i2fKia3lBD0XKVa69jlWpveRLdw_00i1eG3wLnHcC9Ck0KVOLSszbph5tsYInDjNoPYLhj2jlrEyJbqScJhy7o7ue9Fbg9gr9T_1yvhUcbRfzk4QKKoOkw4ibL6Z9bXpS8eMEkyeNydn1FO6q31bf9Ab6VSct1La_Wt4DKQnWYmjzKMVa5pxZbO7y2A1rifohsvCW1v0nuDAkJ1wJU_jbPlILNZ4Z-IMOEzmUp_jJ98',
};

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function parseNumericInput(value: string): number {
  const normalized = value
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[,،\s]/g, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatRial(amount: number): string {
  const rounded = Math.round(amount);
  return toPersianDigits(rounded.toLocaleString('en-US'));
}

export function formatMillionsLtr(amount: number): string {
  return `${(amount / 1_000_000).toFixed(1)}M`;
}

export const NAV_ITEMS: { id: ModuleId; label: string }[] = [
  { id: 'overview', label: 'نمای کلی' },
  { id: 'ledger', label: 'اسناد' },
  { id: 'invoices', label: 'فاکتورها' },
  { id: 'inventory', label: 'انبار FIFO' },
  { id: 'assets', label: 'خزانه‌داری' },
  { id: 'reports', label: 'گزارش‌ها' },
];

export const INITIAL_ACCOUNTS: ChartAccount[] = [
  {
    code: 'GL-10100',
    title: 'وجوه نقد و بانک‌ها',
    subCount: 12,
    balanceLabel: '384.2M',
    group: 'asset',
    icon: 'account_balance',
    accentClass: 'text-primary',
  },
  {
    code: 'GL-10400',
    title: 'حساب‌های دریافتنی تجاری',
    subCount: 24,
    balanceLabel: '482.9M',
    group: 'asset',
    icon: 'request_quote',
    accentClass: 'text-tertiary',
  },
  {
    code: 'GL-30100',
    title: 'بستانکاران و اسناد پرداختنی',
    subCount: 18,
    balanceLabel: '315.4M',
    group: 'liability',
    icon: 'payments',
    accentClass: 'text-warning',
  },
  {
    code: 'GL-60100',
    title: 'درآمد فروش و خدمات',
    subCount: 9,
    balanceLabel: '942.0M',
    group: 'pnl',
    icon: 'trending_up',
    accentClass: 'text-positive-text',
  },
  {
    code: 'GL-70100',
    title: 'بهای تمام‌شده و هزینه‌ها',
    subCount: 15,
    balanceLabel: '586.5M',
    group: 'pnl',
    icon: 'menu_book',
    accentClass: 'text-on-surface-variant',
  },
];

export const INITIAL_JOURNALS: JournalEntry[] = [
  {
    id: 'JV-1404-0928',
    date: '۱۴۰۴/۰۹/۲۸',
    description: 'ثبت فروش فاکتور رسمی مودیان #۴۴۱۲',
    debit: 148500000,
    credit: 148500000,
    status: 'posted',
    lines: [
      { accountCode: '۱۰۴۰۱', accountTitle: 'حساب‌های دریافتنی', amount: '+148.5M', side: 'BD' },
      { accountCode: '۶۰۱۰۱', accountTitle: 'فروش محصولات', amount: '-135.0M', side: 'BS' },
      { accountCode: '۳۰۴۰۱', accountTitle: 'مالیات ارزش افزوده', amount: '-13.5M', side: 'BS' },
    ],
  },
  {
    id: 'JV-1404-0927',
    date: '۱۴۰۴/۰۹/۲۷',
    description: 'تطبیق واریز بانکی حساب ملت (۱۰۲۰۱)',
    debit: 62400000,
    credit: 62400000,
    status: 'posted',
    lines: [
      { accountCode: '۱۰۲۰۱', accountTitle: 'بانک ملت جاری مرکزی', amount: '+62.4M', side: 'BD' },
      { accountCode: '۱۰۴۰۱', accountTitle: 'حساب‌های دریافتنی تجاری', amount: '-62.4M', side: 'BS' },
    ],
  },
  {
    id: 'JV-1404-0926',
    date: '۱۴۰۴/۰۹/۲۶',
    description: 'تعدیل ذخیره استهلاک دارایی‌های ثابت',
    debit: 18900000,
    credit: 18900000,
    status: 'draft',
    lines: [
      { accountCode: '۸۰۲۰۱', accountTitle: 'هزینه استهلاک تجهیزات', amount: '+18.9M', side: 'BD' },
      { accountCode: '۱۵۹۰۰', accountTitle: 'استهلاک انباشته', amount: '-18.9M', side: 'BS' },
    ],
  },
  {
    id: 'JV-1404-0925',
    date: '۱۴۰۴/۰۹/۲۵',
    description: 'پرداخت چک تامین‌کننده مواد اولیه #۳۰۲۰۱',
    debit: 85000000,
    credit: 85000000,
    status: 'posted',
    lines: [
      { accountCode: '۳۰۱۰۱', accountTitle: 'بستانکاران تجاری', amount: '+85.0M', side: 'BD' },
      { accountCode: '۳۰۲۰۱', accountTitle: 'اسناد پرداختنی صیادی', amount: '-85.0M', side: 'BS' },
    ],
  },
];

export const INITIAL_INVOICES: InvoiceItem[] = [
  {
    id: 'inv-1',
    counterparty: 'شرکت پخش پارس نوین',
    docNumber: 'INV-4412',
    dueDate: '۱۴۰۴/۱۰/۰۵',
    amount: 148500000,
    type: 'ar',
    status: 'current',
    statusLabel: 'وصول جاری',
  },
  {
    id: 'inv-2',
    counterparty: 'مجتمع صنعتی کاوه',
    docNumber: 'BILL-8821',
    dueDate: '۱۴۰۴/۰۹/۳۰',
    amount: 85000000,
    type: 'ap',
    status: 'due_soon',
    statusLabel: 'سررسید نزدیک',
  },
  {
    id: 'inv-3',
    counterparty: 'گروه بازرگانی سپهر',
    docNumber: 'INV-4409',
    dueDate: '۱۴۰۴/۱۰/۱۲',
    amount: 210000000,
    type: 'ar',
    status: 'pending',
    statusLabel: 'در انتظار تایید',
  },
  {
    id: 'inv-4',
    counterparty: 'حمل‌ونقل بین‌المللی البرز',
    docNumber: 'BILL-8815',
    dueDate: '۱۴۰۴/۱۰/۰۸',
    amount: 42800000,
    type: 'ap',
    status: 'settled',
    statusLabel: 'تسویه شده',
  },
];

export const INITIAL_CHECKS: CheckScheduleItem[] = [
  {
    id: 'chk-1',
    title: 'چک صیادی · مجتمع کاوه',
    ref: 'CHK-30201 · ۱۴۰۴/۰۹/۳۰',
    amountLabel: '85.0M',
    tone: 'primary',
    settled: false,
  },
  {
    id: 'chk-2',
    title: 'چک دریافتنی · پارس نوین',
    ref: 'RCV-10301 · ۱۴۰۴/۱۰/۰۵',
    amountLabel: '+148.5M',
    tone: 'success',
    settled: false,
  },
  {
    id: 'chk-3',
    title: 'اقساط تسهیلات بانکی',
    ref: 'LN-30502 · ۱۴۰۴/۱۰/۱۰',
    amountLabel: '32.0M',
    tone: 'neutral',
    settled: false,
  },
];

export const INITIAL_ASSETS: FixedAsset[] = [
  {
    id: 'fa-1',
    tag: 'FA-1404-0102',
    name: 'لیفتراک برقی ۳ تن انبار مرکزی',
    cost: 680000000,
    nbv: 578000000,
    category: 'machinery',
    statusLabel: 'در حال استهلاک',
    statusTone: 'success',
  },
  {
    id: 'fa-2',
    tag: 'FA-1403-0084',
    name: 'کامیونت یخچال‌دار توزیع',
    cost: 1120000000,
    nbv: 896000000,
    category: 'fleet',
    statusLabel: 'در حال استهلاک',
    statusTone: 'success',
  },
  {
    id: 'fa-3',
    tag: 'FA-1402-0041',
    name: 'سرورهای شبکه و رک مرکز داده',
    cost: 240000000,
    nbv: 120000000,
    category: 'it',
    statusLabel: '۵۰٪ مستهلک',
    statusTone: 'warning',
  },
];

export const INITIAL_FIFO_BATCHES: FifoBatch[] = [
  {
    id: 'fifo-1',
    sku: 'SKU-RM-104',
    name: 'گرانول پلی‌اتیلن گرید صنعتی',
    category: 'raw',
    receivedDate: '۱۴۰۴/۰۸/۱۲',
    qtyRemaining: 420,
    unitCost: 850000,
    zone: 'سالن A · قفسه ۳',
    status: 'available',
  },
  {
    id: 'fifo-2',
    sku: 'SKU-RM-104',
    name: 'گرانول پلی‌اتیلن گرید صنعتی (لایه جدید)',
    category: 'raw',
    receivedDate: '۱۴۰۴/۰۹/۱۰',
    qtyRemaining: 650,
    unitCost: 910000,
    zone: 'سالن A · قفسه ۴',
    status: 'available',
  },
  {
    id: 'fifo-3',
    sku: 'SKU-FG-210',
    name: 'پالت بسته‌بندی صادراتی استاندارد',
    category: 'finished',
    receivedDate: '۱۴۰۴/۰۸/۲۵',
    qtyRemaining: 85,
    unitCost: 1450000,
    zone: 'سالن B · خروجی',
    status: 'reorder',
  },
  {
    id: 'fifo-4',
    sku: 'SKU-CS-309',
    name: 'قطعات هیدرولیک خطوط توزیع (گمرکی)',
    category: 'customs',
    receivedDate: '۱۴۰۴/۰۹/۱۸',
    qtyRemaining: 140,
    unitCost: 2300000,
    zone: 'بخش گمرک · بندر',
    status: 'in_customs',
  },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n1',
    title: 'چک سررسید نزدیک · ۸۵,۰۰۰,۰۰۰ ریال',
    subtitle: 'مجتمع صنعتی کاوه · سررسید ۱۴۰۴/۰۹/۳۰',
    tone: 'primary',
    targetModule: 'invoices',
  },
  {
    id: 'n2',
    title: '۱۲ سند پیش‌نویس منتظر تایید',
    subtitle: 'دفتر روزنامه · بازنگری و قطعی‌سازی',
    tone: 'neutral',
    targetModule: 'ledger',
  },
  {
    id: 'n3',
    title: 'همگام‌سازی مودیان تایید شد',
    subtitle: 'شناسه یکتا 14040928-TX · بدون خطا',
    tone: 'success',
    targetModule: 'reports',
  },
];

export const INITIAL_SETTINGS: FiscalSettings = {
  fiscalYear: '۱۴۰۴',
  moadianAutoSync: true,
  vatRate: 10,
  costingMethod: 'FIFO',
  currencyUnit: 'IRR',
};

export const CASHFLOW_SPARKLINES = [
  {
    id: 'inflow',
    label: 'ورودی نقدی',
    displayValue: '42.8M',
    readoutValue: '+۴۲.۸M ریال',
    deltaDesktop: 'رشد +۱۴٪ نسبت به هفته قبل',
    deltaMobile: 'رشد +۱۴٪',
    toneClass: 'text-positive-text',
    textToneClass: 'text-positive-text',
    svgPath: 'M2 20L11 15L20 17L30 8L41 5',
    svgArea: 'M2 20L11 15L20 17L30 8L41 5V22H2V20Z',
    cx: 41,
    cy: 5,
  },
  {
    id: 'outflow',
    label: 'خروجی نقدی',
    displayValue: '18.4M',
    readoutValue: '-۱۸.۴M ریال',
    deltaDesktop: 'کاهش -۶٪ پرداخت‌های جاری',
    deltaMobile: 'کاهش -۶٪',
    toneClass: 'text-primary',
    textToneClass: 'text-primary',
    svgPath: 'M2 8L12 12L21 10L31 16L41 18',
    svgArea: 'M2 8L12 12L21 10L31 16L41 18V22H2V8Z',
    cx: 41,
    cy: 18,
  },
  {
    id: 'net',
    label: 'خالص نقدینگی',
    displayValue: '+24.4M',
    readoutValue: '+۲۴.۴M ریال',
    deltaDesktop: 'تراز نقدی مثبت و پایدار',
    deltaMobile: 'پایدار',
    toneClass: 'text-tertiary',
    textToneClass: 'text-on-surface',
    svgPath: 'M2 18L12 13L22 15L32 7L41 6',
    svgArea: 'M2 18L12 13L22 15L32 7L41 6V22H2V18Z',
    cx: 41,
    cy: 6,
  },
];

export const LIQUIDITY_7_DAYS = [
  { short: 'ش', readout: 'شنبه: +۹.۲M', heightClass: 'h-4', warning: false },
  { short: 'ی', readout: 'یکشنبه: +۱۲.۴M', heightClass: 'h-5', warning: false },
  { short: 'د', readout: 'دوشنبه: +۷.۸M', heightClass: 'h-3', warning: true },
  { short: 'س', readout: 'سه‌شنبه: +۱۵.۱M', heightClass: 'h-6', warning: false },
  { short: 'چ', readout: 'چهارشنبه: +۱۸.۵M', heightClass: 'h-7', warning: false },
  { short: 'پ', readout: 'پنج‌شنبه: +۱۴.۰M', heightClass: 'h-5', warning: false },
  { short: 'ج', readout: 'جمعه: +۱۱.۲M', heightClass: 'h-4', warning: false },
];

export const ACCOUNT_MATRIX_COLUMNS = [
  {
    code: '10100',
    cells: [
      { val: 1, tone: 'closed' as const, info: 'کد ۱۰۱۰۰ · معین ۱: ۱ سند (بسته)' },
      { val: 9, tone: 'low' as const, info: 'کد ۱۰۱۰۰ · معین ۲: ۹ سند (فعال)' },
      { val: 21, tone: 'active' as const, info: 'کد ۱۰۱۰۰ · معین ۳: ۲۱ سند (فعال)' },
      { val: 14, tone: 'active' as const, info: 'کد ۱۰۱۰۰ · معین ۴: ۱۴ سند (فعال)' },
      { val: 19, tone: 'active' as const, info: 'کد ۱۰۱۰۰ · معین ۵: ۱۹ سند (فعال)' },
      { val: 6, tone: 'closed' as const, info: 'کد ۱۰۱۰۰ · معین ۶: ۶ سند (بسته)' },
      { val: 11, tone: 'low' as const, info: 'کد ۱۰۱۰۰ · معین ۷: ۱۱ سند (فعال)' },
      { val: 28, tone: 'active' as const, info: 'کد ۱۰۱۰۰ · معین ۸: ۲۸ سند (فعال)' },
      { val: 34, tone: 'active' as const, info: 'کد ۱۰۱۰۰ · معین ۹: ۳۴ سند (فعال)' },
    ],
  },
  {
    code: '10200',
    cells: [
      { val: 8, tone: 'low' as const, info: 'کد ۱۰۲۰۰ · معین ۱: ۸ سند (فعال)' },
      { val: 16, tone: 'active' as const, info: 'کد ۱۰۲۰۰ · معین ۲: ۱۶ سند (فعال)' },
      { val: 24, tone: 'active' as const, info: 'کد ۱۰۲۰۰ · معین ۳: ۲۴ سند (فعال)' },
      { val: 20, tone: 'active' as const, info: 'کد ۱۰۲۰۰ · معین ۴: ۲۰ سند (فعال)' },
      { val: 3, tone: 'closed' as const, info: 'کد ۱۰۲۰۰ · معین ۵: ۳ سند (بسته)' },
      { val: 12, tone: 'low' as const, info: 'کد ۱۰۲۰۰ · معین ۶: ۱۲ سند (فعال)' },
      { val: 30, tone: 'active' as const, info: 'کد ۱۰۲۰۰ · معین ۷: ۳۰ سند (فعال)' },
      { val: 22, tone: 'active' as const, info: 'کد ۱۰۲۰۰ · معین ۸: ۲۲ سند (فعال)' },
      { val: 35, tone: 'active' as const, info: 'کد ۱۰۲۰۰ · معین ۹: ۳۵ سند (فعال)' },
    ],
  },
  {
    code: '30100',
    cells: [
      { val: 2, tone: 'closed' as const, info: 'کد ۳۰۱۰۰ · معین ۱: ۲ سند (بسته)' },
      { val: 15, tone: 'low' as const, info: 'کد ۳۰۱۰۰ · معین ۲: ۱۵ سند (فعال)' },
      { val: 27, tone: 'active' as const, info: 'کد ۳۰۱۰۰ · معین ۳: ۲۷ سند (فعال)' },
      { val: 24, tone: 'active' as const, info: 'کد ۳۰۱۰۰ · معین ۴: ۲۴ سند (فعال)' },
      { val: 32, tone: 'active' as const, info: 'کد ۳۰۱۰۰ · معین ۵: ۳۲ سند (فعال)' },
      { val: 18, tone: 'active' as const, info: 'کد ۳۰۱۰۰ · معین ۶: ۱۸ سند (فعال)' },
      { val: 37, tone: 'active' as const, info: 'کد ۳۰۱۰۰ · معین ۷: ۳۷ سند (فعال)' },
      { val: 14, tone: 'low' as const, info: 'کد ۳۰۱۰۰ · معین ۸: ۱۴ سند (فعال)' },
      { val: 33, tone: 'active' as const, info: 'کد ۳۰۱۰۰ · معین ۹: ۳۳ سند (فعال)' },
    ],
  },
  {
    code: '60100',
    cells: [
      { val: 21, tone: 'active' as const, info: 'کد ۶۰۱۰۰ · معین ۱: ۲۱ سند (فعال)' },
      { val: 34, tone: 'active' as const, info: 'کد ۶۰۱۰۰ · معین ۲: ۳۴ سند (فعال)' },
      { val: 11, tone: 'low' as const, info: 'کد ۶۰۱۰۰ · معین ۳: ۱۱ سند (فعال)' },
      { val: 29, tone: 'active' as const, info: 'کد ۶۰۱۰۰ · معین ۴: ۲۹ سند (فعال)' },
      { val: 38, tone: 'active' as const, info: 'کد ۶۰۱۰۰ · معین ۵: ۳۸ سند (فعال)' },
      { val: 4, tone: 'closed' as const, info: 'کد ۶۰۱۰۰ · معین ۶: ۴ سند (بسته)' },
      { val: 30, tone: 'active' as const, info: 'کد ۶۰۱۰۰ · معین ۷: ۳۰ سند (فعال)' },
      { val: 26, tone: 'active' as const, info: 'کد ۶۰۱۰۰ · معین ۸: ۲۶ سند (فعال)' },
      { val: 34, tone: 'active' as const, info: 'کد ۶۰۱۰۰ · معین ۹: ۳۴ سند (فعال)' },
    ],
  },
];

export const OVERVIEW_6MONTH_LEDGER = [
  { label: 'فروردین', short: 'فرو', debitCls: 'h-12 lg:h-14', creditCls: 'h-16 lg:h-20', readout: 'فروردین: بدهکار ۱۲M · بستانکار ۱۶M' },
  { label: 'اردیبهشت', short: 'ارد', debitCls: 'h-14 lg:h-16', creditCls: 'h-10 lg:h-12', readout: 'اردیبهشت: بدهکار ۱۴M · بستانکار ۱۰M' },
  { label: 'خرداد', short: 'خرد', debitCls: 'h-10 lg:h-12', creditCls: 'h-14 lg:h-16', readout: 'خرداد: بدهکار ۱۰M · بستانکار ۱۴M' },
  { label: 'تیر', short: 'تیر', debitCls: 'h-16 lg:h-20', creditCls: 'h-12 lg:h-14', readout: 'تیر: بدهکار ۱۶M · بستانکار ۱۲M' },
  { label: 'مرداد', short: 'مرد', debitCls: 'h-12 lg:h-14', creditCls: 'h-16 lg:h-18', readout: 'مرداد: بدهکار ۱۲M · بستانکار ۱۶M' },
  { label: 'شهریور', short: 'شهر', debitCls: 'h-20 lg:h-24', creditCls: 'h-14 lg:h-16', readout: 'شهریور: بدهکار ۲۰M · بستانکار ۱۴M' },
];

export const REPORT_DATASETS: Record<
  'trial' | 'pnl' | 'bs',
  {
    rows: [string, string, string, string, string, 'positive' | 'neutral' | 'primary'][];
    totalLabel: string;
    totalDr: string;
    totalCr: string;
    badge: string;
  }
> = {
  trial: {
    rows: [
      ['10100', 'وجوه نقد و بانک‌ها', '۶۲۰,۴۰۰,۰۰۰', '۲۳۶,۲۰۰,۰۰۰', '۳۸۴,۲۰۰,۰۰۰ بد', 'positive'],
      ['10400', 'حساب‌های دریافتنی تجاری', '۵۱۰,۰۰۰,۰۰۰', '۲۷,۱۰۰,۰۰۰', '۴۸۲,۹۰۰,۰۰۰ بد', 'neutral'],
      ['30100', 'حساب‌های پرداختنی', '۹۴,۰۰۰,۰۰۰', '۴۰۹,۴۰۰,۰۰۰', '۳۱۵,۴۰۰,۰۰۰ بس', 'primary'],
      ['60100', 'درآمد فروش و خدمات', '۱۴,۲۱۰,۲۰۲', '۹۵۶,۲۱۰,۲۰۲', '۹۴۲,۰۰۰,۰۰۰ بس', 'positive'],
    ],
    totalLabel: 'جمع کل تراز آزمایشی',
    totalDr: '۱,۲۳۸,۶۱۰,۲۰۲',
    totalCr: '۱,۲۳۸,۶۱۰,۲۰۲',
    badge: 'متوازن',
  },
  pnl: {
    rows: [
      ['60100', 'درآمد فروش و خدمات', '۱۴,۲۱۰,۲۰۲', '۹۵۶,۲۱۰,۲۰۲', '۹۴۲,۰۰۰,۰۰۰ بس', 'positive'],
      ['70100', 'بهای تمام‌شده کالای فروش‌رفته', '۴۳۲,۱۰۰,۰۰۰', '۱۲,۰۰۰,۰۰۰', '۴۲۰,۱۰۰,۰۰۰ بد', 'primary'],
      ['80100', 'هزینه‌های عمومی، اداری و استهلاک', '۱۶۶,۴۰۰,۰۰۰', '۰', '۱۶۶,۴۰۰,۰۰۰ بد', 'primary'],
      ['90100', 'سود خالص عملیاتی دوره', '۰', '۳۵۵,۵۰۰,۰۰۰', '۳۵۵,۵۰۰,۰۰۰ بس', 'positive'],
    ],
    totalLabel: 'خلاصه سود و زیان دوره',
    totalDr: '۵۸۶,۵۰۰,۰۰۰',
    totalCr: '۹۴۲,۰۰۰,۰۰۰',
    badge: 'حاشیه ۳۷.۷٪',
  },
  bs: {
    rows: [
      ['10000', 'جمع دارایی‌های جاری (نقد و مطالبات)', '۱,۲۷۹,۷۰۰,۰۰۰', '۰', '۱,۲۷۹,۷۰۰,۰۰۰ بد', 'positive'],
      ['15000', 'دارایی‌های ثابت مشهود (خالص)', '۲,۴۲۷,۴۰۰,۰۰۰', '۰', '۲,۴۲۷,۴۰۰,۰۰۰ بد', 'neutral'],
      ['30000', 'بدهی‌های جاری و اسناد پرداختنی', '۰', '۹۸۵,۲۰۰,۰۰۰', '۹۸۵,۲۰۰,۰۰۰ بس', 'primary'],
      ['50000', 'سرمایه و سود انباشته', '۰', '۲,۷۲۱,۹۰۰,۰۰۰', '۲,۷۲۱,۹۰۰,۰۰۰ بس', 'positive'],
    ],
    totalLabel: 'توازن ترازنامه (دارایی = بدهی + سرمایه)',
    totalDr: '۳,۷۰۷,۱۰۰,۰۰۰',
    totalCr: '۳,۷۰۷,۱۰۰,۰۰۰',
    badge: 'متوازن',
  },
};

export const REPORTS_6MONTH_ANALYTICS = [
  { month: 'تیر', revH: 'h-16', expH: 'h-10', info: 'تیر: درآمد ۱۲۴M · هزینه ۷۸M · سود +۴۶M' },
  { month: 'مرداد', revH: 'h-20', expH: 'h-12', info: 'مرداد: درآمد ۱۴۸M · هزینه ۹۰M · سود +۵۸M' },
  { month: 'شهریور', revH: 'h-24', expH: 'h-14', info: 'شهریور: درآمد ۱۷۲M · هزینه ۱۰۴M · سود +۶۸M' },
  { month: 'مهر', revH: 'h-20', expH: 'h-14', info: 'مهر: درآمد ۱۵۲M · هزینه ۱۰۲M · سود +۵۰M' },
  { month: 'آبان', revH: 'h-24', expH: 'h-16', info: 'آبان: درآمد ۱۶۸M · هزینه ۱۱۱M · سود +۵۷M' },
  { month: 'آذر', revH: 'h-28', expH: 'h-16', info: 'آذر: درآمد ۱۷۸M · هزینه ۱۰۱.۵M · سود +۷۶.۵M' },
];
