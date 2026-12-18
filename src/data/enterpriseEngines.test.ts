import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCashFlowStatement, computeMonthlyProfitLoss, getRoleNavigationItems } from './enterpriseEngines';
import type { AccountNode, JournalEntry } from '../types';

const entry = (overrides: Partial<JournalEntry>): JournalEntry => ({
  id: 'j-1',
  docNumber: 'J-1',
  date: '1405/01/01',
  description: 'تراکنش آزمایشی',
  accountCode: '10201',
  accountName: 'بانک',
  debit: 0,
  credit: 0,
  status: 'قطعی',
  ...overrides,
});

test('role navigation limits warehouse and auditor modules', () => {
  const warehouse = getRoleNavigationItems('warehouse');
  assert.deepEqual(warehouse.primary.map((item) => item.id), ['overview', 'invoices', 'inventory', 'parties', 'reports']);
  assert.deepEqual(warehouse.secondary.map((item) => item.id), []);
  const auditor = getRoleNavigationItems('auditor');
  assert.ok(auditor.primary.some((item) => item.id === 'ledger'));
  assert.ok(auditor.secondary.some((item) => item.id === 'audit'));
  assert.ok(!auditor.secondary.some((item) => item.id === 'settings' || item.id === 'studio'));
  const cfo = getRoleNavigationItems('cfo');
  assert.ok(cfo.primary.some((item) => item.id === 'assets'));
  assert.ok(cfo.secondary.some((item) => item.id === 'settings'));
});

test('cash flow uses posted cash/bank journal lines and excludes drafts', () => {
  const journals = [
    entry({
      id: 'receipt',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'دریافت', debit: 500, credit: 0 },
        { accountCode: '10401', accountName: 'دریافتنی', description: 'تسویه', debit: 0, credit: 500 },
      ],
    }),
    entry({
      id: 'payment',
      lineItems: [
        { accountCode: '70101', accountName: 'هزینه', description: 'هزینه', debit: 300, credit: 0 },
        { accountCode: '10101', accountName: 'صندوق', description: 'پرداخت', debit: 0, credit: 300 },
      ],
    }),
    entry({ id: 'draft', status: 'پیش‌نویس', debit: 99_999, credit: 0 }),
  ];

  const result = computeCashFlowStatement(journals, []);
  assert.equal(result.operatingCashIn, 500);
  assert.equal(result.operatingCashOut, 300);
  assert.equal(result.netCashChange, 200);
  assert.equal(result.endingCashBalance, null);
});

test('cash flow does not invent ending balance without opening cash balance', () => {
  const result = computeCashFlowStatement([
    entry({
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'واریز', debit: 250, credit: 0 },
      ],
    }),
  ], [], 1_000);
  assert.equal(result.netCashChange, 250);
  assert.equal(result.endingCashBalance, 1_250);
  assert.equal(result.investingCashOut, 0);
  assert.equal(result.financingCashIn, 0);
});

test('cash flow applies selected date boundaries and normalizes Persian digits', () => {
  const journals = [
    entry({ id: 'before', date: '1405/01/31', debit: 100, credit: 0 }),
    entry({ id: 'inside', date: '1405/02/01', debit: 200, credit: 0 }),
    entry({ id: 'after', date: '1405/02/29', debit: 300, credit: 0 }),
  ];
  const result = computeCashFlowStatement(journals, [], undefined, '۱۴۰۵/۰۲/۰۱', '۱۴۰۵/۰۲/۲۸');
  assert.equal(result.operatingCashIn, 200);
  assert.equal(result.operatingCashOut, 0);
  assert.equal(result.netCashChange, 200);
});

test('cash flow excludes internal transfers between cash and bank accounts', () => {
  const result = computeCashFlowStatement([
    entry({
      id: 'internal-transfer',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'برداشت از بانک', debit: 0, credit: 700 },
        { accountCode: '10101', accountName: 'صندوق', description: 'واریز به صندوق', debit: 700, credit: 0 },
      ],
    }),
  ], []);
  assert.equal(result.operatingCashIn, 0);
  assert.equal(result.operatingCashOut, 0);
  assert.equal(result.netCashChange, 0);
});

test('profit and loss derives monthly revenue, cost and expenses from posted journal lines', () => {
  const accounts: AccountNode[] = [
    { code: '60101', title: 'درآمد فروش', level: 'moein', group: 'درآمد', normalSide: 'بس' },
    { code: '70101', title: 'بهای تمام‌شده', level: 'moein', group: 'هزینه', normalSide: 'بد' },
    { code: '70201', title: 'هزینه عملیاتی', level: 'moein', group: 'هزینه', normalSide: 'بد' },
  ];
  const journals = [
    entry({
      id: 'pl-current',
      date: '۱۴۰۴/۰۱/۱۵',
      lineItems: [
        { accountCode: '60101', accountName: 'درآمد فروش', description: 'فروش', debit: 0, credit: 100_000_000 },
        { accountCode: '70101', accountName: 'بهای تمام‌شده', description: 'بهای کالا', debit: 30_000_000, credit: 0 },
        { accountCode: '70201', accountName: 'هزینه عملیاتی', description: 'هزینه', debit: 10_000_000, credit: 0 },
      ],
    }),
    entry({
      id: 'pl-draft',
      date: '۱۴۰۴/۰۱/۱۶',
      status: 'پیش‌نویس',
      lineItems: [
        { accountCode: '60101', accountName: 'درآمد فروش', description: 'پیش‌نویس', debit: 0, credit: 999_000_000 },
      ],
    }),
    entry({
      id: 'pl-prior-year',
      date: '۱۴۰۳/۰۱/۱۵',
      lineItems: [
        { accountCode: '60101', accountName: 'درآمد فروش', description: 'فروش سال قبل', debit: 0, credit: 50_000_000 },
      ],
    }),
  ];

  const current = computeMonthlyProfitLoss(journals, accounts, '۱۴۰۴/۰۱/۰۱', '۱۴۰۴/۰۱/۳۰');
  assert.equal(current.length, 1);
  assert.equal(current[0].revenue, 100);
  assert.equal(current[0].cogs, 30);
  assert.equal(current[0].expense, 10);
  assert.equal(current[0].netProfit, 60);

  const prior = computeMonthlyProfitLoss(journals, accounts, '۱۴۰۴/۰۱/۰۱', '۱۴۰۴/۰۱/۳۰', -1);
  assert.equal(prior.length, 1);
  assert.equal(prior[0].revenue, 50);
});
