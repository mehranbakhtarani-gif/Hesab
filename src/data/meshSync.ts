import { DEFAULT_COMPANY_SETTINGS, DEFAULT_INVOICE_SETTINGS } from './accountingData';
import { isBankReconciliationBackupPayload } from './bankReconciliationStore';
import { STORAGE_KEYS } from './storage';
import {
  resolveMeshRecordLifecycleEvents,
  validateMeshRecordLifecycleEvents,
  type MeshRecordLifecycleEvent,
} from './meshRecordLifecycle';

type FieldType = 'string' | 'number' | 'boolean' | 'array';

interface MeshRecordSchema {
  identity: 'id' | 'code';
  required: Record<string, FieldType>;
}

const MESH_OBJECT_SCHEMAS = new Map<string, Record<string, FieldType>>([
  [STORAGE_KEYS.company, {
    companyName: 'string', nationalId: 'string', economicCode: 'string',
    registrationNumber: 'string', fiscalYear: 'string', taxRate: 'number',
    invoicePrefix: 'string', moadianMemoryId: 'string', address: 'string',
    phone: 'string', bankInfo: 'string',
  }],
  [STORAGE_KEYS.invoiceSettings, {
    template: 'string', paperSize: 'string', unitDisplayMode: 'string',
    accentColor: 'string', logoDataUrl: 'string', logoPosition: 'string',
    logoSizePx: 'number', columnOrder: 'array', customTitle: 'string',
    sellerAddress: 'string', sellerPhone: 'string', bankInfo: 'string',
    footerTerms: 'string', defaultPaymentTerms: 'string', defaultVatRate: 'number',
    defaultDiscountPct: 'number', defaultCurrency: 'string', invoicePrefix: 'string',
    nextInvoiceSeq: 'number', showSku: 'boolean', showLotAndOrigin: 'boolean',
    showDiscountColumn: 'boolean', showVatColumn: 'boolean', showPartyBalance: 'boolean',
    showAmountInWords: 'boolean', showSignatures: 'boolean', showTaxQrBox: 'boolean',
  }],
]);

const MESH_STRING_ARRAY_KEYS = new Set<string>([STORAGE_KEYS.lockedFiscalYears, STORAGE_KEYS.pinnedInvoices]);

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
  [STORAGE_KEYS.followupNotes, { identity: 'id', required: {
    partyId: 'string', date: 'string', channel: 'string', note: 'string',
  } }],
  [STORAGE_KEYS.parties, { identity: 'id', required: {
    code: 'string', name: 'string', partyType: 'string', nationalId: 'string',
    economicCode: 'string', phone: 'string', email: 'string', city: 'string', priceTier: 'string',
    address: 'string', creditLimit: 'number', discountPct: 'number',
    openingBalance: 'number', status: 'string',
  } }],
  [STORAGE_KEYS.purchaseOrders, { identity: 'id', required: {
    orderNumber: 'string', supplierName: 'string', createdAt: 'string', status: 'string',
    notes: 'string', lines: 'array', estimatedTotal: 'number',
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
  [STORAGE_KEYS.employees, { identity: 'id', required: {
    personnelCode: 'string', fullName: 'string', nationalId: 'string', department: 'string',
    roleTitle: 'string', baseMonthlySalaryIrr: 'number', housingAllowanceIrr: 'number',
    groceryBonusIrr: 'number', childrenCount: 'number', active: 'boolean',
  } }],
  [STORAGE_KEYS.costCenters, { identity: 'id', required: {
    code: 'string', name: 'string', manager: 'string', monthlyBudgetIrr: 'number',
    actualExpenseIrr: 'number', status: 'string',
  } }],
  [STORAGE_KEYS.importDossiers, { identity: 'id', required: {
    cotageNumber: 'string', supplierName: 'string', customsOffice: 'string', goodsDescription: 'string',
    currencyCode: 'string', foreignTotal: 'number', customsDutyIrr: 'number', etaDate: 'string', status: 'string',
  } }],
  [STORAGE_KEYS.subcontractJobs, { identity: 'id', required: {
    orderNumber: 'string', contractorName: 'string', processType: 'string', inputWeightKg: 'number',
    outputWeightKg: 'number', wagePerKgIrr: 'number', dueDate: 'string', status: 'string',
  } }],
  [STORAGE_KEYS.auditLogs, { identity: 'id', required: {
    timestamp: 'string', user: 'string', role: 'string', action: 'string', module: 'string', details: 'string',
  } }],
  [STORAGE_KEYS.notifications, { identity: 'id', required: {
    title: 'string', subtitle: 'string', tone: 'string', targetTab: 'string',
  } }],
  [STORAGE_KEYS.filterPresets, { identity: 'id', required: {
    label: 'string', filterType: 'string', quickFilter: 'string', onlyNeedsAction: 'boolean',
    onlyCreditOpen: 'boolean', onlyFx: 'boolean', agingBucket: 'string',
  } }],
  [STORAGE_KEYS.voucherTemplates, { identity: 'id', required: {
    label: 'string', accountCode: 'string', accountName: 'string', voucherType: 'string',
    costCenter: 'string', description: 'string', amount: 'number',
  } }],
  [STORAGE_KEYS.pettyCash, { identity: 'id', required: {
    title: 'string', custodianName: 'string', accountCode: 'string', ceilingIrr: 'number',
    balanceIrr: 'number', lastReplenished: 'string',
  } }],
  [STORAGE_KEYS.recurringVouchers, { identity: 'id', required: {
    title: 'string', dayOfMonth: 'number', accountCode: 'string', accountName: 'string',
    amountIrr: 'number', costCenter: 'string', active: 'boolean',
  } }],
  [STORAGE_KEYS.bankLoans, { identity: 'id', required: {
    bankName: 'string', contractNumber: 'string', principalIrr: 'number', interestRatePct: 'number',
    totalInstallments: 'number', paidInstallments: 'number', monthlyInstallmentIrr: 'number', nextDueDate: 'string',
  } }],
  [STORAGE_KEYS.dyeLots, { identity: 'id', required: {
    lotCode: 'string', shadeName: 'string', shadeHex: 'string', productName: 'string',
    dyeHouse: 'string', weightKg: 'number', cartonCount: 'number', qualityStatus: 'string',
  } }],
  [STORAGE_KEYS.warehouseSlips, { identity: 'id', required: {
    slipNumber: 'string', date: 'string', slipType: 'string', partyName: 'string',
    warehouse: 'string', totalWeightKg: 'number', driverName: 'string', status: 'string',
  } }],
  [STORAGE_KEYS.bomFormulas, { identity: 'id', required: {
    outputSku: 'string', outputName: 'string', batchSizeKg: 'number', wastePct: 'number', components: 'array',
  } }],
  [STORAGE_KEYS.installments, { identity: 'id', required: {
    contractNumber: 'string', customerName: 'string', totalAmountIrr: 'number', downPaymentIrr: 'number',
    installmentsCount: 'number', paidCount: 'number', monthlyAmountIrr: 'number', nextDueDate: 'string',
  } }],
]);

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
export function isSupportedMeshDeltaPayload(storageKey: string, payload: unknown): boolean {
  if (storageKey === STORAGE_KEYS.bankReconciliation) {
    return isBankReconciliationBackupPayload(payload);
  }
  if (MESH_STRING_ARRAY_KEYS.has(storageKey)) {
    return Array.isArray(payload) && payload.length <= 100 &&
      payload.every((item) => typeof item === 'string' && item.trim().length > 0) &&
      new Set(payload).size === payload.length;
  }
  const objectSchema = MESH_OBJECT_SCHEMAS.get(storageKey);
  if (objectSchema) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
    const value = payload as Record<string, unknown>;
    return Object.entries(objectSchema).every(([field, type]) =>
      hasValidField(value[field], type));
  }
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


function stableMeshJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableMeshJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableMeshJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

/** Validate an atomic multi-key P2P operation before touching local state. */
export function isSupportedMeshDeltaBatch(
  changes: unknown,
): changes is Array<{ storageKey: string; payload: unknown; deletedRecords?: unknown[]; lifecycleEvents?: MeshRecordLifecycleEvent[]; lifecycleEventsV2?: unknown[] }> {
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 32) return false;
  const seen = new Set<string>();
  for (const change of changes) {
    if (!change || typeof change !== 'object' || Array.isArray(change)) return false;
    const candidate = change as Record<string, unknown>;
    if (typeof candidate.storageKey !== 'string' || seen.has(candidate.storageKey) ||
        !isSupportedMeshDeltaPayload(candidate.storageKey, candidate.payload)) return false;
    if (candidate.deletedRecords !== undefined &&
        (!Array.isArray(candidate.deletedRecords) ||
          !isSupportedMeshDeltaPayload(candidate.storageKey, candidate.deletedRecords))) return false;
    if (candidate.lifecycleEvents !== undefined) {
      try {
        validateMeshRecordLifecycleEvents(candidate.lifecycleEvents);
        if ((candidate.lifecycleEvents as MeshRecordLifecycleEvent[])
          .some((event) => event.storageKey !== candidate.storageKey)) return false;
      } catch {
        return false;
      }
    }
    if (candidate.lifecycleEventsV2 !== undefined &&
        !Array.isArray(candidate.lifecycleEventsV2)) return false;
    seen.add(candidate.storageKey);
  }
  return true;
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
  deletedRecords: unknown[] = [],
): boolean {
  if (storageKey === STORAGE_KEYS.bankReconciliation) {
    const local = localPayload as { sessions?: unknown[]; lastSessionId?: unknown } | null;
    if (local && Array.isArray(local.sessions) && local.sessions.length === 0 && local.lastSessionId == null) return false;
    return stableMeshJson(localPayload) !== stableMeshJson(incomingPayload);
  }
  if (MESH_STRING_ARRAY_KEYS.has(storageKey)) {
    if (!Array.isArray(localPayload) || !Array.isArray(incomingPayload)) return true;
    if (storageKey === STORAGE_KEYS.pinnedInvoices) {
      // Pin/unpin is a user choice, not a monotonic set operation. Any divergent
      // list requires explicit review so a stale peer cannot resurrect a pin.
      return stableMeshJson(localPayload) !== stableMeshJson(incomingPayload);
    }
    const incoming = new Set(incomingPayload.filter((item): item is string => typeof item === 'string'));
    // Fiscal-year locks are monotonic: a remote payload may add locks, but it
    // may not silently remove a lock already present locally.
    return localPayload.some((item) => typeof item !== 'string' || !incoming.has(item));
  }
  if (MESH_OBJECT_SCHEMAS.has(storageKey)) {
    if (storageKey === STORAGE_KEYS.company && stableMeshJson(localPayload) === stableMeshJson(DEFAULT_COMPANY_SETTINGS)) return false;
    if (storageKey === STORAGE_KEYS.invoiceSettings && stableMeshJson(localPayload) === stableMeshJson(DEFAULT_INVOICE_SETTINGS)) return false;
    return stableMeshJson(localPayload) !== stableMeshJson(incomingPayload);
  }
  const schema = MESH_DELTA_SCHEMAS.get(storageKey);
  if (!schema || !Array.isArray(localPayload) || !Array.isArray(incomingPayload)) return true;
  const localById = new Map<string, unknown>();
  for (const row of localPayload) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const id = (row as Record<string, unknown>)[schema.identity];
    if (typeof id === 'string') localById.set(id, row);
  }
  for (const deleted of deletedRecords) {
    if (!deleted || typeof deleted !== 'object' || Array.isArray(deleted)) return true;
    const id = (deleted as Record<string, unknown>)[schema.identity];
    if (typeof id !== 'string') return true;
    if (localById.has(id) && stableMeshJson(localById.get(id)) !== stableMeshJson(deleted)) return true;
  }
  for (const row of incomingPayload) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const id = (row as Record<string, unknown>)[schema.identity];
    if (typeof id !== 'string' || !localById.has(id)) continue;
    if (stableMeshJson(localById.get(id)) !== stableMeshJson(row)) return true;
  }
  return false;
}


export function getMeshRecordIdentityField(storageKey: string): string | null {
  return MESH_DELTA_SCHEMAS.get(storageKey)?.identity ?? null;
}

/** Attach immutable lifecycle events only to their matching collection change. */
export function attachMeshLifecycleEventSnapshot<
  T extends { storageKey: string; lifecycleEvents?: MeshRecordLifecycleEvent[] }
>(
  changes: T[],
  events: readonly MeshRecordLifecycleEvent[],
): Array<T & { lifecycleEvents?: MeshRecordLifecycleEvent[] }> {
  validateMeshRecordLifecycleEvents(events);
  return changes.map((change) => {
    const scoped = events.filter((event) => event.storageKey === change.storageKey);
    return scoped.length
      ? { ...change, lifecycleEvents: [...(change.lifecycleEvents ?? []), ...scoped] }
      : change;
  });
}

/** Attach bootstrap tombstone snapshots to the matching atomic changes. */
export function attachMeshTombstoneSnapshot<T extends { storageKey: string; deletedRecords?: unknown[] }>(
  changes: T[],
  tombstones: Array<{ storageKey: string; record: unknown }>,
): T[] {
  return changes.map((change) => {
    const snapshotDeletes = tombstones
      .filter((entry) => entry.storageKey === change.storageKey)
      .map((entry) => entry.record);
    return snapshotDeletes.length
      ? { ...change, deletedRecords: [...(change.deletedRecords ?? []), ...snapshotDeletes] }
      : change;
  });
}

/** Apply only tombstones whose prior record was validated by the conflict guard. */
export function applyMeshRecordTombstones(
  storageKey: string,
  mergedPayload: unknown,
  deletedRecords: unknown[] = [],
): unknown {
  const schema = MESH_DELTA_SCHEMAS.get(storageKey);
  if (!schema || !Array.isArray(mergedPayload) || !deletedRecords.length) return mergedPayload;
  const ids = new Set(
    deletedRecords
      .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object' && !Array.isArray(row))
      .map((row) => row[schema.identity])
      .filter((id): id is string => typeof id === 'string'),
  );
  return mergedPayload.filter((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return true;
    return !ids.has((row as Record<string, unknown>)[schema.identity] as string);
  });
}


/** Filter durable tombstones while allowing only caller-proven exact causal restorations. */
export function filterMeshRecordsByTombstoneEntries(
  storageKey: string,
  payload: unknown,
  tombstones: ReadonlyArray<{ key: string; value: unknown }>,
  excludedExactKeys: ReadonlySet<string> = new Set(),
): unknown {
  const identityField = getMeshRecordIdentityField(storageKey);
  if (!identityField || !Array.isArray(payload)) return payload;
  const prefix = `peerTombstone:${storageKey}:`;
  const tombstonedIds = new Set(
    tombstones
      .filter(({ key }) => key.startsWith(prefix) && !excludedExactKeys.has(key))
      .map(({ key }) => key.slice(prefix.length)),
  );
  return payload.filter((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return true;
    const id = (row as Record<string, unknown>)[identityField];
    return typeof id !== 'string' || !tombstonedIds.has(id);
  });
}

/**
 * Apply causal lifecycle state to a validated collection before conflict
 * resolution. Unlike legacy tombstone filtering, a restore can supersede only
 * the exact delete operations it observed; concurrent deletes remain dominant.
 */
export function applyMeshRecordLifecycleEvents(
  storageKey: string,
  payload: unknown,
  events: readonly MeshRecordLifecycleEvent[] = [],
): unknown {
  validateMeshRecordLifecycleEvents(events);
  const relevant = events.filter((event) => event.storageKey === storageKey);
  if (!relevant.length) return payload;
  const identityField = getMeshRecordIdentityField(storageKey);
  if (!identityField || !Array.isArray(payload)) {
    throw new Error('Lifecycle events cannot be applied to this P2P collection.');
  }
  const states = new Map<string, 'present' | 'deleted' | 'conflict'>();
  for (const event of relevant) {
    if (!states.has(event.recordId)) {
      states.set(event.recordId,
        resolveMeshRecordLifecycleEvents(relevant, storageKey, event.recordId).state);
    }
  }
  return payload.filter((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return true;
    const recordId = (row as Record<string, unknown>)[identityField];
    if (typeof recordId !== 'string') return true;
    return states.get(recordId) !== 'deleted';
  });
}
