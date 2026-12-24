import test from 'node:test';
import assert from 'node:assert/strict';
import { applyReconciliationDecision, buildBookBankLines, parseBankStatementInput, reconcileBankStatement } from './bankReconciliation';
import type { JournalEntry } from '../types';

const entry = (overrides: Partial<JournalEntry> = {}): JournalEntry => ({
  id: 'j-1', docNumber: '1001', date: '1405/02/10', description: 'واریز مشتری', accountCode: '10201', accountName: 'بانک ملت',
  debit: 12_500_000, credit: 0, status: 'قطعی', reference: 'TRX-7788', ...overrides,
});

test('parses Persian CSV and JSON bank statements with safe non-negative amounts', () => {
  const csv = parseBankStatementInput('تاریخ,شرح,واریز,برداشت,مانده,مرجع\n۱۴۰۵/۰۲/۱۰,واریز مشتری,۱۲,۵۰۰,۰۰۰,۰,۱۲,۵۰۰,۰۰۰,TRX-7788');
  assert.equal(csv.length, 0); // comma-grouped amounts must be quoted in CSV
  const quoted = parseBankStatementInput('۱۴۰۵/۰۲/۱۰,"واریز، مشتری",12500000,0,12500000,TRX-7788');
  assert.equal(quoted.length, 1);
  assert.equal(quoted[0].depositIrr, 12_500_000);
  const json = parseBankStatementInput(JSON.stringify([{ date: '۱۴۰۵/۰۲/۱۰', deposit: '۱۲,۵۰۰,۰۰۰', ref: 'TRX-7788' }]));
  assert.equal(json[0].depositIrr, 12_500_000);
  assert.equal(parseBankStatementInput('garbage').length, 0);
});

test('suggests exact reference/date matches but requires reviewer confirmation', () => {
  const books = buildBookBankLines([entry()], '10201');
  assert.equal(books.length, 1);
  const report = reconcileBankStatement({ statementLines: [{ id: 's-1', rowIndex: 1, date: '1405/02/10', description: 'واریز', referenceNumber: 'TRX-7788', depositIrr: 12_500_000, withdrawalIrr: 0 }], bookLines: books, bankAccountCode: '10201' });
  assert.equal(report.rows[0].confidence, 'exact_ref_amount');
  assert.equal(report.rows[0].reviewStatus, 'pending_review');
  assert.equal(report.summary.matchedAutoCount, 1);
  const reviewed = applyReconciliationDecision(report, { statementRowId: 's-1', reviewStatus: 'confirmed', linkedVoucherId: 'j-1', reviewedBy: 'auditor', reviewedAt: '2026-12-20T00:00:00Z' });
  assert.equal(reviewed.summary.confirmedCount, 1);
  assert.equal(reviewed.summary.isFullyReviewed, true);
});

test('does not auto-match duplicate statement rows or reserve one book line twice', () => {
  const books = buildBookBankLines([entry()], '10201');
  const line = { id: 's-1', rowIndex: 1, date: '1405/02/10', description: 'واریز', referenceNumber: 'TRX-7788', depositIrr: 12_500_000, withdrawalIrr: 0 };
  const report = reconcileBankStatement({ statementLines: [line, { ...line, id: 's-2', rowIndex: 2 }], bookLines: books, bankAccountCode: '10201' });
  assert.equal(report.summary.matchedAutoCount, 1);
  assert.equal(report.summary.duplicateStatementCount, 1);
  assert.equal(report.rows[1].isDuplicateInStatement, true);
});

test('filters bank ledger rows by exact account code and posted status', () => {
  const rows = buildBookBankLines([entry(), entry({ id: 'draft', status: 'پیش‌نویس' }), entry({ id: 'cash', accountCode: '10101' })], '10201');
  assert.deepEqual(rows.map(x => x.lineKey), ['j-1']);
});

test('does not fabricate an ending balance from period movements', () => {
  const report = reconcileBankStatement({
    statementLines: [{ id: 's-1', rowIndex: 1, date: '1405/02/10', description: 'واریز', depositIrr: 12_500_000, withdrawalIrr: 0 }],
    bookLines: buildBookBankLines([entry()], '10201'),
    bankAccountCode: '10201',
  });
  assert.equal(report.summary.bookEndingBalanceIrr, null);
  assert.equal(report.summary.bankVsBookDifferenceIrr, null);
});

test('confirmation only accepts a suggested voucher and prevents duplicate allocation', () => {
  const books = buildBookBankLines([entry()], '10201');
  const line = { id: 's-1', rowIndex: 1, date: '1405/02/10', description: 'واریز', referenceNumber: 'TRX-7788', depositIrr: 12_500_000, withdrawalIrr: 0 };
  const report = reconcileBankStatement({ statementLines: [line, { ...line, id: 's-2', rowIndex: 2, date: '1405/02/11' }], bookLines: books, bankAccountCode: '10201', maxDateDiffDays: 3 });
  assert.throws(() => applyReconciliationDecision(report, { statementRowId: 's-1', reviewStatus: 'confirmed', linkedVoucherId: 'not-a-candidate', reviewedBy: 'auditor', reviewedAt: '2026-12-20T00:00:00Z' }));
  const first = applyReconciliationDecision(report, { statementRowId: 's-1', reviewStatus: 'confirmed', linkedVoucherId: 'j-1', reviewedBy: 'auditor', reviewedAt: '2026-12-20T00:00:00Z' });
  assert.throws(() => applyReconciliationDecision(first, { statementRowId: 's-2', reviewStatus: 'confirmed', linkedVoucherId: 'j-1', reviewedBy: 'auditor', reviewedAt: '2026-12-20T00:01:00Z' }));
});



test('rejects a row when either amount or an explicitly supplied balance is malformed', () => {
  const json = parseBankStatementInput(JSON.stringify([
    { date: '1405/02/10', deposit: '100', withdrawal: 'نامعتبر' },
    { date: '1405/02/10', deposit: '100', withdrawal: '0', balance: '12.5' },
    { date: '1405/02/10', deposit: '100', withdrawal: '0', balance: '0' },
  ]));
  assert.equal(json.length, 1);
  assert.equal(json[0].reportedBalanceIrr, 0);
  const csv = parseBankStatementInput('1405/02/10,تراکنش,100,خراب,0,REF-1');
  assert.equal(csv.length, 0);
});

test('validates Esfand leap days and computes exact day distance across Jalali year boundaries', () => {
  const invalidEsfand = parseBankStatementInput('1404/12/30,نامعتبر,100,0,INV-1');
  assert.equal(invalidEsfand.length, 0);
  const leapDay = parseBankStatementInput('1403/12/30,روز کبیسه,100,0,LEAP-1');
  assert.equal(leapDay.length, 1);
  const book = { lineKey: 'year-edge', voucherId: 'year-edge', voucherNumber: 'Y-1', date: '1403/12/30', description: 'تراکنش پایان سال', debitIrr: 100, creditIrr: 0 };
  const report = reconcileBankStatement({
    statementLines: [{ id: 'new-year', rowIndex: 1, date: '1404/01/01', description: 'روز اول سال', depositIrr: 100, withdrawalIrr: 0 }],
    bookLines: [book], bankAccountCode: '10201', maxDateDiffDays: 1,
  });
  assert.equal(report.rows[0].suggestedMatch?.dateDiffDays, 1);
  assert.equal(report.rows[0].confidence, 'similar_near_date');
});

test('rejects signed, decimal, and mixed-text amounts instead of silently turning them positive', () => {
  const parsed = parseBankStatementInput(JSON.stringify([
    { date: '1405/02/10', deposit: '-500' },
    { date: '1405/02/10', deposit: '12.5' },
    { date: '1405/02/10', deposit: 'abc123' },
    { date: '1405/02/10', deposit: '۱۲٬۵۰۰٬۰۰۰' },
  ]));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].depositIrr, 12_500_000);
});
