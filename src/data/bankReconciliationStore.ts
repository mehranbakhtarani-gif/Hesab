import { readLocalMetaValue, persistLocalRecords } from './localDatabase';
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
    typeof item.savedAt === 'string' && Boolean(item.report) &&
    typeof item.report === 'object' && typeof item.report.sessionId === 'string' &&
    Array.isArray(item.report.rows) && Boolean(item.report.summary);
}

/** Save a device-local reconciliation session and its recovery pointer atomically in IndexedDB. */
export async function saveBankReconciliationSession(
  report: BankReconciliationReport,
  sourceFileName: string,
): Promise<StoredBankReconciliationSession> {
  const session: StoredBankReconciliationSession = {
    version: 1,
    report,
    sourceFileName,
    savedAt: new Date().toISOString(),
  };
  await persistLocalRecords([], [
    { key: SESSION_PREFIX + report.sessionId, value: session },
    { key: LAST_SESSION_KEY, value: report.sessionId },
  ]);
  return session;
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
