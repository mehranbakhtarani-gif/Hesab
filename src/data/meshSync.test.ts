import test from 'node:test';
import assert from 'node:assert/strict';
import { isSupportedMeshDeltaPayload } from './meshSync';
import { STORAGE_KEYS } from './storage';

test('accepts supported P2P business record collections with array payloads', () => {
  const keys = [
    STORAGE_KEYS.journals, STORAGE_KEYS.invoices, STORAGE_KEYS.cheques,
    STORAGE_KEYS.inventory, STORAGE_KEYS.fifoLayers, STORAGE_KEYS.parties,
    STORAGE_KEYS.movements, STORAGE_KEYS.bankTxs, STORAGE_KEYS.assets,
    STORAGE_KEYS.accounts, STORAGE_KEYS.currencies,
  ];
  for (const key of keys) assert.equal(isSupportedMeshDeltaPayload(key, []), true, key);
});

test('rejects unknown keys and malformed P2P payloads before durable apply', () => {
  assert.equal(isSupportedMeshDeltaPayload('unknown-storage-key', []), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, null), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.invoices, { id: 'not-an-array' }), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.inventory, 'serialized-json'), false);
});
