# IndexedDB-primary startup hydration and recovery

**Current baseline:** `93c6e347d507390fa2fca4a80f0074a0417e11d6`  
**Status:** core IndexedDB-first recovery and startup gating are implemented; exhaustive browser/device acceptance remains open.

## Verified current behavior

- Shared business React state is initialized with safe defaults through `loadInitialSharedState`; it is not seeded from localStorage as the authoritative first render.
- The workspace remains behind the `idbReady` startup barrier until local recovery and IndexedDB hydration complete. Accounting actions are not exposed against an unverified initial projection.
- `recoverMissingSharedRecordsFromLocalDatabase` reads the canonical IndexedDB record for every key in the 30-key `SHARED_STORAGE_KEY_MAP`. A legacy localStorage value may seed a record only when the canonical record is absent.
- Canonical IndexedDB data wins over compatibility mirrors. Empty arrays/objects are valid canonical values; a stale non-empty mirror must not replace them.
- Divergent canonical and legacy values fail closed and remain available for explicit recovery/export; the application does not silently choose one.
- Tombstones are preserved as deleted records and hydrate to the defined empty/default value rather than resurrecting stale mirror data.
- `commitDurableStorageBatch` persists canonical shared records, eligible Supabase outbox rows and durable P2P publication intents in one IndexedDB transaction. Compatibility mirrors are updated after the durable commit; inaccessible localStorage does not invalidate a successful local commit.
- Pending backup restore and P2P conflict recovery are replayed before the workspace is released.
- `pinnedInvoices` remains a device-local preference and is intentionally excluded from the 30-key shared record map. localStorage remains for legacy migration/compatibility and device-local preferences, not as the shared-data source of truth.

## Existing automated coverage

- `tests/e2e/storage-atomicity.spec.ts`: all shared collection domains, canonical empty values, blocked localStorage, tombstones and divergence behavior.
- `tests/e2e/local-first-offline-commit.spec.ts`: durable business writes while offline.
- `tests/e2e/offline-sync-recovery.spec.ts`: recovery/retry behavior across reload.
- `tests/e2e/treasury-atomic-peer-publication.spec.ts`: treasury business mutation plus durable P2P publication intents.
- PR #238: deferred outbox reconstruction in IndexedDB and reload regression coverage.
- PR #239: Supabase snapshot/cursor atomicity, legacy idempotency receipt recovery and device-local key exclusion.

These tests establish automated browser behavior for the covered cases. They do not prove every browser's quota/eviction behavior or physical Android restart/NAT behavior.

## Remaining acceptance work

1. Complete a table-driven recovery matrix for all 30 shared keys: canonical present/mirror absent, canonical empty/mirror populated, legacy-only migration, tombstone, divergence, interrupted startup and localStorage unavailable.
2. Exercise IndexedDB quota exhaustion, transaction abort, storage eviction and private-browsing restrictions in supported desktop and Android browsers. A failed durable transaction must not report a successful business write.
3. Re-run cold start, reload and browser restart after each recovery path; confirm the workspace stays gated until canonical hydration completes.
4. Verify every multi-key business mutation awaits one durable local transaction containing all related records and P2P publication intents before reporting success.
5. Keep local reads/writes independent of Supabase outage, missing credentials, P2P disconnection and network failure.
6. Retain compatibility mirrors and legacy migration until the complete matrix passes and a safe migration/rollback policy is documented.

## Release rule

Do not mark Local-first/recovery complete merely because IndexedDB code exists or CI is green. Close this phase only when the full recovery matrix and supported-browser acceptance evidence are recorded. Physical Android testing remains a separate gate.
