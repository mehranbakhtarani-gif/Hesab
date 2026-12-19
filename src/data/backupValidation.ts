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

const ARRAY_FIELDS = [
  'currencies', 'journals', 'invoices', 'purchaseOrders', 'cheques', 'assets',
  'inventory', 'movements', 'fifoLayers', 'bankTxs', 'auditLogs', 'notifications',
  'filterPresets', 'accounts', 'parties', 'employees', 'costCenters', 'importDossiers',
  'bomFormulas', 'pinnedInvoices', 'subcontractJobs', 'pairedPeers', 'operators',
  'bankLoans', 'dyeLots', 'warehouseSlips', 'voucherTemplates', 'pettyCash',
  'recurringVouchers', 'installments', 'offlineQueue', 'lockedFiscalYears',
] as const;

const OBJECT_FIELDS = ['company', 'invoiceSettings', 'userPrefs'] as const;

/** Validate supplied top-level backup fields while retaining partial-backup compatibility. */
export function validateBackupPayload(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const backup = value as Record<string, unknown>;
  if ('version' in backup && (!Number.isInteger(backup.version) || Number(backup.version) < 1)) return false;
  if ('exportedAt' in backup && typeof backup.exportedAt !== 'string') return false;
  if ('role' in backup && typeof backup.role !== 'string') return false;
  for (const field of ARRAY_FIELDS) {
    if (field in backup && !Array.isArray(backup[field])) return false;
  }
  for (const field of OBJECT_FIELDS) {
    if (field in backup && (!backup[field] || typeof backup[field] !== 'object' || Array.isArray(backup[field]))) return false;
  }
  return true;
}
