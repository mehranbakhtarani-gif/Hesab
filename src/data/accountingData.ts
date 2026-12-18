import {
  AgingBucketKey,
  CostCenterRecord,
  AgingBucketSummary,
  AuditLogEntry,
  BankTransaction,
  ChequeItem,
  CompanySettings,
  CurrencyRate,
  CurrencyUnit,
  FixedAsset,
  ForeignCurrencyCode,
  InventoryItem,
  InvoiceColumnConfig,
  InvoiceItem,
  InvoicePrintSettings,
  InvoiceRecord,
  InvoiceSortField,
  InvoiceType,
  JournalEntry,
  LedgerStatus,
  MonthlyAnalyticsPoint,
  NavTab,
  NotificationItem,
  RbacPermissions,
  SavedInvoiceFilterPreset,
  TrialBalanceRow,
  AccountNode,
  UserPreferences,
  UserRole,
  WarehouseMovement,
} from '../types';

export const INITIAL_COST_CENTERS: CostCenterRecord[] = [];

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  chief_accountant: 'حسابدار ارشد',
  cfo: 'مدیر',
  warehouse: 'انباردار مرکزی',
  auditor: 'حسابرس قانونی',
};

export const RBAC_ROLE_PRESETS: Record<UserRole, RbacPermissions> = {
  chief_accountant: {
    canCreateVoucher: true,
    canFinalizeVoucher: true,
    canIssueInvoice: true,
    canEditInventory: true,
    canManageTreasury: true,
    canManageCurrencies: true,
    canManageSettings: true,
    canDeleteRecords: false,
  },
  cfo: {
    canCreateVoucher: true,
    canFinalizeVoucher: true,
    canIssueInvoice: true,
    canEditInventory: true,
    canManageTreasury: true,
    canManageCurrencies: true,
    canManageSettings: true,
    canDeleteRecords: true,
  },
  warehouse: {
    canCreateVoucher: false,
    canFinalizeVoucher: false,
    canIssueInvoice: true,
    canEditInventory: true,
    canManageTreasury: false,
    canManageCurrencies: false,
    canManageSettings: false,
    canDeleteRecords: false,
  },
  auditor: {
    canCreateVoucher: false,
    canFinalizeVoucher: false,
    canIssueInvoice: false,
    canEditInventory: false,
    canManageTreasury: false,
    canManageCurrencies: false,
    canManageSettings: false,
    canDeleteRecords: false,
  },
};

export const RBAC_PERMISSION_LABELS: Record<keyof RbacPermissions, string> = {
  canCreateVoucher: 'ثبت سند روزنامه جدید',
  canFinalizeVoucher: 'قطعی‌سازی و تایید نهایی اسناد',
  canIssueInvoice: 'صدور و ویرایش فاکتور و پیش‌فاکتور',
  canEditInventory: 'ثبت حواله و رسید انبار FIFO',
  canManageTreasury: 'مدیریت چک‌ها و تطبیق بانکی',
  canManageCurrencies: 'به‌روزرسانی نرخ ارز و تسعیر',
  canManageSettings: 'تغییر تنظیمات شرکت و قالب فاکتور',
  canDeleteRecords: 'حذف و ابطال اسناد حساس',
};


/** Return every permission required for a journal collection mutation. */
export function getJournalMutationPermissions(
  before: JournalEntry[],
  after: JournalEntry[],
): (keyof RbacPermissions)[] {
  const required = new Set<keyof RbacPermissions>();
  const beforeById = new Map(before.map((row) => [row.id, row]));
  const afterById = new Map(after.map((row) => [row.id, row]));
  if (before.some((row) => !afterById.has(row.id))) required.add('canDeleteRecords');
  for (const row of after) {
    const previous = beforeById.get(row.id);
    if (!previous) required.add('canCreateVoucher');
    else if (JSON.stringify(previous) !== JSON.stringify(row)) {
      if (previous.status !== 'قطعی' && row.status === 'قطعی') required.add('canFinalizeVoucher');
      else required.add(previous.status === 'قطعی' ? 'canFinalizeVoucher' : 'canCreateVoucher');
    }
  }
  return [...required];
}

/** Invoice creation/editing and deletion have separate authorization requirements. */
export function getInvoiceMutationPermissions(
  before: InvoiceRecord[],
  after: InvoiceRecord[],
): (keyof RbacPermissions)[] {
  const required = new Set<keyof RbacPermissions>();
  const beforeById = new Map(before.map((row) => [row.id, row]));
  const afterIds = new Set(after.map((row) => row.id));
  if (before.some((row) => !afterIds.has(row.id))) required.add('canDeleteRecords');
  for (const row of after) {
    const previous = beforeById.get(row.id);
    if (!previous || JSON.stringify(previous) !== JSON.stringify(row)) required.add('canIssueInvoice');
  }
  return [...required];
}

export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  sale: 'فاکتور فروش رسمی',
  purchase: 'فاکتور خرید / واردات',
  proforma: 'پیش‌فاکتور فروش',
  sale_return: 'برگشت از فروش',
  purchase_return: 'برگشت از خرید',
  waste: 'فاکتور ضایعات انبار',
};

export const CURRENCY_META: Record<ForeignCurrencyCode, { label: string; symbol: string }> = {
  IRR: { label: 'ریال ایران', symbol: 'ریال' },
  USD: { label: 'دلار آمریکا', symbol: '$' },
  EUR: { label: 'یورو اروپا', symbol: '€' },
  AED: { label: 'درهم امارات', symbol: 'AED' },
  CNY: { label: 'یوان چین', symbol: '¥' },
  TRY: { label: 'لیر ترکیه', symbol: '₺' },
  USDT: { label: 'تتر (USDT)', symbol: 'USDT' },
};

export const DEFAULT_CURRENCY_RATES: CurrencyRate[] = [
  { code: 'USD', title: 'دلار آمریکا (حواله)', rateToIrr: 685_000, changePct: 0.4, updatedAt: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۰' },
  { code: 'EUR', title: 'یورو اروپا', rateToIrr: 724_500, changePct: -0.2, updatedAt: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۰' },
  { code: 'AED', title: 'درهم امارات', rateToIrr: 186_500, changePct: 0.3, updatedAt: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۰' },
  { code: 'CNY', title: 'یوان چین', rateToIrr: 94_800, changePct: 0.1, updatedAt: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۰' },
  { code: 'TRY', title: 'لیر ترکیه', rateToIrr: 19_600, changePct: -0.5, updatedAt: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۰' },
  { code: 'USDT', title: 'تتر (USDT)', rateToIrr: 689_000, changePct: 0.6, updatedAt: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۰' },
];

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: 'گروه بازرگانی و لجستیک اطلس‌ریس (بیلیون حساب)',
  nationalId: '۱۰۱۰۲۹۴۸۵۷۱',
  economicCode: '۴۱۱۱-۲۸۴۹-۳۷۲۱',
  registrationNumber: '۴۸۲۹۱۰',
  fiscalYear: '۱۴۰۴',
  taxRate: 10,
  invoicePrefix: 'INV-1404-',
  moadianMemoryId: 'A1404928TX',
  address: 'تهران، بازار بزرگ، سرای امید و انبار مرکزی شادآباد، بلوک ۳، پلاک ۱۴',
  phone: '۰۲۱-۶۶۸۴۲۹۱۰ · ۰۹۱۲۳۸۴۷۲۱۰',
  bankInfo: 'بانک ملت (جاری شرکتی) — شبا: IR420120000000001849203112',
};

export const DEFAULT_INVOICE_COLUMNS: InvoiceColumnConfig[] = [
  { key: 'rowNum', label: 'ردیف', visible: true },
  { key: 'sku', label: 'کد کالا', visible: true },
  { key: 'productName', label: 'شرح کالا / خدمات', visible: true },
  { key: 'lot', label: 'شماره لات', visible: true },
  { key: 'carton', label: 'کارتن / عدل', visible: true },
  { key: 'bobbin', label: 'بوبین / بسته', visible: false },
  { key: 'quantity', label: 'وزن / مقدار', visible: true },
  { key: 'unitPrice', label: 'فی واحد', visible: true },
  { key: 'discount', label: 'تخفیف', visible: true },
  { key: 'vat', label: 'مالیات ۱۰٪', visible: true },
  { key: 'lineTotal', label: 'جمع کل', visible: true },
];

export const DEFAULT_INVOICE_SETTINGS: InvoicePrintSettings = {
  template: 'modern_textile',
  paperSize: 'A4',
  unitDisplayMode: '2_units',
  accentColor: 'rose',
  fontFamily: 'vazirmatn',
  fontSizeScale: 'md',
  sectionOrder: ['header', 'parties', 'items', 'totals', 'footer'],
  logoDataUrl: '',
  logoPosition: 'right',
  logoSizePx: 56,
  columnOrder: DEFAULT_INVOICE_COLUMNS.map((c) => ({ ...c })),
  customTitle: 'صورتحساب رسمی فروش کالا و خدمات',
  sellerAddress: DEFAULT_COMPANY_SETTINGS.address,
  sellerPhone: DEFAULT_COMPANY_SETTINGS.phone,
  bankInfo: DEFAULT_COMPANY_SETTINGS.bankInfo,
  footerTerms:
    'تحویل کالا از انبار مرکزی با قبض باسکول و بارنامه معتبر انجام می‌شود. مسئولیت تطبیق مشخصات فنی و کد لات بر عهده تحویل‌گیرنده است.',
  defaultPaymentTerms: '۴۰٪ نقدی · ۶۰٪ چک صیادی ۳۰ روزه',
  defaultVatRate: 10,
  defaultDiscountPct: 0,
  defaultCurrency: 'IRR',
  invoicePrefix: 'INV-1404-',
  nextInvoiceSeq: 418,
  showSku: true,
  showLotAndOrigin: true,
  showDiscountColumn: true,
  showVatColumn: true,
  showPartyBalance: true,
  showAmountInWords: true,
  showSignatures: true,
  showTaxQrBox: true,
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  displayName: 'مهران بختارانی',
  email: 'm.bakhtarani@billionhesab.ir',
  phone: '۰۹۱۲۳۸۴۷۲۱۰',
  profilePhotoDataUrl: '',
  language: 'fa-IR',
  calendar: 'jalali',
  currencyUnit: 'IRR',
  tableDensity: 'comfortable',
  privacyBlur: false,
  idleLockMinutes: 0,
  sessionPin: '',
  themeMode: 'light',
  uiAccentPreset: 'billion-crimson',
  customThemeColors: {
    primaryHex: '#B50C08',
    accentHex: '#0369A1',
    warningHex: '#EA580C',
    dangerHex: '#BA1A1A',
  },
  topBarPrefs: {
    showClock: true,
    showAudioToggle: true,
    showCurrencyToggle: true,
    showQuickSearch: true,
  },
  audioFeedbackEnabled: true,
  renderQuality: 'max_quality',
  renderRate: 'auto',
  virtualScrollEnabled: false,
  nativeNotificationsEnabled: false,
  autoBackupOnClose: false,
  offlineVaultProtected: false,
  offlineVaultPasswordHint: '',
  permissions: { ...RBAC_ROLE_PRESETS.chief_accountant },
};

export const DEFAULT_INVOICE_FILTER_PRESETS: SavedInvoiceFilterPreset[] = [
  {
    id: 'preset-needs-action',
    label: 'نیازمند اقدام / معوق',
    filterType: 'all',
    quickFilter: '',
    onlyNeedsAction: true,
    onlyCreditOpen: false,
    onlyFx: false,
    agingBucket: 'all',
  },
  {
    id: 'preset-credit-open',
    label: 'بدهکاران اعتباری باز',
    filterType: 'sale',
    quickFilter: '',
    onlyNeedsAction: false,
    onlyCreditOpen: true,
    onlyFx: false,
    agingBucket: 'all',
  },
  {
    id: 'preset-fx',
    label: 'فاکتورهای ارزی (FX)',
    filterType: 'all',
    quickFilter: '',
    onlyNeedsAction: false,
    onlyCreditOpen: false,
    onlyFx: true,
    agingBucket: 'all',
  },
];

export const ROLE_OVERVIEW_FOCUS: Record<
  UserRole,
  {
    badge: string;
    title: string;
    summary: string;
    ctaLabel: string;
    targetTab: NavTab;
    metricLabel: string;
    metricValue: string;
  }
> = {
  chief_accountant: {
    badge: 'اولویت حسابدار ارشد',
    title: '۱۲ سند پیش‌نویس آماده کنترل و قطعی‌سازی',
    summary: 'بستن حساب‌های روزانه، تطبیق مودیان و کنترل توازن دفاتر پیش از پایان ماه.',
    ctaLabel: 'بررسی اسناد پیش‌نویس',
    targetTab: 'ledger',
    metricLabel: 'تراز آزمایشی کل',
    metricValue: '۱۰۰٪ متوازن',
  },
  cfo: {
    badge: 'اولویت مدیر مالی (CFO)',
    title: 'شاخص نقدینگی آزاد و مطالبات سررسید نزدیک',
    summary: 'مانده خالص نقدینگی +۲۴.۴M و ۱ فاکتور سررسید گذشته نیازمند پیگیری فوری.',
    ctaLabel: 'مشاهده گزارش‌ها و بودجه',
    targetTab: 'reports',
    metricLabel: 'حاشیه سود عملیاتی',
    metricValue: '۲۷.۲٪',
  },
  warehouse: {
    badge: 'اولویت انباردار مرکزی',
    title: '۲ قلم کالا زیر نقطه سفارش (Reorder Point)',
    summary: 'نخ پلی‌استر POY و رول کارتن صادراتی نیازمند صدور درخواست خرید و شارژ FIFO است.',
    ctaLabel: 'مدیریت لایه‌های انبار FIFO',
    targetTab: 'inventory',
    metricLabel: 'ارزش کل موجودی انبار',
    metricValue: '۳۸۵.۶M ریال',
  },
  auditor: {
    badge: 'اولویت حسابرس قانونی',
    title: 'گزارش لاگ تغییرات و کدینگ سامانه مودیان',
    summary: 'تمامی اسناد قطعی با کد پیگیری مالیاتی 14040928-TX همگام و بدون مغایرت ثبت شده‌اند.',
    ctaLabel: 'بررسی دفاتر و ممیزی',
    targetTab: 'reports',
    metricLabel: 'اسناد حسابرسی‌شده',
    metricValue: '۵۲۸ سند',
  },
};

export const LEDGER_STATUS_CARDS: LedgerStatus[] = [
  {
    id: 'l-treasury',
    title: 'خزانه مرکزی و بانک‌ها',
    codeRange: 'GL-10101–10201',
    percent: 72,
    status: 'active',
    icon: 'account_balance',
  },
  {
    id: 'l-payables',
    title: 'بستانکاران و اسناد پرداختنی',
    codeRange: 'GL-30101–30201',
    percent: 64,
    status: 'active',
    icon: 'payments',
  },
  {
    id: 'l-general',
    title: 'دفتر کل و حساب‌های معین',
    codeRange: 'GL-10401–70101',
    percent: 78,
    status: 'full',
    icon: 'menu_book',
    subRows: [
      { title: 'صندوق مرکزی', code: '10101', balance: '12.4M', status: 'متوازن', statusTone: 'success' },
      { title: 'چک‌های پرداختنی', code: '30201', balance: '8.5M', status: 'سررسید', statusTone: 'error' },
    ],
  },
  {
    id: 'l-moadian',
    title: 'اسناد مالیاتی و مودیان',
    codeRange: 'No-4378770221',
    percent: 96,
    status: 'active',
    icon: 'description',
  },
];

export const INITIAL_JOURNAL_ENTRIES: JournalEntry[] = [
  {
    id: 'j-1',
    docNumber: 'DOC-1404-0528',
    date: '۱۴۰۴/۰۹/۲۸',
    description: 'ثبت فاکتور فروش رسمی شماره INV-1404-0412 — مجتمع صنعتی کاوه',
    accountCode: '10401',
    accountName: 'حساب‌های دریافتنی تجاری',
    costCenter: 'فروش تهران',
    voucherType: 'فروش',
    debit: 85_000_000,
    credit: 0,
    status: 'قطعی',
    reference: '14040928-TX',
    lineItems: [
      { accountCode: '10401', accountName: 'حساب‌های دریافتنی تجاری — مجتمع صنعتی کاوه', description: 'مطالبات فاکتور فروش رسمی', debit: 85_000_000, credit: 0 },
      { accountCode: '60101', accountName: 'فروش کالا و خدمات صادراتی', description: 'درآمد فروش تجهیزات صنعتی', debit: 0, credit: 77_272_727 },
      { accountCode: '30401', accountName: 'مالیات بر ارزش افزوده فروش (۱۰٪)', description: 'عوارض و مالیات سامانه مودیان', debit: 0, credit: 7_727_273 },
    ],
  },
  {
    id: 'j-2',
    docNumber: 'DOC-1404-0527',
    date: '۱۴۰۴/۰۹/۲۷',
    description: 'تعدیل بهای تمام‌شده کالای فروش‌رفته (روش FIFO)',
    accountCode: '70101',
    accountName: 'بهای تمام‌شده کالای فروش‌رفته',
    costCenter: 'انبار مرکزی FIFO',
    voucherType: 'خرید',
    debit: 52_400_000,
    credit: 0,
    status: 'قطعی',
    reference: 'FIFO-902',
    lineItems: [
      { accountCode: '70101', accountName: 'بهای تمام‌شده کالای فروش‌رفته', description: 'مصرف لایه اول انبار', debit: 52_400_000, credit: 0 },
      { accountCode: '10501', accountName: 'موجودی کالا — انبار مرکزی FIFO', description: 'خروج قطعی کالا از انبار', debit: 0, credit: 52_400_000 },
    ],
  },
  {
    id: 'j-3',
    docNumber: 'DOC-1404-0526',
    date: '۱۴۰۴/۰۹/۲۷',
    description: 'واریز وجه از بابت تسویه فاکتور شماره ۳۹۸ — بانک ملت',
    accountCode: '10201',
    accountName: 'بانک ملت — جاری ۲۴۸۹',
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: 42_800_000,
    credit: 0,
    status: 'قطعی',
    reference: 'SH-88412',
    lineItems: [
      { accountCode: '10201', accountName: 'بانک ملت — جاری ۲۴۸۹', description: 'واریز پایا', debit: 42_800_000, credit: 0 },
      { accountCode: '10401', accountName: 'حساب‌های دریافتنی تجاری', description: 'تسویه بدهی مشتری', debit: 0, credit: 42_800_000 },
    ],
  },
  {
    id: 'j-4',
    docNumber: 'DOC-1404-0525',
    date: '۱۴۰۴/۰۹/۲۶',
    description: 'پیش‌نویس هزینه ترخیص کانتینر اسکله شهید رجایی',
    accountCode: '70204',
    accountName: 'هزینه‌های گمرکی و حمل',
    costCenter: 'اسکله و گمرک',
    voucherType: 'خرید',
    debit: 18_400_000,
    credit: 0,
    status: 'پیش‌نویس',
    reference: 'CUST-719',
    lineItems: [
      { accountCode: '70204', accountName: 'هزینه‌های گمرکی و حمل', description: 'هزینه ترخیص و انبارداری بندر', debit: 18_400_000, credit: 0 },
      { accountCode: '30101', accountName: 'حساب‌های پرداختنی تجاری', description: 'بدهی شرکت ترخیص‌کار', debit: 0, credit: 18_400_000 },
    ],
  },
  {
    id: 'j-5',
    docNumber: 'DOC-1404-0524',
    date: '۱۴۰۴/۰۹/۲۵',
    description: 'صدور چک صیادی بابت خرید مواد اولیه — شرکت پتروپارس',
    accountCode: '30201',
    accountName: 'اسناد پرداختنی (چک‌های صادره)',
    costCenter: 'تامین و خرید',
    voucherType: 'خزانه‌داری',
    debit: 0,
    credit: 64_000_000,
    status: 'قطعی',
    reference: 'SYD-112904',
    lineItems: [
      { accountCode: '10501', accountName: 'موجودی کالا — انبار مرکزی FIFO', description: 'خرید مواد اولیه پتروشیمی', debit: 64_000_000, credit: 0 },
      { accountCode: '30201', accountName: 'اسناد پرداختنی (چک‌های صادره)', description: 'صدور چک صیادی ۳۰ روزه', debit: 0, credit: 64_000_000 },
    ],
  },
  {
    id: 'j-6',
    docNumber: 'DOC-1404-0523',
    date: '۱۴۰۴/۰۹/۲۴',
    description: 'استهلاک ماهانه ناوگان لیفتراک و کشنده‌های لجستیک',
    accountCode: '70402',
    accountName: 'هزینه استهلاک دارایی‌ها',
    costCenter: 'لجستیک و ناوگان',
    voucherType: 'استهلاک',
    debit: 14_250_000,
    credit: 0,
    status: 'پیش‌نویس',
    reference: 'DEP-140409',
    lineItems: [
      { accountCode: '70402', accountName: 'هزینه استهلاک دارایی‌ها', description: 'استهلاک ماهانه خط مستقیم', debit: 14_250_000, credit: 0 },
      { accountCode: '20199', accountName: 'استهلاک انباشته ماشین‌آلات', description: 'ثبت استهلاک انباشته آذرماه', debit: 0, credit: 14_250_000 },
    ],
  },
];

export const INITIAL_INVOICES: InvoiceRecord[] = [
  {
    id: 'inv-1',
    invoiceNumber: 'INV-1404-0412',
    moadianTaxId: 'A140409280412',
    invoiceType: 'sale',
    partyName: 'مجتمع صنعتی کاوه',
    partyCode: 'C-1042',
    partyPhone: '۰۹۱۲۳۱۸۴۵۹۰',
    partyEmail: 'finance@kaveh-ind.ir',
    partyNationalId: '۱۰۱۰۳۸۴۷۱۹۲',
    warehouse: 'انبار مرکزی FIFO',
    date: '۱۴۰۴/۰۹/۱۲',
    dueDate: '۱۴۰۴/۰۹/۳۰',
    subtotal: 77_272_727,
    discountAmount: 0,
    vatAmount: 7_727_273,
    amount: 85_000_000,
    paidAmount: 0,
    creditAmount: 85_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 16,
    status: 'نیازمند اقدام',
    paymentTerms: 'نقدی و چک ۳۰ روزه صیادی',
    notes: 'ارسال همراه با گواهی باسکول و تاییدیه کنترل کیفیت',
    items: [
      {
        id: 'it-1',
        sku: 'SKU-1042',
        productName: 'پانل کامپوزیت آلومینیوم (بسته ۲۴ عددی)',
        lotNumber: 'LOT-404A',
        cartonCount: 24,
        bobbinCount: 120,
        quantity: 240,
        unit: 'کیلوگرم',
        unitPrice: 321_970,
        discountPct: 0,
        vatPct: 10,
        lineTotal: 85_000_000,
      },
    ],
  },
  {
    id: 'inv-2',
    invoiceNumber: 'INV-1404-0413',
    moadianTaxId: 'A140409280413',
    invoiceType: 'sale',
    partyName: 'پتروشیمی پارس شرق',
    partyCode: 'C-1088',
    partyPhone: '۰۹۱۲۷۴۵۸۱۲۰',
    partyEmail: 'ap@parsshargh.ir',
    partyNationalId: '۱۰۱۰۴۹۲۰۱۸۴',
    warehouse: 'انبار گمرک شهید رجایی',
    date: '۱۴۰۴/۰۹/۱۸',
    dueDate: '۱۴۰۴/۱۰/۰۵',
    subtotal: 121_000_000,
    discountAmount: 4_000_000,
    vatAmount: 11_700_000,
    amount: 128_700_000,
    paidAmount: 50_000_000,
    creditAmount: 78_700_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'ارسال شده',
    paymentTerms: 'اعتباری ۴۵ روزه',
    sentAt: '۱۴۰۴/۰۹/۱۹ · ۱۰:۴۰',
    sentVia: 'واتساپ + ایمیل',
    items: [
      {
        id: 'it-2',
        sku: 'SKU-2091',
        productName: 'نخ پلی‌استر POY صادراتی گرید A',
        lotNumber: 'LOT-88B',
        cartonCount: 40,
        bobbinCount: 480,
        quantity: 1_200,
        unit: 'کیلوگرم',
        unitPrice: 100_833,
        discountPct: 3.3,
        vatPct: 10,
        lineTotal: 128_700_000,
      },
    ],
  },
  {
    id: 'inv-3',
    invoiceNumber: 'INV-1404-0414',
    moadianTaxId: 'A140409280414',
    invoiceType: 'purchase',
    partyName: 'تامین‌کننده آسیا تجارت',
    partyCode: 'S-2015',
    partyPhone: '۰۹۱۲۸۹۰۴۳۲۱',
    partyEmail: 'billing@asiatrade.ae',
    warehouse: 'انبار گمرک شهید رجایی',
    date: '۱۴۰۴/۰۸/۱۰',
    dueDate: '۱۴۰۴/۱۰/۱۵',
    subtotal: 164_400_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 164_400_000,
    paidAmount: 0,
    creditAmount: 164_400_000,
    currencyCode: 'USD',
    exchangeRate: 685_000,
    foreignAmount: 240,
    daysOverdue: 48,
    status: 'در انتظار تایید',
    paymentTerms: 'حواله ارزی TT همزمان با ترخیص',
    items: [
      {
        id: 'it-3',
        sku: 'SKU-3012',
        productName: 'گرانول پتروشیمی وارداتی گرید نساجی',
        lotNumber: 'IMP-240',
        cartonCount: 12,
        quantity: 600,
        unit: 'کیلوگرم',
        unitPrice: 274_000,
        discountPct: 0,
        vatPct: 0,
        lineTotal: 164_400_000,
      },
    ],
  },
  {
    id: 'inv-4',
    invoiceNumber: 'INV-1404-0415',
    moadianTaxId: 'A140409280415',
    invoiceType: 'sale',
    partyName: 'فولاد گستر سپاهان',
    partyCode: 'C-1102',
    partyPhone: '۰۹۱۳۲۰۹۱۸۴۲',
    partyEmail: 'info@sepahansteel.ir',
    warehouse: 'انبار مرکزی FIFO',
    date: '۱۴۰۴/۰۷/۱۴',
    dueDate: '۱۴۰۴/۰۹/۲۰',
    subtotal: 192_000_000,
    discountAmount: 10_000_000,
    vatAmount: 18_200_000,
    amount: 200_200_000,
    paidAmount: 200_200_000,
    creditAmount: 0,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'تسویه شده',
    paymentTerms: 'نقدی همزمان با ارسال',
    sentAt: '۱۴۰۴/۰۷/۱۴ · ۱۶:۱۲',
    sentVia: 'تلگرام',
    items: [
      {
        id: 'it-4',
        sku: 'SKU-4010',
        productName: 'پروفیل و یراق‌آلات قفسه‌بندی صنعتی',
        lotNumber: 'LOT-714',
        cartonCount: 30,
        quantity: 960,
        unit: 'کیلوگرم',
        unitPrice: 200_000,
        discountPct: 5.2,
        vatPct: 10,
        lineTotal: 200_200_000,
      },
    ],
  },
  {
    id: 'inv-5',
    invoiceNumber: 'PRF-1404-0416',
    invoiceType: 'proforma',
    partyName: 'شرکت نساجی زرین‌بافت یزد',
    partyCode: 'C-1140',
    partyPhone: '۰۹۱۵۳۲۱۹۸۷۶',
    partyEmail: 'orders@zarinbaft.ir',
    warehouse: 'انبار مرکزی FIFO',
    date: '۱۴۰۴/۰۹/۲۸',
    dueDate: '۱۴۰۴/۱۰/۰۸',
    subtotal: 58_000_000,
    discountAmount: 2_000_000,
    vatAmount: 5_600_000,
    amount: 61_600_000,
    paidAmount: 0,
    creditAmount: 61_600_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'پیش‌نویس',
    paymentTerms: 'اعتبار پیش‌فاکتور ۱۰ روز',
    items: [
      {
        id: 'it-5',
        sku: 'SKU-2091',
        productName: 'نخ پلی‌استر POY صادراتی گرید A',
        lotNumber: 'LOT-90A',
        cartonCount: 18,
        bobbinCount: 216,
        quantity: 540,
        unit: 'کیلوگرم',
        unitPrice: 107_407,
        discountPct: 3.4,
        vatPct: 10,
        lineTotal: 61_600_000,
      },
    ],
  },
  {
    id: 'inv-6',
    invoiceNumber: 'RET-1404-0417',
    moadianTaxId: 'A140409280417',
    invoiceType: 'sale_return',
    partyName: 'پخش سراسری البرز',
    partyCode: 'C-1094',
    partyPhone: '۰۹۱۲۵۵۰۸۷۴۳',
    partyEmail: 'accounts@alborzpakhsh.ir',
    warehouse: 'انبار مرکزی FIFO',
    date: '۱۴۰۴/۰۶/۰۱',
    dueDate: '۱۴۰۴/۰۶/۲۰',
    subtotal: 19_000_000,
    discountAmount: 0,
    vatAmount: 1_900_000,
    amount: 20_900_000,
    paidAmount: 0,
    creditAmount: 20_900_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 102,
    status: 'تایید شده',
    paymentTerms: 'تهاتر با صورتحساب جاری',
    items: [
      {
        id: 'it-6',
        sku: 'SKU-1042',
        productName: 'مرجوعی بخشی بسته آسیب‌دیده در حمل',
        lotNumber: 'LOT-390',
        cartonCount: 4,
        quantity: 80,
        unit: 'کیلوگرم',
        unitPrice: 237_500,
        discountPct: 0,
        vatPct: 10,
        lineTotal: 20_900_000,
      },
    ],
  },
];

export const INITIAL_CHEQUES: ChequeItem[] = [
  { id: 'c-1', chequeNumber: '۴۸۲۹۱۰/۸۸', party: 'مجتمع صنعتی کاوه', bank: 'ملت', dueDate: '۱۴۰۴/۰۹/۳۰', amount: 85_000_000, type: 'دریافتنی', status: 'سررسید نزدیک' },
  { id: 'c-2', chequeNumber: '۷۴۱۲۹۰/۱۱', party: 'حمل‌ونقل بین‌المللی خلیج', bank: 'تجارت', dueDate: '۱۴۰۴/۱۰/۰۴', amount: 34_500_000, type: 'پرداختنی', status: 'در جریان' },
  { id: 'c-3', chequeNumber: '۹۰۳۴۱۲/۰۲', party: 'فولاد گستر سپاهان', bank: 'سامان', dueDate: '۱۴۰۴/۱۰/۱۲', amount: 112_000_000, type: 'دریافتنی', status: 'در جریان' },
  { id: 'c-4', chequeNumber: '۶۱۸۴۹۰/۵۴', party: 'پتروشیمی پارس شرق', bank: 'ملت', dueDate: '۱۴۰۴/۰۹/۱۵', amount: 46_000_000, type: 'دریافتنی', status: 'پاس شده' },
];

export const INITIAL_ASSETS: FixedAsset[] = [
  { id: 'a-1', code: 'FA-201', name: 'لیفتراک برقی ۳ تنی تویوتا (ردیف ۳ انبار)', category: 'ماشین‌آلات انبار', acquisitionDate: '۱۴۰۲/۰۴/۱۵', cost: 280_000_000, accumulatedDepreciation: 112_000_000, usefulLifeYears: 5, method: 'خط مستقیم', status: 'فعال' },
  { id: 'a-2', code: 'FA-202', name: 'سوله سردخانه و قفسه‌بندی راک بندرعباس', category: 'ساختمان و سوله', acquisitionDate: '۱۴۰۰/۰۲/۰۱', cost: 920_000_000, accumulatedDepreciation: 210_000_000, usefulLifeYears: 20, method: 'خط مستقیم', status: 'فعال' },
  { id: 'a-3', code: 'FA-203', name: 'سرور مرکزی و سیستم ردیابی RFID گمرک', category: 'تجهیزات IT', acquisitionDate: '۱۴۰۳/۰۱/۲۰', cost: 145_000_000, accumulatedDepreciation: 48_330_000, usefulLifeYears: 3, method: 'خط مستقیم', status: 'فعال' },
  { id: 'a-4', code: 'FA-204', name: 'کشنده کانتینربر اسکانیا R450', category: 'ناوگان حمل‌ونقل', acquisitionDate: '۱۴۰۱/۰۷/۱۰', cost: 650_000_000, accumulatedDepreciation: 260_000_000, usefulLifeYears: 7, method: 'نزولی', status: 'فعال' },
];

export const INITIAL_TRIAL_BALANCE: TrialBalanceRow[] = [
  { code: '10101', title: 'صندوق مرکزی', group: 'دارایی', openingDebit: 12_400_000, openingCredit: 0, turnoverDebit: 48_200_000, turnoverCredit: 38_100_000, closingDebit: 22_500_000, closingCredit: 0 },
  { code: '10201', title: 'بانک‌ها و خزانه', group: 'دارایی', openingDebit: 185_000_000, openingCredit: 0, turnoverDebit: 312_400_000, turnoverCredit: 214_800_000, closingDebit: 282_600_000, closingCredit: 0 },
  { code: '10401', title: 'حساب‌های دریافتنی تجاری', group: 'دارایی', openingDebit: 94_000_000, openingCredit: 0, turnoverDebit: 213_700_000, turnoverCredit: 148_200_000, closingDebit: 159_500_000, closingCredit: 0 },
  { code: '10501', title: 'موجودی کالا (FIFO)', group: 'دارایی', openingDebit: 310_000_000, openingCredit: 0, turnoverDebit: 198_000_000, turnoverCredit: 122_400_000, closingDebit: 385_600_000, closingCredit: 0 },
  { code: '20101', title: 'دارایی‌های ثابت مشهود', group: 'دارایی', openingDebit: 1_995_000_000, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 0, closingDebit: 1_995_000_000, closingCredit: 0 },
  { code: '30101', title: 'حساب‌های پرداختنی تجاری', group: 'بدهی', openingDebit: 0, openingCredit: 118_500_000, turnoverDebit: 95_000_000, turnoverCredit: 142_300_000, closingDebit: 0, closingCredit: 165_800_000 },
  { code: '30201', title: 'اسناد پرداختنی (چک‌ها)', group: 'بدهی', openingDebit: 0, openingCredit: 64_000_000, turnoverDebit: 42_000_000, turnoverCredit: 76_500_000, closingDebit: 0, closingCredit: 98_500_000 },
  { code: '50101', title: 'سرمایه ثبت‌شده و اندوخته', group: 'سرمایه', openingDebit: 0, openingCredit: 2_413_900_000, turnoverDebit: 0, turnoverCredit: 0, closingDebit: 0, closingCredit: 2_413_900_000 },
  { code: '60101', title: 'درآمد فروش کالا و خدمات', group: 'درآمد', openingDebit: 0, openingCredit: 0, turnoverDebit: 20_900_000, turnoverCredit: 425_000_000, closingDebit: 0, closingCredit: 404_100_000 },
  { code: '70101', title: 'بهای تمام‌شده و هزینه‌های عملیاتی', group: 'هزینه', openingDebit: 0, openingCredit: 0, turnoverDebit: 288_100_000, turnoverCredit: 51_000_000, closingDebit: 237_100_000, closingCredit: 0 },
];

export const INITIAL_INVENTORY: InventoryItem[] = [
  { id: 'inv-k1', sku: 'SKU-1042', name: 'پانل کامپوزیت آلومینیوم (بسته ۲۴ عددی)', category: 'مصالح صنعتی', warehouse: 'انبار مرکزی FIFO', qtyOnHand: 420, unit: 'کیلوگرم', reorderPoint: 150, fifoUnitCost: 265_000, totalValue: 111_300_000, lastBatchDate: '۱۴۰۴/۰۹/۲۲', lotNumber: 'LOT-404A', cartonCount: 42 },
  { id: 'inv-k2', sku: 'SKU-2091', name: 'نخ پلی‌استر POY صادراتی گرید A', category: 'نساجی و نخ', warehouse: 'انبار مرکزی FIFO', qtyOnHand: 95, unit: 'کیلوگرم', reorderPoint: 200, fifoUnitCost: 88_000, totalValue: 8_360_000, lastBatchDate: '۱۴۰۴/۰۹/۱۴', lotNumber: 'LOT-88B', cartonCount: 8 },
  { id: 'inv-k3', sku: 'SKU-3012', name: 'گرانول پتروشیمی وارداتی گرید نساجی', category: 'مواد اولیه', warehouse: 'انبار گمرک شهید رجایی', qtyOnHand: 1_100, unit: 'کیلوگرم', reorderPoint: 400, fifoUnitCost: 192_000, totalValue: 211_200_000, lastBatchDate: '۱۴۰۴/۰۹/۲۶', lotNumber: 'IMP-240', cartonCount: 22 },
  { id: 'inv-k4', sku: 'SKU-4010', name: 'پروفیل و یراق‌آلات قفسه‌بندی صنعتی', category: 'تجهیزات انبار', warehouse: 'انبار مرکزی FIFO', qtyOnHand: 280, unit: 'کیلوگرم', reorderPoint: 100, fifoUnitCost: 168_000, totalValue: 47_040_000, lastBatchDate: '۱۴۰۴/۰۹/۱۹', lotNumber: 'LOT-714', cartonCount: 14 },
  { id: 'inv-k5', sku: 'SKU-5020', name: 'رول کارتن لمینت صادراتی (۵ لایه)', category: 'بسته‌بندی', warehouse: 'انبار مرکزی FIFO', qtyOnHand: 46, unit: 'رول', reorderPoint: 80, fifoUnitCost: 167_391, totalValue: 7_700_000, lastBatchDate: '۱۴۰۴/۰۹/۱۰', lotNumber: 'PKG-502', cartonCount: 46 },
];

export const INITIAL_MOVEMENTS: WarehouseMovement[] = [
  { id: 'm-1', date: '۱۴۰۴/۰۹/۲۸', type: 'خروج', sku: 'SKU-1042', itemName: 'پانل کامپوزیت آلومینیوم', qty: 240, unitCost: 265_000, referenceDoc: 'INV-1404-0412', warehouse: 'انبار مرکزی FIFO' },
  { id: 'm-2', date: '۱۴۰۴/۰۹/۲۶', type: 'ورود', sku: 'SKU-3012', itemName: 'گرانول پتروشیمی وارداتی', qty: 600, unitCost: 192_000, referenceDoc: 'INV-1404-0414', warehouse: 'انبار گمرک شهید رجایی' },
  { id: 'm-3', date: '۱۴۰۴/۰۹/۲۵', type: 'خروج', sku: 'SKU-2091', itemName: 'نخ پلی‌استر POY صادراتی گرید A', qty: 320, unitCost: 88_000, referenceDoc: 'INV-1404-0413', warehouse: 'انبار مرکزی FIFO' },
];

export const INITIAL_BANK_TXS: BankTransaction[] = [
  { id: 'bt-1', date: '۱۴۰۴/۰۹/۲۸', bankName: 'بانک ملت — جاری ۲۴۸۹', description: 'واریز پایا از فولاد گستر سپاهان', amount: 42_800_000, type: 'واریز', reconciled: true, matchedDocNumber: 'DOC-1404-0526' },
  { id: 'bt-2', date: '۱۴۰۴/۰۹/۲۷', bankName: 'بانک ملت — جاری ۲۴۸۹', description: 'برداشت هزینه ترخیص کانتینر بندرعباس', amount: 18_400_000, type: 'برداشت', reconciled: false },
  { id: 'bt-3', date: '۱۴۰۴/۰۹/۲۶', bankName: 'بانک سامان — ارزی ۰۹۱', description: 'کارمزد انتقال حواله وارداتی', amount: 3_250_000, type: 'برداشت', reconciled: false },
  { id: 'bt-4', date: '۱۴۰۴/۰۹/۲۴', bankName: 'بانک ملت — جاری ۲۴۸۹', description: 'تسویه قسطی فاکتور ۴۱۳ — پتروشیمی پارس شرق', amount: 50_000_000, type: 'واریز', reconciled: true, matchedDocNumber: 'DOC-1404-0522' },
];

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  { id: 'aud-1', timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۴:۱۰', user: 'مهران بختارانی', role: 'حسابدار ارشد', action: 'تایید و ارسال مودیان', module: 'فاکتورها', details: 'فاکتور INV-1404-0412 با شناسه یکتا A140409280412 ثبت شد.' },
  { id: 'aud-2', timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۱:۲۵', user: 'سارا رادمهر', role: 'مدیر مالی (CFO)', action: 'قطعی‌سازی سند', module: 'اسناد حسابداری', details: 'سند DOC-1404-0527 (بهای تمام‌شده FIFO) قطعی گردید.' },
  { id: 'aud-3', timestamp: '۱۴۰۴/۰۹/۲۷ · ۱۶:۴۰', user: 'کاوه منصوری', role: 'انباردار مرکزی', action: 'ثبت ورود کالا', module: 'انبار FIFO', details: '۶۰۰ کیلوگرم گرانول پتروشیمی در انبار گمرک شهید رجایی ثبت شد.' },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  { id: 'n-1', title: 'چک سررسید نزدیک · ۸۵,۰۰۰,۰۰۰ ریال', subtitle: 'مجتمع صنعتی کاوه · سررسید ۱۴۰۴/۰۹/۳۰', tone: 'error', targetTab: 'invoices' },
  { id: 'n-2', title: '۱۲ سند پیش‌نویس منتظر تایید', subtitle: 'دفتر روزنامه · بازنگری و قطعی‌سازی', tone: 'info', targetTab: 'ledger' },
  { id: 'n-3', title: 'همگام‌سازی مودیان تایید شد', subtitle: 'شناسه یکتا 14040928-TX · بدون خطا', tone: 'success', targetTab: 'overview' },
];

export const REPORTS_12MONTH_ANALYTICS: MonthlyAnalyticsPoint[] = [
  { month: 'فروردین', debit: 140, credit: 185, revenue: 310, cogs: 190, expense: 42, netProfit: 78 },
  { month: 'اردیبهشت', debit: 165, credit: 130, revenue: 345, cogs: 210, expense: 48, netProfit: 87 },
  { month: 'خرداد', debit: 125, credit: 165, revenue: 295, cogs: 175, expense: 44, netProfit: 76 },
  { month: 'تیر', debit: 205, credit: 150, revenue: 390, cogs: 230, expense: 52, netProfit: 108 },
  { month: 'مرداد', debit: 155, credit: 190, revenue: 360, cogs: 215, expense: 49, netProfit: 96 },
  { month: 'شهریور', debit: 245, credit: 170, revenue: 430, cogs: 252, expense: 58, netProfit: 120 },
  { month: 'مهر', debit: 220, credit: 198, revenue: 415, cogs: 240, expense: 55, netProfit: 120 },
  { month: 'آبان', debit: 260, credit: 215, revenue: 465, cogs: 270, expense: 61, netProfit: 134 },
  { month: 'آذر', debit: 280, credit: 240, revenue: 498, cogs: 288, expense: 64, netProfit: 146 },
  { month: 'دی', debit: 235, credit: 210, revenue: 440, cogs: 258, expense: 59, netProfit: 123 },
  { month: 'بهمن', debit: 255, credit: 225, revenue: 472, cogs: 275, expense: 60, netProfit: 137 },
  { month: 'اسفند', debit: 310, credit: 270, revenue: 540, cogs: 310, expense: 68, netProfit: 162 },
];

/* ============================================================================
 * PURE FORMATTING, SEARCH, MATH, NUMBER-TO-WORDS, AND MESSENGER SHARE LOGIC
 * ============================================================================ */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function normalizeDigitsToAscii(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

export function normalizeFuzzyText(input: string): string {
  if (!input) return '';
  const asciiDigits = normalizeDigitsToAscii(input);
  return asciiDigits
    .replace(/[يیىئېۍ]/g, 'ی')
    .replace(/[كکګڪ]/g, 'ک')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ةۀ]/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/[\u064B-\u065F\u0670\u0640\u200D\u200E\u200F\uFEFF]/g, '')
    .replace(/\u200C/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function matchesSearchQuery(haystack: string, query: string): boolean {
  const normQuery = normalizeFuzzyText(query);
  if (!normQuery) return true;
  const normHaystack = normalizeFuzzyText(haystack);
  const compactHaystack = normHaystack.replace(/\s+/g, '');
  const tokens = normQuery.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => normHaystack.includes(tok) || compactHaystack.includes(tok));
}

export function formatMoney(
  amountIrr: number,
  unit: CurrencyUnit = 'IRR',
  showUnit = true
): string {
  const safe = Number.isFinite(amountIrr) ? amountIrr : 0;
  const val = unit === 'IRT' ? Math.round(safe / 10) : Math.round(safe);
  const sign = val < 0 ? '-' : '';
  const absFormatted = toPersianDigits(Math.abs(val).toLocaleString('en-US'));
  const unitSuffix = showUnit ? (unit === 'IRT' ? ' تومان' : ' ریال') : '';
  return `${sign}${absFormatted}${unitSuffix}`;
}

export function formatCompactRial(amountIrr: number, unit: CurrencyUnit = 'IRR'): string {
  const safe = Number.isFinite(amountIrr) ? amountIrr : 0;
  const val = unit === 'IRT' ? safe / 10 : safe;
  const abs = Math.abs(val);
  const suffix = unit === 'IRT' ? 'تومان' : 'ریال';
  if (abs >= 1_000_000_000) {
    return `${toPersianDigits((val / 1_000_000_000).toFixed(2))}B ${suffix}`;
  }
  if (abs >= 1_000_000) {
    return `${toPersianDigits((val / 1_000_000).toFixed(1))}M ${suffix}`;
  }
  return formatMoney(amountIrr, unit, true);
}

const PERSIAN_ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const PERSIAN_TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const PERSIAN_TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const PERSIAN_HUNDREDS = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const PERSIAN_SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون'];

function threeDigitsToPersian(num: number): string {
  const parts: string[] = [];
  const h = Math.floor(num / 100);
  const rem = num % 100;
  if (h > 0) parts.push(PERSIAN_HUNDREDS[h]);
  if (rem >= 10 && rem <= 19) {
    parts.push(PERSIAN_TEENS[rem - 10]);
  } else {
    const t = Math.floor(rem / 10);
    const o = rem % 10;
    if (t > 0) parts.push(PERSIAN_TENS[t]);
    if (o > 0) parts.push(PERSIAN_ONES[o]);
  }
  return parts.join(' و ');
}

export function numberToPersianWords(amountIrr: number, unit: CurrencyUnit = 'IRR'): string {
  const value = unit === 'IRT' ? Math.round(amountIrr / 10) : Math.round(amountIrr);
  const suffix = unit === 'IRT' ? 'تومان' : 'ریال';
  if (!Number.isFinite(value) || value === 0) return `صفر ${suffix}`;
  const isNegative = value < 0;
  let remaining = Math.abs(Math.trunc(value));
  const groups: string[] = [];
  let scaleIdx = 0;
  while (remaining > 0 && scaleIdx < PERSIAN_SCALES.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const words = threeDigitsToPersian(chunk);
      const scale = PERSIAN_SCALES[scaleIdx];
      groups.unshift(scale ? `${words} ${scale}` : words);
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx += 1;
  }
  return `${isNegative ? 'منفی ' : ''}${groups.join(' و ')} ${suffix}`;
}

export function normalizeIranianPhoneForWhatsApp(phone?: string): string {
  if (!phone) return '';
  const digits = normalizeDigitsToAscii(phone).replace(/\D/g, '');
  if (digits.startsWith('09') && digits.length === 11) return `98${digits.slice(1)}`;
  if (digits.startsWith('989') && digits.length === 12) return digits;
  if (digits.startsWith('00989') && digits.length === 14) return digits.slice(2);
  return '';
}

export function buildMessengerShareUrls(text: string, phone?: string) {
  const normalizedPhone = normalizeIranianPhoneForWhatsApp(phone);
  const encodedText = encodeURIComponent(text);
  const blankUrl = encodeURIComponent(' ');
  return {
    whatsappUrl: normalizedPhone
      ? `https://wa.me/${normalizedPhone}?text=${encodedText}`
      : `https://wa.me/?text=${encodedText}`,
    telegramUrl: `https://t.me/share/url?url=${blankUrl}&text=${encodedText}`,
    baleUrl: `https://ble.ir/share/url?url=${blankUrl}&text=${encodedText}`,
    rubikaUrl: `https://rubika.ir/share/url?url=${blankUrl}&text=${encodedText}`,
  };
}

export function buildInvoiceShareLink(invoice: InvoiceRecord): string {
  const origin = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : 'https://billionhesab.app/';
  const token = encodeURIComponent(`${invoice.invoiceNumber}:${invoice.amount}`);
  return `${origin}#invoice=${invoice.id}&ref=${token}`;
}

export function formatInvoiceShareMessage(
  invoice: InvoiceRecord,
  company: CompanySettings,
  unit: CurrencyUnit = 'IRR'
): string {
  const typeLabel = INVOICE_TYPE_LABELS[invoice.invoiceType];
  const lines = [
    `${company.companyName}`,
    `${typeLabel} — شماره: ${invoice.invoiceNumber}`,
    `تاریخ: ${invoice.date} | سررسید: ${invoice.dueDate}`,
    `طرف‌حساب: ${invoice.partyName}`,
    `انبار تحویل: ${invoice.warehouse}`,
    '-------------------------',
    ...invoice.items.map(
      (it, i) =>
        `${toPersianDigits(i + 1)}. ${it.productName} (${toPersianDigits(it.quantity)} ${it.unit}) — ${formatMoney(it.lineTotal, unit)}`
    ),
    '-------------------------',
    `جمع کل قابل پرداخت: ${formatMoney(invoice.amount, unit)}`,
    `به حروف: ${numberToPersianWords(invoice.amount, unit)}`,
    invoice.creditAmount > 0 ? `مانده باز: ${formatMoney(invoice.creditAmount, unit)}` : 'وضعیت: تسویه کامل',
    `شرایط پرداخت: ${invoice.paymentTerms}`,
    `لینک مشاهده فاکتور: ${buildInvoiceShareLink(invoice)}`,
  ];
  return lines.join('\n');
}

export function generateNextInvoiceNumber(prefix: string, seq: number): string {
  const padded = String(Math.max(1, Math.trunc(seq))).padStart(4, '0');
  return `${prefix}${padded}`;
}

export function calculateInvoiceTotals(params: {
  items: Pick<InvoiceItem, 'quantity' | 'unitPrice' | 'discountPct' | 'vatPct'>[];
  invoiceDiscountPct?: number;
  vatRateOverridePct?: number;
  exchangeRate?: number;
}): {
  subtotal: number;
  discountAmount: number;
  vatAmount: number;
  grandTotal: number;
  foreignAmount?: number;
} {
  const lines = params.items.map((item) => {
    const quantity = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
    const gross = Math.round(quantity * unitPrice);
    const discountPct = Math.min(100, Math.max(0, Number(item.discountPct) || 0));
    const discount = Math.round((gross * discountPct) / 100);
    return {
      gross,
      afterLineDiscount: Math.max(0, gross - discount),
      vatRate: params.vatRateOverridePct !== undefined
        ? Math.max(0, Number(params.vatRateOverridePct) || 0)
        : Math.max(0, Number(item.vatPct) || 0),
    };
  });

  const subtotal = lines.reduce((sum, line) => sum + line.gross, 0);
  const lineDiscountTotal = lines.reduce((sum, line) => sum + (line.gross - line.afterLineDiscount), 0);
  const afterLineDiscount = lines.reduce((sum, line) => sum + line.afterLineDiscount, 0);
  const invoiceDiscountPct = Math.min(100, Math.max(0, Number(params.invoiceDiscountPct) || 0));
  const invoiceDiscount = Math.round((afterLineDiscount * invoiceDiscountPct) / 100);

  // Allocate the invoice-level discount proportionally using the largest
  // remainder method. This guarantees integer allocations sum exactly to the
  // invoice discount without assigning a negative residual to the last line.
  const discountAllocations = lines.map((line) =>
    afterLineDiscount > 0
      ? (invoiceDiscount * line.afterLineDiscount) / afterLineDiscount
      : 0
  );
  const allocatedDiscounts = discountAllocations.map((share) => Math.floor(share));
  let discountRemainder = invoiceDiscount - allocatedDiscounts.reduce((sum, value) => sum + value, 0);
  const remainderOrder = discountAllocations
    .map((share, index) => ({ index, fraction: share - Math.floor(share) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < discountRemainder && i < remainderOrder.length; i += 1) {
    allocatedDiscounts[remainderOrder[i].index] += 1;
  }

  let vatAmount = 0;
  let taxableBase = 0;
  lines.forEach((line, index) => {
    const lineTaxableBase = Math.max(0, line.afterLineDiscount - allocatedDiscounts[index]);
    taxableBase += lineTaxableBase;
    vatAmount += Math.round((lineTaxableBase * line.vatRate) / 100);
  });

  const discountAmount = lineDiscountTotal + invoiceDiscount;
  const grandTotal = taxableBase + vatAmount;
  const rate = params.exchangeRate && params.exchangeRate > 1 ? params.exchangeRate : undefined;
  return {
    subtotal,
    discountAmount,
    vatAmount,
    grandTotal,
    foreignAmount: rate ? Number((grandTotal / rate).toFixed(2)) : undefined,
  };
}

/** Rebuilds trial-balance movement from journal detail lines; opening balances come from the supplied opening snapshot. */
export interface UnmappedTrialBalanceLine {
  docNumber: string;
  date: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
}

export function getUnmappedTrialBalanceLines(
  openingRows: TrialBalanceRow[],
  journals: JournalEntry[],
  includeDrafts: boolean,
  _dateFrom?: string,
  dateTo?: string,
  accounts: AccountNode[] = [],
): UnmappedTrialBalanceLine[] {
  const knownCodes = new Set([
    ...openingRows.map((row) => row.code),
    ...accounts.filter((account) => account.level !== 'group').map((account) => account.code),
  ]);
  const sortedAccounts = accounts.filter((account) => account.level !== 'group').sort((a, b) => b.code.length - a.code.length);
  const unmapped: UnmappedTrialBalanceLine[] = [];
  for (const journal of journals) {
    if (!includeDrafts && journal.status !== 'قطعی') continue;
    if (!isDateInShamsiRange(journal.date, undefined, dateTo)) continue;
    const lines = journal.lineItems?.length ? journal.lineItems : [{
      accountCode: journal.accountCode,
      accountName: journal.accountName,
      debit: journal.debit,
      credit: journal.credit,
    }];
    for (const line of lines) {
      const matched = knownCodes.has(line.accountCode) ||
        sortedAccounts.some((account) => line.accountCode.startsWith(account.code));
      if (!matched) unmapped.push({
        docNumber: journal.docNumber,
        date: journal.date,
        accountCode: line.accountCode,
        accountName: line.accountName ?? 'بدون عنوان',
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
      });
    }
  }
  return unmapped;
}

export interface AccountLedgerRow {
  id: string;
  docNumber: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
}

export function buildAccountLedgerRows(
  journals: JournalEntry[],
  accountCode: string,
  includeDrafts: boolean,
  dateFrom?: string,
  dateTo?: string,
): AccountLedgerRow[] {
  return journals.flatMap((journal) => {
    if (!includeDrafts && journal.status !== 'قطعی') return [];
    if (!isDateInShamsiRange(journal.date, dateFrom, dateTo)) return [];
    const lines = journal.lineItems?.length ? journal.lineItems : [{
      accountCode: journal.accountCode,
      accountName: journal.accountName,
      description: journal.description,
      debit: journal.debit,
      credit: journal.credit,
    }];
    return lines
      .filter((line) => line.accountCode === accountCode || line.accountCode.startsWith(accountCode))
      .map((line, index) => ({
        id: `${journal.id}-${line.accountCode}-${index}`,
        docNumber: journal.docNumber,
        date: journal.date,
        description: line.description || line.accountName || journal.description,
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
      }));
  });
}

export interface UnbalancedJournalDocument {
  docNumber: string;
  date: string;
  debitTotal: number;
  creditTotal: number;
  difference: number;
  invalidAmountCount: number;
}

export function getUnbalancedJournalDocuments(
  journals: JournalEntry[],
  includeDrafts: boolean,
  _dateFrom?: string,
  dateTo?: string,
): UnbalancedJournalDocument[] {
  const documents = new Map<string, UnbalancedJournalDocument>();
  for (const journal of journals) {
    if (!includeDrafts && journal.status !== 'قطعی') continue;
    if (!isDateInShamsiRange(journal.date, undefined, dateTo)) continue;
    const key = `${journal.date}|${journal.docNumber}|${journal.status}`;
    const current = documents.get(key) ?? {
      docNumber: journal.docNumber,
      date: journal.date,
      debitTotal: 0,
      creditTotal: 0,
      difference: 0,
      invalidAmountCount: 0,
    };
    const lines = journal.lineItems?.length ? journal.lineItems : [{
      debit: journal.debit,
      credit: journal.credit,
    }];
    for (const line of lines) {
      const debit = Number(line.debit);
      const credit = Number(line.credit);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0 || (debit > 0 && credit > 0)) {
        current.invalidAmountCount += 1;
        continue;
      }
      current.debitTotal += debit;
      current.creditTotal += credit;
    }
    documents.set(key, current);
  }
  return Array.from(documents.values())
    .map((document) => ({ ...document, difference: document.debitTotal - document.creditTotal }))
    .filter((document) => document.invalidAmountCount > 0 || Math.abs(document.difference) > 0.000001);
}

export function buildTrialBalanceRows(
  openingRows: TrialBalanceRow[],
  journals: JournalEntry[],
  includeDrafts: boolean,
  dateFrom?: string,
  dateTo?: string,
  accounts: AccountNode[] = [],
): TrialBalanceRow[] {
  const rows = new Map(openingRows.map((row) => [row.code, {
    ...row,
    turnoverDebit: 0,
    turnoverCredit: 0,
  }]));

  // Include accounts added by the user, not only the fixed demo opening snapshot.
  for (const account of accounts) {
    if (!rows.has(account.code)) {
      rows.set(account.code, {
        code: account.code,
        title: account.title,
        group: account.group,
        openingDebit: 0,
        openingCredit: 0,
        turnoverDebit: 0,
        turnoverCredit: 0,
        closingDebit: 0,
        closingCredit: 0,
      });
    }
  }

  const sortedAccounts = accounts.filter((account) => account.level !== 'group').sort((a, b) => b.code.length - a.code.length);
  const fromNorm = dateFrom ? normalizeDigitsToAscii(dateFrom).trim() : '';
  const toNorm = dateTo ? normalizeDigitsToAscii(dateTo).trim() : '';

  for (const journal of journals) {
    if (!includeDrafts && journal.status !== 'قطعی') continue;
    const journalDate = normalizeDigitsToAscii(journal.date).trim();
    if (toNorm && journalDate > toNorm) continue;
    const isPriorPeriod = Boolean(fromNorm && journalDate < fromNorm);
    const lines = journal.lineItems?.length
      ? journal.lineItems
      : [{
          accountCode: journal.accountCode,
          accountName: journal.accountName,
          debit: journal.debit,
          credit: journal.credit,
        }];
    for (const line of lines) {
      const exactAccount = accounts.find((account) => account.code === line.accountCode);
      let row = exactAccount?.level === 'group' ? undefined : rows.get(line.accountCode);
      if (!row) {
        const parent = sortedAccounts.find((account) => line.accountCode.startsWith(account.code));
        if (parent) row = rows.get(parent.code);
      }
      // Never guess an unknown account's normal balance group.
      if (!row) continue;
      const debit = Number(line.debit) || 0;
      const credit = Number(line.credit) || 0;
      if (isPriorPeriod) {
        row.openingDebit += debit;
        row.openingCredit += credit;
      } else if (isDateInShamsiRange(journal.date, dateFrom, dateTo)) {
        row.turnoverDebit += debit;
        row.turnoverCredit += credit;
      }
    }
  }

  return Array.from(rows.values()).map((row) => {
    const debitNormal = row.group === 'دارایی' || row.group === 'هزینه';
    const openingNet = row.openingDebit - row.openingCredit;
    const movementNet = row.turnoverDebit - row.turnoverCredit;
    const closingNet = openingNet + movementNet;
    return {
      ...row,
      openingDebit: debitNormal ? Math.max(0, openingNet) : Math.max(0, -openingNet),
      openingCredit: debitNormal ? Math.max(0, -openingNet) : Math.max(0, openingNet),
      closingDebit: debitNormal ? Math.max(0, closingNet) : Math.max(0, -closingNet),
      closingCredit: debitNormal ? Math.max(0, -closingNet) : Math.max(0, closingNet),
    };
  });
}

export function getAgingBucketKey(daysOverdue: number): Exclude<AgingBucketKey, 'all'> {
  if (daysOverdue <= 30) return '0_30';
  if (daysOverdue <= 60) return '31_60';
  if (daysOverdue <= 90) return '61_90';
  return 'over_90';
}

/**
 * Convert a validated Jalali date to a UTC day number using the runtime's
 * Persian-calendar implementation. Returns null for malformed/nonexistent dates.
 */
function jalaliDateToUtcDay(dateText: string): number | null {
  const normalized = normalizeDigitsToAscii(dateText).trim();
  const match = /^(\\d{4})[/-](\\d{1,2})[/-](\\d{1,2})$/.exec(normalized);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  try {
    const formatter = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC',
    });
    const start = Date.UTC(year + 621, 2, 15);
    for (let offset = 0; offset < 370; offset += 1) {
      const timestamp = start + offset * 86_400_000;
      const parts = formatter.formatToParts(new Date(timestamp));
      const value = (type: string) => {
        const partValue = parts.find((part) => part.type === type)?.value;
        return partValue ? Number(normalizeDigitsToAscii(partValue)) : Number.NaN;
      };
      if (value('year') === year && value('month') === month && value('day') === day) {
        return Math.floor(timestamp / 86_400_000);
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Derive overdue days from Jalali due date; invalid dates fall back to stored legacy age. */
export function getInvoiceDaysOverdue(invoice: InvoiceRecord, asOfDate = getTodayShamsi()): number {
  const dueDay = jalaliDateToUtcDay(invoice.dueDate);
  const asOfDay = jalaliDateToUtcDay(asOfDate);
  if (dueDay === null || asOfDay === null) {
    return Number.isFinite(invoice.daysOverdue) ? Math.max(0, invoice.daysOverdue) : 0;
  }
  return Math.max(0, asOfDay - dueDay);
}

export interface InvoiceMaturitySummary {
  receivableAmount: number;
  payableAmount: number;
  receivableCount: number;
  payableCount: number;
  receivablesByAge: AgingBucketSummary[];
  payablesByAge: AgingBucketSummary[];
}

/**
 * Separates open customer receivables from supplier payables.
 * Uses the canonical outstanding creditAmount and the invoice's stored daysOverdue;
 * return documents are intentionally excluded until linked-return netting is modeled.
 */
export function computeInvoiceMaturitySummary(invoices: InvoiceRecord[], asOfDate = getTodayShamsi()): InvoiceMaturitySummary {
  const eligible = invoices.filter((invoice) =>
    invoice.status !== 'پیش‌نویس' &&
    invoice.status !== 'ابطال‌شده' &&
    invoice.status !== 'تسویه شده' &&
    Number.isFinite(invoice.creditAmount) &&
    invoice.creditAmount > 0
  ).map((invoice) => ({ ...invoice, daysOverdue: getInvoiceDaysOverdue(invoice, asOfDate) }));
  const receivables = eligible.filter((invoice) => invoice.invoiceType === 'sale');
  const payables = eligible.filter((invoice) => invoice.invoiceType === 'purchase');
  return {
    receivableAmount: receivables.reduce((sum, invoice) => sum + invoice.creditAmount, 0),
    payableAmount: payables.reduce((sum, invoice) => sum + invoice.creditAmount, 0),
    receivableCount: receivables.length,
    payableCount: payables.length,
    receivablesByAge: computeAgingBreakdown(receivables),
    payablesByAge: computeAgingBreakdown(payables),
  };
}

export function computeAgingBreakdown(invoices: InvoiceRecord[]): AgingBucketSummary[] {
  const buckets: { key: Exclude<AgingBucketKey, 'all'>; label: string; min: number; max: number }[] = [
    { key: '0_30', label: 'جاری (۰ تا ۳۰ روز)', min: 0, max: 30 },
    { key: '31_60', label: '۳۱ تا ۶۰ روز', min: 31, max: 60 },
    { key: '61_90', label: '۶۱ تا ۹۰ روز', min: 61, max: 90 },
    { key: 'over_90', label: 'بیش از ۹۰ روز (مشکوک‌الوصول)', min: 91, max: Number.POSITIVE_INFINITY },
  ];
  const open = invoices.filter((inv) =>
    inv.status !== 'تسویه شده' &&
    inv.status !== 'ابطال‌شده' &&
    Number.isFinite(inv.creditAmount) &&
    inv.creditAmount > 0
  );
  const totalOpen = open.reduce((sum, invoice) => sum + invoice.creditAmount, 0) || 1;
  return buckets.map((bucket) => {
    const matched = open.filter((invoice) =>
      invoice.daysOverdue >= bucket.min && invoice.daysOverdue <= bucket.max
    );
    const amount = matched.reduce((sum, invoice) => sum + invoice.creditAmount, 0);
    return {
      key: bucket.key,
      label: bucket.label,
      count: matched.length,
      amount,
      percent: Math.round((amount / totalOpen) * 100),
    };
  });
}

export function isDateInShamsiRange(dateStr: string, fromDate?: string, toDate?: string): boolean {
  const norm = normalizeDigitsToAscii(dateStr).trim();
  const fromNorm = fromDate ? normalizeDigitsToAscii(fromDate).trim() : '';
  const toNorm = toDate ? normalizeDigitsToAscii(toDate).trim() : '';
  if (fromNorm && norm < fromNorm) return false;
  if (toNorm && norm > toNorm) return false;
  return true;
}

export interface InvoiceFilterCriteria {
  search: string;
  filterType: 'all' | InvoiceType;
  statusFilter: string;
  onlyNeedsAction: boolean;
  onlyCreditOpen: boolean;
  onlyFx: boolean;
  agingBucket: AgingBucketKey;
  dateFrom: string;
  dateTo: string;
  sortField: InvoiceSortField | null;
  sortDir: 'asc' | 'desc';
}

export function filterAndSortInvoices(
  invoices: InvoiceRecord[],
  criteria: InvoiceFilterCriteria
): InvoiceRecord[] {
  const filtered = invoices.filter((inv) => {
    if (criteria.filterType !== 'all' && inv.invoiceType !== criteria.filterType) return false;
    if (criteria.statusFilter && criteria.statusFilter !== 'همه' && inv.status !== criteria.statusFilter) {
      return false;
    }
    if (
      criteria.onlyNeedsAction &&
      inv.status !== 'نیازمند اقدام' &&
      inv.status !== 'در انتظار تایید' &&
      inv.daysOverdue <= 30
    ) {
      return false;
    }
    if (criteria.onlyCreditOpen && inv.creditAmount <= 0) return false;
    if (criteria.onlyFx && inv.currencyCode === 'IRR') return false;
    if (criteria.agingBucket !== 'all' && getAgingBucketKey(inv.daysOverdue) !== criteria.agingBucket) {
      return false;
    }
    if (!isDateInShamsiRange(inv.date, criteria.dateFrom, criteria.dateTo)) return false;

    if (criteria.search.trim()) {
      const blob = [
        inv.invoiceNumber,
        inv.partyName,
        inv.partyCode ?? '',
        inv.warehouse,
        inv.moadianTaxId ?? '',
        inv.paymentTerms,
        ...inv.items.map((it) => `${it.productName} ${it.sku} ${it.lotNumber ?? ''}`),
      ].join(' ');
      if (!matchesSearchQuery(blob, criteria.search)) return false;
    }
    return true;
  });

  if (!criteria.sortField) return filtered;
  const dir = criteria.sortDir === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    switch (criteria.sortField) {
      case 'grandTotal':
        return (a.amount - b.amount) * dir;
      case 'creditAmount':
        return (a.creditAmount - b.creditAmount) * dir;
      case 'partyName':
        return a.partyName.localeCompare(b.partyName, 'fa') * dir;
      case 'invoiceNumber':
        return a.invoiceNumber.localeCompare(b.invoiceNumber, 'en') * dir;
      case 'date':
      default:
        return normalizeDigitsToAscii(a.date).localeCompare(normalizeDigitsToAscii(b.date), 'en') * dir;
    }
  });
}

export function getTodayShamsi(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value ?? '1404';
    const m = parts.find((p) => p.type === 'month')?.value ?? '09';
    const d = parts.find((p) => p.type === 'day')?.value ?? '28';
    return toPersianDigits(`${y}/${m}/${d}`);
  } catch {
    return '۱۴۰۴/۰۹/۲۸';
  }
}


export interface JournalOverviewMetrics {
  postedCount: number;
  draftCount: number;
  debitTurnover: number;
  creditTurnover: number;
  imbalance: number;
}

/** Calculate dashboard journal metrics from canonical Hesab journal records only. */
export function computeJournalOverviewMetrics(journals: JournalEntry[]): JournalOverviewMetrics {
  let postedCount = 0;
  let draftCount = 0;
  let debitTurnover = 0;
  let creditTurnover = 0;

  for (const journal of journals) {
    if (journal.status === 'پیش‌نویس') {
      draftCount += 1;
      continue;
    }
    if (journal.status !== 'قطعی') continue;
    postedCount += 1;

    const lines = journal.lineItems?.length
      ? journal.lineItems
      : [{ debit: journal.debit, credit: journal.credit }];
    for (const line of lines) {
      const debit = Number(line.debit);
      const credit = Number(line.credit);
      if (Number.isFinite(debit) && debit > 0) debitTurnover += debit;
      if (Number.isFinite(credit) && credit > 0) creditTurnover += credit;
    }
  }

  return {
    postedCount,
    draftCount,
    debitTurnover,
    creditTurnover,
    imbalance: debitTurnover - creditTurnover,
  };
}
