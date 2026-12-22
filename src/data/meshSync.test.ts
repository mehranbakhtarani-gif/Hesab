import { DEFAULT_COMPANY_SETTINGS, DEFAULT_INVOICE_SETTINGS } from './accountingData';
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMeshRecordLifecycleEvents, applyMeshRecordTombstones, attachMeshLifecycleEventSnapshot, attachMeshTombstoneSnapshot, filterMeshRecordsByTombstoneEntries, hasConflictingMeshRecordOverlap, isSupportedMeshDeltaBatch, isSupportedMeshDeltaPayload } from './meshSync';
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
  [STORAGE_KEYS.employees, { id: 'e1', personnelCode: 'E1', fullName: 'Employee', nationalId: 'N1', department: 'Finance', roleTitle: 'Clerk', baseMonthlySalaryIrr: 1, housingAllowanceIrr: 0, groceryBonusIrr: 0, childrenCount: 0, active: true }],
  [STORAGE_KEYS.costCenters, { id: 'cc1', code: 'CC1', name: 'Center', manager: 'Manager', monthlyBudgetIrr: 100, actualExpenseIrr: 20, status: 'فعال' }],
  [STORAGE_KEYS.importDossiers, { id: 'd1', cotageNumber: 'C1', supplierName: 'Supplier', customsOffice: 'Customs', goodsDescription: 'Goods', currencyCode: 'USD', foreignTotal: 10, customsDutyIrr: 1, etaDate: '1404/01/01', status: 'در مسیر دریایی' }],
  [STORAGE_KEYS.subcontractJobs, { id: 'sj1', orderNumber: 'SO-1', contractorName: 'Contractor', processType: 'رنگرزی', inputWeightKg: 10, outputWeightKg: 9, wagePerKgIrr: 1, dueDate: '1404/01/02', status: 'در حال تولید' }],
  [STORAGE_KEYS.auditLogs, { id: 'log1', timestamp: '2026-12-20T00:00:00.000Z', user: 'user', role: 'chief_accountant', action: 'create', module: 'ledger', details: 'created' }],
  [STORAGE_KEYS.notifications, { id: 'n1', title: 'Title', subtitle: 'Subtitle', tone: 'info', targetTab: 'overview', read: false }],
  [STORAGE_KEYS.filterPresets, { id: 'fp1', label: 'Preset', filterType: 'all', quickFilter: 'all', onlyNeedsAction: false, onlyCreditOpen: false, onlyFx: false, agingBucket: 'all' }],
  [STORAGE_KEYS.voucherTemplates, { id: 'vt1', label: 'Template', accountCode: '1000', accountName: 'Cash', voucherType: 'general', costCenter: '', description: 'description', amount: 10 }],
  [STORAGE_KEYS.pettyCash, { id: 'pc1', title: 'Fund', custodianName: 'Custodian', accountCode: '1010', ceilingIrr: 100, balanceIrr: 50, lastReplenished: '1404/01/01' }],
  [STORAGE_KEYS.recurringVouchers, { id: 'rv1', title: 'Rent', dayOfMonth: 1, accountCode: '6000', accountName: 'Rent', amountIrr: 10, costCenter: '', active: true }],
  [STORAGE_KEYS.bankLoans, { id: 'bl1', bankName: 'Bank', contractNumber: 'L1', principalIrr: 100, interestRatePct: 10, totalInstallments: 12, paidInstallments: 1, monthlyInstallmentIrr: 10, nextDueDate: '1404/01/01' }],
  [STORAGE_KEYS.dyeLots, { id: 'dl1', lotCode: 'DL1', shadeName: 'Blue', shadeHex: '#0000ff', productName: 'Fabric', dyeHouse: 'Dye', weightKg: 10, cartonCount: 1, qualityStatus: 'تایید QC' }],
  [STORAGE_KEYS.warehouseSlips, { id: 'ws1', slipNumber: 'WS1', date: '1404/01/01', slipType: 'حواله خروج', partyName: 'Customer', warehouse: 'Main', totalWeightKg: 10, driverName: 'Driver', status: 'صادر شده' }],
  [STORAGE_KEYS.bomFormulas, { id: 'bom1', outputSku: 'SKU1', outputName: 'Output', batchSizeKg: 10, wastePct: 1, components: [{ sku: 'RAW1', name: 'Raw', qtyPerBatch: 2 }] }],
  [STORAGE_KEYS.installments, { id: 'ins1', contractNumber: 'I1', customerName: 'Customer', totalAmountIrr: 100, downPaymentIrr: 10, installmentsCount: 9, paidCount: 1, monthlyAmountIrr: 10, nextDueDate: '1404/01/01' }],
  [STORAGE_KEYS.followupNotes, { id: 'fn1', partyId: 'p1', date: '1405/09/29', channel: 'تماس', note: 'Follow-up completed' }],
];

test('clean devices accept initial shared settings and reconciliation snapshots', () => {
  const company = { ...DEFAULT_COMPANY_SETTINGS, companyName: 'Business' };
  const invoiceSettings = { ...DEFAULT_INVOICE_SETTINGS, invoicePrefix: 'INV' };
  const bankReconciliation = {
    version: 1, lastSessionId: 'session-1',
    sessions: [{
      version: 1,
      sourceFileName: 'statement.csv',
      savedAt: '2026-12-20T00:00:00.000Z',
      report: {
        sessionId: 'session-1', createdAt: '2026-12-20T00:00:00.000Z',
        bankAccountCode: '101', rows: [], summary: {}, unmatchedBookLines: [],
      },
    }],
  };
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.company, DEFAULT_COMPANY_SETTINGS, company), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS, invoiceSettings), false);
  assert.equal(hasConflictingMeshRecordOverlap(
    STORAGE_KEYS.bankReconciliation,
    { version: 1, lastSessionId: null, sessions: [] },
    bankReconciliation,
  ), false);
});

test('validates bank reconciliation backup payloads as conflict-safe P2P data', () => {
  const empty = { version: 1, lastSessionId: null, sessions: [] };
  const report = {
    sessionId: 'session-1', createdAt: '2026-12-20T00:00:00.000Z',
    bankAccountCode: '101', rows: [], summary: {}, unmatchedBookLines: [],
  };
  const withSession = {
    version: 1, lastSessionId: 'session-1',
    sessions: [{
      version: 1, report, sourceFileName: 'statement.csv',
      savedAt: '2026-12-20T00:00:00.000Z',
    }],
  };
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.bankReconciliation, empty), true);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.bankReconciliation, withSession), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.bankReconciliation, empty, withSession), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.bankReconciliation, withSession, withSession), false);
  const otherSession = {
    version: 1, lastSessionId: 'session-2',
    sessions: [{
      version: 1, sourceFileName: 'other.csv', savedAt: '2026-12-21T00:00:00.000Z',
      report: { ...report, sessionId: 'session-2' },
    }],
  };
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.bankReconciliation, withSession, otherSession), true);
});

test('replicates deletes only when the remote prior record still matches locally', () => {
  const prior = {
    id: 'employee-1', personnelCode: 'E1', fullName: 'Employee One', nationalId: 'N1',
    department: 'Finance', roleTitle: 'Clerk', baseMonthlySalaryIrr: 100,
    housingAllowanceIrr: 0, groceryBonusIrr: 0, childrenCount: 0, active: true,
  };
  const changedLocally = { ...prior, fullName: 'Employee Changed' };
  const independent = { ...prior, id: 'employee-2', personnelCode: 'E2', fullName: 'Employee Two' };
  assert.equal(isSupportedMeshDeltaBatch([{
    storageKey: STORAGE_KEYS.employees, payload: [], deletedRecords: [prior],
  }]), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.employees, [prior], [], [prior]), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.employees, [changedLocally], [], [prior]), true);
  assert.deepEqual(
    applyMeshRecordTombstones(STORAGE_KEYS.employees, [prior, independent], [prior]),
    [independent],
  );
});

test('receivables follow-up notes merge independent IDs and surface same-note edits or deletes', () => {
  const local = [{ id: 'fn1', partyId: 'p1', date: '1405/09/29', channel: 'تماس', note: 'Called' }];
  const independent = [{ id: 'fn2', partyId: 'p1', date: '1405/09/30', channel: 'پیامک', note: 'Sent reminder' }];
  const edited = [{ ...local[0], note: 'Promised payment' }];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.followupNotes, independent), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.followupNotes, local, independent), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.followupNotes, local, edited), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.followupNotes, edited, [], local), true);
});

test('pinned invoice references are bounded shared IDs and cannot be silently removed', () => {
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.pinnedInvoices, ['INV-1', 'INV-2']), true);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.pinnedInvoices, ['INV-1', 'INV-1']), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.pinnedInvoices, ['INV-1'], ['INV-1', 'INV-2']), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.pinnedInvoices, ['INV-1'], []), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.pinnedInvoices, [], ['INV-1']), true);
});

test('validates fiscal-year locks and never silently accepts a remote unlock', () => {
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.lockedFiscalYears, ['1404', '1405']), true);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.lockedFiscalYears, ['1404', '1404']), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.lockedFiscalYears, ['1404'], ['1404', '1405']), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.lockedFiscalYears, ['1404', '1405'], ['1404']), true);
});

test('validates company and invoice settings as shared object payloads', () => {
  const company = {
    companyName: 'Hesab', nationalId: '1', economicCode: '2', registrationNumber: '3',
    fiscalYear: '1405', taxRate: 10, invoicePrefix: 'INV', moadianMemoryId: '',
    address: 'Tehran', phone: '021', bankInfo: 'Bank',
  };
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.company, company), true);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.company, { ...company, taxRate: '10' }), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.company, company, { ...company }), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.company, company, { ...company, fiscalYear: '1406' }), true);
});

test('accepts supported empty collections and structurally valid business records', () => {
  for (const [key, record] of validRecords) {
    assert.equal(isSupportedMeshDeltaPayload(key, []), true, key);
    assert.equal(isSupportedMeshDeltaPayload(key, [record]), true, key);
  }
});

test('accepts and preserves optional FIFO provenance on P2P warehouse slip records', () => {
  const outbound = {
    ...validRecords.find(([key]) => key === STORAGE_KEYS.warehouseSlips)![1],
    linkedSku: 'SKU-1',
    linkedQty: 4,
    fifoDeducted: true,
    fifoAllocations: [{ layerId: 'fifo-layer-1', qty: 4, unitCost: 125, warehouse: 'Main' }],
  };
  const returned = {
    ...outbound,
    id: 'ws-return-1',
    slipNumber: 'WS-RETURN-1',
    slipType: 'برگه مرجوعی',
    returnOfSlipId: outbound.id,
    fifoAllocations: [{ layerId: 'fifo-layer-1', qty: 2, unitCost: 125, warehouse: 'Main' }],
    linkedQty: 2,
  };
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.warehouseSlips, [outbound, returned]), true);
  assert.deepEqual(JSON.parse(JSON.stringify([outbound, returned])), [outbound, returned]);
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
  assert.equal(isSupportedMeshDeltaBatch(Array.from({ length: 33 }, (_, index) => ({
    storageKey: validRecords[index % validRecords.length][0],
    payload: [],
  }))), false);
});

test('accepts a complete bootstrap batch with both shared settings objects', () => {
  const company = {
    companyName: 'Hesab', nationalId: '1', economicCode: '2', registrationNumber: '3',
    fiscalYear: '1405', taxRate: 10, invoicePrefix: 'INV', moadianMemoryId: '',
    address: 'Tehran', phone: '021', bankInfo: 'Bank',
  };
  const invoiceSettings = {
    template: 'standard', paperSize: 'A4', unitDisplayMode: 'both', accentColor: 'blue',
    logoDataUrl: '', logoPosition: 'right', logoSizePx: 120, columnOrder: [],
    customTitle: '', sellerAddress: '', sellerPhone: '', bankInfo: '', footerTerms: '',
    defaultPaymentTerms: 'cash', defaultVatRate: 10, defaultDiscountPct: 0,
    defaultCurrency: 'IRR', invoicePrefix: 'INV', nextInvoiceSeq: 1,
    showSku: true, showLotAndOrigin: true, showDiscountColumn: true, showVatColumn: true,
    showPartyBalance: true, showAmountInWords: true, showSignatures: true, showTaxQrBox: true,
  };
  assert.equal(isSupportedMeshDeltaBatch([
    { storageKey: STORAGE_KEYS.company, payload: company },
    { storageKey: STORAGE_KEYS.invoiceSettings, payload: invoiceSettings },
  ]), true);
});


test('bootstrap tombstone snapshot is attached to matching changes and prevents stale record resurrection', () => {
  const prior = {
    id: 'employee-deleted-before-pairing', personnelCode: 'E-DEL', fullName: 'Deleted Employee',
    nationalId: 'N-DEL', department: 'Finance', roleTitle: 'Clerk', baseMonthlySalaryIrr: 100,
    housingAllowanceIrr: 0, groceryBonusIrr: 0, childrenCount: 0, active: true,
  };
  const active = { ...prior, id: 'employee-still-active', personnelCode: 'E-ACT', fullName: 'Active Employee' };
  const changes = [{ storageKey: STORAGE_KEYS.employees, payload: [prior, active] }];
  const bootstrapTombstones = [{ storageKey: STORAGE_KEYS.employees, record: prior }];
  const withDeletes = attachMeshTombstoneSnapshot(changes, bootstrapTombstones);

  assert.deepEqual(withDeletes[0].deletedRecords, [prior]);
  assert.equal(isSupportedMeshDeltaBatch(withDeletes), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.employees, [], withDeletes[0].payload, withDeletes[0].deletedRecords), false);
  const merged = applyMeshRecordTombstones(STORAGE_KEYS.employees, withDeletes[0].payload, withDeletes[0].deletedRecords);
  assert.deepEqual(merged, [active]);
  assert.deepEqual(attachMeshTombstoneSnapshot(changes, []), changes);
});


test('causal lifecycle application keeps a record restored after the observed delete', () => {
  const prior = validRecords.find(([key]) => key === STORAGE_KEYS.employees)![1];
  const deletion = {
    id: 'device-a:delete-employee-1', schemaVersion: 1 as const,
    originDeviceId: 'device-a', storageKey: STORAGE_KEYS.employees,
    recordId: 'e1', kind: 'delete' as const, supersedes: [],
  };
  const restoration = {
    ...deletion, id: 'device-a:restore-employee-1',
    kind: 'restore' as const, supersedes: [deletion.id],
  };
  assert.deepEqual(
    applyMeshRecordLifecycleEvents(STORAGE_KEYS.employees, [prior], [restoration, deletion]),
    [prior],
  );
});

test('causal lifecycle application conservatively removes a record with concurrent delete and restore', () => {
  const prior = validRecords.find(([key]) => key === STORAGE_KEYS.employees)![1];
  const deletion = {
    id: 'device-a:delete-concurrent', schemaVersion: 1 as const,
    originDeviceId: 'device-a', storageKey: STORAGE_KEYS.employees,
    recordId: 'e1', kind: 'delete' as const, supersedes: [],
  };
  const concurrentRestore = {
    ...deletion, id: 'device-b:restore-concurrent',
    originDeviceId: 'device-b', kind: 'restore' as const, supersedes: [],
  };
  assert.deepEqual(
    applyMeshRecordLifecycleEvents(STORAGE_KEYS.employees, [prior], [deletion, concurrentRestore]),
    [],
  );
});

test('causal lifecycle application is scoped to the target storage key', () => {
  const prior = validRecords.find(([key]) => key === STORAGE_KEYS.employees)![1];
  const unrelated = {
    id: 'device-a:delete-invoice', schemaVersion: 1 as const,
    originDeviceId: 'device-a', storageKey: STORAGE_KEYS.invoices,
    recordId: 'i1', kind: 'delete' as const, supersedes: [],
  };
  assert.deepEqual(
    applyMeshRecordLifecycleEvents(STORAGE_KEYS.employees, [prior], [unrelated]),
    [prior],
  );
});


test('lifecycle event snapshots attach only to matching batch changes and validate scope', () => {
  const deletion = {
    id: 'device-a:delete-employee-snapshot', schemaVersion: 1 as const,
    originDeviceId: 'device-a', storageKey: STORAGE_KEYS.employees,
    recordId: 'e1', kind: 'delete' as const, supersedes: [],
  };
  const changes = [
    { storageKey: STORAGE_KEYS.employees, payload: [validRecords.find(([key]) => key === STORAGE_KEYS.employees)![1]] },
    { storageKey: STORAGE_KEYS.invoices, payload: [validRecords.find(([key]) => key === STORAGE_KEYS.invoices)![1]] },
  ];
  const attached = attachMeshLifecycleEventSnapshot(changes, [deletion]);
  assert.deepEqual(attached[0].lifecycleEvents, [deletion]);
  assert.equal(attached[1].lifecycleEvents, undefined);
  assert.equal(isSupportedMeshDeltaBatch(attached), true);
  assert.equal(isSupportedMeshDeltaBatch([
    { ...attached[0], lifecycleEvents: [{ ...deletion, storageKey: STORAGE_KEYS.invoices }] },
  ]), false);
  assert.equal(isSupportedMeshDeltaBatch([
    { ...attached[0], lifecycleEvents: [{ ...deletion, supersedes: [deletion.id] }] },
  ]), false);
});


test('lifecycle tombstone filtering excludes only caller-proven exact keys', () => {
  const active = { ...validRecords.find(([key]) => key === STORAGE_KEYS.employees)![1], id: 'employee-active' };
  const restored = { ...active, id: 'employee-restored' };
  const tombstones = [
    { key: `peerTombstone:${STORAGE_KEYS.employees}:employee-restored`, value: { storageKey: STORAGE_KEYS.employees } },
    { key: `peerTombstone:${STORAGE_KEYS.employees}:employee-active`, value: { storageKey: STORAGE_KEYS.employees } },
    { key: `peerTombstone:${STORAGE_KEYS.employees}:employee-restored-extra`, value: { storageKey: STORAGE_KEYS.employees } },
    { key: `peerTombstone:${STORAGE_KEYS.invoices}:employee-restored`, value: { storageKey: STORAGE_KEYS.invoices } },
  ];
  const filtered = filterMeshRecordsByTombstoneEntries(
    STORAGE_KEYS.employees, [restored, active],
    tombstones,
    new Set([`peerTombstone:${STORAGE_KEYS.employees}:employee-restored`]),
  );
  assert.deepEqual(filtered, [restored]);
});
