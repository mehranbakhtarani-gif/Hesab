import type { FifoBatch } from '../types';
import type { PurchaseOrderDraft } from './purchaseOrders';
import type { SupplierInvoicePayment, SupplierInvoiceRecord } from './supplierInvoices';

export interface OperationalOverview {
  openPurchaseOrders: number;
  unreceivedPurchaseQuantity: number;
  unreceivedPurchaseValue: number;
  reorderSkuCount: number;
  availableInventoryUnits: number;
  customsBatchCount: number;
  supplierInvoiceCount: number;
  supplierPayableOutstanding: number;
  priceVarianceInvoiceCount: number;
}

export function computeOperationalOverview(
  batches: FifoBatch[],
  purchaseOrders: PurchaseOrderDraft[],
  supplierInvoices: SupplierInvoiceRecord[],
  payments: SupplierInvoicePayment[],
): OperationalOverview {
  const openOrders = purchaseOrders.filter((order) =>
    order.status === 'draft' || order.status === 'approved' ||
    order.status === 'ordered' || order.status === 'partially_received'
  );
  const unreceivedLines = openOrders.flatMap((order) => order.lines.map((line) => ({
    quantity: Math.max(0, line.quantity - (line.receivedQuantity ?? 0)),
    unitCost: line.estimatedUnitCost,
  })));
  const activeLayers = batches.filter((batch) =>
    batch.status !== 'in_customs' && batch.category !== 'customs' && batch.qtyRemaining > 0
  );
  const reorderSkus = new Set(batches.filter((batch) =>
    batch.status === 'reorder' && batch.qtyRemaining >= 0
  ).map((batch) => batch.sku));
  const customsBatchCount = batches.filter((batch) =>
    batch.status === 'in_customs' || batch.category === 'customs'
  ).length;
  const invoicePaid = new Map<string, number>();
  for (const payment of payments) {
    if (payment.reversedAt) continue;
    invoicePaid.set(
      payment.supplierInvoiceId,
      (invoicePaid.get(payment.supplierInvoiceId) ?? 0) + payment.amount,
    );
  }
  const supplierPayableOutstanding = supplierInvoices.reduce((sum, invoice) =>
    sum + Math.max(0, invoice.totalAmount - (invoicePaid.get(invoice.id) ?? 0)), 0
  );
  return {
    openPurchaseOrders: openOrders.length,
    unreceivedPurchaseQuantity: unreceivedLines.reduce((sum, line) => sum + line.quantity, 0),
    unreceivedPurchaseValue: unreceivedLines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0),
    reorderSkuCount: reorderSkus.size,
    availableInventoryUnits: activeLayers.reduce((sum, batch) => sum + batch.qtyRemaining, 0),
    customsBatchCount,
    supplierInvoiceCount: supplierInvoices.length,
    supplierPayableOutstanding,
    priceVarianceInvoiceCount: supplierInvoices.filter((invoice) => invoice.status === 'price_variance').length,
  };
}
