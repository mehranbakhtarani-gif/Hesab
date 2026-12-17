import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_ACCOUNTS,
  INITIAL_ASSETS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CHECKS,
  INITIAL_FIFO_BATCHES,
  INITIAL_INVOICES,
  INITIAL_JOURNALS,
  INITIAL_NOTIFICATIONS,
  INITIAL_SETTINGS,
  REPORTS_12MONTH_ANALYTICS,
  REPORT_DATASETS,
  SAMPLE_BANK_CSV,
  buildClosingJournalEntry,
  computeAgingBreakdown,
  computeCostCenterSummary,
  computeRoleOverviewInsights,
  filterAccountActivity,
  formatMillionsLtr,
  formatRial,
  matchBankTransactions,
  matchesSearchQuery,
  parseBankStatementCsv,
  parseNumericInput,
  toPersianDigits,
} from './accountingData';
import {
  PersistedErpState,
  StorageLike,
  clearPersistedState,
  loadPersistedState,
  savePersistedState,
} from './storage';

test('toPersianDigits converts ASCII digits to Persian numerals cleanly', () => {
  assert.equal(toPersianDigits('JV-1404-0928'), 'JV-۱۴۰۴-۰۹۲۸');
  assert.equal(toPersianDigits(528), '۵۲۸');
});

test('parseNumericInput normalizes Persian numerals and thousand separators', () => {
  assert.equal(parseNumericInput('۱۴۸,۵۰۰,۰۰۰'), 148_500_000);
  assert.equal(parseNumericInput('62،400،000'), 62_400_000);
  assert.equal(parseNumericInput('invalid'), 0);
});

test('formatRial and formatMillionsLtr format currency values deterministically', () => {
  assert.equal(formatRial(1_238_610_202), '۱,۲۳۸,۶۱۰,۲۰۲');
  assert.equal(formatMillionsLtr(384_200_000), '384.2M');
});

test('initial journal entries and trial balance datasets are strictly balanced', () => {
  for (const jv of INITIAL_JOURNALS) {
    assert.equal(jv.debit, jv.credit, `Journal ${jv.id} must have debit === credit`);
    assert.ok(jv.lines.length >= 2, `Journal ${jv.id} must have at least two lines`);
  }
  assert.equal(REPORT_DATASETS.trial.totalDr, REPORT_DATASETS.trial.totalCr);
  assert.equal(REPORT_DATASETS.bs.totalDr, REPORT_DATASETS.bs.totalCr);
  assert.ok(INITIAL_ACCOUNTS.length === 5);
  assert.ok(INITIAL_INVOICES.length >= 4);
  assert.ok(INITIAL_ASSETS.length >= 3);
});

test('parseBankStatementCsv and matchBankTransactions match open AR/AP invoices accurately', () => {
  const txs = parseBankStatementCsv(SAMPLE_BANK_CSV);
  assert.equal(txs.length, 4);
  assert.equal(txs[0].direction, 'CR');
  assert.equal(txs[1].direction, 'DR');
  assert.equal(txs[0].amount, 148_500_000);

  const matches = matchBankTransactions(txs, INITIAL_INVOICES);
  assert.equal(matches[0].matchedInvoice?.docNumber, 'INV-4412');
  assert.equal(matches[0].confidence, 'exact');
  assert.equal(matches[1].matchedInvoice?.docNumber, 'BILL-8821');
  assert.equal(matches[1].confidence, 'exact');
  assert.equal(matches[2].matchedInvoice?.docNumber, 'INV-4409');
  assert.equal(matches[3].matchedInvoice, null);
  assert.equal(matches[3].confidence, 'unmatched');
});

test('buildClosingJournalEntry produces a balanced closing entry for the fiscal year', () => {
  const closing = buildClosingJournalEntry('۱۴۰۴', 942_000_000, 586_500_000);
  assert.equal(closing.id, 'JV-1404-CLOSE');
  assert.equal(closing.status, 'posted');
  assert.equal(closing.debit, closing.credit);
  assert.equal(closing.debit, 942_000_000);
  assert.equal(closing.lines.length, 3);
});

test('filterAccountActivity and computeCostCenterSummary inspect ledger cleanly', () => {
  const cashLines = filterAccountActivity(INITIAL_JOURNALS, 'GL-10100');
  assert.ok(cashLines.length >= 1, 'GL-10100 should match bank/cash lines');
  const arLines = filterAccountActivity(INITIAL_JOURNALS, '10400');
  assert.ok(arLines.length >= 2, '10400 should match AR lines');

  const summary = computeCostCenterSummary(INITIAL_JOURNALS);
  assert.equal(summary.length, 4);
  const warehouse = summary.find((row) => row.id === 'central_warehouse');
  const fleet = summary.find((row) => row.id === 'fleet');
  assert.equal(warehouse?.revenue, 135_000_000);
  assert.equal(warehouse?.expense, 0);
  assert.equal(warehouse?.marginPct, 100);
  assert.equal(fleet?.revenue, 0);
  assert.equal(fleet?.expense, 0);
});

test('storage round-trip persists and clears versioned ERP state safely', () => {
  const mem = new Map<string, string>();
  const mockStorage: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };

  const payload: PersistedErpState = {
    version: 1,
    isDark: true,
    currentRole: 'manager',
    journals: INITIAL_JOURNALS,
    invoices: INITIAL_INVOICES,
    checks: INITIAL_CHECKS,
    batches: INITIAL_FIFO_BATCHES,
    notifications: INITIAL_NOTIFICATIONS,
    settings: INITIAL_SETTINGS,
    depreciationPosted: true,
    auditLogs: INITIAL_AUDIT_LOGS,
  };

  assert.equal(savePersistedState(payload, mockStorage), true);
  const loaded = loadPersistedState(mockStorage);
  assert.ok(loaded);
  assert.equal(loaded?.currentRole, 'manager');
  assert.equal(loaded?.depreciationPosted, true);
  assert.equal(loaded?.journals?.length, INITIAL_JOURNALS.length);

  assert.equal(clearPersistedState(mockStorage), true);
  assert.equal(loadPersistedState(mockStorage), null);
});

test('REPORTS_12MONTH_ANALYTICS and computeAgingBreakdown produce consistent financial totals', () => {
  assert.equal(REPORTS_12MONTH_ANALYTICS.length, 12);
  for (const pt of REPORTS_12MONTH_ANALYTICS) {
    assert.equal(Math.round((pt.revenueM - pt.expenseM) * 10) / 10, pt.netM);
  }

  const aging = computeAgingBreakdown(INITIAL_INVOICES);
  assert.equal(aging.buckets.length, 4);
  assert.equal(aging.buckets.reduce((s, b) => s + b.pct, 0), 100);
  assert.equal(aging.totalOpenAr, 358_500_000);
});

test('matchesSearchQuery handles Persian and ASCII digits case-insensitively', () => {
  assert.equal(matchesSearchQuery('INV-4412 پخش پارس نوین', '۴۴۱۲'), true);
  assert.equal(matchesSearchQuery('چک صیادی CHK-30201', '30201'), true);
  assert.equal(matchesSearchQuery('چک صیادی CHK-30201', 'صیاد'), true);
  assert.equal(matchesSearchQuery('JV-1404-0928', '9999'), false);
});

test('computeRoleOverviewInsights adapts focus KPIs and actions per user role', () => {
  const wh = computeRoleOverviewInsights('warehouse', INITIAL_JOURNALS, INITIAL_INVOICES, INITIAL_FIFO_BATCHES);
  assert.equal(wh.primaryModule, 'inventory');
  assert.equal(wh.secondaryAction, 'inventory_customs');

  const mgr = computeRoleOverviewInsights('manager', INITIAL_JOURNALS, INITIAL_INVOICES, INITIAL_FIFO_BATCHES, true);
  assert.equal(mgr.primaryModule, 'reports');
  assert.equal(mgr.focusKpis[2].value, 'بسته شد');

  const acc = computeRoleOverviewInsights('accountant', INITIAL_JOURNALS, INITIAL_INVOICES, INITIAL_FIFO_BATCHES);
  assert.equal(acc.primaryModule, 'ledger');
  assert.equal(acc.secondaryAction, 'reconcile');
});

