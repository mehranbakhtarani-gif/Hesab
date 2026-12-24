import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStorageRecoveryBundle, findDivergentStorageKeys } from './indexedDbVault';

test('does not report semantically equal JSON copies as divergent when object key order differs', () => {
  const keys = ['journals'];
  assert.deepEqual(
    findDivergentStorageKeys(
      keys,
      { journals: '[{"id":"j-1","amount":125}]' },
      { journals: [{ amount: 125, id: 'j-1' }] },
    ),
    [],
  );
});

test('reports different non-empty copies without choosing a winner', () => {
  const keys = ['journals', 'invoices'];
  assert.deepEqual(
    findDivergentStorageKeys(
      keys,
      { journals: '[{"id":"old"}]', invoices: null },
      { journals: [{ id: 'new' }], invoices: [{ id: 'inv-1' }] },
    ),
    ['journals'],
  );
});

test('treats malformed non-empty local data as a conflict rather than overwriting it', () => {
  assert.deepEqual(
    findDivergentStorageKeys(['journals'], { journals: '{broken' }, { journals: [] }),
    ['journals'],
  );
});

test('recovery bundle preserves both divergent copies without selecting a winner', () => {
  const bundle = buildStorageRecoveryBundle(
    ['journals', 'invoices'],
    { journals: '[{"id":"local"}]', invoices: null },
    { journals: [{ id: 'vault' }], invoices: [{ id: 'invoice-1' }] },
    '2026-12-19T12:00:00.000Z',
  );
  assert.equal(bundle.format, 'hesab-storage-recovery-v1');
  assert.equal(bundle.exportedAt, '2026-12-19T12:00:00.000Z');
  assert.equal(bundle.conflicts.length, 1);
  assert.equal(bundle.conflicts[0].localStorageRaw, '[{"id":"local"}]');
  assert.deepEqual(bundle.conflicts[0].indexedDbValue, [{ id: 'vault' }]);
  assert.equal(bundle.conflicts[0].indexedDbPresent, true);
});

test('recovery bundle retains malformed localStorage text for manual inspection', () => {
  const bundle = buildStorageRecoveryBundle(
    ['journals'],
    { journals: '{invalid-json' },
    { journals: [{ id: 'vault-copy' }] },
    '2026-12-19T12:00:00.000Z',
  );
  assert.equal(bundle.conflicts[0].localStorageRaw, '{invalid-json');
  assert.deepEqual(bundle.conflicts[0].indexedDbValue, [{ id: 'vault-copy' }]);
});


test('does not classify inaccessible localStorage as an empty mirror or a data conflict', () => {
  assert.deepEqual(
    findDivergentStorageKeys(['journals'], { journals: undefined }, { journals: [{ id: 'durable' }] }),
    [],
  );
  const bundle = buildStorageRecoveryBundle(
    ['journals'],
    { journals: undefined },
    { journals: [{ id: 'durable' }] },
    '2026-12-24T00:00:00.000Z',
  );
  assert.deepEqual(bundle.conflicts, []);
});

test('canonical empty IndexedDB collections are not silently replaced by stale populated mirrors', () => {
  const localValues = { journals: '[{"id":"stale-local"}]' };
  const indexedDbValues = { journals: [] };

  assert.deepEqual(findDivergentStorageKeys(['journals'], localValues, indexedDbValues), ['journals']);

  const bundle = buildStorageRecoveryBundle(
    ['journals'],
    localValues,
    indexedDbValues,
    '2026-12-24T00:00:00.000Z',
  );
  assert.equal(bundle.conflicts.length, 1);
  assert.equal(bundle.conflicts[0].localStorageRaw, '[{"id":"stale-local"}]');
  assert.equal(bundle.conflicts[0].indexedDbPresent, true);
  assert.deepEqual(bundle.conflicts[0].indexedDbValue, []);
});
