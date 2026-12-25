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
  remoteVersion?: number;
  deleted?: boolean;
}

export interface LocalPeerPublicationIntentRow {
  id: string;
  packet: unknown;
  createdAt: string;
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
  value: unknown;
}

/** Immutable request snapshot retained until the server acknowledges its operation_id. */
export interface PreparedSyncBatch {
  id: 'active';
  operationId: string;
  rows: LocalOutboxRow[];
  createdAt: string;
}

class HesabLocalDatabase extends Dexie {
  records!: Table<LocalRecordRow, string>;
  outbox!: Table<LocalOutboxRow, string>;
  meta!: Table<LocalMetaRow, string>;
  syncBatches!: Table<PreparedSyncBatch, string>;
  peerPublications!: Table<LocalPeerPublicationIntentRow, string>;

  constructor() {
    super('hesab-local-first-v1');
    this.version(1).stores({
      records: '&key, updatedAt, revision',
      outbox: '&id, deviceId, localRevision, recordKey, status, createdAt, [status+localRevision]',
      meta: '&key',
    });
    this.version(2).stores({
      records: '&key, updatedAt, revision',
      outbox: '&id, deviceId, localRevision, recordKey, status, createdAt, [status+localRevision]',
      meta: '&key',
      syncBatches: '&id, createdAt',
    });
    this.version(3).stores({
      records: '&key, updatedAt, revision',
      outbox: '&id, deviceId, localRevision, recordKey, status, createdAt, [status+localRevision]',
      meta: '&key',
      syncBatches: '&id, createdAt',
      peerPublications: '&id, createdAt',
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

export function normalizeLocalSyncDeviceId(value: unknown): SharedDeviceId | null {
  return isSharedDeviceId(typeof value === 'string' ? value : '') ? value as SharedDeviceId : null;
}

/** Read the selected sync identity from durable local metadata, never localStorage. */
async function getActiveDeviceId(db: HesabLocalDatabase): Promise<SharedDeviceId | null> {
  return normalizeLocalSyncDeviceId((await db.meta.get('activeSyncDeviceId'))?.value);
}

/** Device identity is required only when sync has completed its bootstrap. */
export function shouldQueueLocalSync(enqueueForSync: boolean, syncBootstrapped: boolean): boolean {
  return enqueueForSync && syncBootstrapped;
}

function stableJsonValue(value: unknown): string | undefined {
  try {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) return undefined;
    const normalize = (item: unknown): unknown => {
      if (Array.isArray(item)) return item.map(normalize);
      if (item && typeof item === 'object') {
        return Object.fromEntries(Object.entries(item as Record<string, unknown>)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, nested]) => [key, normalize(nested)]));
      }
      return item;
    };
    return JSON.stringify(normalize(JSON.parse(serialized)));
  } catch {
    return undefined;
  }
}

/** Compare JSON-backed business values without treating object key order as a mutation. */
export function isSameLocalRecordValue(
  existing: Pick<LocalRecordRow, 'data' | 'deleted'> | undefined,
  data: unknown,
  deleted = false,
): boolean {
  if (!existing || (existing.deleted === true) !== deleted) return false;
  const previous = stableJsonValue(existing.data);
  const next = stableJsonValue(data);
  return previous !== undefined && next !== undefined && previous === next;
}

/** Persist a local business record atomically with an optional sync outbox item. */
export async function persistLocalRecord(
  recordKey: SharedRecordKey,
  data: unknown,
  options: { expectedVersion?: number; enqueueForSync?: boolean; deleted?: boolean; allowConflictQueue?: boolean } = {},
): Promise<{ revision: number; outboxId?: string }> {
  if (!isSharedRecordKey(recordKey)) throw new Error('کلید داده برای ذخیره‌سازی مشترک مجاز نیست.');
  const db = getDatabase();
  const now = new Date().toISOString();
  const enqueueForSync = options.enqueueForSync === true;

  return db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const syncReady = (await db.meta.get('syncBootstrapped'))?.value === true;
    const shouldQueue = shouldQueueLocalSync(enqueueForSync, syncReady);
    const deviceId = shouldQueue ? await getActiveDeviceId(db) : null;
    const outboxId = shouldQueue && deviceId
      ? (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : '')
      : undefined;
    if (shouldQueue && deviceId && !outboxId) throw new Error('ساخت شناسه یکتای تغییر ممکن نشد.');
    const existing = await db.records.get(recordKey);
    const currentRevision = await db.meta.get('localRevision');
    const revision = Number(currentRevision?.value ?? 0) + 1;
    await db.meta.put({ key: 'localRevision', value: revision });
    await db.records.put({
      key: recordKey, data, updatedAt: now, revision,
      ...(existing?.remoteVersion !== undefined ? { remoteVersion: existing.remoteVersion } : {}),
      deleted: options.deleted === true,
    });

    let queuedId: string | undefined;
    const pending = enqueueForSync
      ? await db.outbox.where({ recordKey, status: 'pending' }).first()
      : undefined;
    const openConflicts = enqueueForSync
      ? (await db.meta.toArray()).filter((row) => {
          if (!row.key.startsWith('syncConflict:') || !row.value || typeof row.value !== 'object') return false;
          const conflict = row.value as LocalSyncConflict;
          return conflict.recordKey === recordKey && conflict.status === 'open';
        })
      : [];
    if (openConflicts.length && !options.allowConflictQueue) {
      // Keep the latest local edit inside the conflict instead of publishing it
      // before the user explicitly chooses which version should win.
      for (const conflictRow of openConflicts) {
        const conflict = conflictRow.value as LocalSyncConflict;
        await db.meta.put({
          key: conflictRow.key,
          value: { ...conflict, localData: data, localDeleted: options.deleted === true },
        });
      }
    }
    if (enqueueForSync && syncReady && !deviceId &&
        (!openConflicts.length || options.allowConflictQueue)) {
      const deferred = await db.meta.get('syncIdentityDeferredRecordKeys');
      const keys = Array.isArray(deferred?.value) ? deferred.value.filter((key): key is SharedRecordKey => isSharedRecordKey(String(key))) : [];
      await db.meta.put({ key: 'syncIdentityDeferredRecordKeys', value: [...new Set([...keys, recordKey])] });
    }
    if (enqueueForSync && syncReady && deviceId && outboxId &&
        (!openConflicts.length || options.allowConflictQueue)) {
      // Coalesce edits to one pending row per record. The original expected
      // server version is retained until the server acknowledges the change.
      const id = pending?.id ?? outboxId;
      const expectedVersion = Math.max(0, Number(
        options.expectedVersion ?? pending?.expectedVersion ?? existing?.remoteVersion ?? 0,
      ));
      const row: LocalOutboxRow = {
        id, deviceId, localRevision: revision, recordKey, expectedVersion,
        data, deleted: options.deleted === true, status: 'pending',
        createdAt: pending?.createdAt ?? now,
      };
      if (pending) await db.outbox.put(row);
      else await db.outbox.add(row);
      queuedId = id;
    }
    return { revision, ...(queuedId ? { outboxId: queuedId } : {}) };
  });
}


/** Persist several related shared records and their outbox rows in one IndexedDB transaction. */
export function isSamePeerPublicationIntent(
  existing: Pick<LocalPeerPublicationIntentRow, 'id' | 'packet'>,
  incoming: Pick<LocalPeerPublicationIntentRow, 'id' | 'packet'>,
): boolean {
  return existing.id === incoming.id && stableJsonValue(existing.packet) === stableJsonValue(incoming.packet);
}

export async function persistLocalRecords(
  records: Array<{
    recordKey: SharedRecordKey;
    data: unknown;
    options?: { expectedVersion?: number; enqueueForSync?: boolean; deleted?: boolean; allowConflictQueue?: boolean; skipIfUnchanged?: boolean };
  }>,
  metaEntries: Array<{ key: string; value?: unknown; deletePrefix?: boolean }> = [],
  peerPublicationIntents: Array<{ id: string; packet: unknown }> | { id: string; packet: unknown } = [],
): Promise<Array<{ recordKey: SharedRecordKey; revision: number; outboxId?: string }>> {
  const normalizedPeerPublicationIntents = Array.isArray(peerPublicationIntents) ? peerPublicationIntents : [peerPublicationIntents];
  if (!records.length && !metaEntries.length && !normalizedPeerPublicationIntents.length) return [];
  const keys = records.map((record) => record.recordKey);
  if (new Set(keys).size !== keys.length) throw new Error('هر کلید مشترک باید فقط یک‌بار در بسته ذخیره‌سازی باشد.');
  if (records.some((record) => !isSharedRecordKey(record.recordKey))) {
    throw new Error('کلید داده برای ذخیره‌سازی مشترک مجاز نیست.');
  }
  const intentIds = new Set<string>();
  for (const intent of normalizedPeerPublicationIntents) {
    if (!intent.id.trim() || intent.id !== intent.id.trim() || intentIds.has(intent.id)) {
      throw new Error('شناسهٔ قصد انتشار P2P معتبر یا یکتا نیست.');
    }
    intentIds.add(intent.id);
    const serializedPacket = JSON.stringify(intent.packet);
    if (!serializedPacket || !intent.packet ||
        typeof intent.packet !== 'object' || Array.isArray(intent.packet)) {
      throw new Error('بستهٔ قصد انتشار P2P باید یک شیء JSON معتبر باشد.');
    }
  }
  const db = getDatabase();
  const now = new Date().toISOString();

  return db.transaction('rw', db.records, db.outbox, db.meta, db.peerPublications, async () => {
    const existingRows = new Map<SharedRecordKey, LocalRecordRow | undefined>();
    for (const record of records) existingRows.set(record.recordKey, await db.records.get(record.recordKey));
    const recordsToPersist = records.filter((record) =>
      !(record.options?.skipIfUnchanged &&
        isSameLocalRecordValue(existingRows.get(record.recordKey), record.data, record.options?.deleted === true)),
    );
    const enqueueRecords = recordsToPersist.filter((record) => record.options?.enqueueForSync === true);
    const syncReady = (await db.meta.get('syncBootstrapped'))?.value === true;
    const shouldQueue = shouldQueueLocalSync(enqueueRecords.length > 0, syncReady);
    const deviceId = shouldQueue ? await getActiveDeviceId(db) : null;
    const outboxIds = new Map<SharedRecordKey, string>();
    if (shouldQueue && deviceId) {
      for (const record of enqueueRecords) {
        const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : '';
        if (!id) throw new Error('ساخت شناسه یکتای تغییر ممکن نشد.');
        outboxIds.set(record.recordKey, id);
      }
    }
    const results: Array<{ recordKey: SharedRecordKey; revision: number; outboxId?: string }> = [];
    let revision = Number((await db.meta.get('localRevision'))?.value ?? 0);
    for (const record of records) {
      const { recordKey, data } = record;
      const options = record.options ?? {};
      const existing = existingRows.get(recordKey);
      if (options.skipIfUnchanged && isSameLocalRecordValue(existing, data, options.deleted === true)) {
        results.push({ recordKey, revision: existing?.revision ?? revision });
        continue;
      }
      revision += 1;
      await db.records.put({
        key: recordKey, data, updatedAt: now, revision,
        ...(existing?.remoteVersion !== undefined ? { remoteVersion: existing.remoteVersion } : {}),
        deleted: options.deleted === true,
      });
      const enqueue = options.enqueueForSync === true;
      const pending = enqueue ? await db.outbox.where({ recordKey, status: 'pending' }).first() : undefined;
      const openConflicts = enqueue
        ? (await db.meta.toArray()).filter((row) => {
            if (!row.key.startsWith('syncConflict:') || !row.value || typeof row.value !== 'object') return false;
            const conflict = row.value as LocalSyncConflict;
            return conflict.recordKey === recordKey && conflict.status === 'open';
          })
        : [];
      if (openConflicts.length && !options.allowConflictQueue) {
        for (const conflictRow of openConflicts) {
          const conflict = conflictRow.value as LocalSyncConflict;
          await db.meta.put({
            key: conflictRow.key,
            value: { ...conflict, localData: data, localDeleted: options.deleted === true },
          });
        }
      }
      if (enqueue && syncReady && !deviceId && (!openConflicts.length || options.allowConflictQueue)) {
        const deferred = await db.meta.get('syncIdentityDeferredRecordKeys');
        const deferredKeys = Array.isArray(deferred?.value) ? deferred.value.filter((key): key is SharedRecordKey => isSharedRecordKey(String(key))) : [];
        await db.meta.put({ key: 'syncIdentityDeferredRecordKeys', value: [...new Set([...deferredKeys, recordKey])] });
      }
      let queuedId: string | undefined;
      const proposedId = outboxIds.get(recordKey);
      if (enqueue && syncReady && deviceId && proposedId &&
          (!openConflicts.length || options.allowConflictQueue)) {
        queuedId = pending?.id ?? proposedId;
        const row: LocalOutboxRow = {
          id: queuedId, deviceId, localRevision: revision, recordKey,
          expectedVersion: Math.max(0, Number(options.expectedVersion ?? pending?.expectedVersion ?? existing?.remoteVersion ?? 0)),
          data, deleted: options.deleted === true, status: 'pending',
          createdAt: pending?.createdAt ?? now,
        };
        if (pending) await db.outbox.put(row);
        else await db.outbox.add(row);
      }
      results.push({ recordKey, revision, ...(queuedId ? { outboxId: queuedId } : {}) });
    }
    if (recordsToPersist.length) await db.meta.put({ key: 'localRevision', value: revision });
    if (normalizedPeerPublicationIntents.length && recordsToPersist.length) {
      for (const peerPublicationIntent of normalizedPeerPublicationIntents) {
        const intent: LocalPeerPublicationIntentRow = {
          id: peerPublicationIntent.id,
          packet: peerPublicationIntent.packet,
          createdAt: now,
        };
        const existingIntent = await db.peerPublications.get(intent.id);
        if (existingIntent && !isSamePeerPublicationIntent(existingIntent, intent)) {
          throw new Error('شناسهٔ قصد انتشار P2P قبلاً برای بستهٔ دیگری استفاده شده است.');
        }
        if (!existingIntent) await db.peerPublications.add(intent);
      }
    }
    for (const entry of metaEntries) {
      if (!entry.key || entry.key === 'localRevision') throw new Error('کلید فرادادهٔ ذخیره‌سازی معتبر نیست.');
      if (entry.deletePrefix) {
        if ('value' in entry) throw new Error('حذف پیشوند فراداده نباید هم‌زمان مقدار داشته باشد.');
        await db.meta.where('key').startsWith(entry.key).delete();
        continue;
      }
      if (!('value' in entry)) throw new Error('مقدار فراداده برای ذخیره‌سازی الزامی است.');
      await db.meta.put({ key: entry.key, value: entry.value });
    }
    return results;
  });
}

/** List P2P publication intents committed atomically with canonical local records. */
export async function listPendingPeerPublicationIntents(limit = 50): Promise<LocalPeerPublicationIntentRow[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  return getDatabase().peerPublications.orderBy('createdAt').limit(safeLimit).toArray();
}

/** Remove an intent only after its immutable packet is durable in the peer operation journal. */
export async function deletePeerPublicationIntent(id: string): Promise<void> {
  if (!id.trim()) throw new Error('شناسهٔ قصد انتشار P2P معتبر نیست.');
  await getDatabase().peerPublications.delete(id);
}

/** Atomically validate and persist device-local metadata, including cross-record invariants. */
export async function persistLocalMetaEntriesAtomically(
  entries: Array<{ key: string; value: unknown }>,
  validate?: (existing: Array<{ key: string; value: unknown }>) => void,
  resolveEntries?: (
    existing: Array<{ key: string; value: unknown }>,
    proposed: Array<{ key: string; value: unknown }>,
  ) => Array<{ key: string; value: unknown }>,
  resolvePeerPublicationIntents?: (
    existing: Array<{ key: string; value: unknown }>,
    proposed: Array<{ key: string; value: unknown }>,
    resolved: Array<{ key: string; value: unknown }>,
  ) => LocalPeerPublicationIntentRow[],
): Promise<void> {
  if (!entries.length) return;
  if (entries.some((entry) => !entry.key || entry.key === 'localRevision')) {
    throw new Error('کلید فرادادهٔ ذخیره‌سازی معتبر نیست.');
  }
  const db = getDatabase();
  await db.transaction('rw', db.meta, db.peerPublications, async () => {
    const existing = (await db.meta.toArray()).map(({ key, value }) => ({ key, value }));
    validate?.(existing);
    const resolvedEntries = resolveEntries?.(existing, entries) ?? entries;
    if (resolvedEntries.some((entry) => !entry.key || entry.key === 'localRevision')) {
      throw new Error('کلید فرادادهٔ ذخیره‌سازی معتبر نیست.');
    }
    for (const entry of resolvedEntries) await db.meta.put(entry);
    const publicationIntents = resolvePeerPublicationIntents?.(existing, entries, resolvedEntries) ?? [];
    const intentIds = new Set<string>();
    for (const intent of publicationIntents) {
      if (!intent.id?.trim() || !intent.createdAt?.trim() || !intent.packet ||
          typeof intent.packet !== 'object' || intentIds.has(intent.id)) {
        throw new Error('قصد انتشار P2P برای فرادادهٔ محلی معتبر نیست.');
      }
      intentIds.add(intent.id);
      await db.peerPublications.add(intent);
    }
  });
}

/** Read or remove durable metadata used by startup recovery protocols. */
export async function readLocalMetaValue<T = unknown>(key: string): Promise<T | undefined> {
  return (await getDatabase().meta.get(key))?.value as T | undefined;
}

/** Read a bounded set of metadata entries by namespace for backup/export workflows. */
export async function listLocalMetaEntries(prefix: string): Promise<Array<{ key: string; value: unknown }>> {
  if (!prefix || prefix.length > 200) throw new Error('پیشوند فراداده معتبر نیست.');
  const rows = await getDatabase().meta.where('key').startsWith(prefix).toArray();
  return rows.map(({ key, value }) => ({ key, value }));
}

export async function deleteLocalMetaValue(key: string): Promise<void> {
  await getDatabase().meta.delete(key);
}


function stableLocalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableLocalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableLocalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

/** Recover a localStorage write if the browser closed before its IndexedDB mirror committed. */
export async function reconcileLegacyLocalRecord(recordKey: SharedRecordKey, data: unknown): Promise<boolean> {
  const existing = await getDatabase().records.get(recordKey);
  if (!existing || existing.deleted || stableLocalJson(existing.data) === stableLocalJson(data)) return false;
  await persistLocalRecord(recordKey, data, {
    expectedVersion: existing.remoteVersion ?? 0,
    enqueueForSync: true,
  });
  return true;
}

/** Read the durable local copy; localStorage remains the UI read path for now. */
export async function readLocalRecord<T = unknown>(recordKey: SharedRecordKey): Promise<T | undefined> {
  const row = await getDatabase().records.get(recordKey);
  return row?.data as T | undefined;
}

/** Read the full canonical row so startup hydration can distinguish tombstones from values. */
export async function readLocalRecordState(recordKey: SharedRecordKey): Promise<LocalRecordRow | undefined> {
  return getDatabase().records.get(recordKey);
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

/** True only when the stored queue row is still the exact revision sent. */
export function isSameOutboxRevision(sentRevision: number, currentRevision: number): boolean {
  return sentRevision === currentRevision;
}

/**
 * Acknowledge only the exact outbox revisions included in a successful request.
 * If a row was edited while the request was in flight, keep the newer revision
 * pending and advance its expected server version for the next retry.
 */
export async function acknowledgeLocalChanges(
  sentRows: Array<Pick<LocalOutboxRow, 'id' | 'localRevision' | 'recordKey'>>,
  remoteVersions: Record<string, number>,
): Promise<void> {
  if (!sentRows.length) return;
  const db = getDatabase();
  const syncedAt = new Date().toISOString();
  await db.transaction('rw', db.outbox, async () => {
    for (const sent of sentRows) {
      const current = await db.outbox.get(sent.id);
      if (!current || current.status !== 'pending') continue;
      if (isSameOutboxRevision(sent.localRevision, current.localRevision)) {
        await db.outbox.update(sent.id, { status: 'synced', syncedAt });
      } else {
        const acknowledgedVersion = remoteVersions[sent.recordKey];
        await db.outbox.update(sent.id, {
          ...(Number.isFinite(acknowledgedVersion) ? { expectedVersion: acknowledgedVersion } : {}),
        });
      }
    }
  });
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


export async function listLocalRecords(): Promise<LocalRecordRow[]> {
  return getDatabase().records.toArray();
}

export async function writeRemoteLocalRecord(
  recordKey: SharedRecordKey,
  data: unknown,
  remoteVersion: number,
): Promise<void> {
  const db = getDatabase();
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const current = await db.records.get(recordKey);
    const pending = await db.outbox.where({ recordKey, status: 'pending' }).first();
    if (current || pending) throw new Error(`رکورد ${recordKey} از قبل محلی است یا تغییر ارسال‌نشده دارد.`);
    const currentRevision = await db.meta.get('localRevision');
    const revision = Number(currentRevision?.value ?? 0) + 1;
    await db.meta.put({ key: 'localRevision', value: revision });
    await db.records.put({
      key: recordKey, data, remoteVersion, revision, deleted: false,
      updatedAt: new Date().toISOString(),
    });
  });
}

export async function updateLocalRemoteVersion(recordKey: SharedRecordKey, remoteVersion: number): Promise<void> {
  await getDatabase().records.update(recordKey, { remoteVersion });
}

export async function getLocalRemoteVersion(recordKey: SharedRecordKey): Promise<number> {
  const row = await getDatabase().records.get(recordKey);
  return Math.max(0, Number(row?.remoteVersion ?? 0));
}

export async function getLocalSyncCursor(): Promise<number> {
  const row = await getDatabase().meta.get('syncCursor');
  return Math.max(0, Number(row?.value ?? 0));
}

export async function setLocalSyncCursor(cursor: number): Promise<void> {
  await getDatabase().meta.put({ key: 'syncCursor', value: Math.max(0, Math.floor(cursor)) });
}

export async function isLocalSyncBootstrapped(): Promise<boolean> {
  const row = await getDatabase().meta.get('syncBootstrapped');
  return row?.value === true;
}

export interface LocalStorageMirrorPending {
  key: string;
  /** Exact legacy value observed before the durable commit; undefined means unsafe to auto-repair. */
  expectedLocalStorageRaw?: string | null;
  createdAt: string;
}

/** Track compatibility-mirror repair in IndexedDB, never in the quota-constrained mirror. */
export async function markLocalStorageMirrorPending(
  entries: Array<{ key: string; expectedLocalStorageRaw?: string | null }>,
): Promise<void> {
  const unique = entries.filter((entry) => typeof entry.key === 'string' && entry.key.length > 0);
  if (!unique.length) return;
  const db = getDatabase();
  await db.transaction('rw', db.meta, async () => {
    const current = await db.meta.get('localStorageMirrorPending');
    const pending = Array.isArray(current?.value)
      ? current.value.filter((item): item is LocalStorageMirrorPending =>
          Boolean(item) && typeof item === 'object' && typeof (item as LocalStorageMirrorPending).key === 'string')
      : [];
    const byKey = new Map(pending.map((item) => [item.key, item]));
    for (const entry of unique) {
      // Preserve the first known legacy baseline. A subsequent failed write
      // must not make an already divergent key appear safe to overwrite.
      if (!byKey.has(entry.key)) {
        byKey.set(entry.key, { ...entry, createdAt: new Date().toISOString() });
      }
    }
    await db.meta.put({ key: 'localStorageMirrorPending', value: [...byKey.values()] });
  });
}

export async function clearLocalStorageMirrorPending(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const db = getDatabase();
  await db.transaction('rw', db.meta, async () => {
    const current = await db.meta.get('localStorageMirrorPending');
    const pending = Array.isArray(current?.value)
      ? current.value.filter((item): item is LocalStorageMirrorPending =>
          Boolean(item) && typeof item === 'object' && typeof (item as LocalStorageMirrorPending).key === 'string')
      : [];
    const cleared = new Set(keys);
    const remaining = pending.filter((item) => !cleared.has(item.key));
    if (remaining.length) await db.meta.put({ key: 'localStorageMirrorPending', value: remaining });
    else await db.meta.delete('localStorageMirrorPending');
  });
}

export async function listLocalStorageMirrorPending(): Promise<LocalStorageMirrorPending[]> {
  const row = await getDatabase().meta.get('localStorageMirrorPending');
  return Array.isArray(row?.value)
    ? row.value.filter((item): item is LocalStorageMirrorPending =>
        Boolean(item) && typeof item === 'object' && typeof (item as LocalStorageMirrorPending).key === 'string')
    : [];
}

export interface DeferredSyncOutboxCandidate {
  record: LocalRecordRow;
  pending?: LocalOutboxRow;
  hasOpenConflict: boolean;
}

export interface DeferredSyncOutboxPlan {
  row: LocalOutboxRow;
  replacePending: boolean;
}

/** Build retry-safe outbox rows for local edits deferred until device identity is restored. */
export function planDeferredSyncOutbox(
  candidates: DeferredSyncOutboxCandidate[],
  deviceId: SharedDeviceId,
  createId: () => string,
  createdAt = new Date().toISOString(),
): { plans: DeferredSyncOutboxPlan[]; remainingDeferredKeys: SharedRecordKey[] } {
  const plans: DeferredSyncOutboxPlan[] = [];
  const remainingDeferredKeys: SharedRecordKey[] = [];
  for (const candidate of candidates) {
    const { record, pending, hasOpenConflict } = candidate;
    if (hasOpenConflict) {
      remainingDeferredKeys.push(record.key);
      continue;
    }
    const id = pending?.id ?? createId();
    if (!id) throw new Error('ساخت شناسه یکتای تغییر ممکن نشد.');
    plans.push({
      replacePending: Boolean(pending),
      row: {
        id,
        deviceId,
        localRevision: record.revision,
        recordKey: record.key,
        expectedVersion: Math.max(0, Number(pending?.expectedVersion ?? record.remoteVersion ?? 0)),
        data: record.data,
        deleted: record.deleted === true,
        status: 'pending',
        createdAt: pending?.createdAt ?? createdAt,
      },
    });
  }
  return { plans, remainingDeferredKeys };
}

export async function bindLocalSyncDeviceIdentity(deviceId: SharedDeviceId): Promise<number> {
  if (!isSharedDeviceId(deviceId)) throw new Error('شناسه دستگاه همگام‌سازی معتبر نیست.');
  const db = getDatabase();
  return db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    await db.meta.put({ key: 'activeSyncDeviceId', value: deviceId });
    const bootstrapped = (await db.meta.get('syncBootstrapped'))?.value === true;
    const deferred = await db.meta.get('syncIdentityDeferredRecordKeys');
    const keys = bootstrapped && Array.isArray(deferred?.value)
      ? [...new Set(deferred.value.filter((key): key is SharedRecordKey => isSharedRecordKey(String(key))))]
      : [];
    const candidates: DeferredSyncOutboxCandidate[] = [];
    const metadata = await db.meta.toArray();
    const openConflictKeys = new Set(metadata
      .filter((row) => row.key.startsWith('syncConflict:') && row.value && typeof row.value === 'object')
      .map((row) => row.value as LocalSyncConflict)
      .filter((conflict) => conflict.status === 'open')
      .map((conflict) => conflict.recordKey));
    for (const recordKey of keys) {
      const current = await db.records.get(recordKey);
      if (!current) continue;
      const pending = await db.outbox.where({ recordKey, status: 'pending' }).first();
      candidates.push({ record: current, pending, hasOpenConflict: openConflictKeys.has(recordKey) });
    }
    const plan = planDeferredSyncOutbox(
      candidates,
      deviceId,
      () => typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : '',
    );
    for (const item of plan.plans) {
      if (item.replacePending) await db.outbox.put(item.row);
      else await db.outbox.add(item.row);
    }
    if (plan.remainingDeferredKeys.length) {
      await db.meta.put({ key: 'syncIdentityDeferredRecordKeys', value: plan.remainingDeferredKeys });
    } else if (deferred) {
      await db.meta.delete('syncIdentityDeferredRecordKeys');
    }
    return plan.plans.length;
  });
}

export async function markLocalSyncBootstrapped(deviceId: SharedDeviceId): Promise<void> {
  if (!isSharedDeviceId(deviceId)) throw new Error('شناسه دستگاه همگام‌سازی معتبر نیست.');
  const db = getDatabase();
  await db.transaction('rw', db.meta, async () => {
    await db.meta.put({ key: 'activeSyncDeviceId', value: deviceId });
    await db.meta.put({ key: 'syncBootstrapped', value: true });
  });
}

export interface LocalSyncConflict {
  id: string;
  recordKey: SharedRecordKey;
  localData: unknown;
  localDeleted?: boolean;
  remoteData: unknown;
  remoteVersion: number;
  remoteDeleted: boolean;
  remoteDevice: SharedDeviceId | 'unknown';
  createdAt: string;
  status: 'open' | 'resolved';
}

export async function saveLocalSyncConflict(conflict: LocalSyncConflict): Promise<void> {
  const db = getDatabase();
  await db.transaction('rw', db.meta, async () => {
    await db.meta.put({ key: `syncConflict:${conflict.id}`, value: conflict });
    const rows = (await db.meta.toArray())
      .filter((row) => row.key.startsWith('syncConflict:'))
      .sort((left, right) => {
        const a = (left.value as LocalSyncConflict).createdAt ?? '';
        const b = (right.value as LocalSyncConflict).createdAt ?? '';
        return b.localeCompare(a);
      });
    for (const oldRow of rows.slice(10)) await db.meta.delete(oldRow.key);
  });
}

export async function listLocalSyncConflicts(): Promise<LocalSyncConflict[]> {
  const rows = await getDatabase().meta.toArray();
  return rows.map((row) => row.value).filter((value): value is LocalSyncConflict =>
    Boolean(value) && typeof value === 'object' &&
    (value as LocalSyncConflict).status === 'open' &&
    typeof (value as LocalSyncConflict).id === 'string',
  );
}

export async function writeRemoteTombstone(recordKey: SharedRecordKey, remoteVersion: number): Promise<void> {
  const db = getDatabase();
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const current = await db.records.get(recordKey);
    const pending = await db.outbox.where({ recordKey, status: 'pending' }).first();
    if (current || pending) throw new Error(`رکورد ${recordKey} از قبل محلی است یا تغییر ارسال‌نشده دارد.`);
    const currentRevision = await db.meta.get('localRevision');
    const revision = Number(currentRevision?.value ?? 0) + 1;
    await db.meta.put({ key: 'localRevision', value: revision });
    await db.records.put({
      key: recordKey, data: null, remoteVersion, revision, deleted: true,
      updatedAt: new Date().toISOString(),
    });
  });
}


/** Explicitly queue a reconciled local-only record during first sync bootstrap. */
export async function enqueueLocalRecordForSync(
  recordKey: SharedRecordKey,
  data: unknown,
  expectedVersion = 0,
  deleted = false,
): Promise<void> {
  const db = getDatabase();
  if (typeof crypto === 'undefined' || !('randomUUID' in crypto)) {
    throw new Error('ساخت شناسه یکتای تغییر ممکن نشد.');
  }
  const id = crypto.randomUUID();
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const deviceId = await getActiveDeviceId(db);
    if (!deviceId) throw new Error('شناسه دستگاه همگام‌سازی در پایگاه محلی ثبت نشده است.');
    const current = await db.records.get(recordKey);
    const pending = await db.outbox.where({ recordKey, status: 'pending' }).first();
    const row: LocalOutboxRow = {
      id: pending?.id ?? id,
      deviceId,
      localRevision: current?.revision ?? 0,
      recordKey,
      expectedVersion: Math.max(0, Number(pending?.expectedVersion ?? expectedVersion)),
      data,
      deleted,
      status: 'pending',
      createdAt: pending?.createdAt ?? new Date().toISOString(),
    };
    if (pending) await db.outbox.put(row);
    else await db.outbox.add(row);
  });
}


export async function replaceLocalRecordWithRemote(
  recordKey: SharedRecordKey,
  data: unknown,
  remoteVersion: number,
  deleted: boolean,
): Promise<void> {
  const db = getDatabase();
  await db.transaction('rw', db.records, db.outbox, db.meta, async () => {
    const currentRevision = await db.meta.get('localRevision');
    const revision = Number(currentRevision?.value ?? 0) + 1;
    await db.meta.put({ key: 'localRevision', value: revision });
    await db.records.put({
      key: recordKey,
      data: deleted ? null : data,
      remoteVersion,
      revision,
      deleted,
      updatedAt: new Date().toISOString(),
    });
    const queued = await db.outbox.where('recordKey').equals(recordKey).toArray();
    const syncedAt = new Date().toISOString();
    for (const row of queued) {
      if (row.status !== 'synced') {
        await db.outbox.update(row.id, { status: 'synced', syncedAt });
      }
    }
  });
}


/**
 * Return the exact same immutable batch on every retry. New edits may update
 * outbox rows, but cannot mutate a request whose outcome is still unknown.
 */
export async function prepareLocalSyncBatch(limit = 100): Promise<PreparedSyncBatch | null> {
  const db = getDatabase();
  return db.transaction('rw', db.outbox, db.syncBatches, async () => {
    const existing = await db.syncBatches.get('active');
    if (existing) return existing;
    const rows = await db.outbox.where('status').equals('pending').sortBy('localRevision');
    const selected = rows.slice(0, Math.max(1, Math.min(100, Math.floor(limit))));
    if (!selected.length) return null;
    if (typeof crypto === 'undefined' || !('randomUUID' in crypto)) {
      throw new Error('ساخت شناسه یکتای عملیات همگام‌سازی ممکن نشد.');
    }
    const batch: PreparedSyncBatch = {
      id: 'active', operationId: crypto.randomUUID(),
      rows: selected.map((row) => ({ ...row })), createdAt: new Date().toISOString(),
    };
    await db.syncBatches.add(batch);
    return batch;
  });
}

/** Remove the immutable batch only after a definitive server acknowledgement. */
export async function completeLocalSyncBatch(operationId: string): Promise<void> {
  const db = getDatabase();
  await db.transaction('rw', db.syncBatches, async () => {
    const batch = await db.syncBatches.get('active');
    if (batch?.operationId === operationId) await db.syncBatches.delete('active');
  });
}
