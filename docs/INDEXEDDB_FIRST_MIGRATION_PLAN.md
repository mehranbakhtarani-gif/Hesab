# IndexedDB-first persistence and recovery plan

**Baseline:** Integration commit `93c6e347d507390fa2fca4a80f0074a0417e11d6`  
**Status:** core Local-first architecture is implemented; the exhaustive recovery and physical-browser acceptance gates remain open.

## Target invariant

Each device owns an independent, durable IndexedDB database. Local reads and writes must succeed without internet, P2P, Supabase, or a selected shared device. A business mutation is successful only after its canonical local transaction commits. Cloud/P2P publication is a separate replication concern and must never be a prerequisite for local durability.

## Current implementation

- Shared React state starts from safe defaults using `loadInitialSharedState`; it is not initialized from localStorage as the authoritative shared-data source.
- Startup replays pending backup-restore and P2P conflict-resolution work, recovers canonical IndexedDB records, handles eligible legacy migration, and keeps the workspace gated until hydration is complete.
- `SHARED_STORAGE_KEY_MAP` contains 30 canonical shared business/operational keys. `pinnedInvoices` remains device-local and is excluded from the shared contract.
- Canonical IndexedDB data wins over compatibility mirrors. Legacy localStorage may seed only a missing canonical record. Empty canonical values are valid; divergent copies are preserved and write-blocked pending explicit recovery.
- Tombstones and revision metadata are retained. Tombstones must not resurrect stale localStorage values.
- `commitDurableStorageBatch` writes canonical records and eligible Supabase outbox/P2P publication intent rows in one IndexedDB transaction. Compatibility mirrors are updated after the durable commit.
- Multi-key accounting handlers use explicit awaited durable commits before publishing success. The centralized `persistDomainKey` effect remains a compatibility/fallback path; it is not a substitute for auditing each business mutation handler.
- Direct P2P publication uses explicitly validated business-record schemas and a dedicated bank-reconciliation-session protocol. Audit logs, notifications and filter presets are not direct P2P delta schemas; do not enqueue unsupported peer intents for those metadata collections.
- Supabase is an additional cloud sync/backup layer. Local reads, writes, startup and recovery must remain fully functional while Supabase is unavailable.

## Storage-key classification

| Class | Examples | Required behavior |
|---|---|---|
| Shared business records | journals, invoices, cheques, assets, inventory, movements, bankTxs, parties, accounts, employees, purchaseOrders, FIFO, warehouse/BOM/subcontract records | Canonical IndexedDB commit; durable outbox and P2P intent where the domain has a validated P2P schema |
| Shared operational metadata | auditLogs, notifications, filterPresets, company and invoice settings | Canonical local persistence; Supabase sync according to the shared contract; no unsupported P2P packet |
| Device-local preferences | pinnedInvoices, theme, column preferences, AI preferences, operators, local snapshots | Persist locally on that device; never insert into shared sync records |
| Bank reconciliation sessions | `bankReconciliation:` IndexedDB meta namespace | Dedicated P2P session packet and encrypted backup; not currently in Supabase live shared-record API |
| Recovery metadata | tombstones, restore journal, peer inbox/outbox, conflict journal, mirror-repair markers | Durable IndexedDB transaction and replay before workspace release |

## Existing automated coverage

- `tests/e2e/storage-atomicity.spec.ts`: all shared collection domains, canonical empty values, inaccessible localStorage, tombstones and divergent-copy blocking.
- `tests/e2e/local-first-offline-commit.spec.ts`: durable business writes while offline.
- `tests/e2e/offline-sync-recovery.spec.ts`: reload/restart recovery and retry behavior.
- `tests/e2e/treasury-atomic-peer-publication.spec.ts`: treasury business mutation and durable peer publication intent.
- PR #238: deferred outbox reconstruction and reload regression coverage.
- PR #239: Supabase snapshot/cursor atomicity, legacy idempotency receipt recovery and device-local key exclusion.

Automated browser tests do not prove physical Android quota, storage eviction, carrier NAT or three-device behavior.

## Remaining implementation and acceptance gates

1. Complete a table-driven recovery matrix for all 30 shared keys:
   - canonical present, mirror absent;
   - canonical empty, stale mirror populated;
   - legacy-only migration;
   - tombstone and remote delete;
   - divergent canonical/mirror values;
   - localStorage inaccessible;
   - interrupted startup and interrupted backup restore.
2. Exercise IndexedDB quota exhaustion, transaction abort, storage eviction and private-browsing restrictions in supported desktop and Android browsers.
3. Inventory every shared business setter and multi-key handler. Verify the canonical records and every related P2P publication intent commit in one transaction before success is shown.
4. Verify remote apply, P2P inbox, conflict resolution and restore replay are idempotent across crash/restart boundaries.
5. Keep local reads/writes/startup independent of Supabase outage, invalid/missing session and P2P disconnection.
6. Retain compatibility mirrors and legacy migration until the complete matrix passes and rollback behavior is documented.

## Mandatory acceptance matrix

| Scenario | Required result |
|---|---|
| Create or edit accounting data while offline | IndexedDB commits before success; data survives reload |
| Supabase unavailable or session expired | Local read/write/startup still succeeds |
| P2P disconnected | Local commit succeeds; durable publication intent remains retryable |
| localStorage quota failure | Canonical IndexedDB commit survives; mirror repair is recorded |
| IndexedDB transaction abort | Mutation is not reported as saved; no partial multi-key update |
| Browser closes after commit before mirror repair | Restart hydrates canonical data and repairs mirror |
| Canonical empty collection vs stale non-empty mirror | Empty canonical value wins |
| Divergent copies | Both copies remain intact; writes are blocked pending explicit resolution |
| Duplicate remote operation | Idempotent receipt/ACK; no duplicate record version |
| Backup restore interrupted | Replay safely or leave pre-restore state intact |

## Release rule

Do not mark Local-first/recovery complete based only on implementation code or green CI. Close the phase only after the full recovery matrix and supported-browser evidence are recorded. Physical Android testing remains a separate release gate.
