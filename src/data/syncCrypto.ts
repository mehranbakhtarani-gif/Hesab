import {
  HESAB_SYNC_PROTOCOL_VERSION,
  validateSyncBatch,
  validateSyncAcknowledgement,
  MAX_SYNC_BATCH_BYTES,
  type SyncAcknowledgement,
  type SyncBatch,
} from './syncProtocol';

export const HESAB_ENCRYPTED_SYNC_FORMAT = 'hesab-sync-encrypted' as const;
const KDF_ITERATIONS = 210_000;
const MAX_ENCRYPTED_BATCH_BASE64_LENGTH = Math.ceil((MAX_SYNC_BATCH_BYTES + 16) * 4 / 3) + 8;
const MAX_ENCRYPTED_ACK_BASE64_LENGTH = 64 * 1024;

export interface EncryptedSyncEnvelope {
  format: typeof HESAB_ENCRYPTED_SYNC_FORMAT;
  protocolVersion: number;
  workspaceId: string;
  sourceDeviceId: string;
  targetDeviceId: string;
  createdAt: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  saltB64: string;
  ivB64: string;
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
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('رمزنگاری امن Web Crypto در این محیط در دسترس نیست.');
  return subtle;
}

function buildAad(envelope: Pick<EncryptedSyncEnvelope,
  'format' | 'protocolVersion' | 'workspaceId' | 'sourceDeviceId' | 'targetDeviceId' | 'createdAt'
>): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({
    format: envelope.format,
    protocolVersion: envelope.protocolVersion,
    workspaceId: envelope.workspaceId,
    sourceDeviceId: envelope.sourceDeviceId,
    targetDeviceId: envelope.targetDeviceId,
    createdAt: envelope.createdAt,
  }));
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const material = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey({
    name: 'PBKDF2',
    salt: salt as BufferSource,
    iterations: KDF_ITERATIONS,
    hash: 'SHA-256',
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Encrypts a sync batch end-to-end with a user-shared pairing passphrase. */
export async function encryptSyncBatch(
  batch: SyncBatch,
  passphrase: string,
): Promise<EncryptedSyncEnvelope> {
  const validatedBatch = validateSyncBatch(batch);
  const serializedBatch = JSON.stringify(validatedBatch);
  if (new TextEncoder().encode(serializedBatch).byteLength > MAX_SYNC_BATCH_BYTES) {
    throw new Error('حجم بسته همگام‌سازی از سقف ۲ مگابایت بیشتر است.');
  }
  const cleanPassphrase = passphrase.trim();
  if (cleanPassphrase.length < 12) {
    throw new Error('عبارت مشترک رمزگذاری همگام‌سازی باید حداقل ۱۲ نویسه باشد.');
  }
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);
  const createdAt = new Date().toISOString();
  const envelope: EncryptedSyncEnvelope = {
    format: HESAB_ENCRYPTED_SYNC_FORMAT,
    protocolVersion: HESAB_SYNC_PROTOCOL_VERSION,
    workspaceId: batch.workspaceId,
    sourceDeviceId: batch.sourceDeviceId,
    targetDeviceId: batch.targetDeviceId,
    createdAt,
    kdf: 'PBKDF2-SHA256',
    iterations: KDF_ITERATIONS,
    cipher: 'AES-256-GCM',
    saltB64: toBase64(salt),
    ivB64: toBase64(iv),
    ciphertextB64: '',
  };
  const key = await deriveKey(cleanPassphrase, salt);
  const ciphertext = await getSubtleCrypto().encrypt({
    name: 'AES-GCM',
    iv: iv as BufferSource,
    additionalData: buildAad(envelope) as BufferSource,
  }, key, new TextEncoder().encode(serializedBatch));
  return { ...envelope, ciphertextB64: toBase64(new Uint8Array(ciphertext)) };
}

export interface EncryptedSyncAcknowledgement {
  format: 'hesab-sync-ack-encrypted';
  protocolVersion: number;
  workspaceId: string;
  sourceDeviceId: string;
  targetDeviceId: string;
  createdAt: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

export async function encryptSyncAcknowledgement(
  receipt: SyncAcknowledgement,
  passphrase: string,
): Promise<EncryptedSyncAcknowledgement> {
  const clean = passphrase.trim();
  if (clean.length < 12) throw new Error('عبارت مشترک رمزگذاری همگام‌سازی باید حداقل ۱۲ نویسه باشد.');
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);
  const envelope: EncryptedSyncAcknowledgement = {
    format: 'hesab-sync-ack-encrypted',
    protocolVersion: HESAB_SYNC_PROTOCOL_VERSION,
    workspaceId: receipt.workspaceId,
    sourceDeviceId: receipt.sourceDeviceId,
    targetDeviceId: receipt.targetDeviceId,
    createdAt: new Date().toISOString(),
    kdf: 'PBKDF2-SHA256',
    iterations: KDF_ITERATIONS,
    cipher: 'AES-256-GCM',
    saltB64: toBase64(salt),
    ivB64: toBase64(iv),
    ciphertextB64: '',
  };
  const key = await deriveKey(clean, salt);
  const aad = new TextEncoder().encode(JSON.stringify({
    format: envelope.format,
    protocolVersion: envelope.protocolVersion,
    workspaceId: envelope.workspaceId,
    sourceDeviceId: envelope.sourceDeviceId,
    targetDeviceId: envelope.targetDeviceId,
    createdAt: envelope.createdAt,
  }));
  const encrypted = await getSubtleCrypto().encrypt({
    name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource,
  }, key, new TextEncoder().encode(JSON.stringify(receipt)));
  return { ...envelope, ciphertextB64: toBase64(new Uint8Array(encrypted)) };
}

export async function decryptSyncAcknowledgement(
  raw: unknown,
  passphrase: string,
  expected: { workspaceId: string; sourceDeviceId: string; targetDeviceId: string },
): Promise<SyncAcknowledgement> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('پاکت ACK رمزگذاری‌شده معتبر نیست.');
  const envelope = raw as Partial<EncryptedSyncAcknowledgement>;
  if (envelope.format !== 'hesab-sync-ack-encrypted' ||
      envelope.protocolVersion !== HESAB_SYNC_PROTOCOL_VERSION ||
      envelope.kdf !== 'PBKDF2-SHA256' || envelope.cipher !== 'AES-256-GCM' ||
      envelope.iterations !== KDF_ITERATIONS ||
      typeof envelope.workspaceId !== 'string' || typeof envelope.sourceDeviceId !== 'string' ||
      typeof envelope.targetDeviceId !== 'string' || typeof envelope.createdAt !== 'string' ||
      typeof envelope.saltB64 !== 'string' || typeof envelope.ivB64 !== 'string' ||
      typeof envelope.ciphertextB64 !== 'string' ||
      envelope.saltB64.length !== 24 || envelope.ivB64.length !== 16 ||
      envelope.ciphertextB64.length > MAX_ENCRYPTED_ACK_BASE64_LENGTH) {
    throw new Error('پارامترهای پاکت ACK ناقص یا ناسازگار هستند.');
  }
  if (envelope.workspaceId !== expected.workspaceId ||
      envelope.sourceDeviceId !== expected.sourceDeviceId ||
      envelope.targetDeviceId !== expected.targetDeviceId) {
    throw new Error('پاکت ACK برای فضای کاری یا دستگاه دیگری صادر شده است.');
  }
  try {
    const salt = fromBase64(envelope.saltB64);
    const iv = fromBase64(envelope.ivB64);
    const ciphertext = fromBase64(envelope.ciphertextB64);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error('invalid crypto lengths');
    const key = await deriveKey(passphrase.trim(), salt);
    const aad = new TextEncoder().encode(JSON.stringify({
      format: envelope.format,
      protocolVersion: envelope.protocolVersion,
      workspaceId: envelope.workspaceId,
      sourceDeviceId: envelope.sourceDeviceId,
      targetDeviceId: envelope.targetDeviceId,
      createdAt: envelope.createdAt,
    }));
    const plaintext = await getSubtleCrypto().decrypt({
      name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource,
    }, key, ciphertext as BufferSource);
    const receipt = validateSyncAcknowledgement(JSON.parse(new TextDecoder().decode(plaintext)), expected);
    return receipt;
  } catch {
    throw new Error('رمز عبور نادرست است یا پاکت ACK دستکاری شده است.');
  }
}

/** Authenticates, decrypts and validates the batch before it reaches the sync inbox. */
export async function decryptSyncBatch(
  raw: unknown,
  passphrase: string,
  expected: { workspaceId: string; targetDeviceId: string },
): Promise<SyncBatch> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('پاکت رمزگذاری‌شده همگام‌سازی معتبر نیست.');
  }
  const envelope = raw as Partial<EncryptedSyncEnvelope>;
  if (envelope.format !== HESAB_ENCRYPTED_SYNC_FORMAT ||
      envelope.protocolVersion !== HESAB_SYNC_PROTOCOL_VERSION ||
      envelope.kdf !== 'PBKDF2-SHA256' || envelope.cipher !== 'AES-256-GCM' ||
      envelope.iterations !== KDF_ITERATIONS ||
      typeof envelope.workspaceId !== 'string' ||
      typeof envelope.sourceDeviceId !== 'string' ||
      typeof envelope.targetDeviceId !== 'string' ||
      typeof envelope.createdAt !== 'string' ||
      typeof envelope.saltB64 !== 'string' ||
      typeof envelope.ivB64 !== 'string' ||
      typeof envelope.ciphertextB64 !== 'string' ||
      envelope.saltB64.length !== 24 || envelope.ivB64.length !== 16 ||
      envelope.ciphertextB64.length > MAX_ENCRYPTED_BATCH_BASE64_LENGTH) {
    throw new Error('پارامترهای پاکت رمزگذاری‌شده ناقص یا ناسازگار هستند.');
  }
  if (envelope.workspaceId !== expected.workspaceId || envelope.targetDeviceId !== expected.targetDeviceId) {
    throw new Error('پاکت رمزگذاری‌شده برای فضای کاری یا دستگاه دیگری صادر شده است.');
  }
  if (passphrase.trim().length < 12) throw new Error('عبارت رمزگذاری همگام‌سازی معتبر نیست.');
  try {
    const salt = fromBase64(envelope.saltB64);
    const iv = fromBase64(envelope.ivB64);
    const ciphertext = fromBase64(envelope.ciphertextB64);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) {
      throw new Error('invalid cryptographic lengths');
    }
    const key = await deriveKey(passphrase.trim(), salt);
    const plaintext = await getSubtleCrypto().decrypt({
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: buildAad(envelope as EncryptedSyncEnvelope) as BufferSource,
    }, key, ciphertext as BufferSource);
    const parsed: unknown = JSON.parse(new TextDecoder().decode(plaintext));
    const batch = validateSyncBatch(parsed, expected);
    if (batch.workspaceId !== envelope.workspaceId ||
        batch.sourceDeviceId !== envelope.sourceDeviceId ||
        batch.targetDeviceId !== envelope.targetDeviceId) {
      throw new Error('sync envelope and payload identity mismatch');
    }
    return batch;
  } catch {
    throw new Error('رمز عبور نادرست است یا محتوای بسته همگام‌سازی دستکاری شده است.');
  }
}
