import type {
  ChequeItem,
  FifoCostLayer,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  WarehouseMovement,
} from '../domain/types';

export interface UndoPayload {
  label: string;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  inventory?: InventoryItem[];
  movements?: WarehouseMovement[];
  fifoLayers?: FifoCostLayer[];
}

export function normalizeAsciiDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

export function generateNextDocNumber(
  journals: JournalEntry[],
  offset = 0,
  deviceCode?: string
): string {
  let maxSeq = 530;
  for (const j of journals) {
    const normalized = normalizeAsciiDigits(j.docNumber || '');
    const m = normalized.match(/(\d+)\s*$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const nextSeq = maxSeq + 1 + offset;
  const tag = deviceCode && deviceCode.trim() ? `${deviceCode.trim().toUpperCase()}-` : '';
  return `DOC-1404-${tag}${String(nextSeq).padStart(4, '0')}`;
}

export function mergeRecordsByKey<T>(local: T[], incoming: T[], getKey: (item: T) => string): T[] {
  if (!Array.isArray(incoming)) return local;
  const merged: T[] = [];
  const seen = new Set<string>();
  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    const key = getKey(item);
    if (!seen.has(key)) {
      merged.push(item);
      seen.add(key);
    }
  }
  for (const item of local) {
    if (!item || typeof item !== 'object') continue;
    const key = getKey(item);
    if (!seen.has(key)) {
      merged.push(item);
      seen.add(key);
    }
  }
  return merged;
}
