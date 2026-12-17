import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptHesabBackup, decryptHesabBackup } from './backupCrypto';

const sample = {
  format: 'hesab-backup' as const,
  schemaVersion: 2,
  createdAt: '2026-12-17T00:00:00.000Z',
  checksum: 'a'.repeat(64),
  payloadJson: '{"schemaVersion":2,"journals":[]}',
};

test('Hesab encrypted backup round-trips and authenticates metadata and payload', async () => {
  const { createHash } = await import('node:crypto');
  const backup = { ...sample, checksum: createHash('sha256').update(sample.payloadJson).digest('hex') };
  const phrase = 'Hesab-backup-secret-2026';
  const encrypted = await encryptHesabBackup(backup, phrase);
  assert.notEqual(encrypted.ciphertextB64, JSON.stringify(backup));
  assert.deepEqual(await decryptHesabBackup(encrypted, phrase), backup);
  await assert.rejects(decryptHesabBackup(encrypted, 'wrong-backup-secret'), /رمز پشتیبان نادرست/);
  await assert.rejects(decryptHesabBackup({ ...encrypted, schemaVersion: 1 }, phrase), /رمز پشتیبان نادرست/);
});

test('Hesab encrypted backup rejects weak passphrases, invalid checksums and oversized envelopes', async () => {
  await assert.rejects(encryptHesabBackup(sample, 'weak'), /حداقل ۱۲ نویسه/);
  await assert.rejects(encryptHesabBackup(sample, 'Hesab-backup-secret-2026'), /یکپارچگی/);
  await assert.rejects(decryptHesabBackup({
    format: 'hesab-encrypted-backup', schemaVersion: 2, createdAt: '2026-12-17T00:00:00.000Z',
    kdf: 'PBKDF2-SHA256', iterations: 210000, cipher: 'AES-256-GCM',
    saltB64: 'A'.repeat(24), ivB64: 'A'.repeat(16), plaintextSha256: 'a'.repeat(64),
    ciphertextB64: 'A'.repeat(70 * 1024 * 1024),
  }, 'Hesab-backup-secret-2026'), /پارامترهای پاکت/);
});
