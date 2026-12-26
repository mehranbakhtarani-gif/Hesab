import { generateUuidV4 } from './hlc';
import {
  buildSupabaseHeaders,
  fetchWithRetry,
  isSupabaseConfigured,
} from './supabaseMode';
import type {
  SupabaseSyncConfig,
  SyncBackupFile,
  SyncDeviceId,
} from './types';

export const MAX_SUPABASE_BACKUPS = 3;
export const SUPABASE_BACKUPS_TABLE = 'billion_hesab_backups';

export const SUPABASE_BACKUP_SCHEMA_SQL = `-- جدول نگهداری خودکار ۳ نسخه آخر پشتیبان بیلیون حساب در Supabase
create table if not exists public.billion_hesab_backups (
  id text primary key,
  device_id text not null check (device_id in ('shop-laptop', 'ehsan-mobile', 'mehran-mobile')),
  label text not null,
  created_at_iso timestamptz not null default now(),
  size_bytes integer not null default 0,
  records_count integer not null default 0,
  operations_count integer not null default 0,
  payload jsonb not null
);

create index if not exists idx_bh_backups_created_at
  on public.billion_hesab_backups (created_at_iso desc);

-- نکته امنیتی: اگر RLS را فعال می‌کنید، سیاست SELECT / INSERT / DELETE را برای نقش anon روی همین جدول و جدول sync_ops تعریف کنید.
`;

export interface SupabaseBackupMeta {
  id: string;
  deviceId: SyncDeviceId;
  label: string;
  createdAtIso: string;
  sizeBytes: number;
  recordsCount: number;
  operationsCount: number;
}

export interface SaveSupabaseBackupResult {
  saved: SupabaseBackupMeta;
  deletedCount: number;
  deletedIds: string[];
  remainingCount: number;
}

interface RemoteBackupMetaRow {
  id: string;
  device_id: SyncDeviceId;
  label: string;
  created_at_iso: string;
  size_bytes: number;
  records_count: number;
  operations_count: number;
}

interface RemoteBackupPayloadRow extends RemoteBackupMetaRow {
  payload: SyncBackupFile;
}

function sanitizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function formatBackupHttpError(status: number, actionLabelFa: string): string {
  if (status === 404 || status === 400) {
    return `${actionLabelFa} ناموفق بود (کد ${status}): احتمالاً جدول ${SUPABASE_BACKUPS_TABLE} هنوز در Supabase ساخته نشده است. کد SQL را اجرا کنید.`;
  }
  if (status === 401 || status === 403) {
    return `${actionLabelFa} ناموفق بود (کد ${status}): کلید دسترسی یا سیاست RLS اجازه دسترسی به جدول بکاپ را نمی‌دهد.`;
  }
  return `${actionLabelFa} ناموفق بود (کد ${status}).`;
}

function byteLengthOfUtf8(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return str.length;
}

/**
 * Lists metadata of backups stored in Supabase (newest first) without pulling heavy JSON payloads.
 */
export async function listSupabaseBackups(params: {
  config: SupabaseSyncConfig;
  fetchImpl?: typeof fetch;
}): Promise<SupabaseBackupMeta[]> {
  const { config, fetchImpl } = params;
  if (!isSupabaseConfigured(config)) {
    throw new Error('آدرس پروژه یا کلید Supabase هنوز تنظیم نشده است.');
  }

  const baseUrl = sanitizeBaseUrl(config.url);
  const headers = buildSupabaseHeaders(config.anonKey);
  const query =
    `?select=id,device_id,label,created_at_iso,size_bytes,records_count,operations_count` +
    `&order=created_at_iso.desc&limit=25`;

  const res = await fetchWithRetry(
    `${baseUrl}/rest/v1/${SUPABASE_BACKUPS_TABLE}${query}`,
    { method: 'GET', headers },
    { fetchImpl }
  );

  if (!res.ok) {
    throw new Error(formatBackupHttpError(res.status, 'دریافت لیست بکاپ‌های ابری'));
  }

  const rows = (await res.json()) as RemoteBackupMetaRow[];
  if (!Array.isArray(rows)) return [];

  return rows.map((row) => ({
    id: row.id,
    deviceId: row.device_id,
    label: row.label,
    createdAtIso: row.created_at_iso,
    sizeBytes: Number(row.size_bytes ?? 0),
    recordsCount: Number(row.records_count ?? 0),
    operationsCount: Number(row.operations_count ?? 0),
  }));
}

/**
 * Deletes a single backup row by ID from Supabase.
 */
export async function deleteSupabaseBackup(params: {
  config: SupabaseSyncConfig;
  id: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const { config, id, fetchImpl } = params;
  if (!isSupabaseConfigured(config)) {
    throw new Error('آدرس پروژه یا کلید Supabase هنوز تنظیم نشده است.');
  }
  const baseUrl = sanitizeBaseUrl(config.url);
  const headers = buildSupabaseHeaders(config.anonKey);

  const res = await fetchWithRetry(
    `${baseUrl}/rest/v1/${SUPABASE_BACKUPS_TABLE}?id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE', headers },
    { fetchImpl }
  );

  if (!res.ok) {
    throw new Error(formatBackupHttpError(res.status, 'حذف بکاپ ابری'));
  }
}

/**
 * Keeps strictly the newest `maxKeep` (default 3) backups in Supabase and deletes all older entries.
 */
export async function pruneSupabaseBackups(params: {
  config: SupabaseSyncConfig;
  maxKeep?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ deletedIds: string[]; remainingCount: number }> {
  const { config, fetchImpl } = params;
  const maxKeep = Math.max(1, Math.floor(params.maxKeep ?? MAX_SUPABASE_BACKUPS));
  const baseUrl = sanitizeBaseUrl(config.url);
  const headers = buildSupabaseHeaders(config.anonKey);

  const listRes = await fetchWithRetry(
    `${baseUrl}/rest/v1/${SUPABASE_BACKUPS_TABLE}?select=id,created_at_iso&order=created_at_iso.desc&limit=100`,
    { method: 'GET', headers },
    { fetchImpl }
  );

  if (!listRes.ok) {
    throw new Error(formatBackupHttpError(listRes.status, 'بررسی نسخه بکاپ‌های قدیمی'));
  }

  const rows = (await listRes.json()) as Array<{ id: string; created_at_iso: string }>;
  const sorted = Array.isArray(rows) ? rows : [];
  const toDelete = sorted.slice(maxKeep);
  const deletedIds: string[] = [];

  for (const oldRow of toDelete) {
    await deleteSupabaseBackup({ config, id: oldRow.id, fetchImpl });
    deletedIds.push(oldRow.id);
  }

  return {
    deletedIds,
    remainingCount: Math.max(0, sorted.length - deletedIds.length),
  };
}

/**
 * Saves a backup snapshot to Supabase and immediately prunes old snapshots so at most `maxKeep` (3) remain.
 */
export async function saveSupabaseBackup(params: {
  config: SupabaseSyncConfig;
  backup: SyncBackupFile;
  label?: string;
  maxKeep?: number;
  fetchImpl?: typeof fetch;
}): Promise<SaveSupabaseBackupResult> {
  const { config, backup, fetchImpl } = params;
  if (!isSupabaseConfigured(config)) {
    throw new Error('آدرس پروژه یا کلید Supabase هنوز تنظیم نشده است.');
  }

  const maxKeep = Math.max(1, Math.floor(params.maxKeep ?? MAX_SUPABASE_BACKUPS));
  const baseUrl = sanitizeBaseUrl(config.url);
  const headers = buildSupabaseHeaders(config.anonKey);
  const serializedPayload = JSON.stringify(backup);
  const id = `bk-${generateUuidV4()}`;
  const createdAtIso = backup.exportedAtIso || new Date().toISOString();
  const label = (params.label || '').trim() || `پشتیبان ${backup.sourceDeviceId}`;
  const sizeBytes = byteLengthOfUtf8(serializedPayload);

  const row: RemoteBackupPayloadRow = {
    id,
    device_id: backup.sourceDeviceId,
    label,
    created_at_iso: createdAtIso,
    size_bytes: sizeBytes,
    records_count: backup.recordsCount,
    operations_count: backup.operationsCount,
    payload: backup,
  };

  const saveRes = await fetchWithRetry(
    `${baseUrl}/rest/v1/${SUPABASE_BACKUPS_TABLE}`,
    {
      method: 'POST',
      headers: {
        ...headers,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    },
    { fetchImpl }
  );

  if (!saveRes.ok) {
    throw new Error(formatBackupHttpError(saveRes.status, 'ذخیره بکاپ ابری'));
  }

  const pruned = await pruneSupabaseBackups({ config, maxKeep, fetchImpl });

  return {
    saved: {
      id,
      deviceId: backup.sourceDeviceId,
      label,
      createdAtIso,
      sizeBytes,
      recordsCount: backup.recordsCount,
      operationsCount: backup.operationsCount,
    },
    deletedCount: pruned.deletedIds.length,
    deletedIds: pruned.deletedIds,
    remainingCount: pruned.remainingCount,
  };
}

/**
 * Fetches the full JSON backup payload for a specific backup ID so it can be merged conflict-free locally.
 */
export async function fetchSupabaseBackupPayload(params: {
  config: SupabaseSyncConfig;
  id: string;
  fetchImpl?: typeof fetch;
}): Promise<SyncBackupFile> {
  const { config, id, fetchImpl } = params;
  if (!isSupabaseConfigured(config)) {
    throw new Error('آدرس پروژه یا کلید Supabase هنوز تنظیم نشده است.');
  }

  const baseUrl = sanitizeBaseUrl(config.url);
  const headers = buildSupabaseHeaders(config.anonKey);

  const res = await fetchWithRetry(
    `${baseUrl}/rest/v1/${SUPABASE_BACKUPS_TABLE}?select=payload&id=eq.${encodeURIComponent(id)}&limit=1`,
    { method: 'GET', headers },
    { fetchImpl }
  );

  if (!res.ok) {
    throw new Error(formatBackupHttpError(res.status, 'دریافت فایل بکاپ از Supabase'));
  }

  const rows = (await res.json()) as Array<{ payload?: SyncBackupFile }>;
  const found = Array.isArray(rows) ? rows[0]?.payload : undefined;
  if (!found) {
    throw new Error('نسخه بکاپ انتخاب‌شده در Supabase پیدا نشد.');
  }
  return found;
}
