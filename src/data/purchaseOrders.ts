import type { InventoryReorderSuggestion } from './inventoryReorder';

export type PurchaseOrderStatus = 'draft' | 'approved' | 'ordered' | 'partially_received' | 'received' | 'cancelled';

export interface PurchaseOrderLine {
  sku: string;
  name: string;
  category: 'raw' | 'finished';
  zone: string;
  quantity: number;
  receivedQuantity?: number;
  receivedValue?: number;
  receiptBatchIds?: string[];
  estimatedUnitCost: number;
  estimatedLineTotal: number;
}

export interface PurchaseOrderDraft {
  approvedAt?: string;
  approvedBy?: 'manager';
  supplierName?: string;
  supplierOrderReference?: string;
  orderedAt?: string;
  expectedDeliveryDate?: string;
  id: string;
  createdAt: string;
  status: PurchaseOrderStatus;
  coverage: '1.5x' | '2x' | '3x';
  reorderPoint: number;
  lines: PurchaseOrderLine[];
  estimatedTotal: number;
}

export function buildPurchaseOrderDraft(
  suggestions: InventoryReorderSuggestion[],
  coverage: PurchaseOrderDraft['coverage'],
  reorderPoint: number,
  id: string,
  createdAt = new Date().toISOString(),
): PurchaseOrderDraft {
  if (!id.trim()) throw new Error('شناسه سفارش الزامی است.');
  if (!Number.isSafeInteger(reorderPoint) || reorderPoint <= 0) throw new Error('نقطه سفارش باید عدد صحیح مثبت باشد.');
  const lines = suggestions
    .filter((row) => row.recommendedQty > 0)
    .map((row) => {
      if (!row.sku.trim() || !Number.isSafeInteger(row.recommendedQty) ||
          row.recommendedQty <= 0 || !Number.isFinite(row.weightedUnitCost) ||
          row.weightedUnitCost < 0) {
        throw new Error('یکی از ردیف‌های پیشنهادی سفارش معتبر نیست.');
      }
      return {
        sku: row.sku,
        name: row.name,
        category: row.category,
        zone: row.zone,
        quantity: row.recommendedQty,
        receivedQuantity: 0,
        estimatedUnitCost: row.weightedUnitCost,
        estimatedLineTotal: Math.round(row.recommendedQty * row.weightedUnitCost),
      };
    });
  if (!lines.length) throw new Error('برای ایجاد سفارش، قلم نیازمند تأمین وجود ندارد.');
  return {
    id,
    createdAt,
    status: 'draft',
    coverage,
    reorderPoint,
    lines,
    estimatedTotal: lines.reduce((sum, line) => sum + line.estimatedLineTotal, 0),
  };
}


/** Manager-only state transition. Approval is internal and does not transmit the order. */
export function approvePurchaseOrder(
  order: PurchaseOrderDraft,
  actorRole: 'accountant' | 'manager' | 'warehouse',
  approvedAt = new Date().toISOString(),
): PurchaseOrderDraft {
  if (actorRole !== 'manager') throw new Error('تأیید سفارش خرید فقط با مجوز مدیر مالی امکان‌پذیر است.');
  if (order.status !== 'draft') throw new Error('فقط پیش‌نویس سفارش قابل تأیید است.');
  if (!Number.isFinite(Date.parse(approvedAt))) throw new Error('زمان تأیید سفارش معتبر نیست.');
  return { ...order, status: 'approved', approvedAt, approvedBy: 'manager' };
}


/** Records a user-confirmed supplier order; it does not call or message the supplier. */
export function markPurchaseOrderOrdered(
  order: PurchaseOrderDraft,
  actorRole: 'accountant' | 'manager' | 'warehouse',
  supplierName: string,
  supplierOrderReference: string,
  orderedAt = new Date().toISOString(),
  expectedDeliveryDate?: string,
): PurchaseOrderDraft {
  if (actorRole !== 'manager') throw new Error('ثبت سفارش نزد تأمین‌کننده فقط با مجوز مدیر مالی امکان‌پذیر است.');
  if (order.status !== 'approved') throw new Error('فقط سفارش تأییدشده قابل ثبت به‌عنوان سفارش‌گذاری‌شده است.');
  if (!supplierName.trim() || !supplierOrderReference.trim()) throw new Error('نام تأمین‌کننده و شماره سفارش الزامی است.');
  if (!Number.isFinite(Date.parse(orderedAt))) throw new Error('تاریخ سفارش‌گذاری معتبر نیست.');
  if (expectedDeliveryDate && !/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.test(expectedDeliveryDate)) {
    throw new Error('تاریخ مورد انتظار تحویل باید به‌صورت YYYY-MM-DD باشد.');
  }
  return {
    ...order,
    status: 'ordered',
    supplierName: supplierName.trim(),
    supplierOrderReference: supplierOrderReference.trim(),
    orderedAt,
    ...(expectedDeliveryDate ? { expectedDeliveryDate } : {}),
  };
}


/** Pure order-balance transition used by atomic FIFO receipt persistence. */
export function applyPurchaseOrderReceipt(
  order: PurchaseOrderDraft,
  sku: string,
  quantity: number,
  actualUnitCost = 0,
  receiptBatchId?: string,
): PurchaseOrderDraft {
  if (order.status !== 'ordered' && order.status !== 'partially_received') {
    throw new Error('دریافت کالا فقط برای سفارش‌گذاری‌شده امکان‌پذیر است.');
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('مقدار دریافتی باید عدد صحیح مثبت باشد.');
  if (!Number.isSafeInteger(actualUnitCost) || actualUnitCost < 0) throw new Error('بهای واقعی واحد باید عدد صحیح نامنفی باشد.');
  const index = order.lines.findIndex((line) => line.sku === sku);
  if (index < 0) throw new Error('قلم کالا در سفارش خرید پیدا نشد.');
  const line = order.lines[index];
  const received = line.receivedQuantity ?? 0;
  const remaining = line.quantity - received;
  if (quantity > remaining) throw new Error(`مقدار دریافتی از مانده سفارش بیشتر است. مانده: ${remaining}`);
  const lines = order.lines.map((item, lineIndex) => lineIndex === index
    ? { ...item, receivedQuantity: received + quantity, receivedValue: (item.receivedValue ?? 0) + quantity * actualUnitCost, receiptBatchIds: receiptBatchId ? [...(item.receiptBatchIds ?? []), receiptBatchId] : item.receiptBatchIds }
    : item);
  return {
    ...order,
    lines,
    status: lines.every((item) => (item.receivedQuantity ?? 0) >= item.quantity) ? 'received' : 'partially_received',
  };
}
