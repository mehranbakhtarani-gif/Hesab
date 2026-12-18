/** Ensure only one asynchronous operation runs at a time per instance. */
export function createSingleFlight<T>(run: () => Promise<T>): () => Promise<T> {
  let active: Promise<T> | null = null;

  return () => {
    if (active) return active;
    const current = Promise.resolve().then(run);
    active = current;
    void current.then(
      () => { if (active === current) active = null; },
      () => { if (active === current) active = null; },
    );
    return current;
  };
}
