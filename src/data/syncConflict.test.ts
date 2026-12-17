import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSyncConflict, resolveSyncConflict, validateInboundInvoiceRecord, validateInboundCheckRecord, validateInboundSupplierPaymentRecord, validateInboundSupplierInvoiceRecord, validateInboundPurchaseOrderRecord } from './syncConflict';
import type { SyncTombstoneRecord } from './db';

const localTombstone: SyncTombstoneRecord = {
  id: 'invoice:inv-1',
  entityType: 'invoice',
  entityId: 'inv-1',
  deletedAt: '2026-12-17T01:00:00.000Z',
  deletedByDevice: 'phone-a',
  revision: 3,
  operationId: 'delete-op-1',
  deletedRecord: { id: 'inv-1', amount: 100 },
};

const remoteTombstone: SyncTombstoneRecord = {
  ...localTombstone,
  deletedAt: '2026-12-17T01:05:00.000Z',
  deletedByDevice: 'laptop-b',
  revision: 4,
  operationId: 'delete-op-2',
};

test('sync conflict analysis ignores volatile sync metadata but detects business changes', () => {
  const result = analyzeSyncConflict({
    entityType: 'invoice',
    entityId: 'inv-1',
    localRecord: { id: 'inv-1', amount: 100, updatedAt: 'a', deviceId: 'phone' },
    remoteRecord: { id: 'inv-1', amount: 100, updatedAt: 'b', deviceId: 'laptop' },
  });
  assert.equal(result.kind, 'identical');
  const changed = analyzeSyncConflict({
    entityType: 'invoice',
    entityId: 'inv-1',
    localRecord: { id: 'inv-1', amount: 100 },
    remoteRecord: { id: 'inv-1', amount: 120 },
  });
  assert.equal(changed.kind, 'modified');
  assert.equal(changed.requiresUserChoice, true);
  assert.equal(changed.financialConflict, true);
});

test('deleted-versus-modified conflicts preserve the selected tombstone or active record', () => {
  const input = {
    entityType: 'invoice' as const,
    entityId: 'inv-1',
    localRecord: null,
    remoteRecord: { id: 'inv-1', amount: 150 },
    localTombstone,
  };
  assert.equal(analyzeSyncConflict(input).kind, 'deleted_vs_modified');
  const keepDelete = resolveSyncConflict(input, 'keep_local');
  assert.equal(keepDelete.ok, true);
  assert.equal(keepDelete.record, null);
  assert.equal(keepDelete.tombstone?.id, localTombstone.id);

  const acceptRemote = resolveSyncConflict(input, 'accept_remote');
  assert.equal(acceptRemote.ok, true);
  assert.deepEqual(acceptRemote.record, { id: 'inv-1', amount: 150 });
  assert.equal(acceptRemote.tombstone, null);
});

test('converged deletions retain a tombstone and do not resurrect records', () => {
  const input = {
    entityType: 'invoice' as const,
    entityId: 'inv-1',
    localRecord: null,
    remoteRecord: null,
    localTombstone,
    remoteTombstone,
  };
  assert.equal(analyzeSyncConflict(input).kind, 'deleted');
  const result = resolveSyncConflict(input, 'accept_remote');
  assert.equal(result.ok, true);
  assert.equal(result.record, null);
  assert.equal(result.tombstone?.deletedByDevice, 'laptop-b');
});

test('posted journal conflicts are blocked from last-write-wins replacement', () => {
  const result = resolveSyncConflict({
    entityType: 'journal',
    entityId: 'j-1',
    localRecord: { id: 'j-1', status: 'posted', debit: 100, credit: 100 },
    remoteRecord: { id: 'j-1', status: 'posted', debit: 200, credit: 200 },
  }, 'accept_remote');
  assert.equal(result.ok, false);
  assert.ok(result.reason?.includes('سند قطعی'));
});

test('settled invoices, settled checks and consumed inventory cannot be overwritten', () => {
  const invoice = resolveSyncConflict({
    entityType: 'invoice',
    entityId: 'inv-settled',
    localRecord: { id: 'inv-settled', status: 'settled', amount: 100 },
    remoteRecord: { id: 'inv-settled', status: 'current', amount: 120 },
  }, 'accept_remote');
  assert.equal(invoice.ok, false);
  assert.ok(invoice.reason?.includes('تسویه‌شده'));

  const check = resolveSyncConflict({
    entityType: 'check',
    entityId: 'check-settled',
    localRecord: { id: 'check-settled', settled: true },
    remoteRecord: { id: 'check-settled', settled: false },
  }, 'accept_remote');
  assert.equal(check.ok, false);

  const stock = resolveSyncConflict({
    entityType: 'inventory',
    entityId: 'batch-consumed',
    localRecord: { id: 'batch-consumed', qtyReceived: 10, qtyRemaining: 3 },
    remoteRecord: { id: 'batch-consumed', qtyReceived: 10, qtyRemaining: 8 },
  }, 'accept_remote');
  assert.equal(stock.ok, false);
});

test('remote tombstones cannot delete active fixed assets or inventory with remaining stock', () => {
  const tombstone = {
    id: 'asset:asset-1',
    entityType: 'asset' as const,
    entityId: 'asset-1',
    deletedAt: '2026-12-17T00:00:00.000Z',
    deletedByDevice: 'peer',
    revision: 1,
    operationId: 'asset-delete-op',
    deletedRecord: { id: 'asset-1' },
  };
  const asset = resolveSyncConflict({
    entityType: 'asset',
    entityId: 'asset-1',
    localRecord: { id: 'asset-1', cost: 100000, statusLabel: 'فعال' },
    remoteRecord: null,
    remoteTombstone: tombstone,
  }, 'accept_remote');
  assert.equal(asset.ok, false);
  assert.ok(asset.reason?.includes('واگذاری'));

  const inventory = resolveSyncConflict({
    entityType: 'inventory',
    entityId: 'batch-1',
    localRecord: { id: 'batch-1', qtyReceived: 10, qtyRemaining: 10 },
    remoteRecord: null,
    remoteTombstone: {
      ...tombstone,
      id: 'inventory:batch-1',
      entityType: 'inventory',
      entityId: 'batch-1',
      operationId: 'inventory-delete-op',
    },
  }, 'accept_remote');
  assert.equal(inventory.ok, false);
  assert.ok(inventory.reason?.includes('موجودی باقی‌مانده'));
});


test('FIFO batch updates cannot overwrite an existing stock layer, but keep-local remains available', () => {
  const local = {
    id: 'fifo-partially-consumed',
    sku: 'SKU-1',
    qtyRemaining: 3,
    unitCost: 125,
    receivedDate: '2026-12-01',
  };
  const remoteQuantityChange = resolveSyncConflict({
    entityType: 'inventory',
    entityId: local.id,
    localRecord: local,
    remoteRecord: { ...local, qtyRemaining: 8 },
  }, 'accept_remote');
  assert.equal(remoteQuantityChange.ok, false);
  assert.ok(remoteQuantityChange.reason?.includes('لایه FIFO'));

  const remoteCostChange = resolveSyncConflict({
    entityType: 'inventory',
    entityId: local.id,
    localRecord: local,
    remoteRecord: { ...local, unitCost: 150 },
  }, 'accept_remote');
  assert.equal(remoteCostChange.ok, false);

  const keepLocal = resolveSyncConflict({
    entityType: 'inventory',
    entityId: local.id,
    localRecord: local,
    remoteRecord: { ...local, qtyRemaining: 8 },
  }, 'keep_local');
  assert.equal(keepLocal.ok, true);
  assert.deepEqual(keepLocal.record, local);
});


test('invalid inbound FIFO receipt records are rejected before persistence', () => {
  const result = resolveSyncConflict({
    entityType: 'inventory',
    entityId: 'fifo-invalid',
    localRecord: null,
    remoteRecord: {
      id: 'fifo-invalid',
      sku: 'SKU-X',
      name: 'موجودی آزمایشی',
      category: 'raw',
      receivedDate: '2026-12-17',
      qtyRemaining: -12,
      unitCost: 500,
      zone: 'A-1',
      status: 'available',
    },
  }, 'accept_remote');
  assert.equal(result.ok, false);
  assert.ok(result.reason?.includes('ساختار معتبر'));
});


test('inbound invoice and check validators reject malformed financial records', () => {
  const invoice = { id: 'inv-validate', counterparty: 'طرف حساب', docNumber: 'INV-1', dueDate: '۱۴۰۵/۰۱/۰۱', amount: 100, type: 'ar', status: 'current', statusLabel: 'جاری' };
  assert.equal(validateInboundInvoiceRecord(invoice), true);
  assert.equal(validateInboundInvoiceRecord({ ...invoice, amount: -1 }), false);
  assert.equal(validateInboundInvoiceRecord({ ...invoice, counterparty: '' }), false);
  const check = { id: 'check-validate', title: 'چک', ref: 'CHK-1', amountLabel: '100', tone: 'primary', settled: false };
  assert.equal(validateInboundCheckRecord(check), true);
  assert.equal(validateInboundCheckRecord({ ...check, tone: 'unknown' }), false);
  assert.equal(validateInboundCheckRecord({ ...check, amountLabel: '' }), false);
});


test('supplier payment sync packets validate payment identity, amount, dates and reversal linkage', () => {
  const packet = {
    payment: {
      id: 'PAY-SYNC-1', supplierInvoiceId: 'SI-SYNC-1', amount: 1250,
      paymentDate: '2026-12-17', bankReference: 'BANK-REF-1',
      createdAt: '2026-12-17T10:00:00.000Z',
    },
    supplierInvoice: {
      id: 'SI-SYNC-1', supplierName: 'Supplier Co', supplierInvoiceReference: 'INV-100',
      totalAmount: 2500,
    },
  };
  assert.equal(validateInboundSupplierPaymentRecord(packet), true);
  assert.equal(validateInboundSupplierPaymentRecord({
    ...packet, payment: { ...packet.payment, amount: -1 },
  }), false);
  assert.equal(validateInboundSupplierPaymentRecord({
    ...packet, payment: { ...packet.payment, bankReference: ' ' },
  }), false);
  assert.equal(validateInboundSupplierPaymentRecord({
    ...packet, payment: { ...packet.payment, paymentDate: '2026-02-31' },
  }), false);
  assert.equal(validateInboundSupplierPaymentRecord({
    ...packet, payment: { ...packet.payment, reversedAt: '2026-12-17T11:00:00.000Z' },
  }), false);
  assert.equal(validateInboundSupplierPaymentRecord({
    ...packet, payment: {
      ...packet.payment, reversalJournalId: 'AP-PAY-REV-PAY-SYNC-1',
      reversedAt: '2026-12-17T11:00:00.000Z',
    },
  }), true);
});

test('supplier payment differences are classified as financial conflicts', () => {
  const result = analyzeSyncConflict({
    entityType: 'supplier_payment',
    entityId: 'PAY-SYNC-1',
    localRecord: { payment: { id: 'PAY-SYNC-1', amount: 100 } },
    remoteRecord: { payment: { id: 'PAY-SYNC-1', amount: 150 } },
  });
  assert.equal(result.kind, 'modified');
  assert.equal(result.financialConflict, true);
});


test('supplier invoice sync validator checks ISO dates, line arithmetic and aggregate variance', () => {
  const invoice = {
    id: 'SI-VALID-1', supplierInvoiceReference: 'INV-VALID-1',
    invoiceDate: '2026-12-17', dueDate: '2027-01-17',
    supplierName: 'Supplier Co', purchaseOrderId: 'PO-VALID-1',
    status: 'price_variance', totalAmount: 200,
    totalReceivedCostBasis: 180, totalPriceVariance: 20,
    createdAt: '2026-12-17T10:00:00.000Z',
    lines: [{
      sku: 'SKU-1', quantity: 2, unitPrice: 100, billedAmount: 200,
      receivedAverageUnitCost: 90, receivedCostBasis: 180, priceVariance: 20,
    }],
  };
  assert.equal(validateInboundSupplierInvoiceRecord(invoice), true);
  assert.equal(validateInboundSupplierInvoiceRecord({
    ...invoice, dueDate: '2026-02-31',
  }), false);
  assert.equal(validateInboundSupplierInvoiceRecord({
    ...invoice, totalPriceVariance: 19,
  }), false);
  assert.equal(validateInboundSupplierInvoiceRecord({
    ...invoice, lines: [{ ...invoice.lines[0], billedAmount: 199 }],
  }), false);
  assert.equal(validateInboundSupplierInvoiceRecord({
    ...invoice, lines: [invoice.lines[0], invoice.lines[0]],
  }), false);
});


test('purchase order sync validator requires consistent approval, receipt and FIFO provenance', () => {
  const order = {
    id: 'PO-SYNC-1', createdAt: '2026-12-17T10:00:00.000Z',
    status: 'partially_received', coverage: '2x', reorderPoint: 100,
    approvedAt: '2026-12-17T10:01:00.000Z', approvedBy: 'manager',
    supplierName: 'Supplier Co', supplierOrderReference: 'SUP-PO-1',
    orderedAt: '2026-12-17T10:02:00.000Z',
    lines: [{
      sku: 'SKU-1', name: 'Raw material', category: 'raw', zone: 'A',
      quantity: 5, receivedQuantity: 2, receivedValue: 180,
      receiptBatchIds: ['RCV-PO-1'], estimatedUnitCost: 100, estimatedLineTotal: 500,
    }],
    estimatedTotal: 500,
  };
  assert.equal(validateInboundPurchaseOrderRecord(order), true);
  assert.equal(validateInboundPurchaseOrderRecord({
    ...order, status: 'partially_received',
    lines: [{ ...order.lines[0], receiptBatchIds: [] }],
  }), false);
  assert.equal(validateInboundPurchaseOrderRecord({
    ...order, status: 'ordered', lines: [{ ...order.lines[0], receivedQuantity: 0, receivedValue: 0, receiptBatchIds: [] }],
  }), true);
  assert.equal(validateInboundPurchaseOrderRecord({
    ...order, expectedDeliveryDate: '2026-02-31',
  }), false);
  assert.equal(validateInboundPurchaseOrderRecord({
    ...order, estimatedTotal: 501,
  }), false);
});
