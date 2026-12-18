import assert from 'node:assert/strict';
import test from 'node:test';
import type { InventoryItem, InvoiceRecord } from '../types';
import { buildInvoiceFifoPostingPlan } from './fifoInventory';

const openingItem = {
  id: 'item-1', sku: 'SKU-1', name: 'ماده اولیه', warehouse: 'انبار مرکزی',
  unit: 'کیلوگرم', qtyOnHand: 2, fifoUnitCost: 400, totalValue: 800,
  lastBatchDate: '2026/09/01', lotNumber: 'OPEN-1',
} as InventoryItem;

const purchase: InvoiceRecord = {
  id: 'purchase-1', invoiceNumber: 'PUR-001', invoiceType: 'purchase',
  partyName: 'تأمین‌کننده الف', partyCode: 'V-1', warehouse: 'انبار مرکزی',
  date: '2026/09/27', dueDate: '2026/10/27', subtotal: 5000,
  discountAmount: 0, vatAmount: 0, amount: 5000, paidAmount: 0,
  creditAmount: 5000, currencyCode: 'IRR', exchangeRate: 1,
  daysOverdue: 0, status: 'تایید شده', paymentTerms: 'نقدی',
  items: [{
    id: 'purchase-line-1', sku: 'SKU-1', productName: 'ماده اولیه',
    quantity: 10, unit: 'کیلوگرم', unitPrice: 500,
    discountPct: 0, vatPct: 0, lineTotal: 5000,
  }],
};

function makePurchaseWithPostedStock() {
  const posted = buildInvoiceFifoPostingPlan([openingItem], purchase);
  assert.equal(posted.ok, true);
  if (!posted.ok) throw new Error(posted.message);
  return {
    inventory: posted.inventory,
    source: { ...purchase, stockPosted: true, fifoConsumptions: posted.consumptions },
  };
}

function makeReturn(quantity: number, id = 'return-1'): InvoiceRecord {
  return {
    ...purchase,
    id,
    invoiceNumber: `RET-${id}`,
    invoiceType: 'purchase_return',
    sourceInvoiceId: purchase.id,
    subtotal: quantity * 500,
    amount: quantity * 500,
    creditAmount: quantity * 500,
    items: [{
      ...purchase.items[0],
      id: `line-${id}`,
      sourceLineId: purchase.items[0].id,
      quantity,
      lineTotal: quantity * 500,
    }],
  };
}

test('purchase posting preserves exact FIFO source layer provenance for returns', () => {
  const { source } = makePurchaseWithPostedStock();
  assert.equal(source.fifoConsumptions?.length, 1);
  assert.equal(source.fifoConsumptions?.[0].invoiceLineId, 'purchase-line-1');
  assert.equal(source.fifoConsumptions?.[0].layerId, 'fifo-purchase-1-purchase-line-1');
  assert.equal(source.fifoConsumptions?.[0].quantity, 10);
  assert.equal(source.fifoConsumptions?.[0].unitCost, 500);
});

test('supplier return consumes the original purchase FIFO layer and posts an outbound movement', () => {
  const { inventory, source } = makePurchaseWithPostedStock();
  const result = buildInvoiceFifoPostingPlan(inventory, makeReturn(3), [source]);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.inventory[0].qtyOnHand, 9);
  assert.equal(result.inventory[0].fifoLayers?.find(layer => layer.id === 'fifo-purchase-1-purchase-line-1')?.qtyRemaining, 7);
  assert.equal(result.inventoryCost, 1500);
  assert.equal(result.movements.length, 1);
  assert.equal(result.movements[0].type, 'خروج');
});

test('supplier return rejects quantity beyond remaining original purchase layer', () => {
  const { inventory, source } = makePurchaseWithPostedStock();
  const firstReturn = makeReturn(7);
  const firstPlan = buildInvoiceFifoPostingPlan(inventory, firstReturn, [source]);
  assert.equal(firstPlan.ok, true);
  if (!firstPlan.ok) return;
  const postedFirstReturn = { ...firstReturn, stockPosted: true, fifoConsumptions: firstPlan.consumptions };
  const secondPlan = buildInvoiceFifoPostingPlan(firstPlan.inventory, makeReturn(4, 'return-2'), [source, postedFirstReturn]);
  assert.equal(secondPlan.ok, false);
});
