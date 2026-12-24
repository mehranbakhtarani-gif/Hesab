import test from 'node:test';
import assert from 'node:assert/strict';
import { getMeshRecordIdentityField, getMeshRecordIdentityField, hasConflictingMeshRecordOverlap, isSupportedMeshDeltaPayload, mergeInvoiceSettings } from './meshSync';
import { STORAGE_KEYS } from './storage';
import { DEFAULT_COMPANY_SETTINGS, DEFAULT_INVOICE_SETTINGS } from './accountingData';

const validRecords: Array<[string, Record<string, unknown>]> = [
  [STORAGE_KEYS.journals, { id: 'j1', docNumber: 'DOC-1', date: '1404/01/01', description: 'journal', accountCode: '1000', accountName: 'cash', debit: 10, credit: 0, status: 'قطعی' }],
  [STORAGE_KEYS.invoices, { id: 'i1', invoiceNumber: 'INV-1', invoiceType: 'sale', partyName: 'customer', warehouse: 'main', date: '1404/01/01', dueDate: '1404/01/02', subtotal: 10, discountAmount: 0, vatAmount: 0, amount: 10, paidAmount: 0, creditAmount: 10, currencyCode: 'IRR', exchangeRate: 1, daysOverdue: 0, status: 'پیش‌نویس', paymentTerms: 'cash', items: [] }],
  [STORAGE_KEYS.purchaseOrders, { id: 'po-1', orderNumber: 'PO-1', supplierName: 'supplier', createdAt: '1404/01/01', status: 'draft', notes: '', lines: [], estimatedTotal: 0 }],
  [STORAGE_KEYS.cheques, { id: 'c1', chequeNumber: 'CH-1', party: 'customer', bank: 'bank', dueDate: '1404/01/02', amount: 10, type: 'دریافتنی', status: 'در جریان' }],
  [STORAGE_KEYS.inventory, { id: 'inv1', sku: 'SKU-1', name: 'item', category: 'raw', warehouse: 'main', unit: 'kg', qtyOnHand: 1, reorderPoint: 0, fifoUnitCost: 10, totalValue: 10, lastBatchDate: '1404/01/01', lotNumber: 'LOT-1', cartonCount: 1 }],
  [STORAGE_KEYS.fifoLayers, { id: 'f1', sku: 'SKU-1', productName: 'item', warehouse: 'main', date: '1404/01/01', lotNumber: 'LOT-1', initialQty: 1, remainingQty: 1, unitCost: 10, sourceDoc: 'OPENING' }],
  [STORAGE_KEYS.parties, { id: 'p1', code: 'P1', name: 'party', partyType: 'customer', priceTier: 'standard', nationalId: '', economicCode: '', phone: '', email: '', city: '', address: '', creditLimit: 0, discountPct: 0, openingBalance: 0, status: 'فعال' }],
  [STORAGE_KEYS.movements, { id: 'm1', date: '1404/01/01', type: 'ورود', sku: 'SKU-1', itemName: 'item', qty: 1, unitCost: 10, referenceDoc: 'PO-1', warehouse: 'main' }],
  [STORAGE_KEYS.bankTxs, { id: 'b1', date: '1404/01/01', bankName: 'bank', description: 'deposit', amount: 10, type: 'واریز', reconciled: false }],
  [STORAGE_KEYS.assets, { id: 'a1', code: 'A1', name: 'asset', category: 'تجهیزات IT', acquisitionDate: '1404/01/01', cost: 10, accumulatedDepreciation: 0, usefulLifeYears: 5, method: 'خط مستقیم', status: 'فعال' }],
  [STORAGE_KEYS.accounts, { code: '1000', title: 'cash', level: 'kol', group: 'دارایی', normalSide: 'بد' }],
  [STORAGE_KEYS.importDossiers, { id: 'dos-1', cotageNumber: 'COT-1', supplierName: 'supplier', customsOffice: 'customs', goodsDescription: 'fabric', currencyCode: 'USD', foreignTotal: 100, customsDutyIrr: 10, etaDate: '1404/02/01', status: 'در مسیر دریایی' }],
  [STORAGE_KEYS.employees, { id: 'emp-1', personnelCode: 'E-1', fullName: 'Employee', nationalId: '', department: 'finance', roleTitle: 'accountant', baseMonthlySalaryIrr: 1000000, housingAllowanceIrr: 0, groceryBonusIrr: 0, childrenCount: 0, active: true }],
  [STORAGE_KEYS.costCenters, { id: 'cc-1', code: 'CC-1', name: 'Operations', manager: '', monthlyBudgetIrr: 1000000, actualExpenseIrr: 0, status: 'فعال' }],
  [STORAGE_KEYS.currencies, { code: 'IRR', title: 'rial', rateToIrr: 1, changePct: 0, updatedAt: '1404/01/01' }],
  [STORAGE_KEYS.dyeLots, { id: 'dye-1', lotCode: 'DYE-1', shadeName: 'navy', shadeHex: '#112233', productName: 'fabric', dyeHouse: 'house', weightKg: 20, cartonCount: 2, qualityStatus: 'تایید QC' }],
  [STORAGE_KEYS.installments, { id: 'ins-1', contractNumber: 'INS-1', customerName: 'customer', totalAmountIrr: 1000, downPaymentIrr: 200, installmentsCount: 4, paidCount: 0, monthlyAmountIrr: 200, nextDueDate: '1404/02/01' }],
  [STORAGE_KEYS.warehouseSlips, { id: 'slip-1', slipNumber: 'SLIP-1', date: '1404/01/01', slipType: 'حواله خروج', partyName: 'customer', warehouse: 'main', totalWeightKg: 20, driverName: 'driver', status: 'صادر شده' }],
  [STORAGE_KEYS.bomFormulas, { id: 'bom-1', outputSku: 'OUT-1', outputName: 'fabric', batchSizeKg: 100, wastePct: 2, components: [{ sku: 'RAW-1', name: 'raw', qtyPerBatch: 102 }] }],
  [STORAGE_KEYS.subcontractJobs, { id: 'sub-1', orderNumber: 'SUB-1', contractorName: 'contractor', processType: 'رنگرزی', inputWeightKg: 20, outputWeightKg: 19, wagePerKgIrr: 5000, dueDate: '1404/02/01', status: 'در حال تولید' }],
  [STORAGE_KEYS.voucherTemplates, { id: 'tpl-1', label: 'Rent', accountCode: '6100', accountName: 'Rent expense', voucherType: 'expense', costCenter: '', description: '', amount: 500000 }],
  [STORAGE_KEYS.pettyCash, { id: 'pc-1', title: 'Main petty cash', custodianName: 'Treasurer', accountCode: '1010', ceilingIrr: 1000000, balanceIrr: 500000, lastReplenished: '1404/01/01' }],
  [STORAGE_KEYS.bankLoans, { id: 'loan-1', bankName: 'Bank', contractNumber: 'LN-1', principalIrr: 10000000, interestRatePct: 18, totalInstallments: 12, paidInstallments: 0, monthlyInstallmentIrr: 900000, nextDueDate: '1404/02/01' }],
  [STORAGE_KEYS.recurringVouchers, { id: 'rv-1', title: 'Monthly rent', dayOfMonth: 1, accountCode: '6100', accountName: 'Rent expense', amountIrr: 500000, costCenter: '', active: true }],
];

test('validates company settings as a singleton P2P record and detects divergent edits', () => {
  const company = { ...DEFAULT_COMPANY_SETTINGS };
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.company, company), true);
  assert.equal(isSupportedMeshDeltaPayload('company', company), true);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.company, { ...company, taxRate: Number.NaN }), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.company, { ...company, companyName: undefined }), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.company, company, { ...company }), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.company, company, { ...company, companyName: 'Different company' }), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.company, company, null), true);
});

test('accepts supported empty collections and structurally valid business records', () => {
  for (const [key, record] of validRecords) {
    assert.equal(isSupportedMeshDeltaPayload(key, []), true, key);
    assert.equal(isSupportedMeshDeltaPayload(key, [record]), true, key);
  }
});

test('accepts canonical local-database record keys as aliases for legacy storage keys', () => {
  const journal = validRecords[0][1];
  assert.equal(isSupportedMeshDeltaPayload('journals', [journal]), true);
  assert.equal(isSupportedMeshDeltaPayload('journals', []), true);
  assert.equal(hasConflictingMeshRecordOverlap('journals', [journal], [{ ...journal, debit: 999 }]), true);
  assert.equal(hasConflictingMeshRecordOverlap('journals', [journal], [{ ...journal, id: 'j2' }]), false);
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
  const dyeLot = validRecords[12][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.dyeLots, [{ ...dyeLot, weightKg: Number.NaN }]), false);
  const installment = validRecords[13][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.installments, [{ ...installment, paidCount: 'zero' }]), false);
  const slip = validRecords[14][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.warehouseSlips, [{ ...slip, totalWeightKg: Infinity }]), false);
  const bom = validRecords[15][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.bomFormulas, [{ ...bom, components: null }]), false);
  const subcontract = validRecords[16][1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.subcontractJobs, [{ ...subcontract, wagePerKgIrr: Number.NaN }]), false);
});



test('rejects incomplete employee, cost-center and customs dossier deltas', () => {
  const employee = validRecords.find(([key]) => key === STORAGE_KEYS.employees)![1];
  const costCenter = validRecords.find(([key]) => key === STORAGE_KEYS.costCenters)![1];
  const dossier = validRecords.find(([key]) => key === STORAGE_KEYS.importDossiers)![1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.employees, [{ ...employee, personnelCode: undefined }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.employees, [{ ...employee, active: 'yes' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.costCenters, [{ ...costCenter, monthlyBudgetIrr: '1000' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.costCenters, [{ ...costCenter, name: undefined }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.importDossiers, [{ ...dossier, cotageNumber: undefined }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.importDossiers, [{ ...dossier, foreignTotal: Number.NaN }]), false);
});


test('validates fiscal-year lock sets as unique non-empty year strings', () => {
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.lockedFiscalYears, ['1404', '1405']), true);
  assert.equal(isSupportedMeshDeltaPayload('lockedFiscalYears', []), true);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.lockedFiscalYears, ['1404', '1404']), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.lockedFiscalYears, ['']), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.lockedFiscalYears, [1404]), false);
});

test('tombstones for existing local records require explicit conflict resolution', () => {
  const costCenter = validRecords.find(([key]) => key === STORAGE_KEYS.costCenters)![1];
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.costCenters, [costCenter], [], ['cc-1']), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.costCenters, [], [], ['cc-1']), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.costCenters, [costCenter], [], ['cc-2']), false);
});

test('rejects party records without the required price tier', () => {
  const party = validRecords[5][1];
  const { priceTier: _priceTier, ...partyWithoutPriceTier } = party;
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.parties, [partyWithoutPriceTier]), false);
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


test('rejects malformed petty-cash, bank-loan and recurring-voucher deltas', () => {
  const pettyCash = validRecords.find(([key]) => key === STORAGE_KEYS.pettyCash)![1];
  const bankLoan = validRecords.find(([key]) => key === STORAGE_KEYS.bankLoans)![1];
  const recurring = validRecords.find(([key]) => key === STORAGE_KEYS.recurringVouchers)![1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.pettyCash, [{ ...pettyCash, balanceIrr: Number.NaN }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.pettyCash, [{ ...pettyCash, title: '   ' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.bankLoans, [{ ...bankLoan, totalInstallments: '12' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.bankLoans, [{ ...bankLoan, contractNumber: '' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.recurringVouchers, [{ ...recurring, active: 'true' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.recurringVouchers, [{ ...recurring, accountName: ' ' }]), false);
});


test('rejects malformed voucher-template P2P deltas', () => {
  const template = validRecords.find(([key]) => key === STORAGE_KEYS.voucherTemplates)![1];
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.voucherTemplates, [{ ...template, amount: Number.NaN }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.voucherTemplates, [{ ...template, label: '  ' }]), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.voucherTemplates, [{ ...template, voucherType: 42 }]), false);
});


test('company settings are supported as a singleton P2P record with explicit conflict semantics', () => {
  const local = { ...DEFAULT_COMPANY_SETTINGS };
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.company, local), true);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.company, local, { ...local }), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.company, local, { ...local, companyName: 'Concurrent edit' }), true);
});

test('synchronizes invoice numbering monotonically without overwriting divergent print preferences', () => {
  const local = { ...DEFAULT_INVOICE_SETTINGS, nextInvoiceSeq: 120 };
  const remote = { ...DEFAULT_INVOICE_SETTINGS, nextInvoiceSeq: 124 };
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.invoiceSettings, remote), true);
  assert.deepEqual(mergeInvoiceSettings(local, remote), { ...local, nextInvoiceSeq: 124 });
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.invoiceSettings, local, remote), false);
  assert.equal(hasConflictingMeshRecordOverlap(STORAGE_KEYS.invoiceSettings, local, { ...remote, invoicePrefix: 'ALT-' }), true);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.invoiceSettings, { ...remote, nextInvoiceSeq: 0 }), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.invoiceSettings, { ...remote, nextInvoiceSeq: 1.5 }), false);
  assert.equal(isSupportedMeshDeltaPayload(STORAGE_KEYS.invoiceSettings, { ...remote, showSku: 'yes' }), false);
});


test('resolves P2P deletion identity fields for code-keyed master data', () => {
  assert.equal(getMeshRecordIdentityField(STORAGE_KEYS.accounts), 'code');
  assert.equal(getMeshRecordIdentityField(STORAGE_KEYS.currencies), 'code');
  assert.equal(getMeshRecordIdentityField(STORAGE_KEYS.journals), 'id');
  assert.equal(getMeshRecordIdentityField(STORAGE_KEYS.parties), 'id');
});


test('resolves P2P deletion identity fields for code-keyed master data', () => {
  assert.equal(getMeshRecordIdentityField(STORAGE_KEYS.accounts), 'code');
  assert.equal(getMeshRecordIdentityField(STORAGE_KEYS.currencies), 'code');
  assert.equal(getMeshRecordIdentityField(STORAGE_KEYS.journals), 'id');
  assert.equal(getMeshRecordIdentityField(STORAGE_KEYS.parties), 'id');
});
