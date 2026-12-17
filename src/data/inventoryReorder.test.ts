import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInventoryReorderSuggestions } from './inventoryReorder';
import type { FifoBatch } from '../types';

const batches: FifoBatch[] = [
  { id: 'a', sku: 'RAW-1', name: 'رزین', category: 'raw', receivedDate: '۱۴۰۵/۰۱/۰۱', qtyRemaining: 40, unitCost: 200, zone: 'A', status: 'available' },
  { id: 'b', sku: 'RAW-1', name: 'رزین', category: 'raw', receivedDate: '۱۴۰۵/۰۲/۰۱', qtyRemaining: 20, unitCost: 300, zone: 'B', status: 'available' },
  { id: 'c', sku: 'FIN-1', name: 'محصول نهایی', category: 'finished', receivedDate: '۱۴۰۵/۰۲/۰۱', qtyRemaining: 0, unitCost: 500, zone: 'C', status: 'reorder' },
  { id: 'd', sku: 'CUS-1', name: 'محموله گمرکی', category: 'customs', receivedDate: '۱۴۰۵/۰۲/۰۱', qtyRemaining: 500, unitCost: 100, zone: 'D', status: 'in_customs' },
];

test('reorder plan groups FIFO layers and computes weighted replacement cost', () => {
  const raw = buildInventoryReorderSuggestions(batches, '2x').find((row) => row.sku === 'RAW-1');
  assert.ok(raw);
  assert.equal(raw.sku, 'RAW-1');
  assert.equal(raw.availableQty, 60);
  assert.equal(raw.targetQty, 200);
  assert.equal(raw.recommendedQty, 140);
  assert.equal(raw.weightedUnitCost, 14000 / 60);
  assert.equal(raw.estimatedCost, 140 * (14000 / 60));
  assert.equal(raw.layerCount, 2);
});

test('zero-stock SKUs are prioritized and customs layers are excluded from available stock', () => {
  const rows = buildInventoryReorderSuggestions(batches, '1.5x');
  assert.deepEqual(rows.map((row) => row.sku), ['FIN-1', 'RAW-1']);
  assert.equal(rows[0].urgency, 'out_of_stock');
  assert.equal(rows[0].availableQty, 0);
  assert.equal(rows[0].targetQty, 150);
  assert.ok(!rows.some((row) => row.sku === 'CUS-1'));
});

test('coverage policy changes target quantities and fully stocked SKUs are omitted', () => {
  const stocked = batches.map((row) => row.sku === 'RAW-1' ? { ...row, qtyRemaining: 300 } : row);
  const rows = buildInventoryReorderSuggestions(stocked, '3x');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].sku, 'FIN-1');
  assert.equal(rows[0].targetQty, 300);
});

test('invalid coverage policy fails closed', () => {
  assert.throws(() => buildInventoryReorderSuggestions(batches, '4x' as never));
});


test('custom reorder point changes target and estimated purchase quantity', () => {
  const raw = buildInventoryReorderSuggestions(batches, '2x', 250).find((row) => row.sku === 'RAW-1');
  assert.ok(raw);
  assert.equal(raw.targetQty, 500);
  assert.equal(raw.recommendedQty, 440);
});

test('zero, negative, fractional and unsafe reorder points are rejected', () => {
  for (const point of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => buildInventoryReorderSuggestions(batches, '2x', point));
  }
});
