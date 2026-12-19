# Durable local storage recovery design

Status: design proposal; no runtime behavior changes in this document.

## Why this work is required

Hesab currently has two browser persistence layers with different responsibilities:

- `localStorage` is read synchronously by React state initializers and is used by the legacy `loadStored` / `saveStored` helpers.
- The IndexedDB vault `billion_hesab_vault_v1` stores a second copy of domain values. The shared-sync database `hesab-local-first-v1` stores shared records, revisions and the sync outbox; it is not the same database as the legacy vault.

The current mount recovery restores a key only when its `localStorage` entry is absent. If the key exists but contains an older value, the IndexedDB copy is ignored. This is a real reconciliation gap, not just a missing-key case.

PR #48 makes a vault mirror transaction await its commit and reports failures. It does not resolve source-of-truth selection, and its passing CI must not be interpreted as quota-recovery acceptance.

## Non-negotiable safety rule

Never overwrite one non-empty copy with another non-empty copy merely because one is in IndexedDB. Existing records have no comparable revision stored alongside their `localStorage` value, so the two copies cannot always be ordered safely.

A mismatch during legacy migration must be treated as an ambiguity, not silently resolved.

## Proposed migration protocol

### Phase 0 — preserve the legacy state

Before changing write order, take a read-only inventory of every key in `STORAGE_KEYS` and its matching vault row.

For each key:

1. If only localStorage exists, retain it and seed the vault.
2. If only IndexedDB exists, offer recovery into the application state and attempt to restore localStorage.
3. If both copies exist and their canonical JSON values match, mark the key reconciled.
4. If both exist but differ, retain both copies and flag a recovery conflict. Do not silently overwrite either copy.

Persist a migration version and per-key reconciliation status in IndexedDB. Do not set the migration-complete marker until all keys are reconciled or explicitly resolved.

### Phase 1 — establish one write protocol

After migration, all canonical domain writes must go through one asynchronous persistence boundary:

1. Validate the mutation and any closed-period constraints.
2. Commit the new value and a monotonically increasing revision to IndexedDB in a transaction.
3. Only after the IndexedDB transaction completes, attempt the localStorage compatibility mirror.
4. If the localStorage write fails, keep the IndexedDB value authoritative and report that the compatibility mirror is unavailable.
5. If the IndexedDB transaction fails, do not report the mutation as durably saved. The UI must keep the operation pending or roll it back; it must not silently proceed as though persistence succeeded.

The durable revision must be stored with the IndexedDB value. The localStorage mirror should eventually carry the same revision in a versioned envelope, or be treated strictly as a compatibility cache after migration.

Multi-key accounting operations (invoice, journal, FIFO, inventory, movements and settings where applicable) must be committed as one IndexedDB transaction. A partial write must not become the recovered state.

### Phase 2 — boot and hydration

The application must not expose an editable accounting workspace until storage initialization and migration have completed.

- Read the vault and migration metadata first.
- Resolve or visibly block on legacy mismatches.
- Hydrate React state from the selected canonical values.
- Only then enable domain mutations and shared-sync bootstrap.
- A storage initialization error must produce a recoverable read-only state, not silently initialize empty accounting collections.

### Phase 3 — recovery and observability

Expose a storage health state with at least:

- IndexedDB availability and last successful commit.
- Keys requiring manual reconciliation.
- Last recovery result and timestamp.
- Whether localStorage is writable.
- Whether a durable backup export is required.

Warnings must identify the affected operation and must not imply that a backup exists unless the backup transaction was confirmed.

## Required Playwright acceptance matrix

Tests must use a real browser context and the application UI for accounting mutations. Direct IndexedDB writes are acceptable only for isolated fixture setup and assertions.

1. **Quota failure, normal edit:** create a journal through the composer; force `localStorage.setItem` for the journal key to throw `QuotaExceededError`; verify the durable IndexedDB commit; reload; verify the journal remains visible and the accounting totals are unchanged.
2. **Quota failure, multi-record posting:** create a sale invoice that posts inventory, FIFO consumption, movement and journal; force localStorage failure for one affected key; verify the operation is either fully recoverable or rejected before any partial posting.
3. **Restart boundary:** close/reload immediately after the IndexedDB commit and before the compatibility mirror; verify recovery selects the committed revision exactly once.
4. **Legacy mismatch:** seed different non-empty values in localStorage and the vault; verify neither is silently overwritten and the application presents a reconciliation state.
5. **Legacy missing key:** remove a localStorage key while retaining the vault row; verify hydration and best-effort mirror restoration.
6. **IndexedDB failure:** abort the durable transaction; verify the operation is not reported as saved and no partial accounting side effects remain.
7. **Duplicate prevention:** repeat recovery and reload multiple times; verify journal count, invoice count, inventory quantity, FIFO layers and balances do not change after the first successful recovery.
8. **Offline boot:** after a successful install and cache population, disable network access and repeat the recovery/hydration path.

## Exit criteria

This work is complete only when all acceptance tests pass, legacy mismatch behavior is explicit, and the persistence boundary is used by every canonical accounting write path. Green TypeScript/build tests or a successful mirror-only test are insufficient.

No changes to main, live database, or production data are authorized by this design document.
