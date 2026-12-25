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
  kdf_algorithm: 'PBKDF2-SHA256';
  kdf_iterations: 60000;
  salt: string;
  iv: string;
  format: 'BILLION_HESAB_ENC_V1';
  created_at: string;
  retention_warning?: boolean;
}

function isCanonicalBase64OfByteLength(value: unknown, expectedBytes: number): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return false;
  }
  try {
    const decoded = atob(value);
    return decoded.length === expectedBytes && btoa(decoded) === value;
  } catch {
    return false;
  }
}

export function isCloudBackupManifest(value: unknown): value is CloudBackupManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return typeof item.backup_id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.backup_id) &&
    ['mehran_mobile', 'ehsan_mobile', 'shop_laptop'].includes(String(item.device_id)) &&
    typeof item.sha256 === 'string' && /^[0-9a-f]{64}$/.test(item.sha256) &&
    Number.isSafeInteger(item.byte_size) && Number(item.byte_size) > 0 && Number(item.byte_size) <= 20 * 1024 * 1024 &&
    item.algorithm === 'AES-GCM-PBKDF2' &&
    item.kdf_algorithm === 'PBKDF2-SHA256' && item.kdf_iterations === 60000 &&
    isCanonicalBase64OfByteLength(item.salt, 16) && isCanonicalBase64OfByteLength(item.iv, 12) &&
    item.format === 'BILLION_HESAB_ENC_V1' &&
    typeof item.created_at === 'string' && Number.isFinite(Date.parse(item.created_at));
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
  if (!isEncryptedBackupEnvelope(envelope) || envelope.alg !== 'AES-GCM-PBKDF2' || envelope.iterations !== 60000) {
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
  const result = await cloudBackupRequest<{ success: boolean; backup: CloudBackupManifest; retention_warning?: boolean }>(
    'cloud_backup_upload',
    { backup_id: backupId, envelope, sha256 },
  );
  if (!result.success || !isCloudBackupManifest(result.backup) || result.backup.backup_id !== backupId ||
      result.backup.sha256 !== sha256 || result.backup.byte_size !== new TextEncoder().encode(serialized).length) {
    throw new Error('سرور مانیفست مورد انتظار برای بکاپ را تأیید نکرد.');
  }
  // Read the object back through the authenticated download path and compare the
  // exact encrypted envelope before reporting a completed cloud backup.
  const readBack = await downloadEncryptedCloudBackup(backupId, result.backup);
  if (JSON.stringify(readBack) !== serialized) {
    throw new Error('راستی‌آزمایی خواندن مجدد بکاپ ابری ناموفق بود؛ نسخه را در فهرست بررسی کنید.');
  }
  return { ...result.backup, ...(result.retention_warning ? { retention_warning: true } : {}) };
}

export async function listEncryptedCloudBackups(): Promise<CloudBackupManifest[]> {
  const result = await cloudBackupRequest<{ success: boolean; backups: CloudBackupManifest[] }>('cloud_backup_list');
  if (!result.success || !Array.isArray(result.backups) || !result.backups.every(isCloudBackupManifest)) {
    throw new Error('فهرست بکاپ‌های ابری معتبر نیست.');
  }
  return result.backups;
}

/** Verify the downloaded ciphertext against the authenticated catalog entry before decrypting it. */
export async function assertCloudBackupMatchesManifest(
  envelope: EncryptedBackupEnvelope,
  manifest: CloudBackupManifest,
): Promise<void> {
  assertStrongEncryptedEnvelope(envelope);
  if (!isCloudBackupManifest(manifest) || manifest.backup_id.trim() === '') {
    throw new Error('مانیفست بکاپ ابری معتبر نیست.');
  }
  const serialized = JSON.stringify(envelope);
  const byteSize = new TextEncoder().encode(serialized).length;
  const digest = await sha256Hex(serialized);
  if (byteSize !== manifest.byte_size || digest !== manifest.sha256 ||
      envelope.salt !== manifest.salt || envelope.iv !== manifest.iv ||
      envelope.format !== manifest.format || envelope.alg !== manifest.algorithm ||
      envelope.iterations !== manifest.kdf_iterations) {
    throw new Error('یکپارچگی بکاپ ابری با مانیفست تطبیق ندارد؛ از رمزگشایی یا بازیابی جلوگیری شد.');
  }
}

export async function downloadEncryptedCloudBackup(
  backupId: string,
  expectedManifest?: CloudBackupManifest,
): Promise<EncryptedBackupEnvelope> {
  const result = await cloudBackupRequest<{
    success: boolean;
    backup_id: string;
    envelope: EncryptedBackupEnvelope;
  }>('cloud_backup_download', { backup_id: backupId });
  if (!result.success || result.backup_id !== backupId || !result.envelope) {
    throw new Error('سرور بکاپ درخواستی را با شناسهٔ صحیح بازنگرداند.');
  }
  assertStrongEncryptedEnvelope(result.envelope);
  if (expectedManifest) {
    if (expectedManifest.backup_id !== backupId) throw new Error('شناسهٔ مانیفست با بکاپ درخواستی یکسان نیست.');
    await assertCloudBackupMatchesManifest(result.envelope, expectedManifest);
  }
  return result.envelope;
}

export async function deleteEncryptedCloudBackup(backupId: string): Promise<void> {
  const result = await cloudBackupRequest<{ success: boolean }>('cloud_backup_delete', { backup_id: backupId });
  if (!result.success) throw new Error('حذف بکاپ ابری تأیید نشد.');
}
