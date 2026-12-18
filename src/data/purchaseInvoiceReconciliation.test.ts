import assert from 'node:assert/strict';
import test from 'node:test';
import type { InvoiceRecord, InventoryItem, PartyRecord } from '../types';
import { approvePurchaseOrder, buildPurchaseOrder, markPurchaseOrderOrdered, type PurchaseOrderRecord } from './purchaseOrders';
import { buildInvoiceAutoJournal } from './accountingCore';
import {
  getPurchaseInvoiceFifoAllocations,
  getPurchaseInvoiceReceiptValue,
  linkPurchaseInvoiceToOrder,
  validatePurchaseInvoiceMatch,
  validatePurchaseInvoiceValueMatch,
} from './purchaseInvoiceReconciliation';

const inventory = [{
  id: 'item-1', sku: 'SKU-1', name: 'ماده اولیه', warehouse: 'انبار مرکزی',
  unit: 'کیلوگرم', qtyOnHand: 5, fifoUnitCost: 400, totalValue: 2000,
  lastBatchDate: '2026/09/01', lotNumber: 'LOT-1',
}] as InventoryItem[];
const supplier = {
  id: 'vendor-1', code: 'V-001', name: 'تأمین‌کننده الف', partyType: 'vendor',
  nationalId: '', economicCode: '', phone: '', email: '', city: '', address: '',
  creditLimit: 0, priceTier: 'wholesale', discountPct: 0, openingBalance: 0, status: 'فعال',
} as PartyRecord;

function makeOrder(): PurchaseOrderRecord {
  const draft = buildPurchaseOrder(inventory, [{ inventoryItemId: 'item-1', quantity: 10, estimatedUnitCost: 500 }], {
    id: 'po-1', orderNumber: 'PO-001', supplierName: supplier.name,
    supplierPartyId: supplier.id, createdAt: '2026-12-18T10:00:00Z',
  });
  const ordered = markPurchaseOrderOrdered(approvePurchaseOrder(draft, '2026-12-18T11:00:00Z'), '2026-12-18T12:00:00Z');
  return {
    ...ordered, status: 'دریافت ناقص',
    lines: ordered.lines.map(line => ({ ...line, receivedQuantity: 6, receivedValue: 3900 })),
  };
}

function invoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: 'inv-1', invoiceNumber: 'SUP-001', invoiceType: 'purchase',
    partyName: supplier.name, partyCode: supplier.code, warehouse: 'انبار مرکزی',
    date: '2026/09/27', dueDate: '2026/10/27',
    subtotal: 3000, discountAmount: 0, vatAmount: 0, amount: 3000,
    paidAmount: 0, creditAmount: 3000, currencyCode: 'IRR', exchangeRate: 1,
    daysOverdue: 0, status: 'تایید شده', paymentTerms: 'نقدی',
    items: [{ id: 'line-1', sku: 'SKU-1', productName: 'ماده اولیه', quantity: 4, unit: 'کیلوگرم', unitPrice: 750, discountPct: 0, vatPct: 0, lineTotal: 3000 }],
    ...overrides,
  } as InvoiceRecord;
}

test('links a canonical purchase invoice only up to the received quantity', () => {
  const order = makeOrder();
  const linked = linkPurchaseInvoiceToOrder({ order, invoice: invoice(), existingInvoices: [], supplierParty: supplier });
  assert.equal(linked.purchaseOrderId, order.id);
  assert.equal(linked.creditAmount, 3000);
});

test('rejects sale invoices, wrong supplier, over-billing and unreceived goods', () => {
  const order = makeOrder();
  assert.equal(validatePurchaseInvoiceMatch({
    order, invoice: invoice({ invoiceType: 'sale' }), existingInvoices: [], supplierParty: supplier,
  }).ok, false);
  assert.equal(validatePurchaseInvoiceMatch({
    order, invoice: invoice({ stockPosted: true }), existingInvoices: [], supplierParty: supplier,
  }).ok, false);
  assert.equal(validatePurchaseInvoiceMatch({
    order, invoice: invoice({ partyName: 'تأمین‌کننده دیگر' }), existingInvoices: [],
  }).ok, false);
  assert.equal(validatePurchaseInvoiceMatch({
    order, invoice: invoice({ items: [{ ...invoice().items[0], quantity: 7 }] }),
    existingInvoices: [], supplierParty: supplier,
  }).ok, false);
  assert.equal(validatePurchaseInvoiceMatch({
    order: { ...order, lines: order.lines.map(line => ({ ...line, receivedQuantity: 0 })) },
    invoice: invoice(), existingInvoices: [], supplierParty: supplier,
  }).ok, false);
});

test('multiple supplier invoices cannot cumulatively exceed received quantity', () => {
  const order = makeOrder();
  const prior = invoice({ id: 'inv-prior', invoiceNumber: 'SUP-000' , purchaseOrderId: order.id });
  const next = invoice({ id: 'inv-next', invoiceNumber: 'SUP-002', items: [{ ...invoice().items[0], quantity: 3 }] });
  assert.equal(validatePurchaseInvoiceMatch({
    order, invoice: next, existingInvoices: [prior], supplierParty: supplier,
  }).ok, false);
});

test('rejects duplicate invoice numbers and links to a different order', () => {
  const order = makeOrder();
  const prior = invoice({ id: 'inv-prior' });
  assert.equal(validatePurchaseInvoiceMatch({
    order, invoice: invoice({ id: 'inv-new' }), existingInvoices: [prior], supplierParty: supplier,
  }).ok, false);
  assert.equal(validatePurchaseInvoiceMatch({
    order, invoice: invoice({ purchaseOrderId: 'po-other' }), existingInvoices: [], supplierParty: supplier,
  }).ok, false);
});

test('rejects malformed quantities on previously linked supplier invoices', () => {
  const order = makeOrder();
  const priorBase = invoice({ id: 'inv-prior', invoiceNumber: 'SUP-000', purchaseOrderId: order.id });
  for (const quantity of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const prior = { ...priorBase, items: [{ ...priorBase.items[0], quantity }] };
    const result = validatePurchaseInvoiceMatch({
      order,
      invoice: invoice({ id: 'inv-next', invoiceNumber: 'SUP-002' }),
      existingInvoices: [prior],
      supplierParty: supplier,
    });
    assert.equal(result.ok, false, `prior quantity ${quantity} must be rejected`);
  }
});

test('FIFO receipt valuation rejects non-positive or fractional invoice quantities', () => {
  const order = makeOrder();
  for (const quantity of [-1, 0, 1.5]) {
    const malformed = invoice({
      purchaseOrderId: order.id,
      items: [{ ...invoice().items[0], quantity }],
    });
    assert.throws(() => getPurchaseInvoiceReceiptValue(order, malformed), /مقدار اقلام فاکتور/);
  }
});

test('receipt value rejects malformed prior quantities and invoice quantity overflow', () => {
  const order = makeOrder();
  const linked = invoice({ purchaseOrderId: order.id });
  for (const quantity of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const malformedPrior = {
      ...invoice({ id: 'inv-prior', invoiceNumber: 'SUP-000', purchaseOrderId: order.id }),
      items: [{ ...invoice().items[0], quantity }],
    };
    assert.throws(
      () => getPurchaseInvoiceReceiptValue(order, linked, [malformedPrior]),
      /مقدار یکی از فاکتورهای قبلی معتبر نیست/
    );
  }
  const tooLarge = invoice({
    items: [
      { ...invoice().items[0], id: 'line-a', quantity: Number.MAX_SAFE_INTEGER },
      { ...invoice().items[0], id: 'line-b', quantity: 1 },
    ],
  });
  assert.equal(validatePurchaseInvoiceMatch({
    order, invoice: tooLarge, existingInvoices: [], supplierParty: supplier,
  }).ok, false);
});

test('draft or cancelled purchase orders cannot be invoiced', () => {
  const order = makeOrder();
  assert.equal(validatePurchaseInvoiceMatch({
    order: { ...order, status: 'پیش‌نویس' }, invoice: invoice(), existingInvoices: [], supplierParty: supplier,
  }).ok, false);
  assert.equal(validatePurchaseInvoiceMatch({
    order: { ...order, status: 'لغوشده' }, invoice: invoice(), existingInvoices: [], supplierParty: supplier,
  }).ok, false);
});

test('matched invoice FIFO value is based on actual received weighted cost', () => {
  const order = makeOrder();
  const linked = linkPurchaseInvoiceToOrder({ order, invoice: invoice(), existingInvoices: [], supplierParty: supplier });
  assert.equal(getPurchaseInvoiceReceiptValue(order, linked), 2600);
});

test('successive invoices consume actual receipt layers in FIFO order', () => {
  const base = makeOrder();
  const order: PurchaseOrderRecord = {
    ...base,
    lines: base.lines.map((line) => ({ ...line, receivedQuantity: 6, receivedValue: 4200 })),
    receipts: [
      { id: 'r1', inventoryItemId: 'item-1', quantity: 2, unitCost: 500, receivedDate: '2026/09/01', referenceDoc: 'GRN-1' },
      { id: 'r2', inventoryItemId: 'item-1', quantity: 2, unitCost: 700, receivedDate: '2026/09/02', referenceDoc: 'GRN-2' },
      { id: 'r3', inventoryItemId: 'item-1', quantity: 2, unitCost: 900, receivedDate: '2026/09/03', referenceDoc: 'GRN-3' },
    ],
  };
  const prior = invoice({
    id: 'inv-prior', invoiceNumber: 'SUP-000', purchaseOrderId: order.id,
    items: [{ ...invoice().items[0], quantity: 2 }],
  });
  const current = invoice({
    id: 'inv-current', invoiceNumber: 'SUP-002', purchaseOrderId: order.id,
    items: [{ ...invoice().items[0], quantity: 1 }],
  });
  assert.equal(getPurchaseInvoiceReceiptValue(order, current, [prior]), 700);
});

test('invoice FIFO allocation rejects insufficient receipt layer records', () => {
  const base = makeOrder();
  const order: PurchaseOrderRecord = {
    ...base,
    receipts: [{ id: 'r1', inventoryItemId: 'item-1', quantity: 2, unitCost: 500, receivedDate: '2026/09/01', referenceDoc: 'GRN-1' }],
  };
  const linked = invoice({ purchaseOrderId: order.id, items: [{ ...invoice().items[0], quantity: 4 }] });
  assert.throws(() => getPurchaseInvoiceReceiptValue(order, linked), /رسیدهای ثبت‌شده/);
});

test('linked supplier invoice posting requires net invoice value to match actual FIFO receipt value', async () => {
  const { validatePurchaseInvoiceValueMatch } = await import('./purchaseInvoiceReconciliation');
  const order = makeOrder();
  const linked = linkPurchaseInvoiceToOrder({ order, invoice: invoice({ amount: 2600, subtotal: 2600, vatAmount: 0 }), existingInvoices: [], supplierParty: supplier });
  assert.deepEqual(validatePurchaseInvoiceValueMatch({ order, invoice: linked, existingInvoices: [] }), {
    ok: true, invoiceNetValue: 2600, receivedValue: 2600,
  });
  const mismatch = linkPurchaseInvoiceToOrder({ order, invoice: invoice(), existingInvoices: [], supplierParty: supplier });
  const rejected = validatePurchaseInvoiceValueMatch({ order, invoice: mismatch, existingInvoices: [] });
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.match(rejected.message, /ارزش خالص فاکتور/);
});

test('linked purchase invoice posts the matched FIFO receipt value once to inventory and supplier payable', () => {
  const order = makeOrder();
  const linked = linkPurchaseInvoiceToOrder({
    order,
    invoice: invoice({ amount: 2600, subtotal: 2600, vatAmount: 0 }),
    existingInvoices: [],
    supplierParty: supplier,
  });
  const match = validatePurchaseInvoiceValueMatch({ order, invoice: linked, existingInvoices: [] });
  assert.equal(match.ok, true);
  if (!match.ok) return;

  const journal = buildInvoiceAutoJournal({ invoice: linked, docNumber: 'J-PO-001', totalCogsIrr: 0 });
  assert.ok(journal);
  const inventoryDebit = journal.lineItems?.filter(line => line.accountCode === '10501')
    .reduce((sum, line) => sum + line.debit, 0) ?? 0;
  const supplierCredit = journal.lineItems?.filter(line => line.accountCode === '30101')
    .reduce((sum, line) => sum + line.credit, 0) ?? 0;
  assert.equal(inventoryDebit, 2600);
  assert.equal(supplierCredit, 2600);
  assert.equal(journal.lineItems?.filter(line => line.accountCode === '10501').length, 1);
});



test('successive supplier invoices can cover the received quantity exactly and allocate the next FIFO layer', () => {
  const base = makeOrder();
  const order: PurchaseOrderRecord = {
    ...base,
    lines: base.lines.map(line => ({ ...line, receivedQuantity: 6, receivedValue: 4200 })),
    receipts: [
      { id: 'r1', inventoryItemId: 'item-1', quantity: 2, unitCost: 500, receivedDate: '2026/09/01', referenceDoc: 'GRN-1' },
      { id: 'r2', inventoryItemId: 'item-1', quantity: 2, unitCost: 700, receivedDate: '2026/09/02', referenceDoc: 'GRN-2' },
      { id: 'r3', inventoryItemId: 'item-1', quantity: 2, unitCost: 900, receivedDate: '2026/09/03', referenceDoc: 'GRN-3' },
    ],
  };
  const prior = invoice({
    id: 'inv-prior-four', invoiceNumber: 'SUP-004', purchaseOrderId: order.id,
    items: [{ ...invoice().items[0], quantity: 4 }],
  });
  const current = invoice({
    id: 'inv-current-two', invoiceNumber: 'SUP-002', purchaseOrderId: order.id,
    amount: 1800, subtotal: 1800,
    items: [{ ...invoice().items[0], quantity: 2 }],
  });

  const match = validatePurchaseInvoiceMatch({
    order, invoice: current, existingInvoices: [prior], supplierParty: supplier,
  });
  assert.equal(match.ok, true);
  if (!match.ok) return;
  assert.equal(match.invoicedQuantities['item-1'], 6);
  assert.equal(match.remainingReceivedQuantities['item-1'], 0);
  assert.deepEqual(match.linkedInvoiceIds, ['inv-prior-four', 'inv-current-two']);
  assert.equal(getPurchaseInvoiceReceiptValue(order, current, [prior]), 1800);
});


test('linked PO invoice separates received inventory value, input VAT, cash paid and remaining supplier payable', () => {
  const order = makeOrder();
  const linked = linkPurchaseInvoiceToOrder({
    order,
    invoice: invoice({
      amount: 2860,
      subtotal: 2600,
      vatAmount: 260,
      paidAmount: 1000,
      creditAmount: 1860,
      items: [{
        ...invoice().items[0],
        quantity: 4,
        unitPrice: 650,
        lineTotal: 2600,
        vatPct: 10,
      }],
    }),
    existingInvoices: [],
    supplierParty: supplier,
  });
  const match = validatePurchaseInvoiceValueMatch({ order, invoice: linked, existingInvoices: [] });
  assert.deepEqual(match, { ok: true, invoiceNetValue: 2600, receivedValue: 2600 });

  const journal = buildInvoiceAutoJournal({ invoice: linked, docNumber: 'J-PO-VAT-001', totalCogsIrr: 0 });
  assert.ok(journal);
  const sum = (code: string, side: 'debit' | 'credit') =>
    journal!.lineItems?.filter(line => line.accountCode === code)
      .reduce((total, line) => total + line[side], 0) ?? 0;
  assert.equal(sum('10501', 'debit'), 2600);
  assert.equal(sum('10405', 'debit'), 260);
  assert.equal(sum('10201', 'credit'), 1000);
  assert.equal(sum('30101', 'credit'), 1860);
  assert.equal(sum('10501', 'credit'), 0);
  assert.equal(sum('30101', 'debit'), 0);
  assert.equal(journal!.debit, journal!.credit);
});


test('resolves exact receipt FIFO layer IDs for a single linked supplier invoice', () => {
  const order = {
    ...makeOrder(),
    receipts: [
      { id: 'receipt-a', inventoryItemId: 'item-1', quantity: 2, unitCost: 600, receivedDate: '2026/09/20', referenceDoc: 'RCV-A' },
      { id: 'receipt-b', inventoryItemId: 'item-1', quantity: 4, unitCost: 650, receivedDate: '2026/09/21', referenceDoc: 'RCV-B' },
    ],
  };
  const linkedInvoice = invoice({ purchaseOrderId: order.id });
  const allocations = getPurchaseInvoiceFifoAllocations(order, linkedInvoice, []);
  assert.deepEqual(allocations.map((entry) => [entry.layerId, entry.quantity, entry.unitCost, entry.totalCost]), [
    [`po-receipt-${order.id}-receipt-a`, 2, 600, 1200],
    [`po-receipt-${order.id}-receipt-b`, 2, 650, 1300],
  ]);
});

test('FIFO allocation rejects malformed or duplicate receipt layers and duplicate invoice line IDs', () => {
  const base = makeOrder();
  const linkedInvoice = invoice({ purchaseOrderId: base.id });
  const validReceipt = {
    id: 'receipt-a', inventoryItemId: 'item-1', quantity: 6, unitCost: 650,
    receivedDate: '2026/09/21', referenceDoc: 'RCV-A',
  };
  for (const receipts of [
    [{ ...validReceipt, quantity: 0 }],
    [{ ...validReceipt, unitCost: -1 }],
    [validReceipt, { ...validReceipt, quantity: 1 }],
    [{ ...validReceipt, quantity: Number.MAX_SAFE_INTEGER, unitCost: 2 }],
  ]) {
    assert.throws(
      () => getPurchaseInvoiceFifoAllocations({ ...base, receipts }, linkedInvoice, []),
      /رسیدهای FIFO معتبر نیست/
    );
  }
  const duplicateLines = invoice({
    purchaseOrderId: base.id,
    items: [
      { ...invoice().items[0], id: 'same-line', quantity: 1 },
      { ...invoice().items[0], id: 'same-line', quantity: 1 },
    ],
  });
  assert.throws(
    () => getPurchaseInvoiceFifoAllocations({ ...base, receipts: [validReceipt] }, duplicateLines, []),
    /شناسه ردیف‌های فاکتور/
  );
});

test('refuses ambiguous FIFO receipt allocation when multiple supplier invoices share one PO', () => {
  const order = {
    ...makeOrder(),
    receipts: [
      { id: 'receipt-a', inventoryItemId: 'item-1', quantity: 6, unitCost: 650, receivedDate: '2026/09/21', referenceDoc: 'RCV-A' },
    ],
  };
  const linkedInvoice = invoice({ purchaseOrderId: order.id });
  const anotherInvoice = invoice({ id: 'inv-other', invoiceNumber: 'SUP-002', purchaseOrderId: order.id });
  assert.throws(
    () => getPurchaseInvoiceFifoAllocations(order, linkedInvoice, [anotherInvoice]),
    /تخصیص لایه‌های FIFO/
  );
});
