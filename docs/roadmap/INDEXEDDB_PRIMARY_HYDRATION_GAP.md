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

- `tests/e2e/storage-atomicity.spec.ts`: all 30 legacy shared keys migrate into canonical IndexedDB and survive reload; all shared domains hydrate when mirrors are missing; canonical empty values, blocked localStorage, tombstones, divergence, malformed legacy data, unreadable mirrors, backup-restore journal interruption and retry, localStorage quota failure, IndexedDB transaction abort, and durable accounting writes are covered.
- `src/data/storage.test.ts`: a fast Node test now asserts the shared-record contract has exactly 30 unique legacy keys and 30 unique canonical record keys, explicitly includes `company` and `invoiceSettings`, and excludes device-local `pinnedInvoices`.
- `tests/e2e/local-first-offline-commit.spec.ts`: durable business writes while the browser is offline and without sync bootstrap.
- `tests/e2e/offline-sync-recovery.spec.ts`: recovery/retry behavior across reload.
- `tests/e2e/treasury-atomic-peer-publication.spec.ts`: treasury business mutation plus durable P2P publication intents.
- PR #238: deferred outbox reconstruction in IndexedDB and reload regression coverage.
- PR #239: Supabase snapshot/cursor atomicity, legacy idempotency receipt recovery and device-local key exclusion.
- PR #246 head `f874ef83b83749805f47a8314fb35a3fc921ebe8`: exact-head validation, both Playwright browser shards and PostgreSQL migration checks all completed successfully on 2026-12-25 (4/4 checks). The restore-quota fault injection was narrowed to the intended restored-preference payload so unrelated startup writes cannot consume the simulated one-shot failure. These CI results validate the current automated suite only; they do not prove physical-device storage eviction, private-browsing behavior or browser-process restart behavior.
- The Playwright workflow now runs the same browser suite in two parallel shards, preserving coverage while reducing wall-clock time on the browser-check stage.

## Remaining acceptance work

1. Finish the exhaustive per-key state matrix across all 30 shared keys, including canonical present/mirror absent, canonical empty/mirror populated, legacy-only migration, tombstone, divergence, interrupted startup and localStorage unavailable. Existing E2E tests cover all-key migration/reload and domain hydration; the new fast contract test guards the 30-key mapping, but the complete state cross-product is not yet asserted for every key.
2. Exercise real IndexedDB quota exhaustion, storage eviction and private-browsing restrictions in each supported desktop and Android browser. A synthetic transaction abort and a localStorage `QuotaExceededError` are not substitutes for browser-managed IndexedDB quota/eviction behavior. A failed durable transaction must not report a successful business write.
3. Re-run cold start, reload and browser-process restart after each recovery path; confirm the workspace stays gated until canonical hydration completes.
4. Verify every multi-key business mutation awaits one durable local transaction containing all related records and P2P publication intents before reporting success.
5. Keep local reads/writes independent of Supabase outage, missing credentials, P2P disconnection and network failure.
6. Retain compatibility mirrors and legacy migration until the complete matrix and migration/rollback policy pass review.

## Release rule

Do not mark Local-first/recovery complete merely because IndexedDB code exists or CI is green. Close this phase only when the full per-key recovery matrix and supported-browser acceptance evidence are recorded. Physical Android testing remains a separate gate; do not infer it from desktop CI.
