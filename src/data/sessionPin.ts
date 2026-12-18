const FORMAT = 'pbkdf2-sha256';
const ITERATIONS = 120_000;
const KEY_BITS = 256;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function derivePinBits(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof TextEncoder === 'undefined') {
    throw new Error('رمزنگاری امن در این مرورگر در دسترس نیست؛ برای تنظیم PIN از نسخه HTTPS استفاده کنید.');
  }
  const key = await subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    key,
    KEY_BITS
  );
  return new Uint8Array(bits);
}

/** Stores only a salted PBKDF2-SHA-256 verifier, never the clear-text PIN. */
export async function hashSessionPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (clean.length < 4 || clean.length > 64) {
    throw new Error('PIN باید بین ۴ تا ۶۴ نویسه باشد.');
  }
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('تولید تصادفی امن در این مرورگر در دسترس نیست؛ از HTTPS استفاده کنید.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const digest = await derivePinBits(clean, salt, ITERATIONS);
  return [FORMAT, ITERATIONS, bytesToBase64(salt), bytesToBase64(digest)].join('$');
}

/** Supports legacy plaintext PINs only for backward compatibility with existing local profiles. */
export async function verifySessionPin(pin: string, storedVerifier: string): Promise<boolean> {
  if (!storedVerifier) return false;
  const cleanPin = pin.trim();
  if (!storedVerifier.startsWith(`${FORMAT}const FORMAT = 'pbkdf2-sha256';
const ITERATIONS = 120_000;
const KEY_BITS = 256;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function derivePinBits(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof TextEncoder === 'undefined') {
    throw new Error('رمزنگاری امن در این مرورگر در دسترس نیست؛ برای تنظیم PIN از نسخه HTTPS استفاده کنید.');
  }
  const key = await subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    key,
    KEY_BITS
  );
  return new Uint8Array(bits);
}

/** Stores only a salted PBKDF2-SHA-256 verifier, never the clear-text PIN. */
export async function hashSessionPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (clean.length < 4 || clean.length > 64) {
    throw new Error('PIN باید بین ۴ تا ۶۴ نویسه باشد.');
  }
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('تولید تصادفی امن در این مرورگر در دسترس نیست؛ از HTTPS استفاده کنید.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const digest = await derivePinBits(clean, salt, ITERATIONS);
  return [FORMAT, ITERATIONS, bytesToBase64(salt), bytesToBase64(digest)].join('$');
}

/** Supports legacy plaintext PINs only for backward compatibility with existing local profiles. */
export async function verifySessionPin(pin: string, storedVerifier: string): Promise<boolean> {
)) {
    return cleanPin === storedVerifier;
  }
  const parts = storedVerifier.split('$');
  if (parts.length !== 4) return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 500_000) return false;
  try {
    const salt = base64ToBytes(parts[2]);
    const expected = base64ToBytes(parts[3]);
    if (salt.length !== 16 || expected.length !== KEY_BITS / 8) return false;
    const actual = await derivePinBits(cleanPin, salt, iterations);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export function isHashedSessionPin(value: string): boolean {
  return value.startsWith(`${FORMAT}$`);
}
