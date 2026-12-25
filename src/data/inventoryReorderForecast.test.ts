import assert from 'node:assert/strict';
import test from 'node:test';
import { computeInventoryReorderForecast } from './inventoryReorderForecast';
import type { InventoryItem, InvoiceRecord } from '../types';

const item: InventoryItem = {
  id: 'item-1', sku: 'SKU-1', name: 'کالای آزمایشی', category: 'عمومی',
  warehouse: 'انبار مرکزی', unit: 'عدد', qtyOnHand: 100, reorderPoint: 50,
  fifoUnitCost: 10, totalValue: 1000, lastBatchDate: '1405/01/01',
  lotNumber: 'LOT-1', cartonCount: 0,
};

function invoice(overrides: Partial<InvoiceRecord>): InvoiceRecord {
  return {
    id: 'inv-1', invoiceNumber: '1', invoiceType: 'sale', partyName: 'مشتری',
    warehouse: 'انبار مرکزی', date: '1405/01/01', dueDate: '1405/02/01',
    subtotal: 100, discountAmount: 0, vatAmount: 0, amount: 100,
    paidAmount: 0, creditAmount: 100, currencyCode: 'IRR', exchangeRate: 1,
    daysOverdue: 0, status: 'تایید شده', paymentTerms: '', stockPosted: true,
    items: [{ id: 'line-1', sku: 'SKU-1', productName: 'کالا', quantity: 120,
      unit: 'عدد', unitPrice: 1, discountPct: 0, vatPct: 0, lineTotal: 120 }],
    ...overrides,
  };
}

test('Billion reorder forecast uses net posted sales, excluding drafts and cancelled invoices', () => {
  const result = computeInventoryReorderForecast([item], [
    invoice({}),
    invoice({ id: 'return-1', invoiceType: 'sale_return' }),
    invoice({ id: 'draft-1', stockPosted: false }),
    invoice({ id: 'void-1', status: 'ابطال‌شده' }),
  ])['item-1'];
  assert.equal(result.netSoldQuantity, 0);
  assert.equal(result.averageDailyDemand, 0);
  assert.equal(result.daysUntilStockout, null);
  assert.equal(result.urgency, 'healthy');
});

test('forecast is warehouse-and-SKU scoped and nets posted sales returns', () => {
  const result = computeInventoryReorderForecast([item], [
    invoice({}),
    invoice({ id: 'return-1', invoiceType: 'sale_return', items: [{ id: 'return-line', sku: 'SKU-1', productName: 'کالا', quantity: 60, unit: 'عدد', unitPrice: 1, discountPct: 0, vatPct: 0, lineTotal: 60 }] }),
    invoice({ id: 'other-warehouse', warehouse: 'انبار دیگر' }),
  ])['item-1'];
  assert.equal(result.netSoldQuantity, 60);
  assert.equal(result.averageDailyDemand, 1);
  assert.equal(result.daysUntilStockout, 100);
  assert.equal(result.suggestedReorderQuantity, 0);
});

test('forecast recommends a 45-day buffer when demand threatens stockout', () => {
  const lowStock = { ...item, qtyOnHand: 20, reorderPoint: 50 };
  const result = computeInventoryReorderForecast([lowStock], [invoice({})])['item-1'];
  assert.equal(result.daysUntilStockout, 10);
  assert.equal(result.suggestedReorderQuantity, 90);
  assert.equal(result.urgency, 'reorder');
});

test('zero stock is critical and future demand is not fabricated without sales', () => {
  const empty = { ...item, qtyOnHand: 0 };
  const result = computeInventoryReorderForecast([empty], [])['item-1'];
  assert.equal(result.daysUntilStockout, null);
  assert.equal(result.urgency, 'critical');
  assert.equal(result.suggestedReorderQuantity, 110);
});


test('slow-moving status matches Billion: zero net sales and stock strictly above 3x reorder point', () => {
  const noMovement = computeInventoryReorderForecast([{ ...item, qtyOnHand: 151, reorderPoint: 50 }], [])['item-1'];
  const atThreshold = computeInventoryReorderForecast([{ ...item, qtyOnHand: 150, reorderPoint: 50 }], [])['item-1'];
  const soldRecently = computeInventoryReorderForecast([{ ...item, qtyOnHand: 200, reorderPoint: 50 }], [invoice({})])['item-1'];
  assert.equal(noMovement.slowMoving, true);
  assert.equal(atThreshold.slowMoving, false);
  assert.equal(soldRecently.slowMoving, false);
});
