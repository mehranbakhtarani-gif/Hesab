import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFinancialReportMetrics } from './financialReports';
import type { JournalEntry } from '../types';

const journals: JournalEntry[] = [{
  id: 'R-1', date: '۱۴۰۵/۰۱/۰۱', description: 'گزارش آزمایشی',
  debit: 1_000_000, credit: 1_000_000, status: 'posted',
  lines: [
    { accountCode: '۱۰۱۰۱', accountTitle: 'نقد', amount: '+600,000', side: 'BD' },
    { accountCode: '۳۰۱۰۱', accountTitle: 'بدهی', amount: '-200,000', side: 'BS' },
    { accountCode: '۶۰۱۰۱', accountTitle: 'درآمد', amount: '-500,000', side: 'BS' },
    { accountCode: '۷۰۱۰۱', accountTitle: 'هزینه', amount: '+300,000', side: 'BD' },
  ],
}];

test('financial report metrics derive income, expenses, assets and balance from posted journal lines', () => {
  const result = computeFinancialReportMetrics(journals);
  assert.equal(result.revenue, 500_000);
  assert.equal(result.expenses, 300_000);
  assert.equal(result.netProfit, 200_000);
  assert.equal(result.totalAssets, 600_000);
  assert.equal(result.currentAssets, 600_000);
  assert.equal(result.currentLiabilities, 200_000);
  assert.equal(result.currentRatio, 3);
  assert.equal(result.trialDebit, 900_000);
  assert.equal(result.trialCredit, 700_000);
  assert.equal(result.isTrialBalanced, false);
});

test('financial report metrics ignore drafts and report unavailable ratios when liabilities are absent', () => {
  const draft = { ...journals[0], status: 'draft' as const };
  const result = computeFinancialReportMetrics([draft]);
  assert.equal(result.revenue, 0);
  assert.equal(result.currentRatio, null);
  assert.equal(result.isTrialBalanced, true);
});


test('monthly trend and ledger report are derived from posted journal lines', async () => {
  const { computeMonthlyFinancialTrend, computeLedgerReport } = await import('./financialReports');
  const monthly = computeMonthlyFinancialTrend(journals);
  assert.equal(monthly.length, 1);
  assert.equal(monthly[0].month, 'فروردین');
  assert.equal(monthly[0].revenueM, 0.5);
  assert.equal(monthly[0].expenseM, 0.3);
  const pnl = computeLedgerReport(journals, 'pnl');
  assert.equal(pnl.rows.length, 2);
  assert.equal(pnl.totalDebit, 300_000);
  assert.equal(pnl.totalCredit, 500_000);
  const trial = computeLedgerReport(journals, 'trial');
  assert.equal(trial.rows.length, 4);
  assert.equal(trial.isBalanced, false);
});
