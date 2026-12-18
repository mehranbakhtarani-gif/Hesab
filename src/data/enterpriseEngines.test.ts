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
