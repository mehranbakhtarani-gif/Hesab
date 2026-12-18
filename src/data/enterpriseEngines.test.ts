import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCashFlowStatement, getRoleNavigationItems } from './enterpriseEngines';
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

test('role navigation only exposes tabs allowed to each role', () => {
  const warehouse = getRoleNavigationItems('warehouse');
  assert.ok(warehouse.primary.some((item) => item.id === 'inventory'));
  assert.ok(!warehouse.primary.some((item) => item.id === 'ledger'));
  assert.ok(warehouse.secondary.every((item) => ['warehouse-crm'].includes(item.id)));
  const auditor = getRoleNavigationItems('auditor');
  assert.ok(auditor.primary.some((item) => item.id === 'ledger'));
  assert.ok(auditor.secondary.some((item) => item.id === 'audit'));
  assert.ok(!auditor.secondary.some((item) => item.id === 'studio'));
  const cfo = getRoleNavigationItems('cfo');
  assert.ok(cfo.primary.some((item) => item.id === 'assets'));
  assert.ok(cfo.secondary.some((item) => item.id === 'settings'));
});

test('cash flow uses posted cash/bank turnover and excludes draft journals', () => {
  const journals = [
    entry({
      id: 'receipt',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'دریافت', debit: 500, credit: 0 },
        { accountCode: '10401', accountName: 'دریافتنی', description: 'تسویه', debit: 0, credit: 500 },
      ],
    }),
    entry({
      id: 'draft',
      status: 'پیش‌نویس',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'پیش‌نویس', debit: 999999, credit: 0 },
      ],
    }),
  ];

  const result = computeCashFlowStatement(journals, []);
  assert.equal(result.operatingCashIn, 500);
  assert.equal(result.operatingCashOut, 0);
  assert.equal(result.netCashChange, 500);
  assert.equal(result.endingCashBalance, 500);
});

test('cash flow excludes internal cash-to-bank transfers from net cash movement', () => {
  const result = computeCashFlowStatement([
    entry({
      id: 'internal-transfer',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'برداشت', debit: 0, credit: 700 },
        { accountCode: '10101', accountName: 'صندوق', description: 'واریز', debit: 700, credit: 0 },
      ],
    }),
  ], []);
  assert.equal(result.netCashChange, 0);
});
