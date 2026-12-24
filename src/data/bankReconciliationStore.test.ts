import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBankReconciliationBackupPayload,
  isStoredBankReconciliationSession,
  prepareBankReconciliationBackupRestore,
  createBankReconciliationReviewEvent,
  isBankReconciliationReviewEvent,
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


test('review decisions become validated, versioned audit events and survive backup restore', () => {
  const decision = {
    statementRowId: 'bank-line-1',
    reviewStatus: 'confirmed' as const,
    linkedVoucherId: 'voucher-42',
    reviewedBy: 'مدیر مالی',
    reviewedAt: '2026-12-24T10:00:00.000Z',
    reviewNote: 'مبلغ و مرجع بررسی شد',
  };
  const event = createBankReconciliationReviewEvent('s-1', decision, 'event-1');
  assert.equal(isBankReconciliationReviewEvent(event), true);
  assert.equal(isBankReconciliationReviewEvent({ ...event, eventId: '' }), false);
  assert.equal(isBankReconciliationReviewEvent({ ...event, linkedVoucherId: undefined }), false);
  assert.equal(isBankReconciliationReviewEvent({ ...event, sessionId: 's-2' }), true);
  const base = session('s-1');
  const audited = {
    ...base,
    report: {
      ...base.report,
      rows: [{
        statementLine: { id: 'bank-line-1', rowIndex: 1, date: '1404/09/27', description: 'test', depositIrr: 100, withdrawalIrr: 0 },
        confidence: 'exact_date_amount' as const,
        alternativeCandidates: [],
        isDuplicateInStatement: false,
        duplicateOfRowIds: [],
        reviewStatus: 'confirmed' as const,
        linkedVoucherId: 'voucher-42',
      }],
    },
    reviewEvents: [event],
  };
  assert.equal(isStoredBankReconciliationSession(audited), true);
  assert.equal(isStoredBankReconciliationSession({ ...audited, reviewEvents: [event, event] }), false);
  assert.equal(isStoredBankReconciliationSession({ ...audited, reviewEvents: [{ ...event, sessionId: 's-2' }] }), false);
  assert.equal(isStoredBankReconciliationSession({ ...audited, reviewEvents: [{ ...event, statementRowId: 'missing-row' }] }), false);
  const backup = { version: 1 as const, lastSessionId: 's-1', sessions: [audited] };
  assert.equal(isBankReconciliationBackupPayload(backup), true);
  const restored = prepareBankReconciliationBackupRestore(backup);
  assert.deepEqual(restored[1].value, audited);
});
