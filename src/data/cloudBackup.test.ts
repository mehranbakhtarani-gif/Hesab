import test from 'node:test';
import assert from 'node:assert/strict';
import { isCloudBackupManifest } from './cloudBackup';

const manifest = {
  backup_id: 'a6f2d9a1-4f4d-4c62-9c2a-0d8c6f7e1a20',
  device_id: 'mehran_mobile',
  sha256: 'a'.repeat(64),
  byte_size: 1024,
  algorithm: 'AES-GCM-PBKDF2',
  kdf_algorithm: 'PBKDF2-SHA256',
  kdf_iterations: 60000,
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  iv: 'AAAAAAAAAAAAAAAA',
  format: 'BILLION_HESAB_ENC_V1',
  created_at: '2026-12-24T11:00:00.000Z',
};

test('cloud backup manifest accepts only a complete AES-GCM/PBKDF2 integrity record', () => {
  assert.equal(isCloudBackupManifest(manifest), true);
  assert.equal(isCloudBackupManifest({ ...manifest, algorithm: 'XOR-UTF8-B64' }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, kdf_iterations: 1 }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, sha256: 'bad' }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, byte_size: 0 }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, byte_size: 21 * 1024 * 1024 }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, device_id: 'unknown-device' }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, created_at: 'not-a-date' }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, salt: '!'.repeat(24) }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, salt: 'AAAAAAAAAAAAAAAA' }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, iv: '!'.repeat(16) }), false);
  assert.equal(isCloudBackupManifest({ ...manifest, iv: 'AAAAAAAAAAAAAAAAAAAA' }), false);
  assert.equal(isCloudBackupManifest(null), false);
});
