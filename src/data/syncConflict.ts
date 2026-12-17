import type { JournalEntry } from '../types';
import type { SyncTombstoneRecord } from './db';

export type SyncConflictEntityType = SyncTombstoneRecord['entityType'] | 'supplier_payment' | 'supplier_invoice' | 'purchase_order';
export type SyncConflictKind = 'identical' | 'local_only' | 'remote_only' | 'modified' | 'deleted' | 'deleted_vs_modified';
export type SyncConflictChoice = 'keep_local' | 'accept_remote';

export interface SyncConflictInput {
  entityType: SyncConflictEntityType;
  entityId: string;
  localRecord: unknown | null;
  remoteRecord: unknown | null;
  localTombstone?: SyncTombstoneRecord | null;
  remoteTombstone?: SyncTombstoneRecord | null;
}

export interface SyncConflictAnalysis {
  kind: SyncConflictKind;
  requiresUserChoice: boolean;
  localDeleted: boolean;
  remoteDeleted: boolean;
  financialConflict: boolean;
}

export interface SyncConflictResolution {
  ok: boolean;
  reason?: string;
  record: unknown | null;
  tombstone: SyncTombstoneRecord | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (!isRecord(value)) return JSON.stringify(value) ?? String(value);
  const ignored = new Set(['updatedAt', 'deviceId', 'syncRevision', 'lastSyncedAt']);
  return `{${Object.keys(value).filter((key) => !ignored.has(key)).sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
}

function hasPostedJournal(value: unknown): boolean {
  return isRecord(value) && value.status === 'posted';
}

function hasSettledInvoice(value: unknown): boolean {
  return isRecord(value) && value.status === 'settled';
}

function hasSettledCheck(value: unknown): boolean {
  return isRecord(value) && value.settled === true;
}

function hasRemainingInventory(value: unknown): boolean {
  return isRecord(value) && typeof value.qtyRemaining === 'number' && value.qtyRemaining > 0;
}

export function validateInboundInvoiceRecord(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && value.id.trim().length > 0 &&
    typeof value.counterparty === 'string' && value.counterparty.trim().length > 0 &&
    typeof value.docNumber === 'string' && value.docNumber.trim().length > 0 &&
    typeof value.dueDate === 'string' && value.dueDate.trim().length > 0 &&
    Number.isFinite(value.amount) && Number(value.amount) >= 0 &&
    (value.type === 'ar' || value.type === 'ap') &&
    ['current', 'due_soon', 'pending', 'settled'].includes(String(value.status)) &&
    typeof value.statusLabel === 'string' && value.statusLabel.trim().length > 0;
}

export function validateInboundPurchaseOrderRecord(value: unknown): boolean {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim() ||
      typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
      !['draft', 'approved', 'ordered', 'partially_received', 'received', 'cancelled'].includes(String(value.status)) ||
      !['1.5x', '2x', '3x'].includes(String(value.coverage)) ||
      !Number.isSafeInteger(value.reorderPoint) || Number(value.reorderPoint) <= 0 ||
      !Number.isFinite(value.estimatedTotal) || Number(value.estimatedTotal) < 0 ||
      !Array.isArray(value.lines) || value.lines.length === 0) return false;
  const validDate = (date: unknown) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date + 'T00:00:00Z')) && new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date;
  if (value.approvedAt !== undefined && (typeof value.approvedAt !== 'string' || !Number.isFinite(Date.parse(value.approvedAt)))) return false;
  if (value.orderedAt !== undefined && (typeof value.orderedAt !== 'string' || !Number.isFinite(Date.parse(value.orderedAt)))) return false;
  if (value.expectedDeliveryDate !== undefined && !validDate(value.expectedDeliveryDate)) return false;
  if (['approved', 'ordered', 'partially_received', 'received'].includes(String(value.status)) &&
      (value.approvedBy !== 'manager' || typeof value.approvedAt !== 'string')) return false;
  if (['ordered', 'partially_received', 'received'].includes(String(value.status)) &&
      (typeof value.supplierName !== 'string' || !value.supplierName.trim() ||
       typeof value.supplierOrderReference !== 'string' || !value.supplierOrderReference.trim() ||
       typeof value.orderedAt !== 'string')) return false;
  const skus = new Set<string>();
  let estimatedTotal = 0;
  let hasReceived = false;
  let hasRemaining = false;
  for (const rawLine of value.lines) {
    if (!isRecord(rawLine) || typeof rawLine.sku !== 'string' || !rawLine.sku.trim() ||
        skus.has(rawLine.sku) || typeof rawLine.name !== 'string' || !rawLine.name.trim() ||
        !['raw', 'finished'].includes(String(rawLine.category)) ||
        typeof rawLine.zone !== 'string' || !rawLine.zone.trim() ||
        !Number.isSafeInteger(rawLine.quantity) || Number(rawLine.quantity) <= 0 ||
        !Number.isFinite(rawLine.estimatedUnitCost) || Number(rawLine.estimatedUnitCost) < 0 ||
        !Number.isSafeInteger(rawLine.estimatedLineTotal) || Number(rawLine.estimatedLineTotal) < 0 ||
        rawLine.estimatedLineTotal !== Math.round(Number(rawLine.quantity) * Number(rawLine.estimatedUnitCost))) return false;
    const received = rawLine.receivedQuantity === undefined ? 0 : rawLine.receivedQuantity;
    if (!Number.isSafeInteger(received) || Number(received) < 0 || Number(received) > Number(rawLine.quantity)) return false;
    if (rawLine.receivedValue !== undefined && (!Number.isSafeInteger(rawLine.receivedValue) || Number(rawLine.receivedValue) < 0)) return false;
    const batchIds = rawLine.receiptBatchIds === undefined ? [] : rawLine.receiptBatchIds;
    if (!Array.isArray(batchIds) || batchIds.some((id) => typeof id !== 'string' || !id.trim()) ||
        new Set(batchIds).size !== batchIds.length || (Number(received) > 0 && (batchIds.length === 0 || !Number.isSafeInteger(rawLine.receivedValue)))) return false;
    hasReceived ||= Number(received) > 0;
    hasRemaining ||= Number(received) < Number(rawLine.quantity);
    estimatedTotal += Number(rawLine.estimatedLineTotal);
    skus.add(rawLine.sku);
  }
  if (!Number.isSafeInteger(estimatedTotal)) return false;
  if (estimatedTotal !== value.estimatedTotal) return false;
  if (value.status === 'ordered' && hasReceived) return false;
  if (value.status === 'partially_received' && (!hasReceived || !hasRemaining)) return false;
  if (value.status === 'received' && hasRemaining) return false;
  return true;
}

export function validateInboundSupplierInvoiceRecord(value: unknown): boolean {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim() ||
      typeof value.supplierInvoiceReference !== 'string' || !value.supplierInvoiceReference.trim() ||
      typeof value.supplierName !== 'string' || !value.supplierName.trim() ||
      typeof value.purchaseOrderId !== 'string' || !value.purchaseOrderId.trim() ||
      !['matched', 'price_variance'].includes(String(value.status)) ||
      !Number.isSafeInteger(value.totalAmount) || Number(value.totalAmount) < 0 ||
      !Number.isSafeInteger(value.totalReceivedCostBasis) || Number(value.totalReceivedCostBasis) < 0 ||
      !Number.isSafeInteger(value.totalPriceVariance) ||
      value.totalPriceVariance !== Number(value.totalAmount) - Number(value.totalReceivedCostBasis) ||
      typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
      !Array.isArray(value.lines) || value.lines.length === 0) return false;
  const validDate = (date: unknown) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date + 'T00:00:00Z')) && new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date;
  if (!validDate(value.invoiceDate) || !validDate(value.dueDate)) return false;
  const skus = new Set<string>();
  let billedTotal = 0;
  let receivedTotal = 0;
  let varianceTotal = 0;
  for (const rawLine of value.lines) {
    if (!isRecord(rawLine) || typeof rawLine.sku !== 'string' || !rawLine.sku.trim() ||
        skus.has(rawLine.sku) || !Number.isSafeInteger(rawLine.quantity) || Number(rawLine.quantity) <= 0 ||
        !Number.isSafeInteger(rawLine.unitPrice) || Number(rawLine.unitPrice) < 0 ||
        !Number.isSafeInteger(rawLine.billedAmount) || Number(rawLine.billedAmount) < 0 ||
        rawLine.billedAmount !== Number(rawLine.quantity) * Number(rawLine.unitPrice) ||
        !Number.isFinite(rawLine.receivedAverageUnitCost) || Number(rawLine.receivedAverageUnitCost) < 0 ||
        !Number.isSafeInteger(rawLine.receivedCostBasis) || Number(rawLine.receivedCostBasis) < 0 ||
        rawLine.receivedCostBasis !== Math.round(Number(rawLine.quantity) * Number(rawLine.receivedAverageUnitCost)) ||
        !Number.isSafeInteger(rawLine.priceVariance) ||
        rawLine.priceVariance !== Number(rawLine.billedAmount) - Number(rawLine.receivedCostBasis)) return false;
    skus.add(rawLine.sku);
    billedTotal += Number(rawLine.billedAmount);
    receivedTotal += Number(rawLine.receivedCostBasis);
    varianceTotal += Number(rawLine.priceVariance);
  }
  return Number.isSafeInteger(billedTotal) && Number.isSafeInteger(receivedTotal) &&
    Number.isSafeInteger(varianceTotal) && billedTotal === value.totalAmount &&
    receivedTotal === value.totalReceivedCostBasis && varianceTotal === value.totalPriceVariance &&
    value.status === (varianceTotal === 0 ? 'matched' : 'price_variance');
}

export function validateInboundSupplierPaymentRecord(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.payment) || !isRecord(value.supplierInvoice)) return false;
  const payment = value.payment;
  const invoice = value.supplierInvoice;
  const validDate = (date: unknown) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date + 'T00:00:00Z')) && new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date;
  return typeof payment.id === 'string' && payment.id.trim().length > 0 &&
    typeof payment.supplierInvoiceId === 'string' && payment.supplierInvoiceId === invoice.id &&
    Number.isSafeInteger(payment.amount) && Number(payment.amount) > 0 &&
    validDate(payment.paymentDate) &&
    typeof payment.bankReference === 'string' && payment.bankReference.trim().length > 0 &&
    typeof payment.createdAt === 'string' && Number.isFinite(Date.parse(payment.createdAt)) &&
    typeof invoice.id === 'string' && invoice.id.trim().length > 0 &&
    typeof invoice.supplierName === 'string' && invoice.supplierName.trim().length > 0 &&
    typeof invoice.supplierInvoiceReference === 'string' && invoice.supplierInvoiceReference.trim().length > 0 &&
    Number.isSafeInteger(invoice.totalAmount) && Number(invoice.totalAmount) > 0 &&
    (payment.reversalJournalId === undefined || payment.reversalJournalId === 'AP-PAY-REV-' + payment.id) &&
    (payment.reversedAt === undefined || (typeof payment.reversedAt === 'string' && Number.isFinite(Date.parse(payment.reversedAt)) && typeof payment.reversalJournalId === 'string'));
}

export function validateInboundCheckRecord(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && value.id.trim().length > 0 &&
    typeof value.title === 'string' && value.title.trim().length > 0 &&
    typeof value.ref === 'string' && value.ref.trim().length > 0 &&
    typeof value.amountLabel === 'string' && value.amountLabel.trim().length > 0 &&
    ['primary', 'success', 'neutral'].includes(String(value.tone)) &&
    (value.settled === undefined || typeof value.settled === 'boolean') &&
    (value.sayadStatus === undefined || ['registered', 'pending_confirm'].includes(String(value.sayadStatus))) &&
    (value.dueDateJalali === undefined || typeof value.dueDateJalali === 'string');
}

export function analyzeSyncConflict(input: SyncConflictInput): SyncConflictAnalysis {
  const localDeleted = Boolean(input.localTombstone);
  const remoteDeleted = Boolean(input.remoteTombstone);
  const hasLocal = input.localRecord !== null && input.localRecord !== undefined;
  const hasRemote = input.remoteRecord !== null && input.remoteRecord !== undefined;

  let kind: SyncConflictKind;
  if (localDeleted && remoteDeleted) {
    kind = 'deleted';
  } else if ((localDeleted && hasRemote) || (remoteDeleted && hasLocal)) {
    kind = 'deleted_vs_modified';
  } else if (hasLocal && hasRemote) {
    kind = canonicalize(input.localRecord) === canonicalize(input.remoteRecord) ? 'identical' : 'modified';
  } else if (hasLocal) {
    kind = 'local_only';
  } else if (hasRemote) {
    kind = 'remote_only';
  } else {
    kind = 'identical';
  }

  const requiresUserChoice = kind === 'modified' || kind === 'deleted_vs_modified';
  return {
    kind,
    requiresUserChoice,
    localDeleted,
    remoteDeleted,
    financialConflict: requiresUserChoice && (
      input.entityType === 'journal' || input.entityType === 'invoice' ||
      input.entityType === 'check' || input.entityType === 'inventory' || input.entityType === 'supplier_payment' || input.entityType === 'supplier_invoice' || input.entityType === 'purchase_order'
    ),
  };
}

/**
 * Resolves one record explicitly. No timestamp-based last-write-wins is used.
 * A posted journal conflict is blocked because replacing it would rewrite accounting history.
 */
export function resolveSyncConflict(
  input: SyncConflictInput,
  choice: SyncConflictChoice,
): SyncConflictResolution {
  const analysis = analyzeSyncConflict(input);
  if (input.entityType === 'invoice' && analysis.requiresUserChoice &&
      (hasSettledInvoice(input.localRecord) || hasSettledInvoice(input.remoteRecord))) {
    return { ok: false, reason: 'فاکتور تسویه‌شده در همگام‌سازی قابل جایگزینی نیست؛ ابتدا عملیات اصلاحی مستقل ثبت شود.', record: null, tombstone: null };
  }
  if (input.entityType === 'check' && analysis.requiresUserChoice &&
      (hasSettledCheck(input.localRecord) || hasSettledCheck(input.remoteRecord))) {
    return { ok: false, reason: 'چک تعیین‌تکلیف‌شده در همگام‌سازی قابل جایگزینی نیست.', record: null, tombstone: null };
  }
  if (input.entityType === 'asset' && analysis.requiresUserChoice &&
      (input.localRecord !== null && input.localRecord !== undefined || input.remoteTombstone)) {
    return { ok: false, reason: 'دارایی ثابت از مسیر همگام‌سازی حذف نمی‌شود؛ واگذاری و سند خروج باید ثبت شود.', record: null, tombstone: null };
  }
  if (input.entityType === 'inventory' && analysis.requiresUserChoice && input.remoteTombstone &&
      hasRemainingInventory(input.localRecord)) {
    return { ok: false, reason: 'لایه انبار دارای موجودی باقی‌مانده قابل حذف از مسیر همگام‌سازی نیست.', record: null, tombstone: null };
  }
  if (input.entityType === 'inventory' && choice === 'accept_remote' &&
      analysis.requiresUserChoice && isRecord(input.localRecord) && isRecord(input.remoteRecord)) {
    return {
      ok: false,
      reason: 'تغییر لایه FIFO موجود از مسیر همگام‌سازی عمومی مجاز نیست؛ مقدار باقیمانده، بهای واحد و گردش‌های مصرف باید از طریق رویدادهای تخصصی انبار همگام شوند.',
      record: null,
      tombstone: null,
    };
  }

  if (input.entityType === 'journal' && analysis.requiresUserChoice &&
      (hasPostedJournal(input.localRecord) || hasPostedJournal(input.remoteRecord))) {
    return {
      ok: false,
      reason: 'تعارض سند قطعی با انتخاب نسخه جایگزین حل نمی‌شود؛ باید سند اصلاحی یا برگشت ثبت شود.',
      record: null,
      tombstone: null,
    };
  }

  if (choice === 'keep_local') {
    if (input.localTombstone) {
      return { ok: true, record: null, tombstone: input.localTombstone };
    }
    if (input.localRecord === null || input.localRecord === undefined) {
      return { ok: false, reason: 'نسخه محلی برای حفظ وجود ندارد.', record: null, tombstone: null };
    }
    return { ok: true, record: input.localRecord, tombstone: null };
  }

  if (input.remoteTombstone) {
    return { ok: true, record: null, tombstone: input.remoteTombstone };
  }
  if (input.remoteRecord === null || input.remoteRecord === undefined) {
    return { ok: false, reason: 'نسخه همتا برای بازیابی وجود ندارد.', record: null, tombstone: null };
  }
  if (input.entityType === 'inventory') {
    const remote = input.remoteRecord as Record<string, unknown>;
    const validBatch = typeof remote.id === 'string' && remote.id.trim().length > 0 &&
      typeof remote.sku === 'string' && remote.sku.trim().length > 0 &&
      typeof remote.name === 'string' && remote.name.trim().length > 0 &&
      ['raw', 'finished', 'customs'].includes(String(remote.category)) &&
      typeof remote.receivedDate === 'string' && remote.receivedDate.trim().length > 0 &&
      Number.isFinite(remote.qtyRemaining) && Number(remote.qtyRemaining) >= 0 &&
      Number.isFinite(remote.unitCost) && Number(remote.unitCost) >= 0 &&
      typeof remote.zone === 'string' && remote.zone.trim().length > 0 &&
      ['available', 'reorder', 'in_customs'].includes(String(remote.status));
    if (!validBatch) {
      return { ok: false, reason: 'رسید انبار دریافتی ساختار معتبر ندارد؛ هیچ تغییری اعمال نشد.', record: null, tombstone: null };
    }
  }
  if (input.entityType === 'journal') {
    const remote = input.remoteRecord as JournalEntry;
    if (remote.status !== 'draft' && remote.status !== 'posted') {
      return { ok: false, reason: 'وضعیت سند همتا معتبر نیست.', record: null, tombstone: null };
    }
  }
  return { ok: true, record: input.remoteRecord, tombstone: null };
}
