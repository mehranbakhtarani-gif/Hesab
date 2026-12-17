import {
  AgingBucket,
  AuditLogEntry,
  BankTransaction,
  ChartAccount,
  CheckScheduleItem,
  CostCenter,
  CostCenterMeta,
  FifoBatch,
  FiscalSettings,
  FixedAsset,
  InvoiceItem,
  JournalEntry,
  JournalLine,
  ModuleId,
  MonthlyAnalyticsPoint,
  NotificationItem,
  ReconcileMatch,
  RoleInsightData,
  UserRoleId,
  UserRoleMeta,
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

export function toAsciiDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

export function parseNumericInput(value: string): number {
  const normalized = toAsciiDigits(value).replace(/[,،\s]/g, '');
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
  { id: 'sync', label: 'همگام‌سازی' },
];

export const USER_ROLES: Record<UserRoleId, UserRoleMeta> = {
  accountant: {
    id: 'accountant',
    label: 'حسابدار ارشد',
    title: 'ثبت اسناد، تطبیق بانکی و گزارش‌گیری',
    canApproveJournals: true,
    canCloseFiscalYear: false,
    canManageInventory: true,
    canReconcileBank: true,
    canManageInvoices: true,
    canManageAssets: true,
    canManageChecks: true,
    canManageFiscalSettings: false,
    canManageBackups: false,
  },
  manager: {
    id: 'manager',
    label: 'مدیر مالی',
    title: 'دسترسی کامل تایید اسناد و بستن سال مالی',
    canApproveJournals: true,
    canCloseFiscalYear: true,
    canManageInventory: true,
    canReconcileBank: true,
    canManageInvoices: true,
    canManageAssets: true,
    canManageChecks: true,
    canManageFiscalSettings: true,
    canManageBackups: true,
  },
  warehouse: {
    id: 'warehouse',
    label: 'انباردار',
    title: 'مدیریت لایه‌های FIFO و حواله خروج (بدون تایید سند)',
    canApproveJournals: false,
    canCloseFiscalYear: false,
    canManageInventory: true,
    canReconcileBank: false,
    canManageInvoices: false,
    canManageAssets: false,
    canManageChecks: false,
    canManageFiscalSettings: false,
    canManageBackups: false,
  },
};

export const COST_CENTERS: CostCenterMeta[] = [
  {
    id: 'central_warehouse',
    label: 'انبار مرکزی',
    code: 'CC-101',
    revenueBase: 412_000_000,
    expenseBase: 238_000_000,
  },
  {
    id: 'fleet',
    label: 'ناوگان حمل',
    code: 'CC-102',
    revenueBase: 228_000_000,
    expenseBase: 146_500_000,
  },
  {
    id: 'customs',
    label: 'بخش گمرک',
    code: 'CC-103',
    revenueBase: 196_000_000,
    expenseBase: 118_000_000,
  },
  {
    id: 'hq',
    label: 'دفتر مرکزی',
    code: 'CC-104',
    revenueBase: 106_000_000,
    expenseBase: 84_000_000,
  },
];

export function getCostCenterLabel(costCenter?: CostCenter): string {
  return COST_CENTERS.find((c) => c.id === costCenter)?.label ?? 'دفتر مرکزی';
}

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
    costCenter: 'central_warehouse',
    lines: [
      { accountCode: '۱۰۴۰۱', accountTitle: 'حساب‌های دریافتنی', amount: '+148.5M', side: 'BD', costCenter: 'central_warehouse' },
      { accountCode: '۶۰۱۰۱', accountTitle: 'فروش محصولات', amount: '-135.0M', side: 'BS', costCenter: 'central_warehouse' },
      { accountCode: '۳۰۴۰۱', accountTitle: 'مالیات ارزش افزوده', amount: '-13.5M', side: 'BS', costCenter: 'hq' },
    ],
  },
  {
    id: 'JV-1404-0927',
    date: '۱۴۰۴/۰۹/۲۷',
    description: 'تطبیق واریز بانکی حساب ملت (۱۰۲۰۱)',
    debit: 62400000,
    credit: 62400000,
    status: 'posted',
    costCenter: 'hq',
    lines: [
      { accountCode: '۱۰۲۰۱', accountTitle: 'بانک ملت جاری مرکزی', amount: '+62.4M', side: 'BD', costCenter: 'hq' },
      { accountCode: '۱۰۴۰۱', accountTitle: 'حساب‌های دریافتنی تجاری', amount: '-62.4M', side: 'BS', costCenter: 'hq' },
    ],
  },
  {
    id: 'JV-1404-0926',
    date: '۱۴۰۴/۰۹/۲۶',
    description: 'تعدیل ذخیره استهلاک دارایی‌های ثابت',
    debit: 18900000,
    credit: 18900000,
    status: 'draft',
    costCenter: 'fleet',
    lines: [
      { accountCode: '۸۰۲۰۱', accountTitle: 'هزینه استهلاک تجهیزات', amount: '+18.9M', side: 'BD', costCenter: 'fleet' },
      { accountCode: '۱۵۹۰۰', accountTitle: 'استهلاک انباشته', amount: '-18.9M', side: 'BS', costCenter: 'fleet' },
    ],
  },
  {
    id: 'JV-1404-0925',
    date: '۱۴۰۴/۰۹/۲۵',
    description: 'پرداخت چک تامین‌کننده مواد اولیه #۳۰۲۰۱',
    debit: 85000000,
    credit: 85000000,
    status: 'posted',
    costCenter: 'customs',
    lines: [
      { accountCode: '۳۰۱۰۱', accountTitle: 'بستانکاران تجاری', amount: '+85.0M', side: 'BD', costCenter: 'customs' },
      { accountCode: '۳۰۲۰۱', accountTitle: 'اسناد پرداختنی صیادی', amount: '-85.0M', side: 'BS', costCenter: 'customs' },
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
    sayadStatus: 'registered',
    dueDateJalali: '۱۴۰۴/۰۹/۳۰',
  },
  {
    id: 'chk-2',
    title: 'چک دریافتنی · پارس نوین',
    ref: 'RCV-10301 · ۱۴۰۴/۱۰/۰۵',
    amountLabel: '+148.5M',
    tone: 'success',
    settled: false,
    sayadStatus: 'pending_confirm',
    dueDateJalali: '۱۴۰۴/۱۰/۰۵',
  },
  {
    id: 'chk-3',
    title: 'اقساط تسهیلات بانکی',
    ref: 'LN-30502 · ۱۴۰۴/۱۰/۱۰',
    amountLabel: '32.0M',
    tone: 'neutral',
    settled: false,
    sayadStatus: 'registered',
    dueDateJalali: '۱۴۰۴/۱۰/۱۰',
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
  fiscalClosed: false,
};

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud-1',
    timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۰',
    actorRole: 'accountant',
    actorLabel: 'حسابدار ارشد',
    action: 'صدور سند فروش مودیان #۴۴۱۲',
    entityId: 'JV-1404-0928',
    category: 'journal',
  },
  {
    id: 'aud-2',
    timestamp: '۱۴۰۴/۰۹/۲۷ · ۱۱:۰۵',
    actorRole: 'manager',
    actorLabel: 'مدیر مالی',
    action: 'تایید تطبیق واریز بانک ملت',
    entityId: 'JV-1404-0927',
    category: 'invoice',
  },
  {
    id: 'aud-3',
    timestamp: '۱۴۰۴/۰۹/۲۵ · ۰۹:۴۵',
    actorRole: 'warehouse',
    actorLabel: 'انباردار',
    action: 'ثبت رسید لایه جدید گرانول پلی‌اتیلن',
    entityId: 'SKU-RM-104',
    category: 'inventory',
  },
];

export const SAMPLE_BANK_CSV = `تاریخ,شرح تراکنش,شماره پیگیری,مبلغ (ریال),نوع
1404/09/28,واریز ساتنا شرکت پخش پارس نوین بابت INV-4412,REF-99104,148500000,CR
1404/09/29,پرداخت پایا مجتمع صنعتی کاوه BILL-8821,REF-99108,85000000,DR
1404/09/29,واریز علی‌الحساب گروه بازرگانی سپهر,REF-99112,210000000,CR
1404/09/29,کارمزد خدمات انتقال وجه بانکی,REF-99115,450000,DR`;

export function parseBankStatementCsv(csvText: string): BankTransaction[] {
  const rawLines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const transactions: BankTransaction[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const row = rawLines[i];
    const parts = row.split(',').map((p) => p.trim().replace(/^"|"$/g, ''));
    if (parts.length < 4) continue;

    // Skip header row if detected
    const maybeAmount = parseNumericInput(parts[3]);
    if (i === 0 && maybeAmount <= 0) continue;
    if (maybeAmount <= 0) continue;

    const dirRaw = toAsciiDigits(parts[4] ?? 'CR').toUpperCase();
    const direction: 'CR' | 'DR' =
      dirRaw.includes('DR') || dirRaw.includes('برداشت') || dirRaw.includes('بدهکار') ? 'DR' : 'CR';

    transactions.push({
      id: `bnk-${i + 1}`,
      date: toPersianDigits(parts[0] || '۱۴۰۴/۰۹/۲۹'),
      description: parts[1] || 'تراکنش بانکی',
      reference: parts[2] || `REF-${1000 + i}`,
      amount: maybeAmount,
      direction,
    });
  }

  return transactions;
}

export function matchBankTransactions(
  transactions: BankTransaction[],
  invoices: InvoiceItem[]
): ReconcileMatch[] {
  const usedInvoiceIds = new Set<string>();

  return transactions.map((tx) => {
    const expectedType: 'ar' | 'ap' = tx.direction === 'CR' ? 'ar' : 'ap';
    const candidates = invoices.filter(
      (inv) =>
        inv.status !== 'settled' &&
        !usedInvoiceIds.has(inv.id) &&
        inv.type === expectedType
    );

    const exactMatch = candidates.find(
      (inv) =>
        (tx.description.toUpperCase().includes(inv.docNumber.toUpperCase()) ||
          tx.description.includes(inv.counterparty)) &&
        Math.abs(inv.amount - tx.amount) <= 1000
    );

    if (exactMatch) {
      usedInvoiceIds.add(exactMatch.id);
      return { transaction: tx, matchedInvoice: exactMatch, confidence: 'exact' };
    }

    const amountMatch = candidates.find((inv) => Math.abs(inv.amount - tx.amount) <= 1000);
    if (amountMatch) {
      usedInvoiceIds.add(amountMatch.id);
      return { transaction: tx, matchedInvoice: amountMatch, confidence: 'amount' };
    }

    return { transaction: tx, matchedInvoice: null, confidence: 'unmatched' };
  });
}

export function buildClosingJournalEntry(
  fiscalYear: string,
  revenueTotal = 942_000_000,
  expenseTotal = 586_500_000
): JournalEntry {
  const netProfit = Math.max(0, revenueTotal - expenseTotal);
  const totalBalance = Math.max(revenueTotal, expenseTotal + netProfit);
  const yearAscii = toAsciiDigits(fiscalYear).replace(/\D/g, '') || '1404';

  return {
    id: `JV-${yearAscii}-CLOSE`,
    date: `${toPersianDigits(yearAscii)}/۱۲/۲۹`,
    description: `سند بستن حساب‌های موقت و انتقال سود دوره به انباشته (${toPersianDigits(yearAscii)})`,
    debit: totalBalance,
    credit: totalBalance,
    status: 'posted',
    costCenter: 'hq',
    lines: [
      {
        accountCode: '۶۰۱۰۱',
        accountTitle: 'بستن حساب فروش و درآمدها',
        amount: `+${formatMillionsLtr(revenueTotal)}`,
        side: 'BD',
        costCenter: 'hq',
      },
      {
        accountCode: '۷۰۱۰۱',
        accountTitle: 'بستن بهای تمام‌شده و هزینه‌ها',
        amount: `-${formatMillionsLtr(expenseTotal)}`,
        side: 'BS',
        costCenter: 'hq',
      },
      {
        accountCode: '۵۰۲۰۱',
        accountTitle: 'خلاصه سود و زیان / سود انباشته',
        amount: `-${formatMillionsLtr(netProfit)}`,
        side: 'BS',
        costCenter: 'hq',
      },
    ],
  };
}

export function filterAccountActivity(
  journals: JournalEntry[],
  accountCodeOrPrefix: string
): { journal: JournalEntry; line: JournalLine }[] {
  const digitsOnly = toAsciiDigits(accountCodeOrPrefix).replace(/\D/g, '');
  if (!digitsOnly) return [];

  // Match either exact 5-digit code OR 3-digit GL family prefix (e.g. GL-10100 -> 101 / 102 cash)
  const prefix3 = digitsOnly.slice(0, 3);
  const matches: { journal: JournalEntry; line: JournalLine }[] = [];

  for (const journal of journals) {
    for (const line of journal.lines) {
      const lineDigits = toAsciiDigits(line.accountCode).replace(/\D/g, '');
      const isCashFamily =
        prefix3 === '101' && (lineDigits.startsWith('101') || lineDigits.startsWith('102'));
      const isExpenseFamily =
        prefix3 === '701' && (lineDigits.startsWith('701') || lineDigits.startsWith('80'));
      const isLiabilityFamily =
        prefix3 === '301' && (lineDigits.startsWith('301') || lineDigits.startsWith('302') || lineDigits.startsWith('304'));

      if (
        lineDigits === digitsOnly ||
        lineDigits.startsWith(prefix3) ||
        isCashFamily ||
        isExpenseFamily ||
        isLiabilityFamily
      ) {
        matches.push({ journal, line });
      }
    }
  }

  return matches;
}

export function computeCostCenterSummary(
  journals: JournalEntry[]
): {
  id: CostCenter;
  label: string;
  code: string;
  revenue: number;
  expense: number;
  marginPct: number;
  journalCount: number;
}[] {
  return COST_CENTERS.map((cc) => {
    const matching = journals.filter((journal) => journal.status === 'posted' && journal.costCenter === cc.id);
    let revenue = 0;
    let expense = 0;
    for (const journal of matching) {
      for (const line of journal.lines ?? []) {
        const code = toAsciiDigits(line.accountCode).replace(/[^0-9]/g, '');
        const amountText = toAsciiDigits(line.amount).replace(/[٬,،\s]/g, '').replace(/[−–]/g, '-');
        const multiplier = /m$/i.test(amountText) ? 1_000_000 : /k$/i.test(amountText) ? 1_000 : 1;
        const amount = Math.abs(Number(amountText.replace(/[mMkK]$/, ''))) * multiplier;
        if (!Number.isFinite(amount)) continue;
        if (code.startsWith('6')) revenue += line.side === 'BS' ? amount : -amount;
        if (code.startsWith('7') || code.startsWith('8')) expense += line.side === 'BD' ? amount : -amount;
      }
    }
    revenue = Math.max(0, revenue);
    expense = Math.max(0, expense);
    const marginPct = revenue > 0 ? Math.round(((revenue - expense) / revenue) * 1000) / 10 : 0;
    return {
      id: cc.id,
      label: cc.label,
      code: cc.code,
      revenue,
      expense,
      marginPct,
      journalCount: matching.length,
    };
  });
}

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

export const REPORTS_12MONTH_ANALYTICS: MonthlyAnalyticsPoint[] = [
  { month: 'فروردین', short: 'فرو', revenueM: 96, expenseM: 64, netM: 32, revH: 'h-12', expH: 'h-8', info: 'فروردین: درآمد ۹۶M · هزینه ۶۴M · سود +۳۲M' },
  { month: 'اردیبهشت', short: 'ارد', revenueM: 112, expenseM: 71, netM: 41, revH: 'h-14', expH: 'h-9', info: 'اردیبهشت: درآمد ۱۱۲M · هزینه ۷۱M · سود +۴۱M' },
  { month: 'خرداد', short: 'خرد', revenueM: 118, expenseM: 76, netM: 42, revH: 'h-15', expH: 'h-10', info: 'خرداد: درآمد ۱۱۸M · هزینه ۷۶M · سود +۴۲M' },
  { month: 'تیر', short: 'تیر', revenueM: 124, expenseM: 78, netM: 46, revH: 'h-16', expH: 'h-10', info: 'تیر: درآمد ۱۲۴M · هزینه ۷۸M · سود +۴۶M' },
  { month: 'مرداد', short: 'مرد', revenueM: 148, expenseM: 90, netM: 58, revH: 'h-20', expH: 'h-12', info: 'مرداد: درآمد ۱۴۸M · هزینه ۹۰M · سود +۵۸M' },
  { month: 'شهریور', short: 'شهر', revenueM: 172, expenseM: 104, netM: 68, revH: 'h-24', expH: 'h-14', info: 'شهریور: درآمد ۱۷۲M · هزینه ۱۰۴M · سود +۶۸M' },
  { month: 'مهر', short: 'مهر', revenueM: 152, expenseM: 102, netM: 50, revH: 'h-20', expH: 'h-14', info: 'مهر: درآمد ۱۵۲M · هزینه ۱۰۲M · سود +۵۰M' },
  { month: 'آبان', short: 'آبان', revenueM: 168, expenseM: 111, netM: 57, revH: 'h-24', expH: 'h-16', info: 'آبان: درآمد ۱۶۸M · هزینه ۱۱۱M · سود +۵۷M' },
  { month: 'آذر', short: 'آذر', revenueM: 178, expenseM: 101.5, netM: 76.5, revH: 'h-28', expH: 'h-16', info: 'آذر: درآمد ۱۷۸M · هزینه ۱۰۱.۵M · سود +۷۶.۵M' },
  { month: 'دی (پیش‌بینی)', short: 'دی', revenueM: 184, expenseM: 105, netM: 79, revH: 'h-28', expH: 'h-16', info: 'دی (پیش‌بینی): درآمد ۱۸۴M · هزینه ۱۰۵M · سود +۷۹M' },
  { month: 'بهمن (پیش‌بینی)', short: 'بهم', revenueM: 192, expenseM: 108, netM: 84, revH: 'h-28', expH: 'h-16', info: 'بهمن (پیش‌بینی): درآمد ۱۹۲M · هزینه ۱۰۸M · سود +۸۴M' },
  { month: 'اسفند (پیش‌بینی)', short: 'اسف', revenueM: 210, expenseM: 118, netM: 92, revH: 'h-32', expH: 'h-20', info: 'اسفند (پیش‌بینی): درآمد ۲۱۰M · هزینه ۱۱۸M · سود +۹۲M' },
];

export function matchesSearchQuery(text: string, query: string): boolean {
  const normalizedQuery = toAsciiDigits(query).trim().toLowerCase();
  if (!normalizedQuery) return true;
  const normalizedText = toAsciiDigits(text).toLowerCase();
  return normalizedText.includes(normalizedQuery);
}

function normalizeJalaliDate(value: string): [number, number, number] | null {
  const normalized = value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
  const match = normalized.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const [, year, month, day] = match;
  const parts = [Number(year), Number(month), Number(day)] as [number, number, number];
  if (parts[1] < 1 || parts[1] > 12 || parts[2] < 1 || parts[2] > 31) return null;
  return parts;
}

function jalaliToUtcDate(year: number, month: number, day: number): number {
  let jy = year + 1595;
  let days = -355668 + 365 * jy + Math.floor(jy / 33) * 8 +
    Math.floor(((jy % 33) + 3) / 4) + day +
    (month < 7 ? (month - 1) * 31 : (month - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days += 1;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const leap = gy % 4 === 0 && (gy % 100 !== 0 || gy % 400 === 0);
  const monthDays = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  while (gm <= 12 && gd > monthDays[gm]) {
    gd -= monthDays[gm];
    gm += 1;
  }
  return Date.UTC(gy, gm - 1, gd);
}

function currentJalaliDate(): string {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}/${get('month')}/${get('day')}`;
}

export function computeAgingBreakdown(invoices: InvoiceItem[], asOfJalaliDate = currentJalaliDate()): {
  buckets: AgingBucket[];
  totalOpenAr: number;
  overduePct: number;
} {
  const asOf = normalizeJalaliDate(asOfJalaliDate);
  if (!asOf) throw new Error('تاریخ مبنای گزارش سنی مطالبات معتبر نیست.');
  const asOfUtc = jalaliToUtcDate(...asOf);
  const bucketDefinitions = [
    { id: '0-30' as const, label: '۰-۳۰ روز', rangeLabel: 'جاری و در موعد', toneClass: 'text-positive-text', bgClass: 'bg-success', note: 'مطالبات جاری یا با تأخیر حداکثر ۳۰ روز' },
    { id: '31-60' as const, label: '۳۱-۶۰ روز', rangeLabel: 'در جریان پیگیری', toneClass: 'text-tertiary', bgClass: 'bg-tertiary', note: 'مطالبات با تأخیر ۳۱ تا ۶۰ روز' },
    { id: '61-90' as const, label: '۶۱-۹۰ روز', rangeLabel: 'نیازمند یادآوری', toneClass: 'text-warning', bgClass: 'bg-warning', note: 'مطالبات با تأخیر ۶۱ تا ۹۰ روز' },
    { id: '90+' as const, label: 'بیش از ۹۰ روز', rangeLabel: 'معوق و مشکوک‌الوصول', toneClass: 'text-primary', bgClass: 'bg-primary', note: 'مطالبات با تأخیر بیش از ۹۰ روز' },
  ];
  const amounts = [0, 0, 0, 0];
  const openReceivables = invoices.filter((invoice) => invoice.type === 'ar' && invoice.status !== 'settled');
  for (const invoice of openReceivables) {
    const due = normalizeJalaliDate(invoice.dueDate);
    const ageDays = due ? Math.floor((asOfUtc - jalaliToUtcDate(...due)) / 86_400_000) : 0;
    const bucketIndex = ageDays <= 30 ? 0 : ageDays <= 60 ? 1 : ageDays <= 90 ? 2 : 3;
    amounts[bucketIndex] += invoice.amount;
  }
  const totalOpenAr = openReceivables.reduce((sum, invoice) => sum + invoice.amount, 0);
  const buckets: AgingBucket[] = bucketDefinitions.map((definition, index) => ({
    ...definition,
    amount: amounts[index],
    pct: totalOpenAr > 0 ? Math.round(amounts[index] / totalOpenAr * 100) : 0,
  }));
  const overdueAmount = amounts.slice(1).reduce((sum, amount) => sum + amount, 0);
  return {
    buckets,
    totalOpenAr,
    overduePct: totalOpenAr > 0 ? Math.round(overdueAmount / totalOpenAr * 100) : 0,
  };
}

export function computeRoleOverviewInsights(
  role: UserRoleId,
  journals: JournalEntry[],
  invoices: InvoiceItem[],
  batches: FifoBatch[],
  fiscalClosed = false
): RoleInsightData {
  const draftCount = journals.filter((j) => j.status === 'draft').length;
  const openInvoicesCount = invoices.filter((i) => i.status !== 'settled').length;
  const totalFifoValue = batches.reduce((s, b) => s + b.qtyRemaining * b.unitCost, 0);
  const customsBatches = batches.filter((b) => b.status === 'in_customs').length;
  const reorderBatches = batches.filter((b) => b.status === 'reorder' || (b.qtyRemaining > 0 && b.qtyRemaining < 100)).length;

  if (role === 'warehouse') {
    return {
      roleId: 'warehouse',
      headline: 'میزکار اولویت انباردار و ترخیص گمرک',
      subtitle: 'تمرکز بر گردش لایه‌های FIFO، کالاهای در نقطه سفارش و محموله‌های اسکله',
      focusKpis: [
        {
          label: 'ارزش موجودی FIFO',
          value: formatMillionsLtr(totalFifoValue),
          toneClass: 'text-positive-text',
        },
        {
          label: 'کالا در نقطه سفارش',
          value: `${toPersianDigits(reorderBatches)} قلم`,
          toneClass: 'text-warning',
        },
        {
          label: 'محموله در گمرک',
          value: `${toPersianDigits(customsBatches)} پارت`,
          toneClass: 'text-tertiary',
        },
      ],
      primaryCtaLabel: 'مدیریت انبار FIFO',
      primaryModule: 'inventory',
      secondaryCtaLabel: 'پیگیری اقلام گمرکی',
      secondaryAction: 'inventory_customs',
    };
  }

  if (role === 'manager') {
    return {
      roleId: 'manager',
      headline: 'میزکار تصمیم‌گیری مدیر مالی',
      subtitle: 'پایش اسناد منتظر تایید، حاشیه سود خالص و آمادگی بستن حساب‌های سال مالی',
      focusKpis: [
        {
          label: 'سند منتظر تایید',
          value: `${toPersianDigits(draftCount)} سند`,
          toneClass: draftCount > 0 ? 'text-primary' : 'text-positive-text',
        },
        {
          label: 'حاشیه سود عملیاتی',
          value: '۳۷.۷٪',
          toneClass: 'text-positive-text',
        },
        {
          label: 'بستن سال مالی',
          value: fiscalClosed ? 'بسته شد' : 'آماده تایید',
          toneClass: fiscalClosed ? 'text-positive-text' : 'text-tertiary',
        },
      ],
      primaryCtaLabel: 'تایید و گزارش‌های مالی',
      primaryModule: 'reports',
      secondaryCtaLabel: 'مشاهده اسناد پیش‌نویس',
      secondaryAction: 'reports',
    };
  }

  return {
    roleId: 'accountant',
    headline: 'میزکار عملیات حسابدار ارشد',
    subtitle: 'ثبت روزانه اسناد متوازن، مغایرت‌گیری بانکی CSV و پایش سامانه مودیان',
    focusKpis: [
      {
        label: 'فاکتورهای باز وصول',
        value: `${toPersianDigits(openInvoicesCount)} فقره`,
        toneClass: 'text-primary',
      },
      {
        label: 'اسناد ثبت‌شده فعال',
        value: `${toPersianDigits(journals.length)} سند`,
        toneClass: 'text-tertiary',
      },
      {
        label: 'تراز آزمایشی کل',
        value: 'متوازن',
        toneClass: 'text-positive-text',
      },
    ],
    primaryCtaLabel: 'دفتر کل و اسناد',
    primaryModule: 'ledger',
    secondaryCtaLabel: 'تطبیق بانکی CSV',
    secondaryAction: 'reconcile',
  };
}

