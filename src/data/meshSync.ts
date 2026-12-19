import { STORAGE_KEYS } from './storage';

const MESH_DELTA_IDENTITY_FIELDS = new Map<string, 'id' | 'code'>([
  [STORAGE_KEYS.journals, 'id'],
  [STORAGE_KEYS.invoices, 'id'],
  [STORAGE_KEYS.cheques, 'id'],
  [STORAGE_KEYS.inventory, 'id'],
  [STORAGE_KEYS.fifoLayers, 'id'],
  [STORAGE_KEYS.parties, 'id'],
  [STORAGE_KEYS.movements, 'id'],
  [STORAGE_KEYS.bankTxs, 'id'],
  [STORAGE_KEYS.assets, 'id'],
  [STORAGE_KEYS.accounts, 'code'],
  [STORAGE_KEYS.currencies, 'code'],
]);

/**
 * Validate the collection and each record before a remote delta can reach
 * durable local storage. Empty arrays are valid (for an empty collection).
 */
export function isSupportedMeshDeltaPayload(storageKey: string, payload: unknown): boolean {
  const identityField = MESH_DELTA_IDENTITY_FIELDS.get(storageKey);
  if (!identityField || !Array.isArray(payload)) return false;

  const seen = new Set<string>();
  for (const record of payload) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
    const identity = (record as Record<string, unknown>)[identityField];
    if (typeof identity !== 'string' || identity.trim().length === 0) return false;
    if (seen.has(identity)) return false;
    seen.add(identity);
  }
  return true;
}
