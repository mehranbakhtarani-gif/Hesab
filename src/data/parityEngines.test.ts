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
import { INITIAL_OFFLINE_QUEUE, resolveOfflineConflict } from './offlineQueue';
import { computePartySummaries, INITIAL_PARTIES } from './enterpriseEngines';

test('Encrypted backup round-trip succeeds with right passphrase and rejects wrong passphrase', async () => {
  const sample = JSON.stringify({ company: 'اطلس‌ریس', total: 85_000_000 });
  const envelope = await encryptBackupPayload(sample, 'bhesab-2026');
  assert.equal(isEncryptedBackupEnvelope(envelope), true);
  assert.equal(envelope.iterations, 60_000);
  const decrypted = await decryptBackupPayload(envelope, 'bhesab-2026');
  assert.equal(decrypted, sample);
  const legacyEnvelope = { ...envelope };
  delete legacyEnvelope.iterations;
  assert.equal(await decryptBackupPayload(legacyEnvelope, 'bhesab-2026'), sample);
  await assert.rejects(() => decryptBackupPayload(envelope, 'wrong-pass'));

  const ciphertextBytes = Uint8Array.from(atob(envelope.ciphertext), (character) => character.charCodeAt(0));
  ciphertextBytes[0] ^= 0x01;
  const tamperedEnvelope = {
    ...envelope,
    ciphertext: btoa(String.fromCharCode(...ciphertextBytes)),
  };
  await assert.rejects(
    () => decryptBackupPayload(tamperedEnvelope, 'bhesab-2026'),
    /رمز عبور اشتباه است یا فایل پشتیبان آسیب دیده است/,
  );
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

  assert.deepEqual(INITIAL_OFFLINE_QUEUE, []);
  const originalConflict = {
    id: 'oq-test-conflict',
    module: 'cheques' as const,
    title: 'تداخل آزمایشی',
    timestamp: '2026/12/23',
    status: 'conflict' as const,
    retryCount: 1,
    payloadSummary: 'مغایرت نسخه',
    localVersion: 'نسخه محلی',
    serverVersion: 'نسخه همتا',
  };
  const fixture = [originalConflict];
  const resolvedLocal = resolveOfflineConflict(fixture, originalConflict.id, 'keep_local');
  const localResult = resolvedLocal.find((i) => i.id === originalConflict.id);
  assert.equal(localResult?.status, 'conflict');
  assert.equal(localResult?.payloadSummary, originalConflict.payloadSummary);
  assert.equal(originalConflict.status, 'conflict');
  assert.equal(resolvedLocal, fixture);

  const resolvedServer = resolveOfflineConflict(fixture, originalConflict.id, 'keep_server');
  assert.equal(resolvedServer.find((i) => i.id === originalConflict.id)?.status, 'conflict');
  assert.equal(resolvedServer.find((i) => i.id === originalConflict.id)?.payloadSummary, originalConflict.payloadSummary);
  assert.equal(resolveOfflineConflict(fixture, 'missing-id', 'keep_local'), fixture);
});
