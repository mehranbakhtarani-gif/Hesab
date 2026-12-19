# Parallel Acceptance Workstreams

Baseline: candidate branch `integration/final-main-merge-v2` at `564f0e76c61029362cf2e0a956fe118ec6056d95`.
This document splits the remaining work into independent tracks so they can progress in parallel. It is an execution plan, not evidence that the acceptance gates have passed.

## Track A — Durable local storage (blocking)

### Verified baseline
- `src/data/storage.ts` still writes to localStorage first in `saveStored`.
- Its IndexedDB write is fire-and-forget and its rejection is swallowed.
- `saveStoredBatch` writes localStorage before IndexedDB and attempts a localStorage rollback if the IndexedDB transaction fails.
- `src/data/localDatabase.ts` already has Dexie records, outbox, metadata, revisions and immutable sync batches, but its module documentation explicitly says localStorage remains the app read source.
- PR #54 adds storage-divergence detection/export and the local-first device gate, but does not make IndexedDB canonical.

### Concrete writer inventory (candidate source review, 2026-12-19)
- `App.tsx` initializes its React domain state through synchronous `loadStored` calls; the recovery effect later calls `recoverMissingKeysFromIndexedDb`. This is not yet an IndexedDB-first hydration barrier.
- The App `persistDomainKey` callback calls `saveStored(key, value)` and separately fires `mirrorToIndexedDb(key, value)` when `idbReady`. These are two asynchronous persistence paths, not one awaited commit contract.
- App state effects persist canonical records including journals, invoices, cheques, assets, inventory, purchase orders, movements, FIFO layers, bank transactions, currencies, parties, accounts, employees, cost centers, import dossiers, subcontract jobs, operators, snapshots, voucher templates, petty cash, recurring vouchers, loans, dye lots and other settings/metadata.
- `saveStored` itself calls `persistLocalRecord` for changed keys in `SHARED_STORAGE_KEY_MAP`, but only after a successful localStorage write; it deliberately swallows the IndexedDB rejection. Consequently the App effect can still fire the separate IndexedDB mirror even when localStorage failed.
- `saveStoredBatch` writes every localStorage value first, then calls `persistLocalRecords`; on failure it attempts to roll back the keys it wrote. This is rollback-based compatibility, not IndexedDB-first durability.
- Direct component-level `saveStored` callers also persist UI state outside the App domain effect: inventory/invoice/ledger column preferences, overview mode/card visibility, party filters, receivables follow-up notes and cheque-print calibration. These need explicit classification as device-local preferences versus business records.
- `applyRemoteSharedRecord` and `applyResolvedSharedRecord` write IndexedDB before updating localStorage, but their UI hydration/commit ordering must be coordinated with the same boot barrier and conflict policy.
- The existing migration helper `migrateLegacyStorageToIndexedDB` seeds missing records and attempts to reconcile differing legacy values; it must not be used as an automatic winner-selection mechanism while unresolved conflicts exist.

### Implementation sequence
1. Inventory every writer: App state effects, direct `saveStored` callers, batch writers, direct localStorage writes and remote hydration.
2. Introduce a single async durable commit boundary for one record and atomic multi-record mutations.
3. Commit domain data and its local revision in one IndexedDB transaction; include outbox rows only when sync is bootstrapped.
4. Update React state and show success only after durable commit succeeds.
5. Treat localStorage as a compatibility mirror written after IndexedDB commit; mirror failure must be repairable and must not erase the durable commit.
6. Add a boot/hydration barrier before enabling editable accounting screens.
7. Keep unresolved divergent copies blocked until explicit resolution or export.

### Required acceptance
- IndexedDB transaction failure prevents a success result and does not leave a partial accounting mutation.
- localStorage quota failure after an IndexedDB commit leaves the committed record recoverable after reload.
- Existing divergent values are preserved and exported; no automatic winner is selected.
- Restart during migration never duplicates or loses a committed journal.
- Local writes work before shared-device selection; outbox enqueue requires a valid device only after sync bootstrap.

## Track B — Accounting transaction integrity (parallel with A's inventory)

Migrate and test high-risk workflows one by one:
- Journal create/edit/reverse: journal row, account balances derived from journals, audit entry and related references.
- Invoice issue/void/return: invoice state, journal posting, stock effect and source-document validation.
- Purchase receipt: purchase-order state, inventory quantity, FIFO layer and accounting posting.
- Inventory movement: quantity, FIFO layer consumption, movement record and warehouse slip.
- Bank reconciliation: reconciliation marker, adjustment journal and audit entry.

Acceptance for each workflow:
- One logical operation is all-or-nothing in durable storage.
- Failure injection at each commit boundary leaves either the old state or the complete new state.
- Retrying the same user action cannot duplicate a journal, invoice posting, stock movement or FIFO consumption.
- Tests assert persisted records and recalculated balances/quantities, not just toast messages or visible labels.

## Track C — Offline PWA and browser resilience

### Verified baseline
- The Playwright suite verifies an online-installed app can enter offline mode, reload while offline and render the dashboard.
- The same suite checks selected accounting workspaces and manifest presence.
- This does not prove first-visit installation without a network connection; the app shell must first be downloaded and precached.

### Required parallel tests
- Offline reload after successful installation and service-worker control.
- Offline create/edit/read for journal, invoice and inventory flows.
- Browser restart with pending local changes.
- Storage quota fault injection for localStorage and IndexedDB separately.
- Lost sync response followed by retry with the same operation identifier.
- Concurrent local edit while an earlier sync batch is in flight.
- No uncaught page errors, blank screen or false success notification.

## Track D — LAN shared backend and backup/restore

### Required host acceptance (not replaceable by CI simulation)
1. Deploy the local PostgreSQL/PostgREST/API/Caddy stack on the intended host.
2. Verify trusted HTTPS from each intended device and confirm CORS/origin restrictions.
3. Pair the intended devices and run concurrent edits to the same and different records.
4. Disconnect/reconnect the LAN and verify durable queue replay and conflict handling.
5. Create a protected backup of database data, application data, environment configuration and Caddy CA state.
6. Restore into a disposable host/volume first; verify checksums, login, records, attachments/configuration and sync continuity.
7. Record measured recovery time and the exact backup timestamp before accepting production use.

CI passing is necessary but does not count as physical host, real-device or restore-rehearsal acceptance.

## Track E — Release and branch safety

- Keep `main` unchanged until the candidate passes the storage, accounting, offline and LAN gates.
- Run the full CI suite on the exact candidate commit intended for release.
- Verify the deployed PWA URL serves the candidate build and that its manifest/service worker use the correct base path.
- Perform a clean install, offline reload, backup and restore rehearsal before release.
- Merge only after explicit owner approval.

## Parallel execution order

| Track | Can proceed now? | Dependency |
|---|---|---|
| A. Durable local storage | Yes; start with writer inventory and commit API | Core prerequisite for final acceptance |
| B. Accounting atomicity | Yes; map workflows and add invariant tests | Final migration depends on Track A API |
| C. Offline PWA | Yes; add fault-injection and restart tests | Some persistence assertions depend on A |
| D. LAN and backup | Yes; prepare host checklist and rehearse in disposable environment | Production acceptance depends on A/B and actual host |
| E. Release | Preparation only | Blocked by all acceptance gates and explicit approval |

## Stop conditions

Do not claim the roadmap complete while any of these remain:
- a canonical accounting write can report success before IndexedDB commit;
- a quota/transaction failure can silently discard the newest version;
- an accounting operation can persist only part of its related records;
- a retry can duplicate a financial or inventory effect;
- the intended LAN host has not passed backup and restore rehearsal;
- the deployed PWA has not passed offline reload on the exact release build.
