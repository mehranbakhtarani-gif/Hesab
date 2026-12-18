import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMessengerShareUrls,
  getJournalMutationPermissions,
  getInvoiceMutationPermissions,
  buildTrialBalanceRows,
  getUnmappedTrialBalanceLines,
  buildAccountLedgerRows,
  getUnbalancedJournalDocuments,
  calculateInvoiceTotals,
  computeAgingBreakdown,
  computeInvoiceMaturitySummary,
  getInvoiceDaysOverdue,
  computeJournalOverviewMetrics,
  filterAndSortInvoices,
  generateNextInvoiceNumber,
  INITIAL_INVOICES,
  RBAC_ROLE_PRESETS,
  matchesSearchQuery,
  normalizeIranianPhoneForWhatsApp,
  normalizeDigitsToAscii,
  numberToPersianWords,
} from './accountingData';
import { buildSelectedColumnsCsvData } from './exportUtils';
import { buildInvoiceFifoPostingPlan, consumeFifoStock, getFifoLayers, planFifoWarehouseTransfer, receiveFifoStock } from './fifoInventory';
import { buildInventoryAvailability, validateSaleInvoiceAvailability } from './inventoryAvailability';
import { AccountNode, InventoryItem, InvoiceRecord, JournalEntry } from '../types';
import { calculateBalanceSheetEquation } from './periodClose';
import { hasRbacPermission } from './authorization';


test('invoice maturity derives age from Jalali due date and ignores stale stored age', () => {
  const base = INITIAL_INVOICES.find((invoice) => invoice.invoiceType === 'sale' && invoice.status !== 'پیش‌نویس');
  assert.ok(base);
  const overdue = { ...base, id: 'jalali-overdue', dueDate: '۱۴۰۴/۱۰/۰۱', daysOverdue: 999, creditAmount: 1250, status: 'تایید شده' as const };
  const future = { ...base, id: 'jalali-future', dueDate: '۱۴۰۴/۱۰/۲۰', daysOverdue: 999, creditAmount: 750, status: 'تایید شده' as const };
  assert.equal(getInvoiceDaysOverdue(overdue, '۱۴۰۴/۱۰/۱۱'), 10);
  assert.equal(getInvoiceDaysOverdue(future, '۱۴۰۴/۱۰/۱۱'), 0);
  const summary = computeInvoiceMaturitySummary([overdue, future], '۱۴۰۴/۱۰/۱۱');
  assert.equal(summary.receivableAmount, 2000);
  assert.equal(summary.receivablesByAge.find((bucket) => bucket.key === '0_30')?.amount, 2000);
});

test('default RBAC role presets follow least-privilege expectations', () => {
  assert.equal(RBAC_ROLE_PRESETS.chief_accountant.canCreateVoucher, true);
  assert.equal(RBAC_ROLE_PRESETS.chief_accountant.canFinalizeVoucher, true);
  assert.equal(RBAC_ROLE_PRESETS.chief_accountant.canDeleteRecords, false);

  assert.equal(RBAC_ROLE_PRESETS.cfo.canDeleteRecords, true);
  assert.equal(RBAC_ROLE_PRESETS.cfo.canManageSettings, true);

  assert.equal(RBAC_ROLE_PRESETS.warehouse.canIssueInvoice, true);
  assert.equal(RBAC_ROLE_PRESETS.warehouse.canEditInventory, true);
  assert.equal(RBAC_ROLE_PRESETS.warehouse.canCreateVoucher, false);
  assert.equal(RBAC_ROLE_PRESETS.warehouse.canFinalizeVoucher, false);
  assert.equal(RBAC_ROLE_PRESETS.warehouse.canManageTreasury, false);
  assert.equal(RBAC_ROLE_PRESETS.warehouse.canManageSettings, false);
  assert.equal(RBAC_ROLE_PRESETS.warehouse.canDeleteRecords, false);

  for (const permission of Object.values(RBAC_ROLE_PRESETS.auditor)) {
    assert.equal(permission, false, 'auditor must be read-only by default');
  }
});

test('RBAC permission checks fail closed for absent or incomplete grants', () => {
  assert.equal(hasRbacPermission(undefined, 'canCreateVoucher'), false);
  assert.equal(hasRbacPermission(null, 'canManageSettings'), false);
  assert.equal(hasRbacPermission({}, 'canIssueInvoice'), false);
  assert.equal(hasRbacPermission({ canEditInventory: true }, 'canEditInventory'), true);
  assert.equal(hasRbacPermission({ canEditInventory: true }, 'canManageTreasury'), false);
});

test('journal collection mutations require every permission involved in a batch', () => {
  const draft: JournalEntry = {
    id: 'draft-1', docNumber: 'D-1', date: '1405/01/01', description: 'draft',
    accountCode: '101', accountName: 'Cash', debit: 10, credit: 10, status: 'پیش‌نویس',
  };
  const posted = { ...draft, status: 'قطعی' as const };
  assert.deepEqual(getJournalMutationPermissions([], [draft]), ['canCreateVoucher']);
  assert.deepEqual(getJournalMutationPermissions([draft], [posted]), ['canFinalizeVoucher']);
  assert.deepEqual(getJournalMutationPermissions([posted], [{ ...posted, description: 'edited' }]), ['canFinalizeVoucher']);
  assert.deepEqual(getJournalMutationPermissions([posted], []), ['canDeleteRecords']);
  assert.deepEqual(getJournalMutationPermissions([posted], [posted]), []);
  assert.deepEqual(getJournalMutationPermissions([posted], [{ ...posted, description: 'changed' }, { ...draft, id: 'draft-2' }]), ['canFinalizeVoucher', 'canCreateVoucher']);
});

test('invoice collection mutations distinguish issue/edit from delete', () => {
  const invoice = INITIAL_INVOICES[0];
  assert.ok(invoice);
  assert.deepEqual(getInvoiceMutationPermissions([], [invoice]), ['canIssueInvoice']);
  assert.deepEqual(getInvoiceMutationPermissions([invoice], [{ ...invoice, partyName: invoice.partyName + 'X' }]), ['canIssueInvoice']);
  assert.deepEqual(getInvoiceMutationPermissions([invoice], []), ['canDeleteRecords']);
  assert.deepEqual(getInvoiceMutationPermissions([invoice], [invoice]), []);
  assert.deepEqual(getInvoiceMutationPermissions([invoice], [{ ...invoice, partyName: 'updated' }, ...INITIAL_INVOICES.slice(1)]), ['canIssueInvoice']);
});

test('account ledger uses detail line amounts and respects draft and date filters', () => {
  const journals: JournalEntry[] = [
    {
      id: 'posted', docNumber: 'JV-10', date: '1405/01/10', description: 'سند قطعی',
      accountCode: '10101', accountName: 'صندوق', debit: 900, credit: 0, status: 'قطعی',
      lineItems: [
        { accountCode: '1010101', accountName: 'صندوق شعبه یک', description: 'دریافت شعبه', debit: 120, credit: 0 },
        { accountCode: '40101', accountName: 'درآمد', description: 'درآمد', debit: 0, credit: 120 },
      ],
    },
    {
      id: 'draft', docNumber: 'JV-11', date: '1405/01/11', description: 'پیش‌نویس',
      accountCode: '1010101', accountName: 'صندوق شعبه یک', debit: 70, credit: 0, status: 'پیش‌نویس',
    },
  ];
  const postedRows = buildAccountLedgerRows(journals, '10101', false, '1405/01/01', '1405/01/10');
  assert.equal(postedRows.length, 1);
  assert.equal(postedRows[0].debit, 120);
  assert.equal(postedRows[0].credit, 0);
  assert.equal(postedRows[0].docNumber, 'JV-10');
  assert.equal(buildAccountLedgerRows(journals, '10101', false, '1405/01/01', '1405/01/09').length, 0);
  assert.equal(buildAccountLedgerRows(journals, '10101', true).length, 2);
});

test('journal balance diagnostic aggregates all lines per document and excludes drafts by default', () => {
  const journals: JournalEntry[] = [
    {
      id: 'balanced-a', docNumber: 'JV-1', date: '1405/01/01', description: 'سند متوازن',
      accountCode: '101', accountName: 'نقد', debit: 100, credit: 0, status: 'قطعی',
      lineItems: [
        { accountCode: '101', accountName: 'نقد', description: 'دریافت', debit: 100, credit: 0 },
        { accountCode: '401', accountName: 'درآمد', description: 'درآمد', debit: 0, credit: 100 },
      ],
    },
    {
      id: 'unbalanced-a', docNumber: 'JV-2', date: '1405/01/02', description: 'سند نامتوازن',
      accountCode: '101', accountName: 'نقد', debit: 200, credit: 0, status: 'قطعی',
      lineItems: [
        { accountCode: '101', accountName: 'نقد', description: 'دریافت', debit: 200, credit: 0 },
        { accountCode: '401', accountName: 'درآمد', description: 'درآمد', debit: 0, credit: 150 },
      ],
    },
    {
      id: 'draft-a', docNumber: 'JV-3', date: '1405/01/03', description: 'پیش‌نویس',
      accountCode: '101', accountName: 'نقد', debit: 50, credit: 0, status: 'پیش‌نویس',
    },
  ];
  const postedOnly = getUnbalancedJournalDocuments(journals, false);
  assert.equal(postedOnly.length, 1);
  assert.equal(postedOnly[0].docNumber, 'JV-2');
  assert.equal(postedOnly[0].debitTotal, 200);
  assert.equal(postedOnly[0].creditTotal, 150);
  assert.equal(postedOnly[0].difference, 50);
  assert.equal(getUnbalancedJournalDocuments(journals, true).length, 2);
});

test('trial balance diagnostics include unbalanced documents before the selected period', () => {
  const journals: JournalEntry[] = [{
    id: 'prior-unbalanced', docNumber: 'PRIOR-UNBAL', date: '1405/01/15', description: 'سند نامتوازن قبل از بازه',
    accountCode: '101', accountName: 'نقد', debit: 100, credit: 0, status: 'قطعی',
  }];
  const result = getUnbalancedJournalDocuments(journals, false, '1405/02/01', '1405/02/28');
  assert.equal(result.length, 1);
  assert.equal(result[0].docNumber, 'PRIOR-UNBAL');
});

test('journal balance diagnostic flags negative, non-finite, and dual-sided line amounts', () => {
  const journals: JournalEntry[] = [
    {
      id: 'invalid-a', docNumber: 'JV-4', date: '1405/01/04', description: 'مبلغ منفی',
      accountCode: '101', accountName: 'نقد', debit: -10, credit: 0, status: 'قطعی',
    },
    {
      id: 'invalid-b', docNumber: 'JV-5', date: '1405/01/05', description: 'هر دو سمت',
      accountCode: '101', accountName: 'نقد', debit: 10, credit: 5, status: 'قطعی',
    },
  ];
  const result = getUnbalancedJournalDocuments(journals, false);
  assert.equal(result.length, 2);
  assert.equal(result.reduce((sum, document) => sum + document.invalidAmountCount, 0), 2);
});

test('fuzzy Persian search normalizes Arabic characters, ZWNJ, and Persian digits', () => {
  assert.equal(matchesSearchQuery('مجتمع صنعتی کاوه ۴۱۲', 'کاوه 412'), true);
  assert.equal(matchesSearchQuery('پیش‌فاکتور فروش نخ', 'پيش فاكتور'), true);
  assert.equal(matchesSearchQuery('شركت نساجي زرين‌بافت', 'شرکت زرین بافت'), true);
  assert.equal(matchesSearchQuery('انبار مرکزی FIFO', 'گمرک شهید رجایی'), false);
});

test('balance sheet equation includes posted balances and current-year result, excluding drafts', () => {
  const accounts: AccountNode[] = [
    { code: '1', title: 'دارایی', level: 'group', group: 'دارایی', normalSide: 'بد' },
    { code: '2', title: 'بدهی', level: 'group', group: 'بدهی', normalSide: 'بس' },
    { code: '3', title: 'سرمایه', level: 'group', group: 'سرمایه', normalSide: 'بس' },
    { code: '4', title: 'درآمد', level: 'group', group: 'درآمد', normalSide: 'بس' },
    { code: '5', title: 'هزینه', level: 'group', group: 'هزینه', normalSide: 'بد' },
  ];
  const journals: JournalEntry[] = [
    { id: 'a', docNumber: '1', date: '1405/01/01', description: 'دارایی', accountCode: '101', accountName: 'نقد', debit: 100, credit: 0, status: 'قطعی' },
    { id: 'l', docNumber: '1', date: '1405/01/01', description: 'بدهی', accountCode: '201', accountName: 'بدهی', debit: 0, credit: 30, status: 'قطعی' },
    { id: 'e', docNumber: '1', date: '1405/01/01', description: 'سرمایه', accountCode: '301', accountName: 'سرمایه', debit: 0, credit: 50, status: 'قطعی' },
    { id: 'r', docNumber: '1', date: '1405/01/01', description: 'درآمد', accountCode: '401', accountName: 'درآمد', debit: 0, credit: 40, status: 'قطعی' },
    { id: 'x', docNumber: '1', date: '1405/01/01', description: 'هزینه', accountCode: '501', accountName: 'هزینه', debit: 20, credit: 0, status: 'قطعی' },
    { id: 'draft', docNumber: '2', date: '1405/01/02', description: 'پیش‌نویس', accountCode: '101', accountName: 'نقد', debit: 999, credit: 0, status: 'پیش‌نویس' },
  ];
  const result = calculateBalanceSheetEquation(accounts, journals);
  assert.equal(result.assets, 100);
  assert.equal(result.liabilities, 30);
  assert.equal(result.equity, 50);
  assert.equal(result.currentYearResult, 20);
  assert.equal(result.liabilitiesAndEquity, 100);
  assert.equal(result.difference, 0);
  assert.equal(result.classifiedLines, 5);
  assert.equal(result.unclassifiedLines, 0);
});

test('balance sheet equation treats contra-asset credit balances as reductions of assets', () => {
  const accounts: AccountNode[] = [
    { code: '10', title: 'دارایی', level: 'group', group: 'دارایی', normalSide: 'بد' },
    { code: '101', title: 'نقد', level: 'moein', parentCode: '10', group: 'دارایی', normalSide: 'بد' },
    { code: '102', title: 'استهلاک انباشته', level: 'moein', parentCode: '10', group: 'دارایی', normalSide: 'بس' },
  ];
  const journals: JournalEntry[] = [
    { id: 'cash', docNumber: 'C-1', date: '1405/01/01', description: 'نقد', accountCode: '101', accountName: 'نقد', debit: 100, credit: 0, status: 'قطعی' },
    { id: 'contra', docNumber: 'C-1', date: '1405/01/01', description: 'استهلاک انباشته', accountCode: '102', accountName: 'استهلاک انباشته', debit: 0, credit: 10, status: 'قطعی' },
  ];
  const result = calculateBalanceSheetEquation(accounts, journals);
  assert.equal(result.assets, 90);
});

test('balance sheet equation reports journal lines without a chart-of-accounts match', () => {
  const result = calculateBalanceSheetEquation([], [{
    id: 'unmapped', docNumber: 'U-1', date: '1405/01/01', description: 'حساب نامشخص',
    accountCode: '99999', accountName: 'حساب نامشخص', debit: 100, credit: 0, status: 'قطعی',
  }]);
  assert.equal(result.classifiedLines, 0);
  assert.equal(result.unclassifiedLines, 1);
});

test('Shamsi date normalization compares Persian and Arabic numerals consistently', () => {
  assert.equal(normalizeDigitsToAscii('۱۴۰۵/۰۱/۰۹'), '1405/01/09');
  assert.equal(normalizeDigitsToAscii('١٤٠٥-٠١-٠٩').replace(/-/g, '/'), '1405/01/09');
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

test('calculateInvoiceTotals applies mixed VAT rates per line after proportional invoice discount', () => {
  const result = calculateInvoiceTotals({
    items: [
      { quantity: 1, unitPrice: 1_000, discountPct: 0, vatPct: 10 },
      { quantity: 1, unitPrice: 1_000, discountPct: 0, vatPct: 0 },
    ],
    invoiceDiscountPct: 10,
  });
  assert.equal(result.subtotal, 2_000);
  assert.equal(result.discountAmount, 200);
  assert.equal(result.vatAmount, 90);
  assert.equal(result.grandTotal, 1_890);
});

test('calculateInvoiceTotals distributes small invoice discounts without negative line allocations', () => {
  const result = calculateInvoiceTotals({
    items: Array.from({ length: 4 }, () => ({
      quantity: 1, unitPrice: 100, discountPct: 0, vatPct: 10,
    })),
    invoiceDiscountPct: 0.5,
  });
  assert.equal(result.subtotal, 400);
  assert.equal(result.discountAmount, 2);
  assert.equal(result.vatAmount, 40);
  assert.equal(result.grandTotal, 438);
});

test('trial balance includes user-created accounts and rolls unknown detail codes to the longest matching account', () => {
  const accounts: AccountNode[] = [
    { code: '801', title: 'هزینه‌های اداری', level: 'kol', group: 'هزینه', normalSide: 'بد' },
    { code: '80101', title: 'هزینه اجاره', level: 'moein', parentCode: '801', group: 'هزینه', normalSide: 'بد' },
  ];
  const journals: JournalEntry[] = [
    {
      id: 'new-account', docNumber: 'N-1', date: '1405/01/10', description: 'اجاره',
      accountCode: '80101', accountName: 'هزینه اجاره', debit: 0, credit: 0, status: 'قطعی',
      lineItems: [{ accountCode: '80101002', accountName: 'اجاره شعبه دو', description: 'اجاره', debit: 750, credit: 0 }],
    },
  ];
  const rows = buildTrialBalanceRows([], journals, false, '1405/01/01', '1405/01/31', accounts);
  assert.equal(rows.length, 2);
  const expense = rows.find((row) => row.code === '80101');
  assert.ok(expense);
  assert.equal(expense.turnoverDebit, 750);
  assert.equal(expense.closingDebit, 750);
});

test('trial balance carries movements before the selected period into opening balances', () => {
  const opening = [{
    code: '10101', title: 'صندوق', group: 'دارایی' as const,
    openingDebit: 1_000, openingCredit: 0,
    turnoverDebit: 0, turnoverCredit: 0, closingDebit: 1_000, closingCredit: 0,
  }];
  const journals: JournalEntry[] = [
    {
      id: 'prior', docNumber: 'PRIOR-1', date: '1405/01/20', description: 'گردش قبل از دوره',
      accountCode: '10101', accountName: 'صندوق', debit: 200, credit: 0, status: 'قطعی',
    },
    {
      id: 'current', docNumber: 'CURRENT-1', date: '1405/02/10', description: 'گردش دوره',
      accountCode: '10101', accountName: 'صندوق', debit: 0, credit: 50, status: 'قطعی',
    },
    {
      id: 'after', docNumber: 'AFTER-1', date: '1405/03/10', description: 'بعد از دوره',
      accountCode: '10101', accountName: 'صندوق', debit: 500, credit: 0, status: 'قطعی',
    },
  ];
  const rows = buildTrialBalanceRows(opening, journals, false, '1405/02/01', '1405/02/28');
  assert.equal(rows[0].openingDebit, 1_200);
  assert.equal(rows[0].openingCredit, 0);
  assert.equal(rows[0].turnoverDebit, 0);
  assert.equal(rows[0].turnoverCredit, 50);
  assert.equal(rows[0].closingDebit, 1_150);
  assert.equal(rows[0].closingCredit, 0);
});

test('aging breakdown uses only the actual outstanding balance and excludes zero-balance invoices', () => {
  const base = INITIAL_INVOICES[0];
  const invoices: InvoiceRecord[] = [
    { ...base, id: 'open', amount: 1_000, paidAmount: 600, creditAmount: 400, daysOverdue: 45 },
    { ...base, id: 'paid', amount: 2_000, paidAmount: 2_000, creditAmount: 0, daysOverdue: 45 },
  ];
  const buckets = computeAgingBreakdown(invoices);
  const overdue = buckets.find((bucket) => bucket.key === '31_60');
  assert.ok(overdue);
  assert.equal(overdue.amount, 400);
  assert.equal(overdue.count, 1);
});

test('invoice maturity separates posted receivables and payables by outstanding balance', () => {
  const base = { ...INITIAL_INVOICES[0], dueDate: '' };
  const invoices: InvoiceRecord[] = [
    { ...base, id: 'sale-open', invoiceType: 'sale', amount: 1_000, paidAmount: 600, creditAmount: 400, daysOverdue: 45, status: 'ارسال شده' },
    { ...base, id: 'purchase-open', invoiceType: 'purchase', amount: 2_000, paidAmount: 500, creditAmount: 1_500, daysOverdue: 95, status: 'تایید شده' },
    { ...base, id: 'draft-sale', invoiceType: 'sale', creditAmount: 900, daysOverdue: 10, status: 'پیش‌نویس' },
    { ...base, id: 'void-purchase', invoiceType: 'purchase', creditAmount: 800, daysOverdue: 65, status: 'ابطال‌شده' },
    { ...base, id: 'settled-sale-with-stale-balance', invoiceType: 'sale', creditAmount: 300, daysOverdue: 40, status: 'تسویه شده' },
    { ...base, id: 'sale-return', invoiceType: 'sale_return', creditAmount: 700, daysOverdue: 20, status: 'تایید شده' },
    { ...base, id: 'proforma', invoiceType: 'proforma', creditAmount: 600, daysOverdue: 20, status: 'تایید شده' },
  ];
  const result = computeInvoiceMaturitySummary(invoices);
  assert.equal(result.receivableAmount, 400);
  assert.equal(result.payableAmount, 1_500);
  assert.equal(result.receivableCount, 1);
  assert.equal(result.payableCount, 1);
  assert.equal(result.receivablesByAge.find((bucket) => bucket.key === '31_60')?.amount, 400);
  assert.equal(result.payablesByAge.find((bucket) => bucket.key === 'over_90')?.amount, 1_500);
});

test('calculateInvoiceTotals VAT override applies consistently to every line', () => {
  const result = calculateInvoiceTotals({
    items: [
      { quantity: 1, unitPrice: 1_000, discountPct: 0, vatPct: 0 },
      { quantity: 1, unitPrice: 1_000, discountPct: 0, vatPct: 20 },
    ],
    vatRateOverridePct: 10,
  });
  assert.equal(result.vatAmount, 200);
  assert.equal(result.grandTotal, 2_200);
});

test('trial balance derives movements and closing balances from selected journal status and date range', () => {
  const opening = [{
    code: '10101', title: 'صندوق', group: 'دارایی' as const,
    openingDebit: 1_000, openingCredit: 0,
    turnoverDebit: 0, turnoverCredit: 0, closingDebit: 1_000, closingCredit: 0,
  }];
  const journals: JournalEntry[] = [
    { id: 'posted', docNumber: '1', date: '1405/01/05', description: 'دریافت', accountCode: '10101', accountName: 'صندوق', debit: 500, credit: 0, status: 'قطعی' },
    { id: 'draft', docNumber: '2', date: '1405/01/06', description: 'پرداخت', accountCode: '10101', accountName: 'صندوق', debit: 0, credit: 200, status: 'پیش‌نویس' },
    { id: 'outside', docNumber: '3', date: '1405/02/01', description: 'پرداخت', accountCode: '10101', accountName: 'صندوق', debit: 0, credit: 100, status: 'قطعی' },
  ];
  const postedOnly = buildTrialBalanceRows(opening, journals, false, '1405/01/01', '1405/01/31')[0];
  assert.equal(postedOnly.turnoverDebit, 500);
  assert.equal(postedOnly.turnoverCredit, 0);
  assert.equal(postedOnly.closingDebit, 1_500);
  const withDrafts = buildTrialBalanceRows(opening, journals, true, '1405/01/01', '1405/01/31')[0];
  assert.equal(withDrafts.turnoverCredit, 200);
  assert.equal(withDrafts.closingDebit, 1_300);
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


const fifoFixture = (overrides: Partial<InventoryItem> = {}): InventoryItem => ({
  id: 'item-1',
  sku: 'SKU-1',
  name: 'کالای آزمایشی',
  category: 'مواد اولیه',
  warehouse: 'انبار مرکزی',
  qtyOnHand: 10,
  unit: 'عدد',
  reorderPoint: 2,
  fifoUnitCost: 100,
  totalValue: 1000,
  lastBatchDate: '1405/01/01',
  lotNumber: 'LOT-A',
  cartonCount: 0,
  ...overrides,
});

test('FIFO lazily converts legacy stock into an opening cost layer', () => {
  const layers = getFifoLayers(fifoFixture());
  assert.equal(layers.length, 1);
  assert.equal(layers[0].qtyRemaining, 10);
  assert.equal(layers[0].unitCost, 100);
  assert.equal(layers[0].referenceDoc, 'موجودی افتتاحیه');
});

test('FIFO receipts add separate dated layers and recalculate inventory value', () => {
  const first = receiveFifoStock(fifoFixture({ qtyOnHand: 0, totalValue: 0 }), {
    layerId: 'purchase-1',
    lotNumber: 'LOT-1',
    receivedDate: '1405/02/01',
    referenceDoc: 'PUR-1',
    quantity: 5,
    unitCost: 120,
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const second = receiveFifoStock(first.item, {
    layerId: 'purchase-2',
    lotNumber: 'LOT-2',
    receivedDate: '1405/03/01',
    referenceDoc: 'PUR-2',
    quantity: 4,
    unitCost: 150,
  });
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.item.qtyOnHand, 9);
  assert.equal(second.item.totalValue, 1200);
  assert.equal(second.item.fifoUnitCost, 120);
});

test('FIFO issue consumes oldest layers first and returns exact cost breakdown', () => {
  const item = fifoFixture({
    qtyOnHand: 9,
    fifoUnitCost: 120,
    totalValue: 1200,
    fifoLayers: [
      { id: 'l1', lotNumber: 'A', receivedDate: '1405/01/01', referenceDoc: 'R1', qtyReceived: 5, qtyRemaining: 5, unitCost: 100 },
      { id: 'l2', lotNumber: 'B', receivedDate: '1405/02/01', referenceDoc: 'R2', qtyReceived: 4, qtyRemaining: 4, unitCost: 150 },
    ],
  });
  const result = consumeFifoStock(item, 7);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.totalCost, 800);
  assert.deepEqual(result.consumed.map((entry) => entry.quantity), [5, 2]);
  assert.equal(result.item.qtyOnHand, 2);
  assert.equal(result.item.totalValue, 300);
  assert.equal(result.item.fifoUnitCost, 150);
  assert.equal(result.item.fifoLayers?.length, 2);
  assert.equal(result.item.fifoLayers?.[0].qtyRemaining, 0); // exhausted layer retained for audit
});

test('FIFO issue can be constrained to an exact lot and rejects insufficient stock atomically', () => {
  const item = fifoFixture({
    qtyOnHand: 9,
    fifoLayers: [
      { id: 'l1', lotNumber: 'A', receivedDate: '1405/01/01', referenceDoc: 'R1', qtyReceived: 5, qtyRemaining: 5, unitCost: 100 },
      { id: 'l2', lotNumber: 'B', receivedDate: '1405/02/01', referenceDoc: 'R2', qtyReceived: 4, qtyRemaining: 4, unitCost: 150 },
    ],
  });
  const byLot = consumeFifoStock(item, 3, 'B');
  assert.equal(byLot.ok, true);
  if (byLot.ok) {
    assert.equal(byLot.totalCost, 450);
    assert.equal(byLot.item.qtyOnHand, 6);
  }
  const rejected = consumeFifoStock(item, 6, 'B');
  assert.equal(rejected.ok, false);
  assert.equal(item.qtyOnHand, 9);
});

test('FIFO rejects duplicate layer identifiers and invalid quantities', () => {
  const item = fifoFixture({
    fifoLayers: [
      { id: 'existing', lotNumber: 'A', receivedDate: '1405/01/01', referenceDoc: 'R1', qtyReceived: 2, qtyRemaining: 2, unitCost: 100 },
    ],
    qtyOnHand: 2,
  });
  const duplicate = receiveFifoStock(item, {
    layerId: 'existing', lotNumber: 'B', receivedDate: '1405/02/01',
    referenceDoc: 'R2', quantity: 1, unitCost: 120,
  });
  assert.equal(duplicate.ok, false);
  assert.equal(consumeFifoStock(item, 0).ok, false);
});


const fifoInvoiceFixture = (
  invoiceType: InvoiceRecord['invoiceType'],
  overrides: Partial<InvoiceRecord> = {}
): InvoiceRecord => ({
  id: 'invoice-1',
  invoiceNumber: 'PUR-1405-001',
  invoiceType,
  partyName: 'طرف حساب آزمایشی',
  warehouse: 'انبار مرکزی',
  date: '1405/02/01',
  dueDate: '1405/03/01',
  subtotal: 200,
  discountAmount: 20,
  vatAmount: 18,
  amount: 198,
  paidAmount: 0,
  creditAmount: 198,
  currencyCode: 'IRR',
  exchangeRate: 1,
  daysOverdue: 0,
  status: 'در انتظار تایید',
  paymentTerms: 'نقدی',
  items: [{
    id: 'line-1',
    sku: 'SKU-1',
    productName: 'کالای آزمایشی',
    lotNumber: 'LOT-PUR-1',
    quantity: 2,
    unit: 'عدد',
    unitPrice: 100,
    discountPct: 10,
    vatPct: 10,
    lineTotal: 198,
  }],
  ...overrides,
});

test('invoice FIFO plan receives purchase layers at net line cost excluding VAT', () => {
  const result = buildInvoiceFifoPostingPlan(
    [fifoFixture({ qtyOnHand: 0, totalValue: 0 })],
    fifoInvoiceFixture('purchase')
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.inventory[0].qtyOnHand, 2);
  assert.equal(result.inventory[0].totalValue, 180);
  assert.equal(result.inventory[0].fifoLayers?.[0].unitCost, 90);
  assert.equal(result.inventoryValueAdded, 180);
  assert.equal(result.movements[0].type, 'ورود');
});

test('invoice-level discount is allocated after line discount without double-counting', () => {
  const invoice = fifoInvoiceFixture('purchase', {
    subtotal: 200,
    discountAmount: 29, // 20 line discount + 9 invoice-level discount
    vatAmount: 17.1,
    amount: 188.1,
  });
  const result = buildInvoiceFifoPostingPlan([fifoFixture({ qtyOnHand: 0, totalValue: 0 })], invoice);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(Math.abs(result.inventoryValueAdded - 171) < 1e-8);
  assert.ok(Math.abs(result.inventory[0].fifoUnitCost - 85.5) < 1e-8);
});

test('invoice FIFO plan consumes actual layers and reports exact COGS before commit', () => {
  const item = fifoFixture({
    qtyOnHand: 9,
    fifoUnitCost: 100,
    totalValue: 1100,
    fifoLayers: [
      { id: 'layer-1', lotNumber: 'A', receivedDate: '1405/01/01', referenceDoc: 'R1', qtyReceived: 5, qtyRemaining: 5, unitCost: 100 },
      { id: 'layer-2', lotNumber: 'B', receivedDate: '1405/02/01', referenceDoc: 'R2', qtyReceived: 4, qtyRemaining: 4, unitCost: 150 },
    ],
  });
  const invoice = fifoInvoiceFixture('sale', {
    items: [{ id: 'line-1', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 7, unit: 'عدد', unitPrice: 250, discountPct: 0, vatPct: 10, lineTotal: 1925 }],
  });
  const result = buildInvoiceFifoPostingPlan([item], invoice);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.inventoryCost, 800);
  assert.equal(result.inventory[0].qtyOnHand, 2);
  assert.deepEqual(result.movements.map((movement) => movement.qty), [5, 2]);
  assert.deepEqual(result.movements.map((movement) => movement.unitCost), [100, 150]);
  assert.deepEqual(result.consumptions.map((entry) => ({ layerId: entry.layerId, quantity: entry.quantity, totalCost: entry.totalCost })), [
    { layerId: 'layer-1', quantity: 5, totalCost: 500 },
    { layerId: 'layer-2', quantity: 2, totalCost: 300 },
  ]);
  assert.equal(item.qtyOnHand, 9); // planning is side-effect free
});

test('sale return restores exact source FIFO layers and enforces cumulative partial-return limit', () => {
  const source = fifoInvoiceFixture('sale', {
    id: 'sale-source',
    stockPosted: true,
    items: [{ id: 'sale-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 7, unit: 'عدد', unitPrice: 250, discountPct: 0, vatPct: 10, lineTotal: 1925 }],
    fifoConsumptions: [
      { invoiceLineId: 'sale-line', inventoryItemId: 'item-1', sku: 'SKU-1', layerId: 'layer-1', lotNumber: 'A', quantity: 5, unitCost: 100, totalCost: 500 },
      { invoiceLineId: 'sale-line', inventoryItemId: 'item-1', sku: 'SKU-1', layerId: 'layer-2', lotNumber: 'B', quantity: 2, unitCost: 150, totalCost: 300 },
    ],
  });
  const firstReturn = fifoInvoiceFixture('sale_return', {
    id: 'sale-return-1', sourceInvoiceId: source.id,
    items: [{ id: 'return-line-1', sourceLineId: 'sale-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 3, unit: 'عدد', unitPrice: 250, discountPct: 0, vatPct: 10, lineTotal: 825 }],
  });
  const baseItem = fifoFixture({
    id: 'item-1', qtyOnHand: 2,
    fifoLayers: [
      { id: 'layer-1', lotNumber: 'A', receivedDate: '1405/01/01', referenceDoc: 'R1', qtyReceived: 5, qtyRemaining: 0, unitCost: 100 },
      { id: 'layer-2', lotNumber: 'B', receivedDate: '1405/02/01', referenceDoc: 'R2', qtyReceived: 4, qtyRemaining: 2, unitCost: 150 },
    ],
  });
  const first = buildInvoiceFifoPostingPlan([baseItem], firstReturn, [source]);
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.inventoryCost, 300);
  assert.deepEqual(first.consumptions.map((part) => [part.layerId, part.quantity]), [['layer-1', 3]]);
  assert.equal(first.inventory[0].qtyOnHand, 5);

  const secondReturn = fifoInvoiceFixture('sale_return', {
    id: 'sale-return-2', sourceInvoiceId: source.id,
    items: [{ id: 'return-line-2', sourceLineId: 'sale-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 5, unit: 'عدد', unitPrice: 250, discountPct: 0, vatPct: 10, lineTotal: 1375 }],
  });
  const second = buildInvoiceFifoPostingPlan(first.inventory, secondReturn, [source, { ...firstReturn, stockPosted: true, fifoConsumptions: first.consumptions }]);
  assert.equal(second.ok, false, '3 returned previously + 5 now exceeds source quantity 7');

  const validSecond = fifoInvoiceFixture('sale_return', {
    id: 'sale-return-3', sourceInvoiceId: source.id,
    items: [{ id: 'return-line-3', sourceLineId: 'sale-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 4, unit: 'عدد', unitPrice: 250, discountPct: 0, vatPct: 10, lineTotal: 1100 }],
  });
  const valid = buildInvoiceFifoPostingPlan(first.inventory, validSecond, [source, { ...firstReturn, stockPosted: true, fifoConsumptions: first.consumptions }]);
  assert.equal(valid.ok, true);
  if (valid.ok) assert.deepEqual(valid.consumptions.map((part) => [part.layerId, part.quantity]), [['layer-1', 2], ['layer-2', 2]]);
});

test('purchase return consumes only the remaining quantity of its exact source receipt layer', () => {
  const source = fifoInvoiceFixture('purchase', {
    id: 'purchase-source', stockPosted: true,
    items: [{ id: 'purchase-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 3, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 10, lineTotal: 330 }],
  });
  const item = fifoFixture({
    id: 'item-1', qtyOnHand: 2,
    fifoLayers: [{ id: 'fifo-purchase-source-purchase-line', lotNumber: 'LOT-PUR-1', receivedDate: '1405/02/01', referenceDoc: 'PUR-1405-001', qtyReceived: 3, qtyRemaining: 2, unitCost: 90 }],
  });
  const invoice = fifoInvoiceFixture('purchase_return', {
    id: 'purchase-return-1', sourceInvoiceId: source.id,
    items: [{ id: 'purchase-return-line', sourceLineId: 'purchase-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 1, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 10, lineTotal: 110 }],
  });
  const result = buildInvoiceFifoPostingPlan([item], invoice, [source]);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.inventoryCost, 90);
  assert.equal(result.inventory[0].qtyOnHand, 1);
  assert.equal(result.movements[0].type, 'خروج');
});

test('invoice FIFO plan refuses returns without source-layer linkage and leaves stock unchanged', () => {
  const item = fifoFixture();
  const result = buildInvoiceFifoPostingPlan([item], fifoInvoiceFixture('purchase_return'));
  assert.equal(result.ok, false);
  assert.equal(item.qtyOnHand, 10);
});

test('FIFO return rejects a different party from the source invoice', () => {
  const source = fifoInvoiceFixture('purchase', {
    id: 'purchase-source-party', stockPosted: true, partyName: 'تامین‌کننده الف',
    items: [{ id: 'purchase-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 3, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 10, lineTotal: 330 }],
  });
  const result = buildInvoiceFifoPostingPlan(
    [fifoFixture()],
    fifoInvoiceFixture('purchase_return', {
      sourceInvoiceId: source.id, partyName: 'تامین‌کننده ب',
      items: [{ id: 'return-line', sourceLineId: 'purchase-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 1, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 10, lineTotal: 110 }],
    }),
    [source]
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.message, /طرف‌حساب/);
});

test('FIFO return rejects a source invoice from a different warehouse', () => {
  const source = fifoInvoiceFixture('purchase', {
    id: 'purchase-source-other-warehouse', stockPosted: true, warehouse: 'انبار شماره ۲',
    items: [{ id: 'purchase-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 3, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 10, lineTotal: 330 }],
  });
  const result = buildInvoiceFifoPostingPlan(
    [fifoFixture()],
    fifoInvoiceFixture('purchase_return', {
      sourceInvoiceId: source.id,
      items: [{ id: 'return-line', sourceLineId: 'purchase-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 1, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 10, lineTotal: 110 }],
    }),
    [source]
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.message, /انبار/);
});


test('FIFO warehouse transfer preserves source layer costs and lot provenance', () => {
  const source = fifoFixture({
    id: 'warehouse-a-item', warehouse: 'انبار A', qtyOnHand: 8, totalValue: 1000,
    fifoLayers: [
      { id: 'src-layer-1', lotNumber: 'LOT-A', receivedDate: '1405/01/01', referenceDoc: 'PUR-A', qtyReceived: 5, qtyRemaining: 5, unitCost: 100 },
      { id: 'src-layer-2', lotNumber: 'LOT-B', receivedDate: '1405/02/01', referenceDoc: 'PUR-B', qtyReceived: 3, qtyRemaining: 3, unitCost: 150 },
    ],
  });
  const destination = fifoFixture({
    id: 'warehouse-b-item', warehouse: 'انبار B', qtyOnHand: 2, totalValue: 200,
    fifoLayers: [{ id: 'dst-layer-1', lotNumber: 'LOT-C', receivedDate: '1405/01/15', referenceDoc: 'PUR-C', qtyReceived: 2, qtyRemaining: 2, unitCost: 100 }],
  });
  const transfer = planFifoWarehouseTransfer({
    source, destination, quantity: 6, date: '1405/03/01', referenceDoc: 'TR-001',
  });
  assert.equal(transfer.ok, true);
  if (!transfer.ok) return;
  assert.equal(transfer.totalCost, 650);
  assert.equal(transfer.sourceItem.qtyOnHand, 2);
  assert.equal(transfer.destinationItem.qtyOnHand, 8);
  assert.deepEqual(transfer.layerTrace.map((layer) => [layer.sourceLayerId, layer.quantity, layer.unitCost]), [
    ['src-layer-1', 5, 100], ['src-layer-2', 1, 150],
  ]);
  assert.equal(transfer.destinationItem.fifoLayers?.find((layer) => layer.id === transfer.layerTrace[0].destinationLayerId)?.lotNumber, 'LOT-A');
  assert.equal(transfer.movements.length, 2);
  assert.equal(source.qtyOnHand, 8);
});

test('FIFO warehouse transfer rejects same warehouse and insufficient stock atomically', () => {
  const source = fifoFixture({ id: 'source', warehouse: 'انبار A' });
  const destination = fifoFixture({ id: 'destination', warehouse: 'انبار B', qtyOnHand: 0, fifoLayers: [] });
  assert.equal(planFifoWarehouseTransfer({ source, destination: { ...destination, warehouse: 'انبار A' }, quantity: 1, date: '1405/01/01', referenceDoc: 'TR-002' }).ok, false);
  assert.equal(planFifoWarehouseTransfer({ source, destination, quantity: 11, date: '1405/01/01', referenceDoc: 'TR-003' }).ok, false);
  assert.equal(source.qtyOnHand, 10);
  assert.equal(destination.qtyOnHand, 0);
});


test('inventory availability subtracts only active sale reservations by warehouse and SKU', () => {
  const itemA = fifoFixture({ id: 'item-a', warehouse: 'انبار مرکزی', sku: 'SKU-1', qtyOnHand: 10 });
  const itemB = fifoFixture({ id: 'item-b', warehouse: 'انبار دوم', sku: 'SKU-1', qtyOnHand: 7 });
  const reservedSale = fifoInvoiceFixture('sale', {
    id: 'reserve-sale', warehouse: 'انبار مرکزی', isReserved: true, status: 'پیش‌نویس',
    items: [{ id: 'reserve-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 4, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 400 }],
  });
  const otherWarehouse = fifoInvoiceFixture('sale', {
    id: 'reserve-other-warehouse', warehouse: 'انبار دوم', isReserved: true, status: 'پیش‌نویس',
    items: [{ id: 'other-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 2, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 200 }],
  });
  const posted = fifoInvoiceFixture('sale', {
    id: 'already-posted', warehouse: 'انبار مرکزی', isReserved: true, stockPosted: true, status: 'تایید شده',
    items: [{ id: 'posted-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 3, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 300 }],
  });
  const cancelled = fifoInvoiceFixture('sale', {
    id: 'cancelled-reservation', warehouse: 'انبار مرکزی', isReserved: true, status: 'ابطال‌شده',
    items: [{ id: 'cancelled-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 5, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 500 }],
  });
  const purchase = fifoInvoiceFixture('purchase', {
    id: 'purchase-not-reservation', warehouse: 'انبار مرکزی', isReserved: true,
    items: [{ id: 'purchase-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 6, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 600 }],
  });
  const result = buildInventoryAvailability([itemA, itemB], [reservedSale, otherWarehouse, posted, cancelled, purchase]);
  assert.deepEqual(result['item-a'], { onHand: 10, reserved: 4, available: 6, overReserved: 0 });
  assert.deepEqual(result['item-b'], { onHand: 7, reserved: 2, available: 5, overReserved: 0 });
  assert.equal(itemA.qtyOnHand, 10);
  assert.equal(itemA.totalValue, 1000);
});

test('inventory availability exposes over-reservation without changing physical stock', () => {
  const item = fifoFixture({ id: 'item-over', warehouse: 'انبار مرکزی', qtyOnHand: 3 });
  const reservation = fifoInvoiceFixture('sale', {
    id: 'reserve-over', warehouse: 'انبار مرکزی', isReserved: true,
    items: [{ id: 'over-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 5, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 500 }],
  });
  const result = buildInventoryAvailability([item], [reservation]);
  assert.deepEqual(result['item-over'], { onHand: 3, reserved: 5, available: 0, overReserved: 2 });
  assert.equal(item.qtyOnHand, 3);
});


test('sale posting may consume its own reservation but preserves stock reserved by other sales', () => {
  const item = fifoFixture({ id: 'item-sale-reserve', warehouse: 'انبار مرکزی', qtyOnHand: 10 });
  const own = fifoInvoiceFixture('sale', {
    id: 'own-reservation', warehouse: 'انبار مرکزی', isReserved: true, status: 'پیش‌نویس',
    items: [{ id: 'own-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 6, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 600 }],
  });
  const other = fifoInvoiceFixture('sale', {
    id: 'other-reservation', warehouse: 'انبار مرکزی', isReserved: true, status: 'پیش‌نویس',
    items: [{ id: 'other-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 4, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 400 }],
  });
  assert.equal(validateSaleInvoiceAvailability([item], [own, other], own), null);
  const unreservedSale = fifoInvoiceFixture('sale', {
    id: 'unreserved-sale', warehouse: 'انبار مرکزی',
    items: [{ id: 'unreserved-line', sku: 'SKU-1', productName: 'کالای آزمایشی', quantity: 1, unit: 'عدد', unitPrice: 100, discountPct: 0, vatPct: 0, lineTotal: 100 }],
  });
  assert.match(validateSaleInvoiceAvailability([item], [own, other], unreservedSale) ?? '', /رزروهای دیگر/);
});


test('trial balance diagnostics retain unknown journal lines instead of silently omitting them', () => {
  const journals: JournalEntry[] = [{
    id: 'unknown', docNumber: 'U-100', date: '1404/05/10', description: 'حساب خارج از کدینگ',
    accountCode: '99999', accountName: 'حساب نامشخص', debit: 125, credit: 25, status: 'قطعی',
  }];
  const unmapped = getUnmappedTrialBalanceLines([], journals, false, '1404/01/01', '1404/12/29', []);
  assert.equal(unmapped.length, 1);
  assert.equal(unmapped[0].accountCode, '99999');
  assert.equal(unmapped[0].debit, 125);
  assert.equal(unmapped[0].credit, 25);
  assert.equal(getUnmappedTrialBalanceLines([], journals, false, '1404/06/01', '1404/12/29', []).length, 1); // pre-period balances also feed the opening balance
  assert.equal(getUnmappedTrialBalanceLines([], journals, false, undefined, undefined, [
    { code: '99', title: 'حساب والد', level: 'kol', group: 'دارایی', normalSide: 'بد' },
  ]).length, 0);

  const groupPrefixUnknown: JournalEntry[] = [{
    id: 'group-prefix', docNumber: 'U-101', date: '1404/05/10', description: 'کد نامعتبر زیر گروه',
    accountCode: '19999', accountName: 'حساب ناموجود', debit: 50, credit: 0, status: 'قطعی',
  }];
  const groupAccount: AccountNode = {
    code: '1', title: 'دارایی', level: 'group', group: 'دارایی', normalSide: 'بد',
  };
  assert.equal(getUnmappedTrialBalanceLines([], groupPrefixUnknown, false, undefined, undefined, [groupAccount]).length, 1);

  const postedToGroup: JournalEntry[] = [{
    id: 'group-posting', docNumber: 'U-102', date: '1404/05/10', description: 'ثبت مستقیم روی گروه',
    accountCode: '1', accountName: 'دارایی', debit: 50, credit: 0, status: 'قطعی',
  }];
  assert.equal(getUnmappedTrialBalanceLines([], postedToGroup, false, undefined, undefined, [groupAccount]).length, 1);
});


test('overview journal metrics use finalized canonical lines and exclude drafts', () => {
  const journals: JournalEntry[] = [
    {
      id: 'posted-lines', docNumber: 'JV-1', date: '1405/01/01', description: 'posted',
      accountCode: '101', accountName: 'cash', debit: 9999, credit: 9999, status: 'قطعی',
      lineItems: [
        { accountCode: '101', accountName: 'cash', description: 'debit', debit: 125, credit: 0 },
        { accountCode: '401', accountName: 'sales', description: 'credit', debit: 0, credit: 125 },
      ],
    },
    {
      id: 'posted-header', docNumber: 'JV-2', date: '1405/01/02', description: 'posted header',
      accountCode: '101', accountName: 'cash', debit: 75, credit: 75, status: 'قطعی',
    },
    {
      id: 'draft', docNumber: 'JV-3', date: '1405/01/03', description: 'draft',
      accountCode: '101', accountName: 'cash', debit: 500, credit: 500, status: 'پیش‌نویس',
    },
  ];
  assert.deepEqual(computeJournalOverviewMetrics(journals), {
    postedCount: 2,
    draftCount: 1,
    debitTurnover: 200,
    creditTurnover: 200,
    imbalance: 0,
  });
});

test('overview journal metrics safely ignore invalid and negative line amounts', () => {
  const journal: JournalEntry = {
    id: 'edge', docNumber: 'JV-4', date: '1405/01/04', description: 'edge',
    accountCode: '101', accountName: 'cash', debit: 10, credit: 10, status: 'قطعی',
    lineItems: [
      { accountCode: '101', accountName: 'cash', description: 'invalid', debit: Number.NaN, credit: -5 },
      { accountCode: '401', accountName: 'sales', description: 'valid', debit: 20, credit: 18 },
    ],
  };
  assert.deepEqual(computeJournalOverviewMetrics([journal]), {
    postedCount: 1,
    draftCount: 0,
    debitTurnover: 20,
    creditTurnover: 18,
    imbalance: 2,
  });
});
