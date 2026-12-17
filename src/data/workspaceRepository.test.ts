import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import Dexie from 'dexie';
import { closeHesabDatabase, openHesabDatabase } from './db';
import {
  acquireFixedAssetAtomically,
  disposeFixedAssetAtomically,
  deleteWorkspaceEntityAtomically,
  restoreWorkspaceEntityFromTombstoneAtomically,
  dispatchFifoAtomically,
  createHesabBackup,
  closeFiscalYearAtomically,
  createJournalAtomically,
  createInvoiceAtomically,
  recordSupplierInvoicePaymentAtomically,
  createSupplierInvoicePaymentReversalAtomically,
  confirmSupplierInvoicePaymentReversalAtomically,
  toggleCheckAtomically,
  updateFiscalSettingsAtomically,
  settleInvoiceAtomically,
  settleInvoicesAtomically,
  addInventoryBatchAtomically,
  finalizeJournalAtomically,
  initializeHesabWorkspace,
  postAssetDepreciationPeriodAtomically,
  reverseLatestAssetDepreciationAtomically,
  updateAssetDepreciationTermsAtomically,
  updateFixedAssetAccountMappingAtomically,
  reconcileFixedAssetLedger,
  reconcileFixedAssetDocuments,
  restoreHesabBackup,
  resetHesabWorkspace,
  getOrCreateSyncIdentity,
  getLocalSyncVectorClock,
  prepareSyncBatch,
  acknowledgeSyncBatch,
  acknowledgeSyncReceipt,
  markSyncBatchSent,
  markSyncBatchFailed,
  readSyncOutboxSummary,
  receiveSyncBatch,
  listSyncInboxRecords,
  resolveSyncInboxOperation,
  readSupplierInvoicePayments,
  readSupplierInvoices,
  createSupplierInvoiceAtomically,
  readPurchaseOrders,
  createPurchaseOrderDraftAtomically,
  approvePurchaseOrderAtomically,
  markPurchaseOrderOrderedAtomically,
  receivePurchaseOrderLineAtomically,
} from './workspaceRepository';
import type { JournalEntry } from '../types';
import { buildSupplierInvoiceRecord, calculateSupplierInvoiceOutstanding } from './supplierInvoices';
import type { SupplierInvoicePayment, SupplierInvoiceRecord } from './supplierInvoices';
import type { SupplierInvoiceAccountMapping } from './supplierInvoices';
import type { PurchaseOrderDraft } from './purchaseOrders';
import { reconcileFixedAssetDepreciation } from './fixedAssetDepreciationReconciliation';
import { buildSyncBatch, createSyncAcknowledgement } from './syncProtocol';
import { encryptHesabBackup, decryptHesabBackup } from './backupCrypto';

const testJournal: JournalEntry = {
  id: 'TEST-JOURNAL-ATOMIC-001',
  date: '۱۴۰۵/۰۹/۲۶',
  description: 'سند آزمایشی تست تراکنش',
  debit: 125000,
  credit: 125000,
  status: 'draft',
  lines: [
    { accountCode: '101', accountTitle: 'وجه نقد', amount: '+125000', side: 'BD' },
    { accountCode: '301', accountTitle: 'سرمایه', amount: '-125000', side: 'BS' },
  ],
};

test('fixed asset reconciliation compares active subledger balances with posted ledger journals', () => {
  const mapping = {
    machineryAsset: { code: '15100', title: 'ماشین‌آلات' },
    fleetAsset: { code: '15200', title: 'ناوگان' },
    itAsset: { code: '15300', title: 'تجهیزات IT' },
    accumulatedDepreciation: { code: '15900', title: 'استهلاک انباشته' },
    depreciationExpense: { code: '80201', title: 'هزینه استهلاک' },
    disposalLoss: { code: '80901', title: 'زیان واگذاری' },
    disposalGain: { code: '70901', title: 'سود واگذاری' },
  };
  const assets = [
    { id: 'a1', tag: 'A-1', name: 'ماشین ۱', cost: 100000, nbv: 90000, category: 'machinery' as const, statusLabel: 'فعال', statusTone: 'success' as const, accumulatedDepreciation: 10000 },
    { id: 'a2', tag: 'A-2', name: 'ماشین ۲', cost: 50000, nbv: 50000, category: 'machinery' as const, statusLabel: 'فعال', statusTone: 'success' as const, accumulatedDepreciation: 0 },
    { id: 'a3', tag: 'A-3', name: 'ماشین واگذار شده', cost: 30000, nbv: 0, category: 'machinery' as const, statusLabel: 'واگذار شده', statusTone: 'warning' as const, disposedAt: '۱۴۰۵/۰۹/۰۱', accumulatedDepreciation: 30000 },
  ];
  const posted: JournalEntry = {
    id: 'RECON-POSTED', date: '۱۴۰۵/۰۹/۲۶', description: 'گردش قطعی دفتر کل',
    debit: 150000, credit: 150000, status: 'posted',
    lines: [
      { accountCode: '۱۵۱۰۰', accountTitle: 'ماشین‌آلات', amount: '+۱۵۰٬۰۰۰', side: 'BD' },
      { accountCode: '۱۵۹۰۰', accountTitle: 'استهلاک انباشته', amount: '-۱۰٬۰۰۰', side: 'BS' },
      { accountCode: '301', accountTitle: 'سرمایه', amount: '-140000', side: 'BS' },
    ],
  };
  const draft: JournalEntry = {
    ...posted, id: 'RECON-DRAFT', status: 'draft',
    lines: [{ accountCode: '15100', accountTitle: 'ماشین‌آلات', amount: '+999999', side: 'BD' }],
  };
  const rows = reconcileFixedAssetLedger(assets, [posted, draft], mapping);
  const machinery = rows.find((row) => row.key === 'machineryAsset');
  const accumulated = rows.find((row) => row.key === 'accumulatedDepreciation');
  assert.equal(machinery?.subledgerBalance, 150000);
  assert.equal(machinery?.ledgerBalance, 150000);
  assert.equal(machinery?.difference, 0);
  assert.equal(accumulated?.subledgerBalance, 10000);
  assert.equal(accumulated?.ledgerBalance, 10000);
  assert.equal(accumulated?.difference, 0);
});

test('fixed asset document reconciliation traces lifecycle journals and flags unlinked ledger lines', () => {
  const mapping = {
    machineryAsset: { code: '15100', title: 'ماشین‌آلات' },
    fleetAsset: { code: '15200', title: 'ناوگان' },
    itAsset: { code: '15300', title: 'تجهیزات IT' },
    accumulatedDepreciation: { code: '15900', title: 'استهلاک انباشته' },
    depreciationExpense: { code: '80201', title: 'هزینه استهلاک' },
    disposalLoss: { code: '80901', title: 'زیان واگذاری' },
    disposalGain: { code: '70901', title: 'سود واگذاری' },
  };
  const assets = [
    { id: 'live-1', tag: 'L-1', name: 'دارایی فعال', cost: 100000, nbv: 90000, category: 'machinery' as const, statusLabel: 'فعال', statusTone: 'success' as const },
    { id: 'sold-1', tag: 'S-1', name: 'دارایی واگذار شده', cost: 30000, nbv: 0, category: 'machinery' as const, statusLabel: 'واگذار شده', statusTone: 'warning' as const, disposedAt: '۱۴۰۵/۰۹/۰۱' },
  ];
  const journals: JournalEntry[] = [
    {
      id: 'FA-ACQ-live-1', date: '۱۴۰۵/۰۸/۰۱', description: 'تحصیل دارایی فعال',
      debit: 100000, credit: 100000, status: 'posted',
      lines: [
        { accountCode: '۱۵۱۰۰', accountTitle: 'ماشین‌آلات', amount: '+۱۰۰٬۰۰۰', side: 'BD' },
        { accountCode: '101', accountTitle: 'بانک', amount: '-۱۰۰٬۰۰۰', side: 'BS' },
      ],
    },
    {
      id: 'FA-ACQ-sold-1', date: '۱۴۰۵/۰۷/۰۱', description: 'تحصیل دارایی واگذار شده',
      debit: 30000, credit: 30000, status: 'posted',
      lines: [
        { accountCode: '15100', accountTitle: 'ماشین‌آلات', amount: '+30000', side: 'BD' },
        { accountCode: '101', accountTitle: 'بانک', amount: '-30000', side: 'BS' },
      ],
    },
    {
      id: 'FA-DSP-sold-1-op1', date: '۱۴۰۵/۰۹/۰۱', description: 'واگذاری دارایی',
      debit: 30000, credit: 30000, status: 'posted',
      lines: [
        { accountCode: '15900', accountTitle: 'استهلاک', amount: '+30000', side: 'BD' },
        { accountCode: '15100', accountTitle: 'ماشین‌آلات', amount: '-30000', side: 'BS' },
      ],
    },
    {
      id: 'MANUAL-ASSET-POSTING', date: '۱۴۰۵/۰۹/۰۲', description: 'ثبت دستی کنترل نشده',
      debit: 5000, credit: 5000, status: 'posted',
      lines: [
        { accountCode: '15100', accountTitle: 'ماشین‌آلات', amount: '+۵٬۰۰۰', side: 'BD' },
        { accountCode: '301', accountTitle: 'سرمایه', amount: '-۵٬۰۰۰', side: 'BS' },
      ],
    },
  ];
  const result = reconcileFixedAssetDocuments(assets, journals, mapping);
  assert.deepEqual(result.checks.map((check) => [check.acquisitionStatus, check.disposalStatus]), [
    ['matched', 'not_disposed'],
    ['matched', 'matched'],
  ]);
  assert.equal(result.unlinkedLedgerLines.length, 1);
  assert.equal(result.unlinkedLedgerLines[0].journalId, 'MANUAL-ASSET-POSTING');
  assert.equal(result.unlinkedLedgerLines[0].amount, 5000);
});


test('depreciation reconciliation checks subledger balance, reversal pairing, and orphan reversals', () => {
  const mapping = {
    machineryAsset: { code: '15100', title: 'ماشین‌آلات' },
    fleetAsset: { code: '15200', title: 'ناوگان' },
    itAsset: { code: '15300', title: 'تجهیزات IT' },
    accumulatedDepreciation: { code: '15900', title: 'استهلاک انباشته' },
    depreciationExpense: { code: '80201', title: 'هزینه استهلاک' },
    disposalLoss: { code: '80901', title: 'زیان واگذاری' },
    disposalGain: { code: '70901', title: 'سود واگذاری' },
  };
  const assets = [{
    id: 'dep-a', tag: 'D-1', name: 'دارایی مستهلک‌شونده', cost: 100000, nbv: 91000,
    category: 'machinery' as const, statusLabel: 'فعال', statusTone: 'success' as const,
    accumulatedDepreciation: 9000,
  }];
  const original: JournalEntry = {
    id: 'FA-DEP-1405-09', date: '۱۴۰۵/۰۹/۳۰', description: 'استهلاک دوره',
    debit: 9000, credit: 9000, status: 'posted',
    lines: [
      { accountCode: '80201', accountTitle: 'هزینه استهلاک', amount: '+۹٬۰۰۰', side: 'BD' },
      { accountCode: '15900', accountTitle: 'استهلاک انباشته', amount: '-۹٬۰۰۰', side: 'BS' },
    ],
  };
  const reversal: JournalEntry = {
    id: 'FA-DEP-REV-1405-09', date: original.date, description: 'برگشت استهلاک',
    debit: 9000, credit: 9000, status: 'posted',
    lines: [
      { accountCode: '80201', accountTitle: 'هزینه استهلاک', amount: '-۹٬۰۰۰', side: 'BS' },
      { accountCode: '15900', accountTitle: 'استهلاک انباشته', amount: '+۹٬۰۰۰', side: 'BD' },
    ],
  };
  const postedResult = reconcileFixedAssetDepreciation(assets, [original], mapping);
  assert.equal(postedResult.subledgerAccumulated, 9000);
  assert.equal(postedResult.ledgerAccumulated, 9000);
  assert.equal(postedResult.difference, 0);
  assert.equal(postedResult.periods[0].status, 'posted');

  const reversedResult = reconcileFixedAssetDepreciation(
    [{ ...assets[0], accumulatedDepreciation: 0, nbv: 100000 }],
    [original, reversal], mapping,
  );
  assert.equal(reversedResult.ledgerAccumulated, 0);
  assert.equal(reversedResult.periods[0].status, 'reversed');

  const orphanResult = reconcileFixedAssetDepreciation([], [reversal], mapping);
  assert.deepEqual(orphanResult.orphanReversals, ['FA-DEP-REV-1405-09']);
});

test('workspace persistence, journal atomicity, and backup restore round-trip', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');

  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();

    const retryInvoice = {
      id: 'TEST-INVOICE-IDEMPOTENT-001',
      counterparty: 'طرف حساب تست',
      docNumber: 'INV-RETRY-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 250000,
      type: 'ar' as const,
      status: 'current' as const,
      statusLabel: 'جاری',
    };
    await createInvoiceAtomically(retryInvoice, 'accountant', 'client-retry-invoice-001');
    await createInvoiceAtomically(retryInvoice, 'accountant', 'client-retry-invoice-001');
    assert.equal(await db.invoices.where('id').equals(retryInvoice.id).count(), 1);
    assert.equal(await db.outbox.where('entityId').equals(retryInvoice.id).count(), 1);
    await assert.rejects(
      createInvoiceAtomically({ ...retryInvoice, amount: 260000 }, 'accountant', 'client-retry-invoice-001'),
      /محتوای متفاوت/,
    );
    await settleInvoiceAtomically(retryInvoice.id, 'manager', 'تسویه تست', 'client-retry-settle-001');
    await settleInvoiceAtomically(retryInvoice.id, 'manager', 'تسویه تست', 'client-retry-settle-001');
    assert.equal(await db.outbox.where('entityId').equals(retryInvoice.id).count(), 2);
    await settleInvoicesAtomically([retryInvoice.id], 'manager', 'تسویه گروهی تست', 'client-retry-bulk-settle-001');
    await settleInvoicesAtomically([retryInvoice.id], 'manager', 'تسویه گروهی تست', 'client-retry-bulk-settle-001');
    assert.equal(await db.outbox.where('entityId').equals('batch-client-retry-bulk-settle-001').count(), 1);

    const retryBatch = {
      id: 'TEST-BATCH-IDEMPOTENT-001',
      sku: 'TEST-SKU-IDEMPOTENT',
      name: 'کالای آزمایشی',
      category: 'raw' as const,
      qtyRemaining: 12,
      unitCost: 5000,
      receivedDate: '۱۴۰۵/۰۹/۲۶',
      zone: 'test-zone',
      status: 'available' as const,
    };
    await addInventoryBatchAtomically(retryBatch, 'warehouse', 'client-retry-batch-001');
    await addInventoryBatchAtomically(retryBatch, 'warehouse', 'client-retry-batch-001');
    assert.equal(await db.inventoryBatches.where('id').equals(retryBatch.id).count(), 1);
    assert.equal(await db.outbox.where('entityId').equals(retryBatch.id).count(), 1);
    const fifoFirst = await dispatchFifoAtomically(retryBatch.sku, 4, 'warehouse', 'client-retry-fifo-001');
    const fifoRetry = await dispatchFifoAtomically(retryBatch.sku, 4, 'warehouse', 'client-retry-fifo-001');
    assert.equal(fifoRetry.journal.id, fifoFirst.journal.id);
    assert.equal(fifoRetry.totalCost, fifoFirst.totalCost);
    assert.equal(await db.outbox.where('operationId').equals('client-retry-fifo-001').count(), 1);
    assert.equal((await db.inventoryBatches.get(retryBatch.id))?.qtyRemaining, 8);
    await assert.rejects(
      dispatchFifoAtomically(retryBatch.sku, 3, 'warehouse', 'client-retry-fifo-001'),
      /محتوای متفاوت/,
    );

    const retryKey = 'client-retry-journal-001';
    await createJournalAtomically(testJournal, 'accountant', retryKey);
    await createJournalAtomically(testJournal, 'accountant', retryKey);
    assert.equal((await db.journals.get(testJournal.id))?.status, 'draft');
    assert.equal(await db.auditEvents.where('entityId').equals(testJournal.id).count(), 1);
    assert.equal(await db.outbox.where('entityId').equals(testJournal.id).count(), 1);
    await assert.rejects(
      createJournalAtomically({ ...testJournal, description: 'محتوای متفاوت' }, 'accountant', retryKey),
      /محتوای متفاوت/,
    );
    const finalizeRetryKey = 'client-retry-finalize-001';
    await finalizeJournalAtomically(testJournal.id, 'manager', finalizeRetryKey);
    await finalizeJournalAtomically(testJournal.id, 'manager', finalizeRetryKey);
    assert.equal((await db.journals.get(testJournal.id))?.status, 'posted');
    assert.equal(await db.outbox.where('entityId').equals(testJournal.id).count(), 2);
    assert.equal(await db.auditEvents.where('entityId').equals(testJournal.id).count(), 2);

    const invalidJournal = {
      ...testJournal,
      id: 'TEST-JOURNAL-UNBALANCED',
      credit: 124999,
    };
    await assert.rejects(
      createJournalAtomically(invalidJournal, 'accountant'),
      /نامتوازن/,
    );
    assert.equal(await db.journals.get(invalidJournal.id), undefined);
    assert.equal(await db.outbox.where('entityId').equals(invalidJournal.id).count(), 0);

    const configuredMapping = {
      machineryAsset: { code: '۱۵۱۰۱', title: 'ماشین‌آلات تست' },
      fleetAsset: { code: '۱۵۲۰۱', title: 'ناوگان تست' },
      itAsset: { code: '۱۵۳۰۱', title: 'فناوری تست' },
      accumulatedDepreciation: { code: '۱۵۹۰۱', title: 'استهلاک تست' },
      depreciationExpense: { code: '۸۰۲۰۲', title: 'هزینه استهلاک تست' },
      disposalLoss: { code: '۸۰۹۰۲', title: 'زیان واگذاری تست' },
      disposalGain: { code: '۷۰۹۰۲', title: 'سود واگذاری تست' },
    };
    await updateFixedAssetAccountMappingAtomically(configuredMapping, 'manager');

    const acquisition = await acquireFixedAssetAtomically({
      asset: {
        id: 'asset-lifecycle-test',
        tag: 'FA-TEST-001',
        name: 'تجهیز آزمایشی',
        cost: 100000,
        nbv: 100000,
        category: 'machinery',
        statusLabel: 'فعال',
        statusTone: 'success',
        usefulLifeMonths: 60,
        salvageValue: 10000,
      },
      date: '۱۴۰۵/۰۹/۲۶',
      creditAccountCode: '۱۰۱۰۰',
      creditAccountTitle: 'بانک',
    }, 'accountant', 'client-retry-asset-acquire-001');
    const acquisitionRetry = await acquireFixedAssetAtomically({
      asset: {
        id: 'asset-lifecycle-test',
        tag: 'FA-TEST-001',
        name: 'تجهیز آزمایشی',
        cost: 100000,
        nbv: 100000,
        category: 'machinery',
        statusLabel: 'فعال',
        statusTone: 'success',
        usefulLifeMonths: 60,
        salvageValue: 10000,
      },
      date: '۱۴۰۵/۰۹/۲۶',
      creditAccountCode: '۱۰۱۰۰',
      creditAccountTitle: 'بانک',
    }, 'accountant', 'client-retry-asset-acquire-001');
    assert.equal(acquisitionRetry.journal.id, acquisition.journal.id);
    assert.equal(await db.outbox.where('operationId').equals('client-retry-asset-acquire-001').count(), 1);
    assert.equal(acquisition.journal.debit, 100000);
    assert.equal(acquisition.journal.lines[0].accountCode, '۱۵۱۰۱');
    assert.equal((await db.assets.get('asset-lifecycle-test'))?.nbv, 100000);

    const disposal = await disposeFixedAssetAtomically({
      assetId: 'asset-lifecycle-test',
      date: '۱۴۰۵/۰۹/۲۷',
      proceeds: 90000,
      debitAccountCode: '۱۰۱۰۰',
      debitAccountTitle: 'بانک',
    }, 'manager', 'client-retry-asset-dispose-001');
    const disposalRetry = await disposeFixedAssetAtomically({
      assetId: 'asset-lifecycle-test',
      date: '۱۴۰۵/۰۹/۲۷',
      proceeds: 90000,
      debitAccountCode: '۱۰۱۰۰',
      debitAccountTitle: 'بانک',
    }, 'manager', 'client-retry-asset-dispose-001');
    assert.equal(disposalRetry.journal.id, disposal.journal.id);
    assert.equal(disposalRetry.gainOrLoss, disposal.gainOrLoss);
    assert.equal(await db.outbox.where('operationId').equals('client-retry-asset-dispose-001').count(), 1);
    assert.equal(disposal.gainOrLoss, -10000);
    assert.ok(disposal.journal.lines.some((line) => line.accountCode === '۸۰۹۰۲'));
    assert.equal(disposal.journal.debit, disposal.journal.credit);
    assert.equal(disposal.asset.nbv, 0);
    assert.ok(disposal.asset.disposedAt);

    await db.syncTombstones.put({
      id: 'invoice:deleted-invoice-001',
      entityType: 'invoice',
      entityId: 'deleted-invoice-001',
      deletedAt: '2026-12-17T00:00:00.000Z',
      deletedByDevice: 'test-device',
      revision: 1,
      operationId: 'test-tombstone-op-001',
      deletedRecord: { id: 'deleted-invoice-001', docNumber: 'OLD-001' },
    });
    const backup = await createHesabBackup('manual');
    const laterJournal = { ...testJournal, id: 'TEST-JOURNAL-AFTER-BACKUP' };
    await createJournalAtomically(laterJournal, 'accountant');
    assert.ok(await db.journals.get(laterJournal.id));

    const restored = await restoreHesabBackup(backup, 'manager');
    assert.ok(restored.journals.some((entry) => entry.id === testJournal.id));
    assert.equal(restored.fixedAssetAccountMapping.machineryAsset.code, '۱۵۱۰۱');
    assert.equal((await db.syncTombstones.get('invoice:deleted-invoice-001'))?.deletedByDevice, 'test-device');
    assert.ok(!restored.journals.some((entry) => entry.id === laterJournal.id));
    assert.equal(await db.backups.where('reason').equals('pre_restore').count(), 1);
    assert.ok(await db.auditEvents.where('entityId').equals('workspace.restore').count());
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('asset depreciation period is straight-line, atomic, and reverses the latest period', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');

  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    await acquireFixedAssetAtomically({
      asset: {
        id: 'asset-depreciation-test',
        tag: 'FA-DEP-TEST-001',
        name: 'دارایی با عمر مفید ده‌ماهه',
        cost: 100000,
        nbv: 100000,
        category: 'machinery',
        statusLabel: 'فعال',
        statusTone: 'success',
        usefulLifeMonths: 10,
        salvageValue: 10000,
      },
      date: '۱۴۰۵/۰۹/۰۱',
      creditAccountCode: '۱۰۱۰۰',
      creditAccountTitle: 'بانک',
    }, 'accountant');

    await updateFixedAssetAccountMappingAtomically({
      machineryAsset: { code: '۱۵۱۱۱', title: 'ماشین‌آلات سازمان' },
      fleetAsset: { code: '۱۵۲۱۱', title: 'ناوگان سازمان' },
      itAsset: { code: '۱۵۳۱۱', title: 'فناوری سازمان' },
      accumulatedDepreciation: { code: '۱۵۹۱۱', title: 'استهلاک سازمان' },
      depreciationExpense: { code: '۸۰۲۱۱', title: 'هزینه استهلاک سازمان' },
      disposalLoss: { code: '۸۰۹۱۱', title: 'زیان واگذاری سازمان' },
      disposalGain: { code: '۷۰۹۱۱', title: 'سود واگذاری سازمان' },
    }, 'manager');

    const posted = await postAssetDepreciationPeriodAtomically('۱۴۰۵/۰۹', 'accountant', 'client-retry-depreciation-001');
    const postedRetry = await postAssetDepreciationPeriodAtomically('۱۴۰۵/۰۹', 'accountant', 'client-retry-depreciation-001');
    assert.equal(postedRetry.journal.id, posted.journal.id);
    assert.equal(await db.outbox.where('operationId').equals('client-retry-depreciation-001').count(), 1);
    const depreciated = await db.assets.get('asset-depreciation-test');
    assert.equal(posted.journal.debit, 9000);
    assert.ok(posted.journal.lines.some((line) => line.accountCode === '۸۰۲۱۱'));
    assert.ok(posted.journal.lines.some((line) => line.accountCode === '۱۵۹۱۱'));
    assert.equal(depreciated?.accumulatedDepreciation, 9000);
    assert.equal(depreciated?.nbv, 91000);
    await assert.rejects(
      postAssetDepreciationPeriodAtomically('۱۴۰۵/۰۹', 'accountant'),
      /قبلاً ثبت/,
    );

    const reversed = await reverseLatestAssetDepreciationAtomically('manager', 'client-retry-depreciation-reverse-001');
    const reversedRetry = await reverseLatestAssetDepreciationAtomically('manager', 'client-retry-depreciation-reverse-001');
    assert.equal(reversedRetry.journal.id, reversed.journal.id);
    assert.equal(await db.outbox.where('operationId').equals('client-retry-depreciation-reverse-001').count(), 1);
    const restored = await db.assets.get('asset-depreciation-test');
    assert.equal(reversed.period, '1405/09');
    assert.equal(restored?.accumulatedDepreciation, 0);
    assert.equal(restored?.nbv, 100000);
    assert.ok(await db.journals.get('FA-DEP-1405-09'));
    assert.ok(await db.journals.get('FA-DEP-REV-1405-09'));
    assert.equal((await db.workspaceMeta.get('assets.depreciationPeriods'))?.value instanceof Array
      ? ((await db.workspaceMeta.get('assets.depreciationPeriods'))?.value as unknown[]).length
      : -1, 0);

    await db.assets.update('asset-depreciation-test', { usefulLifeMonths: 0 });
    await assert.rejects(
      postAssetDepreciationPeriodAtomically('۱۴۰۵/۱۰', 'accountant'),
      /عمر مفید/,
    );
    await db.assets.update('asset-depreciation-test', { usefulLifeMonths: 10, nbv: 95000 });
    await assert.rejects(
      postAssetDepreciationPeriodAtomically('۱۴۰۵/۱۰', 'accountant'),
      /ارزش دفتری/,
    );
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('existing asset can receive depreciation terms without creating a duplicate acquisition journal', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');

  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const acquired = await acquireFixedAssetAtomically({
      asset: {
        id: 'asset-terms-test',
        tag: 'FA-TERMS-001',
        name: 'دارایی فاقد برنامه استهلاک',
        cost: 240000,
        nbv: 240000,
        category: 'it',
        statusLabel: 'فعال',
        statusTone: 'success',
      },
      date: '۱۴۰۵/۰۱/۰۱',
      creditAccountCode: '۱۰۱۰۰',
      creditAccountTitle: 'بانک',
    }, 'accountant');

    const updated = await updateAssetDepreciationTermsAtomically({
      assetId: acquired.asset.id,
      acquisitionDate: '۱۴۰۵/۰۱/۰۱',
      usefulLifeMonths: 24,
      salvageValue: 24000,
    }, 'accountant');

    assert.equal(updated.usefulLifeMonths, 24);
    assert.equal(updated.salvageValue, 24000);
    assert.equal(updated.nbv, 240000);
    assert.ok(await db.journals.get('FA-ACQ-asset-terms-test'));
    assert.equal(await db.journals.where('id').equals('FA-ACQ-asset-terms-test').count(), 1);
    assert.equal(await db.auditEvents.where('entityId').equals('asset-terms-test').count(), 2);

    await assert.rejects(
      updateAssetDepreciationTermsAtomically({
        assetId: acquired.asset.id,
        acquisitionDate: '۱۴۰۵/۰۱/۰۱',
        usefulLifeMonths: 24,
        salvageValue: 240000,
      }, 'accountant'),
      /کمتر از بهای تمام‌شده/,
    );
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('soft deletion creates durable tombstones and restore clears them atomically', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const invoice = {
      id: 'TOMBSTONE-INVOICE-001',
      counterparty: 'طرف حساب حذف آزمایشی',
      docNumber: 'TOMB-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 125000,
      type: 'ar' as const,
      status: 'current' as const,
      statusLabel: 'جاری',
    };
    await createInvoiceAtomically(invoice, 'accountant');
    const tombstone = await deleteWorkspaceEntityAtomically(
      'invoice', invoice.id, 'test-device-01', 'manager', 'tombstone-delete-op-001',
    );
    assert.equal(tombstone.entityId, invoice.id);
    assert.equal(tombstone.deletedByDevice, 'test-device-01');
    assert.equal(await db.invoices.get(invoice.id), undefined);
    assert.equal((await db.syncTombstones.get(`invoice:${invoice.id}`))?.revision, 1);
    const retry = await deleteWorkspaceEntityAtomically(
      'invoice', invoice.id, 'test-device-01', 'manager', 'tombstone-delete-op-001',
    );
    assert.equal(retry.id, tombstone.id);
    assert.equal(await db.outbox.where('operationId').equals('tombstone-delete-op-001').count(), 1);

    const restored = await restoreWorkspaceEntityFromTombstoneAtomically(
      'invoice', invoice.id, 'manager', 'tombstone-restore-op-001',
    );
    assert.equal((restored as typeof invoice).docNumber, invoice.docNumber);
    assert.ok(await db.invoices.get(invoice.id));
    assert.equal(await db.syncTombstones.get(`invoice:${invoice.id}`), undefined);
    const restoreRetry = await restoreWorkspaceEntityFromTombstoneAtomically(
      'invoice', invoice.id, 'manager', 'tombstone-restore-op-001',
    );
    assert.equal((restoreRetry as typeof invoice).id, invoice.id);
    assert.equal(await db.outbox.where('operationId').equals('tombstone-restore-op-001').count(), 1);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('local vector clock counts local mutations and only applied remote inbox operations', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const identity = await getOrCreateSyncIdentity();
    const localInvoice = {
      id: 'VECTOR-LOCAL-001', counterparty: 'طرف حساب', docNumber: 'VECTOR-LOCAL',
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 12000, type: 'ar' as const,
      status: 'current' as const, statusLabel: 'جاری',
    };
    await createInvoiceAtomically(localInvoice, 'accountant', 'vector-local-op');
    const beforeRemote = await getLocalSyncVectorClock();
    assert.equal(beforeRemote[identity.deviceId], 1);

    const remoteBatch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'vector-peer-01',
      targetDeviceId: identity.deviceId,
      vectorClock: { 'vector-peer-01': 7, 'older-peer-02': 2 },
      outbox: [{
        operationId: 'vector-remote-op', entityType: 'invoice',
        entityId: 'VECTOR-REMOTE-001', operation: 'create',
        payload: {
          id: 'VECTOR-REMOTE-001', counterparty: 'طرف حساب دور', docNumber: 'VECTOR-REMOTE',
          dueDate: '۱۴۰۵/۱۰/۰۱', amount: 14000, type: 'ar',
          status: 'current', statusLabel: 'جاری',
        },
        status: 'pending', createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z', retryCount: 0,
      }],
    });
    await receiveSyncBatch(remoteBatch);
    const stagedInbox = (await listSyncInboxRecords()).find((item) => item.operationId === 'vector-remote-op');
    assert.equal(stagedInbox?.causalRelation, 'concurrent');
    const stagedVector = await getLocalSyncVectorClock();
    assert.equal(stagedVector['vector-peer-01'], undefined);
    const db = await openHesabDatabase();
    assert.deepEqual((await db.workspaceMeta.get('sync.peerVector:vector-peer-01'))?.value, {
      'vector-peer-01': 7, 'older-peer-02': 2,
    });
    await resolveSyncInboxOperation('vector-remote-op', 'accountant');
    const appliedVector = await getLocalSyncVectorClock();
    assert.equal(appliedVector[identity.deviceId], 1);
    assert.equal(appliedVector['vector-peer-01'], 1);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('sync outbox batches are durable, peer-scoped and require all configured acknowledgements', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const invoice = {
      id: 'SYNC-INVOICE-001',
      counterparty: 'طرف حساب همگام‌سازی',
      docNumber: 'SYNC-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 89000,
      type: 'ar' as const,
      status: 'current' as const,
      statusLabel: 'جاری',
    };
    await createInvoiceAtomically(invoice, 'accountant', 'sync-outbox-create-001');

    const first = await prepareSyncBatch('peer-b', 20, ['peer-b', 'peer-c']);
    assert.equal(first.workspaceId, identity.workspaceId);
    assert.equal(first.sourceDeviceId, identity.deviceId);
    assert.equal(first.targetDeviceId, 'peer-b');
    assert.ok(first.operations.some((item) => item.operationId === 'sync-outbox-create-001'));

    await markSyncBatchSent('peer-b', ['sync-outbox-create-001']);
    const firstAck = await acknowledgeSyncBatch(identity.deviceId, 'peer-b', ['sync-outbox-create-001']);
    assert.equal(firstAck.acknowledged, 1);
    assert.equal((await db.outbox.get('sync-outbox-create-001'))?.status, 'pending');

    const second = await prepareSyncBatch('peer-c', 20);
    assert.ok(second.operations.some((item) => item.operationId === 'sync-outbox-create-001'));
    await markSyncBatchSent('peer-c', ['sync-outbox-create-001']);
    const secondAck = await acknowledgeSyncBatch(identity.deviceId, 'peer-c', ['sync-outbox-create-001']);
    assert.equal(secondAck.completed, 1);
    const completed = await db.outbox.get('sync-outbox-create-001');
    assert.equal(completed?.status, 'synced');
    assert.deepEqual(completed?.deliveredToPeers?.sort(), ['peer-b', 'peer-c']);

    await assert.rejects(
      acknowledgeSyncBatch('forged-origin', 'peer-b', ['sync-outbox-create-001']),
      /دستگاه مبدأ دیگری/,
    );
    const summary = await readSyncOutboxSummary();
    assert.ok(summary.synced >= 1);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('sync acknowledgements cannot complete an operation that was never sent to that peer', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const makeInvoice = (id: string, operationId: string) => createInvoiceAtomically({
      id, counterparty: 'طرف حساب تست ACK', docNumber: id,
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 10000,
      type: 'ar', status: 'current', statusLabel: 'جاری',
    }, 'accountant', operationId);
    await makeInvoice('SYNC-SENT-001', 'sync-sent-operation');
    await makeInvoice('SYNC-NOT-SENT-001', 'sync-not-sent-operation');
    const batch = await prepareSyncBatch('peer-ack-auth', 1);
    const sentId = batch.operations[0]?.operationId;
    assert.ok(sentId);
    const notSentId = sentId === 'sync-sent-operation' ? 'sync-not-sent-operation' : 'sync-sent-operation';
    const sent = await db.outbox.get(sentId);
    const notSent = await db.outbox.get(notSentId);
    assert.ok(!sent?.sentToPeers?.includes('peer-ack-auth'));
    await markSyncBatchSent('peer-ack-auth', [sentId]);
    const markedSent = await db.outbox.get(sentId);
    assert.ok(markedSent?.sentToPeers?.includes('peer-ack-auth'));
    assert.ok(!notSent?.sentToPeers?.includes('peer-ack-auth'));
    await assert.rejects(
      acknowledgeSyncBatch((await getOrCreateSyncIdentity()).deviceId, 'peer-ack-auth', [notSentId]),
      /ارسال نشده است/,
    );
    assert.equal((await db.outbox.get(notSentId))?.status, 'pending');
    const accepted = await acknowledgeSyncBatch((await getOrCreateSyncIdentity()).deviceId, 'peer-ack-auth', [sentId]);
    assert.equal(accepted.completed, 1);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('unacknowledged sync operations survive database reopen and are prepared again for the same peer', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    await createInvoiceAtomically({
      id: 'SYNC-RESTART-INVOICE-001',
      counterparty: 'طرف حساب بازیابی پس از راه‌اندازی',
      docNumber: 'RESTART-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 87500,
      type: 'ar',
      status: 'current',
      statusLabel: 'جاری',
    }, 'accountant', 'sync-restart-operation-001');

    const firstAttempt = await prepareSyncBatch('peer-restart-recovery');
    assert.deepEqual(firstAttempt.operations.map((item) => item.operationId), ['sync-restart-operation-001']);
    await markSyncBatchSent('peer-restart-recovery', ['sync-restart-operation-001']);

    // Simulate closing the application and opening a fresh database connection.
    closeHesabDatabase();
    const reopenedDb = await openHesabDatabase();
    const persisted = await reopenedDb.outbox.get('sync-restart-operation-001');
    assert.ok(persisted, 'the outbox record must remain durable across database reopen');
    assert.equal(persisted?.status, 'pending');
    assert.ok(persisted?.sentToPeers?.includes('peer-restart-recovery'));
    assert.ok(!persisted?.deliveredToPeers?.includes('peer-restart-recovery'));

    const recoveredAttempt = await prepareSyncBatch('peer-restart-recovery');
    assert.deepEqual(
      recoveredAttempt.operations.map((item) => item.operationId),
      ['sync-restart-operation-001'],
      'an operation without a durable peer receipt must be offered again after restart',
    );
    assert.deepEqual(recoveredAttempt.operations[0]?.payload, firstAttempt.operations[0]?.payload);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('failed sync transport attempts remain in the outbox and become retryable', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    await createInvoiceAtomically({
      id: 'SYNC-RETRY-INVOICE-001',
      counterparty: 'طرف حساب تلاش مجدد',
      docNumber: 'SYNC-RETRY-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 45000,
      type: 'ar',
      status: 'current',
      statusLabel: 'جاری',
    }, 'accountant', 'sync-retry-create-001');
    const changed = await markSyncBatchFailed(['sync-retry-create-001'], 'peer connection lost');
    assert.equal(changed, 1);
    const row = await db.outbox.get('sync-retry-create-001');
    assert.equal(row?.status, 'retrying');
    assert.equal(row?.retryCount, 1);
    assert.equal(row?.lastError, 'peer connection lost');
    const retryBatch = await prepareSyncBatch('peer-retry');
    assert.ok(retryBatch.operations.some((item) => item.operationId === 'sync-retry-create-001'));
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('inbound operations for the same entity must be applied in causal order', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const original = {
      id: 'INBOX-ORDER-INVOICE-001',
      counterparty: 'طرف حساب ترتیب',
      docNumber: 'ORDER-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 10000,
      type: 'ar' as const,
      status: 'current' as const,
      statusLabel: 'جاری',
    };
    const updated = { ...original, amount: 20000 };
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'ordered-remote-device',
      targetDeviceId: identity.deviceId,
      outbox: [
        {
          operationId: 'ordered-invoice-create',
          entityType: 'invoice',
          entityId: original.id,
          operation: 'create',
          payload: original,
          status: 'pending',
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
          retryCount: 0,
        },
        {
          operationId: 'ordered-invoice-update',
          entityType: 'invoice',
          entityId: original.id,
          operation: 'update',
          payload: updated,
          status: 'pending',
          createdAt: '2026-12-17T00:01:00.000Z',
          updatedAt: '2026-12-17T00:01:00.000Z',
          retryCount: 0,
        },
      ],
    });
    const received = await receiveSyncBatch(batch);
    assert.equal(received.accepted, 2);
    assert.deepEqual(
      (await listSyncInboxRecords()).find((item) => item.operationId === 'ordered-invoice-update')?.dependsOnOperationIds,
      ['ordered-invoice-create'],
    );
    await assert.rejects(
      () => resolveSyncInboxOperation('ordered-invoice-update', 'manager', 'accept_remote'),
      /پیش‌نیاز حل‌نشده/,
    );
    assert.equal(await db.invoices.get(original.id), undefined);
    await resolveSyncInboxOperation('ordered-invoice-create', 'accountant');
    assert.equal((await db.invoices.get(original.id))?.amount, 10000);
    await resolveSyncInboxOperation('ordered-invoice-update', 'manager', 'accept_remote');
    assert.equal((await db.invoices.get(original.id))?.amount, 20000);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('rejected inbound operations remain causal blockers for later updates to the same entity', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const invoice = {
      id: 'INBOX-REJECTED-ORDER-001',
      counterparty: 'طرف حساب ترتیب ردشده',
      docNumber: 'REJECTED-ORDER-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 10000,
      type: 'ar' as const,
      status: 'current' as const,
      statusLabel: 'جاری',
    };
    const first = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'rejected-order-peer',
      targetDeviceId: identity.deviceId,
      outbox: [{
        operationId: 'rejected-order-create',
        entityType: 'invoice',
        entityId: invoice.id,
        operation: 'create',
        payload: invoice,
        status: 'pending',
        createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z',
        retryCount: 0,
      }],
    });
    await receiveSyncBatch(first);
    const rejectedRecord = await db.workspaceMeta.get('sync.inbox:rejected-order-create');
    assert.ok(rejectedRecord);
    await db.workspaceMeta.update('sync.inbox:rejected-order-create', {
      value: { ...(rejectedRecord.value as Record<string, unknown>), status: 'rejected' },
    });
    const later = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'rejected-order-peer',
      targetDeviceId: identity.deviceId,
      operationOrder: ['rejected-order-create', 'rejected-order-update'],
      outbox: [{
        operationId: 'rejected-order-update',
        entityType: 'invoice',
        entityId: invoice.id,
        operation: 'update',
        payload: { ...invoice, amount: 20000 },
        status: 'pending',
        createdAt: '2026-12-17T00:01:00.000Z',
        updatedAt: '2026-12-17T00:01:00.000Z',
        retryCount: 0,
      }],
    });
    await receiveSyncBatch(later);
    const staged = (await listSyncInboxRecords()).find((item) => item.operationId === 'rejected-order-update');
    assert.deepEqual(staged?.dependsOnOperationIds, ['rejected-order-create']);
    await assert.rejects(
      () => resolveSyncInboxOperation('rejected-order-update', 'manager', 'accept_remote'),
      /پیش‌نیاز حل‌نشده/,
    );
    assert.equal(await db.invoices.get(invoice.id), undefined);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('incoming sync batches are validated, staged and deduplicated without auto-applying accounting data', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const localInvoice = {
      id: 'INBOX-CONFLICT-INVOICE-001',
      counterparty: 'طرف حساب محلی',
      docNumber: 'INBOX-LOCAL-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 100000,
      type: 'ar' as const,
      status: 'current' as const,
      statusLabel: 'جاری',
    };
    await createInvoiceAtomically(localInvoice, 'accountant');

    const conflictingBatch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'remote-device-01',
      targetDeviceId: identity.deviceId,
      outbox: [{
        operationId: 'remote-invoice-conflict-001',
        entityType: 'invoice',
        entityId: localInvoice.id,
        operation: 'update',
        payload: { ...localInvoice, amount: 125000 },
        status: 'pending',
        createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z',
        retryCount: 0,
      }],
    });
    const first = await receiveSyncBatch(conflictingBatch);
    assert.deepEqual(first, { accepted: 1, duplicates: 0, conflicts: 1, ready: 0 });
    assert.equal((await db.invoices.get(localInvoice.id))?.amount, 100000);
    const repeated = await receiveSyncBatch(conflictingBatch);
    assert.deepEqual(repeated, { accepted: 0, duplicates: 1, conflicts: 0, ready: 0 });

    const readyBatch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'remote-device-01',
      targetDeviceId: identity.deviceId,
      operationOrder: ['remote-invoice-conflict-001', 'remote-invoice-new-001'],
      outbox: [{
        operationId: 'remote-invoice-new-001',
        entityType: 'invoice',
        entityId: 'INBOX-NEW-INVOICE-001',
        operation: 'create',
        payload: {
          id: 'INBOX-NEW-INVOICE-001',
          counterparty: 'طرف حساب همتا',
          docNumber: 'INBOX-REMOTE-001',
          dueDate: '۱۴۰۵/۱۰/۰۲',
          amount: 75000,
          type: 'ar',
          status: 'current',
          statusLabel: 'جاری',
        },
        status: 'pending',
        createdAt: '2026-12-17T00:01:00.000Z',
        updatedAt: '2026-12-17T00:01:00.000Z',
        retryCount: 0,
      }],
    });
    const accepted = await receiveSyncBatch(readyBatch);
    assert.deepEqual(accepted, { accepted: 1, duplicates: 0, conflicts: 0, ready: 1 });
    const inbox = await listSyncInboxRecords();
    assert.equal(inbox.length, 2);
    assert.equal(inbox.find((item) => item.operationId === 'remote-invoice-conflict-001')?.status, 'conflict');
    assert.equal(inbox.find((item) => item.operationId === 'remote-invoice-new-001')?.status, 'ready');
    assert.equal(await db.invoices.get('INBOX-NEW-INVOICE-001'), undefined);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('sync inbox applies new records and requires explicit choice for financial conflicts', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const localInvoice = {
      id: 'INBOX-RESOLVE-INVOICE-001',
      counterparty: 'طرف حساب تعارض',
      docNumber: 'INBOX-RESOLVE-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 100000,
      type: 'ar' as const,
      status: 'current' as const,
      statusLabel: 'جاری',
    };
    await createInvoiceAtomically(localInvoice, 'accountant');

    const makeBatch = (operationId: string, amount: number) => buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'remote-resolver-device',
      targetDeviceId: identity.deviceId,
      operationOrder: ['resolve-conflict-keep-local', 'resolve-conflict-accept-remote'],
      outbox: [{
        operationId,
        entityType: 'invoice',
        entityId: localInvoice.id,
        operation: 'update',
        payload: { ...localInvoice, amount },
        status: 'pending',
        createdAt: '2026-12-17T00:02:00.000Z',
        updatedAt: '2026-12-17T00:02:00.000Z',
        retryCount: 0,
      }],
    });
    await receiveSyncBatch(makeBatch('resolve-conflict-keep-local', 120000));
    await assert.rejects(
      resolveSyncInboxOperation('resolve-conflict-keep-local', 'manager'),
      /انتخاب نسخه محلی یا نسخه دستگاه مقابل/,
    );
    const kept = await resolveSyncInboxOperation('resolve-conflict-keep-local', 'manager', 'keep_local');
    assert.equal(kept.keptLocal, true);
    assert.equal((await db.invoices.get(localInvoice.id))?.amount, 100000);

    await receiveSyncBatch(makeBatch('resolve-conflict-accept-remote', 130000));
    const accepted = await resolveSyncInboxOperation('resolve-conflict-accept-remote', 'manager', 'accept_remote');
    assert.equal(accepted.keptLocal, false);
    assert.equal((await db.invoices.get(localInvoice.id))?.amount, 130000);
    assert.equal((await listSyncInboxRecords()).filter((item) => item.status === 'applied').length, 2);
    assert.equal(await db.outbox.where('operationId').equals('resolve-conflict-accept-remote').count(), 0);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('accountant cannot replace a conflicting invoice with a remote version', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const invoice = {
      id: 'MANAGER-ONLY-INVOICE', counterparty: 'طرف حساب', docNumber: 'MGR-ONLY-01',
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 50000, type: 'ar' as const,
      status: 'current' as const, statusLabel: 'جاری',
    };
    await createInvoiceAtomically(invoice, 'accountant');
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'finance-peer-03',
      targetDeviceId: identity.deviceId,
      outbox: [{
        operationId: 'manager-only-invoice-conflict', entityType: 'invoice',
        entityId: invoice.id, operation: 'update',
        payload: { ...invoice, amount: 70000 },
        status: 'pending', createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z', retryCount: 0,
      }],
    });
    await receiveSyncBatch(batch);
    await assert.rejects(
      resolveSyncInboxOperation('manager-only-invoice-conflict', 'accountant', 'accept_remote'),
      /فقط با مجوز مدیر مالی/,
    );
    assert.equal((await db.invoices.get(invoice.id))?.amount, 50000);
    assert.equal((await listSyncInboxRecords()).find((item) => item.operationId === 'manager-only-invoice-conflict')?.status, 'conflict');
    const accepted = await resolveSyncInboxOperation('manager-only-invoice-conflict', 'manager', 'accept_remote');
    assert.equal(accepted.keptLocal, false);
    assert.equal((await db.invoices.get(invoice.id))?.amount, 70000);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('warehouse role cannot apply financial inbox records', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'financial-peer-02',
      targetDeviceId: identity.deviceId,
      outbox: [{
        operationId: 'warehouse-financial-denied',
        entityType: 'invoice',
        entityId: 'WAREHOUSE-DENIED-INVOICE',
        operation: 'create',
        payload: {
          id: 'WAREHOUSE-DENIED-INVOICE',
          counterparty: 'طرف حساب',
          docNumber: 'WH-DENIED-01',
          dueDate: '۱۴۰۵/۱۰/۰۱',
          amount: 10000,
          type: 'ar',
          status: 'current',
          statusLabel: 'جاری',
        },
        status: 'pending',
        createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z',
        retryCount: 0,
      }],
    });
    await receiveSyncBatch(batch);
    await assert.rejects(
      resolveSyncInboxOperation('warehouse-financial-denied', 'warehouse'),
      /فقط مجاز به تعیین‌تکلیف عملیات انبار است/,
    );
    assert.equal(await db.invoices.get('WAREHOUSE-DENIED-INVOICE'), undefined);
    assert.equal((await listSyncInboxRecords()).find((item) => item.operationId === 'warehouse-financial-denied')?.status, 'ready');
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('sync receipt envelope is validated before an outbox operation is marked synced', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    await createInvoiceAtomically({
      id: 'SYNC-ACK-ENVELOPE-INVOICE',
      counterparty: 'طرف حساب ACK',
      docNumber: 'SYNC-ACK-001',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 56000,
      type: 'ar',
      status: 'current',
      statusLabel: 'جاری',
    }, 'accountant', 'sync-ack-envelope-op');
    const batch = await prepareSyncBatch('ack-peer');
    const receipt = createSyncAcknowledgement(batch, 'ack-peer');
    assert.equal(receipt.sourceDeviceId, identity.deviceId);
    await markSyncBatchSent('ack-peer', batch.operations.map((item) => item.operationId));
    const result = await acknowledgeSyncReceipt(receipt);
    assert.equal(result.completed, 1);
    assert.equal((await db.outbox.get('sync-ack-envelope-op'))?.status, 'synced');

    const duplicateReceipt = await acknowledgeSyncReceipt(receipt);
    assert.deepEqual(duplicateReceipt, { acknowledged: 0, completed: 0 });
    assert.equal((await db.outbox.get('sync-ack-envelope-op'))?.status, 'synced');

    await assert.rejects(acknowledgeSyncReceipt({
      ...receipt,
      sourceDeviceId: 'spoofed-origin',
    }), /بسته تأیید دریافت/);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('malformed inbound FIFO dispatch events are rejected before stock mutation', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const [localLayer] = await db.inventoryBatches.toArray();
    assert.ok(localLayer);
    const originalQty = localLayer.qtyRemaining;
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'fifo-dispatch-peer',
      targetDeviceId: identity.deviceId,
      outbox: [{
        operationId: 'remote-fifo-dispatch-event',
        entityType: 'inventory',
        entityId: localLayer.sku,
        operation: 'post',
        payload: {
          request: { sku: localLayer.sku, qty: 1 },
          result: { journal: { id: 'REMOTE-FIFO-JOURNAL' }, totalCost: localLayer.unitCost },
          consumedLayers: [{ id: localLayer.id, qtyRemaining: originalQty - 1 }],
        },
        status: 'pending',
        createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z',
        retryCount: 0,
      }],
    });
    await receiveSyncBatch(batch);
    await assert.rejects(
      resolveSyncInboxOperation('remote-fifo-dispatch-event', 'warehouse'),
      /سند حسابداری حواله FIFO با شناسه یا مبلغ رویداد مطابقت ندارد/,
    );
    assert.equal((await db.inventoryBatches.get(localLayer.id))?.qtyRemaining, originalQty);
    assert.equal(
      (await listSyncInboxRecords()).find((item) => item.operationId === 'remote-fifo-dispatch-event')?.status,
      'ready',
    );
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('malformed inbound FIFO receipts remain staged and never reach inventory storage', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const invalidReceipt = {
      id: 'REMOTE-MALFORMED-FIFO-RECEIPT',
      sku: 'RAW-REMOTE-01',
      name: 'رسید نامعتبر',
      category: 'raw',
      receivedDate: '۱۴۰۵/۱۰/۰۱',
      qtyRemaining: -5,
      unitCost: 120,
      zone: 'A-01',
      status: 'available',
    };
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'malformed-fifo-peer',
      targetDeviceId: identity.deviceId,
      outbox: [{
        operationId: 'malformed-fifo-receipt-operation',
        entityType: 'inventory',
        entityId: invalidReceipt.id,
        operation: 'create',
        payload: invalidReceipt,
        status: 'pending',
        createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z',
        retryCount: 0,
      }],
    });
    const staged = await receiveSyncBatch(batch);
    assert.equal(staged.ready, 1);
    await assert.rejects(
      resolveSyncInboxOperation('malformed-fifo-receipt-operation', 'warehouse'),
      /رسید انبار دریافتی ساختار معتبر ندارد/,
    );
    assert.equal(await db.inventoryBatches.get(invalidReceipt.id), undefined);
    assert.equal(
      (await listSyncInboxRecords()).find((item) => item.operationId === 'malformed-fifo-receipt-operation')?.status,
      'ready',
    );
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('inbound FIFO dispatch replays atomically across multiple matching layers without outbox echo', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const firstLayer = {
      id: 'SYNC-FIFO-LAYER-01', sku: 'SYNC-FIFO-SKU', name: 'لایه اول FIFO',
      category: 'raw' as const, receivedDate: '۱۴۰۵/۰۱/۰۱',
      qtyRemaining: 3, unitCost: 25, zone: 'A-01', status: 'available' as const,
    };
    const secondLayer = {
      id: 'SYNC-FIFO-LAYER-02', sku: 'SYNC-FIFO-SKU', name: 'لایه دوم FIFO',
      category: 'raw' as const, receivedDate: '۱۴۰۵/۰۱/۰۲',
      qtyRemaining: 10, unitCost: 40, zone: 'A-02', status: 'available' as const,
    };
    await addInventoryBatchAtomically(firstLayer, 'warehouse', 'sync-fifo-layer-create-1');
    await addInventoryBatchAtomically(secondLayer, 'warehouse', 'sync-fifo-layer-create-2');
    await dispatchFifoAtomically(firstLayer.sku, 4, 'warehouse', 'sync-fifo-dispatch');
    const sourceOperation = await db.outbox.get('sync-fifo-dispatch');
    assert.ok(sourceOperation);
    const payload = sourceOperation!.payload;
    await db.inventoryBatches.bulkPut([firstLayer, secondLayer]);
    await db.journals.delete('JV-FIFO-sync-fifo-dispatch');
    await db.outbox.delete('sync-fifo-dispatch');
    await db.auditEvents.delete('audit-sync-fifo-dispatch');

    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'fifo-source-device',
      targetDeviceId: identity.deviceId,
      outbox: [{
        ...sourceOperation!,
        operationId: 'sync-fifo-dispatch',
        payload,
      }],
    });
    const received = await receiveSyncBatch(batch);
    assert.equal(received.ready, 1);
    const result = await resolveSyncInboxOperation('sync-fifo-dispatch', 'warehouse');
    assert.deepEqual(result, { status: 'applied', entityId: firstLayer.sku, keptLocal: false });
    assert.equal((await db.inventoryBatches.get(firstLayer.id))?.qtyRemaining, 0);
    assert.equal((await db.inventoryBatches.get(secondLayer.id))?.qtyRemaining, 9);
    assert.equal(await db.journals.where('id').equals('JV-FIFO-sync-fifo-dispatch').count(), 1);
    assert.equal((await db.journals.get('JV-FIFO-sync-fifo-dispatch'))?.debit, 115);
    assert.equal(await db.outbox.get('sync-fifo-dispatch'), undefined);
    assert.equal(await db.auditEvents.where('id').equals('audit-sync-sync-fifo-dispatch').count(), 1);
    await resolveSyncInboxOperation('sync-fifo-dispatch', 'warehouse');
    assert.equal(await db.journals.where('id').equals('JV-FIFO-sync-fifo-dispatch').count(), 1);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('inbound FIFO dispatch can be explicitly kept local without changing stock or posting a journal', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const layer = {
      id: 'SYNC-FIFO-KEEP-LAYER', sku: 'SYNC-FIFO-KEEP', name: 'لایه حفظ محلی',
      category: 'raw' as const, receivedDate: '۱۴۰۵/۰۱/۰۱',
      qtyRemaining: 10, unitCost: 25, zone: 'A-01', status: 'available' as const,
    };
    await addInventoryBatchAtomically(layer, 'warehouse', 'sync-fifo-keep-layer-create');
    await dispatchFifoAtomically(layer.sku, 4, 'warehouse', 'sync-fifo-keep-dispatch');
    const sourceOperation = await db.outbox.get('sync-fifo-keep-dispatch');
    assert.ok(sourceOperation);
    await db.inventoryBatches.put(layer);
    await db.journals.delete('JV-FIFO-sync-fifo-keep-dispatch');
    await db.outbox.delete('sync-fifo-keep-dispatch');
    await db.auditEvents.delete('audit-sync-fifo-keep-dispatch');
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'fifo-keep-source',
      targetDeviceId: identity.deviceId,
      outbox: [sourceOperation!],
    });
    const received = await receiveSyncBatch(batch);
    assert.equal(received.ready, 1);
    const result = await resolveSyncInboxOperation('sync-fifo-keep-dispatch', 'warehouse', 'keep_local');
    assert.deepEqual(result, { status: 'applied', entityId: layer.sku, keptLocal: true });
    assert.equal((await db.inventoryBatches.get(layer.id))?.qtyRemaining, 10);
    assert.equal(await db.journals.get('JV-FIFO-sync-fifo-keep-dispatch'), undefined);
    assert.equal(await db.outbox.get('sync-fifo-keep-dispatch'), undefined);
    assert.equal(await db.auditEvents.where('id').equals('audit-sync-sync-fifo-keep-dispatch').count(), 1);
    assert.equal(
      (await listSyncInboxRecords()).find((item) => item.operationId === 'sync-fifo-keep-dispatch')?.status,
      'applied',
    );
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('inbound FIFO dispatch rejects divergent local layer cost without changing stock', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const layer = {
      id: 'SYNC-FIFO-DIVERGENT-LAYER', sku: 'SYNC-FIFO-DIVERGENT', name: 'لایه واگرا',
      category: 'raw' as const, receivedDate: '۱۴۰۵/۰۱/۰۱',
      qtyRemaining: 10, unitCost: 25, zone: 'A-01', status: 'available' as const,
    };
    await addInventoryBatchAtomically(layer, 'warehouse', 'sync-fifo-divergent-layer-create');
    await dispatchFifoAtomically(layer.sku, 4, 'warehouse', 'sync-fifo-divergent-dispatch');
    const sourceOperation = await db.outbox.get('sync-fifo-divergent-dispatch');
    assert.ok(sourceOperation);
    await db.inventoryBatches.put({ ...layer, unitCost: 30 });
    await db.journals.delete('JV-FIFO-sync-fifo-divergent-dispatch');
    await db.outbox.delete('sync-fifo-divergent-dispatch');
    await db.auditEvents.delete('audit-sync-fifo-divergent-dispatch');
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'fifo-divergent-source',
      targetDeviceId: identity.deviceId,
      outbox: [sourceOperation!],
    });
    await receiveSyncBatch(batch);
    await assert.rejects(
      resolveSyncInboxOperation('sync-fifo-divergent-dispatch', 'warehouse'),
      /موجودی یا بهای تمام‌شده FIFO دستگاه‌ها متفاوت است/,
    );
    assert.equal((await db.inventoryBatches.get(layer.id))?.qtyRemaining, 10);
    assert.equal((await db.inventoryBatches.get(layer.id))?.unitCost, 30);
    assert.equal(await db.journals.get('JV-FIFO-sync-fifo-divergent-dispatch'), undefined);
    assert.equal((await listSyncInboxRecords()).find((item) => item.operationId === 'sync-fifo-divergent-dispatch')?.status, 'ready');
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('repository enforces approval and fiscal-close role capabilities', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const draft: JournalEntry = {
      ...testJournal,
      id: 'ROLE-GUARD-JOURNAL',
      description: 'سند آزمون محدودیت نقش',
      status: 'draft',
    };
    await createJournalAtomically(draft, 'accountant', 'role-guard-create');
    await assert.rejects(
      finalizeJournalAtomically(draft.id, 'warehouse', 'role-guard-post-denied'),
      /این نقش مجوز تأیید اسناد حسابداری را ندارد/,
    );
    assert.equal((await openHesabDatabase().then((db) => db.journals.get(draft.id)))?.status, 'draft');

    const closingEntry: JournalEntry = {
      ...testJournal,
      id: 'ROLE-GUARD-CLOSING-JOURNAL',
      description: 'سند اختتامیه آزمون',
      status: 'posted',
    };
    const settings = {
      fiscalYear: '۱۴۰۵',
      moadianAutoSync: false,
      vatRate: 10,
      costingMethod: 'FIFO' as const,
      currencyUnit: 'IRR' as const,
    };
    await assert.rejects(
      closeFiscalYearAtomically(settings, closingEntry, 'accountant'),
      /بستن سال مالی فقط با مجوز مدیر مالی امکان‌پذیر است/,
    );
    const closed = await closeFiscalYearAtomically(settings, closingEntry, 'manager');
    assert.equal(closed.settings.fiscalClosed, true);
    assert.equal((await openHesabDatabase().then((db) => db.journals.get(closingEntry.id)))?.status, 'posted');
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('repository enforces invoice, check, asset, fiscal-settings, and backup capabilities', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const invoice: Parameters<typeof createInvoiceAtomically>[0] = {
      id: 'ROLE-GUARD-INVOICE', counterparty: 'طرف حساب', docNumber: 'RG-1',
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 1000, type: 'ar', status: 'current', statusLabel: 'جاری',
    };
    await assert.rejects(createInvoiceAtomically(invoice, 'warehouse'), /مجوز مدیریت فاکتورها/);
    await assert.rejects(toggleCheckAtomically('missing-check', 'warehouse'), /مجوز تعیین‌تکلیف چک‌ها/);
    await assert.rejects(acquireFixedAssetAtomically({} as never, 'warehouse'), /مجوز مدیریت دارایی‌های ثابت/);
    await assert.rejects(updateFixedAssetAccountMappingAtomically({} as never, 'warehouse'), /مجوز مدیریت دارایی‌های ثابت/);
    await assert.rejects(updateFiscalSettingsAtomically({} as never, 'accountant'), /فقط با مجوز مدیر مالی/);
    await assert.rejects(restoreHesabBackup({} as never, 'accountant'), /فقط با مجوز مدیر مالی/);
    assert.equal(await openHesabDatabase().then((db) => db.invoices.get(invoice.id)), undefined);
    await createInvoiceAtomically(invoice, 'accountant');
    assert.equal((await openHesabDatabase().then((db) => db.invoices.get(invoice.id)))?.id, invoice.id);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('workspace reset requires manager backup capability', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const invoice: Parameters<typeof createInvoiceAtomically>[0] = {
      id: 'ROLE-GUARD-RESET-INVOICE', counterparty: 'طرف حساب', docNumber: 'RG-RESET',
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 1500, type: 'ar', status: 'current', statusLabel: 'جاری',
    };
    await createInvoiceAtomically(invoice, 'accountant');
    await assert.rejects(resetHesabWorkspace('accountant'), /بازیابی نسخه پشتیبان فقط با مجوز مدیر مالی/);
    assert.equal((await openHesabDatabase().then((db) => db.invoices.get(invoice.id)))?.id, invoice.id);
    const reset = await resetHesabWorkspace('manager');
    assert.equal(reset.invoices.some((item) => item.id === invoice.id), false);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('version-vector frontier remains contiguous when independent entities arrive out of order', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const firstInvoice = {
      id: 'CAUSAL-CROSS-ENTITY-001', counterparty: 'طرف اول', docNumber: 'CAUSE-1',
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 11000, type: 'ar' as const,
      status: 'current' as const, statusLabel: 'جاری',
    };
    const secondInvoice = {
      id: 'CAUSAL-CROSS-ENTITY-002', counterparty: 'طرف دوم', docNumber: 'CAUSE-2',
      dueDate: '۱۴۰۵/۱۰/۰۲', amount: 22000, type: 'ar' as const,
      status: 'current' as const, statusLabel: 'جاری',
    };
    const order = ['causal-global-create-1', 'causal-global-create-2'];
    const secondBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'causal-source-device',
      targetDeviceId: identity.deviceId, operationOrder: order,
      outbox: [{ operationId: order[1], entityType: 'invoice', entityId: secondInvoice.id,
        operation: 'create', payload: secondInvoice, status: 'pending',
        createdAt: '2026-12-17T00:00:02.000Z', updatedAt: '2026-12-17T00:00:02.000Z', retryCount: 0 }],
    });
    await receiveSyncBatch(secondBatch);
    assert.equal((await listSyncInboxRecords()).find((item) => item.operationId === order[1])?.originSequence, 2);
    await resolveSyncInboxOperation(order[1], 'accountant');
    assert.equal((await db.invoices.get(secondInvoice.id))?.amount, 22000);
    assert.equal((await getLocalSyncVectorClock())['causal-source-device'] ?? 0, 0);
    const firstBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'causal-source-device',
      targetDeviceId: identity.deviceId, operationOrder: order,
      outbox: [{ operationId: order[0], entityType: 'invoice', entityId: firstInvoice.id,
        operation: 'create', payload: firstInvoice, status: 'pending',
        createdAt: '2026-12-17T00:00:01.000Z', updatedAt: '2026-12-17T00:00:01.000Z', retryCount: 0 }],
    });
    await receiveSyncBatch(firstBatch);
    await resolveSyncInboxOperation(order[0], 'accountant');
    assert.equal((await db.invoices.get(firstInvoice.id))?.amount, 11000);
    assert.equal((await getLocalSyncVectorClock())['causal-source-device'], 2);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});




test('malformed inbound invoices and checks are rejected before sync inbox staging', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const identity = await getOrCreateSyncIdentity();
    const invalidInvoice = {
      id: 'REMOTE-INVALID-INVOICE', counterparty: 'طرف حساب', docNumber: 'INV-BAD',
      dueDate: '۱۴۰۵/۰۱/۰۱', amount: -100, type: 'ar' as const,
      status: 'current' as const, statusLabel: 'جاری',
    };
    const invoiceBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'validation-peer', targetDeviceId: identity.deviceId,
      operationOrder: ['invalid-invoice-op'],
      outbox: [{ operationId: 'invalid-invoice-op', entityType: 'invoice', entityId: invalidInvoice.id,
        operation: 'create', payload: invalidInvoice, status: 'pending', createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z', retryCount: 0 }],
    });
    await assert.rejects(receiveSyncBatch(invoiceBatch), /فاکتور دریافتی ساختار معتبر ندارد/);
    const invalidCheck = { id: 'REMOTE-INVALID-CHECK', title: 'چک', ref: 'CHK-1', amountLabel: '', tone: 'primary' };
    const checkBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'validation-peer-check', targetDeviceId: identity.deviceId,
      operationOrder: ['invalid-check-op'],
      outbox: [{ operationId: 'invalid-check-op', entityType: 'check', entityId: invalidCheck.id,
        operation: 'create', payload: invalidCheck, status: 'pending', createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z', retryCount: 0 }],
    });
    await assert.rejects(receiveSyncBatch(checkBatch), /چک دریافتی ساختار معتبر ندارد/);
    const inbox = await listSyncInboxRecords();
    assert.equal(inbox.some((item) => item.operationId === 'invalid-invoice-op' || item.operationId === 'invalid-check-op'), false);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('encrypted backup restores a real local workspace after destructive reset', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const invoice = {
      id: 'ENCRYPTED-RESTORE-INVOICE', counterparty: 'مشتری بازیابی', docNumber: 'ENC-RESTORE-1',
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 875000, type: 'ar' as const,
      status: 'current' as const, statusLabel: 'جاری',
    };
    await createInvoiceAtomically(invoice, 'accountant');
    const backup = await createHesabBackup('manual');
    const encrypted = await encryptHesabBackup(backup, 'Hesab-restore-secret-2026');
    await resetHesabWorkspace('manager');
    assert.equal(await openHesabDatabase().then((db) => db.invoices.get(invoice.id)), undefined);
    const decrypted = await decryptHesabBackup(encrypted, 'Hesab-restore-secret-2026');
    await restoreHesabBackup(decrypted, 'manager');
    assert.equal((await openHesabDatabase().then((db) => db.invoices.get(invoice.id)))?.amount, 875000);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('IndexedDB workspace records survive repository close and reopen', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const invoice = {
      id: 'PERSIST-REOPEN-INVOICE', counterparty: 'مشتری پایدار', docNumber: 'PERSIST-1',
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 640000, type: 'ar' as const,
      status: 'current' as const, statusLabel: 'جاری',
    };
    await createInvoiceAtomically(invoice, 'accountant');
    closeHesabDatabase();
    const reopened = await openHesabDatabase();
    assert.equal((await reopened.invoices.get(invoice.id))?.amount, 640000);
    assert.equal((await reopened.outbox.toArray()).some((item) => item.entityId === invoice.id), true);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('failed sync sends remain retryable and complete only after peer acknowledgement', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const identity = await getOrCreateSyncIdentity();
    const invoice = {
      id: 'SYNC-RETRY-INVOICE', counterparty: 'مشتری همگام‌سازی', docNumber: 'SYNC-RETRY-1',
      dueDate: '۱۴۰۵/۱۰/۰۱', amount: 420000, type: 'ar' as const,
      status: 'current' as const, statusLabel: 'جاری',
    };
    await createInvoiceAtomically(invoice, 'accountant', 'sync-retry-operation');
    assert.equal(await markSyncBatchFailed(['sync-retry-operation'], 'network offline'), 1);
    assert.equal((await readSyncOutboxSummary()).retrying, 1);
    const retryBatch = await prepareSyncBatch('retry-peer-device');
    assert.deepEqual(retryBatch.operations.map((item) => item.operationId), ['sync-retry-operation']);
    assert.equal(await markSyncBatchSent('retry-peer-device', ['sync-retry-operation']), 1);
    await assert.rejects(acknowledgeSyncBatch(identity.deviceId, 'unapproved-peer', ['sync-retry-operation']), /ارسال نشده است/);
    const ack = await acknowledgeSyncBatch(identity.deviceId, 'retry-peer-device', ['sync-retry-operation']);
    assert.equal(ack.completed, 1);
    assert.equal((await readSyncOutboxSummary()).synced, 1);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});

test('supplier payment repository atomically records partial and final payment, AP balance and draft journals', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const order: PurchaseOrderDraft = {
      id: 'PO-PAY-1', createdAt: '2026-12-17T00:00:00.000Z', status: 'partially_received',
      coverage: '2x', reorderPoint: 100, supplierName: 'Supplier Co', supplierOrderReference: 'SUP-1',
      lines: [{ sku: 'A-1', name: 'Raw material', category: 'raw', zone: 'A', quantity: 100,
        receivedQuantity: 60, receivedValue: 60000, estimatedUnitCost: 900, estimatedLineTotal: 90000 }],
      estimatedTotal: 90000,
    };
    const supplierInvoice = buildSupplierInvoiceRecord(order, {
      id: 'SI-PAY-1', supplierInvoiceReference: 'INV-PAY-1', invoiceDate: '2026-12-17',
      dueDate: '2027-01-16', supplierName: 'Supplier Co', purchaseOrderId: order.id,
      lines: [{ sku: 'A-1', quantity: 20, unitPrice: 1100 }],
    });
    const mapping: SupplierInvoiceAccountMapping = {
      inventory: { code: '1401', title: 'Inventory' },
      accountsPayable: { code: '2101', title: 'Accounts payable' },
      purchasePriceVariance: { code: '5101', title: 'Purchase price variance' },
      bank: { code: '1101', title: 'Operating bank' },
    };
    await db.workspaceMeta.put({ key: 'purchasing.supplierInvoices', value: [supplierInvoice], updatedAt: new Date().toISOString() });
    await db.workspaceMeta.put({ key: 'purchasing.supplierInvoiceAccountMapping', value: mapping, updatedAt: new Date().toISOString() });
    await db.invoices.add({
      id: 'AP-SI-PAY-1', counterparty: 'Supplier Co', docNumber: 'INV-PAY-1',
      dueDate: '2027-01-16', amount: 22000, type: 'ap', status: 'pending', statusLabel: 'در انتظار پرداخت',
    });
    await db.journals.add({
      id: 'AP-INV-SI-PAY-1', date: '2026-12-17', description: 'Supplier invoice recognition',
      debit: 22000, credit: 22000, status: 'posted',
      lines: [
        { accountCode: '1401', accountTitle: 'Inventory', amount: '20000', side: 'BD' },
        { accountCode: '5101', accountTitle: 'Variance', amount: '2000', side: 'BD' },
        { accountCode: '2101', accountTitle: 'Accounts payable', amount: '22000', side: 'BS' },
      ],
    });

    const firstInput = {
      id: 'PAY-PART-1', supplierInvoiceId: supplierInvoice.id, amount: 8000,
      paymentDate: '2026-12-20', bankReference: 'TRX-PART-1',
    };
    const first = await recordSupplierInvoicePaymentAtomically(firstInput, 'accountant', 'supplier-payment-op-1');
    assert.equal(first.paidAmount, 8000);
    assert.equal(first.outstandingAmount, 14000);
    assert.equal(first.payable.status, 'pending');
    assert.equal(first.journal.status, 'draft');
    assert.equal(first.journal.debit, 8000);
    assert.equal(first.journal.credit, 8000);

    const retried = await recordSupplierInvoicePaymentAtomically(firstInput, 'accountant', 'supplier-payment-op-1');
    assert.equal(retried.paidAmount, 8000);
    assert.equal(retried.outstandingAmount, 14000);
    assert.equal((await db.journals.where('id').equals('AP-PAY-PAY-PART-1').count()), 1);

    const second = await recordSupplierInvoicePaymentAtomically({
      id: 'PAY-PART-2', supplierInvoiceId: supplierInvoice.id, amount: 14000,
      paymentDate: '2026-12-21', bankReference: 'TRX-PART-2',
    }, 'accountant', 'supplier-payment-op-2');
    assert.equal(second.paidAmount, 22000);
    assert.equal(second.outstandingAmount, 0);
    assert.equal(second.payable.status, 'settled');
    await assert.rejects(recordSupplierInvoicePaymentAtomically({
      id: 'PAY-OVER', supplierInvoiceId: supplierInvoice.id, amount: 1,
      paymentDate: '2026-12-22', bankReference: 'TRX-OVER',
    }, 'accountant', 'supplier-payment-op-over'), /مانده بدهی/);

    await finalizeJournalAtomically('AP-PAY-PAY-PART-1', 'manager', 'post-original-payment-for-reversal');
    const reversal = await createSupplierInvoicePaymentReversalAtomically('PAY-PART-1', 'accountant');
    assert.equal(reversal.journal.status, 'draft');
    const storedPayments = (await db.workspaceMeta.get('purchasing.supplierInvoicePayments'))?.value as SupplierInvoicePayment[];
    assert.equal(calculateSupplierInvoiceOutstanding(supplierInvoice, storedPayments).outstandingAmount, 0);
    await finalizeJournalAtomically(reversal.journal.id, 'manager', 'post-supplier-payment-reversal');
    const appliedReversal = await confirmSupplierInvoicePaymentReversalAtomically('PAY-PART-1', 'accountant');
    assert.equal(appliedReversal.paidAmount, 14000);
    assert.equal(appliedReversal.outstandingAmount, 8000);
    assert.equal(appliedReversal.payable.status, 'pending');
    await assert.rejects(confirmSupplierInvoicePaymentReversalAtomically('PAY-PART-2', 'accountant'), /پیش‌نویس سند برگشت/);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('supplier payment sync waits for posted journals, deduplicates, and applies posted reversals safely', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const supplierInvoice = {
      id: 'SI-SYNC-REMOTE', supplierName: 'Supplier Sync Co',
      supplierInvoiceReference: 'INV-SYNC-REMOTE', totalAmount: 20000,
    } as SupplierInvoiceRecord;
    await db.workspaceMeta.put({
      key: 'purchasing.supplierInvoices', value: [supplierInvoice],
      updatedAt: '2026-12-17T10:00:00.000Z',
    });
    assert.equal((await readSupplierInvoices())[0]?.id, supplierInvoice.id);
    await db.invoices.add({
      id: 'AP-SI-SYNC-REMOTE', counterparty: supplierInvoice.supplierName,
      docNumber: supplierInvoice.supplierInvoiceReference, dueDate: '2027-01-17',
      amount: 20000, type: 'ap', status: 'pending', statusLabel: 'در انتظار پرداخت',
    });
    const payment: SupplierInvoicePayment = {
      id: 'PAY-SYNC-REMOTE', supplierInvoiceId: supplierInvoice.id, amount: 13000,
      paymentDate: '2026-12-17', bankReference: 'BANK-SYNC-REMOTE',
      createdAt: '2026-12-17T10:00:00.000Z',
    };
    const paymentPayload = { payment, supplierInvoice };
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'remote-payment-device',
      targetDeviceId: identity.deviceId, operationOrder: ['remote-payment-create'],
      outbox: [{
        operationId: 'remote-payment-create', entityType: 'supplier_payment',
        entityId: payment.id, operation: 'create', payload: paymentPayload,
        status: 'pending', createdAt: '2026-12-17T10:00:00.000Z',
        updatedAt: '2026-12-17T10:00:00.000Z', retryCount: 0,
      }],
    });
    await receiveSyncBatch(batch);
    await assert.rejects(
      resolveSyncInboxOperation('remote-payment-create', 'accountant'),
      /سند شناسایی بدهی و سند پرداخت قطعی‌شده/,
    );
    assert.equal((await readSupplierInvoicePayments()).length, 0);
    await db.journals.bulkAdd([
      { id: 'AP-INV-SI-SYNC-REMOTE', date: '2026-12-17', description: 'AP recognition',
        debit: 20000, credit: 20000, status: 'posted', lines: [] },
      { id: 'AP-PAY-PAY-SYNC-REMOTE', date: '2026-12-17', description: 'AP payment',
        debit: 13000, credit: 13000, status: 'posted', lines: [] },
    ]);
    await resolveSyncInboxOperation('remote-payment-create', 'accountant');
    assert.equal((await readSupplierInvoicePayments())[0]?.id, payment.id);
    assert.equal((await db.invoices.get('AP-SI-SYNC-REMOTE'))?.status, 'pending');
    assert.match((await db.invoices.get('AP-SI-SYNC-REMOTE'))?.statusLabel ?? '', /۷٬۰۰۰|7,000/);
    const duplicate = await receiveSyncBatch(batch);
    assert.equal(duplicate.duplicates, 1);
    await resolveSyncInboxOperation('remote-payment-create', 'accountant');
    assert.equal(await db.workspaceMeta.get('purchasing.supplierInvoicePayments').then((item) =>
      (item?.value as SupplierInvoicePayment[]).length), 1);

    const duplicatePayment: SupplierInvoicePayment = {
      id: 'PAY-SYNC-DUP', supplierInvoiceId: supplierInvoice.id, amount: 1000,
      paymentDate: '2026-12-17', bankReference: payment.bankReference,
      createdAt: '2026-12-17T10:05:00.000Z',
    };
    await db.journals.add({
      id: 'AP-PAY-PAY-SYNC-DUP', date: '2026-12-17', description: 'Duplicate payment reference',
      debit: 1000, credit: 1000, status: 'posted', lines: [],
    });
    const duplicateBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'remote-payment-device-duplicate',
      targetDeviceId: identity.deviceId, operationOrder: ['remote-payment-duplicate'],
      outbox: [{
        operationId: 'remote-payment-duplicate', entityType: 'supplier_payment',
        entityId: duplicatePayment.id, operation: 'create',
        payload: { payment: duplicatePayment, supplierInvoice },
        status: 'pending', createdAt: '2026-12-17T10:05:00.000Z',
        updatedAt: '2026-12-17T10:05:00.000Z', retryCount: 0,
      }],
    });
    await receiveSyncBatch(duplicateBatch);
    await assert.rejects(
      resolveSyncInboxOperation('remote-payment-duplicate', 'accountant'),
      /شماره مرجع بانکی پرداخت دریافتی با پرداخت دیگری تکراری است/,
    );
    assert.equal((await readSupplierInvoicePayments()).length, 1);

    const reversedPayment: SupplierInvoicePayment = {
      ...payment, reversalJournalId: 'AP-PAY-REV-PAY-SYNC-REMOTE',
      reversedAt: '2026-12-17T12:00:00.000Z',
    };
    const reversalBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'remote-payment-device',
      targetDeviceId: identity.deviceId,
      operationOrder: ['remote-payment-create', 'remote-payment-reversal'],
      outbox: [{
        operationId: 'remote-payment-reversal', entityType: 'supplier_payment',
        entityId: payment.id, operation: 'update',
        payload: { payment: reversedPayment, supplierInvoice },
        status: 'pending', createdAt: '2026-12-17T12:00:00.000Z',
        updatedAt: '2026-12-17T12:00:00.000Z', retryCount: 0,
      }],
    });
    await receiveSyncBatch(reversalBatch);
    await assert.rejects(
      resolveSyncInboxOperation('remote-payment-reversal', 'manager', 'accept_remote'),
      /سند برگشت قطعی‌شده/,
    );
    await db.journals.add({
      id: 'AP-PAY-REV-PAY-SYNC-REMOTE', date: '2026-12-17', description: 'AP payment reversal',
      debit: 13000, credit: 13000, status: 'posted', lines: [],
    });
    await resolveSyncInboxOperation('remote-payment-reversal', 'manager', 'accept_remote');
    assert.equal((await readSupplierInvoicePayments())[0]?.reversedAt, reversedPayment.reversedAt);
    assert.equal((await db.invoices.get('AP-SI-SYNC-REMOTE'))?.status, 'pending');
    assert.match((await db.invoices.get('AP-SI-SYNC-REMOTE'))?.statusLabel ?? '', /۲۰٬۰۰۰|20,000/);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('sync promotes an identical local journal draft to posted but rejects changed posted content', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const draft: JournalEntry = { ...testJournal, id: 'SYNC-POST-SAFE-1', status: 'draft' };
    const posted: JournalEntry = { ...draft, status: 'posted' };
    await db.journals.add(draft);
    const safeBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'journal-post-peer',
      targetDeviceId: identity.deviceId, operationOrder: ['journal-post-safe-op'],
      outbox: [{
        operationId: 'journal-post-safe-op', entityType: 'journal',
        entityId: posted.id, operation: 'post', payload: posted,
        status: 'pending', createdAt: '2026-12-17T10:00:00.000Z',
        updatedAt: '2026-12-17T10:00:00.000Z', retryCount: 0,
      }],
    });
    await receiveSyncBatch(safeBatch);
    await resolveSyncInboxOperation('journal-post-safe-op', 'manager');
    assert.equal((await db.journals.get(posted.id))?.status, 'posted');

    const secondDraft: JournalEntry = { ...testJournal, id: 'SYNC-POST-SAFE-2', status: 'draft' };
    const changedPosted: JournalEntry = { ...secondDraft, description: 'محتوای تغییر یافته', status: 'posted' };
    await db.journals.add(secondDraft);
    const changedBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'journal-post-peer-2',
      targetDeviceId: identity.deviceId, operationOrder: ['journal-post-changed-op'],
      outbox: [{
        operationId: 'journal-post-changed-op', entityType: 'journal',
        entityId: changedPosted.id, operation: 'post', payload: changedPosted,
        status: 'pending', createdAt: '2026-12-17T10:01:00.000Z',
        updatedAt: '2026-12-17T10:01:00.000Z', retryCount: 0,
      }],
    });
    await receiveSyncBatch(changedBatch);
    await assert.rejects(
      resolveSyncInboxOperation('journal-post-changed-op', 'manager'),
      /با پیش‌نویس محلی تفاوت محتوایی دارد/,
    );
    assert.equal((await db.journals.get(secondDraft.id))?.status, 'draft');
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('supplier invoice metadata sync waits for its AP records and preserves duplicate reference controls', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const supplierInvoice = {
      id: 'SI-SUPPLIER-META-SYNC', supplierInvoiceReference: 'INV-META-1',
      invoiceDate: '2026-12-17', dueDate: '2027-01-17',
      supplierName: 'Supplier Metadata Co', purchaseOrderId: 'PO-META-1',
      status: 'price_variance' as const, totalAmount: 200,
      totalReceivedCostBasis: 180, totalPriceVariance: 20,
      createdAt: '2026-12-17T10:00:00.000Z',
      lines: [{
        sku: 'SKU-META-1', quantity: 2, unitPrice: 100, billedAmount: 200,
        receivedAverageUnitCost: 90, receivedCostBasis: 180, priceVariance: 20,
      }],
    };
    const purchaseOrder: PurchaseOrderDraft = {
      id: 'PO-META-1', createdAt: '2026-12-17T09:00:00.000Z',
      status: 'partially_received', coverage: '2x', reorderPoint: 100,
      approvedAt: '2026-12-17T09:01:00.000Z', approvedBy: 'manager',
      supplierName: supplierInvoice.supplierName, supplierOrderReference: 'SUP-META-1',
      orderedAt: '2026-12-17T09:02:00.000Z',
      lines: [{
        sku: 'SKU-META-1', name: 'Raw material', category: 'raw', zone: 'A',
        quantity: 5, receivedQuantity: 2, receivedValue: 180,
        receiptBatchIds: ['RCV-META-1'], estimatedUnitCost: 100, estimatedLineTotal: 500,
      }],
      estimatedTotal: 500,
    };
    await db.workspaceMeta.put({ key: 'inventory.purchaseOrders', value: [purchaseOrder], updatedAt: purchaseOrder.createdAt });
    await db.inventoryBatches.add({
      id: 'RCV-META-1', sku: 'SKU-META-1', name: 'Raw material', category: 'raw',
      receivedDate: '2026-12-17', qtyRemaining: 2, unitCost: 90, zone: 'A', status: 'available',
    });
    await db.invoices.add({
      id: 'AP-SI-SUPPLIER-META-SYNC', counterparty: supplierInvoice.supplierName,
      docNumber: supplierInvoice.supplierInvoiceReference, dueDate: supplierInvoice.dueDate,
      amount: supplierInvoice.totalAmount, type: 'ap', status: 'pending', statusLabel: 'در انتظار پرداخت',
    });
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'supplier-invoice-peer',
      targetDeviceId: identity.deviceId, operationOrder: ['supplier-invoice-meta-op'],
      outbox: [{
        operationId: 'supplier-invoice-meta-op', entityType: 'supplier_invoice',
        entityId: supplierInvoice.id, operation: 'create', payload: supplierInvoice,
        status: 'pending', createdAt: supplierInvoice.createdAt,
        updatedAt: supplierInvoice.createdAt, retryCount: 0,
      }],
    });
    await receiveSyncBatch(batch);
    await assert.rejects(
      resolveSyncInboxOperation('supplier-invoice-meta-op', 'accountant'),
      /سند شناسایی بدهی متناظر را دریافت کنید/,
    );
    assert.equal((await readSupplierInvoices()).length, 0);
    await db.journals.add({
      id: 'AP-INV-SI-SUPPLIER-META-SYNC', date: supplierInvoice.invoiceDate,
      description: 'Supplier invoice recognition', debit: 200, credit: 200,
      status: 'draft', lines: [
        { accountCode: '1401', accountTitle: 'Inventory', amount: '180', side: 'BD' },
        { accountCode: '5101', accountTitle: 'Variance', amount: '20', side: 'BD' },
        { accountCode: '2101', accountTitle: 'AP', amount: '200', side: 'BS' },
      ],
    });
    await resolveSyncInboxOperation('supplier-invoice-meta-op', 'accountant');
    assert.equal((await readSupplierInvoices())[0]?.id, supplierInvoice.id);
    assert.equal((await readSupplierInvoices())[0]?.totalPriceVariance, 20);

    const duplicateInvoice = {
      ...supplierInvoice, id: 'SI-SUPPLIER-META-DUP', purchaseOrderId: 'PO-META-DUP',
      lines: [{ ...supplierInvoice.lines[0], sku: 'SKU-META-2' }],
    };
    const duplicateOrder: PurchaseOrderDraft = {
      ...purchaseOrder, id: 'PO-META-DUP', supplierOrderReference: 'SUP-META-DUP',
      lines: [{
        ...purchaseOrder.lines[0], sku: 'SKU-META-2', receiptBatchIds: ['RCV-META-2'],
      }],
    };
    await db.workspaceMeta.put({
      key: 'inventory.purchaseOrders', value: [duplicateOrder, purchaseOrder],
      updatedAt: duplicateOrder.createdAt,
    });
    await db.inventoryBatches.add({
      id: 'RCV-META-2', sku: 'SKU-META-2', name: 'Raw material', category: 'raw',
      receivedDate: '2026-12-17', qtyRemaining: 2, unitCost: 90, zone: 'A', status: 'available',
    });
    await db.invoices.add({
      id: 'AP-SI-SUPPLIER-META-DUP', counterparty: duplicateInvoice.supplierName,
      docNumber: duplicateInvoice.supplierInvoiceReference, dueDate: duplicateInvoice.dueDate,
      amount: duplicateInvoice.totalAmount, type: 'ap', status: 'pending', statusLabel: 'در انتظار پرداخت',
    });
    await db.journals.add({
      id: 'AP-INV-SI-SUPPLIER-META-DUP', date: duplicateInvoice.invoiceDate,
      description: 'Duplicate supplier invoice recognition', debit: 200, credit: 200,
      status: 'draft', lines: [
        { accountCode: '1401', accountTitle: 'Inventory', amount: '180', side: 'BD' },
        { accountCode: '5101', accountTitle: 'Variance', amount: '20', side: 'BD' },
        { accountCode: '2101', accountTitle: 'AP', amount: '200', side: 'BS' },
      ],
    });
    const duplicateBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'supplier-invoice-peer-duplicate',
      targetDeviceId: identity.deviceId, operationOrder: ['supplier-invoice-duplicate-op'],
      outbox: [{
        operationId: 'supplier-invoice-duplicate-op', entityType: 'supplier_invoice',
        entityId: duplicateInvoice.id, operation: 'create', payload: duplicateInvoice,
        status: 'pending', createdAt: duplicateInvoice.createdAt,
        updatedAt: duplicateInvoice.createdAt, retryCount: 0,
      }],
    });
    await receiveSyncBatch(duplicateBatch);
    await assert.rejects(
      resolveSyncInboxOperation('supplier-invoice-duplicate-op', 'accountant'),
      /شماره فاکتور این تأمین‌کننده در فضای کاری مقصد تکراری است/,
    );
    assert.equal((await readSupplierInvoices()).length, 1);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('purchase order sync waits for matching FIFO receipts and rejects state regression', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const order: PurchaseOrderDraft = {
      id: 'PO-P2P-1', createdAt: '2026-12-17T09:00:00.000Z',
      status: 'partially_received', coverage: '2x', reorderPoint: 100,
      approvedAt: '2026-12-17T09:01:00.000Z', approvedBy: 'manager',
      supplierName: 'Supplier P2P', supplierOrderReference: 'SUP-P2P-1',
      orderedAt: '2026-12-17T09:02:00.000Z',
      lines: [{
        sku: 'SKU-P2P-1', name: 'Raw material', category: 'raw', zone: 'A',
        quantity: 5, receivedQuantity: 2, receivedValue: 180,
        receiptBatchIds: ['RCV-P2P-1'], estimatedUnitCost: 100, estimatedLineTotal: 500,
      }],
      estimatedTotal: 500,
    };
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'purchase-order-peer',
      targetDeviceId: identity.deviceId, operationOrder: ['purchase-order-create-op'],
      outbox: [{
        operationId: 'purchase-order-create-op', entityType: 'purchase_order',
        entityId: order.id, operation: 'create', payload: order,
        status: 'pending', createdAt: order.createdAt, updatedAt: order.createdAt, retryCount: 0,
      }],
    });
    await receiveSyncBatch(batch);
    await assert.rejects(
      resolveSyncInboxOperation('purchase-order-create-op', 'warehouse'),
      /ابتدا لایه FIFO متناظر/,
    );
    assert.equal((await readPurchaseOrders()).length, 0);
    await db.inventoryBatches.add({
      id: 'RCV-P2P-1', sku: 'SKU-P2P-1', name: 'Raw material', category: 'raw',
      receivedDate: '2026-12-17', qtyRemaining: 2, unitCost: 90, zone: 'A', status: 'available',
    });
    await resolveSyncInboxOperation('purchase-order-create-op', 'warehouse');
    assert.equal((await readPurchaseOrders())[0]?.id, order.id);
    assert.equal((await readPurchaseOrders())[0]?.status, 'partially_received');

    const staleOrder: PurchaseOrderDraft = {
      ...order, status: 'ordered',
      lines: [{
        ...order.lines[0], receivedQuantity: 0, receivedValue: 0, receiptBatchIds: [],
      }],
    };
    const staleBatch = buildSyncBatch({
      workspaceId: identity.workspaceId, sourceDeviceId: 'purchase-order-peer-stale',
      targetDeviceId: identity.deviceId, operationOrder: ['purchase-order-stale-op'],
      outbox: [{
        operationId: 'purchase-order-stale-op', entityType: 'purchase_order',
        entityId: staleOrder.id, operation: 'update', payload: staleOrder,
        status: 'pending', createdAt: '2026-12-17T11:00:00.000Z',
        updatedAt: '2026-12-17T11:00:00.000Z', retryCount: 0,
      }],
    });
    await receiveSyncBatch(staleBatch);
    await assert.rejects(
      resolveSyncInboxOperation('purchase-order-stale-op', 'manager', 'accept_remote'),
      /مقدار دریافت‌شده سفارش در همگام‌سازی قابل کاهش نیست/,
    );
    assert.equal((await readPurchaseOrders())[0]?.status, 'partially_received');
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('purchase order lifecycle emits durable create, approval, ordered and receipt sync events', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const draft: PurchaseOrderDraft = {
      id: 'PO-OUTBOX-1', createdAt: '2026-12-17T09:00:00.000Z',
      status: 'draft', coverage: '2x', reorderPoint: 100,
      lines: [{
        sku: 'SKU-OUTBOX-1', name: 'Raw material', category: 'raw', zone: 'A',
        quantity: 5, receivedQuantity: 0, estimatedUnitCost: 100, estimatedLineTotal: 500,
      }],
      estimatedTotal: 500,
    };
    await createPurchaseOrderDraftAtomically(draft, 'accountant');
    assert.equal((await db.outbox.where('entityType').equals('purchase_order').count()), 1);
    await approvePurchaseOrderAtomically(draft.id, 'manager');
    await markPurchaseOrderOrderedAtomically(draft.id, 'Supplier Outbox', 'SUP-OUTBOX-1', 'manager');
    const receipt = await receivePurchaseOrderLineAtomically(draft.id, 'SKU-OUTBOX-1', 2, 90, 'warehouse');
    assert.equal(receipt.order.status, 'partially_received');
    assert.deepEqual(receipt.order.lines[0].receiptBatchIds, [receipt.batch.id]);
    assert.equal(await db.outbox.where('entityType').equals('purchase_order').count(), 4);
    assert.equal(await db.outbox.where('entityType').equals('inventory').count(), 1);
    const outgoing = await prepareSyncBatch('purchase-order-outbox-peer', 50);
    assert.equal(outgoing.operations.filter((item) => item.entityType === 'purchase_order').length, 4);
    assert.equal(outgoing.operations.some((item) => item.entityType === 'inventory' && item.entityId === receipt.batch.id), true);
    const mapping: SupplierInvoiceAccountMapping = {
      inventory: { code: '1401', title: 'Inventory' },
      accountsPayable: { code: '2101', title: 'Accounts payable' },
      purchasePriceVariance: { code: '5101', title: 'Purchase price variance' },
      bank: { code: '1101', title: 'Operating bank' },
    };
    await createSupplierInvoiceAtomically({
      id: 'SI-OUTBOX-1', supplierInvoiceReference: 'INV-OUTBOX-1',
      invoiceDate: '2026-12-17', dueDate: '2027-01-17',
      supplierName: 'Supplier Outbox', purchaseOrderId: draft.id,
      lines: [{ sku: 'SKU-OUTBOX-1', quantity: 2, unitPrice: 100 }],
    }, mapping, 'accountant', 'supplier-invoice-outbox-op');
    assert.equal(await db.outbox.where('entityType').equals('supplier_invoice').count(), 1);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('sync preserves causal ordering when the outbox is delivered in bounded batches', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const operations = ['causal-op-001', 'causal-op-002', 'causal-op-003'];
    for (let index = 0; index < operations.length; index += 1) {
      await createInvoiceAtomically({
        id: `CAUSAL-INVOICE-${index + 1}`,
        counterparty: 'طرف حساب ترتیب عملیات',
        docNumber: `CAUSAL-${index + 1}`,
        dueDate: '۱۴۰۵/۱۰/۰۱',
        amount: 1000 + index,
        type: 'ar',
        status: 'current',
        statusLabel: 'جاری',
      }, 'accountant', operations[index]);
    }

    // Settings metadata is intentionally outside the accounting causal chain.
    await db.outbox.add({
      operationId: 'causal-settings-op',
      entityType: 'settings',
      entityId: 'workspace.settings',
      operation: 'update',
      payload: { theme: 'dark' },
      status: 'pending',
      createdAt: '2099-12-17T00:00:00.500Z',
      updatedAt: '2099-12-17T00:00:00.500Z',
      retryCount: 0,
    });

    const first = await prepareSyncBatch('causal-peer', 1);
    assert.deepEqual(first.operations.map((item) => item.operationId), ['causal-op-001']);
    assert.equal(first.operations[0].originSequence, 1);
    await markSyncBatchSent('causal-peer', ['causal-op-001']);
    await acknowledgeSyncBatch(first.sourceDeviceId, 'causal-peer', ['causal-op-001']);

    const second = await prepareSyncBatch('causal-peer', 1);
    assert.deepEqual(second.operations.map((item) => item.operationId), ['causal-op-002']);
    assert.equal(second.operations[0].originSequence, 2);
    assert.equal(second.operations[0].previousOperationId, 'causal-op-001');
    await markSyncBatchSent('causal-peer', ['causal-op-002']);
    await acknowledgeSyncBatch(second.sourceDeviceId, 'causal-peer', ['causal-op-002']);

    const third = await prepareSyncBatch('causal-peer', 1);
    assert.deepEqual(third.operations.map((item) => item.operationId), ['causal-op-003']);
    assert.equal(third.operations[0].originSequence, 3);
    assert.equal(third.operations[0].previousOperationId, 'causal-op-002');
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('sync blocks a later causal operation until its missing predecessor is applied', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const identity = await getOrCreateSyncIdentity();
    const invoice = (id: string, docNumber: string) => ({
      id, counterparty: 'طرف حساب زنجیره همگام‌سازی',
      docNumber, dueDate: '۱۴۰۵/۱۰/۰۱', amount: 2500,
      type: 'ar' as const, status: 'current' as const, statusLabel: 'جاری',
    });
    const predecessor = {
      operationId: 'causal-predecessor-op',
      entityType: 'invoice' as const,
      entityId: 'CAUSAL-PREDECESSOR-INVOICE',
      operation: 'create' as const,
      payload: invoice('CAUSAL-PREDECESSOR-INVOICE', 'CAUSAL-PRE-1'),
      status: 'pending' as const,
      createdAt: '2026-12-17T10:00:00.000Z',
      updatedAt: '2026-12-17T10:00:00.000Z',
      retryCount: 0,
    };
    const successor = {
      operationId: 'causal-successor-op',
      entityType: 'invoice' as const,
      entityId: 'CAUSAL-SUCCESSOR-INVOICE',
      operation: 'create' as const,
      payload: invoice('CAUSAL-SUCCESSOR-INVOICE', 'CAUSAL-SUC-1'),
      status: 'pending' as const,
      createdAt: '2026-12-17T10:00:01.000Z',
      updatedAt: '2026-12-17T10:00:01.000Z',
      retryCount: 0,
    };
    const successorBatch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'causal-source-device',
      targetDeviceId: identity.deviceId,
      operationOrder: [predecessor.operationId, successor.operationId],
      outbox: [successor],
    });
    await receiveSyncBatch(successorBatch);
    await assert.rejects(
      resolveSyncInboxOperation(successor.operationId, 'accountant'),
      /پیش‌نیاز حل‌نشده دارد/,
    );

    const predecessorBatch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'causal-source-device',
      targetDeviceId: identity.deviceId,
      operationOrder: [predecessor.operationId, successor.operationId],
      outbox: [predecessor],
    });
    await receiveSyncBatch(predecessorBatch);
    await resolveSyncInboxOperation(predecessor.operationId, 'accountant');
    await resolveSyncInboxOperation(successor.operationId, 'accountant');

    const db = await openHesabDatabase();
    assert.equal((await db.invoices.get(predecessor.entityId))?.docNumber, 'CAUSAL-PRE-1');
    assert.equal((await db.invoices.get(successor.entityId))?.docNumber, 'CAUSAL-SUC-1');
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});


test('sync rechecks conflicts at apply time when local data changes after inbox staging', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');
  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();
    const identity = await getOrCreateSyncIdentity();
    const remoteInvoice = {
      id: 'SYNC-STAGED-TOCTOU-INVOICE',
      counterparty: 'طرف حساب همتا',
      docNumber: 'TOCTOU-REMOTE-01',
      dueDate: '۱۴۰۵/۱۰/۰۱',
      amount: 125000,
      type: 'ar' as const,
      status: 'current' as const,
      statusLabel: 'جاری',
    };
    const batch = buildSyncBatch({
      workspaceId: identity.workspaceId,
      sourceDeviceId: 'toctou-remote-device',
      targetDeviceId: identity.deviceId,
      outbox: [{
        operationId: 'toctou-remote-invoice-create',
        entityType: 'invoice',
        entityId: remoteInvoice.id,
        operation: 'create',
        payload: remoteInvoice,
        status: 'pending',
        createdAt: '2026-12-17T12:00:00.000Z',
        updatedAt: '2026-12-17T12:00:00.000Z',
        retryCount: 0,
      }],
    });
    const staged = await receiveSyncBatch(batch);
    assert.deepEqual(staged, { accepted: 1, duplicates: 0, conflicts: 0, ready: 1 });
    assert.equal(await db.invoices.get(remoteInvoice.id), undefined);

    const concurrentLocalInvoice = {
      ...remoteInvoice,
      counterparty: 'طرف حساب محلی',
      docNumber: 'TOCTOU-LOCAL-01',
      amount: 100000,
    };
    await createInvoiceAtomically(concurrentLocalInvoice, 'accountant');

    await assert.rejects(
      resolveSyncInboxOperation('toctou-remote-invoice-create', 'manager'),
      /انتخاب نسخه محلی یا نسخه دستگاه مقابل/,
    );
    assert.equal((await db.invoices.get(remoteInvoice.id))?.amount, 100000);
    assert.equal(
      (await listSyncInboxRecords()).find((item) => item.operationId === 'toctou-remote-invoice-create')?.status,
      'ready',
    );

    const accepted = await resolveSyncInboxOperation(
      'toctou-remote-invoice-create', 'manager', 'accept_remote',
    );
    assert.equal(accepted.keptLocal, false);
    assert.equal((await db.invoices.get(remoteInvoice.id))?.amount, 125000);
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});
