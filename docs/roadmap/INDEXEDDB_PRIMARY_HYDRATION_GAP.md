# IndexedDB-primary startup hydration gap

Baseline: `fe7345ff47107fc0240d3855ea188851b780d9bf`.

## Verified current behavior

- `loadStored<T>` synchronously reads JSON from `window.localStorage` and supplies initial React state.
- Startup recovery later replays interrupted backup restore, repairs eligible compatibility mirrors, recovers durable P2P conflict resolution, compares the legacy recovery vault and canonical Dexie records, and hydrates recovered shared records into React.
- Divergent copies are blocked from writes and excluded from automatic hydration. The user is shown a conflict warning rather than having either copy silently selected.
- `commitDurableStorageBatch` persists canonical shared records and eligible Supabase outbox rows in a Dexie transaction, then updates localStorage as a compatibility mirror.
- Therefore IndexedDB is the durable write authority and startup recovery source, but it is not yet the sole synchronous initial read source. First render still originates from localStorage-backed state and is corrected asynchronously.

## Required implementation

1. Introduce an explicit startup hydration barrier for shared business state. Do not render accounting actions against an unverified localStorage projection.
2. Read all canonical shared keys from IndexedDB in a bounded batch after replaying pending restore and peer-conflict recovery.
3. Perform legacy migration only when the canonical record is absent; never overwrite a canonical record based only on a stale mirror.
4. Preserve tombstones, revision metadata, mirror repair markers and unresolved conflict blocking.
5. Distinguish an intentionally empty array/object from a missing record; never use truthiness to decide whether to hydrate a valid empty value.
6. Keep device-local preferences and credentials local-only. Do not move them into shared business records.
7. Provide a migration/rollback path for old installations and private browsing/storage-unavailable failures without falling back to destructive behavior.
8. Keep local writes independent of Supabase, P2P and network state.

## Acceptance tests

- Cold start with valid IndexedDB and stale localStorage: first interactive accounting render uses IndexedDB value.
- Cold start with missing IndexedDB record and legacy localStorage value: migrate once, then hydrate from Dexie.
- Empty canonical collection must not be replaced by a non-empty legacy mirror.
- Divergent canonical and legacy values: startup blocks writes and preserves both copies for explicit recovery.
- Interrupted backup restore and resolving P2P conflict are replayed before state becomes interactive.
- Tombstones and remotely deleted records preserve their defined fallback semantics.
- Offline startup with network disabled succeeds.
- Reload and browser restart retain all canonical data.

Do not remove compatibility mirrors until telemetry/tests and a migration policy prove they are no longer required.
