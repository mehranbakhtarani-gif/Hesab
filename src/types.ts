export type ModuleId =
  | 'overview'
  | 'ledger'
  | 'invoices'
  | 'inventory'
  | 'assets'
  | 'reports';

export interface JournalLine {
  accountCode: string;
  accountTitle: string;
  amount: string;
  side: 'BD' | 'BS';
}

export interface JournalEntry {
  id: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  status: 'posted' | 'draft';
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
}
