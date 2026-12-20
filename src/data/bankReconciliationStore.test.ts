import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBankReconciliationBackupPayload,
  isStoredBankReconciliationSession,
  prepareBankReconciliationBackupRestore,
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
});

test('empty backup clears only the active reconciliation namespace', () => {
  const writes = prepareBankReconciliationBackupRestore({ version: 1, lastSessionId: null, sessions: [] });
  assert.deepEqual(writes, [
    { key: 'bankReconciliation:session:', deletePrefix: true },
    { key: 'bankReconciliation:lastSession', value: null },
  ]);
});
