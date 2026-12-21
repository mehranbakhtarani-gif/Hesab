import { listLocalMetaEntries, readLocalMetaValue } from './localDatabase';
import type { BankReconciliationReport } from './bankReconciliation';

const SESSION_PREFIX = 'bankReconciliation:session:';
const LAST_SESSION_KEY = 'bankReconciliation:lastSession';
export interface StoredBankReconciliationSession {
  version: 1;
  report: BankReconciliationReport;
  sourceFileName: string;
  savedAt: string;
}
export function isStoredBankReconciliationSession(value: unknown): value is StoredBankReconciliationSession {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Partial<StoredBankReconciliationSession>;
  return item.version === 1 && typeof item.sourceFileName === 'string' &&
    item.sourceFileName.length <= 500 && typeof item.savedAt === 'string' &&
    Boolean(item.report) && typeof item.report === 'object' &&
    typeof item.report.sessionId === 'string' && item.report.sessionId.trim().length > 0 &&
    item.report.sessionId.length <= 200 && typeof item.report.createdAt === 'string' &&
    typeof item.report.bankAccountCode === 'string' && item.report.bankAccountCode.length <= 128 &&
    Array.isArray(item.report.rows) && Boolean(item.report.summary) &&
    typeof item.report.summary === 'object' && Array.isArray(item.report.unmatchedBookLines);
}

/** Validate cross-session voucher uniqueness against the metadata snapshot inside the committing transaction. */
export function validateBankReconciliationSessionMetadata(
  report: BankReconciliationReport,
  existing: Array<{ key: string; value: unknown }>,
): void {
  const confirmedVoucherIds = new Set(
    report.rows.filter((row) => row.reviewStatus === 'confirmed' && row.linkedVoucherId)
      .map((row) => row.linkedVoucherId as string),
  );
  for (const { key, value } of existing) {
    if (!key.startsWith(SESSION_PREFIX)) continue;
    const id = key.slice(SESSION_PREFIX.length);
    if (!id || !isStoredBankReconciliationSession(value) || value.report.sessionId !== id) {
      throw new Error('یکی از گزارش‌های قبلی تطبیق بانکی معتبر نیست؛ ذخیرهٔ گزارش جدید متوقف شد.');
    }
    if (id === report.sessionId) continue;
    const conflict = value.report.rows.find((row) =>
      row.reviewStatus === 'confirmed' && row.linkedVoucherId && confirmedVoucherIds.has(row.linkedVoucherId),
    );
    if (conflict) throw new Error(`سند ${conflict.linkedVoucherId} قبلاً در گزارش دیگری تأیید شده است؛ تخصیص تکراری مجاز نیست.`);
  }
}

/** Prepare one reconciliation save for inclusion in the caller's audited durable transaction. */
export async function prepareBankReconciliationSessionSave(
  report: BankReconciliationReport,
  sourceFileName: string,
): Promise<{
  session: StoredBankReconciliationSession;
  metaEntries: Array<{ key: string; value?: unknown; deletePrefix?: boolean }>;
  backupPayload: BankReconciliationBackupPayload;
  validateExisting: (existing: Array<{ key: string; value: unknown }>) => void;
}> {
  if (!report.sessionId || report.sessionId.length > 200 || sourceFileName.length > 500) {
    throw new Error('شناسه گزارش یا نام فایل تطبیق بانکی معتبر نیست.');
  }
  const session: StoredBankReconciliationSession = {
    version: 1, report, sourceFileName, savedAt: new Date().toISOString(),
  };
  const existingRows = await listLocalMetaEntries(SESSION_PREFIX);
  const existingSessions = existingRows.map(({ key, value }) => {
    const id = key.slice(SESSION_PREFIX.length);
    if (!id || !isStoredBankReconciliationSession(value) || value.report.sessionId !== id) {
      throw new Error('یکی از گزارش‌های قبلی تطبیق بانکی معتبر نیست؛ ذخیرهٔ گزارش جدید متوقف شد.');
    }
    return value;
  });
  const confirmedVoucherIds = new Set(
    report.rows.filter((row) => row.reviewStatus === 'confirmed' && row.linkedVoucherId)
      .map((row) => row.linkedVoucherId as string),
  );
  for (const previous of existingSessions) {
    if (previous.report.sessionId === report.sessionId) continue;
    const conflict = previous.report.rows.find((row) =>
      row.reviewStatus === 'confirmed' && row.linkedVoucherId && confirmedVoucherIds.has(row.linkedVoucherId),
    );
    if (conflict) throw new Error(`سند ${conflict.linkedVoucherId} قبلاً در گزارش دیگری تأیید شده است؛ تخصیص تکراری مجاز نیست.`);
  }
  const expectedRows = existingRows
    .map(({ key, value }) => ({ key, value }))
    .sort((a, b) => a.key.localeCompare(b.key));
  const validateExisting = (existing: Array<{ key: string; value: unknown }>) => {
    validateBankReconciliationSessionMetadata(report, existing);
    const currentRows = existing
      .filter((entry) => entry.key.startsWith(SESSION_PREFIX))
      .map(({ key, value }) => ({ key, value }))
      .sort((a, b) => a.key.localeCompare(b.key));
    if (JSON.stringify(currentRows) !== JSON.stringify(expectedRows)) {
      throw new Error('گزارش‌های تطبیق بانکی هم‌زمان تغییر کرده‌اند؛ ذخیره را دوباره اجرا کنید تا هیچ گزارشی از صف همگام‌سازی حذف نشود.');
    }
  };
  const sessions = [...existingSessions.filter((item) => item.report.sessionId !== report.sessionId), session];
  const allConfirmed = new Set<string>();
  for (const item of sessions) {
    for (const row of item.report.rows) {
      if (row.reviewStatus !== 'confirmed' || !row.linkedVoucherId) continue;
      if (allConfirmed.has(row.linkedVoucherId)) throw new Error(`سند ${row.linkedVoucherId} در بیش از یک گزارش تأیید شده است.`);
      allConfirmed.add(row.linkedVoucherId);
    }
  }
  const backupPayload: BankReconciliationBackupPayload = { version: 1, lastSessionId: report.sessionId, sessions };
  if (!isBankReconciliationBackupPayload(backupPayload)) {
    throw new Error('بستهٔ پشتیبان تطبیق بانکی پس از آماده‌سازی معتبر نیست.');
  }
  return {
    session,
    metaEntries: [
      { key: SESSION_PREFIX + report.sessionId, value: session },
      { key: LAST_SESSION_KEY, value: report.sessionId },
    ],
    backupPayload,
    validateExisting,
  };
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
  return entries;
}
