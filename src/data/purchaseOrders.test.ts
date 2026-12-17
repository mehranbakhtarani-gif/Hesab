import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPurchaseOrderDraft } from './purchaseOrders';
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
