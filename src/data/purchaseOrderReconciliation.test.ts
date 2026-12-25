import assert from 'node:assert/strict';
import test from 'node:test';
import type { InvoiceRecord, InventoryItem } from '../types';
import { approvePurchaseOrder, buildPurchaseOrder, markPurchaseOrderOrdered, recordPurchaseOrderReceipt } from './purchaseOrders';
import { buildPurchaseOrderInvoiceMatch } from './purchaseOrderReconciliation';

const inventory = [{
  id: 'item-1', sku: 'SKU-1', name: 'ماده اولیه', warehouse: 'انبار مرکزی', unit: 'کیلوگرم',
}] as InventoryItem[];

function makeOrder() {
  const draft = buildPurchaseOrder(inventory, [{ inventoryItemId: 'item-1', quantity: 10, estimatedUnitCost: 500 }], {
    id: 'po-1', orderNumber: 'PO-001', supplierName: 'تأمین‌کننده الف', createdAt: '2026-12-18T10:00:00.000Z',
  });
  const approved = approvePurchaseOrder(draft, '2026-12-18T11:00:00Z');
  const ordered = markPurchaseOrderOrdered(approved, '2026-12-18T12:00:00Z');
  return recordPurchaseOrderReceipt(ordered, 'item-1', 5, 600);
}

function makeInvoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: 'inv-1', invoiceNumber: 'BUY-001', invoiceType: 'purchase',
    purchaseOrderId: 'po-1', partyName: 'تأمین‌کننده الف', warehouse: 'انبار مرکزی',
    date: '2026/09/27', dueDate: '', subtotal: 1800, discountAmount: 0,
    vatAmount: 0, amount: 1800, paidAmount: 0, creditAmount: 1800,
    currencyCode: 'IRR', exchangeRate: 1, daysOverdue: 0, status: 'تایید شده',
    paymentTerms: 'نقدی', items: [{
      id: 'line-1', sku: 'SKU-1', productName: 'ماده اولیه', quantity: 3,
      unit: 'کیلوگرم', unitPrice: 600, discountPct: 0, vatPct: 0, lineTotal: 1800,
    }],
    ...overrides,
  };
}

test('matches a supplier invoice only to received quantities without creating a payable model', () => {
  const order = makeOrder();
  const match = buildPurchaseOrderInvoiceMatch(order, makeInvoice(), []);
  assert.equal(match.purchaseOrderId, 'po-1');
  assert.equal(match.matchedLines[0].receivedQuantity, 5);
  assert.equal(match.matchedLines[0].remainingReceivedQuantity, 5);
  assert.equal(match.matchedLines[0].invoicedQuantity, 3);
  assert.equal('creditAmount' in order, false);
});

test('subtracts quantities from earlier invoices linked to the same purchase order', () => {
  const order = makeOrder();
  const prior = makeInvoice({ id: 'inv-prior', purchaseOrderId: 'po-1', items: [{
    id: 'prior-line', sku: 'SKU-1', productName: 'ماده اولیه', quantity: 2,
    unit: 'کیلوگرم', unitPrice: 600, discountPct: 0, vatPct: 0, lineTotal: 1200,
  }] });
  const current = makeInvoice({ items: [{
    id: 'line-current', sku: 'SKU-1', productName: 'ماده اولیه', quantity: 3,
    unit: 'کیلوگرم', unitPrice: 600, discountPct: 0, vatPct: 0, lineTotal: 1800,
  }] });
  const match = buildPurchaseOrderInvoiceMatch(order, current, [prior]);
  assert.equal(match.matchedLines[0].previouslyInvoicedQuantity, 2);
  assert.equal(match.matchedLines[0].remainingReceivedQuantity, 3);
});

test('rejects overbilling, wrong supplier, wrong invoice type and already posted stock', () => {
  const order = makeOrder();
  assert.throws(() => buildPurchaseOrderInvoiceMatch(order, makeInvoice({ items: [{
    id: 'line-1', sku: 'SKU-1', productName: 'ماده اولیه', quantity: 6,
    unit: 'کیلوگرم', unitPrice: 600, discountPct: 0, vatPct: 0, lineTotal: 3600,
  }] }), []));
  assert.throws(() => buildPurchaseOrderInvoiceMatch(order, makeInvoice({ partyName: 'تأمین‌کننده دیگر' }), []));
  assert.throws(() => buildPurchaseOrderInvoiceMatch(order, makeInvoice({ invoiceType: 'sale' }), []));
  assert.throws(() => buildPurchaseOrderInvoiceMatch(order, makeInvoice({ stockPosted: true }), []));
});

test('rejects draft/void orders and invoices without a matching order reference', () => {
  const order = makeOrder();
  assert.throws(() => buildPurchaseOrderInvoiceMatch({ ...order, status: 'لغوشده' }, makeInvoice(), []));
  assert.throws(() => buildPurchaseOrderInvoiceMatch(order, makeInvoice({ purchaseOrderId: undefined }), []));
});
