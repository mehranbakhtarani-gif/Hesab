import test from 'node:test';
import assert from 'node:assert/strict';
import { isSupportedMeshDeltaPayload } from './meshSync';
import { STORAGE_KEYS } from './storage';

test('accepts supported empty collections and records with their configured identities', () => {
  const cases: Array<[string, unknown[]]> = [
    [STORAGE_KEYS.journals, [{ id: 'journal-1' }]],
    [STORAGE_KEYS.invoices, [{ id: 'invoice-1' }]],
    [STORAGE_KEYS.cheques, [{ id: 'cheque-1' }]],
    [STORAGE_KEYS.inventory, [{ id: 'item-1' }]],
    [STORAGE_KEYS.fifoLayers, [{ id: 'fifo-1' }]],
    [STORAGE_KEYS.parties, [{ id: 'party-1' }]],
    [STORAGE_KEYS.movements, [{ id: 'movement-1' }]],
    [STORAGE_KEYS.bankTxs, [{ id: 'bank-tx-1' }]],
    [STORAGE_KEYS.assets, [{ id: 'asset-1' }]],
    [STORAGE_KEYS.accounts, [{ code: '1000' }]],
    [STORAGE_KEYS.currencies, [{ code: 'IRR' }]],
  ];
  for (const [key, records] of cases) {
    assert.equal(isSupportedMeshDeltaPayload(key, []), true, key);
    assert.equal(isSupportedMeshDeltaPayload(key, records), true, key);
  }
});

test('rejects unknown keys, non-array payloads and malformed record elements', () => {
  assert.equal(isSupportedMeshDeltaPayload('unknown-storage-key', []), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, null), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.invoices, { id: 'not-an-array' }), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.inventory, 'serialized-json'), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [null]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, ['not-a-record']), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [[{ id: 'nested' }]]), false);
});

test('rejects missing, blank, wrong-type and duplicate identity values', () => {
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [{}]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [{ id: '' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [{ id: '   ' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [{ id: 42 }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.accounts, [{ id: 'account-1' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.currencies, [{ code: ' ' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.parties, [{ id: 'same' }, { id: 'same' }]), false);
});
