/**
 * Durable P2P operation journal.
 *
 * This store is intentionally independent from the transport: callers first
 * commit an operation here, then attempt delivery. Acknowledgements are
 * tracked per enrolled peer, so an offline peer remains pending after another
 * peer accepts the operation. The receiver records an operation id before
 * acknowledging it, making retries idempotent across reloads.
 *
 * This module is a persistence primitive; it does not claim that all business
 * mutations are currently routed through it.
 */

export interface PeerOperationEnvelope {
  id: string;
  originDeviceId: string;
  createdAt: string;
  schemaVersion: 1;
  packet: unknown;
  targetDeviceIds: string[];
  acknowledgedDeviceIds: string[];
  attemptsByDevice: Record<string, number>;
  lastAttemptAtByDevice: Record<string, string>;
}

interface ReceivedOperation {
  id: string;
  originDeviceId: string;
  receivedAt: string;
}

const DB_NAME = 'hesab-peer-operation-journal-v1';
const DB_VERSION = 2;
const OUTBOX = 'outbox';
const INBOX = 'inbox';
const CONFLICTS = 'conflicts';
const MAX_REMOTE_TARGETS = 2;

function openJournal(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('ذخیره‌سازی پایدار برای صف P2P در دسترس نیست.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OUTBOX)) {
        const store = db.createObjectStore(OUTBOX, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains(INBOX)) {
        const store = db.createObjectStore(INBOX, { keyPath: 'id' });
        store.createIndex('receivedAt', 'receivedAt');
      }
      if (!db.objectStoreNames.contains(CONFLICTS)) {
        const store = db.createObjectStore(CONFLICTS, { keyPath: 'id' });
        store.createIndex('status', 'status');
        store.createIndex('detectedAt', 'detectedAt');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('بازکردن صف P2P ناموفق بود.'));
    request.onblocked = () => reject(new Error('ارتقای ذخیره‌سازی P2P توسط یک زبانهٔ دیگر مسدود شده است.'));
  });
}

function complete<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('عملیات صف P2P ناموفق بود.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('ثبت تراکنش صف P2P ناموفق بود.'));
    tx.onabort = () => reject(tx.error ?? new Error('تراکنش صف P2P لغو شد.'));
  });
}


/** Compare immutable operation identity without depending on JSON object key order. */
function stablePeerJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stablePeerJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stablePeerJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

export function isSamePeerOperationIdentity(
  existing: Pick<PeerOperationEnvelope, 'originDeviceId' | 'packet' | 'targetDeviceIds'>,
  incoming: { originDeviceId: string; packet: unknown; targetDeviceIds: string[] },
): boolean {
  return existing.originDeviceId === incoming.originDeviceId &&
    stablePeerJson(existing.packet) === stablePeerJson(incoming.packet) &&
    stablePeerJson([...existing.targetDeviceIds].sort()) === stablePeerJson([...incoming.targetDeviceIds].sort());
}

/** An inbox operation ID is bound to the authenticated origin that first committed it. */
export function isSameReceivedPeerOperation(
  existing: Pick<ReceivedOperation, 'originDeviceId'>,
  incomingOriginDeviceId: string,
): boolean {
  return existing.originDeviceId === incomingOriginDeviceId;
}

export function normalizePeerOperationTargets(ids: string[], originDeviceId: string): string[] {
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_REMOTE_TARGETS ||
      ids.some((id) => typeof id !== 'string' || id.trim().length === 0)) {
    throw new Error('هر عملیات باید دقیقاً یک یا دو دستگاه مقصد معتبر داشته باشد؛ مجموع دستگاه‌ها حداکثر سه دستگاه است.');
  }
  const unique = [...new Set(ids)];
  if (unique.length !== ids.length) throw new Error('شناسهٔ دستگاه مقصد تکراری است.');
  if (unique.includes(originDeviceId)) throw new Error('دستگاه مبدأ نمی‌تواند مقصد عملیات خودش باشد.');
  return unique;
}

/** Commit an immutable operation before attempting network delivery. */
export async function enqueuePeerOperation(input: {
  id: string;
  originDeviceId: string;
  packet: unknown;
  targetDeviceIds: string[];
}): Promise<PeerOperationEnvelope> {
  if (!input.id || !input.originDeviceId) throw new Error('شناسهٔ عملیات یا دستگاه مبدأ خالی است.');
  const targets = normalizePeerOperationTargets(input.targetDeviceIds, input.originDeviceId);
  const db = await openJournal();
  const tx = db.transaction(OUTBOX, 'readwrite');
  const store = tx.objectStore(OUTBOX);
  const existing = await complete(store.get(input.id));
  if (existing) {
    await transactionDone(tx);
    const stored = existing as PeerOperationEnvelope;
    if (!isSamePeerOperationIdentity(stored, {
      originDeviceId: input.originDeviceId, packet: input.packet, targetDeviceIds: targets,
    })) {
      throw new Error('شناسهٔ عملیات P2P با محتوای متفاوت دوباره استفاده شده است.');
    }
    return stored;
  }
  const row: PeerOperationEnvelope = {
    id: input.id,
    originDeviceId: input.originDeviceId,
    createdAt: new Date().toISOString(),
    schemaVersion: 1,
    packet: input.packet,
    targetDeviceIds: targets,
    acknowledgedDeviceIds: [],
    attemptsByDevice: {},
    lastAttemptAtByDevice: {},
  };
  store.add(row);
  await transactionDone(tx);
  return row;
}

/** Return oldest unacknowledged operations for one connected peer. */
export async function listPendingPeerOperations(
  peerDeviceId: string,
  limit = 50,
): Promise<PeerOperationEnvelope[]> {
  if (!peerDeviceId) return [];
  const db = await openJournal();
  const tx = db.transaction(OUTBOX, 'readonly');
  const rows = await complete(tx.objectStore(OUTBOX).getAll()) as PeerOperationEnvelope[];
  await transactionDone(tx);
  return rows
    .filter((row) => row.targetDeviceIds.includes(peerDeviceId) &&
      !row.acknowledgedDeviceIds.includes(peerDeviceId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, Math.max(1, Math.min(200, Math.floor(limit))));
}

/** Record an attempt without clearing pending delivery state. */
export async function markPeerOperationAttempted(operationId: string, peerDeviceId: string): Promise<void> {
  const db = await openJournal();
  const tx = db.transaction(OUTBOX, 'readwrite');
  const store = tx.objectStore(OUTBOX);
  const row = await complete(store.get(operationId)) as PeerOperationEnvelope | undefined;
  if (!row || !row.targetDeviceIds.includes(peerDeviceId) ||
      row.acknowledgedDeviceIds.includes(peerDeviceId)) {
    await transactionDone(tx);
    return;
  }
  store.put({
    ...row,
    attemptsByDevice: { ...row.attemptsByDevice, [peerDeviceId]: (row.attemptsByDevice[peerDeviceId] ?? 0) + 1 },
    lastAttemptAtByDevice: { ...row.lastAttemptAtByDevice, [peerDeviceId]: new Date().toISOString() },
  } satisfies PeerOperationEnvelope);
  await transactionDone(tx);
}

/** A peer ACK clears only that peer's delivery obligation. */
export async function acknowledgePeerOperation(operationId: string, peerDeviceId: string): Promise<void> {
  const db = await openJournal();
  const tx = db.transaction(OUTBOX, 'readwrite');
  const store = tx.objectStore(OUTBOX);
  const row = await complete(store.get(operationId)) as PeerOperationEnvelope | undefined;
  if (!row || !row.targetDeviceIds.includes(peerDeviceId)) {
    await transactionDone(tx);
    return;
  }
  const acknowledged = [...new Set([...row.acknowledgedDeviceIds, peerDeviceId])];
  if (row.targetDeviceIds.every((id) => acknowledged.includes(id))) store.delete(operationId);
  else store.put({ ...row, acknowledgedDeviceIds: acknowledged });
  await transactionDone(tx);
}

/** Read-only inbox presence probe for the E2E diagnostics surface; never use this to authorize an ACK. */
export async function hasReceivedPeerOperationForDiagnostics(operationId: string): Promise<boolean> {
  if (!operationId) return false;
  const db = await openJournal();
  const tx = db.transaction(INBOX, 'readonly');
  const existing = await complete(tx.objectStore(INBOX).get(operationId));
  await transactionDone(tx);
  return Boolean(existing);
}

/** Check the durable inbox before applying a retransmitted operation. */
export async function hasReceivedPeerOperation(operationId: string, originDeviceId: string): Promise<boolean> {
  if (!operationId || !originDeviceId) return false;
  const db = await openJournal();
  const tx = db.transaction(INBOX, 'readonly');
  const existing = await complete(tx.objectStore(INBOX).get(operationId)) as ReceivedOperation | undefined;
  await transactionDone(tx);
  if (!existing) return false;
  if (!isSameReceivedPeerOperation(existing, originDeviceId)) {
    throw new Error('شناسهٔ عملیات دریافتی قبلاً به دستگاه مبدأ دیگری تعلق گرفته است؛ ACK صادر نمی‌شود.');
  }
  return true;
}

/**
 * Persist the receive-side idempotency marker after the business commit and before the transport sends ACK.
 * Returns false for a retry of an already committed operation.
 */
export async function recordReceivedPeerOperation(
  operationId: string,
  originDeviceId: string,
): Promise<boolean> {
  if (!operationId || !originDeviceId) throw new Error('شناسهٔ عملیات دریافتی معتبر نیست.');
  const db = await openJournal();
  const tx = db.transaction(INBOX, 'readwrite');
  const store = tx.objectStore(INBOX);
  const existing = await complete(store.get(operationId));
  if (existing) {
    await transactionDone(tx);
    if (!isSameReceivedPeerOperation(existing as ReceivedOperation, originDeviceId)) {
      throw new Error('شناسهٔ عملیات دریافتی با مبدأ متفاوت دوباره استفاده شده است.');
    }
    return false;
  }
  store.add({ id: operationId, originDeviceId, receivedAt: new Date().toISOString() } satisfies ReceivedOperation);
  await transactionDone(tx);
  return true;
}

/** Lightweight diagnostics for settings/health surfaces. */
export async function getPeerOperationQueueSummary(): Promise<{
  pendingOperations: number;
  pendingDeliveries: number;
  receivedOperationIds: number;
}> {
  const db = await openJournal();
  const tx = db.transaction([OUTBOX, INBOX], 'readonly');
  const outbox = await complete(tx.objectStore(OUTBOX).getAll()) as PeerOperationEnvelope[];
  const receivedOperationIds = await complete(tx.objectStore(INBOX).count());
  await transactionDone(tx);
  return {
    pendingOperations: outbox.length,
    pendingDeliveries: outbox.reduce((sum, row) =>
      sum + row.targetDeviceIds.filter((id) => !row.acknowledgedDeviceIds.includes(id)).length, 0),
    receivedOperationIds,
  };
}


/** Exponential retry delay for one peer, capped to avoid a hot resend loop. */
export function peerOperationRetryDelayMs(attemptCount: number): number {
  const safeAttempt = Math.max(1, Math.min(5, Math.floor(Number(attemptCount) || 1)));
  return Math.min(60_000, 4_000 * (2 ** (safeAttempt - 1)));
}

export function shouldRetryPeerOperation(
  operation: Pick<PeerOperationEnvelope, 'attemptsByDevice' | 'lastAttemptAtByDevice'>,
  peerDeviceId: string,
  nowMs = Date.now(),
): boolean {
  const lastAttempt = Date.parse(operation.lastAttemptAtByDevice[peerDeviceId] ?? '');
  if (!Number.isFinite(lastAttempt)) return true;
  const attempts = Math.max(1, Number(operation.attemptsByDevice[peerDeviceId] ?? 1));
  return nowMs - lastAttempt >= peerOperationRetryDelayMs(attempts);
}


export interface DurablePeerConflict {
  id: string;
  operationId: string | null;
  originDeviceId: string;
  recordKey: string;
  detectedAt: string;
  localPayload: unknown;
  remotePayload: unknown;
  status: 'open' | 'resolving' | 'resolved';
  resolution?: {
    choice: 'local' | 'remote';
    chosenPayload: unknown;
    startedAt: string;
    completedAt?: string;
  };
}

export type PeerConflictResolutionChoice = 'local' | 'remote';

/** Stable conflict identity: retries of one P2P operation update the same journal row. */
export function createDurablePeerConflictId(input: {
  operationId?: string | null;
  originDeviceId: string;
  recordKey: string;
  detectedAt: string;
}): string {
  if (input.operationId) return `p2p-operation-${input.operationId}`;
  return `p2p-${input.originDeviceId}-${input.recordKey}-${input.detectedAt}`;
}

/** Pure transition guard shared by the persistence API and unit tests. */
export function beginPeerConflictResolution(
  conflict: DurablePeerConflict,
  choice: PeerConflictResolutionChoice,
  startedAt = new Date().toISOString(),
): DurablePeerConflict {
  if (conflict.status === 'resolved') {
    if (conflict.resolution?.choice !== choice) {
      throw new Error('این تعارض قبلاً با نسخهٔ دیگری حل شده است.');
    }
    return conflict;
  }
  if (conflict.status === 'resolving') {
    if (conflict.resolution?.choice !== choice) {
      throw new Error('برای این تعارض یک عملیات بازیابی در حال اجرا با انتخاب متفاوت وجود دارد.');
    }
    return conflict;
  }
  return {
    ...conflict,
    status: 'resolving',
    resolution: {
      choice,
      chosenPayload: choice === 'local' ? conflict.localPayload : conflict.remotePayload,
      startedAt,
    },
  };
}

/** A conflict is resolved only after its chosen business payload has been durably committed. */
export function completePeerConflictResolution(
  conflict: DurablePeerConflict,
  completedAt = new Date().toISOString(),
): DurablePeerConflict {
  if (conflict.status === 'resolved') return conflict;
  if (conflict.status !== 'resolving' || !conflict.resolution) {
    throw new Error('تعارض پیش از ثبت قصد حل، قابل نهایی‌سازی نیست.');
  }
  return {
    ...conflict,
    status: 'resolved',
    resolution: { ...conflict.resolution, completedAt },
  };
}

/** Store conflict snapshots in the same durable journal database as the P2P inbox/outbox. */
export async function recordDurablePeerConflict(input: {
  id: string;
  operationId?: string | null;
  originDeviceId: string;
  recordKey: string;
  localPayload: unknown;
  remotePayload: unknown;
  detectedAt?: string;
}): Promise<DurablePeerConflict> {
  if (!input.id || !input.originDeviceId || !input.recordKey) {
    throw new Error('شناسهٔ تعارض، دستگاه مبدأ و کلید رکورد الزامی هستند.');
  }
  const db = await openJournal();
  const tx = db.transaction(CONFLICTS, 'readwrite');
  const store = tx.objectStore(CONFLICTS);
  const existing = await complete(store.get(input.id)) as DurablePeerConflict | undefined;
  if (existing) {
    await transactionDone(tx);
    const same = existing.originDeviceId === input.originDeviceId &&
      existing.recordKey === input.recordKey &&
      existing.operationId === (input.operationId ?? null) &&
      stablePeerJson(existing.localPayload) === stablePeerJson(input.localPayload) &&
      stablePeerJson(existing.remotePayload) === stablePeerJson(input.remotePayload);
    if (!same) throw new Error('شناسهٔ تعارض P2P با محتوای متفاوت دوباره استفاده شده است.');
    return existing;
  }
  const row: DurablePeerConflict = {
    id: input.id,
    operationId: input.operationId ?? null,
    originDeviceId: input.originDeviceId,
    recordKey: input.recordKey,
    detectedAt: input.detectedAt ?? new Date().toISOString(),
    localPayload: input.localPayload,
    remotePayload: input.remotePayload,
    status: 'open',
  };
  store.add(row);
  await transactionDone(tx);
  return row;
}

export async function listDurablePeerConflicts(
  statuses: DurablePeerConflict['status'][] = ['open', 'resolving'],
): Promise<DurablePeerConflict[]> {
  const db = await openJournal();
  const tx = db.transaction(CONFLICTS, 'readonly');
  const rows = await complete(tx.objectStore(CONFLICTS).getAll()) as DurablePeerConflict[];
  await transactionDone(tx);
  return rows.filter((row) => statuses.includes(row.status))
    .sort((left, right) => left.detectedAt.localeCompare(right.detectedAt));
}

/** Persist the chosen version as a recoverable intent before committing the business record. */
export async function startDurablePeerConflictResolution(
  conflictId: string,
  choice: PeerConflictResolutionChoice,
): Promise<DurablePeerConflict> {
  const db = await openJournal();
  const tx = db.transaction(CONFLICTS, 'readwrite');
  const store = tx.objectStore(CONFLICTS);
  const current = await complete(store.get(conflictId)) as DurablePeerConflict | undefined;
  if (!current) {
    await transactionDone(tx);
    throw new Error('تعارض P2P موردنظر پیدا نشد.');
  }
  const next = beginPeerConflictResolution(current, choice);
  if (next !== current) store.put(next);
  await transactionDone(tx);
  return next;
}

/** Call only after the selected business payload is durably committed locally. */
export async function finishDurablePeerConflictResolution(
  conflictId: string,
): Promise<DurablePeerConflict> {
  const db = await openJournal();
  const tx = db.transaction(CONFLICTS, 'readwrite');
  const store = tx.objectStore(CONFLICTS);
  const current = await complete(store.get(conflictId)) as DurablePeerConflict | undefined;
  if (!current) {
    await transactionDone(tx);
    throw new Error('تعارض P2P موردنظر پیدا نشد.');
  }
  const next = completePeerConflictResolution(current);
  if (next !== current) store.put(next);
  await transactionDone(tx);
  return next;
}
