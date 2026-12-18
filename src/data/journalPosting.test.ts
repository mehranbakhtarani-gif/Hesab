import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFundTransferLines } from './journalPosting';

test('fund transfer posts destination debit and source credit as separate ledger lines', () => {
  const result = buildFundTransferLines(
    'صندوق مرکزی (۱۰۱۰۱)',
    'بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)',
    15_000_000,
    'انتقال پایان روز'
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.lines.map((line) => [line.accountCode, line.debit, line.credit]), [
    ['10201', 15_000_000, 0],
    ['10101', 0, 15_000_000],
  ]);
  assert.equal(result.lines.reduce((sum, line) => sum + line.debit, 0), 15_000_000);
  assert.equal(result.lines.reduce((sum, line) => sum + line.credit, 0), 15_000_000);
});

test('fund transfer rejects invalid amounts, same accounts, and labels without account codes', () => {
  assert.equal(buildFundTransferLines('صندوق (10101)', 'بانک (10201)', 0, '').ok, false);
  assert.equal(buildFundTransferLines('صندوق (10101)', 'صندوق (10101)', 100, '').ok, false);
  assert.equal(buildFundTransferLines('صندوق', 'بانک', 100, '').ok, false);
});
