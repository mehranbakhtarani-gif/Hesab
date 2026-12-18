import test from 'node:test';
import assert from 'node:assert/strict';
import type { InvoiceRecord } from '../types';
import { buildInvoiceAutoJournal, buildInvoiceVoidReversalJournal } from './accountingCore';

function purchaseInvoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: 'inv-purchase-test',
    invoiceNumber: 'PUR-TEST-001',
    invoiceType: 'purchase',
    partyName: 'تأمین‌کننده آزمایشی',
    partyCode: 'V-TEST',
    warehouse: 'انبار مرکزی FIFO',
    date: '1405/09/27',
    dueDate: '1405/10/27',
    subtotal: 100_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 100_000,
    paidAmount: 0,
    creditAmount: 100_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'در انتظار تایید',
    paymentTerms: 'نسیه',
    items: [{
      id: 'line-1',
      sku: 'SKU-TEST',
      productName: 'کالای آزمایشی',
      lotNumber: 'LOT-TEST',
      cartonCount: 1,
      bobbinCount: 0,
      quantity: 1,
      unit: 'عدد',
      unitPrice: 100_000,
      discountPct: 0,
      vatPct: 0,
      lineTotal: 100_000,
    }],
    ...overrides,
  } as InvoiceRecord;
}

function totals(journal: NonNullable<ReturnType<typeof buildInvoiceAutoJournal>>) {
  const lines = journal.lineItems ?? [];
  return {
    debit: lines.reduce((sum, line) => sum + line.debit, 0),
    credit: lines.reduce((sum, line) => sum + line.credit, 0),
    lines,
  };
}

test('unpaid linked purchase invoice debits FIFO inventory and credits supplier payable exactly once', () => {
  const journal = buildInvoiceAutoJournal({
    invoice: purchaseInvoice(),
    docNumber: 'DOC-TEST-001',
    totalCogsIrr: 0,
  });
  assert.ok(journal);
  const result = totals(journal);
  assert.equal(result.debit, 100_000);
  assert.equal(result.credit, 100_000);
  assert.deepEqual(result.lines.map((line) => [line.accountCode, line.debit, line.credit]), [
    ['10501', 100_000, 0],
    ['30101', 0, 100_000],
  ]);
});

test('purchase invoice VAT and partial payment remain balanced between input VAT, bank, and payable', () => {
  const journal = buildInvoiceAutoJournal({
    invoice: purchaseInvoice({
      subtotal: 100_000,
      vatAmount: 10_000,
      amount: 110_000,
      paidAmount: 20_000,
      creditAmount: 90_000,
    }),
    docNumber: 'DOC-TEST-002',
    totalCogsIrr: 0,
  });
  assert.ok(journal);
  const result = totals(journal);
  assert.equal(result.debit, 110_000);
  assert.equal(result.credit, 110_000);
  assert.deepEqual(result.lines.map((line) => [line.accountCode, line.debit, line.credit]), [
    ['10501', 100_000, 0],
    ['10405', 10_000, 0],
    ['10201', 0, 20_000],
    ['30101', 0, 90_000],
  ]);
});

test('purchase invoice never adds sale COGS lines', () => {
  const journal = buildInvoiceAutoJournal({
    invoice: purchaseInvoice(),
    docNumber: 'DOC-TEST-003',
    totalCogsIrr: 55_000,
  });
  assert.ok(journal);
  const { lines } = totals(journal);
  assert.equal(lines.some((line) => line.accountCode === '70101'), false);
  assert.equal(lines.some((line) => line.accountCode === '10501' && line.credit > 0), false);
});


test('voiding a partially paid purchase invoice reverses payable, bank, inventory net value, and input VAT', () => {
  const invoice = purchaseInvoice({
    subtotal: 100_000,
    vatAmount: 10_000,
    amount: 110_000,
    paidAmount: 20_000,
    creditAmount: 90_000,
  });
  const journal = buildInvoiceVoidReversalJournal({ invoice, docNumber: 'DOC-VOID-001' });
  assert.ok(journal);
  const result = totals(journal);
  assert.equal(result.debit, 110_000);
  assert.equal(result.credit, 110_000);
  assert.deepEqual(result.lines.map((line) => [line.accountCode, line.debit, line.credit]), [
    ['30101', 90_000, 0],
    ['10201', 20_000, 0],
    ['10501', 0, 100_000],
    ['10405', 0, 10_000],
  ]);
});


test('purchase return rejects a FIFO carrying-value mismatch instead of silently diverging inventory valuation', () => {
  const invoice = purchaseInvoice({
    id: 'inv-purchase-return-mismatch',
    invoiceType: 'purchase_return',
    subtotal: 100_000,
    vatAmount: 10_000,
    amount: 110_000,
    paidAmount: 0,
    creditAmount: 110_000,
  });
  const journal = buildInvoiceAutoJournal({
    invoice,
    docNumber: 'DOC-RETURN-MISMATCH',
    totalCogsIrr: 92_000,
  });
  assert.equal(journal, null);
});

test('purchase return posts inventory at FIFO carrying value when it exactly matches net return value', () => {
  const invoice = purchaseInvoice({
    id: 'inv-purchase-return-match',
    invoiceType: 'purchase_return',
    subtotal: 100_000,
    vatAmount: 10_000,
    amount: 110_000,
    paidAmount: 0,
    creditAmount: 110_000,
  });
  const journal = buildInvoiceAutoJournal({
    invoice,
    docNumber: 'DOC-RETURN-MATCH',
    totalCogsIrr: 100_000,
  });
  assert.ok(journal);
  const result = totals(journal);
  assert.equal(result.debit, 110_000);
  assert.equal(result.credit, 110_000);
  assert.deepEqual(result.lines.map((line) => [line.accountCode, line.debit, line.credit]), [
    ['30101', 110_000, 0],
    ['10501', 0, 100_000],
    ['10405', 0, 10_000],
  ]);
});
