export type ModuleId =
  | 'overview'
  | 'ledger'
  | 'invoices'
  | 'inventory'
  | 'assets'
  | 'reports'
  | 'sync';

export type UserRoleId = 'accountant' | 'manager' | 'warehouse';

export interface UserRoleMeta {
  id: UserRoleId;
  label: string;
  title: string;
  canApproveJournals: boolean;
  canCloseFiscalYear: boolean;
  canManageInventory: boolean;
  canReconcileBank: boolean;
  canManageInvoices: boolean;
  canManageAssets: boolean;
  canManageChecks: boolean;
  canManageFiscalSettings: boolean;
  canManageBackups: boolean;
}

export type CostCenter = 'central_warehouse' | 'fleet' | 'customs' | 'hq';

export interface CostCenterMeta {
  id: CostCenter;
  label: string;
  code: string;
  revenueBase: number;
  expenseBase: number;
}

export interface JournalLine {
  accountCode: string;
  accountTitle: string;
  amount: string;
  side: 'BD' | 'BS';
  costCenter?: CostCenter;
}

export interface JournalEntry {
  id: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  status: 'posted' | 'draft';
  costCenter?: CostCenter;
  lines: JournalLine[];
}

export interface ChartAccount {
  code: string;
  title: string;
  subCount: number;
  balanceLabel: string;
  group: 'asset' | 'liability' | 'pnl';
  icon: string;
  accentClass: string;
}

export interface InvoiceItem {
  id: string;
  counterparty: string;
  docNumber: string;
  dueDate: string;
  amount: number;
  type: 'ar' | 'ap';
  status: 'current' | 'due_soon' | 'pending' | 'settled';
  statusLabel: string;
}

export interface CheckScheduleItem {
  id: string;
  title: string;
  ref: string;
  amountLabel: string;
  tone: 'primary' | 'success' | 'neutral';
  settled?: boolean;
  sayadStatus?: 'registered' | 'pending_confirm';
  dueDateJalali?: string;
}

export interface FixedAsset {
  id: string;
  tag: string;
  name: string;
  cost: number;
  nbv: number;
  category: 'machinery' | 'fleet' | 'it';
  statusLabel: string;
  statusTone: 'success' | 'warning';
  acquisitionDate?: string;
  usefulLifeMonths?: number;
  salvageValue?: number;
  accumulatedDepreciation?: number;
  disposedAt?: string;
  disposalProceeds?: number;
}

export interface FifoBatch {
  id: string;
  sku: string;
  name: string;
  category: 'raw' | 'finished' | 'customs';
  receivedDate: string;
  qtyRemaining: number;
  unitCost: number;
  zone: string;
  status: 'available' | 'reorder' | 'in_customs';
}

export interface NotificationItem {
  id: string;
  title: string;
  subtitle: string;
  tone: 'primary' | 'neutral' | 'success';
  targetModule: ModuleId;
  read?: boolean;
}

export interface FiscalSettings {
  fiscalYear: string;
  moadianAutoSync: boolean;
  vatRate: number;
  costingMethod: 'FIFO' | 'WeightedAverage';
  currencyUnit: 'IRR' | 'IRT';
  fiscalClosed?: boolean;
}

export type AuditCategory = 'journal' | 'invoice' | 'inventory' | 'asset' | 'fiscal';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: UserRoleId;
  actorLabel: string;
  action: string;
  entityId: string;
  category: AuditCategory;
}

export interface BankTransaction {
  id: string;
  date: string;
  description: string;
  reference: string;
  amount: number;
  direction: 'CR' | 'DR';
}

export interface ReconcileMatch {
  transaction: BankTransaction;
  matchedInvoice: InvoiceItem | null;
  confidence: 'exact' | 'amount' | 'unmatched';
}

export type PrintDocPayload =
  | { kind: 'journal'; entry: JournalEntry; fiscalYear: string }
  | { kind: 'invoice'; invoice: InvoiceItem; fiscalYear: string; vatRate: number }
  | {
      kind: 'trial';
      reportTitle: string;
      fiscalYear: string;
      rows: [string, string, string, string, string, 'positive' | 'neutral' | 'primary'][];
      totalLabel: string;
      totalDr: string;
      totalCr: string;
      badge: string;
    };

export interface AccountInspectPayload {
  code: string;
  title: string;
  balanceLabel?: string;
  groupLabel?: string;
}

export interface MonthlyAnalyticsPoint {
  month: string;
  short: string;
  revenueM: number;
  expenseM: number;
  netM: number;
  revH: string;
  expH: string;
  info: string;
}

export interface AgingBucket {
  id: '0-30' | '31-60' | '61-90' | '90+';
  label: string;
  rangeLabel: string;
  amount: number;
  pct: number;
  toneClass: string;
  bgClass: string;
  note: string;
}

export interface RoleInsightData {
  roleId: UserRoleId;
  headline: string;
  subtitle: string;
  focusKpis: { label: string; value: string; toneClass: string }[];
  primaryCtaLabel: string;
  primaryModule: ModuleId;
  secondaryCtaLabel: string;
  secondaryAction: 'new_journal' | 'reconcile' | 'inventory_customs' | 'reports';
}

