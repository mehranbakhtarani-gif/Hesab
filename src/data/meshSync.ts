import { STORAGE_KEYS } from './storage';

type FieldType = 'string' | 'number' | 'boolean' | 'array';

interface MeshRecordSchema {
  identity: 'id' | 'code';
  required: Record<string, FieldType>;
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
  [STORAGE_KEYS.parties, { identity: 'id', required: {
    code: 'string', name: 'string', partyType: 'string', nationalId: 'string',
    economicCode: 'string', phone: 'string', email: 'string', city: 'string',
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
  [STORAGE_KEYS.assets, { identity: 'id', required: {
    code: 'string', name: 'string', category: 'string', acquisitionDate: 'string',
    cost: 'number', accumulatedDepreciation: 'number', usefulLifeYears: 'number',
    method: 'string', status: 'string',
  } }],
  [STORAGE_KEYS.accounts, { identity: 'code', required: {
    title: 'string', level: 'string', group: 'string', normalSide: 'string',
  } }],
  [STORAGE_KEYS.currencies, { identity: 'code', required: {
    title: 'string', rateToIrr: 'number', changePct: 'number', updatedAt: 'string',
  } }],
]);

function hasValidField(value: unknown, type: FieldType): boolean {
  if (type === 'string') return typeof value === 'string' && value.trim().length > 0;
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'boolean') return typeof value === 'boolean';
  return Array.isArray(value);
}

/**
 * Validate the collection and each record before a remote delta can reach
 * durable local storage. Empty arrays are valid (for an empty collection).
 */
export function isSupportedMeshDeltaPayload(storageKey: string, payload: unknown): boolean {
  const schema = MESH_DELTA_SCHEMAS.get(storageKey);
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
    seen.add(identity);
  }
  return true;
}
