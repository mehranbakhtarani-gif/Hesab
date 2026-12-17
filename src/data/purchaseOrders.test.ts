import test from 'node:test';
import assert from 'node:assert/strict';
import { approvePurchaseOrder, buildPurchaseOrderDraft } from './purchaseOrders';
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
