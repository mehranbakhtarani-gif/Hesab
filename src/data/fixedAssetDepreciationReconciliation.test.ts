import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileFixedAssetDepreciation } from './fixedAssetDepreciationReconciliation';
import type { FixedAsset, JournalEntry } from '../types';

const asset: FixedAsset = {
  id: 'FA-1', code: 'FA-1', name: 'ماشین‌آلات', category: 'ماشین‌آلات انبار',
  acquisitionDate: '۱۴۰۵/۰۱/۰۱', cost: 120000, accumulatedDepreciation: 10000,
  usefulLifeYears: 10, method: 'خط مستقیم', status: 'فعال',
};

function journal(id: string, date: string, credit: number, debit = 0): JournalEntry {
  return {
    id, docNumber: id, date, description: 'شناسایی استهلاک ماهانه',
    accountCode: '70402', accountName: 'هزینه استهلاک',
    debit: credit, credit, status: 'قطعی', voucherType: 'استهلاک',
    lineItems: [
      { accountCode: '70402', accountName: 'هزینه استهلاک', description: 'استهلاک', debit: credit, credit: 0 },
      { accountCode: '20199', accountName: 'استهلاک انباشته', description: 'استهلاک', debit, credit },
    ],
  };
}

test('reconciles active fixed-asset subledger to accumulated-depreciation GL', () => {
  const result = reconcileFixedAssetDepreciation([asset], [journal('J1', '۱۴۰۵/۰۲/۳۰', 10000)]);
  assert.equal(result.subledgerAccumulated, 10000);
  assert.equal(result.ledgerAccumulated, 10000);
  assert.equal(result.difference, 0);
  assert.equal(result.depreciationJournalCount, 1);
});

test('reports mismatches and duplicate depreciation periods', () => {
  const result = reconcileFixedAssetDepreciation([asset], [
    journal('J1', '۱۴۰۵/۰۲/۳۰', 6000),
    journal('J2', '1405-02-31', 4000),
  ]);
  assert.equal(result.difference, 0);
  assert.deepEqual(result.duplicatePeriods, ['1405/02']);
});

test('ignores drafts and excludes disposed assets from the active subledger', () => {
  const disposed = { ...asset, id: 'FA-2', status: 'خارج از رده' as const, accumulatedDepreciation: 120000 };
  const draft = { ...journal('DRAFT', '۱۴۰۵/۰۳/۳۱', 5000), status: 'پیش‌نویس' as const };
  const result = reconcileFixedAssetDepreciation([asset, disposed], [draft]);
  assert.equal(result.subledgerAccumulated, 10000);
  assert.equal(result.ledgerAccumulated, 0);
  assert.equal(result.difference, -10000);
  assert.equal(result.depreciationJournalCount, 0);
});

test('includes opening and disposal movements in the full GL control-account balance', () => {
  const disposed = { ...asset, id: 'FA-DISPOSED', status: 'خارج از رده' as const, accumulatedDepreciation: 120000 };
  const opening: JournalEntry = {
    ...journal('OPENING', '۱۴۰۵/۰۱/۰۱', 120000),
    voucherType: 'عمومی',
    description: 'مانده افتتاحیه استهلاک انباشته',
  };
  const disposal: JournalEntry = {
    ...journal('DISPOSAL', '۱۴۰۵/۰۴/۱۰', 0, 120000),
    voucherType: 'عمومی',
    description: 'واگذاری دارایی ثابت',
  };
  const result = reconcileFixedAssetDepreciation([disposed], [opening, disposal]);
  assert.equal(result.subledgerAccumulated, 0);
  assert.equal(result.ledgerAccumulated, 0);
  assert.equal(result.difference, 0);
  assert.equal(result.depreciationJournalCount, 0);
  assert.equal(result.postedLedgerLineCount, 2);
});
