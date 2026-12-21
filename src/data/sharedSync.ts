export const SHARED_SUPABASE_URL = 'https://uqoswufsvvpgmlsktwpp.supabase.co';
export const SHARED_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_TVI9tGdi_jZR-wxY31ARDQ_vdsYY_PP';
const runtimeEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
export const SHARED_API_URL = runtimeEnv?.VITE_SHARED_API_URL?.trim() || `${SHARED_SUPABASE_URL}/functions/v1/hesab-shared-api`;
const SHARED_API_KEY = runtimeEnv?.VITE_SHARED_PUBLISHABLE_KEY?.trim() || SHARED_SUPABASE_PUBLISHABLE_KEY;

export const SHARED_DEVICE_OPTIONS = [
  { id: 'mehran_mobile', label: 'دستگاه مدیر اول', platform: 'android' },
  { id: 'ehsan_mobile', label: 'دستگاه مدیر دوم', platform: 'android' },
  { id: 'shop_laptop', label: 'دستگاه ناظر پشتیبان', platform: 'android' },
] as const;

export type SharedDeviceId = (typeof SHARED_DEVICE_OPTIONS)[number]['id'];
export type SharedRecordKey =
  | 'journals' | 'invoices' | 'cheques' | 'assets' | 'inventory' | 'movements'
  | 'bankTxs' | 'auditLogs' | 'notifications' | 'company' | 'invoiceSettings'
  | 'currencies' | 'filterPresets' | 'parties' | 'costCenters' | 'accounts'
  | 'employees' | 'importDossiers' | 'voucherTemplates' | 'pettyCash'
  | 'recurringVouchers' | 'bankLoans' | 'dyeLots' | 'warehouseSlips'
  | 'bomFormulas' | 'installments' | 'pinnedInvoices' | 'lockedFiscalYears' | 'purchaseOrders'
  | 'fifoLayers' | 'subcontractJobs' | 'followupNotes';

export const SHARED_RECORD_KEYS: readonly SharedRecordKey[] = [
  'journals', 'invoices', 'cheques', 'assets', 'inventory', 'movements',
  'bankTxs', 'auditLogs', 'notifications', 'company', 'invoiceSettings',
  'currencies', 'filterPresets', 'parties', 'costCenters', 'accounts',
  'employees', 'importDossiers', 'voucherTemplates', 'pettyCash',
  'recurringVouchers', 'bankLoans', 'dyeLots', 'warehouseSlips',
  'bomFormulas', 'installments', 'pinnedInvoices', 'lockedFiscalYears', 'purchaseOrders',
  'fifoLayers', 'subcontractJobs',
];

export interface SharedSession {
  token: string;
  expiresAt: string;
  deviceId: SharedDeviceId;
  deviceLabel: string;
}

export interface SharedRecord<T = unknown> {
  record_key: SharedRecordKey;
  record_data: T;
  version: number;
  updated_by_device: SharedDeviceId | 'unknown';
  updated_at: string;
  deleted_at: string | null;
}

export interface SharedChange {
  record_key: SharedRecordKey;
  expected_version: number;
  data: unknown;
  deleted?: boolean;
}

const SESSION_KEY = 'hesab_shared_session_v1';
const DEVICE_KEY = 'hesab_shared_device_v1';
const ACTIVATED_DEVICE_KEY = 'hesab_local_activated_device_v1';

export function isSharedDeviceId(value: string): value is SharedDeviceId {
  return SHARED_DEVICE_OPTIONS.some((device) => device.id === value);
}

export function isSharedRecordKey(value: string): value is SharedRecordKey {
  // Receivables follow-up notes are P2P/local-first only; they are deliberately
  // excluded from SHARED_RECORD_KEYS, the legacy Supabase live-sync allowlist.
  return value === 'followupNotes' || (SHARED_RECORD_KEYS as readonly string[]).includes(value);
}

/** Never attribute malformed remote metadata to a real device. */
export function normalizeRemoteDeviceId(value: unknown): SharedDeviceId | 'unknown' {
  return isSharedDeviceId(typeof value === 'string' ? value : '') ? value as SharedDeviceId : 'unknown';
}

export function getSharedDeviceLabel(deviceId: SharedDeviceId): string {
  return SHARED_DEVICE_OPTIONS.find((device) => device.id === deviceId)?.label ?? '';
}

export function getSavedSharedDevice(): SharedDeviceId | null {
  if (typeof window === 'undefined') return null;
  const value = window.localStorage.getItem(DEVICE_KEY) ?? '';
  return isSharedDeviceId(value) ? value : null;
}

export function saveSharedDevice(deviceId: SharedDeviceId): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(DEVICE_KEY, deviceId);
}

export function isDeviceActivatedLocally(deviceId: SharedDeviceId): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(ACTIVATED_DEVICE_KEY) === deviceId;
}

export function markDeviceActivatedLocally(deviceId: SharedDeviceId): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACTIVATED_DEVICE_KEY, deviceId);
  saveSharedDevice(deviceId);
}

export function getSavedSharedSession(): SharedSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as SharedSession;
    if (!value.token || !value.expiresAt || !isSharedDeviceId(value.deviceId) ||
        Date.parse(value.expiresAt) <= Date.now()) return null;
    return value;
  } catch {
    return null;
  }
}

function saveSharedSession(session: SharedSession): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function clearSavedSharedSession(): void {
  if (typeof window !== 'undefined') window.localStorage.removeItem(SESSION_KEY);
}

async function sharedRequest<T>(
  action: string,
  payload: Record<string, unknown> = {},
  token?: string,
): Promise<T> {
  const response = await fetch(SHARED_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(SHARED_API_KEY ? { apikey: SHARED_API_KEY } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ action, ...payload }),
    cache: 'no-store',
  });
  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const error = typeof result.error === 'string' ? result.error : 'ارتباط با پایگاه داده مشترک انجام نشد.';
    const failure = new Error(error) as Error & { status?: number; code?: string; details?: unknown };
    failure.status = response.status;
    failure.code = typeof result.code === 'string' ? result.code : undefined;
    failure.details = result.conflict;
    throw failure;
  }
  return result as T;
}

export async function initializeSharedWorkspace(
  deviceId: SharedDeviceId,
  password: string,
  bootstrapToken: string,
): Promise<SharedSession> {
  const result = await sharedRequest<{
    success: boolean; session_token: string; expires_at: string; device_id: SharedDeviceId; device_label: string;
  }>('setup', { device_id: deviceId, password, bootstrap_token: bootstrapToken });
  const session: SharedSession = {
    token: result.session_token,
    expiresAt: result.expires_at,
    deviceId: result.device_id,
    deviceLabel: result.device_label,
  };
  saveSharedDevice(deviceId);
  saveSharedSession(session);
  return session;
}

export async function loginSharedDevice(deviceId: SharedDeviceId, password: string): Promise<SharedSession> {
  // Workspace provisioning is an operator-only operation. Never attempt setup from
  // the public client: the one-time bootstrap secret must remain server-side.
  const result = await sharedRequest<{
    success: boolean; session_token: string; expires_at: string; device_id: SharedDeviceId; device_label: string;
  }>('login', { device_id: deviceId, password });

  const session: SharedSession = {
    token: result.session_token,
    expiresAt: result.expires_at,
    deviceId: result.device_id,
    deviceLabel: result.device_label,
  };
  markDeviceActivatedLocally(deviceId);
  saveSharedSession(session);
  return session;
}

export async function fetchSharedSnapshot(session = getSavedSharedSession()): Promise<{
  records: SharedRecord[];
  latestEventId: number;
}> {
  if (!session) throw new Error('ابتدا وارد فضای کاری مشترک شوید.');
  const result = await sharedRequest<{ records: SharedRecord[]; latest_event_id: number }>('snapshot', {}, session.token);
  return { records: result.records ?? [], latestEventId: Number(result.latest_event_id ?? 0) };
}

export async function pullSharedChanges(cursor: number, session = getSavedSharedSession()): Promise<{
  changes: Array<Record<string, unknown>>;
  cursor: number;
  hasMore: boolean;
  resetRequired: boolean;
  records: SharedRecord[];
}> {
  if (!session) throw new Error('نشست مشترک معتبر نیست.');
  const result = await sharedRequest<{
    changes: Array<Record<string, unknown>>;
    cursor: number;
    has_more: boolean;
    reset_required?: boolean;
    records?: SharedRecord[];
  }>('pull', { cursor }, session.token);
  return {
    changes: result.changes ?? [],
    cursor: Number(result.cursor ?? cursor),
    hasMore: Boolean(result.has_more),
    resetRequired: Boolean(result.reset_required),
    records: result.records ?? [],
  };
}

export async function applySharedChanges(
  changes: SharedChange[],
  session = getSavedSharedSession(),
  operationId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : '',
): Promise<{ status: string; operation_id?: string; records?: Array<{ record_key: SharedRecordKey; version: number }> }> {
  if (!session) throw new Error('نشست مشترک معتبر نیست.');
  if (!operationId) throw new Error('ساخت شناسه امن عملیات ممکن نشد.');
  if (!changes.length || changes.some((change) => !isSharedRecordKey(change.record_key))) {
    throw new Error('بسته تغییرات معتبر نیست.');
  }
  const result = await sharedRequest<{ result: { status: string; operation_id?: string; records?: Array<{ record_key: SharedRecordKey; version: number }> } }>(
    'apply', { operation_id: operationId, changes }, session.token,
  );
  return result.result;
}

export async function logoutSharedDevice(session = getSavedSharedSession()): Promise<void> {
  // Keep the bearer token if the server could not revoke it, so the caller can retry.
  // Clear local credentials only after the server confirms revocation.
  if (session) await sharedRequest('logout', {}, session.token);
  clearSavedSharedSession();
}


/** Upload only a client-encrypted AES-GCM backup envelope to private Supabase Storage. */
export async function uploadEncryptedBackupToSupabase(envelope: unknown): Promise<{ storedAt: string; sizeBytes: number }> {
  const session = getSavedSharedSession();
  if (!session) throw new Error('برای پشتیبان ابری ابتدا اتصال امن را برقرار کنید.');
  if (!envelope || typeof envelope !== 'object' ||
      (envelope as Record<string, unknown>).format !== 'BILLION_HESAB_ENC_V1' ||
      (envelope as Record<string, unknown>).alg !== 'AES-GCM-PBKDF2' ||
      !Number.isInteger((envelope as Record<string, unknown>).iterations) ||
      Number((envelope as Record<string, unknown>).iterations) < 60_000 ||
      Number((envelope as Record<string, unknown>).iterations) > 1_000_000) {
    throw new Error('فقط فایل پشتیبان AES-GCM رمزگذاری‌شده مجاز است.');
  }
  const result = await sharedRequest<{ stored_at: string; size_bytes: number }>(
    'backup_upload', { envelope }, session.token,
  );
  return { storedAt: result.stored_at, sizeBytes: Number(result.size_bytes ?? 0) };
}

/** Download the opaque encrypted envelope; decryption always happens on this device. */
export async function downloadEncryptedBackupFromSupabase(): Promise<unknown> {
  const session = getSavedSharedSession();
  if (!session) throw new Error('برای بازیابی پشتیبان ابری ابتدا اتصال امن را برقرار کنید.');
  const result = await sharedRequest<{ envelope: unknown }>('backup_download', {}, session.token);
  return result.envelope;
}
