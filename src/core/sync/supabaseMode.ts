import { mergeIncomingOperationsIntoRecords, mergeOperationLogs } from './mergeEngine';
import type {
  SupabaseSyncConfig,
  SyncOperation,
  SyncRecord,
} from './types';

export const SUPABASE_SYNC_SCHEMA_SQL = `-- اسکیما آماده برای همگام‌سازی بدون تعارض بیلیون حساب در Supabase (PostgreSQL)
create table if not exists public.billion_hesab_sync_ops (
  op_id text primary key,
  collection text not null,
  record_id text not null,
  device_id text not null check (device_id in ('shop-laptop', 'ehsan-mobile', 'mehran-mobile')),
  updated_at text not null,
  hlc jsonb not null,
  version integer not null default 1,
  type text not null check (type in ('upsert', 'delete')),
  patch jsonb not null default '{}'::jsonb,
  field_clocks jsonb,
  created_at_iso timestamptz not null default now()
);

create index if not exists idx_bh_sync_ops_updated_at on public.billion_hesab_sync_ops (updated_at);
create index if not exists idx_bh_sync_ops_collection on public.billion_hesab_sync_ops (collection);

-- جدول نگهداری خودکار ۳ نسخه آخر پشتیبان بیلیون حساب در Supabase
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

-- فعال‌سازی RLS و دسترسی برای کلید عمومی (anon / publishable)
alter table public.billion_hesab_sync_ops enable row level security;
drop policy if exists "bh_sync_ops_select" on public.billion_hesab_sync_ops;
create policy "bh_sync_ops_select" on public.billion_hesab_sync_ops for select using (true);
drop policy if exists "bh_sync_ops_insert" on public.billion_hesab_sync_ops;
create policy "bh_sync_ops_insert" on public.billion_hesab_sync_ops for insert with check (true);
drop policy if exists "bh_sync_ops_update" on public.billion_hesab_sync_ops;
create policy "bh_sync_ops_update" on public.billion_hesab_sync_ops for update using (true) with check (true);

alter table public.billion_hesab_backups enable row level security;
drop policy if exists "bh_backups_select" on public.billion_hesab_backups;
create policy "bh_backups_select" on public.billion_hesab_backups for select using (true);
drop policy if exists "bh_backups_insert" on public.billion_hesab_backups;
create policy "bh_backups_insert" on public.billion_hesab_backups for insert with check (true);
drop policy if exists "bh_backups_delete" on public.billion_hesab_backups;
create policy "bh_backups_delete" on public.billion_hesab_backups for delete using (true);

-- رفرش فوری کش اسکیما PostgREST
notify pgrst, 'reload schema';
`;

interface RemoteSupabaseRow {
  op_id: string;
  collection: SyncOperation['collection'];
  record_id: string;
  device_id: SyncOperation['deviceId'];
  updated_at: string;
  hlc: SyncOperation['hlc'];
  version: number;
  type: SyncOperation['type'];
  patch: Record<string, unknown>;
  field_clocks?: SyncOperation['fieldClocks'];
  created_at_iso?: string;
}

export function isLegacyJwtKey(key: string): boolean {
  const trimmed = key.trim();
  return trimmed.startsWith('eyJ') && trimmed.split('.').length === 3;
}

export function isSecretSupabaseKey(key: string): boolean {
  return /^sb_secret_/i.test(key.trim());
}

export function isPostgresConnectionString(url: string): boolean {
  return /^postgres(ql)?:\/\//i.test(url.trim());
}

export function isSupabaseConfigured(config: SupabaseSyncConfig): boolean {
  const url = (config.url || '').trim();
  const key = (config.anonKey || '').trim();
  return /^https?:\/\/.+/.test(url) && key.length >= 16 && !isSecretSupabaseKey(key);
}

export function getSupabaseEnvDefaults(): { url: string; anonKey: string } {
  const env = (typeof import.meta !== 'undefined' ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env : undefined) ?? {};
  return {
    url: env.VITE_SUPABASE_URL ?? '',
    anonKey: env.VITE_SUPABASE_ANON_KEY ?? '',
  };
}

function rowToOperation(row: RemoteSupabaseRow): SyncOperation {
  return {
    opId: row.op_id,
    collection: row.collection,
    recordId: row.record_id,
    deviceId: row.device_id,
    hlc: row.hlc,
    updatedAt: row.updated_at,
    version: row.version,
    type: row.type,
    patch: row.patch ?? {},
    fieldClocks: row.field_clocks,
    createdAtIso: row.created_at_iso ?? new Date().toISOString(),
    syncedToSupabase: true,
    syncedPeers: [],
  };
}

function operationToRow(op: SyncOperation): RemoteSupabaseRow {
  return {
    op_id: op.opId,
    collection: op.collection,
    record_id: op.recordId,
    device_id: op.deviceId,
    updated_at: op.updatedAt,
    hlc: op.hlc,
    version: op.version,
    type: op.type,
    patch: op.patch as Record<string, unknown>,
    field_clocks: op.fieldClocks,
    created_at_iso: op.createdAtIso,
  };
}

function sanitizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function sanitizeTableName(name: string): string {
  const cleaned = (name || 'billion_hesab_sync_ops').trim();
  return /^[a-zA-Z0-9_]+$/.test(cleaned) ? cleaned : 'billion_hesab_sync_ops';
}

export function buildSupabaseHeaders(anonKey: string): Record<string, string> {
  const cleaned = anonKey.trim();
  const headers: Record<string, string> = {
    apikey: cleaned,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  // Legacy anon JWT keys belong in Authorization Bearer; new sb_publishable_ keys must only use apikey.
  if (isLegacyJwtKey(cleaned)) {
    headers.Authorization = `Bearer ${cleaned}`;
  }
  return headers;
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options?: { maxRetries?: number; baseDelayMs?: number; fetchImpl?: typeof fetch }
): Promise<Response> {
  const maxRetries = options?.maxRetries ?? 2;
  const baseDelayMs = options?.baseDelayMs ?? 350;
  const fetchFn = options?.fetchImpl ?? fetch;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const res = await fetchFn(url, init);
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return res;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    if (attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('خطای ارتباط با سرور Supabase');
}

export interface SupabaseSyncRoundResult {
  pulledOpsCount: number;
  addedOpsCount: number;
  pushedOpsCount: number;
  duplicatesSkipped: number;
  recordsUpdated: number;
  conflictsResolved: number;
  nextCursor: string | null;
  mergedOps: SyncOperation[];
  nextRecords: SyncRecord[];
  pushedOpIds: string[];
}

/**
 * Mode B: Pull remote deltas since lastSyncedAt -> merge deterministically -> push pending local ops.
 */
export async function runSupabaseSyncRound(params: {
  config: SupabaseSyncConfig;
  lastSyncedAt: string | null;
  localOps: SyncOperation[];
  localRecords: SyncRecord[];
  fetchImpl?: typeof fetch;
}): Promise<SupabaseSyncRoundResult> {
  const { config, lastSyncedAt, localOps, localRecords, fetchImpl } = params;
  if (!isSupabaseConfigured(config)) {
    throw new Error('آدرس پروژه یا کلید Supabase هنوز تنظیم نشده است.');
  }

  const baseUrl = sanitizeBaseUrl(config.url);
  const table = sanitizeTableName(config.tableName);
  const headers = buildSupabaseHeaders(config.anonKey);

  // 1. Pull remote deltas since lastSyncedAt (using sortable HLC updated_at cursor)
  const query = lastSyncedAt
    ? `?updated_at=gt.${encodeURIComponent(lastSyncedAt)}&order=updated_at.asc&limit=1000`
    : `?order=updated_at.asc&limit=1000`;

  const pullRes = await fetchWithRetry(
    `${baseUrl}/rest/v1/${table}${query}`,
    { method: 'GET', headers },
    { fetchImpl }
  );

  if (!pullRes.ok) {
    throw new Error(`دریافت تغییرات از Supabase ناموفق بود (کد ${pullRes.status}).`);
  }

  const remoteRows = (await pullRes.json()) as RemoteSupabaseRow[];
  const remoteOps = Array.isArray(remoteRows) ? remoteRows.map(rowToOperation) : [];

  // 2. Conflict-free deterministic merge
  const logMerge = mergeOperationLogs(localOps, remoteOps);
  const recMerge = mergeIncomingOperationsIntoRecords(localRecords, remoteOps);

  // 3. Push local pending operations (idempotent upsert on op_id)
  const pendingOps = logMerge.mergedOps.filter((op) => !op.syncedToSupabase);
  let pushedOpIds: string[] = [];

  if (pendingOps.length > 0) {
    const pushRes = await fetchWithRetry(
      `${baseUrl}/rest/v1/${table}?on_conflict=op_id`,
      {
        method: 'POST',
        headers: {
          ...headers,
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(pendingOps.map(operationToRow)),
      },
      { fetchImpl }
    );

    if (!pushRes.ok) {
      throw new Error(`ارسال تغییرات محلی به Supabase ناموفق بود (کد ${pushRes.status}).`);
    }
    pushedOpIds = pendingOps.map((op) => op.opId);
  }

  // Mark pushed operations locally
  const pushedSet = new Set(pushedOpIds);
  const finalizedOps = logMerge.mergedOps.map((op) =>
    pushedSet.has(op.opId) ? { ...op, syncedToSupabase: true } : op
  );

  const highestCursor =
    finalizedOps.length > 0
      ? finalizedOps[finalizedOps.length - 1].updatedAt
      : lastSyncedAt;

  return {
    pulledOpsCount: remoteOps.length,
    addedOpsCount: logMerge.addedOps.length,
    pushedOpsCount: pushedOpIds.length,
    duplicatesSkipped: logMerge.duplicatesSkipped,
    recordsUpdated: recMerge.recordsUpdated,
    conflictsResolved: recMerge.conflictsResolved,
    nextCursor: highestCursor,
    mergedOps: finalizedOps,
    nextRecords: recMerge.nextRecords,
    pushedOpIds,
  };
}
