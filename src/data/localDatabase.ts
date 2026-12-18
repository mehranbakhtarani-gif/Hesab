import Dexie, { type Table } from 'dexie';
import {
  isSharedDeviceId,
  isSharedRecordKey,
  type SharedChange,
  type SharedDeviceId,
  type SharedRecordKey,
} from './sharedSync';

/**
 * Durable local-first persistence primitives.
 *
 * The existing localStorage state remains the app's read source during this
 * migration. These tables provide an IndexedDB journal/outbox foundation;
 * callers must explicitly enqueue business mutations (never startup defaults).
 */
export interface LocalRecordRow {
  key: SharedRecordKey;
  data: unknown;
  updatedAt: string;
  revision: number;
}

export interface LocalOutboxRow {
  id: string;
  deviceId: SharedDeviceId;
  localRevision: number;
  recordKey: SharedRecordKey;
  expectedVersion: number;
  data: unknown;
  deleted: boolean;
  status: 'pending' | 'synced' | 'conflict';
  createdAt: string;
  syncedAt?: string;
  conflict?: unknown;
}

interface LocalMetaRow {
  key: string;
  value: number | string;
}

class HesabLocalDatabase extends Dexie {
  records!: Table<LocalRecordRow, string>;
  outbox!: Table<LocalOutboxRow, string>;
  meta!: Table<LocalMetaRow, string>;

  constructor() {
    super('hesab-local-first-v1');
    this.version(1).stores({
      records: '&key, updatedAt, revision',
      outbox: '&id, deviceId, localRevision, recordKey, status, createdAt, [status+localRevision]',
      meta: '&key',
    });
  }
}

let database: HesabLocalDatabase | null = null;

function getDatabase(): HesabLocalDatabase {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    throw new Error('ذخیره‌سازی پایدار مرورگر در این محیط در دسترس نیست.');
  }
  database ??= new HesabLocalDatabase();
  return database;
}

function getActiveDeviceId(): SharedDeviceId {
  if (typeof window === 'undefined') throw new Error('شناسه دستگاه در دسترس نیست.');
  const deviceId = window.localStorage.getItem('hesab_shared_device_v1') ?? '';
  if (!isSharedDeviceId(deviceId)) {
    throw new Error('ابتدا یکی از سه دستگاه مجاز را انتخاب کنید.');
  }
  return deviceId;
}

/** Persist a local business record atomically with an optional sync outbox item. */
export async function persistLocalRecord(
  recordKey: SharedRecordKey,
  data: unknown,
  options: { expectedVersion?: number; enqueueForSync?: boolean; deleted?: boolean } = {},
): Promise<{ revision: number; outboxId?: string }> {
  if (!isSharedRecordKey(recordKey)) throw new Error('کلید داده برای ذخیره‌سازی مشترک مجاز نیست.');
  const db = getDatabase();
  const now = new Date().toISOString();
  const enqueueForSync = options.enqueueForSync === true;
  const deviceId = enqueueForSync ? getActiveDeviceId() : null;
  const outboxId = enqueueForSync
    ? (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : '')
    : undefined;
  if (enqueueForSync && !outboxId) throw new Error('ساخت شناسه یکتای تغییر ممکن نشد.');

  return db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const currentRevision = await db.meta.get('localRevision');
    const revision = Number(currentRevision?.value ?? 0) + 1;
    await db.meta.put({ key: 'localRevision', value: revision });
    await db.records.put({ key: recordKey, data, updatedAt: now, revision });

    if (enqueueForSync && deviceId && outboxId) {
      await db.outbox.add({
        id: outboxId,
        deviceId,
        localRevision: revision,
        recordKey,
        expectedVersion: Math.max(0, Number(options.expectedVersion ?? 0)),
        data,
        deleted: options.deleted === true,
        status: 'pending',
        createdAt: now,
      });
    }
    return { revision, ...(outboxId ? { outboxId } : {}) };
  });
}

/** Read the durable local copy; localStorage remains the UI read path for now. */
export async function readLocalRecord<T = unknown>(recordKey: SharedRecordKey): Promise<T | undefined> {
  const row = await getDatabase().records.get(recordKey);
  return row?.data as T | undefined;
}

/** Seed a legacy localStorage value once without replacing a newer IndexedDB copy. */
export async function seedLocalRecordIfMissing(recordKey: SharedRecordKey, data: unknown): Promise<boolean> {
  const db = getDatabase();
  return db.transaction('rw', db.records, db.meta, async () => {
    const existing = await db.records.get(recordKey);
    if (existing) return false;
    const currentRevision = await db.meta.get('localRevision');
    const revision = Number(currentRevision?.value ?? 0) + 1;
    await db.meta.put({ key: 'localRevision', value: revision });
    await db.records.add({
      key: recordKey,
      data,
      updatedAt: new Date().toISOString(),
      revision,
    });
    return true;
  });
}

export async function listPendingLocalChanges(limit = 100): Promise<LocalOutboxRow[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  return getDatabase().outbox
    .where('status')
    .equals('pending')
    .sortBy('localRevision')
    .then((rows) => rows.slice(0, safeLimit));
}

/** Mark only acknowledged IDs; unacknowledged items remain pending for retry. */
export async function markLocalChangesSynced(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const db = getDatabase();
  const syncedAt = new Date().toISOString();
  await db.transaction('rw', db.outbox, async () => {
    for (const id of ids) {
      const row = await db.outbox.get(id);
      if (row && row.status === 'pending') {
        await db.outbox.update(id, { status: 'synced', syncedAt });
      }
    }
  });
}

export async function markLocalChangeConflict(id: string, conflict: unknown): Promise<void> {
  await getDatabase().outbox.update(id, { status: 'conflict', conflict });
}

/** Convert a pending journal row to the existing shared API change contract. */
export function toSharedChange(row: LocalOutboxRow): SharedChange {
  return {
    record_key: row.recordKey,
    expected_version: row.expectedVersion,
    data: row.data,
    ...(row.deleted ? { deleted: true } : {}),
  };
}
