import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyManualInventoryMovementAndFifo,
  buildInventoryVarianceJournal,
  buildInvoiceAutoJournal,
  buildMoadianBatchJson,
  buildReversalJournalEntry,
  computeFiscalYearClosing,
  computeOverviewMetrics,
  seedInitialFifoLayers,
} from './accountingCore';
import {
  buildMessengerShareUrls,
  calculateInvoiceTotals,
  computeAgingBreakdown,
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
import { INITIAL_PARTIES } from './enterpriseEngines';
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

