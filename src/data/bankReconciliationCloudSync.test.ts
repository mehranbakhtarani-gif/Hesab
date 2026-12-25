import test from 'node:test';
import assert from 'node:assert/strict';
import { createBankReconciliationCloudSession } from './bankReconciliationCloudSync';
import type { StoredBankReconciliationSession } from './bankReconciliationStore';

const reviewedSession: StoredBankReconciliationSession = {
  version: 1,
  sourceFileName: 'private-statement.csv',
  savedAt: '2026-12-25T10:00:00.000Z',
  report: {
    sessionId: 'bank-session-1',
    createdAt: '2026-12-25T09:00:00.000Z',
    bankAccountCode: '10201',
    rows: [{
      statementLine: {
        id: 'bank-row-1',
        rowIndex: 1,
        date: '1404/10/04',
        description: 'test transaction',
        depositIrr: 1000,
        withdrawalIrr: 0,
      },
      confidence: 'exact_date_amount',
      alternativeCandidates: [],
      isDuplicateInStatement: false,
      duplicateOfRowIds: [],
      reviewStatus: 'confirmed',
      linkedVoucherId: 'voucher-1',
      reviewedBy: 'reviewer',
      reviewedAt: '2026-12-25T09:30:00.000Z',
    }],
    unmatchedBookLines: [],
    summary: {
      bankAccountCode: '10201',
      statementLineCount: 1,
      bookLineCount: 1,
      matchedAutoCount: 1,
      ambiguousCount: 0,
      unmatchedBankCount: 0,
      unmatchedBookCount: 0,
      duplicateStatementCount: 0,
      confirmedCount: 1,
      pendingReviewCount: 0,
      bookEndingBalanceIrr: 1000,
      statementNetMovementIrr: 1000,
      statementEndingBalanceIrr: 1000,
      bankVsBookDifferenceIrr: 0,
      unmatchedBankNetIrr: 0,
      unmatchedBookNetIrr: 0,
      isFullyReviewed: true,
    },
  },
  reviewEvents: [{
    version: 1,
    eventId: 'review-event-1',
    sessionId: 'bank-session-1',
    statementRowId: 'bank-row-1',
    reviewStatus: 'confirmed',
    linkedVoucherId: 'voucher-1',
    reviewedBy: 'reviewer',
    reviewedAt: '2026-12-25T09:30:00.000Z',
  }],
};

test('cloud contract separates immutable baseline from append-only review decisions', () => {
  const payload = createBankReconciliationCloudSession(reviewedSession);
  assert.equal(payload.session_id, 'bank-session-1');
  assert.equal(payload.schema_version, 1);
  assert.equal(payload.baseline.sessionId, 'bank-session-1');
  const rows = payload.baseline.rows as Array<Record<string, unknown>>;
  assert.equal(rows[0].reviewStatus, 'pending_review');
  assert.equal(rows[0].linkedVoucherId, undefined);
  assert.equal(payload.review_events.length, 1);
  assert.equal(payload.review_events[0].eventId, 'review-event-1');
  assert.equal('sourceFileName' in payload, false);
  assert.equal(JSON.stringify(payload).includes('private-statement.csv'), false);
});

test('cloud baseline does not claim that a mutable review decision is part of the baseline', () => {
  const first = createBankReconciliationCloudSession(reviewedSession);
  const second = createBankReconciliationCloudSession({
    ...reviewedSession,
    report: {
      ...reviewedSession.report,
      rows: reviewedSession.report.rows.map((row) => ({
        ...row,
        reviewStatus: 'rejected',
        linkedVoucherId: undefined,
        reviewedBy: 'another reviewer',
      })),
      summary: { ...reviewedSession.report.summary, confirmedCount: 0, pendingReviewCount: 1, isFullyReviewed: false },
    },
  });
  assert.deepEqual(first.baseline, second.baseline);
});
