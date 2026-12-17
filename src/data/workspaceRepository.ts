import {
  INITIAL_ASSETS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CHECKS,
  INITIAL_FIFO_BATCHES,
  INITIAL_INVOICES,
  INITIAL_JOURNALS,
  INITIAL_NOTIFICATIONS,
  INITIAL_SETTINGS,
  USER_ROLES,
  formatMillionsLtr,
} from './accountingData';
import { openHesabDatabase, type HesabBackupRecord, type HesabDatabase, type HesabOutboxRecord, type SyncTombstoneRecord, type SyncInboxRecord, type WorkspaceMetaRecord } from './db';
import { buildSyncBatch, validateSyncBatch, validateSyncAcknowledgement, compareVersionVectors, type SyncAcknowledgement, type SyncBatch, type SyncOperationPacket } from './syncProtocol';
import { analyzeSyncConflict, resolveSyncConflict, validateInboundInvoiceRecord, validateInboundCheckRecord, validateInboundSupplierPaymentRecord, validateInboundSupplierInvoiceRecord, validateInboundPurchaseOrderRecord, type SyncConflictChoice } from './syncConflict';
import { applyPurchaseOrderReceipt, approvePurchaseOrder, markPurchaseOrderOrdered, type PurchaseOrderDraft } from './purchaseOrders';
import { buildSupplierInvoiceAccountingDraft, buildSupplierInvoicePaymentJournalDraft, buildSupplierInvoicePaymentReversalJournalDraft, buildSupplierInvoiceRecord, calculateSupplierInvoiceOutstanding, type SupplierInvoiceAccountMapping, type SupplierInvoiceInput, type SupplierInvoicePayment, type SupplierInvoicePaymentInput, type SupplierInvoiceRecord } from './supplierInvoices';
import type {
  AuditLogEntry,
  CheckScheduleItem,
  FiscalSettings,
  FixedAsset,
  FifoBatch,
  InvoiceItem,
  JournalEntry,
  NotificationItem,
  UserRoleId,
} from '../types';

export interface FixedAssetAccountMapping {
  machineryAsset: { code: string; title: string };
  fleetAsset: { code: string; title: string };
  itAsset: { code: string; title: string };
  accumulatedDepreciation: { code: string; title: string };
  depreciationExpense: { code: string; title: string };
  disposalLoss: { code: string; title: string };
  disposalGain: { code: string; title: string };
}

export const DEFAULT_FIXED_ASSET_ACCOUNT_MAPPING: FixedAssetAccountMapping = {
  machineryAsset: { code: '۱۵۱۰۰', title: 'ماشین‌آلات و تجهیزات' },
  fleetAsset: { code: '۱۵۲۰۰', title: 'وسائط نقلیه' },
  itAsset: { code: '۱۵۳۰۰', title: 'تجهیزات رایانه‌ای' },
  accumulatedDepreciation: { code: '۱۵۹۰۰', title: 'استهلاک انباشته دارایی‌های ثابت' },
  depreciationExpense: { code: '۸۰۲۰۱', title: 'هزینه استهلاک دارایی‌ها' },
  disposalLoss: { code: '۸۰۹۰۱', title: 'زیان واگذاری دارایی ثابت' },
  disposalGain: { code: '۷۰۹۰۱', title: 'سود واگذاری دارایی ثابت' },
};

export interface FixedAssetReconciliationRow {
  key: keyof FixedAssetAccountMapping;
  label: string;
  accountCode: string;
  subledgerBalance: number;
  ledgerBalance: number;
  difference: number;
  normalSide: 'debit' | 'credit';
}

export interface FixedAssetDocumentCheck {
  assetId: string;
  tag: string;
  name: string;
  acquisitionJournalId: string;
  acquisitionStatus: 'matched' | 'missing' | 'mismatch';
  disposalStatus: 'not_disposed' | 'matched' | 'missing' | 'mismatch';
}

export interface UnlinkedFixedAssetLedgerLine {
  journalId: string;
  journalDescription: string;
  accountCode: string;
  amount: number;
  side: 'BD' | 'BS';
}

function normalizeAccountingDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function parseJournalLineAmount(value: string): number | null {
  const normalized = normalizeAccountingDigits(value).replace(/[٬,،\s]/g, '').replace(/[−–]/g, '-');
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) ? Math.abs(parsed) : null;
}

export function reconcileFixedAssetDocuments(
  assets: FixedAsset[],
  journals: JournalEntry[],
  mapping: FixedAssetAccountMapping,
): { checks: FixedAssetDocumentCheck[]; unlinkedLedgerLines: UnlinkedFixedAssetLedgerLine[] } {
  validateFixedAssetAccountMapping(mapping);
  const posted = journals.filter((journal) => journal.status === 'posted');
  const controlCodes = new Set([
    mapping.machineryAsset.code, mapping.fleetAsset.code, mapping.itAsset.code,
    mapping.accumulatedDepreciation.code,
  ].map((code) => normalizeAccountingDigits(code.trim())));
  const recognizedJournalIds = new Set<string>();
  const checks = assets.map((asset): FixedAssetDocumentCheck => {
    const acquisitionJournalId = 'FA-ACQ-' + asset.id;
    const acquisition = posted.find((journal) => journal.id === acquisitionJournalId);
    let acquisitionStatus: FixedAssetDocumentCheck['acquisitionStatus'] = 'missing';
    if (acquisition) {
      recognizedJournalIds.add(acquisition.id);
      const assetLine = acquisition.lines.find((line) =>
        normalizeAccountingDigits(line.accountCode.trim()) === normalizeAccountingDigits(getFixedAssetAccount(mapping, asset.category).code.trim()) && line.side === 'BD');
      acquisitionStatus = assetLine && parseJournalLineAmount(assetLine.amount) === asset.cost ? 'matched' : 'mismatch';
    }
    const disposed = Boolean(asset.disposedAt || asset.statusLabel === 'واگذار شده');
    if (!disposed) {
      return { assetId: asset.id, tag: asset.tag, name: asset.name, acquisitionJournalId, acquisitionStatus, disposalStatus: 'not_disposed' };
    }
    const disposal = posted.find((journal) => journal.id.startsWith('FA-DSP-' + asset.id + '-'));
    let disposalStatus: FixedAssetDocumentCheck['disposalStatus'] = 'missing';
    if (disposal) {
      recognizedJournalIds.add(disposal.id);
      const creditAssetLine = disposal.lines.find((line) =>
        normalizeAccountingDigits(line.accountCode.trim()) === normalizeAccountingDigits(getFixedAssetAccount(mapping, asset.category).code.trim()) && line.side === 'BS');
      disposalStatus = creditAssetLine && parseJournalLineAmount(creditAssetLine.amount) === asset.cost ? 'matched' : 'mismatch';
    }
    return { assetId: asset.id, tag: asset.tag, name: asset.name, acquisitionJournalId, acquisitionStatus, disposalStatus };
  });
  const unlinkedLedgerLines: UnlinkedFixedAssetLedgerLine[] = [];
  for (const journal of posted) {
    for (const line of journal.lines) {
      if (!controlCodes.has(normalizeAccountingDigits(line.accountCode.trim()))) continue;
      if (recognizedJournalIds.has(journal.id)) continue;
      const amount = parseJournalLineAmount(line.amount);
      if (amount === null) continue;
      unlinkedLedgerLines.push({
        journalId: journal.id, journalDescription: journal.description,
        accountCode: line.accountCode, amount, side: line.side,
      });
    }
  }
  return { checks, unlinkedLedgerLines };
}

export function reconcileFixedAssetLedger(
  assets: FixedAsset[],
  journals: JournalEntry[],
  mapping: FixedAssetAccountMapping,
): FixedAssetReconciliationRow[] {
  validateFixedAssetAccountMapping(mapping);
  const activeAssets = assets.filter((asset) => !asset.disposedAt && asset.statusLabel !== 'واگذار شده');
  const accountSpecs: Array<{
    key: keyof FixedAssetAccountMapping;
    label: string;
    normalSide: 'debit' | 'credit';
    subledgerBalance: number;
  }> = [
    { key: 'machineryAsset', label: 'ماشین‌آلات و تجهیزات', normalSide: 'debit', subledgerBalance: activeAssets.filter((asset) => asset.category === 'machinery').reduce((sum, asset) => sum + asset.cost, 0) },
    { key: 'fleetAsset', label: 'وسائط نقلیه', normalSide: 'debit', subledgerBalance: activeAssets.filter((asset) => asset.category === 'fleet').reduce((sum, asset) => sum + asset.cost, 0) },
    { key: 'itAsset', label: 'تجهیزات رایانه‌ای', normalSide: 'debit', subledgerBalance: activeAssets.filter((asset) => asset.category === 'it').reduce((sum, asset) => sum + asset.cost, 0) },
    { key: 'accumulatedDepreciation', label: 'استهلاک انباشته', normalSide: 'credit', subledgerBalance: activeAssets.reduce((sum, asset) => sum + (asset.accumulatedDepreciation ?? Math.max(0, asset.cost - asset.nbv)), 0) },
  ];
  const ledgerNetByCode = new Map<string, number>();
  for (const journal of journals) {
    if (journal.status !== 'posted') continue;
    for (const line of journal.lines) {
      const amount = parseJournalLineAmount(String(line.amount));
      if (amount === null) continue;
      const signed = line.side === 'BD' ? amount : -amount;
      const normalizedCode = normalizeAccountingDigits(line.accountCode.trim());
      ledgerNetByCode.set(normalizedCode, (ledgerNetByCode.get(normalizedCode) ?? 0) + signed);
    }
  }
  return accountSpecs.map((spec) => {
    const account = mapping[spec.key];
    const net = ledgerNetByCode.get(normalizeAccountingDigits(account.code.trim())) ?? 0;
    const ledgerBalance = spec.normalSide === 'debit' ? net : -net;
    return {
      key: spec.key,
      label: spec.label,
      accountCode: account.code,
      subledgerBalance: spec.subledgerBalance,
      ledgerBalance,
      difference: ledgerBalance - spec.subledgerBalance,
      normalSide: spec.normalSide,
    };
  });
}

export interface HesabWorkspaceSnapshot {
  journals: JournalEntry[];
  invoices: InvoiceItem[];
  checks: CheckScheduleItem[];
  assets: FixedAsset[];
  batches: FifoBatch[];
  notifications: NotificationItem[];
  settings: FiscalSettings;
  depreciationPosted: boolean;
  auditLogs: AuditLogEntry[];
  isDark: boolean;
  currentRole: UserRoleId;
  fixedAssetAccountMapping: FixedAssetAccountMapping;
}

const META_INITIALIZED = 'workspace.initialized';
const META_SETTINGS = 'workspace.settings';
const META_DEPRECIATION = 'workspace.depreciationPosted';
const META_THEME = 'workspace.isDark';
const META_ROLE = 'workspace.currentRole';
const META_FIXED_ASSET_ACCOUNTS = 'workspace.fixedAssetAccountMapping';

const META_PURCHASE_ORDERS = 'inventory.purchaseOrders';
const META_SUPPLIER_INVOICES = 'purchasing.supplierInvoices';
const META_SUPPLIER_INVOICE_PAYMENTS = 'purchasing.supplierInvoicePayments';
const META_SUPPLIER_INVOICE_MAPPING = 'purchasing.supplierInvoiceAccountMapping';

/** Purchase drafts are persisted in workspace metadata and included in workspace backups. */
export const DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING: SupplierInvoiceAccountMapping = {
  inventory: { code: '', title: 'موجودی کالا' },
  accountsPayable: { code: '', title: 'حساب‌های پرداختنی تجاری' },
  purchasePriceVariance: { code: '', title: 'مغایرت بهای خرید' },
  bank: { code: '', title: 'بانک عملیاتی' },
};

export async function readSupplierInvoiceAccountMapping(): Promise<SupplierInvoiceAccountMapping> {
  const db = await openHesabDatabase();
  const record = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_MAPPING);
  const saved = (record?.value as Partial<SupplierInvoiceAccountMapping> | undefined) ?? {};
  return {
    inventory: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.inventory, ...saved.inventory },
    accountsPayable: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.accountsPayable, ...saved.accountsPayable },
    purchasePriceVariance: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.purchasePriceVariance, ...saved.purchasePriceVariance },
    bank: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.bank, ...saved.bank },
  };
}

/** Creates a reversal draft for a posted payment; it does not restore the payable balance yet. */
export async function createSupplierInvoicePaymentReversalAtomically(
  paymentId: string,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<{ payment: SupplierInvoicePayment; journal: JournalEntry }> {
  assertRoleCapability(actorRole, 'canManageInvoices');
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (!operationId || operationId.length > 200) throw new Error('شناسه عملیات معتبر نیست.');
  return db.transaction('rw', [db.workspaceMeta, db.journals, db.auditEvents, db.outbox], async () => {
    const paymentsMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_PAYMENTS);
    const payments = Array.isArray(paymentsMeta?.value) ? paymentsMeta.value as SupplierInvoicePayment[] : [];
    const paymentIndex = payments.findIndex((item) => item.id === paymentId);
    if (paymentIndex < 0) throw new Error('پرداخت تأمین‌کننده پیدا نشد.');
    const currentPayment = payments[paymentIndex];
    if (currentPayment.reversedAt) throw new Error('این پرداخت قبلاً برگشت شده است.');
    if (currentPayment.reversalJournalId) {
      const existingReversal = await db.journals.get(currentPayment.reversalJournalId);
      if (existingReversal) return { payment: currentPayment, journal: existingReversal };
      throw new Error('شناسه سند برگشت ثبت شده اما سند پیدا نشد.');
    }
    const originalJournal = await db.journals.get(`AP-PAY-${paymentId}`);
    if (!originalJournal || originalJournal.status !== 'posted') {
      throw new Error('برگشت فقط برای پرداختی مجاز است که سند پرداخت آن در دفتر کل قطعی شده باشد.');
    }
    const invoiceMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
    const supplierInvoices = Array.isArray(invoiceMeta?.value) ? invoiceMeta.value as SupplierInvoiceRecord[] : [];
    const supplierInvoice = supplierInvoices.find((invoice) => invoice.id === currentPayment.supplierInvoiceId);
    if (!supplierInvoice) throw new Error('فاکتور تأمین‌کننده مرتبط با پرداخت پیدا نشد.');
    const mappingMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_MAPPING);
    const savedMapping = (mappingMeta?.value as Partial<SupplierInvoiceAccountMapping> | undefined) ?? {};
    const mapping: SupplierInvoiceAccountMapping = {
      inventory: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.inventory, ...savedMapping.inventory },
      accountsPayable: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.accountsPayable, ...savedMapping.accountsPayable },
      purchasePriceVariance: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.purchasePriceVariance, ...savedMapping.purchasePriceVariance },
      bank: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.bank, ...savedMapping.bank },
    };
    const pendingPayment: SupplierInvoicePayment = {
      ...currentPayment,
      reversalJournalId: `AP-PAY-REV-${paymentId}`,
    };
    const draft = buildSupplierInvoicePaymentReversalJournalDraft(supplierInvoice, pendingPayment, mapping);
    const journal: JournalEntry = {
      id: draft.journalId, date: draft.date, description: draft.description,
      debit: draft.debit, credit: draft.credit, status: 'draft', lines: draft.lines,
    };
    if (await db.journals.get(journal.id)) throw new Error('سند برگشت این پرداخت قبلاً ایجاد شده است.');
    const nextPayments = [...payments];
    nextPayments[paymentIndex] = pendingPayment;
    await db.workspaceMeta.put({ key: META_SUPPLIER_INVOICE_PAYMENTS, value: nextPayments, updatedAt: new Date().toISOString() });
    await db.journals.add(journal);
    await persistAuditAndOutbox(
      db, operationId, 'journal', journal.id, 'create', journal,
      `ایجاد پیش‌نویس برگشت پرداخت ${currentPayment.bankReference}`, 'invoice', actorRole,
    );
    return { payment: pendingPayment, journal };
  });
}

/** Applies a reversal to the AP subledger only after its reversing journal is posted. */
export async function confirmSupplierInvoicePaymentReversalAtomically(
  paymentId: string,
  actorRole: UserRoleId,
): Promise<{ payment: SupplierInvoicePayment; payable: InvoiceItem; paidAmount: number; outstandingAmount: number }> {
  assertRoleCapability(actorRole, 'canManageInvoices');
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.invoices, db.journals, db.auditEvents, db.outbox], async () => {
    const paymentsMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_PAYMENTS);
    const payments = Array.isArray(paymentsMeta?.value) ? paymentsMeta.value as SupplierInvoicePayment[] : [];
    const paymentIndex = payments.findIndex((item) => item.id === paymentId);
    if (paymentIndex < 0) throw new Error('پرداخت تأمین‌کننده پیدا نشد.');
    const currentPayment = payments[paymentIndex];
    const invoiceMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
    const supplierInvoices = Array.isArray(invoiceMeta?.value) ? invoiceMeta.value as SupplierInvoiceRecord[] : [];
    const supplierInvoice = supplierInvoices.find((invoice) => invoice.id === currentPayment.supplierInvoiceId);
    if (!supplierInvoice) throw new Error('فاکتور تأمین‌کننده مرتبط با پرداخت پیدا نشد.');
    const payableId = `AP-${supplierInvoice.id}`;
    const payable = await db.invoices.get(payableId);
    if (!payable) throw new Error('حساب پرداختنی فاکتور پیدا نشد.');
    if (currentPayment.reversedAt) {
      const balance = calculateSupplierInvoiceOutstanding(supplierInvoice, payments);
      return { payment: currentPayment, payable, paidAmount: balance.paidAmount, outstandingAmount: balance.outstandingAmount };
    }
    if (!currentPayment.reversalJournalId) throw new Error('ابتدا پیش‌نویس سند برگشت پرداخت را ایجاد کنید.');
    const reversalJournal = await db.journals.get(currentPayment.reversalJournalId);
    if (!reversalJournal || reversalJournal.status !== 'posted') {
      throw new Error('اعمال برگشت پس از تأیید و قطعی شدن سند برگشت در دفتر کل امکان‌پذیر است.');
    }
    const reversedPayment: SupplierInvoicePayment = { ...currentPayment, reversedAt: new Date().toISOString() };
    const nextPayments = [...payments];
    nextPayments[paymentIndex] = reversedPayment;
    const balance = calculateSupplierInvoiceOutstanding(supplierInvoice, nextPayments);
    const updatedPayable: InvoiceItem = {
      ...payable,
      status: balance.outstandingAmount === 0 ? 'settled' : 'pending',
      statusLabel: balance.outstandingAmount === 0 ? 'تسویه شده' : `مانده پس از برگشت ${balance.outstandingAmount.toLocaleString('fa-IR')} ریال`,
    };
    await db.workspaceMeta.put({ key: META_SUPPLIER_INVOICE_PAYMENTS, value: nextPayments, updatedAt: reversedPayment.reversedAt! });
    await db.invoices.put(updatedPayable);
    await db.auditEvents.put(makeAuditEvent(
      operationId,
      `اعمال برگشت پرداخت فاکتور ${supplierInvoice.supplierInvoiceReference}`,
      payableId, actorRole, 'invoice',
    ));
    await persistAuditAndOutbox(
      db, `${operationId}:payment`, 'supplier_payment', reversedPayment.id, 'update',
      { payment: reversedPayment, supplierInvoice },
      'همگام‌سازی تأیید برگشت پرداخت تأمین‌کننده', 'invoice', actorRole,
    );
    return { payment: reversedPayment, payable: updatedPayable, paidAmount: balance.paidAmount, outstandingAmount: balance.outstandingAmount };
  });
}

export async function readSupplierInvoicePayments(): Promise<SupplierInvoicePayment[]> {
  const db = await openHesabDatabase();
  const record = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_PAYMENTS);
  return Array.isArray(record?.value) ? record.value as SupplierInvoicePayment[] : [];
}

/** Records a partial or final supplier payment and its balanced journal draft atomically. */
export async function recordSupplierInvoicePaymentAtomically(
  input: SupplierInvoicePaymentInput,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<{ payment: SupplierInvoicePayment; payable: InvoiceItem; journal: JournalEntry; paidAmount: number; outstandingAmount: number }> {
  assertRoleCapability(actorRole, 'canManageInvoices');
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (!operationId || operationId.length > 200) throw new Error('شناسه عملیات معتبر نیست.');
  return db.transaction('rw', [db.workspaceMeta, db.invoices, db.journals, db.auditEvents, db.outbox], async () => {
    const invoiceMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
    const supplierInvoices = Array.isArray(invoiceMeta?.value) ? invoiceMeta.value as SupplierInvoiceRecord[] : [];
    const supplierInvoice = supplierInvoices.find((invoice) => invoice.id === input.supplierInvoiceId);
    if (!supplierInvoice) throw new Error('فاکتور تأمین‌کننده برای این پرداخت پیدا نشد.');
    const payableId = `AP-${supplierInvoice.id}`;
    const supplierInvoiceJournal = await db.journals.get(`AP-INV-${supplierInvoice.id}`);
    if (!supplierInvoiceJournal || supplierInvoiceJournal.status !== 'posted') {
      throw new Error('ابتدا سند شناسایی بدهی فاکتور تأمین‌کننده را تأیید و قطعی کنید؛ سپس پرداخت ثبت می‌شود.');
    }
    const payable = await db.invoices.get(payableId);
    if (!payable || payable.type !== 'ap') throw new Error('سند پرداختنی متناظر با فاکتور پیدا نشد.');
    const paymentsMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_PAYMENTS);
    const payments = Array.isArray(paymentsMeta?.value) ? paymentsMeta.value as SupplierInvoicePayment[] : [];
    const mappingMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_MAPPING);
    const savedMapping = (mappingMeta?.value as Partial<SupplierInvoiceAccountMapping> | undefined) ?? {};
    const mapping: SupplierInvoiceAccountMapping = {
      inventory: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.inventory, ...savedMapping.inventory },
      accountsPayable: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.accountsPayable, ...savedMapping.accountsPayable },
      purchasePriceVariance: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.purchasePriceVariance, ...savedMapping.purchasePriceVariance },
      bank: { ...DEFAULT_SUPPLIER_INVOICE_ACCOUNT_MAPPING.bank, ...savedMapping.bank },
    };
    const priorOperation = await db.outbox.get(`${operationId}:payment`);
    if (priorOperation) {
      const priorPayment = payments.find((item) => item.id === input.id);
      if (priorOperation.entityType !== 'supplier_payment' || priorOperation.entityId !== input.id ||
          priorOperation.operation !== 'create' || !priorPayment ||
          priorPayment.supplierInvoiceId !== input.supplierInvoiceId ||
          priorPayment.amount !== input.amount || priorPayment.paymentDate !== input.paymentDate ||
          priorPayment.bankReference !== input.bankReference) {
        throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
      }
      const priorJournal = await db.journals.get(`AP-PAY-${priorPayment.id}`);
      if (!priorJournal) throw new Error('عملیات قبلی ثبت شده اما سند پرداخت پیدا نشد.');
      const currentBalance = calculateSupplierInvoiceOutstanding(supplierInvoice, payments);
      const currentPayable = await db.invoices.get(payableId);
      if (!currentPayable) throw new Error('حساب پرداختنی فاکتور پیدا نشد.');
      return {
        payment: priorPayment, payable: currentPayable, journal: priorJournal,
        paidAmount: currentBalance.paidAmount, outstandingAmount: currentBalance.outstandingAmount,
      };
    }
    const createdAt = new Date().toISOString();
    const payment: SupplierInvoicePayment = { ...input, createdAt };
    const journalDraft = buildSupplierInvoicePaymentJournalDraft(supplierInvoice, payment, mapping);
    const existingReferences = payments.some((item) =>
      item.bankReference.trim().toLocaleLowerCase() === payment.bankReference.trim().toLocaleLowerCase()
    );
    if (existingReferences) throw new Error('شماره مرجع بانکی این پرداخت قبلاً ثبت شده است.');
    const balance = calculateSupplierInvoiceOutstanding(supplierInvoice, payments);
    if (payment.amount > balance.outstandingAmount) throw new Error('مبلغ پرداخت از مانده بدهی بیشتر است.');
    if (payments.some((item) => item.id === payment.id) || await db.journals.get(journalDraft.journalId)) {
      throw new Error('شناسه پرداخت یا سند حسابداری تکراری است.');
    }
    const nextPayments = [payment, ...payments];
    const nextBalance = calculateSupplierInvoiceOutstanding(supplierInvoice, nextPayments);
    const updatedPayable: InvoiceItem = {
      ...payable,
      status: nextBalance.outstandingAmount === 0 ? 'settled' : 'pending',
      statusLabel: nextBalance.outstandingAmount === 0 ? 'تسویه شده' : `پرداخت جزئی · مانده ${nextBalance.outstandingAmount.toLocaleString('fa-IR')} ریال`,
    };
    const journal: JournalEntry = {
      id: journalDraft.journalId, date: journalDraft.date, description: journalDraft.description,
      debit: journalDraft.debit, credit: journalDraft.credit, status: 'draft', lines: journalDraft.lines,
    };
    await db.workspaceMeta.put({ key: META_SUPPLIER_INVOICE_PAYMENTS, value: nextPayments, updatedAt: createdAt });
    await db.invoices.put(updatedPayable);
    await db.journals.add(journal);
    await db.auditEvents.put(makeAuditEvent(
      operationId,
      `ثبت پرداخت ${payment.amount.toLocaleString('fa-IR')} ریال برای فاکتور ${supplierInvoice.supplierInvoiceReference}`,
      payableId, actorRole, 'invoice',
    ));
    await persistAuditAndOutbox(
      db, `${operationId}:journal`, 'journal', journal.id, 'create', journal,
      'ایجاد پیش‌نویس سند پرداخت تأمین‌کننده', 'journal', actorRole,
    );
    await persistAuditAndOutbox(
      db, `${operationId}:payment`, 'supplier_payment', payment.id, 'create',
      { payment, supplierInvoice }, 'همگام‌سازی سابقه پرداخت تأمین‌کننده', 'invoice', actorRole,
    );
    return {
      payment, payable: updatedPayable, journal,
      paidAmount: nextBalance.paidAmount, outstandingAmount: nextBalance.outstandingAmount,
    };
  });
}

export async function readSupplierInvoices(): Promise<SupplierInvoiceRecord[]> {
  const db = await openHesabDatabase();
  const record = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
  return Array.isArray(record?.value) ? record.value as SupplierInvoiceRecord[] : [];
}

/** Atomically stores supplier invoice, AP subledger item and a balanced journal draft. */
export async function createSupplierInvoiceAtomically(
  input: SupplierInvoiceInput,
  mapping: SupplierInvoiceAccountMapping,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<{ supplierInvoice: SupplierInvoiceRecord; payable: InvoiceItem; journal: JournalEntry }> {
  assertRoleCapability(actorRole, 'canManageInvoices');
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (!operationId || operationId.length > 200) throw new Error('شناسه عملیات معتبر نیست.');
  return db.transaction('rw', [db.workspaceMeta, db.invoices, db.journals, db.auditEvents, db.outbox], async () => {
    const orderRecord = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
    const orders = Array.isArray(orderRecord?.value) ? orderRecord.value as PurchaseOrderDraft[] : [];
    const order = orders.find((item) => item.id === input.purchaseOrderId);
    if (!order) throw new Error('سفارش خرید مرتبط با فاکتور پیدا نشد.');
    const invoiceRecord = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
    const existing = Array.isArray(invoiceRecord?.value) ? invoiceRecord.value as SupplierInvoiceRecord[] : [];
    const supplierInvoice = buildSupplierInvoiceRecord(order, input, existing);
    const journalDraft = buildSupplierInvoiceAccountingDraft(supplierInvoice, mapping);
    const payableId = `AP-${supplierInvoice.id}`;
    const payable: InvoiceItem = {
      id: payableId,
      counterparty: supplierInvoice.supplierName,
      docNumber: supplierInvoice.supplierInvoiceReference,
      dueDate: supplierInvoice.dueDate,
      amount: supplierInvoice.totalAmount,
      type: 'ap',
      status: 'pending',
      statusLabel: 'در انتظار پرداخت',
    };
    const journal: JournalEntry = {
      ...journalDraft,
      id: journalDraft.journalId,
      status: 'draft',
      lines: journalDraft.lines,
    };
    if (await assertOperationRetry(db, operationId, 'invoice', payableId, 'create', payable)) {
      const currentPayable = await db.invoices.get(payableId);
      const currentJournal = await db.journals.get(journal.id);
      if (currentPayable && currentJournal) return { supplierInvoice, payable: currentPayable, journal: currentJournal };
      throw new Error('عملیات قبلی ثبت شده اما اسناد مرتبط کامل نیستند.');
    }
    if (await db.invoices.get(payableId) || await db.journals.get(journal.id)) {
      throw new Error('شناسه فاکتور یا سند حسابداری قبلاً ثبت شده است.');
    }
    await db.workspaceMeta.put({ key: META_SUPPLIER_INVOICE_MAPPING, value: mapping, updatedAt: new Date().toISOString() });
    const nextInvoices = [supplierInvoice, ...existing];
    await db.workspaceMeta.put({ key: META_SUPPLIER_INVOICES, value: nextInvoices, updatedAt: new Date().toISOString() });
    await db.invoices.add(payable);
    await db.journals.add(journal);
    await persistAuditAndOutbox(
      db, operationId, 'invoice', payableId, 'create',
      payable,
      `ثبت فاکتور تأمین‌کننده ${supplierInvoice.supplierInvoiceReference} و ایجاد پیش‌نویس سند پرداختنی`,
      'invoice', actorRole,
    );
    await persistAuditAndOutbox(
      db, `${operationId}:journal`, 'journal', journal.id, 'create', journal,
      'ایجاد پیش‌نویس سند حسابداری فاکتور تأمین‌کننده', 'journal', actorRole,
    );
    await persistAuditAndOutbox(
      db, `${operationId}:supplier-invoice`, 'supplier_invoice', supplierInvoice.id, 'create',
      supplierInvoice, 'همگام‌سازی اطلاعات فاکتور تأمین‌کننده', 'invoice', actorRole,
    );
    return { supplierInvoice, payable, journal };
  });
}

export async function readPurchaseOrders(): Promise<PurchaseOrderDraft[]> {
  const db = await openHesabDatabase();
  const record = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
  return Array.isArray(record?.value) ? record.value as PurchaseOrderDraft[] : [];
}

/** Creates a durable draft only; it does not approve, send, or post a supplier order. */
export async function createPurchaseOrderDraftAtomically(
  draft: PurchaseOrderDraft,
  actorRole: UserRoleId,
): Promise<PurchaseOrderDraft> {
  assertRoleCapability(actorRole, 'canManageInventory');
  if (draft.status !== 'draft' || !validateInboundPurchaseOrderRecord(draft)) {
    throw new Error('اطلاعات پیش‌نویس سفارش خرید معتبر نیست.');
  }
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.auditEvents, db.outbox], async () => {
    const current = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
    const orders = Array.isArray(current?.value) ? current.value as PurchaseOrderDraft[] : [];
    if (orders.some((order) => order.id === draft.id)) throw new Error('شناسه سفارش خرید تکراری است.');
    const next = [draft, ...orders];
    await db.workspaceMeta.put({
      key: META_PURCHASE_ORDERS,
      value: next,
      updatedAt: new Date().toISOString(),
    });
    await persistAuditAndOutbox(
      db, `${operationId}:purchase-order`, 'purchase_order', draft.id, 'create', draft,
      'ایجاد پیش‌نویس سفارش خرید از برنامه تأمین', 'inventory', actorRole,
    );
    return draft;
  });
}


/** Manager approval is an internal control only; no supplier communication is performed. */
export async function approvePurchaseOrderAtomically(
  purchaseOrderId: string,
  actorRole: UserRoleId,
): Promise<PurchaseOrderDraft> {
  if (actorRole !== 'manager') throw new Error('تأیید سفارش خرید فقط با مجوز مدیر مالی امکان‌پذیر است.');
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.auditEvents, db.outbox], async () => {
    const current = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
    const orders = Array.isArray(current?.value) ? current.value as PurchaseOrderDraft[] : [];
    const index = orders.findIndex((order) => order.id === purchaseOrderId);
    if (index < 0) throw new Error('سفارش خرید موردنظر پیدا نشد.');
    const approved = approvePurchaseOrder(orders[index], actorRole);
    const next = [...orders];
    next[index] = approved;
    await db.workspaceMeta.put({
      key: META_PURCHASE_ORDERS,
      value: next,
      updatedAt: new Date().toISOString(),
    });
    await persistAuditAndOutbox(
      db, operationId, 'purchase_order', purchaseOrderId, 'update', approved,
      'تأیید مدیریتی سفارش خرید (بدون ارسال به تأمین‌کننده)', 'inventory', actorRole,
    );
    return approved;
  });
}


/** Stores supplier confirmation entered by the user; no external dispatch is performed. */
export async function markPurchaseOrderOrderedAtomically(
  purchaseOrderId: string,
  supplierName: string,
  supplierOrderReference: string,
  actorRole: UserRoleId,
  expectedDeliveryDate?: string,
): Promise<PurchaseOrderDraft> {
  if (actorRole !== 'manager') throw new Error('ثبت سفارش نزد تأمین‌کننده فقط با مجوز مدیر مالی امکان‌پذیر است.');
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.auditEvents, db.outbox], async () => {
    const current = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
    const orders = Array.isArray(current?.value) ? current.value as PurchaseOrderDraft[] : [];
    const index = orders.findIndex((order) => order.id === purchaseOrderId);
    if (index < 0) throw new Error('سفارش خرید موردنظر پیدا نشد.');
    const ordered = markPurchaseOrderOrdered(
      orders[index], actorRole, supplierName, supplierOrderReference, new Date().toISOString(), expectedDeliveryDate,
    );
    const next = [...orders];
    next[index] = ordered;
    await db.workspaceMeta.put({
      key: META_PURCHASE_ORDERS,
      value: next,
      updatedAt: new Date().toISOString(),
    });
    await persistAuditAndOutbox(
      db, operationId, 'purchase_order', purchaseOrderId, 'update', ordered,
      'ثبت سفارش نزد تأمین‌کننده با اطلاعات واردشده', 'inventory', actorRole,
    );
    return ordered;
  });
}


export interface PurchaseOrderReceiptResult {
  order: PurchaseOrderDraft;
  batch: FifoBatch;
}

/** Receives part or all of one ordered line, creates a FIFO layer and updates the order atomically. */
export async function receivePurchaseOrderLineAtomically(
  purchaseOrderId: string,
  sku: string,
  quantity: number,
  actualUnitCost: number,
  actorRole: UserRoleId,
): Promise<PurchaseOrderReceiptResult> {
  assertRoleCapability(actorRole, 'canManageInventory');
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('مقدار دریافتی باید عدد صحیح مثبت باشد.');
  if (!Number.isFinite(actualUnitCost) || actualUnitCost < 0) throw new Error('بهای واقعی واحد معتبر نیست.');
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.inventoryBatches, db.auditEvents, db.outbox], async () => {
    const current = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
    const orders = Array.isArray(current?.value) ? current.value as PurchaseOrderDraft[] : [];
    const orderIndex = orders.findIndex((order) => order.id === purchaseOrderId);
    if (orderIndex < 0) throw new Error('سفارش خرید موردنظر پیدا نشد.');
    const order = orders[orderIndex];
    if (order.status !== 'ordered' && order.status !== 'partially_received') {
      throw new Error('دریافت کالا فقط برای سفارش‌گذاری‌شده امکان‌پذیر است.');
    }
    const line = order.lines.find((item) => item.sku === sku);
    if (!line) throw new Error('قلم کالا در سفارش خرید پیدا نشد.');
    const batchId = `RCV-${operationId}`;
    const nextOrder = applyPurchaseOrderReceipt(order, sku, quantity, actualUnitCost, batchId);
    const batch: FifoBatch = {
      id: batchId,
      sku: line.sku,
      name: line.name,
      category: line.category,
      receivedDate: new Date().toLocaleDateString('fa-IR'),
      qtyRemaining: quantity,
      unitCost: actualUnitCost,
      zone: line.zone,
      status: 'available',
    };
    const nextOrders = [...orders];
    nextOrders[orderIndex] = nextOrder;
    await db.inventoryBatches.add(batch);
    await db.workspaceMeta.put({
      key: META_PURCHASE_ORDERS,
      value: nextOrders,
      updatedAt: new Date().toISOString(),
    });
    await persistAuditAndOutbox(
      db, operationId, 'inventory', batch.id, 'create', batch,
      `دریافت ${quantity} واحد از سفارش خرید ${purchaseOrderId} (${sku})`, 'inventory', actorRole,
    );
    await persistAuditAndOutbox(
      db, `${operationId}:purchase-order`, 'purchase_order', nextOrder.id, 'update', nextOrder,
      `به‌روزرسانی وضعیت دریافت سفارش خرید ${purchaseOrderId}`, 'inventory', actorRole,
    );
    return { order: nextOrder, batch };
  });
}


function getFixedAssetAccount(mapping: FixedAssetAccountMapping, category: FixedAsset['category']) {
  return category === 'fleet' ? mapping.fleetAsset : category === 'it' ? mapping.itAsset : mapping.machineryAsset;
}

function validateFixedAssetAccountMapping(mapping: FixedAssetAccountMapping): void {
  const entries = Object.entries(mapping);
  if (entries.length !== 7 || entries.some(([, account]) =>
    !account || typeof account.code !== 'string' || !account.code.trim() ||
    typeof account.title !== 'string' || !account.title.trim()
  )) {
    throw new Error('تمام کدها و عناوین حساب‌های دفتر اموال باید تکمیل شوند.');
  }
  const codes = entries.map(([, account]) => account.code.trim());
  if (new Set(codes).size !== codes.length) {
    throw new Error('کد حساب‌های دفتر اموال باید یکتا باشند.');
  }
}

export async function updateFixedAssetAccountMappingAtomically(
  mapping: FixedAssetAccountMapping,
  actorRole: UserRoleId,
): Promise<FixedAssetAccountMapping> {
  assertRoleCapability(actorRole, 'canManageAssets');
  validateFixedAssetAccountMapping(mapping);
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  const normalized = Object.fromEntries(Object.entries(mapping).map(([key, account]) => [
    key, { code: account.code.trim(), title: account.title.trim() },
  ])) as unknown as FixedAssetAccountMapping;
  return db.transaction('rw', [db.workspaceMeta, db.auditEvents, db.outbox], async () => {
    const previous = await db.workspaceMeta.get(META_FIXED_ASSET_ACCOUNTS);
    await db.workspaceMeta.put({ key: META_FIXED_ASSET_ACCOUNTS, value: normalized, updatedAt: new Date().toISOString() });
    await persistAuditAndOutbox(
      db, operationId, 'settings', META_FIXED_ASSET_ACCOUNTS, 'update',
      { before: previous?.value ?? DEFAULT_FIXED_ASSET_ACCOUNT_MAPPING, after: normalized },
      'به‌روزرسانی کدینگ حساب‌های دفتر اموال', 'asset', actorRole,
    );
    return normalized;
  });
}

async function readFixedAssetAccountMapping(db: HesabDatabase): Promise<FixedAssetAccountMapping> {
  const record = await db.workspaceMeta.get(META_FIXED_ASSET_ACCOUNTS);
  const mapping = (record?.value as FixedAssetAccountMapping | undefined) ?? DEFAULT_FIXED_ASSET_ACCOUNT_MAPPING;
  validateFixedAssetAccountMapping(mapping);
  return mapping;
}

function newOperationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `op-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function makeAuditEvent(
  operationId: string,
  action: string,
  entityId: string,
  actorRole: UserRoleId,
  category: AuditLogEntry['category'],
): AuditLogEntry {
  return {
    id: `audit-${operationId}`,
    timestamp: new Date().toISOString(),
    actorRole,
    actorLabel: USER_ROLES[actorRole].label,
    action,
    entityId,
    category,
  };
}

function assertBalancedJournal(entry: JournalEntry): void {
  if (!Number.isFinite(entry.debit) || !Number.isFinite(entry.credit)) {
    throw new Error('مبالغ بدهکار و بستانکار باید عدد معتبر باشند.');
  }
  if (entry.debit < 0 || entry.credit < 0 || Math.abs(entry.debit - entry.credit) > 0.000001) {
    throw new Error('سند حسابداری نامتوازن است؛ ثبت عملیات متوقف شد.');
  }
  if (!Array.isArray(entry.lines) || entry.lines.length < 2) {
    throw new Error('سند باید حداقل دو سطر حسابداری داشته باشد.');
  }
}

function assertRoleCapability(
  actorRole: UserRoleId,
  capability: 'canApproveJournals' | 'canCloseFiscalYear' | 'canManageInventory' | 'canManageInvoices' | 'canManageAssets' | 'canManageChecks' | 'canManageFiscalSettings' | 'canManageBackups',
): void {
  if (!USER_ROLES[actorRole]?.[capability]) {
    const messages = {
      canApproveJournals: 'این نقش مجوز تأیید اسناد حسابداری را ندارد.',
      canCloseFiscalYear: 'بستن سال مالی فقط با مجوز مدیر مالی امکان‌پذیر است.',
      canManageInventory: 'این نقش مجوز عملیات انبار را ندارد.',
      canManageInvoices: 'این نقش مجوز مدیریت فاکتورها را ندارد.',
      canManageAssets: 'این نقش مجوز مدیریت دارایی‌های ثابت را ندارد.',
      canManageChecks: 'این نقش مجوز تعیین‌تکلیف چک‌ها را ندارد.',
      canManageFiscalSettings: 'تغییر تنظیمات قانونی فقط با مجوز مدیر مالی امکان‌پذیر است.',
      canManageBackups: 'بازیابی نسخه پشتیبان فقط با مجوز مدیر مالی امکان‌پذیر است.',
    };
    throw new Error(messages[capability]);
  }
}

function assertEntityManagementCapability(entityType: TombstoneEntityType, actorRole: UserRoleId): void {
  if (entityType === 'journal') return assertRoleCapability(actorRole, 'canApproveJournals');
  if (entityType === 'invoice') return assertRoleCapability(actorRole, 'canManageInvoices');
  if (entityType === 'check') return assertRoleCapability(actorRole, 'canManageChecks');
  if (entityType === 'inventory') return assertRoleCapability(actorRole, 'canManageInventory');
  if (entityType === 'asset') return assertRoleCapability(actorRole, 'canManageAssets');
}

function commitJournalOperation(
  db: HesabDatabase,
  entry: JournalEntry,
  operationId: string,
  operation: HesabOutboxRecord['operation'],
  actorRole: UserRoleId,
  action: string,
): Promise<JournalEntry> {
  assertBalancedJournal(entry);
  if (operation === 'post') assertRoleCapability(actorRole, 'canApproveJournals');

  return db.transaction('rw', db.journals, db.auditEvents, db.outbox, async () => {
    const priorOperation = await db.outbox.get(operationId);
    if (priorOperation) {
      if (priorOperation.entityType !== 'journal' || priorOperation.entityId !== entry.id ||
          priorOperation.operation !== operation ||
          JSON.stringify(priorOperation.payload) !== JSON.stringify(entry)) {
        throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
      }
      const existing = await db.journals.get(entry.id);
      if (existing) return existing;
      throw new Error('شناسه عملیات قبلاً مصرف شده اما سند متناظر پیدا نشد.');
    }

    const current = await db.journals.get(entry.id);
    if (operation === 'create' && current) {
      throw new Error('شناسه این سند قبلاً وجود دارد.');
    }
    if (operation === 'post' && (!current || current.status !== 'draft')) {
      throw new Error('فقط سند پیش‌نویس موجود قابل تأیید است.');
    }

    await db.journals.put(entry);
    const audit = makeAuditEvent(operationId, action, entry.id, actorRole, 'journal');
    await db.auditEvents.put(audit);

    const now = new Date().toISOString();
    await db.outbox.add({
      operationId,
      entityType: 'journal',
      entityId: entry.id,
      operation,
      payload: entry,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      retryCount: 0,
    });

    return entry;
  });
}

/**
 * Initializes a fresh Hesab workspace with demo seed records, or loads the
 * already committed workspace. Legacy localStorage is intentionally ignored.
 */
export async function initializeHesabWorkspace(): Promise<HesabWorkspaceSnapshot> {
  const db = await openHesabDatabase();

  return db.transaction(
    'rw',
    [db.workspaceMeta, db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets, db.notifications, db.auditEvents],
    async () => {
      const initialized = await db.workspaceMeta.get(META_INITIALIZED);
      if (!initialized) {
        await db.journals.bulkPut(INITIAL_JOURNALS);
        await db.invoices.bulkPut(INITIAL_INVOICES);
        await db.checks.bulkPut(INITIAL_CHECKS);
        await db.inventoryBatches.bulkPut(INITIAL_FIFO_BATCHES);
        await db.assets.bulkPut(INITIAL_ASSETS);
        await db.notifications.bulkPut(INITIAL_NOTIFICATIONS);
        await db.auditEvents.bulkPut(INITIAL_AUDIT_LOGS);
        const now = new Date().toISOString();
        await db.workspaceMeta.bulkPut([
          { key: META_SETTINGS, value: INITIAL_SETTINGS, updatedAt: now },
          { key: META_DEPRECIATION, value: false, updatedAt: now },
          { key: META_THEME, value: false, updatedAt: now },
          { key: META_ROLE, value: 'accountant', updatedAt: now },
          { key: META_FIXED_ASSET_ACCOUNTS, value: DEFAULT_FIXED_ASSET_ACCOUNT_MAPPING, updatedAt: now },
          { key: META_INITIALIZED, value: true, updatedAt: now },
        ]);
      }

      const [journals, invoices, checks, assets, batches, notifications, auditLogs] =
        await Promise.all([
          db.journals.toArray(),
          db.invoices.toArray(),
          db.checks.toArray(),
          db.assets.toArray(),
          db.inventoryBatches.toArray(),
          db.notifications.toArray(),
          db.auditEvents.orderBy('timestamp').reverse().toArray(),
        ]);
      const meta = await db.workspaceMeta.bulkGet([
        META_SETTINGS,
        META_DEPRECIATION,
        META_THEME,
        META_ROLE,
        META_FIXED_ASSET_ACCOUNTS,
      ]);
      const values = new Map<string, unknown>();
      meta.forEach((item) => {
        if (item) values.set(item.key, item.value);
      });

      return {
        journals,
        invoices,
        checks,
        assets,
        batches,
        notifications,
        auditLogs,
        settings: (values.get(META_SETTINGS) as FiscalSettings | undefined) ?? INITIAL_SETTINGS,
        depreciationPosted: Boolean(values.get(META_DEPRECIATION)),
        isDark: Boolean(values.get(META_THEME)),
        currentRole: (values.get(META_ROLE) as UserRoleId | undefined) ?? 'accountant',
        fixedAssetAccountMapping: (values.get(META_FIXED_ASSET_ACCOUNTS) as FixedAssetAccountMapping | undefined) ?? DEFAULT_FIXED_ASSET_ACCOUNT_MAPPING,
      };
    },
  );
}

export async function createJournalAtomically(
  entry: JournalEntry,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<JournalEntry> {
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  const db = await openHesabDatabase();
  return commitJournalOperation(
    db,
    entry,
    operationId,
    'create',
    actorRole,
    `ثبت سند روزنامه: ${entry.description}`,
  );
}

export async function finalizeJournalAtomically(
  id: string,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<JournalEntry> {
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  const db = await openHesabDatabase();
  const current = await db.journals.get(id);
  if (!current) throw new Error('سند موردنظر پیدا نشد.');
  const posted = { ...current, status: 'posted' as const };
  return commitJournalOperation(
    db,
    posted,
    operationId,
    'post',
    actorRole,
    'تأیید قطعی سند پیش‌نویس',
  );
}


export interface SyncInboxSummary {
  accepted: number;
  duplicates: number;
  conflicts: number;
  ready: number;
}

const SYNC_INBOX_PREFIX = 'sync.inbox:';

async function readSyncEntityForInbox(
  db: HesabDatabase,
  packet: SyncOperationPacket,
): Promise<{ record: unknown | null; tombstone: SyncTombstoneRecord | null }> {
  if (packet.entityType === 'settings') return { record: null, tombstone: null };
  if (packet.entityType === 'purchase_order') {
    const ordersMeta = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
    const orders = Array.isArray(ordersMeta?.value) ? ordersMeta.value as PurchaseOrderDraft[] : [];
    return { record: orders.find((item) => item.id === packet.entityId) ?? null, tombstone: null };
  }
  if (packet.entityType === 'supplier_invoice') {
    const invoicesMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
    const invoices = Array.isArray(invoicesMeta?.value) ? invoicesMeta.value as SupplierInvoiceRecord[] : [];
    return { record: invoices.find((item) => item.id === packet.entityId) ?? null, tombstone: null };
  }
  if (packet.entityType === 'supplier_payment') {
    const paymentsMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_PAYMENTS);
    const payments = Array.isArray(paymentsMeta?.value) ? paymentsMeta.value as SupplierInvoicePayment[] : [];
    const payment = payments.find((item) => item.id === packet.entityId) ?? null;
    if (!payment) return { record: null, tombstone: null };
    const invoiceMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
    const invoices = Array.isArray(invoiceMeta?.value) ? invoiceMeta.value as SupplierInvoiceRecord[] : [];
    const supplierInvoice = invoices.find((item) => item.id === payment.supplierInvoiceId) ?? null;
    return { record: { payment, supplierInvoice }, tombstone: null };
  }
  const entityType = packet.entityType as TombstoneEntityType;
  const [record, tombstone] = await Promise.all([
    readTombstoneEntity(db, entityType, packet.entityId),
    db.syncTombstones.get(`${entityType}:${packet.entityId}`),
  ]);
  return { record: record ?? null, tombstone: tombstone ?? null };
}

function getIncomingTombstone(packet: SyncOperationPacket): SyncTombstoneRecord | null {
  if (packet.operation !== 'delete' || !packet.payload || typeof packet.payload !== 'object') return null;
  const candidate = (packet.payload as { tombstone?: unknown }).tombstone;
  if (!candidate || typeof candidate !== 'object') return null;
  const tombstone = candidate as SyncTombstoneRecord;
  if (tombstone.entityType !== packet.entityType || tombstone.entityId !== packet.entityId ||
      tombstone.operationId !== packet.operationId || !tombstone.deletedAt) return null;
  return tombstone;
}

/**
 * Validates and stages remote mutations in workspaceMeta. It never mutates accounting
 * tables automatically; financial conflicts remain visible for an explicit resolution step.
 */
export async function receiveSyncBatch(batchInput: unknown): Promise<SyncInboxSummary> {
  const identity = await getOrCreateSyncIdentity();
  const batch = validateSyncBatch(batchInput, {
    workspaceId: identity.workspaceId,
    targetDeviceId: identity.deviceId,
  });
  if (batch.sourceDeviceId === identity.deviceId) throw new Error('بسته همگام‌سازی نمی‌تواند از همین دستگاه دریافت شود.');
  const localVector = await getLocalSyncVectorClock();
  const causalRelation = compareVersionVectors(localVector, batch.vectorClock);
  const db = await openHesabDatabase();
  return db.transaction('rw', [
    db.workspaceMeta, db.outbox, db.syncTombstones,
    db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets, db.notifications,
  ], async () => {
    await recordPeerObservedVector(db, batch.sourceDeviceId, batch.vectorClock);
    let accepted = 0;
    let duplicates = 0;
    let conflicts = 0;
    let ready = 0;
    const stagedForEntity = new Map<string, string[]>();
    const stagedByOperationId = new Map<string, SyncInboxRecord>();
    const priorInbox = await db.workspaceMeta
      .filter((item) => item.key.startsWith(SYNC_INBOX_PREFIX))
      .toArray();
    for (const item of priorInbox) {
      const prior = item.value as SyncInboxRecord;
      if (prior.sourceDeviceId !== batch.sourceDeviceId) continue;
      stagedByOperationId.set(prior.operationId, prior);
      if (prior.status === 'applied') continue;
      const entityKey = `${prior.entityType}:${prior.entityId}`;
      const ids = stagedForEntity.get(entityKey) ?? [];
      ids.push(prior.operationId);
      stagedForEntity.set(entityKey, ids);
    }
    for (const packet of batch.operations) {
      const key = `${SYNC_INBOX_PREFIX}${packet.operationId}`;
      const existing = await db.workspaceMeta.get(key);
      if (existing) {
        const previous = existing.value as SyncInboxRecord;
        if (JSON.stringify(previous.payload) !== JSON.stringify(packet.payload) ||
            previous.sourceDeviceId !== batch.sourceDeviceId ||
            previous.entityType !== packet.entityType || previous.entityId !== packet.entityId ||
            previous.operation !== packet.operation ||
            previous.originSequence !== packet.originSequence ||
            previous.previousOperationId !== packet.previousOperationId) {
          throw new Error('شناسه عملیات دریافتی قبلاً با محتوای متفاوت ثبت شده است.');
        }
        duplicates += 1;
        continue;
      }
      const localOutbox = await db.outbox.get(packet.operationId);
      if (localOutbox) throw new Error('تداخل شناسه عملیات با Outbox محلی شناسایی شد.');
      if (packet.operation !== 'delete' && packet.entityType === 'invoice' && !validateInboundInvoiceRecord(packet.payload)) {
        throw new Error('فاکتور دریافتی ساختار معتبر ندارد؛ هیچ تغییری اعمال نشد.');
      }
      if (packet.operation !== 'delete' && packet.entityType === 'check' && !validateInboundCheckRecord(packet.payload)) {
        throw new Error('چک دریافتی ساختار معتبر ندارد؛ هیچ تغییری اعمال نشد.');
      }
      if (packet.entityType === 'purchase_order' &&
          (packet.operation === 'delete' || !validateInboundPurchaseOrderRecord(packet.payload))) {
        throw new Error('سفارش خرید دریافتی ساختار معتبر ندارد؛ حذف آن از مسیر همگام‌سازی مجاز نیست.');
      }
      if (packet.entityType === 'supplier_invoice' &&
          (packet.operation === 'delete' || !validateInboundSupplierInvoiceRecord(packet.payload))) {
        throw new Error('فاکتور تأمین‌کننده دریافتی ساختار معتبر ندارد؛ حذف آن از مسیر همگام‌سازی مجاز نیست.');
      }
      if (packet.entityType === 'supplier_payment' &&
          (packet.operation === 'delete' || !validateInboundSupplierPaymentRecord(packet.payload))) {
        throw new Error('رویداد پرداخت تأمین‌کننده نامعتبر است؛ حذف پرداخت از مسیر همگام‌سازی مجاز نیست.');
      }
      const local = await readSyncEntityForInbox(db, packet);
      const remoteTombstone = getIncomingTombstone(packet);
      const remoteRecord = packet.operation === 'delete' ? null : packet.payload;
      const analysis = analyzeSyncConflict({
        entityType: packet.entityType,
        entityId: packet.entityId,
        localRecord: local.record,
        remoteRecord,
        localTombstone: local.tombstone,
        remoteTombstone,
      });
      const unsupportedSettings = packet.entityType === 'settings';
      const entityKey = `${packet.entityType}:${packet.entityId}`;
      const dependencies = stagedForEntity.get(entityKey) ?? [];
      if (packet.originSequence !== undefined) {
        const sameSequence = priorInbox.map((item) => item.value as SyncInboxRecord).find((item) =>
          item.sourceDeviceId === batch.sourceDeviceId && item.originSequence === packet.originSequence &&
          item.operationId !== packet.operationId);
        if (sameSequence) throw new Error('شماره توالی عملیات مبدأ قبلاً به عملیات دیگری اختصاص یافته است.');
        const predecessor = packet.previousOperationId ? stagedByOperationId.get(packet.previousOperationId) : undefined;
        if (predecessor && predecessor.originSequence !== packet.originSequence - 1) {
          throw new Error('زنجیره توالی عملیات همگام‌سازی پیوستگی ندارد.');
        }
        const successor = priorInbox.map((item) => item.value as SyncInboxRecord).find((item) =>
          item.sourceDeviceId === batch.sourceDeviceId && item.previousOperationId === packet.operationId);
        if (successor && successor.originSequence !== packet.originSequence + 1) {
          throw new Error('زنجیره توالی عملیات همگام‌سازی پیوستگی ندارد.');
        }
      }
      const inboxRecord: SyncInboxRecord = {
        operationId: packet.operationId,
        workspaceId: batch.workspaceId,
        sourceDeviceId: batch.sourceDeviceId,
        entityType: packet.entityType,
        entityId: packet.entityId,
        operation: packet.operation,
        payload: packet.payload,
        createdAt: packet.createdAt,
        originSequence: packet.originSequence,
        previousOperationId: packet.previousOperationId,
        receivedAt: new Date().toISOString(),
        status: analysis.requiresUserChoice || unsupportedSettings ? 'conflict' : 'ready',
        conflictKind: unsupportedSettings ? 'unsupported_settings_mapping' : analysis.kind,
        causalRelation,
        dependsOnOperationIds: [...dependencies],
        conflictReason: unsupportedSettings ? 'نگاشت امن تنظیمات فضای کاری هنوز تعریف نشده است.' : undefined,
      };
      await db.workspaceMeta.add({ key, value: inboxRecord, updatedAt: inboxRecord.receivedAt });
      accepted += 1;
      stagedByOperationId.set(packet.operationId, inboxRecord);
      stagedForEntity.set(entityKey, [...dependencies, packet.operationId]);
      if (inboxRecord.status === 'conflict') conflicts += 1;
      else ready += 1;
    }
    return { accepted, duplicates, conflicts, ready };
  });
}

/** Applies a staged inbound record only after explicit conflict choice when required. */
export async function resolveSyncInboxOperation(
  operationId: string,
  actorRole: UserRoleId,
  choice?: SyncConflictChoice,
): Promise<{ status: 'applied'; entityId: string; keptLocal: boolean }> {
  if (!operationId.trim()) throw new Error('شناسه عملیات دریافتی الزامی است.');
  const role = USER_ROLES[actorRole];
  if (!role) throw new Error('نقش کاربری برای تعیین‌تکلیف عملیات همگام‌سازی معتبر نیست.');
  const db = await openHesabDatabase();
  return db.transaction('rw', [
    db.workspaceMeta, db.syncTombstones, db.auditEvents,
    db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets, db.notifications,
  ], async () => {
    const key = `${SYNC_INBOX_PREFIX}${operationId}`;
    const meta = await db.workspaceMeta.get(key);
    if (!meta) throw new Error('عملیات دریافتی در صندوق همگام‌سازی پیدا نشد.');
    const inbox = meta.value as SyncInboxRecord;
    if (inbox.status === 'applied') return { status: 'applied', entityId: inbox.entityId, keptLocal: choice === 'keep_local' };
    for (const dependencyId of inbox.dependsOnOperationIds ?? []) {
      const dependencyMeta = await db.workspaceMeta.get(`${SYNC_INBOX_PREFIX}${dependencyId}`);
      const dependency = dependencyMeta?.value as SyncInboxRecord | undefined;
      if (!dependency || dependency.status !== 'applied') {
        throw new Error('این عملیات پیش‌نیاز حل‌نشده دارد؛ ابتدا عملیات قبلی همین رکورد را تعیین‌تکلیف کنید.');
      }
    }
    if (inbox.status === 'rejected') throw new Error('این عملیات دریافتی قبلاً رد شده است.');
    if (actorRole === 'warehouse' && inbox.entityType !== 'inventory' && inbox.entityType !== 'purchase_order') {
      throw new Error('نقش انباردار فقط مجاز به تعیین‌تکلیف عملیات انبار است.');
    }
    if ((inbox.entityType === 'inventory' || inbox.entityType === 'purchase_order') && !role.canManageInventory) {
      throw new Error('نقش کاربری مجوز مدیریت عملیات انبار را ندارد.');
    }
    if (inbox.entityType === 'inventory' && inbox.operation === 'post' && choice === 'keep_local') {
      const updatedAt = new Date().toISOString();
      await db.workspaceMeta.put({
        ...meta,
        value: { ...inbox, status: 'applied', conflictReason: undefined },
        updatedAt,
      });
      await db.auditEvents.put(makeAuditEvent(
        `sync-${operationId}`,
        'حل عملیات حواله FIFO دریافتی با حفظ موجودی محلی',
        inbox.entityId,
        actorRole,
        'inventory',
      ));
      return { status: 'applied', entityId: inbox.entityId, keptLocal: true };
    }
    if (inbox.entityType === 'inventory' && inbox.operation === 'post') {
      const payload = inbox.payload as {
        request?: { sku?: unknown; qty?: unknown };
        result?: { journal?: JournalEntry; totalCost?: unknown };
        consumedLayers?: Array<{ id?: unknown; qtyConsumed?: unknown; unitCost?: unknown; qtyBefore?: unknown; qtyRemaining?: unknown }>;
      };
      const sku = payload?.request?.sku;
      const qty = payload?.request?.qty;
      const totalCost = payload?.result?.totalCost;
      const journal = payload?.result?.journal;
      const consumedLayers = payload?.consumedLayers;
      if (typeof sku !== 'string' || !sku.trim() || sku !== inbox.entityId ||
          typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0 ||
          typeof totalCost !== 'number' || !Number.isFinite(totalCost) || totalCost < 0 ||
          !Array.isArray(consumedLayers) || consumedLayers.length === 0 || !journal) {
        throw new Error('رویداد حواله FIFO دریافتی ناقص یا نامعتبر است؛ موجودی محلی تغییر نکرد.');
      }
      const costLabel = formatMillionsLtr(totalCost);
      const debitLine = journal.lines?.[0];
      const creditLine = journal.lines?.[1];
      if (journal.id !== `JV-FIFO-${operationId}` || journal.status !== 'posted' ||
          typeof journal.date !== 'string' || !journal.date ||
          journal.description !== `بهای تمام‌شده حواله خروج FIFO (${sku})` ||
          Math.abs(journal.debit - totalCost) > 0.000001 ||
          Math.abs(journal.credit - totalCost) > 0.000001 ||
          journal.lines?.length !== 2 ||
          debitLine?.accountCode !== '۷۰۱۰۱' || debitLine.accountTitle !== 'بهای تمام‌شده کالای فروش‌رفته' ||
          debitLine.amount !== `+${costLabel}` || debitLine.side !== 'BD' || debitLine.costCenter !== 'central_warehouse' ||
          creditLine?.accountCode !== '۱۰۸۰۱' || creditLine.accountTitle !== 'موجودی مواد و کالا (FIFO)' ||
          creditLine.amount !== `-${costLabel}` || creditLine.side !== 'BS' || creditLine.costCenter !== 'central_warehouse') {
        throw new Error('سند حسابداری حواله FIFO با شناسه یا مبلغ رویداد مطابقت ندارد.');
      }
      assertBalancedJournal(journal);
      if (await db.journals.get(journal.id)) {
        throw new Error('سند حواله FIFO با این شناسه از قبل وجود دارد؛ برای جلوگیری از ثبت تکراری عملیات متوقف شد.');
      }
      const layers = (await db.inventoryBatches.where('sku').equals(sku).toArray())
        .filter((batch) => batch.status !== 'in_customs' && batch.qtyRemaining > 0)
        .sort((a, b) => normalizeDateKey(a.receivedDate).localeCompare(normalizeDateKey(b.receivedDate)) || a.id.localeCompare(b.id));
      let remaining = qty;
      let recomputedCost = 0;
      const changed: FifoBatch[] = [];
      const expected: Array<{ id: string; qtyConsumed: number; unitCost: number; qtyBefore: number; qtyRemaining: number }> = [];
      for (const layer of layers) {
        if (remaining <= 1e-9) break;
        const taken = Math.min(layer.qtyRemaining, remaining);
        const nextQty = Math.max(0, layer.qtyRemaining - taken);
        remaining -= taken;
        recomputedCost += taken * layer.unitCost;
        changed.push({
          ...layer,
          qtyRemaining: nextQty,
          status: nextQty === 0 ? 'reorder' : nextQty < 100 ? 'reorder' : 'available',
        });
        expected.push({
          id: layer.id, qtyConsumed: taken, unitCost: layer.unitCost,
          qtyBefore: layer.qtyRemaining, qtyRemaining: nextQty,
        });
      }
      if (remaining > 1e-7 || Math.abs(recomputedCost - totalCost) > 0.000001 ||
          expected.length !== consumedLayers.length) {
        throw new Error('موجودی یا بهای تمام‌شده FIFO دستگاه‌ها متفاوت است؛ حواله اعمال نشد.');
      }
      for (let index = 0; index < expected.length; index += 1) {
        const actual = consumedLayers[index];
        const calculated = expected[index];
        if (!actual || actual.id !== calculated.id ||
            actual.qtyConsumed !== calculated.qtyConsumed ||
            actual.unitCost !== calculated.unitCost ||
            actual.qtyBefore !== calculated.qtyBefore ||
            actual.qtyRemaining !== calculated.qtyRemaining) {
          throw new Error('لایه‌های مصرف FIFO با موجودی محلی تطبیق ندارند؛ حواله اعمال نشد.');
        }
      }
      await db.inventoryBatches.bulkPut(changed);
      await db.journals.add(journal);
      const updatedAt = new Date().toISOString();
      await db.workspaceMeta.put({
        ...meta,
        value: { ...inbox, status: 'applied', conflictReason: undefined },
        updatedAt,
      });
      await db.auditEvents.put(makeAuditEvent(
        `sync-${operationId}`,
        'بازاجرای کنترل‌شده حواله FIFO دریافتی',
        sku,
        actorRole,
        'inventory',
      ));
      return { status: 'applied', entityId: sku, keptLocal: false };
    }
    if (inbox.entityType === 'purchase_order') {
      if (inbox.operation === 'delete') throw new Error('حذف سفارش خرید از مسیر همگام‌سازی مجاز نیست.');
      if (!validateInboundPurchaseOrderRecord(inbox.payload)) throw new Error('ساختار سفارش خرید دریافتی معتبر نیست.');
      const remoteOrder = inbox.payload as PurchaseOrderDraft;
      if (remoteOrder.id !== inbox.entityId) throw new Error('شناسه سفارش خرید با شناسه عملیات مطابقت ندارد.');
      if (choice === 'keep_local') {
        const updatedAt = new Date().toISOString();
        await db.workspaceMeta.put({ ...meta, value: { ...inbox, status: 'applied', conflictReason: undefined }, updatedAt });
        await db.auditEvents.put(makeAuditEvent(`sync-${operationId}`, 'سفارش خرید همتا با حفظ نسخه محلی رد شد', remoteOrder.id, actorRole, 'inventory'));
        return { status: 'applied', entityId: remoteOrder.id, keptLocal: true };
      }
      const ordersMeta = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
      const currentOrders = Array.isArray(ordersMeta?.value) ? ordersMeta.value as PurchaseOrderDraft[] : [];
      const currentOrder = currentOrders.find((item) => item.id === remoteOrder.id) ?? null;
      const analysis = analyzeSyncConflict({
        entityType: 'purchase_order', entityId: remoteOrder.id,
        localRecord: currentOrder, remoteRecord: remoteOrder,
        localTombstone: null, remoteTombstone: null,
      });
      if (analysis.requiresUserChoice && !choice) throw new Error('سفارش خرید تعارض دارد؛ انتخاب نسخه محلی یا نسخه دستگاه مقابل الزامی است.');
      if (analysis.financialConflict && choice === 'accept_remote' && actorRole !== 'manager') {
        throw new Error('پذیرش تغییرات متعارض سفارش خرید فقط با مجوز مدیر مالی امکان‌پذیر است.');
      }
      if (currentOrder) {
        const stableLines = (order: PurchaseOrderDraft) => order.lines.map((line) => ({
          sku: line.sku, name: line.name, category: line.category, zone: line.zone,
          quantity: line.quantity, estimatedUnitCost: line.estimatedUnitCost,
          estimatedLineTotal: line.estimatedLineTotal,
        }));
        if (JSON.stringify(stableLines(currentOrder)) !== JSON.stringify(stableLines(remoteOrder))) {
          throw new Error('تغییر اقلام، مقدار یا برآورد بهای سفارش موجود از مسیر همگام‌سازی عمومی مجاز نیست.');
        }
        const currentReceived = new Map(currentOrder.lines.map((line) => [line.sku, line.receivedQuantity ?? 0]));
        if (remoteOrder.lines.some((line) => (line.receivedQuantity ?? 0) < (currentReceived.get(line.sku) ?? 0))) {
          throw new Error('مقدار دریافت‌شده سفارش در همگام‌سازی قابل کاهش نیست.');
        }
        const rank: Record<PurchaseOrderDraft['status'], number> = {
          draft: 0, approved: 1, ordered: 2, partially_received: 3, received: 4, cancelled: 5,
        };
        if (rank[remoteOrder.status] < rank[currentOrder.status]) throw new Error('بازگشت وضعیت سفارش خرید به مرحله قبلی مجاز نیست.');
      }
      for (const line of remoteOrder.lines) {
        for (const batchId of line.receiptBatchIds ?? []) {
          const batch = await db.inventoryBatches.get(batchId);
          if (!batch || batch.sku !== line.sku || batch.category !== line.category || batch.zone !== line.zone) {
            throw new Error('ابتدا لایه FIFO متناظر با دریافت سفارش خرید را اعمال کنید؛ سفارش نباید جلوتر از موجودی ثبت شود.');
          }
        }
      }
      const nextOrders = [remoteOrder, ...currentOrders.filter((item) => item.id !== remoteOrder.id)];
      const updatedAt = new Date().toISOString();
      await db.workspaceMeta.put({ key: META_PURCHASE_ORDERS, value: nextOrders, updatedAt });
      await db.workspaceMeta.put({ ...meta, value: { ...inbox, status: 'applied', conflictReason: undefined }, updatedAt });
      await db.auditEvents.put(makeAuditEvent(`sync-${operationId}`, 'اعمال سفارش خرید از دستگاه همتا', remoteOrder.id, actorRole, 'inventory'));
      return { status: 'applied', entityId: remoteOrder.id, keptLocal: false };
    }
    if (inbox.entityType === 'supplier_invoice') {
      if (inbox.operation === 'delete') throw new Error('حذف فاکتور تأمین‌کننده از مسیر همگام‌سازی مجاز نیست.');
      if (!validateInboundSupplierInvoiceRecord(inbox.payload)) throw new Error('ساختار فاکتور تأمین‌کننده دریافتی معتبر نیست.');
      const supplierInvoice = inbox.payload as SupplierInvoiceRecord;
      if (supplierInvoice.id !== inbox.entityId) throw new Error('شناسه فاکتور تأمین‌کننده با شناسه عملیات مطابقت ندارد.');
      if (choice === 'keep_local') {
        const updatedAt = new Date().toISOString();
        await db.workspaceMeta.put({ ...meta, value: { ...inbox, status: 'applied', conflictReason: undefined }, updatedAt });
        await db.auditEvents.put(makeAuditEvent(`sync-${operationId}`, 'فاکتور تأمین‌کننده همتا با حفظ نسخه محلی رد شد', supplierInvoice.id, actorRole, 'invoice'));
        return { status: 'applied', entityId: supplierInvoice.id, keptLocal: true };
      }
      const currentMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
      const currentInvoices = Array.isArray(currentMeta?.value) ? currentMeta.value as SupplierInvoiceRecord[] : [];
      const currentInvoice = currentInvoices.find((item) => item.id === supplierInvoice.id) ?? null;
      const analysis = analyzeSyncConflict({
        entityType: 'supplier_invoice', entityId: supplierInvoice.id,
        localRecord: currentInvoice, remoteRecord: supplierInvoice,
        localTombstone: null, remoteTombstone: null,
      });
      if (analysis.requiresUserChoice && !choice) throw new Error('فاکتور تأمین‌کننده تعارض دارد؛ انتخاب نسخه محلی یا نسخه دستگاه مقابل الزامی است.');
      if (analysis.financialConflict && choice === 'accept_remote' && actorRole !== 'manager') {
        throw new Error('جایگزینی فاکتور تأمین‌کننده در تعارض مالی فقط با مجوز مدیر مالی امکان‌پذیر است.');
      }
      const purchaseOrdersMeta = await db.workspaceMeta.get(META_PURCHASE_ORDERS);
      const purchaseOrders = Array.isArray(purchaseOrdersMeta?.value) ? purchaseOrdersMeta.value as PurchaseOrderDraft[] : [];
      const purchaseOrder = purchaseOrders.find((item) => item.id === supplierInvoice.purchaseOrderId);
      if (!purchaseOrder || (purchaseOrder.status !== 'partially_received' && purchaseOrder.status !== 'received') ||
          purchaseOrder.supplierName?.trim().toLocaleLowerCase() !== supplierInvoice.supplierName.trim().toLocaleLowerCase()) {
        throw new Error('ابتدا سفارش خرید و دریافت‌های FIFO متناظر را همگام‌سازی کنید؛ فاکتور بدون سفارش دریافت‌شده اعمال نمی‌شود.');
      }
      for (const line of supplierInvoice.lines) {
        const orderLine = purchaseOrder.lines.find((item) => item.sku === line.sku);
        const alreadyBilled = currentInvoices
          .filter((item) => item.purchaseOrderId === purchaseOrder.id)
          .flatMap((item) => item.lines)
          .filter((item) => item.sku === line.sku)
          .reduce((sum, item) => sum + item.quantity, 0);
        const receivedQty = orderLine?.receivedQuantity ?? 0;
        const receivedValue = orderLine?.receivedValue ?? 0;
        const expectedAverage = receivedQty > 0 ? receivedValue / receivedQty : 0;
        if (!orderLine || line.quantity > receivedQty - alreadyBilled ||
            line.receivedCostBasis !== Math.round(line.quantity * expectedAverage) ||
            Math.abs(line.receivedAverageUnitCost - expectedAverage) > 0.000001) {
          throw new Error(`ردیف فاکتور با مقدار و بهای دریافت‌شده سفارش خرید مطابقت ندارد: ${line.sku}`);
        }
      }
      const payable = await db.invoices.get(`AP-${supplierInvoice.id}`);
      const liabilityJournal = await db.journals.get(`AP-INV-${supplierInvoice.id}`);
      if (!payable || payable.type !== 'ap' || payable.amount !== supplierInvoice.totalAmount ||
          payable.counterparty !== supplierInvoice.supplierName ||
          payable.docNumber !== supplierInvoice.supplierInvoiceReference) {
        throw new Error('ابتدا فاکتور پرداختنی متناظر را دریافت و اعمال کنید؛ اطلاعات آن باید با فاکتور تأمین‌کننده برابر باشد.');
      }
      if (!liabilityJournal || liabilityJournal.debit !== supplierInvoice.totalAmount ||
          liabilityJournal.credit !== supplierInvoice.totalAmount) {
        throw new Error('ابتدا سند شناسایی بدهی متناظر را دریافت کنید؛ مبالغ سند باید با فاکتور تأمین‌کننده برابر باشند.');
      }
      if (currentInvoices.some((item) => item.id !== supplierInvoice.id &&
          item.supplierName.trim().toLocaleLowerCase() === supplierInvoice.supplierName.trim().toLocaleLowerCase() &&
          item.supplierInvoiceReference.trim().toLocaleLowerCase() === supplierInvoice.supplierInvoiceReference.trim().toLocaleLowerCase())) {
        throw new Error('شماره فاکتور این تأمین‌کننده در فضای کاری مقصد تکراری است.');
      }
      const nextInvoices = [supplierInvoice, ...currentInvoices.filter((item) => item.id !== supplierInvoice.id)];
      const updatedAt = new Date().toISOString();
      await db.workspaceMeta.put({ key: META_SUPPLIER_INVOICES, value: nextInvoices, updatedAt });
      await db.workspaceMeta.put({ ...meta, value: { ...inbox, status: 'applied', conflictReason: undefined }, updatedAt });
      await db.auditEvents.put(makeAuditEvent(`sync-${operationId}`, 'اعمال فاکتور تأمین‌کننده از دستگاه همتا', supplierInvoice.id, actorRole, 'invoice'));
      return { status: 'applied', entityId: supplierInvoice.id, keptLocal: false };
    }
    if (inbox.entityType === 'supplier_payment') {
      if (!role.canManageInvoices) throw new Error('نقش کاربری مجوز مدیریت پرداخت تأمین‌کننده را ندارد.');
      if (inbox.operation === 'delete') throw new Error('حذف سابقه پرداخت تأمین‌کننده از مسیر همگام‌سازی مجاز نیست.');
      if (!validateInboundSupplierPaymentRecord(inbox.payload)) throw new Error('ساختار رویداد پرداخت تأمین‌کننده معتبر نیست.');
      const payload = inbox.payload as { payment: SupplierInvoicePayment; supplierInvoice: SupplierInvoiceRecord };
      const { payment, supplierInvoice } = payload;
      if (payment.id !== inbox.entityId) throw new Error('شناسه پرداخت با شناسه عملیات همگام‌سازی مطابقت ندارد.');
      const currentPaymentsMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICE_PAYMENTS);
      const currentPayments = Array.isArray(currentPaymentsMeta?.value) ? currentPaymentsMeta.value as SupplierInvoicePayment[] : [];
      const currentPayment = currentPayments.find((item) => item.id === payment.id) ?? null;
      const localInvoiceMeta = await db.workspaceMeta.get(META_SUPPLIER_INVOICES);
      const localSupplierInvoices = Array.isArray(localInvoiceMeta?.value) ? localInvoiceMeta.value as SupplierInvoiceRecord[] : [];
      const knownSupplierInvoice = localSupplierInvoices.find((item) => item.id === supplierInvoice.id);
      if (!knownSupplierInvoice || knownSupplierInvoice.id !== supplierInvoice.id ||
          knownSupplierInvoice.supplierName !== supplierInvoice.supplierName ||
          knownSupplierInvoice.supplierInvoiceReference !== supplierInvoice.supplierInvoiceReference ||
          knownSupplierInvoice.totalAmount !== supplierInvoice.totalAmount) {
        throw new Error('ابتدا رویداد فاکتور تأمین‌کننده متناظر را دریافت و اعمال کنید؛ اطلاعات فاکتور با رویداد پرداخت باید دقیقاً یکسان باشد.');
      }
      if (choice === 'keep_local') {
        const updatedAt = new Date().toISOString();
        await db.workspaceMeta.put({ ...meta, value: { ...inbox, status: 'applied', conflictReason: undefined }, updatedAt });
        await db.auditEvents.put(makeAuditEvent(`sync-${operationId}`, 'همگام‌سازی پرداخت با حفظ نسخه محلی', payment.id, actorRole, 'invoice'));
        return { status: 'applied', entityId: payment.id, keptLocal: true };
      }
      const localRecord = currentPayment
        ? { payment: currentPayment, supplierInvoice: knownSupplierInvoice ?? supplierInvoice }
        : null;
      const analysis = analyzeSyncConflict({
        entityType: 'supplier_payment', entityId: payment.id, localRecord,
        remoteRecord: inbox.payload, localTombstone: null, remoteTombstone: null,
      });
      if (analysis.requiresUserChoice && !choice) throw new Error('پرداخت دریافتی تعارض دارد؛ انتخاب نسخه محلی یا نسخه دستگاه مقابل الزامی است.');
      if (analysis.financialConflict && choice === 'accept_remote' && actorRole !== 'manager') {
        throw new Error('جایگزینی سابقه پرداخت در تعارض مالی فقط با مجوز مدیر مالی امکان‌پذیر است.');
      }
      const payableId = `AP-${supplierInvoice.id}`;
      const payable = await db.invoices.get(payableId);
      if (!payable || payable.type !== 'ap') throw new Error('ابتدا فاکتور پرداختنی متناظر را از همگام‌سازی دریافت و اعمال کنید.');
      if (payable.amount !== supplierInvoice.totalAmount) throw new Error('مبلغ فاکتور پرداختنی با اطلاعات فاکتور تأمین‌کننده مغایرت دارد.');
      const liabilityJournal = await db.journals.get(`AP-INV-${supplierInvoice.id}`);
      const paymentJournal = await db.journals.get(`AP-PAY-${payment.id}`);
      if (!liabilityJournal || liabilityJournal.status !== 'posted' || liabilityJournal.debit !== supplierInvoice.totalAmount || liabilityJournal.credit !== supplierInvoice.totalAmount || !paymentJournal || paymentJournal.status !== 'posted' || paymentJournal.id !== `AP-PAY-${payment.id}` || paymentJournal.debit !== payment.amount || paymentJournal.credit !== payment.amount) {
        throw new Error('پرداخت تا زمان اعمال سند شناسایی بدهی و سند پرداخت قطعی‌شده در دفتر کل در صف انتظار می‌ماند.');
      }
      if (payment.reversedAt) {
        const reversal = payment.reversalJournalId ? await db.journals.get(payment.reversalJournalId) : undefined;
        if (!reversal || reversal.status !== 'posted' || reversal.id !== `AP-PAY-REV-${payment.id}` || reversal.debit !== payment.amount || reversal.credit !== payment.amount) throw new Error('تأیید برگشت پرداخت بدون سند برگشت قطعی‌شده و متوازن مجاز نیست.');
      }
      const duplicateReference = currentPayments.some((item) =>
        item.id !== payment.id && item.bankReference.trim().toLocaleLowerCase() === payment.bankReference.trim().toLocaleLowerCase()
      );
      if (duplicateReference) throw new Error('شماره مرجع بانکی پرداخت دریافتی با پرداخت دیگری تکراری است.');
      const mergedPayments = currentPayments.filter((item) => item.id !== payment.id);
      const nextPayments = [payment, ...mergedPayments];
      const balance = calculateSupplierInvoiceOutstanding(supplierInvoice, nextPayments);
      if (balance.outstandingAmount < 0 || balance.paidAmount > supplierInvoice.totalAmount) {
        throw new Error('مجموع پرداخت‌های همگام‌سازی‌شده از مبلغ فاکتور بیشتر است؛ زیرمعین تغییر نکرد.');
      }
      const updatedPayable: InvoiceItem = {
        ...payable,
        status: balance.outstandingAmount === 0 ? 'settled' : 'pending',
        statusLabel: balance.outstandingAmount === 0 ? 'تسویه شده' : `مانده پس از همگام‌سازی ${balance.outstandingAmount.toLocaleString('fa-IR')} ریال`,
      };
      const updatedAt = new Date().toISOString();
      await db.workspaceMeta.put({ key: META_SUPPLIER_INVOICE_PAYMENTS, value: nextPayments, updatedAt });
      await db.invoices.put(updatedPayable);
      await db.workspaceMeta.put({ ...meta, value: { ...inbox, status: 'applied', conflictReason: undefined }, updatedAt });
      await db.auditEvents.put(makeAuditEvent(`sync-${operationId}`, 'اعمال رویداد پرداخت تأمین‌کننده از دستگاه همتا', payment.id, actorRole, 'invoice'));
      return { status: 'applied', entityId: payment.id, keptLocal: false };
    }
    if (inbox.entityType === 'journal' && inbox.operation === 'post') {
      if (!role.canApproveJournals) throw new Error('تأیید سند همگام‌سازی‌شده فقط با مجوز تأیید اسناد حسابداری امکان‌پذیر است.');
      const remoteJournal = inbox.payload as JournalEntry;
      if (!remoteJournal || remoteJournal.id !== inbox.entityId || remoteJournal.status !== 'posted') {
        throw new Error('رویداد قطعی‌سازی سند همگام‌سازی‌شده معتبر نیست.');
      }
      const localJournal = await db.journals.get(inbox.entityId);
      if (localJournal?.status === 'draft') {
        if (choice === 'keep_local') {
          const updatedAt = new Date().toISOString();
          await db.workspaceMeta.put({ ...meta, value: { ...inbox, status: 'applied', conflictReason: undefined }, updatedAt });
          await db.auditEvents.put(makeAuditEvent(
            `sync-${operationId}`, 'حفظ پیش‌نویس محلی در برابر رویداد قطعی‌سازی همتا', inbox.entityId, actorRole, 'journal',
          ));
          return { status: 'applied', entityId: inbox.entityId, keptLocal: true };
        }
        const sameBusinessContent = localJournal.id === remoteJournal.id &&
          localJournal.date === remoteJournal.date &&
          localJournal.description === remoteJournal.description &&
          localJournal.debit === remoteJournal.debit &&
          localJournal.credit === remoteJournal.credit &&
          JSON.stringify(localJournal.lines) === JSON.stringify(remoteJournal.lines);
        if (!sameBusinessContent) throw new Error('سند قطعی همتا با پیش‌نویس محلی تفاوت محتوایی دارد؛ جایگزینی خودکار ممنوع است.');
        assertBalancedJournal(remoteJournal);
        await db.journals.put(remoteJournal);
        const updatedAt = new Date().toISOString();
        await db.workspaceMeta.put({ ...meta, value: { ...inbox, status: 'applied', conflictReason: undefined }, updatedAt });
        await db.auditEvents.put(makeAuditEvent(
          `sync-${operationId}`, 'قطعی‌سازی امن سند همسان دریافتی', inbox.entityId, actorRole, 'journal',
        ));
        return { status: 'applied', entityId: inbox.entityId, keptLocal: false };
      }
    }
    if (inbox.entityType === 'journal' && !role.canApproveJournals) {
      throw new Error('نقش کاربری مجوز اعمال تغییرات اسناد حسابداری را ندارد.');
    }
    if (inbox.entityType === 'settings') throw new Error('اعمال تنظیمات همگام‌سازی‌شده تا زمان تعریف نگاشت امن مجاز نیست.');
    if (inbox.entityType === 'asset' && (inbox.operation === 'post' || inbox.operation === 'reverse')) {
      throw new Error('عملیات دوره‌ای دارایی باید از مسیر تخصصی چرخه عمر دارایی همگام‌سازی شود.');
    }
    const packet: SyncOperationPacket = {
      operationId: inbox.operationId,
      originDeviceId: inbox.sourceDeviceId,
      entityType: inbox.entityType,
      entityId: inbox.entityId,
      operation: inbox.operation,
      payload: inbox.payload,
      createdAt: inbox.createdAt,
    };
    const local = await readSyncEntityForInbox(db, packet);
    const remoteTombstone = getIncomingTombstone(packet);
    if (packet.operation === 'delete' && !remoteTombstone) {
      throw new Error('حذف دریافتی فاقد Tombstone معتبر است و اعمال نمی‌شود.');
    }
    const analysis = analyzeSyncConflict({
      entityType: packet.entityType,
      entityId: packet.entityId,
      localRecord: local.record,
      remoteRecord: packet.operation === 'delete' ? null : packet.payload,
      localTombstone: local.tombstone,
      remoteTombstone,
    });
    if (analysis.requiresUserChoice && !choice) {
      throw new Error('این عملیات تعارض دارد؛ انتخاب نسخه محلی یا نسخه دستگاه مقابل الزامی است.');
    }
    if (analysis.financialConflict && choice === 'accept_remote' &&
        (packet.entityType === 'journal' || packet.entityType === 'invoice' || packet.entityType === 'check') &&
        actorRole !== 'manager') {
      throw new Error('جایگزینی نسخه همتا در تعارض اسناد مالی فقط با مجوز مدیر مالی امکان‌پذیر است.');
    }
    const resolution = resolveSyncConflict({
      entityType: packet.entityType,
      entityId: packet.entityId,
      localRecord: local.record,
      remoteRecord: packet.operation === 'delete' ? null : packet.payload,
      localTombstone: local.tombstone,
      remoteTombstone,
    }, choice ?? 'accept_remote');
    if (!resolution.ok) throw new Error(resolution.reason ?? 'حل تعارض همگام‌سازی ناموفق بود.');

    const keptLocal = choice === 'keep_local';
    if (resolution.tombstone) {
      await deleteTombstoneEntity(db, packet.entityType as TombstoneEntityType, packet.entityId);
      await db.syncTombstones.put(resolution.tombstone);
    } else if (resolution.record && typeof resolution.record === 'object') {
      const recordId = (resolution.record as { id?: unknown }).id;
      if (recordId !== packet.entityId) throw new Error('شناسه رکورد دریافتی با شناسه عملیات مطابقت ندارد.');
      await putTombstoneEntity(db, packet.entityType as TombstoneEntityType, packet.entityId, resolution.record);
      if (local.tombstone && !keptLocal) await db.syncTombstones.delete(local.tombstone.id);
    } else {
      throw new Error('نتیجه حل تعارض فاقد رکورد یا Tombstone معتبر است.');
    }

    const updatedAt = new Date().toISOString();
    await db.workspaceMeta.put({
      ...meta,
      value: { ...inbox, status: 'applied', conflictReason: undefined },
      updatedAt,
    });
    await db.auditEvents.put(makeAuditEvent(
      `sync-${operationId}`,
      keptLocal ? 'حل تعارض همگام‌سازی با حفظ نسخه محلی' : 'اعمال عملیات دریافتی همگام‌سازی',
      packet.entityId,
      actorRole,
      getTombstoneAuditCategory(packet.entityType as TombstoneEntityType),
    ));
    return { status: 'applied', entityId: packet.entityId, keptLocal };
  });
}

/** Lists staged inbound operations for review; payloads are not applied by this read. */
export async function listSyncInboxRecords(): Promise<SyncInboxRecord[]> {
  const db = await openHesabDatabase();
  const rows = await db.workspaceMeta.filter((item) => item.key.startsWith(SYNC_INBOX_PREFIX)).toArray();
  return rows.map((item) => item.value as SyncInboxRecord)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
}

const SYNC_VECTOR_META = 'sync.vectorClock';

function isVersionVector(value: unknown): value is Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([deviceId, counter]) =>
    deviceId.trim().length > 0 && deviceId.length <= 200 &&
    Number.isSafeInteger(counter) && counter >= 0
  );
}

/** Rebuilds the applied local causal frontier from durable outbox and applied inbox records. */
export async function getLocalSyncVectorClock(): Promise<Record<string, number>> {
  const db = await openHesabDatabase();
  const identity = await getOrCreateSyncIdentity();
  const [outbox, metaRecords, stored] = await Promise.all([
    db.outbox.toArray(),
    db.workspaceMeta.toArray(),
    db.workspaceMeta.get(SYNC_VECTOR_META),
  ]);
  const vector: Record<string, number> = {};
  vector[identity.deviceId] = outbox.filter((item) => item.entityType !== 'settings').length;
  const appliedSequences = new Map<string, Set<number>>();
  for (const meta of metaRecords) {
    if (!meta.key.startsWith(SYNC_INBOX_PREFIX)) continue;
    const inbox = meta.value as SyncInboxRecord;
    if (inbox.status !== 'applied' || inbox.entityType === 'settings' || !Number.isSafeInteger(inbox.originSequence) ||
        (inbox.originSequence ?? 0) < 1) continue;
    const sequences = appliedSequences.get(inbox.sourceDeviceId) ?? new Set<number>();
    sequences.add(inbox.originSequence as number);
    appliedSequences.set(inbox.sourceDeviceId, sequences);
  }
  for (const [deviceId, sequences] of appliedSequences) {
    let frontier = 0;
    while (sequences.has(frontier + 1)) frontier += 1;
    vector[deviceId] = frontier;
  }
  if (isVersionVector(stored?.value)) {
    for (const [deviceId, counter] of Object.entries(stored.value)) {
      vector[deviceId] = Math.max(vector[deviceId] ?? 0, counter);
    }
  }
  compareVersionVectors(vector, {});
  return vector;
}

/** Stores the latest observed vector for a peer without claiming its staged conflicts were applied locally. */
async function recordPeerObservedVector(
  db: HesabDatabase,
  peerDeviceId: string,
  remoteVector: Record<string, number>,
): Promise<void> {
  const key = `sync.peerVector:${peerDeviceId}`;
  const previous = await db.workspaceMeta.get(key);
  const current = isVersionVector(previous?.value) ? previous.value : {};
  const relation = compareVersionVectors(current, remoteVector);
  const merged: Record<string, number> = {};
  for (const deviceId of new Set([...Object.keys(current), ...Object.keys(remoteVector)])) {
    merged[deviceId] = Math.max(current[deviceId] ?? 0, remoteVector[deviceId] ?? 0);
  }
  if (relation !== 'equal') {
    await db.workspaceMeta.put({ key, value: merged, updatedAt: new Date().toISOString() });
  }
}

export interface HesabSyncIdentity {
  workspaceId: string;
  deviceId: string;
}

function createSyncIdentityValue(): string {
  return newOperationId();
}

/** Creates a stable local identity. Workspace IDs must be paired across devices before exchange. */
export async function getOrCreateSyncIdentity(): Promise<HesabSyncIdentity> {
  const db = await openHesabDatabase();
  return db.transaction('rw', db.workspaceMeta, async () => {
    const [workspace, device] = await Promise.all([
      db.workspaceMeta.get('sync.workspaceId'),
      db.workspaceMeta.get('sync.deviceId'),
    ]);
    const now = new Date().toISOString();
    const workspaceId = typeof workspace?.value === 'string' && workspace.value
      ? workspace.value : createSyncIdentityValue();
    const deviceId = typeof device?.value === 'string' && device.value
      ? device.value : createSyncIdentityValue();
    if (!workspace) await db.workspaceMeta.put({ key: 'sync.workspaceId', value: workspaceId, updatedAt: now });
    if (!device) await db.workspaceMeta.put({ key: 'sync.deviceId', value: deviceId, updatedAt: now });
    return { workspaceId, deviceId };
  });
}

/** Pairing hook: adopts a trusted workspace ID while retaining this device's own identity. */
export async function adoptSyncWorkspaceIdentity(workspaceId: string): Promise<void> {
  if (!workspaceId.trim() || workspaceId.length > 200) throw new Error('شناسه فضای کاری معتبر نیست.');
  const db = await openHesabDatabase();
  await db.workspaceMeta.put({
    key: 'sync.workspaceId', value: workspaceId, updatedAt: new Date().toISOString(),
  });
}

/** Builds a bounded, retryable packet from local pending mutations for one peer. */
export async function prepareSyncBatch(
  targetDeviceId: string,
  limit = 50,
  requiredPeerIds: string[] = [targetDeviceId],
): Promise<SyncBatch> {
  if (!targetDeviceId.trim()) throw new Error('شناسه دستگاه مقصد الزامی است.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('اندازه بسته همگام‌سازی باید بین ۱ تا ۲۰۰ باشد.');
  const peers = Array.from(new Set(requiredPeerIds.map((id) => id.trim()).filter(Boolean)));
  if (!peers.includes(targetDeviceId)) peers.push(targetDeviceId);
  if (peers.length > 20 || peers.some((id) => id.length > 200)) throw new Error('فهرست دستگاه‌های مقصد معتبر نیست.');
  const db = await openHesabDatabase();
  const identity = await getOrCreateSyncIdentity();
  const vectorClock = await getLocalSyncVectorClock();
  const allOutbox = await db.outbox.orderBy('createdAt').toArray();
  allOutbox.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.operationId.localeCompare(b.operationId));
  const causalOutbox = allOutbox.filter((item) => item.entityType !== 'settings');
  const nowMs = Date.now();
  const candidates = allOutbox.filter((item) =>
    (item.status === 'pending' || item.status === 'retrying') &&
    (!item.nextRetryAt || !Number.isFinite(Date.parse(item.nextRetryAt)) || Date.parse(item.nextRetryAt) <= nowMs) &&
    !(item.deliveredToPeers ?? []).includes(targetDeviceId)
  ).slice(0, limit);
  await db.transaction('rw', db.outbox, async () => {
    for (const item of candidates) {
      await db.outbox.update(item.operationId, {
        requiredPeers: item.requiredPeers?.length ? item.requiredPeers : peers,
        updatedAt: new Date().toISOString(),
      });
    }
  });
  return buildSyncBatch({
    workspaceId: identity.workspaceId,
    sourceDeviceId: identity.deviceId,
    targetDeviceId,
    outbox: candidates,
    operationOrder: causalOutbox.map((item) => item.operationId),
    vectorClock,
  });
}

/** Records the exact peer handoff only after the encrypted packet is ready to be sent. */
export async function markSyncBatchSent(targetDeviceId: string, operationIds: string[]): Promise<number> {
  if (!targetDeviceId.trim() || !Array.isArray(operationIds) || operationIds.length > 200 ||
      operationIds.some((id) => !id.trim() || id.length > 200) ||
      new Set(operationIds).size !== operationIds.length) {
    throw new Error('اطلاعات ثبت ارسال بسته همگام‌سازی معتبر نیست.');
  }
  const db = await openHesabDatabase();
  return db.transaction('rw', db.outbox, async () => {
    let marked = 0;
    for (const operationId of operationIds) {
      const current = await db.outbox.get(operationId);
      if (!current) throw new Error('عملیات برای ثبت ارسال در Outbox پیدا نشد.');
      if (!(current.requiredPeers ?? []).includes(targetDeviceId)) {
        throw new Error('دستگاه مقصد در فهرست همتایان مجاز عملیات نیست.');
      }
      const sentToPeers = Array.from(new Set([...(current.sentToPeers ?? []), targetDeviceId]));
      const now = new Date();
      const retryCount = current.retryCount + 1;
      const delayMs = Math.min(15_000 * (2 ** Math.min(retryCount - 1, 8)), 60 * 60 * 1000);
      await db.outbox.update(operationId, { sentToPeers, retryCount, updatedAt: now.toISOString(), nextRetryAt: new Date(now.getTime() + delayMs).toISOString() });
      marked += 1;
    }
    return marked;
  });
}

/** Applies a peer receipt idempotently; an operation becomes synced only after all required peers ACK it. */
export async function acknowledgeSyncBatch(
  sourceDeviceId: string,
  targetDeviceId: string,
  operationIds: string[],
): Promise<{ acknowledged: number; completed: number }> {
  if (!sourceDeviceId.trim() || !targetDeviceId.trim()) throw new Error('شناسه مبدأ و مقصد ACK الزامی است.');
  if (!Array.isArray(operationIds) || operationIds.length > 200 ||
      operationIds.some((id) => !id.trim() || id.length > 200) ||
      new Set(operationIds).size !== operationIds.length) {
    throw new Error('فهرست شناسه‌های ACK معتبر نیست.');
  }
  const db = await openHesabDatabase();
  const identity = await getOrCreateSyncIdentity();
  if (sourceDeviceId !== identity.deviceId) throw new Error('ACK برای دستگاه مبدأ دیگری صادر شده است.');
  return db.transaction('rw', db.outbox, async () => {
    let acknowledged = 0;
    let completed = 0;
    const now = new Date().toISOString();
    for (const operationId of operationIds) {
      const current = await db.outbox.get(operationId);
      if (!current) continue;
      const deliveredToPeers = Array.from(new Set([...(current.deliveredToPeers ?? []), targetDeviceId]));
      const requiredPeers = current.requiredPeers?.length ? current.requiredPeers : [targetDeviceId];
      if (!(current.sentToPeers ?? []).includes(targetDeviceId)) {
        throw new Error('تأییدیه برای عملیاتی دریافت شده که به این دستگاه ارسال نشده است.');
      }
      if (!requiredPeers.includes(targetDeviceId)) throw new Error('این دستگاه در فهرست مقصدهای مجاز عملیات نیست.');
      const isComplete = requiredPeers.every((peer) => deliveredToPeers.includes(peer));
      const wasDelivered = (current.deliveredToPeers ?? []).includes(targetDeviceId);
      await db.outbox.update(operationId, {
        deliveredToPeers,
        requiredPeers,
        status: isComplete ? 'synced' : 'pending',
        acknowledgedAt: isComplete ? now : current.acknowledgedAt,
        updatedAt: now,
        nextRetryAt: undefined,
        lastError: undefined,
      });
      if (!wasDelivered) acknowledged += 1;
      if (isComplete && current.status !== 'synced') completed += 1;
    }
    return { acknowledged, completed };
  });
}

/** Validates the complete ACK envelope against this workspace and local origin before recording receipts. */
export async function acknowledgeSyncReceipt(receiptInput: unknown): Promise<{ acknowledged: number; completed: number }> {
  const identity = await getOrCreateSyncIdentity();
  if (!receiptInput || typeof receiptInput !== 'object') throw new Error('بسته ACK معتبر نیست.');
  const raw = receiptInput as Partial<SyncAcknowledgement>;
  const receipt = validateSyncAcknowledgement(receiptInput, {
    workspaceId: identity.workspaceId,
    sourceDeviceId: identity.deviceId,
    targetDeviceId: typeof raw.targetDeviceId === 'string' ? raw.targetDeviceId : '',
  });
  return acknowledgeSyncBatch(receipt.sourceDeviceId, receipt.targetDeviceId, receipt.operationIds);
}

/** Records a transport failure without dropping the operation from the durable outbox. */
export async function markSyncBatchFailed(
  operationIds: string[],
  reason: string,
): Promise<number> {
  const db = await openHesabDatabase();
  const safeReason = reason.trim().slice(0, 500) || 'خطای نامشخص در انتقال همگام‌سازی';
  return db.transaction('rw', db.outbox, async () => {
    let updated = 0;
    const now = new Date().toISOString();
    for (const operationId of operationIds) {
      const current = await db.outbox.get(operationId);
      if (!current || current.status === 'synced') continue;
      const retryCount = current.retryCount + 1;
      const delayMs = Math.min(15_000 * (2 ** Math.min(retryCount - 1, 8)), 60 * 60 * 1000);
      await db.outbox.update(operationId, {
        status: 'retrying',
        retryCount,
        updatedAt: now,
        nextRetryAt: new Date(Date.parse(now) + delayMs).toISOString(),
        lastError: safeReason,
      });
      updated += 1;
    }
    return updated;
  });
}

/** Returns operational counters without exposing payload contents. */
export async function readSyncOutboxSummary(): Promise<{
  pending: number; retrying: number; synced: number; conflict: number;
}> {
  const db = await openHesabDatabase();
  const rows = await db.outbox.toArray();
  return {
    pending: rows.filter((row) => row.status === 'pending').length,
    retrying: rows.filter((row) => row.status === 'retrying').length,
    synced: rows.filter((row) => row.status === 'synced').length,
    conflict: rows.filter((row) => row.status === 'conflict').length,
  };
}

export async function readAuditEvents(): Promise<AuditLogEntry[]> {
  const db = await openHesabDatabase();
  return db.auditEvents.orderBy('timestamp').reverse().toArray();
}


/** Clears the disposable demo workspace and recreates a clean baseline atomically. */
export async function resetHesabWorkspace(actorRole: UserRoleId): Promise<HesabWorkspaceSnapshot> {
  assertRoleCapability(actorRole, 'canManageBackups');
  const db = await openHesabDatabase();
  await db.transaction(
    'rw',
    [db.workspaceMeta, db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets, db.notifications, db.auditEvents, db.outbox, db.backups, db.syncTombstones],
    async () => {
      await Promise.all([
        db.workspaceMeta.clear(),
        db.journals.clear(),
        db.invoices.clear(),
        db.checks.clear(),
        db.inventoryBatches.clear(),
        db.assets.clear(),
        db.notifications.clear(),
        db.auditEvents.clear(),
        db.outbox.clear(),
        db.backups.clear(),
        db.syncTombstones.clear(),
      ]);
    },
  );
  return initializeHesabWorkspace();
}


async function assertOperationRetry(
  db: HesabDatabase,
  operationId: string,
  entityType: HesabOutboxRecord['entityType'],
  entityId: string,
  operation: HesabOutboxRecord['operation'],
  payload: unknown,
): Promise<boolean> {
  const prior = await db.outbox.get(operationId);
  if (!prior) return false;
  if (prior.entityType !== entityType || prior.entityId !== entityId ||
      prior.operation !== operation ||
      JSON.stringify(prior.payload) !== JSON.stringify(payload)) {
    throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
  }
  return true;
}

function persistAuditAndOutbox(
  db: HesabDatabase,
  operationId: string,
  entityType: HesabOutboxRecord['entityType'],
  entityId: string,
  operation: HesabOutboxRecord['operation'],
  payload: unknown,
  action: string,
  category: AuditLogEntry['category'],
  actorRole: UserRoleId,
): Promise<void> {
  const now = new Date().toISOString();
  return Promise.all([
    db.auditEvents.put(makeAuditEvent(operationId, action, entityId, actorRole, category)),
    db.outbox.add({
      operationId,
      entityType,
      entityId,
      operation,
      payload,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      retryCount: 0,
    }),
  ]).then(() => undefined);
}

type TombstoneEntityType = 'journal' | 'invoice' | 'check' | 'inventory' | 'asset' | 'notification';

function getTombstoneAuditCategory(entityType: TombstoneEntityType): AuditLogEntry['category'] {
  switch (entityType) {
    case 'journal': return 'journal';
    case 'invoice':
    case 'check': return 'invoice';
    case 'inventory': return 'inventory';
    case 'asset': return 'asset';
    case 'notification': return 'fiscal';
  }
}

async function readTombstoneEntity(db: HesabDatabase, entityType: TombstoneEntityType, entityId: string): Promise<unknown> {
  switch (entityType) {
    case 'journal': return db.journals.get(entityId);
    case 'invoice': return db.invoices.get(entityId);
    case 'check': return db.checks.get(entityId);
    case 'inventory': return db.inventoryBatches.get(entityId);
    case 'asset': return db.assets.get(entityId);
    case 'notification': return db.notifications.get(entityId);
  }
}

async function deleteTombstoneEntity(db: HesabDatabase, entityType: TombstoneEntityType, entityId: string): Promise<void> {
  switch (entityType) {
    case 'journal': await db.journals.delete(entityId); return;
    case 'invoice': await db.invoices.delete(entityId); return;
    case 'check': await db.checks.delete(entityId); return;
    case 'inventory': await db.inventoryBatches.delete(entityId); return;
    case 'asset': await db.assets.delete(entityId); return;
    case 'notification': await db.notifications.delete(entityId); return;
  }
}

async function putTombstoneEntity(db: HesabDatabase, entityType: TombstoneEntityType, entityId: string, value: unknown): Promise<void> {
  switch (entityType) {
    case 'journal': await db.journals.put(value as JournalEntry); return;
    case 'invoice': await db.invoices.put(value as InvoiceItem); return;
    case 'check': await db.checks.put(value as CheckScheduleItem); return;
    case 'inventory': await db.inventoryBatches.put(value as FifoBatch); return;
    case 'asset': await db.assets.put(value as FixedAsset); return;
    case 'notification': await db.notifications.put(value as NotificationItem); return;
  }
}

/** Deletes a local record while retaining a durable, replicable tombstone and audit/outbox event. */
export async function deleteWorkspaceEntityAtomically(
  entityType: TombstoneEntityType,
  entityId: string,
  deviceId: string,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<SyncTombstoneRecord> {
  assertEntityManagementCapability(entityType, actorRole);
  if (!entityId.trim() || !deviceId.trim()) throw new Error('شناسه رکورد و دستگاه برای حذف همگام‌سازی‌شده الزامی است.');
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [
    db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets,
    db.notifications, db.workspaceMeta, db.syncTombstones, db.auditEvents, db.outbox,
  ], async () => {
    const prior = await db.outbox.get(operationId);
    if (prior) {
      const payload = prior.payload as { request?: { entityType: TombstoneEntityType; entityId: string; deviceId: string }; tombstone?: SyncTombstoneRecord };
      if (prior.entityType !== entityType || prior.entityId !== entityId || prior.operation !== 'delete' ||
          JSON.stringify(payload.request) !== JSON.stringify({ entityType, entityId, deviceId }) || !payload.tombstone) {
        throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
      }
      return payload.tombstone;
    }
    const tombstoneId = `${entityType}:${entityId}`;
    if (await db.syncTombstones.get(tombstoneId)) throw new Error('این رکورد قبلاً حذف و برای همگام‌سازی علامت‌گذاری شده است.');
    const current = await readTombstoneEntity(db, entityType, entityId);
    if (!current) throw new Error('رکورد موردنظر برای حذف پیدا نشد.');
    if (entityType === 'journal' && (current as JournalEntry).status === 'posted') {
      throw new Error('سند قطعی حسابداری قابل حذف نیست؛ از سند اصلاحی یا برگشت استفاده کنید.');
    }
    if (entityType === 'invoice' && (current as InvoiceItem).status === 'settled') {
      throw new Error('فاکتور تسویه‌شده قابل حذف نیست.');
    }
    if (entityType === 'asset') throw new Error('دارایی ثابت باید از مسیر واگذاری تعیین تکلیف شود، نه حذف.');
    if (entityType === 'inventory' && (current as FifoBatch).qtyRemaining > 0) {
      throw new Error('لایه انبار دارای موجودی قابل حذف نیست.');
    }
    const revisionMeta = await db.workspaceMeta.get('sync.revision');
    const revision = Number(revisionMeta?.value ?? 0) + 1;
    if (!Number.isSafeInteger(revision) || revision <= 0) throw new Error('شماره بازنگری همگام‌سازی معتبر نیست.');
    const tombstone: SyncTombstoneRecord = {
      id: tombstoneId, entityType, entityId, deletedAt: new Date().toISOString(),
      deletedByDevice: deviceId, revision, operationId, deletedRecord: current,
    };
    await deleteTombstoneEntity(db, entityType, entityId);
    await db.syncTombstones.add(tombstone);
    await db.workspaceMeta.put({ key: 'sync.revision', value: revision, updatedAt: tombstone.deletedAt });
    const auditCategory = getTombstoneAuditCategory(entityType);
    await persistAuditAndOutbox(
      db, operationId, entityType, entityId, 'delete',
      { request: { entityType, entityId, deviceId }, tombstone },
      `حذف نرم و ثبت Tombstone برای ${entityType}:${entityId}`, auditCategory, actorRole,
    );
    return tombstone;
  });
}

/** Restores a deleted local record from its tombstone; the tombstone is cleared atomically. */
export async function restoreWorkspaceEntityFromTombstoneAtomically(
  entityType: TombstoneEntityType,
  entityId: string,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<unknown> {
  assertEntityManagementCapability(entityType, actorRole);
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [
    db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets,
    db.notifications, db.syncTombstones, db.auditEvents, db.outbox,
  ], async () => {
    const prior = await db.outbox.get(operationId);
    if (prior) {
      const payload = prior.payload as { request?: { entityType: TombstoneEntityType; entityId: string }; restoredRecord?: unknown };
      if (prior.entityType !== entityType || prior.entityId !== entityId || prior.operation !== 'update' ||
          JSON.stringify(payload.request) !== JSON.stringify({ entityType, entityId }) || !payload.restoredRecord) {
        throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
      }
      return payload.restoredRecord;
    }
    const tombstone = await db.syncTombstones.get(`${entityType}:${entityId}`);
    if (!tombstone) throw new Error('Tombstone موردنظر پیدا نشد.');
    if (await readTombstoneEntity(db, entityType, entityId)) throw new Error('رکورد فعال هم‌اکنون وجود دارد و قابل بازیابی مجدد نیست.');
    const restoredRecord = tombstone.deletedRecord;
    if (!restoredRecord || typeof restoredRecord !== 'object') throw new Error('نسخه حذف‌شده رکورد برای بازیابی در دسترس نیست.');
    await putTombstoneEntity(db, entityType, entityId, restoredRecord);
    await db.syncTombstones.delete(tombstone.id);
    await persistAuditAndOutbox(
      db, operationId, entityType, entityId, 'update',
      { request: { entityType, entityId }, restoredRecord, clearedTombstoneId: tombstone.id },
      `بازیابی رکورد از Tombstone: ${entityType}:${entityId}`, getTombstoneAuditCategory(entityType), actorRole,
    );
    return restoredRecord;
  });
}

export async function createInvoiceAtomically(
  invoice: InvoiceItem,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<InvoiceItem> {
  assertRoleCapability(actorRole, 'canManageInvoices');
  if (!Number.isFinite(invoice.amount) || invoice.amount <= 0) {
    throw new Error('مبلغ فاکتور باید عددی معتبر و بزرگ‌تر از صفر باشد.');
  }
  if (!invoice.counterparty.trim() || !invoice.docNumber.trim()) {
    throw new Error('طرف حساب و شماره فاکتور الزامی است.');
  }
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [db.invoices, db.auditEvents, db.outbox], async () => {
    if (await assertOperationRetry(db, operationId, 'invoice', invoice.id, 'create', invoice)) {
      const existing = await db.invoices.get(invoice.id);
      if (existing) return existing;
      throw new Error('عملیات قبلی ثبت شده اما فاکتور متناظر پیدا نشد.');
    }
    if (await db.invoices.get(invoice.id)) throw new Error('شناسه فاکتور تکراری است.');
    await db.invoices.add(invoice);
    await persistAuditAndOutbox(
      db, operationId, 'invoice', invoice.id, 'create', invoice,
      `صدور فاکتور جدید: ${invoice.counterparty}`, 'invoice', actorRole,
    );
    return invoice;
  });
}

export async function settleInvoiceAtomically(
  id: string,
  actorRole: UserRoleId,
  label = 'تسویه شده',
  retryOperationId?: string,
): Promise<InvoiceItem> {
  assertRoleCapability(actorRole, 'canManageInvoices');
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [db.invoices, db.auditEvents, db.outbox], async () => {
    const current = await db.invoices.get(id);
    if (!current) throw new Error('فاکتور موردنظر پیدا نشد.');
    const updated = { ...current, status: 'settled' as const, statusLabel: label };
    if (await assertOperationRetry(db, operationId, 'invoice', id, 'update', updated)) return current;
    if (current.status === 'settled') return current;
    await db.invoices.put(updated);
    await persistAuditAndOutbox(
      db, operationId, 'invoice', id, 'update', updated,
      `تسویه / وصول فاکتور: ${current.counterparty}`, 'invoice', actorRole,
    );
    return updated;
  });
}

export async function settleInvoicesAtomically(
  ids: string[],
  actorRole: UserRoleId,
  label = 'تسویه بانکی (CSV)',
  retryOperationId?: string,
): Promise<InvoiceItem[]> {
  assertRoleCapability(actorRole, 'canManageInvoices');
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return [];
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [db.invoices, db.auditEvents, db.outbox], async () => {
    const current = await db.invoices.bulkGet(uniqueIds);
    if (current.some((invoice) => !invoice)) {
      throw new Error('حداقل یک فاکتور انتخاب‌شده دیگر وجود ندارد؛ هیچ تغییری اعمال نشد.');
    }
    const updated = (current as InvoiceItem[]).map((invoice) => ({
      ...invoice,
      status: 'settled' as const,
      statusLabel: label,
    }));
    if (await assertOperationRetry(db, operationId, 'invoice', `batch-${operationId}`, 'update', updated)) {
      return updated;
    }
    await db.invoices.bulkPut(updated);
    await persistAuditAndOutbox(
      db, operationId, 'invoice', `batch-${operationId}`, 'update', updated,
      `تطبیق بانکی و تسویه ${updated.length} فاکتور`, 'invoice', actorRole,
    );
    return updated;
  });
}

export async function addInventoryBatchAtomically(
  batch: FifoBatch,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<FifoBatch> {
  assertRoleCapability(actorRole, 'canManageInventory');
  if (!batch.sku.trim() || !batch.name.trim()) throw new Error('شناسه کالا و نام کالا الزامی است.');
  if (!Number.isFinite(batch.qtyRemaining) || batch.qtyRemaining <= 0) {
    throw new Error('مقدار رسید انبار باید بزرگ‌تر از صفر باشد.');
  }
  if (!Number.isFinite(batch.unitCost) || batch.unitCost < 0) {
    throw new Error('بهای واحد کالا معتبر نیست.');
  }
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [db.inventoryBatches, db.auditEvents, db.outbox], async () => {
    if (await assertOperationRetry(db, operationId, 'inventory', batch.id, 'create', batch)) {
      const existing = await db.inventoryBatches.get(batch.id);
      if (existing) return existing;
      throw new Error('عملیات قبلی ثبت شده اما لایه انبار پیدا نشد.');
    }
    if (await db.inventoryBatches.get(batch.id)) throw new Error('شناسه لایه انبار تکراری است.');
    await db.inventoryBatches.add(batch);
    await persistAuditAndOutbox(
      db, operationId, 'inventory', batch.id, 'create', batch,
      `رسید ورود لایه انبار: ${batch.name}`, 'inventory', actorRole,
    );
    return batch;
  });
}

function normalizeDateKey(value: string): string {
  return value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
}

export interface FifoDispatchResult {
  batches: FifoBatch[];
  journal: JournalEntry;
  totalCost: number;
}

export async function dispatchFifoAtomically(
  sku: string,
  qty: number,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<FifoDispatchResult> {
  assertRoleCapability(actorRole, 'canManageInventory');
  if (!sku.trim()) throw new Error('شناسه کالا الزامی است.');
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('مقدار حواله باید بزرگ‌تر از صفر باشد.');
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction(
    'rw',
    [db.inventoryBatches, db.journals, db.auditEvents, db.outbox],
    async () => {
      const prior = await db.outbox.get(operationId);
      if (prior) {
        const payload = prior.payload as { request?: { sku: string; qty: number }; result?: { journal: JournalEntry; totalCost: number } };
        if (prior.entityType !== 'inventory' || prior.entityId !== sku || prior.operation !== 'post' ||
            JSON.stringify(payload.request) !== JSON.stringify({ sku, qty }) || !payload.result) {
          throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
        }
        return {
          batches: await db.inventoryBatches.toArray(),
          journal: payload.result.journal,
          totalCost: payload.result.totalCost,
        };
      }
      const allBatches = await db.inventoryBatches.where('sku').equals(sku).toArray();
      const fifoLayers = allBatches
        .filter((batch) => batch.status !== 'in_customs' && batch.qtyRemaining > 0)
        .sort((a, b) => normalizeDateKey(a.receivedDate).localeCompare(normalizeDateKey(b.receivedDate)) || a.id.localeCompare(b.id));
      const available = fifoLayers.reduce((sum, batch) => sum + batch.qtyRemaining, 0);
      if (available + 1e-9 < qty) {
        throw new Error(`موجودی قابل حواله کافی نیست. موجودی قابل استفاده: ${available}`);
      }

      let remaining = qty;
      let totalCost = 0;
      const changed: FifoBatch[] = [];
      for (const batch of fifoLayers) {
        if (remaining <= 1e-9) break;
        const taken = Math.min(batch.qtyRemaining, remaining);
        remaining -= taken;
        totalCost += taken * batch.unitCost;
        const nextQty = Math.max(0, batch.qtyRemaining - taken);
        const updated: FifoBatch = {
          ...batch,
          qtyRemaining: nextQty,
          status: nextQty === 0 ? 'reorder' : nextQty < 100 ? 'reorder' : 'available',
        };
        changed.push(updated);
      }
      if (remaining > 1e-7) throw new Error('محاسبه FIFO کامل نشد؛ عملیات لغو شد.');

      const costLabel = formatMillionsLtr(totalCost);
      const journal: JournalEntry = {
        id: `JV-FIFO-${operationId}`,
        date: new Date().toLocaleDateString('fa-IR'),
        description: `بهای تمام‌شده حواله خروج FIFO (${sku})`,
        debit: totalCost,
        credit: totalCost,
        status: 'posted',
        costCenter: 'central_warehouse',
        lines: [
          { accountCode: '۷۰۱۰۱', accountTitle: 'بهای تمام‌شده کالای فروش‌رفته', amount: `+${costLabel}`, side: 'BD', costCenter: 'central_warehouse' },
          { accountCode: '۱۰۸۰۱', accountTitle: 'موجودی مواد و کالا (FIFO)', amount: `-${costLabel}`, side: 'BS', costCenter: 'central_warehouse' },
        ],
      };
      assertBalancedJournal(journal);
      await db.inventoryBatches.bulkPut(changed);
      await db.journals.add(journal);
      await persistAuditAndOutbox(
        db, operationId, 'inventory', sku, 'post',
        {
          request: { sku, qty },
          result: { journal, totalCost },
          consumedLayers: changed.map((batch) => {
            const before = fifoLayers.find((layer) => layer.id === batch.id);
            return {
              id: batch.id,
              qtyConsumed: (before?.qtyRemaining ?? 0) - batch.qtyRemaining,
              unitCost: batch.unitCost,
              qtyBefore: before?.qtyRemaining ?? 0,
              qtyRemaining: batch.qtyRemaining,
            };
          }),
        },
        `حواله خروج FIFO (${qty} واحد)`, 'inventory', actorRole,
      );
      return { batches: await db.inventoryBatches.toArray(), journal, totalCost };
    },
  );
}


export async function toggleCheckAtomically(
  id: string,
  actorRole: UserRoleId,
): Promise<CheckScheduleItem> {
  assertRoleCapability(actorRole, 'canManageChecks');
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.checks, db.auditEvents, db.outbox], async () => {
    const current = await db.checks.get(id);
    if (!current) throw new Error('چک موردنظر پیدا نشد.');
    const updated = { ...current, settled: !current.settled };
    await db.checks.put(updated);
    await persistAuditAndOutbox(
      db, operationId, 'check', id, 'update', updated,
      updated.settled ? `پاس شدن چک: ${current.title}` : `بازگشت وضعیت چک: ${current.title}`,
      'invoice', actorRole,
    );
    return updated;
  });
}

export interface FixedAssetAcquisitionInput {
  asset: FixedAsset;
  date: string;
  creditAccountCode: string;
  creditAccountTitle: string;
}

export interface FixedAssetDisposalInput {
  assetId: string;
  date: string;
  proceeds: number;
  debitAccountCode: string;
  debitAccountTitle: string;
}

function assetJournalLine(
  accountCode: string,
  accountTitle: string,
  amount: number,
  side: 'BD' | 'BS',
): JournalEntry['lines'][number] {
  return {
    accountCode,
    accountTitle,
    amount: `${side === 'BD' ? '+' : '-'}${amount}`,
    side,
  };
}

export async function acquireFixedAssetAtomically(
  input: FixedAssetAcquisitionInput,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<{ asset: FixedAsset; journal: JournalEntry }> {
  assertRoleCapability(actorRole, 'canManageAssets');
  const { asset, date, creditAccountCode, creditAccountTitle } = input;
  if (!asset.id.trim() || !asset.tag.trim() || !asset.name.trim()) {
    throw new Error('شناسه، پلاک و شرح دارایی الزامی است.');
  }
  if (!Number.isSafeInteger(asset.cost) || asset.cost <= 0) {
    throw new Error('بهای تمام‌شده دارایی باید عدد صحیح و بزرگ‌تر از صفر باشد.');
  }
  if (!date.trim() || !creditAccountCode.trim() || !creditAccountTitle.trim()) {
    throw new Error('تاریخ تحصیل و حساب طرف بستانکار الزامی است.');
  }
  if (asset.usefulLifeMonths !== undefined &&
      (!Number.isInteger(asset.usefulLifeMonths) || asset.usefulLifeMonths <= 0)) {
    throw new Error('عمر مفید دارایی باید تعداد ماه صحیح و مثبت باشد.');
  }
  const normalizedAsset: FixedAsset = {
    ...asset,
    nbv: asset.cost,
    accumulatedDepreciation: 0,
    acquisitionDate: date,
    salvageValue: asset.salvageValue ?? 0,
    statusLabel: 'فعال',
    statusTone: 'success',
    disposedAt: undefined,
    disposalProceeds: undefined,
  };
  if ((normalizedAsset.salvageValue ?? 0) < 0 ||
      (normalizedAsset.salvageValue ?? 0) >= normalizedAsset.cost) {
    throw new Error('ارزش اسقاط باید نامنفی و کمتر از بهای تمام‌شده باشد.');
  }
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [db.workspaceMeta, db.assets, db.journals, db.auditEvents, db.outbox], async () => {
    const prior = await db.outbox.get(operationId);
    if (prior) {
      const payload = prior.payload as { request?: FixedAssetAcquisitionInput; result?: { asset: FixedAsset; journal: JournalEntry } };
      if (prior.entityType !== 'asset' || prior.entityId !== asset.id || prior.operation !== 'create' ||
          JSON.stringify(payload.request) !== JSON.stringify(input) || !payload.result) {
        throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
      }
      return payload.result;
    }
    const accountMapping = await readFixedAssetAccountMapping(db);
    const journal: JournalEntry = {
      id: `FA-ACQ-${asset.id}`,
      date,
      description: `تحصیل دارایی ثابت: ${asset.name}`,
      debit: asset.cost,
      credit: asset.cost,
      status: 'posted',
      lines: [
        assetJournalLine(
          getFixedAssetAccount(accountMapping, asset.category).code,
          getFixedAssetAccount(accountMapping, asset.category).title,
          asset.cost,
          'BD',
        ),
        assetJournalLine(creditAccountCode, creditAccountTitle, asset.cost, 'BS'),
      ],
    };
    assertBalancedJournal(journal);
    if (await db.assets.get(asset.id)) throw new Error('شناسه دارایی تکراری است.');
    if (await db.assets.where('tag').equals(asset.tag).first()) throw new Error('پلاک دارایی تکراری است.');
    if (await db.journals.get(journal.id)) throw new Error('سند تحصیل این دارایی قبلاً ثبت شده است.');
    await db.assets.add(normalizedAsset);
    await db.journals.add(journal);
    await persistAuditAndOutbox(
      db, operationId, 'asset', asset.id, 'create',
      { request: input, result: { asset: normalizedAsset, journal } },
      `ثبت تحصیل دارایی ثابت: ${asset.name}`, 'asset', actorRole,
    );
    return { asset: normalizedAsset, journal };
  });
}

export async function disposeFixedAssetAtomically(
  input: FixedAssetDisposalInput,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<{ asset: FixedAsset; journal: JournalEntry; gainOrLoss: number }> {
  assertRoleCapability(actorRole, 'canManageAssets');
  if (!Number.isSafeInteger(input.proceeds) || input.proceeds < 0) {
    throw new Error('مبلغ عواید واگذاری باید عدد صحیح و نامنفی باشد.');
  }
  if (!input.date.trim() || !input.debitAccountCode.trim() || !input.debitAccountTitle.trim()) {
    throw new Error('تاریخ واگذاری و حساب دریافت‌کننده وجه الزامی است.');
  }
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [db.workspaceMeta, db.assets, db.journals, db.auditEvents, db.outbox], async () => {
    const prior = await db.outbox.get(operationId);
    if (prior) {
      const payload = prior.payload as { request?: FixedAssetDisposalInput; result?: { asset: FixedAsset; journal: JournalEntry; gainOrLoss: number } };
      if (prior.entityType !== 'asset' || prior.entityId !== input.assetId || prior.operation !== 'post' ||
          JSON.stringify(payload.request) !== JSON.stringify(input) || !payload.result) {
        throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
      }
      return payload.result;
    }
    const accountMapping = await readFixedAssetAccountMapping(db);
    const current = await db.assets.get(input.assetId);
    if (!current) throw new Error('دارایی موردنظر پیدا نشد.');
    if (current.disposedAt) throw new Error('این دارایی قبلاً واگذار شده است.');
    const accumulated = current.accumulatedDepreciation ?? Math.max(0, current.cost - current.nbv);
    if (accumulated < 0 || accumulated > current.cost) {
      throw new Error('مانده استهلاک انباشته دارایی نامعتبر است.');
    }
    const gainOrLoss = input.proceeds - current.nbv;
    const lines: JournalEntry['lines'] = [];
    if (input.proceeds > 0) {
      lines.push(assetJournalLine(input.debitAccountCode, input.debitAccountTitle, input.proceeds, 'BD'));
    }
    if (accumulated > 0) {
      lines.push(assetJournalLine(accountMapping.accumulatedDepreciation.code, accountMapping.accumulatedDepreciation.title, accumulated, 'BD'));
    }
    if (gainOrLoss < 0) {
      lines.push(assetJournalLine(accountMapping.disposalLoss.code, accountMapping.disposalLoss.title, Math.abs(gainOrLoss), 'BD'));
    }
    lines.push(assetJournalLine(
      getFixedAssetAccount(accountMapping, current.category).code,
      getFixedAssetAccount(accountMapping, current.category).title,
      current.cost,
      'BS',
    ));
    if (gainOrLoss > 0) {
      lines.push(assetJournalLine(accountMapping.disposalGain.code, accountMapping.disposalGain.title, gainOrLoss, 'BS'));
    }
    const debit = input.proceeds + accumulated + Math.max(0, -gainOrLoss);
    const credit = current.cost + Math.max(0, gainOrLoss);
    const journal: JournalEntry = {
      id: `FA-DSP-${current.id}-${operationId}`,
      date: input.date,
      description: `واگذاری دارایی ثابت: ${current.name}`,
      debit,
      credit,
      status: 'posted',
      lines,
    };
    assertBalancedJournal(journal);
    const disposed: FixedAsset = {
      ...current,
      nbv: 0,
      accumulatedDepreciation: current.cost,
      disposedAt: input.date,
      disposalProceeds: input.proceeds,
      statusLabel: 'واگذار شده',
      statusTone: 'warning',
    };
    await db.assets.put(disposed);
    await db.journals.add(journal);
    await persistAuditAndOutbox(
      db, operationId, 'asset', current.id, 'post',
      { request: input, result: { asset: disposed, journal, gainOrLoss }, before: current },
      `واگذاری دارایی ثابت: ${current.name}`, 'asset', actorRole,
    );
    return { asset: disposed, journal, gainOrLoss };
  });
}

export type FixedAssetDepreciationTermsInput = {
  assetId: string;
  acquisitionDate: string;
  usefulLifeMonths: number;
  salvageValue: number;
};

/** Adds or updates depreciation metadata without re-acquiring or re-posting the asset. */
export async function updateAssetDepreciationTermsAtomically(
  input: FixedAssetDepreciationTermsInput,
  actorRole: UserRoleId,
): Promise<FixedAsset> {
  assertRoleCapability(actorRole, 'canManageAssets');
  const acquisitionPeriod = normalizeJalaliPeriod(input.acquisitionDate);
  if (!Number.isInteger(input.usefulLifeMonths) || input.usefulLifeMonths < 1 || input.usefulLifeMonths > 1200) {
    throw new Error('عمر مفید باید بین ۱ تا ۱۲۰۰ ماه باشد.');
  }
  if (!Number.isSafeInteger(input.salvageValue) || input.salvageValue < 0) {
    throw new Error('ارزش اسقاط باید عدد صحیح و نامنفی باشد.');
  }
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.assets, db.auditEvents, db.outbox], async () => {
    const current = await db.assets.get(input.assetId);
    if (!current) throw new Error('دارایی موردنظر پیدا نشد.');
    if (current.disposedAt || current.statusLabel === 'واگذار شده') {
      throw new Error('برای دارایی واگذارشده نمی‌توان برنامه استهلاک تعریف کرد.');
    }
    if (input.salvageValue >= current.cost) {
      throw new Error('ارزش اسقاط باید کمتر از بهای تمام‌شده باشد.');
    }
    const accumulated = current.accumulatedDepreciation ?? Math.max(0, current.cost - current.nbv);
    if (accumulated > current.cost - input.salvageValue || current.nbv < input.salvageValue) {
      throw new Error('ارزش اسقاط جدید از ارزش دفتری فعلی بیشتر است یا با استهلاک انباشته سازگار نیست.');
    }
    const updated: FixedAsset = {
      ...current,
      acquisitionDate: input.acquisitionDate.trim(),
      usefulLifeMonths: input.usefulLifeMonths,
      salvageValue: input.salvageValue,
      accumulatedDepreciation: accumulated,
    };
    await db.assets.put(updated);
    await persistAuditAndOutbox(
      db, operationId, 'asset', current.id, 'update',
      { before: current, after: updated, acquisitionPeriod },
      `به‌روزرسانی برنامه استهلاک دارایی ${current.name}`, 'asset', actorRole,
    );
    return updated;
  });
}

type AssetDepreciationPeriod = {
  period: string;
  journalId: string;
  snapshots: Array<{ before: FixedAsset; after: FixedAsset }>;
};

const META_ASSET_DEPRECIATION_PERIODS = 'assets.depreciationPeriods';

function asciiDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function normalizeJalaliPeriod(value: string): string {
  const match = asciiDigits(value).match(/^(\d{4})[/-](\d{1,2})/);
  if (!match) throw new Error('دوره استهلاک باید به‌صورت سال/ماه شمسی وارد شود.');
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || year < 1 || month < 1 || month > 12) {
    throw new Error('سال یا ماه دوره استهلاک معتبر نیست.');
  }
  return `${year}/${String(month).padStart(2, '0')}`;
}

function periodIndex(period: string): number {
  const [year, month] = period.split('/').map(Number);
  return year * 12 + month - 1;
}

/**
 * Posts straight-line depreciation for a Jalali month. Only assets with a
 * recorded acquisition date and useful life participate; legacy assets without
 * a schedule are deliberately excluded rather than assigned invented dates.
 */
export async function postAssetDepreciationPeriodAtomically(
  periodInput: string,
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<{ journal: JournalEntry; assets: FixedAsset[]; skippedAssetIds: string[] }> {
  assertRoleCapability(actorRole, 'canManageAssets');
  const period = normalizeJalaliPeriod(periodInput);
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [db.assets, db.journals, db.workspaceMeta, db.auditEvents, db.outbox], async () => {
    const prior = await db.outbox.get(operationId);
    if (prior) {
      const payload = prior.payload as { request?: { period: string }; result?: { journal: JournalEntry; assets: FixedAsset[]; skippedAssetIds: string[] } };
      if (prior.entityType !== 'asset' || prior.entityId !== `FA-DEP-${period.replace('/', '-')}` || prior.operation !== 'post' ||
          JSON.stringify(payload.request) !== JSON.stringify({ period }) || !payload.result) {
        throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
      }
      return payload.result;
    }
    const accountMapping = await readFixedAssetAccountMapping(db);
    const historyRecord = await db.workspaceMeta.get(META_ASSET_DEPRECIATION_PERIODS);
    const history = (historyRecord?.value as AssetDepreciationPeriod[] | undefined) ?? [];
    if (history.some((item) => item.period === period)) {
      throw new Error('استهلاک این دوره قبلاً ثبت شده است.');
    }
    const latest = history[history.length - 1];
    if (latest && periodIndex(period) <= periodIndex(latest.period)) {
      throw new Error('دوره جدید باید بعد از آخرین دوره ثبت‌شده باشد.');
    }

    const currentAssets = await db.assets.toArray();
    const snapshots: AssetDepreciationPeriod['snapshots'] = [];
    const journalLines: JournalEntry['lines'] = [];
    let total = 0;
    const skippedAssetIds: string[] = [];

    for (const asset of currentAssets) {
      if (asset.disposedAt || asset.statusLabel === 'واگذار شده') continue;
      if (!asset.acquisitionDate || asset.usefulLifeMonths === undefined || asset.usefulLifeMonths === null) {
        skippedAssetIds.push(asset.id);
        continue;
      }
      if (!Number.isInteger(asset.usefulLifeMonths) || asset.usefulLifeMonths <= 0 || asset.usefulLifeMonths > 1200) {
        throw new Error(`عمر مفید دارایی ${asset.tag} باید بین ۱ تا ۱۲۰۰ ماه باشد.`);
      }
      const acquisitionPeriod = normalizeJalaliPeriod(asset.acquisitionDate);
      if (periodIndex(period) < periodIndex(acquisitionPeriod)) continue;
      const salvage = asset.salvageValue ?? 0;
      if (!Number.isSafeInteger(asset.cost) || asset.cost <= 0 || !Number.isSafeInteger(salvage) ||
          salvage < 0 || salvage >= asset.cost) {
        throw new Error(`بهای تمام‌شده یا ارزش اسقاط دارایی ${asset.tag} معتبر نیست.`);
      }
      const accumulated = asset.accumulatedDepreciation ?? Math.max(0, asset.cost - asset.nbv);
      if (!Number.isSafeInteger(accumulated) || accumulated < 0 || accumulated > asset.cost - salvage ||
          !Number.isSafeInteger(asset.nbv) || asset.nbv !== asset.cost - accumulated) {
        throw new Error(`استهلاک انباشته یا ارزش دفتری دارایی ${asset.tag} با بهای تمام‌شده و ارزش اسقاط سازگار نیست.`);
      }
      const elapsedMonths = periodIndex(period) - periodIndex(acquisitionPeriod) + 1;
      const depreciableBase = asset.cost - salvage;
      const targetAccumulated = Math.min(
        depreciableBase,
        Math.round((depreciableBase * Math.min(elapsedMonths, asset.usefulLifeMonths)) / asset.usefulLifeMonths),
      );
      const charge = Math.max(0, targetAccumulated - accumulated);
      if (charge === 0) continue;
      const before = asset;
      const after: FixedAsset = {
        ...asset,
        accumulatedDepreciation: accumulated + charge,
        nbv: asset.cost - accumulated - charge,
        statusLabel: asset.cost - accumulated - charge <= salvage ? 'مستهلک تا ارزش اسقاط' : 'در حال استهلاک',
        statusTone: asset.cost - accumulated - charge <= salvage ? 'warning' : 'success',
      };
      snapshots.push({ before, after });
      total += charge;
      journalLines.push(
        assetJournalLine(accountMapping.depreciationExpense.code, `${accountMapping.depreciationExpense.title} - ${asset.name}`, charge, 'BD'),
        assetJournalLine(accountMapping.accumulatedDepreciation.code, `${accountMapping.accumulatedDepreciation.title} - ${asset.name}`, charge, 'BS'),
      );
    }

    if (total <= 0) throw new Error('برای این دوره مبلغ استهلاک قابل ثبت وجود ندارد.');
    const journalId = `FA-DEP-${period.replace('/', '-')}`;
    if (await db.journals.get(journalId)) throw new Error('سند استهلاک این دوره قبلاً وجود دارد.');
    const journal: JournalEntry = {
      id: journalId,
      date: `${period}/۳۰`,
      description: `استهلاک دارایی‌های ثابت دوره ${period}`,
      debit: total,
      credit: total,
      status: 'posted',
      lines: journalLines,
    };
    assertBalancedJournal(journal);
    for (const snapshot of snapshots) await db.assets.put(snapshot.after);
    await db.journals.add(journal);
    const nextHistory = [...history, { period, journalId, snapshots }];
    const now = new Date().toISOString();
    await db.workspaceMeta.put({ key: META_ASSET_DEPRECIATION_PERIODS, value: nextHistory, updatedAt: now });
    await db.workspaceMeta.put({ key: META_DEPRECIATION, value: true, updatedAt: now });
    await persistAuditAndOutbox(
      db, operationId, 'asset', journalId, 'post',
      { request: { period }, result: { journal, assets: snapshots.map((item) => item.after), skippedAssetIds }, snapshots }, `ثبت استهلاک دارایی‌های ثابت دوره ${period}`, 'asset', actorRole,
    );
    return { journal, assets: snapshots.map((item) => item.after), skippedAssetIds };
  });
}

/** Reverses only the latest asset depreciation period and restores its snapshots atomically. */
export async function reverseLatestAssetDepreciationAtomically(
  actorRole: UserRoleId,
  retryOperationId?: string,
): Promise<{ journal: JournalEntry; assets: FixedAsset[]; period: string }> {
  assertRoleCapability(actorRole, 'canManageAssets');
  const db = await openHesabDatabase();
  const operationId = retryOperationId?.trim() || newOperationId();
  if (operationId.length > 200) throw new Error('شناسه تکرار عملیات بیش از حد طولانی است.');
  return db.transaction('rw', [db.assets, db.journals, db.workspaceMeta, db.auditEvents, db.outbox], async () => {
    const prior = await db.outbox.get(operationId);
    if (prior) {
      const payload = prior.payload as { request?: Record<string, never>; result?: { journal: JournalEntry; assets: FixedAsset[]; period: string } };
      if (prior.entityType !== 'asset' || prior.operation !== 'reverse' ||
          JSON.stringify(payload.request) !== JSON.stringify({}) || !payload.result) {
        throw new Error('شناسه تکرار عملیات قبلاً برای محتوای متفاوتی استفاده شده است.');
      }
      return payload.result;
    }
    const record = await db.workspaceMeta.get(META_ASSET_DEPRECIATION_PERIODS);
    const history = (record?.value as AssetDepreciationPeriod[] | undefined) ?? [];
    const latest = history[history.length - 1];
    if (!latest) throw new Error('دوره استهلاک قابل برگشت وجود ندارد.');
    const originalJournal = await db.journals.get(latest.journalId);
    if (!originalJournal) throw new Error('سند دوره آخر پیدا نشد؛ برگشت ایمن ممکن نیست.');
    for (const snapshot of latest.snapshots) {
      const current = await db.assets.get(snapshot.after.id);
      if (!current || current.accumulatedDepreciation !== snapshot.after.accumulatedDepreciation ||
          current.nbv !== snapshot.after.nbv) {
        throw new Error(`دارایی ${snapshot.after.tag} پس از ثبت استهلاک تغییر کرده؛ برگشت خودکار متوقف شد.`);
      }
    }
    const reversal: JournalEntry = {
      id: `FA-DEP-REV-${latest.period.replace('/', '-')}`,
      date: originalJournal.date,
      description: `برگشت سند استهلاک دوره ${latest.period}`,
      debit: originalJournal.credit,
      credit: originalJournal.debit,
      status: 'posted',
      lines: originalJournal.lines.map((line) => ({
        ...line,
        amount: line.amount.startsWith('+') ? line.amount.replace(/^\+/, '-') : line.amount.replace(/^-/, '+'),
        side: line.side === 'BD' ? 'BS' : 'BD',
      })),
    };
    assertBalancedJournal(reversal);
    if (await db.journals.get(reversal.id)) throw new Error('سند برگشت این دوره قبلاً ثبت شده است.');
    for (const snapshot of latest.snapshots) await db.assets.put(snapshot.before);
    await db.journals.add(reversal);
    const nextHistory = history.slice(0, -1);
    const now = new Date().toISOString();
    await db.workspaceMeta.put({ key: META_ASSET_DEPRECIATION_PERIODS, value: nextHistory, updatedAt: now });
    await db.workspaceMeta.put({ key: META_DEPRECIATION, value: nextHistory.length > 0, updatedAt: now });
    await persistAuditAndOutbox(
      db, operationId, 'asset', latest.journalId, 'reverse',
      { request: {}, result: { journal: reversal, assets: latest.snapshots.map((item) => item.before), period: latest.period }, reversedJournal: originalJournal },
      `برگشت استهلاک دارایی‌های ثابت دوره ${latest.period}`, 'asset', actorRole,
    );
    return { journal: reversal, assets: latest.snapshots.map((item) => item.before), period: latest.period };
  });
}

/** Legacy generic journal entry path retained for compatibility; new asset flows use period posting above. */
export async function postDepreciationAtomically(
  entry: JournalEntry,
  actorRole: UserRoleId,
): Promise<JournalEntry> {
  assertRoleCapability(actorRole, 'canManageAssets');
  assertBalancedJournal(entry);
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.journals, db.auditEvents, db.outbox], async () => {
    const posted = await db.workspaceMeta.get(META_DEPRECIATION);
    if (posted?.value === true) throw new Error('استهلاک این دوره قبلاً ثبت شده است.');
    if (await db.journals.get(entry.id)) throw new Error('شناسه سند استهلاک تکراری است.');
    await db.journals.add(entry);
    await db.workspaceMeta.put({
      key: META_DEPRECIATION,
      value: true,
      updatedAt: new Date().toISOString(),
    });
    await persistAuditAndOutbox(
      db, operationId, 'asset', entry.id, 'post', entry,
      'صدور سند استهلاک ماهیانه دارایی‌های ثابت', 'asset', actorRole,
    );
    return entry;
  });
}


export async function updateFiscalSettingsAtomically(
  settings: FiscalSettings,
  actorRole: UserRoleId,
): Promise<FiscalSettings> {
  assertRoleCapability(actorRole, 'canManageFiscalSettings');
  if (!Number.isFinite(settings.vatRate) || settings.vatRate < 0 || settings.vatRate > 100) {
    throw new Error('نرخ مالیات بر ارزش افزوده معتبر نیست.');
  }
  if (!settings.fiscalYear.trim()) throw new Error('سال مالی الزامی است.');
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.auditEvents, db.outbox], async () => {
    await db.workspaceMeta.put({
      key: META_SETTINGS,
      value: settings,
      updatedAt: new Date().toISOString(),
    });
    await persistAuditAndOutbox(
      db, operationId, 'settings', META_SETTINGS, 'update', settings,
      'به‌روزرسانی تنظیمات قانونی ERP', 'fiscal', actorRole,
    );
    return settings;
  });
}


export async function updateWorkspacePreferencesAtomically(
  patch: { isDark?: boolean; currentRole?: UserRoleId },
  actorRole: UserRoleId,
): Promise<void> {
  if (patch.isDark === undefined && patch.currentRole === undefined) return;
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.auditEvents, db.outbox], async () => {
    const now = new Date().toISOString();
    const writes = [];
    if (patch.isDark !== undefined) writes.push({ key: META_THEME, value: patch.isDark, updatedAt: now });
    if (patch.currentRole !== undefined) writes.push({ key: META_ROLE, value: patch.currentRole, updatedAt: now });
    await db.workspaceMeta.bulkPut(writes);
    await persistAuditAndOutbox(
      db, operationId, 'settings', 'workspace.preferences', 'update', patch,
      patch.currentRole !== undefined
        ? `تغییر نقش فعال به ${USER_ROLES[patch.currentRole].label}`
        : `تغییر پوسته به حالت ${patch.isDark ? 'تیره' : 'روشن'}`,
      'fiscal', actorRole,
    );
  });
}

export async function markNotificationReadAtomically(
  id: string,
  actorRole: UserRoleId,
): Promise<NotificationItem> {
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.notifications, db.auditEvents, db.outbox], async () => {
    const current = await db.notifications.get(id);
    if (!current) throw new Error('اعلان موردنظر پیدا نشد.');
    if (current.read) return current;
    const updated = { ...current, read: true };
    await db.notifications.put(updated);
    await persistAuditAndOutbox(
      db, operationId, 'notification', id, 'update', updated,
      `خوانده‌شدن اعلان: ${current.title}`, 'fiscal', actorRole,
    );
    return updated;
  });
}

export async function markAllNotificationsReadAtomically(
  actorRole: UserRoleId,
): Promise<NotificationItem[]> {
  const db = await openHesabDatabase();
  const operationId = newOperationId();
  return db.transaction('rw', [db.notifications, db.auditEvents, db.outbox], async () => {
    const current = await db.notifications.toArray();
    const unread = current.filter((item) => !item.read);
    if (unread.length === 0) return current;
    const updated = current.map((item) => ({ ...item, read: true }));
    await db.notifications.bulkPut(updated);
    await persistAuditAndOutbox(
      db, operationId, 'notification', 'all', 'update', { ids: unread.map((item) => item.id) },
      `خوانده‌شدن همه اعلان‌ها (${unread.length})`, 'fiscal', actorRole,
    );
    return updated;
  });
}

export async function closeFiscalYearAtomically(
  settings: FiscalSettings,
  closingEntry: JournalEntry,
  actorRole: UserRoleId,
): Promise<{ settings: FiscalSettings; journal: JournalEntry }> {
  assertRoleCapability(actorRole, 'canCloseFiscalYear');
  assertBalancedJournal(closingEntry);
  const db = await openHesabDatabase();
  const journalOperationId = newOperationId();
  const settingsOperationId = newOperationId();
  return db.transaction('rw', [db.workspaceMeta, db.journals, db.auditEvents, db.outbox], async () => {
    const currentSettings = await db.workspaceMeta.get(META_SETTINGS);
    const persistedSettings = (currentSettings?.value as FiscalSettings | undefined) ?? settings;
    if (persistedSettings.fiscalClosed) throw new Error('این سال مالی قبلاً بسته شده است.');
    if (await db.journals.get(closingEntry.id)) throw new Error('سند اختتامیه با این شناسه قبلاً ثبت شده است.');
    const updatedSettings = { ...persistedSettings, fiscalClosed: true };
    const now = new Date().toISOString();
    await db.journals.add(closingEntry);
    await db.workspaceMeta.put({ key: META_SETTINGS, value: updatedSettings, updatedAt: now });
    await db.auditEvents.bulkPut([
      makeAuditEvent(journalOperationId, `ثبت سند اختتامیه سال مالی ${settings.fiscalYear}`, closingEntry.id, actorRole, 'fiscal'),
      makeAuditEvent(settingsOperationId, `بستن سال مالی ${settings.fiscalYear}`, settings.fiscalYear, actorRole, 'fiscal'),
    ]);
    await db.outbox.bulkAdd([
      {
        operationId: journalOperationId,
        entityType: 'journal',
        entityId: closingEntry.id,
        operation: 'post',
        payload: closingEntry,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        retryCount: 0,
      },
      {
        operationId: settingsOperationId,
        entityType: 'settings',
        entityId: META_SETTINGS,
        operation: 'update',
        payload: updatedSettings,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        retryCount: 0,
      },
    ]);
    return { settings: updatedSettings, journal: closingEntry };
  });
}


export interface HesabBackupExport {
  format: 'hesab-backup';
  schemaVersion: number;
  createdAt: string;
  checksum: string;
  payloadJson: string;
}

interface HesabBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  workspaceMeta: WorkspaceMetaRecord[];
  journals: JournalEntry[];
  invoices: InvoiceItem[];
  checks: CheckScheduleItem[];
  inventoryBatches: FifoBatch[];
  assets: FixedAsset[];
  notifications: NotificationItem[];
  auditEvents: AuditLogEntry[];
  outbox: HesabOutboxRecord[];
  syncTombstones?: SyncTombstoneRecord[];
}

async function sha256Hex(value: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('رمزنگاری SHA-256 در این مرورگر در دسترس نیست؛ از مرورگر امن HTTPS استفاده کنید.');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function isRecordArray(value: unknown): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.every((item) => item !== null && typeof item === 'object' && !Array.isArray(item));
}

function validateBackupPayload(value: unknown): asserts value is HesabBackupPayload {
  if (!value || typeof value !== 'object') throw new Error('ساختار فایل پشتیبان معتبر نیست.');
  const payload = value as Record<string, unknown>;
  if (payload.schemaVersion !== 1 && payload.schemaVersion !== 2) throw new Error('نسخه ساختار فایل پشتیبان با این نسخه Hesab سازگار نیست.');
  const required = ['workspaceMeta', 'journals', 'invoices', 'checks', 'inventoryBatches', 'assets', 'notifications', 'auditEvents', 'outbox'];
  if (payload.schemaVersion === 2) required.push('syncTombstones');
  for (const key of required) {
    if (!isRecordArray(payload[key])) throw new Error(`بخش ${key} در فایل پشتیبان معتبر نیست.`);
  }
  const hasUniqueIds = (items: Record<string, unknown>[], key: string) =>
    items.every((item) => typeof item[key] === 'string') &&
    new Set(items.map((item) => item[key])).size === items.length;
  for (const key of ['journals', 'invoices', 'checks', 'inventoryBatches', 'assets', 'notifications', 'auditEvents']) {
    if (!hasUniqueIds(payload[key] as Record<string, unknown>[], 'id')) {
      throw new Error(`شناسه‌های بخش ${key} تکراری یا نامعتبر هستند.`);
    }
  }
  if (!hasUniqueIds(payload.workspaceMeta as Record<string, unknown>[], 'key')) {
    throw new Error('کلیدهای metadata در فایل پشتیبان تکراری یا نامعتبر هستند.');
  }
  if (!hasUniqueIds(payload.outbox as Record<string, unknown>[], 'operationId')) {
    throw new Error('شناسه عملیات‌های Outbox در فایل پشتیبان تکراری یا نامعتبر است.');
  }
  if (payload.syncTombstones && !hasUniqueIds(payload.syncTombstones as Record<string, unknown>[], 'id')) {
    throw new Error('شناسه‌های Tombstone در فایل پشتیبان تکراری یا نامعتبر هستند.');
  }
  const meta = payload.workspaceMeta as WorkspaceMetaRecord[];
  if (!meta.some((item) => item.key === META_INITIALIZED && item.value === true)) {
    throw new Error('فایل پشتیبان نشانگر راه‌اندازی معتبر فضای کاری را ندارد.');
  }
  const settings = meta.find((item) => item.key === META_SETTINGS)?.value as FiscalSettings | undefined;
  if (!settings || typeof settings.fiscalYear !== 'string' || !Number.isFinite(settings.vatRate)) {
    throw new Error('تنظیمات مالی داخل فایل پشتیبان معتبر نیست.');
  }
  for (const journal of payload.journals as unknown as JournalEntry[]) {
    assertBalancedJournal(journal);
    if (journal.status !== 'posted' && journal.status !== 'draft') {
      throw new Error('وضعیت یکی از اسناد حسابداری در فایل پشتیبان معتبر نیست.');
    }
  }
  for (const invoice of payload.invoices as unknown as InvoiceItem[]) {
    if (!Number.isFinite(invoice.amount) || invoice.amount <= 0 || !invoice.id || !invoice.docNumber) {
      throw new Error('اطلاعات یکی از فاکتورها در فایل پشتیبان معتبر نیست.');
    }
  }
  for (const batch of payload.inventoryBatches as unknown as FifoBatch[]) {
    if (!Number.isFinite(batch.qtyRemaining) || batch.qtyRemaining < 0 ||
        !Number.isFinite(batch.unitCost) || batch.unitCost < 0 || !batch.sku) {
      throw new Error('اطلاعات یکی از لایه‌های انبار در فایل پشتیبان معتبر نیست.');
    }
  }
}

export async function createHesabBackup(
  reason: HesabBackupRecord['reason'] = 'manual',
): Promise<HesabBackupExport> {
  const db = await openHesabDatabase();
  const payload = await db.transaction(
    'r',
    [db.workspaceMeta, db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets, db.notifications, db.auditEvents, db.outbox, db.syncTombstones],
    async (): Promise<HesabBackupPayload> => {
      const [
        workspaceMeta, journals, invoices, checks, inventoryBatches,
        assets, notifications, auditEvents, outbox,
      ] = await Promise.all([
        db.workspaceMeta.toArray(),
        db.journals.toArray(),
        db.invoices.toArray(),
        db.checks.toArray(),
        db.inventoryBatches.toArray(),
        db.assets.toArray(),
        db.notifications.toArray(),
        db.auditEvents.toArray(),
        db.outbox.toArray(),
      ]);
      return {
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        workspaceMeta,
        journals,
        invoices,
        checks,
        inventoryBatches,
        assets,
        notifications,
        auditEvents,
        outbox,
        syncTombstones: await db.syncTombstones.toArray(),
      };
    },
  );
  const payloadJson = JSON.stringify(payload);
  const checksum = await sha256Hex(payloadJson);
  const createdAt = new Date().toISOString();
  const id = `backup-${createdAt.replace(/[:.]/g, '-')}-${newOperationId()}`;
  await db.backups.put({
    id,
    createdAt,
    reason,
    schemaVersion: 2,
    checksum,
    payloadJson,
  });
  return { format: 'hesab-backup', schemaVersion: 2, createdAt, checksum, payloadJson };
}

export async function restoreHesabBackup(
  backup: HesabBackupExport,
  actorRole: UserRoleId,
): Promise<HesabWorkspaceSnapshot> {
  assertRoleCapability(actorRole, 'canManageBackups');
  if (backup.format !== 'hesab-backup' || (backup.schemaVersion !== 1 && backup.schemaVersion !== 2)) {
    throw new Error('قالب یا نسخه فایل پشتیبان شناخته‌شده نیست.');
  }
  const actualChecksum = await sha256Hex(backup.payloadJson);
  if (actualChecksum !== backup.checksum) throw new Error('کنترل یکپارچگی فایل پشتیبان ناموفق بود؛ فایل تغییر کرده یا آسیب دیده است.');
  let payload: unknown;
  try {
    payload = JSON.parse(backup.payloadJson);
  } catch {
    throw new Error('محتوای JSON فایل پشتیبان قابل خواندن نیست.');
  }
  validateBackupPayload(payload);
  const db = await openHesabDatabase();

  // Keep a recoverable snapshot of the current workspace before replacing it.
  await createHesabBackup('pre_restore');
  const operationId = newOperationId();
  await db.transaction(
    'rw',
    [db.workspaceMeta, db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets, db.notifications, db.auditEvents, db.outbox, db.syncTombstones],
    async () => {
      await Promise.all([
        db.workspaceMeta.clear(),
        db.journals.clear(),
        db.invoices.clear(),
        db.checks.clear(),
        db.inventoryBatches.clear(),
        db.assets.clear(),
        db.notifications.clear(),
        db.auditEvents.clear(),
        db.outbox.clear(),
        db.syncTombstones.clear(),
      ]);
      await Promise.all([
        db.workspaceMeta.bulkPut(payload.workspaceMeta),
        db.journals.bulkPut(payload.journals),
        db.invoices.bulkPut(payload.invoices),
        db.checks.bulkPut(payload.checks),
        db.inventoryBatches.bulkPut(payload.inventoryBatches),
        db.assets.bulkPut(payload.assets),
        db.notifications.bulkPut(payload.notifications),
        db.auditEvents.bulkPut(payload.auditEvents),
        db.outbox.bulkPut(payload.outbox),
        db.syncTombstones.bulkPut(payload.syncTombstones ?? []),
      ]);
      await persistAuditAndOutbox(
        db, operationId, 'settings', 'workspace.restore', 'update',
        { checksum: backup.checksum, createdAt: backup.createdAt },
        'بازیابی فضای کاری از فایل پشتیبان', 'fiscal', actorRole,
      );
    },
  );
  return initializeHesabWorkspace();
}
