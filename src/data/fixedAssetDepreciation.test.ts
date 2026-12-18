import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDepreciationJournal } from './accountingCore';
import type { FixedAsset } from '../types';

const asset: FixedAsset = {
  id: 'FA-TEST-1',
  code: 'FA-TEST-1',
  name: 'دارایی آزمون',
  category: 'ماشین‌آلات انبار',
  acquisitionDate: '۱۴۰۴/۰۱/۰۱',
  cost: 120_000_000,
  accumulatedDepreciation: 0,
  usefulLifeYears: 5,
  method: 'خط مستقیم',
  status: 'فعال',
};

test('builds a balanced monthly straight-line depreciation voucher', () => {
  const result = buildDepreciationJournal({ assets: [asset], docNumber: 'DEP-TEST', date: '۱۴۰۴/۰۹/۳۰' });
  assert.equal(result.monthlyByAssetId[asset.id], 2_000_000);
  assert.equal(result.journal?.voucherType, 'استهلاک');
  assert.equal(result.journal?.status, 'قطعی');
  assert.equal(result.journal?.debit, 2_000_000);
  assert.equal(result.journal?.credit, 2_000_000);
  assert.equal(result.journal?.lineItems?.reduce((sum, line) => sum + line.debit, 0), 2_000_000);
  assert.equal(result.journal?.lineItems?.reduce((sum, line) => sum + line.credit, 0), 2_000_000);
});

test('caps the final straight-line month at the remaining depreciable amount', () => {
  const nearlyDepreciated = { ...asset, accumulatedDepreciation: 119_500_000 };
  const result = buildDepreciationJournal({ assets: [nearlyDepreciated], docNumber: 'DEP-LAST', date: '۱۴۰۴/۱۰/۳۰' });
  assert.equal(result.monthlyByAssetId[asset.id], 500_000);
  assert.equal(result.journal?.debit, 500_000);
});

test('uses the existing 25 percent annual declining-balance policy on net book value', () => {
  const declining = { ...asset, method: 'نزولی' as const, accumulatedDepreciation: 24_000_000 };
  const result = buildDepreciationJournal({ assets: [declining], docNumber: 'DEP-DECL', date: '۱۴۰۴/۰۹/۳۰' });
  assert.equal(result.monthlyByAssetId[asset.id], 2_000_000);
});

test('does not create depreciation for fully depreciated or disposed assets', () => {
  const full = { ...asset, accumulatedDepreciation: asset.cost };
  const disposed = { ...asset, id: 'FA-DISPOSED', status: 'خارج از رده' as const };
  const result = buildDepreciationJournal({ assets: [full, disposed], docNumber: 'DEP-NONE', date: '۱۴۰۴/۰۹/۳۰' });
  assert.equal(result.journal, null);
  assert.deepEqual(result.monthlyByAssetId, {});
});
