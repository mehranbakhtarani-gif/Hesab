import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyManualInventoryMovementAndFifo,
  buildAssetDisposalJournal,
  buildBankReconciliationAdjustmentJournal,
  buildCommissionSettlementJournal,
  buildDyeLotReworkJournal,
  buildFundTransferJournal,
  buildInstallmentReceiptJournal,
  buildInventoryVarianceJournal,
  buildInvoiceAutoJournal,
  buildMoadianBatchJson,
  buildPettyCashJournal,
  buildRecurringVoucherJournal,
  buildReversalJournalEntry,
  buildSubcontractFeeJournal,
  clearImportDossierToFifo,
  computeFiscalYearClosing,
  computeLive12MonthAnalytics,
  computeLiveCostCenterActuals,
  computeLiveFinancialRatios,
  computeLiveTrialBalance,
  computeOverviewMetrics,
  computeSmartRiskAlerts,
  executeBomProductionRun,
  hashOperatorPin,
  matchBankTransactionsToLedger,
  reconcileInventoryValuesFromFifo,
  restoreFifoReturnAllocations,
  runAccountingIntegrityAudit,
  seedInitialFifoLayers,
  upgradeLegacySingleLineJournals,
} from './accountingCore';
import {
  buildMessengerShareUrls,
  calculateInvoiceTotals,
  computeAgingBreakdown,
  getInvoiceDaysOverdue,
  DEFAULT_COMPANY_SETTINGS,
  filterAndSortInvoices,
  generateNextInvoiceNumber,
  INITIAL_ASSETS,
  INITIAL_BANK_TXS,
  INITIAL_CHEQUES,
  INITIAL_INVENTORY,
  INITIAL_INVOICES,
  INITIAL_JOURNAL_ENTRIES,
  matchesSearchQuery,
  normalizeIranianPhoneForWhatsApp,
  numberToPersianWords,
} from './accountingData';
import { INITIAL_BOM_FORMULAS, INITIAL_IMPORT_DOSSIERS, INITIAL_PARTIES } from './enterpriseEngines';
import { buildSelectedColumnsCsvData } from './exportUtils';
import { buildMonthlyJalaliCalendarGrid, shiftShamsiYearMonth } from './parityEngines';
import { InvoiceRecord } from '../types';

test('fuzzy Persian search normalizes Arabic characters, ZWNJ, and Persian digits', () => {
  assert.equal(matchesSearchQuery('مجتمع صنعتی کاوه ۴۱۲', 'کاوه 412'), true);
  assert.equal(matchesSearchQuery('پیش‌فاکتور فروش نخ', 'پيش فاكتور'), true);
  assert.equal(matchesSearchQuery('شركت نساجي زرين‌بافت', 'شرکت زرین بافت'), true);
  assert.equal(matchesSearchQuery('انبار مرکزی FIFO', 'گمرک شهید رجایی'), false);
});

test('numberToPersianWords converts IRR and IRT amounts accurately', () => {
  assert.equal(numberToPersianWords(0, 'IRR'), 'صفر ریال');
  assert.equal(numberToPersianWords(0, 'IRT'), 'صفر تومان');
  assert.equal(numberToPersianWords(85_000_000, 'IRR'), 'هشتاد و پنج میلیون ریال');
  assert.equal(numberToPersianWords(85_000_000, 'IRT'), 'هشت میلیون و پانصد هزار تومان');
  assert.equal(numberToPersianWords(-12_500, 'IRR'), 'منفی دوازده هزار و پانصد ریال');
});

test('calculateInvoiceTotals calculates discount, VAT 10%, and FX conversion cleanly', () => {
  const res = calculateInvoiceTotals({
    items: [
      { quantity: 100, unitPrice: 1_000_000, discountPct: 10, vatPct: 10 },
    ],
    invoiceDiscountPct: 0,
    vatRateOverridePct: 10,
    exchangeRate: 685_000,
  });
  assert.equal(res.subtotal, 100_000_000);
  assert.equal(res.discountAmount, 10_000_000);
  assert.equal(res.vatAmount, 9_000_000);
  assert.equal(res.grandTotal, 99_000_000);
  assert.ok(res.foreignAmount && Math.abs(res.foreignAmount - 144.53) < 0.05);
});

test('generateNextInvoiceNumber pads sequential invoice codes', () => {
  assert.equal(generateNextInvoiceNumber('INV-1404-', 418), 'INV-1404-0418');
  assert.equal(generateNextInvoiceNumber('F-', 5), 'F-0005');
});

test('filterAndSortInvoices handles type, FX, date range, and sorting', () => {
  const fxOnly = filterAndSortInvoices(INITIAL_INVOICES, {
    search: '',
    filterType: 'all',
    statusFilter: 'همه',
    onlyNeedsAction: false,
    onlyCreditOpen: false,
    onlyFx: true,
    agingBucket: 'all',
    dateFrom: '',
    dateTo: '',
    sortField: null,
    sortDir: 'desc',
  });
  assert.equal(fxOnly.length, 1);
  assert.equal(fxOnly[0].currencyCode, 'USD');

  const sortedAsc = filterAndSortInvoices(INITIAL_INVOICES, {
    search: '',
    filterType: 'all',
    statusFilter: 'همه',
    onlyNeedsAction: false,
    onlyCreditOpen: false,
    onlyFx: false,
    agingBucket: 'all',
    dateFrom: '',
    dateTo: '',
    sortField: 'grandTotal',
    sortDir: 'asc',
  });
  assert.ok(sortedAsc[0].amount <= sortedAsc[sortedAsc.length - 1].amount);
});

test('messenger share links normalize Iranian mobile numbers for WhatsApp and build all 4 platforms', () => {
  assert.equal(normalizeIranianPhoneForWhatsApp('۰۹۱۲-۳۸۴-۷۲۱۰'), '989123847210');
  const urls = buildMessengerShareUrls('سلام فاکتور شما', '۰۹۱۲۳۱۸۴۵۹۰');
  assert.ok(urls.whatsappUrl.startsWith('https://wa.me/989123184590?text='));
  assert.ok(urls.telegramUrl.startsWith('https://t.me/share/url?'));
  assert.ok(urls.baleUrl.startsWith('https://ble.ir/share/url?'));
  assert.ok(urls.rubikaUrl.startsWith('https://rubika.ir/share/url?'));
});

test('computeAgingBreakdown uses only the outstanding balance and excludes stale zero-balance invoices', () => {
  const original = INITIAL_INVOICES[0];
  const zeroBalanceButOpenStatus = {
    ...original,
    id: 'aging-zero-balance',
    status: 'ارسال شده' as const,
    paidAmount: original.amount,
    creditAmount: 0,
  };
  const partiallyPaid = {
    ...original,
    id: 'aging-partial-balance',
    status: 'ارسال شده' as const,
    paidAmount: original.amount - 25_000,
    creditAmount: 25_000,
  };

  const aging = computeAgingBreakdown([zeroBalanceButOpenStatus, partiallyPaid]);
  assert.equal(aging.reduce((sum, bucket) => sum + bucket.count, 0), 1);
  assert.equal(aging.reduce((sum, bucket) => sum + bucket.amount, 0), 25_000);
  assert.equal(aging.reduce((sum, bucket) => sum + bucket.percent, 0), 100);
});

test('shared invoice aging helper validates dates and clamps future due dates to zero', () => {
  assert.equal(getInvoiceDaysOverdue('۱۴۰۴/۰۱/۰۱', '۱۴۰۴/۰۲/۰۱'), 31);
  assert.equal(getInvoiceDaysOverdue('۱۴۰۴/۰۲/۰۲', '۱۴۰۴/۰۲/۰۱'), 0);
  assert.equal(getInvoiceDaysOverdue('۱۴۰۴/۱۲/۳۰', '۱۴۰۴/۰۲/۰۱'), null);
  assert.equal(getInvoiceDaysOverdue('۱۴۰۴/۰۱/۰۱', 'bad-date'), null);
});

test('computeAgingBreakdown derives aging from Jalali dueDate, not stale daysOverdue', () => {
  const base = INITIAL_INVOICES[0];
  const overdue31 = {
    ...base,
    id: 'aging-due-31',
    dueDate: '۱۴۰۴/۰۱/۰۱',
    daysOverdue: 0,
    creditAmount: 31_000,
  };
  const overdue30 = {
    ...base,
    id: 'aging-due-30',
    dueDate: '1404/01/02',
    daysOverdue: 999,
    creditAmount: 30_000,
  };
  const notDue = {
    ...base,
    id: 'aging-not-due',
    dueDate: '۱۴۰۴/۰۲/۰۲',
    daysOverdue: 999,
    creditAmount: 10_000,
  };
  const invalidDueDate = {
    ...base,
    id: 'aging-invalid-date',
    dueDate: '۱۴۰۴/۱۲/۳۰',
    daysOverdue: 999,
    creditAmount: 5_000,
  };

  const aging = computeAgingBreakdown(
    [overdue31, overdue30, notDue, invalidDueDate],
    '۱۴۰۴/۰۲/۰۱',
  );
  assert.equal(aging.find((bucket) => bucket.key === '31_60')?.count, 1);
  assert.equal(aging.find((bucket) => bucket.key === '31_60')?.amount, 31_000);
  assert.equal(aging.find((bucket) => bucket.key === '0_30')?.count, 2);
  assert.equal(aging.find((bucket) => bucket.key === '0_30')?.amount, 40_000);
  assert.equal(aging.reduce((sum, bucket) => sum + bucket.count, 0), 3);
});

test('computeAgingBreakdown excludes canceled invoices and invalid as-of dates without stale fallback', () => {
  const base = INITIAL_INVOICES[0];
  const canceled = {
    ...base,
    id: 'aging-canceled',
    status: 'ابطال‌شده' as const,
    creditAmount: 50_000,
    daysOverdue: 500,
  };
  const open = {
    ...base,
    id: 'aging-open-invalid-asof',
    creditAmount: 25_000,
    daysOverdue: 500,
  };
  const aging = computeAgingBreakdown([canceled, open], 'not-a-date');
  assert.equal(aging.reduce((sum, bucket) => sum + bucket.count, 0), 0);
  assert.equal(aging.reduce((sum, bucket) => sum + bucket.amount, 0), 0);
});

test('computeAgingBreakdown and CSV export builder return consistent rows', () => {
  const aging = computeAgingBreakdown(INITIAL_INVOICES);
  assert.equal(aging.length, 4);
  const totalOpenCount = aging.reduce((s, b) => s + b.count, 0);
  assert.equal(totalOpenCount, 5); // 6 invoices minus 1 settled

  const csv = buildSelectedColumnsCsvData(['شماره', 'توضیح'], [['1', '=SUM(A1)']]);
  assert.equal(csv.rowCount, 1);
  assert.ok(csv.csvText.includes("'=SUM(A1)"));
});

test('applyManualInventoryMovementAndFifo tracks FIFO layers oldest-first and buildInventoryVarianceJournal balances', () => {
  const baseItem = INITIAL_INVENTORY[0];
  const initialLayers = seedInitialFifoLayers([baseItem]);

  // Add a newer layer at a higher unit cost
  const inRes = applyManualInventoryMovementAndFifo({
    item: baseItem,
    type: 'ورود',
    qty: 100,
    unitCost: baseItem.fifoUnitCost + 50_000,
    referenceDoc: 'RCV-TEST-01',
    date: '۱۴۰۴/۱۰/۰۵',
    fifoLayers: initialLayers,
  });
  assert.equal(inRes.updatedItem.qtyOnHand, baseItem.qtyOnHand + 100);
  assert.equal(inRes.nextFifoLayers.length, initialLayers.length + 1);

  // Deduct part of oldest layer; FIFO must consume oldest unit cost first
  const outRes = applyManualInventoryMovementAndFifo({
    item: inRes.updatedItem,
    type: 'خروج',
    qty: 50,
    unitCost: inRes.updatedItem.fifoUnitCost,
    referenceDoc: 'STK-TEST-01',
    date: '۱۴۰۴/۱۰/۰۶',
    fifoLayers: inRes.nextFifoLayers,
  });
  assert.equal(outRes.updatedItem.qtyOnHand, baseItem.qtyOnHand + 50);
  assert.equal(outRes.totalValueDeltaIrr, 50 * initialLayers[0].unitCost);

  const surplusJournal = buildInventoryVarianceJournal({
    item: baseItem,
    direction: 'surplus',
    qty: 10,
    totalValueIrr: 3_500_000,
    docNumber: 'DOC-TEST-901',
    referenceDoc: 'STK-901',
  });
  assert.ok(surplusJournal);
  assert.equal(surplusJournal.debit, surplusJournal.credit);
  assert.equal(surplusJournal.lineItems?.[0].accountCode, '10501');
  assert.equal(surplusJournal.lineItems?.[1].accountCode, '60209');

  const shortageJournal = buildInventoryVarianceJournal({
    item: baseItem,
    direction: 'shortage',
    qty: 5,
    totalValueIrr: 1_750_000,
    docNumber: 'DOC-TEST-902',
    referenceDoc: 'STK-902',
  });
  assert.ok(shortageJournal);
  assert.equal(shortageJournal.debit, shortageJournal.credit);
  assert.equal(shortageJournal.lineItems?.[0].accountCode, '70204');
  assert.equal(shortageJournal.lineItems?.[1].accountCode, '10501');
});

test('manual warehouse transfer moves the complete FIFO stack without changing stock value', () => {
  const item = INITIAL_INVENTORY[0];
  const layers = seedInitialFifoLayers([item]);
  const beforeQty = layers.reduce((sum, layer) => sum + layer.remainingQty, 0);
  const beforeValue = layers.reduce((sum, layer) => sum + layer.remainingQty * layer.unitCost, 0);
  const destination = 'انبار مقصد تست';

  const result = applyManualInventoryMovementAndFifo({
    item,
    type: 'انتقال',
    qty: item.qtyOnHand,
    targetWarehouse: destination,
    unitCost: item.fifoUnitCost,
    referenceDoc: 'TRF-TEST-01',
    fifoLayers: layers,
  });

  assert.equal(result.updatedItem.warehouse, destination);
  assert.equal(result.updatedItem.qtyOnHand, item.qtyOnHand);
  assert.ok(result.nextFifoLayers.filter((layer) => layer.sku === item.sku && layer.remainingQty > 0)
    .every((layer) => layer.warehouse === destination));
  assert.equal(result.nextFifoLayers.reduce((sum, layer) => sum + layer.remainingQty, 0), beforeQty);
  assert.equal(result.nextFifoLayers.reduce((sum, layer) => sum + layer.remainingQty * layer.unitCost, 0), beforeValue);
  assert.equal(result.totalValueDeltaIrr, 0);
  assert.equal(result.movement.type, 'انتقال');

  assert.throws(() => applyManualInventoryMovementAndFifo({
    item,
    type: 'انتقال',
    qty: item.qtyOnHand - 1,
    targetWarehouse: destination,
    unitCost: item.fifoUnitCost,
    referenceDoc: 'TRF-TEST-PARTIAL',
    fifoLayers: layers,
  }));
  assert.throws(() => applyManualInventoryMovementAndFifo({
    item,
    type: 'انتقال',
    qty: item.qtyOnHand,
    targetWarehouse: item.warehouse,
    unitCost: item.fifoUnitCost,
    referenceDoc: 'TRF-TEST-SAME',
    fifoLayers: layers,
  }));
});

test('manual warehouse issue returns exact FIFO source-layer allocations', () => {
  const item = INITIAL_INVENTORY[0];
  const layers = seedInitialFifoLayers([item]);
  const qty = Math.min(7, item.qtyOnHand);
  const result = applyManualInventoryMovementAndFifo({
    item,
    type: 'خروج',
    qty,
    unitCost: item.fifoUnitCost,
    referenceDoc: 'ISSUE-FIFO-PROVENANCE-01',
    fifoLayers: layers,
  });

  assert.ok(result.fifoAllocations.length > 0);
  assert.ok(Math.abs(result.fifoAllocations.reduce((sum, allocation) => sum + allocation.qty, 0) - qty) < 1e-8);
  for (const allocation of result.fifoAllocations) {
    const sourceLayer = layers.find((layer) => layer.id === allocation.layerId);
    assert.ok(sourceLayer);
    assert.equal(allocation.unitCost, sourceLayer?.unitCost);
    assert.equal(allocation.warehouse, sourceLayer?.warehouse);
    assert.ok(allocation.qty > 0);
  }
  assert.equal(
    result.totalValueDeltaIrr,
    Math.round(result.fifoAllocations.reduce((sum, allocation) => sum + allocation.qty * allocation.unitCost, 0)),
  );
});

test('FIFO returns restore exact original layers and support multiple partial returns', () => {
  const item = INITIAL_INVENTORY[0];
  const layers = seedInitialFifoLayers([item]);
  const issued = applyManualInventoryMovementAndFifo({
    item, type: 'خروج', qty: Math.min(7, item.qtyOnHand),
    unitCost: item.fifoUnitCost, referenceDoc: 'RETURN-ISSUE-01', fifoLayers: layers,
  });
  const firstQty = Math.min(2, issued.fifoAllocations.reduce((sum, a) => sum + a.qty, 0));
  const first = restoreFifoReturnAllocations({
    fifoLayers: issued.nextFifoLayers, sku: item.sku, warehouse: item.warehouse,
    originalAllocations: issued.fifoAllocations, qty: firstQty,
  });
  assert.ok(Math.abs(first.returnAllocations.reduce((sum, a) => sum + a.qty, 0) - firstQty) < 1e-8);
  const secondQty = Math.min(3, issued.fifoAllocations.reduce((sum, a) => sum + a.qty, 0) - firstQty);
  const second = restoreFifoReturnAllocations({
    fifoLayers: first.nextFifoLayers, sku: item.sku, warehouse: item.warehouse,
    originalAllocations: issued.fifoAllocations, priorReturnAllocations: first.returnAllocations, qty: secondQty,
  });
  const allPrior = [...first.returnAllocations, ...second.returnAllocations];
  assert.ok(Math.abs(allPrior.reduce((sum, a) => sum + a.qty, 0) - firstQty - secondQty) < 1e-8);
  for (const allocation of allPrior) {
    const original = issued.fifoAllocations.find((a) => a.layerId === allocation.layerId);
    assert.equal(allocation.unitCost, original?.unitCost);
    assert.equal(allocation.warehouse, original?.warehouse);
  }
});

test('FIFO returns reject over-return, missing source layers, changed cost and warehouse mismatch', () => {
  const item = INITIAL_INVENTORY[0];
  const layers = seedInitialFifoLayers([item]);
  const issued = applyManualInventoryMovementAndFifo({
    item, type: 'خروج', qty: Math.min(7, item.qtyOnHand),
    unitCost: item.fifoUnitCost, referenceDoc: 'RETURN-ISSUE-02', fifoLayers: layers,
  });
  const totalIssued = issued.fifoAllocations.reduce((sum, a) => sum + a.qty, 0);
  assert.throws(() => restoreFifoReturnAllocations({
    fifoLayers: issued.nextFifoLayers, sku: item.sku, warehouse: item.warehouse,
    originalAllocations: issued.fifoAllocations, qty: totalIssued + 1,
  }));
  assert.throws(() => restoreFifoReturnAllocations({
    fifoLayers: issued.nextFifoLayers.filter((layer) => layer.id !== issued.fifoAllocations[0].layerId),
    sku: item.sku, warehouse: item.warehouse, originalAllocations: issued.fifoAllocations, qty: 1,
  }));
  const changedCost = issued.nextFifoLayers.map((layer) =>
    layer.id === issued.fifoAllocations[0].layerId ? { ...layer, unitCost: layer.unitCost + 1 } : layer
  );
  assert.throws(() => restoreFifoReturnAllocations({
    fifoLayers: changedCost, sku: item.sku, warehouse: item.warehouse,
    originalAllocations: issued.fifoAllocations, qty: 1,
  }));
  assert.throws(() => restoreFifoReturnAllocations({
    fifoLayers: issued.nextFifoLayers, sku: item.sku, warehouse: 'انبار دیگر',
    originalAllocations: issued.fifoAllocations, qty: 1,
  }));
});

test('FIFO returns reject duplicate source layer IDs instead of overwriting provenance', () => {
  const item = INITIAL_INVENTORY[0];
  const layers = seedInitialFifoLayers([item]);
  const issued = applyManualInventoryMovementAndFifo({
    item, type: 'خروج', qty: Math.min(7, item.qtyOnHand),
    unitCost: item.fifoUnitCost, referenceDoc: 'RETURN-DUPLICATE-LAYER-ID', fifoLayers: layers,
  });
  const sourceLayer = issued.nextFifoLayers.find((layer) => layer.id === issued.fifoAllocations[0].layerId);
  assert.ok(sourceLayer);
  assert.throws(() => restoreFifoReturnAllocations({
    fifoLayers: [...issued.nextFifoLayers, { ...sourceLayer! }],
    sku: item.sku,
    warehouse: item.warehouse,
    originalAllocations: issued.fifoAllocations,
    qty: 1,
  }), /شناسه لایه‌های FIFO/);
});

test('FIFO returns reject malformed persisted provenance without throwing runtime type errors', () => {
  const item = INITIAL_INVENTORY[0];
  const layers = seedInitialFifoLayers([item]);
  const issued = applyManualInventoryMovementAndFifo({
    item, type: 'خروج', qty: Math.min(7, item.qtyOnHand),
    unitCost: item.fifoUnitCost, referenceDoc: 'RETURN-MALFORMED-PROVENANCE', fifoLayers: layers,
  });
  const valid = {
    fifoLayers: issued.nextFifoLayers,
    sku: item.sku,
    warehouse: item.warehouse,
    originalAllocations: issued.fifoAllocations,
    qty: 1,
  };
  assert.throws(() => restoreFifoReturnAllocations({
    ...valid,
    originalAllocations: [null] as unknown as typeof issued.fifoAllocations,
  }), /تخصیص FIFO حواله اصلی نامعتبر/);
  assert.throws(() => restoreFifoReturnAllocations({
    ...valid,
    priorReturnAllocations: [null] as unknown as typeof issued.fifoAllocations,
  }), /سابقه مرجوعی قبلی ساختار معتبری ندارد/);
  assert.throws(() => restoreFifoReturnAllocations({
    ...valid,
    fifoLayers: [...issued.nextFifoLayers, null] as unknown as typeof issued.nextFifoLayers,
  }), /شناسه لایه‌های FIFO/);
  assert.throws(() => restoreFifoReturnAllocations({
    ...valid,
    originalAllocations: null as unknown as typeof issued.fifoAllocations,
  }), /ساختار اطلاعات FIFO/);
});

test('FIFO returns reject prior allocations with altered cost or warehouse provenance', () => {
  const item = INITIAL_INVENTORY[0];
  const layers = seedInitialFifoLayers([item]);
  const issued = applyManualInventoryMovementAndFifo({
    item, type: 'خروج', qty: Math.min(7, item.qtyOnHand),
    unitCost: item.fifoUnitCost, referenceDoc: 'RETURN-ISSUE-03', fifoLayers: layers,
  });
  const source = issued.fifoAllocations[0];
  for (const prior of [
    { ...source, unitCost: source.unitCost + 1 },
    { ...source, warehouse: 'انبار دیگر' },
  ]) {
    assert.throws(() => restoreFifoReturnAllocations({
      fifoLayers: issued.nextFifoLayers, sku: item.sku, warehouse: item.warehouse,
      originalAllocations: issued.fifoAllocations,
      priorReturnAllocations: [prior],
      qty: 1,
    }));
  }
  assert.throws(() => restoreFifoReturnAllocations({
    fifoLayers: issued.nextFifoLayers, sku: item.sku, warehouse: item.warehouse,
    originalAllocations: issued.fifoAllocations,
    priorReturnAllocations: [{ ...source, qty: source.qty + 1 }],
    qty: 1,
  }));
});

test('buildInvoiceAutoJournal and buildReversalJournalEntry produce balanced compound entries', () => {
  const multiLineInv: InvoiceRecord = {
    ...INITIAL_INVOICES[0],
    id: 'inv-multi-test',
    invoiceNumber: 'INV-1404-9901',
    invoiceType: 'sale',
    status: 'تایید شده',
    subtotal: 20_000_000,
    discountAmount: 1_000_000,
    vatAmount: 1_900_000,
    amount: 20_900_000,
    paidAmount: 5_000_000,
    creditAmount: 15_900_000,
    items: [
      {
        id: 'item-test-1',
        sku: INITIAL_INVENTORY[0].sku,
        productName: INITIAL_INVENTORY[0].name,
        quantity: 20,
        unit: 'کیلوگرم',
        unitPrice: 500_000,
        discountPct: 5,
        vatPct: 10,
        lineTotal: 10_450_000,
      },
      {
        id: 'item-test-2',
        sku: INITIAL_INVENTORY[1].sku,
        productName: INITIAL_INVENTORY[1].name,
        quantity: 20,
        unit: 'کیلوگرم',
        unitPrice: 500_000,
        discountPct: 5,
        vatPct: 10,
        lineTotal: 10_450_000,
      },
    ],
  };

  const journal = buildInvoiceAutoJournal({
    invoice: multiLineInv,
    docNumber: 'DOC-1404-9901',
    totalCogsIrr: 12_000_000,
  });
  assert.ok(journal);
  assert.equal(journal.debit, journal.credit);
  const sumDr = journal.lineItems?.reduce((s, l) => s + l.debit, 0) ?? 0;
  const sumCr = journal.lineItems?.reduce((s, l) => s + l.credit, 0) ?? 0;
  assert.equal(sumDr, sumCr);
  assert.ok(journal.lineItems?.some((l) => l.accountCode === '30401' && l.credit === 1_900_000));
  assert.ok(journal.lineItems?.some((l) => l.accountCode === '70101' && l.debit === 12_000_000));

  const reversed = buildReversalJournalEntry({
    original: journal,
    docNumber: 'DOC-1404-9902',
    reason: 'اصلاح تست',
  });
  assert.equal(reversed.debit, reversed.credit);
  assert.equal(reversed.reference, 'REV-DOC-1404-9901');
  assert.equal(reversed.lineItems?.length, journal.lineItems?.length);
  assert.equal(reversed.lineItems?.[0].debit, journal.lineItems?.[0].credit);
  assert.equal(reversed.lineItems?.[0].credit, journal.lineItems?.[0].debit);
});

test('computeFiscalYearClosing closes 6*/7* accounts into 50102 and balances opening voucher', () => {
  const closing = computeFiscalYearClosing({
    journals: INITIAL_JOURNAL_ENTRIES,
    company: DEFAULT_COMPANY_SETTINGS,
    nextFiscalYear: '۱۴۰۵',
    closingDocNumber: 'CLOSE-1404-9999',
    openingDocNumber: 'OPEN-1405-0001',
  });
  assert.ok(closing.summary.tempAccountsClosed > 0);
  assert.equal(closing.closingTempVoucher.debit, closing.closingTempVoucher.credit);
  assert.equal(closing.openingNextYearVoucher.debit, closing.openingNextYearVoucher.credit);
  assert.ok(
    closing.closingTempVoucher.lineItems?.some((l) => l.accountCode === '50102')
  );
});

test('buildMoadianBatchJson validates multi-line packets and includes body items', () => {
  const validSale: InvoiceRecord = {
    ...INITIAL_INVOICES[0],
    invoiceType: 'sale',
    partyNationalId: '10101234567',
    items: [
      {
        id: 'moadian-test-1',
        sku: 'YRN-POY-150',
        productName: 'نخ پلی‌استر ۱۵۰',
        quantity: 100,
        unit: 'کیلوگرم',
        unitPrice: 400_000,
        discountPct: 0,
        vatPct: 10,
        lineTotal: 44_000_000,
      },
      {
        id: 'moadian-test-2',
        sku: 'YRN-DTY-300',
        productName: 'نخ DTY ۳۰۰',
        quantity: 50,
        unit: 'کیلوگرم',
        unitPrice: 500_000,
        discountPct: 0,
        vatPct: 10,
        lineTotal: 27_500_000,
      },
    ],
  };
  const batch = buildMoadianBatchJson([validSale], DEFAULT_COMPANY_SETTINGS, INITIAL_PARTIES);
  assert.equal(batch.validInvoices.length, 1);
  assert.equal(batch.rejected.length, 0);
  const parsed = JSON.parse(batch.jsonText) as { packets: Array<{ body: unknown[] }> };
  assert.equal(parsed.packets.length, 1);
  assert.equal(parsed.packets[0].body.length, 2);
});

test('computeOverviewMetrics and Jalali monthly calendar grid compute accurate live data', () => {
  const overview = computeOverviewMetrics({
    journals: INITIAL_JOURNAL_ENTRIES,
    invoices: INITIAL_INVOICES,
    cheques: INITIAL_CHEQUES,
    bankTxs: INITIAL_BANK_TXS,
    inventory: INITIAL_INVENTORY,
    assets: INITIAL_ASSETS,
    currencyUnit: 'IRR',
  });
  assert.equal(overview.totalJournalsCount, INITIAL_JOURNAL_ENTRIES.length);
  assert.equal(overview.isTrialBalanced, true);
  assert.equal(overview.liquidity7Days.length, 7);
  assert.equal(overview.sixMonthTurnover.length, 6);
  assert.ok(overview.dueDateHeatmap.days.length >= 29);

  // 1404/10/01 = Dec 22, 2025 = Monday (دوشنبه -> index 2 in شنبه=0, یکشنبه=1, دوشنبه=2)
  const gridDey = buildMonthlyJalaliCalendarGrid('1404/10', INITIAL_CHEQUES, INITIAL_INVOICES);
  assert.equal(gridDey.startWeekdayOffset, 2);
  assert.equal(gridDey.daysInMonth, 30);

  // Leap year check: 1403/12 has 30 days, 1404/12 has 29 days
  assert.equal(buildMonthlyJalaliCalendarGrid('1403/12', []).daysInMonth, 30);
  assert.equal(buildMonthlyJalaliCalendarGrid('1404/12', []).daysInMonth, 29);

  // Year boundary shifts
  assert.equal(shiftShamsiYearMonth('1404/12', 1), '1405/01');
  assert.equal(shiftShamsiYearMonth('1404/01', -1), '1403/12');
});

test('smart bank reconciliation matches ledger rows and builds balanced adjustment journals', () => {
  const matches = matchBankTransactionsToLedger({
    bankTxs: INITIAL_BANK_TXS,
    journals: INITIAL_JOURNAL_ENTRIES,
    cheques: INITIAL_CHEQUES,
  });
  assert.ok(Object.keys(matches).length > 0);
  const feeJournal = buildBankReconciliationAdjustmentJournal({
    tx: {
      id: 'bt-test-fee',
      bankName: 'بانک ملت — جاری',
      date: '1404/10/10',
      description: 'کارمزد انتقال پایا',
      amount: 150_000,
      type: 'برداشت',
      reconciled: false,
    },
    adjustmentKind: 'bank_fee',
    docNumber: 'DOC-1404-9801',
  });
  assert.equal(feeJournal.debit, 150_000);
  assert.equal(feeJournal.credit, 150_000);
  assert.equal(feeJournal.lineItems?.[0].accountCode, '70405');
  assert.equal(feeJournal.lineItems?.[1].accountCode, '10201');
});

test('clearImportDossierToFifo computes landed cost, creates FIFO layer, and posts balanced compound journal', () => {
  const dossier = INITIAL_IMPORT_DOSSIERS[0];
  const initialLayers = seedInitialFifoLayers(INITIAL_INVENTORY);
  const res = clearImportDossierToFifo({
    dossier,
    exchangeRateIrr: 685_000,
    freightIrr: 120_000_000,
    targetWarehouse: 'انبار مرکزی تهران',
    sku: 'IMP-TEST-01',
    productName: 'ماده اولیه وارداتی تست',
    unit: 'کیلوگرم',
    qty: 1000,
    inventory: INITIAL_INVENTORY,
    fifoLayers: initialLayers,
    docNumber: 'DOC-1404-9802',
    date: '1404/10/12',
  });
  const expectedLanded =
    Math.round(dossier.foreignTotal * 685_000) +
    Math.round(dossier.customsDutyIrr) +
    120_000_000;
  assert.equal(res.landedCostIrr, expectedLanded);
  assert.equal(res.unitLandedCostIrr, Math.round(expectedLanded / 1000));
  assert.equal(res.updatedDossier.status, 'ترخیص شده');
  assert.equal(res.nextFifoLayers.length, initialLayers.length + 1);
  assert.equal(res.journal.debit, res.journal.credit);
  assert.equal(res.journal.debit, expectedLanded);
});

test('executeBomProductionRun consumes FIFO raw stock, adds finished layer, and balances production journal', () => {
  const formula = INITIAL_BOM_FORMULAS[0];
  const initialLayers = seedInitialFifoLayers(INITIAL_INVENTORY);
  const res = executeBomProductionRun({
    formula,
    batches: 2,
    targetWarehouse: 'انبار مرکزی تهران',
    inventory: INITIAL_INVENTORY,
    fifoLayers: initialLayers,
    docNumber: 'DOC-1404-9803',
    date: '1404/10/14',
  });
  assert.ok(res.goodOutputQty > 0);
  assert.ok(res.rawCostIrr > 0);
  assert.equal(res.finishedValueIrr + res.wasteCostIrr, res.rawCostIrr);
  assert.equal(res.journal.debit, res.journal.credit);
  assert.ok(res.movements.length >= 2);
});

test('buildInstallmentReceiptJournal produces balanced AR receipt entry', () => {
  const j = buildInstallmentReceiptJournal({
    contractNumber: 'INS-1404-001',
    customerName: 'شرکت آزمایشی',
    installmentAmountIrr: 45_000_000,
    installmentIndex: 2,
    docNumber: 'DOC-1404-9804',
  });
  assert.equal(j.debit, 45_000_000);
  assert.equal(j.credit, 45_000_000);
  assert.equal(j.lineItems?.[0].accountCode, '10201');
  assert.equal(j.lineItems?.[1].accountCode, '10401');
});

test('computeLiveTrialBalance date filter, financial ratios, and 12-month analytics stay consistent', () => {
  const fullTrial = computeLiveTrialBalance(INITIAL_JOURNAL_ENTRIES, { includeDrafts: true });
  const ratios = computeLiveFinancialRatios(fullTrial);
  assert.ok(ratios.currentRatio >= 0);
  assert.ok(ratios.totalRevenueIrr >= 0);

  const narrowTrial = computeLiveTrialBalance(INITIAL_JOURNAL_ENTRIES, {
    includeDrafts: false,
    dateFrom: '1404/09/01',
    dateTo: '1404/09/15',
  });
  assert.ok(Array.isArray(narrowTrial));

  const analytics = computeLive12MonthAnalytics({
    journals: INITIAL_JOURNAL_ENTRIES,
    invoices: INITIAL_INVOICES,
    includeDrafts: true,
    dateFrom: '1404/01/01',
    dateTo: '1404/06/31',
  });
  assert.equal(analytics.length, 12);
  // Months 7-12 must be zeroed out by the narrow date range filter
  assert.equal(analytics[6].revenue, 0);
  assert.equal(analytics[11].debit, 0);
});

test('double-entry operational builders (transfer, petty cash, recurring, dye rework) produce balanced 2-line entries', () => {
  const tr = buildFundTransferJournal({
    fromAccountName: 'بانک ملت',
    toAccountName: 'صندوق مرکزی',
    amountIrr: 15_000_000,
    docNumber: 'DOC-1404-9701',
  });
  assert.equal(tr.debit, tr.credit);
  assert.equal(tr.lineItems?.length, 2);

  const pcSpend = buildPettyCashJournal({
    fundTitle: 'تنخواه مرکزی',
    deltaIrr: -2_500_000,
    reason: 'خرید ملزومات اداری',
    docNumber: 'DOC-1404-9702',
  });
  assert.equal(pcSpend.debit, pcSpend.credit);
  assert.equal(pcSpend.lineItems?.length, 2);
  assert.equal(pcSpend.lineItems?.[1].accountCode, '10102');

  const rec = buildRecurringVoucherJournal({
    title: 'اجاره ماهانه',
    accountCode: '70401',
    accountName: 'هزینه اجاره',
    amountIrr: 40_000_000,
    costCenter: 'ستاد مرکزی',
    docNumber: 'DOC-1404-9703',
  });
  assert.equal(rec.debit, rec.credit);
  assert.equal(rec.lineItems?.length, 2);

  const dye = buildDyeLotReworkJournal({
    lotCode: 'DL-TEST-1',
    shadeName: 'سرمه‌ای',
    productName: 'نخ پلی‌استر',
    weightKg: 300,
    reworkCostIrr: 9_000_000,
    docNumber: 'DOC-1404-9704',
  });
  assert.equal(dye.debit, dye.credit);
  assert.equal(dye.lineItems?.[0].accountCode, '70204');
});

test('integrity audit detects single-line journals & FIFO drift and safe auto-repair fixes them', async () => {
  const baseLayers = seedInitialFifoLayers(INITIAL_INVENTORY);
  const brokenInv = INITIAL_INVENTORY.map((it, idx) =>
    idx === 0 ? { ...it, totalValue: it.totalValue + 50_000_000 } : it
  );
  const legacyJournal = {
    id: 'j-legacy-1',
    docNumber: 'DOC-LEGACY-1',
    date: '1404/10/01',
    description: 'سند قدیمی تک‌خطی',
    accountCode: '70401',
    accountName: 'هزینه عمومی',
    debit: 5_000_000,
    credit: 5_000_000,
    status: 'قطعی' as const,
  };
  const audit = runAccountingIntegrityAudit({
    journals: [legacyJournal, ...INITIAL_JOURNAL_ENTRIES],
    invoices: INITIAL_INVOICES,
    inventory: brokenInv,
    fifoLayers: baseLayers,
    cheques: INITIAL_CHEQUES,
    bankTxs: INITIAL_BANK_TXS,
    parties: INITIAL_PARTIES,
  });
  assert.ok(audit.singleLineJournalIds.includes('j-legacy-1'));
  assert.ok(audit.fifoMismatchSkus.includes(INITIAL_INVENTORY[0].sku));
  assert.ok(audit.scorePct >= 0 && audit.scorePct <= 100);

  const upgraded = upgradeLegacySingleLineJournals([legacyJournal]);
  assert.equal(upgraded.upgradedCount, 1);
  assert.equal(upgraded.nextJournals[0].lineItems?.length, 2);

  const synced = reconcileInventoryValuesFromFifo(brokenInv, baseLayers);
  assert.ok(synced.repairedCount >= 1);

  const alerts = computeSmartRiskAlerts({
    cheques: INITIAL_CHEQUES,
    inventory: INITIAL_INVENTORY,
    invoices: INITIAL_INVOICES,
    parties: INITIAL_PARTIES,
    bankTxs: INITIAL_BANK_TXS,
  });
  assert.ok(Array.isArray(alerts));

  const h1 = await hashOperatorPin('1234');
  const h2 = await hashOperatorPin('1234');
  assert.equal(h1, h2);
  assert.notEqual(h1, '1234');
});

test('buildCommissionSettlementJournal and buildSubcontractFeeJournal produce balanced double-entry journals', () => {
  const comm = buildCommissionSettlementJournal({
    brokerName: 'آقای رضایی (کارگزار)',
    amountIrr: 12_500_000,
    ratePct: 2,
    docNumber: 'DOC-1404-9950',
  });
  assert.equal(comm.debit, 12_500_000);
  assert.equal(comm.credit, 12_500_000);
  assert.equal(comm.lineItems?.length, 2);
  assert.equal(comm.lineItems?.[0].accountCode, '70403');
  assert.equal(comm.lineItems?.[1].accountCode, '10201');

  const sub = buildSubcontractFeeJournal({
    job: {
      orderNumber: 'SUB-1404-099',
      contractorName: 'رنگرزی سپهر',
      processType: 'رنگرزی',
      outputWeightKg: 480,
      wagePerKgIrr: 150_000,
    },
    docNumber: 'DOC-1404-9951',
  });
  assert.equal(sub.debit, 480 * 150_000);
  assert.equal(sub.credit, 480 * 150_000);
  assert.equal(sub.lineItems?.length, 2);
  assert.equal(sub.lineItems?.[0].accountCode, '70203');
  assert.equal(sub.lineItems?.[1].accountCode, '30101');
});

test('computeLiveCostCenterActuals aggregates 7* journal lines and calculates variance', () => {
  const centers = [
    { id: 'cc-test-1', code: 'CC-901', name: 'سالن تولید آزمایشی', monthlyBudgetIrr: 100_000_000, actualExpenseIrr: 10_000_000 },
  ];
  const actuals = computeLiveCostCenterActuals(centers, [
    {
      id: 'j-cc-1',
      docNumber: 'DOC-CC-1',
      date: '1404/10/01',
      description: 'برق سالن تولید',
      accountCode: '70201',
      accountName: 'هزینه برق',
      costCenter: 'سالن تولید آزمایشی',
      debit: 60_000_000,
      credit: 60_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '70201', accountName: 'هزینه برق', description: 'برق', debit: 60_000_000, credit: 0 },
        { accountCode: '10201', accountName: 'بانک', description: 'پرداخت', debit: 0, credit: 60_000_000 },
      ],
    },
    {
      id: 'j-cc-2',
      docNumber: 'DOC-CC-2',
      date: '1404/10/02',
      description: 'تعمیر و برگشت هزینه',
      accountCode: '70202',
      accountName: 'تعمیر و نگهداری',
      costCenter: 'CC-901',
      debit: 70_000_000,
      credit: 70_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '70202', accountName: 'تعمیر و نگهداری', description: 'تعمیر', debit: 70_000_000, credit: 0 },
        { accountCode: '70202', accountName: 'تعمیر و نگهداری', description: 'برگشت', debit: 0, credit: 10_000_000 },
        { accountCode: '10201', accountName: 'بانک', description: 'پرداخت', debit: 0, credit: 60_000_000 },
      ],
    },
  ]);

  assert.equal(actuals['cc-test-1'].journalCount, 2);
  assert.equal(actuals['cc-test-1'].liveExpenseIrr, 120_000_000);
  assert.equal(actuals['cc-test-1'].variancePct, 20);
});

test('buildAssetDisposalJournal produces balanced entries for sale gain, sale loss, and scrap', () => {
  const baseAsset = {
    id: 'ast-test-1',
    code: 'AST-901',
    name: 'دستگاه بافندگی تست',
    cost: 100_000_000,
    accumulatedDepreciation: 40_000_000,
  };

  // Sale with gain: proceeds 75M > bookValue 60M => gain 15M (Cr 60208)
  const saleGain = buildAssetDisposalJournal({
    asset: baseAsset,
    disposalKind: 'sale',
    proceedsIrr: 75_000_000,
    docNumber: 'DOC-DISP-1',
  });
  assert.equal(saleGain.bookValueIrr, 60_000_000);
  assert.equal(saleGain.gainLossIrr, 15_000_000);
  assert.equal(saleGain.journal.debit, saleGain.journal.credit);
  assert.equal(saleGain.journal.debit, 115_000_000);
  assert.ok(saleGain.journal.lineItems?.some((l) => l.accountCode === '60208' && l.credit === 15_000_000));
  assert.ok(saleGain.journal.lineItems?.some((l) => l.accountCode === '10201' && l.debit === 75_000_000));

  // Sale with loss: proceeds 45M < bookValue 60M => loss 15M (Dr 70408)
  const saleLoss = buildAssetDisposalJournal({
    asset: baseAsset,
    disposalKind: 'sale',
    proceedsIrr: 45_000_000,
    docNumber: 'DOC-DISP-2',
  });
  assert.equal(saleLoss.gainLossIrr, -15_000_000);
  assert.equal(saleLoss.journal.debit, saleLoss.journal.credit);
  assert.equal(saleLoss.journal.debit, 100_000_000);
  assert.ok(saleLoss.journal.lineItems?.some((l) => l.accountCode === '70408' && l.debit === 15_000_000));

  // Scrap: proceeds 0 => loss 60M (Dr 20199 40M + Dr 70408 60M vs Cr 10601 100M)
  const scrap = buildAssetDisposalJournal({
    asset: baseAsset,
    disposalKind: 'scrap',
    proceedsIrr: 999_999,
    docNumber: 'DOC-DISP-3',
  });
  assert.equal(scrap.gainLossIrr, -60_000_000);
  assert.equal(scrap.journal.debit, scrap.journal.credit);
  assert.equal(scrap.journal.debit, 100_000_000);
  assert.ok(scrap.journal.lineItems?.some((l) => l.accountCode === '20199' && l.debit === 40_000_000));
  assert.ok(scrap.journal.lineItems?.some((l) => l.accountCode === '70408' && l.debit === 60_000_000));
  assert.ok(scrap.journal.lineItems?.some((l) => l.accountCode === '10601' && l.credit === 100_000_000));
});
