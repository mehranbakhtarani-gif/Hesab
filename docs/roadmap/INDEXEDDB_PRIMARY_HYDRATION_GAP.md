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


## Verified follow-up — 2026-12-24 (current Integration head)

- Current audited Integration head at this checkpoint: `0436c467ca2bca683c14bf9938552eaa6fd5da76`.
- `src/App.tsx` still initializes journals, invoices, cheques, assets, inventory and the other shared React collections through synchronous `loadStored(...)` calls backed by localStorage. The application does not expose editable workspaces until the asynchronous startup recovery finishes (`idbReady` boot barrier).
- The current recovery sequence therefore protects users from editing against an unverified initial projection, but it is not equivalent to a pure IndexedDB-native first render. This remains an explicit migration gap.
- `src/data/storage.ts` now routes mapped shared-key `saveStored` calls through `commitDurableStorageBatch` before updating the localStorage compatibility mirror. The durable helper commits canonical records, eligible outbox rows and peer publication intents in one IndexedDB transaction, then records mirror-repair metadata when localStorage writes fail.
- The App-level `persistDomainKey` effect still calls `saveStored` after React state changes. It is a fallback persistence path, not proof that every user mutation awaits durability before state publication. Continue the per-handler inventory and convert any remaining business mutations to explicit awaited durable commits; do not remove the fallback until that inventory and failure/restart coverage are complete.
- The latest treasury regression PR #223 adds exact browser coverage for cheque status/journal publication and fixed-asset depreciation/duplicate prevention. It closes only those two tested flows, not all treasury or all-domain mutations.
- Exact-head CI for candidate `0436c467...` passed integration validation, Playwright browser E2E, PostgreSQL migration and dependency audit. These checks validate tested code paths, not cold-start recovery on physical devices or storage-quota behavior on every browser.

### Remaining acceptance work

1. Move shared business initial hydration to canonical IndexedDB behind the existing boot barrier, retaining safe one-time legacy migration and explicit empty-value semantics.
2. Add table-driven recovery coverage for every shared key: canonical present/mirror absent, canonical empty/mirror populated, legacy-only migration, tombstones, divergence, interrupted startup and quota failures.
3. Inventory every shared business setter, direct `saveStored` call and remote-apply path. Verify all multi-key business operations await a single durable transaction containing every related record and publication intent before reporting success.
4. Exercise reload/restart and quota/error recovery in supported desktop and Android browsers before removing compatibility or legacy-vault paths.
