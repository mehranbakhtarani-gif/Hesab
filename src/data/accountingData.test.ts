import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMessengerShareUrls,
  calculateInvoiceTotals,
  computeAgingBreakdown,
  filterAndSortInvoices,
  generateNextInvoiceNumber,
  INITIAL_INVOICES,
  matchesSearchQuery,
  normalizeIranianPhoneForWhatsApp,
  numberToPersianWords,
} from './accountingData';
import { buildSelectedColumnsCsvData } from './exportUtils';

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
