import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSupplierInvoiceAccountingDraft, buildSupplierInvoicePaymentJournalDraft, buildSupplierInvoiceRecord, calculateSupplierInvoiceOutstanding } from './supplierInvoices';
import type { SupplierInvoicePayment, SupplierInvoiceAccountMapping } from './supplierInvoices';
import type { PurchaseOrderDraft } from './purchaseOrders';
import type { SupplierInvoiceRecord } from './supplierInvoices';

const order: PurchaseOrderDraft = {
  id: 'PO-1', createdAt: '2026-12-17T00:00:00.000Z', status: 'partially_received',
  coverage: '2x', reorderPoint: 100, supplierName: 'Supplier Co', supplierOrderReference: 'SUP-1',
  lines: [{ sku: 'A-1', name: 'Raw material', category: 'raw', zone: 'A', quantity: 100,
    receivedQuantity: 60, receivedValue: 60000, estimatedUnitCost: 900, estimatedLineTotal: 90000 }],
  estimatedTotal: 90000,
};

const mapping: SupplierInvoiceAccountMapping = {
  inventory: { code: '1401', title: 'Inventory' },
  accountsPayable: { code: '2101', title: 'Accounts payable' },
  purchasePriceVariance: { code: '5101', title: 'Purchase price variance' },
  bank: { code: '1101', title: 'Operating bank' },
};

const input = {
  id: 'SI-1', supplierInvoiceReference: 'INV-77', invoiceDate: '2026-12-17', dueDate: '2027-01-16',
  supplierName: 'Supplier Co', purchaseOrderId: 'PO-1',
  lines: [{ sku: 'A-1', quantity: 20, unitPrice: 1100 }],
};

test('supplier invoice reconciles billed price to actual received cost and exposes variance', () => {
  const result = buildSupplierInvoiceRecord(order, input, [], '2026-12-17T01:00:00.000Z');
  assert.equal(result.totalAmount, 22000);
  assert.equal(result.totalReceivedCostBasis, 20000);
  assert.equal(result.totalPriceVariance, 2000);
  assert.equal(result.status, 'price_variance');
});

test('supplier invoice accepts an exact cost match', () => {
  const result = buildSupplierInvoiceRecord(order, { ...input, lines: [{ sku: 'A-1', quantity: 20, unitPrice: 1000 }] });
  assert.equal(result.status, 'matched');
  assert.equal(result.totalPriceVariance, 0);
});

test('supplier invoice prevents billing beyond received and unbilled quantity', () => {
  assert.throws(() => buildSupplierInvoiceRecord(order, { ...input, lines: [{ sku: 'A-1', quantity: 61, unitPrice: 1000 }] }));
  const prior = buildSupplierInvoiceRecord(order, input);
  assert.throws(() => buildSupplierInvoiceRecord(order, { ...input, id: 'SI-2', supplierInvoiceReference: 'INV-78', lines: [{ sku: 'A-1', quantity: 41, unitPrice: 1000 }] }, [prior]));
});

test('supplier invoice rejects duplicate supplier reference and mismatched supplier', () => {
  const prior = buildSupplierInvoiceRecord(order, input);
  assert.throws(() => buildSupplierInvoiceRecord(order, { ...input, id: 'SI-2' }, [prior]));
  assert.throws(() => buildSupplierInvoiceRecord(order, { ...input, supplierName: 'Other Co' }));
});

test('supplier invoice rejects invalid date, unknown SKU and duplicate SKU lines', () => {
  assert.throws(() => buildSupplierInvoiceRecord(order, { ...input, invoiceDate: '17/12/2026' }));
  assert.throws(() => buildSupplierInvoiceRecord(order, { ...input, lines: [{ sku: 'NOPE', quantity: 1, unitPrice: 10 }] }));
  assert.throws(() => buildSupplierInvoiceRecord(order, { ...input, lines: [input.lines[0], input.lines[0]] }));
});

test('supplier invoice produces a balanced draft AP journal with debit variance', () => {
  const invoice = buildSupplierInvoiceRecord(order, input);
  const draft = buildSupplierInvoiceAccountingDraft(invoice, {
    inventory: { code: '1401', title: 'Inventory' },
    accountsPayable: { code: '2101', title: 'Accounts payable' },
    purchasePriceVariance: { code: '5101', title: 'Purchase price variance' },
    bank: { code: '1101', title: 'Operating bank' },
  });
  assert.equal(draft.status, 'draft');
  assert.equal(draft.debit, 22000);
  assert.equal(draft.credit, 22000);
  assert.equal(draft.lines.length, 3);
  assert.equal(draft.lines[1].side, 'BD');
});

test('supplier invoice produces a balanced draft journal when billed price is below receipt cost', () => {
  const invoice = buildSupplierInvoiceRecord(order, { ...input, lines: [{ sku: 'A-1', quantity: 20, unitPrice: 900 }] });
  const draft = buildSupplierInvoiceAccountingDraft(invoice, {
    inventory: { code: '1401', title: 'Inventory' },
    accountsPayable: { code: '2101', title: 'Accounts payable' },
    purchasePriceVariance: { code: '5101', title: 'Purchase price variance' },
    bank: { code: '1101', title: 'Operating bank' },
  });
  assert.equal(draft.debit, 20000);
  assert.equal(draft.credit, 20000);
  assert.equal(draft.lines[1].side, 'BS');
});

test('supplier invoice accounting mapping must be complete and unique', () => {
  const invoice = buildSupplierInvoiceRecord(order, input);
  assert.throws(() => buildSupplierInvoiceAccountingDraft(invoice, {
    inventory: { code: '1401', title: 'Inventory' },
    accountsPayable: { code: '1401', title: 'AP duplicate' },
    purchasePriceVariance: { code: '5101', title: 'Variance' },
    bank: { code: '1101', title: 'Bank' },
  }));
});

test('supplier invoice accepts prior invoices from other purchase orders without consuming this order quantity', () => {
  const prior = { ...buildSupplierInvoiceRecord(order, input), purchaseOrderId: 'PO-OTHER' } as SupplierInvoiceRecord;
  const result = buildSupplierInvoiceRecord(order, { ...input, id: 'SI-2', supplierInvoiceReference: 'INV-78', lines: [{ sku: 'A-1', quantity: 40, unitPrice: 1000 }] }, [prior]);
  assert.equal(result.lines[0].quantity, 40);
});


test('supplier invoice partial payments reduce outstanding balance without overpayment', () => {
  const invoice = buildSupplierInvoiceRecord(order, input);
  const payment: SupplierInvoicePayment = {
    id: 'PAY-1', supplierInvoiceId: invoice.id, amount: 8000,
    paymentDate: '2026-12-20', bankReference: 'TRX-001', createdAt: '2026-12-20T10:00:00.000Z',
  };
  assert.deepEqual(calculateSupplierInvoiceOutstanding(invoice, [payment]), {
    paidAmount: 8000, outstandingAmount: 14000,
  });
  assert.deepEqual(calculateSupplierInvoiceOutstanding(invoice, [
    payment, { ...payment, id: 'PAY-2', amount: 14000, bankReference: 'TRX-002' },
  ]), { paidAmount: 22000, outstandingAmount: 0 });
  assert.throws(() => calculateSupplierInvoiceOutstanding(invoice, [
    payment, { ...payment, id: 'PAY-2', amount: 14001, bankReference: 'TRX-002' },
  ]));
});

test('supplier invoice payment creates a balanced AP debit and bank credit journal draft', () => {
  const invoice = buildSupplierInvoiceRecord(order, input);
  const payment: SupplierInvoicePayment = {
    id: 'PAY-1', supplierInvoiceId: invoice.id, amount: 8000,
    paymentDate: '2026-12-20', bankReference: 'TRX-001', createdAt: '2026-12-20T10:00:00.000Z',
  };
  const draft = buildSupplierInvoicePaymentJournalDraft(invoice, payment, mapping);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.debit, 8000);
  assert.equal(draft.credit, 8000);
  assert.equal(draft.lines[0].accountCode, '2101');
  assert.equal(draft.lines[0].side, 'BD');
  assert.equal(draft.lines[1].accountCode, '1101');
  assert.equal(draft.lines[1].side, 'BS');
});

test('supplier invoice payment rejects invalid date, amount, reference and mismatched account mapping', () => {
  const invoice = buildSupplierInvoiceRecord(order, input);
  const payment: SupplierInvoicePayment = {
    id: 'PAY-1', supplierInvoiceId: invoice.id, amount: 8000,
    paymentDate: '2026-12-20', bankReference: 'TRX-001', createdAt: '2026-12-20T10:00:00.000Z',
  };
  assert.throws(() => buildSupplierInvoicePaymentJournalDraft(invoice, { ...payment, amount: 0 }, mapping));
  assert.throws(() => buildSupplierInvoicePaymentJournalDraft(invoice, { ...payment, bankReference: ' ' }, mapping));
  assert.throws(() => buildSupplierInvoicePaymentJournalDraft(invoice, { ...payment, paymentDate: '20/12/2026' }, mapping));
  assert.throws(() => buildSupplierInvoicePaymentJournalDraft(invoice, payment, {
    ...mapping, bank: { code: mapping.accountsPayable.code, title: 'Same account' },
  }));
});
