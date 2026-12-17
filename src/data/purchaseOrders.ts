import type { InventoryReorderSuggestion } from './inventoryReorder';

export type PurchaseOrderStatus = 'draft' | 'approved' | 'ordered' | 'partially_received' | 'received' | 'cancelled';

export interface PurchaseOrderLine {
  sku: string;
  name: string;
  quantity: number;
  estimatedUnitCost: number;
  estimatedLineTotal: number;
}

export interface PurchaseOrderDraft {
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
        quantity: row.recommendedQty,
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
