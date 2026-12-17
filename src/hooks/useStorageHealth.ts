import { useCallback, useEffect, useState } from 'react';

interface StorageHealth {
  supported: boolean;
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
  loading: boolean;
  error: string | null;
}

interface StorageManagerExtended {
  estimate?: () => Promise<{ usage?: number; quota?: number }>;
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}

export function formatStorageBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

export function storageUsagePercent(usage: number | null, quota: number | null): number | null {
  if (usage === null || quota === null || quota <= 0) return null;
  return Math.min(100, Math.max(0, Math.round(usage / quota * 100)));
}

export function useStorageHealth() {
  const [health, setHealth] = useState<StorageHealth>({
    supported: false, usage: null, quota: null, persisted: null, loading: true, error: null,
  });
  const refresh = useCallback(async () => {
    const storage = (navigator as Navigator & { storage?: StorageManagerExtended }).storage;
    if (!storage?.estimate) {
      setHealth({ supported: false, usage: null, quota: null, persisted: null, loading: false, error: null });
      return;
    }
    setHealth((current) => ({ ...current, loading: true, error: null }));
    try {
      const [estimate, persisted] = await Promise.all([
        storage.estimate(),
        storage.persisted ? storage.persisted().catch(() => null) : Promise.resolve(null),
      ]);
      setHealth({
        supported: true,
        usage: typeof estimate.usage === 'number' ? estimate.usage : null,
        quota: typeof estimate.quota === 'number' ? estimate.quota : null,
        persisted,
        loading: false,
        error: null,
      });
    } catch (error) {
      setHealth((current) => ({
        ...current, loading: false,
        error: error instanceof Error ? error.message : 'خواندن وضعیت فضای ذخیره‌سازی ناموفق بود.',
      }));
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const requestPersistence = useCallback(async () => {
    const storage = (navigator as Navigator & { storage?: StorageManagerExtended }).storage;
    if (!storage?.persist) return false;
    try {
      const granted = await storage.persist();
      await refresh();
      return granted;
    } catch (error) {
      setHealth((current) => ({
        ...current,
        error: error instanceof Error ? error.message : 'درخواست ماندگاری داده ناموفق بود.',
      }));
      return false;
    }
  }, [refresh]);

  return { ...health, usagePercent: storageUsagePercent(health.usage, health.quota), refresh, requestPersistence };
}
