import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBankReconciliationBackupPayload,
  isStoredBankReconciliationSession,
  prepareBankReconciliationBackupRestore,
  validateBankReconciliationSessionMetadata,
  type StoredBankReconciliationSession,
} from './bankReconciliationStore';

const session = (sessionId: string): StoredBankReconciliationSession => ({
  version: 1,
  sourceFileName: 'statement.csv',
  savedAt: '2026-12-20T00:00:00.000Z',
  report: {
    sessionId,
    createdAt: '2026-12-20T00:00:00.000Z',
    bankAccountCode: '10201',
    rows: [],
    unmatchedBookLines: [],
    summary: {
      bankAccountCode: '10201',
      statementLineCount: 0,
      bookLineCount: 0,
      matchedAutoCount: 0,
      ambiguousCount: 0,
      unmatchedBankCount: 0,
      unmatchedBookCount: 0,
      duplicateStatementCount: 0,
      confirmedCount: 0,
      pendingReviewCount: 0,
      bookEndingBalanceIrr: null,
      statementNetMovementIrr: 0,
      statementEndingBalanceIrr: null,
      bankVsBookDifferenceIrr: null,
      unmatchedBankNetIrr: 0,
      unmatchedBookNetIrr: 0,
      isFullyReviewed: true,
    },
  },
});

test('stored reconciliation sessions require a versioned report envelope', () => {
  assert.equal(isStoredBankReconciliationSession(session('s-1')), true);
  assert.equal(isStoredBankReconciliationSession({ ...session('s-1'), version: 2 }), false);
  assert.equal(isStoredBankReconciliationSession({ ...session('s-1'), report: { rows: {} } }), false);
});

test('backup restore validates unique sessions and atomically replaces the session namespace', () => {
  const first = session('s-1');
  const second = session('s-2');
  const payload = { version: 1 as const, lastSessionId: 's-2', sessions: [first, second] };
  assert.equal(isBankReconciliationBackupPayload(payload), true);
  const writes = prepareBankReconciliationBackupRestore(payload);
  assert.deepEqual(writes[0], { key: 'bankReconciliation:session:', deletePrefix: true });
  assert.equal(writes[1].key, 'bankReconciliation:session:s-1');
  assert.equal(writes[2].key, 'bankReconciliation:session:s-2');
  assert.deepEqual(writes[3], { key: 'bankReconciliation:lastSession', value: 's-2' });
  assert.equal(isBankReconciliationBackupPayload({ ...payload, lastSessionId: 'missing' }), false);
  assert.equal(isBankReconciliationBackupPayload({ ...payload, sessions: [first, first] }), false);
  const withVoucher = (source: StoredBankReconciliationSession): StoredBankReconciliationSession => ({
    ...source,
    report: {
      ...source.report,
      rows: [{
        statementLine: { id: 'bank-line', rowIndex: 1, date: '1404/09/27', description: 'test', depositIrr: 100, withdrawalIrr: 0 },
        confidence: 'exact_date_amount',
        alternativeCandidates: [],
        isDuplicateInStatement: false,
        duplicateOfRowIds: [],
        reviewStatus: 'confirmed',
        linkedVoucherId: 'voucher-42',
      }],
      summary: { ...source.report.summary, confirmedCount: 1, pendingReviewCount: 0, isFullyReviewed: true },
    },
  });
  assert.equal(isBankReconciliationBackupPayload({
    version: 1, lastSessionId: 's-2', sessions: [withVoucher(first), withVoucher(second)],
  }), false);
});

test('empty backup clears only the active reconciliation namespace', () => {
  const writes = prepareBankReconciliationBackupRestore({ version: 1, lastSessionId: null, sessions: [] });
  assert.deepEqual(writes, [
    { key: 'bankReconciliation:session:', deletePrefix: true },
    { key: 'bankReconciliation:lastSession', value: null },
  ]);
});


const confirmedSession = (sessionId: string, voucherId: string): StoredBankReconciliationSession => ({
  ...session(sessionId),
  report: {
    ...session(sessionId).report,
    rows: [{
      statementLine: { id: `line-${sessionId}`, rowIndex: 1, date: '1404/09/27', description: 'test', depositIrr: 100, withdrawalIrr: 0 },
      confidence: 'exact_date_amount',
      alternativeCandidates: [],
      isDuplicateInStatement: false,
      duplicateOfRowIds: [],
      reviewStatus: 'confirmed',
      linkedVoucherId: voucherId,
    }],
    summary: { ...session(sessionId).report.summary, confirmedCount: 1, pendingReviewCount: 0, isFullyReviewed: true },
  },
});

test('audited reconciliation save rejects a voucher already confirmed by another session', () => {
  const candidate = confirmedSession('s-new', 'voucher-42');
  const existing = [{ key: 'bankReconciliation:session:s-old', value: confirmedSession('s-old', 'voucher-42') }];
  assert.throws(
    () => validateBankReconciliationSessionMetadata(candidate.report, existing),
    /قبلاً در گزارش دیگری تأیید شده است/,
  );
});

test('audited reconciliation save permits updating the same session without self-conflict', () => {
  const candidate = confirmedSession('s-1', 'voucher-42');
  const existing = [{ key: 'bankReconciliation:session:s-1', value: confirmedSession('s-1', 'voucher-42') }];
  assert.doesNotThrow(() => validateBankReconciliationSessionMetadata(candidate.report, existing));
});

test('audited reconciliation save fails closed when prior session metadata is malformed', () => {
  const candidate = confirmedSession('s-new', 'voucher-42');
  const existing = [{ key: 'bankReconciliation:session:s-old', value: { version: 1 } }];
  assert.throws(
    () => validateBankReconciliationSessionMetadata(candidate.report, existing),
    /معتبر نیست/,
  );
});
