import test from 'node:test';
import assert from 'node:assert/strict';
import type { FifoCostLayer, InventoryItem, InvoiceRecord } from '../types';
import {
  applyInvoiceInventoryAndFifo,
  buildInvoiceAutoJournal,
  buildInvoiceSettlementJournal,
  buildInvoiceVoidReversalJournal,
} from './accountingCore';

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

test('invoice settlement uses the correct counterparty account and cheque direction for all invoice types', () => {
  const cases = [
    {
      invoiceType: 'sale' as const,
      expected: [['10101', 10_000, 0], ['10201', 20_000, 0], ['10301', 30_000, 0], ['10401', 0, 60_000]],
    },
    {
      invoiceType: 'purchase' as const,
      expected: [['30101', 60_000, 0], ['10101', 0, 10_000], ['10201', 0, 20_000], ['30201', 0, 30_000]],
    },
    {
      invoiceType: 'sale_return' as const,
      expected: [['10401', 60_000, 0], ['10101', 0, 10_000], ['10201', 0, 20_000], ['30201', 0, 30_000]],
    },
    {
      invoiceType: 'purchase_return' as const,
      expected: [['10101', 10_000, 0], ['10201', 20_000, 0], ['10301', 30_000, 0], ['30101', 0, 60_000]],
    },
  ];

  for (const item of cases) {
    const journal = buildInvoiceSettlementJournal({
      invoice: purchaseInvoice({ invoiceType: item.invoiceType, creditAmount: 100_000 }),
      cashIrr: 10_000,
      bankIrr: 20_000,
      chequeIrr: 30_000,
      docNumber: `SETTLE-${item.invoiceType}`,
    });
    assert.ok(journal);
    const result = totals(journal as NonNullable<ReturnType<typeof buildInvoiceAutoJournal>>);
    assert.equal(result.debit, 60_000);
    assert.equal(result.credit, 60_000);
    assert.deepEqual(result.lines.map((line) => [line.accountCode, line.debit, line.credit]), item.expected);
  }
});

test('invoice settlement rejects unsupported types, fractional amounts and over-settlement', () => {
  const base = purchaseInvoice({ creditAmount: 50_000 });
  assert.equal(buildInvoiceSettlementJournal({ invoice: { ...base, invoiceType: 'proforma' }, cashIrr: 1, bankIrr: 0, chequeIrr: 0, docNumber: 'INVALID-1' }), null);
  assert.equal(buildInvoiceSettlementJournal({ invoice: base, cashIrr: 1.5, bankIrr: 0, chequeIrr: 0, docNumber: 'INVALID-2' }), null);
  assert.equal(buildInvoiceSettlementJournal({ invoice: base, cashIrr: 50_001, bankIrr: 0, chequeIrr: 0, docNumber: 'INVALID-3' }), null);
});

test('invoice void reversal restores the original cash, receivable, payable and VAT accounts', () => {
  const cases = [
    {
      invoice: purchaseInvoice({
        invoiceType: 'sale', amount: 110_000, subtotal: 100_000, vatAmount: 10_000,
        paidAmount: 30_000, creditAmount: 80_000,
      }),
      expected: [
        ['60101', 100_000, 0], ['30401', 10_000, 0],
        ['10201', 0, 30_000], ['10401', 0, 80_000],
      ],
    },
    {
      invoice: purchaseInvoice({
        invoiceType: 'purchase_return', amount: 110_000, subtotal: 100_000, vatAmount: 10_000,
        paidAmount: 30_000, creditAmount: 80_000,
      }),
      expected: [
        ['10501', 100_000, 0], ['10405', 10_000, 0],
        ['30101', 0, 80_000], ['10201', 0, 30_000],
      ],
    },
    {
      invoice: purchaseInvoice({
        invoiceType: 'sale_return', amount: 110_000, subtotal: 100_000, vatAmount: 10_000,
      }),
      expected: [
        ['10401', 110_000, 0], ['60102', 0, 100_000], ['30401', 0, 10_000],
      ],
    },
  ] as const;

  for (const [index, item] of cases.entries()) {
    const reversal = buildInvoiceVoidReversalJournal({
      invoice: item.invoice,
      docNumber: `VOID-TEST-${index}`,
    });
    assert.ok(reversal);
    const lines = reversal.lineItems ?? [];
    assert.equal(lines.reduce((sum, line) => sum + line.debit, 0), item.invoice.amount);
    assert.equal(lines.reduce((sum, line) => sum + line.credit, 0), item.invoice.amount);
    assert.deepEqual(
      lines.map((line) => [line.accountCode, line.debit, line.credit]),
      item.expected,
    );
  }
});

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


test('purchase return consumes only remaining FIFO layers from its linked source invoice', () => {
  const source = purchaseInvoice({ id: 'source-purchase', stockPosted: true });
  const returned = purchaseInvoice({
    id: 'purchase-return-source-linked',
    invoiceType: 'purchase_return',
    sourceInvoiceId: source.id,
    amount: 200_000,
    subtotal: 200_000,
    items: [{
      id: 'return-line-1',
      sku: 'SKU-TEST',
      productName: 'کالای آزمایشی',
      sourceLineId: 'line-1',
      quantity: 2,
      unit: 'عدد',
      unitPrice: 100_000,
      discountPct: 0,
      vatPct: 0,
      lineTotal: 200_000,
    }],
  });
  const inventory = [{
    id: 'item-test',
    sku: 'SKU-TEST',
    name: 'کالای آزمایشی',
    warehouse: 'انبار مرکزی FIFO',
    qtyOnHand: 5,
    cartonCount: 1,
    fifoUnitCost: 100_000,
    totalValue: 500_000,
  }] as InventoryItem[];
  const layers = [{
    id: 'source-layer',
    sku: 'SKU-TEST',
    productName: 'کالای آزمایشی',
    warehouse: 'انبار مرکزی FIFO',
    date: '1405/09/01',
    lotNumber: 'LOT-SOURCE',
    initialQty: 3,
    remainingQty: 3,
    unitCost: 100_000,
    sourceDoc: source.invoiceNumber,
  }, {
    id: 'unrelated-layer',
    sku: 'SKU-TEST',
    productName: 'کالای آزمایشی',
    warehouse: 'انبار مرکزی FIFO',
    date: '1405/09/02',
    lotNumber: 'LOT-OTHER',
    initialQty: 4,
    remainingQty: 4,
    unitCost: 50_000,
    sourceDoc: 'OTHER-PURCHASE',
  }] as FifoCostLayer[];

  const result = applyInvoiceInventoryAndFifo({
    invoice: returned,
    inventory,
    fifoLayers: layers,
    sourceInvoice: source,
    sourceFifoDocuments: [source.invoiceNumber],
  });

  assert.equal(result.error, undefined);
  assert.equal(result.totalCogsIrr, 200_000);
  assert.equal(result.nextFifoLayers.find((layer) => layer.id === 'source-layer')?.remainingQty, 1);
  assert.equal(result.nextFifoLayers.find((layer) => layer.id === 'unrelated-layer')?.remainingQty, 4);
  assert.equal(result.nextInventory[0].qtyOnHand, 3);
});

test('purchase return fails closed when its source invoice or source FIFO quantity is unavailable', () => {
  const source = purchaseInvoice({ id: 'source-purchase', stockPosted: true });
  const returned = purchaseInvoice({
    id: 'purchase-return-source-missing',
    invoiceType: 'purchase_return',
    sourceInvoiceId: source.id,
  });
  const inventory = [] as InventoryItem[];
  const missingSource = applyInvoiceInventoryAndFifo({
    invoice: returned,
    inventory,
    fifoLayers: [],
  });
  assert.match(missingSource.error ?? '', /فاکتور خرید ثبت‌شده/);

  const insufficientSource = applyInvoiceInventoryAndFifo({
    invoice: returned,
    inventory,
    fifoLayers: [{
      id: 'source-layer',
      sku: 'SKU-TEST',
      productName: 'کالای آزمایشی',
      warehouse: 'انبار مرکزی FIFO',
      date: '1405/09/01',
      lotNumber: 'LOT-SOURCE',
      initialQty: 1,
      remainingQty: 0,
      unitCost: 100_000,
      sourceDoc: source.invoiceNumber,
    }],
    sourceInvoice: source,
    sourceFifoDocuments: [source.invoiceNumber],
  });
  assert.match(insufficientSource.error ?? '', /کافی نیست/);
  assert.equal(insufficientSource.nextFifoLayers[0].remainingQty, 0);
});


test('purchase return splits cash refund and supplier payable reduction without overstating payable', () => {
  const invoice = purchaseInvoice({
    id: 'inv-purchase-return-part-paid',
    invoiceType: 'purchase_return',
    subtotal: 100_000,
    vatAmount: 10_000,
    amount: 110_000,
    paidAmount: 30_000,
    creditAmount: 80_000,
  });
  const journal = buildInvoiceAutoJournal({
    invoice,
    docNumber: 'DOC-RETURN-PART-PAID',
    totalCogsIrr: 100_000,
  });
  assert.ok(journal);
  const result = totals(journal);
  assert.equal(result.debit, 110_000);
  assert.equal(result.credit, 110_000);
  assert.deepEqual(result.lines.map((line) => [line.accountCode, line.debit, line.credit]), [
    ['30101', 80_000, 0],
    ['10201', 30_000, 0],
    ['10501', 0, 100_000],
    ['10405', 0, 10_000],
  ]);
});


test('purchase return matches exact FIFO layer IDs for a PO-linked source and leaves other same-SKU layers untouched', () => {
  const source = purchaseInvoice({ id: 'source-po-purchase', stockPosted: true, purchaseOrderId: 'po-test' });
  const returned = purchaseInvoice({
    id: 'purchase-return-po-source-linked',
    invoiceType: 'purchase_return',
    sourceInvoiceId: source.id,
    amount: 200_000,
    subtotal: 200_000,
    items: [{
      id: 'return-line-po-1',
      sku: 'SKU-TEST',
      productName: 'کالای آزمایشی',
      sourceLineId: 'line-1',
      quantity: 2,
      unit: 'عدد',
      unitPrice: 100_000,
      discountPct: 0,
      vatPct: 0,
      lineTotal: 200_000,
    }],
  });
  const inventory = [{
    id: 'item-po-test',
    sku: 'SKU-TEST',
    name: 'کالای آزمایشی',
    warehouse: 'انبار مرکزی FIFO',
    qtyOnHand: 5,
    cartonCount: 1,
    fifoUnitCost: 100_000,
    totalValue: 500_000,
  }] as InventoryItem[];
  const layers = [{
    id: 'source-po-layer',
    sku: 'SKU-TEST',
    productName: 'کالای آزمایشی',
    warehouse: 'انبار مرکزی FIFO',
    date: '1405/09/01',
    lotNumber: 'LOT-SOURCE-PO',
    initialQty: 3,
    remainingQty: 3,
    unitCost: 100_000,
    sourceDoc: 'PO-RECEIPT-001',
  }, {
    id: 'other-po-layer',
    sku: 'SKU-TEST',
    productName: 'کالای آزمایشی',
    warehouse: 'انبار مرکزی FIFO',
    date: '1405/09/02',
    lotNumber: 'LOT-OTHER-PO',
    initialQty: 4,
    remainingQty: 4,
    unitCost: 50_000,
    sourceDoc: 'PO-RECEIPT-OTHER',
  }] as FifoCostLayer[];

  const result = applyInvoiceInventoryAndFifo({
    invoice: returned,
    inventory,
    fifoLayers: layers,
    sourceInvoice: source,
    sourceFifoLayerIds: ['source-po-layer'],
  });

  assert.equal(result.error, undefined);
  assert.equal(result.totalCogsIrr, 200_000);
  assert.equal(result.nextFifoLayers.find((layer) => layer.id === 'source-po-layer')?.remainingQty, 1);
  assert.equal(result.nextFifoLayers.find((layer) => layer.id === 'other-po-layer')?.remainingQty, 4);
});


test('sales return restores exact source FIFO costs and records source-layer lineage', () => {
  const source = purchaseInvoice({
    id: 'source-sale-fifo',
    invoiceNumber: 'SALE-FIFO-SOURCE',
    invoiceType: 'sale',
    partyName: 'مشتری آزمایشی',
    partyCode: 'C-TEST',
    stockPosted: true,
    items: [{
      id: 'sale-line-1', sku: 'SKU-TEST', productName: 'کالای آزمایشی', lotNumber: 'LOT-A',
      quantity: 3, unit: 'عدد', unitPrice: 200_000, discountPct: 0, vatPct: 0, lineTotal: 600_000,
    }],
    fifoConsumptions: [
      { invoiceLineId: 'sale-line-1', inventoryItemId: 'inv-test', sku: 'SKU-TEST', layerId: 'fifo-a', lotNumber: 'LOT-A', quantity: 1, unitCost: 100, totalCost: 100 },
      { invoiceLineId: 'sale-line-1', inventoryItemId: 'inv-test', sku: 'SKU-TEST', layerId: 'fifo-b', lotNumber: 'LOT-B', quantity: 2, unitCost: 200, totalCost: 400 },
    ],
  });
  const returned = purchaseInvoice({
    id: 'sale-return-fifo',
    invoiceNumber: 'SALE-RETURN-001',
    invoiceType: 'sale_return',
    partyName: source.partyName,
    partyCode: source.partyCode,
    sourceInvoiceId: source.id,
    warehouse: source.warehouse,
    items: [{
      id: 'return-line-1', sourceLineId: 'sale-line-1', sku: 'SKU-TEST', productName: 'کالای آزمایشی',
      lotNumber: 'LOT-A', quantity: 2, unit: 'عدد', unitPrice: 200_000,
      discountPct: 0, vatPct: 0, lineTotal: 400_000,
    }],
  });
  const inventory = [{
    id: 'inv-test', sku: 'SKU-TEST', name: 'کالای آزمایشی', category: 'آزمایشی',
    warehouse: 'انبار مرکزی FIFO', qtyOnHand: 0, unit: 'عدد', reorderPoint: 0,
    fifoUnitCost: 200, totalValue: 0, lastBatchDate: '1405/09/01',
    lotNumber: 'LOT-A', cartonCount: 0, fifoLayers: [],
  }] as InventoryItem[];
  const result = applyInvoiceInventoryAndFifo({
    invoice: returned, inventory, fifoLayers: [], sourceInvoice: source, existingInvoices: [],
  });
  assert.equal(result.error, undefined);
  assert.equal(result.totalCogsIrr, 300);
  assert.equal(result.nextInventory[0].qtyOnHand, 2);
  assert.deepEqual(result.nextFifoLayers.map((layer) => [layer.initialQty, layer.unitCost]), [[1, 100], [1, 200]]);
  assert.deepEqual(result.fifoConsumptions?.map((allocation) => [
    allocation.sourceInvoiceLineId, allocation.layerId, allocation.quantity, allocation.totalCost,
  ]), [['sale-line-1', 'fifo-a', 1, 100], ['sale-line-1', 'fifo-b', 1, 200]]);
});

test('sales return rejects over-return and leaves source stock and FIFO unchanged', () => {
  const source = purchaseInvoice({
    id: 'source-sale-overreturn', invoiceType: 'sale', partyName: 'مشتری آزمایشی',
    partyCode: 'C-TEST', stockPosted: true,
    items: [{ id: 'sale-line-1', sku: 'SKU-TEST', productName: 'کالای آزمایشی', quantity: 3,
      unit: 'عدد', unitPrice: 200_000, discountPct: 0, vatPct: 0, lineTotal: 600_000 }],
    fifoConsumptions: [{ invoiceLineId: 'sale-line-1', inventoryItemId: 'inv-test', sku: 'SKU-TEST',
      layerId: 'fifo-a', lotNumber: 'LOT-A', quantity: 3, unitCost: 100, totalCost: 300 }],
  });
  const priorReturn = purchaseInvoice({
    id: 'prior-sale-return', invoiceType: 'sale_return', sourceInvoiceId: source.id,
    partyName: source.partyName, partyCode: source.partyCode, stockPosted: true,
    items: [{ id: 'prior-line', sourceLineId: 'sale-line-1', sku: 'SKU-TEST',
      productName: 'کالای آزمایشی', quantity: 2, unit: 'عدد', unitPrice: 200_000,
      discountPct: 0, vatPct: 0, lineTotal: 400_000 }],
    fifoConsumptions: [{ invoiceLineId: 'prior-line', sourceInvoiceLineId: 'sale-line-1',
      inventoryItemId: 'inv-test', sku: 'SKU-TEST', layerId: 'fifo-a', lotNumber: 'LOT-A',
      quantity: 2, unitCost: 100, totalCost: 200 }],
  });
  const returned = purchaseInvoice({
    id: 'excess-sale-return', invoiceType: 'sale_return', sourceInvoiceId: source.id,
    partyName: source.partyName, partyCode: source.partyCode,
    items: [{ id: 'return-line', sourceLineId: 'sale-line-1', sku: 'SKU-TEST',
      productName: 'کالای آزمایشی', quantity: 2, unit: 'عدد', unitPrice: 200_000,
      discountPct: 0, vatPct: 0, lineTotal: 400_000 }],
  });
  const inventory = [] as InventoryItem[];
  const layers = [] as FifoCostLayer[];
  const result = applyInvoiceInventoryAndFifo({
    invoice: returned, inventory, fifoLayers: layers, sourceInvoice: source, existingInvoices: [source, priorReturn],
  });
  assert.match(result.error ?? '', /بیشتر است/);
  assert.equal(result.nextInventory, inventory);
  assert.equal(result.nextFifoLayers, layers);
  assert.deepEqual(result.newMovements, []);
});


test('sales return splits customer refund between bank and receivable using the entered paid amount', () => {
  const invoice = purchaseInvoice({
    id: 'sale-return-refund-split',
    invoiceType: 'sale_return',
    subtotal: 100_000,
    vatAmount: 10_000,
    amount: 110_000,
    paidAmount: 30_000,
    creditAmount: 80_000,
  });
  const journal = buildInvoiceAutoJournal({
    invoice,
    docNumber: 'DOC-SALE-RETURN-REFUND',
    totalCogsIrr: 50_000,
  });
  assert.ok(journal);
  const result = totals(journal);
  assert.equal(result.debit, 160_000);
  assert.equal(result.credit, 160_000);
  assert.deepEqual(result.lines.map((line) => [line.accountCode, line.debit, line.credit]), [
    ['60102', 100_000, 0],
    ['30401', 10_000, 0],
    ['10201', 0, 30_000],
    ['10401', 0, 80_000],
    ['10501', 50_000, 0],
    ['70101', 0, 50_000],
  ]);
});


test('sales return supports consecutive partial returns across original FIFO layers without reusing prior allocations', () => {
  const source = purchaseInvoice({
    id: 'source-sale-partials', invoiceType: 'sale', partyName: 'مشتری آزمایشی',
    partyCode: 'C-TEST', stockPosted: true,
    items: [{ id: 'sale-line-1', sku: 'SKU-TEST', productName: 'کالای آزمایشی', quantity: 3,
      unit: 'عدد', unitPrice: 200_000, discountPct: 0, vatPct: 0, lineTotal: 600_000 }],
    fifoConsumptions: [
      { invoiceLineId: 'sale-line-1', inventoryItemId: 'inv-test', sku: 'SKU-TEST', layerId: 'fifo-a',
        lotNumber: 'LOT-A', quantity: 1, unitCost: 100, totalCost: 100 },
      { invoiceLineId: 'sale-line-1', inventoryItemId: 'inv-test', sku: 'SKU-TEST', layerId: 'fifo-b',
        lotNumber: 'LOT-B', quantity: 2, unitCost: 200, totalCost: 400 },
    ],
  });
  const inventory = [{
    id: 'inv-test', sku: 'SKU-TEST', name: 'کالای آزمایشی', category: 'آزمایشی',
    warehouse: 'انبار مرکزی FIFO', qtyOnHand: 0, unit: 'عدد', reorderPoint: 0,
    fifoUnitCost: 200, totalValue: 0, lastBatchDate: '1405/09/01',
    lotNumber: 'LOT-A', cartonCount: 0, fifoLayers: [],
  }] as InventoryItem[];
  const firstReturn = purchaseInvoice({
    id: 'sale-return-partial-1', invoiceNumber: 'SALE-RETURN-PART-1',
    invoiceType: 'sale_return', sourceInvoiceId: source.id,
    partyName: source.partyName, partyCode: source.partyCode,
    items: [{ id: 'return-line-1', sourceLineId: 'sale-line-1', sku: 'SKU-TEST',
      productName: 'کالای آزمایشی', quantity: 1, unit: 'عدد', unitPrice: 200_000,
      discountPct: 0, vatPct: 0, lineTotal: 200_000 }],
  });
  const first = applyInvoiceInventoryAndFifo({
    invoice: firstReturn, inventory, fifoLayers: [], sourceInvoice: source, existingInvoices: [source],
  });
  assert.equal(first.error, undefined);
  assert.equal(first.totalCogsIrr, 100);
  const postedFirst = { ...firstReturn, stockPosted: true, fifoConsumptions: first.fifoConsumptions };
  const secondReturn = purchaseInvoice({
    id: 'sale-return-partial-2', invoiceNumber: 'SALE-RETURN-PART-2',
    invoiceType: 'sale_return', sourceInvoiceId: source.id,
    partyName: source.partyName, partyCode: source.partyCode,
    items: [{ id: 'return-line-2', sourceLineId: 'sale-line-1', sku: 'SKU-TEST',
      productName: 'کالای آزمایشی', quantity: 2, unit: 'عدد', unitPrice: 200_000,
      discountPct: 0, vatPct: 0, lineTotal: 400_000 }],
  });
  const second = applyInvoiceInventoryAndFifo({
    invoice: secondReturn,
    inventory: first.nextInventory,
    fifoLayers: first.nextFifoLayers,
    sourceInvoice: source,
    existingInvoices: [source, postedFirst],
  });
  assert.equal(second.error, undefined);
  assert.equal(second.totalCogsIrr, 400);
  assert.deepEqual(second.fifoConsumptions?.map((allocation) => [
    allocation.sourceInvoiceLineId, allocation.layerId, allocation.quantity, allocation.totalCost,
  ]), [['sale-line-1', 'fifo-b', 2, 400]]);
  assert.equal(second.nextInventory[0].qtyOnHand, 3);
  assert.deepEqual(second.nextFifoLayers.filter((layer) => layer.id.startsWith('fifo-return-'))
    .map((layer) => [layer.initialQty, layer.unitCost]), [[1, 100], [2, 200]]);
});

test('sales return rejects a source invoice belonging to another customer without mutation', () => {
  const source = purchaseInvoice({
    id: 'source-sale-other-customer', invoiceType: 'sale', partyName: 'مشتری اصلی',
    partyCode: 'C-ORIGINAL', stockPosted: true,
    items: [{ id: 'sale-line-1', sku: 'SKU-TEST', productName: 'کالای آزمایشی', quantity: 1,
      unit: 'عدد', unitPrice: 200_000, discountPct: 0, vatPct: 0, lineTotal: 200_000 }],
    fifoConsumptions: [{ invoiceLineId: 'sale-line-1', inventoryItemId: 'inv-test', sku: 'SKU-TEST',
      layerId: 'fifo-a', lotNumber: 'LOT-A', quantity: 1, unitCost: 100, totalCost: 100 }],
  });
  const returned = purchaseInvoice({
    id: 'sale-return-wrong-customer', invoiceType: 'sale_return', sourceInvoiceId: source.id,
    partyName: 'مشتری دیگر', partyCode: 'C-OTHER',
    items: [{ id: 'return-line', sourceLineId: 'sale-line-1', sku: 'SKU-TEST',
      productName: 'کالای آزمایشی', quantity: 1, unit: 'عدد', unitPrice: 200_000,
      discountPct: 0, vatPct: 0, lineTotal: 200_000 }],
  });
  const inventory = [] as InventoryItem[];
  const fifoLayers = [] as FifoCostLayer[];
  const result = applyInvoiceInventoryAndFifo({
    invoice: returned, inventory, fifoLayers, sourceInvoice: source, existingInvoices: [source],
  });
  assert.match(result.error ?? '', /همان مشتری/);
  assert.equal(result.nextInventory, inventory);
  assert.equal(result.nextFifoLayers, fifoLayers);
  assert.deepEqual(result.newMovements, []);
});


test('sale requires complete FIFO allocations before posting', () => {
  const invoice = purchaseInvoice({ invoiceType: 'sale', items: [{
    id: 'sale-line', sku: 'SKU-TEST', productName: 'کالای آزمایشی', quantity: 3,
    unit: 'عدد', unitPrice: 200_000, discountPct: 0, vatPct: 0, lineTotal: 600_000,
  }] });
  const inventory = [{
    id: 'inv-test', sku: 'SKU-TEST', name: 'کالای آزمایشی', warehouse: 'انبار مرکزی FIFO',
    qtyOnHand: 3, cartonCount: 0, fifoUnitCost: 100, totalValue: 300,
  }] as InventoryItem[];
  const layers = [{
    id: 'fifo-a', sku: 'SKU-TEST', productName: 'کالای آزمایشی', warehouse: 'انبار مرکزی FIFO',
    date: '1405/09/01', lotNumber: 'LOT-A', initialQty: 2, remainingQty: 2, unitCost: 100, sourceDoc: 'OPENING',
  }] as FifoCostLayer[];
  const rejected = applyInvoiceInventoryAndFifo({ invoice, inventory, fifoLayers: layers });
  assert.match(rejected.error ?? '', /FIFO/);
  assert.deepEqual(rejected.nextInventory, inventory);
  assert.deepEqual(rejected.nextFifoLayers, layers);
  assert.deepEqual(rejected.newMovements, []);
  assert.equal(layers[0].remainingQty, 2);
  const complete = [{ ...layers[0], initialQty: 3, remainingQty: 3 }];
  const posted = applyInvoiceInventoryAndFifo({ invoice, inventory, fifoLayers: complete });
  assert.equal(posted.error, undefined);
  assert.equal(posted.fifoConsumptions?.[0].quantity, 3);
  assert.equal(posted.fifoConsumptions?.[0].totalCost, 300);
});


test('sale return distinguishes missing, invalid and incomplete source FIFO records', () => {
  const source = purchaseInvoice({
    id: 'source-diagnostic', invoiceNumber: 'SALE-DIAGNOSTIC', invoiceType: 'sale', stockPosted: true,
    items: [{ id: 'source-line', sku: 'SKU-TEST', productName: 'کالای آزمایشی',
      quantity: 3, unit: 'عدد', unitPrice: 200, discountPct: 0, vatPct: 0, lineTotal: 600 }],
  });
  const returned = purchaseInvoice({
    invoiceType: 'sale_return', sourceInvoiceId: source.id, partyName: source.partyName,
    partyCode: source.partyCode, items: [{ ...source.items[0], id: 'return-line', sourceLineId: 'source-line', quantity: 1 }],
  });
  const inventory = [{ id: 'inv-test', sku: 'SKU-TEST', qtyOnHand: 0 }] as InventoryItem[];
  const allocation = { invoiceLineId: 'source-line', inventoryItemId: 'inv-test', sku: 'SKU-TEST',
    layerId: 'fifo-a', lotNumber: 'LOT-A', quantity: 2, unitCost: 100, totalCost: 200 };
  const check = (fifoConsumptions: InvoiceRecord['fifoConsumptions']) =>
    applyInvoiceInventoryAndFifo({ invoice: returned, inventory, fifoLayers: [], sourceInvoice: { ...source, fifoConsumptions } });
  assert.match(check(undefined).error ?? '', /هیچ سابقه/);
  assert.match(check([{ ...allocation, totalCost: Number.NaN }]).error ?? '', /نامعتبر/);
  const mismatch = check([allocation]);
  assert.match(mismatch.error ?? '', /برابر نیست/);
  assert.match(mismatch.error ?? '', /مقدار فروش: ۳، مجموع لایه‌ها: ۲/);
  assert.deepEqual(mismatch.nextInventory, inventory);
  assert.deepEqual(mismatch.newMovements, []);
});
