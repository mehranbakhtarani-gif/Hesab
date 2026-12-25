import { listLocalMetaEntries, readLocalMetaValue, persistLocalMetaEntriesAtomically, deleteLocalMetaValue } from './localDatabase';
import type { BankReconciliationReport, ReconciliationDecision } from './bankReconciliation';

const SESSION_PREFIX = 'bankReconciliation:session:';
const LAST_SESSION_KEY = 'bankReconciliation:lastSession';
const CLOUD_OUTBOX_PREFIX = 'bankReconciliation:cloudOutbox:';

export interface BankReconciliationCloudOutboxEntry {
  operationId: string;
  session: StoredBankReconciliationSession;
  createdAt: string;
  status: 'pending' | 'blocked';
  lastError?: string;
}
export interface BankReconciliationReviewEvent {
  version: 1;
  eventId: string;
  sessionId: string;
  statementRowId: string;
  reviewStatus: ReconciliationDecision['reviewStatus'];
  linkedVoucherId?: string;
  reviewedBy: string;
  reviewedAt: string;
  reviewNote?: string;
  /** Event IDs explicitly superseded by this human review decision. */
  resolvesEventIds?: string[];
}

export interface StoredBankReconciliationSession {
  version: 1;
  report: BankReconciliationReport;
  sourceFileName: string;
  savedAt: string;
  /** Append-only local audit history; absent on legacy sessions created before this field existed. */
  reviewEvents?: BankReconciliationReviewEvent[];
  /** Rows blocked by a confirmed voucher already used in another local report. */
  externalConflictRowIds?: string[];
}

export function isBankReconciliationReviewEvent(value: unknown): value is BankReconciliationReviewEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Partial<BankReconciliationReviewEvent>;
  return event.version === 1 && typeof event.eventId === 'string' && event.eventId.trim().length > 0 &&
    typeof event.sessionId === 'string' && event.sessionId.trim().length > 0 &&
    typeof event.statementRowId === 'string' && event.statementRowId.trim().length > 0 &&
    ['pending_review', 'confirmed', 'rejected', 'adjusted'].includes(String(event.reviewStatus)) &&
    typeof event.reviewedBy === 'string' && event.reviewedBy.trim().length > 0 &&
    typeof event.reviewedAt === 'string' && event.reviewedAt.trim().length > 0 &&
    (event.reviewStatus !== 'confirmed' || (typeof event.linkedVoucherId === 'string' && event.linkedVoucherId.trim().length > 0)) &&
    (event.linkedVoucherId === undefined || (typeof event.linkedVoucherId === 'string' && event.linkedVoucherId.trim().length > 0)) &&
    (event.reviewNote === undefined || typeof event.reviewNote === 'string') &&
    (event.resolvesEventIds === undefined || (
      Array.isArray(event.resolvesEventIds) &&
      event.resolvesEventIds.every((id) => typeof id === 'string' && id.trim().length > 0) &&
      new Set(event.resolvesEventIds).size === event.resolvesEventIds.length
    ));
}

export function createBankReconciliationReviewEvent(
  sessionId: string,
  decision: ReconciliationDecision,
  eventId: string,
  resolvesEventIds: string[] = [],
): BankReconciliationReviewEvent {
  if (!sessionId.trim() || !eventId.trim()) throw new Error('شناسهٔ گزارش و رویداد ممیزی الزامی است.');
  if (!decision.statementRowId.trim() || !decision.reviewedBy.trim() || !decision.reviewedAt.trim()) {
    throw new Error('مشخصات تصمیم بازبین برای ثبت در سابقهٔ ممیزی کامل نیست.');
  }
  if (decision.reviewStatus === 'confirmed' && !decision.linkedVoucherId?.trim()) {
    throw new Error('تأیید تطبیق بدون شناسهٔ سند قابل ثبت نیست.');
  }
  return {
    version: 1,
    eventId,
    sessionId,
    statementRowId: decision.statementRowId,
    reviewStatus: decision.reviewStatus,
    ...(decision.linkedVoucherId ? { linkedVoucherId: decision.linkedVoucherId } : {}),
    reviewedBy: decision.reviewedBy,
    reviewedAt: decision.reviewedAt,
    ...(decision.reviewNote !== undefined ? { reviewNote: decision.reviewNote } : {}),
    ...(resolvesEventIds.length ? { resolvesEventIds: [...new Set(resolvesEventIds)] } : {}),
  };
}

export function isStoredBankReconciliationSession(value: unknown): value is StoredBankReconciliationSession {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Partial<StoredBankReconciliationSession>;
  if (!(item.version === 1 && typeof item.sourceFileName === 'string' &&
    typeof item.savedAt === 'string' && Boolean(item.report) &&
    typeof item.report === 'object' && typeof item.report.sessionId === 'string' &&
    Array.isArray(item.report.rows) && Boolean(item.report.summary))) return false;
  if (item.reviewEvents === undefined) return true;
  if (!Array.isArray(item.reviewEvents) || !item.reviewEvents.every(isBankReconciliationReviewEvent)) return false;
  const eventIds = item.reviewEvents.map((event) => event.eventId);
  const validEvents = new Set(eventIds).size === eventIds.length && item.reviewEvents.every((event) =>
    event.sessionId === item.report?.sessionId &&
    item.report?.rows.some((row) => row.statementLine.id === event.statementRowId) &&
    (event.resolvesEventIds ?? []).every((resolvedId) => resolvedId !== event.eventId && eventIds.includes(resolvedId)),
  );
  if (!validEvents) return false;
  if (item.externalConflictRowIds === undefined) return true;
  return Array.isArray(item.externalConflictRowIds) &&
    new Set(item.externalConflictRowIds).size === item.externalConflictRowIds.length &&
    item.externalConflictRowIds.every((rowId) =>
      typeof rowId === 'string' && item.report?.rows.some((row) => row.statementLine.id === rowId),
    );
}

/** Save a device-local reconciliation session and its recovery pointer atomically in IndexedDB. */
function stableReviewJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableReviewJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableReviewJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

function reconciliationBaseline(report: BankReconciliationReport): unknown {
  return {
    sessionId: report.sessionId,
    bankAccountCode: report.bankAccountCode,
    unmatchedBookLines: report.unmatchedBookLines,
    rows: report.rows.map((row) => ({
      statementLine: row.statementLine,
      confidence: row.confidence,
      suggestedMatch: row.suggestedMatch,
      alternativeCandidates: row.alternativeCandidates,
      isDuplicateInStatement: row.isDuplicateInStatement,
      duplicateOfRowIds: row.duplicateOfRowIds,
    })),
  };
}

function activeReviewEvents(events: BankReconciliationReviewEvent[]): Map<string, BankReconciliationReviewEvent[]> {
  const superseded = new Set(events.flatMap((event) => event.resolvesEventIds ?? []));
  const activeByRow = new Map<string, BankReconciliationReviewEvent[]>();
  for (const event of events) {
    if (superseded.has(event.eventId)) continue;
    const rows = activeByRow.get(event.statementRowId) ?? [];
    rows.push(event);
    activeByRow.set(event.statementRowId, rows);
  }
  for (const rows of activeByRow.values()) {
    rows.sort((left, right) => left.reviewedAt.localeCompare(right.reviewedAt) || left.eventId.localeCompare(right.eventId));
  }
  return activeByRow;
}

export function getBankReconciliationReviewConflicts(session: StoredBankReconciliationSession): string[] {
  const activeByRow = activeReviewEvents(session.reviewEvents ?? []);
  const conflicts = new Set([
    ...(session.externalConflictRowIds ?? []),
    ...Array.from(activeByRow.entries()).filter(([, events]) => events.length > 1).map(([rowId]) => rowId),
  ]);
  const rowByVoucher = new Map<string, string>();
  for (const [rowId, events] of activeByRow) {
    if (events.length !== 1 || events[0].reviewStatus !== 'confirmed' || !events[0].linkedVoucherId) continue;
    const previousRow = rowByVoucher.get(events[0].linkedVoucherId);
    if (previousRow && previousRow !== rowId) {
      conflicts.add(previousRow);
      conflicts.add(rowId);
    } else {
      rowByVoucher.set(events[0].linkedVoucherId, rowId);
    }
  }
  return Array.from(conflicts);
}

function rebuildReportFromReviewEvents(
  baseline: BankReconciliationReport,
  events: BankReconciliationReviewEvent[],
): BankReconciliationReport {
  const activeByRow = activeReviewEvents(events);
  const conflictedRows = new Set(
    Array.from(activeByRow.entries()).filter(([, rows]) => rows.length > 1).map(([rowId]) => rowId),
  );
  const eventByRow = new Map<string, BankReconciliationReviewEvent>();
  for (const [rowId, rows] of activeByRow) {
    if (rows.length === 1) eventByRow.set(rowId, rows[0]);
  }

  const voucherRows = new Map<string, string>();
  for (const [rowId, event] of eventByRow) {
    if (event.reviewStatus !== 'confirmed' || !event.linkedVoucherId) continue;
    const previousRow = voucherRows.get(event.linkedVoucherId);
    if (previousRow && previousRow !== rowId) {
      conflictedRows.add(previousRow);
      conflictedRows.add(rowId);
    } else {
      voucherRows.set(event.linkedVoucherId, rowId);
    }
  }

  const rows = baseline.rows.map((row) => {
    const rowId = row.statementLine.id;
    const event = eventByRow.get(rowId);
    if (conflictedRows.has(rowId)) {
      return {
        ...row,
        reviewStatus: 'pending_review' as const,
        linkedVoucherId: undefined,
        reviewedBy: undefined,
        reviewedAt: undefined,
        reviewNote: undefined,
      };
    }
    // Preserve legacy reviewed rows that predate the append-only event log.
    if (!event) return row;
    if (event.reviewStatus === 'confirmed') {
      const allowed = [row.suggestedMatch, ...row.alternativeCandidates]
        .some((candidate) => candidate?.voucherId === event.linkedVoucherId);
      if (!allowed) throw new Error('تصمیم همتای بانکی به سندی خارج از گزینه‌های معتبر این گردش اشاره می‌کند.');
    }
    return {
      ...row,
      reviewStatus: event.reviewStatus,
      linkedVoucherId: event.linkedVoucherId,
      reviewedBy: event.reviewedBy,
      reviewedAt: event.reviewedAt,
      reviewNote: event.reviewNote,
    };
  });
  const confirmedCount = rows.filter((row) => row.reviewStatus === 'confirmed').length;
  const pendingReviewCount = rows.filter((row) => row.reviewStatus === 'pending_review').length;
  return {
    ...baseline,
    rows,
    summary: {
      ...baseline.summary,
      confirmedCount,
      pendingReviewCount,
      isFullyReviewed: pendingReviewCount === 0,
    },
  };
}

/** Merge an authenticated peer/cloud snapshot by immutable review-event ID. */
export async function mergeIncomingBankReconciliationSession(
  incoming: unknown,
  publishToCloud = true,
): Promise<{ session: StoredBankReconciliationSession; conflictRowIds: string[] }> {
  if (!isStoredBankReconciliationSession(incoming)) {
    throw new Error('بستهٔ تطبیق بانکی دریافتی معتبر نیست.');
  }
  const sessionId = incoming.report.sessionId;
  let mergedSession: StoredBankReconciliationSession = incoming;
  let externalConflictRowIds: string[] = [];

  // Read, merge and persist the session inside one IndexedDB metadata transaction.
  // Concurrent peer packets therefore cannot overwrite one another's review events.
  await persistLocalMetaEntriesAtomically([
    { key: SESSION_PREFIX + sessionId, value: incoming },
    { key: LAST_SESSION_KEY, value: sessionId },
  ], undefined, (existingEntries, proposedEntries) => {
    const currentValue = existingEntries.find((entry) => entry.key === SESSION_PREFIX + sessionId)?.value;
    if (currentValue !== undefined && !isStoredBankReconciliationSession(currentValue)) {
      throw new Error('نسخهٔ محلی این گزارش معتبر نیست؛ دریافت همتا متوقف شد.');
    }
    const existing = isStoredBankReconciliationSession(currentValue) ? currentValue : undefined;
    if (existing && stableReviewJson(reconciliationBaseline(existing.report)) !==
        stableReviewJson(reconciliationBaseline(incoming.report))) {
      throw new Error('مبنای صورت‌حساب این گزارش در دو دستگاه یکسان نیست؛ گزارش به‌صورت خودکار ادغام نشد.');
    }

    const existingEvents = existing?.reviewEvents ?? [];
    const incomingEvents = incoming.reviewEvents ?? [];
    const byId = new Map<string, BankReconciliationReviewEvent>();
    for (const event of [...existingEvents, ...incomingEvents]) {
      const previous = byId.get(event.eventId);
      if (previous && stableReviewJson(previous) !== stableReviewJson(event)) {
        throw new Error('شناسهٔ رویداد ممیزی با دو محتوای متفاوت دریافت شد.');
      }
      byId.set(event.eventId, event);
    }

    // Migrate reviewed rows from pre-event-log local sessions into immutable events.
    const representedRows = new Set(Array.from(byId.values(), (event) => event.statementRowId));
    const legacyRows = (existing?.report.rows ?? incoming.report.rows).filter((row) =>
      row.reviewStatus !== 'pending_review' && !representedRows.has(row.statementLine.id),
    );
    for (const row of legacyRows) {
      const legacyEvent = createBankReconciliationReviewEvent(sessionId, {
        statementRowId: row.statementLine.id,
        reviewStatus: row.reviewStatus,
        linkedVoucherId: row.linkedVoucherId,
        reviewedBy: row.reviewedBy ?? 'Legacy local review',
        reviewedAt: row.reviewedAt ?? existing?.savedAt ?? incoming.savedAt,
        reviewNote: row.reviewNote,
      }, globalThis.crypto?.randomUUID?.() ?? '', []);
      byId.set(legacyEvent.eventId, legacyEvent);
    }

    const events = Array.from(byId.values()).sort((left, right) =>
      left.reviewedAt.localeCompare(right.reviewedAt) || left.eventId.localeCompare(right.eventId),
    );
    const baseline = existing?.report ?? incoming.report;
    const report = rebuildReportFromReviewEvents(baseline, events);
    const savedAtCandidates = [existing?.savedAt, incoming.savedAt]
      .filter((value): value is string => Boolean(value)).sort();
    const savedAt = savedAtCandidates[savedAtCandidates.length - 1] ?? incoming.savedAt;
    // Keep source statement metadata on this device; raw files never come from cloud.
    const sourceFileName = existing?.sourceFileName ?? incoming.sourceFileName;
    mergedSession = { version: 1, report, sourceFileName, savedAt, reviewEvents: events };

    const otherConfirmedVoucherIds = new Set<string>();
    for (const { key, value } of existingEntries) {
      if (!key.startsWith(SESSION_PREFIX) || key === SESSION_PREFIX + sessionId) continue;
      if (!isStoredBankReconciliationSession(value)) throw new Error('یکی از گزارش‌های محلی تطبیق بانکی معتبر نیست.');
      for (const row of value.report.rows) {
        if (row.reviewStatus === 'confirmed' && row.linkedVoucherId) otherConfirmedVoucherIds.add(row.linkedVoucherId);
      }
    }
    externalConflictRowIds = mergedSession.report.rows
      .filter((row) => row.reviewStatus === 'confirmed' && row.linkedVoucherId && otherConfirmedVoucherIds.has(row.linkedVoucherId))
      .map((row) => row.statementLine.id);
    if (externalConflictRowIds.length) {
      const conflictSet = new Set(externalConflictRowIds);
      const rows = mergedSession.report.rows.map((row) => conflictSet.has(row.statementLine.id)
        ? { ...row, reviewStatus: 'pending_review' as const, linkedVoucherId: undefined, reviewedBy: undefined, reviewedAt: undefined }
        : row);
      const confirmedCount = rows.filter((row) => row.reviewStatus === 'confirmed').length;
      const pendingReviewCount = rows.filter((row) => row.reviewStatus === 'pending_review').length;
      mergedSession = {
        ...mergedSession,
        externalConflictRowIds,
        report: {
          ...mergedSession.report,
          rows,
          summary: { ...mergedSession.report.summary, confirmedCount, pendingReviewCount, isFullyReviewed: pendingReviewCount === 0 },
        },
      };
    } else {
      mergedSession = { ...mergedSession, externalConflictRowIds: [] };
    }

    const existingEventIds = new Set(existingEvents.map((event) => event.eventId));
    const hasNewEvents = events.some((event) => !existingEventIds.has(event.eventId));
    const resolved = proposedEntries.map((entry) => entry.key === SESSION_PREFIX + sessionId
      ? { ...entry, value: mergedSession }
      : entry);
    if (!publishToCloud || (existing && !hasNewEvents)) return resolved;

    const operationId = globalThis.crypto?.randomUUID?.();
    if (!operationId) throw new Error('ساخت شناسهٔ امن صف ابری برای گزارش دریافتی ممکن نشد.');
    const cloudEntry: BankReconciliationCloudOutboxEntry = {
      operationId,
      session: mergedSession,
      createdAt: new Date().toISOString(),
      status: 'pending',
    };
    return [...resolved, { key: CLOUD_OUTBOX_PREFIX + operationId, value: cloudEntry }];
  });

  return {
    session: mergedSession,
    conflictRowIds: getBankReconciliationReviewConflicts(mergedSession),
  };
}

/** Save a device-local reconciliation session and, when requested, its P2P publication intent in one IndexedDB transaction. */
export async function saveBankReconciliationSession(
  report: BankReconciliationReport,
  sourceFileName: string,
  decision?: ReconciliationDecision,
  publishToPeers = false,
): Promise<StoredBankReconciliationSession> {
  const session: StoredBankReconciliationSession = {
    version: 1,
    report,
    sourceFileName,
    savedAt: new Date().toISOString(),
  };
  let persistedSession = session;
  const confirmedVoucherIds = new Set(
    report.rows.filter((row) => row.reviewStatus === 'confirmed' && row.linkedVoucherId)
      .map((row) => row.linkedVoucherId as string),
  );
  await persistLocalMetaEntriesAtomically([
    { key: SESSION_PREFIX + report.sessionId, value: session },
    { key: LAST_SESSION_KEY, value: report.sessionId },
  ], (existingEntries) => {
    for (const { key, value } of existingEntries) {
      if (!key.startsWith(SESSION_PREFIX)) continue;
      const existingId = key.slice(SESSION_PREFIX.length);
      if (existingId === report.sessionId) continue;
      if (!isStoredBankReconciliationSession(value)) {
        throw new Error('یکی از گزارش‌های قبلی تطبیق بانکی معتبر نیست؛ ذخیرهٔ گزارش جدید متوقف شد.');
      }
      const conflict = value.report.rows.find((row) =>
        row.reviewStatus === 'confirmed' && row.linkedVoucherId && confirmedVoucherIds.has(row.linkedVoucherId),
      );
      if (conflict) {
        throw new Error(`سند ${conflict.linkedVoucherId} قبلاً در گزارش دیگری تأیید شده است؛ تخصیص تکراری مجاز نیست.`);
      }
    }
  }, (existingEntries, proposedEntries) => {
    const existingSession = existingEntries.find((entry) => entry.key === SESSION_PREFIX + report.sessionId)?.value;
    if (existingSession !== undefined && !isStoredBankReconciliationSession(existingSession)) {
      throw new Error('گزارش قبلی این تطبیق معتبر نیست؛ برای جلوگیری از حذف سابقه، ذخیره متوقف شد.');
    }
    const previousEvents = existingSession && isStoredBankReconciliationSession(existingSession)
      ? [...(existingSession.reviewEvents ?? [])] : [];
    const representedRows = new Set(previousEvents.map((event) => event.statementRowId));
    const legacyRows = (existingSession && isStoredBankReconciliationSession(existingSession)
      ? existingSession.report.rows : report.rows).filter((row) =>
        row.reviewStatus !== 'pending_review' && !representedRows.has(row.statementLine.id),
      );
    for (const row of legacyRows) {
      previousEvents.push(createBankReconciliationReviewEvent(report.sessionId, {
        statementRowId: row.statementLine.id,
        reviewStatus: row.reviewStatus,
        linkedVoucherId: row.linkedVoucherId,
        reviewedBy: row.reviewedBy ?? 'Legacy local review',
        reviewedAt: row.reviewedAt ?? (isStoredBankReconciliationSession(existingSession) ? existingSession.savedAt : session.savedAt),
        reviewNote: row.reviewNote,
      }, crypto.randomUUID(), []));
    }
    const resolvesEventIds = decision
      ? previousEvents.filter((event) => event.statementRowId === decision.statementRowId).map((event) => event.eventId)
      : [];
    const nextEvent = decision
      ? createBankReconciliationReviewEvent(report.sessionId, decision, crypto.randomUUID(), resolvesEventIds)
      : undefined;
    const externalConflictRowIds = (existingSession && isStoredBankReconciliationSession(existingSession)
      ? (existingSession.externalConflictRowIds ?? []) : [])
      .filter((rowId) => rowId !== decision?.statementRowId);
    persistedSession = {
      ...session,
      ...(externalConflictRowIds.length ? { externalConflictRowIds } : {}),
      reviewEvents: nextEvent ? [...previousEvents, nextEvent] : previousEvents,
    };
    const operationId = globalThis.crypto?.randomUUID?.();
    if (!operationId) throw new Error('ساخت شناسهٔ امن صف همگام‌سازی ابری ممکن نشد.');
    const cloudOutboxEntry: BankReconciliationCloudOutboxEntry = {
      operationId,
      session: persistedSession,
      createdAt: new Date().toISOString(),
      status: 'pending',
    };
    return [
      ...proposedEntries.map((entry) => entry.key === SESSION_PREFIX + report.sessionId
        ? { ...entry, value: persistedSession }
        : entry),
      { key: CLOUD_OUTBOX_PREFIX + operationId, value: cloudOutboxEntry },
    ];
  }, (_existingEntries, _proposedEntries, resolvedEntries) => {
    if (!publishToPeers) return [];
    const stored = resolvedEntries.find((entry) => entry.key === SESSION_PREFIX + report.sessionId)?.value;
    if (!isStoredBankReconciliationSession(stored)) {
      throw new Error('گزارش تطبیق بانکی پیش از انتشار در صف پایدار معتبر نیست.');
    }
    const id = crypto.randomUUID();
    return [{
      id,
      createdAt: new Date().toISOString(),
      packet: {
        type: 'BANK_RECONCILIATION_SESSION',
        fromName: 'Hesab device',
        payload: stored,
        sentAt: stored.savedAt,
      },
    }];
  });
  return persistedSession;
}

export async function loadBankReconciliationSession(sessionId: string): Promise<StoredBankReconciliationSession | null> {
  if (!sessionId.trim() || sessionId.length > 200) return null;
  const value = await readLocalMetaValue<unknown>(SESSION_PREFIX + sessionId);
  if (value === undefined) return null;
  if (!isStoredBankReconciliationSession(value) || value.report.sessionId !== sessionId) {
    throw new Error('گزارش تطبیق بانکی محلی معتبر نیست؛ همگام‌سازی متوقف شد.');
  }
  return value;
}

/** Recover the most recently saved report; malformed pointers/data fail closed. */
export async function loadLastBankReconciliationSession(): Promise<StoredBankReconciliationSession | null> {
  const sessionId = await readLocalMetaValue<unknown>(LAST_SESSION_KEY);
  if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 200) return null;
  const session = await readLocalMetaValue<unknown>(SESSION_PREFIX + sessionId);
  if (!isStoredBankReconciliationSession(session) || session.report.sessionId !== sessionId) {
    throw new Error('اطلاعات ذخیره‌شدهٔ تطبیق بانکی معتبر نیست؛ برای جلوگیری از حذف داده‌ها حفظ شد.');
  }
  return session;
}


export interface BankReconciliationBackupPayload {
  version: 1;
  lastSessionId: string | null;
  sessions: StoredBankReconciliationSession[];
}

export function isBankReconciliationBackupPayload(value: unknown): value is BankReconciliationBackupPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const payload = value as Partial<BankReconciliationBackupPayload>;
  if (payload.version !== 1 || !Array.isArray(payload.sessions) ||
      !payload.sessions.every(isStoredBankReconciliationSession)) return false;
  const ids = payload.sessions.map((session) => session.report.sessionId);
  if (new Set(ids).size !== ids.length) return false;
  const confirmedVoucherIds = new Set<string>();
  for (const session of payload.sessions) {
    for (const row of session.report.rows) {
      if (row.reviewStatus !== 'confirmed' || !row.linkedVoucherId) continue;
      if (confirmedVoucherIds.has(row.linkedVoucherId)) return false;
      confirmedVoucherIds.add(row.linkedVoucherId);
    }
  }
  if (payload.lastSessionId === null) return true;
  return typeof payload.lastSessionId === 'string' && ids.includes(payload.lastSessionId);
}

/** Export every durable reconciliation report and the current-session pointer. */
export async function exportBankReconciliationBackup(): Promise<BankReconciliationBackupPayload> {
  const [lastSessionId, rows] = await Promise.all([
    readLocalMetaValue<unknown>(LAST_SESSION_KEY),
    listLocalMetaEntries(SESSION_PREFIX),
  ]);
  if (lastSessionId !== undefined && lastSessionId !== null &&
      (typeof lastSessionId !== 'string' || !lastSessionId || lastSessionId.length > 200)) {
    throw new Error('نشانگر آخرین تطبیق بانکی معتبر نیست؛ پشتیبان‌گیری متوقف شد.');
  }
  const sessions = rows.map(({ key, value }) => {
    const sessionId = key.slice(SESSION_PREFIX.length);
    if (!sessionId || !isStoredBankReconciliationSession(value) || value.report.sessionId !== sessionId) {
      throw new Error('یکی از گزارش‌های تطبیق بانکی قابل اعتبارسنجی نیست؛ پشتیبان‌گیری متوقف شد.');
    }
    return value;
  });
  const pointer = typeof lastSessionId === 'string' ? lastSessionId : null;
  if (pointer && !sessions.some((session) => session.report.sessionId === pointer)) {
    throw new Error('گزارش اشاره‌شده توسط نشانگر آخرین تطبیق پیدا نشد؛ پشتیبان‌گیری متوقف شد.');
  }
  return { version: 1, lastSessionId: pointer, sessions };
}

/** Prepare metadata writes so backup restore can commit them with accounting records in one IndexedDB transaction. */
export function prepareBankReconciliationBackupRestore(
  value: unknown,
): Array<{ key: string; value?: unknown; deletePrefix?: boolean }> {
  if (!isBankReconciliationBackupPayload(value)) {
    throw new Error('بخش تطبیق بانکی در فایل پشتیبان نامعتبر است.');
  }
  const entries: Array<{ key: string; value?: unknown; deletePrefix?: boolean }> = [
    { key: SESSION_PREFIX, deletePrefix: true },
    ...value.sessions.map((session) => ({
    key: SESSION_PREFIX + session.report.sessionId,
    value: session,
  })),
  ];
  entries.push({ key: LAST_SESSION_KEY, value: value.lastSessionId });
  entries.push({ key: CLOUD_OUTBOX_PREFIX, deletePrefix: true });
  for (const session of value.sessions) {
    const operationId = globalThis.crypto?.randomUUID?.();
    if (!operationId) throw new Error('ساخت شناسهٔ صف ابری برای بازیابی تطبیق بانکی ممکن نشد.');
    entries.push({
      key: CLOUD_OUTBOX_PREFIX + operationId,
      value: {
        operationId,
        session,
        createdAt: new Date().toISOString(),
        status: 'pending',
      } satisfies BankReconciliationCloudOutboxEntry,
    });
  }
  return entries;
}


export async function listPendingBankReconciliationCloudOutbox(): Promise<Array<{ key: string; value: BankReconciliationCloudOutboxEntry }>> {
  const entries = await listLocalMetaEntries(CLOUD_OUTBOX_PREFIX);
  return entries.filter((entry): entry is { key: string; value: BankReconciliationCloudOutboxEntry } =>
    Boolean(entry.value) && typeof entry.value === 'object' &&
    typeof (entry.value as BankReconciliationCloudOutboxEntry).operationId === 'string' &&
    isStoredBankReconciliationSession((entry.value as BankReconciliationCloudOutboxEntry).session) &&
    (entry.value as BankReconciliationCloudOutboxEntry).status === 'pending'
  ).sort((left, right) => left.value.createdAt.localeCompare(right.value.createdAt));
}

export async function listBlockedBankReconciliationCloudOutbox(): Promise<Array<{ key: string; value: BankReconciliationCloudOutboxEntry }>> {
  const entries = await listLocalMetaEntries(CLOUD_OUTBOX_PREFIX);
  return entries.filter((entry): entry is { key: string; value: BankReconciliationCloudOutboxEntry } =>
    Boolean(entry.value) && typeof entry.value === 'object' &&
    typeof (entry.value as BankReconciliationCloudOutboxEntry).operationId === 'string' &&
    isStoredBankReconciliationSession((entry.value as BankReconciliationCloudOutboxEntry).session) &&
    (entry.value as BankReconciliationCloudOutboxEntry).status === 'blocked'
  ).sort((left, right) => left.value.createdAt.localeCompare(right.value.createdAt));
}

export async function completeBankReconciliationCloudOutbox(operationId: string): Promise<void> {
  await deleteLocalMetaValue(CLOUD_OUTBOX_PREFIX + operationId);
}

export async function blockBankReconciliationCloudOutbox(operationId: string, reason: string): Promise<void> {
  const key = CLOUD_OUTBOX_PREFIX + operationId;
  const current = await readLocalMetaValue<unknown>(key);
  if (!current || typeof current !== 'object') return;
  const entry = current as BankReconciliationCloudOutboxEntry;
  await persistLocalMetaEntriesAtomically([{
    key,
    value: { ...entry, status: 'blocked', lastError: reason.slice(0, 500) },
  }]);
}
