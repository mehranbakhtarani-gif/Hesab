/** Parse a backup root while removing prototype-sensitive keys from every nested object. */
export function parseBackupRootSafely(jsonText: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(jsonText, (key, value: unknown) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined;
    return value;
  });
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('ساختار ریشه فایل پشتیبان نامعتبر است.');
  }
  return parsed as Record<string, unknown>;
}

const RECORD_ARRAY_FIELDS = [
  'currencies', 'journals', 'invoices', 'purchaseOrders', 'cheques', 'assets',
  'inventory', 'movements', 'fifoLayers', 'bankTxs', 'auditLogs', 'notifications',
  'filterPresets', 'accounts', 'parties', 'followupNotes', 'employees', 'costCenters', 'importDossiers',
  'bomFormulas', 'subcontractJobs', 'operators', 'bankLoans', 'dyeLots',
  'warehouseSlips', 'voucherTemplates', 'pettyCash', 'recurringVouchers', 'installments',
  'offlineQueue',
] as const;

const STRING_ARRAY_FIELDS = ['pinnedInvoices', 'lockedFiscalYears'] as const;
const OBJECT_FIELDS = ['company', 'invoiceSettings', 'userPrefs', 'bankReconciliation'] as const;

// These are the nested record collections that are part of the persisted accounting model.
const NESTED_RECORD_ARRAY_FIELDS: Record<string, readonly string[]> = {
  journals: ['lineItems'],
  invoices: ['items', 'fifoConsumptions'],
  inventory: ['fifoLayers'],
  bomFormulas: ['components'],
  invoiceSettings: ['columnOrder'],
  warehouseSlips: ['fifoAllocations'],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Reject non-JSON values, non-finite numbers, prototype keys, and pathological nesting. */
function isSafeNestedValue(value: unknown, depth = 0): boolean {
  if (depth > 64) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((entry) => isSafeNestedValue(entry, depth + 1));
  if (!isRecord(value)) return false;
  return Object.entries(value).every(([key, entry]) =>
    key !== '__proto__' && key !== 'constructor' && key !== 'prototype' &&
    isSafeNestedValue(entry, depth + 1)
  );
}

function validateWarehouseSlipAllocations(record: Record<string, unknown>): boolean {
  if (!('fifoAllocations' in record)) return true;
  const allocations = record.fifoAllocations;
  return Array.isArray(allocations) && allocations.every((entry) =>
    isRecord(entry) &&
    typeof entry.layerId === 'string' && entry.layerId.trim().length > 0 &&
    typeof entry.warehouse === 'string' && entry.warehouse.trim().length > 0 &&
    typeof entry.qty === 'number' && Number.isFinite(entry.qty) && entry.qty > 0 &&
    typeof entry.unitCost === 'number' && Number.isFinite(entry.unitCost) && entry.unitCost >= 0
  );
}

function validateNestedCollections(record: Record<string, unknown>, fields: readonly string[]): boolean {
  return fields.every((field) => {
    if (!(field in record)) return true;
    const entries = record[field];
    return Array.isArray(entries) && entries.every(isRecord);
  });
}

/** Validate supplied backup collections while retaining compatibility with partial legacy backups. */
export function validateBackupPayload(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value) || !isSafeNestedValue(value)) return false;
  const backup = value;
  if ('version' in backup && (!Number.isInteger(backup.version) || Number(backup.version) < 1)) return false;
  if ('exportedAt' in backup && typeof backup.exportedAt !== 'string') return false;
  if ('role' in backup && typeof backup.role !== 'string') return false;

  for (const field of RECORD_ARRAY_FIELDS) {
    if (!(field in backup)) continue;
    const records = backup[field];
    if (!Array.isArray(records) || !records.every(isRecord)) return false;
    const nestedFields = NESTED_RECORD_ARRAY_FIELDS[field];
    if (nestedFields && !records.every((record) => validateNestedCollections(record, nestedFields))) return false;
    if (field === 'warehouseSlips' && !records.every(validateWarehouseSlipAllocations)) return false;
  }
  for (const field of STRING_ARRAY_FIELDS) {
    if (field in backup && (!Array.isArray(backup[field]) ||
      (backup[field] as unknown[]).some((entry) => typeof entry !== 'string'))) return false;
  }
  for (const field of OBJECT_FIELDS) {
    if (field in backup && !isRecord(backup[field])) return false;
    if (field === 'invoiceSettings' && isRecord(backup[field]) &&
      !validateNestedCollections(backup[field] as Record<string, unknown>, NESTED_RECORD_ARRAY_FIELDS.invoiceSettings)) return false;
    if (field === 'bankReconciliation' && isRecord(backup[field])) {
      const reconciliation = backup[field] as Record<string, unknown>;
      if (reconciliation.version !== 1 || !Array.isArray(reconciliation.sessions)) return false;
      const sessionIds = new Set<string>();
      for (const candidate of reconciliation.sessions) {
        if (!isRecord(candidate) || candidate.version !== 1 ||
            typeof candidate.sourceFileName !== 'string' || typeof candidate.savedAt !== 'string' ||
            !isRecord(candidate.report)) return false;
        const report = candidate.report;
        if (typeof report.sessionId !== 'string' || sessionIds.has(report.sessionId) ||
            !Array.isArray(report.rows) || !report.rows.every(isRecord) ||
            !Array.isArray(report.unmatchedBookLines) || !report.unmatchedBookLines.every(isRecord) ||
            !isRecord(report.summary)) return false;
        sessionIds.add(report.sessionId);
      }
      if (reconciliation.lastSessionId !== null &&
          (typeof reconciliation.lastSessionId !== 'string' || !sessionIds.has(reconciliation.lastSessionId))) return false;
    }
  }
  return true;
}
