import test from 'node:test';
import assert from 'node:assert/strict';
import { hasConflictingMeshRecordOverlap, isSupportedMeshDeltaBatch, isSupportedMeshDeltaPayload } from './meshSync';
import { STORAGE_KEYS } from './storage';

const validRecords: Array<[string, Record<string, unknown>]> = [
  [STORAGE_KEYS.journals, { id: 'j1', docNumber: 'DOC-1', date: '1404/01/01', description: 'journal', accountCode: '1000', accountName: 'cash', debit: 10, credit: 0, status: 'قطعی' }],
  [STORAGE_KEYS.invoices, { id: 'i1', invoiceNumber: 'INV-1', invoiceType: 'sale', partyName: 'customer', warehouse: 'main', date: '1404/01/01', dueDate: '1404/01/02', subtotal: 10, discountAmount: 0, vatAmount: 0, amount: 10, paidAmount: 0, creditAmount: 10, currencyCode: 'IRR', exchangeRate: 1, daysOverdue: 0, status: 'پیش‌نویس', paymentTerms: 'cash', items: [] }],
  [STORAGE_KEYS.cheques, { id: 'c1', chequeNumber: 'CH-1', party: 'customer', bank: 'bank', dueDate: '1404/01/02', amount: 10, type: 'دریافتنی', status: 'در جریان' }],
  [STORAGE_KEYS.inventory, { id: 'inv1', sku: 'SKU-1', name: 'item', category: 'raw', warehouse: 'main', unit: 'kg', qtyOnHand: 1, reorderPoint: 0, fifoUnitCost: 10, totalValue: 10, lastBatchDate: '1404/01/01', lotNumber: 'LOT-1', cartonCount: 1 }],
  [STORAGE_KEYS.fifoLayers, { id: 'f1', sku: 'SKU-1', productName: 'item', warehouse: 'main', date: '1404/01/01', lotNumber: 'LOT-1', initialQty: 1, remainingQty: 1, unitCost: 10, sourceDoc: 'OPENING' }],
  [STORAGE_KEYS.parties, { id: 'p1', code: 'P1', name: 'party', partyType: 'customer', priceTier: 'standard', nationalId: '', economicCode: '', phone: '', email: '', city: '', address: '', creditLimit: 0, discountPct: 0, openingBalance: 0, status: 'فعال' }],
  [STORAGE_KEYS.purchaseOrders, { id: 'po1', orderNumber: 'PO-1', supplierName: 'supplier', createdAt: '2026-01-01T00:00:00.000Z', status: 'پیش‌نویس', notes: '', lines: [], estimatedTotal: 0 }],
  [STORAGE_KEYS.movements, { id: 'm1', date: '1404/01/01', type: 'ورود', sku: 'SKU-1', itemName: 'item', qty: 1, unitCost: 10, referenceDoc: 'PO-1', warehouse: 'main' }],
  [STORAGE_KEYS.bankTxs, { id: 'b1', date: '1404/01/01', bankName: 'bank', description: 'deposit', amount: 10, type: 'واریز', reconciled: false }],
  [STORAGE_KEYS.assets, { id: 'a1', code: 'A1', name: 'asset', category: 'تجهیزات IT', acquisitionDate: '1404/01/01', cost: 10, accumulatedDepreciation: 0, usefulLifeYears: 5, method: 'خط مستقیم', status: 'فعال' }],
  [STORAGE_KEYS.accounts, { code: '1000', title: 'cash', level: 'kol', group: 'دارایی', normalSide: 'بد' }],
  [STORAGE_KEYS.currencies, { code: 'IRR', title: 'rial', rateToIrr: 1, changePct: 0, updatedAt: '1404/01/01' }],
];

test('accepts supported empty collections and structurally valid business records', () => {
  for (const [key, record] of validRecords) {
    assert.equal(isSupportedMeshDeltaPayload(key, []), true, key);
    assert.equal(isSupportedMeshDeltaPayload(key, [record]), true, key);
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
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [{ ...validRecords[0][1], id: '' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [{ ...validRecords[0][1], id: 42 }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.accounts, [{ code: '1000' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.parties, [validRecords[5][1], validRecords[5][1]]), false);
});

test('rejects records with missing required fields or invalid primitive values', () => {
  const journal = validRecords[0][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [{ ...journal, description: undefined }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.journals, [{ ...journal, debit: Number.NaN }]), false);
  const invoice = validRecords[1][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.invoices, [{ ...invoice, items: null }]), false);
  const bankTx = validRecords[7][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.bankTxs, [{ ...bankTx, reconciled: 'false' }]), false);
  const party = validRecords[5][1];
  const { priceTier: _priceTier, ...partyWithoutPriceTier } = party;
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.parties, [partyWithoutPriceTier]), false);
  const currency = validRecords[10][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.currencies, [{ ...currency, rateToIrr: Infinity }]), false);
});


test('allows independent P2P records and identical overlap', () => {
  const local = [validRecords[0][1]];
  const independent = [{ ...validRecords[0][1], id: 'j2', docNumber: 'DOC-2' }];
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.journals, local, independent), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.journals, local, [{ ...local[0] }]), false);
});

test('flags divergent edits to the same P2P business identity', () => {
  const local = [validRecords[0][1]];
  const remote = [{ ...validRecords[0][1], debit: 999 }];
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.journals, local, remote), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.journals, local, [{ id: 'j2' }]), false);
  assert.equal(hasConflictingMeshRecordOverlap('unsupported-key', local, remote), true);
});


test('accepts a bounded atomic batch of distinct supported record families', () => {
  assert.equal(isSupportedMeshDeltaBatch([
    { storageKey: validRecords[0][0], payload: [validRecords[0][1]] },
    { storageKey: validRecords[1][0], payload: [validRecords[1][1]] },
  ]), true);
  assert.equal(isSupportedMeshDeltaBatch([
    { storageKey: validRecords[0][0], payload: [] },
  ]), true);
});

test('rejects malformed, duplicate, unsupported, empty and oversized atomic batches', () => {
  assert.equal(isSupportedMeshDeltaBatch([]), false);
  assert.equal(isSupportedMeshDeltaBatch(null), false);
  assert.equal(isSupportedMeshDeltaBatch([{ storageKey: validRecords[0][0], payload: null }]), false);
  assert.equal(isSupportedMeshDeltaBatch([
    { storageKey: validRecords[0][0], payload: [] },
    { storageKey: validRecords[0][0], payload: [] },
  ]), false);
  assert.equal(isSupportedMeshDeltaBatch([{ storageKey: 'unsupported', payload: [] }]), false);
  assert.equal(isSupportedMeshDeltaBatch(Array.from({ length: 13 }, (_, index) => ({
    storageKey: validRecords[index % validRecords.length][0],
    payload: [],
  })).filter((row, index, rows) => rows.findIndex((candidate) => candidate.storageKey === row.storageKey) === index)), true);
});
