import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCashFlowStatement } from './enterpriseEngines';
import type { JournalEntry } from '../types';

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
