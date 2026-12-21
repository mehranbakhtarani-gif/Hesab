import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChequeCashflowCalendar,
  buildChequeMaturityTimeline,
  buildCollectionReminderMessage,
  buildFinancialHeatmapCells,
  computeBrokerCommissionSettlements,
  computeSayadiChequeLayout,
  computeVatReadinessMetrics,
  decryptBackupPayload,
  encryptBackupPayload,
  filterChequesAdvanced,
  filterPaletteItems,
  isEncryptedBackupEnvelope,
  sortPartiesByField,
  STATIC_ACTION_PALETTE_ENTRIES,
} from './parityEngines';
import { INITIAL_CHEQUES, INITIAL_INVOICES, INITIAL_JOURNAL_ENTRIES } from './accountingData';
import { createFullBackupSnapshot } from './storage';
import { validateBackupPayload } from './backupValidation';
import { INITIAL_OFFLINE_QUEUE, resolveOfflineConflict } from './offlineQueue';
import { computePartySummaries, INITIAL_PARTIES } from './enterpriseEngines';

test('full encrypted backup round-trip preserves a valid application snapshot and rejects wrong keys or tampering', async () => {
  const snapshot = createFullBackupSnapshot();
  const sample = JSON.stringify(snapshot);
  const envelope = await encryptBackupPayload(sample, 'bhesab-2026');
  assert.equal(isEncryptedBackupEnvelope(envelope), true);
  assert.equal(envelope.alg, 'AES-GCM-PBKDF2');
  assert.equal(envelope.iterations, 310_000);

  const decrypted = await decryptBackupPayload(envelope, 'bhesab-2026');
  assert.equal(decrypted, sample);
  const restored = JSON.parse(decrypted) as unknown;
  assert.equal(validateBackupPayload(restored), true);

  await assert.rejects(() => decryptBackupPayload(envelope, 'wrong-pass'));
  const tamperedFirstChar = envelope.ciphertext[0] === 'A' ? 'B' : 'A';
  const tampered = {
    ...envelope,
    ciphertext: `${tamperedFirstChar}${envelope.ciphertext.slice(1)}`,
  };
  await assert.rejects(() => decryptBackupPayload(tampered, 'bhesab-2026'));
});

test('encrypted backup envelope validation rejects unknown algorithms but keeps legacy XOR imports readable', () => {
  const base = {
    format: 'BILLION_HESAB_ENC_V1',
    salt: 'c2FsdA==',
    iv: 'aXY=',
    ciphertext: 'Y2lwaGVy',
    createdAt: '2026-12-20T00:00:00.000Z',
  };
  assert.equal(isEncryptedBackupEnvelope({ ...base, alg: 'AES-GCM-PBKDF2', iterations: 310_000 }), true);
  assert.equal(isEncryptedBackupEnvelope({ ...base, alg: 'XOR-UTF8-B64' }), true);
  assert.equal(isEncryptedBackupEnvelope({ ...base, alg: 'PLAINTEXT' }), false);
});

test('Cheque advanced filtering, calendar grouping, and maturity buckets behave accurately', () => {
  const nearDue = filterChequesAdvanced(INITIAL_CHEQUES, { preset: 'needs_action' });
  assert.equal(nearDue.some((c) => c.status === 'سررسید نزدیک'), true);

  const highVal = filterChequesAdvanced(INITIAL_CHEQUES, { minAmountIrr: 100_000_000 });
  assert.equal(highVal.every((c) => c.amount >= 100_000_000), true);

  const cal = buildChequeCashflowCalendar(INITIAL_CHEQUES);
  assert.ok(cal.length >= 3);
  assert.equal(cal[0].cheques.length >= 1, true);

  const timeline = buildChequeMaturityTimeline(INITIAL_CHEQUES);
  assert.equal(timeline.reduce((s, b) => s + b.count, 0), INITIAL_CHEQUES.length);
});

test('Sayadi cheque millimeter calibration offsets coordinates accurately', () => {
  const layout = computeSayadiChequeLayout(INITIAL_CHEQUES[0], {
    offsetXMm: 3,
    offsetYMm: -2,
    recipientNationalId: '10102948571',
    sayadiId: '9988776655443322',
    unit: 'IRR',
  });
  assert.equal(layout.dateMm.top, 12);
  assert.equal(layout.dateMm.right, 29);
  assert.ok(layout.payeeMm.text.includes('مجتمع صنعتی کاوه'));
  assert.ok(layout.amountWordsMm.text.includes('میلیون'));
});

test('Party sorting, collection reminder, and broker commissions compute reliably', () => {
  const summaries = computePartySummaries(INITIAL_PARTIES, INITIAL_INVOICES);
  const byBalanceDesc = sortPartiesByField(summaries, 'netBalanceIrr', 'desc');
  assert.ok(byBalanceDesc[0].netBalanceIrr >= byBalanceDesc[byBalanceDesc.length - 1].netBalanceIrr);

  const msg = buildCollectionReminderMessage(summaries[0], 'بیلیون حساب', INITIAL_INVOICES, 'IRR');
  assert.ok(msg.includes(summaries[0].party.name));
  assert.ok(msg.includes('بیلیون حساب'));

  const commissions = computeBrokerCommissionSettlements(INITIAL_PARTIES, INITIAL_INVOICES);
  assert.ok(commissions.length >= 1);
  assert.ok(commissions[0].earnedCommissionIrr >= commissions[0].payableCommissionIrr);
});

test('Action palette search matches Persian and English shortcut keywords', () => {
  const res1 = filterPaletteItems(STATIC_ACTION_PALETTE_ENTRIES, 'مودیان');
  assert.ok(res1.some((e) => e.tab === 'invoices'));
  const res2 = filterPaletteItems(STATIC_ACTION_PALETTE_ENTRIES, 'Alt+F');
  assert.ok(res2.some((e) => e.actionId === 'toggle_zen'));
});

test('VAT readiness, financial heatmap, and offline queue conflict resolution work cleanly', () => {
  const vat = computeVatReadinessMetrics(INITIAL_INVOICES);
  assert.ok(vat.totalTaxableCount >= 3);
  assert.ok(vat.readinessPct >= 0 && vat.readinessPct <= 100);

  const cells = buildFinancialHeatmapCells(INITIAL_INVOICES, INITIAL_JOURNAL_ENTRIES);
  assert.equal(cells.length, 30);
  assert.ok(cells.some((c) => c.txCount > 0));

  const originalConflict = INITIAL_OFFLINE_QUEUE.find((i) => i.id === 'oq-3');
  const resolvedLocal = resolveOfflineConflict(INITIAL_OFFLINE_QUEUE, 'oq-3', 'keep_local');
  const localResult = resolvedLocal.find((i) => i.id === 'oq-3');
  assert.equal(localResult?.status, 'synced');
  assert.ok(localResult?.payloadSummary.includes(originalConflict?.localVersion ?? ''));
  assert.equal(originalConflict?.status, 'conflict');
  assert.notEqual(resolvedLocal, INITIAL_OFFLINE_QUEUE);

  const resolvedServer = resolveOfflineConflict(INITIAL_OFFLINE_QUEUE, 'oq-3', 'keep_server');
  assert.ok(resolvedServer.find((i) => i.id === 'oq-3')?.payloadSummary.includes(originalConflict?.serverVersion ?? ''));
  assert.equal(resolveOfflineConflict(INITIAL_OFFLINE_QUEUE, 'missing-id', 'keep_local'), INITIAL_OFFLINE_QUEUE);
});
