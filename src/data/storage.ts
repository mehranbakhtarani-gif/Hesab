import {
  AuditLogEntry,
  CheckScheduleItem,
  FifoBatch,
  FiscalSettings,
  InvoiceItem,
  JournalEntry,
  NotificationItem,
  UserRoleId,
} from '../types';

export const STORAGE_KEY = 'billion_hesab_state_v1';

export interface PersistedErpState {
  version: 1;
  isDark: boolean;
  currentRole: UserRoleId;
  journals: JournalEntry[];
  invoices: InvoiceItem[];
  checks: CheckScheduleItem[];
  batches: FifoBatch[];
  notifications: NotificationItem[];
  settings: FiscalSettings;
  depreciationPosted: boolean;
  auditLogs: AuditLogEntry[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveStorage(customStorage?: StorageLike): StorageLike | null {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    return window.localStorage;
  }
  return null;
}

export function loadPersistedState(customStorage?: StorageLike): Partial<PersistedErpState> | null {
  const storage = resolveStorage(customStorage);
  if (!storage) return null;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedErpState>;
    if (!parsed || parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedState(
  state: PersistedErpState,
  customStorage?: StorageLike
): boolean {
  const storage = resolveStorage(customStorage);
  if (!storage) return false;

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearPersistedState(customStorage?: StorageLike): boolean {
  const storage = resolveStorage(customStorage);
  if (!storage) return false;

  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
