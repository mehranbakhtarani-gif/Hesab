import test from 'node:test';
import assert from 'node:assert/strict';
import { computeOperationalOverview } from './operationalOverview';
import type { FifoBatch } from '../types';
import type { PurchaseOrderDraft } from './purchaseOrders';
import type { SupplierInvoicePayment, SupplierInvoiceRecord } from './supplierInvoices';

const batches: FifoBatch[] = [
  { id: 'B1', sku: 'A', name: 'Raw', category: 'raw', receivedDate: '1405/01/01', qtyRemaining: 8, unitCost: 10, zone: 'A', status: 'available' },
  { id: 'B2', sku: 'B', name: 'Customs', category: 'customs', receivedDate: '1405/01/01', qtyRemaining: 20, unitCost: 20, zone: 'C', status: 'in_customs' },
  { id: 'B3', sku: 'C', name: 'Low', category: 'finished', receivedDate: '1405/01/01', qtyRemaining: 0, unitCost: 30, zone: 'B', status: 'reorder' },
  { id: 'B4', sku: 'C', name: 'Low layer', category: 'finished', receivedDate: '1405/01/02', qtyRemaining: 0, unitCost: 30, zone: 'B', status: 'reorder' },
];
const orders: PurchaseOrderDraft[] = [
  { id: 'PO1', createdAt: '2026-01-01', status: 'partially_received', coverage: '2x', reorderPoint: 10, estimatedTotal: 500, lines: [
    { sku: 'A', name: 'Raw', category: 'raw', zone: 'A', quantity: 10, receivedQuantity: 4, estimatedUnitCost: 50, estimatedLineTotal: 500 },
  ] },
  { id: 'PO2', createdAt: '2026-01-01', status: 'received', coverage: '2x', reorderPoint: 10, estimatedTotal: 100, lines: [
    { sku: 'B', name: 'Finished', category: 'finished', zone: 'B', quantity: 2, receivedQuantity: 2, estimatedUnitCost: 50, estimatedLineTotal: 100 },
  ] },
];
const invoices: SupplierInvoiceRecord[] = [
  { id: 'SI1', supplierInvoiceReference: 'INV-1', invoiceDate: '2026-01-01', dueDate: '2026-02-01', supplierName: 'Supplier', purchaseOrderId: 'PO1', lines: [], status: 'price_variance', totalAmount: 1000, totalReceivedCostBasis: 900, totalPriceVariance: 100, createdAt: '2026-01-02' },
  { id: 'SI2', supplierInvoiceReference: 'INV-2', invoiceDate: '2026-01-01', dueDate: '2026-02-01', supplierName: 'Supplier', purchaseOrderId: 'PO1', lines: [], status: 'matched', totalAmount: 500, totalReceivedCostBasis: 500, totalPriceVariance: 0, createdAt: '2026-01-02' },
];
const payments: SupplierInvoicePayment[] = [
  { id: 'P1', supplierInvoiceId: 'SI1', amount: 300, paymentDate: '2026-01-05', bankReference: 'REF1', createdAt: '2026-01-05' },
  { id: 'P2', supplierInvoiceId: 'SI2', amount: 500, paymentDate: '2026-01-05', bankReference: 'REF2', createdAt: '2026-01-05' },
  { id: 'P3', supplierInvoiceId: 'SI1', amount: 100, paymentDate: '2026-01-06', bankReference: 'REF3', createdAt: '2026-01-06', reversedAt: '2026-01-07' },
];

test('operational overview reconciles open PO quantities, inventory, customs and supplier AP', () => {
  assert.deepEqual(computeOperationalOverview(batches, orders, invoices, payments), {
    openPurchaseOrders: 1,
    unreceivedPurchaseQuantity: 6,
    unreceivedPurchaseValue: 300,
    reorderSkuCount: 1,
    availableInventoryUnits: 8,
    customsBatchCount: 1,
    supplierInvoiceCount: 2,
    supplierPayableOutstanding: 1200,
    priceVarianceInvoiceCount: 1,
  });
});

test('operational overview returns zero metrics for an empty workspace', () => {
  assert.deepEqual(computeOperationalOverview([], [], [], []), {
    openPurchaseOrders: 0,
    unreceivedPurchaseQuantity: 0,
    unreceivedPurchaseValue: 0,
    reorderSkuCount: 0,
    availableInventoryUnits: 0,
    customsBatchCount: 0,
    supplierInvoiceCount: 0,
    supplierPayableOutstanding: 0,
    priceVarianceInvoiceCount: 0,
  });
});
