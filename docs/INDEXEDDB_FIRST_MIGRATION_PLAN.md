## Latest verified update — 2026-12-23 (PR #108 merged: IndexedDB recovery hydration)

- PR #108 `feat: hydrate shared React state from canonical IndexedDB` was squash-merged after all three workflows passed on exact head `da57c8b0034e18369b8d4d60c9e3cb736a8e82fa`:
  - Hesab integration checks: success.
  - Shared sync PostgreSQL migration tests: success.
  - Playwright browser checks: success.
- Merge commit: `965493def78c5106ae3e987b19707fd6167289da`.
- Startup now reads canonical IndexedDB rows (including tombstone state) during the recovery gate. Missing localStorage mirrors hydrate from IndexedDB; legacy-only values seed an absent canonical row; divergent copies remain conflict-blocked and are not overwritten.
- A follow-up correction prevents re-applying an equal mirror over state already initialized at startup. This avoids disturbing derived startup state such as FIFO layers. The correction was validated by all three exact-head workflows before merge.
- This is not yet a pure IndexedDB-only initial render: React still has synchronous `loadStored` initializers, with canonical IndexedDB comparison/hydration behind the boot barrier. The migration to async IndexedDB-native initial state is still open.
- PRs #75 and #76 were closed as superseded after verifying their backup validation implementation/tests and remaining small validation changes were already present in Integration. No code was discarded.

## Remaining verified gaps

- `persistDomainKey` remains a post-render effect. Many high-impact handlers now await `commitDurableStorageBatch` before publishing success/UI state, but the effect is still a fallback persistence path and some direct state mutation paths (for example bulk draft finalization and reset flows) need conversion to explicit durable commits.
- Complete a call-site inventory of all shared-state setters and direct `saveStored` callers; classify every mutation as durable-before-UI or explicitly non-business/UI-only.
- Add failure/restart tests for each remaining mutation family before changing the centralized persistence contract. Do not remove the fallback effect until every mutation path is migrated.

# Current verified status — 2026-12-23

This status block supersedes the earlier "Current verified architecture" snapshot below where it conflicts with the latest implementation.

## Implemented since the original plan

- Shared-key `saveStored` and `saveStoredBatch` now commit through the canonical `hesab-local-first-v1` IndexedDB records/outbox transaction before writing the localStorage compatibility mirror.
- A failed compatibility mirror write is recorded in IndexedDB repair metadata; the durable business commit is not rolled back or reported as failed merely because localStorage quota is exhausted.
- Unchanged JSON-backed shared values do not advance the local revision or create duplicate outbox rows. Object key order is ignored; tombstone changes remain mutations.
- The App startup recovery gate runs pending backup-restore journal replay, legacy-vault recovery and local-first record comparison before exposing editable accounting workspaces. Divergent non-empty copies are not silently overwritten; unresolved keys remain write-blocked.
- Backup restore now commits shared records and a versioned device-local-settings recovery journal in the same IndexedDB transaction. Startup replays the journal and clears it only after every local setting is written. A quota failure retains the journal for a later startup; malformed/unsupported journals fail closed without partially overwriting settings.
- PR #106 is merged into `integration/final-main-merge-v2` (merge commit `c9d77076202c11589700aabb009187105def2f60`). Exact source-head validation passed: 49 Playwright tests, integration checks and PostgreSQL migration tests.
- Backup-restore PRs #80, #81, #83 and #84 were closed as superseded, not discarded: each exact head was already an ancestor of the integration branch (zero commits ahead), and its code/tests are present there.

## Current boundary — what is not complete

- `loadStored` still synchronously reads localStorage to initialize React state. The startup gate reconciles/reconstructs missing mirrors from IndexedDB and blocks conflicting keys, but React has not yet been migrated to hydrate all domain state directly from IndexedDB as its primary read source.
- The app therefore has an IndexedDB-first durable write boundary, not yet a fully IndexedDB-native read/hydration architecture.
- Remote shared-record application paths need a dedicated audit for post-commit localStorage mirror failures and repair-marker coverage.
- Direct domain mutation handlers still need an exhaustive audit proving that multi-key accounting operations commit all affected records atomically and await durability before success/UI publication.
- Physical-device P2P acceptance, Supabase sync/backup acceptance and preview deployment are not complete.

## Next implementation gates

1. Complete a repository-wide storage call-site inventory against the current integration branch, including direct `localStorage` writes, remote record application, `saveStored`, `saveStoredBatch` and domain mutation handlers.
2. Finish the IndexedDB-first read/hydration migration behind the existing boot barrier; keep conflict preservation and old-version migration safe.
3. Prove atomic multi-record accounting operations and all remote mirror-repair paths with failure/restart tests.
4. Complete P2P and Supabase convergence, encrypted backup/restore and real multi-device acceptance.
5. Transfer the reviewed changes selectively to `pwa/preview`, run its deployment workflow and verify the published URL. Do not merge the divergent preview branch wholesale.

---

# IndexedDB-First Persistence Migration Plan

Status: implementation plan only; no runtime behavior changes in this document.

## Current verified architecture

The application still initializes its domain state synchronously from `localStorage`. IndexedDB (Dexie database `hesab-local-first-v1`) is currently a durability mirror and shared-sync/outbox foundation, not yet the single canonical read/write source.

The current App persistence callback performs these operations in this order:

1. Rejects writes while the initial IndexedDB recovery gate is closed.
2. Rejects writes for unresolved storage-conflict keys.
3. Enforces closed-period mutation guards.
4. Calls synchronous `saveStored(key, value)`, which writes localStorage first.
5. Starts `mirrorToIndexedDb(key, value)` asynchronously and only warns if that promise rejects.

Separately, `saveStored` in `src/data/storage.ts` also starts `persistLocalRecord(..., { enqueueForSync: true })` for mapped shared records. This is fire-and-forget and its rejection is swallowed. Thus a single state change can trigger two asynchronous IndexedDB paths, while the UI state has already changed.

`saveStoredBatch` has stronger rollback semantics for localStorage writes and uses a multi-record IndexedDB transaction, but it still writes localStorage before IndexedDB. It is not a canonical IndexedDB-first commit.

## Verified write-surface inventory

### Domain state persisted from App effects

The App persistence effects cover these domains: role, journals, invoices, cheques, assets, inventory, purchase orders, movements, FIFO layers, bank transactions, currencies, parties, accounts, employees, cost centers, import dossiers, subcontract jobs, operators, snapshots, AI models, voucher templates, petty cash, recurring vouchers, bank loans, dye lots, warehouse slips, BOM formulas, installments, pinned invoices, offline queue, audit logs, notifications, filter presets, company settings, locked fiscal years, invoice settings, and user preferences.

These effects call the shared `persistDomainKey` callback. This is the primary migration surface and must be moved as a coherent group behind a durable asynchronous boundary, not one key at a time without a boot gate.

### Direct component-level saveStored callers

The inspected PR #51 tree has direct component-level `saveStored` callers for:
- `InventoryWorkspace.tsx` and `InvoicesWorkspace.tsx`: column preferences.
- `LedgerWorkspace.tsx`: column preferences and saved ledger filters.
- `OverviewWorkspace.tsx`: overview mode and card visibility.
- `PartiesWorkspace.tsx`: saved party filters.
- `PartiesAndReportsExtras.tsx`: receivables follow-up notes.
- `TreasuryParityPanels.tsx`: cheque print calibration.
- `App.tsx`: theme values, snapshot persistence, and legacy shared writes.

The component preferences are mostly non-accounting UI state. Follow-up notes and cheque calibration need explicit classification before being excluded from the canonical durable domain path.

### Storage layer behavior

- `saveStored` writes localStorage synchronously first, swallows localStorage write failure, then starts a best-effort IndexedDB record write for shared keys.
- `saveStoredBatch` writes all localStorage keys first, then commits shared records in an IndexedDB transaction; on error it attempts to roll back localStorage.
- The legacy migration seeds missing IndexedDB records and may reconcile legacy values. Divergent non-empty copies are now quarantined by the PR #51 recovery work; no winner is selected.
- IndexedDB records track `revision` and `updatedAt`, but legacy localStorage values do not carry a comparable durable revision. Therefore timestamps alone cannot safely decide which divergent copy is newer.

## Required target architecture

1. **Boot barrier:** do not enable accounting mutations until IndexedDB opens, migration inventory completes, and each domain key is classified as missing, equal, safely migratable, or unresolved conflict.
2. **Conflict preservation:** never overwrite divergent non-empty copies automatically. Keep both raw values, export capability, and explicit resolution UI. Remote hydration remains blocked for unresolved keys.
3. **Single durable write API:** introduce an asynchronous API such as `commitDomainMutation` and `commitDomainBatch`. The API must commit IndexedDB data and its local revision atomically before reporting success.
4. **Compatibility mirror:** update localStorage only after the IndexedDB transaction commits. A failed compatibility mirror must not invalidate an already committed IndexedDB record; it must set a repair-needed marker and surface a recoverable warning.
5. **UI commit semantics:** accounting forms and posting flows must await the durable API. On failure, they must not display success or leave optimistic state presented as committed. Use rollback or an explicit pending-save state.
6. **Outbox coupling:** when shared sync is bootstrapped, enqueue the outbox row in the same IndexedDB transaction as the canonical record. When sync is not bootstrapped, local-only durable writes must still succeed without a selected shared device.
7. **Atomic accounting operations:** journals, invoice posting/voiding, inventory/FIFO updates, purchase-order receiving, and other multi-key operations must use one IndexedDB transaction. Do not emulate atomicity by a sequence of independent writes.
8. **Read hydration:** after migration, hydrate React state from IndexedDB before mounting editable workspaces. localStorage becomes a compatibility/export cache, not the startup source of truth.
9. **Legacy writer retirement:** remove duplicate fire-and-forget writes from `saveStored` once callers are migrated. Keep a narrowly scoped synchronous preference helper only for non-critical UI preferences.
10. **Observability:** track IndexedDB availability, last durable commit revision, pending mirror repair, unresolved conflicts, and outbox health without exposing sensitive record contents.

## Migration sequence and acceptance gates

### Phase A — inventory and contracts
- Classify every storage key as accounting domain, operational metadata, or UI preference.
- Enumerate every direct `saveStored`, `saveStoredBatch`, `localStorage.setItem`, and `persistLocalRecord(s)` caller.
- Define mutation ownership and transaction boundaries for each accounting workflow.
- No production behavior changes until the inventory and contract tests are complete.

### Phase B — durable API foundation
- Add typed IndexedDB-first single-key and batch commit APIs.
- Add a durable migration marker and per-key revision metadata.
- Ensure device selection is only required for outbox enqueue, never for local durability.
- Unit-test transaction abort, quota failure, IndexedDB unavailable, duplicate writes, and concurrent commits.

### Phase C — boot migration and hydration
- Compare legacy localStorage and IndexedDB copies without assuming either is newer.
- Seed only truly missing copies; preserve and quarantine divergent copies.
- Hydrate application state from IndexedDB behind the boot barrier.
- Verify restart behavior and old-version upgrade behavior.

### Phase D — migrate accounting mutations
- Migrate journal posting and reversal first, then invoices, purchasing/receiving, inventory/FIFO, treasury, assets, and remaining operational records.
- Convert each multi-key business action into one atomic durable transaction.
- Migrate direct component-level business writes and remove duplicate mirror paths.

### Phase E — remove legacy authority
- Stop treating localStorage as authoritative.
- Retain compatibility export/mirror and recovery tooling.
- Add regression coverage for browser restart, offline reload, quota exhaustion, IndexedDB transaction abort, and crash boundaries.

## Mandatory acceptance matrix

| Scenario | Required result |
|---|---|
| New local journal while offline | IndexedDB commits before success; journal survives reload |
| localStorage quota failure | New durable record survives reload; repair warning is shown; no duplicate posting |
| IndexedDB transaction abort | Mutation is not reported as saved; UI rolls back or shows pending failure |
| Browser closes after IDB commit but before LS mirror | Restart hydrates committed IDB state and repairs mirror |
| Divergent legacy copies | Both copies remain intact; no silent winner |
| No shared device selected | Local accounting writes still commit; no outbox row is created until sync is bootstrapped |
| Shared sync bootstrapped | Record and outbox row commit atomically |
| Multi-key journal/invoice operation | All affected records commit or none do |
| Remote update for unresolved key | Remote hydration is blocked pending explicit resolution |
| Repeated retry | Same operation is not applied twice |

## Explicit non-goals

- Do not merge this plan or the candidate branch into `main` automatically.
- Do not activate a live shared database or LAN server as part of this migration.
- Do not infer the newest copy from `updatedAt` alone.
- Do not treat a green unit test as proof of physical LAN, backup/restore, or multi-device acceptance.


## Verified execution update — 2026-12-23 (PR #109: bulk finalization and reset durability)

- PR #109 merged into `integration/final-main-merge-v2` as `f10e1013f0342dfe60e244ee56d29272eed8fca0` after all exact-head checks passed (integration validation/unit tests/build, PostgreSQL migration tests, and Playwright browser checks).
- Bulk draft journal finalization now commits the complete next journal collection through `commitDurableStorageBatch` before updating React state or reporting success. The assistant action awaits this asynchronous commit.
- Selective reset uses `saveStoredBatch` and applies its React state changes only after the durable batch resolves.
- Full demo reset writes the reset collections through one `saveStoredBatch` call before changing React state. Compatibility localStorage cleanup and legacy vault cleanup occur after the canonical reset commit; their failures are reported as secondary cleanup warnings.
- On canonical commit failure, these handlers return without applying the reset/finalized React state or displaying success.
- Scope caveat: this PR does not yet supply dedicated isolated quota/restart tests for each handler, and it does not prove that every shared-state mutation in the application has migrated. The post-render persistence fallback and synchronous localStorage initializers remain outstanding.
- Next audit: enumerate remaining direct setters and their event handlers, verify each multi-key action uses one canonical transaction, and add failure/reload coverage before retiring the post-render fallback.


## Verified execution update — 2026-12-23 (PR #110: durable currency-rate edits)

- PR #110 merged as `4be358248d0ef884b141a13740c96e7756e1e7ec` after exact-head TypeScript/unit/build, PostgreSQL migration, and Playwright checks all passed.
- Currency-rate editing now uses a local draft during typing and commits the changed rate to canonical IndexedDB on blur. App state changes only after the durable commit resolves; failures restore the prior value.
- Remaining direct mutation audit is not complete. Invoice print settings and legacy offline-queue controls are known candidates for further review. Synchronous localStorage initialization and the post-render persistence fallback remain outstanding.


## Latest verified update — 2026-12-23 (PR #111 merged; invoice settings follow-up)

- PR #111 was squash-merged as `975b8fb823b84541a9a732723a7c078ab3c3a8cc` after the Hesab integration, PostgreSQL migration and Playwright workflows all passed on exact head `88104179ebcb21021bbee1596995c001add9bcd0`.
- Bank-loan creation, dye-lot creation and QC status changes now await `commitDurableStorageBatch` before updating React state. The UI preserves prior state on local commit failure.
- Remaining caveat: these handlers still need targeted quota/restart failure tests; their successful CI is not evidence that every failure/restart permutation is covered.
- PR #112 moves invoice print settings to a durable-before-publish flow. Text fields use local draft state and commit on blur; select and logo changes commit before applying. Exact-head CI is pending.
- The overall direct shared-state mutation audit remains incomplete. Synchronous localStorage initializers and post-render persistence fallback also remain; do not mark the IndexedDB-native initial-render migration complete.


## Latest verified update — 2026-12-23 (PRs #109–#113)

- PR #109 merged as `f10e1013f0342dfe60e244ee56d29272eed7fca0`. Bulk journal draft finalization and selective/full reset now persist their durable batch before publishing React state or success. Dedicated isolated quota/restart coverage for every handler is still outstanding.
- PR #110 merged as `4be358248d0ef884b141a13740c96e7756e1e7ec`. Currency-rate edits keep a local draft and commit on blur before updating application state.
- PR #111 merged as `975b8fb823b84541a9a732723a7c078ab3c3a8cc`. Bank-loan creation, dye-lot creation and QC status changes commit before publishing state.
- PR #112 merged as `7738d62fe19874e0085beaefe3f5307280d6d8da`. Invoice print settings now commit before applying persisted changes; text fields use draft state and commit on blur.
- PR #113 merged as `e93d9cf50fc7c5eb4243811b62d92e9b5646ba4c` after all three required workflows passed on exact head `90aad418b73d848c3cbfe64a0072ac36df4f21ef`. Retry now flushes the durable P2P outbox instead of marking legacy queue rows synced; online status is not treated as a delivery ACK, and fabricated initial queue entries were removed.
- PR #113 deliberately does not complete the legacy queue migration: the activity projection remains separate from the durable per-peer operation journal, and manual conflict resolution is not yet a durable domain-aware reconciliation flow.

## Remaining verified gaps after PR #113

1. Complete the direct shared-state mutation inventory and migrate every business mutation to durable-before-UI semantics; add targeted quota, transaction-abort and restart tests for each handler family, including #109–#112 paths.
2. Replace synchronous localStorage-based React initialization with IndexedDB-primary asynchronous hydration behind the boot barrier. Preserve tombstones and divergent-copy quarantine.
3. Retire the post-render `persistDomainKey` fallback only after all business mutation paths have explicit durable commits.
4. Replace the legacy offline activity projection with an ACK-backed view of the durable per-peer journal; implement durable, domain-aware manual conflict resolution. Never mark an operation delivered without a receiver's durable ACK.
5. Keep P2P and Supabase independent of local commit success; complete Supabase convergence, encrypted backup/restore and real multi-device acceptance separately.
6. Transfer reviewed changes to `pwa/preview` selectively only after branch-divergence review; verify the deployment workflow and published PWA URL before claiming preview is updated.


## PR #114 — legacy conflict UI fail-safe (merged)

PR #114 was squash-merged as `ce6dd052b53867ab7a1fd4c2440b96d6b196449a` after PostgreSQL migration, integration, and Playwright workflows all passed on exact head `232a9bca8da1d62e40aef1476a4f428a9903e49f`.

The legacy `OfflineQueueItem` activity projection is not a canonical conflict record. Its prior resolver only changed display text and status, falsely implying that local/remote data had been applied. The resolver now leaves the projection unchanged; the modal actions are disabled and no success audit/toast is emitted. This safely prevents false resolution claims but does not implement P2P conflict reconciliation.

Important distinction: `sharedSyncEngine.resolveSharedSyncConflict` is a separate, durable Supabase shared-record conflict path. It writes the selected local record plus outbox (or applies the remote record) before marking that conflict resolved. Do not treat it as the missing P2P peer-journal resolver. Add restart/failure-injection tests around the gap between canonical record application and conflict-status transition, and design P2P conflict resolution against peer-specific journal semantics.

## Updated remaining gaps after PR #114

1. Complete P2P peer-journal conflict reconciliation and expose only durable conflict actions; keep the legacy activity projection non-authoritative.
2. Add quota, transaction-abort, and restart tests for mutation families migrated in PRs #109–#112 and for conflict resolution transitions.
3. Finish the direct shared-state mutation inventory and durable-before-UI migration.
4. Replace synchronous localStorage-based React initialization with IndexedDB-primary hydration; preserve tombstones and quarantine divergent copies.
5. Retire post-render persistence fallback only after all business mutation paths have explicit durable commits.
6. Continue Supabase convergence, encrypted backup/restore, and real multi-device acceptance independently of local commit success.
7. Transfer reviewed changes to `pwa/preview` selectively after branch-divergence review and verify the actual deployment before claiming Preview changed.


## Verified execution update — PR #115 (durable P2P conflict journal)

- PR #115 merged as `b45f59e58c0b64c0a321afec934b4243159abe26` after PostgreSQL migration, integration, and Playwright workflows passed on exact head `57f359de9e7c0f8764467ac25e00316b13c4e9bd`.
- Peer journal schema v2 adds a dedicated durable conflict store. Conflict snapshots are idempotent and preserve both local and remote payloads. The state machine persists a selected resolution intent (`resolving`) before business-record application and only allows finalization after that intent exists.
- Scope limitation: no user-facing resolution is enabled, and this does not provide an atomic transaction spanning the peer journal and canonical business database. A `resolving` conflict must be recovered after restart by reapplying the selected payload before finalization; that orchestration and its failure-injection tests are still required.
- Next: implement recovery orchestration and domain-aware durable application, then add crash/restart tests for failures before commit, after commit but before finalization, and repeated resolution attempts.


## Verified execution update — PR #117 (operation-linked conflict capture)



## RBAC session settings use durable local commits

Role changes and operator switches now prepare the complete next role/user-preferences snapshot, commit both device-local keys through `commitBackupRestoreBatch`, and only then publish React state or success feedback. If the IndexedDB journal transaction fails, the current session remains active. A failure-injection test verifies that role and operator preferences remain unchanged when the durable local-settings journal cannot commit.


## Header preferences commit before UI changes

Header preferences (currency unit, table density, privacy blur, audio feedback, and show-all-modules) commit the complete next user-preferences snapshot before publishing it. Failed commits preserve the previous UI value.


Keyboard shortcuts and AI preference controls now use the same durable user-preferences commit helper: density/privacy shortcuts, local model selection, ensemble mode, and voice output do not publish UI state until the complete preference snapshot is committed. Model-selection success feedback is emitted only after commit success.


Preference shortcut callbacks now track the current durable-update helper across renders. This avoids stale closures in the action palette and global keyboard shortcut listeners while keeping the same commit-before-state contract.

## Serialize concurrent durable preference updates

The RBAC/session settings change path now serializes preference mutations through a promise queue. Each queued update is derived from the latest successfully committed preference snapshot, then committed to the local-settings journal before React state changes. This prevents rapid consecutive toggles from overwriting one another when multiple updates originate from the same render.


## Full demo reset uses the durable local-settings journal

`handleResetDemo` now splits shared business values from device-local reset values and passes both to `commitBackupRestoreBatch`. The replayable local-settings journal covers operators, snapshots, AI model preferences, offline activity projection, user preferences, and theme mode/legacy theme. The helper validates the local key allowlist and commits the journal with shared business records before state publication. Failure-injection coverage includes the expanded set; a browser restart acceptance test remains desirable.


Theme cycling also uses the replayable local-settings journal: canonical theme mode and its legacy boolean mirror are committed before React theme state changes. A failed local commit keeps the current theme visible.


Full-reset cleanup now preserves the device-local keys that were just committed (`role`, theme mode and legacy theme, operators, snapshots, AI model preferences, offline queue, and user preferences). Previously `resetAllDemoData()` removed every localStorage key after the journal helper had completed, which could erase those freshly mirrored local settings. The helper accepts an explicit preserve list, and a regression test verifies preserved local settings while shared compatibility mirrors are cleared.


## Selective reset local-settings journal

Selective settings reset now separates the local-only `userPrefs` value from shared company/invoice settings and commits both through `commitBackupRestoreBatch`. The local preference is represented by a replayable IndexedDB journal before React state is published. This does not yet close the separate full-demo-reset gap: `operators`, `snapshots`, `aiModels`, `offlineQueue`, `userPrefs`, and `themeMode` still need explicit durable local-settings treatment rather than best-effort `saveStoredBatch` writes.


## Backup restore caller integration

The JSON backup restore handler now uses `commitBackupRestoreBatch(sharedValues, localValues)`. Shared business records and the durable journal for device-local restore settings are committed in the same canonical IndexedDB transaction. The handler no longer invokes asynchronous best-effort `saveStored` for restored operators, user preferences, role, or offline activity after the shared commit. React state is published only after the combined durable commit succeeds. Any localStorage mirror failures remain recoverable through the existing startup journal replay.
- PR #117 merged as `34c0466792b7d96a78eaee85f0b165099ae392be` after Integration, PostgreSQL migration, and Playwright checks all passed on exact head `974c934405ec762ce4700083f4ad724dd9f8ba35`.
- P2P receive now associates durable conflict snapshots with the received operation ID and derives stable conflict identity from that ID. Manual-policy conflicts use the canonical conflict journal; persistence failure prevents successful receive/ACK.
- Remaining: durable conflict resolution is still not wired to business-record application. A `resolving` intent must be replayed after restart, with domain validation, durable commit, and idempotent finalization. Add crash-point tests before exposing resolution controls.


## Candidate implementation — replay P2P conflict-resolution intents

The candidate branch `fix/p2p-resolving-conflict-recovery` adds a startup replay step after compatibility-mirror repair and before local/React hydration. It selects only peer-journal rows with status `resolving`, validates each selected payload using the existing mesh schema for its record key, awaits `commitDurableStorageBatch`, and only then finalizes the peer conflict journal row. The replayed payload is included in startup hydration so the visible state reflects the durable choice.

The peer conflict journal and canonical business records use separate IndexedDB databases. Therefore, the implementation is deliberately an idempotent recovery saga rather than claiming a single atomic transaction across both databases. If the business commit fails, the intent remains `resolving`. If the business commit succeeds but journal finalization fails or the browser closes, startup repeats the same durable commit and retries finalization. Invalid or unsupported selected payloads fail closed.

The candidate includes isolated tests for failure before commit, interruption after commit but before finalization, repeated replay, invalid payloads, and ignoring non-resolving rows. This is a proposed change only until CI passes on the exact PR head and merge is explicitly approved.
