import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCashFlowStatement, getRoleNavigationItems, parseBatchChequesText } from './enterpriseEngines';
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
  assert.ok(warehouse.secondary.every((item) => ['warehouse-crm', 'settings'].includes(item.id)));
  const auditor = getRoleNavigationItems('auditor');
  assert.ok(auditor.primary.some((item) => item.id === 'ledger'));
  assert.ok(auditor.secondary.some((item) => item.id === 'audit'));
  assert.ok(!auditor.secondary.some((item) => item.id === 'studio'));
  const cfo = getRoleNavigationItems('cfo');
  assert.ok(cfo.primary.some((item) => item.id === 'assets'));
  assert.ok(cfo.secondary.some((item) => item.id === 'settings'));
});

test('cash flow derives operating inflow from net cash and bank turnover', () => {
  const result = computeCashFlowStatement([], [], undefined, {
    trialOverride: [
      { code: '10101', title: 'صندوق', group: 'دارایی', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 0, closingDebit: 0, closingCredit: 0 },
      { code: '10201', title: 'بانک', group: 'دارایی', openingDebit: 0, openingCredit: 0, turnoverDebit: 500, turnoverCredit: 0, closingDebit: 500, closingCredit: 0 },
      { code: '70101', title: 'بهای تمام‌شده', group: 'هزینه', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 0, closingDebit: 0, closingCredit: 0 },
      { code: '30301', title: 'وام', group: 'بدهی', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 0, closingDebit: 0, closingCredit: 0 },
    ],
  });
  assert.equal(result.operatingCashIn, 500);
  assert.equal(result.operatingCashOut, 0);
  assert.equal(result.netCashChange, 500);
  assert.equal(result.endingCashBalance, 500);
});

test('cash flow excludes internal cash-to-bank transfers from net cash movement', () => {
  const result = computeCashFlowStatement([], [], undefined, {
    trialOverride: [
      { code: '10101', title: 'صندوق', group: 'دارایی', openingDebit: 0, openingCredit: 0, turnoverDebit: 700, turnoverCredit: 0, closingDebit: 700, closingCredit: 0 },
      { code: '10201', title: 'بانک', group: 'دارایی', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 700, closingDebit: 0, closingCredit: 700 },
      { code: '70101', title: 'بهای تمام‌شده', group: 'هزینه', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 0, closingDebit: 0, closingCredit: 0 },
      { code: '30301', title: 'وام', group: 'بدهی', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 0, closingDebit: 0, closingCredit: 0 },
    ],
  });
  assert.equal(result.operatingCashIn, 0);
  assert.equal(result.netCashChange, 0);
});


test('batch cheque parser leaves Sayadi ID empty when source row has no real identifier', () => {
  const [withoutSayadi] = parseBatchChequesText('CHK-1,شرکت نمونه,بانک ملت,1405/02/01,250000,دریافتنی');
  assert.equal(withoutSayadi.sayadiId, undefined);
  assert.equal(withoutSayadi.amount, 250000);

  const [withSayadi] = parseBatchChequesText('CHK-2,123456789012,شرکت دوم,بانک تجارت,1405/02/02,500000,پرداختنی');
  assert.equal(withSayadi.sayadiId, '123456789012');
  assert.equal(withSayadi.amount, 500000);
});
