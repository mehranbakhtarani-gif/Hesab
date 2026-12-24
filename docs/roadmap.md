# Hesab × Billion capability integration roadmap

Working branch: `integration/billion-capabilities`
Scope: bring the required Billion capabilities into Hesab. Existing Hesab business data is not a migration constraint.

## Progress snapshot

25 of 31 tracked milestones are complete (81%). This is engineering milestone progress, not a production-readiness score.

## Completed

- [x] Inspect the existing Hesab local-first data and sync architecture.
- [x] Define a symmetric three-device topology; no permanent master and no mandatory Cloudflare/Supabase dependency.
- [x] Reuse encrypted sync batches and acknowledgement cryptography.
- [x] Stage received batches in the durable local sync inbox before acknowledging them.
- [x] Process encrypted acknowledgements and update sender outbox receipts.
- [x] Add an encrypted outbound sender for pending outbox operations.
- [x] Add a symmetric sync-round orchestrator for multiple peers.
- [x] Add direct endpoint routing: send to a peer node, poll and acknowledge the local node.
- [x] Add the three-device configuration and manual sync controls to SyncWorkspace.
- [x] Add foreground-only automatic sync every 30 seconds while the PWA page is visible; avoid overlapping rounds.
- [x] Pass CI for TypeScript, repository tests, production build and PWA artifact validation on the preceding integration commits.
- [x] Enforce each prototype node's `MESH_DEVICE_ID` on inbox, enqueue and ACK routes; add isolation tests and include them in CI.
- [x] Add per-peer bearer allowlists for enqueue, sender-device headers, token rotation/revocation through node configuration, and tests; validate with green CI.
- [x] Add per-device Ed25519 key generation, non-extractable IndexedDB private-key storage, signed enqueue requests and an in-process nonce replay guard; validate signature binding and PWA build in CI.
- [x] Add PWA-mediated one-intermediary forwarding for three-node paths, preserve the original encrypted envelope, verify authenticated origin/relay/final target, and route final ACKs back through the same intermediary; add tests and pass CI.
- [x] Add atomic spool writes with file/directory fsync, immutable idempotent message IDs, durable deletion, startup cleanup of orphaned temp files, per-device message/byte quotas and per-sender enqueue rate limits; test and pass CI.
- [x] Persist accepted request nonces with exclusive file creation, fsync, bounded retention and restart tests; CI validates duplicate rejection after process recreation.
- [x] Add local spool backup/restore CLI with per-file checksums, path-traversal validation, immutable snapshots and idempotent atomic restore of mailbox and replay records.
- [x] Display a SHA-256 device-key fingerprint and support safe local Ed25519 key rotation while retaining the old key until the replacement is generated; verify rotation and fingerprint changes in CI.
- [x] Add a one-tap health check for the local node and both peer nodes, with independent per-device availability and HTTP error reporting; cover healthy and unavailable endpoints in tests.
- [x] Port the Billion-style financial due-date heatmap into Hesab's overview, with receivable/payable modes, Jalali date grouping, open-item filtering and per-day document details; add aggregation tests.
- [x] Replace the static cheque date list with an interactive Jalali cashflow calendar, monthly receivable/payable/net totals, per-day cheque details and settlement actions; validate date boundaries and aggregation with tests.
- [x] Replace seeded AR/AP dashboard balances and static aging percentages with totals and maturity-bucket distributions calculated from open invoice records; add balance aggregation tests.

- [x] Generate and validate short-lived (15-minute) Ed25519 pairing challenges with single-use random invitation IDs; expose challenge generation in SyncWorkspace. No bearer credential is embedded. This is prototype-only; reciprocal installation and coordinated revocation remain open.

## Remaining

- [x] Add opt-in spool retention/compaction with a disabled-by-default retention window, mailbox count cap and durable deletion; add automated tests. Crash-recovery acceptance testing remains open.
- [ ] Validate all three pairwise links and fallback behavior on the intended Iranian mobile carriers and during international connectivity disruption.
- [ ] Complete accounting conflict, duplicate delivery, missing-event, restart/retry and recovery acceptance tests.
- [ ] Publish and verify a standalone PWA release after real-device acceptance tests.

## Architecture constraints

- Each peer endpoint must be reachable over trusted HTTPS for direct transport.
- Carrier CGNAT, firewalls, DNS and certificate trust can prevent inbound reachability; three independent nodes do not by themselves guarantee a network path.
- A green CI validates the tested code paths, not real-world carrier connectivity, mobile background behavior or production security.


## Target data architecture (required)

Hesab uses three complementary layers. These are not alternatives:

1. **Local-first persistence — mandatory on every device**
   - Every enrolled device owns an independent, durable local database (IndexedDB) and its own local workspace data.
   - All business reads and writes must work without internet, P2P, or Supabase connectivity.
   - A successful business operation is committed locally before the UI reports success. Sync availability must never gate local writes.
   - Local outbox/journal state survives reloads, browser restarts and temporary storage/network failures. Recovery must detect divergent copies and must not silently overwrite accounting data.
   - A selected device folder is an optional per-device export/mirror, not the transactional database and not a shared network mount.

2. **Direct P2P synchronization**
   - Paired devices exchange durable operations directly when reachable, using authenticated WebRTC DataChannels.
   - The protocol must provide durable per-peer outbox/journal, acknowledgements, retry/backoff, cursors/catch-up, idempotency, tombstones, conflict preservation and safe domain-aware resolution.
   - A device continues operating locally while peers are offline; queued changes are delivered when connectivity returns.
   - Signaling/STUN/TURN may support connection establishment and transport fallback, but must not become an accounting database or persistent relay.

3. **Supabase cloud synchronization and backup**
   - Supabase remains an approved cloud path for shared-record synchronization when direct P2P is unavailable, and for encrypted backup/restore.
   - Keep the existing Supabase migrations, Edge Function shared-sync API and required client dependencies unless a verified replacement is implemented and tested.
   - Cloud sync must use the same durable operation semantics, authorization, idempotency and conflict-safety rules as P2P. Backup/restore must be encrypted, integrity-checked and recoverable.
   - Supabase is not a replacement for each device's local database and must never be required for offline reads or writes.

## Explicitly out of scope / remove

- Remove the self-hosted LAN/PostgreSQL/Docker/Caddy shared-sync server and its deployment assets, CI workflow, obsolete HTTP spool-relay endpoints, and dependencies used only by those paths.
- Do not remove device-local IndexedDB persistence, local recovery, local backups, P2P, Supabase live-sync, Supabase backup/restore, or accounting features.
- Do not retain a second synchronization architecture that competes with P2P and Supabase.

## Implementation roadmap

- [x] Define the three-layer architecture and preserve device-local offline operation as a hard requirement.
- [x] Remove the self-hosted LAN/PostgreSQL/Docker relay implementation from the P2P foundation branch.
- [x] Add the initial authenticated WebRTC DataChannel transport for paired devices.
- [ ] Verify and harden independent local persistence on every device: atomic commits, IndexedDB durability, quota/error handling, startup recovery and no sync-gated writes.
- [ ] Complete the durable per-peer P2P operation journal and delivery/acknowledgement state.
- [ ] Make business commits atomic with local records and the P2P outbox.
- [ ] Complete lifecycle-v2 receive/merge, persistence, sender emission and resolver stages in dependency order.
- [ ] Complete automatic signaling and reachable STUN/TURN configuration; validate carrier/NAT fallback.
- [ ] Complete Supabase live-sync integration as the cloud synchronization path, including offline catch-up, idempotency and conflict safety.
- [ ] Complete encrypted Supabase backup upload, read-back/integrity verification and exact restore.
- [ ] Run cross-device acceptance tests: offline local writes, P2P-only sync, Supabase-only sync, P2P-to-cloud recovery, duplicate/reordered delivery, concurrent edits, device restart and restore.
- [ ] Publish the PWA preview/release only after the above acceptance gates pass on real devices.

## Current implementation status

- PR #92 provides the initial authenticated WebRTC transport and removes the old LAN HTTP spool relay and LAN deployment assets. It is a foundation, not a production-complete sync implementation.
- PR #93 adds the durable per-peer operation journal; PR #94 adds atomic business commits with the P2P outbox. These are dependent stages and must be validated in order.
- PRs #99–#102 extend lifecycle-v2 receive, persistence, sender emission and resolution. Preserve their dependency chain.
- The existing Supabase shared-sync API is retained as a cloud synchronization path. Its behavior must be reconciled with P2P rather than deleted.
- Local-first persistence remains mandatory regardless of the state of either synchronization path.

## Acceptance invariants

- Disconnecting internet, P2P and Supabase must not prevent local reads or writes.
- A successful write must exist in the device's durable local database after reload.
- Sync failure must leave a durable pending operation, not roll back a committed local business record.
- Receiving a duplicate operation must not duplicate business records or accounting entries.
- Conflicting edits must be preserved for deterministic/domain-safe resolution; arrival order alone is not a resolution policy.
- No LAN PostgreSQL, Docker host, NAS or always-on laptop is required.

## Architecture decision and PR execution update — 2026-12-23

The approved target remains exactly three complementary layers:

- **Local-first (mandatory):** every device owns an independent durable IndexedDB database. Local reads, writes, startup and recovery must work with internet, P2P and Supabase all unavailable. A business write is successful only after its local durable transaction commits. Sync setup and network health must never gate local writes.
- **P2P (device-to-device):** authenticated WebRTC transport with durable per-peer outbox/inbox, independent ACKs, retry/backoff, catch-up cursors, idempotency, tombstones and domain-aware conflict handling.
- **Supabase (cloud):** retain the existing shared-sync Edge Function/API and migrations for cloud replication, plus encrypted backup/restore. P2P and Supabase must replicate the same logical operations; neither is the local source of truth.

### Removal boundary

Remove the self-hosted LAN/PostgreSQL/PostgREST/Docker/Caddy shared-sync server, LAN deployment workflow and HTTP spool-relay implementation, plus dependencies proven to be exclusive to those paths. Do not remove IndexedDB/Dexie, local recovery/export, P2P, Supabase live sync, Supabase backup/restore, or accounting features. Do not remove a shared dependency until repository-wide usage and build/test impact have been checked.

### PR dependency order and gates

1. **Foundation and scope:** PR #15 is the integration candidate; PR #1 is a separate, highly diverged capability source and must be selectively reconciled, not blindly merged. PR #92 is the P2P transport foundation and LAN-removal boundary.
2. **Local durability:** retain and validate PRs #47/#53 and #70 plus the IndexedDB-first migration work. Resolve duplicate/stacked changes before merging; no sync-gated writes, no loss of local records, and restart/quota/conflict recovery must pass.
3. **P2P delivery:** PR #93 (durable per-peer journal) depends on #92; PR #94 (atomic business commit + P2P outbox) depends on the journal; PRs #99 → #100 → #101 → #102 remain ordered lifecycle-v2 stages. Do not merge a downstream stage before its parent and exact-head CI are green.
4. **Supabase cloud path:** audit the existing `src/data/sharedSync.ts`, Edge Function and migrations; prove local writes work without a session, and prove cloud catch-up, idempotency and conflicts work when P2P is unavailable. Complete encrypted Supabase Storage backup/restore separately.
5. **Backup/recovery:** validate backup schema and entries, atomic restore, quota-failure recovery, interrupted restore replay and fail-closed behavior before merging the stacked backup PR chain.
6. **Acceptance:** run offline-only local writes, P2P-only sync, Supabase-only sync, P2P-to-cloud recovery, duplicate/reordered delivery, concurrent accounting edits, device restart and encrypted backup round-trip. Publish preview only after the relevant CI and acceptance gates pass.

### Current execution notes

- PRs #42 and #43 (LAN/PostgreSQL implementation tracks) have been closed without merging. PR #89 is the same out-of-scope self-hosted PostgreSQL track and must remain unmerged; preserve any independently useful changes only after extracting and reviewing them.
- PR #47 and #53 overlap on local-write gating; compare exact patches and retain one validated implementation rather than merging both copies.
- PR #92 must preserve Supabase client, Edge Function and migration paths while removing only the LAN server/relay implementation.
- PR #93 and #94 are sequential P2P dependencies. PR #94's latest reported browser receive/ACK failure must be fixed on the exact current head before it is considered merge-ready.
- PRs #99–#102 are a strict dependency chain. Lifecycle compaction/deletion remains disabled until conflict-safe cross-device acceptance is proven.
- CI status is assessed against the exact current PR head SHA; historical green runs do not satisfy a newer head.

### Non-negotiable acceptance invariants

- With internet, P2P and Supabase all disconnected, every enrolled device can start, read, create and update its own local business data; committed data survives reload and restart.
- A local durable commit is never rolled back merely because sync is unavailable.
- When sync is enabled, the canonical local record and its outbound operation are committed atomically.
- Duplicate or reordered delivery never duplicates accounting effects; conflicting financial edits remain recoverable and are never silently resolved by arrival order.
- No LAN PostgreSQL, Docker host, NAS or always-on laptop is required.

## Verified execution log — 2026-12-23

- PR #70 (durable master data and procurement workflows) is merged into the integration branch.
- PR #92 (authenticated WebRTC foundation and LAN-track removal) is merged into the integration branch.
- PR #93 (durable per-peer P2P operation journal) is merged into the integration branch after all checks on head `0ebef8db2eced120126a57c39692bd75696691ea` completed successfully. Merge commit: `dc50ca631640eec399641317a5ad22e1fd92c27e`.
- PR #94 remains open. Its failing test exposed an unchecked error while revoking an earlier session for the same device slot. The login path now fails closed and refuses to issue a new session if revocation fails (commit `54a724fc373d86f7ba3652dbc04d8fba3b5aafe3`). CI for this exact head is pending; do not merge until all required checks pass.
- PRs #42, #43 and #89 were closed without merge because they implement the retired self-hosted LAN/PostgreSQL backend.
- PRs #47 and #53 were closed without merge. Their local-write-before-sync behavior remains a required invariant; re-verify that the merged local-first persistence path covers it with tests before declaring the local durability work complete.
- PR #15 remains Draft. The roadmap update is present on its integration head; current integration, browser and migration checks must finish on the exact latest head before promotion.


## Verified execution update — 2026-12-23 (Lifecycle v2)

This section supersedes earlier execution notes above where they conflict with the current GitHub state.

- PR #94 is merged. Merge commit: `0070d776c1a434f8ff424c1b366afa2e31349991`.
- PR #99 is merged. Merge commit: `6602e10ec5712aad932eb723586a081a967269c8`.
- PR #100 is merged. Merge commit: `be499861b6d39c9dff9bd29121a32e9cb630f1f7`.
- PR #101 is merged. Merge commit: `c5b2c1509878cde82d1ecb6196a9ee2947a3e82a`.
- PR #102 passed exact-head Candidate Quality Gates and Google Chrome browser checks on `151ae6b0b368298dd68e1e5459b13e5f88ac6ff0`, was marked ready, and is merged. Merge commit: `680faeca881966dfc1b43ec1fbc8b11849119d16`.
- Lifecycle v2 receive primitives, durable receive persistence, sender emission and record-scoped resolver are merged into their dependency chain. This does not mean checkpoint coordination, roster epochs, migration barriers or distributed compaction are implemented; history deletion/compaction remains disabled.
- The integration candidate PR #15 has not yet been updated with this entire downstream chain and remains Draft. Do not treat these lifecycle merges as a completed main-branch integration.

Next required work remains independent Local-first durability verification, Supabase cloud sync and encrypted backup/restore, followed by three-device acceptance and preview deployment.

## Verified execution update — 2026-12-23 (Local-first quota durability)

This section supersedes earlier PR-state notes above where they conflict with the current GitHub state.

- PR #104 is merged. It adds a browser assertion that the persisted accounting journal retains positive, balanced debit/credit totals after a simulated localStorage quota failure. Merge commit: `9e79086cef1f6b97597302a67c57c77ddbd631cd`.
- PR #105 is merged after all three exact-head checks succeeded on `b926cb8936264ec11bb017a34daf965d38482705`: Hesab integration checks, PostgreSQL migration tests and Playwright browser checks. Merge commit: `7a33d503f3050f050e691266da81216515dcae41`.
- PR #105 extends the quota test to assert the same committed journal exists in the canonical `hesab-local-first-v1` IndexedDB records table, not only in the legacy vault mirror.
- PR #106 is open as Draft: `fix/indexeddb-first-domain-persistence`. It changes shared-key `saveStored` to commit through `commitDurableStorageBatch` before updating the localStorage compatibility mirror, and updates the App persistence effect to handle the async durable commit before mirroring to the legacy vault.
- PR #106 head is `a6e8efba1d6522290a6077fc1f8cf3b18e0a9e1b`; no workflow runs or check-runs were visible on that exact head at the time of this update. Do not merge until exact-head CI and quota/browser tests pass.
- The root integration candidate PR #15 is still Draft and currently points to `7a33d503f3050f050e691266da81216515dcae41`; it does not yet include PR #106.
- The `saveStoredBatch` path and every direct caller of `saveStored` still require a separate call-site/atomicity audit. Do not declare Local-first persistence complete based only on PR #105 or #106.


## Verified execution update — 2026-12-23 (IndexedDB-first audit follow-up)

- PR #106 remains open as Draft at exact head `23f46ad2ae6a95383a48694745198453ea7f2e25`. The three workflows attached to that exact head have now completed successfully: Hesab integration checks (run `51184974058`), Shared sync PostgreSQL migration tests (run `51184973986`) and Playwright browser checks (run `51184973995`). GitHub reports the PR as mergeable.
- Despite green CI, PR #106 is not yet approved for merge: its current two-file patch has no dedicated regression test that invokes the exported `saveStored` path and verifies canonical IndexedDB durability when the localStorage compatibility write fails. The existing PR #105 test validates a different commit path and is not sufficient evidence for this API change.
- The audit also reconfirmed that `saveStoredBatch` still writes localStorage before calling `persistLocalRecords`, then attempts to roll back the mirror on failure. This remains contrary to the canonical IndexedDB-first invariant and needs a separate fix plus quota/restart coverage.
- `saveStored` is now asynchronous for shared keys. Its non-awaited call sites must be classified: shared business writes must await durable completion before reporting success or publishing state; device-local preferences may remain best-effort. The App persistence effect now awaits the promise, but the wider call-site audit is not complete.
- Current open PR count: 19. PR #106 is one of them; no PR was merged in this audit pass.
- Next gate: add focused `saveStored` quota-failure coverage, convert `saveStoredBatch` to an IndexedDB-first durable batch with replayable mirror repair, audit callers, then rerun all exact-head checks before considering merge.


## Verified execution update — 2026-12-23 (IndexedDB-first PR #106 exact-head validation)

- PR #106 remains open as Draft on branch `fix/indexeddb-first-domain-persistence`, exact head `5c061a6899dfec79eb590b8db43db6da6e05bc6f`, targeting `integration/final-main-merge-v2`.
- GitHub reports the PR as mergeable with a clean merge state. All three checks attached to that exact head completed successfully: `browser-e2e`, `validate`, and `postgres-migration`.
- The current patch makes shared-key `saveStored` and `saveStoredBatch` call the canonical IndexedDB durable commit before updating the localStorage compatibility mirror. Device-local preferences remain best-effort localStorage writes.
- The added `saveStored` regression test currently verifies fail-closed behavior when IndexedDB is unavailable. It does **not** yet exercise a successful IndexedDB commit followed by a real localStorage `QuotaExceededError`; that direct API-level quota case remains a required test before merge.
- Repository-wide call-site review using the available GitHub code-search index surfaced `saveStored` uses in ledger/party saved filters, overview display preferences, invoice/inventory column preferences, theme preferences, cheque-print calibration and follow-up notes. These are device-local preference paths rather than canonical shared business keys. The App domain-state persistence effect remains a separate asynchronous path and must not be mistaken for a synchronous business-operation commit gate.
- No `saveStoredBatch` call site was returned by the code-search index; this is not proof that no indirect or unindexed caller exists. Keep the batch API audit open.
- Current open PR count: 19. PR #106 is included in that count. No merge was performed in this validation pass.
- Next gate: add a direct quota-failure test for `saveStored` with a functioning IndexedDB implementation, inspect the App domain-state effect and its business mutation callers, then rerun all required checks on the resulting exact head. Do not merge based on the current green CI alone.


## Verified execution update — 2026-12-23 (Canonical commit vs legacy mirror failure handling)

- PR #106 advanced to head `916c77425097b9b7bd95167c5530adb287ab56ab` and remains Draft/open. The patch now separates the canonical `hesab-local-first-v1` commit result from the secondary legacy vault mirror result in the App domain-state persistence effect. A legacy `billion_hesab_vault_v1/state_kv` write failure is reported as a backup-mirror warning, not as failure of an already committed canonical business record.
- Added Playwright regression coverage that injects a one-shot failure into the legacy `state_kv` mirror while preserving writes to the canonical local-first database. It asserts the journal remains durably committed and the user-facing message identifies the legacy backup mirror as the failed layer.
- CI for exact head `916c77425097b9b7bd95167c5530adb287ab56ab` has started: Hesab integration checks and Playwright browser checks are queued; PostgreSQL migration tests are in progress. Do not merge until all exact-head checks complete successfully and the new browser test is verified.
- The direct `saveStored` quota-specific unit test remains outstanding. Existing browser coverage exercises the canonical durable commit helper through business handlers; it does not independently invoke the exported `saveStored` function as an isolated API test.
- PR #106 still has only three source/test paths plus the new browser test in scope: `src/App.tsx`, `src/data/storage.ts`, `src/data/storage.test.ts`, and `tests/e2e/storage-atomicity.spec.ts`.


## Verified execution update — 2026-12-23 (PR #106 retry and call-site audit)

- PR #106 remains open as Draft on branch `fix/indexeddb-first-domain-persistence`, targeting `integration/final-main-merge-v2`.
- After the Playwright run on head `916c77425097b9b7bd95167c5530adb287ab56ab` reported two failures, the test was adjusted in commit `213f2d0f30beda85b1efbc3122c58904bf68d28d`: the legacy-vault warning is now asserted immediately after the user action, before dialog teardown and later IndexedDB inspection can outlast the transient alert.
- On exact head `213f2d0f30beda85b1efbc3122c58904bf68d28d`, Hesab integration checks and PostgreSQL migration tests have completed successfully. Playwright browser checks are still running; the PR is mergeable according to GitHub but remains Draft and must not be merged until the browser run completes successfully.
- Branch-level inspection confirms `saveStoredBatch` currently commits shared values through `commitDurableStorageBatch` before best-effort device-local preference writes. No direct `saveStoredBatch(` call was found in the inspected source paths; repository search results are not exhaustive, so retain the API audit as open.
- The direct `saveStored` callers inspected in the PR branch are preference/local-setting paths (saved filters, overview display settings, column preferences, theme, cheque calibration and follow-up notes), while App's domain-state persistence effect is a separate awaited path. The shared-key allowlist does not include cheque calibration or follow-up notes. Restore paths that call `saveStored` for operators, role, user preferences and offline queue also use device-local settings.
- Existing browser quota coverage exercises the App business-save path and verifies canonical IndexedDB durability despite localStorage quota failure. A focused isolated unit test that directly invokes exported `saveStored` with a successful IndexedDB transaction followed by localStorage `QuotaExceededError` remains outstanding.
- Current open PR count at this check: 19. No merge or Preview deployment was performed.
- Next gate: finish the Playwright run on `213f2d0f30beda85b1efbc3122c58904bf68d28d`; if it fails, inspect the exact failed test/log and repair it. Then add isolated `saveStored` quota coverage, complete the call-site audit, and rerun all exact-head checks before considering merge.



## Verified execution update — 2026-12-23 (PR #106 merged: canonical IndexedDB-first writes)

- PR #106 was marked Ready for review after the exact-head checks completed successfully, then squash-merged into `integration/final-main-merge-v2`.
- Merged PR: https://github.com/mehranbakhtarani-gif/Hesab/pull/106
- Merge commit: `c9d77076202c11589700aabb009187105def2f60`.
- Validated source head: `950d2b596e567f493d3a7f7bf3c1f6fe5a8be274`.
- Exact-head CI: Hesab integration checks passed; Shared sync PostgreSQL migration tests passed; Playwright browser checks passed with 49 tests.
- Browser coverage explicitly passed the direct exported `saveStored` quota-failure case, the unchanged-value/no-revision-churn case, the legacy-vault-mirror failure semantics case, and the prior storage atomicity cases.
- The write boundary now commits shared records to canonical `hesab-local-first-v1` IndexedDB before updating the localStorage compatibility mirror. Failed compatibility writes retain repair metadata. Device-local preferences remain outside the shared record map.
- Revision churn is suppressed for semantically unchanged JSON values, without treating object key order as a business mutation; tombstone changes remain mutations.
- The App's domain-state persistence effect awaits `saveStored` before updating the older recovery-vault mirror. Failure of that secondary mirror is not misreported as failure of an already committed canonical record.
- Repository state after merge: 18 open PRs (previously 19); PR #106 is no longer open.
- Remaining caveat: this is an IndexedDB-first persistence milestone, not completion of the full Local-first read-path migration, P2P delivery/ACK acceptance, Supabase sync, encrypted backup/restore, or three-device testing.
- Next: refresh the integration branch's post-merge head, review the stale backup/restore and PWA-related PRs selectively, then advance the canonical persistence/read-path and recovery roadmap. Preview remains a separate deployment task and is not claimed updated by this merge.



## Verified execution update — 2026-12-23 (backup restore chain reconciled)

- The integration branch now contains the complete backup-restore durability chain: shared records plus a versioned local-settings journal are committed together in IndexedDB; startup replays the journal before editable workspaces are exposed; the marker remains on quota/write failure and is cleared only after all settings are mirrored.
- The integration E2E suite contains coverage for successful interrupted-restore replay, quota failure followed by next-startup retry, unsupported/corrupt journal fail-closed behavior, and invalid values rejected before any setting is overwritten.
- The exact integration commit `f71b4bca74924d51c3e8bada8b6322adedee1f26` had successful browser E2E, validation and PostgreSQL migration check runs.
- Open stacked PRs #80, #81, #83 and #84 were closed as superseded after GitHub commit comparison confirmed each branch head was already an ancestor of `integration/final-main-merge-v2` (zero unique commits ahead). Their implementation and tests remain in Integration; no changes were dropped.
- Open PR count is now 14.
- Updated `docs/INDEXEDDB_FIRST_MIGRATION_PLAN.md` to distinguish the completed IndexedDB-first write boundary from the still-incomplete IndexedDB-native read/hydration migration. `loadStored` still initializes React synchronously from localStorage; startup reconciliation and conflict gating reduce risk but do not complete the target read architecture.
- Next implementation focus: exhaustive storage call-site and remote-record mirror-repair audit, then move domain hydration to canonical IndexedDB behind the existing startup barrier. After that, continue multi-key accounting atomicity and real P2P/Supabase acceptance.
- Preview remains unchanged. Its branch is highly divergent from Integration; only a reviewed selective transfer is acceptable.


## Verified execution update — 2026-12-23 (PR #108 merged; recovery hydration gate advanced)

- PR #108 merged as `965493def78c5106ae3e987b19707fd6167289da` after exact-head integration, PostgreSQL migration and Playwright workflows all passed.
- Canonical IndexedDB row state, including tombstones, is now inspected during startup recovery. Missing compatibility mirrors hydrate from canonical rows; legacy-only data seeds missing rows; divergent copies remain blocked for manual recovery.
- A follow-up fix avoids overwriting equal startup values after React has initialized, protecting derived state such as FIFO layers. All three CI workflows passed on the exact corrected head before merge.
- This does not yet remove synchronous localStorage initializers. IndexedDB-native initial state and complete direct-mutation coverage remain open.
- PRs #75 and #76 were closed as superseded after their backup validation implementation and remaining validation changes were confirmed in Integration.
- Next: migrate remaining direct shared-state mutation paths (starting with bulk journal finalization and reset operations) to durable-before-UI transactions, add quota/restart coverage, then retire the post-render persistence fallback only after exhaustive call-site verification.
- Preview/PWA remains unchanged; no deployment is claimed.


## Verified execution update — 2026-12-23 (PR #109 merged: durable bulk finalization and reset)

- PR #109: https://github.com/mehranbakhtarani-gif/Hesab/pull/109
- Exact validated head: `c4c5821a8eef9cf3a596c331a09384ca252100f8`.
- Squash merge commit: `f10e1013f0342dfe60e244ee56d29272eed8fca0`.
- All three exact-head checks passed: Hesab integration checks (TypeScript, unit tests and production build), Shared sync PostgreSQL migration tests, and Playwright browser checks.
- Bulk draft journal finalization now builds the next journal collection, commits it through the canonical durable batch API, and only then updates React state and shows success. The AI assistant action awaits this asynchronous result and no longer announces a count before commit.
- Selective reset now persists its affected keys as one durable batch before updating React state.
- Full demo reset now persists the shared business collections and reset values as one durable batch before changing React state. Legacy localStorage and vault cleanup runs only after the canonical commit; cleanup failures are reported separately and do not misrepresent the canonical commit as failed.
- A failed canonical batch commit leaves the current React state unchanged and reports failure. P2P/cloud delivery is not required for local success.
- This closes the first three direct-mutation priorities (bulk finalization, selective reset, full demo reset), but does not complete the exhaustive direct-mutation audit or add dedicated quota/restart regression cases specifically for each handler.
- Current open PR count at this check: 12. Preview/PWA remains unchanged.
- Next: audit remaining direct shared-state mutation paths and add targeted failure/restart tests for the three newly migrated handlers; then migrate the remaining initial read/hydration path to canonical IndexedDB.


## Verified execution update — 2026-12-23 (PR #110 merged: durable foreign-currency rate edits)

- PR #110: https://github.com/mehranbakhtarani-gif/Hesab/pull/110
- Exact validated head: `9101cb9bcc1faf08aa3508b8bc8fc5981a0e3b75`.
- Squash merge commit: `4be358248d0ef884b141a13740c96e7756e1e7ec`.
- Exact-head Hesab integration checks, PostgreSQL migration tests and Playwright browser checks all passed.
- Foreign-currency rate edits now remain in a component-local draft while typing and commit on blur. The App updates React state only after the canonical IndexedDB batch succeeds; a failed commit restores the last committed input value and reports the failure.
- The full direct-mutation audit is still in progress. Invoice print settings, legacy offline-queue controls, and other remaining setters still require classification/migration. Preview/PWA remains unchanged.
- Next: finish PR #111's bank-loan and dye-lot persistence checks, then continue with invoice print settings and remaining shared-state mutation paths.


## Verified execution update — 2026-12-23 (PR #111 merged)

- PR #111 `fix: make bank loan and dye lot mutations durable` passed all three required workflows on exact head `88104179ebcb21021bbee1596995c001add9bcd0`: Hesab integration checks, shared-sync PostgreSQL migration tests, and Playwright browser checks.
- PR #111 was squash-merged. Merge commit: `975b8fb823b84541a9a732723a7c078ab3c3a8cc`.
- Bank-loan creation, dye-lot creation and dye-lot QC status changes now commit the next collection to canonical IndexedDB before publishing React state. Form values clear only after a successful durable commit.
- This closes those three mutation paths only; it does not complete the repository-wide direct-mutation audit or per-handler quota/restart coverage.
- PR #112 is open to make invoice print settings durable before state publication. Its three exact-head CI workflows are pending; do not merge until all pass.
- The open PR count at this checkpoint is 12. Several are stale/stacked CI or documentation proposals and require exact-base comparison before any merge.


## Verified execution update — 2026-12-23 (PRs #109–#113)

This section supersedes earlier PR-state notes above where they conflict with the current GitHub state.

- PR #109 (bulk journal finalization and reset durability) is merged as `f10e1013f0342dfe60e244ee56d29272eed7fca0`.
- PR #110 (durable currency-rate edits) is merged as `4be358248d0ef884b141a13740c96e7756e1e7ec`.
- PR #111 (durable bank-loan and dye-lot mutations) is merged as `975b8fb823b84541a9a732723a7c078ab3c3a8cc`.
- PR #112 (durable invoice print settings) is merged as `7738d62fe19874e0085beaefe3f5307280d6d8da`.
- PR #113 (P2P retry/ACK semantics) passed all three required workflows on exact head `90aad418b73d848c3cbfe64a0072ac36df4f21ef` and was squash-merged as `e93d9cf50fc7c5eb4243811b62d92e9b5646ba4c`.
- PR #113 prevents online connectivity or a manual retry action from falsely marking activity as delivered. Durable receiver acknowledgement remains the delivery criterion. The legacy activity projection is still separate from the per-peer operation journal; durable manual conflict resolution and a complete ACK-backed queue view remain open.
- Local-first mutation coverage has improved, but the repository-wide direct-mutation audit, targeted quota/restart coverage for each migrated handler family, IndexedDB-native initial rendering, and retirement of post-render persistence fallback are not complete.
- The PWA preview branch has not been updated by these integration merges. Do not infer a deployed preview update from integration-branch changes.

Next: finish the legacy queue/conflict reconciliation against the durable P2P journal, complete the remaining Local-first mutation/read migration, then continue Supabase sync/backup and real-device acceptance. Preview transfer remains a separate selective integration task.


## Verified execution update — PR #114

- PR #114 (`fix: prevent false offline conflict resolution success`) passed all three required workflows on exact head `232a9bca8da1d62e40aef1476a4f428a9903e49f`: PostgreSQL migration tests, Hesab integration checks, and Playwright browser checks.
- PR #114 was squash-merged as `ce6dd052b53867ab7a1fd4c2440b96d6b196449a`.
- The legacy offline activity projection no longer marks a conflict as synced when a user merely chooses a label. Its local/remote choice controls are disabled and the UI explicitly states that no version is applied.
- This is a fail-safe guard, not completion of conflict resolution. A separate durable Supabase shared-record conflict flow already exists in `sharedSyncEngine.resolveSharedSyncConflict`; it commits the selected canonical local record before marking the conflict resolved. It must not be conflated with the legacy `OfflineQueueItem` activity projection or the P2P per-peer journal.
- Follow-up: design a single, domain-aware resolution contract for the P2P journal, preserve peer-specific delivery/ACK semantics, and add crash/restart tests around resolution state transitions.


## Verified execution update — PR #115 (durable P2P conflict journal)

- PR #115 was squash-merged as `b45f59e58c0b64c0a321afec934b4243159abe26` after all three required CI workflows passed on exact head `57f359de9e7c0f8764467ac25e00316b13c4e9bd`.
- The peer operation journal database is now schema v2 with a durable conflict store. Incoming overlapping P2P records are written to this canonical journal before the legacy settings projection is updated.
- Conflict snapshots are immutable/idempotent and preserve local/remote payloads. Resolution has explicit `open → resolving → resolved` transitions; the chosen payload and intent are persisted before business-record application, and finalization requires a resolving intent.
- This is persistence/state-machine groundwork only. The PR intentionally does not activate conflict-resolution UI or claim atomicity across the peer journal and canonical business-record database. Restart orchestration that reapplies a selected payload and then finalizes the conflict remains outstanding.
- Next: implement recoverable domain-aware resolution orchestration, expose durable conflicts in the UI only after that contract is complete, and add failure/restart tests across the journal/business-commit boundary.


## Verified execution update — PR #117 (operation-linked conflict capture)

- PR #117 was squash-merged as `34c0466792b7d96a78eaee85f0b165099ae392be` after all three required workflows passed on exact head `974c934405ec762ce4700083f4ad724dd9f8ba35`.
- The receive path now passes the durable operation ID into conflict capture. Conflict IDs are stable per operation, preventing retries from creating independent conflict entries.


## Full demo reset durability follow-up

- Full demo reset now separates shared business records from device-local settings (`operators`, `snapshots`, `aiModels`, `offlineQueue`, `userPrefs`, and theme mode/legacy theme). Both sets are committed through `commitBackupRestoreBatch`, so the local-settings replay journal and business records share one canonical IndexedDB transaction before React state changes.
- The backup-restore journal allowlist includes these reset-only keys. The storage failure test now exercises the expanded key set and verifies no local mirror is changed when the durable commit fails.


## Local-first reset durability follow-up

- Selective settings reset now routes the local-only `userPrefs` value through `commitBackupRestoreBatch`, journaling it in canonical IndexedDB together with the shared company/invoice settings before React state changes. Other selective reset scopes retain the shared-record batch path.
- Remaining: full demo reset still sends several device-local values through the best-effort localStorage path in `saveStoredBatch`; migrate those keys to a replayable local-settings journal before treating full reset as fully durable.


## Backup restore atomicity — candidate

- JSON backup restore now routes device-local backup settings (`operators`, `userPrefs`, `role`, `offlineQueue`) through `commitBackupRestoreBatch` instead of fire-and-forget `saveStored` calls after the business commit.
- The helper commits shared business records and a replayable local-settings journal in the same canonical IndexedDB transaction. localStorage is only the compatibility mirror.
- React state is updated only after the durable batch/journal commit succeeds. If localStorage mirroring is incomplete, the durable journal remains for startup replay and the UI reports that pending repair.
- Candidate PR is separate from the P2P conflict recovery PR and is not merged until exact-head CI passes and owner approval is given.
- Manual-policy conflicts are written to the canonical peer conflict journal; failure to persist the conflict returns a failed receive result so the transport must not ACK it.
- This closes the gap between operation identity and durable conflict capture. It does not yet implement selected-payload application or restart recovery for conflicts left in `resolving`.
- Next: build domain-aware resolution application and replay of `resolving` intents, with failure-injection tests around business-record commit and conflict finalization.


## Recovery implementation candidate — P2P resolving conflicts

- Candidate branch `fix/p2p-resolving-conflict-recovery` replays durable peer-conflict rows in `resolving` during startup, before React state hydration.
- Replay validates the selected payload against the existing mesh record schema, commits it through the canonical IndexedDB-first batch API, then finalizes the peer journal row.
- The peer journal and business database remain separate IndexedDB databases; recovery is an idempotent two-phase saga, not a cross-database atomic transaction.
- Failure before business commit leaves the intent unresolved. Failure after business commit but before finalization is recovered by repeating the idempotent commit and then finalizing.
- Invalid payloads fail closed and prevent startup hydration from treating the resolution as complete.
- Candidate tests cover commit failure, post-commit/pre-finalization interruption, repeated replay, invalid payload rejection, and status filtering. This candidate is not merged until exact-head CI is green and the owner explicitly approves merge.


## Verified execution update — 2026-12-24 (P2P publication and release reconciliation)

This update records verified repository state. The earlier **25/31 (81%)** milestone snapshot above has not been recalculated after the later P2P, cloud-backup and production-workflow changes; it is historical and must not be presented as the current completion percentage.

### Merged into Integration

- PR #190 — P2P publication and receive/apply coverage for textile dye lots and installment contracts. Merge commit: `7238ea4b7b5ece25c0d17709fd9bebe01ddae253`.
- PR #192 — P2P publication and receive/apply coverage for warehouse slips, BOM formulas and subcontract jobs. Merge commit: `63ab51e6e8d557642b2623a717837ad9adc64167`.
- PR #193 — durable publication intents for four previously uncovered shared-write paths: purchase invoice/order linking, corrective invoice creation, FIFO inventory valuation updates and invoice-send status. Its exact head `efb3d6edb746c143db37b0217582e26eb5cf5eb0` passed browser-e2e, PostgreSQL migration and integration validation checks. Squash merge: `6f2a6806537d9eb80255425395e3cfe4caced6c0`.

### Preview and Main release gates

- Preview branch `pwa/preview` remains at `9cc9bc0a6b3c8eae9dbb82ad7ad3dca6d0927d69` at this verification point. It does not yet include the above Integration commits.
- Promotion PR #194 is Draft and currently has merge conflicts (`mergeable_state=dirty`). It covers 17 commits and 22 files (1,981 additions, 88 deletions). Do not merge it until Preview-only changes are reconciled and every changed file is reviewed.
- Root Integration PR #15 remains Draft against `main`; it is a broad integration candidate (644 commits, 172 changed files) and is not approved for wholesale merge.

### Remaining acceptance gates

1. Complete a per-domain audit of all shared business mutation paths. Publication must be atomic with the local commit, and every receiving domain must validate, persist, deduplicate, surface conflicts and ACK only after durable apply.
2. Finish the IndexedDB-primary startup/hydration audit. Startup must preserve legacy migration, empty collections, tombstones, conflict blocking and crash recovery.
3. Execute real authenticated encrypted cloud-backup upload, object read-back/digest verification, wrong-passphrase rejection and restore. The connected project currently has no verified backup objects/manifests; CI alone does not close this gate.
4. Decide and complete the Supabase live-sync path; the legacy `snapshot`, `pull` and `apply` endpoints remain intentionally disabled (HTTP 410), while P2P is the current live-sync path.
5. Validate P2P across physical Android devices, three devices and different carrier/NAT conditions.
6. Reconcile Preview without discarding its 14 Preview-only commits, run deployed-PWA acceptance, and only then prepare a reviewed Main release.

No overall architecture completion percentage is asserted by this update. Capability milestone counts, implementation progress and production acceptance are separate measures.


## Verified execution update — 2026-12-24 (IndexedDB hydration, legacy cleanup and Preview reconciliation)

This section supersedes earlier dated status notes above where they conflict with the verified repository state. It does not convert implementation milestones into production-readiness claims.

### Local-first startup hydration

- PR #206, `fix(storage): hydrate shared application state from canonical IndexedDB`, is merged into Integration as `f21eab08141f5bb0898688770cd7f67265a1608f`.
- The change hydrates shared React application state from canonical `hesab-local-first-v1` records during startup, rather than relying solely on the synchronous localStorage initializer. It also reconstructs an empty FIFO projection from canonical inventory where needed.
- Exact merge-commit checks passed: browser E2E, integration validation, dependency audit and PostgreSQL migration checks.
- This advances the read/hydration migration but does not close the full local-first gate: legacy migration, missing-mirror recovery, tombstones, divergence handling, startup failure recovery, every shared domain and every direct mutation still require coverage. Do not remove the compatibility mirror or recovery barrier until those paths are verified.
- PR #208 is merged as `179f30a1c9d2b6604bede3863fa676f1e8194df4`. It adds a browser-level test proving that a canonical journal in `hesab-local-first-v1` is restored into the compatibility mirror when that mirror is missing. Browser E2E, integration validation and dependency audit passed on the exact merge commit. This verifies one shared domain and one missing-mirror scenario only; it does not close the all-domain recovery gate.

### Legacy synchronization cleanup

- PR #211 removed the unreferenced legacy spool-store prototype. It is merged as `e9d30fc311ba5ecdc602cc726277b87dfefbcab0`.
- Exact merge-commit validation, browser E2E, dependency audit and PostgreSQL migration checks passed. This is a cleanup of an unused prototype only; it does not remove or replace the required P2P transport, local IndexedDB journal, Supabase API or encrypted backup path.

### Preview and Main

- PR #205 reconciled `pwa/preview` with the verified Integration tree without discarding Preview-only history. The resulting Preview branch commit is `08309467d70a68a1e08e5140d096f3b71b055f75`.
- Preview deployment completed successfully, and deployed-PWA acceptance passed 17/17 tests against the public Preview URL: https://mehranbakhtarani-gif.github.io/Hesab/.
- Root PR #15 remains Draft against `main`; it is still a broad integration candidate (654 commits and 170 changed files at this checkpoint). It is not approved for wholesale merge. Main release remains a separate reviewed promotion gate.

### Remaining acceptance gates

1. Finish IndexedDB-primary hydration and recovery verification across all shared domains, missing mirrors, tombstones, divergent records, interrupted startup and storage quota failures; keep device-local preferences separate.
2. Complete the exhaustive shared-write/P2P publication audit and real Android, three-device, carrier/NAT and restart/retry acceptance.
3. Decide whether Supabase live sync is required now; `snapshot`, `pull` and `apply` remain intentionally disabled (HTTP 410), while P2P is the current live-sync path.
4. Perform an authenticated encrypted Supabase backup upload, object read-back/digest verification, wrong-passphrase rejection and exact restore. No real backup object/manifest has yet been verified; CI does not close this gate.
5. Review and promote the broad Integration candidate to Main only after the above acceptance gates and release review.

No new overall completion percentage is asserted. Local-first implementation, P2P feature coverage, cloud-backup implementation, Preview deployment and real-device production acceptance remain separate measures.


## Verified execution update — 2026-12-24 (treasury local-first regression coverage)

- PR #223, `test(treasury): cover durable cheque and depreciation workflows`, is merged into `integration/final-main-merge-v2` as `cf4e742228f7ba3e12035643e6145c8cd107f945`.
- The exact PR head `515347d7064279a0fdd90dfc3468113180cab076` passed all three required CI workflows: browser Playwright, integration validation and PostgreSQL migration tests. Browser job `browser-e2e` completed successfully; its production PWA build and Playwright test step both passed.
- New browser regressions verify that cheque status transition to «پاس شده» commits the cheque and journal locally and creates durable P2P publication intents for both records; fixed-asset monthly depreciation commits the asset and journal, creates both publication intents, and prevents a duplicate depreciation voucher for the same month.
- This closes a focused treasury test-coverage gap. It does not prove all treasury mutation paths, real-device P2P delivery, Supabase live sync, or authenticated cloud backup/restore.
- PR #15 automatically advanced to candidate head `cf4e742228f7ba3e12035643e6145c8cd107f945`; it remains Draft and unmerged. `main` is unchanged. No release promotion is implied by merging this test-only PR.
- The historical `25/31 (81%)` progress snapshot earlier in this file remains stale and is not a current completion percentage. Do not use it as an overall roadmap or production-readiness score.


## Verified execution update — 2026-12-24 (latest candidate CI and acceptance-gap audit)

- PR #223 remains merged. Its cheque and fixed-asset regression tests passed on exact PR head `515347d7064279a0fdd90dfc3468113180cab076`.
- The Integration candidate at `0436c467ca2bca683c14bf9938552eaa6fd5da76` passed exact-head integration validation, Playwright browser E2E, PostgreSQL migration tests and dependency audit. Run links: [integration](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51667127470), [browser E2E](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51667127428), [migration](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51667123713), [security audit](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51667127438).
- A fresh source audit confirms that React shared-domain initializers still call `loadStored` from localStorage. The boot barrier prevents editable accounting workspaces from appearing until startup recovery completes; this is safer than exposing the unverified projection, but it is not yet a pure IndexedDB-native first render. Details and remaining test matrix are recorded in `docs/roadmap/INDEXEDDB_PRIMARY_HYDRATION_GAP.md`.
- A fresh source audit confirms the versioned encrypted Supabase backup implementation is present: authenticated upload/list/download/delete, private Storage bucket, manifest metadata, SHA-256 and exact object read-back verification. The live authenticated round trip and restore are still unverified; the old gap document was corrected in `docs/roadmap/SUPABASE_ENCRYPTED_CLOUD_BACKUP_GAP.md`.
- The two documentation refreshes were committed after the above green candidate checks. They advance the Integration head, so the resulting new head must pass CI before these docs are considered validated.
- PR #15 remains Draft and unmerged. `main` remains unchanged. Do not merge until the all-domain local-first recovery/write audit, authenticated cloud-backup restore, real-device P2P acceptance and final release review are complete.
- Progress reporting: the old `25/31 (81%)` count is a stale historical snapshot. At this checkpoint, 2 of 8 broad architecture phases are fully closed; 6 phases still have at least one open acceptance gate. This is a phase count, not a weighted completion percentage.


## Verified execution update — 2026-12-24 (offline durability, canonical mirror authority and blocked-storage recovery)

This update records the verified merge of PRs #228–#231. It closes focused regression gaps, not the full all-domain local-first acceptance gate.

- PR #228, `fix(storage): prove offline business writes commit durably`, merged as `3d1b465121cb7c6855d3134acf3118e72530bfa4`. Its browser test takes the app offline after startup, creates a journal, and verifies the canonical IndexedDB record and compatibility mirror. This confirms a specific offline local-write path; it does not prove every business mutation handler is durable.
- PR #229, `fix(storage): preserve empty canonical collections over stale mirrors`, merged as `4452e375579b59c03e85848e61f6da0f1d631ba4`. Its browser test confirms an authoritative empty IndexedDB journal collection is not replaced by stale non-empty localStorage data, and that the recovery alert is surfaced. This covers one collection and divergence scenario.
- PR #230, `test(p2p): cover receiver restart and idempotent retry`, merged as `1f5f1368f5090da5a688e20da3ef0086527541ea`. Exact-head Playwright, integration and PostgreSQL migration workflows passed. It adds receiver restart/retry/idempotency coverage; it does not constitute physical-device/carrier acceptance.
- PR #231, `fix(storage): tolerate inaccessible localStorage during recovery`, merged as `e3f8cbb5bfe9334bacf2d2fb31829a2499a048ba`. Exact-head Playwright run [51684033852](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51684033852), integration run [51684033841](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51684033841), and PostgreSQL migration run [51684033833](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51684033833) all completed successfully on head `42e87f9f67c6453fd98c0a4153847c90d366aaa2`. The browser test blocks localStorage reads, confirms canonical IndexedDB startup hydration, creates a new journal, and verifies the new record is committed to IndexedDB.

### Remaining local-first acceptance

- Continue the all-domain audit for missing mirrors, tombstones, divergence, interrupted startup, quota failures, and recovery after browser restart.
- Audit every shared business mutation path to prove the local canonical record and corresponding P2P publication intent are committed atomically before UI success.
- Keep local persistence independent from both P2P and Supabase. These PRs do not close Supabase live-sync or encrypted cloud-backup acceptance.

### Current pull-request state

- The only open PR returned by the repository's open-PR listing at this checkpoint is PR #15, the broad Integration-to-Main candidate. It remains Draft and must not be merged until the outstanding product, device, cloud-backup and release acceptance gates are closed.
- PR #231 is merged; its three exact-head CI workflows passed. `main` is not promoted by this merge because PR #231 targets the Integration branch.
- No weighted overall roadmap percentage is asserted. The previously recorded 2/8 fully closed architecture phases is a phase count, not a weighted completion percentage.
