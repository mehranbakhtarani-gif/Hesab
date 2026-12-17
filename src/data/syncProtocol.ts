import type { HesabOutboxRecord } from './db';

export const HESAB_SYNC_FORMAT = 'hesab-sync-batch' as const;
export const HESAB_SYNC_PROTOCOL_VERSION = 5;
export const MAX_SYNC_VECTOR_DEVICES = 50;
export const MAX_SYNC_BATCH_BYTES = 2 * 1024 * 1024;

export interface SyncHello {
  format: 'hesab-sync-hello';
  protocolVersion: number;
  workspaceId: string;
  deviceId: string;
  sentAt: string;
  vectorClock: Record<string, number>;
  capabilities: Array<'outbox-v1' | 'tombstone-v1' | 'conflict-resolution-v1' | 'supplier-invoice-v1' | 'supplier-payment-v1' | 'purchase-order-v1'>;
}

export interface SyncOperationPacket {
  operationId: string;
  originDeviceId: string;
  entityType: HesabOutboxRecord['entityType'];
  entityId: string;
  operation: HesabOutboxRecord['operation'];
  payload: unknown;
  createdAt: string;
  /** Monotonic position in the originating device's durable outbox history. */
  originSequence?: number;
  /** Immediate predecessor in the same device's outbox history. */
  previousOperationId?: string;
}

export interface SyncBatch {
  format: typeof HESAB_SYNC_FORMAT;
  protocolVersion: number;
  workspaceId: string;
  sourceDeviceId: string;
  targetDeviceId: string;
  createdAt: string;
  vectorClock: Record<string, number>;
  operations: SyncOperationPacket[];
}

export type VersionVectorRelation = 'equal' | 'local_ahead' | 'remote_ahead' | 'concurrent';

export interface SyncAcknowledgement {
  format: 'hesab-sync-ack';
  protocolVersion: number;
  workspaceId: string;
  sourceDeviceId: string;
  targetDeviceId: string;
  operationIds: string[];
  acknowledgedAt: string;
}

export function createSyncAcknowledgement(batch: SyncBatch, receiverDeviceId: string, operationIds?: string[]): SyncAcknowledgement {
  if (!validId(receiverDeviceId) || receiverDeviceId !== batch.targetDeviceId) {
    throw new Error('دستگاه تأییدکننده با مقصد بسته مطابقت ندارد.');
  }
  const allowed = new Set(batch.operations.map((item) => item.operationId));
  const ids = Array.from(new Set(operationIds ?? Array.from(allowed)));
  if (ids.length > MAX_BATCH_OPERATIONS || ids.some((id) => !allowed.has(id))) {
    throw new Error('ACK شامل شناسه عملیاتی خارج از بسته دریافتی است.');
  }
  return {
    format: 'hesab-sync-ack',
    protocolVersion: HESAB_SYNC_PROTOCOL_VERSION,
    workspaceId: batch.workspaceId,
    sourceDeviceId: batch.sourceDeviceId,
    targetDeviceId: receiverDeviceId,
    operationIds: ids,
    acknowledgedAt: new Date().toISOString(),
  };
}

export function validateSyncAcknowledgement(value: unknown, expected: {
  workspaceId: string;
  sourceDeviceId: string;
  targetDeviceId: string;
}): SyncAcknowledgement {
  if (!isObject(value) || value.format !== 'hesab-sync-ack' ||
      value.protocolVersion !== HESAB_SYNC_PROTOCOL_VERSION ||
      value.workspaceId !== expected.workspaceId ||
      value.sourceDeviceId !== expected.sourceDeviceId ||
      value.targetDeviceId !== expected.targetDeviceId ||
      !Array.isArray(value.operationIds) || value.operationIds.length > MAX_BATCH_OPERATIONS ||
      typeof value.acknowledgedAt !== 'string' || !Number.isFinite(Date.parse(value.acknowledgedAt))) {
    throw new Error('بسته تأیید دریافت همگام‌سازی معتبر نیست.');
  }
  if (value.operationIds.some((id) => !validId(id)) ||
      new Set(value.operationIds).size !== value.operationIds.length) {
    throw new Error('شناسه‌های عملیات در ACK معتبر یا یکتا نیستند.');
  }
  return value as unknown as SyncAcknowledgement;
}


const ENTITY_TYPES = new Set(['journal', 'invoice', 'check', 'inventory', 'asset', 'settings', 'notification', 'supplier_payment', 'supplier_invoice', 'purchase_order']);
const OPERATIONS = new Set(['create', 'update', 'delete', 'post', 'reverse']);
const MAX_BATCH_OPERATIONS = 200;
const MAX_ID_LENGTH = 200;

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_ID_LENGTH;
}

export function compareVersionVectors(
  local: Record<string, number>,
  remote: Record<string, number>,
): VersionVectorRelation {
  const devices = new Set([...Object.keys(local), ...Object.keys(remote)]);
  if (devices.size > MAX_SYNC_VECTOR_DEVICES ||
      Array.from(devices).some((deviceId) => !validId(deviceId))) {
    throw new Error('تعداد یا شناسه دستگاه‌ها در بردار نسخه خارج از محدوده مجاز است.');
  }
  let localGreater = false;
  let remoteGreater = false;
  for (const device of devices) {
    const l = local[device] ?? 0;
    const r = remote[device] ?? 0;
    if (!Number.isSafeInteger(l) || l < 0 || !Number.isSafeInteger(r) || r < 0) {
      throw new Error('بردار نسخه همگام‌سازی نامعتبر است.');
    }
    if (l > r) localGreater = true;
    if (r > l) remoteGreater = true;
  }
  if (localGreater && remoteGreater) return 'concurrent';
  if (localGreater) return 'local_ahead';
  if (remoteGreater) return 'remote_ahead';
  return 'equal';
}

export function createSyncHello(params: {
  workspaceId: string;
  deviceId: string;
  vectorClock: Record<string, number>;
  sentAt?: string;
}): SyncHello {
  if (!validId(params.workspaceId) || !validId(params.deviceId)) {
    throw new Error('شناسه فضای کاری و دستگاه برای شروع همگام‌سازی الزامی است.');
  }
  // Validate vector values before advertising them to a peer.
  compareVersionVectors(params.vectorClock, {});
  return {
    format: 'hesab-sync-hello',
    protocolVersion: HESAB_SYNC_PROTOCOL_VERSION,
    workspaceId: params.workspaceId,
    deviceId: params.deviceId,
    sentAt: params.sentAt ?? new Date().toISOString(),
    vectorClock: { ...params.vectorClock },
    capabilities: ['outbox-v1', 'tombstone-v1', 'conflict-resolution-v1', 'supplier-invoice-v1', 'supplier-payment-v1', 'purchase-order-v1'],
  };
}

/** Validates the peer capability handshake before any sync payload or receipt is accepted. */
export function validateSyncHello(value: unknown, expected: {
  workspaceId: string;
  deviceId: string;
}): SyncHello {
  if (!isObject(value) || value.format !== 'hesab-sync-hello' ||
      value.protocolVersion !== HESAB_SYNC_PROTOCOL_VERSION ||
      value.workspaceId !== expected.workspaceId ||
      value.deviceId !== expected.deviceId ||
      typeof value.sentAt !== 'string' || !Number.isFinite(Date.parse(value.sentAt)) ||
      !isObject(value.vectorClock) || !Array.isArray(value.capabilities)) {
    throw new Error('معرفی دستگاه همگام‌سازی معتبر نیست یا با فضای کاری/نسخه پروتکل تطابق ندارد.');
  }
  compareVersionVectors(value.vectorClock as Record<string, number>, {});
  const supported = new Set(['outbox-v1', 'tombstone-v1', 'conflict-resolution-v1', 'supplier-invoice-v1', 'supplier-payment-v1', 'purchase-order-v1']);
  if (value.capabilities.some((capability) => typeof capability !== 'string' || !supported.has(capability)) ||
      !['outbox-v1', 'tombstone-v1', 'conflict-resolution-v1', 'supplier-invoice-v1', 'supplier-payment-v1', 'purchase-order-v1'].every((capability) =>
        (value.capabilities as unknown[]).includes(capability))) {
    throw new Error('قابلیت‌های دستگاه همتا با پروتکل همگام‌سازی سازگار نیست.');
  }
  return value as unknown as SyncHello;
}

export function validateSyncBatch(value: unknown, expected?: {
  workspaceId?: string;
  targetDeviceId?: string;
}): SyncBatch {
  if (!isObject(value) || value.format !== HESAB_SYNC_FORMAT) {
    throw new Error('قالب بسته همگام‌سازی Hesab معتبر نیست.');
  }
  if (value.protocolVersion !== HESAB_SYNC_PROTOCOL_VERSION) {
    throw new Error('نسخه پروتکل همگام‌سازی با این دستگاه سازگار نیست.');
  }
  if (!validId(value.workspaceId) || !validId(value.sourceDeviceId) ||
      !validId(value.targetDeviceId) || typeof value.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(value.createdAt)) || !isObject(value.vectorClock)) {
    throw new Error('سربرگ بسته همگام‌سازی ناقص یا نامعتبر است.');
  }
  if (expected?.workspaceId && value.workspaceId !== expected.workspaceId) {
    throw new Error('بسته متعلق به فضای کاری دیگری است.');
  }
  if (expected?.targetDeviceId && value.targetDeviceId !== expected.targetDeviceId) {
    throw new Error('این بسته برای دستگاه دیگری ارسال شده است.');
  }
  if (!Array.isArray(value.operations) || value.operations.length > MAX_BATCH_OPERATIONS) {
    throw new Error('تعداد عملیات بسته همگام‌سازی خارج از محدوده مجاز است.');
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new Error('محتوای بسته همگام‌سازی قابل سریال‌سازی نیست.');
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_SYNC_BATCH_BYTES) {
    throw new Error('حجم بسته همگام‌سازی از سقف ۲ مگابایت بیشتر است.');
  }
  compareVersionVectors(value.vectorClock as Record<string, number>, {});
  const seen = new Set<string>();
  const packetsById = new Map<string, Record<string, unknown>>();
  const packetsBySequence = new Map<number, string>();
  let previousSequence = 0;
  for (const raw of value.operations) {
    if (!isObject(raw) || !validId(raw.operationId) || !validId(raw.originDeviceId) ||
        !validId(raw.entityId) || !ENTITY_TYPES.has(String(raw.entityType)) ||
        !OPERATIONS.has(String(raw.operation)) || typeof raw.createdAt !== 'string' ||
        (raw.entityType !== 'settings' && (!Number.isSafeInteger(raw.originSequence) || Number(raw.originSequence) < 1)) ||
        (raw.entityType === 'settings' && raw.originSequence !== undefined) ||
        (Number(raw.originSequence ?? 0) === 1 && raw.previousOperationId !== undefined) ||
        (Number(raw.originSequence ?? 0) > 1 && !validId(raw.previousOperationId)) ||
        (raw.previousOperationId !== undefined && raw.previousOperationId === raw.operationId) ||
        !Number.isFinite(Date.parse(raw.createdAt)) || !Object.prototype.hasOwnProperty.call(raw, 'payload')) {
      throw new Error('یکی از عملیات‌های بسته همگام‌سازی ساختار معتبر ندارد.');
    }
    if (seen.has(raw.operationId)) throw new Error('شناسه عملیات در بسته همگام‌سازی تکراری است.');
    if (raw.entityType !== 'settings') {
      const sequence = Number(raw.originSequence);
      if (sequence <= previousSequence || packetsBySequence.has(sequence)) {
        throw new Error('ترتیب شماره عملیات مبدأ در بسته معتبر نیست.');
      }
      if (sequence > 1) {
        const previousInBatch = packetsBySequence.get(sequence - 1);
        if (previousInBatch && raw.previousOperationId !== previousInBatch) {
          throw new Error('پیوند عملیات قبلی با شماره توالی مبدأ سازگار نیست.');
        }
        const referenced = packetsById.get(String(raw.previousOperationId));
        if (referenced && Number(referenced.originSequence) !== sequence - 1) {
          throw new Error('پیوند عملیات قبلی با شماره توالی مبدأ سازگار نیست.');
        }
      }
      previousSequence = sequence;
      packetsBySequence.set(sequence, raw.operationId);
    }
    seen.add(raw.operationId);
    packetsById.set(raw.operationId, raw);
    if (raw.originDeviceId !== value.sourceDeviceId) {
      throw new Error('مبدأ عملیات با مبدأ بسته همگام‌سازی مطابقت ندارد.');
    }
  }
  return value as unknown as SyncBatch;
}

export function buildSyncBatch(params: {
  workspaceId: string;
  sourceDeviceId: string;
  targetDeviceId: string;
  outbox: HesabOutboxRecord[];
  /** Complete, stable local outbox order, including operations not in this batch. */
  operationOrder?: string[];
  vectorClock?: Record<string, number>;
  createdAt?: string;
}): SyncBatch {
  if (!validId(params.workspaceId) || !validId(params.sourceDeviceId) || !validId(params.targetDeviceId)) {
    throw new Error('شناسه‌های فضای کاری و دستگاه برای ساخت بسته الزامی هستند.');
  }
  if (params.outbox.length > MAX_BATCH_OPERATIONS) {
    throw new Error(`هر بسته حداکثر می‌تواند ${MAX_BATCH_OPERATIONS} عملیات داشته باشد.`);
  }
  const operationOrder = params.operationOrder ?? params.outbox.filter((item) => item.entityType !== 'settings').map((item) => item.operationId);
  if (new Set(operationOrder).size !== operationOrder.length ||
      operationOrder.some((id) => !validId(id))) {
    throw new Error('ترتیب عملیات مبدأ همگام‌سازی معتبر نیست.');
  }
  const sequenceById = new Map(operationOrder.map((id, index) => [id, index + 1]));
  const operations = params.outbox.map((item) => {
    if (item.entityType === 'settings') {
      return {
        operationId: item.operationId, originDeviceId: params.sourceDeviceId,
        entityType: item.entityType, entityId: item.entityId, operation: item.operation,
        payload: item.payload, createdAt: item.createdAt,
      };
    }
    const originSequence = sequenceById.get(item.operationId);
    if (!originSequence) throw new Error('عملیات بسته در تاریخچه Outbox مبدأ پیدا نشد.');
    return {
      operationId: item.operationId,
      originDeviceId: params.sourceDeviceId,
      entityType: item.entityType,
      entityId: item.entityId,
      operation: item.operation,
      payload: item.payload,
      createdAt: item.createdAt,
      originSequence,
      ...(originSequence > 1 ? { previousOperationId: operationOrder[originSequence - 2] } : {}),
    };
  });
  return validateSyncBatch({
    format: HESAB_SYNC_FORMAT,
    protocolVersion: HESAB_SYNC_PROTOCOL_VERSION,
    workspaceId: params.workspaceId,
    sourceDeviceId: params.sourceDeviceId,
    targetDeviceId: params.targetDeviceId,
    createdAt: params.createdAt ?? new Date().toISOString(),
    vectorClock: { ...(params.vectorClock ?? {}) },
    operations,
  });
}
