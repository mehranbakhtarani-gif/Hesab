import type { HesabBackupExport } from './workspaceRepository';

export const HESAB_ENCRYPTED_BACKUP_FORMAT = 'hesab-encrypted-backup' as const;
const KDF_ITERATIONS = 210_000;
const MAX_BACKUP_BYTES = 50 * 1024 * 1024;
const MAX_CIPHERTEXT_BASE64 = Math.ceil((MAX_BACKUP_BYTES + 16) * 4 / 3);

export interface HesabEncryptedBackup {
  format: typeof HESAB_ENCRYPTED_BACKUP_FORMAT;
  schemaVersion: number;
  createdAt: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  saltB64: string;
  ivB64: string;
  plaintextSha256: string;
  ciphertextB64: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function subtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('رمزنگاری امن Web Crypto در این محیط در دسترس نیست.');
  return subtle;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await subtleCrypto().digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const subtle = subtleCrypto();
  const material = await subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({
    name: 'PBKDF2', salt: salt as BufferSource, iterations: KDF_ITERATIONS, hash: 'SHA-256',
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function aad(envelope: Pick<HesabEncryptedBackup,
  'format' | 'schemaVersion' | 'createdAt' | 'kdf' | 'iterations' | 'cipher'
>): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({
    format: envelope.format, schemaVersion: envelope.schemaVersion, createdAt: envelope.createdAt,
    kdf: envelope.kdf, iterations: envelope.iterations, cipher: envelope.cipher,
  }));
}

export async function encryptHesabBackup(backup: HesabBackupExport, passphrase: string): Promise<HesabEncryptedBackup> {
  const clean = passphrase.trim();
  if (clean.length < 12) throw new Error('رمز پشتیبان باید حداقل ۱۲ نویسه داشته باشد.');
  if (backup.format !== 'hesab-backup' || !Number.isInteger(backup.schemaVersion) ||
      typeof backup.payloadJson !== 'string' ||
      new TextEncoder().encode(backup.payloadJson).byteLength > MAX_BACKUP_BYTES) {
    throw new Error('ساختار یا حجم فایل پشتیبان برای رمزگذاری معتبر نیست.');
  }
  if (await sha256(new TextEncoder().encode(backup.payloadJson)) !== backup.checksum) {
    throw new Error('کنترل یکپارچگی فایل پشتیبان پیش از رمزگذاری ناموفق بود.');
  }
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);
  const envelope: HesabEncryptedBackup = {
    format: HESAB_ENCRYPTED_BACKUP_FORMAT,
    schemaVersion: backup.schemaVersion,
    createdAt: new Date().toISOString(),
    kdf: 'PBKDF2-SHA256',
    iterations: KDF_ITERATIONS,
    cipher: 'AES-256-GCM',
    saltB64: toBase64(salt),
    ivB64: toBase64(iv),
    plaintextSha256: '',
    ciphertextB64: '',
  };
  const plaintext = new TextEncoder().encode(JSON.stringify(backup));
  envelope.plaintextSha256 = await sha256(plaintext);
  const key = await deriveKey(clean, salt);
  const encrypted = await subtleCrypto().encrypt({
    name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad(envelope) as BufferSource,
  }, key, plaintext);
  return { ...envelope, ciphertextB64: toBase64(new Uint8Array(encrypted)) };
}

export async function decryptHesabBackup(raw: unknown, passphrase: string): Promise<HesabBackupExport> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('پاکت پشتیبان رمزگذاری‌شده معتبر نیست.');
  const envelope = raw as Partial<HesabEncryptedBackup>;
  if (envelope.format !== HESAB_ENCRYPTED_BACKUP_FORMAT ||
      !Number.isInteger(envelope.schemaVersion) || typeof envelope.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(envelope.createdAt)) || envelope.kdf !== 'PBKDF2-SHA256' ||
      envelope.iterations !== KDF_ITERATIONS || envelope.cipher !== 'AES-256-GCM' ||
      typeof envelope.saltB64 !== 'string' || envelope.saltB64.length !== 24 ||
      typeof envelope.ivB64 !== 'string' || envelope.ivB64.length !== 16 ||
      typeof envelope.plaintextSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(envelope.plaintextSha256) ||
      typeof envelope.ciphertextB64 !== 'string' || envelope.ciphertextB64.length < 24 ||
      envelope.ciphertextB64.length > MAX_CIPHERTEXT_BASE64) {
    throw new Error('پارامترهای پاکت پشتیبان رمزگذاری‌شده ناقص یا نامعتبر است.');
  }
  const clean = passphrase.trim();
  if (clean.length < 12) throw new Error('رمز پشتیبان باید حداقل ۱۲ نویسه داشته باشد.');
  try {
    const salt = fromBase64(envelope.saltB64);
    const iv = fromBase64(envelope.ivB64);
    const ciphertext = fromBase64(envelope.ciphertextB64);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16 || ciphertext.length > MAX_BACKUP_BYTES + 4096) {
      throw new Error('invalid encrypted backup lengths');
    }
    const key = await deriveKey(clean, salt);
    const plaintext = await subtleCrypto().decrypt({
      name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad(envelope as HesabEncryptedBackup) as BufferSource,
    }, key, ciphertext as BufferSource);
    if (await sha256(new Uint8Array(plaintext)) !== envelope.plaintextSha256) {
      throw new Error('backup plaintext checksum mismatch');
    }
    const parsed: unknown = JSON.parse(new TextDecoder().decode(plaintext));
    if (!parsed || typeof parsed !== 'object' || (parsed as HesabBackupExport).format !== 'hesab-backup' ||
        (parsed as HesabBackupExport).schemaVersion !== envelope.schemaVersion) {
      throw new Error('invalid backup payload');
    }
    return parsed as HesabBackupExport;
  } catch {
    throw new Error('رمز پشتیبان نادرست است یا فایل رمزگذاری‌شده دستکاری شده است.');
  }
}
