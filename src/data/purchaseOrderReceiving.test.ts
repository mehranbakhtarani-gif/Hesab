import assert from 'node:assert/strict';
import test from 'node:test';
import type { InventoryItem } from '../types';
import { approvePurchaseOrder, buildPurchaseOrder, markPurchaseOrderOrdered } from './purchaseOrders';
import { buildPurchaseOrderFifoReceiptPlan } from './purchaseOrderReceiving';

const item = {
  id: 'item-1', sku: 'SKU-1', name: 'ماده اولیه', warehouse: 'انبار مرکزی',
  unit: 'کیلوگرم', qtyOnHand: 2, fifoUnitCost: 400, totalValue: 800,
  lastBatchDate: '2026/09/01', lotNumber: 'OPEN-1',
} as InventoryItem;
const inventory = [item];

function makeOrdered() {
  const draft = buildPurchaseOrder(inventory, [{ inventoryItemId: 'item-1', quantity: 10, estimatedUnitCost: 500 }], {
    id: 'po-1', orderNumber: 'PO-001', supplierName: 'تأمین‌کننده الف', createdAt: '2026-12-18T10:00:00Z',
  });
  return markPurchaseOrderOrdered(approvePurchaseOrder(draft, '2026-12-18T11:00:00Z'), '2026-12-18T12:00:00Z');
}

function plan(overrides: Partial<Parameters<typeof buildPurchaseOrderFifoReceiptPlan>[0]> = {}) {
  return buildPurchaseOrderFifoReceiptPlan({
    order: makeOrdered(), inventory, fifoLayers: [], receiptId: 'rcpt-1', inventoryItemId: 'item-1',
    quantity: 4, unitCost: 650, receivedDate: '2026/09/27', referenceDoc: 'GRN-001',
    isFiscalYearLocked: () => false,
    ...overrides,
  });
}


test('receipt plan rejects locked fiscal periods before changing stock, FIFO or order state', () => {
  const order = makeOrdered();
  const before = JSON.stringify({ order, inventory });
  const result = buildPurchaseOrderFifoReceiptPlan({
    order, inventory, fifoLayers: [], receiptId: 'rcpt-locked', inventoryItemId: 'item-1',
    quantity: 2, unitCost: 650, receivedDate: '۱۴۰۴/۰۹/۲۸', referenceDoc: 'GRN-LOCKED',
    isFiscalYearLocked: (date) => date === '۱۴۰۴/۰۹/۲۸',
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.message, /دوره مالی قفل‌شده/);
  assert.equal(JSON.stringify({ order, inventory }), before);
});

test('receipt plan updates order, FIFO layer, stock movement and value together', () => {
  const result = plan();
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.order.lines[0].receivedQuantity, 4);
  assert.equal(result.order.lines[0].receivedValue, 2600);
  assert.equal(result.order.receipts?.length, 1);
  assert.equal(result.inventory[0].qtyOnHand, 6);
  assert.equal(result.inventory[0].totalValue, 3400);
  assert.equal(result.inventory[0].fifoLayers?.some(layer =>
    layer.id === 'po-receipt-po-1-rcpt-1' && layer.qtyRemaining === 4 && layer.unitCost === 650
  ), true);
  assert.equal(result.fifoLayers.length, 1);
  assert.deepEqual(result.fifoLayers[0], {
    id: 'po-receipt-po-1-rcpt-1', sku: 'SKU-1', productName: 'ماده اولیه',
    warehouse: 'انبار مرکزی', date: '2026/09/27', lotNumber: 'PO-PO-001-rcpt-1',
    initialQty: 4, remainingQty: 4, unitCost: 650, sourceDoc: 'GRN-001',
  });
  assert.equal(result.movement.type, 'ورود');
  assert.equal(result.inventoryValueAdded, 2600);
  assert.equal('creditAmount' in result.order, false);
});

test('duplicate receipt reference is rejected within the same purchase order', () => {
  const first = plan();
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const repeatedReference = buildPurchaseOrderFifoReceiptPlan({
    order: first.order, inventory: first.inventory, fifoLayers: first.fifoLayers,
    receiptId: 'rcpt-new-id', inventoryItemId: 'item-1', quantity: 1, unitCost: 650,
    receivedDate: '2026/09/28', referenceDoc: ' grn-001 ',
    isFiscalYearLocked: () => false,
  });
  assert.equal(repeatedReference.ok, false);
  if (!repeatedReference.ok) assert.match(repeatedReference.message, /شماره مرجع قبلاً/);
});

test('receipt ID is idempotent and duplicate FIFO layer cannot be posted', () => {
  const first = plan();
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const repeated = buildPurchaseOrderFifoReceiptPlan({
    order: first.order, inventory: first.inventory, fifoLayers: first.fifoLayers, receiptId: 'rcpt-1',
    inventoryItemId: 'item-1', quantity: 4, unitCost: 650,
    receivedDate: '2026/09/27', referenceDoc: 'GRN-001',
    isFiscalYearLocked: () => false,
  });
  assert.equal(repeated.ok, false);
});

test('receipt plan rejects over-receipt, unknown item, invalid date and numeric overflow', () => {
  assert.equal(plan({ quantity: 11 }).ok, false);
  assert.equal(plan({ inventoryItemId: 'missing' }).ok, false);
  assert.equal(plan({ receivedDate: 'not-a-date' }).ok, false);
  assert.equal(plan({ receivedDate: '2026/02/30' }).ok, false);
  assert.equal(plan({ receivedDate: '2024/02/29' }).ok, true);
  assert.equal(plan({ quantity: 2, unitCost: Number.MAX_SAFE_INTEGER }).ok, false);
});

test('receipt plan never partially mutates input records on failure', () => {
  const order = makeOrdered();
  const before = JSON.stringify({ order, inventory });
  const result = buildPurchaseOrderFifoReceiptPlan({
    order, inventory, fifoLayers: [], receiptId: 'bad-date', inventoryItemId: 'item-1',
    quantity: 2, unitCost: 100, receivedDate: 'bad', referenceDoc: 'GRN-002',
    isFiscalYearLocked: () => false,
  });
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify({ order, inventory }), before);
});

test('multi-line purchase order receipt updates only the selected inventory line', () => {
  const secondItem = { ...item, id: 'item-2', sku: 'SKU-2', name: 'ماده دوم', qtyOnHand: 7, totalValue: 1400 } as InventoryItem;
  const draft = buildPurchaseOrder([item, secondItem], [
    { inventoryItemId: 'item-1', quantity: 5, estimatedUnitCost: 500 },
    { inventoryItemId: 'item-2', quantity: 8, estimatedUnitCost: 250 },
  ], {
    id: 'po-multi', orderNumber: 'PO-MULTI', supplierName: 'تأمین‌کننده الف',
    createdAt: '2026-12-18T10:00:00Z',
  });
  const ordered = markPurchaseOrderOrdered(approvePurchaseOrder(draft, '2026-12-18T11:00:00Z'), '2026-12-18T12:00:00Z');
  const result = buildPurchaseOrderFifoReceiptPlan({
    order: ordered, inventory: [item, secondItem], fifoLayers: [], receiptId: 'rcpt-second',
    inventoryItemId: 'item-2', quantity: 3, unitCost: 300,
    receivedDate: '2026/09/27', referenceDoc: 'GRN-SECOND',
    isFiscalYearLocked: () => false,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.order.lines.find((line) => line.inventoryItemId === 'item-1')?.receivedQuantity, 0);
  assert.equal(result.order.lines.find((line) => line.inventoryItemId === 'item-2')?.receivedQuantity, 3);
  assert.equal(result.inventory.find((candidate) => candidate.id === 'item-1')?.qtyOnHand, item.qtyOnHand);
  assert.equal(result.inventory.find((candidate) => candidate.id === 'item-2')?.qtyOnHand, 10);
});


test('successive partial receipts complete one purchase-order line without duplicating stock or FIFO layers', () => {
  const ordered = makeOrdered();
  const first = buildPurchaseOrderFifoReceiptPlan({
    order: ordered, inventory, fifoLayers: [], receiptId: 'rcpt-part-1',
    inventoryItemId: 'item-1', quantity: 4, unitCost: 650,
    receivedDate: '2026/09/27', referenceDoc: 'GRN-PART-1',
    isFiscalYearLocked: () => false,
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;

  const second = buildPurchaseOrderFifoReceiptPlan({
    order: first.order, inventory: first.inventory, fifoLayers: first.fifoLayers,
    receiptId: 'rcpt-part-2', inventoryItemId: 'item-1', quantity: 6, unitCost: 700,
    receivedDate: '2026/09/28', referenceDoc: 'GRN-PART-2',
    isFiscalYearLocked: () => false,
  });
  assert.equal(second.ok, true);
  if (!second.ok) return;

  assert.equal(second.order.lines[0].receivedQuantity, 10);
  assert.equal(second.order.lines[0].receivedValue, 6800);
  assert.equal(second.order.receipts?.length, 2);
  assert.equal(second.inventory[0].qtyOnHand, 12);
  assert.equal(second.inventory[0].totalValue, 7600);
  assert.equal(second.fifoLayers.length, 2);
  assert.deepEqual(second.fifoLayers.map(layer => [layer.initialQty, layer.remainingQty, layer.unitCost]), [
    [4, 4, 650],
    [6, 6, 700],
  ]);
  assert.notEqual(first.movement.id, second.movement.id);
  assert.equal(second.movement.qty, 6);
});

test('receipt preserves opening and unrelated FIFO provenance while adding one PO receipt layer', () => {
  const openingInventoryItem = {
    ...item,
    fifoLayers: [{
      id: 'opening-item-1',
      lotNumber: 'OPEN-1',
      receivedDate: '2026/09/01',
      referenceDoc: 'موجودی افتتاحیه',
      qtyReceived: 2,
      qtyRemaining: 2,
      unitCost: 400,
    }],
  } as InventoryItem;
  const unrelatedSharedLayer = {
    id: 'other-po-layer',
    sku: 'OTHER-SKU',
    productName: 'کالای دیگر',
    warehouse: 'انبار مرکزی',
    date: '2026/09/02',
    lotNumber: 'OTHER-LOT',
    initialQty: 3,
    remainingQty: 3,
    unitCost: 250,
    sourceDoc: 'GRN-OTHER',
  };
  const draft = buildPurchaseOrder([openingInventoryItem], [
    { inventoryItemId: 'item-1', quantity: 10, estimatedUnitCost: 500 },
  ], {
    id: 'po-provenance', orderNumber: 'PO-PROVENANCE', supplierName: 'تأمین‌کننده الف',
    createdAt: '2026-12-18T10:00:00Z',
  });
  const ordered = markPurchaseOrderOrdered(approvePurchaseOrder(draft, '2026-12-18T11:00:00Z'), '2026-12-18T12:00:00Z');
  const result = buildPurchaseOrderFifoReceiptPlan({
    order: ordered,
    inventory: [openingInventoryItem],
    fifoLayers: [unrelatedSharedLayer],
    receiptId: 'receipt-provenance',
    inventoryItemId: 'item-1',
    quantity: 4,
    unitCost: 650,
    receivedDate: '2026/09/27',
    referenceDoc: 'GRN-PROVENANCE',
    isFiscalYearLocked: () => false,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const postedItem = result.inventory[0];
  assert.deepEqual(postedItem.fifoLayers?.map((layer) => layer.id), [
    'opening-item-1',
    'po-receipt-po-provenance-receipt-provenance',
  ]);
  assert.equal(postedItem.qtyOnHand, 6);
  assert.equal(postedItem.totalValue, 3400);
  assert.deepEqual(result.fifoLayers.map((layer) => layer.id), [
    'other-po-layer',
    'po-receipt-po-provenance-receipt-provenance',
  ]);
  assert.equal(result.order.receipts?.[0]?.referenceDoc, 'GRN-PROVENANCE');
  assert.equal(result.movement.referenceDoc, 'GRN-PROVENANCE');
});
