import { STORAGE_KEYS } from './storage';

const MESH_DELTA_STORAGE_KEYS = new Set<string>([
  STORAGE_KEYS.journals,
  STORAGE_KEYS.invoices,
  STORAGE_KEYS.cheques,
  STORAGE_KEYS.inventory,
  STORAGE_KEYS.fifoLayers,
  STORAGE_KEYS.parties,
  STORAGE_KEYS.movements,
  STORAGE_KEYS.bankTxs,
  STORAGE_KEYS.assets,
  STORAGE_KEYS.accounts,
  STORAGE_KEYS.currencies,
]);

/** Only accept known business-record collections with an array payload. */
export function isSupportedMeshDeltaPayload(storageKey: string, payload: unknown): boolean {
  return MESH_DELTA_STORAGE_KEYS.has(storageKey) && Array.isArray(payload);
}
