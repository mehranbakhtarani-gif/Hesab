import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSyncBatch, createSyncAcknowledgement } from './syncProtocol';
import { decryptSyncAcknowledgement, decryptSyncBatch, encryptSyncAcknowledgement, encryptSyncBatch } from './syncCrypto';

test('encrypted sync batch round-trips with AES-GCM and rejects wrong passphrases or tampering', async () => {
  const batch = buildSyncBatch({
    workspaceId: 'crypto-workspace',
    sourceDeviceId: 'crypto-phone',
    targetDeviceId: 'crypto-laptop',
    outbox: [{
      operationId: 'crypto-op-1',
      entityType: 'invoice',
      entityId: 'crypto-invoice-1',
      operation: 'create',
      payload: { id: 'crypto-invoice-1', amount: 99000 },
      status: 'pending',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      retryCount: 0,
    }],
  });
  const passphrase = 'shared-secret-phrase-2026';
  const encrypted = await encryptSyncBatch(batch, passphrase);
  assert.notEqual(encrypted.ciphertextB64, JSON.stringify(batch));
  const decrypted = await decryptSyncBatch(encrypted, passphrase, {
    workspaceId: 'crypto-workspace',
    targetDeviceId: 'crypto-laptop',
  });
  assert.deepEqual(decrypted, batch);
  await assert.rejects(
    decryptSyncBatch(encrypted, 'wrong-shared-secret-phrase', {
      workspaceId: 'crypto-workspace',
      targetDeviceId: 'crypto-laptop',
    }),
    /دستکاری شده/,
  );
  await assert.rejects(
    decryptSyncBatch(encrypted, passphrase, {
      workspaceId: 'another-workspace',
      targetDeviceId: 'crypto-laptop',
    }),
    /فضای کاری یا دستگاه دیگری/,
  );
  const tampered = {
    ...encrypted,
    ciphertextB64: encrypted.ciphertextB64.slice(0, -4) + 'AAAA',
  };
  await assert.rejects(
    decryptSyncBatch(tampered, passphrase, {
      workspaceId: 'crypto-workspace',
      targetDeviceId: 'crypto-laptop',
    }),
    /دستکاری شده/,
  );
});

test('encrypted sync batch rejects weak pairing phrases', async () => {
  const batch = buildSyncBatch({
    workspaceId: 'crypto-workspace',
    sourceDeviceId: 'crypto-phone',
    targetDeviceId: 'crypto-laptop',
    outbox: [],
  });
  await assert.rejects(encryptSyncBatch(batch, 'weak'), /حداقل ۱۲ نویسه/);
  const oversized = { ...batch, operations: [{
    operationId: 'oversized-op', originDeviceId: 'crypto-phone', entityType: 'invoice' as const,
    entityId: 'oversized-invoice', operation: 'create' as const,
    payload: { blob: 'x'.repeat(2 * 1024 * 1024) }, createdAt: new Date().toISOString(),
  }] };
  await assert.rejects(encryptSyncBatch(oversized, 'shared-secret-phrase-2026'), /حجم بسته همگام‌سازی/);
});

test('sync acknowledgement envelopes are encrypted and identity-bound', async () => {
  const batch = buildSyncBatch({
    workspaceId: 'ack-crypto-workspace',
    sourceDeviceId: 'ack-crypto-phone',
    targetDeviceId: 'ack-crypto-laptop',
    outbox: [{
      operationId: 'ack-crypto-op',
      entityType: 'invoice',
      entityId: 'ack-crypto-invoice',
      operation: 'create',
      payload: { id: 'ack-crypto-invoice' },
      status: 'pending',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      retryCount: 0,
    }],
  });
  const receipt = createSyncAcknowledgement(batch, 'ack-crypto-laptop');
  const phrase = 'pairing-phrase-with-adequate-length';
  const encrypted = await encryptSyncAcknowledgement(receipt, phrase);
  const decrypted = await decryptSyncAcknowledgement(encrypted, phrase, {
    workspaceId: 'ack-crypto-workspace',
    sourceDeviceId: 'ack-crypto-phone',
    targetDeviceId: 'ack-crypto-laptop',
  });
  assert.deepEqual(decrypted, receipt);
  await assert.rejects(decryptSyncAcknowledgement(encrypted, 'wrong-pairing-phrase-123', {
    workspaceId: 'ack-crypto-workspace',
    sourceDeviceId: 'ack-crypto-phone',
    targetDeviceId: 'ack-crypto-laptop',
  }), /دستکاری شده/);
});
