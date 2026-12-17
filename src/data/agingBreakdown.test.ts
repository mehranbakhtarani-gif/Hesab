import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAgingBreakdown } from './accountingData';
import type { InvoiceItem } from '../types';

const invoice = (id: string, dueDate: string, amount: number, status: InvoiceItem['status'] = 'current', type: InvoiceItem['type'] = 'ar'): InvoiceItem => ({
  id, counterparty: 'طرف حساب', docNumber: id, dueDate, amount, type, status, statusLabel: status,
});

test('receivables aging uses actual Jalali due dates and excludes settled/payable invoices', () => {
  const result = computeAgingBreakdown([
    invoice('A-30', '۱۴۰۵/۰۱/۰۱', 100),
    invoice('A-60', '۱۴۰۴/۱۲/۰۱', 200),
    invoice('A-90', '۱۴۰۴/۱۱/۰۱', 300),
    invoice('A-OLD', '۱۴۰۴/۱۰/۰۱', 400),
    invoice('A-SETTLED', '۱۴۰۴/۱۰/۰۱', 500, 'settled'),
    invoice('AP', '۱۴۰۴/۱۰/۰۱', 600, 'current', 'ap'),
  ], '۱۴۰۵/۰۱/۳۱');
  assert.equal(result.totalOpenAr, 1000);
  assert.deepEqual(result.buckets.map((bucket) => bucket.amount), [100, 200, 300, 400]);
  assert.equal(result.overduePct, 100);
});

test('receivables aging returns zero ratios for an empty open receivables ledger', () => {
  const result = computeAgingBreakdown([invoice('A-SETTLED', '۱۴۰۴/۱۰/۰۱', 500, 'settled')], '۱۴۰۵/۰۱/۳۱');
  assert.equal(result.totalOpenAr, 0);
  assert.equal(result.overduePct, 0);
  assert.deepEqual(result.buckets.map((bucket) => bucket.pct), [0, 0, 0, 0]);
});


test('cost center profitability is derived from posted journal lines, not static baselines', async () => {
  const { computeCostCenterSummary } = await import('./accountingData');
  const journal = {
    id: 'CC-1', date: '۱۴۰۵/۰۱/۰۱', description: 'فروش مرکز هزینه', debit: 1000, credit: 1000,
    status: 'posted' as const, costCenter: 'central_warehouse' as const,
    lines: [
      { accountCode: '۶۰۱۰۱', accountTitle: 'درآمد', amount: '-1,000', side: 'BS' as const },
      { accountCode: '۸۰۱۰۱', accountTitle: 'هزینه', amount: '+400', side: 'BD' as const },
    ],
  };
  const rows = computeCostCenterSummary([journal]);
  const warehouse = rows.find((row) => row.id === 'central_warehouse');
  assert.equal(warehouse?.revenue, 1000);
  assert.equal(warehouse?.expense, 400);
  assert.equal(warehouse?.marginPct, 60);
  assert.equal(warehouse?.journalCount, 1);
  assert.equal(rows.find((row) => row.id === 'fleet')?.revenue, 0);
});
