import Dexie, { type Table } from 'dexie';
import type {
  AuditLogEntry,
  CheckScheduleItem,
  FifoBatch,
  FiscalSettings,
  FixedAsset,
  InvoiceItem,
  JournalEntry,
  NotificationItem,
} from '../types';

/**
 * Hesab-owned IndexedDB schema.
 *
 * This database intentionally does not reuse Billion's database name, tables,
 * device identifiers, or accounting collection contract.
 */

export interface WorkspaceMetaRecord {
  key: string;
  value: unknown;
  updatedAt: string;
}

export type OutboxOperationStatus = 'pending' | 'retrying' | 'synced' | 'conflict';

export interface HesabOutboxRecord {
  operationId: string;
  entityType: 'journal' | 'invoice' | 'check' | 'inventory' | 'asset' | 'settings' | 'notification' | 'supplier_payment' | 'supplier_invoice' | 'purchase_order';
  entityId: string;
  operation: 'create' | 'update' | 'delete' | 'post' | 'reverse';
  payload: unknown;
  status: OutboxOperationStatus;
  createdAt: string;
  updatedAt: string;
  retryCount: number;
  deliveredToPeers?: string[];
  sentToPeers?: string[];
  requiredPeers?: string[];
  acknowledgedAt?: string;
  lastError?: string;
  nextRetryAt?: string;
}

export interface SyncInboxRecord {
  operationId: string;
  workspaceId: string;
  sourceDeviceId: string;
  entityType: HesabOutboxRecord['entityType'];
  entityId: string;
  operation: HesabOutboxRecord['operation'];
  payload: unknown;
  createdAt: string;
  originSequence?: number;
  previousOperationId?: string;
  receivedAt: string;
  status: 'ready' | 'conflict' | 'applied' | 'rejected';
  conflictKind?: string;
  conflictReason?: string;
  causalRelation?: 'equal' | 'local_ahead' | 'remote_ahead' | 'concurrent';
  /** Earlier operations on the same entity that must be resolved first. */
  dependsOnOperationIds?: string[];
}

export interface SyncTombstoneRecord {
  id: string;
  entityType: Exclude<HesabOutboxRecord['entityType'], 'supplier_payment' | 'supplier_invoice' | 'purchase_order'>;
  entityId: string;
  deletedAt: string;
  deletedByDevice: string;
  revision: number;
  operationId: string;
  deletedRecord: unknown;
}

export interface HesabBackupRecord {
  id: string;
  createdAt: string;
  reason: 'manual' | 'scheduled' | 'pre_restore';
  schemaVersion: number;
  checksum: string;
  payloadJson: string;
}

export class HesabDatabase extends Dexie {
  workspaceMeta!: Table<WorkspaceMetaRecord, string>;
  journals!: Table<JournalEntry, string>;
  invoices!: Table<InvoiceItem, string>;
  checks!: Table<CheckScheduleItem, string>;
  inventoryBatches!: Table<FifoBatch, string>;
  assets!: Table<FixedAsset, string>;
  notifications!: Table<NotificationItem, string>;
  auditEvents!: Table<AuditLogEntry, string>;
  outbox!: Table<HesabOutboxRecord, string>;
  backups!: Table<HesabBackupRecord, string>;
  syncTombstones!: Table<SyncTombstoneRecord, string>;

  constructor() {
    super('hesab_local_first');

    this.version(1).stores({
      workspaceMeta: '&key, updatedAt',
      journals: '&id, status, date',
      invoices: '&id, type, status, dueDate',
      checks: '&id, dueDate, settled',
      inventoryBatches: '&id, sku, receivedDate, status',
      assets: '&id, tag, category',
      notifications: '&id, read, targetModule',
      auditEvents: '&id, timestamp, category, entityId',
      outbox: '&operationId, status, createdAt, entityType, entityId',
      backups: '&id, createdAt, reason',
    });

    this.version(2).stores({
      workspaceMeta: '&key, updatedAt',
      journals: '&id, status, date',
      invoices: '&id, type, status, dueDate',
      checks: '&id, dueDate, settled',
      inventoryBatches: '&id, sku, receivedDate, status',
      assets: '&id, tag, category',
      notifications: '&id, read, targetModule',
      auditEvents: '&id, timestamp, category, entityId',
      outbox: '&operationId, status, createdAt, entityType, entityId',
      backups: '&id, createdAt, reason',
      syncTombstones: '&id, entityType, entityId, deletedAt, operationId',
    });
  }
}

let database: HesabDatabase | null = null;

/** Returns the lazily-created database handle, or null outside IndexedDB-capable browsers. */
export function getHesabDatabase(): HesabDatabase | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!database) database = new HesabDatabase();
  return database;
}

/** Opens the database and resolves only after its schema is ready. */
export async function openHesabDatabase(): Promise<HesabDatabase> {
  const db = getHesabDatabase();
  if (!db) throw new Error('ذخیره‌سازی محلی IndexedDB در این محیط در دسترس نیست.');
  await db.open();
  return db;
}

/** Closes the connection, primarily for tests and controlled database resets. */
export function closeHesabDatabase(): void {
  if (!database) return;
  database.close();
  database = null;
}
