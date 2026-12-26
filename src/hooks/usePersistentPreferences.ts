import { useCallback, useEffect, useState } from 'react';
import { loadStored, saveStored } from '../core/storage';

export function usePersistentState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => loadStored<T>(key, fallback));

  useEffect(() => {
    saveStored<T>(key, value);
  }, [key, value]);

  const reset = useCallback(() => {
    setValue(fallback);
    saveStored<T>(key, fallback);
  }, [fallback, key]);

  return [value, setValue, reset] as const;
}
