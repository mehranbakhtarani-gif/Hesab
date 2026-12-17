import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPairingRecoveryReceipt, prunePairingRecoveryReceipts, savePairingRecoveryReceipt } from './pairing-recovery-store.mjs';

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'hesab-pair-recovery-'));
  return {
    directory,
    receipt: {
      version: 1,
      invitationId: Buffer.alloc(32, 7).toString('base64url'),
      deviceId: 'device-B',
      fingerprint: 'a'.repeat(64),
      createdAt: 1_000_000,
      expiresAt: 1_000_000 + 24 * 60 * 60 * 1000,
    },
  };
}

test('pairing recovery receipt is durable, private and does not store bearer tokens', () => {
  const f = fixture();
  try {
    const saved = savePairingRecoveryReceipt(f.directory, f.receipt, f.receipt.createdAt);
    const loaded = readPairingRecoveryReceipt(f.directory, f.receipt.invitationId, f.receipt.createdAt + 1);
    assert.deepEqual(loaded, saved);
    assert.equal(statSync(join(f.directory, (awaitHash(f.receipt.invitationId)) + '.json')).mode & 0o777, 0o600);
    assert.equal(JSON.stringify(loaded).includes('token'), false);
  } finally { rmSync(f.directory, {recursive: true, force: true}); }
});

test('same invitation receipt is idempotent and a conflicting identity is rejected', () => {
  const f = fixture();
  try {
    savePairingRecoveryReceipt(f.directory, f.receipt, f.receipt.createdAt);
    assert.deepEqual(savePairingRecoveryReceipt(f.directory, f.receipt, f.receipt.createdAt + 1), f.receipt);
    assert.throws(() => savePairingRecoveryReceipt(f.directory, {...f.receipt, deviceId: 'device-C'}, f.receipt.createdAt + 1), /conflicts/);
  } finally { rmSync(f.directory, {recursive: true, force: true}); }
});

test('expired, malformed and tampered receipts cannot be recovered', () => {
  const f = fixture();
  try {
    savePairingRecoveryReceipt(f.directory, f.receipt, f.receipt.createdAt);
    assert.equal(readPairingRecoveryReceipt(f.directory, f.receipt.invitationId, f.receipt.expiresAt), null);
    assert.equal(readPairingRecoveryReceipt(f.directory, '../escape', f.receipt.createdAt), null);
    const file = join(f.directory, (awaitHash(f.receipt.invitationId)) + '.json');
    writeFileSync(file, '{broken');
    assert.equal(prunePairingRecoveryReceipts(f.directory, f.receipt.createdAt + 1), 1);
    assert.equal(readPairingRecoveryReceipt(f.directory, f.receipt.invitationId, f.receipt.createdAt + 1), null);
  } finally { rmSync(f.directory, {recursive: true, force: true}); }
});

function awaitHash(value) {
  return createHash('sha256').update(value).digest('hex');
}
import { createHash } from 'node:crypto';
