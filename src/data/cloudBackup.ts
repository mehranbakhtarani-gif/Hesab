import {
  SHARED_API_URL,
  SHARED_SUPABASE_PUBLISHABLE_KEY,
  getSavedSharedSession,
} from './sharedSync';
import {
  isEncryptedBackupEnvelope,
  type EncryptedBackupEnvelope,
} from './parityEngines';

export interface CloudBackupManifest {
  backup_id: string;
  device_id: string;
  sha256: string;
  byte_size: number;
  algorithm: 'AES-GCM-PBKDF2';
  format: 'BILLION_HESAB_ENC_V1';
  created_at: string;
}

interface CloudBackupResponse<T> {
  success: boolean;
  [key: string]: unknown;
  data?: T;
}

async function cloudBackupRequest<T>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const session = getSavedSharedSession();
  if (!session) throw new Error('برای استفاده از بکاپ ابری ابتدا وارد فضای کاری مشترک شوید.');
  const response = await fetch(SHARED_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(SHARED_SUPABASE_PUBLISHABLE_KEY ? { apikey: SHARED_SUPABASE_PUBLISHABLE_KEY } : {}),
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({ action, ...payload }),
    cache: 'no-store',
  });
  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const error = typeof result.error === 'string' ? result.error : 'عملیات بکاپ ابری ناموفق بود.';
    const failure = new Error(error) as Error & { status?: number; code?: string };
    failure.status = response.status;
    failure.code = typeof result.code === 'string' ? result.code : undefined;
    throw failure;
  }
  return result as T;
}

async function sha256Hex(value: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('برای اعتبارسنجی بکاپ ابری، Web Crypto امن لازم است.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function assertStrongEncryptedEnvelope(envelope: EncryptedBackupEnvelope): void {
  if (!isEncryptedBackupEnvelope(envelope) || envelope.alg !== 'AES-GCM-PBKDF2') {
    throw new Error('بکاپ ابری فقط از قالب AES-256-GCM با PBKDF2 پشتیبانی می‌کند؛ الگوریتم جایگزین ناامن پذیرفته نیست.');
  }
  if (!globalThis.crypto?.subtle) {
    throw new Error('برای آپلود بکاپ ابری باید مرورگر از Web Crypto امن پشتیبانی کند.');
  }
}

export async function uploadEncryptedCloudBackup(
  envelope: EncryptedBackupEnvelope,
): Promise<CloudBackupManifest> {
  assertStrongEncryptedEnvelope(envelope);
  const serialized = JSON.stringify(envelope);
  const sha256 = await sha256Hex(serialized);
  const backupId = globalThis.crypto.randomUUID();
  const result = await cloudBackupRequest<{ success: boolean; backup: CloudBackupManifest }>(
    'cloud_backup_upload',
    { backup_id: backupId, envelope, sha256 },
  );
  if (!result.success || !result.backup || result.backup.backup_id !== backupId ||
      result.backup.sha256 !== sha256) {
    throw new Error('سرور مانیفست مورد انتظار برای بکاپ را تأیید نکرد.');
  }
  return result.backup;
}

export async function listEncryptedCloudBackups(): Promise<CloudBackupManifest[]> {
  const result = await cloudBackupRequest<{ success: boolean; backups: CloudBackupManifest[] }>('cloud_backup_list');
  if (!result.success || !Array.isArray(result.backups)) throw new Error('فهرست بکاپ‌های ابری معتبر نیست.');
  return result.backups;
}

export async function downloadEncryptedCloudBackup(backupId: string): Promise<EncryptedBackupEnvelope> {
  const result = await cloudBackupRequest<{
    success: boolean;
    backup_id: string;
    envelope: EncryptedBackupEnvelope;
  }>('cloud_backup_download', { backup_id: backupId });
  if (!result.success || result.backup_id !== backupId || !result.envelope) {
    throw new Error('سرور بکاپ درخواستی را با شناسهٔ صحیح بازنگرداند.');
  }
  assertStrongEncryptedEnvelope(result.envelope);
  return result.envelope;
}

export async function deleteEncryptedCloudBackup(backupId: string): Promise<void> {
  const result = await cloudBackupRequest<{ success: boolean }>('cloud_backup_delete', { backup_id: backupId });
  if (!result.success) throw new Error('حذف بکاپ ابری تأیید نشد.');
}
