import assert from 'node:assert/strict';
import test from 'node:test';
import type { InventoryItem } from '../types';
import { approvePurchaseOrder, buildPurchaseOrder, cancelPurchaseOrder, markPurchaseOrderOrdered, recordPurchaseOrderReceipt } from './purchaseOrders';

const inventory = [{
  id: 'item-1', sku: 'SKU-1', name: 'ماده اولیه', warehouse: 'انبار مرکزی', unit: 'کیلوگرم',
}] as InventoryItem[];

function makeOrder() {
  return buildPurchaseOrder(inventory, [{ inventoryItemId: 'item-1', quantity: 10, estimatedUnitCost: 500 }], {
    id: 'po-1', orderNumber: 'PO-001', supplierName: 'تأمین‌کننده الف', createdAt: '2026-12-18T10:00:00.000Z',
  });
}

test('purchase order is an operational draft and does not create payable fields', () => {
  const order = makeOrder();
  assert.equal(order.status, 'پیش‌نویس');
  assert.equal(order.estimatedTotal, 5000);
  assert.equal('creditAmount' in order, false);
  assert.equal('journalEntryId' in order, false);
});

test('purchase order validates inventory references and quantities', () => {
  assert.throws(() => buildPurchaseOrder([], [{ inventoryItemId: 'missing', quantity: 1, estimatedUnitCost: 1 }], {
    id: 'x', orderNumber: 'x', supplierName: 's', createdAt: '2026-12-18T10:00:00Z',
  }));
  assert.throws(() => buildPurchaseOrder(inventory, [{ inventoryItemId: 'item-1', quantity: 0, estimatedUnitCost: 1 }], {
    id: 'x', orderNumber: 'x', supplierName: 's', createdAt: '2026-12-18T10:00:00Z',
  }));
});

test('order lifecycle requires approval before ordering and supports partial then full receipt', () => {
  const draft = makeOrder();
  const approved = approvePurchaseOrder(draft, '2026-12-18T11:00:00Z');
  const ordered = markPurchaseOrderOrdered(approved, '2026-12-18T12:00:00Z', '2026-12-25');
  const partial = recordPurchaseOrderReceipt(ordered, 'item-1', 4, 600);
  assert.equal(partial.status, 'دریافت ناقص');
  assert.equal(partial.lines[0].receivedValue, 2400);
  const complete = recordPurchaseOrderReceipt(partial, 'item-1', 6, 700);
  assert.equal(complete.status, 'دریافت کامل');
  assert.equal(complete.lines[0].receivedQuantity, 10);
  assert.equal(complete.lines[0].receivedValue, 6600);
  assert.equal(complete.estimatedTotal, 5000);
});

test('cannot over-receive, receive before ordering, or cancel after receipt', () => {
  const draft = makeOrder();
  assert.throws(() => recordPurchaseOrderReceipt(draft, 'item-1', 1, 100));
  const ordered = markPurchaseOrderOrdered(approvePurchaseOrder(draft, '2026-12-18T11:00:00Z'), '2026-12-18T12:00:00Z');
  assert.throws(() => recordPurchaseOrderReceipt(ordered, 'item-1', 11, 100));
  assert.throws(() => recordPurchaseOrderReceipt(ordered, 'item-1', 10, Number.MAX_SAFE_INTEGER));
  const partial = recordPurchaseOrderReceipt(ordered, 'item-1', 1, 100);
  assert.throws(() => cancelPurchaseOrder(partial));
});

test('unreceived draft can be cancelled without accounting effects', () => {
  assert.equal(cancelPurchaseOrder(makeOrder()).status, 'لغوشده');
});

test('purchase order aggregate total cannot overflow safe integer range', () => {
  const second = { ...inventory[0], id: 'item-2', sku: 'SKU-2', name: 'ماده دوم' };
  assert.throws(() => buildPurchaseOrder([inventory[0], second], [
    { inventoryItemId: inventory[0].id, quantity: Number.MAX_SAFE_INTEGER, estimatedUnitCost: 1 },
    { inventoryItemId: second.id, quantity: 1, estimatedUnitCost: 1 },
  ], {
    id: 'po-overflow', orderNumber: 'PO-OVERFLOW', supplierName: 'تأمین‌کننده الف',
    createdAt: '2026-12-18T10:00:00Z',
  }), /جمع کل سفارش/);
});

test('purchase order expected delivery date rejects impossible month and day values', () => {
  const draft = buildPurchaseOrder(inventory, [{ inventoryItemId: inventory[0].id, quantity: 1, estimatedUnitCost: 1 }], {
    id: 'po-date', orderNumber: 'PO-DATE', supplierName: 'تأمین‌کننده الف', createdAt: '2026-12-18T10:00:00Z',
  });
  const approved = approvePurchaseOrder(draft, '2026-12-18T11:00:00Z');
  assert.throws(() => markPurchaseOrderOrdered(approved, '2026-12-18T12:00:00Z', '1405/13/45'), /تاریخ تحویل/);
  assert.throws(() => markPurchaseOrderOrdered(approved, '2026-12-18T12:00:00Z', '2026/02/30'), /تاریخ تحویل/);
  assert.doesNotThrow(() => markPurchaseOrderOrdered(approved, '2026-12-18T12:00:00Z', '2024/02/29'));
  assert.doesNotThrow(() => markPurchaseOrderOrdered(approved, '2026-12-18T12:00:00Z', '۱۴۰۴/۰۹/۲۷'));
});
