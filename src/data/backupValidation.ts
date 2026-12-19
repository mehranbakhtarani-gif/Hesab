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
  'filterPresets', 'accounts', 'parties', 'employees', 'costCenters', 'importDossiers',
  'bomFormulas', 'subcontractJobs', 'pairedPeers', 'operators', 'bankLoans', 'dyeLots',
  'warehouseSlips', 'voucherTemplates', 'pettyCash', 'recurringVouchers', 'installments',
  'offlineQueue',
] as const;

const STRING_ARRAY_FIELDS = ['pinnedInvoices', 'lockedFiscalYears'] as const;
const OBJECT_FIELDS = ['company', 'invoiceSettings', 'userPrefs'] as const;

/** Validate supplied backup collections while retaining compatibility with partial legacy backups. */
export function validateBackupPayload(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const backup = value as Record<string, unknown>;
  if ('version' in backup && (!Number.isInteger(backup.version) || Number(backup.version) < 1)) return false;
  if ('exportedAt' in backup && typeof backup.exportedAt !== 'string') return false;
  if ('role' in backup && typeof backup.role !== 'string') return false;

  for (const field of RECORD_ARRAY_FIELDS) {
    if (!(field in backup)) continue;
    const records = backup[field];
    if (!Array.isArray(records) || records.some((record) =>
      !record || typeof record !== 'object' || Array.isArray(record)
    )) return false;
  }
  for (const field of STRING_ARRAY_FIELDS) {
    if (field in backup && (!Array.isArray(backup[field]) ||
      (backup[field] as unknown[]).some((entry) => typeof entry !== 'string'))) return false;
  }
  for (const field of OBJECT_FIELDS) {
    if (field in backup && (!backup[field] || typeof backup[field] !== 'object' || Array.isArray(backup[field]))) return false;
  }
  return true;
}
