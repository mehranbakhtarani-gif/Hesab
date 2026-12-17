import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPurchaseOrderReceipt, approvePurchaseOrder, buildPurchaseOrderDraft, markPurchaseOrderOrdered } from './purchaseOrders';
import { buildInventoryReorderSuggestions } from './inventoryReorder';
import type { FifoBatch } from '../types';

const batches: FifoBatch[] = [
  { id: 'a', sku: 'A-1', name: 'ماده اولیه', category: 'raw', receivedDate: '1405/01/01', qtyRemaining: 25, unitCost: 800, zone: 'A', status: 'available' },
];
const suggestions = buildInventoryReorderSuggestions(batches, '2x', 100);

test('purchase order draft snapshots suggested quantities and estimated totals', () => {
  const draft = buildPurchaseOrderDraft(suggestions, '2x', 100, 'PO-DRAFT-1', '2026-12-17T00:00:00.000Z');
  assert.equal(draft.status, 'draft');
  assert.equal(draft.lines.length, 1);
  assert.equal(draft.lines[0].quantity, 175);
  assert.equal(draft.lines[0].estimatedUnitCost, 800);
  assert.equal(draft.estimatedTotal, 140000);
});

test('purchase order draft rejects empty suggestions and invalid reorder points', () => {
  assert.throws(() => buildPurchaseOrderDraft([], '2x', 100, 'PO-EMPTY'));
  assert.throws(() => buildPurchaseOrderDraft(suggestions, '2x', 0, 'PO-BAD'));
});


test('only manager can approve a draft and approval records its actor and time', () => {
  const draft = buildPurchaseOrderDraft(suggestions, '2x', 100, 'PO-APPROVE-1', '2026-12-17T00:00:00.000Z');
  assert.throws(() => approvePurchaseOrder(draft, 'accountant', '2026-12-17T01:00:00.000Z'));
  assert.throws(() => approvePurchaseOrder(draft, 'warehouse', '2026-12-17T01:00:00.000Z'));
  const approved = approvePurchaseOrder(draft, 'manager', '2026-12-17T01:00:00.000Z');
  assert.equal(approved.status, 'approved');
  assert.equal(approved.approvedBy, 'manager');
  assert.equal(approved.approvedAt, '2026-12-17T01:00:00.000Z');
  assert.equal(approved.estimatedTotal, draft.estimatedTotal);
});

test('approved purchase orders cannot be approved a second time', () => {
  const draft = buildPurchaseOrderDraft(suggestions, '2x', 100, 'PO-APPROVE-2');
  const approved = approvePurchaseOrder(draft, 'manager');
  assert.throws(() => approvePurchaseOrder(approved, 'manager'));
});


test('manager can record supplier confirmation only after approval', () => {
  const draft = buildPurchaseOrderDraft(suggestions, '2x', 100, 'PO-ORDER-1');
  const approved = approvePurchaseOrder(draft, 'manager', '2026-12-17T01:00:00.000Z');
  const ordered = markPurchaseOrderOrdered(
    approved, 'manager', 'تأمین‌کننده نمونه', 'SUP-PO-204', '2026-12-17T02:00:00.000Z', '2027-01-15',
  );
  assert.equal(ordered.status, 'ordered');
  assert.equal(ordered.supplierName, 'تأمین‌کننده نمونه');
  assert.equal(ordered.supplierOrderReference, 'SUP-PO-204');
  assert.equal(ordered.expectedDeliveryDate, '2027-01-15');
});

test('supplier confirmation rejects non-manager, unapproved orders and missing details', () => {
  const draft = buildPurchaseOrderDraft(suggestions, '2x', 100, 'PO-ORDER-2');
  assert.throws(() => markPurchaseOrderOrdered(draft, 'manager', 'Supplier', 'REF'));
  const approved = approvePurchaseOrder(draft, 'manager');
  assert.throws(() => markPurchaseOrderOrdered(approved, 'warehouse', 'Supplier', 'REF'));
  assert.throws(() => markPurchaseOrderOrdered(approved, 'manager', '', 'REF'));
  assert.throws(() => markPurchaseOrderOrdered(approved, 'manager', 'Supplier', ''));
  assert.throws(() => markPurchaseOrderOrdered(approved, 'manager', 'Supplier', 'REF', undefined, '15/01/2027'));
});


test('partial receipts update outstanding quantity and final receipt closes the order', () => {
  const draft = buildPurchaseOrderDraft(suggestions, '2x', 100, 'PO-RECEIPT-1');
  const approved = approvePurchaseOrder(draft, 'manager');
  const ordered = markPurchaseOrderOrdered(approved, 'manager', 'Supplier', 'REF-1');
  const partial = applyPurchaseOrderReceipt(ordered, 'A-1', 60, 800);
  assert.equal(partial.status, 'partially_received');
  assert.equal(partial.lines[0].receivedQuantity, 60);
  assert.equal(partial.lines[0].receivedValue, 48000);
  const completed = applyPurchaseOrderReceipt(partial, 'A-1', 115, 900);
  assert.equal(completed.status, 'received');
  assert.equal(completed.lines[0].receivedQuantity, 175);
  assert.equal(completed.lines[0].receivedValue, 151500);
});

test('receipt transition rejects un-ordered, excessive, zero and unknown SKU receipts', () => {
  const draft = buildPurchaseOrderDraft(suggestions, '2x', 100, 'PO-RECEIPT-2');
  assert.throws(() => applyPurchaseOrderReceipt(draft, 'A-1', 1));
  const ordered = markPurchaseOrderOrdered(approvePurchaseOrder(draft, 'manager'), 'manager', 'Supplier', 'REF-2');
  assert.throws(() => applyPurchaseOrderReceipt(ordered, 'A-1', 176));
  assert.throws(() => applyPurchaseOrderReceipt(ordered, 'A-1', 0));
  assert.throws(() => applyPurchaseOrderReceipt(ordered, 'MISSING', 1));
});
