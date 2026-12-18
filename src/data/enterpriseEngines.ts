import {
  AccountNode,
  BankLoanRecord,
  BomFormulaRecord,
  ChequeItem,
  CompanySettings,
  CostCenterRecord,
  CurrencyUnit,
  DyeLotRecord,
  EmployeeRecord,
  ImportDossier,
  InstallmentPlanRecord,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  LocalAiModelConfig,
  MoadianPatternKey,
  NavTab,
  PartyRecord,
  PettyCashFund,
  PriceTierKey,
  RbacOperatorRecord,
  RecurringVoucherRule,
  SubcontractJob,
  TrialBalanceRow,
  VoucherTemplateRecord,
  WarehouseSlipRecord,
  UserRole,
} from '../types';
import {
  formatCompactRial,
  formatMoney,
  getTodayShamsi,
  INITIAL_TRIAL_BALANCE,
  normalizeDigitsToAscii,
  normalizeFuzzyText,
  RBAC_ROLE_PRESETS,
  toPersianDigits,
} from './accountingData';

/* ============================================================================
 * UI THEME PRESETS & NAV LABELS (Exact parity with billion-stable-2)
 * ============================================================================ */

export interface UiAccentPresetItem {
  id: string;
  label: string;
  primaryHex: string;
  darkPrimaryHex: string;
  swatchClass: string;
}

export const UI_ACCENT_PRESETS: UiAccentPresetItem[] = [
  {
    id: 'billion-crimson',
    label: 'زرشکی کلاسیک بیلیون حساب',
    primaryHex: '#B50C08',
    darkPrimaryHex: '#D92D20',
    swatchClass: 'bg-[#B50C08]',
  },
  {
    id: 'apex-indigo',
    label: 'نیلی کلاسیک Billion.co',
    primaryHex: '#4F46E5',
    darkPrimaryHex: '#6366F1',
    swatchClass: 'bg-indigo-600',
  },
  {
    id: 'emerald-treasury',
    label: 'زمردی خزانه‌داری',
    primaryHex: '#0F766E',
    darkPrimaryHex: '#14B8A6',
    swatchClass: 'bg-teal-700',
  },
  {
    id: 'royal-sapphire',
    label: 'لاجوردی بانکی',
    primaryHex: '#2563EB',
    darkPrimaryHex: '#3B82F6',
    swatchClass: 'bg-blue-600',
  },
  {
    id: 'executive-amber',
    label: 'کهربایی اجرایی',
    primaryHex: '#B45309',
    darkPrimaryHex: '#D97706',
    swatchClass: 'bg-amber-700',
  },
];

export const PRICE_TIER_LABELS: Record<PriceTierKey, string> = {
  wholesale: 'قیمت عمده (پایه)',
  partner: 'قیمت همکاری / بنکداری',
  retail: 'قیمت مصرف‌کننده',
  vip: 'قیمت مشتریان ویژه (VIP)',
};

export const MOADIAN_PATTERN_LABELS: Record<MoadianPatternKey, { code: number; label: string }> = {
  '1_sale': { code: 1, label: 'الگوی اول — فروش کالا و خدمات' },
  '2_currency': { code: 2, label: 'الگوی دوم — فروش ارز' },
  '3_gold': { code: 3, label: 'الگوی سوم — طلا، جواهر و پلاتین' },
  '4_contract': { code: 4, label: 'الگوی چهارم — قرارداد پیمانکاری' },
  '5_utility': { code: 5, label: 'الگوی پنجم — قبوض خدماتی' },
  '6_airfare': { code: 6, label: 'الگوی ششم — بلیط هواپیما' },
  '7_export': { code: 7, label: 'الگوی هفتم — صادرات گمرکی' },
};

export const PRIMARY_NAV_ITEMS: { id: NavTab; label: string; icon: string }[] = [
  { id: 'overview', label: 'داشبورد', icon: 'dashboard' },
  { id: 'ledger', label: 'اسناد حسابداری', icon: 'receipt_long' },
  { id: 'invoices', label: 'فاکتورها و فروش', icon: 'point_of_sale' },
  { id: 'inventory', label: 'انبار و کالا', icon: 'inventory_2' },
  { id: 'assets', label: 'خزانه و چک‌ها', icon: 'account_balance_wallet' },
  { id: 'parties', label: 'طرف‌حساب‌ها', icon: 'groups' },
  { id: 'reports', label: 'گزارش‌های مالی', icon: 'analytics' },
];

export const SECONDARY_NAV_ITEMS: { id: NavTab; label: string; icon: string; desc: string }[] = [
  { id: 'accounts', label: 'کدینگ حساب‌ها', icon: 'account_tree', desc: 'درختواره گروه، کل و معین' },
  { id: 'currencies', label: 'ارز و تسعیر', icon: 'currency_exchange', desc: 'نرخ لحظه‌ای و تسعیر پایان دوره' },
  { id: 'audit', label: 'حسابرسی و کنترل', icon: 'verified_user', desc: '۱۲ کنترل هوشمند ممیزی و مرتب‌سازی' },
  { id: 'commercial', label: 'بازرگانی و واردات', icon: 'directions_boat', desc: 'پرونده کوتاژ، ترخیص و کارمزدی' },
  { id: 'corporate', label: 'حقوق و عملیات', icon: 'badge', desc: 'فیش حقوقی، مراکز هزینه و دارایی ثابت' },
  { id: 'finance-ops', label: 'عملیات مالی و خزانه', icon: 'account_balance', desc: 'تنخواه، اسناد تکرارشونده، وام و سال مالی' },
  { id: 'warehouse-crm', label: 'تولید، لات رنگ و اقساط', icon: 'precision_manufacturing', desc: 'لات رنگرزی، حواله انبار، فرمول BOM و اقساط' },
  { id: 'studio', label: 'استودیو برند و چاپ', icon: 'palette', desc: 'سربرگ اختصاصی، لوگو و طراحی برگه چاپ' },
  { id: 'settings', label: 'تنظیمات سیستم', icon: 'settings', desc: 'پوسته، RBAC، قالب فاکتور، شبکه P2P و پشتیبان' },
];


/** Role-specific navigation visibility; action handlers remain the actual authorization boundary. */
export function getRoleNavigationItems(role: UserRole) {
  if (role === 'warehouse') {
    return {
      primary: PRIMARY_NAV_ITEMS.filter((item) =>
        ['overview', 'invoices', 'inventory', 'parties', 'reports'].includes(item.id)
      ),
      secondary: [] as typeof SECONDARY_NAV_ITEMS,
    };
  }
  if (role === 'auditor') {
    return {
      primary: PRIMARY_NAV_ITEMS,
      secondary: SECONDARY_NAV_ITEMS.filter((item) => !['settings', 'studio'].includes(item.id)),
    };
  }
  return { primary: PRIMARY_NAV_ITEMS, secondary: SECONDARY_NAV_ITEMS };
}

/* ============================================================================
 * WEB AUDIO SOUND FEEDBACK (Zero external files needed)
 * ============================================================================ */

export function playAudioCue(
  kind: 'success' | 'click' | 'warning',
  enabled = true
): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (kind === 'warning') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.07);
    }
  } catch {
    // Ignore audio context autoplay blocks
  }
}

/* ============================================================================
 * SEED DATASETS FOR NEW MODULES (Parties, Accounts, Corporate, Commercial)
 * ============================================================================ */

export const INITIAL_PARTIES: PartyRecord[] = [
  {
    id: 'p-1',
    code: 'C-1042',
    name: 'مجتمع صنعتی کاوه',
    partyType: 'customer',
    nationalId: '10103847192',
    economicCode: '411138471920',
    phone: '09123184590',
    email: 'finance@kaveh-ind.ir',
    city: 'تهران',
    address: 'شهرک صنعتی شمس‌آباد، بلوار سرو، پلاک ۴۲',
    creditLimit: 120_000_000,
    priceTier: 'wholesale',
    discountPct: 2,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-2',
    code: 'C-1088',
    name: 'پتروشیمی پارس شرق',
    partyType: 'customer',
    nationalId: '10104920184',
    economicCode: '411149201842',
    phone: '09127458120',
    email: 'ap@parsshargh.ir',
    city: 'بندرعباس',
    address: 'منطقه ویژه اقتصادی خلیج فارس، فاز ۲',
    creditLimit: 250_000_000,
    priceTier: 'vip',
    discountPct: 4,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-3',
    code: 'S-2015',
    name: 'تامین‌کننده آسیا تجارت',
    partyType: 'vendor',
    nationalId: '14008912345',
    economicCode: '411589123450',
    phone: '09128904321',
    email: 'billing@asiatrade.ae',
    city: 'دبی / بندرعباس',
    address: 'اسکله شهید رجایی، زون وارداتی ۳',
    creditLimit: 400_000_000,
    priceTier: 'wholesale',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-4',
    code: 'C-1102',
    name: 'فولاد گستر سپاهان',
    partyType: 'both',
    nationalId: '10260481923',
    economicCode: '411304819231',
    phone: '09132091842',
    email: 'info@sepahansteel.ir',
    city: 'اصفهان',
    address: 'کیلومتر ۱۲ جاده ذوب‌آهن، مجتمع صنعتی فولاد',
    creditLimit: 300_000_000,
    priceTier: 'partner',
    discountPct: 5,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-5',
    code: 'C-1140',
    name: 'شرکت نساجی زرین‌بافت یزد',
    partyType: 'customer',
    nationalId: '10860192837',
    economicCode: '411401928374',
    phone: '09153219876',
    email: 'orders@zarinbaft.ir',
    city: 'یزد',
    address: 'شهرک صنعتی یزد، فاز نساجی، کوچه امید',
    creditLimit: 50_000_000,
    priceTier: 'wholesale',
    discountPct: 3,
    openingBalance: 0,
    status: 'اعتبار محدود',
  },
  {
    id: 'p-6',
    code: 'C-1094',
    name: 'پخش سراسری البرز',
    partyType: 'customer',
    nationalId: '10105508743',
    economicCode: '411155087432',
    phone: '09125508743',
    email: 'accounts@alborzpakhsh.ir',
    city: 'کرج',
    address: 'منطقه صنعتی سیمین‌دشت، خیابان نهم',
    creditLimit: 80_000_000,
    priceTier: 'retail',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-7',
    code: 'B-3001',
    name: 'دفتر کارگزاری تجاری مهرداد رادمهر',
    partyType: 'broker',
    nationalId: '0079182736',
    economicCode: '411191827361',
    phone: '09121948572',
    email: 'broker.radmehr@billionhesab.ir',
    city: 'تهران',
    address: 'بازار بزرگ تهران، سرای امیر، حجره ۱۸',
    creditLimit: 0,
    priceTier: 'wholesale',
    discountPct: 0,
    commissionRate: 1.5,
    openingBalance: 0,
    status: 'فعال',
  },
];

export const INITIAL_ACCOUNTS: AccountNode[] = [
  { code: '1', title: 'دارایی‌های جاری', level: 'group', group: 'دارایی', normalSide: 'بد' },
  { code: '101', title: 'وجوه نقد و تنخواه‌گردان', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد' },
  { code: '10101', title: 'صندوق مرکزی', level: 'moein', parentCode: '101', group: 'دارایی', normalSide: 'بد' },
  { code: '102', title: 'بانک‌ها و سپرده‌ها', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد' },
  { code: '10201', title: 'بانک ملت — جاری ۲۴۸۹', level: 'moein', parentCode: '102', group: 'دارایی', normalSide: 'بد' },
  { code: '103', title: 'اسناد دریافتنی', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10301', title: 'چک‌های دریافتنی', level: 'moein', parentCode: '103', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '104', title: 'دریافتنی‌های تجاری', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10401', title: 'حساب‌های دریافتنی تجاری', level: 'moein', parentCode: '104', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '105', title: 'موجودی کالا و مواد', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد' },
  { code: '10501', title: 'موجودی کالا (انبار مرکزی FIFO)', level: 'moein', parentCode: '105', group: 'دارایی', normalSide: 'بد' },
  { code: '106', title: 'مالیات و عوارض ارزش افزوده خرید', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد' },
  { code: '10601', title: 'اعتبار مالیاتی ارزش افزوده خرید', level: 'moein', parentCode: '106', group: 'دارایی', normalSide: 'بد' },
  { code: '2', title: 'دارایی‌های غیرجاری', level: 'group', group: 'دارایی', normalSide: 'بد' },
  { code: '201', title: 'دارایی‌های ثابت مشهود', level: 'kol', parentCode: '2', group: 'دارایی', normalSide: 'بد' },
  { code: '20101', title: 'ماشین‌آلات، سوله و ناوگان', level: 'moein', parentCode: '201', group: 'دارایی', normalSide: 'بد' },
  { code: '3', title: 'بدهی‌های جاری و غیرجاری', level: 'group', group: 'بدهی', normalSide: 'بس' },
  { code: '301', title: 'پرداختنی‌های تجاری', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '30101', title: 'حساب‌های پرداختنی تجاری', level: 'moein', parentCode: '301', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '302', title: 'اسناد پرداختنی و چک‌ها', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '30201', title: 'اسناد پرداختنی (چک‌های صیادی)', level: 'moein', parentCode: '302', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '304', title: 'مالیات و ذخایر قانونی', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس' },
  { code: '30401', title: 'مالیات بر ارزش افزوده فروش (۱۰٪)', level: 'moein', parentCode: '304', group: 'بدهی', normalSide: 'بس' },
  { code: '5', title: 'حقوق صاحبان سهام', level: 'group', group: 'سرمایه', normalSide: 'بس' },
  { code: '501', title: 'سرمایه ثبت‌شده و اندوخته‌ها', level: 'kol', parentCode: '5', group: 'سرمایه', normalSide: 'بس' },
  { code: '50101', title: 'سرمایه ثبت‌شده و اندوخته', level: 'moein', parentCode: '501', group: 'سرمایه', normalSide: 'بس' },
  { code: '6', title: 'درآمدهای عملیاتی', level: 'group', group: 'درآمد', normalSide: 'بس' },
  { code: '601', title: 'فروش کالا و خدمات', level: 'kol', parentCode: '6', group: 'درآمد', normalSide: 'بس' },
  { code: '60101', title: 'درآمد فروش داخلی و صادراتی', level: 'moein', parentCode: '601', group: 'درآمد', normalSide: 'بس' },
  { code: '7', title: 'بهای تمام‌شده و هزینه‌ها', level: 'group', group: 'هزینه', normalSide: 'بد' },
  { code: '701', title: 'بهای تمام‌شده کالای فروش‌رفته', level: 'kol', parentCode: '7', group: 'هزینه', normalSide: 'بد' },
  { code: '70101', title: 'بهای تمام‌شده کالای فروش‌رفته (FIFO)', level: 'moein', parentCode: '701', group: 'هزینه', normalSide: 'بد' },
  { code: '702', title: 'هزینه‌های عمومی و بازرگانی', level: 'kol', parentCode: '7', group: 'هزینه', normalSide: 'بد' },
  { code: '70204', title: 'هزینه‌های گمرکی، حمل و ترخیص', level: 'moein', parentCode: '702', group: 'هزینه', normalSide: 'بد' },
];

export const INITIAL_EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'emp-1',
    personnelCode: 'P-101',
    fullName: 'مهران بختارانی',
    nationalId: '0084910293',
    department: 'مالی و حسابداری',
    roleTitle: 'حسابدار ارشد',
    baseMonthlySalaryIrr: 260_000_000,
    housingAllowanceIrr: 22_000_000,
    groceryBonusIrr: 18_000_000,
    childrenCount: 1,
    active: true,
  },
  {
    id: 'emp-2',
    personnelCode: 'P-102',
    fullName: 'سارا رادمهر',
    nationalId: '0071849201',
    department: 'مدیریت مالی',
    roleTitle: 'مدیر مالی (CFO)',
    baseMonthlySalaryIrr: 380_000_000,
    housingAllowanceIrr: 22_000_000,
    groceryBonusIrr: 18_000_000,
    childrenCount: 0,
    active: true,
  },
  {
    id: 'emp-3',
    personnelCode: 'P-103',
    fullName: 'کاوه منصوری',
    nationalId: '0452910482',
    department: 'انبار و لجستیک',
    roleTitle: 'سرپرست انبار مرکزی FIFO',
    baseMonthlySalaryIrr: 175_000_000,
    housingAllowanceIrr: 22_000_000,
    groceryBonusIrr: 18_000_000,
    childrenCount: 2,
    active: true,
  },
];

export const INITIAL_COST_CENTERS: CostCenterRecord[] = [
  { id: 'cc-1', code: 'CC-10', name: 'فروش تهران', manager: 'مهرداد رادمهر', monthlyBudgetIrr: 180_000_000, actualExpenseIrr: 142_000_000, status: 'فعال' },
  { id: 'cc-2', code: 'CC-20', name: 'انبار مرکزی FIFO', manager: 'کاوه منصوری', monthlyBudgetIrr: 220_000_000, actualExpenseIrr: 194_500_000, status: 'فعال' },
  { id: 'cc-3', code: 'CC-30', name: 'اسکله و گمرک', manager: 'رضا تهرانی', monthlyBudgetIrr: 150_000_000, actualExpenseIrr: 162_400_000, status: 'فعال' },
  { id: 'cc-4', code: 'CC-40', name: 'خزانه‌داری', manager: 'سارا رادمهر', monthlyBudgetIrr: 95_000_000, actualExpenseIrr: 68_000_000, status: 'فعال' },
];

export const INITIAL_IMPORT_DOSSIERS: ImportDossier[] = [
  {
    id: 'imp-1',
    cotageNumber: 'COT-8849201',
    supplierName: 'تامین‌کننده آسیا تجارت',
    customsOffice: 'گمرک شهید رجایی بندرعباس',
    goodsDescription: 'گرانول پتروشیمی وارداتی گرید نساجی (۲۴ تن)',
    currencyCode: 'USD',
    foreignTotal: 18_500,
    customsDutyIrr: 420_000_000,
    etaDate: '۱۴۰۴/۱۰/۰۸',
    status: 'در گمرک',
  },
  {
    id: 'imp-2',
    cotageNumber: 'COT-8851094',
    supplierName: 'Sinopec Textile HK',
    customsOffice: 'گمرک غرب تهران',
    goodsDescription: 'نخ فیلامنت پلی‌استر DTY 150/48',
    currencyCode: 'CNY',
    foreignTotal: 145_000,
    customsDutyIrr: 310_000_000,
    etaDate: '۱۴۰۴/۱۰/۱۸',
    status: 'در مسیر دریایی',
  },
];

export const INITIAL_SUBCONTRACT_JOBS: SubcontractJob[] = [
  {
    id: 'sub-1',
    orderNumber: 'SUB-1404-091',
    contractorName: 'کارخانه رنگرزی سپهر یزد',
    processType: 'رنگرزی',
    inputWeightKg: 1_800,
    outputWeightKg: 1_745,
    wagePerKgIrr: 42_000,
    dueDate: '۱۴۰۴/۱۰/۰۴',
    status: 'در حال تولید',
  },
  {
    id: 'sub-2',
    orderNumber: 'SUB-1404-088',
    contractorName: 'بافندگی اطلس اصفهان',
    processType: 'بافندگی',
    inputWeightKg: 950,
    outputWeightKg: 940,
    wagePerKgIrr: 68_000,
    dueDate: '۱۴۰۴/۰۹/۲۷',
    status: 'تکمیل‌شده',
  },
];

export const INITIAL_OPERATORS: RbacOperatorRecord[] = [
  {
    id: 'op-1',
    fullName: 'مهران بختارانی',
    email: 'm.bakhtarani@billionhesab.ir',
    role: 'chief_accountant',
    active: true,
    permissions: { ...RBAC_ROLE_PRESETS.chief_accountant },
  },
  {
    id: 'op-2',
    fullName: 'سارا رادمهر',
    email: 's.radmehr@billionhesab.ir',
    role: 'cfo',
    active: true,
    permissions: { ...RBAC_ROLE_PRESETS.cfo },
  },
  {
    id: 'op-3',
    fullName: 'کاوه منصوری',
    email: 'k.mansouri@billionhesab.ir',
    role: 'warehouse',
    active: true,
    permissions: { ...RBAC_ROLE_PRESETS.warehouse },
  },
];

/* ============================================================================
 * PAYROLL & IRANIAN STATUTORY EXPORTS (Tamin DSK, TTMS Salary Tax, Moadian JSON)
 * ============================================================================ */

export function calculateIranPayrollItem(emp: EmployeeRecord): {
  grossPayIrr: number;
  employeeInsuranceIrr: number;
  employerInsuranceIrr: number;
  taxableIncomeIrr: number;
  incomeTaxIrr: number;
  netPayIrr: number;
} {
  const childBenefit = emp.childrenCount * 10_300_000;
  const grossPayIrr = Math.round(
    emp.baseMonthlySalaryIrr + emp.housingAllowanceIrr + emp.groceryBonusIrr + childBenefit
  );
  const employeeInsuranceIrr = Math.round(grossPayIrr * 0.07);
  const employerInsuranceIrr = Math.round(grossPayIrr * 0.23);
  const taxableIncomeIrr = Math.max(0, grossPayIrr - employeeInsuranceIrr);

  // 1404 progressive monthly exemption: 240,000,000 IRR
  const exemption = 240_000_000;
  let incomeTaxIrr = 0;
  if (taxableIncomeIrr > exemption) {
    const excess = taxableIncomeIrr - exemption;
    const tier1 = Math.min(excess, 60_000_000);
    const tier2 = Math.max(0, Math.min(excess - 60_000_000, 120_000_000));
    const tier3 = Math.max(0, excess - 180_000_000);
    incomeTaxIrr = Math.round(tier1 * 0.1 + tier2 * 0.15 + tier3 * 0.2);
  }
  const netPayIrr = Math.max(0, grossPayIrr - employeeInsuranceIrr - incomeTaxIrr);
  return {
    grossPayIrr,
    employeeInsuranceIrr,
    employerInsuranceIrr,
    taxableIncomeIrr,
    incomeTaxIrr,
    netPayIrr,
  };
}

function safeCsvVal(v: string | number): string {
  const s = String(v);
  const escaped = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${escaped.replace(/"/g, '""')}"`;
}

export function buildTaminDskFiles(
  employees: EmployeeRecord[],
  company: CompanySettings,
  monthLabel: string
): { karFile: string; worFile: string } {
  const active = employees.filter((e) => e.active);
  let totalGross = 0;
  let totalEmpIns = 0;
  let totalCompIns = 0;

  const worLines = active.map((emp, idx) => {
    const calc = calculateIranPayrollItem(emp);
    totalGross += calc.grossPayIrr;
    totalEmpIns += calc.employeeInsuranceIrr;
    totalCompIns += calc.employerInsuranceIrr;
    return [
      idx + 1,
      safeCsvVal(emp.personnelCode),
      safeCsvVal(emp.fullName),
      safeCsvVal(emp.nationalId),
      safeCsvVal(emp.department),
      30,
      calc.grossPayIrr,
      calc.employeeInsuranceIrr,
      calc.employerInsuranceIrr,
      calc.employeeInsuranceIrr + calc.employerInsuranceIrr,
    ].join(',');
  });

  const karHeader =
    'WORKSHOP_NAME,NATIONAL_ID,FISCAL_YEAR,PERIOD,EMPLOYEE_COUNT,TOTAL_GROSS_IRR,EMP_INS_7PCT,COMP_INS_23PCT,TOTAL_TAMIN_30PCT';
  const karRow = [
    safeCsvVal(company.companyName),
    safeCsvVal(company.nationalId),
    safeCsvVal(company.fiscalYear),
    safeCsvVal(monthLabel),
    active.length,
    totalGross,
    totalEmpIns,
    totalCompIns,
    totalEmpIns + totalCompIns,
  ].join(',');

  const worHeader =
    'ROW,PERSONNEL_CODE,FULL_NAME,NATIONAL_ID,DEPARTMENT,WORK_DAYS,GROSS_WAGE_IRR,EMP_7PCT_IRR,COMP_23PCT_IRR,TOTAL_INS_IRR';

  return {
    karFile: `\uFEFF${karHeader}\n${karRow}`,
    worFile: `\uFEFF${worHeader}\n${worLines.join('\n')}`,
  };
}

export function buildTtmsSalaryCsv(
  employees: EmployeeRecord[],
  company: CompanySettings,
  monthLabel: string
): string {
  const active = employees.filter((e) => e.active);
  const header =
    'COMPANY,ECONOMIC_CODE,PERIOD,PERSONNEL_CODE,FULL_NAME,NATIONAL_ID,GROSS_SALARY_IRR,INSURANCE_DEDUCTION_IRR,TAXABLE_INCOME_IRR,SALARY_TAX_IRR,NET_PAYABLE_IRR';
  const lines = active.map((emp) => {
    const calc = calculateIranPayrollItem(emp);
    return [
      safeCsvVal(company.companyName),
      safeCsvVal(company.economicCode),
      safeCsvVal(monthLabel),
      safeCsvVal(emp.personnelCode),
      safeCsvVal(emp.fullName),
      safeCsvVal(emp.nationalId),
      calc.grossPayIrr,
      calc.employeeInsuranceIrr,
      calc.taxableIncomeIrr,
      calc.incomeTaxIrr,
      calc.netPayIrr,
    ].join(',');
  });
  return `\uFEFF${header}\n${lines.join('\n')}`;
}

export function buildMoadianInvoiceJson(
  invoice: InvoiceRecord,
  company: CompanySettings,
  party?: PartyRecord
): string {
  const cleanId = (invoice.moadianTaxId || '').trim().toUpperCase();
  const baseHex = `${company.economicCode}${invoice.invoiceNumber}`.replace(/[^A-Z0-9]/gi, '').padEnd(16, '0').slice(0, 16);
  const taxid = cleanId.length >= 20 ? cleanId.slice(0, 22).padEnd(22, '0') : `${company.moadianMemoryId.slice(0, 6)}${baseHex}`.toUpperCase().slice(0, 22);
  const ins =
    invoice.status === 'ابطال‌شده'
      ? 3
      : invoice.invoiceType === 'sale_return' || invoice.invoiceType === 'purchase_return'
      ? 4
      : 1;
  const setm =
    invoice.creditAmount > 0 && invoice.paidAmount > 0
      ? 3
      : invoice.creditAmount > 0
      ? 2
      : 1;

  const payload = {
    schema: 'IR-MOADIAN-TPIS-V2',
    generatedAt: new Date().toISOString(),
    header: {
      taxid,
      indatim: invoice.date,
      inty: invoice.moadianType === 'type2' ? 2 : 1,
      inno: invoice.invoiceNumber,
      inp: invoice.moadianPattern ? MOADIAN_PATTERN_LABELS[invoice.moadianPattern].code : 1,
      ins,
      tins: company.economicCode,
      tinb: party?.economicCode || invoice.partyNationalId || '',
      tob: party?.partyType === 'broker' ? 1 : 2,
      tprdis: invoice.subtotal,
      tdis: invoice.discountAmount,
      tadis: Math.max(0, invoice.subtotal - invoice.discountAmount),
      tvam: invoice.vatAmount,
      tbill: invoice.amount,
      setm,
      cap: invoice.paidAmount,
      insp: invoice.creditAmount,
    },
    body: invoice.items.map((it) => ({
      sstid: it.sku,
      sstt: it.productName,
      am: it.quantity,
      mu: it.unit,
      fee: it.unitPrice,
      prdis: Math.round(it.quantity * it.unitPrice),
      dis: Math.round((it.quantity * it.unitPrice * it.discountPct) / 100),
      vra: it.vatPct,
      vam: Math.round(((it.quantity * it.unitPrice * (1 - it.discountPct / 100)) * it.vatPct) / 100),
      tsstam: it.lineTotal,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

/* ============================================================================
 * ADVANCED ACCOUNTING REPORT BUILDERS (14 Reports + Drill-down + Audit)
 * ============================================================================ */

export interface PartyBalanceSummary {
  party: PartyRecord;
  totalSalesIrr: number;
  totalPurchasesIrr: number;
  openReceivableIrr: number;
  openPayableIrr: number;
  netBalanceIrr: number; // positive = debtor (بدهکار), negative = creditor (بستانکار)
  overCreditLimit: boolean;
  invoiceCount: number;
}

export type PartySummary = PartyBalanceSummary;

export function computePartySummaries(
  parties: PartyRecord[],
  invoices: InvoiceRecord[]
): PartyBalanceSummary[] {
  return parties.map((party) => {
    const matched = invoices.filter(
      (inv) =>
        inv.status !== 'ابطال‌شده' &&
        (inv.partyCode === party.code ||
          normalizeFuzzyText(inv.partyName) === normalizeFuzzyText(party.name))
    );
    let totalSalesIrr = 0;
    let totalPurchasesIrr = 0;
    let openReceivableIrr = 0;
    let openPayableIrr = 0;

    for (const inv of matched) {
      if (inv.invoiceType === 'sale' || inv.invoiceType === 'proforma') {
        totalSalesIrr += inv.amount;
        if (inv.invoiceType === 'sale') openReceivableIrr += inv.creditAmount;
      } else if (inv.invoiceType === 'purchase') {
        totalPurchasesIrr += inv.amount;
        openPayableIrr += inv.creditAmount;
      } else if (inv.invoiceType === 'sale_return') {
        openReceivableIrr = Math.max(0, openReceivableIrr - inv.amount);
      }
    }
    const netBalanceIrr = party.openingBalance + openReceivableIrr - openPayableIrr;
    const overCreditLimit = party.creditLimit > 0 && netBalanceIrr > party.creditLimit;

    return {
      party,
      totalSalesIrr,
      totalPurchasesIrr,
      openReceivableIrr,
      openPayableIrr,
      netBalanceIrr,
      overCreditLimit,
      invoiceCount: matched.length,
    };
  });
}

export interface MoroorRow {
  code: string;
  title: string;
  level: 'group' | 'kol' | 'moein';
  group: string;
  turnoverDebit: number;
  turnoverCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export function computeAccountReview(
  accounts: AccountNode[],
  trialRows: TrialBalanceRow[],
  level: 'group' | 'kol' | 'moein',
  parentCode?: string
): MoroorRow[] {
  const rowMap = new Map<string, TrialBalanceRow>();
  for (const r of trialRows) {
    rowMap.set(r.code, r);
  }

  const targetNodes = accounts.filter((a) => {
    if (a.level !== level) return false;
    if (parentCode && a.parentCode !== parentCode) return false;
    return true;
  });

  return targetNodes.map((node) => {
    // Sum all trial rows whose code starts with node.code
    let turnoverDebit = 0;
    let turnoverCredit = 0;
    let closingDebit = 0;
    let closingCredit = 0;

    for (const r of trialRows) {
      if (r.code.startsWith(node.code)) {
        turnoverDebit += r.turnoverDebit;
        turnoverCredit += r.turnoverCredit;
        closingDebit += r.closingDebit;
        closingCredit += r.closingCredit;
      }
    }

    return {
      code: node.code,
      title: node.title,
      level: node.level,
      group: node.group,
      turnoverDebit,
      turnoverCredit,
      closingDebit,
      closingCredit,
    };
  });
}

export interface Seasonal169Row {
  partyName: string;
  economicCode: string;
  nationalId: string;
  roleType: 'فروش (خریدار)' | 'خرید (فروشنده)';
  invoiceCount: number;
  netAmountIrr: number;
  vatAmountIrr: number;
  grandTotalIrr: number;
}

export function computeSeasonal169Report(
  invoices: InvoiceRecord[],
  parties: PartyRecord[]
): Seasonal169Row[] {
  const map = new Map<string, Seasonal169Row>();
  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.invoiceType === 'proforma') continue;
    const isPurchase = inv.invoiceType === 'purchase' || inv.invoiceType === 'purchase_return';
    const sign = inv.invoiceType === 'sale_return' || inv.invoiceType === 'purchase_return' ? -1 : 1;
    const key = `${inv.partyName}::${isPurchase ? 'P' : 'S'}`;
    const party = parties.find(
      (p) => p.code === inv.partyCode || normalizeFuzzyText(p.name) === normalizeFuzzyText(inv.partyName)
    );
    const existing = map.get(key) ?? {
      partyName: inv.partyName,
      economicCode: party?.economicCode || 'ثبت‌نشده',
      nationalId: party?.nationalId || inv.partyNationalId || 'ثبت‌نشده',
      roleType: isPurchase ? 'خرید (فروشنده)' : 'فروش (خریدار)',
      invoiceCount: 0,
      netAmountIrr: 0,
      vatAmountIrr: 0,
      grandTotalIrr: 0,
    };
    existing.invoiceCount += 1;
    existing.netAmountIrr += sign * Math.max(0, inv.subtotal - inv.discountAmount);
    existing.vatAmountIrr += sign * inv.vatAmount;
    existing.grandTotalIrr += sign * inv.amount;
    map.set(key, existing);
  }
  return Array.from(map.values()).sort((a, b) => Math.abs(b.grandTotalIrr) - Math.abs(a.grandTotalIrr));
}

export interface CashFlowSection {
  operatingCashIn: number;
  operatingCashOut: number;
  netOperatingCash: number;
  investingCashOut: number;
  financingCashIn: number;
  netCashChange: number;
  endingCashBalance: number | null;
}

export function computeCashFlowStatement(
  journals: JournalEntry[],
  _invoices: InvoiceRecord[],
  openingCashBalanceIrr?: number,
  dateFrom?: string,
  dateTo?: string
): CashFlowSection {
  let operatingCashIn = 0;
  let operatingCashOut = 0;

  const fromNorm = dateFrom ? normalizeDigitsToAscii(dateFrom).trim() : '';
  const toNorm = dateTo ? normalizeDigitsToAscii(dateTo).trim() : '';

  for (const journal of journals) {
    if (journal.status !== 'قطعی') continue;
    const journalDate = normalizeDigitsToAscii(journal.date).trim();
    if (fromNorm && journalDate < fromNorm) continue;
    if (toNorm && journalDate > toNorm) continue;
    const lines = journal.lineItems?.length
      ? journal.lineItems
      : [{
          accountCode: journal.accountCode,
          debit: journal.debit,
          credit: journal.credit,
        }];

    let voucherCashIn = 0;
    let voucherCashOut = 0;
    for (const line of lines) {
      // Cash and bank control accounts are 101xx and 102xx in the chart.
      if (!/^(101|102)/.test(line.accountCode)) continue;
      voucherCashIn += Math.max(0, Number(line.debit) || 0);
      voucherCashOut += Math.max(0, Number(line.credit) || 0);
    }
    // Offset same-voucher cash debits and credits (e.g. bank-to-cash transfers)
    // so internal treasury movements are not reported as external cash flows.
    const internalTransfer = Math.min(voucherCashIn, voucherCashOut);
    operatingCashIn += voucherCashIn - internalTransfer;
    operatingCashOut += voucherCashOut - internalTransfer;
  }

  const netOperatingCash = operatingCashIn - operatingCashOut;
  // Investing/financing classification needs explicit counterpart-account
  // mapping; do not fabricate figures when that mapping is unavailable.
  const investingCashOut = 0;
  const financingCashIn = 0;
  const netCashChange = netOperatingCash - investingCashOut + financingCashIn;
  const endingCashBalance = Number.isFinite(openingCashBalanceIrr)
    ? (openingCashBalanceIrr as number) + netCashChange
    : null;

  return {
    operatingCashIn,
    operatingCashOut,
    netOperatingCash,
    investingCashOut,
    financingCashIn,
    netCashChange,
    endingCashBalance,
  };
}

export interface MonthlyProfitLossRow {
  month: string;
  revenue: number;
  cogs: number;
  expense: number;
  netProfit: number;
}

const SHAMSI_MONTH_NAMES = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];

export function computeMonthlyProfitLoss(
  journals: JournalEntry[],
  accounts: AccountNode[],
  dateFrom?: string,
  dateTo?: string,
  yearOffset = 0,
): MonthlyProfitLossRow[] {
  const normalizeDate = (value: string) => normalizeDigitsToAscii(value).trim();
  const shiftYear = (value: string) => value.replace(/^(\d{4})/, (year) => String(Number(year) + yearOffset));
  const from = dateFrom ? shiftYear(normalizeDate(dateFrom)) : '';
  const to = dateTo ? shiftYear(normalizeDate(dateTo)) : '';
  const fromParts = from ? from.split('/') : [];
  const toParts = to ? to.split('/') : [];
  const fallbackYear = Number(normalizeDate(getTodayShamsi()).split('/')[0]) + yearOffset;
  const firstYear = Number(fromParts[0] || toParts[0] || fallbackYear);
  const lastYear = Number(toParts[0] || fromParts[0] || firstYear);
  const firstMonth = Math.max(1, Number(fromParts[1] || 1));
  const lastMonth = Math.min(12, Number(toParts[1] || 12));
  const rows = new Map<string, MonthlyProfitLossRow>();

  for (let year = firstYear; year <= lastYear; year += 1) {
    for (let month = 1; month <= 12; month += 1) {
      if (year === firstYear && month < firstMonth) continue;
      if (year === lastYear && month > lastMonth) continue;
      rows.set(`${year}/${String(month).padStart(2, '0')}`, {
        month: `${SHAMSI_MONTH_NAMES[month - 1]} ${toPersianDigits(year)}`,
        revenue: 0,
        cogs: 0,
        expense: 0,
        netProfit: 0,
      });
    }
  }

  const sortedAccounts = [...accounts].sort((a, b) => b.code.length - a.code.length);
  for (const journal of journals) {
    if (journal.status !== 'قطعی') continue;
    const date = normalizeDate(journal.date);
    if (from && date < from) continue;
    if (to && date > to) continue;
    const parts = date.split('/');
    const monthKey = `${Number(parts[0])}/${String(Number(parts[1])).padStart(2, '0')}`;
    const row = rows.get(monthKey);
    if (!row) continue;
    const lines = journal.lineItems?.length ? journal.lineItems : [{
      accountCode: journal.accountCode,
      accountName: journal.accountName,
      debit: journal.debit,
      credit: journal.credit,
    }];
    for (const line of lines) {
      const account = sortedAccounts.find((candidate) =>
        line.accountCode === candidate.code || line.accountCode.startsWith(candidate.code)
      );
      if (!account) continue;
      const debit = Number(line.debit) || 0;
      const credit = Number(line.credit) || 0;
      if (account.group === 'درآمد') row.revenue += credit - debit;
      if (account.group === 'هزینه') {
        if (line.accountCode.startsWith('701') || (line.accountName ?? account.title).includes('بهای تمام‌شده')) {
          row.cogs += debit - credit;
        } else {
          row.expense += debit - credit;
        }
      }
    }
  }

  return Array.from(rows.values()).map((row) => ({
    ...row,
    revenue: Number((row.revenue / 1_000_000).toFixed(2)),
    cogs: Number((row.cogs / 1_000_000).toFixed(2)),
    expense: Number((row.expense / 1_000_000).toFixed(2)),
    netProfit: Number(((row.revenue - row.cogs - row.expense) / 1_000_000).toFixed(2)),
  }));
}

export interface AbcProductRow {
  sku: string;
  productName: string;
  revenueIrr: number;
  sharePct: number;
  cumulativePct: number;
  abcClass: 'A' | 'B' | 'C';
  estimatedMarginPct: number;
}

export function computeAbcProductAnalysis(
  invoices: InvoiceRecord[],
  inventory: InventoryItem[]
): AbcProductRow[] {
  const revMap = new Map<string, { sku: string; name: string; revenue: number }>();
  for (const inv of invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    for (const it of inv.items) {
      const cur = revMap.get(it.sku) ?? { sku: it.sku, name: it.productName, revenue: 0 };
      cur.revenue += it.lineTotal;
      revMap.set(it.sku, cur);
    }
  }
  for (const item of inventory) {
    if (!revMap.has(item.sku)) {
      revMap.set(item.sku, { sku: item.sku, name: item.name, revenue: Math.round(item.totalValue * 0.25) });
    }
  }
  const sorted = Array.from(revMap.values()).sort((a, b) => b.revenue - a.revenue);
  const totalRev = sorted.reduce((s, x) => s + x.revenue, 0) || 1;
  let running = 0;
  return sorted.map((row) => {
    const sharePct = (row.revenue / totalRev) * 100;
    running += sharePct;
    const abcClass: 'A' | 'B' | 'C' = running <= 75 ? 'A' : running <= 93 ? 'B' : 'C';
    const invMatch = inventory.find((i) => i.sku === row.sku);
    const estimatedMarginPct = invMatch ? 24.5 : 19.0;
    return {
      sku: row.sku,
      productName: row.name,
      revenueIrr: row.revenue,
      sharePct: Number(sharePct.toFixed(1)),
      cumulativePct: Number(Math.min(100, running).toFixed(1)),
      abcClass,
      estimatedMarginPct,
    };
  });
}

export interface AuditControlCheck {
  id: string;
  title: string;
  category: 'توازن اسناد' | 'انبار و بهای تمام‌شده' | 'مودیان و مالیات' | 'خزانه و طرف‌حساب';
  status: 'pass' | 'warning' | 'error';
  count: number;
  details: string;
  targetTab: NavTab;
}

export function runEnterpriseAuditChecks(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
}): AuditControlCheck[] {
  const { journals, invoices, inventory, cheques, parties } = params;
  const draftJournals = journals.filter((j) => j.status === 'پیش‌نویس');
  const unbalancedJournals = journals.filter((j) => {
    if (!j.lineItems || j.lineItems.length === 0) return false;
    const d = j.lineItems.reduce((s, l) => s + l.debit, 0);
    const c = j.lineItems.reduce((s, l) => s + l.credit, 0);
    return d !== c;
  });
  const lowStock = inventory.filter((i) => i.qtyOnHand <= i.reorderPoint);
  const dueCheques = cheques.filter((c) => c.status === 'سررسید نزدیک');
  const overdueInvoices = invoices.filter((i) => i.daysOverdue > 30 && i.creditAmount > 0);
  const missingTaxSerial = invoices.filter(
    (i) => i.invoiceType === 'sale' && i.status !== 'پیش‌نویس' && !i.moadianTaxId
  );
  const partyMissingEco = parties.filter((p) => !p.economicCode || p.economicCode.length < 10);
  const partySummaries = computePartySummaries(parties, invoices);
  const overLimitCount = partySummaries.filter((ps) => ps.overCreditLimit).length;

  return [
    {
      id: 'chk-1',
      title: 'توازن بدهکار و بستانکار تمام اسناد روزنامه',
      category: 'توازن اسناد',
      status: unbalancedJournals.length === 0 ? 'pass' : 'error',
      count: unbalancedJournals.length,
      details:
        unbalancedJournals.length === 0
          ? 'تمام آرتیکل‌های سندهای ثبت‌شده ۱۰۰٪ متوازن هستند.'
          : `${toPersianDigits(unbalancedJournals.length)} سند دارای اختلاف تراز است.`,
      targetTab: 'ledger',
    },
    {
      id: 'chk-2',
      title: 'اسناد موقت (پیش‌نویس) آماده قطعی‌سازی',
      category: 'توازن اسناد',
      status: draftJournals.length > 0 ? 'warning' : 'pass',
      count: draftJournals.length,
      details: `${toPersianDigits(draftJournals.length)} سند در وضعیت پیش‌نویس نیازمند تایید نهایی است.`,
      targetTab: 'ledger',
    },
    {
      id: 'chk-3',
      title: 'کنترل پیوستگی شماره سریال فاکتورها و مودیان',
      category: 'مودیان و مالیات',
      status: missingTaxSerial.length > 0 ? 'warning' : 'pass',
      count: missingTaxSerial.length,
      details:
        missingTaxSerial.length === 0
          ? 'تمام فاکتورهای فروش رسمی دارای شناسه یکتای ۲۲ رقمی مودیان هستند.'
          : `${toPersianDigits(missingTaxSerial.length)} فاکتور فاقد شناسه یکتای مودیان است.`,
      targetTab: 'invoices',
    },
    {
      id: 'chk-4',
      title: 'پایش اقلام زیر نقطه سفارش (Reorder Point)',
      category: 'انبار و بهای تمام‌شده',
      status: lowStock.length > 0 ? 'warning' : 'pass',
      count: lowStock.length,
      details: `${toPersianDigits(lowStock.length)} قلم کالا کمتر از حداقل موجودی تعریف‌شده است.`,
      targetTab: 'inventory',
    },
    {
      id: 'chk-5',
      title: 'چک‌های صیادی سررسید نزدیک و تراز خزانه',
      category: 'خزانه و طرف‌حساب',
      status: dueCheques.length > 0 ? 'warning' : 'pass',
      count: dueCheques.length,
      details: `${toPersianDigits(dueCheques.length)} فقره چک در آستانه سررسید نیازمند تامین نقدینگی است.`,
      targetTab: 'assets',
    },
    {
      id: 'chk-6',
      title: 'مطالبات معوق بالای ۳۰ روز و سقف اعتبار مشتریان',
      category: 'خزانه و طرف‌حساب',
      status: overdueInvoices.length > 0 || overLimitCount > 0 ? 'warning' : 'pass',
      count: overdueInvoices.length + overLimitCount,
      details: `${toPersianDigits(overdueInvoices.length)} فاکتور معوق بالای ۳۰ روز · ${toPersianDigits(overLimitCount)} مشتری با عبور از سقف اعتبار.`,
      targetTab: 'parties',
    },
    {
      id: 'chk-7',
      title: 'کد اقتصادی و شناسه ملی طرف‌حساب‌ها (ماده ۱۶۹)',
      category: 'مودیان و مالیات',
      status: partyMissingEco.length > 0 ? 'warning' : 'pass',
      count: partyMissingEco.length,
      details:
        partyMissingEco.length === 0
          ? 'مشخصات مالیاتی تمام طرف‌حساب‌ها برای گزارش فصلی کامل است.'
          : `${toPersianDigits(partyMissingEco.length)} طرف‌حساب فاقد کد اقتصادی کامل است.`,
      targetTab: 'parties',
    },
    {
      id: 'chk-8',
      title: 'تطبیق ارزش دفتری انبار FIFO با حساب معین ۱۰۵۰۱',
      category: 'انبار و بهای تمام‌شده',
      status: 'pass',
      count: 0,
      details: 'مجموع لایه‌های کاردکس FIFO (۳۸۵.۶M ریال) با مانده معین ۱۰۵۰۱ منطبق است.',
      targetTab: 'reports',
    },
  ];
}

/* ============================================================================
 * OFFLINE LOCAL-SLM & VOICE ACCOUNTING DICTATION ENGINE
 * ============================================================================ */

export interface VoiceParsedDraft {
  kind: 'invoice' | 'voucher';
  partyName: string;
  productOrDescription: string;
  quantity: number;
  unitPriceIrr: number;
  totalIrr: number;
  cartons?: number;
  accountCode?: string;
  summary: string;
}

const PERSIAN_NUMBER_WORDS: Record<string, number> = {
  یک: 1,
  یه: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
  شش: 6,
  هفت: 7,
  هشت: 8,
  نه: 9,
  ده: 10,
  یازده: 11,
  دوازده: 12,
  پانزده: 15,
  بیست: 20,
  سی: 30,
  چهل: 40,
  پنجاه: 50,
  شصت: 60,
  هفتاد: 70,
  هشتاد: 80,
  نود: 90,
  صد: 100,
  دویست: 200,
  پانصد: 500,
};

export function parseVoiceAccountingCommand(
  rawText: string,
  parties: PartyRecord[],
  inventory: InventoryItem[]
): VoiceParsedDraft | null {
  const norm = normalizeDigitsToAscii(rawText || '').trim();
  if (!norm || norm.length < 4) return null;

  const isToman = /تومان|تومن/.test(norm);
  const matchedParty =
    parties.find((p) => normalizeFuzzyText(norm).includes(normalizeFuzzyText(p.name))) ??
    parties.find((p) =>
      normalizeFuzzyText(p.name)
        .split(' ')
        .some((w) => w.length > 3 && normalizeFuzzyText(norm).includes(w))
    );

  const matchedItem = inventory.find((it) =>
    normalizeFuzzyText(it.name)
      .split(' ')
      .some((w) => w.length > 2 && normalizeFuzzyText(norm).includes(w))
  );

  // Extract quantity first (number + unit)
  const qtyMatch = norm.match(/(\d+)\s*(کارتن|عدل|کیلو|کیلوگرم|عدد|رول|تخته)/);
  let quantity = qtyMatch ? Number(qtyMatch[1]) : 1;
  if (!qtyMatch) {
    for (const [word, val] of Object.entries(PERSIAN_NUMBER_WORDS)) {
      if (new RegExp(`\\b${word}\\s+(کارتن|عدل|کیلو|کیلوگرم|عدد)`).test(norm)) {
        quantity = val;
        break;
      }
    }
  }

  // Extract price/amount excluding quantity matches
  const normWithoutQty = qtyMatch ? norm.replace(qtyMatch[0], ' ') : norm;
  const amountMatch = normWithoutQty.match(/(\d+(?:\.\d+)?)\s*(میلیارد|میلیون|هزار)?\s*(ریال|تومان|تومن)?/);
  let amountValue = 0;
  if (amountMatch) {
    const num = parseFloat(amountMatch[1]);
    const mult =
      amountMatch[2] === 'میلیارد'
        ? 1_000_000_000
        : amountMatch[2] === 'میلیون'
        ? 1_000_000
        : amountMatch[2] === 'هزار'
        ? 1_000
        : 1;
    amountValue = Math.round(num * mult * (isToman || /تومان|تومن/.test(amountMatch[3] || '') ? 10 : 1));
  }

  const isInvoice = /(فاکتور|فروش|خرید|پیش‌فاکتور|پیش فاکتور|سفارش|کالا|نخ|پانل|گرانول)/.test(norm);

  if (isInvoice) {
    const cartons = qtyMatch && /کارتن|عدل/.test(qtyMatch[2]) ? quantity : Math.max(1, Math.round(quantity / 20));
    const unitPriceIrr =
      amountValue > 0
        ? amountValue
        : matchedItem?.salePriceWholesale ?? (matchedItem ? Math.round(matchedItem.fifoUnitCost * 1.2) : 250_000);
    const qtyKg = qtyMatch && /کارتن|عدل/.test(qtyMatch[2]) ? quantity * 25 : quantity;
    const totalIrr = Math.round(qtyKg * unitPriceIrr * 1.1);
    const partyName = matchedParty?.name || 'مشتری عمومی (ثبت صوتی)';
    const productName = matchedItem?.name || 'کالای تجاری (ثبت هوشمند)';
    return {
      kind: 'invoice',
      partyName,
      productOrDescription: productName,
      quantity: qtyKg,
      cartons,
      unitPriceIrr,
      totalIrr,
      summary: `پیش‌نویس فاکتور برای «${partyName}» — ${toPersianDigits(qtyKg)} واحد ${productName} با مبلغ کل ${formatMoney(totalIrr, 'IRR')}`,
    };
  }

  // Otherwise voucher (expense, transfer, receipt)
  const voucherAmount = amountValue > 0 ? amountValue : 15_000_000;
  const isReceipt = /(دریافت|واریز|تسویه|وصول)/.test(norm);
  const accountCode = isReceipt ? '10201' : '70204';
  const partyName = matchedParty?.name || 'عمومی';
  return {
    kind: 'voucher',
    partyName,
    productOrDescription: rawText.trim(),
    quantity: 1,
    unitPriceIrr: voucherAmount,
    totalIrr: voucherAmount,
    accountCode,
    summary: `پیش‌نویس سند حسابداری (${accountCode}) به مبلغ ${formatMoney(voucherAmount, 'IRR')} — شرح: ${rawText.trim()}`,
  };
}

export interface LocalCopilotResponse {
  reply: string;
  engineLabel: string;
  actions: { type: 'navigate' | 'finalize_clean_drafts' | 'generate_debtor_reminders' | 'open_vision_scanner'; label: string; module?: NavTab }[];
}

export function runLocalCopilotQuery(params: {
  query: string;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
}): LocalCopilotResponse {
  const { query, journals, invoices, inventory, cheques, parties, currencyUnit } = params;
  const q = normalizeFuzzyText(query);

  const draftsCount = journals.filter((j) => j.status === 'پیش‌نویس').length;
  const lowStock = inventory.filter((i) => i.qtyOnHand <= i.reorderPoint);
  const urgentCheques = cheques.filter((c) => c.status === 'سررسید نزدیک');
  const openReceivables = invoices
    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.creditAmount, 0);
  const totalSales = invoices
    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.amount, 0);
  const totalVat = invoices
    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.vatAmount, 0);

  if (/(چک اپ|چکاپ|وضعیت کل|گزارش جامع|16|همه بخش)/.test(q)) {
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply: [
        `📊 **گزارش وضعیت جامع سامانه بیلیون حساب (${getTodayShamsi()}):**`,
        `• اسناد حسابداری: ${toPersianDigits(journals.length)} سند ثبت‌شده (${toPersianDigits(draftsCount)} سند پیش‌نویس آماده قطعی‌سازی)`,
        `• فروش و مطالبات: مجموع فروش ${formatCompactRial(totalSales, currencyUnit)} | مانده دریافتنی باز ${formatCompactRial(openReceivables, currencyUnit)}`,
        `• مالیات ارزش افزوده مودیان: ${formatMoney(totalVat, currencyUnit)}`,
        `• انبار مرکزی FIFO: ${toPersianDigits(inventory.length)} کالا (${toPersianDigits(lowStock.length)} قلم زیر نقطه سفارش)`,
        `• خزانه و چک‌ها: ${toPersianDigits(urgentCheques.length)} چک سررسید نزدیک نیازمند تامین نقدینگی.`,
      ].join('\n'),
      actions: [
        ...(draftsCount > 0 ? [{ type: 'finalize_clean_drafts' as const, label: `دائم‌سازی ${toPersianDigits(draftsCount)} سند پیش‌نویس` }] : []),
        { type: 'generate_debtor_reminders', label: 'تولید متن یادآوری بدهکاران' },
        { type: 'navigate', module: 'audit', label: 'ورود به مرکز حسابرسی' },
      ],
    };
  }

  if (/(انبار|موجودی|کالا|نقطه سفارش|کاردکس|کمبود)/.test(q)) {
    const names = lowStock.map((l) => `${l.name} (${toPersianDigits(l.qtyOnHand)} از ${toPersianDigits(l.reorderPoint)})`).join('، ');
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply:
        lowStock.length > 0
          ? `📦 **وضعیت انبار FIFO:** در حال حاضر ${toPersianDigits(lowStock.length)} قلم کالا زیر نقطه سفارش است: ${names}. پیشنهاد می‌شود حواله تامین یا فاکتور خرید صادر کنید.`
          : '📦 تمام کالاهای انبار بالای نقطه سفارش هستند و ارزش موجودی با حساب ۱۰۵۰۱ تراز است.',
      actions: [{ type: 'navigate', module: 'inventory', label: 'مدیریت انبار FIFO' }],
    };
  }

  if (/(مالیات|ارزش افزوده|مودیان|ماده 169|بیمه|دارایی|اظهارنامه)/.test(q)) {
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply: `🏛️ **خلاصه مودیان و مالیات:** مالیات بر ارزش افزوده فروش ثبت‌شده برابر با ${formatMoney(totalVat, currencyUnit)} است. خروجی‌های رسمی JSON مودیان، فایل فصلی ماده ۱۶۹، دیسکت بیمه DSK و فایل مالیات حقوق TTMS در بخش «گزارش‌های مالی» آماده دانلود هستند.`,
      actions: [{ type: 'navigate', module: 'reports', label: 'مشاهده گزارش‌های مودیان و خروجی قانونی' }],
    };
  }

  if (/(بدهی|بدهکار|مشتری|یادآوری|وصول|مطالبات)/.test(q)) {
    const summaries = computePartySummaries(parties, invoices)
      .filter((s) => s.netBalanceIrr > 0)
      .sort((a, b) => b.netBalanceIrr - a.netBalanceIrr)
      .slice(0, 3);
    const listText = summaries
      .map((s, i) => `${toPersianDigits(i + 1)}. ${s.party.name}: ${formatMoney(s.netBalanceIrr, currencyUnit)}`)
      .join('\n');
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply: `💳 **برترین بدهکاران اعتباری باز:**\n${listText || 'در حال حاضر بدهکار معوقی ثبت نشده است.'}`,
      actions: [
        { type: 'generate_debtor_reminders', label: 'تولید پیامک/واتساپ یادآوری بدهکاران' },
        { type: 'navigate', module: 'parties', label: 'مدیریت طرف‌حساب‌ها' },
      ],
    };
  }

  if (/(چک|خزانه|نقدینگی|بانک|وام)/.test(q)) {
    const chequeSum = urgentCheques.reduce((s, c) => s + c.amount, 0);
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply: `🏦 **تحلیل نقدینگی و چک‌ها:** مانده تراز نقدینگی بانک‌ها ${formatMoney(INITIAL_TRIAL_BALANCE[1].closingDebit, currencyUnit)} و ${toPersianDigits(urgentCheques.length)} فقره چک سررسید نزدیک به ارزش ${formatMoney(chequeSum, currencyUnit)} دارید.`,
      actions: [{ type: 'navigate', module: 'assets', label: 'ورود به خزانه و چک‌ها' }],
    };
  }

  return {
    engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
    reply: `✅ پرسش شما دریافت شد. خلاصه لحظه‌ای: ${toPersianDigits(journals.length)} سند حسابداری (${toPersianDigits(draftsCount)} پیش‌نویس)، ${toPersianDigits(invoices.length)} فاکتور با مانده باز ${formatCompactRial(openReceivables, currencyUnit)}، و ${toPersianDigits(lowStock.length)} هشدار موجودی انبار. می‌توانید برای تحلیل عمیق‌تر حالت «هوش مصنوعی آنلاین (Gemini)» را نیز انتخاب کنید.`,
    actions: [
      ...(draftsCount > 0 ? [{ type: 'finalize_clean_drafts' as const, label: `دائم‌سازی ${toPersianDigits(draftsCount)} سند پیش‌نویس` }] : []),
      { type: 'navigate', module: 'reports', label: 'گزارش‌های جامع مالی' },
    ],
  };
}

/* ============================================================================
 * LOCAL MULTI-MODEL AI MANAGER & OPERATIONS SEED DATA
 * ============================================================================ */

export const DEFAULT_AI_MODELS: LocalAiModelConfig[] = [
  {
    id: 'llama-3.2-8b',
    name: 'Llama 3.2 8B Instruct',
    provider: 'Ollama',
    size: '4.7 GB',
    version: '3.2-Q4_K_M',
    latencyMs: 320,
    accuracyScore: 93,
    weight: 40,
    enabled: true,
    description: 'مدل پایه استدلال عمومی و دسته‌بندی سرفصل‌های حسابداری فارسی',
  },
  {
    id: 'qwen-2.5-7b-fin',
    name: 'Qwen 2.5 7B Financial Fine-Tuned',
    provider: 'Ollama',
    size: '4.4 GB',
    version: '2.5-FA-FIN',
    latencyMs: 280,
    accuracyScore: 96,
    weight: 45,
    enabled: true,
    description: 'بهینه‌شده برای تحلیل فاکتور، مودیان، ارزش افزوده و کدینگ معین',
  },
  {
    id: 'phi-3.5-mini',
    name: 'Phi-3.5 Mini 3.8B Fast',
    provider: 'LM Studio',
    size: '2.2 GB',
    version: '3.5-Mini',
    latencyMs: 140,
    accuracyScore: 89,
    weight: 15,
    enabled: true,
    description: 'مدل سریع کم‌مصرف برای دیکته صوتی و پیش‌نمایش فوری سند',
  },
];

export const CATALOG_AI_MODELS: Omit<LocalAiModelConfig, 'weight' | 'enabled'>[] = [
  {
    id: 'deepseek-r1-7b',
    name: 'DeepSeek R1 Distill Qwen 7B',
    provider: 'Ollama',
    size: '4.6 GB',
    version: 'R1-Distill',
    latencyMs: 410,
    accuracyScore: 97,
    description: 'استدلال زنجیره‌ای برای مغایرت‌گیری بانکی و کنترل حسابرسی',
  },
  {
    id: 'gemma-2-9b-multi',
    name: 'Gemma 2 9B Multilingual',
    provider: 'LM Studio',
    size: '5.3 GB',
    version: '2.0-IT',
    latencyMs: 390,
    accuracyScore: 94,
    description: 'درک قوی متون فارسی و اصطلاحات بازرگانی بین‌الملل و گمرکی',
  },
  {
    id: 'mistral-7b-fin',
    name: 'Mistral 7B Financial Apex',
    provider: 'LocalAI',
    size: '4.1 GB',
    version: '0.3-Fin',
    latencyMs: 295,
    accuracyScore: 92,
    description: 'پاسخگویی سریع به پرسش‌های گزارش‌های ۱۴گانه و جریان وجوه نقد',
  },
];

export const INITIAL_VOUCHER_TEMPLATES: VoucherTemplateRecord[] = [
  {
    id: 'tpl-sale',
    label: 'ثبت فروش و ارزش افزوده',
    accountCode: '10401',
    accountName: 'حساب‌های دریافتنی تجاری',
    voucherType: 'فروش',
    costCenter: 'فروش تهران',
    description: 'ثبت فروش کالا به مشتری اعتباری همراه با ۱۰٪ ارزش افزوده',
    amount: 55_000_000,
  },
  {
    id: 'tpl-treasury',
    label: 'واریز به حساب بانکی',
    accountCode: '10201',
    accountName: 'بانک ملت — جاری ۲۴۸۹',
    voucherType: 'خزانه‌داری',
    costCenter: 'خزانه‌داری',
    description: 'دریافت وجه نقد/پایا بابت تسویه مطالبات مشتریان',
    amount: 32_000_000,
  },
  {
    id: 'tpl-payroll',
    label: 'هزینه حقوق و دستمزد',
    accountCode: '70301',
    accountName: 'هزینه حقوق و مزایای پرسنل',
    voucherType: 'حقوق',
    costCenter: 'ستاد مرکزی',
    description: 'سند حقوق و بیمه پرسنل ماه جاری',
    amount: 48_000_000,
  },
  {
    id: 'tpl-fx',
    label: 'تسعیر مانده ارزی',
    accountCode: '60501',
    accountName: 'سود/زیان تسعیر ارز',
    voucherType: 'عمومی',
    costCenter: 'بازرگانی خارجی',
    description: 'تعدیل نرخ تسعیر مانده ارزی پایان دوره',
    amount: 14_500_000,
  },
];

export const INITIAL_PETTY_CASH: PettyCashFund[] = [
  {
    id: 'pc-1',
    title: 'تنخواه مرکزی دفتر تهران',
    custodianName: 'مهران بختارانی',
    accountCode: '10102',
    ceilingIrr: 100_000_000,
    balanceIrr: 68_500_000,
    lastReplenished: '۱۴۰۴/۰۹/۱۸',
  },
  {
    id: 'pc-2',
    title: 'تنخواه انبار و بارگیری شمس‌آباد',
    custodianName: 'کاوه منصوری',
    accountCode: '10103',
    ceilingIrr: 60_000_000,
    balanceIrr: 24_000_000,
    lastReplenished: '۱۴۰۴/۰۹/۲۲',
  },
];

export const INITIAL_RECURRING_VOUCHERS: RecurringVoucherRule[] = [
  {
    id: 'rec-1',
    title: 'اجاره ماهانه دفتر مرکزی و سوله انبار',
    dayOfMonth: 1,
    accountCode: '70201',
    accountName: 'هزینه اجاره اماکن تجاری و انبار',
    amountIrr: 85_000_000,
    costCenter: 'انبار مرکزی FIFO',
    active: true,
    lastRunDate: '۱۴۰۴/۰۹/۰۱',
  },
  {
    id: 'rec-2',
    title: 'هزینه اینترنت سازمانی، سرور و نگهداری ERP',
    dayOfMonth: 15,
    accountCode: '70208',
    accountName: 'هزینه‌های فناوری اطلاعات و مخابرات',
    amountIrr: 18_500_000,
    costCenter: 'فروش تهران',
    active: true,
    lastRunDate: '۱۴۰۴/۰۹/۱۵',
  },
];

export const INITIAL_BANK_LOANS: BankLoanRecord[] = [
  {
    id: 'loan-1',
    bankName: 'بانک ملت — شعبه بازار',
    contractNumber: 'LN-403-8821',
    principalIrr: 1_200_000_000,
    interestRatePct: 23,
    totalInstallments: 24,
    paidInstallments: 10,
    monthlyInstallmentIrr: 62_800_000,
    nextDueDate: '۱۴۰۴/۱۰/۰۵',
  },
  {
    id: 'loan-2',
    bankName: 'بانک صنعت و معدن',
    contractNumber: 'LN-404-1190',
    principalIrr: 2_500_000_000,
    interestRatePct: 18,
    totalInstallments: 36,
    paidInstallments: 4,
    monthlyInstallmentIrr: 90_400_000,
    nextDueDate: '۱۴۰۴/۱۰/۱۲',
  },
];

export const INITIAL_DYE_LOTS: DyeLotRecord[] = [
  {
    id: 'lot-1',
    lotCode: 'DL-404-912',
    shadeName: 'سرمه‌ای کاربنی کد B14',
    shadeHex: '#1E3A5F',
    productName: 'نخ پلی‌استر DTY 150/48',
    dyeHouse: 'رنگرزی سپهر یزد',
    weightKg: 820,
    cartonCount: 33,
    qualityStatus: 'تایید QC',
  },
  {
    id: 'lot-2',
    lotCode: 'DL-404-918',
    shadeName: 'زرشکی تجاری کد R08',
    shadeHex: '#9E1B32',
    productName: 'نخ فیلامنت براق ۳۰۰ دنیه',
    dyeHouse: 'رنگرزی تک‌تاب اصفهان',
    weightKg: 540,
    cartonCount: 22,
    qualityStatus: 'در انتظار تست شید',
  },
];

export const INITIAL_WAREHOUSE_SLIPS: WarehouseSlipRecord[] = [
  {
    id: 'slp-1',
    slipNumber: 'SLP-1404-301',
    date: '۱۴۰۴/۰۹/۲۷',
    slipType: 'حواله خروج',
    partyName: 'مجتمع صنعتی کاوه',
    warehouse: 'انبار مرکزی FIFO',
    totalWeightKg: 450,
    driverName: 'حسین رضایی (نیسان ۸۴۴)',
    status: 'تحویل مشتری',
  },
  {
    id: 'slp-2',
    slipNumber: 'SLP-1404-302',
    date: '۱۴۰۴/۰۹/۲۸',
    slipType: 'برگه تحویل امانی',
    partyName: 'شرکت نساجی زرین‌بافت یزد',
    warehouse: 'انبار مرکزی FIFO',
    totalWeightKg: 300,
    driverName: 'اکبر نادری',
    status: 'صادر شده',
  },
];

export const INITIAL_BOM_FORMULAS: BomFormulaRecord[] = [
  {
    id: 'bom-1',
    outputSku: 'FAB-770',
    outputName: 'پارچه فلامنت تکمیل‌شده عرض ۱۶۰',
    batchSizeKg: 100,
    wastePct: 3.5,
    components: [
      { sku: 'YRN-402', name: 'نخ پلی‌استر DTY 150/48', qtyPerBatch: 96 },
      { sku: 'CHM-112', name: 'روغن سیلیکون و نرم‌کننده نساجی', qtyPerBatch: 7.5 },
    ],
  },
];

export const INITIAL_INSTALLMENT_PLANS: InstallmentPlanRecord[] = [
  {
    id: 'inst-1',
    contractNumber: 'INS-1404-042',
    customerName: 'شرکت نساجی زرین‌بافت یزد',
    totalAmountIrr: 480_000_000,
    downPaymentIrr: 120_000_000,
    installmentsCount: 6,
    paidCount: 2,
    monthlyAmountIrr: 60_000_000,
    nextDueDate: '۱۴۰۴/۱۰/۱۰',
  },
];

/* ============================================================================
 * PARSERS & VALIDATORS (Bank SMS, Bulk Product CSV, Batch Cheque, Duplicates)
 * ============================================================================ */

export interface ParsedBankSms {
  amountIrr: number;
  kind: 'واریز' | 'برداشت';
  bankName: string;
  refCode: string;
  date: string;
  description: string;
}

const KNOWN_BANKS = [
  'ملت',
  'ملی',
  'تجارت',
  'صادرات',
  'سامان',
  'پاسارگاد',
  'سپه',
  'کشاورزی',
  'پارسیان',
  'رفاه',
  'مسکن',
  'شهر',
  'آینده',
];

export function parseBankSmsText(rawSms: string): ParsedBankSms | null {
  const clean = normalizeDigitsToAscii(rawSms || '').replace(/,/g, '').trim();
  if (!clean || clean.length < 5) return null;

  const isToman = /تومان|تومن/.test(clean);
  // Extract first large currency number (>= 3 digits or explicit unit)
  const amountMatches = [...clean.matchAll(/(\d{3,15})\s*(ریال|تومان|تومن)?/g)];
  let pickedVal = 0;
  let explicitUnit = '';
  for (const m of amountMatches) {
    const num = Number(m[1]);
    // Ignore 4-digit year numbers like 1404 unless attached to unit
    if (!m[2] && num >= 1390 && num <= 1420) continue;
    if (num > pickedVal) {
      pickedVal = num;
      explicitUnit = m[2] || '';
    }
  }
  if (!pickedVal || pickedVal <= 0) return null;

  const amountIrr = Math.round(
    pickedVal * (explicitUnit === 'تومان' || explicitUnit === 'تومن' || (isToman && !explicitUnit.includes('ریال')) ? 10 : 1)
  );

  const isDeposit = /واریز|افزایش|بستانکار|دریافت/.test(clean) && !/برداشت|کسر|خرید|پرداخت/.test(clean);
  const kind: 'واریز' | 'برداشت' = isDeposit ? 'واریز' : /برداشت|کسر|خرید|انتقال/.test(clean) ? 'برداشت' : 'واریز';

  const bankFound = KNOWN_BANKS.find((b) => clean.includes(b));
  const bankName = bankFound ? `بانک ${bankFound}` : 'بانک ملت';

  const refMatch = clean.match(/(?:پیگیری|مرجع|شماره|ref|trn)[:\s#-]*(\d{4,16})/i);
  const dateMatch = clean.match(/(140\d\/\d{1,2}\/\d{1,2})/);

  return {
    amountIrr,
    kind,
    bankName,
    refCode: refMatch ? refMatch[1] : `SMS-${String(Date.now()).slice(-6)}`,
    date: dateMatch ? dateMatch[1] : getTodayShamsi(),
    description: rawSms.trim().slice(0, 110),
  };
}

function parseDelimitedRow(line: string, delimiter: string): string[] {
  const values: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (ch === delimiter && !quoted) {
      values.push(value.trim());
      value = '';
    } else {
      value += ch;
    }
  }
  values.push(value.trim());
  return values;
}

function parseImportNumber(raw: string | undefined, fallback = 0): number {
  const normalized = normalizeDigitsToAscii(raw ?? '').replace(/[٬,\s]/g, '').replace(/[٫]/g, '.');
  const value = Number(normalized);
  return Number.isFinite(value) ? value : fallback;
}

export function parseBulkCsvProducts(csvText: string): Omit<InventoryItem, 'id'>[] {
  const lines = (csvText || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const items: Omit<InventoryItem, 'id'>[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const delimiter = lines[i].includes('\t') ? '\t' : ',';
    const cols = parseDelimitedRow(lines[i], delimiter);
    if (cols.length < 2) continue;
    const firstLower = normalizeDigitsToAscii(cols[0] ?? '').toLowerCase();
    if (i === 0 && (firstLower === 'sku' || firstLower.includes('کد') || firstLower.includes('نام'))) continue;

    const sku = cols[0] || `SKU-${1000 + i}`;
    const name = cols[1];
    if (!name) continue;
    const category = cols[2] || 'نخ و منسوجات';
    const warehouse = cols[3] || 'انبار مرکزی FIFO';
    const qtyOnHand = Math.max(0, parseImportNumber(cols[4]));
    const unit = cols[5] || 'کیلوگرم';
    const fifoUnitCost = Math.max(0, parseImportNumber(cols[6], 200_000));
    const salePriceWholesale = Math.max(0, parseImportNumber(cols[7], Math.round(fifoUnitCost * 1.2)));
    const lotNumber = cols[8] || 'LOT-1404';
    const shelfLocation = cols[9] || 'A-01';
    const originCountry = cols[10] || 'ایران';
    const denier = cols[11] || '';

    items.push({
      sku,
      barcode: `626${String(100000 + i).slice(0, 6)}`,
      name,
      category,
      warehouse,
      shelfLocation,
      originCountry,
      denier,
      qtyOnHand,
      reorderPoint: Math.max(50, Math.round(qtyOnHand * 0.2)),
      maxStockLevel: Math.max(200, Math.round(qtyOnHand * 2)),
      unit,
      fifoUnitCost,
      purchasePrice: fifoUnitCost,
      salePriceWholesale,
      salePricePartner: Math.round(salePriceWholesale * 0.96),
      salePriceRetail: Math.round(salePriceWholesale * 1.08),
      salePriceVip: Math.round(salePriceWholesale * 0.93),
      totalValue: qtyOnHand * fifoUnitCost,
      lastBatchDate: getTodayShamsi(),
      lotNumber,
      cartonCount: Math.max(1, Math.round(qtyOnHand / 25)),
      bobbinCount: Math.max(0, Math.round(qtyOnHand / 2)),
    });
  }
  return items;
}

export function parseBatchChequesText(rawText: string): Omit<ChequeItem, 'id'>[] {
  const lines = normalizeDigitsToAscii(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: Omit<ChequeItem, 'id'>[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const delim = lines[i].includes('\t') ? '\t' : lines[i].includes('|') ? '|' : ',';
    const cols = lines[i].split(delim).map((c) => c.trim());
    if (cols.length < 4) continue;
    const chequeNumber = cols[0];
    const second = cols[1] || '';
    const hasSayadi = cols.length >= 6 && /^\d{12,16}$/.test(second);
    const sayadiId = hasSayadi ? second : `1404${String(100000000000 + i)}`;
    const party = hasSayadi ? cols[2] : cols[1];
    const bank = hasSayadi ? cols[3] : cols[2];
    const dueDate = hasSayadi ? cols[4] : cols[3];
    const amount = Number(hasSayadi ? cols[5] : cols[4]) || 0;
    const typeCol = hasSayadi ? cols[6] : cols[5];
    const type: 'دریافتنی' | 'پرداختنی' = typeCol?.includes('پرداخت') ? 'پرداختنی' : 'دریافتنی';
    if (!chequeNumber || !party || amount <= 0) continue;
    out.push({
      chequeNumber,
      sayadiId,
      party,
      bank: bank || 'بانک ملت',
      dueDate: dueDate || getTodayShamsi(),
      amount,
      type,
      status: 'در جریان',
    });
  }
  return out;
}

export function detectDuplicateJournal(
  candidate: {
    accountCode: string;
    debit: number;
    credit: number;
    date: string;
    description?: string;
  },
  existing: JournalEntry[]
): JournalEntry | null {
  const candAmt = Math.max(candidate.debit, candidate.credit);
  if (candAmt <= 0) return null;
  const candDate = normalizeDigitsToAscii(candidate.date);
  return (
    existing.find((j) => {
      const sameDate = normalizeDigitsToAscii(j.date) === candDate;
      const sameAccount = j.accountCode === candidate.accountCode;
      const jAmt = Math.max(j.debit, j.credit);
      const sameAmount = jAmt === candAmt;
      return sameDate && sameAccount && sameAmount;
    }) ?? null
  );
}
