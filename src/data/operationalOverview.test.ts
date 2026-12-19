import test from 'node:test';
import assert from 'node:assert/strict';
import { computeOperationalOverview } from './operationalOverview';
import type { InventoryItem } from '../types';
import type { PurchaseOrderRecord } from './purchaseOrders';

const inventory = [
  { id: 'I1', sku: 'A', name: 'Raw A', category: 'raw', warehouse: 'Main', qtyOnHand: 5, unit: 'kg', reorderPoint: 8, fifoUnitCost: 10, totalValue: 50, lastBatchDate: '', lotNumber: '', cartonCount: 0 },
  { id: 'I2', sku: 'B', name: 'Raw B', category: 'raw', warehouse: 'Main', qtyOnHand: 20, unit: 'kg', reorderPoint: 8, fifoUnitCost: 10, totalValue: 200, lastBatchDate: '', lotNumber: '', cartonCount: 0 },
] as InventoryItem[];

const orders: PurchaseOrderRecord[] = [
  { id: 'P1', orderNumber: 'PO-1', supplierName: 'Supplier', createdAt: '2026-01-01', status: 'دریافت ناقص', notes: '', estimatedTotal: 1000, lines: [{ inventoryItemId: 'I1', sku: 'A', productName: 'Raw A', warehouse: 'Main', unit: 'kg', quantity: 10, receivedQuantity: 4, estimatedUnitCost: 100, receivedValue: 400 }] },
  { id: 'P2', orderNumber: 'PO-2', supplierName: 'Supplier', createdAt: '2026-01-02', status: 'دریافت کامل', notes: '', estimatedTotal: 500, lines: [{ inventoryItemId: 'I2', sku: 'B', productName: 'Raw B', warehouse: 'Main', unit: 'kg', quantity: 5, receivedQuantity: 5, estimatedUnitCost: 100, receivedValue: 500 }] },
  { id: 'P3', orderNumber: 'PO-3', supplierName: 'Supplier', createdAt: '2026-01-03', status: 'لغوشده', notes: '', estimatedTotal: 900, lines: [{ inventoryItemId: 'I2', sku: 'B', productName: 'Raw B', warehouse: 'Main', unit: 'kg', quantity: 9, receivedQuantity: 0, estimatedUnitCost: 100, receivedValue: 0 }] },
];

test('computes open procurement exposure and reorder SKUs from live records', () => {
  assert.deepEqual(computeOperationalOverview(orders, inventory), {
    openOrderCount: 1,
    unreceivedQuantity: 6,
    unreceivedEstimatedValue: 600,
    reorderSkuCount: 1,
  });
});
