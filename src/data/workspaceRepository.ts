import {
  INITIAL_ASSETS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CHECKS,
  INITIAL_FIFO_BATCHES,
  INITIAL_INVOICES,
  INITIAL_JOURNALS,
  INITIAL_NOTIFICATIONS,
  INITIAL_SETTINGS,
  USER_ROLES,
} from './accountingData';
import { openHesabDatabase, type HesabDatabase, type HesabOutboxRecord } from './db';
import type {
  AuditLogEntry,
  CheckScheduleItem,
  FiscalSettings,
  FixedAsset,
  FifoBatch,
  InvoiceItem,
  JournalEntry,
  NotificationItem,
  UserRoleId,
} from '../types';

export interface HesabWorkspaceSnapshot {
  journals: JournalEntry[];
  invoices: InvoiceItem[];
  checks: CheckScheduleItem[];
  assets: FixedAsset[];
  batches: FifoBatch[];
  notifications: NotificationItem[];
  settings: FiscalSettings;
  depreciationPosted: boolean;
  auditLogs: AuditLogEntry[];
  isDark: boolean;
  currentRole: UserRoleId;
}

const META_INITIALIZED = 'workspace.initialized';
const META_SETTINGS = 'workspace.settings';
const META_DEPRECIATION = 'workspace.depreciationPosted';
const META_THEME = 'workspace.isDark';
const META_ROLE = 'workspace.currentRole';

function newOperationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `op-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function makeAuditEvent(
  operationId: string,
  action: string,
  entityId: string,
  actorRole: UserRoleId,
  category: AuditLogEntry['category'],
): AuditLogEntry {
  return {
    id: `audit-${operationId}`,
    timestamp: new Date().toISOString(),
    actorRole,
    actorLabel: USER_ROLES[actorRole].label,
    action,
    entityId,
    category,
  };
}

function assertBalancedJournal(entry: JournalEntry): void {
  if (!Number.isFinite(entry.debit) || !Number.isFinite(entry.credit)) {
    throw new Error('مبالغ بدهکار و بستانکار باید عدد معتبر باشند.');
  }
  if (entry.debit < 0 || entry.credit < 0 || Math.abs(entry.debit - entry.credit) > 0.000001) {
    throw new Error('سند حسابداری نامتوازن است؛ ثبت عملیات متوقف شد.');
  }
  if (!Array.isArray(entry.lines) || entry.lines.length < 2) {
    throw new Error('سند باید حداقل دو سطر حسابداری داشته باشد.');
  }
}

async function commitJournalOperation(
  db: HesabDatabase,
  entry: JournalEntry,
  operationId: string,
  operation: HesabOutboxRecord['operation'],
  actorRole: UserRoleId,
  action: string,
): Promise<JournalEntry> {
  assertBalancedJournal(entry);

  return db.transaction('rw', db.journals, db.auditEvents, db.outbox, async () => {
    const priorOperation = await db.outbox.get(operationId);
    if (priorOperation) {
      const existing = await db.journals.get(entry.id);
      if (existing) return existing;
      throw new Error('شناسه عملیات قبلاً مصرف شده اما سند متناظر پیدا نشد.');
    }

    const current = await db.journals.get(entry.id);
    if (operation === 'create' && current) {
      throw new Error('شناسه این سند قبلاً وجود دارد.');
    }
    if (operation === 'post' && (!current || current.status !== 'draft')) {
      throw new Error('فقط سند پیش‌نویس موجود قابل تأیید است.');
    }

    await db.journals.put(entry);
    const audit = makeAuditEvent(operationId, action, entry.id, actorRole, 'journal');
    await db.auditEvents.put(audit);

    const now = new Date().toISOString();
    await db.outbox.add({
      operationId,
      entityType: 'journal',
      entityId: entry.id,
      operation,
      payload: entry,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      retryCount: 0,
    });

    return entry;
  });
}

/**
 * Initializes a fresh Hesab workspace with demo seed records, or loads the
 * already committed workspace. Legacy localStorage is intentionally ignored.
 */
export async function initializeHesabWorkspace(): Promise<HesabWorkspaceSnapshot> {
  const db = await openHesabDatabase();

  return db.transaction(
    'rw',
    [db.workspaceMeta, db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets, db.notifications, db.auditEvents],
    async () => {
      const initialized = await db.workspaceMeta.get(META_INITIALIZED);
      if (!initialized) {
        await db.journals.bulkPut(INITIAL_JOURNALS);
        await db.invoices.bulkPut(INITIAL_INVOICES);
        await db.checks.bulkPut(INITIAL_CHECKS);
        await db.inventoryBatches.bulkPut(INITIAL_FIFO_BATCHES);
        await db.assets.bulkPut(INITIAL_ASSETS);
        await db.notifications.bulkPut(INITIAL_NOTIFICATIONS);
        await db.auditEvents.bulkPut(INITIAL_AUDIT_LOGS);
        const now = new Date().toISOString();
        await db.workspaceMeta.bulkPut([
          { key: META_SETTINGS, value: INITIAL_SETTINGS, updatedAt: now },
          { key: META_DEPRECIATION, value: false, updatedAt: now },
          { key: META_THEME, value: false, updatedAt: now },
          { key: META_ROLE, value: 'accountant', updatedAt: now },
          { key: META_INITIALIZED, value: true, updatedAt: now },
        ]);
      }

      const [journals, invoices, checks, assets, batches, notifications, auditLogs] =
        await Promise.all([
          db.journals.toArray(),
          db.invoices.toArray(),
          db.checks.toArray(),
          db.assets.toArray(),
          db.inventoryBatches.toArray(),
          db.notifications.toArray(),
          db.auditEvents.orderBy('timestamp').reverse().toArray(),
        ]);
      const meta = await db.workspaceMeta.bulkGet([
        META_SETTINGS,
        META_DEPRECIATION,
        META_THEME,
        META_ROLE,
      ]);
      const values = new Map<string, unknown>();
      meta.forEach((item) => {
        if (item) values.set(item.key, item.value);
      });

      return {
        journals,
        invoices,
        checks,
        assets,
        batches,
        notifications,
        auditLogs,
        settings: (values.get(META_SETTINGS) as FiscalSettings | undefined) ?? INITIAL_SETTINGS,
        depreciationPosted: Boolean(values.get(META_DEPRECIATION)),
        isDark: Boolean(values.get(META_THEME)),
        currentRole: (values.get(META_ROLE) as UserRoleId | undefined) ?? 'accountant',
      };
    },
  );
}

export async function createJournalAtomically(
  entry: JournalEntry,
  actorRole: UserRoleId,
): Promise<JournalEntry> {
  const db = await openHesabDatabase();
  return commitJournalOperation(
    db,
    entry,
    newOperationId(),
    'create',
    actorRole,
    `ثبت سند روزنامه: ${entry.description}`,
  );
}

export async function finalizeJournalAtomically(
  id: string,
  actorRole: UserRoleId,
): Promise<JournalEntry> {
  const db = await openHesabDatabase();
  const current = await db.journals.get(id);
  if (!current) throw new Error('سند موردنظر پیدا نشد.');
  if (current.status !== 'draft') throw new Error('این سند قبلاً قطعی شده است.');
  const posted = { ...current, status: 'posted' as const };
  return commitJournalOperation(
    db,
    posted,
    newOperationId(),
    'post',
    actorRole,
    'تأیید قطعی سند پیش‌نویس',
  );
}


export async function readAuditEvents(): Promise<AuditLogEntry[]> {
  const db = await openHesabDatabase();
  return db.auditEvents.orderBy('timestamp').reverse().toArray();
}


/** Clears the disposable demo workspace and recreates a clean baseline atomically. */
export async function resetHesabWorkspace(): Promise<HesabWorkspaceSnapshot> {
  const db = await openHesabDatabase();
  await db.transaction(
    'rw',
    [db.workspaceMeta, db.journals, db.invoices, db.checks, db.inventoryBatches, db.assets, db.notifications, db.auditEvents, db.outbox, db.backups],
    async () => {
      await Promise.all([
        db.workspaceMeta.clear(),
        db.journals.clear(),
        db.invoices.clear(),
        db.checks.clear(),
        db.inventoryBatches.clear(),
        db.assets.clear(),
        db.notifications.clear(),
        db.auditEvents.clear(),
        db.outbox.clear(),
        db.backups.clear(),
      ]);
    },
  );
  return initializeHesabWorkspace();
}
