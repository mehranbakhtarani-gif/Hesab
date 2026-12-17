# Hesab Local-First Architecture (Phase 1 Design)

**Status:** Architecture baseline with Phase 1 runtime implementation in progress. See the implementation status at the end of this document.  
**Destination branch:** `integration/billion-capabilities`  
**Product direction:** Hesab remains the destination product. Billion is a source of reusable engineering patterns, not a replacement application.

## 1. Findings confirmed from source

### Hesab
- `src/App.tsx` hydrates React state synchronously from `loadPersistedState()` and writes the entire workspace through `savePersistedState()` in an effect whenever selected state slices change.
- `src/data/storage.ts` stores one JSON object under `billion_hesab_state_v1`; parsing and storage failures are converted to `null`/`false`.
- Current persisted collections are journals, invoices, checks, FIFO batches, notifications, fiscal settings, active role/theme flags, depreciation state and audit logs. Fixed assets and account catalog are currently seeded in memory rather than included in this persisted snapshot.
- Journal mutations and their audit records are initiated in separate React state updates. This is not an atomic persistence boundary.
- Current journal line amounts are strings and journal debit/credit totals are numbers. A new storage layer must not silently change the accounting representation without a separate domain-model decision.

### Billion
- Billion uses Dexie 4 and IndexedDB, but its `localFolderDexieDb.ts` is a broad operational/mesh database, not a drop-in Hesab repository.
- Its data model assumes collections such as `vouchers`, `accounts`, `products`, `parties` and `cheques`; its backup verifier requires account and voucher collections.
- Its device registry contains hard-coded Holoo-specific peer IDs and labels. These identifiers, branding, database names, storage keys and assumptions must not be copied into Hesab.
- Billion's conflict resolver contains useful patterns (explicit conflict choices, tombstones, accounting-balance checks, inventory oversell checks and guarded restore), but its entity schemas and rules require adaptation to Hesab.

## 2. Architectural decisions

1. **New database, new schema.** Use a Hesab-owned Dexie database name and an explicit schema version starting at 1. Do not import or inspect `billion_hesab_state_v1` during normal startup; no legacy migration is in scope.
2. **Repository boundary.** React components must not know IndexedDB/Dexie details. Introduce a typed repository interface for loading a workspace, committing a domain mutation, reading audit history and managing backup/outbox records.
3. **Atomic financial writes.** A journal mutation and its audit event must commit in one IndexedDB transaction. If an outbox operation is created, it must be committed in that same transaction.
4. **Idempotency.** Every durable mutation gets a stable operation ID generated before commit. Retrying the same operation ID must not apply it twice.
5. **No blind last-write-wins for accounting.** Posted journal entries are immutable business events; corrections should be represented by reversal/adjustment workflows. Draft edits may use explicit revision checks. Inventory movements require quantity/availability validation inside the transaction.
6. **Hydration gate.** The app must not render editable seeded state and immediately persist it before IndexedDB initialization completes. Show a loading/bootstrap state until the repository returns a valid workspace or the app intentionally creates a fresh synthetic/demo workspace.
7. **Deterministic seed policy.** Existing seed data is demo content, not user data. Keep it separate from persisted operational records; make demo initialization explicit and repeatable.
8. **Offline-first does not imply remote sync.** Phase 1 is local IndexedDB persistence only. Outbox records are durable but are not transmitted until authentication, trusted-device identity, authorization and transport are designed and tested.
9. **Fail visibly.** A failed financial commit must not be represented as success in the UI. Surface a recoverable error and keep the pre-commit UI state or reload the committed state from the repository.

## 3. Proposed initial Dexie schema

Database name: `hesab_local_first`; schema version: `1`.

| Store | Key / indexes | Purpose |
|---|---|---|
| `workspaceMeta` | `key` | schema metadata, workspace ID, initialization state, revision |
| `journals` | `id, status, date, revision` | journal headers and lines |
| `invoices` | `id, type, status, dueDate, revision` | receivable/payable documents |
| `checks` | `id, dueDate, settled` | check schedule |
| `inventoryBatches` | `id, sku, receivedDate, status` | FIFO batches |
| `assets` | `id, tag, category` | fixed assets (currently memory-only) |
| `notifications` | `id, read, targetModule` | user-facing notifications |
| `auditEvents` | `id, timestamp, entityType, entityId, operationId` | append-only audit events |
| `outbox` | `++seq, &operationId, status, createdAt` | durable local operations awaiting future sync/export |
| `backups` | `id, createdAt, reason, checksum` | verified local backup metadata and payload |

The exact indexes and normalization are to be finalized against actual query patterns before implementation. Do not store credentials, passphrases or private keys in these stores.

## 4. Mutation contract

A domain service (not a React effect) owns each business mutation:

1. Validate input and domain invariants.
2. Create or receive a stable `operationId`.
3. Open one Dexie read-write transaction spanning the affected entity store, `auditEvents`, `workspaceMeta` and (when applicable) `outbox`.
4. Check whether `operationId` already exists; if yes, return the recorded result without duplicating the mutation.
5. Apply the domain change and increment the workspace/entity revision.
6. Append the audit event and durable outbox operation in the same transaction.
7. Return success only after the transaction completes.

For journals, validate debit/credit equality using integer rial values (or a deliberate exact-money representation), validate line totals, and prevent edits to posted entries. Existing string-formatted line amounts need normalization at the domain boundary, not ad-hoc parsing in the database layer.

## 5. Implementation sequence

1. Finish inventory of all `App.tsx` state setters and identify which are business mutations, UI preferences or derived/demo data.
2. Add Dexie as a Hesab dependency and create `src/data/db.ts` with only the initial schema and typed table definitions.
3. Add repository tests for fresh install, reload, transaction rollback, duplicate operation IDs, schema upgrade and IndexedDB unavailable/quota errors.
4. Add an asynchronous bootstrap gate; initialize a fresh workspace from explicit demo seed data only when no workspace exists.
5. Move one vertical slice first: journal create/finalize + audit event in one transaction. Verify with tests before moving invoices and inventory.
6. Move remaining persisted collections, then add durable outbox operations. Keep transport disabled.
7. Adapt Billion backup integrity/encryption primitives to Hesab's own snapshot contract; do not reuse Billion's voucher/account payload verifier unchanged.
8. Add domain-aware conflict handling only after the new mutation/outbox contract is stable.
9. Add PWA caching and installability only after confirming the Hesab deployment origin/base path.

## 6. Acceptance criteria before sync work

- Reload restores the exact committed local workspace without seed overwrite.
- A transaction failure leaves entity, audit and outbox stores mutually consistent.
- Replaying an operation ID cannot duplicate a journal, invoice, inventory movement or audit event.
- A posted journal cannot be silently edited or overwritten by a remote snapshot.
- Inventory movements cannot create negative stock through concurrent local operations.
- App startup reports storage failure instead of silently falling back to an apparently writable in-memory workspace.
- No Billion-specific brand, peer ID, DB name, storage key or collection schema leaks into Hesab.

## 7. Explicit non-goals

- Migrating `billion_hesab_state_v1`.
- Copying Billion's application shell, accounting UI or hard-coded device setup.
- Enabling cloud/P2P synchronization in the first persistence milestone.
- Claiming production readiness, multi-device validation or secure enrollment before real tests.


## 8. Runtime implementation status (2026-12-17)

The following paths are implemented on `integration/billion-capabilities` and covered by the repository CI TypeScript and production-build jobs:

- Dexie database `hesab_local_first`, async workspace hydration, explicit demo seeding, and a reset operation.
- Journal create/finalize with balanced-entry validation, audit event and outbox write in the same transaction.
- Invoice create, single settlement and batch settlement with audit/outbox writes.
- FIFO receipt and dispatch; dispatch consumes FIFO layers, rejects insufficient available quantity, and writes the cost journal in the same transaction.
- Check settlement toggle, monthly depreciation posting, fiscal settings updates, notification read state, role/theme preferences, and fiscal-year close with durable audit/outbox records.
- UI mutation handlers for the above paths now update React state after repository commits rather than treating an in-memory setter as the commit.

Current limitations and follow-up work:

- The outbox is a durable local queue only. No P2P, cloud transport, trusted-device enrollment or multi-device conflict resolution is enabled.
- Settings now expose JSON backup export and restore. The payload is SHA-256 checked, schema/record identifiers and core financial invariants are validated before restore, and a pre-restore snapshot is stored. Backup files are not encrypted; protect exported files as sensitive financial records.
- Fixed-asset records are seeded and loaded from IndexedDB, but there is no complete asset lifecycle workflow (acquisition, disposal, depreciation schedule and reversal).
- Several dashboard/report figures remain derived demo values; they must be reconciled to posted journal and subledger records before release.
- The current CI checks TypeScript and Vite production compilation. It is not a substitute for repository-level domain tests, browser QA, reload/backup-restore round-trip testing, storage quota testing or multi-device drills.
- Operation IDs are generated inside repository calls today. A caller-supplied retry token and replay-result contract is still required for end-to-end idempotent retries.
- The app remains a local-first development build, not a production-ready accounting release.
