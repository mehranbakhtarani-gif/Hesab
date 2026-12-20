export type NavTab =
  | 'overview'
  | 'ledger'
  | 'invoices'
  | 'inventory'
  | 'assets'
  | 'parties'
  | 'reports'
  | 'accounts'
  | 'currencies'
  | 'audit'
  | 'commercial'
  | 'corporate'
  | 'finance-ops'
  | 'warehouse-crm'
  | 'studio'
  | 'settings';

export type ThemeMode = 'light' | 'dark' | 'aura';

export type UserRole = 'chief_accountant' | 'cfo' | 'warehouse' | 'auditor' | 'supervisor';

export type CurrencyUnit = 'IRR' | 'IRT';
export type ForeignCurrencyCode = 'IRR' | 'USD' | 'EUR' | 'AED' | 'CNY' | 'TRY' | 'USDT';

export type TableDensity = 'comfortable' | 'compact';

export type PriceTierKey = 'wholesale' | 'partner' | 'retail' | 'vip';

export type MoadianInvoiceType = 'type1' | 'type2';

export type MoadianPatternKey =
  | '1_sale'
  | '2_currency'
  | '3_gold'
  | '4_contract'
  | '5_utility'
  | '6_airfare'
  | '7_export';

export type InvoiceFontFamily = 'vazirmatn' | 'iransans' | 'shabnam' | 'tahoma' | 'naskh';

export interface RbacPermissions {
  canCreateVoucher: boolean;
  canFinalizeVoucher: boolean;
  canIssueInvoice: boolean;
  canEditInventory: boolean;
  canManageTreasury: boolean;
  canManageCurrencies: boolean;
  canManageSettings: boolean;
  canManageBackups: boolean;
  canDeleteRecords: boolean;
}

export interface RbacOperatorRecord {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  active: boolean;
  permissions: RbacPermissions;
  pinHash?: string;
}

export interface LedgerStatus {
  id: string;
  title: string;
  codeRange: string;
  percent: number;
  status: 'active' | 'full';
  icon: string;
  subRows?: {
    title: string;
    code: string;
    balance: string;
    status: string;
    statusTone: 'success' | 'error';
  }[];
}

export type VoucherType = 'عمومی' | 'فروش' | 'خرید' | 'خزانه‌داری' | 'حقوق' | 'استهلاک';

export interface JournalEntry {
  id: string;
  docNumber: string;
  date: string;
  description: string;
  accountCode: string;
  accountName: string;
  costCenter?: string;
  partyName?: string;
  voucherType?: VoucherType;
  debit: number;
  credit: number;
  status: 'قطعی' | 'پیش‌نویس';
  reference?: string;
  lineItems?: {
    accountCode: string;
    accountName: string;
    description: string;
    partyName?: string;
    debit: number;
    credit: number;
  }[];
}

export type InvoiceType =
  | 'sale'
  | 'purchase'
  | 'proforma'
  | 'sale_return'
  | 'purchase_return'
  | 'waste';

export type InvoiceStatus =
  | 'تایید شده'
  | 'ارسال شده'
  | 'در انتظار تایید'
  | 'نیازمند اقدام'
  | 'تسویه شده'
  | 'پیش‌نویس'
  | 'ابطال‌شده';

export type AgingBucketKey = 'all' | '0_30' | '31_60' | '61_90' | 'over_90';

export type InvoiceSortField =
  | 'date'
  | 'grandTotal'
  | 'creditAmount'
  | 'partyName'
  | 'invoiceNumber';

export interface InvoiceItem {
  id: string;
  sku: string;
  productName: string;
  lotNumber?: string;
  /** Original invoice line for a purchase/sale return row. */
  sourceLineId?: string;
  cartonCount?: number;
  bobbinCount?: number;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPct: number;
  vatPct: number;
  lineTotal: number;
}

export interface InvoiceFifoConsumptionRecord {
  invoiceLineId: string;
  sourceInvoiceLineId?: string;
  inventoryItemId: string;
  sku: string;
  layerId: string;
  lotNumber: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  moadianTaxId?: string;
  moadianType?: MoadianInvoiceType;
  moadianPattern?: MoadianPatternKey;
  referenceTaxId?: string;
  isCorrective?: boolean;
  priceTier?: PriceTierKey;
  costCenter?: string;
  brokerName?: string;
  brokerCommissionPct?: number;
  isReserved?: boolean;
  stockPosted?: boolean;
  /** Exact FIFO source layers consumed when this invoice was posted. */
  fifoConsumptions?: InvoiceFifoConsumptionRecord[];
  /** Original invoice ID required for FIFO-linked returns. */
  sourceInvoiceId?: string;
  /** Matched purchase order; canonical payable remains the invoice ledger entry. */
  purchaseOrderId?: string;
  invoiceType: InvoiceType;
  partyName: string;
  partyCode?: string;
  partyPhone?: string;
  partyEmail?: string;
  partyNationalId?: string;
  warehouse: string;
  date: string;
  dueDate: string;
  subtotal: number;
  discountAmount: number;
  vatAmount: number;
  amount: number; // grandTotal in IRR
  paidAmount: number;
  creditAmount: number;
  currencyCode: ForeignCurrencyCode;
  exchangeRate: number;
  foreignAmount?: number;
  daysOverdue: number;
  status: InvoiceStatus;
  paymentTerms: string;
  notes?: string;
  sentAt?: string;
  sentVia?: string;
  items: InvoiceItem[];
}

export interface SavedInvoiceFilterPreset {
  id: string;
  label: string;
  filterType: 'all' | InvoiceType;
  quickFilter: string;
  onlyNeedsAction: boolean;
  onlyCreditOpen: boolean;
  onlyFx: boolean;
  agingBucket: AgingBucketKey;
}

export interface PartyRecord {
  id: string;
  code: string;
  name: string;
  partyType: 'customer' | 'vendor' | 'both' | 'broker';
  nationalId: string;
  economicCode: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  creditLimit: number;
  priceTier: PriceTierKey;
  discountPct: number;
  commissionRate?: number;
  openingBalance: number;
  status: 'فعال' | 'مسدود' | 'اعتبار محدود';
}

export interface AccountNode {
  code: string;
  title: string;
  level: 'group' | 'kol' | 'moein';
  parentCode?: string;
  group: 'دارایی' | 'بدهی' | 'سرمایه' | 'درآمد' | 'هزینه';
  normalSide: 'بد' | 'بس';
  requiresParty?: boolean;
}

export interface EmployeeRecord {
  id: string;
  personnelCode: string;
  fullName: string;
  nationalId: string;
  department: string;
  roleTitle: string;
  baseMonthlySalaryIrr: number;
  housingAllowanceIrr: number;
  groceryBonusIrr: number;
  childrenCount: number;
  active: boolean;
}

export interface CostCenterRecord {
  id: string;
  code: string;
  name: string;
  manager: string;
  monthlyBudgetIrr: number;
  actualExpenseIrr: number;
  status: 'فعال' | 'بسته';
}

export interface ImportDossier {
  id: string;
  cotageNumber: string;
  supplierName: string;
  customsOffice: string;
  goodsDescription: string;
  currencyCode: ForeignCurrencyCode;
  foreignTotal: number;
  customsDutyIrr: number;
  etaDate: string;
  status: 'در مسیر دریایی' | 'در گمرک' | 'ترخیص شده';
  clearedDate?: string;
  clearedSku?: string;
  clearedQty?: number;
  exchangeRateIrr?: number;
  freightIrr?: number;
  landedCostIrr?: number;
}

export interface SubcontractJob {
  id: string;
  orderNumber: string;
  contractorName: string;
  processType: 'رنگرزی' | 'بافندگی' | 'تکمیل و بسته‌بندی' | 'برش صنعتی';
  inputWeightKg: number;
  outputWeightKg: number;
  wagePerKgIrr: number;
  dueDate: string;
  status: 'در حال تولید' | 'تکمیل‌شده';
  journalDocNumber?: string;
}

export interface ChequeItem {
  id: string;
  chequeNumber: string;
  sayadiId?: string;
  party: string;
  bank: string;
  branchName?: string;
  issueDate?: string;
  dueDate: string;
  reason?: string;
  notes?: string;
  amount: number;
  type: 'دریافتنی' | 'پرداختنی';
  status: 'سررسید نزدیک' | 'در جریان' | 'پاس شده' | 'خرج شده' | 'برگشتی';
}

export interface FixedAsset {
  id: string;
  code: string;
  name: string;
  category: 'ماشین‌آلات انبار' | 'ساختمان و سوله' | 'تجهیزات IT' | 'ناوگان حمل‌ونقل';
  acquisitionDate: string;
  cost: number;
  accumulatedDepreciation: number;
  usefulLifeYears: number;
  method: 'خط مستقیم' | 'نزولی';
  status: 'فعال' | 'مستهلک کامل' | 'خارج از رده';
}

export interface TrialBalanceRow {
  code: string;
  title: string;
  group: 'دارایی' | 'بدهی' | 'سرمایه' | 'درآمد' | 'هزینه';
  openingDebit: number;
  openingCredit: number;
  turnoverDebit: number;
  turnoverCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface InventoryCostLayer {
  id: string;
  lotNumber: string;
  receivedDate: string;
  referenceDoc: string;
  qtyReceived: number;
  qtyRemaining: number;
  unitCost: number;
}

export interface InventoryItem {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  warehouse: string;
  shelfLocation?: string;
  originCountry?: string;
  denier?: string;
  netWeightPerCarton?: number;
  qtyOnHand: number;
  maxStockLevel?: number;
  unit: string;
  reorderPoint: number;
  fifoUnitCost: number;
  /** Remaining FIFO cost layers; legacy stock is initialized as one opening layer. */
  fifoLayers?: InventoryCostLayer[];
  purchasePrice?: number;
  salePriceWholesale?: number;
  salePricePartner?: number;
  salePriceRetail?: number;
  salePriceVip?: number;
  totalValue: number;
  lastBatchDate: string;
  lotNumber: string;
  cartonCount: number;
  bobbinCount?: number;
}

export interface WarehouseMovement {
  id: string;
  date: string;
  type: 'ورود' | 'خروج' | 'انتقال';
  sku: string;
  itemName: string;
  qty: number;
  unitCost: number;
  referenceDoc: string;
  warehouse: string;
}

export interface BankTransaction {
  id: string;
  date: string;
  bankName: string;
  description: string;
  amount: number;
  type: 'واریز' | 'برداشت';
  reconciled: boolean;
  matchedDocNumber?: string;
}

export interface CurrencyRate {
  code: ForeignCurrencyCode;
  title: string;
  rateToIrr: number;
  changePct: number;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  action: string;
  module: string;
  details: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  subtitle: string;
  tone: 'error' | 'info' | 'success';
  targetTab: NavTab;
  read?: boolean;
}

export interface MonthlyAnalyticsPoint {
  month: string;
  debit: number;
  credit: number;
  revenue: number;
  cogs: number;
  expense: number;
  netProfit: number;
}

export interface AgingBucketSummary {
  key: Exclude<AgingBucketKey, 'all'>;
  label: string;
  count: number;
  amount: number;
  percent: number;
}

export interface LocalSnapshotRecord {
  id: string;
  createdAt: string;
  label: string;
  journalCount: number;
  invoiceCount: number;
  payloadJson: string;
}

export type InvoiceTemplateStyle =
  | 'modern_textile'
  | 'official_tax'
  | 'holoo_classic'
  | 'compact_a5';

export type InvoicePaperSize = 'A4' | 'A5' | 'thermal_80mm' | 'thermal_58mm';

export type InvoiceUnitMode = '1_unit' | '2_units' | '3_units';

export type InvoiceAccentColor = 'teal' | 'navy' | 'emerald' | 'slate' | 'rose';

export type InvoiceColumnKey =
  | 'rowNum'
  | 'sku'
  | 'productName'
  | 'lot'
  | 'carton'
  | 'bobbin'
  | 'quantity'
  | 'unitPrice'
  | 'discount'
  | 'vat'
  | 'lineTotal';

export interface InvoiceColumnConfig {
  key: InvoiceColumnKey;
  label: string;
  visible: boolean;
}

export interface InvoicePrintSettings {
  template: InvoiceTemplateStyle;
  paperSize: InvoicePaperSize;
  unitDisplayMode: InvoiceUnitMode;
  accentColor: InvoiceAccentColor;
  fontFamily?: InvoiceFontFamily;
  fontSizeScale?: 'sm' | 'md' | 'lg';
  sectionOrder?: ('header' | 'parties' | 'items' | 'totals' | 'footer')[];
  logoDataUrl: string;
  logoPosition: 'right' | 'center' | 'left';
  logoSizePx: number;
  columnOrder: InvoiceColumnConfig[];
  customTitle: string;
  sellerAddress: string;
  sellerPhone: string;
  bankInfo: string;
  footerTerms: string;
  defaultPaymentTerms: string;
  defaultVatRate: number;
  defaultDiscountPct: number;
  defaultCurrency: ForeignCurrencyCode;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  showSku: boolean;
  showLotAndOrigin: boolean;
  showDiscountColumn: boolean;
  showVatColumn: boolean;
  showPartyBalance: boolean;
  showAmountInWords: boolean;
  showSignatures: boolean;
  showTaxQrBox: boolean;
}

export interface CompanySettings {
  companyName: string;
  nationalId: string;
  economicCode: string;
  registrationNumber: string;
  fiscalYear: string;
  taxRate: number;
  invoicePrefix: string;
  moadianMemoryId: string;
  address: string;
  phone: string;
  bankInfo: string;
}

export type RenderQualityMode = 'max_quality' | 'max_performance';
export type ConflictPolicy = 'lww' | 'manual' | 'server_wins';

export interface LocalAiModelConfig {
  id: string;
  name: string;
  provider: 'Ollama' | 'LM Studio' | 'LocalAI' | 'Gemini Cloud';
  size: string;
  version: string;
  latencyMs: number;
  accuracyScore: number;
  weight: number;
  enabled: boolean;
  description?: string;
}

export interface VoucherTemplateRecord {
  id: string;
  label: string;
  accountCode: string;
  accountName: string;
  voucherType: VoucherType;
  costCenter: string;
  description: string;
  amount: number;
}

export interface PettyCashFund {
  id: string;
  title: string;
  custodianName: string;
  accountCode: string;
  ceilingIrr: number;
  balanceIrr: number;
  lastReplenished: string;
}

export interface RecurringVoucherRule {
  id: string;
  title: string;
  dayOfMonth: number;
  accountCode: string;
  accountName: string;
  amountIrr: number;
  costCenter: string;
  active: boolean;
  lastRunDate?: string;
}

export interface BankLoanRecord {
  id: string;
  bankName: string;
  contractNumber: string;
  principalIrr: number;
  interestRatePct: number;
  totalInstallments: number;
  paidInstallments: number;
  monthlyInstallmentIrr: number;
  nextDueDate: string;
}

export interface DyeLotRecord {
  id: string;
  lotCode: string;
  shadeName: string;
  shadeHex: string;
  productName: string;
  dyeHouse: string;
  weightKg: number;
  cartonCount: number;
  qualityStatus: 'تایید QC' | 'در انتظار تست شید' | 'نیازمند تکرار رنگ';
  reworkCostIrr?: number;
  wasteJournalDocNumber?: string;
}

export interface WarehouseSlipRecord {
  id: string;
  slipNumber: string;
  date: string;
  slipType: 'حواله خروج' | 'برگه تحویل امانی' | 'برگه مرجوعی';
  partyName: string;
  warehouse: string;
  totalWeightKg: number;
  driverName: string;
  status: 'صادر شده' | 'تحویل مشتری';
  linkedSku?: string;
  linkedQty?: number;
  unitCostIrr?: number;
  fifoDeducted?: boolean;
  /** Original outbound slip for a customer return. */
  returnOfSlipId?: string;
  /** Exact FIFO layers consumed by this outbound slip; absent on legacy slips. */
  fifoAllocations?: { layerId: string; qty: number; unitCost: number; warehouse: string }[];
}

export interface BomFormulaRecord {
  id: string;
  outputSku: string;
  outputName: string;
  batchSizeKg: number;
  wastePct: number;
  components: { sku: string; name: string; qtyPerBatch: number }[];
}

export interface InstallmentPlanRecord {
  id: string;
  contractNumber: string;
  customerName: string;
  totalAmountIrr: number;
  downPaymentIrr: number;
  installmentsCount: number;
  paidCount: number;
  monthlyAmountIrr: number;
  nextDueDate: string;
}

export type RenderRateMode = 'auto' | '60fps' | 'high_refresh';

export interface CustomThemeColors {
  primaryHex: string;
  accentHex: string;
  warningHex: string;
  dangerHex: string;
}

export interface TopBarPreferences {
  showClock: boolean;
  showAudioToggle: boolean;
  showCurrencyToggle: boolean;
  showQuickSearch: boolean;
}

export interface OfflineQueueItem {
  id: string;
  module: 'invoices' | 'journals' | 'cheques' | 'inventory';
  title: string;
  timestamp: string;
  status: 'pending' | 'syncing' | 'conflict' | 'synced';
  retryCount: number;
  payloadSummary: string;
  localVersion?: string;
  serverVersion?: string;
}

export interface PartyFollowupNote {
  id: string;
  partyId: string;
  date: string;
  channel: 'تماس' | 'پیامک' | 'واتساپ' | 'حضوری';
  note: string;
  nextFollowupDate?: string;
}

export type ColumnPreferenceMap = Record<string, Record<string, boolean>>;

export interface FifoCostLayer {
  id: string;
  sku: string;
  productName: string;
  warehouse: string;
  date: string;
  lotNumber: string;
  initialQty: number;
  remainingQty: number;
  unitCost: number;
  sourceDoc: string;
}

export interface PairedPeerRecord {
  deviceId: string;
  deviceName: string;
  publicKeyB64: string;
  fingerprint: string;
  outboundToken: string;
  inboundToken: string;
  pairedAt: string;
  status: 'paired' | 'pending_reciprocal' | 'revoked';
  lastHealthCheckAt?: string;
  revocationPendingSync?: boolean;
}

export interface PairingChallenge {
  version: 1;
  kind: 'challenge';
  challengeId: string;
  issuerDeviceId: string;
  issuerDeviceName: string;
  issuerPublicKeyB64: string;
  issuerFingerprint: string;
  algorithm: 'Ed25519' | 'ECDSA-P256';
  nonceB64: string;
  issuedAt: string;
  expiresAt: string;
  signatureB64: string;
}

export interface PairingResponderOffer {
  version: 1;
  kind: 'offer';
  challengeId: string;
  responderDeviceId: string;
  responderDeviceName: string;
  responderPublicKeyB64: string;
  responderFingerprint: string;
  algorithm: 'Ed25519' | 'ECDSA-P256';
  tokenForIssuer: string;
  issuedAt: string;
  signatureB64: string;
}

export interface UserPreferences {
  displayName: string;
  email: string;
  phone: string;
  profilePhotoDataUrl?: string;
  language: 'fa-IR';
  calendar: 'jalali';
  currencyUnit: CurrencyUnit;
  tableDensity: TableDensity;
  privacyBlur: boolean;
  idleLockMinutes: 0 | 1 | 5 | 15;
  sessionPin: string;
  themeMode?: ThemeMode;
  uiAccentPreset?: string;
  customThemeColors?: CustomThemeColors;
  topBarPrefs?: TopBarPreferences;
  audioFeedbackEnabled?: boolean;
  renderQuality?: RenderQualityMode;
  renderRate?: RenderRateMode;
  virtualScrollEnabled?: boolean;
  nativeNotificationsEnabled?: boolean;
  autoBackupOnClose?: boolean;
  offlineVaultProtected?: boolean;
  offlineVaultPasswordHint?: string;
  deviceName?: string;
  p2pConflictPolicy?: ConflictPolicy;
  showAllModules?: boolean;
  aiVoiceOutput?: boolean;
  aiEnsembleEnabled?: boolean;
  selectedLocalModelId?: string;
  permissions: RbacPermissions;
}
