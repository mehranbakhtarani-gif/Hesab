import { SHARED_STORAGE_KEY_MAP, STORAGE_KEYS } from './storage';

type FieldType = 'string' | 'number' | 'boolean' | 'array';

interface MeshRecordSchema {
  identity: 'id' | 'code';
  required: Record<string, FieldType>;
  nonEmpty?: string[];
}

const MESH_DELTA_SCHEMAS = new Map<string, MeshRecordSchema>([
  [STORAGE_KEYS.journals, { identity: 'id', required: {
    docNumber: 'string', date: 'string', description: 'string', accountCode: 'string',
    accountName: 'string', debit: 'number', credit: 'number', status: 'string',
  } }],
  [STORAGE_KEYS.invoices, { identity: 'id', required: {
    invoiceNumber: 'string', invoiceType: 'string', partyName: 'string', warehouse: 'string',
    date: 'string', dueDate: 'string', subtotal: 'number', discountAmount: 'number',
    vatAmount: 'number', amount: 'number', paidAmount: 'number', creditAmount: 'number',
    currencyCode: 'string', exchangeRate: 'number', daysOverdue: 'number',
    status: 'string', paymentTerms: 'string', items: 'array',
  } }],
  [STORAGE_KEYS.cheques, { identity: 'id', required: {
    chequeNumber: 'string', party: 'string', bank: 'string', dueDate: 'string',
    amount: 'number', type: 'string', status: 'string',
  } }],
  [STORAGE_KEYS.inventory, { identity: 'id', required: {
    sku: 'string', name: 'string', category: 'string', warehouse: 'string', unit: 'string',
    qtyOnHand: 'number', reorderPoint: 'number', fifoUnitCost: 'number',
    totalValue: 'number', lastBatchDate: 'string', lotNumber: 'string', cartonCount: 'number',
  } }],
  [STORAGE_KEYS.fifoLayers, { identity: 'id', required: {
    sku: 'string', productName: 'string', warehouse: 'string', date: 'string',
    lotNumber: 'string', initialQty: 'number', remainingQty: 'number',
    unitCost: 'number', sourceDoc: 'string',
  } }],
  [STORAGE_KEYS.purchaseOrders, { identity: 'id', required: {
    orderNumber: 'string', supplierName: 'string', createdAt: 'string', status: 'string',
    notes: 'string', lines: 'array', estimatedTotal: 'number',
  } }],
  [STORAGE_KEYS.parties, { identity: 'id', required: {
    code: 'string', name: 'string', partyType: 'string', nationalId: 'string',
    economicCode: 'string', phone: 'string', email: 'string', city: 'string', priceTier: 'string',
    address: 'string', creditLimit: 'number', discountPct: 'number',
    openingBalance: 'number', status: 'string',
  } }],
  [STORAGE_KEYS.movements, { identity: 'id', required: {
    date: 'string', type: 'string', sku: 'string', itemName: 'string',
    qty: 'number', unitCost: 'number', referenceDoc: 'string', warehouse: 'string',
  } }],
  [STORAGE_KEYS.bankTxs, { identity: 'id', required: {
    date: 'string', bankName: 'string', description: 'string', amount: 'number',
    type: 'string', reconciled: 'boolean',
  } }],
  [STORAGE_KEYS.voucherTemplates, { identity: 'id', nonEmpty: ['label', 'accountCode', 'accountName'], required: {
    label: 'string', accountCode: 'string', accountName: 'string', voucherType: 'string',
    costCenter: 'string', description: 'string', amount: 'number',
  } }],
  [STORAGE_KEYS.pettyCash, { identity: 'id', nonEmpty: ['title', 'accountCode'], required: {
    title: 'string', custodianName: 'string', accountCode: 'string',
    ceilingIrr: 'number', balanceIrr: 'number', lastReplenished: 'string',
  } }],
  [STORAGE_KEYS.bankLoans, { identity: 'id', nonEmpty: ['bankName', 'contractNumber'], required: {
    bankName: 'string', contractNumber: 'string', principalIrr: 'number',
    interestRatePct: 'number', totalInstallments: 'number', paidInstallments: 'number',
    monthlyInstallmentIrr: 'number', nextDueDate: 'string',
  } }],
  [STORAGE_KEYS.recurringVouchers, { identity: 'id', nonEmpty: ['title', 'accountCode', 'accountName'], required: {
    title: 'string', dayOfMonth: 'number', accountCode: 'string', accountName: 'string',
    amountIrr: 'number', costCenter: 'string', active: 'boolean',
  } }],
  [STORAGE_KEYS.assets, { identity: 'id', required: {
    code: 'string', name: 'string', category: 'string', acquisitionDate: 'string',
    cost: 'number', accumulatedDepreciation: 'number', usefulLifeYears: 'number',
    method: 'string', status: 'string',
  } }],
  [STORAGE_KEYS.accounts, { identity: 'code', required: {
    title: 'string', level: 'string', group: 'string', normalSide: 'string',
  } }],
  [STORAGE_KEYS.importDossiers, { identity: 'id', nonEmpty: ['cotageNumber', 'supplierName', 'customsOffice', 'goodsDescription', 'currencyCode', 'status'], required: {
    cotageNumber: 'string', supplierName: 'string', customsOffice: 'string',
    goodsDescription: 'string', currencyCode: 'string', foreignTotal: 'number',
    customsDutyIrr: 'number', etaDate: 'string', status: 'string',
  } }],
  [STORAGE_KEYS.employees, { identity: 'id', nonEmpty: ['personnelCode', 'fullName', 'department', 'roleTitle'], required: {
    personnelCode: 'string', fullName: 'string', nationalId: 'string', department: 'string',
    roleTitle: 'string', baseMonthlySalaryIrr: 'number', housingAllowanceIrr: 'number',
    groceryBonusIrr: 'number', childrenCount: 'number', active: 'boolean',
  } }],
  [STORAGE_KEYS.costCenters, { identity: 'id', nonEmpty: ['code', 'name', 'status'], required: {
    code: 'string', name: 'string', manager: 'string', monthlyBudgetIrr: 'number',
    actualExpenseIrr: 'number', status: 'string',
  } }],
  [STORAGE_KEYS.currencies, { identity: 'code', required: {
    title: 'string', rateToIrr: 'number', changePct: 'number', updatedAt: 'string',
  } }],
  [STORAGE_KEYS.dyeLots, { identity: 'id', required: {
    lotCode: 'string', shadeName: 'string', shadeHex: 'string', productName: 'string',
    dyeHouse: 'string', weightKg: 'number', cartonCount: 'number', qualityStatus: 'string',
  } }],
  [STORAGE_KEYS.installments, { identity: 'id', required: {
    contractNumber: 'string', customerName: 'string', totalAmountIrr: 'number',
    downPaymentIrr: 'number', installmentsCount: 'number', paidCount: 'number',
    monthlyAmountIrr: 'number', nextDueDate: 'string',
  } }],
  [STORAGE_KEYS.warehouseSlips, { identity: 'id', required: {
    slipNumber: 'string', date: 'string', slipType: 'string', partyName: 'string',
    warehouse: 'string', totalWeightKg: 'number', driverName: 'string', status: 'string',
  } }],
  [STORAGE_KEYS.bomFormulas, { identity: 'id', required: {
    outputSku: 'string', outputName: 'string', batchSizeKg: 'number',
    wastePct: 'number', components: 'array',
  } }],
  [STORAGE_KEYS.subcontractJobs, { identity: 'id', required: {
    orderNumber: 'string', contractorName: 'string', processType: 'string',
    inputWeightKg: 'number', outputWeightKg: 'number', wagePerKgIrr: 'number',
    dueDate: 'string', status: 'string',
  } }],
]); 

function getMeshRecordSchema(storageKey: string): MeshRecordSchema | undefined {
  const direct = MESH_DELTA_SCHEMAS.get(storageKey);
  if (direct) return direct;
  const legacyStorageKey = Object.entries(SHARED_STORAGE_KEY_MAP)
    .find(([, canonicalRecordKey]) => canonicalRecordKey === storageKey)?.[0];
  return legacyStorageKey ? MESH_DELTA_SCHEMAS.get(legacyStorageKey) : undefined;
}

function hasValidField(value: unknown, type: FieldType): boolean {
  if (type === 'string') return typeof value === 'string';
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'boolean') return typeof value === 'boolean';
  return Array.isArray(value);
}

/**
 * Validate the collection and each record before a remote delta can reach
 * durable local storage. Empty arrays are valid (for an empty collection).
 */
function isLockedFiscalYearsKey(storageKey: string): boolean {
  return storageKey === STORAGE_KEYS.lockedFiscalYears || storageKey === 'lockedFiscalYears';
}

/** Fiscal-year locks are a monotonic set: concurrent devices may add locks, never silently unlock them. */
export function mergeLockedFiscalYears(local: unknown, incoming: unknown): string[] {
  const values = [...(Array.isArray(local) ? local : []), ...(Array.isArray(incoming) ? incoming : [])];
  const merged = new Map<string, string>();
  for (const value of values) {
    if (typeof value !== 'string' || value.trim().length === 0) continue;
    const year = value.trim();
    if (!merged.has(year)) merged.set(year, year);
  }
  return [...merged.values()].sort((left, right) => left.localeCompare(right));
}

function isValidLockedFiscalYearsPayload(payload: unknown): payload is string[] {
  if (!Array.isArray(payload)) return false;
  const seen = new Set<string>();
  for (const value of payload) {
    if (typeof value !== 'string' || value.trim().length === 0 || value !== value.trim() || seen.has(value)) return false;
    seen.add(value);
  }
  return true;
}

export function isSupportedMeshDeltaPayload(storageKey: string, payload: unknown): boolean {
  if (isLockedFiscalYearsKey(storageKey)) return isValidLockedFiscalYearsPayload(payload);
  const schema = getMeshRecordSchema(storageKey);
  if (!schema || !Array.isArray(payload)) return false;

  const seen = new Set<string>();
  for (const record of payload) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
    const value = record as Record<string, unknown>;
    const identity = value[schema.identity];
    if (typeof identity !== 'string' || identity.trim().length === 0 || seen.has(identity)) return false;
    for (const [field, type] of Object.entries(schema.required)) {
      if (!hasValidField(value[field], type)) return false;
    }
    for (const field of schema.nonEmpty ?? []) {
      if (typeof value[field] !== 'string' || value[field].trim().length === 0) return false;
    }
    seen.add(identity);
  }
  return true;
}


function stableMeshJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableMeshJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableMeshJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

/**
 * Detects divergent edits to the same business identity. Independent records
 * can be unioned; an overlapping identity must be reviewed rather than using
 * arrival order as an implicit last-write-wins policy.
 */
export function hasConflictingMeshRecordOverlap(
  storageKey: string,
  localPayload: unknown,
  incomingPayload: unknown,
): boolean {
  if (isLockedFiscalYearsKey(storageKey)) {
    return !isValidLockedFiscalYearsPayload(localPayload) || !isValidLockedFiscalYearsPayload(incomingPayload);
  }
  const schema = getMeshRecordSchema(storageKey);
  if (!schema || !Array.isArray(localPayload) || !Array.isArray(incomingPayload)) return true;
  const localById = new Map<string, unknown>();
  for (const row of localPayload) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const id = (row as Record<string, unknown>)[schema.identity];
    if (typeof id === 'string') localById.set(id, row);
  }
  for (const row of incomingPayload) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const id = (row as Record<string, unknown>)[schema.identity];
    if (typeof id !== 'string' || !localById.has(id)) continue;
    if (stableMeshJson(localById.get(id)) !== stableMeshJson(row)) return true;
  }
  return false;
}
