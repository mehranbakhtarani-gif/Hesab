import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_ACCOUNTS,
  INITIAL_ASSETS,
  INITIAL_INVOICES,
  INITIAL_JOURNALS,
  REPORT_DATASETS,
  formatMillionsLtr,
  formatRial,
  parseNumericInput,
  toPersianDigits,
} from './accountingData';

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
