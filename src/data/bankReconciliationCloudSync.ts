import {
  applyBankReconciliationBatch,
  pullBankReconciliationChanges,
} from './sharedSync';
import {
  blockBankReconciliationCloudOutbox,
  completeBankReconciliationCloudOutbox,
  listPendingBankReconciliationCloudOutbox,
  listBlockedBankReconciliationCloudOutbox,
  loadBankReconciliationSession,
  mergeIncomingBankReconciliationSession,
  type StoredBankReconciliationSession,
} from './bankReconciliationStore';
import {
  readLocalMetaValue,
  persistLocalMetaEntriesAtomically,
} from './localDatabase';
import type { BankReconciliationReport } from './bankReconciliation';

const CLOUD_CURSOR_KEY = 'bankReconciliation:cloudCursor';

export interface BankReconciliationCloudSession {
  session_id: string;
  schema_version: 1;
  baseline: Record<string, unknown>;
  review_events: Array<Record<string, unknown>>;
}

/** Build the immutable report baseline; all mutable review state lives in append-only events. */
export function createBankReconciliationCloudSession(
  session: StoredBankReconciliationSession,
): BankReconciliationCloudSession {
  const report = session.report;
  const rows = report.rows.map((row) => ({
    ...row,
    reviewStatus: 'pending_review' as const,
    linkedVoucherId: undefined,
    reviewNote: undefined,
    reviewedBy: undefined,
    reviewedAt: undefined,
  }));
  const baseline: BankReconciliationReport = {
    ...report,
    rows,
    summary: {
      ...report.summary,
      confirmedCount: 0,
      pendingReviewCount: rows.length,
      isFullyReviewed: rows.length === 0,
    },
  };
  return {
    session_id: report.sessionId,
    schema_version: 1,
    baseline: baseline as unknown as Record<string, unknown>,
    review_events: (session.reviewEvents ?? []) as unknown as Array<Record<string, unknown>>,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isBankReport(value: unknown): value is BankReconciliationReport {
  return isRecord(value) && typeof value.sessionId === 'string' &&
    Array.isArray(value.rows) && Array.isArray(value.unmatchedBookLines) &&
    isRecord(value.summary) && value.rows.every((row) =>
      isRecord(row) && isRecord(row.statementLine) && typeof row.statementLine.id === 'string');
}

/** Publish committed local sessions. Transport failures leave the exact operation in IndexedDB for retry. */
export async function drainBankReconciliationCloudOutbox(): Promise<{
  uploaded: number;
  pending: number;
  blocked: number;
}> {
  const pending = await listPendingBankReconciliationCloudOutbox();
  let uploaded = 0;
  let blocked = 0;
  for (const entry of pending) {
    try {
      await applyBankReconciliationBatch(
        [createBankReconciliationCloudSession(entry.value.session)],
        entry.value.operationId,
      );
      await completeBankReconciliationCloudOutbox(entry.value.operationId);
      uploaded += 1;
    } catch (error) {
      const failure = error as Error & { status?: number; code?: string };
      if (failure.status === 409 || failure.status === 422) {
        await blockBankReconciliationCloudOutbox(
          entry.value.operationId,
          failure.code ? failure.code + ': ' + failure.message : failure.message,
        );
        blocked += 1;
        continue;
      }
      // A timeout, offline device or expired session must never roll back the local review.
      break;
    }
  }
  const remaining = await listPendingBankReconciliationCloudOutbox();
  const blockedEntries = await listBlockedBankReconciliationCloudOutbox();
  return { uploaded, pending: remaining.length, blocked: blockedEntries.length };
}

/** Pull the append-only cloud journal and merge it into IndexedDB without last-writer-wins replacement. */
export async function pullBankReconciliationCloudChanges(): Promise<{
  applied: number;
  cursor: number;
  hasMore: boolean;
}> {
  let cursor = Number(await readLocalMetaValue<unknown>(CLOUD_CURSOR_KEY) ?? 0);
  if (!Number.isSafeInteger(cursor) || cursor < 0) cursor = 0;
  let applied = 0;
  let hasMore = false;
  let pages = 0;

  do {
    const page = await pullBankReconciliationChanges(cursor);
    const groups = new Map<string, { baseline?: unknown; events: unknown[] }>();
    for (const change of page.changes) {
      const sessionId = String(change.session_id ?? '');
      if (!sessionId) throw new Error('رویداد ابری تطبیق بانکی شناسهٔ گزارش ندارد.');
      const group = groups.get(sessionId) ?? { events: [] };
      if (change.event_type === 'baseline') group.baseline = change.payload;
      else if (change.event_type === 'review_event') group.events.push(change.payload);
      else if (change.event_type !== 'tombstone') throw new Error('نوع رویداد ابری تطبیق بانکی پشتیبانی نمی‌شود.');
      groups.set(sessionId, group);
    }

    for (const [sessionId, group] of groups) {
      const local = await loadBankReconciliationSession(sessionId);
      const baseline = group.baseline ?? local?.report;
      if (!isBankReport(baseline)) {
        // Do not advance the cursor past an event whose baseline is unavailable.
        throw new Error('مبنای گزارش تطبیق بانکی در دستگاه موجود نیست؛ همگام‌سازی متوقف شد.');
      }
      const incoming: StoredBankReconciliationSession = {
        version: 1,
        report: baseline,
        sourceFileName: local?.sourceFileName ?? 'فایل صورت‌حساب فقط روی دستگاه مبدأ نگهداری می‌شود',
        savedAt: new Date().toISOString(),
        reviewEvents: [...(local?.reviewEvents ?? []), ...group.events.filter(isRecord)] as StoredBankReconciliationSession['reviewEvents'],
      };
      await mergeIncomingBankReconciliationSession(incoming, false);
      applied += group.events.length + (group.baseline ? 1 : 0);
    }

    cursor = page.cursor;
    hasMore = page.hasMore;
    pages += 1;
    if (pages >= 20 && hasMore) break;
  } while (hasMore);

  await persistLocalMetaEntriesAtomically([{ key: CLOUD_CURSOR_KEY, value: cursor }]);
  return { applied, cursor, hasMore };
}
